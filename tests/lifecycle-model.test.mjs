// lifecycle-model.test.mjs (v6.64) — دورة الحياة: التوريث، والحيّ والمحسوب، ومدة الاحتفاظ، ولا تسرّب للمؤرشف
import test from 'node:test';
import assert from 'node:assert/strict';
import { STATUSES, STATUS_LABEL, ownStatus, effectiveStatus, statusInfo, isLive, isCounted, isPaused,
  RETENTION_BY_TABLE, buildParents, statusPatch, restoredStatus, lifeOf } from '../js/lifecycle-model.js';
import { retentionFor } from '../js/trash-model.js';
import { Store, DEFAULT_COUNCIL } from '../js/store.js';
import { buildHierarchy } from '../js/tasks-model.js';
import { scopeModel } from '../js/scope-model.js';
import { buildOrbit } from '../js/orbit-model.js';
import { buildRoadmap } from '../js/roadmap-model.js';
import { healthOfItem } from '../js/health-model.js';

const F = () => ({
  councils: [{ id: 'c1', name_ar: 'أ', is_active: true }, { id: 'c2', name_ar: 'ب', is_active: true }],
  portfolios: [{ id: 'p1', name_ar: 'رواد', council_id: 'c1' }, { id: 'p2', name_ar: 'نمو', council_id: 'c1' }],
  concepts: [{ id: 'l1', name: 'خط 1', portfolio_id: 'p1' }, { id: 'l2', name: 'خط 2', portfolio_id: 'p2' }, { id: 'l3', name: 'خط مجلس', council_id: 'c2' }],
  products: [{ id: 'pr1', name: 'منتج', parent_id: 'l1' }],
  initiatives: [{ id: 'i1', name: 'مبادرة', parent_id: 'l1' }, { id: 'i2', name: 'متجاوزة', parent_id: 'l2', portfolio_override_id: 'p1' }],
  projects: [{ id: 'j1', name: 'مشروع', parent_id: 'l2' }, { id: 'j2', name: 'مشروع مجلس', parent_id: 'l3' }],
  formations: [{ id: 'f1', name_ar: 'تشكيل', concept_id: 'l1' }, { id: 'f2', name_ar: 'تشكيل مجلس', council_id: 'c2' }],
  brands: [], project_phases: [], formation_members: [], formation_entities: [], decisions: []
});
const by = (f, tb, id) => f[tb].find(r => r.id === id);

test('الحالات وتسمياتها، والسجل القديم archived_at = مؤرشف، والغائب = نشط', () => {
  assert.deepEqual(STATUSES, ['active', 'paused', 'archived']);
  assert.equal(STATUS_LABEL.paused, 'موقوف');
  assert.equal(ownStatus({}), 'active');
  assert.equal(ownStatus({ archived_at: '2026-01-01' }), 'archived');
  assert.equal(ownStatus({ status: 'paused' }), 'paused');
  assert.equal(ownStatus({ status: 'active', archived_at: 'x' }), 'archived', 'المفهوم القديم قبل التعبئة');
});

test('الآباء: العمل ← خطه ومحفظته المتجاوزة؛ الخط ← محفظته أو مجلسه؛ التشكيل ← خطه أو مجلسه', () => {
  const f = F(); const P = buildParents(f);
  assert.deepEqual(P('initiatives', by(f, 'initiatives', 'i2')).map(x => x.row.id), ['l2', 'p1']);
  assert.deepEqual(P('concepts', by(f, 'concepts', 'l3')).map(x => x.row.id), ['c2']);
  assert.deepEqual(P('portfolios', by(f, 'portfolios', 'p1')).map(x => x.row.id), ['c1']);
  assert.deepEqual(P('formations', by(f, 'formations', 'f1')).map(x => x.row.id), ['l1']);
  assert.deepEqual(P('formations', by(f, 'formations', 'f2')).map(x => x.row.id), ['c2']);
});

test('التوريث: المجلس ← المحفظة ← الخط ← العمل، والتشكيل؛ الحالة المخزّنة لا تتغير', () => {
  const f = F();
  by(f, 'councils', 'c1').status = 'archived';
  for (const [tb, id] of [['portfolios', 'p1'], ['concepts', 'l1'], ['products', 'pr1'], ['initiatives', 'i1'], ['formations', 'f1']]) {
    assert.equal(effectiveStatus(f, tb, by(f, tb, id)), 'archived', `${tb}:${id}`);
    assert.equal(ownStatus(by(f, tb, id)), 'active');
  }
  assert.equal(effectiveStatus(f, 'projects', by(f, 'projects', 'j2')), 'active', 'مجلس آخر لا يتأثر');
  const info = statusInfo(f, 'initiatives', by(f, 'initiatives', 'i1'));
  assert.equal(info.inheritedFrom.id, 'c1');
  assert.equal(info.own, 'active');
});

