/* v6.57: CORS مقيّد بالأصل (_shared/cors.js) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { corsFor, corsOriginAllowed, withCors } from '../supabase/functions/_shared/cors.js';

const req = (origin) => new Request('https://x.supabase.co/functions/v1/capture', { method: 'POST', headers: origin ? { Origin: origin } : {} });
const ACAO = 'Access-Control-Allow-Origin';

test('الأصول المسموحة تُعاد كما هي', () => {
  for (const o of ['https://dash.manzoma.sa', 'https://manzuma-workbench.pages.dev', 'https://feat-x.manzuma-workbench.pages.dev', 'http://localhost:8080', 'http://localhost']) {
    const h = corsFor(req(o));
    assert.equal(h[ACAO], o, o);
    assert.equal(h.Vary, 'Origin');
  }
});

test('الأصول الغريبة بلا ACAO', () => {
  for (const o of ['https://evil.com', 'https://dash.manzoma.sa.evil.com', 'http://dash.manzoma.sa', 'https://a.b.manzuma-workbench.pages.dev', 'https://localhost:3000', 'http://localhost.evil.com', 'null']) {
    assert.equal(corsFor(req(o))[ACAO], undefined, o);
    assert.equal(corsOriginAllowed(o), false, o);
  }
});

test('بلا Origin (اختصارات iOS): بلا ACAO مع بقاء بقية الترويسات', () => {
  const h = corsFor(req(null), { allowHeaders: 'content-type' });
  assert.equal(h[ACAO], undefined);
  assert.equal(h['Access-Control-Allow-Headers'], 'content-type');
  assert.equal(h.Vary, 'Origin');
});

test('أصول إضافية اختيارية', () => {
  assert.equal(corsFor(req('https://planner.sunkvalue.com'))[ACAO], undefined);
  assert.equal(corsFor(req('https://planner.sunkvalue.com'), { extraOrigins: ['https://planner.sunkvalue.com'] })[ACAO], 'https://planner.sunkvalue.com');
});

test('withCors يخدم الطلب بلا Origin ويضيف ACAO للمسموح فقط', async () => {
  const h = withCors(async () => new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
  const r1 = await h(req(null));
  assert.equal(r1.status, 200);
  assert.equal(await r1.text(), '{"ok":true}');
  assert.equal(r1.headers.get(ACAO), null);
  const r2 = await h(req('https://dash.manzoma.sa'));
  assert.equal(r2.headers.get(ACAO), 'https://dash.manzoma.sa');
  assert.equal(r2.headers.get('Content-Type'), 'application/json');
});

test('لا «*» في أي دالة', () => {
  for (const f of ['capture', 'plan-edit', 'planner-sso', 'brief-mailer', 'planner-sync', 'push-send', 'card']) {
    const src = readFileSync(new URL(`../supabase/functions/${f}/index.ts`, import.meta.url), 'utf8');
    assert.ok(!/Allow-Origin["']?\s*:\s*["']\*/.test(src), f);
  }
  const single = readFileSync(new URL('../supabase/functions/capture/dashboard-single-file.ts', import.meta.url), 'utf8');
  assert.ok(single.includes('function withCors'), 'أعد توليد النسخة الواحدة: node scripts/gen-capture-single.mjs');
});
