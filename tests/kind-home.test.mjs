/* S1: resolveKind (الأنواع بأسمائها البديلة) وresolveHome (موطن العمل بكل الأشكال) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveKind, kindList, kindLabel, canonicalKind } from '../js/kind-model.js';
import { resolveHome } from '../js/hierarchy-model.js';
import { buildHierarchy, pathOf } from '../js/tasks-model.js';
import { itemPortfolio, itemCouncil } from '../js/links-model.js';

test('resolveKind: الأسماء البديلة للمحفظة', () => {
  for (const [v, k] of [['foundation', 'founding'], ['founding', 'founding'], ['تأسيس', 'founding'], ['growth', 'growth'], ['نمو', 'growth'], ['vision', 'vision'], ['رؤية', 'vision']])
    assert.equal(resolveKind('portfolio', { kind: v }), k, v);
  assert.equal(resolveKind('portfolio', { key: 'foundation' }), 'founding', 'المفتاح');
  assert.equal(resolveKind('portfolio', { name_ar: 'محفظة النمو' }), 'growth', 'الاسم');
  assert.equal(resolveKind('portfolio', { name_ar: 'محفظة' }, { council: { kind: 'trustees' } }), 'vision', 'قرين المجلس');
  assert.equal(resolveKind('portfolio', { kind: 'k_custom' }, { kinds: [{ id: 'k_custom', label_ar: 'خاص' }] }), 'k_custom', 'المخصص');
});

test('resolveKind: الأسماء البديلة للمجلس', () => {
  for (const [v, k] of [['executive', 'exec'], ['exec', 'exec'], ['تنفيذي', 'exec'], ['board', 'trustees'], ['أمناء', 'trustees'], ['تأسيسي', 'founding']])
    assert.equal(resolveKind('council', { kind: v }), k, v);
  assert.equal(resolveKind('council', { name_ar: 'المجلس التنفيذي لمنظومة' }), 'exec');
  assert.equal(canonicalKind('council', 'x'), null);
});

test('kindList: الترتيب تأسيس ← نمو ← رؤية، والمجالس تأسيسي ← تنفيذي ← أمناء ← المخصص', () => {
  const pk = [{ id: 'growth', label_ar: 'نمو', sort_order: 1 }, { id: 'founding', label_ar: 'تأسيس', sort_order: 2 }, { id: 'vision', label_ar: 'رؤية', sort_order: 3 }];
  assert.deepEqual(kindList('portfolio', pk).map(k => k.id), ['founding', 'growth', 'vision']);
  assert.deepEqual(kindList('portfolio', []).map(k => k.label_ar), ['تأسيس', 'نمو', 'رؤية'], 'بلا جدول');
  const ck = [{ id: 'zz', label_ar: 'لجنة', sort_order: 0 }, { id: 'exec', label_ar: 'تنفيذي', sort_order: 1 }];
  assert.deepEqual(kindList('council', ck).map(k => k.id), ['founding', 'exec', 'trustees', 'zz']);
  assert.equal(kindLabel('portfolio', resolveKind('portfolio', { kind: 'foundation' })), 'تأسيس');
});

const data = () => ({
  councils: [{ id: 'c1', name_ar: 'المجلس التنفيذي لمنظومة' }],
  portfolios: [{ id: 'pf1', council_id: 'c1', name_ar: 'محفظة التأسيس' }, { id: 'pf2', council_id: 'c1', name_ar: 'محفظة النمو' }],
  concepts: [{ id: 'cn1', name: 'بناء الأهلية', portfolio_id: 'pf1', council_id: 'c1' }],
  products: [{ id: 'p1', name: 'الأيتام', parent_id: 'cn1' }],
  initiatives: [{ id: 'i1', name: 'مبادرة', parent_id: 'cn1', parent_item_id: 'p1' }],
  projects: [
    { id: 'j_legacy', name: 'أيتام ألبانيا', parent_id: 'p1' },                  /* القديم: parent_id → منتج */
    { id: 'j_item', name: 'بالمنتج', parent_item_id: 'p1' },                     /* parent_item_id وحده */
    { id: 'j_pf', name: 'مباشر', portfolio_id: 'pf2' },                          /* portfolio_id مباشر */
    { id: 'j_c', name: 'مجلس', council_id: 'c1' },                               /* council_id مباشر */
    { id: 'j_sub', name: 'فرعي', parent_item_id: 'i1' },                         /* تحت عمل */
    { id: 'j_ov', name: 'تجاوز', parent_id: 'cn1', portfolio_override_id: 'pf2' }
  ]
});

