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

/** On duty: available, reporting in, inside their shift, and allowed to take calls. They may still be busy. */
export function onDuty(rep, desk, now) {
  return rep.status === 'available' && rep.receiving !== false && shareOf(rep) > 0
    && now - (rep.lastSeen ?? 0) < REP_SILENT_MS
    && (desk.useShifts === false || withinSchedule(rep.shift, now));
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

  const live = new Set(calls.filter(call => call.status === 'live').map(call => call.repUid));
  const free = rep => onDuty(rep, desk, now) && !rep.wrapUp && !live.has(rep.uid);

  if (!queueMode) {
    for (const call of calls) {
      if (call.status !== 'ringing') continue;
      const [uid, ...others] = call.ringing;
      const rep = repOf(uid);
      if (!others.length && rep && free(rep) && now < call.ringUntil) continue;
      // More than one name here means the account has just switched from ringing everyone to taking turns.
      setCall(call, { status: 'waiting', ringing: [], ...(others.length ? {} : { tried: [...new Set([...call.tried, uid])] }) });
    }
  }

  for (const call of calls) {
    if (!inLine(call)) continue;
    if (queueMode) {
      const ringing = reps.filter(rep => free(rep) && !call.tried.includes(rep.uid)).map(rep => rep.uid).sort();
      const status = ringing.length ? 'ringing' : 'waiting';
      if (status !== call.status || ringing.join() !== [...call.ringing].sort().join()) {
        setCall(call, { status, ringing, ringUntil: lineSince(call) + desk.waitSeconds * 1000 });
      }
      continue;
    }
    if (call.status === 'ringing') continue;
    const taken = new Set(calls.flatMap(item => item.status === 'ringing' ? item.ringing : []));
    // Everyone keeps a running position. A bigger share moves a person back by less after each call, so it
    // comes round to them sooner. People who have just come on duty start level with the others.
    const place = rep => Math.max(rep.turn ?? 0, changes.turn);
    const [next] = reps.filter(rep => free(rep) && !taken.has(rep.uid) && !call.tried.includes(rep.uid))
      .sort((a, b) => place(a) - place(b) || (a.lastOffered ?? 0) - (b.lastOffered ?? 0) || a.uid.localeCompare(b.uid));
    if (!next) continue;
    changes.turn = place(next);
    setRep(next, { turn: place(next) + 100 / shareOf(next), lastOffered: now });
    setCall(call, { status: 'ringing', ringing: [next.uid], ringUntil: now + desk.ringSeconds * 1000 });
  }

  const duty = reps.filter(rep => onDuty(rep, desk, now));
  for (const call of calls) {
    if (!inLine(call)) continue;
    if (!duty.length) missed(call, 'nobody');
    else if (duty.every(rep => call.tried.includes(rep.uid))) missed(call, 'no-answer');
    else if (now - lineSince(call) >= desk.waitSeconds * 1000 && (queueMode || call.status === 'waiting')) missed(call, 'timeout');
  }

  calls.filter(inLine).forEach((call, index) => { if (call.position !== index + 1) setCall(call, { position: index + 1 }); });
  return { ...changes, open: calls.filter(isOpen), all: calls };
}
