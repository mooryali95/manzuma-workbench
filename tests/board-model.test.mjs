/* اختبارات نموذج «كل المحافظ» — عرض الصفوف (v6.61). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHierarchy } from '../js/tasks-model.js';
import { parseFilters } from '../js/filters.js';
import { rowsModel, worstFirst, boardModel } from '../js/board-model.js';

const T = '2026-10-15';
function mkStore({ flat = false } = {}) {
  const councils = [{ id: 'c1', name_ar: 'منظومة', sort_order: 1 }, { id: 'c2', name_ar: 'مهر', sort_order: 2 }];
  const full = {
    councils,
    portfolios: [
      { id: 'pa', name_ar: 'محفظة الأساس', council_id: 'c1' },
      { id: 'pg', name_ar: 'محفظة النمو', council_id: 'c1' },
      { id: 'pm', name_ar: 'محفظة مهر', council_id: 'c2' },
      { id: 'pe', name_ar: 'محفظة فارغة', council_id: 'c2' }
    ],
    concepts: [{ id: 'ka', portfolio_id: 'pa', name: 'أ' }, { id: 'kg', portfolio_id: 'pg', name: 'ن' }, { id: 'km', portfolio_id: 'pm', name: 'م' }],
    products: [], initiatives: [],
    projects: [
      { id: 'x1', parent_id: 'kg', name: 'مشروع إطلاق', orbit_decision: 'اعتماد الميزانية', updated_at: '2026-10-10T08:00:00Z' },
      { id: 'x2', parent_id: 'kg', name: 'مشروع ثان' },
      { id: 'x3', parent_id: 'ka', name: 'مشروع أساس', planner_project_id: 'pp1' },
      { id: 'x4', parent_id: 'ka', name: 'مشروع منتهٍ', status: 'completed' },
      { id: 'x5', parent_id: 'km', name: 'مشروع مهر' }
    ],
    project_phases: [
      { item_id: 'x1', end_date: '2026-01-01', status: 'active' },
      { item_id: 'x2', end_date: '2026-01-01', status: 'active' },
      { item_id: 'x5', end_date: '2026-10-20', status: 'active' }
    ]
  };
  return { full, councils, hierarchy: buildHierarchy(full, councils, { flat }) };
}
const F = (p = {}) => parseFilters(p);

for (const flat of [false, true]) {
  test(`الأسوأ أولاً والتغطية والمستحق والقرارات (flat=${flat})`, () => {
    const R = rowsModel(mkStore({ flat }), F(), { today: T });
    assert.equal(R.rows[0].id, 'pg');
    const g = R.rows.find(r => r.id === 'pg');
    assert.equal(g.late, 2); assert.equal(g.decisions, 1); assert.equal(g.coverage, 100, 'T1: المراحل اليدوية خطة (التغطية بقاعدة kpi-model)');
    assert.equal(g.updated, '2026-10-10T08:00:00Z');
    const a = R.rows.find(r => r.id === 'pa');
    assert.equal(a.n, 1, 'المكتمل لا يُعدّ'); assert.equal(a.coverage, 100);
    assert.equal(R.rows.find(r => r.id === 'pm').due, 1);
    assert.equal(R.rows.find(r => r.id === 'pe').coverage, null);
    assert.equal(R.total.late, 2); assert.equal(R.total.decisions, 1);
    assert.equal(R.rows.length, 4);
  });
}

test('المثبّتة في الأعلى', () => {
  const R = rowsModel(mkStore(), F(), { pinned: ['pe'], today: T });
  assert.equal(R.rows[0].id, 'pe'); assert.ok(R.rows[0].pinned);
  assert.equal(R.rows[1].id, 'pg');
});

test('worstFirst: متأخر ثم معرّض ثم تغطية أدنى', () => {
  const mk = (name, late, at_risk, coverage) => ({ name, late, coverage, health: { at_risk } });
  const s = [mk('أ', 0, 0, 90), mk('ب', 0, 0, 10), mk('ج', 0, 2, 100), mk('د', 1, 0, 100)].sort(worstFirst).map(x => x.name);
  assert.deepEqual(s, ['د', 'ج', 'ب', 'أ']);
});

test('فلتر المجلس والمحفظة والبحث، ورقائق المجالس من الكل', () => {
  const S = mkStore();
  const c2 = rowsModel(S, F({ f_c: 'c2' }), { today: T });
  assert.deepEqual(c2.rows.map(r => r.id).sort(), ['pe', 'pm']);
  assert.equal(c2.councils.length, 2);
  assert.deepEqual(rowsModel(S, F({ f_pf: 'pa' }), { today: T }).rows.map(r => r.id), ['pa']);
  assert.deepEqual(rowsModel(S, F({ q: 'إطلاق' }), { today: T }).rows.map(r => r.id), ['pg']);
  assert.deepEqual(rowsModel(S, F({ q: 'مهر' }), { today: T }).rows.map(r => r.id).sort(), ['pe', 'pm']);
  assert.ok(!rowsModel(S, F({ f_s: 'late' }), { today: T }).rows.some(r => r.id === 'pe'));
});

test('التجميع بالمجلس', () => {
  const R = rowsModel(mkStore(), F(), { groupByCouncil: true, today: T });
  assert.equal(R.groups.length, 2);
  assert.equal(R.groups.reduce((a, g) => a + g.rows.length, 0), 4);
});

test('المصفوفة ما زالت تعمل', () => {
  const M = boardModel(mkStore(), F(), 'line', T);
  assert.equal(M.kpi.active, 4);   /* D1: المصفوفة تستثني المكتمل (isDone) كباقي الصفحات */
});

