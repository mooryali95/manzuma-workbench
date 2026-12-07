/* tests/health-seal.test.mjs — م7 «إغلاق المسار» (v6_91، health-seal، trend-model، council-exc، إزالة wb_baselines) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const T = await import('../js/trend-model.js');
const H = await import('../js/health-seal.js');
const M = await import('../js/outbox-model.js');
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const root = new URL('..', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const sql = read('supabase/migrations/v6_91_snap_health_seal.sql');

/* ─── الترحيل ─── */
test('v6_91: يزيل wb_baselines بشرط فراغه وديناميكياً، ويزيل الترحيل القديم، والختم إلحاق فقط', () => {
  assert.match(sql, /^BEGIN;/m); assert.match(sql, /^COMMIT;/m);
  assert.match(sql, /EXECUTE 'SELECT EXISTS \(SELECT 1 FROM public\.wb_baselines\)'/, 'الحارس ديناميكي (يعمل بعد الإزالة)');
  assert.match(sql, /RAISE EXCEPTION 'wb_baselines ليس فارغاً/);
  assert.ok(sql.indexOf('RAISE EXCEPTION \'wb_baselines') < sql.indexOf('DROP TABLE IF EXISTS public.wb_baselines'), 'الحارس قبل الحذف');
  for (const f of ['wb_snap_import_legacy()', 'wb_snap_legacy_fill(jsonb, text, text)', 'wb_snap_legacy_row(jsonb)'])
    assert.ok(sql.includes(`DROP FUNCTION IF EXISTS public.${f}`), f);
  assert.doesNotMatch(sql, /DROP FUNCTION IF EXISTS public\.wb_snap_(seal_fin_hist|backfill_fin|owner_or_console)/, 'الاستكمال باقٍ');
  for (const t of ['wb_snap_health', 'wb_snap_health_seal']) {
    assert.match(sql, new RegExp(`BEFORE UPDATE OR DELETE ON public\\.${t}\\s+FOR EACH ROW EXECUTE FUNCTION public\\.wb_snap_append_only`));
    assert.match(sql, new RegExp(`BEFORE TRUNCATE ON public\\.${t}`));
  }
  assert.match(sql, /REVOKE ALL ON public\.wb_snap_health, public\.wb_snap_health_seal FROM public, anon, authenticated/);
  for (const f of ['wb_snap_seal_health(uuid, jsonb, text)', 'wb_snap_health_prev(timestamptz, int)']) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${f} FROM public, anon;`), f);
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION public.${f} TO authenticated`), f);
  }
  assert.match(sql, /interval '36 hours'/);
  assert.match(sql, /s\.kind = 'migrated'/, 'لا ختم للمُرحَّلة');
  assert.match(sql, /wb_has_cap\(s\.scope_type, s\.scope_id, 'snapshot\.capture'\)/);
  assert.match(sql, /m\.entity = 'item'/, 'أعمال اللقطة وحدها');
});

