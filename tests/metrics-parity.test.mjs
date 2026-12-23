/* v6.75 (DM-01 / DM-02): تعريف واحد للصحة والتأخر — المجالس والمدار والموجز تعطي العدد نفسه للنطاق نفسه. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { delayBand, delayRollup, scopeHealth, itemHealth, phasesLateOf, DELAY } from '../js/metrics.js';
import { isLate, planBand, toInitiative } from '../js/orbit-model.js';
import { itemHealth as hmItemHealth, phasesLateOf as hmPhasesLateOf } from '../js/health-model.js';
import { buildBrief } from '../js/brief-model.js';
import { finalStage } from '../js/orbit-config.js';

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');
const LAST = finalStage();
const NOW = Date.parse('2026-12-01T09:00:00Z');
const w = (o) => ({ id: o.id, name: o.id, stage: 'execute', days: 1, decision: null, estimated: false, raw: {}, council: { id: 'c1', name_ar: 'م' }, ...o });

/* نطاق يغطي كل الحالات: حرجة متأخرة، المخطِّط أعلن متأخراً، مرحلة يدوية متأخرة بلا خطة، معرّض، موقوف، مؤرشف، مكتمل، بلا خطة */
const ITEMS = [
  w({ id: 'crit', planId: 'p1', criticalLate: 2 }),
  w({ id: 'given', planId: 'p2', planHealth: 'late' }),
  w({ id: 'phase', phasesLate: true }),
  w({ id: 'risk', planId: 'p3', planHealth: 'at_risk' }),
  w({ id: 'paused', planId: 'p4', criticalLate: 1, paused: true }),
  w({ id: 'arch', planId: 'p5', planHealth: 'late', archived: true }),
  w({ id: 'done', planId: 'p6', criticalLate: 1, stage: LAST }),
  w({ id: 'none' })
];
const EXPECTED_LATE = ['crit', 'given', 'phase'];

test('metrics.js نسخة حرفية في _shared (الموجز في الخادم يستعمل الوحدة نفسها)', () => {
  assert.equal(read('js/metrics.js'), read('supabase/functions/_shared/metrics.js'));
  assert.equal(read('js/orbit-model.js'), read('supabase/functions/_shared/orbit-model.js'));
  assert.equal(read('js/brief-model.js'), read('supabase/functions/_shared/brief-model.js'));
});

test('delayBand: جدول الحالات', () => {
  assert.equal(delayBand({}), DELAY.noplan);
  assert.equal(delayBand({ phasesLate: true }), DELAY.late);
  assert.equal(delayBand({ hasPhases: true }), DELAY.on_track, 'R6: مراحل يدوية غير متأخرة');
  assert.equal(delayBand({ hasPlan: true, criticalLate: 1 }), DELAY.late);
  assert.equal(delayBand({ hasPlan: true, planHealth: 'late' }), DELAY.late);
  assert.equal(delayBand({ hasPlan: true, planHealth: 'at_risk' }), DELAY.at_risk);
  assert.equal(delayBand({ hasPlan: true }), DELAY.on_track);
  assert.equal(delayBand({ hasPlan: true, criticalLate: 3, paused: true }), DELAY.paused);
});

test('التكافؤ: المدار والموجز والمجالس يعدّون المتأخر نفسه', () => {
  const roll = delayRollup(ITEMS, { finalStage: LAST });
  /* المدار: عدّاد المتأخر على المفتوح (isLate) */
  const orbit = ITEMS.filter(i => i.stage !== LAST && !i.archived && isLate(i)).map(i => i.id);
  /* الموجز: «المتأخر عن خطته» */
  const brief = buildBrief({ m: { items: ITEMS, decisions: [] }, now: NOW }).stalled.map(i => i.id).sort();
  /* المجالس: st.late = delayRollup(its) وصحة البطاقة scopeHealth */
  assert.deepEqual(orbit, EXPECTED_LATE);
  assert.deepEqual(brief, [...EXPECTED_LATE].sort());
  assert.equal(roll.late, EXPECTED_LATE.length);
  assert.equal(buildBrief({ m: { items: ITEMS, decisions: [] }, now: NOW }).counts.stalled, roll.late);
  assert.deepEqual(scopeHealth({ late: roll.late, tracked: roll.tracked }), { key: 'warn', label: 'تحت المراقبة' });
  assert.equal(planBand(ITEMS.find(i => i.id === 'paused')), 'normal');
  assert.equal(planBand(ITEMS.find(i => i.id === 'risk')), 'medium');
});

