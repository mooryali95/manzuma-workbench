/* «سجل المنصة»: معرّف العملية الواحدة — غلاف fetch وwithOp، وأفعال Store الجماعية */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { opFetch, inOneOp } from '../js/one-op.js';
import { SupabaseAdapter } from '../js/data/supabase-adapter.js';
import { Store } from '../js/store.js';

const wire = () => {
  const sent = [], a = new SupabaseAdapter();
  const f = opFetch(() => a._op, async (url, init) => { sent.push(new Headers(init?.headers).get('X-Client-Info')); });
  const call = () => f('http://x', { method: 'POST', headers: { 'X-Client-Info': 'supabase-js/2' } });
  return { a, f, sent, call };
};

test('الغلاف يضيف المعرّف داخل withOp وحدها، وبالصيغة التي تقرؤها القاعدة', async () => {
  const { a, sent, call } = wire();
  await call();
  const r = await a.withOp(async () => { await call(); await call(); return 7; });
  await call();
  assert.equal(r, 7);
  assert.equal(sent[0], 'supabase-js/2'); assert.equal(sent[3], 'supabase-js/2');
  assert.match(sent[1], /^supabase-js\/2; wb-op=[A-Za-z0-9_-]{6,64}$/);
  assert.equal(sent[1], sent[2]);
});

test('يُمسح بعد الخطأ، والمتداخلة تتبع الخارجية، وكل عملية بمعرّفها', async () => {
  const { a, sent, call } = wire();
  await assert.rejects(a.withOp(async () => { await call(); throw new Error('x'); }), /x/);
  assert.equal(a._op, null);
  await a.withOp(async () => { await call(); await a.withOp(call); await call(); });
  assert.equal(new Set(sent.slice(1)).size, 1);
  assert.notEqual(sent[0], sent[1]);
});

test('بلا الترويسة القائمة لا تُضاف ترويسة، والطلب الأصلي لا يتغيّر', async () => {
  const { a, f, sent } = wire();
  const init = { headers: { 'X-Client-Info': 'a' } };
  await a.withOp(async () => { await f('http://x'); await f('http://x', init); });
  assert.equal(sent[0], null); assert.match(sent[1], /^a; wb-op=/);
  assert.deepEqual(init, { headers: { 'X-Client-Info': 'a' } });
});

test('أفعال Store الجماعية تمر بـwithOp مرة واحدة، والمحوّل بلا withOp يعمل', async () => {
  let depth = 0, ops = 0; const seen = [];
  const s = Object.create(Store.prototype);
  s._adapterProbe = { async withOp(fn) { if (!depth) ops++; depth++; try { return await fn(); } finally { depth--; } } };
  Object.defineProperty(s, 'adapter', { value: s._adapterProbe, configurable: true });
  await s.withBatch(async () => { seen.push(s._batch, depth); });
  assert.ok(seen[0]); assert.equal(seen[1], 1); assert.equal(ops, 1); assert.equal(s._batch, undefined);
  assert.equal(await inOneOp({}, async () => 5), 5);
  assert.equal(await inOneOp(null, async () => 6), 6);
});
