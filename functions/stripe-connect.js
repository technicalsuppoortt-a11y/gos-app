import { HttpsError } from 'firebase-functions/v2/https';
import { randomBytes, createHash } from 'node:crypto';
import { agencyBillingOwnerId, isAgencyBillingOwner } from './agency-billing.js';

const settings = 'stripeConnectConfig/platform';
const modes = ['sandbox', 'live'];
const timestamp = () => new Date().toISOString();
const digest = value => createHash('sha256').update(value).digest('hex');
const fail = (message, code = 'failed-precondition') => { throw new HttpsError(code, message); };
const route = (owner, mode) => 'stripeConnectOwners/' + [mode, owner.scope, owner.ownerId].join('_');
const reverse = (mode, account) => 'stripeConnectAccounts/' + mode + '_' + account;
const validAccount = id => /^acct_[a-zA-Z0-9]+$/.test(id);
export function connectOwner(scope, id) {
  const ownerId = String(id || '').replace(/^workspace-/, '');
  if (!['user','admin'].includes(scope) || !/^[\w-]{1,150}$/.test(ownerId)) fail('Invalid Stripe owner.', 'invalid-argument');
  return { scope, ownerId };
}

// One secret per environment, injected only into functions that call Stripe.
export function connectKeys(mode) {
  if (!modes.includes(mode)) fail('Invalid Stripe mode.');
  const prefix = mode === 'live' ? 'LIVE' : 'TEST';
  const key = process.env['UPKLICK_STRIPE_' + prefix + '_KEY'];
  const clientId = process.env['UPKLICK_STRIPE_' + prefix + '_CLIENT_ID'];
  const signing = process.env['UPKLICK_STRIPE_' + prefix + '_WEBHOOK'];
  const keyPattern = mode === 'live' ? /^sk_live_[a-zA-Z0-9]+$/ : /^sk_test_[a-zA-Z0-9]+$/;
  const ready = Boolean(keyPattern.test(key || '') &&
    /^ca_\w+$/.test(clientId || '') && signing?.startsWith('whsec_'));
  return { key, clientId, signing, ready };
}

function agencyParent(profile) {
  return profile?.role === 'USER' && !profile.deletedAt && /^(active|activated)$/i.test(profile.status)
    ? agencyBillingOwnerId(profile) : null;
}

async function parentStripe(db, mode, adminId, read) {
  const admin = (await read(db.doc('users/' + adminId))).data();
  if (admin?.role !== 'ADMIN' || admin.deletedAt || !isAgencyBillingOwner(admin)) return null;
  const parent = (await read(db.doc(route({ scope: 'admin', ownerId: adminId }, mode)))).data();
  return parent?.active && parent.mode === mode && !parent.disconnecting && !parent.legacy &&
    validAccount(parent.account) ? parent : null;
}

// Only the original OAuth owner holds the reverse index. A workspace opts in to
// a specific account, never to whichever account the admin links in the future.
async function resolveLink(db, owner, mode, link, read) {
  if (!link?.sharedAdminId) return link;
  const profile = (await read(db.doc('users/' + owner.ownerId))).data();
  const parent = owner.scope === 'user' && agencyParent(profile) === link.sharedAdminId
    ? await parentStripe(db, mode, link.sharedAdminId, read) : null;
  const valid = Boolean(parent && parent.account === link.account);
  return { ...owner, mode, shared: true, connectedAt: link.connectedAt, active: valid, account: valid ? parent.account : '',
    charges: valid && parent.charges, payouts: valid && parent.payouts, requirements: [] };
}

export async function connectRoute(db, owner, read = ref => ref.get()) {
  if (owner.scope === 'super_admin') return null;
  const config = (await read(db.doc(settings))).data();
  if (!config?.enabled) return null;
  const target = connectOwner(owner.scope, owner.ownerId);
  const stored = (await read(db.doc(route(target, config.mode)))).data();
  const link = await resolveLink(db, target, config.mode, stored, read);
  if (!link || link.legacy) return null;
  return { ...link, available: Boolean(link.active && link.charges && !link.disconnecting) };
}

