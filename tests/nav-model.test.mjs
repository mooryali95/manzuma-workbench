/* اختبارات التنقل المبسط ودليل العضو (v6.23) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNav, navKeyOf, PRIMARY, TABS, TAB_KEYS, UTIL, tabHref, tabAllowed, routeTab, withLevel, workScopeHref, sectionTabs, SECTION_TABS, opsToolGroups, shortcutTarget, councilTarget } from '../js/nav-model.js';
import { guideFor } from '../js/guide-model.js';

const keys = (arr) => arr.map(i => i.key);
const acc = (o = {}) => ({ canSee: () => true, canWrite: false, canPropose: false, restricted: false, ...o });

/* «*» النشط */
const tabKeys = (r, o) => sectionTabs(r, o).map(t => t.key + (t.active ? '*' : ''));
const treeOnly = acc({ restricted: true, canSee: k => k === 'tree' });
const blind = acc({ restricted: true, canSee: k => k === 'workbench' });

test('T4: خمسة تبويبات بترتيبها، و«الورش/الإدارة» خارج المستوى', () => {
  const T = ['today', 'overview', 'councils', 'resources', 'plan'];
  assert.deepEqual(TAB_KEYS, T);
  assert.deepEqual(TABS.map(t => t.label), ['اليوم', 'الملخص', 'الكيانات', 'الموارد', 'الخطة']);
  assert.deepEqual(keys(buildNav(null).tabs), T);
  assert.deepEqual(keys(buildNav(null).util), ['workbench', 'admin']);
  assert.deepEqual(keys(buildNav(null).primary), [...T, 'workbench', 'admin']);
  assert.deepEqual(keys(buildNav(acc({ canPropose: true })).util), ['admin'], 'الورش للكاتب');
  assert.deepEqual(keys(buildNav(acc()).tabs), T);
  assert.deepEqual(keys(buildNav(blind).tabs), ['today', 'councils', 'resources'], 'بلا هيكل ولا محافظ: لا ملخص ولا خطة');
  assert.deepEqual(keys(buildNav(blind).util), []);
  assert.deepEqual(keys(buildNav({ ...blind, canWrite: true }).util), ['workbench']);
  assert.ok(tabAllowed('overview', treeOnly) && !tabAllowed('overview', blind) && tabAllowed('councils', blind));
  assert.equal(buildNav(null).util.find(i => i.key === 'workbench').href, '#workshops');
  assert.equal(buildNav(null).util.find(i => i.key === 'admin').href, '#admin?tab=works')   /* R5: الهيكل والوسوم خرجا من «الإدارة» */;
  for (const i of buildNav(null).primary) for (const k of ['gate', 'anyGate', 'writers', 'tool']) assert.ok(!(k in i), k);
  assert.ok(UTIL.every(u => u.hint && u.label));
});

test('T4: وجهة التبويب تحمل المستوى، و«الكيانات» كل الكيانات دائماً', () => {
  const org = { orgId: 'o1', brandId: null }, br = { orgId: 'o1', brandId: 'b1' }, topBrand = { orgId: null, brandId: 'b1' };
  assert.equal(tabHref('overview'), '#home');
  assert.equal(tabHref('overview', org), '#home?f_o=o1');
  assert.equal(tabHref('overview', br), '#home?f_o=o1&f_b=b1');
  for (const lv of [null, org, br]) assert.equal(tabHref('councils', lv, null, 'board?f_o=o1&f_c=c1&f_pf=p1&f_e=e1'), '#councils?f_o=');
  assert.equal(tabHref('councils', topBrand), '#councils?f_o=&f_b=b1', 'براند القمة يبقى');
  assert.equal(tabHref('resources', org), '#resources?f_o=o1');
  assert.equal(tabHref('plan'), '#roadmap?pv=year');
  assert.equal(tabHref('plan', org), '#roadmap?pv=year&f_o=o1');
  assert.equal(tabHref('today', org), '#today', 'خارج المستوى');
  assert.equal(tabHref('overview', org, treeOnly), '#home?f_o=o1');
  assert.equal(tabHref('overview', org, blind), '#today', 'لا رابط إلى صفحة محجوبة');
  assert.equal(withLevel('#x?f_o=o2', org), '#x?f_o=o2');
});