test('الأقوى يغلب: مؤرشف > موقوف > نشط، والمتجاوز يرث من محفظته أيضاً', () => {
  const f = F();
  by(f, 'portfolios', 'p1').status = 'paused';
  assert.equal(effectiveStatus(f, 'initiatives', by(f, 'initiatives', 'i2')), 'paused', 'من المحفظة المتجاوزة');
  by(f, 'concepts', 'l2').status = 'archived';
  assert.equal(effectiveStatus(f, 'initiatives', by(f, 'initiatives', 'i2')), 'archived');
  assert.equal(isPaused(f, 'products', by(f, 'products', 'pr1')), true);
});

test('استعادة الأب تعيد الأبناء بحالاتهم المخزّنة', () => {
  const f = F();
  by(f, 'initiatives', 'i1').status = 'paused';
  by(f, 'portfolios', 'p1').status = 'archived';
  assert.equal(effectiveStatus(f, 'initiatives', by(f, 'initiatives', 'i1')), 'archived');
  by(f, 'portfolios', 'p1').status = 'active';
  assert.equal(effectiveStatus(f, 'initiatives', by(f, 'initiatives', 'i1')), 'paused');
  assert.equal(effectiveStatus(f, 'products', by(f, 'products', 'pr1')), 'active');
});

test('isLive وisCounted', () => {
  const f = F();
  by(f, 'initiatives', 'i1').status = 'paused';
  assert.equal(isLive(f, 'initiatives', by(f, 'initiatives', 'i1')), true);
  assert.equal(isCounted(f, 'initiatives', by(f, 'initiatives', 'i1')), false);
  by(f, 'products', 'pr1').deleted_at = '2026-01-01';
  assert.equal(isLive(f, 'products', by(f, 'products', 'pr1')), false);
  by(f, 'concepts', 'l2').status = 'archived';
  assert.equal(isLive(f, 'projects', by(f, 'projects', 'j1')), false);
  assert.equal(isCounted(f, 'projects', by(f, 'projects', 'j1')), false);
});

test('retentionFor: المحافظ والمجالس 90، والباقي بالإعداد (30 افتراضياً)', () => {
  assert.deepEqual(RETENTION_BY_TABLE, { portfolios: 90, councils: 90, orgs: 90 });   /* v6.71: والكيانات */
  assert.equal(retentionFor('portfolios'), 90);
  assert.equal(retentionFor('councils', 30), 90);
  assert.equal(retentionFor('concepts'), 30);
  assert.equal(retentionFor('products', 90), 90);
  assert.equal(retentionFor('products', 7), 30);
});

test('statusPatch: الأرشفة بدفعة وحالة سابقة، والإيقاف والتنشيط يمسحان الأرشفة', () => {
  const C = { archived_at: null, archived_by: null, archived_batch: null, archived_prev_status: null };
  assert.deepEqual(statusPatch('archived', { at: 'T', by: 'u', batch: 'b' }), { status: 'archived', archived_at: 'T', archived_by: 'u', archived_batch: 'b', archived_prev_status: null });
  assert.equal(statusPatch('archived', { prev: 'paused' }).archived_prev_status, 'paused');
  assert.deepEqual(statusPatch('paused'), { status: 'paused', ...C });
  assert.deepEqual(statusPatch('active'), { status: 'active', ...C });
  assert.equal(restoredStatus({ archived_prev_status: 'paused' }), 'paused');
  assert.equal(restoredStatus({}), 'active');
});

/* ─── لا تسرّب للمؤرشف: يمرّ على كل المحددات ─── */
const mkStore = (full) => {
  const s = new Store({ async update(_t, id, p) { return { id, ...p }; } });
  s.full = { features: { lifecycle: true }, ...full };
  s.councilId = 'c1';
  s._project();
  s.planSignals = new Map();
  s.plans = new Map();
  return s;
};

