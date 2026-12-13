/* V1: نموذج «شريط المستوى» (js/level-model.js) وتصفية البراند في النطاق */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const L = await import('../js/level-model.js');
const { resolveScope, scopeCouncilIds, setScope, effectiveParams } = await import('../js/scope.js');

const full = {
  orgs: [{ id: 'o1', name_ar: 'منظومة الخبرة', sort_order: 1 }, { id: 'o2', name_ar: 'نهر', sort_order: 2 }],
  brands: [
    { id: 'b1', name_ar: 'براند أ', org_id: 'o1', portfolio_id: 'p2' },
    { id: 'b2', name_ar: 'براند ب', org_id: 'o2' },
    { id: 'b3', name_ar: 'براند مشترك', org_id: 'o2' },
    { id: 'bx', name_ar: 'محذوف', org_id: 'o1', deleted_at: '2026-01-01' }],
  brand_orgs: [{ id: 'r1', brand_id: 'b3', org_id: 'o1' }],
  councils: [
    { id: 'c1', name_ar: 'التنفيذي', org_id: 'o1', brand_id: 'b1' },
    { id: 'c2', name_ar: 'الأمناء', org_id: 'o1' },
    { id: 'c3', name_ar: 'مجلس نهر', org_id: 'o2' },
    { id: 'c4', name_ar: 'بلا كيان' },
    { id: 'c5', name_ar: 'منتجات', org_id: 'o1' }],
  portfolios: [{ id: 'p1', name_ar: 'النمو', council_id: 'c2' }, { id: 'p2', name_ar: 'الموطن', council_id: 'c2' }, { id: 'p3', name_ar: 'نهر', council_id: 'c3' }],
  concepts: [{ id: 'k1', name: 'مفهوم', portfolio_id: 'p3', council_id: 'c3' }],
  products: [{ id: 'w1', name: 'عمل البراند', brand_id: 'b1', council_id: 'c5' }, { id: 'w2', name: 'عمل نهر', parent_id: 'k1' }],
  initiatives: [], projects: [{ id: 'w3', name: 'مشروع بلا كيان', council_id: 'c4' }]
};

test('براندات الكيان: الأساس ثم المرتبط عبر wb_brand_orgs، والمحذوف خارجها', () => {
  assert.deepEqual(L.brandsOfOrg(full, 'o1').map(b => b.id), ['b1', 'b3']);
  assert.equal(L.brandsOfOrg(full, 'o1')[1].primary, false);
  assert.deepEqual(L.brandsOfOrg(full, 'o2').map(b => b.id).sort(), ['b2', 'b3']);
  assert.ok(L.brandInOrg(full, 'b3', 'o1'));
  assert.ok(!L.brandInOrg(full, 'b2', 'o1'));
});

test('مجالس البراند: brand_id ومجلس موطنه ومجالس أعماله الموسومة', () => {
  assert.deepEqual(L.brandCouncilIds(full, 'b1').sort(), ['c1', 'c2', 'c5']);
  assert.deepEqual(L.brandCouncilIds(full, 'b2'), []);
  assert.deepEqual(L.brandCouncilIds(full, 'nope'), []);
});

test('اشتقاق المستوى من الرابط: f_o وf_b، والبراند وحده يجلب كيانه، وبراند من كيان آخر يسقط', () => {
  assert.deepEqual(L.resolveLevel('board', {}, full), { orgId: null, brandId: null });
  assert.deepEqual(L.resolveLevel('board', { f_o: 'o1' }, full), { orgId: 'o1', brandId: null });
  assert.deepEqual(L.resolveLevel('board', { f_b: 'b1' }, full), { orgId: 'o1', brandId: 'b1' });
  assert.deepEqual(L.resolveLevel('board', { f_o: 'o1', f_b: 'b3' }, full), { orgId: 'o1', brandId: 'b3' }, 'المرتبط مقبول');
  assert.deepEqual(L.resolveLevel('board', { f_o: 'o1', f_b: 'b2' }, full), { orgId: 'o1', brandId: null });
  assert.deepEqual(L.resolveLevel('board', { f_o: 'ghost' }, full), { orgId: null, brandId: null });
});