test('T4: كل مسار يُبرز تبويبه، والمسارات القديمة كذلك', () => {
  const of = {
    today: ['today', 'tasks', 'mine', 'queue'],
    overview: ['home', 'home?f_o=o1', 'structure?fh=late', 'roadmap?view=overview'],
    councils: ['councils', 'councils?gv=pf', 'org?o=x', 'council?id=c', 'entities', 'lenses?lv=pf', 'board', 'portfolio?pf=x', 'map', 'relations', 'structure', 'structure?fh=late&bk=councils', 'tree?mode=big', 'risks',
      'item?id=3', 'project?id=3', 'concept?id=c', 'orbit', 'meeting?c=x', 'seats?council=c', 'reqs?council=c', 'brands', 'brands?b=x', 'matrix', 'build', 'tags'],
    resources: ['resources?rt=ent'],
    plan: ['roadmap', 'roadmap?view=board', 'roadmap?pf=p', 'roadmap?view=executive', 'roadmap?pv=gantt'],
    admin: ['snapshots', 'snapshot?snap=a', 'compare?cmp=a..b', 'admin?tab=tags', 'portfolios', 'archive?tab=trash', 'data-health'],
    workbench: ['workshops', 'workshop?id=w', 'workbench'], '': ['unknown'] };
  for (const [k, routes] of Object.entries(of)) for (const r of routes) assert.equal(navKeyOf(r), k, r);
  assert.deepEqual(routeTab('councils?gv=brands'), { tab: 'councils', sub: 'brands' });
  assert.deepEqual(routeTab('councils?gv=xx'), { tab: 'councils', sub: 'entities' });
});

test('T4: أزرار «الكيانات» الخمسة (خامسها «الشجرة»)، بالصلاحية والميزات، ولا شريط فوق غيرها', () => {
  assert.deepEqual(sectionTabs('councils?f_o=').map(t => [t.label, t.href]), [['الكيانات', '#councils?f_o='], ['كل المجالس', '#councils?gv=councils&f_o='], ['كل المحافظ', '#councils?gv=pf&f_o='], ['كل البراندات', '#councils?gv=brands&f_o='], ['الشجرة', '#councils?gv=tree&f_o=']]);
  assert.deepEqual(tabKeys('councils?f_o='), ['entities*', 'councils', 'pf', 'brands', 'tree']);
  assert.deepEqual(tabKeys('councils?gv=pf&f_o='), ['entities', 'councils', 'pf*', 'brands', 'tree']);
  assert.deepEqual(tabKeys('councils?gv=pf', { access: treeOnly }), ['entities*', 'councils', 'brands', 'tree'], 'زر محجوب: الصفحة ترسم الأول');
  assert.deepEqual(tabKeys('councils', { orgs: false }), ['councils*', 'pf', 'brands', 'tree'], 'بلا كيانات: المجالس أولاً');
  assert.deepEqual(tabKeys('councils', { brands: false }), ['entities*', 'councils', 'pf', 'tree']);
  assert.deepEqual(tabKeys('councils?gv=tree&f_o='), ['entities', 'councils', 'pf', 'brands', 'tree*']);
  assert.deepEqual(tabKeys('councils?gv=tree', { access: acc({ restricted: true, canSee: k => k === 'portfolios' }) }), ['entities*', 'councils', 'pf', 'brands'], 'بلا «الشجرة» لا زر لها');
  assert.ok(sectionTabs('councils', { level: { orgId: null, brandId: 'b1' } }).every(t => t.href.endsWith('f_o=&f_b=b1')), 'براند القمة يبقى');
  assert.deepEqual(tabKeys('mine'), ['today', 'tasks', 'mine*', 'queue']);
  assert.deepEqual(tabKeys('workshop?id=w'), ['workshops*', 'workbench']);
  assert.deepEqual(tabKeys('workshops', { access: acc() }), [], 'التشكيلات أداة للكاتب');
  for (const r of ['home', 'org?o=o1', 'council?id=c', 'board', 'map', 'structure', 'portfolio?pf=p1', 'brands?b=x', 'matrix', 'item?id=3', 'admin?tab=works', 'resources', 'roadmap?pv=board', 'snapshots', 'unknown'])
    assert.deepEqual(sectionTabs(r), [], 'بلا شريط: ' + r);
  for (const list of Object.values(SECTION_TABS)) assert.equal(new Set(list.map(t => t.key)).size, list.length, 'لا بند مكرر');
});

