/* X1 (Lane H): «لوحة المؤشرات» في «اليوم» — كل خانة تساوي عدد الصفحة المفلترة التي يفتحها رابطها (على غرار metrics-parity).
   الصفحة الهدف تُحاكى من رابط الخانة نفسه: parseScoped(معاملات الرابط) ثم مسند الصفحة. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const mem = {}, ses = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.sessionStorage = { getItem: k => ses[k] ?? null, setItem: (k, v) => { ses[k] = String(v); }, removeItem: k => { delete ses[k]; } };
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { Store } = await import('../js/store.js');
const { cockpitModel } = await import('../js/components/cockpit.js');
const { pulseRows } = await import('../js/cockpit-model.js');
const { parseScoped, rawMatcher, setOrgResolver, setLiveCouncils } = await import('../js/filters.js');
const { buildOrbit } = await import('../js/orbit-model.js');
const { riskRegister } = await import('../js/exec-model.js');
const { dashTiles, narrowMatcher, scopeParams, scopeLabel, readDashOpen, writeDashOpen, DASH_OPEN_KEY } = await import('../js/dash-model.js');

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');
const TODAY = '2026-12-01';
const NOW = Date.parse('2026-12-01T09:00:00Z');
const PAST = '2026-10-01';

const seed = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة', kind: 'company', sort_order: 1, status: 'active' }, { id: 'o2', name_ar: 'بصيرة', kind: 'company', sort_order: 2, status: 'active' }],
  councils: [
    { id: 'c1', name_ar: 'تنفيذي منظومة', sort_order: 1, is_active: true, status: 'active', org_id: 'o1' },
    { id: 'c2', name_ar: 'مجلس بصيرة', sort_order: 2, is_active: true, status: 'active', org_id: 'o2' }],
  portfolios: [
    { id: 'p1', name_ar: 'نمو منظومة', sort_order: 1, council_id: 'c1' },
    { id: 'p2', name_ar: 'نمو بصيرة', sort_order: 1, council_id: 'c2' }],
  concepts: [
    { id: 'k1', name: 'خط أ', portfolio_id: 'p1', council_id: 'c1', is_active: true },
    { id: 'k2', name: 'خط ب', portfolio_id: 'p2', council_id: 'c2', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'متأخر بقرار', parent_id: 'k1', is_active: true, status: 'active', orbit_decision: 'اعتماد النطاق' },
    { id: 'w2', name: 'سليم بقرار', parent_id: 'k1', is_active: true, status: 'active', orbit_decision: 'اعتماد الميزانية' },
    { id: 'w3', name: 'متأخر بصيرة', parent_id: 'k2', is_active: true, status: 'active' },
    { id: 'w4', name: 'خطر بلا معالجة', parent_id: 'k2', is_active: true, status: 'active', orbit_decision: 'تمديد' },
    { id: 'w5', name: 'مؤرشف', parent_id: 'k2', is_active: true, status: 'archived', orbit_decision: 'لا يُعدّ' }],
  project_phases: [
    { id: 'ph1', item_id: 'w1', status: 'in_progress', end_date: PAST },
    { id: 'ph3', item_id: 'w3', status: 'in_progress', end_date: PAST },
    { id: 'ph5', item_id: 'w5', status: 'in_progress', end_date: PAST }],
  risks: [
    { id: 'r1', item_id: 'w1', title: 'توريد', likelihood: 4, impact: 4, score: 16, status: 'open', mitigation: 'مورد بديل' },
    { id: 'r2', item_id: 'w4', title: 'كوادر', likelihood: 4, impact: 5, score: 20, status: 'open' },
    { id: 'r3', item_id: 'w2', title: 'صغير', likelihood: 1, impact: 2, score: 2, status: 'open' },
    { id: 'r4', item_id: 'w5', title: 'مؤرشف', likelihood: 5, impact: 5, score: 25, status: 'open' }],
  formations: [], decisions: [], individuals: [], entities: [], formation_members: [], formation_entities: [], audit_log: [], baselines: [], finance: []
});

async function boot() {
  for (const k of Object.keys(mem)) delete mem[k];
  for (const k of Object.keys(ses)) delete ses[k];
  mem.manzuma_wb_v4 = JSON.stringify(seed());
  const s = new Store(new LocalAdapter());
  s.adapter.logAudit = async (e) => ({ id: Math.random(), ...e });
  await s.boot();
  setLiveCouncils(() => s.councils.map(c => c.id));
  setOrgResolver({ live: () => s.orgs.map(o => o.id), councils: (oid) => (s.councilsOfOrg?.(oid) || []).map(c => c.id) });
  return s;
}
const paramsOf = (href) => Object.fromEntries(new URLSearchParams(href.split('?')[1] || ''));

/* الصفحة الهدف كما تعدّ هي، من رابط الخانة وحده */
function pageCount(store, href) {
  const view = href.slice(1).split('?')[0];
  const f = parseScoped(paramsOf(href));
  const H = store.hierarchy;
  if (view === 'structure') {   /* P1a: قائمة رقم الصحة (renderPulseList): قوائم نموذج القمرة بالمستوى، ثم الأضيق منه */
    const p = paramsOf(href), narrow = narrowMatcher(store, f);
    const m = cockpitModel(store, p, { orgId: p.f_o || null, brandId: p.f_b || null }, { pulseOnly: true });
    return pulseRows(m, p.fh).filter(r => !narrow || narrow({ id: r.ref })).length;
  }
  if (view === 'orbit') {  /* «ينتظر قرارك» في المدار على المستوى العام */
    const m = rawMatcher(store, { ...f, k: [], s: [] });
    return buildOrbit(store, { type: 'all' }, NOW, m ? (i) => m(i.raw || i) : null).decisions.length;
  }
  if (view === 'risks') {  /* صفوف سجل المخاطر بمفتاح rf */
    const p = paramsOf(href);
    const flags = Object.fromEntries(String(p.rf || '').split(',').filter(Boolean).map(k => [k, true]));
    return riskRegister(store, f, { flags, today: TODAY }).rows.length;
  }
  throw new Error('صفحة غير متوقعة: ' + view);
}

