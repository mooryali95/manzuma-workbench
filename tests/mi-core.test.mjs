import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMiProxy, makeMiWebhook, hmacHex, rowFromItem, fullFromDetail } from '../supabase/functions/_shared/mi-core.js';

/* قاعدة مزيّفة بأقل ما تستعمله الدالة من واجهة supabase-js */
function fakeDb(rows = []) {
  const T = { rows };
  const q = () => {
    let filt = [], patch = null, ins = null, ups = null, single = false;
    const run = () => {
      if (ins) { if (T.rows.some(r => r.id === ins.id)) return { error: { message: 'dup' } }; T.rows.push({ ...ins }); return { data: ins }; }
      if (ups) { const i = T.rows.findIndex(r => r.id === ups.id); if (i > -1) T.rows[i] = { ...T.rows[i], ...ups }; else T.rows.push({ ...ups }); return { data: T.rows.find(r => r.id === ups.id) }; }
      let out = T.rows.filter(r => filt.every(f => f(r)));
      if (patch) { out.forEach(r => Object.assign(r, patch)); }
      return { data: single ? (out[0] || null) : out, error: null };
    };
    const b = {
      select() { return b; }, order() { return b; }, maybeSingle() { single = true; return b; },
      is(k, v) { filt.push(r => (r[k] ?? null) === v); return b; }, eq(k, v) { filt.push(r => String(r[k]) === String(v)); return b; },
      insert(r) { ins = r; return b; }, update(p) { patch = p; return b; }, upsert(r) { ups = r; return b; },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); }
    };
    return b;
  };
  return { from: () => q(), T };
}
const FEED = [
  { id: 'm1', title: 'ورشة نمو', started_at: '2026-12-01T09:00:00Z', has_summary: true, suggested_entity: { key: 'org_m', confidence: 0.8 },
    summary: 'ملخص', decisions: [{ text: 'قرار أ' }], actions: [{ text: 'تكليف', owner: 'سارة', due: '2026-12-20' }, { text: '' }], participants: ['عمر'] },
  { id: 'm2', title: 'اجتماع عام', started_at: '2026-12-02T09:00:00Z' }
];
function fakeMi({ fail = false } = {}) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url, method: init.method, body: init.body, auth: init.headers?.Authorization });
    if (fail) throw new Error('down');
    const u = new URL(url);
    const m = u.pathname.match(/meetings\/([^/]+)(\/(\w+))?/);
    let body;
    if (u.pathname === '/api/v1/meetings') body = { items: FEED.map(({ summary, decisions, actions, ...r }) => r) };
    else if (m && m[3] === 'ack') body = { ok: true };
    else if (m && m[3] === 'audio') body = { url: 'https://a/x.mp3' };
    else if (m) body = FEED.find(x => x.id === m[1]);
    else body = { ok: true };
    return new Response(JSON.stringify(body || {}), { status: body ? 200 : 404 });
  };
  return { f, calls };
}
const env = (k) => ({ MI_SITE_KEY: 'k'.repeat(32), MI_BASE_URL: 'https://mi.test' }[k] || '');
const req = (body, auth = 'Bearer u') => new Request('https://x/mi-proxy', { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const owner = async () => ({ user: { id: 'u1', email: 'o@x' }, role: 'owner' });

test('غير المالك 403، والمالك يمر', async () => {
  const { f } = fakeMi();
  const p = makeMiProxy({ db: fakeDb(), env, fetch: f, userAuth: async () => ({ user: { id: 'u2' }, role: 'editor' }) });
  assert.equal((await p.handle(req({ op: 'sync' }))).status, 403);
  assert.equal((await p.handle(req({ op: 'sync' }, ''))).status, 403);
});
test('المزامنة تُدرج الجديد ولا تمسّ المستورد، والمفتاح في الترويسة لا في الجسم', async () => {
  const { f, calls } = fakeMi();
  const db = fakeDb([{ id: 'm2', state: 'imported', title: 'قديم', started_at: '2026-12-02T09:00:00Z' }]);
  const p = makeMiProxy({ db, env, fetch: f, userAuth: owner });
  const out = await (await p.handle(req({ op: 'sync' }))).json();
  assert.equal(out.added, 1);
  assert.equal(db.T.rows.find(r => r.id === 'm2').title, 'قديم');
  assert.equal(db.T.rows.find(r => r.id === 'm1').state, 'new');
  assert.match(calls[0].url, /since=/);
  assert.equal(calls[0].auth, 'Bearer ' + 'k'.repeat(32));
});
test('الاستيراد يحفظ كاملاً ويُبلغ MI، وفشل ack يبقى معلقاً ويُعاد في المزامنة', async () => {
  const db = fakeDb([{ id: 'm1', state: 'new', title: 'ورشة نمو' }]);
  let down = false; const { f, calls } = fakeMi();
  const flaky = async (u, i) => { if (down && /ack/.test(u)) return new Response('{}', { status: 500 }); return f(u, i); };
  const p = makeMiProxy({ db, env, fetch: flaky, userAuth: owner });
  assert.equal((await p.handle(req({ op: 'import', id: 'm1' }))).status, 400);
  down = true;
  const out = await (await p.handle(req({ op: 'import', id: 'm1', entity_key: 'org_m' }))).json();
  const r = db.T.rows.find(x => x.id === 'm1');
  assert.equal(r.state, 'imported'); assert.equal(r.entity_key, 'org_m'); assert.equal(r.actions.length, 1);
  assert.equal(out.acked, false); assert.equal(r.ack_pending, 'imported');
  down = false;
  await p.handle(req({ op: 'sync' }));
  assert.equal(r.ack_pending, null);
  const ackCall = calls.filter(c => /ack/.test(c.url)).at(-1);
  assert.deepEqual(JSON.parse(ackCall.body), { state: 'imported', entity: 'org_m' });
});
test('التجاهل والإرجاع، وMI متعطل يرد خطأ واضحاً', async () => {
  const db = fakeDb([{ id: 'm1', state: 'imported', entity_key: 'org_m' }]);
  const p = makeMiProxy({ db, env, fetch: fakeMi().f, userAuth: owner });
  await p.handle(req({ op: 'state', id: 'm1', state: 'new' }));
  assert.equal(db.T.rows[0].state, 'new'); assert.equal(db.T.rows[0].entity_key, null);
  assert.equal((await p.handle(req({ op: 'state', id: 'm1', state: 'imported' }))).status, 400);
  const down = makeMiProxy({ db, env, fetch: fakeMi({ fail: true }).f, userAuth: owner });
  const r = await down.handle(req({ op: 'detail', id: 'm1' }));
  assert.equal(r.status, 502); assert.match((await r.json()).error, /MI/);
  const nokey = makeMiProxy({ db, env: () => '', fetch: fakeMi().f, userAuth: owner });
  assert.equal((await nokey.handle(req({ op: 'detail', id: 'm1' }))).status, 503);
});
test('الإشعار يتحقق من التوقيع ويضيف «جديداً» مرة واحدة', async () => {
  const db = fakeDb();
  const h = makeMiWebhook({ db, env, fetch: fakeMi().f });
  const raw = JSON.stringify({ id: 'm1', event: 'meeting.ready' });
  const bad = await h.handle(new Request('https://x', { method: 'POST', headers: { 'x-mi-signature': '00' }, body: raw }));
  assert.equal(bad.status, 401);
  const sig = await hmacHex('k'.repeat(32), raw);
  const ok = await h.handle(new Request('https://x', { method: 'POST', headers: { 'x-mi-signature': sig }, body: raw }));
  assert.equal(ok.status, 200); assert.equal(db.T.rows.length, 1); assert.equal(db.T.rows[0].state, 'new');
  await h.handle(new Request('https://x', { method: 'POST', headers: { 'x-mi-signature': 'sha256=' + sig }, body: raw }));
  assert.equal(db.T.rows.length, 1);
});
test('التحويل: الخفيف والتفاصيل', () => {
  assert.equal(rowFromItem({ id: 5, title: null }).id, '5');
  const d = fullFromDetail(FEED[0]);
  assert.equal(d.actions.length, 1); assert.equal(d.actions[0].due, '2026-12-20');
  /* الاسم نصاً أو كائناً، والفارغ يسقط (v6_116) */
  const n = fullFromDetail({ id: 'm', actions: [{ text: 'أ', owner: { name: ' سالم ' } }, { text: 'ب', owner: ' ' }, { text: 'ج', owner: {} }], participants: [' عمر ', { full_name: 'سارة' }, null, '', {}] });
  assert.deepEqual(n.actions.map(a => a.owner), ['سالم', null, null]); assert.deepEqual(n.participants, ['عمر', 'سارة']);
});
test('المراجعة: لا تجاهل لمستورد، والإرجاع يحفظ المعتمد، والإشعار يُكمل «جديداً» ناقصاً', async () => {
  const db = fakeDb([{ id: 'm1', state: 'imported', entity_key: 'org_m', applied: { d: { 0: 'dc1' } } }, { id: 'm2', state: 'new', title: '' }]);
  const p = makeMiProxy({ db, env, fetch: fakeMi().f, userAuth: owner });
  assert.equal((await p.handle(req({ op: 'state', id: 'm1', state: 'ignored' }))).status, 409);
  await p.handle(req({ op: 'state', id: 'm1', state: 'new' }));
  assert.deepEqual(db.T.rows[0].applied, { d: { 0: 'dc1' } });
  assert.equal((await p.handle(req({ op: 'state', id: 'zz', state: 'new' }))).status, 404);
  const h = makeMiWebhook({ db, env, fetch: fakeMi().f });
  const raw = JSON.stringify({ id: 'm2', event: 'meeting.ready' });
  const res = await h.handle(new Request('https://x', { method: 'POST', headers: { 'x-mi-signature': await hmacHex('k'.repeat(32), raw) }, body: raw }));
  assert.equal((await res.json()).updated, true);
  assert.equal(db.T.rows[1].title, 'اجتماع عام'); assert.equal(db.T.rows[1].state, 'new');
});

test('mi-proxy: الفحص المسبق OPTIONS يُجاب 200 بلا تحقق (وإلا يحجب المتصفح الطلب)', async () => {
  const { makeMiProxy } = await import('../supabase/functions/_shared/mi-core.js');
  let called = false;
  const mi = makeMiProxy({ db: {}, env: () => '', fetch: async () => { throw new Error('no net'); }, userAuth: async () => { called = true; return {}; } });
  const res = await mi.handle(new Request('https://x/functions/v1/mi-proxy', { method: 'OPTIONS' }));
  assert.equal(res.status, 200);
  assert.equal(called, false);
});