test('المرحلة اليدوية المتأخرة تُحتسب في المدار كما في health-model', () => {
  const phases = [{ status: 'in_progress', end_date: '2026-11-01' }];
  const it = toInitiative({ id: 'x', name: 'x' }, { tb: 'projects', sector: 's', council: {}, phases }, NOW);
  assert.equal(it.phasesLate, true);
  assert.equal(isLate(it), true);
  assert.equal(hmItemHealth({ hasPhases: true, phasesLate: true }), 'late');
  assert.equal(hmPhasesLateOf, phasesLateOf);
});

test('health-model يفوّض إلى metrics.js (لا تعريف ثانٍ)', () => {
  for (const inp of [{}, { hasPlan: true, planned: 60, actual: 40 }, { hasPlan: true, planned: 50, actual: 44 }, { hasPlan: true, lateTasks: 2, criticalLate: 0 }])
    assert.equal(hmItemHealth(inp, {}), itemHealth(inp, {}));
  const src = read('js/health-model.js') + read('js/orbit-model.js') + read('js/views/councils.js') + read('js/components/council-more.js') + read('js/entities-board-model.js') + read('js/portfolio-list-model.js');
  assert.doesNotMatch(src, /p\.end_date < t\b|function health\(st\)|it\.planHealth === 'late'/, 'تعريف تأخر محلي عاد خارج metrics.js');
});

/* ─── L1+L2 «مصدر واحد للحكم»: القيادة والتشغيل يعدّون المتأخر والمعرّض نفسه للنطاق نفسه ─── */
import { verdictOf, lateOf, verdictFn, healthOfItem, verdictOfData } from '../js/health-model.js';
import { latePhase, latePhases, overdueTasks, lateTask, DONE as mDONE, isDone } from '../js/metrics.js';
import { DONE as sDONE } from '../js/scope-model.js';
import { buildOrbit } from '../js/orbit-model.js';
import { buildCockpit } from '../js/cockpit-model.js';
import { buildRoadmap } from '../js/roadmap-model.js';
import { lensContext } from '../js/lenses-model.js';
import { workHealth } from '../js/today-model.js';
import { lifeOf } from '../js/lifecycle-model.js';

const TODAY = '2026-12-18';
const NOW_L1 = Date.parse(TODAY + 'T09:00:00Z');
/* البذرة: فجوة ≥15 نقطة (gap)، خطر أحمر بلا معالجة (red)، معلم فائت على عمل على المسار (ms)،
   مرحلة يدوية متأخرة (ph)، مكتمل (done)، موقوف (pz)، سليم (ok) */
function seeded() {
  const full = {
    orgs: [{ id: 'o1', name_ar: 'منظومة' }],
    councils: [{ id: 'c1', name_ar: 'تنفيذي', org_id: 'o1', kind: 'exec' }],
    portfolios: [{ id: 'p1', council_id: 'c1', kind: 'growth', name_ar: 'نمو' }],
    concepts: [], products: [], initiatives: [],
    projects: [
      { id: 'gap', name: 'فجوة', portfolio_id: 'p1', planner_project_id: 'PL1' },
      { id: 'red', name: 'خطر', portfolio_id: 'p1' },
      { id: 'ms', name: 'معلم', portfolio_id: 'p1' },
      { id: 'ph', name: 'مرحلة', portfolio_id: 'p1' },
      { id: 'done', name: 'مكتمل', portfolio_id: 'p1', status: 'completed' },
      { id: 'pz', name: 'موقوف', portfolio_id: 'p1', status: 'paused' },
      { id: 'ok', name: 'سليم', portfolio_id: 'p1' }
    ],
    project_phases: [
      { id: 'f1', item_id: 'red', name_ar: 'بناء', start_date: '2026-12-01', end_date: '2027-03-01', status: 'in_progress' },
      { id: 'f2', item_id: 'ms', name_ar: 'بناء', start_date: '2026-12-01', end_date: '2027-03-01', status: 'in_progress' },
      { id: 'f3', item_id: 'ms', name_ar: 'إطلاق', start_date: '2026-12-10', status: 'not_started', is_milestone: true },
      { id: 'f4', item_id: 'ph', name_ar: 'تصميم', start_date: '2026-11-01', end_date: '2026-12-01', status: 'in_progress' },
      { id: 'f5', item_id: 'done', name_ar: 'كله', start_date: '2026-01-01', end_date: '2026-06-01', status: 'completed' },
      { id: 'f6', item_id: 'pz', name_ar: 'معلّق', start_date: '2026-01-01', end_date: '2026-06-01', status: 'in_progress' },
      { id: 'f7', item_id: 'ok', name_ar: 'سير', start_date: '2026-12-01', end_date: '2027-06-01', status: 'in_progress' }
    ],
    risks: [{ id: 'k1', item_id: 'red', likelihood: 5, impact: 5, score: 25, status: 'open' }],
    tasks: []
  };
  const plans = new Map([['PL1', { overall_pct: 10 }]]);
  const planData = new Map([['PL1', { tasks: [{ name: 'عمل', start: '2026-01-01', finish: '2027-12-31', percent: 10, duration: 730 }] }]]);
  const life = lifeOf(full);
  const store = {
    full, councils: full.councils, life, plans, planData, planSignals: new Map(),
    scopeFor: () => full,
    planOf: (r) => (r?.planner_project_id ? plans.get(String(r.planner_project_id)) || null : null),
    planDataOf: (r) => (r?.planner_project_id ? planData.get(String(r.planner_project_id)) || null : null),
    risksOf: (id) => full.risks.filter(k => String(k.item_id) === String(id))
  };
  return { full, store };
}

