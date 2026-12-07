/* اختبارات الخطة الشاملة (v6.38). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSpan, healthOf, buildRoadmap, visibleRows, timeline, phaseSpan, filterTree, brandsOnly } from '../js/roadmap-model.js';

const DATA = {
  A: { tasks: [{ name: 'أ', start: '2026-09-01', finish: '2026-09-30', percent: 100, duration: 20 },
               { name: 'ب', start: '2026-10-01', finish: '2026-11-30', percent: 25, duration: 40 },
               { name: 'تسليم', start: '2026-11-30', finish: '2026-11-30', milestone: true }] },
  B: { tasks: [{ name: 'س', start: '2026-12-01', finish: '2027-01-31', percent: 0, duration: 40 }] }
};
const S = {
  concepts: [{ id: 'c', name: 'بناء الأهلية', portfolio_id: 'pf' }, { id: 'd', name: 'أخرى', portfolio_id: 'other' }],
  products: [{ id: 'p', parent_id: 'c', name: 'بناء الأهلية · الأيتام' }],
  projects: [{ id: 'j', parent_id: 'c', parent_item_id: 'p', name: 'كوسوفو', planner_project_id: 'A' }],
  initiatives: [{ id: 'i', parent_id: 'c', parent_item_id: 'p', name: 'ألبانيا', planner_project_id: 'B' },
                { id: 'n', parent_id: 'c', parent_item_id: 'p', name: 'بلا خطة' },
                { id: 'o', parent_id: 'c', name: 'يتيمة' }]
};
const opts = { planDataOf: (r) => DATA[r.planner_project_id] || null,
  planOf: (r) => r.planner_project_id === 'A' ? { overall_pct: 50, health: 'late' } : null, today: '2026-10-15' };

test('مدى الخطة: البداية والنهاية والمخطط والفعلي والمعالم', () => {
  const s = planSpan(DATA.A, '2026-10-15');
  assert.deepEqual([s.start, s.finish], ['2026-09-01', '2026-11-30']);
  assert.equal(s.actual, 50);
  assert.equal(s.planned, 50);   /* أ مكتملة المدة (20) + ب ربعها تقريباً (40) */
  assert.deepEqual(s.milestones, [{ name: 'تسليم', date: '2026-11-30', done: false }]);
  assert.equal(planSpan({ tasks: [] }), null);
});

test('الصحة: الفرق مع ما أعلنه المخطِّط (v6.56: يُجمعان، الأسوأ يغلب)', () => {
  assert.equal(healthOf({ actual: 10, planned: 40 }), 'late');
  assert.equal(healthOf({ actual: 30, planned: 40 }), 'at_risk');
  assert.equal(healthOf({ actual: 40, planned: 40 }), 'on_track');
  assert.equal(healthOf({ actual: 10, planned: 40 }, 'on_track'), 'late');
  assert.equal(healthOf({ actual: 40, planned: 40 }, 'late'), 'late');
  assert.equal(healthOf(null), null);
});

test('الشجرة: مفهوم ← منتج ← أعمال، والتجميع، وبلا منتج، وبلا خطة', () => {
  const r = buildRoadmap(S, { ...opts, portfolioId: 'pf' });
  assert.equal(r.tree.length, 1);
  const c = r.tree[0], p = c.children[0];
  assert.equal(p.name, 'الأيتام');
  assert.deepEqual(p.children.map(w => w.id), ['j', 'i', 'n']);
  assert.deepEqual([p.start, p.finish], ['2026-09-01', '2027-01-31']);
  assert.equal(p.health, 'late', 'المجمّع يأخذ أسوأ صحة');
  const n = p.children.find(w => w.id === 'n');
  assert.equal(n.start, null); assert.equal(n.health, null, 'بلا خطة: لا حكم');
  assert.equal(c.children[1].level, 'loose');
  assert.deepEqual(r.counts, { works: 4, planned: 2, late: 1, at_risk: 0, on_track: 1, done: 0, paused: 0, noPlan: 2, manual: 0, products: 1, concepts: 1, brands: 0, brandPlans: 0, readiness: 0 });
  assert.deepEqual([r.start, r.finish], ['2026-09-01', '2027-01-31']);
});

test('الطيّ والمحور الزمني', () => {
  const r = buildRoadmap(S, opts);
  assert.equal(visibleRows(r.tree).length, 2 + 3 + 1 + 1 + 1);
  assert.equal(visibleRows(r.tree, new Set(['c:c'])).length, 2);
  const tl = timeline(r.start, r.finish, '2026-10-15');
  assert.equal(tl.from, '2026-09-01'); assert.equal(tl.to, '2027-02-01');
  assert.equal(tl.ticks.length, 5);
  assert.equal(tl.pos('2026-09-01'), 0);
  const q = timeline(r.start, r.finish, '2026-10-15', 'quarter');
  assert.equal(q.from, '2026-07-01'); assert.equal(q.ticks.length, 3);
  assert.equal(timeline(null, null, null), null);
});

