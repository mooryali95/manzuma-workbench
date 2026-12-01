// v6.62: نموذج وضع «إدارة…» في البحث السريع
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAdminQuery, buildAdminIndex, rankAdmin, childrenText } from '../js/palette-admin-model.js';

const state = {
  councils: [{ id: 1, name_ar: 'مجلس أ' }, { id: 2, name_ar: 'مجلس ب' }],
  portfolios: [{ id: 10, name_ar: 'نمو', council_id: 1 }, { id: 20, name_ar: 'نمو آخر', council_id: 2 }],
  concepts: [{ id: 100, name: 'خط نمو', portfolio_id: 10 }],
  brands: [{ id: 'b1', name: 'نموذج' }],
  products: [{ id: 'p1', name: 'منتج نمو', parent_id: 100, brand_id: 'b1' }],
  initiatives: [{ id: 'i1', name: 'محذوف', parent_id: 100, deleted_at: '2026-01-01' }],
  projects: [], formations: [{ id: 'f1', name: 'تشكيل', concept_id: 100 }]
};

test('parseAdminQuery: البادئات والكلمة', () => {
  assert.deepEqual(parseAdminQuery('إدارة محفظة: نمو'), { kind: 'portfolio', text: 'نمو' });
  assert.deepEqual(parseAdminQuery(' عمل:منتج'), { kind: 'work', text: 'منتج' });
  assert.deepEqual(parseAdminQuery('إدارة نمو'), { kind: null, text: 'نمو' });
  assert.deepEqual(parseAdminQuery('مجهول: س'), { kind: null, text: 'مجهول: س' });
});

test('buildAdminIndex: المسار والأبناء ويستبعد المحذوف', () => {
  const ix = buildAdminIndex(state);
  const pf = ix.find(e => e.kind === 'portfolio' && e.id === 10);
  assert.deepEqual(pf.path, ['مجلس أ']); assert.equal(pf.children, 1);
  const w = ix.find(e => e.kind === 'work');
  assert.equal(w._tb, 'products'); assert.equal(w.council, '1');
  assert.deepEqual(w.path, ['مجلس أ', 'نمو', 'خط نمو']);
  assert.ok(!ix.some(e => e.id === 'i1'));
  assert.equal(ix.find(e => e.kind === 'brand').children, 1);
  assert.equal(ix.find(e => e.kind === 'formation').council, '1');
  assert.match(childrenText(pf), /خط/);
});

test('rankAdmin: نطاق المجلس وكل المجالس والتجميع', () => {
  const ix = buildAdminIndex(state);
  const g1 = rankAdmin(ix, { text: 'نمو', councilId: 1 });
  assert.deepEqual(g1.map(g => g.heading), ['المحافظ', 'الخطوط', 'البراندات', 'الأعمال']);
  assert.equal(g1[0].items.length, 1);
  const g2 = rankAdmin(ix, { text: 'نمو', councilId: 1, allCouncils: true });
  assert.equal(g2[0].items.length, 2);
  assert.equal(g2[0].items[0].name, 'نمو');
  const g3 = rankAdmin(ix, { text: '', kind: 'council', councilId: 1, allCouncils: true });
  assert.deepEqual(g3.map(g => g.kind), ['council']); assert.equal(g3[0].items.length, 2);
});