async function stripeCall(fetcher, mode, endpoint, form) {
  const { key } = connectKeys(mode);
  if (!key) fail('Stripe Connect is unavailable.');
  const url = form ? 'https://connect.stripe.com/oauth/' + endpoint : 'https://api.stripe.com/v1/accounts/' + endpoint;
  const response = await fetcher(url, {
    method: form ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Authorization: form ? 'Basic ' + Buffer.from(key + ':').toString('base64') : 'Bearer ' + key },
    ...(form ? { body: new URLSearchParams(form) } : {}),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const code = typeof payload?.error === 'string' ? payload.error : payload?.error?.code;
    const requestId = response.headers?.get('request-id');
    console.warn('Stripe Connect request rejected', {
      mode,
      operation: form ? endpoint : 'retrieve_account',
      status: response.status,
      code: typeof code === 'string' && /^[a-z_]{1,64}$/.test(code) ? code : 'unknown',
      ...(requestId && /^req_[a-zA-Z0-9]+$/.test(requestId) ? { requestId } : {}),
    });
    if (endpoint === 'token' && code === 'invalid_grant') {
      fail('Stripe rejected this authorization. Start again from Payment Methods. If it repeats, ask the platform administrator to verify that the Stripe key and OAuth client ID are from the same account and environment.');
    }
    if (endpoint === 'token' && code === 'invalid_client') {
      fail('Stripe rejected the platform credentials. Ask your platform administrator to check the secret API key and try again.');
    }
    if (endpoint === 'token') fail('Stripe could not complete authorization. Return to Payment Methods and try again.');
    if (form) fail('Stripe could not disconnect this account. Try again from Payment Methods.');
    fail('Stripe could not read the connected account. Ask your platform administrator to check the connection.');
  }
  return response.json();
}
function summary(account) {
  return {
    account: account.id, charges: account.charges_enabled === true, payouts: account.payouts_enabled === true,
    name: account.business_profile?.name || account.email || account.id,
    requirements: account.requirements?.currently_due || [], updatedAt: timestamp(),
  };
}

export async function updateAccount(db, mode, account, removed = false, created = 0) {
  if (!validAccount(account.id)) return;
  await db.runTransaction(async tx => {
    const index = (await tx.get(db.doc(reverse(mode, account.id)))).data();
    if (!index?.path) return;
    const ref = db.doc(index.path);
    const link = (await tx.get(ref)).data();
    if (!link?.active || link.account !== account.id || (created && created < link.since)) return;
    tx.set(ref, removed ? { active: false, charges: false, payouts: false, disconnecting: false, updatedAt: timestamp() }
      : summary(account), { merge: true });
  });
}

