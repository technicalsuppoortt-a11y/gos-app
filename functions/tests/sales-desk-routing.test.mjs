import test from 'node:test';
import assert from 'node:assert/strict';
import { availability, REP_SILENT_MS, routeCalls, VISITOR_SILENT_MS, withinSchedule } from '../sales-desk-routing.js';
import { deskFrom } from '../sales-desk-settings.js';

const start = Date.parse('2026-12-24T10:00:00Z');
const desk = (extra = {}) => deskFrom({ timezone: 'UTC', ringSeconds: 20, waitSeconds: 60, ...extra });
const rep = (uid, extra = {}) => ({ uid, status: 'available', lastSeen: start, ...extra });
const call = (id, extra = {}) => ({ id, status: 'waiting', createdAt: start, visitorSeen: start, tried: [], ringing: [], ...extra });

/** Keeps one desk between steps, the way the database does. */
function world({ settings = {}, reps, calls = [] }) {
  const state = { desk: desk(settings), reps, calls, turn: 0, now: start };
  const step = (seconds = 0) => {
    state.now += seconds * 1000;
    for (const row of state.reps) if (!row.closed) row.lastSeen = state.now;
    for (const row of state.calls) if (!row.closed) row.visitorSeen = state.now;
    const routed = routeCalls(state);
    for (const [id, patch] of routed.calls) Object.assign(state.calls.find(row => row.id === id), patch);
    for (const [uid, patch] of routed.reps) Object.assign(state.reps.find(row => row.uid === uid), patch);
    state.turn = routed.turn;
  };
  const get = id => state.calls.find(row => row.id === id);
  return {
    ...state, state, step, get,
    press(id, extra) { state.calls.push(call(id, { createdAt: state.now, visitorSeen: state.now, ...extra })); step(); return get(id); },
    accept(id, uid) { Object.assign(get(id), { status: 'live', repUid: uid, ringing: [], answeredAt: state.now }); step(); },
    end(id) { Object.assign(get(id), { status: 'ended' }); step(); },
  };
}

