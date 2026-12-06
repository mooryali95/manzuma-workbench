/* tests/snap-migration.test.mjs — م6 «الانتقال والتصدير ودون اتصال» (v6_90، baseline-model، snap-export-model، الطابور) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const B = await import('../js/baseline-model.js');
const X = await import('../js/snap-export-model.js');
const M = await import('../js/outbox-model.js');
const { Outbox, applyEntry } = await import('../js/outbox.js');
const { OutboxAdapter } = await import('../js/data/outbox-adapter.js');
const { LocalAdapter } = await import('../js/data/local-adapter.js');

const sql = readFileSync(new URL('../supabase/migrations/v6_90_snap_legacy_import.sql', import.meta.url), 'utf8');
const HEX = (c) => c.repeat(64);

/* نسخة قديمة بشكل store.full: مجلس، محفظة، خطان (أحدهما بلا مجلس)، أعمال ومراحل (إحداها بالمفتاح القديم project_id) */
const LEGACY = {
  councils: [{ id: 'c1', name_ar: 'مجلس قديم' }],
  portfolios: [{ id: 'pf1', council_id: 'c1', name_ar: 'محفظة' }],
  concepts: [{ id: 'k1', council_id: 'c1', portfolio_id: 'pf1', name: 'خط', _x: 1 }, { id: 'k9', council_id: null, name: 'بلا مجلس' }],
  projects: [{ id: 'w1', name: 'عمل', parent_id: 'k1', updated_at: 'x' }, { id: 'w8', name: 'محذوف', parent_id: 'k1', is_active: false }],
  products: [{ id: 'w9', name: 'منتج', parent_id: 'k9' }],
  project_phases: [{ id: 'ph1', item_id: 'w1', status: 'active', end_date: '2026-02-01' }, { id: 'ph2', project_id: 'w9', status: 'completed' }]
};

