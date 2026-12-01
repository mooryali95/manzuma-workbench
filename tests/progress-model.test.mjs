/* اختبارات رقم الإنجاز الواحد (v6.58، RC-01) — تشغيل: node --test 'tests/*.test.mjs' */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { progressOf, rollupProgress, phasesPct, portfolioWorks, storeCtx, coverageText } from '../js/progress-model.js';
import { projectProgress } from '../js/models.js';
import { buildMatrix } from '../js/matrix-model.js';

const T = '2026-10-15';

test('المرحلة المكتملة 100% ولو كان تقدمها المسجّل صفراً', () => {
  assert.equal(phasesPct([{ status: 'completed', progress: 0 }]), 100);
  const r = progressOf({ id: 'a', _tb: 'projects' }, { phasesOf: () => [{ status: 'completed', progress: 0 }, { progress: 0 }], today: T });
  assert.deepEqual([r.pct, r.covered, r.source], [50, true, 'phases']);
});

test('الوزن بالمدة، والتساوي حين لا تواريخ', () => {
  const ph = [
    { start_date: '2026-01-01', end_date: '2026-01-09', progress: 100 },   /* 9 أيام */
    { start_date: '2026-02-01', end_date: '2026-02-01', progress: 0 }      /* يوم */
  ];
  assert.equal(phasesPct(ph), 90);
  assert.equal(phasesPct([{ progress: 100 }, { progress: 0 }]), 50);
  /* الخطة: الفعلي من الأوراق موزوناً بالمدة حين لا نسبة معلنة */
  const data = { tasks: [
    { name: 'س', level: 0 },
    { name: 'أ', level: 1, start: '2026-10-01', finish: '2026-10-30', duration: 30, percent: 100 },
    { name: 'ب', level: 1, start: '2026-10-01', finish: '2026-10-10', duration: 10, percent: 0 }
  ] };
  const r = progressOf({ id: 'p', _tb: 'initiatives', planner_project_id: 'x' }, { planDataOf: () => data, today: T });
  assert.deepEqual([r.pct, r.source], [75, 'plan']);
  /* النسبة المعلنة من المخطِّط تتقدم */
  assert.equal(progressOf({ id: 'p', planner_project_id: 'x' }, { planOf: () => ({ overall_pct: 42.4 }), planDataOf: () => data }).pct, 42);
});

test('التغطية: ما بلا خطة خارج المقام، والمنتج (جاهزية) خارج التنفيذ', () => {
  const items = [
    { id: 1, _tb: 'projects' },                                    /* بلا خطة */
    { id: 2, _tb: 'projects', planner_project_id: 'p2' },
    { id: 3, _tb: 'initiatives' },                                 /* مراحل */
    { id: 4, _tb: 'products', planner_project_id: 'p4' }           /* جاهزية */
  ];
  const ctx = { planOf: (i) => ({ p2: { overall_pct: 80 }, p4: { overall_pct: 0 } })[i.planner_project_id] || null,
    phasesOf: (i) => (i.id === 3 ? [{ progress: 40 }] : []) };
  const r = rollupProgress(items, ctx);
  assert.deepEqual(r, { pct: 60, coverage: { withPlan: 2, total: 3 } });
  assert.equal(coverageText(r.coverage), 'بخطة 2 من 3');
  assert.equal(progressOf(items[3], ctx).readiness, true);
  assert.deepEqual(rollupProgress([{ id: 9, _tb: 'projects' }], ctx), { pct: null, coverage: { withPlan: 0, total: 1 } });
});

/* متجر مصغّر بواجهة store الحقيقية التي تستعملها الشاشات */
function fakeStore() {
  const concepts = [{ id: 'c1', portfolio_id: 'pf1' }, { id: 'c2', portfolio_id: 'pf2' }];
  const items = [
    { id: 'i1', _kind: 'project', parent_id: 'c1', planner_project_id: 'P1' },
    { id: 'i2', _kind: 'initiative', parent_id: 'c1' },
    { id: 'i3', _kind: 'project', parent_id: 'c2' },
    { id: 'i4', _kind: 'initiative', parent_id: 'c2', portfolio_override_id: 'pf1' },   /* مُسند إلى pf1 */
    { id: 'i5', _kind: 'product', parent_id: 'c2', planner_project_id: 'P5' }
  ];
  const phases = [
    { item_id: 'i2', start_date: '2026-01-01', end_date: '2026-01-10', progress: 100 },
    { item_id: 'i2', start_date: '2026-01-11', end_date: '2026-01-30', progress: 10 },
    { item_id: 'i4', status: 'completed', progress: 0 }
  ];
  const plans = new Map([['P1', { overall_pct: 33 }], ['P5', { overall_pct: 90 }]]);
  return {
    items, phases,
    planOf: (i) => (i?.planner_project_id ? plans.get(i.planner_project_id) || null : null),
    planDataOf: () => null,
    manualPhasesOf: (id) => phases.filter(p => String(p.item_id) === String(id)),
    phasesOfProject(id) { return this.manualPhasesOf(id); },
    conceptsInPortfolio: (pf) => concepts.filter(c => c.portfolio_id === pf),
    childrenOf: (cid) => items.filter(i => i.parent_id === cid),
    effectivePortfolioId: (i) => i.portfolio_override_id || concepts.find(c => c.id === i.parent_id)?.portfolio_id,
    incomingItemsOfPortfolio: (pf) => items.filter(i => i.portfolio_override_id === pf
      && concepts.find(c => c.id === i.parent_id)?.portfolio_id !== pf)
  };
}

