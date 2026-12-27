/**
 * A manager on a live call. They can join it openly, and then everyone sees and hears them. Or they can listen, when
 * the account has switched that on: the salesperson sees it the whole time, and the visitor was told before the call.
 * The manager's browser is connected to the salesperson's, and when they join also to the visitor's. Each of the two
 * connections has its own record in salesCalls, with an id that nobody can guess.
 */
import { randomBytes } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { callFrom } from './sales-desk-crm.js';
import { MANAGER_SILENT_MS } from './sales-desk-routing.js';
import { refuse, text } from './sales-desk-settings.js';

const MOST_NOTES = 60;
const isKey = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
export const managerThere = (call, now) => Boolean(call.team) && now - call.team.seen < MANAGER_SILENT_MS;

/** Closes the connections of a manager, and removes their details, which include network addresses. */
export async function closeRooms(db, team) {
  await Promise.all([team?.room, team?.guestRoom].filter(Boolean).map(async id => {
    const room = db.doc(`salesCalls/${id}`);
    try { await room.set({ status: 'ended' }, { merge: true }); await db.recursiveDelete(room.collection('guests')); } catch (error) { logger.error('AI Sales Agent could not close a manager\'s connection.', { problem: error.message }); }
  }));
}

export async function teamRequest(db, root, uid, input, at, { manager, onDesk }) {
  if (!isKey(input.callId)) throw refuse('invalid-argument', 'gone', 'This call is not available.');
  const ref = root.collection('calls').doc(input.callId), gone = () => refuse('failed-precondition', 'gone', 'This call is not available.');

  if (input.act === 'join' || input.act === 'listen') {
    await manager();
    const rep = (await root.collection('reps').doc(uid).get()).data(), room = randomBytes(20).toString('hex'), guestRoom = input.act === 'join' ? randomBytes(20).toString('hex') : '';
    let before = null, team = null;
    await onDesk(async state => {
      const call = state.calls.find(row => row.id === input.callId);
      if (call?.status !== 'live') throw gone();
      if (call.repUid === uid) throw refuse('failed-precondition', 'own-call', 'This is your own call.');
      if (state.calls.some(row => row.status === 'live' && row.repUid === uid)) throw refuse('failed-precondition', 'on-call', 'Finish your current call first.');
      if (managerThere(call, at) && call.team.uid !== uid) throw refuse('failed-precondition', 'team-busy', 'Another manager is on this call.');
      // Only when it was on before this call started, because that is when the visitor was told.
      if (input.act === 'listen' && !(state.desk.listening.on && call.mayListen)) throw refuse('failed-precondition', 'no-listening', 'This call may not be listened to.');
      before = call.team;
      team = { uid, name: rep?.name ?? '', mode: input.act, room, guestRoom, voice: false, at, seen: at };
      state.setCall(call, { team });
      for (const id of [room, guestRoom].filter(Boolean)) state.write(write => write.set(db.doc(`salesCalls/${id}`), { hostUid: uid, hostName: team.name.slice(0, 80), status: 'open', desk: true, createdAt: Timestamp.fromMillis(at), expiresAt: Timestamp.fromMillis(call.expiresAt) }));
    });
    await closeRooms(db, before);
    return { ok: true, team };
  }

  if (input.act === 'leave') {
    let before = null;
    await onDesk(async state => {
      const call = state.calls.find(row => row.id === input.callId);
      if (call?.team?.uid !== uid || input.room && call.team.room !== input.room) return;
      before = call.team;
      state.setCall(call, { team: null });
    });
    await closeRooms(db, before);
    return { ok: true };
  }

  const words = input.act === 'note' ? text(input.text, 500, 'note') : '';
  if (input.act === 'note' && !words) throw refuse('invalid-argument', 'note', 'Write a note first.');
  if (!['note', 'beat', 'voice'].includes(input.act)) throw refuse('invalid-argument', 'reload', 'Reload the page and try again.');
  return db.runTransaction(async tx => {
    const saved = await tx.get(ref), call = saved.exists ? callFrom(saved) : null;
    if (call?.status !== 'live' || !call.team) throw gone();
    if (input.act === 'voice') {
      // Only the salesperson decides whether a manager may talk to them.
      if (call.repUid !== uid || typeof input.on !== 'boolean') throw gone();
      tx.update(ref, { 'team.voice': input.on });
      return { ok: true };
    }
    if (call.team.uid !== uid) throw gone();
    if (input.act === 'note' && (call.coachNotes ?? []).length >= MOST_NOTES) throw refuse('failed-precondition', 'too-many-notes', 'You sent many notes on this call.');
    tx.update(ref, { 'team.seen': at, ...(words ? { coachNotes: FieldValue.arrayUnion({ text: words, at, by: call.team.name }) } : {}) });
    return { ok: true };
  });
}