/* v6.61: تطابق «مستحق» والعضوية بالمحفظة الفعلية مع بيت المحفظة */
import { rowsModel as _rm, dueDateOf as _dd } from '../js/board-model.js';
import { test as _t } from 'node:test';
import _a from 'node:assert/strict';
_t('dueDateOf: آخر نهاية مرحلة لا أقربها', () => {
  const store = { full: { project_phases: [
    { item_id: 1, end_date: '2026-12-05' }, { item_id: 1, end_date: '2027-06-01' }] } };
  _a.equal(_dd(store, { id: 1 }, '2026-12-01'), '2027-06-01');
  _a.equal(_dd(store, { id: 2 }, '2026-12-01'), null);
});

/* v6.61: مجالس بلا محافظ (أعمالها تحت مفهوم بلا محفظة) تظهر تحت «الكل» */
function mkLoose() {
  const s = mkStore();
  const councils = [...s.councils, { id: 'c3', name_ar: 'بصيرة', sort_order: 3 }, { id: 'c4', name_ar: 'رواد', sort_order: 4 }];
  const full = { ...s.full, councils,
    concepts: [...s.full.concepts, { id: 'kb', council_id: 'c3', name: 'ب' }, { id: 'kr', council_id: 'c4', name: 'ر' }],
    initiatives: [{ id: 'i3', parent_id: 'kb', name: 'مبادرة بصيرة' }],
    projects: [...s.full.projects, { id: 'y3', parent_id: 'kb', name: 'مشروع بصيرة' }, { id: 'y4', parent_id: 'kr', name: 'مشروع رواد' }],
    project_phases: [...s.full.project_phases, { item_id: 'y4', end_date: '2026-01-01', status: 'active' }] };
  return { full, councils, hierarchy: buildHierarchy(full, councils, {}) };
}
test('«الكل»: كل المجالس وأعمالها خارج المحافظ في صفوف «بلا محفظة»', () => {
  const R = rowsModel(mkLoose(), F(), { today: T });
  const loose = R.rows.filter(r => r.synthetic);
  assert.deepEqual(loose.map(r => r.councilId).sort(), ['c3', 'c4']);
  assert.deepEqual(loose.map(r => r.href).sort(), ['#councils?gv=tree&f_o=&at=council%3Ac3', '#councils?gv=tree&f_o=&at=council%3Ac4'], 'T4: إلى مجلسه في الشجرة، بلا تحويل');
  assert.equal(R.rows.find(r => r.id === 'c:c3').n, 2);
  assert.equal(R.total.n, 7);                       /* 4 في محافظ + 3 بلا محفظة */
  assert.equal(R.total.portfolios, 4);
  assert.ok(R.total.late >= 3);                      /* x1,x2 + y4 */
  assert.deepEqual(R.councils.map(c => c.id).sort(), ['c1', 'c2', 'c3', 'c4']);
  assert.equal(R.councils.find(c => c.id === 'c3').n, 2);
  const M = boardModel(mkLoose(), F(), 'line', T);
  assert.equal(M.kpi.active, 7);                    /* D1: المنتهي خارج المصفوفة كـrowsModel */
  assert.ok(M.councils.some(c => c.rows.some(r => r.pf.synthetic && r.total === 2)));
});
test('f_c يحصر كل رقم في المجلس، والتعارض مع المحفظة لا يوسّع النتائج', () => {
  const R = rowsModel(mkLoose(), F({ f_c: 'c3' }), { today: T });
  assert.deepEqual(R.rows.map(r => r.id), ['c:c3']);
  assert.equal(R.total.n, 2); assert.equal(R.total.late, 0); assert.equal(R.total.portfolios, 0);
  const R2 = rowsModel(mkLoose(), F({ f_c: 'c2', f_pf: 'pg' }), { today: T });
  assert.deepEqual(R2.scope.pf, ['pg']);
  assert.equal(R2.rows.length, 0);
  assert.equal(R2.total.n, 0);
  assert.equal(boardModel(mkLoose(), F({ f_c: 'c2', f_pf: 'pg' }), 'line', T).items.length, 0);
  const M = boardModel(mkLoose(), F({ f_c: 'c4' }), 'line', T);
  assert.equal(M.kpi.active, 1); assert.equal(M.kpi.late, 1);
});

/* P3: من تحكمه خطته العامة فموعده منها، لا من مخطِّط انتهى */
test('dueDateOf: آخر مرحلة معتمدة مفتوحة حين تحكم الخطة العامة، والمخطِّط حين يحكم هو', () => {
  const plan = { tasks: [{ id: 't', name: 'م', level: 0, start: '2026-01-01', finish: '2026-10-21', percent: 0 }] };
  const mk = (phases) => ({ full: { products: [{ id: 'p', name: 'م', planner_project_id: 'X' }], project_phases: phases }, planDataOf: () => plan });
  const raw = { id: 'p', planner_project_id: 'X' }, ph = (id, end_date, x = {}) => ({ id, item_id: 'p', name_ar: id, start_date: '2026-12-01', end_date, status: 'not_started', ...x });
  const general = mk([ph('a', '2026-12-30'), ph('b', '2027-05-01', { plan_state: 'proposed' }), ph('c', '2027-04-01', { status: 'completed' }), ph('d', '2027-06-01', { deleted_at: 'x' })]);
  assert.equal(_dd(general, { ...general.full.products[0] }, '2026-12-20'), '2026-12-30');
  const planner = mk([ph('b', '2027-05-01', { plan_state: 'proposed' })]);
  assert.equal(_dd(planner, raw, '2026-12-20'), '2026-10-21', 'لا مرحلة معتمدة: المخطِّط');
});
