/* P1b «الثقة: أفعال سليمة ونطاق ثابت»: موطن العمل مقابل المستوى المختار، وأسماء الصفحات، والموطن المقترح للاعتماد والاستيراد */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const ses = new Map();
globalThis.sessionStorage = { getItem: k => ses.has(k) ? ses.get(k) : null, setItem: (k, v) => ses.set(k, String(v)), removeItem: k => ses.delete(k) };
const L = await import('../js/level-model.js');
const { tabHref, opsToolGroups, pageName, documentTitle } = await import('../js/nav-model.js');
const F = await import('../js/filters.js');
const { homePrefill, brandFitsPortfolio } = await import('../js/badges-model.js');
const { deriveScope } = await import('../js/scope-sync.js');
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

test('مستوى صفحة العمل: رابط جديد يقرره، والرجوع يُبقي اختيار المستخدم', () => {
  const O2 = { orgId: 'o2', brandId: null };
  assert.deepEqual(L.workLevel('item', { id: 'w1' }, full, { boot: true, fresh: true }), L.TOP, 'رابط بلا مستوى في تبويب جديد ← القمة');
  assert.deepEqual(L.workLevel('item', { id: 'w1', f_o: 'o2' }, full, { boot: true, fresh: true }), O2);
  assert.equal(L.workLevel('item', { id: 'w1', f_b: 'b1' }, full, { boot: true })?.brandId, 'b1');
  assert.equal(L.workLevel('item', { id: 'w1' }, full, { fresh: true }), null, 'رابط داخلي بلا مستوى: يبقى الاختيار');
  assert.deepEqual(L.workLevel('item', { id: 'w1', f_o: 'o2' }, full, { fresh: true }), O2, 'رابط لُصق بمستوى صريح');
  assert.equal(L.workLevel('item', { id: 'w1', f_o: 'o2' }, full, {}), null, 'رجوع إلى مدخل رُسم: لا يعيد مستوى قديماً');
  assert.equal(L.workLevel('item', { id: 'w1', f_c: 'c2' }, full, { fresh: true }), null, 'وفلتر صفحة أخرى ليس مستوى');
  assert.equal(L.workLevel('board', { f_o: 'o2' }, full, { boot: true }), null);
});

test('رابط صفحة العمل يحمل المستوى وحده بلا فلاتر الصفحات الأخرى', () => {
  const r = L.workRouteParams({ id: 'w1', tab: 'plan', f_c: 'c2', f_pf: 'p2', f_o: 'o2' }, { orgId: 'o1', brandId: null });
  assert.deepEqual(r, { params: { id: 'w1', tab: 'plan', f_o: 'o1' }, changed: true });
  const ctx = { id: 'w1', per: 'y2027', xc: 'c2', xt: 'project' };
  assert.deepEqual(L.workRouteParams(ctx, L.TOP).params, { id: 'w1', f_o: '' }, 'ولا الفترة والوسوم');
  assert.deepEqual(L.workRouteParams({ ...ctx, pf: 'p1' }, L.TOP, { keepCtx: true }).params, { ...ctx, pf: 'p1', f_o: '' }, 'إلا بيت المحفظة');
  assert.equal(L.workRouteParams({ id: 'w1', f_o: 'o1' }, { orgId: 'o1', brandId: null }).changed, false);
  assert.deepEqual(L.workRouteParams({ id: 'w1' }, { orgId: 'o1', brandId: 'b1' }).params, { id: 'w1', f_o: 'o1', f_b: 'b1' });
});

