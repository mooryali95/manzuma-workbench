/* N2 «خريطة الشبكة»: النموذج النقي */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNetwork, summaryLine, netFilters, aggregate, nodeHref } from '../js/network-model.js';

const T0 = '2026-12-19';
const fx = () => ({
  orgs: [{ id: 'oa', name_ar: 'كيان ألف', sort_order: 1 }, { id: 'ob', name_ar: 'كيان باء', sort_order: 2 }, { id: 'oz', name_ar: 'مؤرشف', archived_at: '2026-01-01' }],
  councils: [
    { id: 'ca_ex', name_ar: 'التنفيذي', kind: 'exec', org_id: 'oa', sort_order: 1 },
    { id: 'ca_f', name_ar: 'التأسيسي', kind: 'founding', org_id: 'oa', sort_order: 2 },
    { id: 'cb', name_ar: 'مجلس باء', kind: 'trustees', org_id: 'ob' },
    { id: 'cx', name_ar: 'مؤرشف', org_id: 'oa', archived_at: '2026-01-01' }],
  portfolios: [
    { id: 'pa_g', name_ar: 'نمو ألف', kind: 'growth', council_id: 'ca_ex' },
    { id: 'pa_f', name_ar: 'تأسيس ألف', kind: 'founding', council_id: 'ca_f' },
    { id: 'pb_v', name_ar: 'رؤية باء', kind: 'vision', council_id: 'cb' },
    { id: 'p_dead', name_ar: 'محذوفة', kind: 'growth', council_id: 'ca_ex', deleted_at: '2026-01-01' }],
  concepts: [{ id: 'k1', name: 'مفهوم ألف', portfolio_id: 'pa_g', council_id: 'ca_ex' }],
  products: [{ id: 'w_prod', name: 'منتج', parent_id: 'k1' }],
  initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع ألف', portfolio_id: 'pa_f' },
    { id: 'w2', name: 'مشروع باء', portfolio_id: 'pb_v' },
    { id: 'w_arch', name: 'مؤرشف', portfolio_id: 'pa_f', archived_at: '2026-01-01' }],
  item_links: [{ id: 'l1', item_id: 'w1', target_kind: 'portfolio', target_id: 'pb_v', role: 'serves' }],
  tasks: [
    { id: 't_org', link_level: 'org', link_id: 'oa', due_date: '2026-12-01' },
    { id: 't_c', link_level: 'council', link_id: 'ca_ex' },
    { id: 't_w1', link_level: 'item', link_id: 'w1', due_date: '2026-12-10' },
    { id: 't_prod', link_level: 'item', link_id: 'w_prod' },
    { id: 't_done', link_level: 'item', link_id: 'w1', done: true },
    { id: 't_b', link_level: 'portfolio', link_id: 'pb_v' }]
});
const V = { w1: 'late', w2: 'on_track', w_prod: 'at_risk' };
const build = (lvl = {}, access = null, filters = {}, f = fx()) => buildNetwork(f, { orgId: null, brandId: null, ...lvl }, access, { today: T0, verdictOf: (r) => V[r.id] || 'noplan', filters });

test('القمة: الكيانات جذور والهيكل بالأعمدة', () => {
  const N = build();
  assert.deepEqual(N.roots, ['org:oa', 'org:ob']);
  const oa = N.nodes.get('org:oa');
  assert.deepEqual(oa.children, ['council:ca_f', 'council:ca_ex', 'kind:oa:founding', 'kind:oa:growth'], 'المجالس بترتيب النوع ثم مجموعات المحافظ بالنوع');
  assert.deepEqual(N.nodes.get('kind:oa:growth').children, ['portfolio:pa_g']);
  assert.deepEqual(N.nodes.get('portfolio:pa_g').children.sort(), ['concept:k1', 'item:w_prod']);
  assert.ok(N.nodes.get('council:ca_ex').governs.includes('portfolio:pa_g'));
  assert.ok(N.edges.some(e => e.type === 'govern' && e.from === 'council:ca_ex' && e.to === 'portfolio:pa_g'));
  assert.equal(nodeHref(oa), '#org?o=oa&f_o=oa');
});

