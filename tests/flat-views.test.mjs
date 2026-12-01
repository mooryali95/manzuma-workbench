/* v6.56: الخريطة والنطاق في المحفظة المسطّحة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHierarchy, isUnder } from '../js/tasks-model.js';
import { lensOf, searchMap, mapName, conceptOf, lineTagOf } from '../js/map-model.js';

const full = {
  features: { flatPortfolio: true },
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس' }],
  portfolios: [{ id: 'pf', council_id: 'council_manzuma', name_ar: 'محفظة' }],
  concepts: [{ id: 'c', name: 'بناء الأهلية', portfolio_id: 'pf' }],
  products: [{ id: 'p1', parent_id: 'c', name: 'بناء الأهلية - الأيتام', brand_id: 'b' }],
  projects: [{ id: 'j1', parent_id: 'c', parent_item_id: 'p1', name: 'أيتام كوسوفو' }],
  brands: [{ id: 'b', name: 'براند' }]
};
const flat = (opts) => buildHierarchy(full, [], { flat: true, ...opts });

test('الوضع المسطّح: المفهوم والمنتج لا يُرسمان، والمشروع تحت المحفظة بوسم الخط', () => {
  const H = flat();
  const L = lensOf(H, 'portfolio:pf');
  assert.deepEqual(L.children.map(c => c.key), ['item:j1']);
  assert.deepEqual(L.children[0].line, { id: 'c', name: 'بناء الأهلية' });
  assert.equal(lensOf(H, 'concept:c'), null);
  assert.ok(!searchMap(H, 'بناء').some(r => r.key === 'concept:c' || r.key === 'item:p1'));
  assert.equal(conceptOf(H, H.nodes.get('item:j1')).key, 'concept:c');
  assert.equal(mapName(H, H.nodes.get('item:p1')), 'الأيتام');
});

test('الوضع العادي: لا وسم خط، والمفهوم عقدة', () => {
  const H = buildHierarchy(full);
  assert.equal(lineTagOf(H, H.nodes.get('item:j1')), null);
  assert.ok(lensOf(H, 'concept:c'));
});

test('نطاق البراند يشمل البراند الموروث من المنتج الأب', () => {
  for (const H of [buildHierarchy(full), flat()]) {
    assert.equal(H.nodes.get('item:j1').inheritedBrandId, 'b');
    assert.ok(isUnder(H.nodes, 'item:j1', 'brand:b'));
    assert.ok(isUnder(H.nodes, 'item:p1', 'brand:b'));
  }
  const H = buildHierarchy({ ...full, projects: [{ id: 'j2', parent_id: 'c', name: 'مستقل' }] });
  assert.ok(!isUnder(H.nodes, 'item:j2', 'brand:b'));
});
