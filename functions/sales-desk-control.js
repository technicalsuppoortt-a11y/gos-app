/**
 * The control pages of the AI Sales Agent. The super admin decides which admins get it, how much and at what price;
 * each admin decides the same for their own accounts, within what the platform allows. Accounts are never mixed: an
 * admin only ever sees and changes accounts that belong to them.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { WALLET_CURRENCY } from './billing-engine.js';
import { accountAdmin, NO_ADMIN, pickedFor, toolAvailable } from './platform-tools.js';
import { noAi } from './sales-desk-ai-access.js';
import { fromStore } from './sales-desk-crm.js';
import { AI_MINUTES, AI_RATE, CALL_RATE, forgetLimits, LONGEST_AI_MINUTES, LONGEST_CALL_MINUTES, monthOf, testsRef, TRY_MINUTES, TRY_TIMES } from './sales-desk-limits.js';
import { deskDefaults, refuse } from './sales-desk-settings.js';
import { saveVoice, voiceKeys } from './sales-desk-voice.js';
import { isSuspended } from './super-admin.js';

const TOOL = 'ai-sales-agent', MOST_ROWS = 1000;
/** A visitor who closed the page stays in the records until someone opens that account. They are not on a call any more. */
const FORGOTTEN_MS = 200_000;
const validId = value => typeof value === 'string' && /^[\w-]{1,150}$/.test(value);
const nameOf = profile => String(profile.name || profile.businessName || profile.email || '').slice(0, 120);
const getAll = (db, refs) => (refs.length ? db.getAll(...refs) : []);
const limit = value => (Number.isFinite(value) ? value : null);

/** The calls that are live right now, with the salesperson but without the visitor's name. */
async function liveCalls(db, belongs, now) {
  try {
    const found = await db.collectionGroup('calls').where('status', 'in', ['live', 'ai']).limit(500).get();
    const calls = found.docs.map(doc => ({ ...fromStore(doc.data()), account: doc.ref.parent.parent.id })).filter(call => belongs(call.account) && now - call.visitorSeen < FORGOTTEN_MS);
    return calls.sort((a, b) => a.answeredAt - b.answeredAt).map(call => ({ account: call.account, rep: call.repName || call.agentName || '', since: call.answeredAt, ...(call.status === 'ai' ? { ai: true } : {}) }));
  } catch (error) {
    logger.error('AI Sales Agent live calls could not be listed.', { problem: error.message });
    return [];
  }
}
const monthRef = (db, desk) => db.doc(`salesDesks/${desk.id}/months/${monthOf(desk.now, desk.timezone || deskDefaults.timezone)}`);
async function minutesByDesk(db, desks, now) {
  const months = await getAll(db, desks.map(desk => monthRef(db, { ...desk, now }))), minutes = seconds => Math.round((seconds ?? 0) / 60);
  return new Map(desks.map((desk, index) => [desk.id, { used: minutes(months[index].data()?.seconds), aiUsed: minutes(months[index].data()?.aiSeconds) }]));
}
const sumOf = (used, desks, field) => desks.reduce((sum, desk) => sum + (used.get(desk.id)?.[field] ?? 0), 0);

