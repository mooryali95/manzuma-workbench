import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRelations, filterWorks, filterCols, edgesOf, placesOfWork, worksIntoPlace, summaryParts, treeOf,
  parseRelFilters, relHref, relStats, NO_ORG } from '../js/relations-model.js';

/* «بناء الأهلية» يعيش في نمو منظومة، ويؤسس لمجلس أمناء CMO، ويخدم تأسيس نهر عبر مفهوم */
const F = () => ({
  orgs: [{ id: 'o_m', name_ar: 'منظومة', sort_order: 1 }, { id: 'o_n', name_ar: 'نهر', sort_order: 2 }, { id: 'o_c', name_ar: 'CMO', sort_order: 3 }],
  councils: [
    { id: 'c_m', name_ar: 'التنفيذي', org_id: 'o_m', sort_order: 1 },
    { id: 'c_n', name_ar: 'تأسيسي نهر', org_id: 'o_n', sort_order: 2 },
    { id: 'c_c', name_ar: 'أمناء CMO', org_id: 'o_c', sort_order: 3 },
    { id: 'c_x', name_ar: 'بلا كيان', sort_order: 4 }],
  portfolios: [
    { id: 'p_mg', name_ar: 'النمو', council_id: 'c_m', sort_order: 1 },
    { id: 'p_nf', name_ar: 'التأسيس', council_id: 'c_n', sort_order: 1 },
    { id: 'p_old', name_ar: 'محذوفة', council_id: 'c_n', deleted_at: '2026-01-01' }],
  concepts: [{ id: 'k_n', name: 'مفهوم نهر', portfolio_id: 'p_nf', council_id: 'c_n' }, { id: 'k_m', name: 'عام', portfolio_id: 'p_mg', council_id: 'c_m', is_default_line: true }],
  products: [],
  initiatives: [
    { id: 'i_ah', name: 'بناء الأهلية', parent_id: 'k_m', portfolio_override_id: 'p_mg' },
    { id: 'i_solo', name: 'مبادرة وحيدة', parent_id: 'k_m' }],
  projects: [{ id: 'j_n', name: 'مشروع نهر', parent_id: 'k_n' }, { id: 'j_gone', name: 'محذوف', parent_id: 'k_n', deleted_at: '2026-02-02' }],
  item_links: [
    { id: 'l1', item_id: 'i_ah', target_kind: 'council', target_id: 'c_c', role: 'founds' },
    { id: 'l2', item_id: 'i_ah', target_kind: 'concept', target_id: 'k_n', role: 'serves' },
    { id: 'l3', item_id: 'i_ah', target_kind: 'concept', target_id: 'k_n', role: 'serves' },          /* مكرر بالمكان والدور ← مرة */
    { id: 'l4', item_id: 'i_ah', target_kind: 'portfolio', target_id: 'p_old', role: 'shares' },      /* هدف محذوف ← يسقط */
    { id: 'l5', item_id: 'j_n', target_kind: 'item', target_id: 'i_ah', role: 'depends' },            /* إلى عمل ← موطنه */
    { id: 'l6', item_id: 'i_solo', target_kind: 'council', target_id: 'c_c', role: 'serves', deleted_at: '2026-03-03' },
    { id: 'l7', item_id: 'j_gone', target_kind: 'council', target_id: 'c_c', role: 'serves' }]
});

test('الأعمدة: الكيانات بترتيبها و«بلا كيان» أخيراً، والمحذوف خارجها', () => {
  const R = buildRelations(F());
  assert.deepEqual(R.cols.map(c => c.name), ['منظومة', 'نهر', 'CMO', 'بلا كيان']);
  assert.equal(R.cols.at(-1).id, NO_ORG);
  assert.deepEqual(R.cols[1].councils[0].portfolios.map(p => p.name), ['التأسيس']);
});

test('الروابط: الهدف إلى مفهوم يُنسب إلى محفظته، والمكرر مرة، والمحذوف يسقط، والرابط إلى عمل يُنسب إلى موطنه', () => {
  const R = buildRelations(F());
  const ah = R.works.find(w => w.id === 'i_ah');
  assert.equal(ah.home, 'portfolio:p_mg');
  assert.deepEqual(ah.links.map(l => [l.key, l.role]), [['council:c_c', 'founds'], ['portfolio:p_nf', 'serves']]);
  assert.deepEqual(R.works.find(w => w.id === 'j_n').links.map(l => l.key), ['portfolio:p_mg']);
  assert.equal(R.works.find(w => w.id === 'i_solo').shared, false);
  assert.ok(!R.works.some(w => w.id === 'j_gone'));
  assert.equal(R.places.get('portfolio:p_mg').home, 2);
  assert.equal(R.places.get('council:c_c').linked, 1);
});