test('S2: لا تبديل تلقائي — الصفحة لا تغيّر المستوى، والملاحظة تعرض كيانها بزر', () => {
  assert.deepEqual(L.resolveLevel('org', { o: 'o2', f_o: 'o1' }, full), { orgId: 'o1', brandId: null }, 'بيت كيان آخر لا يبدّل');
  assert.deepEqual(L.resolveLevel('board', { f_o: 'o2', f_c: 'c2' }, full), { orgId: 'o2', brandId: null }, 'فلتر مجلس لا يبدّل');
  assert.deepEqual(L.resolveLevel('board', { council: 'c1' }, full), L.TOP);
  assert.deepEqual(L.resolveLevel('portfolio', { pf: 'p3', f_o: 'o1' }, full), { orgId: 'o1', brandId: null });
  assert.deepEqual(L.resolveLevel('item', { id: 'w2', f_o: 'o1', f_b: 'b1' }, full), { orgId: 'o1', brandId: 'b1' }, 'عمل من كيان آخر لا يبدّل');
  assert.deepEqual(L.resolveLevel('item', { id: 'w1' }, full), L.TOP);
  assert.deepEqual(L.resolveLevel('brands', { b: 'b2' }, full), L.TOP);
  assert.deepEqual(L.resolveLevel('item', { id: 'w3', f_o: 'o1' }, full), { orgId: 'o1', brandId: null });
  /* الملاحظة */
  const n = L.levelNote('item', { id: 'w2', f_o: 'o1' }, full);
  assert.equal(n.text, 'هذا العمل في نهر');
  assert.equal(n.action, 'انتقل إليه');
  assert.deepEqual(n.level, { orgId: 'o2', brandId: null });
  assert.deepEqual(L.levelNote('item', { id: 'w1', f_o: 'o1' }, full), null, 'من الكيان نفسه: لا ملاحظة');
  assert.equal(L.levelNote('item', { id: 'w2' }, full), null, 'في القمة: لا ملاحظة');
  assert.deepEqual(L.levelNote('item', { id: 'w3', f_o: 'o1' }, full).level, L.TOP, 'مجلس بلا كيان ← القمة');
  assert.match(L.levelNote('portfolio', { pf: 'p3', f_o: 'o1' }, full).text, /^هذه المحفظة في نهر/);
  assert.match(L.levelNote('orbit', { c: 'c3', f_o: 'o1' }, full).text, /^هذا المجلس في نهر/);
  assert.equal(L.levelNote('board', { f_o: 'o2', f_c: 'c2' }, full), null, 'فلتر الصفحة ليس صفحة');
  assert.equal(L.levelNote('admin', { c: 'c3', f_o: 'o1' }, full), null, 'خارج المستوى');
  assert.deepEqual(L.levelNote('item', { id: 'w1', f_o: 'o2' }, full).level, { orgId: 'o1', brandId: 'b1' }, 'براند العمل يرافق الانتقال');
});

test('S2: applyLevel(full, level) — البيانات داخل المستوى', () => {
  const top = L.applyLevel(full, L.TOP);
  assert.equal(top.top, true);
  assert.equal(top.councilIds, null);
  assert.equal(top.councils.length, 5);
  assert.ok(top.has('c4'));
  const o1 = L.applyLevel(full, { orgId: 'o1' });
  assert.deepEqual(o1.councils.map(c => c.id).sort(), ['c1', 'c2', 'c5']);
  assert.deepEqual(o1.portfolios.map(p => p.id).sort(), ['p1', 'p2']);
  assert.deepEqual(o1.works.map(w => w.id), ['w1']);
  assert.deepEqual(o1.brands.map(b => b.id).sort(), ['b1', 'b3']);
  assert.ok(!o1.has('c3'));
  const o2 = L.applyLevel(full, { orgId: 'o2' });
  assert.deepEqual(o2.works.map(w => w.id), ['w2']);
  const b1 = L.applyLevel(full, { orgId: 'o1', brandId: 'b1' });
  assert.deepEqual(b1.councils.map(c => c.id).sort(), ['c1', 'c2', 'c5']);
  assert.deepEqual(b1.brands.map(b => b.id), ['b1']);
  assert.deepEqual(L.applyLevel(full, { orgId: 'ghost' }).councilIds, null, 'كيان ميت ← القمة');
  assert.equal(L.applyLevel(full, { orgId: 'o1', brandId: 'b2' }).brandId, null, 'براند من كيان آخر يسقط');
});

