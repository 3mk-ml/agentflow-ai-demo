import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leadSchema, bookingSchema } from '../services/business';

test('lead form validation: blank optional fields stay absent and email is normalized', () => {
  const parsed = leadSchema.parse({ name: ' Ahmed ', email: 'AHMED@EXAMPLE.COM', budget: '', company: '', phone: '', timeline: '' });
  assert.equal(parsed.name, 'Ahmed');
  assert.equal(parsed.email, 'ahmed@example.com');
  assert.equal(parsed.budget, undefined);
  assert.equal(parsed.company, undefined);
  assert.equal(parsed.phone, undefined);
  assert.equal(parsed.timeline, undefined);
});

test('lead form validation: malformed email and negative budget are rejected', () => {
  assert.equal(leadSchema.safeParse({ name: 'Ahmed', email: 'invalid-email' }).success, false);
  assert.equal(leadSchema.safeParse({ name: 'Ahmed', email: 'ahmed@example.test', budget: -1 }).success, false);
});

test('booking input validation: offset timestamps accepted; malformed IDs and types rejected', () => {
  assert.equal(bookingSchema.safeParse({ startsAt: '2026-11-01T09:00:00+03:00', type: 'discovery' }).success, true);
  assert.equal(bookingSchema.safeParse({ startsAt: 'tomorrow', type: 'discovery' }).success, false);
  assert.equal(bookingSchema.safeParse({ startsAt: '2026-11-01T09:00:00+03:00', type: 'unknown' }).success, false);
  assert.equal(bookingSchema.safeParse({ leadId: 'not-a-uuid', startsAt: '2026-11-01T09:00:00+03:00' }).success, false);
});