async function platformView(db, now) {
  const [tools, admins, deskDocs, platform, rate, aiRate, voices] = await Promise.all([
    db.doc('settings/platformTools').get(), db.collection('users').where('role', 'in', ['ADMIN', 'SUPER_ADMIN']).limit(MOST_ROWS).get(),
    db.collection('salesDesks').select('name', 'timezone', 'adminId').get(), db.doc('salesDeskAdmins/platform').get(), db.doc(`communicationRates/${CALL_RATE}`).get(),
    db.doc(`communicationRates/${AI_RATE}`).get(), voiceKeys(db),
  ]);
  const tool = tools.data()?.tools?.[TOOL], desks = deskDocs.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  const people = [...admins.docs.filter(doc => !isSuspended(doc.data())).map(doc => ({ id: doc.id, name: nameOf(doc.data()), email: doc.data().email || '' })), { id: NO_ADMIN, name: '', email: '' }];
  const [limits, used] = await Promise.all([getAll(db, people.map(row => db.doc(`salesDeskAdmins/${row.id}`))), minutesByDesk(db, desks, now)]);
  const names = new Map(desks.map(desk => [desk.id, desk.name || '']));
  return {
    on: Boolean(tool) && toolAvailable(tool), everyone: tool?.settings?.adminsDefault !== 'off',
    longestCall: platform.data()?.longestCall ?? LONGEST_CALL_MINUTES, price: Number(rate.data()?.customer_charge) || 0, currency: WALLET_CURRENCY,
    video: platform.data()?.video !== false,
    ai: { ...voices, on: Boolean(voices.keys[voices.voice]), price: Number(aiRate.data()?.customer_charge) || 0, longest: platform.data()?.longestAi ?? LONGEST_AI_MINUTES, minutes: platform.data()?.aiMinutes ?? AI_MINUTES, transcripts: platform.data()?.transcripts === true, translations: platform.data()?.translations === true, films: platform.data()?.films !== false, textKey: Boolean(voices.keys.openai), used: sumOf(used, desks, 'aiUsed'), tryMinutes: platform.data()?.tryMinutes ?? TRY_MINUTES, tryTimes: platform.data()?.tryTimes ?? TRY_TIMES },
    rows: people.map((row, index) => {
      const theirs = desks.filter(desk => (desk.adminId || NO_ADMIN) === row.id), saved = limits[index].data() ?? {};
      return { ...row, on: pickedFor(tool, 'admins', row.id), ai: saved.ai === true, reps: limit(saved.reps), minutes: limit(saved.minutes), aiMinutes: limit(saved.aiMinutes), tryMinutes: limit(saved.tryMinutes), tryTimes: limit(saved.tryTimes), accounts: theirs.length, used: sumOf(used, theirs, 'used'), aiUsed: sumOf(used, theirs, 'aiUsed') };
    }).sort((a, b) => Number(a.id === NO_ADMIN) - Number(b.id === NO_ADMIN) || b.used - a.used || a.name.localeCompare(b.name)),
    live: (await liveCalls(db, () => true, now)).map(call => ({ ...call, account: names.get(call.account) || '' })),
  };
}