test('الصفحات الشخصية والإدارية خارج المستوى: لا تبديل تلقائي', () => {
  assert.deepEqual(L.resolveLevel('admin', { c: 'c3', f_o: 'o1' }, full), { orgId: 'o1', brandId: null });
  assert.ok(L.OUTSIDE_VIEWS.has('today') && L.OUTSIDE_VIEWS.has('workshops'));
  assert.match(L.outsideNote('admin'), /خارج المستوى/);
  assert.equal(L.outsideNote('board'), '');
});

test('التنبيه: «انتقلت إلى …» عند التغيّر فقط، لا في أول رسم ولا عند الاختيار من الشريط', () => {
  const a = { orgId: 'o1', brandId: null }, b = { orgId: 'o2', brandId: null }, br = { orgId: 'o1', brandId: 'b1' };
  assert.equal(L.switchToast(full, null, a), null);
  assert.equal(L.switchToast(full, a, a), null);
  assert.equal(L.switchToast(full, a, b), 'انتقلت إلى نهر');
  assert.equal(L.switchToast(full, a, br), 'انتقلت إلى براند أ');
  assert.equal(L.switchToast(full, a, { orgId: null, brandId: null }), 'انتقلت إلى منظومة قيمة');
  assert.equal(L.switchToast(full, a, b, { byBar: true }), null);
});

test('المسار والاسم', () => {
  assert.deepEqual(L.levelTrail(full, { orgId: 'o1', brandId: 'b1' }).map(t => t.name), ['منظومة قيمة', 'منظومة الخبرة', 'براند أ']);
  assert.deepEqual(L.levelTrail(full, {}).map(t => t.level), ['top']);
  assert.equal(L.levelName(full, { orgId: 'o2' }), 'نهر');
});

test('كتابة المستوى في الرابط: f_o/f_b، وفلاتر من كيان آخر تسقط، والمحفوظ يُكتب صراحة', () => {
  let r = L.levelRouteParams('board', { f_c: 'c3' }, { f_c: 'c3' }, { orgId: 'o2', brandId: null }, full);
  assert.deepEqual(r.params, { f_c: 'c3', f_o: 'o2' });
  r = L.levelRouteParams('item', { id: 'w2', f_o: 'o1', f_b: 'b1', f_c: 'c2' }, { id: 'w2', f_o: 'o1', f_b: 'b1', f_c: 'c2' }, { orgId: 'o2', brandId: null }, full);
  assert.deepEqual(r.params, { id: 'w2', f_o: 'o2', f_b: '' });
  r = L.levelRouteParams('tree', {}, { f_c: 'c1', f_o: 'o1' }, { orgId: 'o1', brandId: null }, full);
  assert.deepEqual(r.params, { f_c: 'c1', f_o: 'o1' });
  r = L.levelRouteParams('board', { f_o: 'o1' }, { f_o: 'o1' }, { orgId: 'o1', brandId: null }, full);
  assert.equal(r.changed, false);
  r = L.levelRouteParams('item', { id: 'w3', f_o: 'o1' }, { id: 'w3', f_o: 'o1' }, L.TOP, full);
  assert.deepEqual(r.params, { id: 'w3', f_o: '' }, 'منظومة قيمة: حقل فارغ صريح');
  r = L.levelRouteParams('board', {}, { f_c: 'c4' }, L.TOP, full);
  assert.equal(r.changed, false, 'في القمة لا يُلمس الرابط');
});

test('النطاق: البراند يحصر المجالس، وsetScope يكتب f_b ويحفظه', () => {
  const store = {
    councils: full.councils, orgs: full.orgs, full,
    orgOf(id) { const c = full.councils.find(x => x.id === id); return c ? full.orgs.find(o => o.id === c.org_id) : null; }
  };
  const sc = resolveScope('board', { f_o: 'o1', f_b: 'b1' }, store);
  assert.equal(sc.label.kind, 'brand');
  assert.equal(sc.brandId, 'b1');
  assert.deepEqual(scopeCouncilIds(store, sc).sort(), ['c1', 'c2', 'c5']);
  assert.deepEqual(scopeCouncilIds(store, resolveScope('board', { f_b: 'b2' }, store)), ['__none__'], 'براند بلا مجالس ← لا بيانات');
  const p = setScope(store, { b: ['b1'] });
  assert.deepEqual(p, { f_o: 'o1', f_c: '', f_pf: '', f_b: 'b1' });
  assert.equal(resolveScope('tasks', {}, store).brandId, 'b1', 'آخر مستوى محفوظ');
  assert.equal(effectiveParams({}).f_b, 'b1');
  setScope(store, {});
  assert.equal(resolveScope('tasks', {}, store).label.kind, 'all');
});

