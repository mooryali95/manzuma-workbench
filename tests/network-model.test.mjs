/* N2 «خريطة الشبكة»: النموذج النقي */
import test from 'node:test';
import assert from 'node:assert/strict';
import { oneSourceSeed } from './fixtures/one-source-seed.mjs';
import { lensContext } from '../js/lenses-model.js';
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
  assert.deepEqual([N.summary.linksIn, N.summary.linksOut, N.summary.linksInside, N.outside.length], [0, 0, 1, 0], 'في القمة لا طرف خارجي');
});

/* تغيّر المتوقع عمداً (T4 ج): كان رابط الكيان الواحد يسقط (0) لأن طرفه الآخر خارج المستوى؛ صار يبقى بطرف باهت */
test('داخل الكيان: الرابط العابر يبقى بطرف باهت باسم كيانه، وخارج العدّ', () => {
  const before = (o) => { const f = fx(); f.item_links = []; return build({ orgId: o }, null, {}, f).summary; };
  const A = build({ orgId: 'oa' }), B = build({ orgId: 'ob' });
  const same = (N, o) => { for (const k of ['orgs', 'councils', 'portfolios', 'works', 'tasks', 'overdue']) assert.equal(N.summary[k], before(o)[k], `${o} ${k}: الطرف الخارجي لا يُعدّ`); };
  same(A, 'oa'); same(B, 'ob');
  /* الصادر: موطن العمل هنا، ومكانه الآخر في «باء» */
  assert.deepEqual(A.outside, ['out:portfolio:pb_v']);
  const o = A.nodes.get('out:portfolio:pb_v');
  assert.deepEqual([o.type, o.label, o.at, o.verdict, o.tasks, o.href], ['outside', 'رؤية باء', 'كيان باء', null, 0, '#portfolio?pf=pb_v']);
  assert.deepEqual([A.summary.linksIn, A.summary.linksOut, A.summary.linksInside, A.summary.shared], [0, 1, 0, 0]);
  assert.deepEqual(A.edges.filter(e => e.type === 'link').map(e => [e.from, e.to, e.way, e.cross]), [['item:w1', 'out:portfolio:pb_v', 'out', true]]);
  /* الوارد: عمل «ألف» يخدم محفظة هنا */
  assert.deepEqual(B.outside, ['out:project:w1']);
  assert.deepEqual([B.nodes.get('out:project:w1').at, B.nodes.get('out:project:w1').href], ['كيان ألف', '#item?id=w1']);
  assert.deepEqual([B.summary.linksIn, B.summary.linksOut, B.summary.shared], [1, 0, 1]);
  assert.equal(B.nodes.get('org:ob').verdict, 'on_track', 'حكم العمل الخارجي لا يدخل حكم الكيان');
  assert.ok(!B.roots.some(r => r.startsWith('out:')));
});

test('«أعمال مشتركة» تعريف واحد: ملخص الشبكة = صفّ الكيان، والوارد يُعدّ عملاً مرة مهما تعددت روابطه', () => {
  const F = oneSourceSeed(T0);
  F.item_links.push({ id: 'x1', item_id: 'w_m_exec_ok', target_kind: 'portfolio', target_id: 'pf_c_exec', role: 'serves' },
    { id: 'x2', item_id: 'w_m_exec_ok', target_kind: 'council', target_id: 'c_c_founding', role: 'shares' },          /* العمل نفسه إلى مجلس آخر */
    { id: 'x3', item_id: 'w_c_exec_ok', target_kind: 'concept', target_id: 'k_c_founding', role: 'depends' },          /* داخلي */
    { id: 'x4', item_id: 'w_direct', target_kind: 'item', target_id: 'w_a_exec_ok', role: 'depends' });                /* عمل على مجلس بلا محفظة */
  F.projects.push({ id: 'w_direct', name: 'على المجلس', council_id: 'c_c_exec', is_active: true });
  const row = lensContext(F, { today: T0 }).sharedByOrg;
  const at = (orgId) => buildNetwork(F, { orgId, brandId: null }, null, { today: T0 }).summary;
  assert.deepEqual(['org_m', 'org_c', 'org_a', 'org_q'].map(o => [at(o).shared, row.get(o)?.size || 0]), [[2, 2], [2, 2], [1, 1], [0, 0]]);
  assert.deepEqual([at('org_c').linksIn, at('org_c').linksOut, at('org_c').linksInside, at('org_c').links], [3, 2, 1, 6]);
  /* القمة: كل رابط مرة، والعابر عمل مميز */
  assert.deepEqual([at(null).links, at(null).linksInside, at(null).shared], [7, 7, 5]);
  assert.match(summaryLine(at('org_c')), /أعمال مشتركة 2 · روابط 6 \(وارد 3، صادر 2، داخلي 1\)$/);
});

test('الطرف الذي لا يراه المستخدم يسقط رابطه كله ولا يُذكر له اسم', () => {
  const names = (N) => JSON.stringify([...N.nodes.values()]);
  /* مجلس «باء» محجوب: من بيانات المستخدم (RLS) أو بدالة الرؤية */
  const f = fx(); f.councils = f.councils.filter(c => c.id !== 'cb');
  for (const N of [build({ orgId: 'oa' }, null, {}, f), build({ orgId: 'oa' }, { canSee: () => true, canSeeCouncil: (c) => c !== 'cb' })]) {
    assert.deepEqual([N.summary.links, N.outside.length], [0, 0]);
    assert.ok(!names(N).includes('باء'));
  }
  /* بلا «المحافظ»: لا روابط أعمال */
  const none = build({ orgId: 'ob' }, { canSee: (k) => k !== 'portfolios' });
  assert.deepEqual([none.summary.links, none.summary.shared, none.outside.length], [0, 0, 0]);
  /* مجلس ظاهر وصفّ كيانه محجوب: يبقى الرابط بلا اسم كيان */
  const g = fx(); g.orgs = g.orgs.filter(o => o.id !== 'ob');
  assert.equal(build({ orgId: 'oa' }, null, {}, g).nodes.get('out:portfolio:pb_v').at, 'كيان خارج نطاقك');
});

test('الفلاتر على الروابط: ما أخفاه النوع يسقط، ومجلس خارج الفلتر في الكيان نفسه يُسمّى باسمه مصحّحاً', () => {
  assert.equal(build({ orgId: 'oa' }, null, { pk: 'growth' }).summary.links, 0, 'w1 في التأسيس');
  const f = fx();
  f.councils.push({ id: 'ca_t', name_ar: 'المجلس الأمناء — كيان ألف', kind: 'trustees', org_id: 'oa' });
  f.item_links = [{ id: 'l2', item_id: 'w1', target_kind: 'council', target_id: 'ca_t', role: 'serves' }];
  const N = build({ orgId: 'oa' }, null, { council: 'ca_f' }, f), o = N.nodes.get('out:council:ca_t');
  assert.deepEqual([o.label, o.at, N.summary.linksOut, N.summary.shared], ['مجلس الأمناء — كيان ألف', 'مجلس الأمناء — كيان ألف', 1, 0]);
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
  assert.equal(summaryLine(s), '2 كيان · 3 مجلس · 3 محفظة · 3 عمل · 5 مهمة مفتوحة (2 متأخرة) · أعمال مشتركة 1 · روابط 1');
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