test('المؤرشف والمحذوف خارج الشبكة', () => {
  const N = build();
  for (const id of ['org:oz', 'council:cx', 'portfolio:p_dead', 'item:w_arch']) assert.ok(!N.nodes.has(id), id);
});

test('مستوى الكيان يعرضه وحده، وتغيير المستوى يعيد البناء', () => {
  const N = build({ orgId: 'ob' });
  assert.deepEqual(N.roots, ['org:ob']);
  assert.equal(N.summary.portfolios, 1);
  assert.ok(!N.nodes.has('item:w1'));
});

test('عدّ المهام: مهمة الكيان والمجلس ترتفع، والمنجزة خارج العدّ', () => {
  const N = build();
  const oa = N.nodes.get('org:oa');
  assert.equal(oa.tasks, 4, 'الكيان: مهمته ومهمة مجلسه ومهمتا أعماله');
  assert.equal(oa.overdue, 2);
  assert.equal(N.nodes.get('council:ca_ex').tasks, 2, 'المجلس: مهمته ومهمة المنتج تحته');
  assert.equal(N.nodes.get('item:w1').tasks, 1);
  assert.equal(N.nodes.get('concept:k1').tasks, 1);
  assert.equal(N.nodes.get('kind:oa:growth').tasks, 1);
  assert.equal(N.summary.tasks, 5);
  assert.equal(N.summary.overdue, 2);
});

test('الحكم: للعمل من verdictOf، وللحاويات الأسوأ مع العدّ', () => {
  const N = build();
  assert.equal(N.nodes.get('item:w1').verdict, 'late');
  assert.equal(N.nodes.get('org:oa').verdict, 'late');
  assert.deepEqual(N.nodes.get('org:oa').counts, { late: 1, at_risk: 1 });
  assert.equal(N.nodes.get('portfolio:pa_g').verdict, 'at_risk');
  assert.equal(N.nodes.get('concept:k1').verdict, 'at_risk');
  assert.equal(N.nodes.get('org:ob').verdict, 'on_track');
  assert.equal(aggregate([]).worst, null);
});

test('رابط عابر للكيانات متقطع بدوره', () => {
  const N = build();
  const l = N.edges.find(e => e.type === 'link');
  assert.equal(l.from, 'item:w1'); assert.equal(l.to, 'portfolio:pb_v');
  assert.equal(l.role, 'serves'); assert.equal(l.cross, true);
  assert.equal(N.summary.links, 1);
  assert.equal(build({ orgId: 'oa' }).summary.links, 0, 'الهدف خارج المستوى');
});

test('الصلاحية: بلا المحافظ لا محافظ ولا أعمال، ورؤية المجلس تحصر', () => {
  const noPf = build({}, { canSee: (k) => k !== 'portfolios' });
  assert.equal(noPf.summary.portfolios, 0); assert.equal(noPf.summary.works, 0);
  const onlyB = build({}, { canSee: () => true, canSeeCouncil: (c) => c === 'cb' });
  assert.deepEqual(onlyB.roots, ['org:ob']);
  assert.equal(onlyB.summary.works, 1);
});

test('الفلاتر: نوع المحفظة والمجلس والبحث', () => {
  assert.deepEqual(netFilters({ pk: 'growth', f_c: 'ca_ex', nq: ' منتج ', nt: '0' }), { pk: 'growth', council: 'ca_ex', q: 'منتج', tasks: false });
  assert.equal(netFilters({ pk: 'bad' }).pk, '');
  const g = build({}, null, { pk: 'growth' });
  assert.equal(g.summary.portfolios, 1); assert.ok(!g.nodes.has('item:w1'));
  const c = build({}, null, { council: 'cb' });
  assert.deepEqual(c.roots, ['org:ob']);
  const q = build({}, null, { q: 'منتج' });
  assert.ok(q.nodes.has('item:w_prod') && q.nodes.has('org:oa') && !q.nodes.has('item:w2'));
});

