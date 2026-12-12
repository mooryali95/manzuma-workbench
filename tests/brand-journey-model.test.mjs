/* U5 «البراند تحت الكيان ورحلته»: نموذج نقي */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { linkableCouncils, DEFAULT_RELATION_KINDS, relationKinds, brandRelations, freeOrgs, relationProblem, stagesOf, brandHome, journeyOf,
  foundsIn, brandCouncils, movePreview, orgBrandGroups, portfolioOptions, councilBrand, brandWorks, PRIMARY } from '../js/brand-journey-model.js';

const full = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة' }, { id: 'o2', name_ar: 'رواد' }, { id: 'o3', name_ar: 'سكينة' }],
  councils: [{ id: 'c1', name_ar: 'مجلس أ', org_id: 'o1', brand_id: 'b1', seat_count: 2 }, { id: 'c2', name_ar: 'مجلس ب', org_id: 'o2' }],
  portfolios: [{ id: 'p1', name_ar: 'محفظة التأسيس', council_id: 'c1' }, { id: 'p2', name_ar: 'محفظة النمو', council_id: 'c2' }],
  concepts: [{ id: 'k1', name: 'مفهوم', portfolio_id: 'p1' }],
  products: [{ id: 'w1', name: 'منتج الأصل', parent_id: 'k1', brand_id: 'b1' }],
  initiatives: [{ id: 'w2', name: 'مبادرة', parent_id: 'k1', brand_id: 'b1' }, { id: 'w3', name: 'خارج', parent_id: 'k1', brand_id: 'b1', portfolio_override_id: 'p2' }],
  projects: [],
  brands: [{ id: 'b1', name: 'بناء', org_id: 'o1' }, { id: 'b2', name: 'ثانٍ', org_id: 'o2' }],
  brand_orgs: [{ id: 'r1', brand_id: 'b1', org_id: 'o2', relation_kind: 'powered_by' }, { id: 'r0', brand_id: 'b1', org_id: 'o3', relation_kind: 'partner', deleted_at: 'x' }],
  brand_stages: [],
  item_links: [{ id: 'l1', item_id: 'w2', target_kind: 'portfolio', target_id: 'p2', role: 'founds' }, { id: 'l2', item_id: 'w2', target_kind: 'council', target_id: 'c2', role: 'serves' }],
  council_seats: [{ id: 's1', council_id: 'c1', seat_no: 1, individual_id: 'i1', status: 'confirmed' }],
  individuals: [{ id: 'i1', name_ar: 'سارة' }],
  council_reqs: [{ id: 'q1', council_id: 'c1', title: 'الميثاق', status: 'done' }, { id: 'q2', council_id: 'c1', title: 'الخطة', status: 'pending' }]
});

test('أنواع العلاقة الأربعة تطابق بذرة الترحيل', () => {
  assert.deepEqual(relationKinds({}).map(k => k.id), ['subsidiary', 'powered_by', 'partner', 'joint']);
  assert.deepEqual(relationKinds({ brand_relation_kinds: [] }), [], 'جدول فارغ ← لا أنواع افتراضية');
  const sql = readFileSync(new URL('../supabase/migrations/v6_103_brand_journey.sql', import.meta.url), 'utf8');
  for (const k of DEFAULT_RELATION_KINDS) assert.match(sql, new RegExp(`'${k.id}',\\s*'${k.label_ar}'`));
});

test('العلاقات: الأساس أولاً، والمحذوف لا يظهر، والمتاح والمشكلة', () => {
  const F = full(); const b = F.brands[0];
  const R = brandRelations(F, b);
  assert.deepEqual(R.map(r => [r.orgId, r.kind]), [['o1', PRIMARY], ['o2', 'powered_by']]);
  assert.equal(R[1].kindLabel, 'Powered by');
  assert.deepEqual(freeOrgs(F, b).map(o => o.id), ['o3']);
  assert.equal(relationProblem(F, b, 'o2', 'partner'), 'الكيان مرتبط بالبراند أصلاً');
  assert.equal(relationProblem(F, b, 'o3', 'nope'), 'اختر نوع العلاقة');
  assert.equal(relationProblem(F, b, 'o3', 'joint'), null);
});