test('من بيت المحفظة: داخل المستوى تبقى فلتراً، وخارجه ينتقل المستوى إلى كيانها', () => {
  assert.deepEqual(L.portfolioScopeParams(full, 'p1', L.TOP), { f_o: '', f_pf: 'p1' });
  assert.deepEqual(L.portfolioScopeParams(full, 'p1', { orgId: 'o1', brandId: null }), { f_o: 'o1', f_pf: 'p1' });
  assert.deepEqual(L.portfolioScopeParams(full, 'p1', { orgId: 'o2', brandId: null }), { f_o: 'o1', f_pf: 'p1' });
  const pfScope = L.portfolioScopeParams(full, 'p1', { orgId: 'o2', brandId: null });
  for (const mode of ['lead', 'ops']) {
    const items = opsToolGroups(null, { orgId: 'o2', brandId: null }, 'portfolio?pf=p1&f_o=o2', { mode, pfScope }).flatMap(g => g.items);
    for (const k of ['structure', 'map', ...(mode === 'ops' ? ['risks'] : [])]) assert.equal(items.find(i => i.key === k).href, `#${k}?f_o=o1&f_pf=p1`, 'المحفظة تصحب الأداة: ' + mode);
  }
});

test('«＋ إضافة» من موطن الصفحة وحده', () => {
  const f = { ...full, concepts: [...full.concepts, { id: 'kfree', name: 'حر', council_id: 'c1b' }] };
  assert.deepEqual(homePrefill(f, 'concept', { id: 'kfree', f_o: 'o2', f_b: 'b1', f_c: 'c2' }), { orgId: 'o1', brandId: '', portfolioId: '', askPf: true, councilId: 'c1b' }, 'لا شيء من مستوى الرابط');
  assert.equal(homePrefill(f, 'item', { id: 'w2', f_o: 'o1' }).orgId, 'o2');
  assert.equal(homePrefill(f, 'item', { id: 'w2' }, { canAdd: () => false }).councilId, '', 'مجلس لا يضيف فيه المستخدم لا يُعبّأ');
  assert.equal(brandFitsPortfolio(f, 'b1', 'p1'), true);
  assert.equal(brandFitsPortfolio(f, 'b1', 'p2'), false, 'براند كيان آخر');
  assert.equal(brandFitsPortfolio(f, 'b1', ''), false);
});

test('المستوى لكل تبويب، والمحفوظ لا يكتبه إلا اختيار', () => {
  const o = () => JSON.parse(mem.get('mi_scope') || '{}').o;
  F.rememberScope({ o: ['o1'] });
  assert.equal(F.bootTabScope(false), true, 'تبويب جديد يبدأ من المحفوظ');
  assert.deepEqual(F.peekScope().o, ['o1']);
  F.noteScope({ o: ['o2'] }, 'off'); assert.deepEqual([F.peekScope().o, o()], [['o1'], ['o1']], 'صفحة عمل: لا كتابة');
  F.noteScope({ o: ['o2'] }); assert.deepEqual([F.peekScope().o, o()], [['o2'], ['o1']], 'الرسم من الرابط: التبويب وحده');
  F.noteScope({ o: ['o3'], c: ['c9'] }); F.parseScoped({ f_o: 'o2' }); assert.deepEqual([F.peekScope().o, o()], [['o2'], ['o1']], 'ولو فقد الرابط حقلاً أو تغيّر في رسم تالٍ');
  mem.set('mi_scope', JSON.stringify({ o: ['o3'] }));
  assert.deepEqual(F.peekScope().o, ['o2'], 'تبويب آخر لا يغيّر هذا');
  assert.equal(F.bootTabScope(true), false); assert.deepEqual(F.peekScope().o, ['o2'], 'وإعادة التحميل تُبقيه');
  F.rememberScope({ o: ['o1'] }); assert.deepEqual([F.peekScope().o, o()], [['o1'], ['o1']], 'والاختيار الصريح يكتب الاثنين');
  F.bootTabScope(false); assert.deepEqual(F.peekScope().o, ['o1']);
});

