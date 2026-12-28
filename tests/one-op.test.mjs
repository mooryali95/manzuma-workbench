/* «سجل المنصة»: العملية الواحدة — المكتبة والمحوّل والطابور والمتجر الحقيقية، والخادم وحده مزيّف:
   كل فعل جماعي و«تراجعه» معرّف واحد لكل منهما، وما يُحفظ أثناءه لا يحمل شيئاً */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inOneOp, undoable, opClient } from '../js/one-op.js';
import { SupabaseAdapter } from '../js/data/supabase-adapter.js';
import { OutboxAdapter } from '../js/data/outbox-adapter.js';
import { Outbox } from '../js/outbox.js';
import { Store } from '../js/store.js';
import { createClient } from '../js/vendor/supabase-js-2.117.2.js';
import { execEdit } from '../js/works-table-actions.js';
import { editPlan } from '../js/works-table-model.js';
import { execPlan } from '../js/queue-actions.js';
import { runMoves } from '../js/components/move-dialog.js';

/* الرسائل تحتاج صفحة: عنصر يقبل كل شيء */
const el = () => new Proxy(function () {}, { get: (t, p) => (p === Symbol.toPrimitive ? () => '' : p === 'length' ? 0 : p === Symbol.iterator ? [][Symbol.iterator].bind([]) : el()), set: () => true, apply: () => el() });
globalThis.document ??= el();

const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
const OP = /; wb-op=([A-Za-z0-9_-]{6,64})$/;   /* الصيغة التي تقرؤها القاعدة في wb_audit_enrich */

/* متجر حقيقي فوق محوّل حقيقي؛ sent: كتابات الجداول بمعرّفاتها (سجل التغييرات وحده خارجها) */
function rig({ outbox = true, slow = 0 } = {}) {
  const sent = [], fail = { at: null };
  const fetch = async (url, init = {}) => {
    const u = new URL(url), table = u.pathname.split('/').pop(), method = init.method || 'GET', info = new Headers(init.headers).get('X-Client-Info') || '';
    if (slow) await tick(slow);
    const body = init.body ? JSON.parse(init.body) : null;
    if (method !== 'GET') {
      sent.push({ table, method, id: u.searchParams.get('id')?.slice(3) ?? body?.id, op: info.match(OP)?.[1] || null, info, body });
      if (fail.at === sent.length) return new Response(JSON.stringify({ message: 'لا' }), { status: 400, headers: { 'content-type': 'application/json' } });
    }
    const row = { id: u.searchParams.get('id')?.slice(3), ...(Array.isArray(body) ? body[0] : body) };
    return new Response(JSON.stringify(/vnd\.pgrst\.object/.test(new Headers(init.headers).get('Accept') || '') ? row : [row]), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const sb = new SupabaseAdapter();
  sb.client = createClient('http://db.test', 'anon', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch } });
  const box = new Outbox({ memory: true });
  box.open('u1');
  const adapter = !outbox ? sb : new OutboxAdapter(sb, box, { userId: 'u1' });
  const s = new Store(adapter);
  const work = (id, x = {}) => ({ id, name: id, portfolio_override_id: 'pf1', status: 'active', is_active: true, ...x });
  s.full = { councils: [{ id: 'c1' }], portfolios: [{ id: 'pf1', council_id: 'c1', name: 'أ' }, { id: 'pf2', council_id: 'c1', name: 'ب' }], concepts: [], brands: [],
    products: [work('p1'), work('p2'), work('p3'), work('p4'), work('p5')], initiatives: [work('i1')], projects: [work('j1'), work('j2')],
    project_phases: [], tasks: [], council_reqs: [], audit_log: [], features: { lifecycle: true } };
  s.councilId = 'c1'; s.state = s.full; s.emit = () => {};
  const rows = () => sent.filter(x => x.table !== 'wb_audit_log');
  const ops = (from = 0) => [...new Set(rows().slice(from).map(x => x.op))];
  return { s, sb, sent, box, fail, rows, ops };
}
const pick = (s, ids) => ['products', 'initiatives', 'projects'].flatMap(t => s.full[t].filter(w => ids.includes(w.id)).map(w => ({ id: w.id, table: t, title: w.name, owner: w.owner || '', status: w.status, raw: w, writable: true, canWrite: true })));
const one = (list, msg) => { assert.equal(list.length, 1, msg); assert.ok(list[0], msg); return list[0]; };

