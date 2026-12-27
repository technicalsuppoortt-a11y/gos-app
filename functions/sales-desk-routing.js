/**
 * Decides who gets the next AI Sales Agent call. Nothing here reads or writes data: the server passes in
 * the account's salespeople and open calls inside one database transaction, and saves the changes this
 * returns. All times are in milliseconds.
 */
/** 'ai' is a call with the AI assistant. While it asks for a person, the call is waiting or ringing like any other and the assistant stays. */
export const OPEN_STATUSES = ['waiting', 'ringing', 'live', 'ai'];
// Browsers report every 15 seconds (salespeople) and every 4 seconds (visitors). One late report is normal.
export const REP_SILENT_MS = 45_000;
export const VISITOR_SILENT_MS = 30_000;
// A phone stops reporting while its owner reads a message or pays in another app, so a live call waits longer.
export const LIVE_SILENT_MS = 180_000;
/** Someone whose phone gets alerts can be called while their page is closed, for this long after it was last open. */
export const PHONE_REACH_MS = 12 * 3600_000;
/** Opening the page from an alert takes a moment, so a phone rings a little longer than an open page. */
export const PHONE_RING_MS = 35_000;
/** After this many alerts in a row that nobody took, the person is set to Off. */
export const MOST_UNANSWERED = 3;
/** Someone who comes for a booked meeting is not sent away after a minute. */
export const MEETING_PATIENCE_MS = 5 * 60_000;
/** A manager's page that says nothing for this long has closed. */
export const MANAGER_SILENT_MS = 60_000;
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DEFAULT_SHARE = 50;

const minutes = value => {
  const [hour, minute] = String(value ?? '').split(':').map(Number);
  return Number.isInteger(hour) && Number.isInteger(minute) ? hour * 60 + minute : NaN;
};

/** True when there is no schedule, the schedule is switched off, or now is inside it. */
export function withinSchedule(schedule, now) {
  if (!schedule || schedule.enabled === false) return true;
  let day, minute;
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: schedule.timezone || 'UTC', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(now)).map(part => [part.type, part.value]));
    day = WEEK.indexOf(parts.weekday);
    minute = Number(parts.hour) * 60 + Number(parts.minute);
  } catch {
    return true;
  }
  const start = minutes(schedule.startTime), end = minutes(schedule.endTime), days = schedule.days ?? [];
  if (Number.isNaN(start) || Number.isNaN(end)) return true;
  if (start <= end) return days.includes(WEEK[day]) && minute >= start && minute < end;
  // A night shift belongs to the day it started on.
  return days.includes(WEEK[day]) && minute >= start || days.includes(WEEK[(day + 6) % 7]) && minute < end;
}

const shareOf = rep => rep.share ?? DEFAULT_SHARE;

const atPage = (rep, now) => now - (rep.lastSeen ?? 0) < REP_SILENT_MS;
/** On duty: available, with the page open or alerts on their phone, inside their shift, and allowed to take calls. They may still be busy. */
export function onDuty(rep, desk, now, expected = false) {
  return rep.status === 'available' && rep.receiving !== false && shareOf(rep) > 0
    && (atPage(rep, now) || rep.phones > 0 && now - (rep.lastSeen ?? 0) < PHONE_REACH_MS)
    && (expected || desk.useShifts === false || withinSchedule(rep.shift, now));
}

export function deskOpen(desk, now) {
  return desk.live === true && withinSchedule(desk.hours, now);
}

/** What the visitor's page can promise before they press the button. */
export function availability({ desk, reps, calls, now }) {
  if (!deskOpen(desk, now)) return 'away';
  const duty = reps.filter(rep => onDuty(rep, desk, now));
  if (!duty.length) return 'away';
  const taken = new Set(calls.flatMap(call => call.status === 'live' ? [call.repUid] : desk.mode === 'queue' ? [] : call.ringing ?? []));
  return duty.some(rep => !rep.wrapUp && !taken.has(rep.uid)) ? 'free' : 'busy';
}

/**
 * Moves every open call one step forward and returns only what changed:
 * { calls: Map(id → changes), reps: Map(uid → changes), turn }.
 */