test('L1: الحكم الموحّد على البذرة (الفجوة والخطر الأحمر والمعلم والمكتمل والموقوف)', () => {
  const { full, store } = seeded();
  const v = Object.fromEntries(full.projects.map(r => [r.id, verdictOf(store, r, TODAY)]));
  assert.deepEqual(v, { gap: 'late', red: 'at_risk', ms: 'on_track', ph: 'late', done: 'on_track', pz: 'paused', ok: 'on_track' });
  assert.equal(lateOf(store, full.projects[0], TODAY), true);
});

test('L1: التكافؤ — لوحة القيادة = المجالس = الخطة الشاملة = العدسات = اليوم', () => {
  const { full, store } = seeded();
  const vf = verdictFn(store, TODAY);
  /* لوحة القيادة: عدّاد «متأخر» = احتياجات «متأخر»، ومعلم المسار السليم «معلم متأخر» */
  const ck = buildCockpit(full, { today: TODAY, owner: true, healthOf: vf });
  const g = ck.kinds.find(k => k.id === 'growth');
  const ckLate = ck.needs.all.filter(n => n.type === 'late').map(n => n.key.slice(5)).sort();
  assert.deepEqual(ckLate, ['gap', 'ph']);
  assert.equal(ck.late, 2);
  assert.equal(g.health.late, ck.late);
  assert.deepEqual(ck.needs.all.filter(n => n.type === 'milestone_late').map(n => n.key), ['ms:ms']);
  /* المجالس: st.late = delayRollup(أعمال المدار بالحكم المختوم) */
  const om = buildOrbit(store, { type: 'all' }, NOW_L1, null, { verdictOf: vf });
  const roll = delayRollup(om.items.filter(i => i.council?.id === 'c1'), { finalStage: LAST });
  /* الخطة الشاملة */
  const rm = buildRoadmap(full, { planOf: store.planOf, planDataOf: store.planDataOf, today: TODAY, groupByPortfolio: true, healthOf: vf });
  const rows = [];
  const walk = (ns) => ns.forEach(n => { if (n.level === 'project' || n.level === 'initiative') rows.push(n); walk(n.children || []); });
  walk(rm.tree);
  const rmCount = (h) => rows.filter(r => r.verdict === h).length;
  /* العدسات */
  const ctx = lensContext(full, { today: TODAY, healthOf: vf });
  const lw = [...ctx.worksByPf.values()].flat();
  const lnCount = (h) => lw.filter(w => w.health === h).length;
  /* اليوم */
  const td = workHealth(om.items, (it) => verdictOf(store, it.raw, TODAY));
  for (const [late, risk] of [[roll.late, roll.atRisk], [rmCount('late'), rmCount('at_risk')], [lnCount('late'), lnCount('at_risk')], [td.late, td.risk], [g.health.late, g.health.at_risk]]) {
    assert.equal(late, ck.late);
    assert.equal(risk, 1);
  }
  assert.equal(om.late, ck.late);
});

test('L1: بلا متجر — الافتراضي في العدسات هو الحكم نفسه من البيانات (بتصعيد الخطر الأحمر)', () => {
  const { full } = seeded();
  const lw = [...lensContext(full, { today: TODAY }).worksByPf.values()].flat();
  const by = Object.fromEntries(lw.map(w => [w.id, w.health]));
  assert.equal(by.red, 'at_risk');
  assert.equal(by.ph, 'late');
  assert.equal(by.ms, 'on_track');
  assert.equal(verdictOfData(full, full.projects[1], TODAY), 'at_risk');
});

