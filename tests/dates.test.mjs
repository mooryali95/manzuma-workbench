import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dualDate, gregorian, hijri, shortDate } from '../js/dates.js';

test('التاريخ المزدوج: ميلادي ثم هجري', () => {
  assert.equal(gregorian('2026-10-09'), '9 أكتوبر 2026');
  assert.match(hijri('2026-10-09'), /^\d+ \S+ \S* ?1448هـ$/);
  assert.match(dualDate('2026-10-09'), /^9 أكتوبر 2026 · .+1448هـ$/);
  assert.equal(shortDate('2026-10-09'), '9 أكتوبر');
});
test('قيم فارغة أو غير صالحة لا تكسر العرض', () => {
  assert.equal(dualDate(null), '');
  assert.equal(dualDate('x'), '');
});

import { riyadhToday, riyadhDay, dayDiff, addDays } from '../js/dates.js';
test('v6.58: يوم الرياض مستقل عن منطقة الجهاز', () => {
  /* 01:30 الرياض يوم 2 ديسمبر = 22:30 UTC يوم 1 ديسمبر */
  const t = Date.parse('2026-12-01T22:30:00Z');
  assert.equal(riyadhToday(t), '2026-12-02');
  assert.equal(riyadhToday(Date.parse('2026-12-01T20:59:00Z')), '2026-12-01');
  assert.equal(riyadhDay('2026-12-01T22:30:00Z'), '2026-12-02');
  assert.equal(riyadhDay('2026-11-30'), '2026-11-30');
  assert.equal(dayDiff('2026-11-30', '2026-12-02'), 2);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});
