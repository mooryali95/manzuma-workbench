/* اختبارات التنقل المبسط ودليل العضو (v6.23) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNav, navKeyOf, activeMore, PRIMARY, TABS, UTIL, tabHref, isTabLanding, routeTab, withLevel, hubTabs, sectionTabs, hiddenAdvanced, SECTION_TABS, growthPortfolio, shortcutTarget, hubHref, councilTarget } from '../js/nav-model.js';
import { guideFor } from '../js/guide-model.js';

const keys = (arr) => arr.map(i => i.key);
const acc = (o = {}) => ({ canSee: () => true, canWrite: false, canPropose: false, restricted: false, ...o });

/* T5: «+» بند في «المزيد ▾»، و«*» النشط (والتبويب الأب لبند «المزيد» الحالي يُبرز معه) */
const tabKeys = (r, o) => sectionTabs(r, o).map(t => (t.more ? '+' : '') + t.key + (t.active ? '*' : ''));

test('T2: «اليوم» أول بند باسمه ثم الستة، و«الورش/الإدارة» خارج المستوى', () => {
  const T = ['today', 'overview', 'hub', 'councils', 'brands', 'resources', 'plan'];
  assert.deepEqual(keys(TABS), T);
  assert.deepEqual(TABS.map(t => t.label), ['اليوم', 'الملخص', 'المحافظ', 'المجالس', 'البراندات', 'الموارد', 'الخطة']);
  assert.deepEqual(keys(buildNav(null).tabs), T);
  assert.deepEqual(keys(buildNav(null).util), ['workbench', 'admin']);
  assert.deepEqual(keys(buildNav(null).primary), [...T, 'workbench', 'admin']);
  assert.deepEqual(keys(buildNav(acc({ canPropose: true })).util), ['admin'], 'الورش للكاتب');
  assert.deepEqual(keys(buildNav(acc()).tabs), T);
  const blind = acc({ restricted: true, canSee: k => k === 'workbench' });
  assert.deepEqual(keys(buildNav(blind).tabs), ['today', 'councils', 'brands', 'resources'], 'بلا هيكل ولا محافظ: تُخفى التبويبات التي حُجبت كل صفحاتها');
  assert.deepEqual(keys(buildNav(blind).util), []);
  assert.deepEqual(keys(buildNav({ ...blind, canWrite: true }).util), ['workbench']);
  assert.equal(buildNav(blind).hub, false);
  assert.deepEqual(buildNav(acc({ canWrite: true })).more, [], 'لا «مزيد»');
  assert.equal(tabHref('today', { orgId: 'o1' }), '#today', '«اليوم» خارج المستوى');
  assert.equal(buildNav(null).util.find(i => i.key === 'workbench').href, '#workshops');
  assert.equal(buildNav(null).util.find(i => i.key === 'admin').href, '#admin?tab=works')   /* R5: الهيكل والوسوم خرجا من «الإدارة» */;
  for (const i of buildNav(null).primary) for (const k of ['gate', 'anyGate', 'writers', 'tool']) assert.ok(!(k in i), k);
  assert.equal(hubHref(''), '#board');
  assert.ok(UTIL.every(u => u.hint && u.label));
});

test('V2: وجهة التبويب تتبع المستوى وتحمله (f_o/f_b)', () => {
  const top = null, org = { orgId: 'o1', brandId: null }, br = { orgId: 'o1', brandId: 'b1' };
  assert.equal(tabHref('overview', top), '#home');   /* S5 */
  assert.equal(tabHref('overview', org), '#org?o=o1&f_o=o1');
  assert.equal(tabHref('overview', br), '#org?o=o1&f_o=o1&f_b=b1');
  /* L4: «المحافظ» تبدأ بـ«كل المحافظ»، وداخل الكيان مصفّاة به */
  assert.equal(tabHref('hub', top), '#board');
  assert.equal(tabHref('hub', org), '#board?f_o=o1');
  assert.equal(tabHref('hub', org, acc({ restricted: true, canSee: k => k === 'tree' })), '#map?f_o=o1', 'بلا المحافظ: أول صفحة مسموحة (T5: «الخريطة»)');
  assert.equal(tabHref('councils', top), '#councils');   /* Q4: البطاقة الموحدة في القمة أيضاً */
  assert.equal(tabHref('councils', org), '#councils?f_o=o1');
  assert.equal(tabHref('brands', br), '#brands?f_o=o1&f_b=b1');
  assert.equal(tabHref('resources', org), '#resources?f_o=o1');
  assert.equal(tabHref('plan', top), '#roadmap?pv=year');
  assert.equal(tabHref('plan', org), '#roadmap?pv=year&f_o=o1');
  assert.equal(tabHref('today', org), '#today', 'الأيقونات خارج المستوى');
  /* من لا يرى المحافظ: بيت الكيان محجوب فيبقى المنظور الأفقي بمستواه */
  const treeOnly = acc({ restricted: true, canSee: k => k === 'tree' });
  assert.equal(tabHref('overview', org, treeOnly), '#home?f_o=o1');
  assert.equal(withLevel('#x?f_o=o2', org), '#x?f_o=o2');
  assert.ok(isTabLanding('home', top));
  assert.ok(isTabLanding('org?o=o1&f_o=o1', org));
  assert.ok(isTabLanding('board?f_o=o1', org));
  assert.ok(!isTabLanding('structure?f_o=o1', org));
  assert.ok(!isTabLanding('map?f_o=o1', org));
  assert.ok(!isTabLanding('today', org));
});