/** The accounts under one admin, by the same rule that decides whose switch applies to an account. */
async function accountsOf(db, adminId) {
  const found = await Promise.all(['supportParentId', 'billingOwnerId', 'createdBy', 'ownerId'].map(field => db.collection('users').where(field, '==', adminId).limit(MOST_ROWS).get()));
  const people = new Map(found.flatMap(result => result.docs).map(doc => [doc.id, { ...doc.data(), id: doc.id }]));
  const owners = [...people.values()].filter(person => person.role === 'USER' && !isSuspended(person) && !person.activatedUid && !person.deletedAt);
  const tenants = await getAll(db, owners.map(person => db.doc(`tenants/${person.tenantId || `workspace-${person.id}`}`)));
  const accounts = new Map();
  tenants.forEach((doc, index) => {
    const person = owners[index], tenant = doc.data() ?? {}, isOwner = !tenant.ownerId || tenant.ownerId === person.id;
    if (doc.exists && accountAdmin(tenant, person) === adminId && (isOwner || !accounts.has(doc.id))) accounts.set(doc.id, { id: doc.id, name: nameOf(person) || tenant.name || '', email: person.email || '' });
  });
  return [...accounts.values()];
}
async function adminView(db, adminId, role, now) {
  const [platformTools, adminTools, accounts, caps, platform, { voice, keys }] = await Promise.all([db.doc('settings/platformTools').get(), db.doc(`settings/platformTools_admin_${adminId}`).get(), accountsOf(db, adminId), db.doc(`salesDeskAdmins/${adminId}`).get(), db.doc('salesDeskAdmins/platform').get(), voiceKeys(db)]);
  const above = platformTools.data()?.tools?.[TOOL], tool = adminTools.data()?.tools?.[TOOL];
  const [deskDocs, limits, tests] = await Promise.all([getAll(db, accounts.map(row => db.doc(`salesDesks/${row.id}`))), getAll(db, accounts.map(row => db.doc(`salesDesks/${row.id}/state/limits`))), getAll(db, accounts.map(row => testsRef(db, row.id)))]);
  const desks = deskDocs.filter(doc => doc.exists).map(doc => ({ id: doc.id, ...doc.data() })), used = await minutesByDesk(db, desks, now);
  const names = new Map(accounts.map(row => [row.id, row.name]));
  return {
    allowed: Boolean(above) && toolAvailable(above) && pickedFor(above, 'admins', adminId), caps: { reps: limit(caps.data()?.reps), minutes: limit(caps.data()?.minutes) },
    // `open`: the platform opened the AI for this admin. Without that, no switch below does anything.
    ai: { on: Boolean(keys[voice]), keyed: Object.values(keys).some(Boolean), open: caps.data()?.ai === true, minutes: caps.data()?.aiMinutes ?? platform.data()?.aiMinutes ?? AI_MINUTES,
      // Only the platform decides about tests. An admin sees what their accounts got, and cannot change it.
      tryMinutes: caps.data()?.tryMinutes ?? platform.data()?.tryMinutes ?? TRY_MINUTES, tryTimes: caps.data()?.tryTimes ?? platform.data()?.tryTimes ?? TRY_TIMES, ownTests: role === 'SUPER_ADMIN' },
    on: Boolean(tool) && toolAvailable(tool), everyone: tool?.settings?.accountsDefault !== 'off',
    rows: accounts.map((row, index) => { const saved = limits[index].data() ?? {}; return { ...row, on: pickedFor(tool, 'accounts', row.id), ai: saved.ai ?? role === 'SUPER_ADMIN', reps: limit(saved.reps), minutes: limit(saved.minutes), aiMinutes: limit(saved.aiMinutes), tryMinutes: limit(saved.tryMinutes), tryTimes: limit(saved.tryTimes), tryUsed: tests[index].data()?.used ?? 0, accounts: used.has(row.id) ? 1 : 0, used: 0, aiUsed: 0, ...used.get(row.id) }; })
      .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name)),
    live: (await liveCalls(db, id => names.has(id), now)).map(call => ({ ...call, account: names.get(call.account) })),
  };
}

