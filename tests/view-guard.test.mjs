import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canOpenView, canOpenHref } from '../js/view-guard.js';
import { visibleOrg, boardContext } from '../js/components/board-context.js';
import { pageName, orgTabs, shownOrgTab } from '../js/nav-model.js';

const ga = (...views) => ({ canSee: (k) => views.includes(k) });

test('من يفتح ماذا: «الكيانات» وصفحة الكيان لكل من دخل، والباقي بصلاحيته', () => {
  const all = ga('tree', 'portfolios', 'workbench'), pf = ga('portfolios'), tree = ga('tree'), none = ga('workbench');
  const open = (v) => [all, pf, tree, none].map(g => canOpenView(v, {}, g));
  for (const v of ['today', 'councils', 'council', 'org', 'resources', 'brands']) assert.deepEqual(open(v), [true, true, true, true], v);
  for (const v of ['home', 'roadmap', 'structure', 'map', 'build']) assert.deepEqual(open(v), [true, true, true, false], v);
  for (const v of ['board', 'portfolio', 'risks']) assert.deepEqual(open(v), [true, true, false, false], v);
  assert.equal(canOpenHref('#org?o=x&tab=portfolios', none), true, 'والتبويب المحجوب لا يُرسم داخلها');
  assert.equal(canOpenView('board', {}, null), true, 'بلا حصر');
});

test('الكيان الذي لا يُذكر: بلا «المحافظ» و«الشجرة» لا يُرى إلا كيان مجلس يراه المستخدم', () => {
  const orgs = [{ id: 'a' }, { id: 'b' }, { id: 'x', deleted_at: '2026-01-01' }];
  const store = { orgById: (id) => orgs.find(o => o.id === id) || null, councils: [{ id: 'c1', org_id: 'a' }, { id: 'v', org_id: 'b', _virtual: true }] };
  assert.equal(visibleOrg(store, 'a', ga('workbench')), true);
  assert.equal(visibleOrg(store, 'b', ga('workbench')), false);
  assert.equal(visibleOrg(store, 'b', ga('tree')), true);
  assert.equal(visibleOrg(store, 'x', ga('tree', 'portfolios')), false, 'محذوف');
  assert.equal(visibleOrg(store, 'zz', ga('tree', 'portfolios')), false, 'غير موجود');
});

test('الكيان الممنوح بالاسم يُذكر ولو بلا مجلس بعد، والمؤرشف منه تفتح صفحته لتقول إنه مؤرشف', () => {
  const full = { orgs: [{ id: 'a', name_ar: 'أ' }, { id: 'b', name_ar: 'ب' }, { id: 'c', name_ar: 'ج' }, { id: 'z', name_ar: 'ي', status: 'archived', archived_at: '2026-01-01' }],
    councils: [{ id: 'c1', org_id: 'a', kind: 'exec' }, { id: 'cz', org_id: 'z', kind: 'exec' }] };
  const store = { full, orgsEnabled: true, orgs: full.orgs.slice(0, 3), councils: full.councils.slice(0, 1), councilKinds: [], portfolioKinds: [], orgById: (id) => full.orgs.find(o => o.id === id) || null,
    auth: { isOwner: false, role: 'viewer', councilRows: [{ council_id: 'c1', role: 'viewer' }, { org_id: 'b', role: 'viewer' }, { council_id: 'cz', role: 'viewer' }] } };
  const access = ga('tree', 'portfolios');
  assert.deepEqual(['a', 'b', 'c', 'z'].map(id => visibleOrg(store, id, access)), [true, true, false, true]);
  assert.deepEqual(boardContext(store, { access }).ctx.rows.map(r => r.id), ['a', 'b'], 'وفي «الكيانات» كذلك');
});

test('قسم محجوب في الرابط: الاسم للقسم المعروض', () => {
  const tree = ga('tree');
  assert.equal(shownOrgTab('portfolios', orgTabs(tree)), 'councils');
  assert.deepEqual(orgTabs(tree), ['councils', 'brands', 'tree'], '«الشجرة» لمن يراها');
  assert.deepEqual(orgTabs(ga('portfolios')), ['', 'councils', 'portfolios', 'brands']);
  assert.equal(shownOrgTab('tree', orgTabs(ga('portfolios'))), '', 'تبويب محجوب ← الأول');
  assert.equal(shownOrgTab('brands', orgTabs(null, { brands: false })), '');
  assert.equal(pageName('org?o=a&tab=portfolios', {}, { access: tree }), 'المجالس');
  assert.equal(pageName('org?o=a&tab=portfolios', {}, { access: ga('tree', 'portfolios') }), 'المحافظ');
});
