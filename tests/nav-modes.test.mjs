/* Q2: الوضعان «القيادة» و«التشغيل» — العضوية والترحيل واستثناء المسار المخفي والصلاحيات */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PULSE_KEYS } from '../js/cockpit-model.js';
import { PULSE_ROUTE_KEYS } from '../js/nav-model.js';
import { navForMode, resolveMode, sectionTabs, buildNav, MODES, DEFAULT_MODE, isLeadPage, TABS, SECTION_TABS, routeTab, tabHref, isOpsOnlyRoute, startRouteFor, showsTools } from '../js/nav-model.js';

const keys = (l) => l.map(i => i.key);
const sub = (r, mode, o = {}) => sectionTabs(r, { mode, ...o }).map(t => t.key + (t.active ? '*' : ''));
const acc = (o = {}) => ({ canSee: () => true, canWrite: false, canPropose: false, restricted: false, isOwner: false, ...o });

test('الوضعان: القيادة افتراضي، والتشغيل كل شيء', () => {
  assert.deepEqual(keys(MODES), ['lead', 'ops']);
  assert.equal(DEFAULT_MODE, 'lead');
  assert.deepEqual(keys(navForMode('lead', null, 'home').tabs), ['overview', 'entities', 'governance', 'plan']);
  assert.deepEqual(keys(navForMode('ops', null, 'home').tabs), keys(TABS));
  assert.deepEqual(keys(navForMode('lead').util), ['today', 'workbench', 'admin'], 'الأيقونات باقية');
  assert.deepEqual(keys(navForMode('lead', acc()).util), ['today', 'admin'], 'الورش للكاتب وحده');
});

test('صفحات القيادة داخل الأقسام', () => {
  /* L4: «القيادة» بلا أشرطة فرعية إطلاقاً، في كل مسار */
  for (const r of ['home', 'board', 'portfolio?pf=p1', 'councils', 'seats', 'reqs', 'map', 'relations', 'roadmap?pv=year', 'brands', 'matrix', 'resources', 'today', 'workshops'])
    assert.deepEqual(sub(r, 'lead'), [], r);
  assert.deepEqual(sub('councils', 'ops'), ['councils*', 'clens', 'seats', 'reqs', 'orbit']);
  /* Q3: «الخطة» صفحة واحدة بلا شريط فرعي في الوضعين */
  assert.deepEqual(sub('roadmap?view=board', 'lead'), []);
  assert.deepEqual(sub('roadmap?pv=year', 'lead'), []);
  assert.deepEqual(sub('roadmap?pv=board', 'ops'), []);
  assert.deepEqual(keys(SECTION_TABS.plan), ['plan']);
  assert.deepEqual(sub('brands', 'ops'), ['brands*', 'matrix']);
  for (const k of ['overview', 'board', 'councils', 'plan']) assert.ok(isLeadPage(k), k);
  for (const k of ['pflens', 'map', 'relations', 'structure', 'risks', 'clens', 'seats', 'reqs', 'orbit', 'matrix', 'snapshots', 'formation', 'annual', 'roadmap', 'planboard', 'deck', 'executive']) assert.ok(!isLeadPage(k), k);
  assert.ok(isOpsOnlyRoute('map?mt=graph'), 'N2: «الشبكة» صفحة تشغيل');
});

test('L4: صفحة التشغيل في القيادة: لا تبويب مؤقت، بل شريط «صفحة تشغيل»', () => {
  for (const r of ['resources', 'matrix', 'brands', 'relations', 'map', 'lenses?lv=pf', 'seats', 'reqs', 'orbit', 'structure', 'admin?tab=structure', 'snapshots', 'workshops', 'workbench']) {
    assert.deepEqual(keys(navForMode('lead', null, r).tabs), ['overview', 'entities', 'governance', 'plan'], r);
    assert.ok(isOpsOnlyRoute(r), 'صفحة تشغيل: ' + r);
  }
  for (const r of ['home', 'org?o=o1', 'lenses?lv=org', 'board', 'board?f_o=o1', 'portfolio?pf=p1', 'councils', 'roadmap?pv=year', 'roadmap?view=board', 'item?id=x', 'project?id=x', 'concept?id=x', 'today', 'tasks', 'mine', ''])
    assert.ok(!isOpsOnlyRoute(r), 'ليست تشغيلاً: ' + r);
  assert.equal(routeTab('relations').tab, 'hub');
  assert.equal(routeTab('snapshots').tab, 'admin', 'Q3: اللقطات تحت «الإدارة»');
  /* التشغيل كما كان */
  assert.deepEqual(sub('relations', 'ops'), ['board', 'pflens', 'map', 'build', 'tags', 'netmap', 'relations*', 'structure', 'risks']);
  assert.deepEqual(sub('portfolio?pf=p1', 'ops'), ['board', 'portfolio*', 'pflens', 'map', 'build', 'tags', 'netmap', 'relations', 'structure', 'risks']);
  assert.ok(!sub('roadmap?view=board', 'ops').includes('snapshots'), 'اللقطات خارج الخطة في الوضعين');
});

