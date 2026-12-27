/**
 * Who belongs to the sales team. The account's own team list (Settings, Team) decides: someone who may take calls stands in the sales team
 * from the moment they are added, and leaves it when they are removed there. Before this, a person was missing until they opened the page.
 */
import { Timestamp } from 'firebase-admin/firestore';

const TOOL = 'ai-sales-agent', SELLERS = /^(sales|support)$/i, OWNER = /^owner$/i;
const TAKEN = 6; // Someone opened the page at the same moment, so their own record is there already.

const isGone = member => member.deleted === true || member.active === false || ['Suspended', 'Deactivated'].includes(member.status);
const mayOpen = member => { const allowed = member.permissions?.length ? member.permissions : member.allowedModules ?? []; return allowed.includes('*') || allowed.includes(TOOL); };
/** Has this person a place in the team now? One who never signed in takes no place from those who do. */
export const takesPlace = rep => rep.receiving !== false && !rep.fresh && !rep.gone;

/** Brings the sales team in line with the team list. Returns the salespeople who cannot open the page, so that a manager can give them access. */
export async function syncTeam(db, root, tenantId, at) {
  const [members, reps] = await Promise.all([db.collection(`settings/team_${tenantId}/members`).get(), root.collection('reps').get()]);
  const people = new Map(), known = new Map(reps.docs.map(doc => [doc.id, doc.data()]));
  for (const doc of members.docs) {
    const member = doc.data(), uid = member.authUid || doc.id;
    // Somebody who was removed and added again has two records. The one in use counts.
    if (member.isOwner !== true && !OWNER.test(member.role ?? '') && (!people.has(uid) || isGone(people.get(uid)))) people.set(uid, member);
  }
  const changes = [];
  for (const [uid, member] of people) {
    const rep = known.get(uid), gone = isGone(member), ref = root.collection('reps').doc(uid);
    if (rep) { if (!rep.fresh && Boolean(rep.gone) !== gone) changes.push(ref.set({ gone, ...(gone ? { status: 'offline' } : {}) }, { merge: true })); }
    else if (!gone && SELLERS.test(member.role ?? '') && mayOpen(member)) changes.push(ref.create({ uid, name: String(member.name ?? '').slice(0, 80), email: member.email ?? '', status: 'offline', receiving: true, share: null, turn: 0, fresh: true, createdAt: Timestamp.fromMillis(at) }).catch(error => { if (error.code !== TAKEN) throw error; }));
  }
  for (const [uid, rep] of known) { const member = people.get(uid); if (rep.fresh && (!member || isGone(member) || !mayOpen(member))) changes.push(root.collection('reps').doc(uid).delete()); }
  await Promise.all(changes);
  return [...people.values()].filter(member => /^sales$/i.test(member.role ?? '') && !isGone(member) && !mayOpen(member)).map(member => String(member.name || member.email || '').slice(0, 80)).filter(Boolean);
}