test('resolveHome: كل الأشكال', () => {
  const f = data();
  const H = (id) => resolveHome(f.projects.find(r => r.id === id), f);
  assert.deepEqual(H('j_legacy'), { conceptId: 'cn1', productId: 'p1', directProductId: 'p1', portfolioId: 'pf1', councilId: 'c1' });
  assert.deepEqual(H('j_item'), { conceptId: 'cn1', productId: 'p1', directProductId: 'p1', portfolioId: 'pf1', councilId: 'c1' });
  assert.deepEqual(H('j_pf'), { conceptId: null, productId: null, directProductId: null, portfolioId: 'pf2', councilId: 'c1' });
  assert.deepEqual(H('j_c'), { conceptId: null, productId: null, directProductId: null, portfolioId: null, councilId: 'c1' });
  assert.deepEqual(H('j_sub'), { conceptId: 'cn1', productId: 'p1', directProductId: null, portfolioId: 'pf1', councilId: 'c1' });
  assert.equal(H('j_ov').portfolioId, 'pf2');
  assert.deepEqual(resolveHome(f.initiatives[0], f), { conceptId: 'cn1', productId: 'p1', directProductId: 'p1', portfolioId: 'pf1', councilId: 'c1' });
  assert.deepEqual(resolveHome(null, f), { conceptId: null, productId: null, directProductId: null, portfolioId: null, councilId: null });
});

test('الهيكل والروابط يتفقان مع resolveHome للشكل القديم', () => {
  const f = data();
  const tree = buildHierarchy(f);
  const p = pathOf(tree.nodes, 'item:j_legacy').map(n => n.key);
  assert.ok(p.includes('item:p1') && p.includes('portfolio:pf1') && p.includes('council:c1'), p.join(' › '));
  const flat = buildHierarchy(f, [], { flat: true });
  assert.equal(flat.nodes.get('item:j_legacy').parentKey, 'portfolio:pf1');
  assert.equal(flat.nodes.get('item:j_pf').parentKey, 'portfolio:pf2');
  assert.equal(flat.nodes.get('item:j_legacy').lineId, 'cn1');
  assert.equal(itemPortfolio(f, f.projects[0]), 'pf1');
  assert.equal(itemCouncil(f, f.projects[3]), 'c1');
});

/* ─── المراجعة: F1–F6 ─── */
import { rowsModel } from '../js/board-model.js';
import { portfolioContents } from '../js/portfolio-model.js';
import { conceptContext, structureRows } from '../js/item-model.js';
import { buildRoadmap } from '../js/roadmap-model.js';

test('F2: محفظة المفهوم قبل portfolio_id المباشر، والشجرة توافق', () => {
  const f = data();
  f.projects.push({ id: 'j_both', name: 'كلاهما', parent_id: 'cn1', portfolio_id: 'pf2' });
  const r = f.projects.at(-1);
  assert.equal(resolveHome(r, f).portfolioId, 'pf1');
  assert.equal(buildHierarchy(f, [], { flat: true }).nodes.get('item:j_both').parentKey, 'portfolio:pf1');
});