test('calls take turns, and a busy salesperson never gets a second call', () => {
  const w = world({ reps: [rep('ann'), rep('bob')] });
  const first = w.press('1').ringing[0], second = w.press('2').ringing[0];
  assert.deepEqual([first, second].sort(), ['ann', 'bob']);
  assert.equal(w.press('3').status, 'waiting');
  w.accept('1', first); w.accept('2', second);
  w.step(5);
  assert.equal(w.get('3').status, 'waiting');
  w.end('1');
  assert.deepEqual(w.get('3').ringing, [first]);
});
test('three calls to two salespeople go round one by one', () => {
  const w = world({ reps: [rep('ann'), rep('bob')] }), order = [];
  for (const id of ['1', '2', '3', '4', '5', '6']) { const [uid] = w.press(id).ringing; order.push(uid); w.accept(id, uid); w.end(id); w.step(1); }
  assert.deepEqual(order, ['ann', 'bob', 'ann', 'bob', 'ann', 'bob']);
});
test('a bigger share gets more calls, and someone who comes back does not get all the calls they missed', () => {
  const w = world({ reps: [rep('ann', { share: 75 }), rep('bob', { share: 25 })] }), counts = { ann: 0, bob: 0, cat: 0 };
  let id = 0;
  const run = times => { for (let i = 0; i < times; i += 1) { id += 1; const [uid] = w.press(String(id)).ringing; counts[uid] += 1; w.accept(String(id), uid); w.end(String(id)); w.step(1); } };
  run(40);
  assert.deepEqual([counts.ann, counts.bob], [30, 10]);
  w.state.reps.push(rep('cat', { share: 75, lastSeen: w.state.now }));
  counts.ann = counts.bob = 0; run(14);
  assert.ok(counts.cat >= 5 && counts.cat <= 7, `cat got ${counts.cat}`);
});
test('a call nobody picks up moves on after the ring time, then ends as unanswered', () => {
  const w = world({ settings: { waitSeconds: 300 }, reps: [rep('ann'), rep('bob')] });
  const first = w.press('1').ringing[0];
  w.step(19); assert.deepEqual(w.get('1').ringing, [first]);
  w.step(1);
  const second = w.get('1').ringing[0];
  assert.notEqual(second, first);
  w.step(20);
  assert.equal(w.get('1').status, 'missed'); assert.equal(w.get('1').reason, 'no-answer');
});
test('declining passes the call to the next person at once', () => {
  const w = world({ reps: [rep('ann'), rep('bob')] });
  const [first] = w.press('1').ringing;
  Object.assign(w.get('1'), { status: 'waiting', ringing: [], tried: [first] }); w.step();
  assert.notEqual(w.get('1').ringing[0], first);
});
test('a salesperson whose browser closed while ringing is skipped', () => {
  const w = world({ settings: { ringSeconds: 60, waitSeconds: 300 }, reps: [rep('ann'), rep('bob')] });
  w.press('1'); w.state.reps[0].closed = true;
  w.step(REP_SILENT_MS / 1000);
  assert.deepEqual(w.get('1').ringing, ['bob']);
});
test('in queue mode everyone rings, one person declining leaves the others ringing', () => {
  const w = world({ settings: { mode: 'queue' }, reps: [rep('ann'), rep('bob'), rep('cat', { status: 'break' })] });
  assert.deepEqual(w.press('1').ringing, ['ann', 'bob']);
  assert.deepEqual(w.press('2').ringing, ['ann', 'bob']);
  Object.assign(w.get('1'), { ringing: ['bob'], tried: ['ann'] }); w.step();
  assert.deepEqual(w.get('1').ringing, ['bob']);
  w.accept('2', 'bob');
  assert.equal(w.get('1').status, 'waiting');
  w.step(60);
  assert.equal(w.get('1').reason, 'timeout');
});
test('nobody on duty is known at once: break, offline, outside the shift, switched off, or closed desk', () => {
  const night = { enabled: true, days: ['Thu'], startTime: '22:00', endTime: '06:00', timezone: 'UTC' };
  for (const extra of [{ status: 'break' }, { status: 'offline' }, { receiving: false }, { share: 0 }, { shift: night }]) {
    const w = world({ reps: [rep('ann', extra)] });
    assert.equal(w.press('1').reason, 'nobody', JSON.stringify(extra));
    assert.equal(availability({ desk: desk(), reps: [rep('ann', extra)], calls: [], now: start }), 'away');
  }
  assert.equal(availability({ desk: desk({ useShifts: false }), reps: [rep('ann', { shift: night })], calls: [], now: start }), 'free');
  assert.equal(availability({ desk: desk({ live: false }), reps: [rep('ann')], calls: [], now: start }), 'away');
  assert.equal(availability({ desk: desk({ hours: { enabled: true, days: ['Fri'], startTime: '09:00', endTime: '17:00' } }), reps: [rep('ann')], calls: [], now: start }), 'away');
  assert.equal(availability({ desk: desk(), reps: [rep('ann')], calls: [call('1', { status: 'live', repUid: 'ann' })], now: start }), 'busy');
});
test('a visitor waits while everyone is busy, up to the time the account chose', () => {
  const w = world({ reps: [rep('ann')] });
  w.press('1'); w.accept('1', 'ann');
  assert.equal(w.press('2').status, 'waiting');
  w.step(59); assert.equal(w.get('2').status, 'waiting');
  w.step(1); assert.equal(w.get('2').reason, 'timeout');
});
test('people writing their notes are not rung, and are not counted as gone', () => {
  const w = world({ reps: [rep('ann', { wrapUp: 'earlier' })] });
  assert.equal(w.press('1').status, 'waiting');
  w.state.reps[0].wrapUp = ''; w.step(2);
  assert.deepEqual(w.get('1').ringing, ['ann']);
});
test('dropped calls clean themselves up and free the salesperson for notes', () => {
  const w = world({ reps: [rep('ann')] });
  w.press('1'); w.get('1').closed = true; w.step(VISITOR_SILENT_MS / 1000);
  assert.equal(w.get('1').reason, 'visitor-left');
  w.press('2'); w.accept('2', 'ann'); w.get('2').closed = true;
  w.step(100); assert.equal(w.get('2').status, 'live');
  w.step(80); assert.equal(w.get('2').reason, 'visitor-lost');
  assert.equal(w.state.reps[0].wrapUp, '2');
});
test('places in line follow who came first', () => {
  const w = world({ reps: [rep('ann')] });
  w.press('1'); w.accept('1', 'ann'); w.press('2'); w.press('3');
  assert.deepEqual([w.get('2').position, w.get('3').position], [1, 2]);
  w.get('2').closed = true; w.step(30);
  assert.equal(w.get('3').position, 1);
});
test('shifts that pass midnight belong to the day they start', () => {
  const night = { enabled: true, days: ['Thu'], startTime: '22:00', endTime: '06:00', timezone: 'Africa/Cairo' };
  assert.equal(withinSchedule(night, Date.parse('2026-12-24T21:00:00Z')), true);
  assert.equal(withinSchedule(night, Date.parse('2026-12-25T03:00:00Z')), true);
  assert.equal(withinSchedule(night, Date.parse('2026-12-24T03:00:00Z')), false);
  assert.equal(withinSchedule(night, Date.parse('2026-12-25T21:00:00Z')), false);
});
