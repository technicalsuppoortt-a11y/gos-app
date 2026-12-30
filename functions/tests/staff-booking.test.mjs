import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingPhone, staffBookingDecision } from '../policy.js';

const booking = { id: 'a', calendarId: 'c', start: '2030-01-07T10:00:00Z', duration: 30, status: 'Confirmed', date: '2030-01-07' };
const now = Date.parse(booking.start) - 60000;
const page = { active: true, free: true, duration: 30, availability: [{ enabled: true, day: 1, start: '09:00', end: '17:00' }] };
for (const options of [{ requireApproval: true }, { free: false }, {}]) {
  test('staff approval survives edits ' + JSON.stringify(options), () => {
    const calendar = { ...page, ...options };
    const previous = { ...booking, status: 'Pending', automationResult: { passed: false } };
    const decide = (next, old) => staffBookingDecision(calendar, next, [], old, now);
    assert.deepEqual(decide(booking, previous), { status: 'Confirmed', failure: null });
    assert.equal(decide(previous, booking).status, 'Confirmed');
    assert.equal(decide({ ...booking, start: '2030-01-07T11:00:00Z' }, previous).status, 'Pending');
    assert.equal(decide(booking, undefined).status, calendar.requireApproval || !calendar.free ? 'Pending' : 'Confirmed');
    assert.equal(decide({ ...booking, status: 'Canceled' }, booking).status, 'Canceled');
  });
}

test('unchanged approval checks only past and conflicts', () => {
  const calendar = { ...page, minNotice: 60, maxAdvanceBooking: 0, dailyLimit: 0, availability: [] };
  const decide = (rows, clock = now) => staffBookingDecision(calendar, booking, rows, booking, clock).failure;
  assert.equal(decide([booking]), null);
  assert.match(decide([{ ...booking, id: 'b' }]), /already booked/);
  assert.match(decide([], now + 61000), /past/);
  for (const change of [{ duration: 45 }, { calendarId: 'd' }, { start: '2030-01-07T11:00:00Z' }]) {
    assert.ok(staffBookingDecision(calendar, { ...booking, ...change }, [], booking, now).failure);
  }
});

test('staff phone normalization accepts national and international forms only with a valid explicit code', () => {
  for (const whatsapp of ['010 1234 5678', '٠١٠١٢٣٤٥٦٧٨', '0020-10-12345678', '+201012345678']) {
    assert.deepEqual(bookingPhone({ defaultCountryCode: '20' }, { whatsapp }), { whatsapp: '+201012345678' });
  }
  assert.deepEqual(bookingPhone({ hostTimezone: 'Africa/Cairo' }, { whatsapp: '01012345678' }), {});
  assert.deepEqual(bookingPhone({ defaultCountryCode: '+20' }, { whatsapp: '01012345678' }), {});
  assert.deepEqual(bookingPhone({ defaultCountryCode: '20' }, { whatsapp: '123' }), {});
});
