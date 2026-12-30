import { test } from 'node:test';
import assert from 'node:assert/strict';
import { milestoneVariance, slipText, gateSnapName, gateSnapRef, approvalPlan, approvalSummary, approvalOps, approvalUndo, approvalSnapName } from '../js/gates-model.js';
import { exceptions } from '../js/variance-model.js';

const ph = (id, item, end, extra = {}) => ({ id, item_id: item, name_ar: 'معلم ' + id, is_milestone: true, start_date: end, end_date: end, status: 'not_started', ...extra });
const mem = (p) => ({ entity: 'phase', row_id: p.id, data: p });

test('S6: انزياح المعالم والمتأخر بعتبة الجدول القائمة', () => {
  const base = [mem(ph('m1', 'w1', '2027-03-01')), mem(ph('m2', 'w1', '2027-06-01')), mem(ph('m3', 'w2', '2027-02-01')),
    { entity: 'phase', row_id: 'p9', data: { id: 'p9', is_milestone: false, end_date: '2027-01-01' } }];
  const live = [ph('m1', 'w1', '2027-03-13'), ph('m2', 'w1', '2027-08-15'), ph('m3', 'w2', '2027-02-01', { status: 'completed' }),
    ph('m4', 'w2', '2026-11-01'), { id: 'p9', item_id: 'w1', end_date: '2027-05-01' }];
  const r = milestoneVariance(base, live, { today: '2026-12-09', tol: { slip_days: 30 }, names: new Map([['w1', 'العمل أ']]) });
  const by = Object.fromEntries(r.map(x => [x.phase_id, x]));
  assert.deepEqual(Object.keys(by).sort(), ['m1', 'm2', 'm3', 'm4'], 'المراحل العادية لا تدخل');
  assert.deepEqual([by.m1.slip, by.m1.tone], [12, 'amber']);
  assert.deepEqual([by.m2.slip, by.m2.tone], [75, 'red'], 'فوق slip_days');
  assert.deepEqual([by.m3.slip, by.m3.tone, by.m3.done], [0, null, true]);
  assert.deepEqual([by.m4.slip, by.m4.late, by.m4.tone], [null, true, 'red'], 'لا خط له لكنه متأخر');
  assert.equal(by.m1.item_name, 'العمل أ');
  assert.deepEqual(r.map(x => x.phase_id).slice(0, 2), ['m2', 'm4'], 'الأحمر أولاً');
  assert.equal(slipText(by.m1), 'انزاح 12 يوماً');
  assert.equal(slipText(by.m4), 'متأخر');
  assert.equal(slipText(by.m3), 'في موعده');
  assert.equal(slipText({ slip: -3, late: false }), 'تقدّم 3 يوماً');
  assert.equal(slipText(null), '');
});

test('S6: اسم لقطة البوابة ومرجعها (مرآة v6_95)', () => {
  const m = ph('m1', 'w1', '2027-03-01');
  assert.equal(gateSnapName(m, 'not_started', 'completed'), 'بوابة معلم: معلم m1');
  assert.deepEqual(gateSnapRef(m, 'not_started', 'completed', '2027-03-05'),
    { event: 'milestone_gate', phase_id: 'm1', from: 'not_started', to: 'completed', planned: '2027-03-01', actual: '2027-03-05' });
  assert.equal(gateSnapRef(m, 'not_started', 'in_progress', '2027-03-05').actual, null);
  const p = { id: 'p1', name_ar: 'بناء', status: 'in_progress' };
  assert.equal(gateSnapName(p, 'not_started', 'in_progress'), 'بوابة مرحلة: بناء (not_started ← in_progress)');
  assert.deepEqual(gateSnapRef(p, 'not_started', 'in_progress'), { event: 'phase_gate', phase_id: 'p1', from: 'not_started', to: 'in_progress' });
});

