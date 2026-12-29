/**
 * Who may use the AI of the sales desk. Every use of it costs the platform money on its own key, so nobody has it until
 * it is opened: the platform opens it for an admin, and that admin for each account. One switch covers all of it: the
 * voice, reading files and films, written drafts, the text of calls and the translation of chats.
 *   salesDeskAdmins/{admin uid}.ai          set by the platform
 *   salesDesks/{tenantId}/state/limits.ai   set by the account's admin
 */
import { NO_ADMIN } from './platform-tools.js';
import { refuse } from './sales-desk-text.js';

/** `own` and `above` are those two records. An admin's own workspace has nobody in between, and neither has an account right under a super admin, so there the first switch is enough. */
export async function aiFrom(db, { tenantId, adminId, own, above }) {
  if (above.ai !== true) return false;
  if (!adminId || adminId === NO_ADMIN) return true;
  if (typeof own.ai === 'boolean') return own.ai;
  const [tenant, admin] = await db.getAll(db.doc(`tenants/${tenantId}`), db.doc(`users/${adminId}`));
  return tenant.data()?.ownerId === adminId || String(admin.data()?.role ?? '').toUpperCase() === 'SUPER_ADMIN';
}
export async function aiOpen(db, tenantId) {
  const adminId = (await db.doc(`salesDesks/${tenantId}`).get()).data()?.adminId ?? '';
  const [own, above] = (await db.getAll(db.doc(`salesDesks/${tenantId}/state/limits`), db.doc(`salesDeskAdmins/${adminId || NO_ADMIN}`))).map(doc => doc.data() ?? {});
  return aiFrom(db, { tenantId, adminId, own, above });
}
export const noAi = () => refuse('failed-precondition', 'ai-closed', 'The AI is not open for this account.');
/** Stands in front of every paid use, so a page that is still open or a new feature can't get past the switch. */
export async function needAi(db, tenantId) {
  if (!tenantId || !await aiOpen(db, tenantId)) throw noAi();
}
