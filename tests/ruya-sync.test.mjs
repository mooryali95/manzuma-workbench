/* WP1–WP3 (R3، R4، R5، R11): معالج ruya-sync كاملاً في الذاكرة —
   قاعدة وهمية تحاكي PostgREST ومحفّز v6_73 (اللقطة للمرتبط وحده)، و«رؤية» وهمية تتحقق من التوقيع والنافذة والتكرار. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeRuyaSync, LIVE_MIGRATION } from '../supabase/functions/_shared/ruya-sync-core.js';
import { signFeed, UNAVAILABLE_FLAGS, SNAP_FIELDS } from '../js/ruya-model.js';
import { finSyncHealth, eventsFor, deepLink, FIN_MAX_FAILS } from '../js/push-model.js';

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');
const SECRET = 'x'.repeat(40);
const NOW = Date.parse('2026-12-01T09:00:00Z');
const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222', P3 = '33333333-3333-4333-8333-333333333333';

/* ─── قاعدة وهمية ─── */
function fakeDb(seed = {}, { preflight = [], failTable = null } = {}) {
  const T = { wb_items: [], wb_concepts: [], wb_portfolios: [], wb_councils: [], wb_orgs: [], wb_finance_links: [], wb_fin_snapshot: [], wb_fin_history: [], wb_ruya_sync_log: [], ...structuredClone(seed) };
  const linked = (row) => T.wb_finance_links.some(l => l.item_id === row.item_id && l.status === 'linked' && l.ruya_project_id === row.ruya_project_id);
  function q(table) {
    const st = { filters: [], op: 'select', rows: null, opts: {}, single: false, limit: null, order: null, ret: false };
    const run = () => {
      if (failTable === table) return { data: null, error: { message: `relation ${table} does not exist` } };
      const tb = T[table] || (T[table] = []);
      if (st.op === 'delete') { T[table] = tb.filter(r => !st.filters.every(([k, v]) => String(r[k]) === String(v))); return { data: null, error: null }; }
      if (st.op === 'insert') { for (const r of [].concat(st.rows)) tb.push({ id: tb.length + 1, at: new Date(NOW).toISOString(), ...r }); return { data: null, error: null }; }
      if (st.op === 'upsert') {
        const keys = String(st.opts.onConflict || 'id').split(','), out = [];
        for (const r of [].concat(st.rows)) {
          if (table === 'wb_fin_snapshot' && !linked(r)) continue;   /* محفّز wb_fin_snapshot_linked */
          const i = tb.findIndex(x => keys.every(k => String(x[k]) === String(r[k])));
          if (i >= 0) { if (st.opts.ignoreDuplicates) continue; tb[i] = { ...tb[i], ...r }; } else tb.push({ ...r });
          out.push(r);
        }
        return { data: st.ret ? out : null, error: null };
      }
      let rows = tb.filter(r => st.filters.every(([k, v]) => String(r[k]) === String(v)));
      if (st.order) rows = [...rows].sort((a, b) => (st.order.asc ? 1 : -1) * ((a[st.order.k] > b[st.order.k]) - (a[st.order.k] < b[st.order.k])));
      if (st.limit != null) rows = rows.slice(0, st.limit);
      return { data: st.single ? rows[0] || null : rows.map(r => ({ ...r })), error: null };
    };
    const b = {
      select(_c) { if (st.op === 'upsert') st.ret = true; return b; },
      eq(k, v) { st.filters.push([k, v]); return b; },
      order(k, o = {}) { st.order = { k, asc: o.ascending !== false }; return b; },
      limit(n) { st.limit = n; return b; },
      maybeSingle() { st.single = true; return b; },
      insert(rows) { st.op = 'insert'; st.rows = rows; return b; },
      delete() { st.op = 'delete'; return b; },
      upsert(rows, opts = {}) { st.op = 'upsert'; st.rows = rows; st.opts = opts; return b; },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
    };
    return b;
  }
  return {
    T, from: q,
    rpc: async (fn) => {
      if (fn === 'wb_ruya_sync_secret') return { data: 'cron-secret', error: null };
      if (fn === 'wb_ruya_preflight') return preflight === null ? { data: null, error: { message: 'function does not exist' } } : { data: preflight, error: null };
      return { data: null, error: { message: 'no rpc ' + fn } };
    },
  };
}

