import { test } from 'node:test';
import assert from 'node:assert/strict';
import { count, verb, days } from '../js/ar.js';

test('العدد والمعدود: صفر، واحد، مثنى، 3–10، 11+', () => {
  assert.equal(count(0, 'concept'), 'لا مفاهيم');
  assert.equal(count(1, 'concept'), 'مفهوم واحد');
  assert.equal(count(1, 'initiative'), 'مبادرة واحدة');
  assert.equal(count(2, 'concept'), 'مفهومان');
  assert.equal(count(6, 'project'), '6 مشاريع');
  assert.equal(count(14, 'project'), '14 مشروعاً');
  assert.equal(count(4, 'formation'), '4 تشكيلات');
  assert.equal(count(103, 'task'), '103 مهام');
  assert.equal(count(111, 'decision'), '111 قراراً');
});

test('صيغ مخصصة وصيغة الفعل', () => {
  assert.equal(count(3, ['مسار أحمر', 'مساران أحمران', 'مسارات حمراء', 'مساراً أحمر']), '3 مسارات حمراء');
  assert.equal(`${count(2, 'capture')} ${verb(2, ['يحتاج', 'يحتاجان', 'تحتاج'])}`, 'التقاطان يحتاجان');
  assert.equal(verb(1, ['يحتاج', 'يحتاجان', 'تحتاج']), 'يحتاج');
});

test('الأيام', () => {
  assert.equal(days(0), 'اليوم');
  assert.equal(days(1), 'يوم واحد');
  assert.equal(days(2), 'يومين');
  assert.equal(days(7), '7 أيام');
  assert.equal(days(171), '171 يوماً');
});

test('v6.71: الكيان والنوع', () => {
  assert.equal(count(1, 'org'), 'كيان واحد');
  assert.equal(count(2, 'org'), 'كيانان');
  assert.equal(count(3, 'org'), '3 كيانات');
  assert.equal(count(11, 'org'), '11 كياناً');
  assert.equal(count(2, 'kind'), 'نوعان');
  assert.equal(count(5, 'kind'), '5 أنواع');
  assert.equal(count(12, 'kind'), '12 نوعاً');
});
