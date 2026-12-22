/* Q2: الوضعان «القيادة» و«التشغيل» — العضوية والترحيل واستثناء المسار المخفي والصلاحيات */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PULSE_LIST_KEYS } from '../js/cockpit-model.js';
import { PULSE_ROUTE_KEYS } from '../js/nav-model.js';
import { navForMode, resolveMode, sectionTabs, buildNav, MODES, MODE_NOTE, DEFAULT_MODE, isLeadPage, TABS, SECTION_TABS, routeTab, tabHref, isOpsOnlyRoute, leadReadOnly, leadDecides, startRouteFor, showsTools } from '../js/nav-model.js';

const keys = (l) => l.map(i => i.key);
const sub = (r, mode, o = {}) => sectionTabs(r, { mode, ...o }).map(t => t.key + (t.active ? '*' : ''));
const acc = (o = {}) => ({ canSee: () => true, canWrite: false, canPropose: false, restricted: false, isOwner: false, ...o });

const ROUTES = ['home', 'org?o=o1', 'entities', 'board', 'portfolio?pf=p1', 'councils', 'seats', 'reqs', 'orbit', 'map', 'map?mt=graph', 'relations', 'structure',
  'lenses?lv=pf', 'lenses?lv=council', 'roadmap?pv=year', 'roadmap?view=board', 'brands', 'matrix', 'resources', 'today', 'today?dk=tasks', 'workshops', 'workbench', 'admin?tab=works', 'build', 'tags'];

test('T2: الوضعان هيكل واحد: التبويبات والأسماء والوجهات نفسها', () => {
  assert.deepEqual(keys(MODES), ['lead', 'ops']);
  assert.equal(DEFAULT_MODE, 'lead');
  assert.equal(MODE_NOTE, 'القيادة: ملخص للقرار — التشغيل: مكتب العمل اليومي');
  for (const a of [null, acc(), acc({ canWrite: true }), acc({ canSee: (k) => k !== 'portfolios' })]) {
    const L = navForMode('lead', a), O = navForMode('ops', a);
    assert.deepEqual(L.tabs.map(t => [t.key, t.label]), O.tabs.map(t => [t.key, t.label]));
    assert.deepEqual(keys(L.util), keys(O.util));
    for (const t of L.tabs) assert.equal(tabHref(t.key, null, a), tabHref(t.key, null, a));
  }
  assert.deepEqual(navForMode('lead', null), navForMode('ops', null));
  assert.equal(navForMode('lead').tabs[0].key, 'today', '«اليوم» أول بند باسمه');
  assert.equal(navForMode('lead').tabs[0].label, 'اليوم');
  assert.equal(navForMode('lead').tabs[1].label, 'الملخص', '«نظرة» صارت «الملخص»');
  assert.deepEqual(keys(navForMode('lead').util), ['workbench', 'admin'], 'الوجهات في الوضعين');
  assert.deepEqual(keys(navForMode('lead', acc()).util), ['admin'], 'الورش للكاتب وحده');
});

test('T2: الشريط الفرعي واحد في الوضعين', () => {
  for (const r of ROUTES) assert.deepEqual(sub(r, 'lead'), sub(r, 'ops'), r);
  assert.deepEqual(sub('councils', 'lead'), ['councils*', 'clens', 'seats', 'reqs', 'orbit']);
  assert.deepEqual(sub('home', 'lead'), ['overview*', 'entities']);
  assert.deepEqual(sub('entities', 'ops'), ['overview', 'entities*']);
  /* Q3: «الخطة» صفحة واحدة بلا شريط فرعي؛ «اليوم» مكتب بأقسامه فلا شريط فوقه */
  assert.deepEqual(sub('roadmap?pv=year', 'lead'), []);
  assert.deepEqual(sub('today', 'lead'), []);
  assert.deepEqual(keys(SECTION_TABS.plan), ['plan']);
  assert.deepEqual(sub('brands', 'lead'), ['brands*', 'matrix']);
  for (const k of ['overview', 'entities', 'board', 'councils', 'plan']) assert.ok(isLeadPage(k), k);
  for (const k of ['pflens', 'map', 'relations', 'structure', 'risks', 'clens', 'seats', 'reqs', 'orbit', 'matrix', 'snapshots']) assert.ok(!isLeadPage(k), k);
});

test('T2: صفحة التشغيل في «القيادة» تُقرأ (بلا شريط ولا تحويل)، والأفعال تُخفى', () => {
  for (const r of ['resources', 'matrix', 'brands', 'relations', 'map', 'map?mt=graph', 'lenses?lv=pf', 'seats', 'reqs', 'orbit', 'structure', 'admin?tab=works', 'snapshots', 'workshops', 'workbench', 'build', 'tags']) {
    assert.ok(isOpsOnlyRoute(r), 'صفحة تشغيل: ' + r);
    assert.ok(leadReadOnly(r), 'قراءة في القيادة: ' + r);
  }
  for (const r of ['tasks', 'mine', 'queue', 'today?dk=tasks', 'today?dk=projects', 'today?dk=queue']) assert.ok(leadReadOnly(r), 'أقسام المكتب قراءة: ' + r);
  for (const r of ['home', 'org?o=o1', 'entities', 'board', 'board?f_o=o1', 'councils', 'roadmap?pv=year', 'today', 'today?dk=today', ''])
    assert.ok(!leadReadOnly(r), 'صفحة قراءة بأفعال القرار: ' + r);
  /* P1b: صفحات التفاصيل قراءة أيضاً، والقرار وحده مستثنى فيها (leadDecides)، وليست «صفحات تشغيل» */
  for (const r of ['portfolio?pf=p1', 'item?id=x', 'project?id=x', 'concept?id=x']) {
    assert.ok(leadReadOnly(r), 'تفاصيل للقراءة: ' + r);
    assert.ok(leadDecides(r), 'اعتماد القرار باقٍ: ' + r);
    assert.ok(!isOpsOnlyRoute(r), r);
  }
  for (const r of ['seats', 'queue', 'admin?tab=works', 'resources']) assert.ok(!leadDecides(r), 'لا استثناء خارج التفاصيل: ' + r);
  assert.equal(routeTab('relations').tab, 'hub');
  assert.equal(routeTab('entities').tab, 'overview');
  assert.equal(routeTab('snapshots').tab, 'admin', 'Q3: اللقطات تحت «الإدارة»');
});