const SCOPES = {
  'كل المحافظ': {},
  'كيان منظومة': { f_o: 'o1' },
  'كيان بصيرة': { f_o: 'o2' },
  'مجلس بصيرة': { f_c: 'c2' },
  'محفظة منظومة': { f_pf: 'p1' }
};

test('التكافؤ: كل خانة تساوي عدد الصفحة المفلترة التي يفتحها رابطها، لكل نطاق', async () => {
  const s = await boot();
  for (const [name, params] of Object.entries(SCOPES)) {
    const f = parseScoped({ f_c: '', ...params });
    const tiles = dashTiles(s, f, { today: TODAY, now: NOW });
    assert.deepEqual(tiles.map(t => t.key), ['late', 'at_risk', 'decisions', 'red', 'nomit'], name);
    for (const t of tiles) assert.equal(t.n, pageCount(s, t.href), `${name} · ${t.key} (${t.href})`);
  }
});

test('الأرقام المتوقعة للبيانات المزروعة (المؤرشف خارج العدّ)', async () => {
  const s = await boot();
  const n = (params) => Object.fromEntries(dashTiles(s, parseScoped({ f_c: '', ...params }), { today: TODAY, now: NOW }).map(t => [t.key, t.n]));
  assert.deepEqual(n({}), { late: 2, at_risk: 0, decisions: 3, red: 2, nomit: 1 });
  assert.deepEqual(n({ f_o: 'o1' }), { late: 1, at_risk: 0, decisions: 2, red: 1, nomit: 0 });
  assert.deepEqual(n({ f_o: 'o2' }), { late: 1, at_risk: 0, decisions: 1, red: 1, nomit: 1 });
});

test('الروابط تحمل النطاق صراحةً، والنطاق الفارغ يعني «الكل»', async () => {
  const s = await boot();
  const all = dashTiles(s, parseScoped({ f_c: '' }), { today: TODAY, now: NOW });
  assert.equal(all.find(t => t.key === 'late').href, '#structure?fh=late&f_o=&f_c=');
  assert.equal(all.find(t => t.key === 'red').href, '#risks?f_c=&rf=red');
  assert.equal(all.find(t => t.key === 'decisions').href, '#orbit?f_c=');
  /* الكيان يُكتب وحده (مجالسه المشتقة لا تُكتب في الرابط) */
  const o = parseScoped({ f_o: 'o2' });
  assert.deepEqual(scopeParams(o), { f_o: 'o2' });
  assert.equal(scopeLabel(s, o), 'بصيرة');
  assert.equal(scopeLabel(s, parseScoped({ f_c: '' })), 'كل المحافظ');
});

