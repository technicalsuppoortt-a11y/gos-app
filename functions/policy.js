import { agencyBillingOwnerId } from './agency-billing.js';
import { metaMessagingWindow } from './meta-messaging-window.js';

export function mayManageUser(actor, target) {
  if (target.id === actor.uid || target.role === 'SUPER_ADMIN') return false;
  if (target.accountType === 'agency' && actor.role === 'ADMIN') {
    return target.role === 'USER' && agencyBillingOwnerId(target) === actor.uid;
  }
  if (target.role === 'ADMIN' && actor.role === 'ADMIN') {
    return Boolean(actor.uid && target.parentAdminId === actor.uid);
  }
  return actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN' && target.role === 'USER';
}
export function maySend({ lead, conversation, integration, ai = false }) {
  if (lead.optedOut || ['STOPPED_INELIGIBLE', 'HUMAN_HANDOFF'].includes(lead.followUpState) && ai) return { allowed: false, reason: 'Automation is paused or the contact is ineligible.' };
  if (ai && (conversation.takenOver || conversation.aiMode === 'off')) return { allowed: false, reason: 'A human owns this conversation.' };
  if (lead.optedOut) return { allowed: false, reason: 'This contact opted out.' };
  if (integration?.status !== 'CONNECTED') return { allowed: false, reason: 'Connect this channel before sending.' };
  const channel = conversation.channel;
  if (channel === 'whatsapp' && !lead.hasWhatsAppConsent) return { allowed: false, reason: 'WhatsApp opt-in is required.' };
  if (channel === 'email' && !lead.hasEmailConsent) return { allowed: false, reason: 'Email consent is required.' };
  const window = metaMessagingWindow(channel, conversation.lastInboundAt || conversation.last_inbound_at);
  if (!window.allowed) return { allowed: false, reason: channel === 'whatsapp'
    ? 'An approved WhatsApp template is required outside a verified service window.'
    : 'Free-text replies require an open messaging window. Wait for a new customer message.' };
  return { allowed: true };
}

export function bookingSlotBuffersMs(page) {
  const rawBefore = page?.bufferBefore ?? page?.bufferTime ?? 0;
  const rawAfter = page?.bufferAfter ?? page?.bufferTime ?? 0;
  const before = Number.isFinite(Number(rawBefore)) && Number(rawBefore) > 0 ? Number(rawBefore) * 60000 : 0;
  const after = Number.isFinite(Number(rawAfter)) && Number(rawAfter) > 0 ? Number(rawAfter) * 60000 : 0;
  return { before, after };
}

export function bookingSlotOverlaps(candidateStartMs, candidateDurationMin, existingStartMs, existingDurationMin, bufferBeforeMs = 0, bufferAfterMs = 0) {
  if (!Number.isFinite(candidateStartMs) || !Number.isFinite(existingStartMs)) return false;
  const candidateEndMs = candidateStartMs + Number(candidateDurationMin) * 60000;
  const existingEndMs = existingStartMs + Number(existingDurationMin) * 60000;
  // Half-open interval overlap in UTC epoch ms (when buffers are 0: existingStart < candidateEnd && existingEnd > candidateStart).
  return candidateStartMs < existingEndMs + bufferAfterMs && candidateEndMs + bufferBeforeMs > existingStartMs;
}

function bookingConflict(page, booking, existing) {
  const start = Date.parse(booking.start), duration = Number(booking.duration);
  const records = existing.filter(row => row.id !== booking.id && row.status !== 'Canceled');
  const { before, after } = bookingSlotBuffersMs(page);
  const overlaps = records.filter(row =>
    bookingSlotOverlaps(start, duration, Date.parse(row.start), Number(row.duration), before, after),
  );
  if (overlaps.some(row => row.calendarId !== booking.calendarId) || overlaps.length >= (page.groupCapacity ?? 1)) return 'This time is already booked. Choose another slot.';
  return null;
}

export function bookingPhone({ defaultCountryCode: code }, booking) {
  if (!/^[1-9][0-9]{0,2}$/.test(code)) return {};
  const digits = String(booking.whatsapp || booking.phone || booking.customAnswers?.whatsapp || '')
    .replace(/[٠-٩۰-۹]/g, d => d.charCodeAt(0) % 16)
    .replace(/[\s().-]/g, '').replace(/^0(?=[1-9])/, code).replace(/^(?:\+|00)/, '');
  return /^[1-9][0-9]{7,14}$/.test(digits) ? { whatsapp: '+' + digits } : {};
}

export function staffBookingDecision(page, booking, existing, previous, now = Date.now()) {
  if (booking.status === 'Canceled') return { status: 'Canceled' };
  const sameCalendar = previous?.calendarId === booking.calendarId;
  const unchanged = sameCalendar && Date.parse(previous.start) === Date.parse(booking.start)
    && Number(previous.duration) === Number(booking.duration);
  if (unchanged && (booking.status === 'Confirmed' || previous.status === 'Confirmed')) {
    const failure = Date.parse(booking.start) < now ? 'This time is in the past.' : bookingConflict(page, booking, existing);
    return { status: 'Confirmed', failure };
  }
  const pending = page.requireApproval || !page.free || (sameCalendar && previous.automationResult?.passed === false);
  return { status: pending ? 'Pending' : 'Confirmed', failure: validateBooking(page, booking, existing, now) };
}

export function validateBooking(page, booking, existing, now = Date.now()) {
  const start = Date.parse(booking.start), duration = Number(booking.duration);
  if (!page.active || !Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0 || !(page.durationOptions ?? [page.duration]).includes(duration)) return 'Choose an active calendar and valid duration.';
  if (start < now + (page.minNotice ?? 0) * 60000 || start > now + (page.maxAdvanceBooking ?? 60) * 86400000) return 'This time is outside the booking window.';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: page.hostTimezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(start)).map(part => [part.type, part.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  const time = value => { const [hour, min] = String(value).split(':').map(Number); return hour * 60 + min; };
  const fixed = page.fixedDateRange ?? {};
  if (fixed.start && date < fixed.start || fixed.end && date > fixed.end) return 'This date is outside the calendar date range.';
  const overrides = (page.specificDateAvailability ?? []).filter(row => { const [from, to] = row.date.split('_to_'); return to ? date >= from && date <= to : row.date === date; });
  const weekdayMatches = value => value === day || String(value).toLowerCase() === ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][day];
  const intervals = overrides.length ? overrides : [...(page.availability ?? []).filter(row => row.day === day && row.enabled), ...(page.additionalWeekdayAvailability ?? []).filter(row => weekdayMatches(row.day))];
  if (!intervals.some(row => minute >= time(row.start) && minute + duration <= time(row.end))) return 'This time is outside the configured availability.';
  if ((page.breaks ?? []).some(row => (!row.date || row.date === date) && minute < time(row.end) && minute + duration > time(row.start))) return 'This time overlaps a calendar break.';
  const conflict = bookingConflict(page, booking, existing);
  if (conflict) return conflict;
  const records = existing.filter(row => row.id !== booking.id && row.status !== 'Canceled');
  if (records.filter(row => row.calendarId === booking.calendarId && row.date === date).length >= (page.dailyLimit ?? 100)) return 'The daily booking limit has been reached.';
  if (booking.date !== date) return 'The booking date does not match the calendar timezone.';
  return null;
}