/* ─── v6.40 ─── */
test('نسبة المخطِّط الفارغة لا تُقرأ صفراً', () => {
  const r = buildRoadmap(S, { ...opts, portfolioId: 'pf', planOf: () => ({ overall_pct: null }) });
  const j = r.tree[0].children[0].children.find(w => w.id === 'j');
  assert.equal(j.actual, 50, 'من مهام الخطة لا من null');
});

test('الجدول اليدوي: شريط بلا حكم ولا يُعدّ «بخطة»', () => {
  assert.deepEqual(phaseSpan([{ start_date: '2026-10-01', end_date: '2026-10-10', progress: 100 }, { start_date: '2026-10-11', end_date: '2026-10-20', progress: 0 }]),
    { start: '2026-10-01', finish: '2026-10-20', actual: 50 });
  assert.equal(phaseSpan([{ start_date: '2026-10-01' }]), null);
  const st = { ...S, project_phases: [{ item_id: 'n', start_date: '2026-12-01', end_date: '2026-12-31', progress: 20 }] };
  const r = buildRoadmap(st, { ...opts, portfolioId: 'pf' });
  const n = r.tree[0].children[0].children.find(w => w.id === 'n');
  assert.equal(n.manual, true); assert.equal(n.start, '2026-12-01'); assert.equal(n.health, null);
  assert.equal(r.counts.noPlan, 2); assert.equal(r.counts.manual, 1);
  const p = r.tree[0].children[0];
  assert.equal(p.health, 'late', 'اليدوي لا يغيّر صحة المجمّع');
});

test('التجميع بالمحفظة: بترتيبها وغير المصنف آخراً', () => {
  const st = { ...S, portfolios: [{ id: 'pf', name_ar: 'النمو', sort_order: 1, color: '#085041' }],
    concepts: [...S.concepts, { id: 'e', name: 'بلا محفظة' }] };
  const r = buildRoadmap(st, { ...opts, groupByPortfolio: true });
  assert.deepEqual(r.tree.map(f => [f.level, f.name, f.children.length]), [['portfolio', 'النمو', 1], ['portfolio', 'غير مصنف', 2]]);
  assert.equal(r.tree[0].href, '#portfolio?pf=pf');
  assert.equal(buildRoadmap(st, { ...opts, groupByPortfolio: true, portfolioId: 'pf' }).tree[0].level, 'concept', 'محفظة واحدة: بلا صف محفظة');
});

test('التصفية بالصحة والبحث تُبقي الآباء', () => {
  const { tree } = buildRoadmap(S, { ...opts, portfolioId: 'pf' });
  const late = filterTree(tree, { health: 'late' });
  assert.deepEqual(late[0].children[0].children.map(w => w.id), ['j']);
  const noplan = filterTree(tree, { health: 'noplan' });
  assert.deepEqual(noplan[0].children.flatMap(p => p.children.map(w => w.id)), ['n', 'o']);
  assert.deepEqual(filterTree(tree, { q: 'كوسوفو' })[0].children[0].children.map(w => w.id), ['j']);
  assert.equal(filterTree(tree, { q: 'الايتام' })[0].children[0].children.length, 3, 'اسم المنتج يُبقي كل أعماله، والهمزة لا تهم');
  assert.equal(filterTree(tree, { q: 'لا يوجد' }).length, 0);
  assert.equal(filterTree(tree, {}), tree);
});

test('البراند (v6.41): شارة على المنتج، وخطته صف مستقل بلا حكم ولا يغيّر مدى المنتج', () => {
  const C = { tasks: [{ name: 'هوية', start: '2026-08-01', finish: '2027-03-31', percent: 30, duration: 100 }] };
  const brand = { id: 'b1', name: 'الأيتام', color: '#8A6D2F', planner_project_id: 'C' };
  const o = { ...opts, planDataOf: (r) => ({ ...DATA, C })[r.planner_project_id] || null,
    brandOf: (p) => p.id === 'p' ? brand : null, portfolioId: 'pf' };
  const r = buildRoadmap(S, o);
  const p = r.tree[0].children.find(n => n.level === 'product');
  assert.deepEqual(p.brand, { id: 'b1', name: 'الأيتام', color: '#8A6D2F' });
  const br = p.children[0];
  assert.equal(br.level, 'brand');
  assert.deepEqual([br.start, br.finish, br.actual, br.health], ['2026-08-01', '2027-03-31', 30, null]);
  const plain = buildRoadmap(S, { ...opts, portfolioId: 'pf' }).tree[0].children.find(n => n.level === 'product');
  assert.deepEqual([p.start, p.finish, p.actual], [plain.start, plain.finish, plain.actual], 'خطة البراند لا تدخل مدى المنتج');
  assert.equal(r.counts.brands, 1);
  assert.equal(r.counts.brandPlans, 1);
  assert.equal(r.counts.works, buildRoadmap(S, { ...opts, portfolioId: 'pf' }).counts.works, 'ولا تُعدّ عملاً');
  assert.equal(filterTree(r.tree, { health: 'late' })[0].children[0].children.some(n => n.level === 'brand'), false);
  const only = brandsOnly(r.tree);
  assert.equal(only.length, 1);
  assert.deepEqual(only[0].children.map(n => n.level), ['product']);
  assert.deepEqual(brandsOnly(buildRoadmap(S, opts).tree), [], 'بلا براندات: لا شيء');
});