const whole = (value, low, high, reason) => {
  if (value === null) return null;
  if (!Number.isInteger(value) || value < low || value > high) throw refuse('invalid-argument', reason, `Enter a whole number from ${low} to ${high}.`);
  return value;
};
/** Changes the switch and nothing else in the record that keeps every tool's switch. */
function saveSwitch(tx, ref, saved, uid, { on, list, everyone, pick }) {
  const tool = saved.data()?.tools?.[TOOL] ?? {}, enabled = on ?? (Boolean(saved.data()?.tools?.[TOOL]) && toolAvailable(tool));
  tx.set(ref, {
    tools: { [TOOL]: {
      enabled, status: enabled ? 'Active' : 'Disabled', accessTier: tool.accessTier ?? 'all', maintenanceNotice: tool.maintenanceNotice ?? '',
      // An empty map here would wipe the saved choices, so it is left out.
      ...(everyone === undefined && !pick ? {} : { settings: { ...(everyone === undefined ? {} : { [`${list}Default`]: everyone ? 'on' : 'off' }), ...(pick ? { [list]: pick } : {}) } }),
      ...(list === 'admins' ? { enforcedBySuperAdmin: !enabled } : {}),
    } },
    revision: (saved.data()?.revision ?? 0) + 1, updatedBy: uid, updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return enabled;
}

export async function salesControlRequest(request, { actor, db, now = Date.now }) {
  const user = await actor(request), role = String(user.role ?? '').toUpperCase(), platform = role === 'SUPER_ADMIN' && request.data?.view !== 'admin';
  if (!['SUPER_ADMIN', 'ADMIN'].includes(role)) throw refuse('permission-denied', 'not-allowed', 'Admin access is required.');
  if (role === 'ADMIN') {
    // An admin's own team can be kept out of the tools. This page follows the same permission.
    const saved = (await db.doc(`settings/adminUserPermissions/users/${user.uid}`).get()).data(), allowed = saved && !saved.deleted && Array.isArray(saved.permissions) ? saved.permissions : user.adminPermissions;
    if (Array.isArray(allowed) && allowed.length && !allowed.includes('*') && !allowed.includes('tools')) throw refuse('permission-denied', 'not-allowed', 'Admin access is required.');
  }
  const input = request.data ?? {}, view = () => (platform ? platformView(db, now()) : adminView(db, user.uid, role, now()));
  if (input.operation === 'list') return view();
  if (input.operation !== 'save') throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');

  const { on, everyone, row, longestCall, price, video, ai } = input;
  if ([on, everyone, row?.on, row?.ai].some(value => value !== undefined && typeof value !== 'boolean') || row && !validId(row.id)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
  if (!platform && [longestCall, price, video, ai].some(value => value !== undefined)) throw refuse('permission-denied', 'not-allowed', 'Only the platform can change this.');
  if (row && !platform) {
    const tenant = await db.doc(`tenants/${row.id}`).get(), owner = tenant.data()?.ownerId;
    const profile = validId(owner) ? (await db.doc(`users/${owner}`).get()).data() : null;
    if (!tenant.exists || accountAdmin(tenant.data(), profile ? { ...profile, id: owner } : null) !== user.uid) throw refuse('permission-denied', 'not-allowed', 'This account is not yours.');
  }
  if (row?.ai && !platform && (await db.doc(`salesDeskAdmins/${user.uid}`).get()).data()?.ai !== true) throw noAi();
  const limits = row?.ai === undefined ? {} : { ai: row.ai };
  if (row?.tryMinutes !== undefined || row?.tryTimes !== undefined) {
    if (role !== 'SUPER_ADMIN') throw refuse('permission-denied', 'not-allowed', 'Only the platform can change this.');
    if (row.tryMinutes !== undefined) limits.tryMinutes = whole(row.tryMinutes, 0, 30, 'tryMinutes');
    if (row.tryTimes !== undefined) limits.tryTimes = whole(row.tryTimes, 1, 1000, 'tryTimes');
  }
  if (row?.reps !== undefined) limits.reps = whole(row.reps, 1, 1000, 'reps');
  if (row?.minutes !== undefined) limits.minutes = whole(row.minutes, 1, 1_000_000, 'minutes');
  if (row?.aiMinutes !== undefined) limits.aiMinutes = whole(row.aiMinutes, 0, 1_000_000, 'aiMinutes');
  if (longestCall !== undefined && whole(longestCall, 5, LONGEST_CALL_MINUTES, 'longestCall') === null) throw refuse('invalid-argument', 'longestCall', 'Enter a number.');
  if (price !== undefined && (typeof price !== 'number' || !(price >= 0 && price <= 100))) throw refuse('invalid-argument', 'price', 'Enter a price from 0 to 100.');

  if (video !== undefined && typeof video !== 'boolean' || ['transcripts', 'translations', 'films'].some(name => ai?.[name] !== undefined && typeof ai[name] !== 'boolean')) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
  if (ai?.price !== undefined && (typeof ai.price !== 'number' || !(ai.price >= 0 && ai.price <= 100))) throw refuse('invalid-argument', 'price', 'Enter a price from 0 to 100.');
  const usual = {
    ...(ai?.longest === undefined ? {} : { longestAi: whole(ai.longest, 2, 30, 'longestAi') ?? LONGEST_AI_MINUTES }), ...(ai?.minutes === undefined ? {} : { aiMinutes: whole(ai.minutes, 0, 1_000_000, 'aiMinutes') ?? AI_MINUTES }),
    ...(ai?.tryMinutes === undefined ? {} : { tryMinutes: whole(ai.tryMinutes, 0, 30, 'tryMinutes') ?? TRY_MINUTES }), ...(ai?.tryTimes === undefined ? {} : { tryTimes: whole(ai.tryTimes, 1, 1000, 'tryTimes') ?? TRY_TIMES }),
    ...(longestCall === undefined ? {} : { longestCall }), ...(video === undefined ? {} : { video }), ...(ai?.transcripts === undefined ? {} : { transcripts: ai.transcripts }), ...(ai?.translations === undefined ? {} : { translations: ai.translations }), ...(ai?.films === undefined ? {} : { films: ai.films }),
  };
  // Tries the key first, so one that does not work never replaces one that does.
  if (ai?.key !== undefined || ai?.voice !== undefined) await saveVoice(db, { voice: ai.voice, key: ai.key }, { uid: user.uid, now: now() });

  const switching = on !== undefined || everyone !== undefined || row?.on !== undefined, own = db.doc(`settings/platformTools_admin_${user.uid}`), main = platform ? db.doc('settings/platformTools') : own;
  const supers = platform && on !== undefined ? (await db.collection('users').where('role', '==', 'SUPER_ADMIN').get()).docs.map(doc => db.doc(`settings/platformTools_admin_${doc.id}`)) : [];
  const at = new Date(now()).toISOString(), stamp = { updatedAt: at, updatedBy: user.uid };
  await db.runTransaction(async tx => {
    const [saved, ...others] = await Promise.all([main, ...supers].map(ref => tx.get(ref)));
    if (switching) {
      const enabled = saveSwitch(tx, main, saved, user.uid, { on, everyone, list: platform ? 'admins' : 'accounts', pick: row?.on === undefined ? null : { [row.id]: row.on } });
      // Accounts that belong to a super admin have no other admin, so their second switch follows the first one.
      others.forEach((other, index) => saveSwitch(tx, supers[index], other, user.uid, { on: enabled, list: 'accounts' }));
    }
    if (Object.keys(limits).length) tx.set(platform ? db.doc(`salesDeskAdmins/${row.id}`) : db.doc(`salesDesks/${row.id}/state/limits`), { ...limits, ...stamp }, { merge: true });
    if (Object.keys(usual).length) tx.set(db.doc('salesDeskAdmins/platform'), { ...usual, ...stamp }, { merge: true });
    for (const [rate, charge] of [[CALL_RATE, price], [AI_RATE, ai?.price]]) if (charge !== undefined) tx.set(db.doc(`communicationRates/${rate}`), { provider_cost: 0, customer_charge: Math.round(charge * 10_000) / 10_000, currency: WALLET_CURRENCY, active: true, ...stamp }, { merge: true });
    tx.create(db.collection('userManagementAudit').doc(), {
      actorId: user.uid, type: 'sales-agent.changed', createdAt: FieldValue.serverTimestamp(),
      change: { ...(on === undefined ? {} : { on }), ...(everyone === undefined ? {} : { everyone }), ...(row ? { account: row.id, ...(row.on === undefined ? {} : { accountOn: row.on }), ...limits } : {}), ...usual, ...(price === undefined ? {} : { price }), ...(ai?.price === undefined ? {} : { aiPrice: ai.price }), ...(ai?.voice === undefined ? {} : { voice: ai.voice }), ...(ai?.key === undefined ? {} : { voiceKey: ai.key ? 'changed' : 'removed' }) },
    });
  });
  forgetLimits();
  return view();
}