test('لوحة الفلاتر تحفظ ما غيّره المستخدم وحده', () => {
  const saved = () => { const s = JSON.parse(mem.get('mi_scope')); return [s.o, s.c, s.e].map(String); };
  F.rememberScope({ o: ['o1'] }); F.noteScope({ o: ['o2'] });
  F.chooseScope({ o: ['o2'] }, { o: ['o2'] });
  assert.deepEqual(saved(), ['o1', '', ''], 'بحث أو حالة على رابط مشارَك: الكيان المحفوظ كما هو');
  F.chooseScope({ o: ['o2'], e: ['e1'] }, { o: ['o2'] });
  assert.deepEqual(saved(), ['o1', '', 'e1'], 'الجهة وحدها');
  F.chooseScope({ o: ['o2'], c: ['c2'], e: ['e1'] }, { o: ['o2'], e: ['e1'] });
  assert.deepEqual(saved(), ['o2', 'c2', 'e1'], 'ومجلس مختار يُحفظ مع كيانه');
  F.noteScope({ o: ['o3'], c: ['c3'] }); F.dropScopeFilters();
  assert.deepEqual([F.peekScope().o, F.peekScope().c, ...saved()], [['o3'], [], 'o2', '', 'e1'], 'إسقاط المجلس لا يحفظ كيان التبويب');
  F.rememberScope({}); F.bootTabScope(false);
});

test('السياق (الفترة والوسوم) لكل تبويب كالمستوى، والمحفوظ لا يكتبه إلا اختيار', () => {
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-20T09:00:00Z') });
  try {
    const C = (per, t = [], c = []) => ({ per, tags: { k: [], c, s: [], t } });
    const saved = () => { const s = JSON.parse(mem.get('mi_ctx') || '{}'); return [s.per || '', (s.tags?.t || []).join(), (s.tags?.c || []).join()].join('|'); };
    F.rememberContext(C('q1')); F.bootTabScope(false);
    assert.equal(F.peekContext().per, 'q1', 'التبويب الجديد من المحفوظ');
    F.noteContext(C('y2027', ['project']));
    assert.deepEqual([F.peekContext(), saved()], [C('y2027', ['project']), 'q1||'], 'رابط مشارَك: التبويب وحده');
    F.parseScopedContext({ per: 'q2' }); F.parseScopedContext({ xt: 'product' }); F.parseScopedContext({ per: 'q3' });
    assert.deepEqual([F.peekContext().per, saved()], ['q3', 'q1||'], 'رسم تالٍ برابط تغيّر أو فقد حقلاً: لا حفظ');
    F.rememberContext(C('q3', ['project']));
    assert.deepEqual([F.peekContext(), saved()], [C('q3', ['project']), 'q1|project|'], 'وسم اختير على رابط مشارَك: يُحفظ وحده لا فترة الرابط');
    F.noteScope({ o: ['o2'] });
    F.rememberContext(C('q3', ['project'], ['c2']));
    assert.deepEqual([F.peekContext().tags.c, saved()], [['c2'], 'q1|project|'], 'مجلس من كيان غير المحفوظ لا يُحفظ معه');
    F.dropContextCouncil(); assert.deepEqual([F.peekContext(), saved()], [C('q3', ['project']), 'q1|project|']);
    mem.set('mi_ctx', JSON.stringify(C('y2027'))); assert.equal(F.peekContext().per, 'q3', 'تبويب آخر لا يغيّر هذا');
    F.bootTabScope(true); assert.equal(F.peekContext().per, 'q3');
    F.rememberContext(C('')); assert.deepEqual([F.peekContext().per, saved()], ['', '||'], 'ومسح السياق يمسح المحفوظ كله');
    F.noteScope({});
  } finally { mock.timers.reset(); }
});

