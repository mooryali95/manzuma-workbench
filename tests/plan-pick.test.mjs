/* اختبارات اختيار الخطة (v6.36). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { norm, tokens, similarity, rankPlans } from '../js/plan-pick.js';

const PLANS = [
  { id: 'a', name: 'مشروع الرواد - ألبانيا', task_count: 78, overall_pct: 49 },
  { id: 'b', name: 'بناء الأهلية — اليتيم · الندوة', task_count: 6, overall_pct: 0 },
  { id: 'c', name: 'CMO — WBS', task_count: 84, overall_pct: 0 },
  { id: 'd', name: 'بناء الأهلية — الشباب · مكين', task_count: 6, overall_pct: 0 },
  { id: 'e', name: 'أيتام ألبانيا 2027', task_count: 3, overall_pct: 0 }
];

test('التطبيع والكلمات', () => {
  assert.equal(norm('الأهلية — اليتيمـــة'), 'الاهليه اليتيمه');
  assert.deepEqual(tokens('مشروع الرواد - ألبانيا'), ['رواد', 'بانيا']);   /* «ال» تُحذف من الطرفين فالمقارنة متسقة */
});

test('التشابه: الكلمات المشتركة، والجذع المشترك', () => {
  assert.equal(similarity('أيتام ألبانيا', 'مشروع الرواد - ألبانيا'), 0.5);
  assert.equal(similarity('أيتام ألبانيا', 'أيتام ألبانيا 2027'), 1);
  assert.equal(similarity('', 'x'), 0);
});

test('الترتيب: المقترحة أولاً، والمربوطة بغيره آخراً، والحالية في الأعلى', () => {
  const r = rankPlans(PLANS, { item: { name: 'أيتام ألبانيا', planner_project_id: 'c' }, context: ['الأيتام', 'بناء الأهلية'],
    linkedBy: new Map([['d', 'رواد الشباب']]) });
  assert.deepEqual(r.suggested.map(x => x.plan.id), ['e', 'a']);
  assert.equal(r.others[0].plan.id, 'c');
  assert.equal(r.others[0].current, true);
  assert.equal(r.others[r.others.length - 1].plan.id, 'd');
  assert.equal(r.others[r.others.length - 1].linkedTo, 'رواد الشباب');
});

test('البحث يلغي الاقتراح ويصفّي بالاسم', () => {
  const r = rankPlans(PLANS, { item: { name: 'أيتام ألبانيا' }, q: 'الاهليه' });
  assert.deepEqual(r.suggested, []);
  assert.deepEqual(r.others.map(x => x.plan.id).sort(), ['b', 'd']);
});
