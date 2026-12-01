import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHierarchy, pathOf, chain, brandOf } from '../js/tasks-model.js';
import { portfolioContents, deletionPlan, flatWorkPlan, defaultLineOf } from '../js/portfolio-model.js';
import { migrateFlat } from '../js/data/local-adapter.js';

const full = () => ({
  councils: [{ id: 'council_manzuma', name_ar: 'منظومة' }],
  portfolios: [{ id: 'pf1', name_ar: 'أ', council_id: 'council_manzuma' }, { id: 'pf2', name_ar: 'ب', council_id: 'council_manzuma' }],
  concepts: [{ id: 'c1', name: 'بناء الأهلية', portfolio_id: 'pf1' }],
  brands: [{ id: 'b1', name: 'براند' }],
  products: [{ id: 'p1', name: 'منتج', parent_id: 'c1', entity_type: 'منتج', brand_id: 'b1' }],
  initiatives: [{ id: 'i1', name: 'مبادرة', parent_id: 'c1', parent_item_id: 'p1', entity_type: 'مبادرة' },
                { id: 'i2', name: 'أخرى', parent_id: 'c1', entity_type: 'مبادرة', portfolio_override_id: 'pf2' }],
  projects: [{ id: 'j1', name: 'مشروع', parent_item_id: 'i1', entity_type: 'مشروع' }]
});

test('buildHierarchy: الوضع العادي كما كان مع الخط', () => {
  const H = buildHierarchy(full());
  assert.equal(H.nodes.get('item:i1').parentKey, 'item:p1');
  assert.equal(H.nodes.get('item:p1').parentKey, 'concept:c1');
  assert.ok(!H.nodes.get('concept:c1').hidden);
  assert.equal(H.nodes.get('item:j1').lineId, 'c1');
  assert.equal(H.nodes.get('item:j1').lineName, 'بناء الأهلية');
  assert.equal(H.nodes.get('item:i1').inheritedBrandId, 'b1');
  assert.equal(brandOf(H.nodes.get('item:i1')), 'b1');
});

test('buildHierarchy flat: المحفظة أباً، والمفهوم والمنتج مخفيان', () => {
  const H = buildHierarchy(full(), [], { flat: true });
  assert.equal(H.nodes.get('item:i1').parentKey, 'portfolio:pf1');
  assert.equal(H.nodes.get('item:i2').parentKey, 'portfolio:pf2');
  assert.equal(H.nodes.get('item:j1').parentKey, 'item:i1');
  assert.ok(H.nodes.get('concept:c1').hidden && H.nodes.get('item:p1').hidden);
  assert.ok(H.nodes.has('item:p1'));   /* باقٍ للمطابقة */
  assert.equal(H.nodes.get('item:i2').lineId, 'c1');
  assert.deepEqual(pathOf(H.nodes, 'item:p1').map(n => n.key), ['council:council_manzuma', 'portfolio:pf1', 'item:p1']);
  assert.ok(chain(H.nodes, 'item:p1').some(n => n.key === 'concept:c1'));
  const under = H.list.filter(n => n.parentKey === 'portfolio:pf1');
  assert.equal(under.filter(n => n.key === 'item:i1').length, 1);
});

test('portfolioContents: لا عدّ مزدوج للمُسند بالتجاوز', () => {
  const s = full();
  s.initiatives[0].portfolio_override_id = 'pf1';   /* مُثبَّت صراحة أو أُنشئ في وضع التسطيح */
  /* بلا تسطيح: i1 المُسند إلى محفظة مفهومه يُعدّ مرة واحدة، وi2 كما كان (تحت مفهومه) */
  assert.deepEqual(portfolioContents(s, 'pf1').initiatives.map(i => i.id), ['i1', 'i2']);
  assert.equal(portfolioContents(s, 'pf1').overrides.length, 0);
  const c1 = portfolioContents(s, 'pf1', { flat: true });
  assert.deepEqual(c1.initiatives.map(i => i.id), ['i1']);
  assert.equal(c1.overrides.length, 0);
  assert.equal(c1.total, 1 + 1 + 1);   /* مفهوم + منتج + مبادرة */
  const c2 = portfolioContents(s, 'pf2');
  assert.deepEqual(c2.overrides.map(i => i.id), ['i2']);
  assert.equal(c2.total, 1);
  assert.deepEqual(c1.pinned.map(i => i.id), ['i1']);
  const plan = deletionPlan(s, 'pf1', 'pf2');
  assert.ok(plan.some(p => p.id === 'i1' && p.patch.portfolio_override_id === 'pf2'));
  assert.ok(plan.some(p => p.id === 'c1' && p.patch.portfolio_id === 'pf2'));
});