test('الربع الحالي يُحفظ «افتراضياً»، فلا يعلق عليه المستخدم بعد 1 يناير', () => {
  const C = (per) => ({ per, tags: { k: [], c: [], s: [], t: [] } });
  const at = (iso, fn) => { mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) }); try { return fn(); } finally { mock.timers.reset(); } };
  const DEC = '2026-12-22T09:00:00Z', JAN = '2027-01-12T09:00:00Z';
  const fresh = () => { F.bootTabScope(false); return F.peekContext().per; };
  at(DEC, () => { F.rememberContext(C('y2027')); F.rememberContext(C('q4')); assert.equal(fresh(), '', 'q4 المختار وهو الحالي = «الحالي»');
    assert.equal(F.parseScopedContext({ per: 'q4' }).ctx.per, '', 'ورابط به كذلك'); });
  assert.equal(at(JAN, fresh), '');
  mem.set('mi_ctx', JSON.stringify(C('q4')));   /* محفوظ النسخة السابقة: بلا v */
  assert.equal(at(DEC, fresh), ''); assert.equal(at(JAN, fresh), '', 'q4 القديمة كانت الافتراضي يوم حُفظت');
  at(DEC, () => F.rememberContext(C('q2'))); assert.equal(at(JAN, fresh), 'q2', 'وربع اختاره فعلاً يبقى');
  at(JAN, () => F.rememberContext(C('q4'))); assert.equal(at(JAN, fresh), 'q4', 'ومنه الرابع حين لا يكون الحالي');
  F.rememberContext(C(''));
});

test('فتح كيان أو مجلس اختيارٌ يُحفظ، وبقية الروابط تحمل المستوى ولا تختاره', () => {
  const O2 = { orgId: 'o2', brandId: null };
  assert.deepEqual(L.openedPlace('org', { o: 'o2' }, O2), { o: ['o2'], b: [], c: [] });
  assert.deepEqual(L.openedPlace('councils', { f_c: 'c2', f_o: 'o2' }, O2), { o: ['o2'], b: [], c: ['c2'] });
  assert.deepEqual(L.openedPlace('council', { id: 'c2' }, O2), { o: ['o2'], b: [], c: [] }, 'T4: صفحة المجلس اختيار صريح');
  assert.deepEqual(L.openedPlace('seats', { council: 'c2' }, O2), { o: ['o2'], b: [], c: [] });
  assert.deepEqual(L.openedPlace('brands', { b: 'b1' }, { orgId: 'o1', brandId: 'b1' }), { o: ['o1'], b: ['b1'], c: [] });
  for (const v of ['home', 'councils']) assert.deepEqual(L.openedPlace(v, { f_o: '' }, L.TOP), { o: [], b: [], c: [] }, 'والقمة صراحةً: ' + v);
  for (const [v, p] of [['councils', {}], ['board', { f_o: 'o2', xc: 'c2' }], ['structure', { f_o: 'o2', f_pf: 'p2' }], ['today', { f_o: 'o2' }], ['orbit', { c: 'c2' }], ['home', {}]]) assert.equal(L.openedPlace(v, p, O2), null, v);
});

test('مجلس صفحة العمل من العمل نفسه، لا من فلتر باقٍ', () => {
  const store = { full, council: null, councilId: 'c2', inScope: () => true, councilOfNode: (n) => ({ 'item:w1': 'c1', 'concept:k1': 'c1' }[n] ?? null) };
  for (const x of [{}, { f_c: 'c1b' }, { f_pf: 'p1b' }, { f_c: 'c2', f_o: 'o2' }]) {
    assert.equal(deriveScope('item', { id: 'w1', ...x }, store).councilId, 'c1', JSON.stringify(x));
    assert.equal(deriveScope('concept', { id: 'k1', ...x }, store).councilId, 'c1');
  }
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
  assert.doesNotMatch(tabHref('overview', null, null, 'portfolio?pf=p1'), /f_pf/);
});

test('اسم الصفحة كما في تبويبها أو اسم السجل، والعنوان بلا تكرار', () => {
  assert.equal(pageName('councils?f_o=', full), 'الكيانات');
  assert.equal(pageName('councils?gv=pf&f_o=', full), 'كل المحافظ');
  assert.equal(pageName('org?o=o2&tab=portfolios', full), 'المحافظ');
  assert.equal(pageName('structure?fh=late&f_o=', full), 'الأعمال المتأخرة');
  assert.equal(pageName('board?f_o=o1', full), 'الأعمال');
  assert.equal(pageName('today?dk=tasks', full), 'مهامي');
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
