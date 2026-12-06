import { test } from 'node:test';
import assert from 'node:assert/strict';
import { polar, arcPath, sectorAngles, trimText } from '../js/orbit-model.js';
import { conceptItems, itemLink, computePortfolioStats, hashOf } from '../js/portfolio-model.js';

test('polar: الصفر للأعلى وباتجاه عقارب الساعة', () => {
  const [x, y] = polar(10, 0); assert.ok(Math.abs(x) < 1e-9); assert.equal(y, -10);
  const [x2, y2] = polar(10, Math.PI / 2); assert.ok(Math.abs(x2 - 10) < 1e-9); assert.ok(Math.abs(y2) < 1e-9);
});
test('arcPath: مسار مغلق وعلم القوس الكبير', () => {
  const small = arcPath(5, 10, 0, Math.PI / 2);
  assert.match(small, /^M0\.0 -10\.0 A10 10 0 0 1 10\.0 /); assert.ok(small.endsWith('Z'));
  assert.match(arcPath(5, 10, 0, Math.PI * 1.5), / A10 10 0 1 1 /);
});
test('sectorAngles: فارغ، متساوٍ، وحد أدنى للقطاع الفارغ', () => {
  assert.deepEqual(sectorAngles({ sectors: [], items: [] }), []);
  const eq = sectorAngles({ sectors: [{ id: 'a' }, { id: 'b' }], items: [] });
  assert.ok(Math.abs(eq[0][1] - Math.PI) < 1e-9); assert.ok(Math.abs(eq[1][1] - 2 * Math.PI) < 1e-9);
  const sk = sectorAngles({ sectors: [{ id: 'a' }, { id: 'b' }], items: [{ sector: 'a' }, { sector: 'a' }, { sector: 'a' }] });
  const share = (sk[1][1] - sk[1][0]) / (2 * Math.PI);
  assert.ok(Math.abs(share - 0.12 / 1.12) < 1e-9);
});
test('trimText', () => { assert.equal(trimText('abcdef', 4), 'abc…'); assert.equal(trimText('ab', 4), 'ab'); });

test('conceptItems يوسم النوع بالترتيب', () => {
  const st = { productsOfConcept: () => [{ id: 1 }], initiativesOfConcept: () => [{ id: 2 }], projectsOfConcept: () => [{ id: 3 }] };
  assert.deepEqual(conceptItems(st, 'c').map(i => i._kind), ['product', 'initiative', 'project']);
});
test('itemLink', () => { assert.equal(itemLink({ linked_bot_entity_id: 'x' }), 'linked'); assert.equal(itemLink({}), 'unlinked'); });
test('hashOf', () => { assert.equal(hashOf(['tree']), '#tree'); assert.equal(hashOf(['tree', { pf: '1', c: 'a' }]), '#tree?pf=1&c=a'); });
test('computePortfolioStats يعدّ النشط تحت المفاهيم فقط', () => {
  const state = { concepts: [{ id: 'c1' }], products: [{ id: 'p', parent_id: 'c1' }, { id: 'q', parent_id: 'c1', is_active: false }],
    initiatives: [{ id: 'i', parent_id: 'c2' }], projects: [{ id: 'r', parent_id: 'c1' }], phases: [], tasks: [], plans: [] };
  const store = { state, full: state, projectsOfConcept: () => [], initiativesOfConcept: () => [], productsOfConcept: () => [] };
  const s = computePortfolioStats(store, [{ id: 'c1' }]);
  assert.equal(s.products, 1); assert.equal(s.initiatives, 0); assert.equal(s.projects, 1);
  assert.ok('avgProgress' in s && 'coverage' in s);
});
