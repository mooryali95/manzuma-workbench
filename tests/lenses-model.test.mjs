import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lensContext, pfLens, pfCellDetail, councilLens, orgLens, lensParams, lensOf, OTHER, NO_ORG } from '../js/lenses-model.js';

const TODAY = '2026-06-01';
const full = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة', sort_order: 1 }, { id: 'o2', name_ar: 'رواد', sort_order: 2 }, { id: 'o3', name_ar: 'مؤرشف', deleted_at: '2026-01-01' }],
  council_kinds: [{ id: 'exec', label_ar: 'تنفيذي', sort_order: 1 }, { id: 'founding', label_ar: 'تأسيس', sort_order: 2 }, { id: 'trustees', label_ar: 'أمناء', sort_order: 3 }],
  portfolio_kinds: [{ id: 'growth', label_ar: 'نمو', sort_order: 1, paired_council_kind: 'exec' }, { id: 'founding', label_ar: 'تأسيس', sort_order: 2, paired_council_kind: 'founding' }, { id: 'vision', label_ar: 'رؤية', sort_order: 3, paired_council_kind: 'trustees' }],
  councils: [
    { id: 'c1', name_ar: 'تنفيذي منظومة', org_id: 'o1', kind: 'exec', seat_count: 2 },
    { id: 'c2', name_ar: 'تأسيس رواد', org_id: 'o2', kind: 'founding' },
    { id: 'c3', name_ar: 'بلا كيان', kind: null }],
  portfolios: [
    { id: 'p1', name_ar: 'نمو منظومة', council_id: 'c1', kind: 'growth' },
    { id: 'p2', name_ar: 'تأسيس رواد', council_id: 'c2' },           /* النوع من المجلس المقترن */
    { id: 'p3', name_ar: 'حرة', council_id: 'c3' },                  /* بلا نوع ← أخرى */
    { id: 'px', name_ar: 'محذوفة', council_id: 'c1', kind: 'growth', deleted_at: '2026-01-01' }],
  concepts: [{ id: 'k1', portfolio_id: 'p1' }, { id: 'k2', portfolio_id: 'p2' }, { id: 'k3', portfolio_id: 'p3' }],
  products: [{ id: 'w1', name: 'منتج أ', parent_id: 'k1' }, { id: 'w9', name: 'مؤرشف', parent_id: 'k1', is_active: false }],
  initiatives: [{ id: 'w2', name: 'مبادرة ب', parent_id: 'k1' }],
  projects: [{ id: 'w3', name: 'مشروع ج', parent_id: 'k2' }, { id: 'w4', name: 'مشروع فرعي', parent_item_id: 'w1' }],
  project_phases: [
    { id: 'ph1', item_id: 'w1', start_date: '2026-01-10', end_date: '2026-03-01', status: 'in_progress' },   /* فائتة ← متأخر */
    { id: 'ph2', item_id: 'w2', start_date: '2026-05-01', end_date: '2026-09-01', status: 'in_progress' }],
  item_links: [{ id: 'l1', item_id: 'w3', target_kind: 'portfolio', target_id: 'p1', role: 'serves' }],
  brands: [{ id: 'b1', org_id: 'o1' }, { id: 'b2', org_id: 'o1' }, { id: 'b3', org_id: 'o2', deleted_at: 'x' }],
  council_seats: [{ id: 's1', council_id: 'c1', seat_no: 1, individual_id: 'i1', status: 'confirmed' }],
  individuals: [{ id: 'i1', name_ar: 'سارة' }],
  council_reqs: [{ id: 'r1', council_id: 'c2', title: 'الميثاق', status: 'done' }, { id: 'r2', council_id: 'c2', title: 'الخطة', status: 'pending', due_on: '2026-01-01' }]
});

test('المعاملات: المنظور الافتراضي المحافظ', () => {
  assert.equal(lensOf('x'), 'pf');
  assert.deepEqual(lensParams({ lv: 'council', lvo: 'o1', lvk: 'growth' }), { lv: 'council', kind: 'growth', org: 'o1' });
});