/* ─── «رؤية» وهمية (عقد v1: التوقيع، نافذة 300 ث، التكرار) ─── */
function fakeFeed({ summaries = {}, projects = [], companies = [], status = null, contract = 'v1', skew = 0, decide = null, changeOrders = null, risks = null } = {}) {
  const seen = new Set();
  const calls = [];
  const fetch = async (url, { headers, body }) => {
    calls.push(JSON.parse(body));
    const reply = (s, o) => ({ ok: s >= 200 && s < 300, status: s, json: async () => o });
    if (status === 404) return { ok: false, status: 404, json: async () => { throw new Error('html'); } };
    if (Math.abs(Number(headers['x-ruya-ts']) + skew - Math.floor(NOW / 1000)) > 300) return reply(401, { ok: false, error: 'stale_timestamp' });
    const want = await signFeed(status === 'bad_signature' ? 'y'.repeat(40) : SECRET, headers['x-ruya-ts'], headers['x-ruya-nonce'], body);
    if (want !== headers['x-ruya-sig']) return reply(401, { ok: false, error: 'bad_signature' });
    if (status === 'replay' || seen.has(headers['x-ruya-nonce'])) return reply(409, { ok: false, error: 'replay' });
    seen.add(headers['x-ruya-nonce']);
    const op = JSON.parse(body);
    const as_of = new Date(NOW).toISOString();
    if (op.op === 'companies') return reply(200, { ok: true, op: 'companies', as_of, companies });
    if (op.op === 'projects') return reply(200, { ok: true, op: 'projects', as_of, projects });
    if (op.op === 'change_orders') return changeOrders ? reply(200, { ok: true, op: 'change_orders', as_of, change_orders: changeOrders.filter(c => op.project_ids.includes(c.project_id)) }) : reply(400, { ok: false, error: 'bad_op' });
    if (op.op === 'risks') return risks ? reply(200, { ok: true, op: 'risks', as_of, risks }) : reply(400, { ok: false, error: 'bad_op' });
    if (op.op === 'record_decision') {   /* «رؤية» ext_record_change_order_decision */
      if (!decide) return reply(400, { ok: false, error: 'bad_op' });
      const result = decide(op);
      return reply(200, { ok: result === 'recorded' || result === 'unchanged', op: 'record_decision', as_of, change_order_id: op.change_order_id, result });
    }
    const found = op.project_ids.filter(id => summaries[id]);
    return reply(200, { ok: true, op: 'summaries', as_of, contract, summaries: found.map(id => ({ project_id: id, ...summaries[id] })), missing: op.project_ids.filter(id => !summaries[id]) });
  };
  return { fetch, calls };
}

const quiet = { error() {}, warn() {}, log() {} };
const envOf = (o = {}) => (k) => ({ RUYA_FEED_SECRET: SECRET, ...o })[k] || '';
function mk(db, feed, o = {}) {
  return makeRuyaSync({ db, env: envOf(o.env), fetch: feed.fetch, now: () => NOW + (o.dt || 0), logger: quiet,
    userAuth: async (a) => (a === 'Bearer owner' ? { user: { id: 'u1', email: 'o@x' }, admin: true } : { user: { id: 'u2' }, admin: false }) });
}
const req = (mode, h = { 'x-cron-secret': 'cron-secret' }, method = 'POST') =>
  new Request('http://x/ruya-sync', { method, headers: h, body: method === 'POST' ? JSON.stringify({ mode }) : undefined });
const call = async (svc, mode, h) => { const r = await svc.handle(req(mode, h)); return { status: r.status, body: await r.json() }; };

