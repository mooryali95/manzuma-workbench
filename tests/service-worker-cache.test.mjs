import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const origin = 'https://network.test';
function worker() {
  const handlers = {}, writes = [], reads = [];
  const cache = {
    put: async req => writes.push(req.url),
    match: async path => { reads.push(path); return 'offline:' + path; }
  };
  let reply;
  vm.runInNewContext(code, {
    URL, Response, fetch: async () => { if (!reply) throw Error('offline'); return reply; },
    caches: { open: async () => cache },
    self: { location: { origin }, addEventListener: (type, fn) => { handlers[type] = fn; } }
  });
  const request = async (path, { offline, headers, mode = 'cors', status = 200, control = '', redirected = false } = {}) => {
    let response;
    const jobs = [];
    reply = offline ? null : { type: 'basic', status, redirected, headers: new Headers({ 'Cache-Control': control }), clone: () => ({}) };
    handlers.fetch({ request: { url: new URL(path, origin).href, method: 'GET', mode, headers: new Headers(headers) },
      respondWith: p => { response = p; }, waitUntil: p => jobs.push(p) });
    await Promise.all(jobs);
    return response;
  };
  return { request, writes, reads };
}

test('عامل الخدمة لا يعترض البيانات الخاصة أو الطلبات المفوّضة حتى من أصل التطبيق', async () => {
  const { request, writes, reads } = worker();
  for (const path of ['/api/summary', '/export.csv', '/js/app.js?other=1', 'https://example.supabase.co/rest/v1/test']) {
    assert.equal(await request(path), undefined);
  }
  assert.equal(await request('/js/app.js', { headers: { Authorization: 'test' } }), undefined);
  for (const options of [{ control: 'private' }, { control: 'no-store' }, { status: 500 }, { redirected: true }]) {
    assert.ok(await request('/js/app.js', options));
  }
  assert.deepEqual(writes, []);
  assert.deepEqual(reads, []);
});

test('الرجوع دون اتصال يجلب الأصل الثابت من مخزن الإصدار نفسه بلا معاملات', async () => {
  const { request, writes, reads } = worker();
  await request('/js/app.js');
  await request('/?entry=short', { mode: 'navigate' });
  assert.deepEqual(writes, [origin + '/js/app.js']);
  assert.equal(await request('/index.html?entry=short', { offline: true, mode: 'navigate' }), 'offline:/');
  assert.equal(await request('/workbench.html', { offline: true, mode: 'navigate' }), 'offline:/workbench.html');
  assert.equal(await request('/js/app.js', { offline: true }), 'offline:/js/app.js');
  assert.deepEqual(reads, ['/', '/workbench.html', '/js/app.js']);
});

test('v6.118: رابط صاحب البطاقة ليس من شأن عامل الخدمة: لا يُجاب ولا يُحفظ، ولو دون اتصال', async () => {
  const { request, writes, reads } = worker();
  for (const path of ['/card', '/card.html']) for (const offline of [false, true]) assert.equal(await request(path, { mode: 'navigate', offline }), undefined, path);
  assert.deepEqual([writes, reads], [[], []]); assert.ok(!/['"]\/card(\.html)?['"]/.test(code), 'card.html ليست في قائمة الملفات');
});
