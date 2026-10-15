/* المتجر (v6.41): الأرشفة تُخفي ما تحت المفهوم أينما أُسند، والبراند لمنتجه وحده — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, DEFAULT_COUNCIL } from '../js/store.js';

const memAdapter = () => ({
  async create(_t, r) { return { ...r }; },
  async update(_t, id, patch) { return { id, ...patch }; },
  async remove() {}
});

test('المفهوم المؤرشف يُخفي منتجه حتى إن أُسند إلى محفظة أخرى بالتجاوز', () => {
  const s = new Store(memAdapter());
  s.full = {
    portfolios: [{ id: 'pf1' }, { id: 'pf2' }],
    concepts: [{ id: 'k', portfolio_id: 'pf1', archived_at: '2026-10-01' }, { id: 'c', portfolio_id: 'pf1' }],
    products: [{ id: 'p', parent_id: 'k', portfolio_override_id: 'pf2' }, { id: 'q', parent_id: 'c' }],
    initiatives: [], projects: []
  };
  const st = s.scopeFor(DEFAULT_COUNCIL);
  assert.deepEqual(st.concepts.map(c => c.id), ['c']);
  assert.deepEqual(st.products.map(p => p.id), ['q']);
  assert.deepEqual(s.archivedConcepts().map(c => c.id), ['k']);
});

test('اختيار منتج برانداً لا يلتقط براند منتج آخر بالاسم نفسه، ولا يعيد تفعيل براند ليس له', async () => {
  const s = new Store(memAdapter());
  s.full = {
    brands: [{ id: 'bx', name: 'س', is_active: true }, { id: 'by', name: 'ص', is_active: false }],
    products: [{ id: 'q', name: 'س', brand_id: 'bx', created_at: '2026-01-01' },
               { id: 'p', name: 'س', created_at: '2026-02-01' },
               { id: 'o', name: 'ص', brand_id: 'by', created_at: '2026-01-01' },
               { id: 't', name: 'ت', brand_id: 'by', created_at: '2026-03-01' }],
    initiatives: [], projects: []
  };
  s._project = () => {};
  const b1 = await s.setProductBrand(s.full.products[1], true);
  assert.notEqual(b1.id, 'bx', 'P يأخذ براندَه');
  assert.equal(s.productBrand(s.full.products.find(x => x.id === 'p'))?.id, b1.id);
  assert.equal(s.productBrand(s.full.products[0])?.id, 'bx', 'وQ يبقى أصل براندِه');
  const b2 = await s.setProductBrand(s.full.products.find(x => x.id === 't'), true);
  assert.notEqual(b2.id, 'by', 'T موسوم ببراند O المخفي: لا يُعاد تفعيله باسم T');
  assert.equal(s.full.brands.find(x => x.id === 'by').is_active, false);
});