test('RISK-2: إسناد جماعي = معرّف واحد، و«تراجعه» معرّف آخر واحد', async () => {
  const { s, rows, ops } = rig();
  const plan = editPlan(pick(s, ['p1', 'i1', 'j1']), 'owner', 'سارة', {});
  assert.equal(plan.empty, false, JSON.stringify(plan));
  const undo = await execEdit(s, plan);
  const n = rows().length; assert.equal(n, 3);
  const a = one(ops());
  await undo();
  assert.equal(rows().length, 6);
  assert.notEqual(one(ops(n)), a);
});

test('RISK-2: أرشفة منتج ومبادرة ومشروع معاً = معرّف واحد، والاستعادة كذلك', async () => {
  const { s, rows, ops } = rig();
  const undo = await execEdit(s, editPlan(pick(s, ['p1', 'i1', 'j1']), 'status', '', { archive: true }));
  const n = rows().length; assert.equal(n, 3);
  const a = one(ops());
  await undo();
  assert.ok(rows().length > n); assert.notEqual(one(ops(n)), a);
});

test('RISK-2: فشل خطوة: ما كُتب وما أُعيد في العملية نفسها، و«تراجع» الخطأ عملية', async () => {
  const { s, fail, rows, ops } = rig();
  fail.at = 3;
  await assert.rejects(execEdit(s, editPlan(pick(s, ['p1', 'i1', 'j1']), 'owner', 'سارة', {})));
  assert.ok(rows().length >= 4); one(ops());
  const seen = [];
  await assert.rejects(undoable(s, async (x) => { throw Object.assign(new Error('x'), { undo: async () => { await x.actUpdate('products', 'p1', { name: 'أ' }); await x.actUpdate('products', 'p2', { name: 'ب' }); } }); }),
    (e) => { seen.push(e); return true; });
  const n = rows().length;
  await seen[0].undo();
  one(ops(n));
});

test('RISK-2: نقل المحدد (runMoves) والطابور (execPlan) معرّف واحد لكلٍّ منهما', async () => {
  const { s, rows, ops } = rig();
  assert.equal(await runMoves(s, [{ kind: 'work', id: 'p1' }, { kind: 'work', id: 'j1' }], 'pf2'), true);
  assert.ok(rows().length >= 2);
  const a = one(ops()), n = rows().length;
  const undo = await execPlan(s, { ops: [{ op: 'closeFormal', table: 'projects', id: 'j1', title: 'أ', patch: { closed_at: '2026-01-01' } }, { op: 'closeFormal', table: 'projects', id: 'j2', title: 'ب', patch: { closed_at: '2026-01-01' } }] });
  const b = one(ops(n)), m = rows().length;
  await undo();
  assert.equal(new Set([a, b, one(ops(m))]).size, 3);
});

test('RISK-2: دفعة أرشفة بحلقة من setStatus (الأعمال اليتيمة) معرّف واحد', async () => {
  const { s, rows, ops } = rig();
  await inOneOp(s, async (x) => { for (const id of ['p1', 'p2']) await x.setStatus('products', [id], 'archived', { batch: 'orphans-1' }); await x.actUpdate('projects', 'j1', { portfolio_override_id: 'pf2' }); });
  assert.equal(rows().length, 3); one(ops());
});

