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
