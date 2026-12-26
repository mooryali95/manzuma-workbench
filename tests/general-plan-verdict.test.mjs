/* P3 «من يحكم»: المنتج والمبادرة من خطتهما العامة ما دامت فيها مرحلة مفتوحة بموعد وغير مقترحة، وإلا فمن المخطِّط؛
   وسبب الحكم بكلمات وأسماء — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { healthOfItem, verdictReason, judgeOf, plannerDelay, rejudged } = await import('../js/health-model.js');
const { delayOfWork, hasGeneralPlan } = await import('../js/metrics.js');
const { toInitiative, planSignals } = await import('../js/orbit-model.js');
const SM = await import('../supabase/functions/_shared/metrics.js');
const SO = await import('../supabase/functions/_shared/orbit-model.js');
const { buildRoadmap } = await import('../js/roadmap-model.js');
const { planSplit, planToPhases } = await import('../js/plan-phases.js');
const { prevMap, countHealthWas } = await import('../js/trend-model.js');
const { rollStamp } = await import('../js/cockpit-model.js');

const T = '2026-12-20', NOW = Date.parse(T + 'T09:00:00Z');
const leaf = (name, finish, percent = 0, o = {}) => ({ id: name, name, level: 0, start: '2026-01-01', finish, percent, duration: 5, ...o });
const LATE = { tasks: [leaf('دراسة السوق', '2026-03-01', 9, { critical: true }), leaf('التسعير', '2026-05-01')] };
const st = (o = {}) => ({ id: 's' + Math.random(), item_id: 'w', name_ar: 'التأسيس', status: 'not_started', start_date: '2026-12-01', end_date: '2027-02-01', ...o });
const storeOf = (tb, phases = [], { plan = LATE, raw = {}, risks = [], pct = 9, health = null } = {}) => {
  const w = { id: 'w', name: 'عمل', planner_project_id: plan ? 'p1' : null, _tb: tb, ...raw };
  const s = { full: { products: [], initiatives: [], projects: [], project_phases: phases }, risksOf: () => risks,
    planOf: r => (r.planner_project_id && plan ? { overall_pct: pct, health } : null), planDataOf: r => (r.planner_project_id ? plan : null) };
  s.full[tb] = [w];
  return { s, w };
};
const verdict = (...a) => { const { s, w } = storeOf(...a); return healthOfItem(s, w, T); };

const CASES = [
  ['بلا مراحل', [], 'late', 'planner'],
  ['مرحلة قادمة', [st()], 'on_track', 'general'],
  ['مرحلة متأخرة', [st({ end_date: '2026-12-10' })], 'late', 'general'],
  ['معلم قادم وحده', [st({ is_milestone: true, start_date: '2027-02-01' })], 'on_track', 'general'],
  ['مرحلة بلا موعد', [st({ end_date: null })], 'late', 'planner'],
  ['معلم مقترح قادم', [st({ is_milestone: true, plan_state: 'proposed' })], 'late', 'planner'],
  ['مرحلة قديمة مكتملة', [st({ status: 'completed', end_date: '2026-02-01' })], 'late', 'planner'],
  ['كلها مكتملة', [st({ status: 'completed' }), st({ status: 'completed' })], 'late', 'planner'],
  ['محذوفة وحدها', [st({ deleted_at: 'x' })], 'late', 'planner']
];
test('مصفوفة الحكم: المنتج والمبادرة من الخطة العامة المفتوحة المؤرخة، والمشروع من المخطِّط دائماً', () => {
  for (const [name, phases, want, judge] of CASES) {
    for (const tb of ['products', 'initiatives']) {
      const { s, w } = storeOf(tb, phases);
      assert.equal(healthOfItem(s, w, T), want, `${tb}: ${name}`);
      assert.equal(judgeOf(s, w), judge, `${tb}: ${name}`);
    }
    assert.equal(verdict('projects', phases), 'late', 'مشروع: ' + name);
  }
  assert.equal(verdict('products', [st({ status: 'completed' })], { plan: null }), 'on_track', 'كلها مكتملة وبلا مخطِّط');
  assert.equal(verdict('products', [st({ plan_state: 'proposed', end_date: '2026-12-01' })]), 'late', 'المقترحة الفائتة كما كانت');
  assert.equal(verdict('products', [], { raw: { closed_at: '2026-12-01' } }), 'on_track');
  const p = storeOf('products', [st()]); p.s.life = { isPaused: () => true };
  assert.equal(healthOfItem(p.s, p.w, T), 'paused');
});
test('خطر أحمر بلا معالجة يرفع حكم الخطة العامة كما يرفع غيره', () => {
  const red = { id: 'r', likelihood: 5, impact: 5, status: 'open', mitigation: '' };
  assert.equal(verdict('products', [st()], { risks: [red] }), 'at_risk');
});

test('المدار والموجز والنسختان والخطة الشاملة: الحكم نفسه', () => {
  for (const [name, phases, want] of CASES.filter(c => c[0] !== 'محذوفة وحدها')) {
    for (const tb of ['products', 'initiatives', 'projects']) {
      const raw = { id: 'w', name: 'عمل', planner_project_id: 'p1' };
      const ctx = { tb, phases, planSignal: planSignals(LATE, NOW), planHealth: null };
      const a = delayOfWork(toInitiative(raw, ctx, NOW)), b = SM.delayOfWork(SO.toInitiative(raw, ctx, NOW));
      assert.equal(a, b); assert.equal(a, tb === 'projects' ? 'late' : want, `${tb}: ${name}`);
    }
    const state = { concepts: [], products: [], projects: [], portfolios: [{ id: 'f', name_ar: 'ف', council_id: 'c' }], councils: [{ id: 'c', name_ar: 'م' }],
      initiatives: [{ id: 'w', name: 'م', portfolio_id: 'f', planner_project_id: 'p1' }], project_phases: phases };
    const rows = []; const walk = n => { if (n.id === 'w') rows.push(n); n.children.forEach(walk); };
    buildRoadmap(state, { planOf: () => ({ overall_pct: 9 }), planDataOf: () => LATE, today: T }).tree.forEach(walk);
    assert.equal(rows[0]?.verdict, want, 'الخطة الشاملة: ' + name);
  }
  assert.equal(hasGeneralPlan('projects', [st()]), false);
});
test('نوع العمل: من _tb، ثم entity_type، ثم الجدول الذي يحمله', () => {
  for (const raw of [{ _tb: 'products' }, { _tb: undefined, entity_type: 'منتج' }, { _tb: undefined }]) {
    const { s, w } = storeOf('products', [st()], { raw });
    assert.equal(judgeOf(s, w), 'general', JSON.stringify(raw));
  }
  const { s, w } = storeOf('projects', [st()], { raw: { _tb: undefined } });
  assert.equal(judgeOf(s, w), 'planner');
});
test('تأخر المخطِّط سطر مستقل لمن تحكمه خطته العامة وحده', () => {
  const g = storeOf('products', [st()]), d = plannerDelay(g.s, g.w, T);
  assert.deepEqual([d.state, d.pct, d.late.length, d.text], ['late', 9, 2, 'المخطِّط: 9% · متأخر']);
  assert.equal(d.ended, 233);
  const p = storeOf('products', []); assert.equal(plannerDelay(p.s, p.w, T), null, 'المخطِّط هو الحاكم');
  const n = storeOf('products', [st()], { plan: null }); assert.equal(plannerDelay(n.s, n.w, T), null);
  const ok = storeOf('products', [st()], { plan: { tasks: [leaf('أ', '2027-12-01', 100)] }, pct: 100 });
  assert.equal(plannerDelay(ok.s, ok.w, T).text, '');
});

/* ─── planSplit ─── */
test('planSplit: كل ورقة في قائمة واحدة، والملخص خارجها، والأكثر تأخراً أولاً', () => {
  const plan = { tasks: [{ id: 'h', name: 'رأس', level: 0, start: '2026-01-01', finish: '2027-01-01' }, leaf('تم', '2026-02-01', 100, { level: 1 }), leaf('حرجة', '2026-12-18', 50, { level: 1, critical: true }),
    leaf('أقدم', '2026-06-01', 0, { level: 1, owner: 'سارة' }), leaf('معلم', '2026-12-01', 0, { level: 1, milestone: true }), leaf('قادمة', '2027-01-01', 0, { level: 1 }), leaf('اليوم', T, 0, { level: 1 })] };
  const s = planSplit(plan, T);
  assert.deepEqual([s.ready, s.late, s.left].map(x => x.map(t => t.name)), [['تم'], ['أقدم', 'معلم', 'حرجة'], ['قادمة', 'اليوم']]);
  assert.deepEqual([s.late[0].owner, s.late[2].daysLate, s.end], ['سارة', 2, '2027-01-01']);
  assert.deepEqual(planSplit(null, T), { ready: [], late: [], left: [], end: null });
});
test('اليوم الافتراضي يوم الرياض لا يوم الجهاز', () => {
  const RealDate = Date, at = RealDate.parse('2026-12-20T22:30:00Z');   /* 01:30 يوم 21 في الرياض */
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } };
  try {
    const plan = { id: 'p', tasks: [leaf('أ', '2026-12-20')] };
    assert.equal(planSplit(plan).late.length, 1);
    assert.equal(planToPhases(plan, 'w')[0]._overdue, true);
  } finally { globalThis.Date = RealDate; }
});

