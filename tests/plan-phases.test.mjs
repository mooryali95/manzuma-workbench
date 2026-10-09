/* اختبارات استيراد الخطة كمراحل أساسية — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planToPhases, planOverview } from '../js/plan-phases.js';

const T = (wbs, name, level, start, finish, percent, o = {}) => ({ wbs, name, level, start, finish, percent, ...o });
const TODAY = '2026-10-08';
const plan = { id: 'pl1', name: 'خطة', tasks: [
  T('1', 'التحليل', 0, '2026-08-01', '2026-09-15', 100),
  T('1.1', 'مقابلات', 1, '2026-08-01', '2026-08-20', 100, { duration: 15 }),
  T('1.2', 'توثيق', 1, '2026-08-21', '2026-09-15', 100, { duration: 18 }),
  T('2', 'البناء', 0, '2026-09-16', '2026-12-15', 20),
  T('2.1', 'الواجهة', 1, '2026-09-16', '2026-10-01', 50, { duration: 12, critical: true }),
  T('2.2', 'الخادم', 1, '2026-10-01', '2026-12-15', 10, { duration: 50 }),
  T('2.3', 'إطلاق تجريبي', 1, '2026-11-01', '2026-11-01', 0, { milestone: true }),
  T('3', 'الإطلاق', 0, '2026-12-20', '2026-12-20', 0, { milestone: true })
]};

test('كل مهمة في المستوى الأعلى تصبح مرحلة أساسية، والمعلم الأعلى يُلحق بسابقتها', () => {
  const ph = planToPhases(plan, 'item1', TODAY);
  assert.deepEqual(ph.map(p => p.name_ar), ['التحليل', 'البناء']);
  assert.equal(ph[0].status, 'completed');
  assert.equal(ph[0].progress, 100);
  assert.equal(ph[1].start_date, '2026-09-16');
  assert.equal(ph[1].end_date, '2026-12-15');
  assert.deepEqual(ph[1]._milestones.map(m => m.name), ['إطلاق تجريبي', 'الإطلاق']);
  assert.ok(ph.every(p => p._from_plan && p.item_id === 'item1'));
});

test('مهمة حرجة متأخرة تجعل المرحلة متعثرة', () => {
  const ph = planToPhases(plan, 'item1', TODAY);
  assert.equal(ph[1].status, 'blocked');
  assert.equal(ph[1]._critLate, 1);
  assert.equal(ph[1].progress, Math.round((50 * 12 + 10 * 50) / 62));
});

test('نظرة الخطة: الإنجاز الموزون، المعلم القادم، والمتأخرات مرتبة بالحرجة', () => {
  const o = planOverview(plan, TODAY);
  assert.equal(o.taskCount, 6);
  assert.equal(o.late.length, 1);
  assert.equal(o.late[0].critical, true);
  assert.equal(o.nextMilestone.name, 'إطلاق تجريبي');
  assert.equal(o.health, 'blocked');
  assert.equal(o.end, '2026-12-20');
});

test('خطة مسطحة بلا ملخصات: كل مهمة مرحلة، وخطة فارغة بلا مراحل', () => {
  const flat = { tasks: [T('1', 'أ', 0, '2026-11-01', '2026-11-30', 0), T('2', 'ب', 0, '2026-12-01', '2026-12-30', 0)] };
  const ph = planToPhases(flat, 'x', TODAY);
  assert.equal(ph.length, 2);
  assert.equal(ph[0].status, 'not_started');
  assert.deepEqual(planToPhases({ tasks: [] }, 'x', TODAY), []);
});

test('المتجر: العنصر المربوط تأتي مراحله من الخطة، وغير المربوط من الورشة', async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  globalThis.document ??= { hidden: false, addEventListener() {} };
  const { Store } = await import('../js/store.js');
  const data = { councils: [{ id: 'council_manzuma', name_ar: 'منظومة' }],
    portfolios: [{ id: 'p1' }], concepts: [{ id: 'k1', portfolio_id: 'p1' }], products: [], initiatives: [],
    projects: [{ id: 'a', name: 'مربوط', parent_id: 'k1', planner_project_id: 'pl1' }, { id: 'b', name: 'يدوي', parent_id: 'k1' }],
    project_phases: [{ id: 'f1', item_id: 'a', name_ar: 'قديمة' }, { id: 'f2', item_id: 'b', name_ar: 'يدوية' }],
    formations: [], formation_members: [], formation_entities: [], individuals: [], entities: [] };
  const s = new Store({ loadAll: async () => structuredClone(data), getPlans: async () => new Map([['pl1', plan]]) });
  await s.boot();
  assert.deepEqual(s.phasesOfProject('a').map(p => p.name_ar), ['قديمة']);   /* قبل الاستيراد */
  assert.equal(await s.loadPlanData(true), true);
  assert.deepEqual(s.phasesOfProject('a').map(p => p.name_ar), ['التحليل', 'البناء']);
  assert.deepEqual(s.manualPhasesOf('a').map(p => p.name_ar), ['قديمة']);
  assert.deepEqual(s.phasesOfProject('b').map(p => p.name_ar), ['يدوية']);
  assert.equal(await s.loadPlanData(true), false);   /* لا تغيير */
});