test('جاهزية المنتج (v6.51): صف أول تحت المنتج المربوط بخطة، يدخل مداه بلا حكم بالتأخير', () => {
  const S2 = { ...S, products: [{ id: 'p', parent_id: 'c', name: 'بناء الأهلية · الأيتام', planner_project_id: 'R' }] };
  const R = { tasks: [{ name: 'تجهيز', start: '2026-06-01', finish: '2026-08-31', percent: 80, duration: 60 }] };
  const r = buildRoadmap(S2, { ...opts, planDataOf: (x) => x.planner_project_id === 'R' ? R : DATA[x.planner_project_id] || null, portfolioId: 'pf' });
  const p = r.tree[0].children[0];
  assert.equal(p.hasReadiness, true);
  const ready = p.children[0];
  assert.equal(ready.level, 'readiness');
  assert.equal(ready.health, null);
  assert.equal(ready.actual, 80);
  assert.equal(ready.href, '#item?id=p&tab=plan');
  assert.equal(p.start, '2026-06-01', 'مدى المنتج يبدأ بجاهزيته');
  assert.equal(r.counts.readiness, 1);
  assert.equal(r.counts.works, 4, 'الجاهزية ليست عملاً');
  assert.equal(buildRoadmap(S, { ...opts, portfolioId: 'pf' }).tree[0].children[0].hasReadiness, false);
});

test('D-05 (v6.58): المخطط بمقامه الخاص، وما لا مخطط له لا يُعدّ مخططاً بقيمة فعليه', () => {
  const S3 = { concepts: [{ id: 'c', name: 'م', portfolio_id: 'pf' }],
    products: [{ id: 'p', parent_id: 'c', name: 'م · ر', planner_project_id: 'R' }], projects: [], initiatives: [] };
  const R = { tasks: [{ name: 'تجهيز', start: '2026-06-01', finish: '2026-08-31', percent: 80, duration: 60 }] };
  const p = buildRoadmap(S3, { planDataOf: () => R, today: '2026-10-15' }).tree[0].children[0];
  assert.equal(p.actual, null, 'G-10 (S0): الجاهزية لا تدخل إنجاز المنتج');
  assert.equal(p.planned, null, 'صف الجاهزية بلا مخطط فلا يُخترع للمنتج');
  assert.equal(p.start, '2026-06-01', 'لكنها تدخل مداه للعرض');
});

test('G-10 (S0): مدى الجاهزية لا يزن إنجاز المفهوم', () => {
  const S4 = { concepts: [{ id: 'c', name: 'م', portfolio_id: 'pf' }],
    products: [{ id: 'a', parent_id: 'c', name: 'م · أ', planner_project_id: 'RA' }, { id: 'b', parent_id: 'c', name: 'م · ب' }],
    initiatives: [{ id: 'wa', parent_item_id: 'a', concept_id: 'c', name: 'ع أ', planner_project_id: 'A' }, { id: 'wb', parent_item_id: 'b', concept_id: 'c', name: 'ع ب', planner_project_id: 'B' }], projects: [] };
  const D = { RA: { tasks: [{ name: 'ج', start: '2026-01-01', finish: '2026-12-31', percent: 0, duration: 365 }] },
    A: { tasks: [{ name: 'x', start: '2026-06-01', finish: '2026-06-30', percent: 100, duration: 30 }] },
    B: { tasks: [{ name: 'y', start: '2026-01-01', finish: '2026-12-31', percent: 0, duration: 365 }] } };
  const c = buildRoadmap(S4, { planDataOf: (x) => D[x.planner_project_id] || null, planOf: () => null, today: '2026-07-01' }).tree[0];
  assert.ok(c.actual < 15, `المفهوم ${c.actual}% لا 50%`);
});

test('S2: المعلم ◆ خارج المدى والإنجاز، وداخل milestones', async () => {
  const { phaseSpan } = await import('../js/roadmap-model.js');
  const r = phaseSpan([{ start_date: '2027-01-01', end_date: '2027-01-31', progress: 50 },
    { start_date: '2027-03-10', end_date: '2027-03-10', is_milestone: true, name_ar: 'المعيار' }]);
  assert.deepEqual([r.start, r.finish, r.actual], ['2027-01-01', '2027-01-31', 50]);
  assert.deepEqual(r.milestones, [{ name: 'المعيار', date: '2027-03-10', done: false }]);
  const only = phaseSpan([{ start_date: '2027-05-01', end_date: '2027-05-01', is_milestone: true, name_ar: 'م' }]);
  assert.equal(only.milestones.length, 1);
});
