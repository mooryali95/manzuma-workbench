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

import { errorDetail, errorArDetail, SCHEMA_HINT } from '../js/error-ar.js';
test('errorArDetail: البادئة العربية ثم الرمز والرسالة، وتلميح PGRST204 للمالك، بلا أسرار', () => {
  const e = { code: 'PGRST204', message: "Could not find the 'close_note' column of 'wb_items' in the schema cache" };
  const s = errorArDetail(e, 'تعذّر الإغلاق');
  assert.ok(s.startsWith('تعذّر الإغلاق — PGRST204: Could not find'), s);
  assert.ok(!s.includes(SCHEMA_HINT));
  assert.ok(errorArDetail(e, 'تعذّر الإغلاق', { owner: true }).endsWith(SCHEMA_HINT));
  assert.ok(!errorDetail({ message: 'bad token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc' }).includes('eyJ'));
  assert.equal(errorArDetail('رسالة عربية', 'تعذّر'), 'تعذّر — رسالة عربية');
  assert.equal(errorArDetail(null, 'تعذّر'), 'تعذّر');
});
