/* R9 · SEC-1/2/3/6 (WP4) و R13 · R14 · GW-09 (WP8): اختبار لكل مسار */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

/* ─── SEC-1: سياسة الربط ─── */
test('SEC-1: wb_finance_links_read تتطلب wb_has_finance()، و«الحالة فقط» بلا معرّف رؤية', () => {
  const sql = read('supabase/migrations/v6_73_B_finance_links_policy.sql');
  assert.match(sql, /CREATE POLICY wb_finance_links_read[\s\S]*?USING \(public\.wb_has_finance\(\) AND public\.wb_can_see_council/);
  assert.match(sql, /DROP POLICY IF EXISTS wb_finance_links_read/);   /* متكرر بأمان */
  const fn = sql.match(/FUNCTION public\.wb_finance_link_status\(\)[\s\S]*?\$\$;/)[0];
  assert.match(fn, /RETURNS TABLE \(item_id text, status text\)/);
  assert.doesNotMatch(fn, /ruya_project_id|score/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.wb_finance_link_status\(\) FROM PUBLIC, anon/);
});

test('SEC-1: المحوّل يدمج «الحالة فقط» دون معرّف رؤية، وصفوف المالية تبقى كما هي', async () => {
  const { mergeLinkStatus } = await import('../js/data/supabase-adapter.js');
  const full = [{ item_id: 1, status: 'linked', ruya_project_id: 'r1', score: 0.9 }];
  assert.deepEqual(mergeLinkStatus(full, [{ item_id: '1', status: 'linked' }]), [{ item_id: '1', status: 'linked', ruya_project_id: 'r1', score: 0.9 }]);
  const only = mergeLinkStatus([], [{ item_id: 2, status: 'linked' }, { item_id: 3, status: 'no_finance' }]);
  assert.equal(only.length, 2);
  assert.ok(only.every(r => r.ruya_project_id === null && r.status_only && !('score' in r)));
});

/* ─── SEC-2/3: مسح بيانات الجهاز ─── */
test('SEC-2: snapshotStale — مستخدم آخر، أو سُحبت «المالية»، أو بلا مستخدم', async () => {
  const { snapshotStale } = await import('../js/offline.js');
  const snap = { user: { id: 'u1' }, canFinance: true };
  assert.equal(snapshotStale(null, { user: { id: 'u1' } }), false);
  assert.equal(snapshotStale(snap, null), true);
  assert.equal(snapshotStale(snap, { user: { id: 'u2' }, canFinance: true }), true);
  assert.equal(snapshotStale(snap, { user: { id: 'u1' }, canFinance: false }), true);   /* سحب المالية */
  assert.equal(snapshotStale(snap, { user: { id: 'u1' }, canFinance: true }), false);
  assert.equal(snapshotStale({ ...snap, canFinance: false }, { user: { id: 'u1' }, canFinance: false }), false);
});

test('SEC-2: wipeSwData يطلب من عامل الخدمة مسح البيانات ويحذف مخازن mi-data*', async () => {
  const { wipeSwData } = await import('../js/offline.js');
  const posted = [], deleted = [];
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: { controller: { postMessage: (m) => posted.push(m) } } } });
  globalThis.caches = { keys: async () => ['mi-6.72.0', 'mi-libs-v1', 'mi-data-x'], delete: async (k) => { deleted.push(k); return true; } };
  try {
    await wipeSwData();
    assert.deepEqual(posted, [{ type: 'wipe-data' }]);
    assert.deepEqual(deleted, ['mi-data-x']);   /* الملفات الثابتة والمكتبات تبقى */
  } finally {
    delete globalThis.caches;
    if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav); else delete globalThis.navigator;
  }
});

test('SEC-2: sw.js يستقبل wipe-data ويُبقي ASSETS فقط', () => {
  const sw = read('sw.js');
  const h = sw.match(/addEventListener\('message'[\s\S]*?\n\}\);/)[0];
  assert.match(h, /wipe-data/);
  assert.match(h, /new Set\(ASSETS\)/);
  assert.match(h, /mi-data/);
});