/* ─── الأسباب بكلمات ─── */
const why = (tasks, o = {}) => { const { s, w } = storeOf('projects', [], { plan: { tasks, dates: o.dates }, pct: null, ...o }); return verdictReason(s, w, T); };
const many = (n, o = {}) => Array.from({ length: n }, (_, i) => leaf(`مهمة ${i + 1}`, i === n - 1 ? '2026-12-10' : '2026-12-18', 40, o));
const open = leaf('قادمة', '2027-06-01', 40, { start: '2026-12-19' });
test('السبب بالأسماء: واحدة واثنتان وثلاث وإحدى عشرة، والأقدم بالأيام', () => {
  const crit = { critical: true };
  const one = why([leaf('التسعير', '2026-12-19', 40, crit), open]);
  assert.equal(one.text, 'متأخر: مهمة «التسعير» فات موعدها قبل يوم واحد ولم تكتمل');
  assert.equal(why([leaf('التسعير', '2026-12-18', 40, crit), open]).body, 'مهمة «التسعير» فات موعدها قبل يومين ولم تكتمل');
  assert.equal(why([...many(2, crit), open]).body, 'مهمتان فات موعدهما ولم تكتملا، أقدمهما «مهمة 2» قبل 10 أيام');
  assert.equal(why([...many(3, crit), open]).body, '3 مهام فات موعدها ولم تكتمل، أقدمها «مهمة 3» قبل 10 أيام');
  assert.equal(why([...many(11, crit), open]).body, '11 مهمة فات موعدها ولم تكتمل، أقدمها «مهمة 11» قبل 10 أيام');
  const mixed = why([leaf('حرجة', '2026-12-18', 0, crit), leaf('قديمة', '2026-12-01'), open]);
  assert.match(mixed.body, /أقدمهما «قديمة» قبل 19 يوماً/, 'الأقدم بالأيام لا الحرجة أولاً');
  const r = why([leaf('غير حرجة', '2026-12-18', 90), leaf('قادمة', '2027-12-01', 0, { start: '2026-12-20' })]);
  assert.match(r.text, /^(متأخر|معرّض للخطر): مهمة «غير حرجة»/);
});
test('السبب: انتهى موعد الخطة، ثم الفجوة، ثم العدد بلا أسماء، ثم إعلان المخطِّط', () => {
  const g = storeOf('products', []), e = verdictReason(g.s, g.w, T);
  assert.equal(e.text, 'متأخر: انتهى موعد خطته قبل 233 يوماً، والمنجز منها 9%؛ مهمتان فات موعدهما ولم تكتملا، أقدمهما «دراسة السوق» قبل 294 يوماً');
  assert.deepEqual([e.kind, e.ended], ['ended', 233]);
  assert.equal(why([leaf('أ', '2027-01-10', 10)]).body, 'كان المقرر أن يُنجز 94% من خطته حتى اليوم، والمنجز 10%');
  const sig = storeOf('projects', [], { plan: null, raw: { planner_project_id: 'p1' } }); sig.s.planSignals = new Map([['p1', { criticalLate: 3 }]]);
  assert.equal(verdictReason(sig.s, sig.w, T).text, 'متأخر: 3 مهام حرجة فات موعدها، وأسماؤها في المخطِّط');
  sig.s.planSignals = new Map(); sig.s.planOf = () => ({ health: 'late' }); sig.w = { ...sig.w };
  assert.equal(verdictReason(sig.s, sig.w, T).text, 'متأخر: أعلن المخطِّط تأخره');
  sig.s.planSignals = new Map(); sig.s.planOf = () => ({ health: 'at_risk' }); sig.w = { ...sig.w };
  assert.equal(verdictReason(sig.s, sig.w, T).text, 'معرّض للخطر: أعلن المخطِّط أنه معرّض للخطر');
});
test('المعالم بلفظها ولا تغيّر حكم المخطِّط، ومراحل الملخص مراحل، ولا «نقطة» في نص', () => {
  const ms = [leaf('الإطلاق', '2026-12-10', 0, { milestone: true }), leaf('عمل', '2027-06-01', 60, { start: '2026-12-01' })];
  const { s, w } = storeOf('projects', [], { plan: { tasks: ms }, pct: 60 });
  assert.equal(healthOfItem(s, w, T), 'on_track'); assert.equal(planSplit({ tasks: ms }, T).late.length, 1);
  const crit = [leaf('الإطلاق', '2026-12-10', 0, { milestone: true, critical: true }), ms[1]];
  assert.equal(why(crit, { pct: 60 }).body, 'معلم «الإطلاق» فات موعده قبل 10 أيام ولم يتحقق');
  assert.match(why([...many(3), open], { dates: 'summary' }).body, /^3 مراحل فات موعدها ولم تكتمل/);
  assert.match(why([...many(1), open], { dates: 'summary' }).body, /^مرحلة «مهمة 1»/);
  for (const n of [1, 2, 3, 11]) assert.doesNotMatch(why([...many(n, { critical: true }), open]).text, /نقطة|نقاط|بحكم الصحة/);
});

