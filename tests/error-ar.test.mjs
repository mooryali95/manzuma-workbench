import test from 'node:test';
import assert from 'node:assert/strict';
import { errorAr } from '../js/error-ar.js';

test('errorAr: Arabic passes through, English mapped, unknown falls back', () => {
  assert.equal(errorAr(new Error('اختر مشروعاً من رؤية')), 'اختر مشروعاً من رؤية');
  assert.match(errorAr(new Error('Failed to fetch')), /الاتصال/);
  assert.match(errorAr('new row violates row-level security policy'), /صلاحية/);
  assert.match(errorAr({ message: 'HTTP 502' }), /غير متاحة/);
  assert.equal(errorAr(new Error('xyz qqq')), 'تعذّر إتمام العملية. أعد المحاولة.');
  assert.equal(errorAr(null, 'تعذّر الحفظ'), 'تعذّر الحفظ');
  assert.doesNotMatch(errorAr(new Error('TypeError: x is undefined')), /[A-Za-z]/);
});