test('S6: خطة الاعتماد بالنطاق والعمليات والتراجع', () => {
  const full = {
    projects: [
      { id: 'a', plan_lane: 'growth', plan_state: 'proposed', name: 'أ' },
      { id: 'b', plan_lane: 'growth', plan_state: 'approved', name: 'ب' },
      { id: 'c', plan_lane: 'enablers', plan_state: 'proposed', name: 'ج' },
      { id: 'd', plan_state: 'proposed', name: 'خارج الخطة' },
      { id: 'e', plan_lane: 'growth', plan_state: 'proposed', deleted_at: '2026-01-01' }],
    project_phases: [
      { id: 'p1', item_id: 'a', plan_state: 'proposed' }, { id: 'p2', item_id: 'b', plan_state: 'proposed', is_milestone: true },
      { id: 'p3', item_id: 'b', plan_state: 'approved' }, { id: 'p4', item_id: 'c', plan_state: 'proposed', is_milestone: true },
      { id: 'p5', item_id: 'd', plan_state: 'proposed' }]
  };
  const all = approvalPlan(full);
  assert.deepEqual(all.items.map(r => r.id), ['a', 'c']);
  assert.deepEqual(all.phases.map(p => p.id), ['p1', 'p2', 'p4']);
  assert.deepEqual(all.counts, { items: 2, phases: 1, milestones: 2 });
  assert.equal(approvalSummary(all), 'سيُعتمد عملان ومرحلة واحدة ومعلمان.');
  const g = approvalPlan(full, { lane: 'growth' });
  assert.deepEqual([g.items.map(r => r.id), g.phases.map(p => p.id)], [['a'], ['p1', 'p2']], 'مرحلة مقترحة تحت عمل معتمد تُعتمد');
  assert.deepEqual(approvalPlan(full, { itemIds: ['c'] }).items.map(r => r.id), ['c'], 'حصر بما يظهر');
  const none = approvalPlan(full, { lane: 'councils' });
  assert.ok(none.empty);
  assert.equal(approvalSummary(none), 'لا شيء مقترح في هذا النطاق.');
  const sum = (items, phases, milestones) => approvalSummary({ counts: { items, phases, milestones } });
  assert.equal(sum(1, 1, 1), 'سيُعتمد عمل واحد ومرحلة واحدة ومعلم واحد.');
  assert.equal(sum(5, 4, 3), 'سيُعتمد 5 أعمال و4 مراحل و3 معالم.');
  assert.equal(sum(12, 61, 0), 'سيُعتمد 12 عملاً و61 مرحلة.');
  const ops = approvalOps(g);
  assert.deepEqual(ops.map(o => [o.table, o.id, o.patch.plan_state]), [['projects', 'a', 'approved'], ['project_phases', 'p1', 'approved'], ['project_phases', 'p2', 'approved']]);
  assert.deepEqual(approvalUndo(ops).map(o => [o.id, o.patch.plan_state]), [['p2', 'proposed'], ['p1', 'proposed'], ['a', 'proposed']]);
  assert.equal(approvalSnapName(2027, 'محفظة النمو'), 'خط أساس الخطة 2027 · محفظة النمو');
  assert.equal(approvalSnapName(2027), 'خط أساس الخطة 2027 · الخطة كاملة');
});

test('S6: المعالم الحمراء في «خارج التسامح»', () => {
  const ex = exceptions({ ms: [{ item_id: 'w1', name: 'إطلاق', text: '«إطلاق» انزاح 40 يوماً', tone: 'red' }, { item_id: 'w2', text: 'x', tone: 'amber' }], names: new Map([['w1', 'العمل']]) });
  assert.equal(ex.length, 1);
  assert.deepEqual([ex[0].item_id, ex[0].name, ex[0].reasons[0].kind, ex[0].reasons[0].value], ['w1', 'العمل', 'ms', '«إطلاق» انزاح 40 يوماً']);
});

test('approvalPlan: year limits phases to that year', async () => {
  const { approvalPlan } = await import('../js/gates-model.js');
  const full = { projects: [{ id: 1, plan_lane: 'growth', plan_state: 'approved' }],
    project_phases: [{ id: 'a', item_id: 1, plan_state: 'proposed', start_date: '2027-02-01', end_date: '2027-03-01' },
      { id: 'b', item_id: 1, plan_state: 'proposed', start_date: '2028-02-01', end_date: '2028-03-01' },
      { id: 'c', item_id: 1, plan_state: 'proposed', start_date: '2026-11-01', end_date: '2027-01-15' }] };
  const ids = approvalPlan(full, { year: 2027 }).phases.map(p => p.id);
  assert.deepEqual(ids, ['a', 'c']);
  assert.equal(approvalPlan(full, {}).phases.length, 3);
});

test('بطاقات الخطة تُعتمد بلا مسار، وما ليس بطاقة ولا له مسار يبقى خارج الاعتماد', () => {
  const full = { projects: [{ id: 'card', card_type: 'brand', plan_state: 'proposed' }, { id: 'year', import_batch: 'p27-cards-1', plan_state: 'proposed' }, { id: 'loose', plan_state: 'proposed' }],
    project_phases: ['card', 'year', 'loose'].map(i => ({ id: 'g_' + i, item_id: i, end_date: '2027-02-28', plan_state: 'proposed' })) };
  const plan = approvalPlan(full, { year: 2027 });
  assert.deepEqual(plan.items.map(r => r.id), ['card', 'year']);
  assert.deepEqual(plan.phases.map(r => r.id), ['g_card', 'g_year']);
});
