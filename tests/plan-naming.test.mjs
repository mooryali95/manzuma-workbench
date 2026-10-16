import test from 'node:test';
import assert from 'node:assert/strict';
import { planNameFor } from '../js/plan-naming.js';

test('planNameFor names plans in proper Arabic', () => {
  assert.equal(planNameFor('projects', 'باء'), 'خطة مشروع باء');
  assert.equal(planNameFor('initiatives', 'مبادرة التحول'), 'خطة مبادرة التحول');
  assert.equal(planNameFor('products', '  منصة   سند '), 'خطة منتج منصة سند');
  assert.equal(planNameFor('projects', 'خطة الإطلاق'), 'خطة الإطلاق');
  assert.equal(planNameFor('', 'س'), 'خطة س');
  assert.equal(planNameFor('projects', ''), 'خطة جديدة');
  assert.ok(planNameFor('projects', 'x'.repeat(300)).length <= 120);
});