export async function connectRequest(request, { db, actor, fetcher = fetch }) {
  const user = await actor(request);
  const { action, scope, ownerId, code, state } = request.data || {};
  const role = String(user.role || 'USER').toUpperCase().replace(/^OWNER$/, 'USER');
  const configRef = db.doc(settings);
  let config = (await configRef.get()).data() || { mode: 'sandbox', enabled: false };
  if (scope === 'super_admin') {
    if (role !== 'SUPER_ADMIN') fail('Platform owner only.', 'permission-denied');
    if (action === 'configure') {
      const { mode, enabled } = request.data;
      if (!modes.includes(mode) || typeof enabled !== 'boolean') fail('Invalid settings.');
      if (enabled && !connectKeys(mode).ready) fail('Configure the platform keys, client ID and webhook first.');
      config = { mode, enabled, updatedBy: user.uid, updatedAt: timestamp() };
      await configRef.set(config);
    } else if (action !== 'status') fail('Unknown action.');
    const links = db.collection('stripeConnectOwners').where('mode', '==', config.mode);
    const [total, attention, health] = await Promise.all([
      links.where('active','==',true).count().get(),
      links.where('active','==',true).where('charges','==',false).count().get(),
      db.doc('stripeConnectHealth/' + config.mode).get(),
    ]);
    return { ...config, ready: Object.fromEntries(modes.map(m => [m, connectKeys(m).ready])),
      count: total.data().count, attention: attention.data().count, health: health.data() || {} };
  }
  const owner = connectOwner(scope, ownerId);
  if (action === 'availability' && scope === 'admin') {
    if (user.supportParentId !== owner.ownerId && user.uid !== owner.ownerId) fail('Wrong provider.', 'permission-denied');
    const link = await connectRoute(db, owner);
    return { managed: !!link, available: !!link?.available, mode: config.mode };
  }
  const delegated = role === 'ADMIN' && scope === 'user';
  async function authorize(read) {
    if (delegated && isAgencyBillingOwner(user) && agencyParent((await read(db.doc('users/' + owner.ownerId))).data()) === user.uid) return;
    if (role !== scope.toUpperCase() || owner.ownerId !== user.uid) fail('Only the payment owner can connect.', 'permission-denied');
  }
  await authorize(ref => ref.get());
  const { mode, enabled } = config;
  const { ready, clientId } = connectKeys(mode);
  const ref = db.doc(route(owner, mode));
  const read = ref => ref.get();
  const getLink = async () => resolveLink(db, owner, mode, (await ref.get()).data(), read);
  const link = await getLink();
  const status = async () => {
    const parent = delegated && enabled && ready ? await parentStripe(db, mode, user.uid, read) : null;
    return { enabled: enabled && ready, mode, link: (await getLink()) || null,
      ...(delegated ? { agency: true, adminAvailable: !!parent?.charges } : {}) };
  };
  if (action === 'status') return status();
  if (!enabled || !ready) fail('Stripe Connect is disabled.');
  if (action === 'useAdmin') {
    if (!delegated) fail('Only the owning administrator can share Stripe.', 'permission-denied');
    await db.runTransaction(async tx => {
      const read = ref => tx.get(ref);
      await authorize(read);
      const latest = (await tx.get(configRef)).data();
      const parent = await parentStripe(db, mode, user.uid, read);
      const current = (await tx.get(ref)).data();
      if (!latest?.enabled || latest.mode !== mode || current?.active || current?.sharedAdminId || !parent?.charges ||
          request.data.mode !== mode) fail('Refresh Stripe settings and try again.');
      tx.set(ref, { ...owner, mode, sharedAdminId: user.uid, account: parent.account, connectedAt: timestamp() });
    });
    return status();
  }
  if (action === 'detach' || (link?.shared && action === 'disconnect')) {
    if (!link?.shared) fail('Account changed.');
    await db.runTransaction(async tx => {
      await authorize(ref => tx.get(ref));
      const current = (await tx.get(ref)).data();
      if (!current?.sharedAdminId || current.connectedAt !== link.connectedAt) fail('Account changed.');
      tx.set(ref, { ...owner, mode, active: false, charges: false, payouts: false, updatedAt: timestamp() });
    });
    return status();
  }
  if (action === 'legacy') {
    await db.runTransaction(async tx => {
      await authorize(ref => tx.get(ref));
      const current = (await tx.get(ref)).data();
      if (!current || current.active || current.sharedAdminId) fail('Disconnect Stripe first.');
      tx.set(ref, { legacy: true }, { merge: true });
    });
    return status();
  }
  if (action === 'refresh' || action === 'disconnect') {
    if (!link?.active) fail('Connect an account first.');
    if (action === 'refresh') {
      const account = await stripeCall(fetcher, mode, link.account);
      if (account.id !== link.account) fail('Account mismatch.');
      await updateAccount(db, mode, account);
    } else {
      await db.runTransaction(async tx => {
        await authorize(ref => tx.get(ref));
        const current = (await tx.get(ref)).data();
        if (!current?.active || current.sharedAdminId || current.account !== link.account) fail('Account changed.');
        tx.set(ref, { disconnecting: true }, { merge: true });
      });
      await stripeCall(fetcher, mode, 'deauthorize', { client_id: clientId, stripe_user_id: link.account });
      await updateAccount(db, mode, { id: link.account }, true);
    }
    return status();
  }
  const redirect = 'https://app.upklick.net/stripe/connect/return';
  if (action === 'start') {
    if (link?.active || link?.shared) fail('Disconnect your current account first.');
    const nonce = randomBytes(32).toString('hex');
    await db.doc('stripeConnectStates/' + digest(nonce)).set({
      uid: user.uid, ownerId: owner.ownerId, scope, mode, expires: new Date(Date.now() + 15 * 60000), used: false,
    });
    const params = new URLSearchParams({ client_id: clientId, response_type: 'code', scope: 'read_write',
      redirect_uri: redirect, state: nonce });
    return { url: 'https://connect.stripe.com/oauth/authorize?' + params, state: nonce };
  }
  if (action !== 'finish' || !/^[a-f0-9]{64}$/.test(state || '') || typeof code !== 'string' || !code || code.length > 512) fail('Invalid Stripe return.');
  const nonceRef = db.doc('stripeConnectStates/' + digest(state));
  await db.runTransaction(async tx => {
    const saved = (await tx.get(nonceRef)).data();
    if (!saved || saved.used || saved.uid !== user.uid || (saved.ownerId ?? saved.uid) !== owner.ownerId || saved.scope !== scope || saved.mode !== mode ||
        Number(saved.expires.toMillis?.() ?? saved.expires.getTime()) <= Date.now()) fail('Expired or invalid Stripe connection. Start again.', 'permission-denied');
    tx.set(nonceRef, { used: true }, { merge: true });
  });
  const token = await stripeCall(fetcher, mode, 'token', { grant_type: 'authorization_code', code });
  const id = token.stripe_user_id;
  if (!validAccount(id) || token.livemode !== (mode === 'live') || token.scope !== 'read_write') fail('Stripe mode or permissions mismatch.');
  const account = await stripeCall(fetcher, mode, id);
  if (account.id !== id) fail('Account mismatch.');
  await db.runTransaction(async tx => {
    await authorize(ref => tx.get(ref));
    const indexRef = db.doc(reverse(mode, id));
    const index = (await tx.get(indexRef)).data();
    const current = (await tx.get(ref)).data();
    const latest = (await tx.get(configRef)).data();
    if (!latest?.enabled || latest.mode !== mode || current?.active || current?.sharedAdminId) fail('Settings changed. Start again.');
    if (index && index.path !== ref.path) fail('This Stripe account is already assigned to another workspace.');
    tx.set(indexRef, { path: ref.path });
    tx.set(ref, { ...owner, ...summary(account), mode, active: true, connectedAt: timestamp(), since: Math.floor(Date.now()/1000) });
  });
  return status();
}