test('V2: كل مسار يُبرز تبويبه، والمسارات القديمة كذلك', () => {
  const sec = { today: 'today', tasks: 'today', mine: 'today',
    'lenses?lv=org': 'overview', home: 'overview', 'org?o=x': 'overview', 'org?c=x': 'overview',
    lenses: 'hub', 'lenses?lv=pf': 'hub', board: 'hub', 'portfolio?pf=x': 'hub', map: 'hub', relations: 'hub', structure: 'hub', 'tree?mode=big': 'hub', risks: 'hub', 'item?id=3': 'hub', 'project?id=3': 'hub', 'concept?id=c': 'hub',
    councils: 'councils', 'lenses?lv=council': 'councils', orbit: 'councils', 'meeting?c=x': 'councils', 'seats?council=c': 'councils', 'reqs?council=c': 'councils',
    brands: 'brands', 'brands?b=x': 'brands', matrix: 'brands', 'resources?rt=ent': 'resources',
    roadmap: 'plan', 'roadmap?view=board': 'plan', 'roadmap?pf=p': 'plan', 'roadmap?view=executive': 'plan', 'roadmap?pv=gantt': 'plan',
    snapshots: 'admin', 'snapshot?snap=a': 'admin', 'compare?cmp=a..b': 'admin',   /* Q3: اللقطات في «الإدارة» */
    workshops: 'workbench', 'workshop?id=w': 'workbench', workbench: 'workbench', 'admin?tab=tags': 'admin', portfolios: 'admin', 'archive?tab=trash': 'admin', 'data-health': 'admin' };
  for (const [r, k] of Object.entries(sec)) assert.equal(navKeyOf(r), k, r);
  assert.equal(navKeyOf('unknown'), '');
  assert.equal(navKeyOf('board', false), '', 'من لا يرى المحافظ لا يُبرز تبويبها');
  assert.deepEqual(routeTab('roadmap?view=board'), { tab: 'plan', sub: 'plan' });
  assert.deepEqual(routeTab('roadmap?pv=board'), { tab: 'plan', sub: 'plan' });
  assert.equal(activeMore(), null);
});