test('T2: صفحة البداية بالوضع، والأفعال لا الوجهات', () => {
  const org = { orgId: 'o1', brandId: null };
  assert.equal(tabHref('overview', null), '#home');
  assert.equal(tabHref('overview', org), '#org?o=o1&f_o=o1');
  assert.equal(tabHref('hub', null), '#board');
  assert.equal(tabHref('hub', org), '#board?f_o=o1');
  assert.equal(tabHref('councils', null), '#councils');
  assert.equal(tabHref('councils', org), '#councils?f_o=o1');
  assert.equal(tabHref('plan', null), '#roadmap?pv=year');
  assert.equal(tabHref('today', org), '#today');
  assert.equal(startRouteFor('lead'), 'home', 'القيادة ← الملخص');
  assert.equal(startRouteFor('ops'), 'today', 'التشغيل ← اليوم (المكتب)');
  assert.notEqual(startRouteFor('lead'), startRouteFor('ops'));
  assert.equal(showsTools('lead'), false);
  assert.equal(showsTools('ops'), true);
});

test('ترحيل تفضيل «المتقدم» القديم', () => {
  assert.equal(resolveMode(null, null), 'lead');
  assert.equal(resolveMode(null, '1'), 'ops', 'المتقدم القديم ← التشغيل');
  assert.equal(resolveMode(null, ''), 'lead');
  assert.equal(resolveMode('lead', '1'), 'lead', 'الوضع المحفوظ يغلب');
  assert.equal(resolveMode('ops', null), 'ops');
  assert.equal(resolveMode('garbage', null), 'lead', 'قيمة غير صالحة');
});

test('الصلاحيات تُطبَّق فوق الوضع (والوضع لا يمنح شيئاً)', () => {
  const blind = acc({ canSee: (k) => !['tree', 'portfolios'].includes(k) });
  assert.deepEqual(keys(navForMode('lead', blind).tabs), ['today', 'councils', 'brands', 'resources']);
  assert.deepEqual(keys(navForMode('ops', blind).tabs), keys(buildNav(blind).tabs));
  assert.deepEqual(keys(navForMode('lead', blind).tabs), keys(navForMode('ops', blind).tabs));
  const noPf = acc({ canSee: (k) => k !== 'portfolios' });
  assert.ok(!sub('map', 'ops', { access: noPf }).includes('board'), 'كل المحافظ محجوبة بلا صلاحية');
  assert.ok(!sub('map', 'lead', { access: noPf }).includes('board'));
  assert.ok(!sub('roadmap?view=board', 'ops', { access: noPf }).includes('snapshots'));
});

test('الوضع غير المذكور يبقي السلوك القديم', () => {
  assert.deepEqual(sectionTabs('roadmap').map(t => t.key).includes('snapshots'), false);
  assert.deepEqual(sectionTabs('roadmap', { advanced: true }), [], 'Q3: ولا في المتقدم (اللقطات في الإدارة)');
});

test('تبويب لا يهبط على صفحة محجوبة (الشجرة دون المحافظ)', () => {
  const treeOnly = acc({ restricted: true, canSee: (k) => k === 'tree' });
  const org = { orgId: 'o1', brandId: null };
  for (const lvl of [null, org]) {
    const tabs = navForMode('lead', treeOnly).tabs;
    assert.ok(keys(tabs).includes('hub'), 'المحافظ بالخريطة: ' + JSON.stringify(lvl));
    assert.ok(!tabHref('hub', lvl, treeOnly).startsWith('#board'), 'لا «كل المحافظ» المحجوبة');
  }
  assert.deepEqual(keys(navForMode('ops', treeOnly).tabs), keys(navForMode('lead', treeOnly).tabs));
});

test('L5: قائمة رقم «الملخص» ليست صفحة تشغيل، و«الهيكل» بلا fh صالح يبقى تشغيلاً', () => {
  assert.deepEqual(PULSE_ROUTE_KEYS, PULSE_LIST_KEYS);   /* P1a: وقوائم «على المسار» و«بلا خطة» و«موقوف» */
  for (const k of PULSE_LIST_KEYS) {
    assert.equal(isOpsOnlyRoute(`structure?fh=${k}&f_o=`), false, k);
    assert.equal(isOpsOnlyRoute(`structure?fh=${k}&f_o=o1&f_b=b1`), false, k);
  }
  assert.equal(isOpsOnlyRoute('structure'), true);
  assert.equal(isOpsOnlyRoute('structure?fh=milestone_late'), true);
});