test('SEC-2: تغيّر canFinance أثناء الجلسة يمسح قبل الحفظ، وعند الإقلاع reconcileSnapshot', () => {
  const off = read('js/offline.js');
  assert.match(off, /!auth\.canFinance && auth\._savedFinance\) await wipeDeviceData\(\)/);
  const app = read('js/app.js');
  assert.match(app, /reconcileSnapshot\(auth\)/);
  assert.match(app, /AuthManager\.wipeDevice = wipeLocalData/);
  assert.match(app, /async function wipeLocalData\(\)[\s\S]*?wipeDeviceData\(\)/);
});

function fakeClient() {
  const handlers = [];
  return { handlers, auth: { onAuthStateChange: (fn) => handlers.push(fn), signOut: async () => {} } };
}

test('SEC-3: SIGNED_OUT (تبويب آخر/انتهاء الجلسة) يمسح بيانات الجهاز قبل إبلاغ التطبيق', async () => {
  const { AuthManager } = await import('../js/auth.js');
  const order = [];
  AuthManager.wipeDevice = async () => { order.push('wipe'); };
  try {
    const c = fakeClient();
    const a = new AuthManager(c);
    a.user = { id: 'u1' }; a.role = 'viewer'; a.finance = true;
    a.onChange((ev) => order.push(ev));
    await c.handlers[0]('SIGNED_OUT');
    assert.deepEqual(order, ['wipe', 'SIGNED_OUT']);
    assert.equal(a.user, null); assert.equal(a.finance, false);
    order.length = 0;
    await c.handlers[0]('TOKEN_REFRESHED');
    assert.deepEqual(order, ['TOKEN_REFRESHED']);   /* غير الخروج لا يمسح */
  } finally { AuthManager.wipeDevice = null; }
});

test('SEC-3: signOut() يمسح بيانات الجهاز، وخطأ المسح لا يمنع الخروج', async () => {
  const { AuthManager } = await import('../js/auth.js');
  let n = 0;
  AuthManager.wipeDevice = async () => { n++; throw new Error('idb'); };
  try {
    const a = new AuthManager(fakeClient());
    a.user = { id: 'u1' }; a.finance = true;
    await a.signOut();
    assert.equal(n, 1); assert.equal(a.user, null); assert.equal(a.finance, false);
  } finally { AuthManager.wipeDevice = null; }
});

/* ─── SEC-6: الإشعار المنبثق لا يفسّر HTML ─── */
test('SEC-6: toast يكتب النص عبر textContent ولا يلمس innerHTML (XSS)', async () => {
  const made = [];
  const el = (tag) => {
    const e = { tag, children: [], dataset: {}, style: {}, className: '', attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); }, remove() {},
      querySelectorAll() { return []; } };
    let tc = '';
    Object.defineProperty(e, 'textContent', { get: () => tc, set: (v) => { tc = String(v); } });
    Object.defineProperty(e, 'innerHTML', { get: () => '', set: () => { throw new Error('innerHTML used'); } });
    made.push(e); return e;
  };
  const body = el('body');
  globalThis.document = { querySelector: () => null, createElement: el, body };
  globalThis.CSS = { escape: (s) => s };
  const realST = globalThis.setTimeout; globalThis.setTimeout = () => 0;
  try {
    const { toast, toastError, toastFail } = await import('../js/components/toast.js');
    const evil = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    const t = toast(evil, 'info');
    assert.equal(t.textContent, evil);                       /* نص حرفي، لا عناصر */
    assert.equal(t.children.length, 0);
    const k = toast(evil, 'warning', 100, { key: '"]<x>' });
    assert.equal(k.dataset.key, '"]<x>');
    const e = toastError('فشل: ' + evil);
    assert.ok(!e.children.length && typeof e.textContent === 'string');
    toastFail('الحفظ', { message: evil });
  } finally {
    globalThis.setTimeout = realST; delete globalThis.document; delete globalThis.CSS;
  }
});

