/* P1b: على مستوى البراند الأرقام والجملة واسمها والقائمة لأعمال البراند وحدها؛ واسم المجلس لا يحمل حكمها */
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const L = await import('../js/level-model.js');
const { worksInCouncils } = await import('../js/health-model.js');
const { scopeVerdict, scopeLevel } = await import('../js/components/scope-kpis.js');
const { entityCardModel } = await import('../js/entity-grid-model.js');
const { inUse } = await import('../js/components/quick-create.js');

const D = '2026-12-22';
const full = {
  orgs: [{ id: 'o1', name_ar: 'كيان' }], brands: [{ id: 'b1', name: 'براند سي', org_id: 'o1' }],
  councils: [{ id: 'c1', name_ar: 'المجلس التنفيذي', org_id: 'o1' }, { id: 'c2', name_ar: 'مجلس آخر', org_id: 'o1' }],
  portfolios: [{ id: 'p1', name_ar: 'م', council_id: 'c1' }], concepts: [{ id: 'k1', name: 'خ', portfolio_id: 'p1', council_id: 'c1' }],
  products: [{ id: 'pr', name: 'منتج متأخر', parent_id: 'k1', orbit_decision: 'اعتماد' }], initiatives: [],
  projects: [{ id: 'w1', name: 'عمل البراند', parent_id: 'k1', brand_id: 'b1' }],
  project_phases: [{ id: 'h1', item_id: 'pr', start_date: '2026-10-01', end_date: '2026-11-01', status: 'in_progress' },
    { id: 'h2', item_id: 'w1', start_date: '2026-12-01', end_date: '2027-02-01', status: 'in_progress', progress: 90 }]
};
const store = { full };
const brand = { orgId: 'o1', brandId: 'b1' }, org = { orgId: 'o1', brandId: null };

test('أعمال المجلس بمستوى البراند هي أعماله وحدها', () => {
  const ids = (level) => worksInCouncils(store, ['c1'], { level }).map(w => w.id).sort().join();
  assert.equal(ids(null), 'pr,w1'); assert.equal(ids(org), 'pr,w1'); assert.equal(ids(brand), 'w1');
  assert.equal(ids({ orgId: null, brandId: 'b1' }), 'w1', 'والبراند في القمة');
  assert.equal(L.brandWorks(full, org), null);
  assert.deepEqual([full.products[0], full.projects[0]].map(L.brandWorks(full, brand)), [false, true]);
});
test('جملة الحكم: الفاعل البراند في المجلس لا المجلس، والعدد والقرارات من الأعمال نفسها', () => {
  const v = (level) => scopeVerdict(store, ['c1'], { level, today: D, name: L.nameAtLevel(full, level, 'المجلس التنفيذي') });
  const a = v(org), b = v(brand);
  assert.equal(a.tally.late, 1); assert.match(a.text, /^المجلس التنفيذي/); assert.deepEqual([a.decisions, a.decisionWorks.map(w => w.id)], [1, ['pr']]);
  assert.equal(b.tally.late, 0); assert.match(b.text, /^براند سي في المجلس التنفيذي .*بلا أعمال متأخرة$/, 'ولا ينفي ما لم يعدّه'); assert.equal(b.decisions, 0);
});
test('مستوى الصفحة: البراند في القمة (f_o=&f_b=) براند لا «المنظومة»', () => {
  assert.deepEqual(scopeLevel({ f_o: '', f_b: 'b1' }), { orgId: null, brandId: 'b1' });
  assert.deepEqual(scopeLevel({ f_o: 'o1', f_b: 'b1' }), brand);
  assert.equal(scopeLevel({ f_o: 'o1,o2', f_b: 'b1' }).brandId, null);
  const m = { counts: { late: 0, risk: 0, need: 0 }, works: 1, brandId: 'b1', name: 'براند سي' };
  assert.match(entityCardModel({ card: { id: 'o1', name: 'كيان' }, m }).verdict.text, /^براند سي في كيان/);
  assert.match(entityCardModel({ card: { id: 'o1', name: 'كيان' }, m: { ...m, brandId: null, name: 'كيان' } }).verdict.text, /^كيان/);
});
test('«تراجع» الإضافة: ما أنشأه الحفظ يُزال إن لم يستعمله سجل حي', () => {
  const f = { projects: [{ id: 'w', entity_id: 'e1', parent_id: 'k', is_active: false, deleted_at: D }], individuals: [], tasks: [], audit_log: [{ id: 'a', entity_id: 'e1' }] };
  assert.deepEqual([inUse(f, 'e1'), inUse(f, 'k')], [false, false], 'العمل المحذوف للتو والسجل لا يُحسبان');
  assert.equal(inUse({ ...f, individuals: [{ id: 'i', entity_id: 'e1' }] }, 'e1'), true, 'فرد يمثّله');
  assert.equal(inUse({ ...f, initiatives: [{ id: 'x', parent_id: 'k' }] }, 'k'), true, 'عمل آخر في الخط');
  assert.equal(inUse({ ...f, tasks: [{ id: 't', link_level: 'concept', link_id: 'k' }] }, 'k'), true, 'ومهمة عليه');
});