test('الموطن والرحلة: من المنتج الأصل ثم من المراحل وbrand.portfolio_id', () => {
  const F = full(); const b = F.brands[0];
  assert.equal(brandHome(F, b, 'w1'), 'p1');
  let J = journeyOf(F, b, 'w1');
  assert.equal(J.stages.length, 0);
  assert.equal(J.born.portfolioName, 'محفظة التأسيس');
  assert.equal(J.now.label, 'محفظة التأسيس · مجلس أ · منظومة');
  F.brand_stages = [{ id: 'st2', brand_id: 'b1', portfolio_id: 'p2', started_on: '2026-12-01', reason: 'نضج' }, { id: 'st1', brand_id: 'b1', portfolio_id: 'p1', started_on: '2026-01-01', reason: 'نشأ' }];
  assert.deepEqual(stagesOf(F, 'b1').map(s => s.id), ['st1', 'st2']);
  J = journeyOf({ ...F, brands: [b] }, b, 'w1');
  assert.equal(J.born.portfolioId, 'p1');
  assert.equal(J.now.portfolioId, 'p2');
  assert.ok(J.stages[0].born && J.stages[1].current);
  assert.equal(brandHome(F, { ...b, portfolio_id: 'p1' }, 'w1'), 'p1', 'brand.portfolio_id يغلب');
});

test('يُؤسَّس في: روابط «يؤسس لـ» من أعمال البراند وحدها', () => {
  const f = foundsIn(full(), 'b1');
  assert.deepEqual(f.map(x => [x.kind, x.id, x.name]), [['portfolio', 'p2', 'محفظة النمو']]);
  assert.deepEqual(f[0].from, ['مبادرة']);
});

test('مجالس البراند بالمقاعد والمتطلبات', () => {
  const cs = brandCouncils(full(), 'b1', '2026-12-12');
  assert.equal(cs.length, 1);
  assert.equal(cs[0].line, 'المقاعد 1/2 · المتطلبات 1/2');
  assert.deepEqual(councilBrand(full(), full().councils[0]), { id: 'b1', name: 'بناء' });
  assert.equal(councilBrand(full(), full().councils[1]), null);
  const F = full(); F.councils[1].brand_id = 'b2';
  assert.deepEqual(linkableCouncils(F, 'b1').map(c => [c.id, c.linkedTo]), [['c2', 'ثانٍ']]);
});

test('معاينة النقل: المرشحون أعمال الموطن الحالي فقط', () => {
  const F = full(); const b = F.brands[0];
  const P = movePreview(F, b, 'p2', 'w1');
  assert.equal(P.problem, null);
  assert.deepEqual(P.candidates.map(w => w.id).sort(), ['w1', 'w2']);
  assert.deepEqual(P.stay.map(w => w.id), ['w3']);
  assert.equal(movePreview(F, b, 'p1', 'w1').problem, 'هذا موطنه الحالي');
  assert.equal(movePreview(F, b, 'zz', 'w1').problem, 'اختر المحفظة');
  assert.equal(brandWorks(F, 'b1').length, 3);
  const noHome = { ...F, products: F.products.map(p => ({ ...p, brand_id: null })) };
  assert.deepEqual(movePreview(noHome, b, 'p2', null).candidates, [], 'بلا موطن حالي ← لا مرشحين');
});

test('بيت الكيان: البراندات بنوع العلاقة، والخيارات مجمّعة', () => {
  const g = orgBrandGroups(full(), 'o2');
  assert.deepEqual(g.map(x => [x.id, x.brands.map(b => b.id)]), [[PRIMARY, ['b2']], ['powered_by', ['b1']]]);
  assert.deepEqual(orgBrandGroups(full(), 'o3'), []);
  assert.deepEqual(portfolioOptions(full()).map(o => o.label), ['رواد › مجلس ب › محفظة النمو', 'منظومة › مجلس أ › محفظة التأسيس']);
});

test('بلا مبالغ', () => {
  const src = readFileSync(new URL('../js/brand-journey-model.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /amount|budget|ر\.س/);
});
