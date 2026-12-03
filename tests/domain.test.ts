import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreLead, validateSlot, candidateSlots, chunkText, normalizeVector } from '../lib/domain';

const now = new Date('2026-10-28T00:00:00Z');
const basicLead = { name: 'Ahmed Demo', email: 'ahmed@example.test' };

test('lead qualification: minimal contact earns 20 and is unqualified', () => {
  const result = scoreLead(basicLead);
  assert.equal(result.score, 20);
  assert.equal(result.qualificationStatus, 'unqualified');
  assert.equal(result.criteria.filter(c => c.matched).length, 1);
});

test('lead qualification: budget threshold changes score by exactly 25', () => {
  assert.equal(scoreLead({ ...basicLead, budget: 1999 }).score, 20);
  assert.equal(scoreLead({ ...basicLead, budget: 2000 }).score, 45);
});

test('lead qualification: score 65 qualifies while score 60 does not', () => {
  assert.equal(scoreLead({ ...basicLead, serviceInterest: 'CRM automation', budget: 2000 }).score, 65);
  assert.equal(scoreLead({ ...basicLead, serviceInterest: 'CRM automation', budget: 2000 }).qualificationStatus, 'qualified');
  assert.equal(scoreLead({ ...basicLead, company: 'Fictional Retail', budget: 2000 }).score, 60);
  assert.equal(scoreLead({ ...basicLead, company: 'Fictional Retail', budget: 2000 }).qualificationStatus, 'unqualified');
});

test('lead qualification: all documented criteria total 100', () => {
  const result = scoreLead({ ...basicLead, company: 'Fictional Retail', serviceInterest: 'AI support', budget: 2000, timeline: '30 days', phone: '+966500000000' });
  assert.equal(result.score, 100);
  assert.equal(result.criteria.reduce((sum, criterion) => sum + criterion.points, 0), 100);
});

test('lead qualification: whitespace company does not earn points', () => {
  assert.equal(scoreLead({ ...basicLead, company: '   ', serviceInterest: '\t' }).score, 20);
});

test('scheduling: Riyadh Sunday 09:00 converts to UTC and honors duration', () => {
  assert.deepEqual(validateSlot('2026-11-01T09:00:00+03:00', 'discovery', now), {
    startsAt: '2026-11-01T06:00:00.000Z', endsAt: '2026-11-01T06:30:00.000Z',
  });
});

test('scheduling: last discovery at 16:30 is valid; consultation would exceed office hours', () => {
  assert.equal(validateSlot('2026-11-01T16:30:00+03:00', 'discovery', now).endsAt, '2026-11-01T14:00:00.000Z');
  assert.throws(() => validateSlot('2026-11-01T16:30:00+03:00', 'consultation', now), /Sunday–Thursday/);
});

test('scheduling: Friday and Saturday appointments are rejected', () => {
  for (const day of ['2026-10-30', '2026-10-31']) assert.throws(() => validateSlot(`${day}T10:00:00+03:00`, 'discovery', now), /Sunday–Thursday/);
});

test('scheduling: past, outside office hours, and off-grid timestamps are rejected', () => {
  assert.throws(() => validateSlot('2026-10-27T10:00:00+03:00', 'discovery', now), /future/);
  for (const timestamp of ['2026-11-01T08:30:00+03:00', '2026-11-01T17:00:00+03:00', '2026-11-01T10:15:00+03:00', '2026-11-01T10:00:01+03:00']) {
    assert.throws(() => validateSlot(timestamp, 'discovery', now), /Sunday–Thursday/);
  }
  assert.throws(() => validateSlot('not-a-date', 'discovery', now), /Invalid/);
});

test('scheduling: future weekday returns 16 discovery or 15 consultation slots', () => {
  const discovery = candidateSlots('2026-11-01', 'discovery', now);
  const consultation = candidateSlots('2026-11-01', 'consultation', now);
  assert.equal(discovery.length, 16);
  assert.equal(consultation.length, 15);
  assert.equal(new Set(discovery.map(slot => slot.startsAt)).size, 16);
  assert.ok(discovery.every(slot => new Date(slot.endsAt).valueOf() - new Date(slot.startsAt).valueOf() === 30 * 60000));
});

test('scheduling: no candidate slots on weekend or past date', () => {
  assert.deepEqual(candidateSlots('2026-10-30', 'discovery', now), []);
  assert.deepEqual(candidateSlots('2026-10-27', 'discovery', now), []);
});

test('scheduling: malformed calendar dates must be rejected', () => {
  for (const day of ['bad', '2027-02-29', '2026-11-31', '2026-13-01', '2026-11-00']) {
    assert.throws(() => candidateSlots(day, 'discovery', now), `Invalid date ${day} must not silently roll over.`);
  }
});

test('knowledge chunks: normalize line endings, strip NUL, and ignore empty text', () => {
  assert.deepEqual(chunkText('  Hello\r\nworld\u0000  '), ['Hello\nworld']);
  assert.deepEqual(chunkText(' \r\n '), []);
});

test('knowledge chunks: overlapping chunks preserve every source character', () => {
  const text = '0123456789'.repeat(37);
  const chunks = chunkText(text, 100, 20);
  assert.equal(chunks[0], text.slice(0, 100));
  assert.ok(chunks.every(chunk => chunk.length <= 100));
  assert.ok(chunks.slice(1).every((chunk, i) => chunks[i].slice(-20) === chunk.slice(0, 20)));
  assert.equal(chunks[0] + chunks.slice(1).map(chunk => chunk.slice(20)).join(''), text);
});

test('knowledge chunks: unsafe overlap and size combinations are rejected', () => {
  for (const [size, overlap] of [[99, 0], [100, -1], [100, 100], [100, 101]]) assert.throws(() => chunkText('text', size, overlap), /Invalid/);
});

test('embedding: 768-dimensional vectors normalize to unit magnitude', () => {
  const values = Array.from({ length: 768 }, (_, i) => i + 1);
  const normalized = normalizeVector(values);
  assert.equal(normalized.length, 768);
  assert.ok(Math.abs(Math.sqrt(normalized.reduce((sum, value) => sum + value * value, 0)) - 1) < 1e-12);
  assert.ok(Math.abs(normalized[7] / normalized[3] - 2) < 1e-12);
});

test('embedding: wrong dimensions, zero norm, NaN, and Infinity are rejected', () => {
  assert.throws(() => normalizeVector([1, 2]), /768/);
  assert.throws(() => normalizeVector(Array(768).fill(0)), /empty/);
  assert.throws(() => normalizeVector(Array(768).fill(Number.NaN)), /finite/);
  assert.throws(() => normalizeVector(Array(768).fill(Number.POSITIVE_INFINITY)), /finite/);
});