/* ─── مراجعة V1: التسرّب، الحياة، القيم المتعددة، البراند المرتبط، الأعمال اليتيمة ─── */
const full2 = {
  ...full,
  orgs: [...full.orgs, { id: 'oA', name_ar: 'مؤرشف', status: 'archived' }, { id: 'oD', name_ar: 'محذوف', deleted_at: '2026-01-01' }],
  brands: [...full.brands,
    { id: 'bL', name_ar: 'مرتبط بلا أساس', org_id: null },
    { id: 'bOff', name_ar: 'معطّل', org_id: 'o1', is_active: false }],
  brand_orgs: [...full.brand_orgs, { id: 'r2', brand_id: 'bL', org_id: 'o2' }, { id: 'r3', brand_id: 'bL', org_id: 'o1' }],
  councils: [...full.councils, { id: 'c6', name_ar: 'مجلس نهر للبراند المشترك', org_id: 'o2', brand_id: 'b3' }, { id: 'c7', name_ar: 'مجلس المشترك في منظومة', org_id: 'o1', brand_id: 'b3' }],
  products: [...full.products, { id: 'w9', name: 'عمل يتيم ببراند', brand_id: 'b2' }, { id: 'w10', name: 'يتيم تماماً' }]
};

test('(1) البراند المرتبط لا يسرّب مجالس كيان آخر: التقاطع مع كيان المستوى', () => {
  assert.deepEqual(L.brandCouncilIds(full2, 'b3').sort(), ['c6', 'c7']);
  assert.deepEqual(L.brandScopeCouncilIds(full2, 'b3', 'o1'), ['c7']);
  assert.deepEqual(L.brandScopeCouncilIds(full2, 'b3', 'o2'), ['c6']);
  const store = { councils: full2.councils, orgs: full2.orgs, full: full2, orgOf() { return null; } };
  assert.deepEqual(scopeCouncilIds(store, resolveScope('board', { f_o: 'o1', f_b: 'b3' }, store)), ['c7'], 'الصفحة توافق الشريط');
});

test('(2) الحياة: الكيان المؤرشف أو المحذوف والبراند المعطّل لا تصير مستوى', () => {
  assert.deepEqual(L.resolveLevel('board', { f_o: 'oA' }, full2), L.TOP);
  assert.deepEqual(L.resolveLevel('board', { f_o: 'oD' }, full2), L.TOP);
  assert.deepEqual(L.resolveLevel('board', { f_o: 'o1', f_b: 'bOff' }, full2), { orgId: 'o1', brandId: null }, 'البراند الميت وحده ← الكيان');
  assert.deepEqual(L.levelTrail(full2, { orgId: 'oA' }).map(t => t.level), ['top']);
  assert.ok(!L.orgsList(full2).some(o => o.id === 'oA' || o.id === 'oD'));
  assert.ok(!L.brandsOfOrg(full2, 'o1').some(b => b.id === 'bOff'));
  const r = L.levelRouteParams('board', { f_o: 'oA' }, { f_o: 'oA' }, L.resolveLevel('board', { f_o: 'oA' }, full2), full2);
  assert.deepEqual(r.params, { f_o: '' }, 'الرابط يُعاد كتابته');
});

test('(3) القيم المتعددة: الحي الوحيد، وإلا القمة، ولا فلتر خفي يبقى', () => {
  assert.deepEqual(L.resolveLevel('board', { f_o: 'o1,o2' }, full2), L.TOP);
  assert.deepEqual(L.resolveLevel('board', { f_o: 'o1,oA' }, full2), { orgId: 'o1', brandId: null });
  assert.deepEqual(L.resolveLevel('board', { f_o: 'o1', f_b: 'b1,b3' }, full2), { orgId: 'o1', brandId: null });
  let r = L.levelRouteParams('board', { f_o: 'o1,o2', f_b: 'b1,b2' }, { f_o: 'o1,o2', f_b: 'b1,b2' }, L.TOP, full2);
  assert.deepEqual(r.params, { f_o: '', f_b: '' });
  r = L.levelRouteParams('tree', {}, { f_o: 'o1,o2', f_c: 'c4' }, L.TOP, full2);
  assert.deepEqual(r.params, { f_o: '', f_c: 'c4' }, 'المحفوظ المتعدد يُمسح صراحة ويبقى فلتر المجلس');
  r = L.levelRouteParams('board', { f_o: 'o1,oA' }, { f_o: 'o1,oA' }, { orgId: 'o1', brandId: null }, full2);
  assert.equal(r.params.f_o, 'o1');
});