test('flatWorkPlan: الخط الافتراضي يُنشأ مرة ثم يُعاد استعماله', () => {
  const s = full();
  const a = flatWorkPlan(s, { portfolioId: 'pf2', councilId: 'council_manzuma' }, () => 'cnX');
  assert.equal(a.createLine.is_default_line, true);
  assert.equal(a.createLine.name, 'عام');
  assert.deepEqual(a.patch, { parent_id: 'cnX', portfolio_override_id: 'pf2', parent_item_id: null });
  s.concepts.push(a.createLine);
  assert.equal(defaultLineOf(s, 'pf2').id, 'cnX');
  const b = flatWorkPlan(s, { portfolioId: 'pf2', brandId: 'b1' });
  assert.equal(b.createLine, null);
  assert.equal(b.patch.parent_id, 'cnX');
  assert.equal(b.patch.brand_id, 'b1');
  const c = flatWorkPlan(s, { portfolioId: 'pf2', lineId: 'c1' });
  assert.equal(c.patch.parent_id, 'cnX');   /* v6.56: c1 من محفظة أخرى ← الخط الافتراضي */
  assert.equal(c.lineMismatch, true);
  assert.equal(c.patch.portfolio_override_id, 'pf2');
  assert.throws(() => flatWorkPlan(s, {}));
});

test('portfolioContents: بلا تجاوز السلوك السابق تماماً، والمتجاوز إلى غيرها يُستبعد في التسطيح فقط', () => {
  const s = full();
  const a = portfolioContents(s, 'pf1');
  assert.deepEqual(a.initiatives.map(i => i.id), ['i1', 'i2']);   /* كما قبل v6.56 */
  assert.equal(a.pinned.length, 0);
  assert.equal(a.total, 1 + 1 + 2);
  const f = portfolioContents(s, 'pf1', { flat: true });
  assert.deepEqual(f.initiatives.map(i => i.id), ['i1']);
  assert.deepEqual(portfolioContents(s, 'pf2', { flat: true }).overrides.map(i => i.id), ['i2']);
  /* خطة الحذف بلا تجاوز: المفهوم يُنقل وما تحته يتبعه بلا لمس */
  const plan = deletionPlan(s, 'pf1', 'pf2');
  assert.deepEqual(plan, [{ table: 'concepts', id: 'c1', patch: { portfolio_id: 'pf2' } }]);
});

test('flatWorkPlan: خط من محفظة أخرى يُتجاهل إلى الخط الافتراضي مع تنبيه', () => {
  const s = full();
  const a = flatWorkPlan(s, { portfolioId: 'pf2', lineId: 'c1' }, () => 'cnD');
  assert.equal(a.lineMismatch, true);
  assert.equal(a.createLine.portfolio_id, 'pf2');
  assert.equal(a.patch.parent_id, 'cnD');
  const b = flatWorkPlan(s, { portfolioId: 'pf1', lineId: 'c1' });
  assert.equal(b.lineMismatch, false);
  assert.equal(b.patch.parent_id, 'c1');
});

test('migrateFlat المحلي متكرر بأمان ولا يعبّئ portfolio_override_id', () => {
  const s = full();
  assert.equal(migrateFlat(s), true);
  assert.equal(s.initiatives[0].portfolio_override_id, undefined);
  assert.equal(s.initiatives[1].portfolio_override_id, 'pf2');
  assert.equal(s.initiatives[0].brand_id, 'b1');
  assert.equal(s.settings.flat_portfolio, false);
  assert.equal(migrateFlat(s), false);
});