export function routeCalls({ desk, reps: repRows, calls: callRows, turn = 0, now }) {
  const reps = repRows.map(rep => ({ ...rep }));
  const calls = callRows.filter(call => OPEN_STATUSES.includes(call.status)).map(call => ({ ringing: [], tried: [], ...call }))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const changes = { calls: new Map(), reps: new Map(), turn };
  const change = (map, key, row, patch) => {
    Object.assign(row, patch);
    map.set(key, { ...map.get(key), ...patch });
  };
  const setCall = (call, patch) => change(changes.calls, call.id, call, patch);
  const setRep = (rep, patch) => change(changes.reps, rep.uid, rep, patch);
  // A caller the assistant is talking to goes on with it when no person can join.
  const missed = (call, reason) => setCall(call, call.agent ? { status: 'ai', ringing: [], tried: [], position: 0, handoff: 'nobody' } : { status: 'missed', reason, ringing: [], endedAt: now });
  const lineSince = call => call.lineAt ?? call.createdAt;
  const isOpen = call => OPEN_STATUSES.includes(call.status);
  const inLine = call => call.status === 'waiting' || call.status === 'ringing';
  const queueMode = desk.mode === 'queue';
  const repOf = uid => reps.find(rep => rep.uid === uid);

  // Calls that nobody is on any more.
  for (const call of calls) {
    if (call.status === 'live') {
      const rep = repOf(call.repUid);
      const reason = now - call.visitorSeen >= LIVE_SILENT_MS ? 'visitor-lost'
        : now - (rep?.lastSeen ?? 0) >= LIVE_SILENT_MS ? 'rep-lost'
          : call.expiresAt && now >= call.expiresAt ? 'time-limit' : '';
      if (!reason) continue;
      setCall(call, { status: 'ended', reason, endedAt: now });
      if (rep) setRep(rep, { wrapUp: call.id });
    } else if (call.agent) {
      const lost = now - call.visitorSeen >= LIVE_SILENT_MS;
      if (lost || call.expiresAt && now >= call.expiresAt) setCall(call, { status: 'ended', reason: lost ? 'visitor-lost' : 'time-limit', ringing: [], endedAt: lost ? call.visitorSeen : Math.min(now, call.expiresAt) });
    } else if (now - call.visitorSeen >= VISITOR_SILENT_MS) {
      missed(call, 'visitor-left');
    }
  }

  // A manager who is on somebody's call does not get a call of their own.
  const live = new Set(calls.filter(call => call.status === 'live').flatMap(call => [call.repUid, ...(call.team && now - call.team.seen < MANAGER_SILENT_MS ? [call.team.uid] : [])]));
  /** The salesperson of a booked meeting is there for it, also outside their shift. */
  const canTake = (rep, call) => onDuty(rep, desk, now, call?.wanted === rep.uid);
  const free = (rep, call) => canTake(rep, call) && !rep.wrapUp && !live.has(rep.uid);
  const patience = call => (call.meeting ? Math.max(MEETING_PATIENCE_MS, desk.waitSeconds * 1000) : desk.waitSeconds * 1000);

  if (!queueMode) {
    for (const call of calls) {
      if (call.status !== 'ringing') continue;
      const [uid, ...others] = call.ringing;
      const rep = repOf(uid);
      if (!others.length && rep && free(rep, call) && now < call.ringUntil) continue;
      if (!others.length && rep && !atPage(rep, now) && now >= call.ringUntil) {
        // Nobody took the alert on their phone. They may have forgotten that they are still available.
        const unanswered = (rep.unanswered ?? 0) + 1;
        setRep(rep, unanswered >= MOST_UNANSWERED ? { unanswered: 0, status: 'offline' } : { unanswered });
      }
      // More than one name here means the account has just switched from ringing everyone to taking turns.
      setCall(call, { status: 'waiting', ringing: [], ...(others.length ? {} : { tried: [...new Set([...call.tried, uid])] }) });
    }
  }

  for (const call of calls) {
    if (!inLine(call)) continue;
    if (queueMode) {
      const able = reps.filter(rep => free(rep, call) && !call.tried.includes(rep.uid)), expected = able.find(rep => rep.uid === call.wanted);
      // The person who expects this customer hears it alone first.
      const ringing = (expected && now - lineSince(call) < desk.ringSeconds * 1000 ? [expected] : able).map(rep => rep.uid).sort();
      const status = ringing.length ? 'ringing' : 'waiting';
      if (status !== call.status || ringing.join() !== [...call.ringing].sort().join()) {
        setCall(call, { status, ringing, ringUntil: lineSince(call) + patience(call) });
      }
      continue;
    }
    if (call.status === 'ringing') continue;
    const taken = new Set(calls.flatMap(item => item.status === 'ringing' ? item.ringing : []));
    // Everyone keeps a running position. A bigger share moves a person back by less after each call, so it
    // comes round to them sooner. People who have just come on duty start level with the others.
    const place = rep => Math.max(rep.turn ?? 0, changes.turn);
    // An open page answers faster than a phone in a pocket, so those people come first.
    const [next] = reps.filter(rep => free(rep, call) && !taken.has(rep.uid) && !call.tried.includes(rep.uid))
      .sort((a, b) => Number(b.uid === call.wanted) - Number(a.uid === call.wanted) || Number(atPage(b, now)) - Number(atPage(a, now)) || place(a) - place(b) || (a.lastOffered ?? 0) - (b.lastOffered ?? 0) || a.uid.localeCompare(b.uid));
    if (!next) continue;
    changes.turn = place(next);
    setRep(next, { turn: place(next) + 100 / shareOf(next), lastOffered: now });
    setCall(call, { status: 'ringing', ringing: [next.uid], ringUntil: now + (atPage(next, now) ? desk.ringSeconds * 1000 : Math.max(PHONE_RING_MS, desk.ringSeconds * 1000)) });
  }

  for (const call of calls) {
    if (!inLine(call)) continue;
    const duty = reps.filter(rep => canTake(rep, call)), waited = now - lineSince(call);
    if (call.meeting && waited < patience(call)) {
      // Everyone was asked once. For a meeting the round starts again, without the people who said no.
      const refused = call.declined ?? [], everyone = duty.length > 0 && duty.every(rep => call.tried.includes(rep.uid));
      if (call.status === 'waiting' && everyone && duty.some(rep => !refused.includes(rep.uid))) setCall(call, { tried: refused });
      if (!everyone || duty.some(rep => !refused.includes(rep.uid))) continue;
    }
    if (!duty.length) missed(call, 'nobody');
    else if (duty.every(rep => call.tried.includes(rep.uid))) missed(call, 'no-answer');
    else if (waited >= patience(call) && (queueMode || call.status === 'waiting')) missed(call, 'timeout');
  }

  calls.filter(inLine).forEach((call, index) => { if (call.position !== index + 1) setCall(call, { position: index + 1 }); });
  return { ...changes, open: calls.filter(isOpen), all: calls };
}