test('L1: ذاكرة verdictOf لكل عنصر ويوم، وتُبطل بتبدّل الفهارس أو الصف', () => {
  const { full, store } = seeded();
  const r = full.projects[2];
  let calls = 0;
  const spy = { ...store, risksOf: (id) => { calls++; return store.risksOf(id); } };
  assert.equal(verdictOf(spy, r, TODAY), 'on_track');
  const n1 = calls;
  assert.equal(verdictOf(spy, r, TODAY), 'on_track');
  assert.equal(calls, n1, 'الضربة الثانية من الذاكرة');
  verdictOf(spy, r, '2027-01-01');
  assert.ok(calls > n1, 'يوم آخر يعيد الحساب');
  const n2 = calls;
  spy.plans = new Map(store.plans);   /* تبدّل الخطط يبطل الذاكرة */
  verdictOf(spy, r, TODAY);
  assert.ok(calls > n2);
  const n3 = calls;
  verdictOf(spy, { ...r }, TODAY);   /* صف بكائن جديد */
  assert.ok(calls > n3);
  assert.equal(verdictOf(spy, r, TODAY), healthOfItem(spy, r, TODAY));
});

test('L1: latePhase وoverdueTasks وlateTask وDONE الواحد', () => {
  assert.equal(sDONE, mDONE);
  assert.ok(isDone('Cancelled') && isDone('closed') && !isDone('in_progress'));
  assert.equal(latePhase({ end_date: '2026-12-17', status: 'in_progress' }, TODAY), true);
  assert.equal(latePhase({ end_date: '2026-12-18', status: 'in_progress' }, TODAY), false);
  assert.equal(latePhase({ end_date: '2026-12-01T10:00:00Z', status: 'not_started' }, TODAY), true);
  for (const status of ['completed', 'done', 'cancelled', 'canceled', 'closed']) assert.equal(latePhase({ end_date: '2026-01-01', status }, TODAY), false);
  assert.equal(latePhase({ end_date: '2026-01-01', deleted_at: 'x' }, TODAY), false);
  assert.equal(latePhase({ start_date: '2026-01-01' }, TODAY), false, 'end_date وحده');
  assert.equal(latePhases([{ end_date: '2026-01-01' }, null, { end_date: '2027-01-01' }], TODAY).length, 1);
  const tasks = [{ id: 1, due_date: '2026-12-01' }, { id: 2, due_date: '2026-12-01', done: true }, { id: 3, due_date: TODAY },
    { id: 4 }, { id: 5, due_date: '2026-11-01', deleted_at: 'x' }, { id: 6, due_date: '2026-12-17T08:00:00Z' }];
  assert.deepEqual(overdueTasks(tasks, TODAY).map(t => t.id), [1, 6]);
  assert.deepEqual(overdueTasks(null, TODAY), []);
  assert.equal(lateTask({ finish: '2026-12-01', percent: 50 }, TODAY), true);
  assert.equal(lateTask({ finish: '2026-12-01', percent: 100 }, TODAY), false);
  assert.equal(lateTask({ finish: '2027-01-01', percent: 0 }, TODAY), false);
});

test('L1: لا تعريف محلي للمنجز ولا للتأخر بعد التوحيد', () => {
  for (const f of ['js/board-model.js', 'js/portfolio-home-model.js', 'js/cockpit-model.js', 'js/scope-model.js'])
    assert.doesNotMatch(read(f), /const DONE = new Set/, f);
  assert.doesNotMatch(read('js/plan-phases.js'), /t\.finish && t\.finish < today/);
  assert.doesNotMatch(read('js/lenses-model.js'), /function defaultHealth/);
  assert.match(read('js/roadmap-model.js'), /healthOf \? healthOf\(r\)/);
});

test('L1: إشارات الخطط تصل بعد الحكم (loadPlanSignals يملأ الخريطة في مكانها) ← verdictOf يعيد الحساب', async () => {
  const { Store } = await import('../js/store.js');
  const { full, store } = seeded();
  const r = { id: 'sig', name: 'إشارة', portfolio_id: 'p1', planner_project_id: 'PL9' };
  full.projects.push(r);
  store.plans.set('PL9', { overall_pct: 0 });
  store.adapter = { getPlans: async (ids) => new Map(ids.map(id => [id, { id }])) };
  store.planSignals = new Map();
  assert.equal(verdictOf(store, r, TODAY), 'on_track');
  const sigMap = store.planSignals;
  assert.equal(await Store.prototype.loadPlanSignals.call(store, () => ({ criticalLate: 2 })), true);
  assert.equal(store.planSignals, sigMap, 'الخريطة نفسها');
  assert.equal(verdictOf(store, r, TODAY), 'late');
});