test('منظور المحافظ: الأعمدة والخلايا والمجموع', () => {
  const M = pfLens(full(), { today: TODAY });
  assert.deepEqual(M.rows.map(r => r.id), ['o1', 'o2', NO_ORG], 'المحذوف خارجها و«بلا كيان» آخراً');
  assert.deepEqual(M.cols.map(c => c.id), ['founding', 'growth', 'vision', OTHER], '«أخرى» عند الحاجة');
  const g = M.cells['o1|growth'];
  assert.equal(g.n, 3, 'منتج ومبادرة ومشروع فرعي تحت المنتج (المؤرشف والمحذوفة خارج العدّ)');
  assert.equal(g.overdue, 1);
  assert.equal(g.health.late, 1); assert.equal(g.health.on_track, 1); assert.equal(g.health.other, 1);
  assert.equal(g.shared, 1, 'مشروع رواد مرتبط بها');
  assert.equal(M.cells['o2|founding'].n, 1, 'النوع من المجلس المقترن');
  assert.equal(M.cells[NO_ORG + '|' + OTHER].pfs, 1);
  assert.equal(M.total.growth.n, 3); assert.equal(M.total.founding.n, 1);
});

test('تفاصيل الخلية: 📍 موطن و🔗 مرتبط بالتواريخ', () => {
  const D = pfCellDetail(full(), 'o1', 'growth', { today: TODAY });
  assert.equal(D.portfolios.length, 1);
  const p = D.portfolios[0];
  assert.deepEqual(p.works.map(w => w.name), ['مبادرة ب', 'مشروع فرعي', 'منتج أ']);
  const w1 = p.works.find(w => w.id === 'w1');
  assert.equal(w1.start, '2026-01-10'); assert.equal(w1.end, '2026-03-01'); assert.equal(w1.kindLabel, 'منتج');
  assert.equal(p.linked.length, 1); assert.equal(p.linked[0].linked, true); assert.match(p.linked[0].home, /تأسيس رواد/);
  assert.equal(pfCellDetail(full(), 'nope', 'growth', { today: TODAY }), null);
});

test('النطاق: مجالس محصورة تحصر الكيانات', () => {
  const f = full();
  const M = pfLens(f, { today: TODAY, councils: [f.councils[1]], restricted: true });
  assert.deepEqual(M.rows.map(r => r.id), ['o2']);
  assert.equal(M.cells['o2|founding'].n, 1);
  assert.equal(M.cols.some(c => c.id === OTHER), false);
});

test('منظور المجالس: المقاعد والمتطلبات بالنوع', () => {
  const M = councilLens(full(), { today: TODAY });
  assert.deepEqual(M.cols.map(c => c.id), ['founding', 'exec', 'trustees', OTHER]);
  const [c1] = M.cells['o1|exec'];
  assert.deepEqual(c1.seats, { confirmed: 1, total: 2, complete: false });
  const [c2] = M.cells['o2|founding'];
  assert.equal(c2.reqs.done, 1); assert.equal(c2.reqs.total, 2); assert.equal(c2.reqs.overdue, 1);
  assert.equal(M.cells['o1|founding'].length, 0);
});

test('منظور الكيانات: البراندات والمجالس والمحافظ بالنوع', () => {
  const cards = orgLens(full(), { today: TODAY });
  const o1 = cards.find(c => c.id === 'o1');
  assert.equal(o1.brands, 2); assert.equal(o1.works, 3); assert.equal(o1.shared, 1);
  assert.equal(o1.councils[0].kindLabel, 'تنفيذي');
  assert.deepEqual(o1.kinds.map(k => k.id), ['growth']);
  assert.equal(cards.find(c => c.id === 'o2').brands, 0, 'المحذوف خارج العدّ');
});

test('بلا مبالغ: لا حقول مالية في المخرجات', () => {
  const f = full();
  f.products[0].budget = 999999;
  const ctx = lensContext(f, { today: TODAY });
  const s = JSON.stringify([pfLens(f, { ctx }), councilLens(f, { ctx }), orgLens(f, { ctx }), pfCellDetail(f, 'o1', 'growth', { ctx })]);
  assert.doesNotMatch(s, /999999|budget|amount/);
});

