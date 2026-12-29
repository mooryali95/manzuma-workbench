/* v6.118: دالة card (في الريبو: tests/card-function.test.mjs). Node 22.18+ يقرأ الأنواع */
import test from 'node:test';
import assert from 'node:assert/strict';
const { handle } = await import(process.env.CARD_FN || '../supabase/functions/card/index.ts');
const T = 'a'.repeat(64), env = { url: 'https://x', key: 'SECRET' };
const req = (body, o = 'https://dash.manzoma.sa', method = 'POST') => new Request('https://x/functions/v1/card', { method, headers: { Origin: o }, ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) });
const never = () => { throw new Error('لا يُستدعى'); };
test('الرمز المشوّه لا يصل إلى القاعدة، والجواب كالموقوف', async () => {
  for (const token of ['', 'x', T + 'a', null, 5]) { const r = await handle(req({ action: 'open', token }), env, never); assert.equal(r.status, 404); assert.equal((await r.json()).code, 'link'); }
});
test('افتح وأرسل: دالة واحدة لكل فعل، والرمز والمفتاح لا يعودان', async () => {
  const seen = []; const call = async (u, o) => { seen.push([u, JSON.parse(o.body)]); return new Response('{"ok":true}'); };
  const r = await handle(req({ action: 'send', token: T, key: 'k', cards: [] }), env, call); assert.equal(r.status, 200);
  assert.deepEqual(seen, [['https://x/rest/v1/rpc/wb_card_send', { p_token: T, p: { key: 'k', cards: [] } }]]);
  assert.ok(!(await r.text()).includes('SECRET')); assert.equal(r.headers.get('Cache-Control'), 'no-store');
});
test('الأصول والحجم والفعل المجهول وبلا ترحيل وعطل الخادم', async () => {
  assert.equal((await handle(req({}, 'https://evil.com', 'OPTIONS'), env, never)).headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await handle(req({}, 'http://localhost:8080', 'OPTIONS'), env, never)).status, 204);
  assert.equal((await (await handle(req('x'.repeat(70000)), env, never)).json()).code, 'long');
  assert.equal((await (await handle(req('['), env, never)).json()).code, 'invalid');
  assert.equal((await (await handle(req({ action: 'plan', token: T }), env, never)).json()).code, 'invalid');
  assert.equal((await handle(req({ action: 'open', token: T }), env, async () => new Response('{}', { status: 404 }))).status, 503);
  const r = await handle(req({ action: 'open', token: T }), env, async () => { throw new Error(T); }); assert.equal(r.status, 502); assert.ok(!(await r.text()).includes(T));
});

test('أصول CORS هي أصول _shared/cors.js نفسها', async () => {
  const { corsOriginAllowed } = await import('../supabase/functions/_shared/cors.js');
  for (const o of ['https://dash.manzoma.sa', 'https://manzuma-workbench.pages.dev', 'https://feat-x.manzuma-workbench.pages.dev', 'http://localhost:8080', 'http://localhost', 'https://evil.com', 'https://dash.manzoma.sa.evil.com', 'https://a.b.manzuma-workbench.pages.dev', 'https://localhost:3000', 'http://127.0.0.1:80', 'null']) {
    const r = await handle(new Request('https://x/functions/v1/card', { method: 'OPTIONS', headers: { Origin: o } }), { url: 'x', key: 'y' });
    assert.equal(r.headers.get('Access-Control-Allow-Origin') === o, corsOriginAllowed(o), o);
  }
});