const SEED = () => ({
  wb_orgs: [{ id: 'o1', ruya_company_id: 'c1' }, { id: 'o2', ruya_company_id: null, status: 'archived' }],
  wb_councils: [{ id: 'k1', org_id: 'o1' }, { id: 'k2', org_id: 'o2' }, { id: 'k3', org_id: 'o1', status: 'archived' }],
  wb_portfolios: [],
  wb_concepts: [{ id: 'l1', council_id: 'k1' }, { id: 'l2', council_id: 'k2' }, { id: 'l3', council_id: 'k3' }, { id: 'l4', council_id: 'k1', deleted_at: '2026-11-01' }],
  wb_items: [
    { id: 'w1', name: 'مشروع الواحة', parent_id: 'l1', is_active: true },
    { id: 'w2', name: 'مشروع الجسر', parent_id: 'l1', is_active: true },
    { id: 'w3', name: 'مشروع النخيل', parent_id: 'l1', is_active: true },
    { id: 'wa', name: 'مشروع مؤرشف', parent_id: 'l1', is_active: true, status: 'archived' },
    { id: 'wo', name: 'مشروع كيان مؤرشف', parent_id: 'l2', is_active: true },
    { id: 'wc', name: 'مشروع مجلس مؤرشف', parent_id: 'l3', is_active: true },
    { id: 'wl', name: 'مشروع خط محذوف', parent_id: 'l4', is_active: true },
  ],
  wb_finance_links: [
    { item_id: 'w1', ruya_project_id: P1, status: 'linked' },
    { item_id: 'w2', ruya_project_id: P2, status: 'linked' },
    { item_id: 'w3', ruya_project_id: P3, status: 'linked' },
    { item_id: 'wa', ruya_project_id: '44444444-4444-4444-8444-444444444444', status: 'linked' },
  ],
});
const SUMS = { [P1]: { gov_item_id: 'w1', currency: 'SAR', bac: '800000.00', cpi: '1.1250', data_quality_flags: [] }, [P2]: { gov_item_id: 'w9', currency: 'SAR', bac: '5' } };

test('المزامنة: الصحيح يُكتب، والتعارض والمفقود يُوسمان «غير متاح» في أول مزامنة، والمؤرشف لا يُطلب', async () => {
  const db = fakeDb(SEED()), feed = fakeFeed({ summaries: SUMS });
  const r = await call(mk(db, feed), 'cron');
  assert.equal(r.status, 200);
  assert.deepEqual({ ok: r.body.n_ok, conflict: r.body.n_conflict, missing: r.body.n_missing, un: r.body.n_unavailable, linked: r.body.linked, skipped: r.body.n_skipped },
    { ok: 1, conflict: 1, missing: 1, un: 2, linked: 3, skipped: 1 });
  assert.deepEqual(feed.calls[0].project_ids.sort(), [P1, P2, P3], 'wa المؤرشف لا يُطلب');
  const snap = Object.fromEntries(db.T.wb_fin_snapshot.map(s => [s.item_id, s]));
  assert.equal(snap.w1.bac, 800000);
  assert.deepEqual(snap.w2.data_quality_flags, ['link_conflict']);
  assert.deepEqual(snap.w3.data_quality_flags, ['missing_in_ruya']);
  for (const k of SNAP_FIELDS) { assert.equal(snap.w2[k], null, k); assert.equal(snap.w3[k], null, k); }
  assert.equal(snap.w3.ruya_project_id, P3);
  assert.ok(snap.w3.as_of && snap.w3.computed_at);
  assert.equal(db.T.wb_fin_history.length, 3, 'سجل لكل تغيّر');
  assert.equal(db.T.wb_ruya_sync_log.at(-1).ok, true);
  assert.ok(UNAVAILABLE_FLAGS.includes('link_conflict'));
});

test('المزامنة ثانيةً بلا تغيّر: لا سجل جديد', async () => {
  const db = fakeDb(SEED()), feed = fakeFeed({ summaries: SUMS });
  const svc = mk(db, feed);
  await call(svc, 'cron');
  const n = db.T.wb_fin_history.length;
  await call(svc, 'cron');
  assert.equal(db.T.wb_fin_history.length, n);
});

test('الكتابة مشروطة بالربط: فكّ الربط أثناء الدورة لا يكتب لقطة ولا سجلاً', async () => {
  const db = fakeDb(SEED()), feed = fakeFeed({ summaries: SUMS });
  const inner = feed.fetch;
  feed.fetch = async (...a) => { const r = await inner(...a); db.T.wb_finance_links = db.T.wb_finance_links.filter(l => l.item_id !== 'w1'); return r; };
  const r = await call(mk(db, feed), 'now', { Authorization: 'Bearer owner' });
  assert.equal(r.status, 200);
  assert.equal(r.body.n_ok, 0);
  assert.ok(!db.T.wb_fin_snapshot.some(s => s.item_id === 'w1'));
  assert.ok(!db.T.wb_fin_history.some(s => s.item_id === 'w1'));
});