test('الفلترة: المشترك فقط افتراضياً، والكيان يلتقط العمل بأي مكان له، والدور والبحث', () => {
  const R = buildRelations(F());
  assert.deepEqual(filterWorks(R, {}).map(w => w.id), ['i_ah', 'j_n']);
  assert.equal(filterWorks(R, { all: true }).length, 3);
  assert.deepEqual(filterWorks(R, { org: 'o_c' }).map(w => w.id), ['i_ah']);
  assert.deepEqual(filterWorks(R, { role: 'depends' }).map(w => w.id), ['j_n']);
  assert.deepEqual(filterWorks(R, { q: 'الاهليه' }).map(w => w.id), ['i_ah']);
  assert.deepEqual(filterWorks(R, { pf: 'p_nf' }).map(w => w.id).sort(), ['i_ah', 'j_n']);
  assert.deepEqual(filterCols(R, { org: 'o_n' }).map(c => c.name), ['نهر']);
});

test('الخطوط والإضاءة والملخّص', () => {
  const R = buildRelations(F());
  const W = filterWorks(R, {});
  const E = edgesOf(W, R.cols);
  assert.deepEqual(E.filter(e => e.work === 'i_ah').map(e => e.type), ['home', 'founds', 'serves']);
  /* مكان مخفي بالفلتر ← خطه يسقط */
  assert.equal(edgesOf(W, filterCols(R, { org: 'o_m' })).filter(e => e.work === 'i_ah').length, 1);
  assert.deepEqual([...placesOfWork(W[0])].sort(), ['council:c_c', 'portfolio:p_mg', 'portfolio:p_nf']);
  assert.deepEqual([...worksIntoPlace(R, W, 'council:c_n')], ['i_ah', 'j_n']);
  const S = summaryParts(R, W[0]);
  assert.equal(S[0].place, 'النمو · التنفيذي · منظومة');
  assert.equal(S[1].label, 'يؤسس لـ');
});

test('الشجرة: العمل تحت موطنه، وفي المكان المرتبط بشارة «من»', () => {
  const R = buildRelations(F());
  const T = treeOf(R, filterWorks(R, { all: true }), R.cols);
  const cmo = T.find(c => c.name === 'CMO').councils[0];
  assert.deepEqual(cmo.linkedWorks.map(w => [w.name, w.from]), [['بناء الأهلية', 'النمو · التنفيذي · منظومة']]);
  assert.deepEqual(T[0].councils[0].portfolios[0].homeWorks.map(w => w.id).sort(), ['i_ah', 'i_solo']);
});

test('الرابط: الفلاتر ذهاباً وإياباً، والقيم الغريبة تُهمل', () => {
  const f = { org: 'o_m', council: '', pf: 'p_mg', role: 'serves', all: true, q: 'بناء', view: 'tree' };
  const h = relHref(f);
  const params = Object.fromEntries(new URLSearchParams(h.split('?')[1]));
  assert.deepEqual(parseRelFilters(params), f);
  assert.equal(parseRelFilters({ rl_r: 'evil', rl_v: 'x' }).role, '');
  assert.equal(relHref({}), '#map?mt=rel', 'T5: وضع في الخريطة');
  assert.equal(relHref({ all: true }), '#map?mt=rel&rl_a=1');
  assert.equal(relStats(buildRelations(F()), filterWorks(buildRelations(F()), {})).links, 3);
});

test('رابط إلى مفهوم مؤرشف لا يُرسم ولا يُنسب إلى مجلسه', () => {
  const f = F();
  f.concepts[0].is_active = false;   /* k_n مؤرشف */
  const R = buildRelations(f);
  assert.deepEqual(R.works.find(w => w.id === 'i_ah').links.map(l => l.key), ['council:c_c']);
  assert.equal(R.places.get('portfolio:p_nf').linked, 0);
});
