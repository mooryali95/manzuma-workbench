/* المتجر (v6.71): الكيان بالقالب القياسي، ومعالج الهيكل دفعة واحدة مع تراجع، ومرآة صلاحية الكيان محلياً — LocalAdapter */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { Store } = await import('../js/store.js');
const { proposeOrgs } = await import('../js/structure-wizard-model.js');

const C = (id, name_ar, so) => ({ id, name_ar, sort_order: so, is_active: true });
const seed = () => ({
  councils: [C('c_m', 'المجلس التنفيذي لمنظومة', 1), C('c_b', 'مجلس بصيرة', 2), C('c_r', 'مجلس رواد', 3), C('c_h', 'Mahr', 4)],
  portfolios: [{ id: 'p_g', name_ar: 'محفظة النمو', council_id: 'c_m' }], concepts: [], products: [], initiatives: [], projects: [],
  formations: [], decisions: [], individuals: [], entities: [], formation_members: [], formation_entities: [], project_phases: [], audit_log: [], baselines: []
});
async function boot(data = seed()) {
  for (const k of Object.keys(mem)) delete mem[k];
  mem.manzuma_wb_v4 = JSON.stringify(data);
  const s = new Store(new LocalAdapter());
  s.adapter.logAudit = async (e) => ({ id: Math.random(), ...e });
  await s.boot();
  return s;
}

test('الأنواع تُبذر، والكيان الجديد بالقالب: 3 مجالس و3 محافظ بأنواعها', async () => {
  const s = await boot();
  assert.equal(s.orgsEnabled, true);
  assert.deepEqual(s.councilKinds.map(k => k.id), ['exec', 'founding', 'trustees']);
  assert.deepEqual(s.portfolioKinds.map(k => k.id), ['growth', 'founding', 'vision']);
  const r = await s.createOrg({ name_ar: 'كيان تجريبي', template: true });
  const cs = s.councilsOfOrg(r.id);
  assert.deepEqual(cs.map(c => c.kind), ['exec', 'founding', 'trustees']);
  const pfs = s.full.portfolios.filter(p => cs.some(c => c.id === p.council_id));
  assert.deepEqual(pfs.map(p => p.kind), ['growth', 'founding', 'vision']);
  /* التراجع: الكيان ومجالسه إلى المحذوفات، لا محو */
  await s.undoStructure(r);
  assert.equal(s.orgs.length, 0);
  assert.equal(s.councilsOfOrg(r.id).length, 0);
  assert.ok(s.full.trash.some(t => t._tb === 'orgs' && t.id === r.id));
});

test('معالج الهيكل: 3 كيانات ورواد براند تحت منظومة، دفعة واحدة، والتراجع يعيد الأعمدة', async () => {
  const s = await boot();
  const plan = proposeOrgs({ councils: s.full.councils, portfolios: s.full.portfolios, brands: s.full.brands, orgs: s.full.orgs, portfolioKinds: s.portfolioKinds });
  const res = await s.applyStructure(plan);
  assert.deepEqual(s.orgs.map(o => o.name_ar), ['منظومة الخبرة', 'بصيرة', 'مهر']);
  const mz = s.orgs[0];
  assert.deepEqual(s.councilsOfOrg(mz.id).map(c => c.id).sort(), ['c_m', 'c_r']);
  assert.deepEqual(s.brandsOfOrg(mz.id).map(b => b.name), ['رواد']);
  assert.equal(s.full.portfolios[0].kind, 'growth');
  assert.equal(s.councils.length, 4, 'لا حذف');
  /* إعادة التشغيل لا تقترح شيئاً */
  const again = proposeOrgs({ councils: s.full.councils, portfolios: s.full.portfolios, brands: s.full.brands, orgs: s.full.orgs });
  assert.equal(again.councilPatches.length + again.orgsToCreate.length, 0);
  await s.undoStructure(res);
  assert.equal(s.orgs.length, 0);
  assert.ok(s.full.councils.every(c => c.org_id == null));
  assert.equal(s.full.portfolios[0].kind, null);
});

test('مرآة RLS محلياً: منحة الكيان تُظهر كل مجالسه وحدها لغير المالك', async () => {
  const data = seed();
  data.orgs = [{ id: 'o1', name_ar: 'منظومة' }, { id: 'o2', name_ar: 'بصيرة' }];
  data.councils[0].org_id = 'o1'; data.councils[2].org_id = 'o1'; data.councils[1].org_id = 'o2';
  for (const k of Object.keys(mem)) delete mem[k];
  mem.manzuma_wb_v4 = JSON.stringify(data);
  mem['mw-local-access'] = JSON.stringify({ role: 'editor', rows: [{ org_id: 'o1', role: null }], all_councils: false });
  const s = new Store(new LocalAdapter());
  await s.boot();
  assert.deepEqual(s.councils.map(c => c.id).sort(), ['c_m', 'c_r']);
  assert.deepEqual(s.orgs.map(o => o.id), ['o1']);
});