/* ─── الترحيل (SQL) ─── */
test('v6_90: الدوال الداخلية مغلقة، والمالك وحده يرحّل ويستكمل، والطابور بفحص القدرة', () => {
  assert.match(sql, /^BEGIN;/m); assert.match(sql, /^COMMIT;/m);
  for (const f of ['wb_snap_commit_tmp(text, text, text, text, text, jsonb, text, text, uuid, timestamptz, timestamptz)',
    'wb_snap_legacy_fill(jsonb, text, text)', 'wb_snap_seal_fin_hist(uuid, boolean)', 'wb_snap_legacy_row(jsonb)', 'wb_snap_num(jsonb)',
    'wb_snap_owner_or_console()'])
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${f} FROM public, anon, authenticated`), f);
  for (const f of ['wb_snap_import_legacy()', 'wb_snap_backfill_fin()', 'wb_snap_capture_queued(text, text, text, text, timestamptz, text)']) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${f} FROM public, anon;`), f);
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION public.${f} TO authenticated`), f);
  }
  assert.match(sql, /wb_snap_import_legacy\(\)[\s\S]*?IF NOT public\.wb_snap_owner_or_console\(\)/);
  assert.match(sql, /wb_snap_backfill_fin\(\)[\s\S]*?IF NOT public\.wb_snap_owner_or_console\(\)/);
  assert.match(sql, /session_user IN \('postgres', 'supabase_admin'\)/, 'محرّر SQL وحده بلا مستخدم');
  assert.match(sql, /wb_snap_capture_queued[\s\S]*?wb_has_cap\(p_scope_type, v_sid, 'snapshot\.capture'\)/);
});

test('v6_90: الترحيل متكرر بأمان، بتاريخه الأصلي، ولا يُعتمد خطاً تلقائياً', () => {
  assert.match(sql, /s\.kind = 'migrated' AND \(s\.trigger_ref ->> 'legacy_id'\) = b\.id AND s\.scope_id = c/);
  assert.match(sql, /coalesce\(b\.created_at, now\(\)\)\);/, 'taken_at = تاريخ الخط القديم');
  assert.match(sql, /to_regclass\('public\.wb_baselines'\) IS NULL/);
  assert.doesNotMatch(sql, /INSERT INTO\s+(public\.)?wb_baseline\b/, 'لا اعتماد تلقائي');
  assert.doesNotMatch(sql, /(DELETE FROM|DROP TABLE|TRUNCATE)\s+(public\.)?wb_baselines/, 'القديم لا يُحذف في م6');
  assert.match(sql, /CREATE INDEX IF NOT EXISTS wb_snap_legacy_idx/);
});

test('v6_90: المالية من wb_fin_history حتى وقت اللقطة، بالريال، ولا اتصال بـ«رؤية»', () => {
  assert.match(sql, /hh\.as_of <= v_at ORDER BY hh\.as_of DESC/);
  assert.match(sql, /coalesce\(h\.payload ->> 'currency', 'SAR'\) = 'SAR'/);
  assert.match(sql, /'source', 'history'/);
  assert.match(sql, /IF v_n = 0 AND NOT p_allow_empty THEN RETURN 0/, 'لا ختم فارغ للاستكمال');
  assert.doesNotMatch(sql, /http|net\.http|ruya-sync|ruya_api/i);
});

test('v6_90: الالتقاط المؤجّل بمدى زمني ومفتاح يمنع التكرار', () => {
  assert.match(sql, /p_requested_at > now\(\) \+ interval '5 minutes' OR p_requested_at < now\(\) - interval '30 days'/);
  assert.match(sql, /v_ref !~ '\^\[A-Za-z0-9_-\]\{6,64\}\$'/);
  assert.match(sql, /\(w\.trigger_ref ->> 'client_ref'\) = v_ref[\s\S]*?w\.taken_by = v_uid/);
  assert.match(sql, /'manual',\s+jsonb_build_object\('client_ref', v_ref, 'queued', true\), v_uid, p_requested_at\)/);
  assert.match(sql, /PERFORM public\.wb_snap_seal_fin\(\(v ->> 'id'\)::uuid\)/);
});

/* ─── النماذج النقية ─── */
test('legacyCouncils: الحية وخطوطها، والخط بلا مجلس للافتراضي', () => {
  assert.deepEqual(B.legacyCouncils(LEGACY, 'c0'), ['c0', 'c1']);
  assert.deepEqual(B.legacyCouncils({ councils: [{ id: 'x', deleted_at: 'y' }] }, 'c0'), []);
  assert.deepEqual(B.legacyCouncils(null, 'c0'), []);
});

test('legacyState + buildMembers: شجرة المجلس كما في الخادم (المحذوف خارج، المرحلة القديمة تحت عملها، الحقول المشتقة خارج)', () => {
  const m = B.buildMembers(B.legacyState(LEGACY, 'c1'), 'council', 'c1', { defaultCouncil: 'c1' });
  const keys = m.map(x => x.key).sort();
  assert.deepEqual(keys, ['concept:k1', 'concept:k9', 'council:c1', 'item:w1', 'item:w9', 'phase:ph1', 'phase:ph2', 'portfolio:pf1']);
  assert.equal(m.find(x => x.key === 'item:w1').path, 'council:c1/portfolio:pf1/concept:k1/item:w1');
  assert.ok(!('_x' in m.find(x => x.key === 'concept:k1').data));
  assert.ok(!('updated_at' in m.find(x => x.key === 'item:w1').data));
  const live = B.legacyState({}, 'c7', { id: 'c7', name_ar: 'حي' });
  assert.equal(live.councils[0].name_ar, 'حي', 'الجذر من الحي إن غاب من النسخة');
  assert.equal(B.legacyState({}, 'c8').councils[0].id, 'c8');
});

test('finFromHistory: آخر صف حتى وقت اللقطة لكل عمل، بالريال، والأرقام النصية تُحوَّل', () => {
  const H = [
    { item_id: 'w1', as_of: '2026-02-15T00:00:00Z', ruya_project_id: 'p1', payload: { bac: '1000', pv: 500, ev: '400.5', cpi: 0.8, data_quality_flags: ['x'] } },
    { item_id: 'w1', as_of: '2026-05-15T00:00:00Z', payload: { bac: 2000 } },
    { item_id: 'w9', as_of: '2026-01-01T00:00:00Z', payload: { currency: 'USD', bac: 5 } },
    { item_id: 'zz', as_of: '2026-01-01T00:00:00Z', payload: { bac: 1 } }
  ];
  const r = B.finFromHistory(H, ['w1', 'w9'], '2026-03-01T09:00:00Z');
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].data.bac, r[0].data.pv, r[0].data.ev, r[0].data.eac, r[0].data.source], [1000, 500, 400.5, null, 'history']);
  assert.equal(r[0].data.ruya_project_id, 'p1');
  assert.equal(B.finFromHistory(H, ['w1'], '2026-06-01T00:00:00Z')[0].data.bac, 2000);
  assert.deepEqual([B.finNum('12'), B.finNum('1e3'), B.finNum(null), B.finNum(NaN)], [12, null, null, null]);
});

test('snapCause: المُرحَّلة والمطلوبة دون اتصال', () => {
  assert.equal(B.snapCause({ trigger_ref: { legacy_id: 'bl_1', legacy_name: 'قديم' } }), 'من خط أساس قديم «قديم»');
  assert.equal(B.snapCause({ trigger_ref: { client_ref: 'ob_x', queued: true } }), 'طُلبت دون اتصال');
});

test('toLegacyChanges: الشكل القديم لـ diffFromBaseline، صف واحد لكل عنصر', () => {
  const a = [{ entity: 'item', row_id: 'w1', path: 'council:c1/item:w1', parent_id: 'c1', data: { id: 'w1', entity_type: 'منتج', status: 'a' } },
    { entity: 'concept', row_id: 'k1', path: 'council:c1/concept:k1', parent_id: 'c1', data: { id: 'k1' } }];
  const b = [{ entity: 'item', row_id: 'w1', path: 'council:c1/concept:k2/item:w1', parent_id: 'k2', data: { id: 'w1', entity_type: 'منتج', status: 'b' } },
    { entity: 'phase', row_id: 'p1', path: 'x', parent_id: 'w1', data: { id: 'p1' } }];
  const ch = B.toLegacyChanges(B.diffMembers(a, b, { live: true }).rows);
  const by = Object.fromEntries(ch.map(c => [`${c.table}:${c.id}`, c.kind]));
  assert.deepEqual(by, { 'products:w1': 'modify', 'concepts:k1': 'remove', 'project_phases:p1': 'add' });
  assert.equal(ch.filter(c => c.id === 'w1').length, 1, 'المنقول والمتغيّر صف واحد');
});

/* ─── التصدير ─── */
test('التصدير: الختم يحمل بصمة الطرفين والتاريخين، والحالي بلا بصمة مختلقة', () => {
  const a = { id: 's1', name: 'الخط', taken_at: '2026-03-01T09:00:00Z', content_hash: HEX('a') };
  const b = { id: 's2', name: 'لاحقة', taken_at: '2026-04-01T09:00:00Z', content_hash: HEX('b') };
  const now = new Date('2026-12-06T10:00:00Z');
  const st = Object.fromEntries(X.exportStamp({ a, b, now }));
  assert.equal(st['بصمة «أ» (SHA-256)'], HEX('a'));
  assert.equal(st['بصمة «ب» (SHA-256)'], HEX('b'));
  assert.match(st['صُدّر في'], /2026.*هـ/, 'ميلادي ثم هجري');
  assert.equal(Object.fromEntries(X.exportStamp({ a, bIsLive: true, now }))['بصمة «ب» (SHA-256)'], X.LIVE_NO_HASH);
  assert.equal(X.compareCsvName(a, b, false, now), 'compare-aaaaaaaa-bbbbbbbb-2026-12-06.csv');
});

test('CSV المقارنة: BOM، الختم في الرأس والذيل، حماية من حقن الصيغ، وبلا مبالغ', () => {
  const a = { name: 'الخط', taken_at: '2026-03-01T09:00:00Z', content_hash: HEX('c') };
  const rows = [{ kind: 'changed', entity: 'item', row_id: 'w1', path: 'p', fields: [{ field: 'name', old: 'a', new: '=HYPERLINK("x")' }],
    a: { data: { name: 'عمل', bac: 999 } }, b: { data: { name: 'عمل', bac: 777 } } },
  { kind: 'added', entity: 'phase', row_id: 'ph', path: 'q', fields: [], a: null, b: { data: { name: 'مرحلة' } } }];
  const csv = X.compareCsv({ a, bIsLive: true, rows, sv: [{ name: 'م', base: { end: '2026-01-01' }, cur: { end: null }, finish_var: null }], now: new Date('2026-12-06T10:00:00Z') });
  assert.ok(csv.startsWith('﻿'));
  assert.equal(csv.split(HEX('c')).length - 1, 2, 'البصمة في الرأس والذيل');
  assert.match(csv, /'=HYPERLINK/);
  assert.doesNotMatch(csv, /999|777/, 'لا مبالغ');
  assert.match(csv, /مضاف,مرحلة,مرحلة,q,,,/);
  assert.match(csv, /م,—,2026-01-01,—,—,—/, 'ما لا يُعرف «—»');
});

/* ─── المحوّل المحلي: الترحيل والاستكمال والالتقاط المؤجّل ─── */
function seed(extra = {}) {
  for (const k of Object.keys(mem)) delete mem[k];
  mem.manzuma_wb_v4 = JSON.stringify({
    councils: [{ id: 'c1', name_ar: 'مجلس', org_id: 'o1' }], portfolios: [], concepts: [{ id: 'k1', council_id: 'c1', name: 'خط حي' }],
    products: [], initiatives: [], projects: [{ id: 'w1', name: 'عمل', parent_id: 'k1' }], project_phases: [],
    baselines: [{ id: 'bl_1', name: 'قديم', description: 'وصف', created_at: '2026-03-01T09:00:00.000Z', snapshot_data: LEGACY },
      { id: 'bl_2', name: 'فارغ', created_at: '2026-04-01T09:00:00.000Z', snapshot_data: { councils: [] } }],
    fin_history: [{ item_id: 'w1', as_of: '2026-02-15T00:00:00Z', ruya_project_id: 'p1', payload: { bac: 1000 } }], ...extra });
}
const store = () => JSON.parse(mem.manzuma_wb_v4);

test('المحلي: الترحيل لقطة «مُرحَّلة» بتاريخها ومالية سجلها، ومتكرر بأمان، وللمالك وحده', async () => {
  seed();
  const ad = new LocalAdapter();
  const r = await ad.importLegacyBaselines();
  assert.deepEqual({ ...r }, { legacy: 2, imported: 1, skipped: 0, empty: 0, fin_rows: 1 });
  const snap = store().snaps.find(s => s.kind === 'migrated');
  assert.equal(snap.taken_at, '2026-03-01T09:00:00.000Z');
  assert.equal(snap.scope_id, 'c1');
  assert.equal(snap.trigger_ref.legacy_id, 'bl_1');
  assert.equal(snap.rollup.phases_late, 1, 'التأخر بيوم الالتقاط لا بيوم الترحيل');
  assert.equal(store().snap_fin.find(f => f.snap_id === snap.id).data.bac, 1000);
  assert.equal((await ad.verifySnapshot(snap.id)).ok, true);
  assert.equal((await ad.verifySnapshotFin(snap.id)).ok, true);
  assert.deepEqual({ ...(await ad.importLegacyBaselines()) }, { legacy: 2, imported: 0, skipped: 1, empty: 0, fin_rows: 0 });
  mem['mw-local-access'] = JSON.stringify({ role: 'member', rows: [] });
  await assert.rejects(ad.importLegacyBaselines(), /للمالك وحده/);
  await assert.rejects(ad.backfillSnapFin(), /للمالك وحده/);
});

test('المحلي: الاستكمال يختم من السجل ما لا ختم له وله سجل، ولا يختم فارغاً', async () => {
  seed();
  const ad = new LocalAdapter();
  const s = store();
  s.snaps = [{ id: 'old', scope_type: 'council', scope_id: 'c1', taken_at: '2026-03-01T00:00:00Z', kind: 'manual' },
    { id: 'early', scope_type: 'council', scope_id: 'c1', taken_at: '2026-01-01T00:00:00Z', kind: 'manual' }];
  s.snap_members = [{ snap_id: 'old', entity: 'item', row_id: 'w1', council_id: 'c1' }, { snap_id: 'early', entity: 'item', row_id: 'w1', council_id: 'c1' }];
  mem.manzuma_wb_v4 = JSON.stringify(s);
  assert.deepEqual({ ...(await ad.backfillSnapFin()) }, { snaps: 1, fin_rows: 1 });
  assert.deepEqual(store().snap_fin_seal.map(z => z.snap_id), ['old'], 'ما قبل السجل بلا ختم');
  assert.deepEqual({ ...(await ad.backfillSnapFin()) }, { snaps: 0, fin_rows: 0 });
});

test('المحلي: الالتقاط المؤجّل بالحالة وقت التنفيذ، والمفتاح يمنع التكرار، والمدى محروس', async () => {
  seed();
  const ad = new LocalAdapter();
  const at = new Date(Date.now() - 3600e3).toISOString();
  const r1 = await ad.captureSnapshotQueued('council', 'c1', 'مؤجلة', null, at, 'ob_abc123');
  const r2 = await ad.captureSnapshotQueued('council', 'c1', 'مؤجلة', null, at, 'ob_abc123');
  assert.equal(r1.replayed, false); assert.equal(r2.replayed, true); assert.equal(r1.id, r2.id);
  const head = store().snaps.find(s => s.id === r1.id);
  assert.equal(head.requested_at, at); assert.equal(head.trigger_ref.queued, true);
  assert.ok(head.taken_at > at, 'يُنفَّذ بوقت التنفيذ');
  await assert.rejects(ad.captureSnapshotQueued('council', 'c1', 'x', null, new Date(Date.now() - 40 * 86400e3).toISOString(), 'ob_zzz999'), /30 يوماً/);
  await assert.rejects(ad.captureSnapshotQueued('council', 'c1', 'x', null, at, 'a b'), /مفتاح/);
});

/* ─── الطابور ─── */
test('الطابور: الاقتراح والاعتماد والرفض والعتبات والترحيل حساسة؛ الالتقاط وحده يُطابَر', () => {
  for (const m of ['proposeBaseline', 'approveBaseline', 'rejectBaseline']) assert.equal(M.SENSITIVE_METHODS[m], 'baseline', m);
  assert.equal(M.SENSITIVE_METHODS.setVarianceTolerance, 'settings');
  assert.ok(M.SENSITIVE_METHODS.importLegacyBaselines && M.SENSITIVE_METHODS.backfillSnapFin);
  assert.equal(M.SENSITIVE_METHODS.captureSnapshot, undefined);
  assert.match(M.offlineError('baseline').message, /تحتاج اتصالاً/);
});

test('الطابور: الالتقاط دون اتصال طلبٌ لا لقطة، ويُعاد بمفتاحه ووقت طلبه؛ الاعتماد يُرفض', async () => {
  const calls = [];
  const remote = {
    captureSnapshot: async () => { throw Object.assign(new Error('Failed to fetch'), { status: 0 }); },
    captureSnapshotQueued: async (...a) => { calls.push(a); return { id: 'snap_1', replayed: false }; },
    approveBaseline: async () => ({ ok: true })
  };
  const o = new Outbox({ memory: true });
  await o.open('u');
  const ad = new OutboxAdapter(remote, o, { userId: 'u' });
  ad.netDown = true;
  const r = await ad.captureSnapshot('council', 'c1', 'دون اتصال', null);
  assert.equal(r.queued, true); assert.equal(r.id, null);
  assert.equal(o.count(), 1);
  const e = o.list()[0];
  assert.equal(e.op, 'snap_capture');
  assert.equal(e.payload.client_ref, e.key);
  assert.throws(() => ad.approveBaseline('b1'), /تحتاج اتصالاً/);
  const out = await applyEntry(remote, e);
  assert.equal(out.ok, true);
  assert.deepEqual(calls[0], ['council', 'c1', 'دون اتصال', null, e.payload.requested_at, e.key]);
  assert.deepEqual(await applyEntry({}, e), { failed: 'الالتقاط المؤجّل غير مدعوم' });
});