test('لا يتسرّب المؤرشف إلى أي محدد: scopeFor وكل المحافظ والهيكل والمدار والخطة الشاملة', () => {
  const f = F();
  by(f, 'portfolios', 'p2').status = 'archived';       /* يُخفي l2 وj1 */
  by(f, 'products', 'pr1').status = 'archived';         /* بنفسه */
  by(f, 'councils', 'c2').status = 'archived';          /* يُخفي l3 وj2 وf2 */
  const s = mkStore(f);
  const gone = new Set(['p2', 'l2', 'j1', 'pr1', 'c2', 'l3', 'j2', 'f2']);
  const leak = (rows, where) => { for (const r of rows) assert.ok(!gone.has(String(r.id)), `${where}: ${r.id}`); };

  /* scopeFor لكل مجلس */
  for (const cid of ['c1', 'c2']) {
    const st = s.scopeFor(cid);
    for (const tb of ['portfolios', 'concepts', 'products', 'initiatives', 'projects', 'formations']) leak(st[tb], `scopeFor(${cid}).${tb}`);
  }
  /* المبدّل يعرض المجالس الحية فقط */
  leak(s.councils, 'councils');
  assert.ok(s.allCouncils.some(c => c.id === 'c2'), 'allCouncils للأرشيف');
  /* المتجاوز إلى محفظة حية يبقى حياً */
  assert.ok(s.state.initiatives.some(i => i.id === 'i2') === false, 'i2 خطه مؤرشف تبعاً لمحفظته');
  /* الهيكل */
  const H = s.hierarchy;
  leak(H.list.filter(n => n.level !== 'cmo'), 'hierarchy');
  /* كل المحافظ (scope-model) */
  const m = scopeModel(s, { query: '' });
  leak(m.councils.flatMap(c => c.portfolios), 'scopeModel.portfolios');
  assert.equal(m.allPortfolios.count, 1);
  /* المدار */
  const o = buildOrbit(s, { type: 'all' });
  leak(o.items, 'orbit');
  /* الخطة الشاملة */
  const r = buildRoadmap(s.state, {});
  leak(r.tree.flatMap(c => [c, ...(c.children || [])]).map(x => ({ id: String(x.id || '').replace(/^.:/, '') })), 'roadmap');
  /* التضمين الصريح «يشمل المؤرشف» يعيدها معلّمة */
  s.includeArchived = true;
  const all = s.hierarchy.list.filter(n => n.archived).map(n => String(n.id));
  assert.ok(all.includes('p2') && all.includes('j1'));
  s.includeArchived = false;
});

test('الموقوف خارج عدّاد التأخر: الصحة «paused» وعدد «موقوفة» في كل المحافظ', () => {
  const f = F();
  by(f, 'portfolios', 'p2').status = 'paused';
  const s = mkStore(f);
  assert.equal(healthOfItem(s, by(f, 'projects', 'j1')), 'paused');
  assert.notEqual(healthOfItem(s, by(f, 'products', 'pr1')), 'paused');
  const m = scopeModel(s, { query: '' });
  assert.equal(m.allPortfolios.paused, 1);
  assert.equal(m.allPortfolios.count, 2);
  assert.equal(lifeOf(s.full).isCounted('projects', by(f, 'projects', 'j1')), false);
});

test('v6.71: أرشفة الكيان تُخفي مجالسه وبراندته ومحافظها، والاستعادة تعيدها', async () => {
  const { lifeOf, RETENTION_BY_TABLE } = await import('../js/lifecycle-model.js');
  const full = { orgs: [{ id: 'o1', status: 'archived' }, { id: 'o2' }],
    councils: [{ id: 'c1', org_id: 'o1' }, { id: 'c2', org_id: 'o2' }],
    portfolios: [{ id: 'p1', council_id: 'c1' }], brands: [{ id: 'b1', org_id: 'o1' }] };
  const L = lifeOf(full);
  assert.equal(L.isLive('councils', full.councils[0]), false);
  assert.equal(L.isLive('councils', full.councils[1]), true);
  assert.equal(L.isLive('portfolios', full.portfolios[0]), false);
  assert.equal(L.isLive('brands', full.brands[0]), false);
  assert.equal(L.info('councils', full.councils[0]).inheritedFrom.tb, 'orgs');
  full.orgs[0].status = 'active';
  assert.equal(lifeOf(full).isLive('portfolios', full.portfolios[0]), true);
  assert.equal(RETENTION_BY_TABLE.orgs, 90);
});