for (const [name, opts, re, status = 502] of [
  ['404: finance-feed غير منشورة', { status: 404 }, /غير منشورة/],
  ['bad_signature', { status: 'bad_signature' }, /التوقيع مرفوض/],
  ['stale: فرق الوقت', { skew: 400 }, /5 دقائق/],
  ['replay', { status: 'replay' }, /replay/],
  ['contract: إصدار مختلف', { contract: 'v2' }, /عقد التكامل/],
]) {
  test(`الفشل يرد ${status} ويُسجَّل — ${name}`, async () => {
    const db = fakeDb(SEED());
    const r = await call(mk(db, fakeFeed({ summaries: SUMS, ...opts })), 'cron');
    assert.equal(r.status, status);
    assert.equal(r.body.ok, false);
    assert.match(r.body.error, re);
    const last = db.T.wb_ruya_sync_log.at(-1);
    assert.equal(last.ok, false);
    assert.equal(last.mode, 'cron');
    assert.match(last.error, re);
    assert.equal(db.T.wb_fin_snapshot.length, 0);
  });
}

test('السر الناقص والمتطلبات الناقصة: 503 برسالة واضحة', async () => {
  let r = await call(mk(fakeDb(SEED()), fakeFeed(), { env: { RUYA_FEED_SECRET: 'short' } }), 'cron');
  assert.equal(r.status, 503); assert.match(r.body.error, /RUYA_FEED_SECRET/);
  r = await call(mk(fakeDb(SEED(), { preflight: null }), fakeFeed()), 'cron');
  assert.equal(r.status, 503); assert.match(r.body.error, new RegExp(LIVE_MIGRATION.replace(/\./g, '\\.')));
  r = await call(mk(fakeDb(SEED(), { preflight: ['الجدول wb_fin_history (v6_72_ruya_link.sql)'] }), fakeFeed()), 'cron');
  assert.equal(r.status, 503); assert.match(r.body.error, /wb_fin_history/);
});

test('الصلاحية: بلا سر المؤقت أو غير المالك 401، وغير POST 405، ووضع مجهول 400', async () => {
  const svc = mk(fakeDb(SEED()), fakeFeed());
  assert.equal((await call(svc, 'cron', { 'x-cron-secret': 'nope' })).status, 401);
  assert.equal((await call(svc, 'now', { Authorization: 'Bearer other' })).status, 401);
  assert.equal((await call(svc, 'bogus', {})).status, 400);
  assert.equal((await svc.handle(req('now', {}, 'GET'))).status, 405);
});

test('الكتالوج: أخطاؤه تُسجَّل (mode = catalog) وترد 502', async () => {
  const db = fakeDb(SEED());
  const r = await call(mk(db, fakeFeed({ status: 'bad_signature' })), 'catalog', { Authorization: 'Bearer owner' });
  assert.equal(r.status, 502);
  assert.deepEqual([db.T.wb_ruya_sync_log.at(-1).mode, db.T.wb_ruya_sync_log.at(-1).ok], ['catalog', false]);
});

test('الكتالوج: لا اقتراح لعمل غير حي (عمل أو خط أو مجلس أو كيان مؤرشف/محذوف)', async () => {
  const seed = SEED();
  seed.wb_finance_links = [];
  const projects = ['مشروع الواحة', 'مشروع مؤرشف', 'مشروع كيان مؤرشف', 'مشروع مجلس مؤرشف', 'مشروع خط محذوف']
    .map((name, i) => ({ id: `p${i}`, name, company_id: i === 0 ? 'c1' : 'cX', gov_item_id: null }));
  const db = fakeDb(seed);
  const r = await call(mk(db, fakeFeed({ projects, companies: [{ id: 'c1', name: 'ش' }] })), 'catalog', { Authorization: 'Bearer owner' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.suggestions.map(s => s.item_id), ['w1']);
  assert.deepEqual(db.T.wb_finance_links.map(l => [l.item_id, l.status]), [['w1', 'suggested']]);
});

test('check: آخر سجل والسر والناقص', async () => {
  const db = fakeDb(SEED(), { preflight: [] });
  db.T.wb_ruya_sync_log.push({ id: 1, mode: 'cron', ok: true });
  const r = await call(mk(db, fakeFeed()), 'check', { Authorization: 'Bearer owner' });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.configured, r.body.last.id, r.body.missing], [true, 1, []]);
});