test('L4: وجهات التبويبات (VARIANT) وصفحة البداية والأدوات بالوضع', () => {
  const org = { orgId: 'o1', brandId: null };
  assert.equal(tabHref('overview', null), '#home');
  assert.equal(tabHref('overview', org), '#org?o=o1&f_o=o1');
  assert.equal(tabHref('hub', null), '#board');
  assert.equal(tabHref('hub', org), '#board?f_o=o1');
  assert.equal(tabHref('councils', null), '#councils');
  assert.equal(tabHref('councils', org), '#councils?f_o=o1');
  assert.equal(tabHref('plan', null), '#roadmap?pv=year');
  assert.equal(startRouteFor('lead', 'today'), 'home', 'المالك في القيادة يبدأ بنظرة');
  assert.equal(startRouteFor('lead', 'board'), 'home');
  assert.equal(startRouteFor('ops', 'today'), 'today', 'التشغيل: السلوك القائم');
  assert.equal(startRouteFor('ops', 'board'), 'board');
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

test('الصلاحيات تُطبَّق فوق الوضع', () => {
  const blind = acc({ canSee: (k) => !['tree', 'portfolios'].includes(k) });
  assert.deepEqual(keys(navForMode('lead', blind, 'councils').tabs), ['governance'], 'R4: الحوكمة وحدها (المجالس)');
  assert.deepEqual(keys(navForMode('ops', blind, 'councils').tabs), keys(buildNav(blind).tabs));
  assert.deepEqual(keys(navForMode('lead', blind, 'resources').tabs), ['governance'], 'L4: بلا تبويب مؤقت');
  const noPf = acc({ canSee: (k) => k !== 'portfolios' });
  assert.ok(!sub('map', 'ops', { access: noPf }).includes('board'), 'كل المحافظ محجوبة بلا صلاحية');
  assert.ok(!sub('roadmap?view=board', 'ops', { access: noPf }).includes('snapshots'));
});

test('الوضع غير المذكور يبقي السلوك القديم', () => {
  assert.deepEqual(sectionTabs('roadmap').map(t => t.key).includes('snapshots'), false);
  assert.deepEqual(sectionTabs('roadmap', { advanced: true }), [], 'Q3: ولا في المتقدم (اللقطات في الإدارة)');
});

test('L4: تبويب القيادة لا يهبط على صفحة تشغيل (الشجرة دون المحافظ)', () => {
  const treeOnly = acc({ restricted: true, canSee: (k) => k === 'tree' });
  const org = { orgId: 'o1', brandId: null };
  for (const lvl of [null, org]) {
    const tabs = navForMode('lead', treeOnly, 'home', lvl).tabs;
    assert.ok(!keys(tabs).includes('hub'), 'المحافظ مخفية: ' + JSON.stringify(lvl));
    for (const t of tabs) assert.ok(!isOpsOnlyRoute(tabHref(t.key, lvl, treeOnly).slice(1)), t.key);
  }
  assert.ok(keys(navForMode('ops', treeOnly, 'home').tabs).includes('hub'), 'التشغيل كما كان');
  assert.deepEqual(keys(navForMode('lead', null, 'home', org).tabs), ['overview', 'entities', 'governance', 'plan']);
});

test('L5: قائمة رقم «نظرة» ليست صفحة تشغيل، و«الهيكل» بلا fh صالح يبقى تشغيلاً', () => {
  assert.deepEqual(PULSE_ROUTE_KEYS, PULSE_KEYS);
  for (const k of PULSE_KEYS) {
    assert.equal(isOpsOnlyRoute(`structure?fh=${k}&f_o=`), false, k);
    assert.equal(isOpsOnlyRoute(`structure?fh=${k}&f_o=o1&f_b=b1`), false, k);
  }
  assert.equal(isOpsOnlyRoute('structure'), true);
  assert.equal(isOpsOnlyRoute('structure?fh=milestone_late'), true);
});