test('سطر الملخص', () => {
  const s = build().summary;
  assert.equal(summaryLine(s), '2 كيان · 3 مجلس · 3 محفظة · 3 عمل · 5 مهمة مفتوحة (2 متأخرة) · 1 رابط مشترك');
  assert.ok(!summaryLine(s, { tasks: false }).includes('مهمة'));
});

/* ─── المراجعة: العدّ يطابق المرسوم ─── */
test('مجلس محجوب أو خارج f_c لا يُحسب في الكيان ولا الملخص', () => {
  const hid = build({}, { canSee: () => true, canSeeCouncil: (c) => c !== 'ca_ex' });
  assert.equal(hid.nodes.get('org:oa').tasks, 2, 'مهمة الكيان ومهمة w1 فقط');
  assert.equal(hid.summary.tasks, 3, 'ومهمة محفظة باء');
  const fc = build({}, null, { council: 'ca_f' });
  assert.equal(fc.nodes.get('org:oa').tasks, 1, 'f_c: مهمة w1 وحدها، ومهمة الكيان خارج فلتر المجلس');
  assert.equal(fc.summary.tasks, 1);
});
test('مهام على مؤرشف أو محذوف أو براند مؤرشف لا تُحسب', () => {
  const f = fx();
  f.tasks.push({ id: 'ta', link_level: 'item', link_id: 'w_arch' }, { id: 'tp', link_level: 'portfolio', link_id: 'p_dead' },
    { id: 'tk', link_level: 'concept', link_id: 'k_dead' }, { id: 'tbr', link_level: 'brand', link_id: 'br_x' }, { id: 'tbl', link_level: 'brand', link_id: 'br_ok' });
  f.concepts.push({ id: 'k_dead', name: 'x', portfolio_id: 'pa_g', deleted_at: '2026-01-01' });
  f.brands = [{ id: 'br_x', org_id: 'oa', portfolio_id: 'pa_f', archived_at: '2026-01-01' }, { id: 'br_ok', org_id: 'oa', portfolio_id: 'pa_f' }];
  const N = build({}, null, {}, f);
  assert.equal(N.summary.tasks, 6, 'الأصل 5 + مهمة البراند الحي');
  assert.equal(N.nodes.get('portfolio:pa_f').tasks, 2);
});
test('pk يحصر العدّ: مهمة الكيان بنوعها', () => {
  const g = build({}, null, { pk: 'growth' });
  assert.equal(g.nodes.get('org:oa').tasks, 1, 'مهمتا الكيان والمجلس (تأسيس افتراضاً) خارج «نمو»؛ مهمة المنتج وحدها');
  const f = fx(); f.tasks[0].pf_kind = 'growth';
  assert.equal(build({}, null, { pk: 'growth' }, f).nodes.get('org:oa').tasks, 2);
  f.tasks[1].pf_kind = 'growth';
  assert.equal(build({}, null, { pk: 'growth' }, f).nodes.get('org:oa').tasks, 3);
});
test('البحث يعيد الحساب: الملخص والعدّ والروابط والحكم', () => {
  const q = build({}, null, { q: 'منتج' });
  assert.equal(q.summary.tasks, 2, 'مهمة الكيان ومهمة المنتج');
  assert.equal(q.summary.links, 0);
  assert.equal(q.nodes.get('org:oa').verdict, 'at_risk', 'w1 المتأخر خارج البحث');
  assert.equal(q.nodes.get('org:oa').tasks, 2);
});
test('ثابت: الملخص = مجموع المهام على مواطنها المرسومة', () => {
  for (const flt of [{}, { pk: 'growth' }, { council: 'ca_ex' }, { q: 'باء' }, { q: 'منتج' }]) {
    const N = build({}, null, flt);
    const roots = N.roots.reduce((a, r) => a + N.nodes.get(r).tasks, 0);
    assert.equal(roots, N.summary.tasks, JSON.stringify(flt));
    for (const n of N.nodes.values()) for (const c of n.children) assert.ok(N.nodes.get(c).tasks <= n.tasks, c);
  }
});