test('V2: الشريط الفرعي لكل تبويب والنشط منه', () => {
  assert.deepEqual(tabKeys('today'), ['today*', 'tasks', 'mine', 'queue']);   /* L6: «الطابور» تحت «اليوم» */
  assert.deepEqual(tabKeys('mine'), ['today', 'tasks', 'mine*', 'queue']);
  assert.deepEqual(tabKeys('queue'), ['today', 'tasks', 'mine', 'queue*']);
  assert.deepEqual(tabKeys('home'), ['overview*', 'entities'], 'T2: «الكيانات» تحت «الملخص»');
  assert.deepEqual(tabKeys('entities?f_o=o1'), ['overview', 'entities*']);
  /* T5 «بيت واحد لكل وظيفة»: أربعة تبويبات ظاهرة، والبقية في «المزيد ▾» بأبيها */
  assert.deepEqual(tabKeys('map'), ['board', 'map*', 'structure', 'risks', '+pflens', '+build']);
  assert.deepEqual(tabKeys('lenses?lv=pf'), ['board*', 'map', 'structure', 'risks', '+pflens*', '+build'], '«عبر الكيانات» في «المزيد» تحت «الأعمال»');
  assert.deepEqual(tabKeys('map', { advanced: true }), ['board', 'map*', 'structure', 'risks', '+pflens', '+build']);
  assert.deepEqual(tabKeys('map', { mode: 'lead' }), tabKeys('map', { mode: 'ops' }), 'T2: الأسماء والوجهات واحدة في الوضعين');
  for (const r of ['tree?mode=big', 'map?mt=tree', 'map?mt=graph', 'map?mt=rel', 'map?key=council%3Ac1', 'relations'])
    assert.deepEqual(tabKeys(r), ['board', 'map*', 'structure', 'risks', '+pflens', '+build'], 'T5: أوضاع الخريطة كلها تحت «الخريطة»: ' + r);
  for (const r of ['build', 'tags', 'build?at=setup'])
    assert.deepEqual(tabKeys(r), ['board', 'map', 'structure*', 'risks', '+pflens', '+build*'], 'T5: «إعداد الهيكل» تحت «الهيكل»: ' + r);
  assert.deepEqual(tabKeys('portfolio?pf=p1'), ['board*', 'map', 'structure', 'risks', '+portfolio*', '+pflens', '+build'], 'المحفظة الحالية في «المزيد» لا تبويب خامس');
  assert.equal(sectionTabs('portfolio?pf=p1').filter(t => !t.more).length, 4);
  assert.deepEqual(sectionTabs('map').filter(t => !t.more).map(t => t.label), ['الأعمال', 'الخريطة', 'الهيكل', 'المخاطر']);
  assert.deepEqual(sectionTabs('lenses?lv=pf').filter(t => t.current).map(t => t.key), ['pflens'], 'aria-current للبند نفسه وحده');
  assert.deepEqual(tabKeys('meeting?c=x'), ['councils', 'clens', 'seats', 'reqs', 'orbit*']);
  assert.deepEqual(tabKeys('lenses?lv=council'), ['councils', 'clens*', 'seats', 'reqs', 'orbit']);
  assert.deepEqual(tabKeys('reqs?council=c1'), ['councils', 'clens', 'seats', 'reqs*', 'orbit']);
  /* Q3: «الخطة» صفحة واحدة بلا شريط فرعي (المبدّل داخلها)، واللقطات في «الإدارة» */
  for (const r of ['roadmap', 'roadmap?pv=year', 'roadmap?pv=board', 'roadmap?view=formation', 'roadmap?view=annual', 'roadmap?view=board', 'roadmap?view=plan', 'roadmap?view=executive', 'snapshot?snap=a', 'snapshots'])
    assert.deepEqual(tabKeys(r), [], 'بلا شريط: ' + r);
  assert.deepEqual(tabKeys('roadmap', { advanced: true }), [], 'ولا في التشغيل');
  assert.deepEqual(tabKeys('matrix'), ['brands', 'matrix*']);
  assert.deepEqual(tabKeys('brands'), ['brands*'], 'المصفوفة متقدمة: يبقى الشريط بزر «المتقدم»');
  assert.equal(hiddenAdvanced('brands'), 1);
  assert.deepEqual(tabKeys('workshop?id=w'), ['workshops*', 'workbench']);
  assert.equal(hiddenAdvanced('board'), 0, 'S5: لا متقدم في المحافظ بعد دمج الشجرة في الخريطة');
  assert.equal(hiddenAdvanced('roadmap'), 0, 'Q3: لا متقدم في الخطة (اللقطات في الإدارة)');
  assert.equal(hiddenAdvanced('today'), 0);
  for (const r of ['item?id=3', 'project?id=3', 'concept?id=c', 'admin?tab=structure', 'resources', 'unknown']) assert.deepEqual(sectionTabs(r), [], 'بلا شريط: ' + r);
  assert.deepEqual(sectionTabs('org?o=o1').map(t => t.key + (t.active ? '*' : '')), ['overview*', 'entities'], 'T2: بيت الكيان تحت «الملخص» بجوار «الكيانات»');
  /* داخل المستوى تحمل الروابط f_o، والأيقونات لا */
  const lv = { orgId: 'o1', brandId: null };
  assert.equal(sectionTabs('seats', { level: lv }).find(t => t.key === 'reqs').href, '#reqs?f_o=o1');
  assert.equal(sectionTabs('tasks', { level: lv }).find(t => t.key === 'mine').href, '#mine');
});

