import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canOpenView, canOpenHref } from '../js/view-guard.js';
import { visibleOrg } from '../js/components/board-context.js';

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
