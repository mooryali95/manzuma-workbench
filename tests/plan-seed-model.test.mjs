import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEED_2027 } from '../js/plan-2027-seed.js';
import { PLAN_2027 } from '../js/plan-2027-data.js';
import { seedPreview, seedSummary, seedOps, seedUndoOps, seedBatches } from '../js/plan-seed-model.js';

const names = PLAN_2027.lanes.filter(l => l.kind === 'product').flatMap(l => l.rows.map(r => r.name));
const base = () => ({
  portfolios: [{ id: 'pf_g', key: 'growth', name_ar: 'محفظة النمو', council_id: 'c1' }],
  concepts: [{ id: 'cn', name: 'خط', portfolio_id: 'pf_g', is_active: true }],
  products: names.map((name, i) => ({ id: 'p' + i, name, parent_id: 'cn', is_active: true, plan_lane: 'growth' })),
  initiatives: [], projects: [], project_phases: [], annual_plans: [], annual_targets: [], annual_links: []
});
let k = 0; const makeId = (p) => `${p}_${++k}`;
function apply(full, ops) {
  for (const o of ops) {
    if (o.op === 'create') full[o.table].push({ ...o.record });
    else if (o.op === 'update') Object.assign(full[o.table].find(r => r.id === o.id), o.patch);
    else if (['products', 'initiatives', 'projects'].includes(o.table)) full[o.table].find(r => r.id === o.id).deleted_at = 'x';
    else full[o.table] = full[o.table].filter(r => r.id !== o.id);
  }
}

test('رموز الزرع تطابق صفوف منتجات الجدول الزمني كلها', () => {
  assert.deepEqual(SEED_2027.codes.map(c => c[1]).sort(), [...names].sort());
});

test('المعاينة والزرع: 11 رمزاً و5 دول و7 مستهدفات على خطة الكيان، ثم لا شيء في المرة الثانية', () => {
  const full = base();
  const opt = { orgOfCouncil: (id) => (id === 'c1' ? { id: 'org1', name_ar: 'منظومة' } : null) };
  const pv = seedPreview(SEED_2027, full, opt);
  assert.deepEqual(seedSummary(pv), { codes: 11, projects: 5, targets: 7, plan: 1, unmatched: 0, total: 23 });
  assert.deepEqual(pv.plan.ref, { org_id: 'org1' });
  const ops = seedOps(SEED_2027, pv, { batch: 'seed_a', makeId });
  apply(full, ops);
  const host = full.products.find(p => p.ref_code === 'P9');
  assert.equal(full.projects.length, 5);
  assert.ok(full.projects.every(p => p.parent_item_id === host.id && p.plan_state === 'proposed' && /^D[1-5]$/.test(p.ref_code)));
  assert.equal(full.project_phases.filter(p => p.is_milestone).length, 5);
  assert.equal(full.annual_plans[0].purpose, SEED_2027.purpose);
  const t = full.annual_targets;
  assert.deepEqual(t.filter(x => x.goal == null).map(x => x.state), ['tbd', 'tbd', 'tbd']);
  assert.deepEqual(t.filter(x => x.state === 'approved').map(x => [x.title, x.goal, x.item_id]), [['التوسع', 5, host.id]]);
  assert.equal(seedSummary(seedPreview(SEED_2027, full, opt)).total, 0);
  assert.deepEqual(seedBatches(full), [{ batch: 'seed_a', codes: 11, projects: 5, targets: 7 }]);
});

test('لا يكتب فوق رمز قائم ولا مستهدف بالعنوان نفسه، وبلا كيان تُنشأ خطة المجموعة', () => {
  const full = base();
  full.products[3].ref_code = 'X1';
  full.annual_plans.push({ id: 'ap0', year: 2027, purpose: 'هدف قائم' });
  full.annual_targets.push({ id: 't0', year: 2027, plan_id: 'ap0', title: 'التوسع', unit: 'دولة', goal: 3 });
  const pv = seedPreview(SEED_2027, full);
  const s = seedSummary(pv);
  assert.deepEqual([s.codes, s.targets, s.plan, s.unmatched], [10, 6, 0, 1]);
  const ops = seedOps(SEED_2027, pv, { batch: 'seed_b', makeId });
  assert.ok(!ops.some(o => o.table === 'annual_plans'));
  assert.ok(ops.filter(o => o.table === 'annual_targets').every(o => o.record.plan_id === 'ap0'));
  assert.ok(!ops.some(o => o.id === full.products[3].id));
});

test('بلا بطاقة الأيتام لا تُنشأ مشاريع الدول', () => {
  const full = base();
  full.products = full.products.filter(p => !p.name.startsWith('الأيتام'));
  const pv = seedPreview(SEED_2027, full);
  assert.ok(pv.projects.every(p => p.status === 'unmatched'));
  assert.equal(seedOps(SEED_2027, pv, { batch: 'seed_c', makeId }).filter(o => o.table === 'projects').length, 0);
});

test('التراجع يعيد الحال، ويبقي المستهدف المرتبط بخطة أخرى', () => {
  const full = base();
  apply(full, seedOps(SEED_2027, seedPreview(SEED_2027, full), { batch: 'seed_d', makeId }));
  const kept = full.annual_targets[0];
  full.annual_links.push({ id: 'l1', plan_id: 'other', target_id: kept.id, enabled: true });
  apply(full, seedUndoOps(full, 'seed_d'));
  assert.ok(full.products.every(p => !p.ref_code && !p.ref_code_batch));
  assert.ok(full.projects.every(p => p.deleted_at));
  assert.equal(full.project_phases.length, 0);
  assert.deepEqual(full.annual_targets.map(t => t.id), [kept.id]);
  assert.equal(full.annual_plans.length, 1);   /* الخطة تبقى ما بقي فيها مستهدف */
  assert.deepEqual(seedUndoOps(full, ''), []);
});
