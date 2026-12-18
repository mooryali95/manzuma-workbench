/* Q2: الوضعان «القيادة» و«التشغيل» — العضوية والترحيل واستثناء المسار المخفي والصلاحيات */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { navForMode, resolveMode, sectionTabs, buildNav, MODES, DEFAULT_MODE, isLeadPage, TABS, SECTION_TABS, routeTab } from '../js/nav-model.js';

const keys = (l) => l.map(i => i.key);
const sub = (r, mode, o = {}) => sectionTabs(r, { mode, ...o }).map(t => t.key + (t.active ? '*' : ''));
const acc = (o = {}) => ({ canSee: () => true, canWrite: false, canPropose: false, restricted: false, isOwner: false, ...o });

test('الوضعان: القيادة افتراضي، والتشغيل كل شيء', () => {
  assert.deepEqual(keys(MODES), ['lead', 'ops']);
  assert.equal(DEFAULT_MODE, 'lead');
  assert.deepEqual(keys(navForMode('lead', null, 'home').tabs), ['overview', 'hub', 'councils', 'plan']);
  assert.deepEqual(keys(navForMode('ops', null, 'home').tabs), keys(TABS));
  assert.deepEqual(keys(navForMode('lead').util), ['today', 'workbench', 'admin'], 'الأيقونات باقية');
  assert.deepEqual(keys(navForMode('lead', acc()).util), ['today', 'admin'], 'الورش للكاتب وحده');
});

test('صفحات القيادة داخل الأقسام', () => {
  assert.deepEqual(sub('home', 'lead'), [], 'نظرة وحدها: بلا شريط');
  assert.deepEqual(sub('board', 'lead'), ['board*', 'pflens', 'map']);
  /* Q4: «المجالس» مدخل واحد (البطاقة الموحدة) بلا شريط؛ المقاعد والمتطلبات من البطاقة، ونشطةً تبقى ظاهرة */
  assert.deepEqual(sub('councils', 'lead'), []);
  assert.deepEqual(sub('seats', 'lead'), ['councils', 'seats*']);
  assert.deepEqual(sub('councils', 'ops'), ['councils*', 'clens', 'seats', 'reqs', 'orbit']);
  /* Q3: «الخطة» صفحة واحدة بلا شريط فرعي في الوضعين */
  assert.deepEqual(sub('roadmap?view=board', 'lead'), []);
  assert.deepEqual(sub('roadmap?pv=year', 'lead'), []);
  assert.deepEqual(sub('roadmap?pv=board', 'ops'), []);
  assert.deepEqual(keys(SECTION_TABS.plan), ['plan']);
  assert.deepEqual(sub('brands', 'ops'), ['brands*', 'matrix']);
  for (const k of ['overview', 'board', 'pflens', 'map', 'councils', 'plan']) assert.ok(isLeadPage(k), k);
  for (const k of ['relations', 'structure', 'risks', 'clens', 'seats', 'reqs', 'orbit', 'matrix', 'snapshots', 'formation', 'annual', 'roadmap', 'planboard', 'deck', 'executive']) assert.ok(!isLeadPage(k), k);
});

test('المسار المخفي في القيادة: تبويبه ظاهر نشط ولا يتيه المستخدم', () => {
  assert.deepEqual(keys(navForMode('lead', null, 'resources').tabs), ['overview', 'hub', 'councils', 'resources', 'plan']);
  assert.deepEqual(keys(navForMode('lead', null, 'matrix').tabs), ['overview', 'hub', 'councils', 'brands', 'plan']);
  assert.equal(routeTab('relations').tab, 'hub');
  assert.deepEqual(sub('relations', 'lead'), ['board', 'pflens', 'map', 'relations*']);
  assert.equal(routeTab('snapshots').tab, 'admin', 'Q3: اللقطات تحت «الإدارة»');
  assert.deepEqual(sub('snapshots', 'lead'), []);
  assert.deepEqual(sub('matrix', 'lead'), ['brands', 'matrix*'], 'قسم خارج القيادة: شريطه كاملاً');
  assert.deepEqual(sub('brands', 'lead'), ['brands*', 'matrix'], 'قسم خارج القيادة: بمتقدّمه (المصفوفة) فلا تضيع بلا زر «المتقدم»');
  assert.ok(!sub('roadmap?view=board', 'ops').includes('snapshots'), 'اللقطات خارج الخطة في الوضعين');
  assert.deepEqual(sub('portfolio?pf=p1', 'lead'), ['board', 'portfolio*', 'pflens', 'map'], 'المحفظة في النطاق تبقى');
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
  assert.deepEqual(keys(navForMode('lead', blind, 'councils').tabs), ['councils']);
  assert.deepEqual(keys(navForMode('ops', blind, 'councils').tabs), keys(buildNav(blind).tabs));
  assert.deepEqual(keys(navForMode('lead', blind, 'resources').tabs), ['councils', 'resources']);
  const noPf = acc({ canSee: (k) => k !== 'portfolios' });
  assert.ok(!sub('map', 'lead', { access: noPf }).includes('board'), 'كل المحافظ محجوبة بلا صلاحية في الوضعين');
  assert.ok(!sub('roadmap?view=board', 'ops', { access: noPf }).includes('snapshots'));
});

test('الوضع غير المذكور يبقي السلوك القديم', () => {
  assert.deepEqual(sectionTabs('roadmap').map(t => t.key).includes('snapshots'), false);
  assert.deepEqual(sectionTabs('roadmap', { advanced: true }), [], 'Q3: ولا في المتقدم (اللقطات في الإدارة)');
});