test('T4: أدوات «القيادة» خمس صفحات قراءة بالصلاحيات نفسها، ونطاق العمل يرافق الروابط في الوضعين', () => {
  const lead = (a, lv = null, r = '', o = {}) => opsToolGroups(a, lv, r, { mode: 'lead', ...o });
  assert.equal(lead(null).length, 1);
  assert.deepEqual(lead(null)[0].items.map(i => i.label), ['الهيكل', 'إعداد الهيكل', 'الخريطة', 'المدار', 'المصفوفة']);
  assert.deepEqual(keys(lead(blind)[0].items), ['orbit', 'matrix']);
  const of = (g, k) => g.flatMap(x => x.items).find(i => i.key === k);
  for (const mode of ['lead', 'ops']) {
    const g = opsToolGroups(null, { orgId: 'o1' }, 'board?f_o=o1&f_c=c1&f_pf=p1', { mode });
    assert.equal(of(g, 'structure').href, '#structure?f_o=o1&f_c=c1&f_pf=p1');
    assert.equal(of(g, 'matrix').href, '#matrix?f_o=o1', 'خارج صفحات العمل: المستوى وحده');
    assert.equal(of(g, 'build').href, '#build');
  }
  assert.equal(of(opsToolGroups(null, null, 'board?f_o=&f_pf=p1'), 'risks').href, '#risks?f_pf=p1');
  assert.ok(of(opsToolGroups(acc()), 'risks'));
  assert.equal(of(opsToolGroups(acc({ canFinance: false })), 'risks'), undefined, 'المخاطر لمن يرى المالية');
  assert.equal(workScopeHref('#home', 'board?f_pf=p1'), '#home?f_pf=p1');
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

test('اختصارات g (v6.41): الوجهة بحسب الصلاحية', () => {
  assert.equal(shortcutTarget('s'), '#structure');
  assert.equal(shortcutTarget('B'), '#councils?gv=brands&f_o=');
  assert.equal(shortcutTarget('c'), '#councils?f_o=');
  assert.equal(shortcutTarget('h'), '#councils?gv=pf&f_o=');
  assert.equal(shortcutTarget('h', treeOnly), null);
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
test('v6.57: كل أيقونة في التنقل وأشرطته لها SVG', () => {
  const all = [...PRIMARY, ...Object.values(SECTION_TABS).flat()];
  for (const i of all) {
    assert.ok(hasIcon(i.icon), 'أيقونة مفقودة: ' + i.icon);
    const s = icon(i.icon);
    assert.match(s, /^<svg class="ic" viewBox="0 0 24 24"[^>]*aria-hidden="true"/);
    assert.match(s, /stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/);
  }
  assert.equal(icon('nope'), '');
});
test('T4: «دخول» المجلس صفحته، بعدد محافظه أياً كان ولمن لا يرى المحافظ كذلك', () => {
  const store = { scopeFor: () => ({ portfolios: [{ id: 'p1' }] }) };
  assert.deepEqual(councilTarget(store, 'c1'), ['council', { id: 'c1' }]);
  assert.deepEqual(councilTarget({ scopeFor: () => ({ portfolios: [] }) }, 'c1'), ['council', { id: 'c1' }]);
  assert.deepEqual(councilTarget(store, 'c1', { canSee: () => false }), ['council', { id: 'c1' }]);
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