for (const outbox of [true, false]) test(`RISK-3: حفظ لا علاقة له أثناء العملية بلا معرّف، وعملية ثانية بمعرّفها (${outbox ? 'مع الطابور' : 'بلا طابور'})`, async () => {
  const { s, rows } = rig({ outbox, slow: 10 });
  const a = s.setStatus('products', ['p1', 'p2', 'p3'], 'paused');
  await tick(5);
  const b = s.actUpdate('projects', 'j1', { name: 'اسم جديد' });
  const c = s.setStatus('products', ['p4', 'p5'], 'paused');
  const d = inOneOp(s, async (x) => { for (const id of ['i1', 'i1', 'i1', 'i1', 'i1']) await x.actUpdate('initiatives', id, { note: 'ن' }); });
  await Promise.all([a, b, c, d]);
  const of = (...ids) => [...new Set(rows().filter(r => ids.includes(r.id)).map(r => r.op))];
  assert.deepEqual(of('j1'), [null]);
  assert.equal(new Set([one(of('p1', 'p2', 'p3')), one(of('p4', 'p5')), one(of('i1'))]).size, 3);
});

test('المتداخلة تتبع الخارجية، والمعرّف يزول بعدها ولو فشلت، وs بعدها كالمتجر', async () => {
  const { s, rows, ops } = rig();
  let leaked;
  await assert.rejects(inOneOp(s, async (x) => { leaked = x; await x.actUpdate('products', 'p1', { name: 'أ' }); await inOneOp(x, (y) => y.actUpdate('products', 'p2', { name: 'ب' })); await x.withBatch((y) => y.setStatus('products', ['p3'], 'paused')); throw new Error('توقف'); }), /توقف/);
  assert.equal(rows().length, 3); const a = one(ops());
  await leaked.actUpdate('products', 'p1', { name: 'ج' });
  await s.actUpdate('products', 'p1', { name: 'د' });
  assert.deepEqual(ops(3), [null]);
  await inOneOp(leaked, (x) => x.actUpdate('products', 'p1', { name: 'هـ' }));
  assert.notEqual(one(ops(5)), a);
  assert.equal(s.full.products[0].name, 'هـ');   /* s والمتجر حالة واحدة */
});

test('الترويسة: المعرّف في آخر X-Client-Info القائمة، ولا ترويسة جديدة، والعميل الأصلي لا يتغيّر', async () => {
  const { s, sb, sent } = rig({ outbox: false });
  await inOneOp(s, (x) => x.actUpdate('products', 'p1', { name: 'أ' }));
  assert.match(sent[0].info, /^supabase-js[^;]*.*; wb-op=[A-Za-z0-9_-]{6,64}$/);
  assert.doesNotMatch(new Headers(sb.client.rest.headers).get('X-Client-Info'), /wb-op/);
  const bare = { rest: { headers: new Headers() } };
  assert.equal(new Headers(opClient(bare, () => 'op_123456').rest.headers).has('X-Client-Info'), false);
});

test('دون اتصال: ما دخل الطابور يصل من المحوّل الأصلي بلا معرّف، ولو أُعيد أثناء عملية', async () => {
  const { s, box, rows } = rig();
  s.adapter.setNetDown(true);
  await inOneOp(s, (x) => x.adapter.create('projects', { id: 'j9', name: 'جديد' }));
  assert.equal(box.list().length, 1); assert.equal(rows().length, 0);
  assert.equal(s.adapter.online, false);   /* حال الشبكة مشتركة */
  await inOneOp(s, async (x) => { x.adapter.setNetDown(false); await x.adapter.replay(); });
  assert.equal(rows().length, 1); assert.equal(rows()[0].op, null); assert.equal(box.list().length, 0);
});

test('محوّل بلا عمليات (الوضع المحلي والمتاجر المزيّفة): الدالة تأخذ المتجر نفسه', async () => {
  for (const st of [{}, { adapter: {} }, null]) assert.equal(await inOneOp(st, async (x) => x), st);
  const undo = await undoable({}, async () => () => 7);
  assert.equal(await undo(), 7);
  assert.equal(await undoable({}, async () => null), null);
});

test('أفعال المتجر الجماعية كلها عمليات، وwithBatch يمرر المتجر لمن يكتب داخله', async () => {
  const { s, rows, ops } = rig();
  let batch;
  await s.withBatch(async (x) => { batch = x._batch; await x.actUpdate('products', 'p1', { name: 'أ' }); await x.actUpdate('products', 'p2', { name: 'ب' }); });
  assert.ok(batch); assert.equal(s._batch, undefined);
  assert.equal(rows().length, 2); one(ops());
});