test('V2: الشريط الفرعي يتبع الصلاحية', () => {
  const viewer = acc();
  assert.deepEqual(tabKeys('workshops', { access: viewer }), [], 'التشكيلات أداة للكاتب');
  assert.deepEqual(tabKeys('map', { access: viewer, advanced: true }), ['board', 'map*', 'structure', 'risks', '+pflens', '+build'], 'الشجرة الكبرى أداة عمل');
  const treeOnly = acc({ restricted: true, canSee: k => k === 'tree' });
  assert.deepEqual(tabKeys('map', { access: treeOnly, advanced: true }), ['map*', 'structure', '+pflens', '+build'], 'لا محافظ ولا مخاطر');
  assert.deepEqual(tabKeys('roadmap', { access: treeOnly, advanced: true }), [], 'Q3: صفحة واحدة');
  assert.equal(tabHref('plan', null, treeOnly), '#roadmap?pv=year', 'الخطة لمن يرى الشجرة');
  const all = Object.values(SECTION_TABS).flat();
  assert.equal(new Set(all.map(t => t.key)).size, all.length, 'لا تبويب مكرر');
});

test('الدليل: خمس مهام بعد الدخول، وتتغير بحسب الدور', () => {
  const ed = guideFor('editor'), vw = guideFor('viewer'), co = guideFor('contributor'), ow = guideFor('owner');
  for (const g of [ed, vw, co, ow]) assert.equal(g.steps.length, 6);
  assert.equal(ed.steps[3].title, 'سجّل قراراً');
  assert.equal(vw.steps[3].title, 'تابع القرارات');
  assert.match(co.steps[5].title, /اقترح/);
  assert.match(vw.steps[5].title, /صلاحية/);
  assert.match(ow.lead, /المالك/);
  assert.equal(guideFor(null).lead, ed.lead);
});