test('(4)(5) S2: البراند المرتبط والعمل اليتيم لا يبدّلان المستوى؛ الملاحظة تقترح كيانهما', () => {
  assert.deepEqual(L.resolveLevel('brands', { b: 'b3', f_o: 'o1' }, full2), { orgId: 'o1', brandId: null });
  assert.equal(L.levelNote('brands', { b: 'b3', f_o: 'o1' }, full2), null, 'المرتبط يُفتح في الكيان الحالي');
  assert.deepEqual(L.resolveLevel('item', { id: 'w9', f_o: 'o1' }, full2), { orgId: 'o1', brandId: null });
  assert.deepEqual(L.levelNote('item', { id: 'w9', f_o: 'o1' }, full2).level, { orgId: 'o2', brandId: 'b2' });
  assert.deepEqual(L.levelNote('item', { id: 'w10', f_o: 'o1' }, full2).level, L.TOP);
});

test('S2 (L1): رابط بفلتر مجلس وحده يبقي الكيان المحفوظ إن كان المجلس منه، وإلا كيان المجلس، ويُكتب f_o', () => {
  const store = { councils: full.councils, orgs: full.orgs, full, orgOf() { return null; } };
  setScope(store, { o: ['o1'] });
  let eff = effectiveParams({ f_c: 'c2' });
  assert.deepEqual(L.resolveLevel('board', eff, full), { orgId: 'o1', brandId: null }, 'مجلس من الكيان المحفوظ');
  eff = effectiveParams({ f_c: 'c3' });
  const lv = L.resolveLevel('board', eff, full);
  assert.deepEqual(lv, { orgId: 'o2', brandId: null }, 'مجلس من كيان آخر ← كيانه');
  assert.deepEqual(L.levelRouteParams('board', { f_c: 'c3' }, eff, lv, full).params, { f_c: 'c3', f_o: 'o2' }, 'f_o يُكتب في الرابط');
  assert.deepEqual(L.resolveLevel('board', effectiveParams({ f_c: 'c4' }), full), L.TOP, 'مجلس بلا كيان ← القمة');
  setScope(store, { o: ['o1'], b: ['b1'] });
  assert.deepEqual(L.resolveLevel('board', effectiveParams({ f_c: 'c1' }), full), { orgId: 'o1', brandId: 'b1' }, 'داخل نطاق البراند يبقى البراند');
  setScope(store, {});
  assert.deepEqual(L.resolveLevel('board', effectiveParams({ f_pf: 'p3' }), full), { orgId: 'o2', brandId: null }, 'المحفظة ← كيان مجلسها');
  assert.deepEqual(L.resolveLevel('board', { f_o: '', f_c: 'c3' }, full), L.TOP, 'f_o= الصريح يبقى القمة');
});

test('S2 (L2): في مستوى البراند تسقط فلاتر المجلس/المحفظة خارج نطاقه', () => {
  const lv = { orgId: 'o1', brandId: 'b3' };   /* نطاق b3 داخل o1: لا مجالس */
  let r = L.levelRouteParams('board', { f_o: 'o1', f_b: 'b3', f_c: 'c2' }, { f_o: 'o1', f_b: 'b3', f_c: 'c2' }, lv, full);
  assert.ok(!('f_c' in r.params), JSON.stringify(r.params));
  r = L.levelRouteParams('board', { f_o: 'o1', f_b: 'b1', f_c: 'c1', f_pf: 'p3' }, { f_o: 'o1', f_b: 'b1', f_c: 'c1', f_pf: 'p3' }, { orgId: 'o1', brandId: 'b1' }, full);
  assert.equal(r.params.f_c, 'c1');
  assert.ok(!('f_pf' in r.params));
});