test('F3: تجاوز المنتج الأب يغلب محفظة المفهوم لأبنائه', () => {
  const f = data();
  f.products[0].portfolio_override_id = 'pf2';
  assert.equal(resolveHome(f.projects[0], f).portfolioId, 'pf2');   /* الشكل القديم */
  assert.equal(resolveHome(f.initiatives[0], f).portfolioId, 'pf2');
  assert.equal(buildHierarchy(f, [], { flat: true }).nodes.get('item:i1').parentKey, 'portfolio:pf2');
  f.initiatives[0].portfolio_override_id = 'pf1';
  assert.equal(resolveHome(f.initiatives[0], f).portfolioId, 'pf1', 'تجاوز العمل أولاً');
});

test('F4: المتداخل تحت عمل ليس ابناً مباشراً للمنتج', () => {
  const f = data();
  const sub = resolveHome(f.projects.find(r => r.id === 'j_sub'), f);
  assert.equal(sub.productId, 'p1'); assert.equal(sub.directProductId, null);
  const prow = structureRows(f, { kind: 'product' }).find(r => r.id === 'p1');
  assert.equal(prow.children, 3, 'i1 وj_legacy وj_item دون j_sub');
  const cc = conceptContext(f, 'cn1');
  assert.equal(cc.products[0]._works.map(w => w.id).includes('j_sub'), false);
  const rm = buildRoadmap({ ...f, project_phases: [] });
  const prod = rm.tree[0].children.find(n => n.level === 'product');
  assert.ok(!prod.children.some(n => n.id === 'j_sub'));
});

test('F5: portfolioContents لا يتسلّق عبر الأعمال', () => {
  const f = data();
  const c = portfolioContents(f, 'pf1');
  assert.ok(c.projects.some(r => r.id === 'j_legacy'), 'parent_id → منتج يُعدّ');
  assert.ok(!c.projects.some(r => r.id === 'j_sub'), 'الفرعي تحت عمل لا يُعدّ');
});

test('F6: المحذوف والمعطّل والمؤرشف لا يعطي موطناً', () => {
  const f = data();
  f.concepts[0].deleted_at = '2026-01-01';
  assert.equal(resolveHome(f.projects[0], f).conceptId, null);
  const g = data(); g.products[0].is_active = false;
  assert.equal(resolveHome(g.projects[0], g).productId, null);
  const k = data(); k.portfolios[1].status = 'archived';
  assert.equal(resolveHome(k.projects.find(r => r.id === 'j_pf'), k).portfolioId, null);
});

test('المحفظة المحجوبة لا تُحسب ضمن المحفظة القديمة ولا بلا محفظة', () => {
  const f = data();
  f.projects.push({ id: 'j_ghost', name: 'شبح', parent_id: 'cn1', portfolio_override_id: 'pf_gone' });
  const H = buildHierarchy(f);
  const store = { full: f, state: f, hierarchy: H, councils: f.councils, brands: [], planOf: () => null, life: null };
  /* لا تنقل الأعمال المخفية إلى جهة قديمة. */
  f.projects.push({ id: 'j_hid', name: 'إلى مخفية', parent_id: 'cn1', portfolio_override_id: 'pf2' });
  const H3 = buildHierarchy(f); H3.list.find(n => n.key === 'portfolio:pf2').hidden = true;
  store.hierarchy = H3;
  const F = { c: [], pf: [], b: [], e: [], k: [], s: [], q: '' };
  const m = rowsModel(store, F, { today: '2026-12-01' });
  const syn = m.rows.filter(r => r.synthetic).flatMap(r => r.works.map(w => w.id));
  assert.ok(!syn.includes('j_hid'), 'j_hid ليس في «بلا محفظة»: ' + syn);
  assert.ok(!m.rows.some(r => r.works.some(w => w.id === 'j_hid')), 'لا يعاد إسناد العمل عند حجب محفظته');
  assert.ok(m.rows.find(r => String(r.id) === 'pf1').works.some(w => w.id === 'j_ghost'), 'المفتاح القديم غير الموجود يحافظ على المسار المتاح');
});