test('الواجهة بلا wb_baselines: لا قراءة ولا كتابة له في الخادم، ولا setBaseline', () => {
  const sb = read('js/data/supabase-adapter.js'), st = read('js/store.js');
  assert.doesNotMatch(sb, /from\('wb_baselines'\)/);
  assert.doesNotMatch(sb, /wb_snap_import_legacy/);
  assert.doesNotMatch(st, /setBaseline\(|adapter\.saveBaseline|getBaseline\(/);
  assert.ok(!('saveBaseline' in M.SENSITIVE_METHODS) && M.SENSITIVE_METHODS.sealSnapHealth === 'other');
});

/* ─── الدوال النقية ─── */
test('verdictRows: أعمال فقط، بلا تكرار، والغائب حياً يُترك', () => {
  const raw = new Map([['a', { id: 'a' }], ['b', { id: 'b' }]]);
  const rows = H.verdictRows([{ entity: 'item', row_id: 'a' }, { entity: 'phase', row_id: 'b' }, { entity: 'item', row_id: 'a' },
    { entity: 'item', row_id: 'z' }, { entity: 'item', row_id: 'b' }], (id) => raw.get(id), (r) => (r.id === 'a' ? 'late' : 'on_track'));
  assert.deepEqual(rows, [{ item_id: 'a', verdict: 'late' }, { item_id: 'b', verdict: 'on_track' }]);
});

test('countHealthWas: المختوم يُعدّ، والمُنشأ بعد الختم لا، والقديم الغائب ← null (لا تخمين)', () => {
  const prev = T.prevMap([{ item_id: 'a', verdict: 'late', sealed_at: '2026-11-30T08:00:00Z' },
    { item_id: 'b', verdict: 'on_track', sealed_at: '2026-11-29T08:00:00Z' }]);
  assert.equal(prev.at, Date.parse('2026-11-30T08:00:00Z'), 'أحدث وقت ختم');
  assert.equal(T.countHealthWas([{ id: 'a' }, { id: 'b' }], 'late', prev), 1);
  assert.equal(T.countHealthWas([{ id: 'a' }, { id: 'n', created_at: '2026-12-01T00:00:00Z' }], 'late', prev), 1, 'الجديد لم يكن');
  assert.equal(T.countHealthWas([{ id: 'a' }, { id: 'o', created_at: '2026-11-01T00:00:00Z' }], 'late', prev), null, 'قديم غائب');
  assert.equal(T.countHealthWas([{ id: 'a' }, { id: 'x' }], 'late', prev), null, 'بلا تاريخ');
  assert.equal(T.countHealthWas([{ id: 'a' }], 'late', T.prevMap([])), null, 'بلا ختم');
  assert.equal(T.countHealthWas([{ id: 'a' }], 'late', null), null);
  const tr = T.dashTrend('late', 3, T.countHealthWas([{ id: 'a' }, { id: 'b' }], 'late', prev));
  assert.equal(tr.dir, 'up'); assert.equal(tr.tone, 'worse');
});

/* ─── المحوّل المحلي ─── */
function seed() {
  for (const k of Object.keys(mem)) delete mem[k];
  mem.manzuma_wb_v4 = JSON.stringify({
    councils: [{ id: 'c1', name_ar: 'مجلس', org_id: 'o1' }, { id: 'c2', name_ar: 'مجلس 2', org_id: 'o1' }], portfolios: [],
    concepts: [{ id: 'k1', council_id: 'c1', name: 'خط' }, { id: 'k2', council_id: 'c2', name: 'خط 2' }],
    products: [], initiatives: [], project_phases: [],
    projects: [{ id: 'w1', name: 'عمل', parent_id: 'k1' }, { id: 'w2', name: 'عمل 2', parent_id: 'k1' }, { id: 'w3', name: 'آخر', parent_id: 'k2' }] });
}

test('المحلي: الختم مرة واحدة لأعمال اللقطة، والقديمة والمُرحَّلة تُرفض، والسابق أقرب ختم لكل مجلس', async () => {
  seed();
  const ad = new LocalAdapter();
  const s1 = await ad.captureSnapshot('council', 'c1', 'أ');
  await assert.rejects(ad.sealSnapHealth(s1.id, [], 'BAD RULE'), /إصدار القاعدة/);
  const r = await ad.sealSnapHealth(s1.id, [{ item_id: 'w1', verdict: 'late' }, { item_id: 'w1', verdict: 'on_track' },
    { item_id: 'w3', verdict: 'late' }, { item_id: 'w2', verdict: 'bogus' }, { item_id: 'w2', verdict: 'at_risk' }], 'h1');
  assert.equal(r.sealed, true); assert.equal(r.n, 2);
  const again = await ad.sealSnapHealth(s1.id, [{ item_id: 'w2', verdict: 'late' }], 'h1');
  assert.equal(again.sealed, false); assert.equal(again.exists, true);
  const db = JSON.parse(mem.manzuma_wb_v4);
  assert.deepEqual(db.snap_health.map(h => [h.item_id, h.verdict]), [['w1', 'late'], ['w2', 'at_risk']], 'الأول للمكرر، ولا عمل من خارج اللقطة');

  /* لقطة قديمة: لا ختم بعد 36 ساعة */
  const old = db.snaps.find(x => x.id === s1.id);
  db.snaps.push({ ...old, id: 'old', taken_at: new Date(Date.now() - 40 * 3600e3).toISOString() });
  db.snaps.push({ ...old, id: 'mig', kind: 'migrated' });
  mem.manzuma_wb_v4 = JSON.stringify(db);
  await assert.rejects(ad.sealSnapHealth('old', [], 'h1'), /36 ساعة/);
  await assert.rejects(ad.sealSnapHealth('mig', [], 'h1'), /36 ساعة/);

  const prev = await ad.listHealthPrev(new Date().toISOString(), 2);
  assert.deepEqual(prev.map(p => [p.council_id, p.item_id, p.verdict]), [['c1', 'w1', 'late'], ['c1', 'w2', 'at_risk']]);
  assert.equal((await ad.listHealthPrev(new Date(Date.now() - 7 * 864e5).toISOString(), 2)).length, 0, 'لا ختم قبل أسبوع');
  await assert.rejects(ad.listHealthPrev(new Date().toISOString(), 9), /المدى/);
});

test('sealSnapshot: يحسب الحكم بعد تحميل الخطط ويختمه بالقاعدة الحالية', async () => {
  seed();
  const ad = new LocalAdapter();
  const s1 = await ad.captureSnapshot('council', 'c1', 'أ');
  const full = JSON.parse(mem.manzuma_wb_v4);
  let loaded = 0;
  const store = { adapter: ad, full, plans: new Map(), loadPlans: async () => { loaded++; }, loadPlanData: async () => { loaded++; },
    loadPlanSignals: async () => { loaded++; }, life: null };
  const r = await H.sealSnapshot(store, s1.id);
  assert.equal(loaded, 3, 'الخطط قبل الحكم');
  assert.equal(r.sealed, true);
  const db = JSON.parse(mem.manzuma_wb_v4);
  assert.equal(db.snap_health_seal[0].rule, H.HEALTH_RULE);
  assert.deepEqual(db.snap_health.map(h => h.item_id).sort(), ['w1', 'w2']);
  assert.ok(db.snap_health.every(h => ['late', 'at_risk', 'on_track', 'noplan', 'paused'].includes(h.verdict)));
});

test('بطاقة «خارج التسامح»: بلا خط لا شيء، وبلا استثناء رسالة سليمة، والمالية لمن يملكها فقط', async () => {
  const C = await import('../js/views/council-exc.js');
  assert.equal(await C.councilExceptions({ cmp: null, councilId: 'c1' }), null);
  assert.equal(C.councilExcHtml(null), '');
  const b = { snap_id: 's', seq: 1, approved_at: '2026-11-01T00:00:00Z' };
  assert.match(C.councilExcHtml({ baseline: b, ex: [] }), /data-dash-exc="0"[\s\S]*لا عمل خارج التسامح/);
  const many = Array.from({ length: 7 }, (_, i) => ({ item_id: 'w' + i, name: 'عمل ' + i, reasons: [{ kind: 'slip', value: 40, tone: 'red' }] }));
  const html = C.councilExcHtml({ baseline: b, ex: many });
  assert.match(html, /data-dash-exc="7"/);
  assert.equal((html.match(/data-dash-exc-item=/g) || []).length, 5);
  assert.match(html, /و2 غيرها/);
  assert.match(html, /BL1/);
  assert.match(html, /#compare\?cmp=s\.\.live/);
  let finAsked = 0;
  const store = { councilId: 'c1', canFinance: false, full: {}, cmp: { councilId: 'c1', baseline: b, rows: [] },
    adapter: { listVarianceTolerance: async () => [], getSnapshotFin: async () => { finAsked++; return []; } } };
  const r = await C.councilExceptions(store);
  assert.deepEqual(r.ex, []);
  assert.equal(finAsked, 0, 'بلا «المالية» لا طلب للمالية');
});
