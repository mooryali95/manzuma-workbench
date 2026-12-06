import test from 'node:test';
import assert from 'node:assert/strict';
import { stampTime, dualDate } from '../js/dates.js';
import { stampAr } from '../js/offline.js';

const now = Date.parse('2026-10-09T12:00:00Z'); // 3:00 م بتوقيت الرياض

test('stampTime: نفس اليوم → «اليوم» ثم الساعة', () => {
  const s = stampTime('2026-10-09T12:12:00Z', now);
  assert.match(s, /^اليوم 3:12/);
  assert.ok(!s.includes('2026'));
});

test('stampTime: يوم آخر → ميلادي ثم هجري ثم الساعة', () => {
  const s = stampTime('2026-10-08T12:12:00Z', now);
  assert.ok(s.startsWith(dualDate('2026-10-08')), s);
  assert.match(s, /هـ · 3:12/);
  assert.ok(s.indexOf('أكتوبر') < s.indexOf('هـ'));
});

test('stampTime: حدّ منتصف الليل بتوقيت الرياض', () => {
  assert.ok(!stampTime('2026-10-08T20:59:00Z', now).startsWith('اليوم')); // 11:59 م أمس
  assert.ok(stampTime('2026-10-08T21:01:00Z', now).startsWith('اليوم'));  // 12:01 ص اليوم
});

test('stampTime: قيمة فارغة أو غير صالحة → ""', () => {
  assert.equal(stampTime(null, now), '');
  assert.equal(stampTime('x', now), '');
});

test('offline.stampAr يمرّ عبر dates.js', () => {
  assert.equal(stampAr('2026-10-09T12:12:00Z', now), stampTime('2026-10-09T12:12:00Z', now));
});
