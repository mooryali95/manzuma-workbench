/* اختبارات طبقة حساب المدار — تشغيل:
   node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveStage, bottleneck, toInitiative, buildOrbit, verdict, nextSteps, ageBand } from '../js/orbit-model.js';

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.document ??= { hidden: false, addEventListener() {} };
const { Store } = await import('../js/store.js');

const NOW = Date.parse('2026-10-08T12:00:00Z');
const ago = (d) => new Date(NOW - d * 86400000).toISOString();
const ini = (o) => ({ decision: null, stage: 'execute', days: 0, sector: 's', ...o });

test('مبادرة بلا معالم ولا مراحل: محطة مقدّرة «تعريف»، وبخطة «تخطيط»', () => {
  assert.deepEqual(resolveStage({}, [], false), { stage: 'define', estimated: true });
  assert.deepEqual(resolveStage({}, [], true), { stage: 'plan', estimated: true });
  assert.deepEqual(resolveStage({ orbit_stage: 'review' }), { stage: 'review', estimated: false });
});

test('مبادرة مكتملة: كل المراحل مكتملة → تسليم، ولا تُحسب في العنق', () => {
  assert.equal(resolveStage({}, [{ status: 'completed' }, { status: 'completed' }]).stage, 'deliver');
  assert.equal(bottleneck([ini({ stage: 'deliver', days: 99 })]), null);
});

test('قرار منتظر: يُستثنى من العنق ويُحسب عمره من تاريخ القرار', () => {
  const it = toInitiative({ id: 1, name: 'س', orbit_stage: 'plan', orbit_stage_at: ago(30),
    orbit_decision: 'اعتماد الميزانية', orbit_decision_at: ago(4) }, { tb: 'projects', sector: 's' }, NOW);
  assert.equal(it.days, 30);
  assert.equal(it.decisionDays, 4);
  assert.equal(bottleneck([it]), null);
});

test('تعادل محطتين في مجموع الأيام: الأكثر مبادرات ثم الأسبق في التدفق', () => {
  assert.equal(bottleneck([ini({ stage: 'review', days: 10 }), ini({ stage: 'plan', days: 5 }), ini({ stage: 'plan', days: 5 })]).stage, 'plan');
  assert.equal(bottleneck([ini({ stage: 'review', days: 10 }), ini({ stage: 'plan', days: 10 })]).stage, 'plan');
});

test('مسار فارغ: يظهر قطاعاً بلا نقاط، والحكم لا ينهار', async () => {
  const data = { councils: [{ id: 'council_manzuma', name_ar: 'منظومة' }, { id: 'c2', name_ar: 'مهر' }],
    portfolios: [{ id: 'p1' }], concepts: [{ id: 'k1', portfolio_id: 'p1' }],
    products: [], initiatives: [], projects: [{ id: 'x', name: 'م', parent_id: 'k1', orbit_stage: 'execute', orbit_stage_at: ago(20) }],
    project_phases: [], formations: [], formation_members: [], formation_entities: [], individuals: [], entities: [] };
  const s = new Store({ loadAll: async () => structuredClone(data) });
  await s.boot();
  const m = buildOrbit(s, { type: 'all' }, NOW);
  assert.equal(m.sectors.length, 2);
  assert.equal(m.sectors.find(x => x.id === 'c2').open, 0);
  assert.equal(m.items.length, 1);
  assert.equal(m.neck.stage, 'execute');
  assert.match(verdict(m), /العنق في «تنفيذ».*مبادرة واقفة 20 يوماً/);
  assert.equal(verdict(buildOrbit(s, { type: 'council', councilId: 'c2' }, NOW)), 'لا مبادرات في هذا المستوى بعد.');
  /* v6.14: الفلتر يُفرغ القوائم لكن حِمل القطاع يبقى على الكل */
  const f = buildOrbit(s, { type: 'all' }, NOW, () => false);
  assert.equal(f.items.length, 0);
  assert.equal(f.total, 1);
  assert.equal(f.sectors.find(x => x.id === 'council_manzuma').open, 1);
  assert.equal(verdict(f), 'لا مبادرات تطابق الفلاتر الحالية.');
});

test('حدود العمر والخطوات الثلاث التالية', () => {
  assert.deepEqual([7, 8, 14, 15].map(ageBand), ['normal', 'medium', 'medium', 'late']);
  const plan = { tasks: [
    { name: 'ملخص', level: 0 }, { name: 'أ', level: 1, start: '2026-11-01', percent: 0 },
    { name: 'ب', level: 1, start: '2026-12-01', percent: 0, critical: true },
    { name: 'ج', level: 1, start: '2026-10-01', percent: 100 }, { name: 'د', level: 1, start: '2026-10-15', percent: 50 },
    { name: 'هـ', level: 1, start: '2027-01-01', percent: 0 } ] };
  assert.deepEqual(nextSteps(plan).map(t => t.name), ['ب', 'د', 'أ']);
});

