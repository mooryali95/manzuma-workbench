/* P1b «الثقة: أفعال سليمة ونطاق ثابت»: موطن العمل مقابل المستوى المختار، وأسماء الصفحات، والموطن المقترح للاعتماد والاستيراد */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const L = await import('../js/level-model.js');
const { tabHref, sectionTabs, pageName, documentTitle } = await import('../js/nav-model.js');
const { homeChoices, worksWithin, PICK_PF } = await import('../js/home-choices.js');

const full = {
  orgs: [{ id: 'o1', name_ar: 'الأول' }, { id: 'o2', name_ar: 'الثاني' }],
  brands: [{ id: 'b1', name: 'براند', org_id: 'o1' }],
  councils: [{ id: 'c1', name_ar: 'مجلس أ', org_id: 'o1' }, { id: 'c1b', name_ar: 'مجلس ب', org_id: 'o1' }, { id: 'c2', name_ar: 'مجلس ج', org_id: 'o2' }, { id: 'c0', name_ar: 'بلا' }],
  portfolios: [{ id: 'p1', name_ar: 'محفظة 1', council_id: 'c1' }, { id: 'p1b', name_ar: 'محفظة 1ب', council_id: 'c1b' }, { id: 'p2', name_ar: 'محفظة 2', council_id: 'c2' }],
  concepts: [{ id: 'k1', name: 'م1', portfolio_id: 'p1', council_id: 'c1' }, { id: 'k2', name: 'م2', portfolio_id: 'p2', council_id: 'c2' }],
  products: [], initiatives: [{ id: 'w2', name: 'عمل الثاني', parent_id: 'k2' }],
  projects: [{ id: 'w1', name: 'عمل الأول', parent_id: 'k1' }, { id: 'w0', name: 'بلا كيان', council_id: 'c0' }]
};

test('الموطن من العمل، والمستوى من الرابط وحده', () => {
  assert.deepEqual(L.workHome('item', { id: 'w2' }, full), { orgId: 'o2', brandId: null });
  assert.equal(L.workHome('board', { f_o: 'o1' }, full), null, 'ليست صفحة عمل');
  assert.equal(L.workHome('item', { id: 'nope' }, full), null);
  for (const [v, p] of [['item', { id: 'w2' }], ['project', { id: 'w2' }], ['concept', { id: 'k2' }], ['portfolio', { pf: 'p2' }]]) {
    assert.deepEqual(L.resolveLevel(v, { ...p, f_o: 'o1' }, full), { orgId: 'o1', brandId: null }, v);
    assert.deepEqual(L.resolveLevel(v, { ...p, f_o: '' }, full), L.TOP, v + ' من القمة');
  }
  assert.deepEqual(L.resolveLevel('org', { o: 'o2', f_o: 'o1' }, full), { orgId: 'o2', brandId: null }, 'صفحة الكيان تنقل المستوى كما كانت');
  assert.deepEqual(L.resolveLevel('councils', { council: 'c2', f_o: 'o1' }, full), { orgId: 'o2', brandId: null }, 'وصفحة المجلس');
});

test('الرابط المشارَك بلا مستوى يُفتح في القمة، وبمستوى يبقى', () => {
  assert.deepEqual(L.bootWorkParams('item', { id: 'w1' }), { id: 'w1', f_o: '' });
  assert.deepEqual(L.bootWorkParams('item', { id: 'w1', f_o: 'o2' }), { id: 'w1', f_o: 'o2' });
  assert.deepEqual(L.bootWorkParams('item', { id: 'w1', f_b: 'b1' }), { id: 'w1', f_b: 'b1' });
  assert.deepEqual(L.bootWorkParams('board', {}), {});
});

test('سطر «📍» حين يخالف الموطن المستوى وحده', () => {
  const lv = { orgId: 'o1', brandId: null };
  assert.equal(L.awayNote(full, 'item', L.TOP, { orgId: 'o2', brandId: null }), null, 'القمة تضم الجميع');
  assert.equal(L.awayNote(full, 'item', lv, { orgId: 'o1', brandId: 'b1' }), null);
  const n = L.awayNote(full, 'item', lv, { orgId: 'o2', brandId: null });
  assert.match(n.text, /هذا العمل في «الثاني»، ومستواك «الأول» كما هو/);
  assert.equal(n.href, '#org?o=o2&f_o=o2');
  assert.match(L.awayNote(full, 'item', lv, { orgId: null, brandId: null }).text, /خارج أي كيان/);
  assert.equal(L.awayNote(full, 'item', lv, { orgId: null, brandId: null }).href, '');
  assert.match(L.awayNote(full, 'portfolio', { orgId: 'o1', brandId: 'b1' }, { orgId: 'o1', brandId: null }).text, /هذه المحفظة خارج هذا البراند/);
});

test('التبويب الرئيسي من صفحة محفظة لا يحمل المحفظة', () => {
  assert.doesNotMatch(tabHref('councils', null, null, 'portfolio?pf=p1'), /f_pf/);
  assert.ok(sectionTabs('portfolio?pf=p1').length > 0);
});

test('اسم الصفحة كما في تبويبها أو اسم السجل، والعنوان بلا تكرار', () => {
  assert.equal(pageName('councils', full), 'المجالس');
  assert.equal(pageName('board?f_o=o1', full), 'الأعمال');
  assert.equal(pageName('today?dk=tasks', full), 'مهامي');
  assert.equal(pageName('lenses?lv=council', full), 'بالنوع');
  assert.equal(pageName('item?id=w1', full), 'عمل الأول');
  assert.equal(pageName('portfolio?pf=p1', full), 'محفظة 1');
  assert.equal(pageName('org?o=o2', full), 'الثاني');
  assert.equal(documentTitle(['المجالس', 'منظومة قيمة'], 'منظومة قيمة'), 'المجالس · منظومة قيمة');
  assert.equal(documentTitle(['المجالس', 'الأول'], 'منظومة قيمة'), 'المجالس · الأول · منظومة قيمة');
  assert.equal(documentTitle(['الأول', 'الأول'], 'منظومة قيمة'), 'الأول · منظومة قيمة');
});

test('الموطن المقترح من كيان الورشة، ولا يُختار أول القائمة', () => {
  const opts = full.portfolios.map(p => ({ value: p.id, label: p.name_ar }));
  let h = homeChoices(full, opts, { orgId: 'o2' });
  assert.equal(h.value, 'p2', 'محفظة واحدة تصلح');
  assert.deepEqual(h.options.map(o => o.value), ['', 'p2', 'p1', 'p1b'], 'محافظ الكيان أولاً');
  h = homeChoices(full, opts, { orgId: 'o1' });
  assert.equal(h.value, '', 'أكثر من واحدة: الاختيار للمستخدم');
  assert.equal(h.options[0].label, PICK_PF);
  assert.equal(homeChoices(full, opts, { orgId: 'o1', councilId: 'c1b' }).value, 'p1b', 'المجلس يحسم');
  assert.equal(homeChoices(full, opts, {}).value, '', 'بلا كيان');
  assert.equal(homeChoices({ ...full, portfolios: [] }, [], { orgId: 'o1' }).value, '');
  assert.equal(homeChoices(full, [opts[0]], {}).value, 'p1');
});

test('أعمال الجهة وحدها', () => {
  const works = ['w1', 'w2', 'w0'].map(value => ({ value }));
  assert.deepEqual(worksWithin(full, works, { orgId: 'o1' }).map(w => w.value), ['w1']);
  assert.deepEqual(worksWithin(full, works, { councilId: 'c2' }).map(w => w.value), ['w2']);
  assert.equal(worksWithin(full, works, {}).length, 3);
});