test('index.ts رقيق: يحقن القاعدة والهوية فقط، ولا يرد 200 عند الفشل', () => {
  const src = read('supabase/functions/ruya-sync/index.ts');
  assert.match(src, /from "\.\.\/_shared\/ruya-sync-core\.js"/);
  assert.doesNotMatch(src, /,\s*200\)/);
  const core = read('supabase/functions/_shared/ruya-sync-core.js');
  assert.match(core, /log\(mode, false, msg\)/);
  assert.doesNotMatch(core, /mode !== 'catalog'\) await log/);
});

test('الترحيل: المحفّز والسياسة والفحص المسبق، متكرر بأمان', () => {
  const sql = read(`supabase/migrations/${LIVE_MIGRATION}`);
  assert.match(sql, /CREATE TRIGGER wb_fin_snapshot_linked BEFORE INSERT OR UPDATE ON public\.wb_fin_snapshot/);
  assert.match(sql, /DROP TRIGGER IF EXISTS wb_fin_snapshot_linked/);
  assert.match(sql, /wb_fin_history_read[\s\S]*wb_is_admin\(\)/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.wb_ruya_preflight\(\) TO service_role/);
});

/* ─── fin_stale (R3): للمالك بعد N إخفاقات أو بيانات أقدم من ساعتين، بلا مبالغ ─── */
test('finSyncHealth: الإخفاقات المتتالية والعمر، والكتالوج لا يُحتسب، وبلا سجل لا تنبيه', () => {
  const at = (m) => new Date(NOW - m * 60000).toISOString();
  assert.equal(finSyncHealth([], NOW).stale, false);
  assert.equal(finSyncHealth([{ at: at(10), mode: 'cron', ok: true }], NOW).stale, false);
  const fails = Array.from({ length: FIN_MAX_FAILS }, (_, i) => ({ at: at(i * 15), mode: 'cron', ok: false }));
  assert.deepEqual(finSyncHealth([...fails, { at: at(60), mode: 'cron', ok: true }], NOW).reason, 'fails');
  assert.equal(finSyncHealth([{ at: at(1), mode: 'catalog', ok: false }, { at: at(5), mode: 'cron', ok: false }, { at: at(20), mode: 'cron', ok: true }], NOW).stale, false);
  assert.equal(finSyncHealth([{ at: at(130), mode: 'cron', ok: true }], NOW).reason, 'age');
});

test('fin_stale: للمالك وحده، مفتاح يومي، رابط تبويب «رؤية»، ولا أرقام في النص', () => {
  const snap = { items: [], ruyaSync: [{ at: new Date(NOW - 3 * 3600000).toISOString(), mode: 'cron', ok: true }] };
  const ev = eventsFor({ id: 'u1', isOwner: true }, snap, NOW);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].type, 'fin_stale');
  assert.equal(ev[0].key, 'fin_stale:ruya:2026-12-01');
  assert.equal(ev[0].url, deepLink({ type: 'fin_stale' }));
  assert.equal(ev[0].url, '/#admin?tab=ruya');
  assert.doesNotMatch(ev[0].title + ev[0].detail, /\d{3}|SAR|ريال|ر\.س/);
  assert.equal(eventsFor({ id: 'u2', isOwner: false, councils: { k1: 'owner' } }, snap, NOW).length, 0);
});

/* ─── RD-2 (v6.75): الحوكمة كاتبة gov_decision_id عبر record_decision ─── */
const CO1 = 'c0000000-0000-4000-8000-000000000001', CO2 = 'c0000000-0000-4000-8000-000000000002', CO3 = 'c0000000-0000-4000-8000-000000000003';
const DUE = () => [
  { gov_decision_id: 'dec1', gov_item_id: 'w1', change_order_id: CO1, ruya_project_id: P1 },
  { gov_decision_id: 'dec2', gov_item_id: 'w2', change_order_id: CO2, ruya_project_id: P2 },
  { gov_decision_id: 'decA', gov_item_id: 'wa', change_order_id: CO3, ruya_project_id: P3 },   /* مؤرشف: لا يُرسل */
];