test('محطات مخصّصة: التقدير بالموضع، والأخيرة تُستثنى من العنق', async () => {
  const { applyStages } = await import('../js/orbit-config.js');
  applyStages([{ key: 'a', label: 'فكرة', sort_order: 1 }, { key: 'b', label: 'بناء', sort_order: 2 },
               { key: 'c', label: 'اختبار', sort_order: 3 }, { key: 'd', label: 'إطلاق', sort_order: 4 }]);
  try {
    assert.equal(resolveStage({}, [], false).stage, 'a');
    assert.equal(resolveStage({}, [], true).stage, 'b');
    assert.equal(resolveStage({}, [{ status: 'in_progress' }]).stage, 'c');
    assert.equal(resolveStage({}, [{ status: 'completed' }]).stage, 'd');
    assert.equal(resolveStage({ orbit_stage: 'review' }).estimated, true);   /* مفتاح محذوف → تقدير */
    assert.equal(bottleneck([ini({ stage: 'd', days: 50 }), ini({ stage: 'b', days: 1 })]).stage, 'b');
    applyStages([{ key: 'a', label: 'س' }]);   /* أقل من الحد الأدنى → الافتراضي */
    assert.equal(resolveStage({ orbit_stage: 'review' }).stage, 'review');
  } finally { applyStages(null); }
});

test('إشارات الخطة: آخر مَعلَم مكتمل يقصّر أيام الوقوف، والحرجة المتأخرة تُعدّ', async () => {
  const { planSignals } = await import('../js/orbit-model.js');
  const plan = { tasks: [
    { name: 'مرحلة', level: 0 },
    { name: 'م1', level: 1, milestone: true, percent: 100, finish: '2026-09-20' },
    { name: 'م2', level: 1, milestone: true, percent: 100, finish: '2026-10-03' },
    { name: 'م3', level: 1, milestone: true, percent: 0, finish: '2026-10-05' },
    { name: 'ح1', level: 1, critical: true, percent: 40, finish: '2026-10-01' },
    { name: 'ح2', level: 1, critical: true, percent: 100, finish: '2026-10-01' },
    { name: 'ح3', level: 1, critical: true, percent: 0, finish: '2026-12-01' } ] };
  const sig = planSignals(plan, NOW);
  assert.deepEqual(sig, { lastMilestone: '2026-10-03', criticalLate: 1 });
  const base = { id: 1, name: 'س', orbit_stage: 'execute', planner_project_id: 'p' };
  assert.equal(toInitiative({ ...base, orbit_stage_at: ago(30) }, { tb: 'projects', sector: 's', planSignal: sig }, NOW).days, 5);
  assert.equal(toInitiative({ ...base, orbit_stage_at: ago(2) }, { tb: 'projects', sector: 's', planSignal: sig }, NOW).days, 2);
  assert.equal(planSignals(null).criticalLate, 0);
});

test('وضع الاجتماع: شريحة لكل قطاع، والفارغة في الآخر', async () => {
  const { meetingSlides } = await import('../js/orbit-model.js');
  const m = { sectors: [{ id: 'a', wip: 1 }, { id: 'b', wip: 5 }, { id: 'c', wip: 5 }],
    items: [ini({ sector: 'b', days: 20, planId: 'p', planHealth: 'late' }), ini({ sector: 'c', stage: 'plan', days: 3, decision: 'س', decisionDays: 2 }),
            ini({ sector: 'c', days: 1 }), ini({ sector: 'c', days: 2 })] };
  const sl = meetingSlides(m);
  assert.deepEqual(sl.map(x => x.sector.id), ['b', 'c', 'a']);
  assert.equal(sl[0].late, 1);
  assert.equal(sl[1].decisions.length, 1);
  assert.equal(sl[1].longest.length, 2);
  assert.equal(sl[2].total, 0);
});

test('v6.38: التأخير من الخطة فقط', async () => {
  const { planBand, isLate } = await import('../js/orbit-model.js');
  assert.equal(planBand({ days: 90 }), 'noplan');
  assert.equal(planBand({ planId: 'p', planHealth: 'on_track', days: 90 }), 'normal');
  assert.equal(planBand({ planId: 'p', planHealth: 'at_risk' }), 'medium');
  assert.equal(planBand({ planId: 'p', planHealth: 'late' }), 'late');
  assert.equal(planBand({ planId: 'p', criticalLate: 1 }), 'late');
  /* v6.55: انتظار القرار لا يُسقط التأخير */
  assert.equal(isLate({ planId: 'p', planHealth: 'late', decision: 'س' }), true);
});

test('v6.55: المتأخر المنتظر قراراً يُعدّ متأخراً ويُرفع له علَم', async () => {
  const { isLateAndDecision, meetingSlides } = await import('../js/orbit-model.js');
  const { stageKeys } = await import('../js/orbit-config.js');
  const both = { planId: 'p', planHealth: 'late', decision: 'س' };
  assert.equal(isLateAndDecision(both), true);
  assert.equal(isLateAndDecision({ planId: 'p', planHealth: 'late' }), false);
  assert.equal(isLateAndDecision({ planId: 'p', planHealth: 'on_track', decision: 'س' }), false);
  const m = { sectors: [{ id: 's', wip: 9 }], items: [
    { ...both, sector: 's', stage: stageKeys()[0], days: 1, decisionDays: 1 },
    { planId: 'q', planHealth: 'late', sector: 's', stage: stageKeys()[0], days: 2 }] };
  const [sl] = meetingSlides(m);
  assert.equal(sl.late, 2);
  assert.equal(sl.lateAndDecision, 1);
  assert.match(verdict({ items: m.items, decisions: [m.items[0]], neck: null, overWip: [], lateAndDecision: 1 }), /منها واحدة متأخرة/);
});