test('بلا مالية: لا خانة مبالغ، وبلا سجل مخاطر لا خانات مخاطر', async () => {
  const s = await boot();
  const tiles = dashTiles(s, parseScoped({ f_c: '' }), { today: TODAY, now: NOW });
  assert.doesNotMatch(JSON.stringify(tiles.map(({ key, label }) => ({ key, label }))), /ميزانية|مبلغ|ر\.س|SAR|budget|spent|finance/i);
  const noRisk = Object.create(s, { risksEnabled: { value: false } });
  assert.deepEqual(dashTiles(noRisk, parseScoped({ f_c: '' }), { today: TODAY, now: NOW }).map(t => t.key), ['late', 'at_risk', 'decisions']);
});

test('حالة الطي لكل متصفح: مفتوحة افتراضياً، وتتذكر الطي، وتتحمل تخزيناً محجوباً', () => {
  const st = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = v; } };
  assert.equal(readDashOpen(st), true);
  writeDashOpen(st, false);
  assert.equal(st.m[DASH_OPEN_KEY], '0');
  assert.equal(readDashOpen(st), false);
  writeDashOpen(st, true);
  assert.equal(readDashOpen(st), true);
  const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(readDashOpen(bad), true);
  assert.doesNotThrow(() => writeDashOpen(bad, false));
});

test('لا منطق مكرر: المصفوفة واللوحة تستعملان itemsInScope، ولا تعريف تأخر محلي', () => {
  assert.match(read('js/views/matrix.js'), /itemsInScope\(store, curF, today, filter\)/);
  const src = read('js/dash-model.js');
  assert.doesNotMatch(src, /planHealth === 'late'|criticalLate|end_date|toLocaleDateString|budget|spent/);
  assert.match(read('js/views/today.js'), /dashHtml\(store, parseScoped\(params\)/);
});

test('X3: الاتجاه الأسبوعي — بلا طوابع زمنية لا سهم لأي خانة', async () => {
  const s = await boot();
  const tiles = dashTiles(s, parseScoped({ f_c: '' }), { today: TODAY, now: NOW });
  for (const t of tiles) assert.equal(t.trend, null, t.key);
});

test('X3: الاتجاه الأسبوعي من الطوابع الموجودة في المخزن فقط، و«متأخر» و«معرّض» بلا سهم', async () => {
  const s = await boot();
  const OLD = '2026-11-01T00:00:00Z', NEW = '2026-11-29T00:00:00Z';
  for (const it of s.full.projects) Object.assign(it, { created_at: OLD, updated_at: OLD, orbit_decision_at: it.orbit_decision ? OLD : null });
  s.full.projects.find(x => x.id === 'w4').orbit_decision_at = NEW;   /* قرار جديد هذا الأسبوع */
  for (const r of s.full.risks) Object.assign(r, { created_at: OLD, updated_at: OLD, red_since: r.score >= 15 ? OLD : null });
  Object.assign(s.full.risks.find(r => r.id === 'r2'), { red_since: NEW, updated_at: NEW });   /* صار أحمر هذا الأسبوع */
  const trends = () => Object.fromEntries(dashTiles(s, parseScoped({ f_c: '' }), { today: TODAY, now: NOW }).map(t => [t.key, t.trend]));
  const by = trends();
  assert.equal(by.late, null); assert.equal(by.at_risk, null);
  assert.equal(by.decisions.delta, 1); assert.equal(by.decisions.tone, 'worse');
  assert.equal(by.red.delta, 1); assert.equal(by.red.text, '↑ 1 عن الأسبوع الماضي');
  assert.equal(by.nomit.delta, 1);
  /* خطر أُغلق هذا الأسبوع: لا نعرف إن كان أحمر قبله ← لا سهم */
  s.full.risks.push({ id: 'r9', item_id: 'w1', title: 'أُغلق', likelihood: 5, impact: 5, score: 25, status: 'closed', created_at: OLD, updated_at: NEW });
  assert.equal(trends().red, null);
});
