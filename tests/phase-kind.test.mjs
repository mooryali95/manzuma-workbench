import test from 'node:test';
import assert from 'node:assert/strict';
import { inferKind, phaseKindOf, phaseKind, isKind, kindOptions, kindChip, PHASE_KINDS } from '../js/phase-kind.js';

test('S1: الأنواع الست كما في «الجدول الزمني 2027»', () => {
  assert.deepEqual(Object.keys(PHASE_KINDS), ['design', 'build', 'operate', 'continuous', 'cmo', 'emo']);
  assert.equal(kindOptions()[0].value, '');
  assert.equal(kindOptions().length, 7);
});

test('S1: الاستنتاج من الاسم بالأخص أولاً، والمجهول null', () => {
  assert.equal(inferKind('التصميم'), 'design');
  assert.equal(inferKind('تصميم البناء'), 'design');
  assert.equal(inferKind('بناء المنصة'), 'build');
  assert.equal(inferKind('الإطلاق والتشغيل'), 'operate');
  assert.equal(inferKind('تقرير ربعي مستمر'), 'continuous');
  assert.equal(inferKind('CMO'), 'cmo');
  assert.equal(inferKind('مرحلة emo للتشغيل'), 'emo');
  assert.equal(inferKind('الدفعة الأولى'), null);
  assert.equal(inferKind(''), null);
  assert.equal(inferKind(null), null);
});

test('S1: المصرَّح به يغلب، والقيمة غير الصالحة تُتجاهل', () => {
  assert.deepEqual(phaseKindOf({ kind: 'operate', name_ar: 'التصميم' }), { kind: 'operate', source: 'set' });
  assert.deepEqual(phaseKindOf({ kind: 'bogus', name_ar: 'التصميم' }), { kind: 'design', source: 'inferred' });
  assert.deepEqual(phaseKindOf({ name: 'Build' }), { kind: 'build', source: 'inferred' });
  assert.deepEqual(phaseKindOf({ name_ar: 'أخرى' }), { kind: null, source: null });
  assert.equal(phaseKind({}), null);
  assert.equal(isKind('toString'), false);
});

test('S1: الشارة برمز اللون، و«؟» للمستنتج، ولا شيء للمجهول', () => {
  assert.match(kindChip({ kind: 'cmo' }), /data-kind="cmo".*var\(--ph-cmo\).*>CMO</);
  assert.match(kindChip({ name_ar: 'التصميم' }), />تصميم؟</);
  assert.equal(kindChip({ name_ar: 'س' }), '');
});