test('(1) المؤرشف بنفسه أو بأبيه (خط/محفظة/مجلس/عمل أب) خارج العدّ والتفاصيل', () => {
  const f = full();
  f.products.push({ id: 'wa', name: 'مؤرشف بنفسه', parent_id: 'k1', status: 'archived', archived_at: '2026-01-01' });
  f.projects.push({ id: 'wsub', name: 'فرعي لأب مؤرشف', parent_item_id: 'wa' });
  let M = pfLens(f, { today: TODAY });
  assert.equal(M.cells['o1|growth'].n, 3);
  assert.equal(M.total.growth.n, 3);
  assert.ok(!pfCellDetail(f, 'o1', 'growth', { today: TODAY }).portfolios[0].works.some(w => ['wa', 'wsub'].includes(w.id)));
  const g = full(); g.portfolios[0].status = 'archived'; g.portfolios[0].archived_at = '2026-01-01';
  M = pfLens(g, { today: TODAY, councils: g.councils });
  assert.equal(M.cells['o1|growth'].n, 0, 'محفظة مؤرشفة ← أعمالها خارج العدّ');
  const h = full(); h.councils[1].status = 'archived'; h.councils[1].archived_at = '2026-01-01';
  assert.equal(pfLens(h, { today: TODAY, councils: h.councils }).cells['o2|founding'].n, 0, 'مجلس مؤرشف');
});

test('(2) الخط المحذوف أو المؤرشف لا يعطي موطناً', () => {
  const f = full(); f.concepts[0].deleted_at = '2026-01-01';
  assert.equal(pfLens(f, { today: TODAY }).cells['o1|growth'].n, 0);
  const g = full(); g.concepts[0].status = 'archived'; g.concepts[0].archived_at = '2026-01-01';
  assert.equal(pfLens(g, { today: TODAY }).cells['o1|growth'].n, 0);
});

test('(3) المرتبط الذي موطنه خارج النطاق لا يتسرّب', () => {
  const f = full();
  const M = pfLens(f, { today: TODAY, councils: [f.councils[0]], restricted: true });
  assert.equal(M.cells['o1|growth'].shared, 0, 'موطن w3 في مجلس رواد خارج النطاق');
  assert.equal(pfCellDetail(f, 'o1', 'growth', { today: TODAY, councils: [f.councils[0]], restricted: true }).portfolios[0].linked.length, 0);
  assert.equal(pfLens(f, { today: TODAY }).cells['o1|growth'].shared, 1, 'بلا نطاق يظهر');
});

test('(5) 🔗 المجموع والكيان أعمال مميزة', () => {
  const f = full();
  f.councils.push({ id: 'c4', name_ar: 'تنفيذي رواد', org_id: 'o2', kind: 'exec' });
  f.portfolios.push({ id: 'p4', name_ar: 'نمو رواد', council_id: 'c4', kind: 'growth' }, { id: 'p5', name_ar: 'نمو ثانية', council_id: 'c1', kind: 'growth' });
  f.item_links.push({ id: 'l2', item_id: 'w3', target_kind: 'portfolio', target_id: 'p4', role: 'serves' },
    { id: 'l3', item_id: 'w3', target_kind: 'portfolio', target_id: 'p5', role: 'shares' });
  const M = pfLens(f, { today: TODAY });
  assert.equal(M.cells['o1|growth'].shared, 1, 'محفظتان في الخلية ← عمل واحد');
  assert.equal(M.total.growth.shared, 1, 'خليتان في العمود ← عمل واحد');
  assert.equal(orgLens(f, { today: TODAY }).find(c => c.id === 'o1').shared, 1);
});

test('خارج الفترة أو الوسم يُحفظ للمحفظة بلا عدّ (outsideByPf)، والمربوط بالمجلس نفسه في directByCouncil', () => {
  const f = full();
  f.item_links.push({ id: 'l2', item_id: 'w3', target_kind: 'council', target_id: 'c1', role: 'serves' });
  const whole = lensContext(f, { today: TODAY }), ids = (m, k) => (m.get(k) || []).map(w => w.id);
  assert.ok(ids(whole.worksByPf, 'p1').includes('w2'));
  assert.equal(whole.outsideByPf.size, 0, 'بلا مرشّح لا شيء خارجه');
  const works = [...whole.items.values()].map(x => x.r).filter(r => r.id !== 'w2');
  const ctx = lensContext(f, { today: TODAY, works });
  assert.deepEqual(ids(ctx.outsideByPf, 'p1'), ['w2'], 'الساقط وحده باهت');
  assert.equal(ids(ctx.worksByPf, 'p1').length, ids(whole.worksByPf, 'p1').length - 1, 'ولا يُعدّ');
  assert.deepEqual([...ctx.directByCouncil.get('c1').keys()], ['w3']);
  assert.equal(ctx.directByCouncil.has('c2'), false);
});