test('RD-2: القرار المعتمد لعمل مربوط يُرسل موقّعاً إلى «رؤية» وتُحفظ النتيجة', async () => {
  const seen = [];
  const db = fakeDb({ ...SEED(), wb_gov_change_decisions_due: DUE() });
  const feed = fakeFeed({ summaries: SUMS, decide: (op) => { seen.push(op); return op.gov_decision_id === 'dec1' ? 'recorded' : 'already_decided'; } });
  const r = await call(mk(db, feed), 'cron');
  assert.equal(r.status, 200);
  assert.deepEqual(seen, [
    { op: 'record_decision', change_order_id: CO1, gov_item_id: 'w1', gov_decision_id: 'dec1' },
    { op: 'record_decision', change_order_id: CO2, gov_item_id: 'w2', gov_decision_id: 'dec2' }]);
  assert.deepEqual({ ok: r.body.n_dec_ok, refused: r.body.n_dec_refused, err: r.body.n_dec_err }, { ok: 1, refused: 1, err: 0 });
  assert.deepEqual(db.T.wb_ruya_decision_push.map(p => [p.decision_id, p.result]).sort(), [['dec1', 'recorded'], ['dec2', 'already_decided']]);
});

test('RD-2: «رؤية» بلا العملية أو قاعدة بلا v6_75 لا تُفشل المزامنة (توافق عقد v1)', async () => {
  const db = fakeDb({ ...SEED(), wb_gov_change_decisions_due: DUE() });
  const r = await call(mk(db, fakeFeed({ summaries: SUMS })), 'cron');
  assert.equal(r.status, 200);
  assert.equal(r.body.n_ok, 1);
  assert.equal(r.body.skipped, true);
  const db2 = fakeDb(SEED(), { failTable: 'wb_gov_change_decisions_due' });
  const r2 = await call(mk(db2, fakeFeed({ summaries: SUMS })), 'cron');
  assert.equal(r2.status, 200);
  assert.equal(r2.body.skipped, true);
});

test('RD-2: ترحيل v6_75 يرسل المعتمد غير المُبطَل للمربوط فقط، ويجمّد أمر التغيير', () => {
  const sql = read('supabase/migrations/v6_75_gov_change_decisions.sql');
  assert.match(sql, /CREATE OR REPLACE VIEW public\.wb_gov_change_decisions_due/);
  assert.match(sql, /l\.status = 'linked'/);
  assert.match(sql, /d\.change_verdict = 'approved'/);
  assert.match(sql, /s\.supersedes_id = d\.id/);
  assert.match(sql, /NEW\.ruya_change_order_id := OLD\.ruya_change_order_id/);
  assert.match(sql, /GRANT SELECT ON public\.wb_gov_change_decisions_due TO service_role/);
  assert.doesNotMatch(sql, /wb_gov_change_decisions_due TO authenticated/);
});

/* ─── v6.76: أوامر التغيير (ذاكرة مؤقتة) واستيراد المخاطر (RD-1) ─── */
const RK1 = 'aaaaaaaa-0000-4000-8000-000000000001', RK2 = 'aaaaaaaa-0000-4000-8000-000000000002', RK3 = 'aaaaaaaa-0000-4000-8000-000000000003', RK4 = 'aaaaaaaa-0000-4000-8000-000000000004';
const RISKS = () => [
  { id: RK1, project_id: P1, gov_item_id: 'w1', title: 'تأخر التوريد', description: 'المورد الرئيسي', probability: 'high', impact: 'very_high', status: 'mitigating', mitigation_plan: 'مورد بديل', owner: 'سارة' },
  { id: RK2, project_id: P2, gov_item_id: 'w9', title: 'تعارض', probability: 'low', impact: 'low', status: 'open' },        /* «رؤية» تذكر عملاً آخر */
  { id: RK3, project_id: null, portfolio_id: 'pf', gov_org_id: 'o1', title: 'خطر محفظة', probability: 'medium', impact: 'medium', status: 'open' },
  { id: RK4, project_id: '44444444-4444-4444-8444-444444444444', gov_item_id: 'wa', title: 'عمل مؤرشف', probability: 'high', impact: 'high', status: 'open' },
];
const COS = () => [
  { id: CO1, project_id: P1, gov_item_id: 'w1', description: 'إضافة نطاق', change_type: 'scope_addition', amount_impact: 50000, duration_impact: 10, status: 'proposed', gov_decision_id: null, created_at: '2026-11-01T00:00:00Z' },
  { id: CO2, project_id: P2, gov_item_id: 'w2', description: 'تمديد', change_type: 'timeline', amount_impact: 0, duration_impact: 30, status: 'approved', gov_decision_id: 'dec9', created_at: '2026-11-02T00:00:00Z' },
];