/* ─── R13: الإبطال online فقط ─── */
test('R13: إبطال القرار دون اتصال يُرفض ولا يصل إلى adapter.update (ولا إلى الطابور)', async () => {
  const { voidDecision } = await import('../js/components/decisions-ui.js');
  for (const store of [
    { online: false, adapter: { update: async () => { throw new Error('queued!'); } } },
    { adapter: { offline: true, update: async () => { throw new Error('queued!'); } } },
    { adapter: { remote: { offline: true }, update: async () => { throw new Error('queued!'); } } }
  ]) {
    await assert.rejects(voidDecision(store, 'd1', 'سبب'), (e) => e.code === 'OFFLINE_SENSITIVE' && e.kind === 'void');
  }
  /* متصل في الوضع المحلي: كتابة مباشرة على المحوّل الحقيقي لا الغلاف */
  const calls = [];
  const store = { online: true, full: { decisions: [{ id: 'd1' }] }, emit() {},
    adapter: { update: async () => calls.push('outbox'), remote: { update: async (t, id) => calls.push(t + ':' + id) } } };
  const row = await voidDecision(store, 'd1', 'سبب');
  assert.deepEqual(calls, ['decisions:d1']);
  assert.equal(store.full.decisions[0].void_reason, 'سبب');
  assert.ok(row.voided_at);
});

/* ─── R14: الجلب بصفحات ─── */
test('R14: fetchPaged يجلب كل الصفحات ويعلن بلوغ السقف', async () => {
  const { fetchPaged } = await import('../js/data/supabase-adapter.js');
  const rows = Array.from({ length: 2500 }, (_, i) => ({ id: i }));
  const ranges = [];
  const page = async (a, b) => { ranges.push([a, b]); return { data: rows.slice(a, b + 1), error: null }; };
  const all = await fetchPaged(page);
  assert.equal(all.data.length, 2500); assert.equal(all.truncated, false);
  assert.deepEqual(ranges, [[0, 999], [1000, 1999], [2000, 2999]]);
  const cut = await fetchPaged(page, { max: 2000 });
  assert.equal(cut.data.length, 2000); assert.equal(cut.truncated, true);
  const exact = await fetchPaged(async (a, b) => ({ data: rows.slice(0, 1000).slice(a, b + 1) }));
  assert.equal(exact.data.length, 1000); assert.equal(exact.truncated, false);
  const err = await fetchPaged(async () => ({ data: null, error: { message: 'no table' } }));
  assert.ok(err.error); assert.equal(err.data, null);
});

test('R14: لا limit(1000) صامت للقرارات والمهام، والتحذير ظاهر في الواجهة', () => {
  const ad = read('js/data/supabase-adapter.js');
  assert.doesNotMatch(ad, /wb_decisions'\)\.select\('\*'\)[^\n]*\.limit\(1000\)/);
  assert.doesNotMatch(ad, /wb_tasks'\)\.select\('\*'\)[^\n]*\.limit\(1000\)/);
  assert.match(ad, /features\.truncated/);
  assert.match(read('js/app.js'), /features\?\.truncated[\s\S]{0,200}'warning'/);
});

/* ─── GW-09: الاحتفاظ لا يحذف أثر القرارات ─── */
test('GW-09: wb_audit_prune يستثني wb_decisions', () => {
  const sql = read('supabase/migrations/v6_73_B_prune_keep_decisions.sql');
  assert.match(sql, /DELETE FROM public\.wb_audit[\s\S]*?table_name <> 'wb_decisions'/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.wb_audit_prune\(days int DEFAULT 365\)/);
  assert.match(sql, /owner only/);
});

/* مراجعة الدمج: صف status_only (لغير المالية) لا يُعرض «غير متاح» ولا يحمل مبالغ */
import { workLinkStatus as _wls } from '../js/ruya-model.js';
test('R9: status_only linked row stays linked without project id', () => {
  const row = { item_id: '1', status: 'linked', ruya_project_id: null, status_only: true };
  assert.equal(_wls(row, { projectIds: new Set(['p1']) }).status, 'linked');
  assert.equal(_wls(row).status, 'linked');
  assert.ok(!('amount' in row) && !('payload' in row));
});

test('R9: gen-sw guards the wipe-data handler', async () => {
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync(new URL('../scripts/gen-sw.mjs', import.meta.url), 'utf8'), /wipe-data/);
});