test('v6.61: ثلاثة تبويبات: كل المحافظ · المحفظة (حين في النطاق) · الخطة بنطاقها', () => {
  const pfs = [{ id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو' }];
  assert.equal(growthPortfolio(pfs).id, 'pf_growth');
  const keys = (route, o) => hubTabs(route, null, o).map(t => t.key + (t.active ? '*' : ''));
  assert.deepEqual(keys('board'), ['board*', 'roadmap']);
  assert.deepEqual(keys('portfolio?pf=p1'), ['board', 'portfolio*', 'roadmap']);
  assert.equal(hubTabs('portfolio?pf=p1').find(t => t.key === 'roadmap').href, '#roadmap?f_pf=p1');
  assert.deepEqual(keys('roadmap?pf=p1'), ['board', 'portfolio', 'roadmap*']);
  assert.equal(hubTabs('roadmap', null, { pf: 'p2' }).find(t => t.key === 'portfolio').href, '#portfolio?pf=p2');
  assert.equal(hubTabs('roadmap').find(t => t.key === 'roadmap').href, '#roadmap');
  assert.deepEqual(hubTabs('roadmap', (k) => k === 'tree').map(t => t.key), ['roadmap'], 'من لا يرى المحافظ يرى الخطة وحدها');
});

test('اختصارات g (v6.41): الوجهة بحسب الصلاحية', () => {
  assert.equal(shortcutTarget('s'), '#structure');
  assert.equal(shortcutTarget('B'), '#brands');
  assert.equal(shortcutTarget('r'), '#roadmap');
  assert.equal(shortcutTarget('w'), '#map');
  assert.equal(shortcutTarget('z'), null);
  const viewer = acc({ restricted: true, canSee: k => k === 'tree' });
  assert.equal(shortcutTarget('p', viewer), null, 'المحافظ لمن يراها فقط');
  assert.equal(shortcutTarget('s', viewer), '#structure');
  const blind = acc({ restricted: true, canSee: () => false });
  assert.equal(shortcutTarget('r', blind), null);
  assert.equal(shortcutTarget('t', blind), '#today');
  assert.equal(shortcutTarget('a'), '#admin?tab=archive');
});

/* v6.57: أيقونات SVG وتلميحات الوضع المسطّح */
import { icon, hasIcon } from '../js/icons.js';
import { MORE as MORE57, HUB as HUB57 } from '../js/nav-model.js';
test('v6.57: كل أيقونة في التنقل وتبويبات المحفظة لها SVG', () => {
  const pf = [{ id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو' }];
  const all = [...PRIMARY, HUB57, ...MORE57, ...hubTabs('portfolio?pf=x'), ...Object.values(SECTION_TABS).flat()];
  for (const i of all) {
    assert.ok(hasIcon(i.icon), 'أيقونة مفقودة: ' + i.icon);
    const s = icon(i.icon);
    assert.match(s, /^<svg class="ic" viewBox="0 0 24 24"[^>]*aria-hidden="true"/);
    assert.match(s, /stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/);
  }
  assert.equal(icon('nope'), '');
});
test('v6.57: hubTabs/تبويبات الأقسام بتلميحات الوضع المسطّح', () => {
  for (const t of hubTabs('portfolio?pf=x', null, { flat: true })) assert.doesNotMatch(t.hint, /مفاهيم|المفاهيم/);
  const hint = (flat, r, k) => sectionTabs(r, { flat, advanced: true }).find(i => i.key === k).hint;
  assert.equal(hint(false, 'structure', 'structure'), 'المفاهيم والمنتجات والأعمال، و«إعداد الهيكل»');
  assert.equal(hint(true, 'structure', 'structure'), 'الخطوط والأعمال، و«إعداد الهيكل»');
  assert.equal(hint(true, 'matrix', 'matrix'), 'الخطوط والبراندات في جدول');
  assert.ok(!sectionTabs('matrix', { flat: true }).some(t => 'flatHint' in t));
});

test('v6.59: «دخول» المجلس — محفظة واحدة تُفتح مباشرة، وأكثر من ذلك «كل المحافظ» مصفّاة به', () => {
  const store = (pfs) => ({ scopeFor: () => ({ portfolios: pfs }) });
  assert.deepEqual(councilTarget(store([{ id: 'p1' }]), 'c1'), ['portfolio', { pf: 'p1' }]);
  assert.deepEqual(councilTarget(store([{ id: 'p1' }, { id: 'p2' }]), 'c1'), ['board', { f_c: 'c1' }]);
  assert.deepEqual(councilTarget(store([]), 'c1'), ['board', { f_c: 'c1' }]);
  /* v6.64: المؤرشفة خارج الإسقاط (scopeFor) أصلاً؛ المحذوفة تُستبعد دفاعياً */
  assert.deepEqual(councilTarget(store([{ id: 'p1' }, { id: 'x', deleted_at: '2026-01-01' }]), 'c1'), ['portfolio', { pf: 'p1' }], 'المحذوفة لا تُحسب');
});

test('v6.59: من لا يرى المحافظ يدخل المجلس عبر الشجرة الكبرى المصفّاة به', () => {
  const store = { scopeFor: () => ({ portfolios: [{ id: 'p1' }] }) };
  assert.deepEqual(councilTarget(store, 'c1', { canSee: k => k === 'tree' }), ['map', { mt: 'tree', f_c: 'c1' }]);
  assert.deepEqual(councilTarget(store, 'c1', { canSee: () => false }), ['today', {}]);
  assert.deepEqual(councilTarget(store, 'c1', { canSee: () => true }), ['portfolio', { pf: 'p1' }]);
});

/* v6.60: مبدّل الشارة في قائمة الاختصارات */
import { SHORTCUTS as SC60, shortcutAction } from '../js/nav-model.js';
test('v6.60: g p و/ للمبدّل، وCtrl/⌘ 1..9 للمثبّتات، والمحافظ صارت g l', () => {
  assert.equal(shortcutTarget('p'), null, 'g p فعل لا رابط');
  assert.equal(shortcutTarget('l'), '#admin?tab=works');   /* R5 */   /* v6.65 */
  assert.equal(shortcutAction('g p'), 'switcher');
  assert.equal(shortcutAction('/'), 'palette');   /* X1: «/» للوحة الأوامر */
  assert.equal(shortcutAction('Ctrl/⌘ 1..9'), 'pinned');
  assert.equal(shortcutAction('g s'), null);
  const blind = acc({ restricted: true, canSee: () => false });
  assert.equal(shortcutAction('g p', blind), null, 'لمن يرى المحافظ فقط');
  const keys = SC60.map(s => s.keys);
  assert.equal(new Set(keys).size, keys.length, 'لا اختصار مكرر');
  for (const s of SC60) assert.ok(s.label && /[؀-ۿ]/.test(s.label), 'تسمية عربية: ' + s.keys);
});

test('V2: بلا المحافظ والهيكل يُخفى تبويب المحافظ والخطة والملخص، وتبقى البراندات', () => {
  const a = { canSee: k => !['tree', 'portfolios'].includes(k), canWrite: false, canPropose: false, restricted: true };
  const n = buildNav(a);
  assert.deepEqual(n.tabs.map(i => i.key), ['today', 'councils', 'brands', 'resources']);
  assert.equal(tabHref('councils', null, a), '#councils', 'المنظور بالنوع محجوب: أول صفحة مسموحة');
});