/* ─── الختم والأسهم ─── */
test('السهم: ختم القاعدة السابقة يُترك لعمل مربوط تحكمه خطته العامة وحده', () => {
  const since = Date.parse('2026-12-15T00:00:00Z'), g = storeOf('products', [st()]), p = storeOf('products', []);
  const row = (id, at) => ({ item_id: id, verdict: 'late', sealed_at: at }), judged = r => rejudged(g.s, r);
  const old = prevMap([row('w', '2026-12-13T08:00:00Z'), row('x', '2026-12-13T08:00:00Z')], since);
  assert.equal(countHealthWas([g.w, { id: 'x' }], 'late', old, judged), null, 'نطاق فيه العمل');
  assert.equal(countHealthWas([{ id: 'x' }], 'late', old, judged), 1, 'نطاق آخر');
  assert.equal(countHealthWas([p.w], 'late', old, r => rejudged(p.s, r)), 1, 'يحكمه المخطِّط: كما كان');
  assert.equal(countHealthWas([g.w], 'late', prevMap([row('w', '2026-12-16T08:00:00Z')], since), judged), 1, 'خُتم بالقاعدة الجديدة');
});
test('الختم المحلي: قاعدة غائبة أو مختلفة تترك «متأخر» و«معرّض» وتبقي «يحتاج انتباهك»', () => {
  const cur = { late: 9, risk: 4, need: 7 }, now = { late: 1, risk: 1, need: 5 };
  for (const rule of [undefined, 'h1']) {
    const r = rollStamp({ day: '2026-12-19', cur, prev: null, rule }, T, now, 'h2');
    assert.deepEqual(r, { prev: { need: 7 }, next: { day: T, cur: now, prev: { need: 7 }, rule: 'h2' } });
    assert.deepEqual(rollStamp(r.next, T, now, 'h2').prev, { need: 7 }, 'ثابت في اليوم نفسه');
    assert.deepEqual(rollStamp(r.next, '2026-12-21', now, 'h2').prev, now, 'وفي الغد يعود كاملاً');
    assert.deepEqual(rollStamp({ day: T, cur, prev: cur, rule }, T, now, 'h2').prev, { need: 7 });
  }
});