test('تطابق الشاشات: المجلس والمحافظ والمحفظة والشجرة والمصفوفة يعطون الرقم نفسه', () => {
  const store = fakeStore();
  const ctx = storeCtx(store, T);
  /* المجالس: كل أعمال النطاق */
  const council = rollupProgress(store.items, ctx);
  /* المحافظ (كل المحافظ) والشجرة (الجذر): اتحاد أعمال المحافظ الفعلية */
  const allPf = rollupProgress(['pf1', 'pf2'].flatMap(pf => portfolioWorks(store, pf)), ctx);
  assert.deepEqual(allPf, council);
  /* المحفظة الواحدة: صفحة المحفظة = عمود الشجرة */
  const pf1 = rollupProgress(portfolioWorks(store, 'pf1'), ctx);
  const treePf1 = rollupProgress(store.conceptsInPortfolio('pf1').flatMap(c => store.childrenOf(c.id))
    .filter(i => store.effectivePortfolioId(i) === 'pf1').concat(store.incomingItemsOfPortfolio('pf1')), ctx);
  assert.deepEqual(pf1, treePf1);
  assert.deepEqual(pf1.coverage, { withPlan: 3, total: 3 });
  /* i1: 33، i2: (100×10 + 10×20) ÷ 30 = 40، i4: مكتملة 100 ← 58 */
  assert.equal(pf1.pct, 58);
  /* المصفوفة: نسبة الصف من progressOf، وتجميع المجلس بالدالة نفسها */
  const rows = store.items.map(i => { const p = progressOf(i, ctx); return { key: i.id, label: i.id, plan: null, item: i, pct: p.covered ? p.pct : undefined }; });
  const m = buildMatrix(rows, { today: T });
  for (const r of m.rows) { const p = progressOf(store.items.find(i => i.id === r.key), ctx); if (p.covered) assert.equal(r.pct, p.pct); }
  assert.deepEqual(rollupProgress(rows.map(r => r.item), ctx), council);
  /* صفحة العنصر (projectProgress) تتفق مع المراحل الموزونة */
  assert.equal(projectProgress(store, 'i2'), progressOf(store.items[1], ctx).pct);
  assert.equal(projectProgress(store, 'i4'), 100);
});

/* v6.58: ملاحظات المحكّمين */
import { cellStatus as _cs } from '../js/matrix-model.js';
import { progressOf as _po, rollupProgress as _rp, phasesPct as _pp } from '../js/progress-model.js';
test('PMO-1: مسار فيه ورقة مكتملة ليس «تأخر البدء»', () => {
  const r = _cs([{percent:100,start:'2026-10-01',finish:'2026-10-20',duration:20},{percent:0,start:'2026-11-25',finish:'2026-12-20',duration:25}],'2026-12-01');
  assert.equal(r.status, 'green');
});
test('PMO-2: العمل المكتمل بلا خطة = 100% ومغطّى', () => {
  assert.deepEqual(_po({_tb:'projects',status:'completed'}), {pct:100,covered:true,source:'status',readiness:false});
  const r = _rp([{_tb:'projects',status:'completed'},{_tb:'projects',status:'completed'}]);
  assert.equal(r.pct, 100); assert.deepEqual(r.coverage, {withPlan:2,total:2});
});
test('مراحل بتواريخ معكوسة تُوزن بالتساوي', () => {
  assert.equal(_pp([{start_date:'2026-02-01',end_date:'2026-01-01',progress:100},{start_date:'2026-01-01',end_date:'2026-12-31',progress:0}]), 50);
});