test('v6.76: أوامر التغيير تُخزَّن للعمل المربوط بختم as_of، وما اختفى من «رؤية» يُحذف', async () => {
  const db = fakeDb({ ...SEED(), wb_ruya_change_orders: [{ id: 'ffffffff-0000-4000-8000-000000000009', item_id: 'w1', as_of: 'x' }] });
  const r = await call(mk(db, fakeFeed({ summaries: SUMS, changeOrders: COS() })), 'cron');
  assert.equal(r.status, 200);
  assert.equal(r.body.n_co, 2);
  const rows = db.T.wb_ruya_change_orders.sort((a, b) => a.item_id.localeCompare(b.item_id));
  assert.deepEqual(rows.map(c => [c.id, c.item_id, c.duration_impact, c.status]), [[CO1, 'w1', 10, 'proposed'], [CO2, 'w2', 30, 'approved']]);
  assert.equal(rows[0].as_of, new Date(NOW).toISOString());
});

test('v6.76: المخاطر تُستورد مرة واحدة للعمل المربوط الحي بمفردات الحوكمة، ولا يُكتب فوق ما حرّرته', async () => {
  const db = fakeDb(SEED());
  const svc = mk(db, fakeFeed({ summaries: SUMS, risks: RISKS() }));
  const r = await call(svc, 'cron');
  assert.equal(r.status, 200);
  assert.equal(r.body.n_risk_new, 1);
  assert.equal(r.body.n_risk_skipped, 3);   /* تعارض العمل، خطر محفظة بلا عمل، عمل مؤرشف */
  const [k] = db.T.wb_risks;
  assert.deepEqual({ item: k.item_id, l: k.likelihood, i: k.impact, s: k.status, src: k.source, id: k.ruya_risk_id, o: k.owner_name },
    { item: 'w1', l: 4, i: 5, s: 'treating', src: 'ruya', id: RK1, o: 'سارة' });
  assert.match(k.mitigation, /مورد بديل/);
  db.T.wb_risks[0].title = 'حرّرته الحوكمة'; db.T.wb_risks[0].likelihood = 1;
  const r2 = await call(svc, 'cron');
  assert.equal(r2.body.n_risk_new, 0);
  assert.equal(db.T.wb_risks.length, 1);
  assert.equal(db.T.wb_risks[0].title, 'حرّرته الحوكمة');
  assert.equal(db.T.wb_risks[0].likelihood, 1);
});

test('v6.76: «رؤية» بلا change_orders أو risks لا تُفشل المزامنة', async () => {
  const db = fakeDb(SEED());
  const r = await call(mk(db, fakeFeed({ summaries: SUMS })), 'cron');
  assert.equal(r.status, 200);
  assert.equal(r.body.co_skipped, true);
  assert.equal(r.body.risk_skipped, true);
  const db2 = fakeDb(SEED(), { failTable: 'wb_ruya_change_orders' });
  const r2 = await call(mk(db2, fakeFeed({ summaries: SUMS, changeOrders: COS() })), 'cron');
  assert.equal(r2.status, 200);
  assert.equal(r2.body.co_skipped, true);
});

test('v6.76: الترحيل — المصدر والمعرّف الفريد والتجميد، والذاكرة بلا مبلغ، والعرض يستبعد النتائج النهائية', () => {
  const sql = read('supabase/migrations/v6_76_ruya_risks_import.sql');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'gov'/);
  assert.match(sql, /UNIQUE \(ruya_risk_id\)/);
  assert.match(sql, /NEW\.ruya_risk_id := OLD\.ruya_risk_id/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.wb_ruya_change_orders/);
  assert.doesNotMatch(sql.match(/GRANT SELECT \(([^)]*)\) ON public\.wb_ruya_change_orders TO authenticated/)[1], /amount_impact/);
  assert.match(sql, /public\.wb_has_finance\(\)/);
  assert.match(sql, /CREATE OR REPLACE VIEW public\.wb_gov_change_decisions_due/);
  for (const t of ['already_decided', 'item_mismatch', 'not_linked', 'bad_decision', 'not_found']) assert.match(sql, new RegExp(`'${t}'`));
  assert.doesNotMatch(sql, /wb_gov_change_decisions_due TO authenticated/);
});
