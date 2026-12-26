/* «الكتابة دون اتصال»: نموذج الطابور النقي، والمشغّل بخادم مزيّف، وتكامل المتجر (LocalAdapter عبر الخادم المحاكى) */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const M = await import('../js/outbox-model.js');
const { Outbox, runReplay } = await import('../js/outbox.js');
const { OutboxAdapter } = await import('../js/data/outbox-adapter.js');
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { remoteSim } = await import('../js/data/remote-sim.js');
const { Store } = await import('../js/store.js');
const { uid } = await import('../js/models.js');
const { count } = await import('../js/ar.js');

const E = (o, seq = 1) => ({ ...M.makeEntry(o, 1000 + seq), seq });

test('makeEntry: الحقول، ومعرّفات فريدة', () => {
  const e = M.makeEntry({ op: 'update', table: 'concepts', key: 7, payload: { name: 'x' }, userId: 'u' }, 5);
  assert.equal(e.key, '7'); assert.equal(e.status, 'pending'); assert.equal(e.attempts, 0); assert.equal(e.ts, 5);
  assert.match(e.id, /^ob_/);
  const ids = new Set(Array.from({ length: 1000 }, () => M.makeEntry({ op: 'create', table: 't' }).id));
  assert.equal(ids.size, 1000);
  const u = new Set(Array.from({ length: 1000 }, () => uid('c')));
  assert.equal(u.size, 1000, 'uid آمن بلا تكرار');
  assert.match(uid('cn'), /^cn_[0-9a-z]+$/);
  assert.equal(count(2, 'edit'), 'تعديلان');
  assert.equal(count(5, 'edit'), '5 تعديلات');
});

test('coalesce: تعديل بعد تعديل يدمج ويحتفظ بالأساس والترتيب الأولين', () => {
  const a = E({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'B' }, base: { updated_at: 't0', fields: { name: 'A' } } }, 1);
  const b = M.makeEntry({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'C', color: 'r' }, base: { updated_at: 't1', fields: { name: 'B', color: null } } });
  const q = M.applyOps([a], M.coalesce([a], b));
  assert.equal(q.length, 1);
  assert.deepEqual(q[0].payload, { name: 'C', color: 'r' });
  assert.equal(q[0].seq, 1);
  assert.deepEqual(q[0].base, { updated_at: 't0', fields: { name: 'A', color: null } });
});

test('coalesce: إنشاء ثم تعديل يُطوى، وإنشاء ثم حذف يلغيان، والتراجع إلى الأساس يُسقط المدخل', () => {
  const c = E({ op: 'create', table: 'projects', key: 'p', payload: { id: 'p', name: 'x' } }, 1);
  let q = M.applyOps([c], M.coalesce([c], M.makeEntry({ op: 'update', table: 'projects', key: 'p', payload: { name: 'y' } })));
  assert.equal(q.length, 1); assert.deepEqual(q[0].payload, { id: 'p', name: 'y' });
  q = M.applyOps(q, M.coalesce(q, M.makeEntry({ op: 'remove', table: 'projects', key: 'p' })));
  assert.equal(q.length, 0);
  const u = E({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'B' }, base: { updated_at: 't', fields: { name: 'A' } } }, 1);
  q = M.applyOps([u], M.coalesce([u], M.makeEntry({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'A' }, base: { updated_at: 't', fields: { name: 'B' } } })));
  assert.equal(q.length, 0, 'التراجع يُلغي التعديل');
});

test('coalesce: حذف بعد تعديلات يُبقي الحذف بالأساس الأقدم، والترتيب آخره يغلب، والفاشل لا يُدمج', () => {
  const u1 = E({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'B' }, base: { updated_at: 't0', fields: { name: 'A' } } }, 1);
  const q = M.applyOps([u1], M.coalesce([u1], M.makeEntry({ op: 'remove', table: 'concepts', key: 'c' })), 2);
  assert.deepEqual(q.map(e => e.op), ['remove']);
  assert.equal(q[0].base.updated_at, 't0');
  const r1 = E({ op: 'reorder', table: 'formations', key: '*', payload: { rows: [{ id: 'a', sort_order: 1 }, { id: 'b', sort_order: 2 }] } }, 1);
  const q2 = M.applyOps([r1], M.coalesce([r1], M.makeEntry({ op: 'reorder', table: 'formations', key: '*', payload: { rows: [{ id: 'a', sort_order: 9 }] } })), 2);
  assert.equal(q2.length, 2);
  assert.deepEqual(q2[0].payload.rows, [{ id: 'b', sort_order: 2 }]);
  const f = { ...E({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'B' } }, 1), status: 'failed' };
  const q3 = M.applyOps([f], M.coalesce([f], M.makeEntry({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'C' } })), 2);
  assert.equal(q3.length, 2, 'الفاشل يبقى كما هو');
  const fc = { ...E({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'B' } }, 1), status: 'conflict' };
  assert.equal(M.applyOps([fc], M.coalesce([fc], M.makeEntry({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'C' } })), 2).length, 2);
  const ma = E({ op: 'member_add', table: 'formation_members', key: 'f|i', payload: { formation_id: 'f', individual_id: 'i' } }, 1);
  assert.equal(M.applyOps([ma], M.coalesce([ma], M.makeEntry({ op: 'member_remove', table: 'formation_members', key: 'f|i' }))).length, 0);
});

test('detectConflict: فحص ثلاثي على مستوى الحقل', () => {
  const e = { payload: { name: 'mine', tags: [1, 2] }, base: { updated_at: 't0', fields: { name: 'A', tags: [1] } } };
  assert.equal(M.detectConflict({ payload: {}, base: null }, { id: 1 }), null);
  assert.equal(M.detectConflict(e, null), null);
  assert.deepEqual(M.detectConflict(e, { name: 'X', updated_at: 't0' }), [], 'الوقت نفسه: لا تعارض');
  assert.deepEqual(M.detectConflict(e, { name: 'A', tags: [1], other: 9, updated_at: 't1' }), [], 'تغيّر حقل آخر فقط');
  const d = M.detectConflict(e, { name: 'theirs', tags: [1], updated_at: 't1' });
  assert.deepEqual(d, [{ field: 'name', mine: 'mine', base: 'A', theirs: 'theirs' }]);
  assert.deepEqual(M.detectConflict(e, { name: 'A', tags: [1, 3], updated_at: 't1' }).map(x => x.field), ['tags'], 'مقارنة عميقة');
});

test('nextDelay: متزايد بحد 60 ثانية وتذبذب ±20%', () => {
  const mid = (n) => M.nextDelay(n, () => 0.5);
  assert.equal(mid(0), 2000); assert.equal(mid(1), 4000); assert.equal(mid(10), 60000);
  for (let n = 0; n < 12; n++) assert.ok(mid(n + 1) >= mid(n));
  for (const r of [0, 0.999]) { const d = M.nextDelay(3, () => r); assert.ok(d >= 16000 * 0.8 && d <= 16000 * 1.2, String(d)); }
});

test('classifyError: الشبكة والمصادقة والقاتل والمطبَّق', () => {
  assert.equal(M.classifyError(new TypeError('Failed to fetch')), 'network');
  assert.equal(M.classifyError({ message: 'x' }, 'update', false), 'network');
  for (const status of [0, 408, 429, 500, 503]) assert.equal(M.classifyError({ status, message: 'e' }), 'network', String(status));
  assert.equal(M.classifyError({ status: 401, message: 'e' }), 'auth');
  assert.equal(M.classifyError({ code: 'PGRST301' }), 'auth');
  assert.equal(M.classifyError({ message: 'JWT expired' }), 'auth');
  assert.equal(M.classifyError({ status: 403 }), 'fatal');
  assert.equal(M.classifyError({ code: '42501', message: 'new row violates row-level security' }), 'fatal');
  assert.equal(M.classifyError({ code: '23505' }, 'create'), 'applied');
  assert.equal(M.classifyError({ code: '23505' }, 'update'), 'fatal');
  assert.equal(M.classifyError({ status: 400, code: '22P02', message: 'invalid' }), 'fatal');
  assert.equal(M.errorText({ status: 403 }), 'لا تملك صلاحية هذا التعديل الآن');
  assert.ok(M.isSensitive('purge') && !M.isSensitive('rename'));
});

test('applyToState: الإسقاط التفاؤلي', () => {
  const full = { concepts: [{ id: 'c', name: 'A' }], projects: [], formation_members: [] };
  M.applyToState(full, E({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'B' } }));
  M.applyToState(full, E({ op: 'create', table: 'projects', key: 'p', payload: { id: 'p', name: 'جديد' } }));
  M.applyToState(full, E({ op: 'member_add', table: 'formation_members', key: 'f|i', payload: { formation_id: 'f', individual_id: 'i', sort_order: 1 } }));
  assert.equal(full.concepts[0].name, 'B');
  assert.equal(full.projects[0].is_active, true, 'القيم الافتراضية');
  assert.equal(full.formation_members.length, 1);
});

/* move-1: النقل يشير إلى خط أُنشئ في الطابور بعد أول تعديل للعمل */
const up = (key, payload, fields) => M.makeEntry({ op: 'update', table: 'projects', key, payload, base: { updated_at: 't0', fields } });
const line = (id, pf) => M.makeEntry({ op: 'create', table: 'concepts', key: id, payload: { id, portfolio_id: pf, is_default_line: true } });
const queued = (list) => list.reduce((q, e) => M.applyOps(q, M.coalesce(q, e)), []);
const shape = (q) => q.map(e => [e.op, e.key, e.payload.parent_id ?? e.payload.name ?? '']);
test('coalesce: تعديل يشير إلى سجل أُنشئ بعد المدخل السابق يبقى بعده (تعديل ثم نقل، ونقل ثم نقل، وإضافة ثم نقل)', () => {
  assert.deepEqual(shape(queued([up('w', { name: 'ب' }, { name: 'أ' }), line('n1', 'p1'), up('w', { parent_id: 'n1' }, { parent_id: 'old' })])),
    [['update', 'w', 'ب'], ['create', 'n1', ''], ['update', 'w', 'n1']], 'تعديل ثم نقل');
  assert.deepEqual(shape(queued([line('n1', 'p1'), up('w', { parent_id: 'n1' }, { parent_id: 'old' }), line('n2', 'p2'), up('w', { parent_id: 'n2' }, { parent_id: 'n1' })])),
    [['create', 'n1', ''], ['update', 'w', 'n1'], ['create', 'n2', ''], ['update', 'w', 'n2']], 'نقل ثم نقل');
  const add = M.makeEntry({ op: 'create', table: 'projects', key: 'w', payload: { id: 'w', parent_id: 'old' } });
  const q = queued([add, line('n1', 'p1'), up('w', { parent_id: 'n1' }, { parent_id: 'old' })]);
  assert.deepEqual(shape(q), [['create', 'w', 'old'], ['create', 'n1', ''], ['update', 'w', 'n1']], 'إضافة ثم نقل');
  /* وما بعده يُدمج في التعديل اللاحق لا في الإنشاء، والتراجع يُسقطه وحده */
  const q2 = M.applyOps(q, M.coalesce(q, up('w', { name: 'ج', parent_id: 'x' }, { name: 'أ', parent_id: 'n1' })));
  assert.deepEqual(q2.map(e => [e.op, e.key, e.payload.parent_id ?? '', e.payload.name ?? '']), [['create', 'w', 'old', ''], ['create', 'n1', '', ''], ['update', 'w', 'x', 'ج']]);
  assert.deepEqual(shape(M.applyOps(q, M.coalesce(q, up('w', { parent_id: 'old' }, { parent_id: 'n1' })))), [['create', 'w', 'old'], ['create', 'n1', '']]);
});
test('coalesce: الدمج المعتاد باقٍ: إشارة إلى سجل قائم، أو إلى إنشاء أسبق من المدخل', () => {
  assert.equal(queued([up('w', { name: 'ب' }, { name: 'أ' }), line('n1', 'p1'), up('w', { parent_id: 'server' }, { parent_id: 'old' })]).length, 2);
  const q = queued([line('n1', 'p1'), up('w', { name: 'ب' }, { name: 'أ' }), up('w', { parent_id: 'n1' }, { parent_id: 'old' })]);
  assert.equal(q.length, 2); assert.deepEqual(q[1].payload, { name: 'ب', parent_id: 'n1' });
});

/* ─── المشغّل ─── */
function fakeRemote(rows = {}) {
  const log = [];
  const fail = new Map();   /* key → error */
  const r = {
    log, fail, rows,
    async create(t, rec) { if (fail.has(rec.id)) throw fail.get(rec.id); log.push(['create', rec.id]); rows[rec.id] = { ...rec, updated_at: 's1' }; return rows[rec.id]; },
    async update(t, id, p) { if (fail.has(id)) throw fail.get(id); log.push(['update', id]); rows[id] = { ...rows[id], ...p, updated_at: 's' + log.length }; return rows[id]; },
    async remove(t, id) { log.push(['remove', id]); delete rows[id]; return true; },
    async fetchRow(t, id) { if (fail.has('fetch')) throw fail.get('fetch'); return rows[id] || null; },
    async upsertOrder() { log.push(['order']); return 1; }
  };
  return r;
}
async function ob(entries) {
  const o = new Outbox({ memory: true });
  await o.open('u');
  for (const e of entries) await o.enqueue({ ...e, userId: e.userId ?? 'u' });
  return o;
}

test('المشغّل: بالترتيب، والمفتاح الفاشل يحجب ما يعتمد عليه فقط', async () => {
  const remote = fakeRemote({ c1: { id: 'c1', name: 'A', updated_at: 't0' } });
  const o = await ob([
    M.makeEntry({ op: 'create', table: 'concepts', key: 'cX', payload: { id: 'cX', name: 'خط' } }),
    M.makeEntry({ op: 'create', table: 'projects', key: 'p1', payload: { id: 'p1', parent_id: 'cX' } }),
    M.makeEntry({ op: 'update', table: 'concepts', key: 'c1', payload: { name: 'B' }, base: { updated_at: 't0', fields: { name: 'A' } } }),
  ]);
  remote.fail.set('cX', { status: 403, message: 'forbidden' });
  const r = await runReplay({ outbox: o, remote, userId: 'u' });
  assert.deepEqual(remote.log, [['update', 'c1']], 'غير المرتبط يمضي، والمعتمد على cX يُحجب');
  assert.equal(r.applied, 1); assert.equal(r.failed, 1);
  assert.deepEqual(o.list().map(e => [e.key, e.status]), [['cX', 'failed'], ['p1', 'pending']]);
  assert.equal(o.list()[0].lastError, 'لا تملك صلاحية هذا التعديل الآن');
  remote.fail.clear();
  await o.put({ ...o.list()[0], status: 'pending' });
  await runReplay({ outbox: o, remote, userId: 'u' });
  assert.deepEqual(remote.log.slice(1), [['create', 'cX'], ['create', 'p1']], 'بالترتيب بعد الإصلاح');
  assert.equal(o.count(), 0);
});

test('المشغّل: خطأ الشبكة يوقف التمريرة ويجدول، و23505 على الإنشاء نجاح', async () => {
  const remote = fakeRemote();
  const o = await ob([M.makeEntry({ op: 'create', table: 'concepts', key: 'a', payload: { id: 'a' } }), M.makeEntry({ op: 'create', table: 'concepts', key: 'b', payload: { id: 'b' } })]);
  remote.fail.set('a', new TypeError('Failed to fetch'));
  const r = await runReplay({ outbox: o, remote, userId: 'u' });
  assert.equal(r.network, true); assert.ok(r.nextAt > Date.now());
  assert.deepEqual(remote.log, [], 'لا شيء بعد خطأ الشبكة');
  assert.equal(o.list()[0].attempts, 1);
  remote.fail.set('a', { code: '23505', message: 'duplicate key' });
  await runReplay({ outbox: o, remote, userId: 'u', now: () => Date.now() + 120000 });
  assert.equal(o.count(), 0);
  assert.deepEqual(remote.log, [['create', 'b']]);
});

test('move-1: النقل بعد تعديل يصل كاملاً: الخط قبل العمل الذي يشير إليه', async () => {
  const remote = fakeRemote({ w: { id: 'w', name: 'أ', parent_id: 'old', updated_at: 't0' }, old: { id: 'old' } });
  const plain = remote.update;
  remote.update = (t, id, p) => { if (p.parent_id && !remote.rows[p.parent_id]) throw { code: '23503', message: 'violates foreign key' }; return plain(t, id, p); };
  const o = await ob([up('w', { name: 'ب' }, { name: 'أ' }), line('n1', 'p1'), up('w', { parent_id: 'n1' }, { parent_id: 'old' })]);
  const r = await runReplay({ outbox: o, remote, userId: 'u' });
  assert.deepEqual([r.applied, r.failed, r.conflicts.length, o.count()], [3, 0, 0, 0]);
  assert.deepEqual([remote.rows.w.name, remote.rows.w.parent_id], ['ب', 'n1']);
});
test('move-1: أنشأ غيرنا خط المحفظة العام في الأثناء (23505): ما يشير إلى خطنا يتحول إليه، ولا عمل يشير إلى معرّف لا وجود له', async () => {
  const setup = async (found) => {
    const remote = fakeRemote({ w: { id: 'w', parent_id: 'old', updated_at: 't0' }, theirs: { id: 'theirs', portfolio_id: 'p1', is_default_line: true } });
    remote.fail.set('n1', { code: '23505', message: 'duplicate key value violates unique constraint "uq_wb_concepts_default_line"' });
    remote.findDefaultLine = async (pf) => (found ? Object.values(remote.rows).find(x => x.is_default_line && x.portfolio_id === pf) : null);
    const o = await ob([line('n1', 'p1'), up('w', { parent_id: 'n1' }, { parent_id: 'old' }), line('n2', 'p2'), up('w', { parent_id: 'n2' }, { parent_id: 'n1' })]);
    return { remote, o, r: await runReplay({ outbox: o, remote, userId: 'u' }) };
  };
  const a = await setup(true);
  assert.deepEqual(a.remote.log, [['update', 'w'], ['create', 'n2'], ['update', 'w']]);
  assert.deepEqual([a.r.failed, a.r.conflicts.length, a.o.count(), a.remote.rows.w.parent_id], [0, 0, 0, 'n2']);
  /* تعذّرت قراءة خطهم: الإنشاء يفشل بسببه بالعربية، والعمل ينتظر ولا يُرسل */
  const b = await setup(false);
  assert.equal(b.remote.rows.w.parent_id, 'old');
  assert.deepEqual(b.o.list().map(e => [e.key, e.status]), [['n1', 'failed'], ['w', 'pending'], ['w', 'pending']]);
  assert.match(b.o.list()[0].lastError, /خط المحفظة العام/);
  /* وإنشاؤنا الذي وصل من قبل يبقى نجاحاً */
  b.remote.rows.n1 = { id: 'n1' };
  await b.o.put({ ...b.o.list()[0], status: 'pending' });
  await runReplay({ outbox: b.o, remote: b.remote, userId: 'u' });
  assert.deepEqual([b.o.count(), b.remote.rows.w.parent_id], [0, 'n2']);
});

test('المشغّل: التعارض، وinflight يعود pending، والمصادقة، ومستخدم آخر لا يُعاد', async () => {
  const remote = fakeRemote({ c: { id: 'c', name: 'theirs', updated_at: 't9' } });
  const o = await ob([M.makeEntry({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'mine' }, base: { updated_at: 't0', fields: { name: 'A' } } })]);
  const r = await runReplay({ outbox: o, remote, userId: 'u' });
  assert.equal(r.conflicts.length, 1);
  assert.equal(o.list()[0].status, 'conflict');
  assert.deepEqual(o.list()[0].conflict.diffs, [{ field: 'name', mine: 'mine', base: 'A', theirs: 'theirs' }]);

  const o2 = new Outbox({ memory: true });
  o2.items = [{ ...M.makeEntry({ op: 'remove', table: 'concepts', key: 'z', userId: 'u' }), seq: 1, status: 'inflight' }];
  await o2.open('u');
  assert.equal(o2.list()[0].status, 'inflight', 'الفتح لا يمس ما قد يرسله تبويب آخر');
  const r2 = await runReplay({ outbox: o2, remote: fakeRemote(), userId: 'u' });
  assert.equal(r2.applied, 1, 'داخل القفل يُستعاد ويُرسل');

  const remote3 = fakeRemote({ c: { id: 'c', updated_at: 't0' } });
  let calls = 0;
  remote3.update = async () => { calls++; if (calls === 1) throw { status: 401, message: 'JWT expired' }; return { id: 'c' }; };
  const o3 = await ob([M.makeEntry({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'x' } })]);
  let refreshed = 0;
  await runReplay({ outbox: o3, remote: remote3, userId: 'u', refreshAuth: async () => { refreshed++; return true; } });
  assert.equal(refreshed, 1); assert.equal(o3.count(), 0, 'استؤنف بعد تجديد الجلسة');
  const o4 = await ob([M.makeEntry({ op: 'update', table: 'concepts', key: 'c', payload: { name: 'x' } })]);
  remote3.update = async () => { throw { status: 401 }; };
  const r4 = await runReplay({ outbox: o4, remote: remote3, userId: 'u', refreshAuth: async () => false });
  assert.equal(r4.auth, true); assert.equal(o4.list()[0].status, 'auth');

  const o5 = new Outbox({ memory: true });
  await o5.open('u');
  o5.items.push({ ...M.makeEntry({ op: 'remove', table: 'concepts', key: 'q', userId: 'other' }), seq: 1 });
  const remote5 = fakeRemote();
  await runReplay({ outbox: o5, remote: remote5, userId: 'u' });
  assert.deepEqual(remote5.log, [], 'مدخل مستخدم آخر لا يُعاد');
  assert.equal(o5.count(), 0, 'ومخفي عن القائمة');
});

test('الأمان: مدخلات مستخدم آخر أو بلا مستخدم تُحذف عند الفتح، وenqueue يرفض بلا مستخدم، وclearAll يفرّغ', async () => {
  const o = new Outbox({ memory: true });
  o.items = [
    { ...M.makeEntry({ op: 'remove', table: 'concepts', key: 'a', userId: 'other' }), seq: 1 },
    { ...M.makeEntry({ op: 'remove', table: 'concepts', key: 'b' }), seq: 2 },
    { ...M.makeEntry({ op: 'remove', table: 'concepts', key: 'c', userId: 'u' }), seq: 3 }
  ];
  await o.open('u');
  assert.deepEqual(o.items.map(e => e.key), ['c']);
  await assert.rejects(o.enqueue(M.makeEntry({ op: 'remove', table: 'concepts', key: 'x' })));
  await assert.rejects(o.enqueue(M.makeEntry({ op: 'remove', table: 'concepts', key: 'x', userId: 'other' })));
  await assert.rejects(new Outbox({ memory: true }).open(null));
  await o.clearAll();
  assert.equal(o.items.length, 0);
});

test('23505 على الربط (member_add/fent_add) نجاح', () => {
  assert.equal(M.classifyError({ code: '23505' }, 'member_add'), 'applied');
  assert.equal(M.classifyError({ code: '23505' }, 'fent_add'), 'applied');
  assert.equal(M.classifyError({ code: '23505' }, 'member_remove'), 'fatal');
});

test('الحذف: تعارض حين عدّل غيرك الصف، ونجاح حين حُذف أصلاً', async () => {
  const remote = fakeRemote({ c: { id: 'c', name: 'x', updated_at: 't9' }, d: { id: 'd', updated_at: 't0' } });
  const o = await ob([
    M.makeEntry({ op: 'remove', table: 'concepts', key: 'c', base: { updated_at: 't0', fields: {} } }),
    M.makeEntry({ op: 'remove', table: 'concepts', key: 'gone', base: { updated_at: 't0', fields: {} } }),
    M.makeEntry({ op: 'remove', table: 'concepts', key: 'd', base: { updated_at: 't0', fields: {} } })
  ]);
  const r = await runReplay({ outbox: o, remote, userId: 'u' });
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].conflict.remove, true);
  assert.deepEqual(remote.log, [['remove', 'd']], 'لا يُحذف ما عدّله غيرك');
  assert.equal(r.applied, 2);
});

test('القرار: إعادة بعد ردّ ضائع لا تكرره', async () => {
  const decisions = [];
  const remote = {
    async recordDecision(tb, itemId, d) { const row = { id: 'srv' + decisions.length, item_id: itemId, outcome: d.outcome, decided_at: new Date().toISOString() }; decisions.push(row); if (decisions.length === 1) throw new TypeError('Failed to fetch'); return row; },
    async findDecision(itemId, outcome, since) { return decisions.find(d => d.item_id === itemId && d.outcome === outcome && d.decided_at >= since) || null; }
  };
  const o = await ob([M.makeEntry({ op: 'decision', table: 'decisions', key: 'dc_1', payload: { tb: 'projects', itemId: 'p1', input: { outcome: 'نعم' } } })]);
  const r1 = await runReplay({ outbox: o, remote, userId: 'u' });
  assert.equal(r1.network, true);
  const r2 = await runReplay({ outbox: o, remote, userId: 'u', force: true });
  assert.equal(r2.applied, 1); assert.equal(decisions.length, 1, 'لا قرار مكرر');
  assert.equal(o.count(), 0);
  /* بلا وسيلة بحث: المدخل غير المؤكد لا يُعاد تلقائياً */
  const o2 = new Outbox({ memory: true });
  o2.items = [{ ...M.makeEntry({ op: 'decision', table: 'decisions', key: 'dc_2', userId: 'u', payload: { tb: 'projects', itemId: 'p1', input: { outcome: 'لا' } } }), seq: 1, status: 'inflight' }];
  await o2.open('u');
  let sent = 0;
  await runReplay({ outbox: o2, remote: { async recordDecision() { sent++; return {}; } }, userId: 'u' });
  assert.equal(sent, 0); assert.equal(o2.list()[0].status, 'failed');
  assert.match(o2.list()[0].lastError, /تحقق قبل الإعادة/);
});

/* ─── تكامل المتجر ─── */
const seed = () => ({
  councils: [{ id: 'c1', name_ar: 'أ', is_active: true, sort_order: 1 }, { id: 'c2', name_ar: 'ب', is_active: true, sort_order: 2 }],
  portfolios: [{ id: 'p1', name_ar: 'رواد', council_id: 'c1' }],
  concepts: [{ id: 'l1', name: 'خط', portfolio_id: 'p1', is_active: true, updated_at: 't0' }],
  products: [], initiatives: [], projects: [], formations: [], decisions: [],
  individuals: [], entities: [], formation_members: [], formation_entities: [], project_phases: [], audit_log: [], baselines: []
});
async function bootStore() {
  for (const k of Object.keys(mem)) delete mem[k];
  mem.manzuma_wb_v4 = JSON.stringify(seed());
  mem['manzuma.council'] = 'c1';
  const o = new Outbox({ memory: true });
  await o.open('local');
  const ad = new OutboxAdapter(remoteSim(new LocalAdapter()), o, { userId: 'local' });
  const s = new Store(ad);
  s.adapter.logAudit = async (e) => ({ id: Math.random(), ...e });
  await s.boot();
  return { s, o, ad, server: () => JSON.parse(mem.manzuma_wb_v4) };
}

test('المتجر دون اتصال: تعديل تفاؤلي بأساس صحيح، ويبقى بعد reload، ويُعاد عند العودة', async () => {
  const { s, o, ad, server } = await bootStore();
  mem['mw-remote-down'] = '1';
  await s.actUpdate('concepts', 'l1', { name: 'خط جديد' });
  assert.equal(s.full.concepts[0].name, 'خط جديد', 'تفاؤلي');
  assert.equal(server().concepts[0].name, 'خط', 'لم يصل الخادم');
  assert.equal(o.count(), 1);
  assert.deepEqual(o.list()[0].base, { updated_at: 't0', fields: { name: 'خط' } });
  assert.equal(s.online, false);
  await s.actCreate('projects', { id: 'pr1', name: 'مشروع', parent_id: 'l1', entity_type: 'مشروع' });
  assert.equal(o.count(), 2);
  await s.reload();
  assert.equal(s.full.concepts[0].name, 'خط جديد', 'بعد إعادة القراءة يبقى');
  assert.ok(s.full.projects.some(p => p.id === 'pr1'));
  delete mem['mw-remote-down'];
  const r = await ad.replay();
  assert.equal(r.applied, 2);
  assert.equal(server().concepts[0].name, 'خط جديد');
  assert.ok(server().projects.some(p => p.id === 'pr1'));
  assert.deepEqual(JSON.parse(mem['mw-remote-log']).map(x => x.op), ['update', 'create'], 'بالترتيب');
  assert.equal(o.count(), 0);
});

test('المتجر دون اتصال: الحساس يرفض، والتراجع يلغي أو يدمج', async () => {
  const { s, o } = await bootStore();
  mem['mw-remote-down'] = '1';
  await s.actUpdate('concepts', 'l1', { name: 'x' });   /* يفعّل حال «دون اتصال» */
  await assert.rejects(() => s.purgeTrash([]), e => e.code === 'OFFLINE_SENSITIVE' && /الحذف النهائي/.test(e.message));
  await assert.rejects(() => s.mergeCouncils('c2', 'c1'), e => e.code === 'OFFLINE_SENSITIVE');
  await assert.rejects(() => s.recordDecision('initiatives', { id: 'i' }, { outcome: 'o', supersedes: 'd' }), e => e.code === 'OFFLINE_SENSITIVE');
  await assert.rejects(() => s.setFlat(true), e => e.code === 'OFFLINE_SENSITIVE');
  await assert.rejects(async () => s.adapter.setSetting('x', 1), e => e.code === 'OFFLINE_SENSITIVE' && /الإعدادات/.test(e.message));
  assert.equal(await s.purgeExpired(), 0);
  /* التراجع إلى الأصل يلغي المدخل */
  await s.actUpdate('concepts', 'l1', { name: 'خط' });
  assert.equal(o.count(), 0);
  /* الحذف ثم الاستعادة (المحذوفات) يلغيان */
  await s.actRemove('concepts', 'l1');
  assert.equal(o.count(), 1);
  const t = s.full.trash?.find(x => x.id === 'l1') || { ...s.full.concepts[0], _tb: 'concepts' };
  await s.restoreTrash(t);
  assert.equal(o.count(), 0, 'الحذف والاستعادة قبل الإرسال لا يصلان الخادم');
  /* إنشاء ثم حذف قبل الإرسال: الحذف إلى المحذوفات يُطوى في الإنشاء (يصل مستعاداً لا مفقوداً) */
  await s.actCreate('formations', { id: 'f9', name_ar: 'ت' });
  await s.actRemove('formations', 'f9');
  assert.equal(o.count(), 1);
  assert.equal(o.list()[0].op, 'create');
  assert.ok(o.list()[0].payload.deleted_at);
  /* والحذف الصريح بعد إنشاء معلّق يلغيهما */
  await s.adapter.create('tasks', { id: 't9', title: 'م' });
  await s.adapter.remove('tasks', 't9');
  assert.equal(o.count(), 1);
  delete mem['mw-remote-down'];
});

test('replay: an edit merged into an entry while it is in flight is sent next, not lost', async () => {
  const ob = await new Outbox({ memory: true }).open('u');
  const row = { id: 'p1', name: 'a', updated_at: 't0' };
  const sent = [];
  const remote = {
    fetchRow: async () => ({ ...row }),
    update: async (t, k, p) => {
      sent.push({ ...p });
      if (sent.length === 1) { const e = ob.list()[0]; await ob.put({ ...e, status: 'pending', payload: { ...e.payload, name: 'c' } }, false); }
      Object.assign(row, p, { updated_at: 't' + sent.length }); return { ...row };
    }
  };
  await ob.enqueue(M.makeEntry({ op: 'update', table: 'products', key: 'p1', payload: { name: 'b' }, base: { updated_at: 't0', fields: { name: 'a' } }, userId: 'u' }));
  await runReplay({ outbox: ob, remote, userId: 'u' });
  const r2 = await runReplay({ outbox: ob, remote, userId: 'u' });
  assert.equal(r2.conflicts.length, 0);
  assert.equal(row.name, 'c');
  assert.equal(ob.count(), 0);
});

/* v6.69 (T4): سجل التغييرات دون اتصال يُلحق بالمدخل ويُكتب بعد وصوله */
test('v6.69: logAudit دون اتصال يُلحق بآخر مدخل، والإعادة تكتبه بعد الكتابة', async () => {
  const o = new Outbox({ memory: true });
  await o.open('u');
  const remote = fakeRemote({ c: { id: 'c', updated_at: 't0' } });
  const audits = [];
  remote.logAudit = async (a) => { audits.push(a); return a; };
  const ad = new OutboxAdapter(remote, o, { userId: 'u' });
  ad.netDown = true;
  await ad.update('concepts', 'c', { status: 'archived' });
  const row = await ad.logAudit({ action: 'status_archived', summary_ar: 'أرشفة' });
  assert.equal(o.count(), 1, 'لا مدخل إضافي');
  assert.equal(o.list()[0].audits.length, 1);
  assert.equal(row._pending, true);
  assert.equal(audits.length, 0);
  const r = await runReplay({ outbox: o, remote, userId: 'u' });
  assert.equal(r.applied, 1);
  assert.deepEqual(audits.map(a => a.action), ['status_archived']);
  assert.equal(o.count(), 0);
});

/* v6.69 (PM-2/T2): لا دمج للمجالس والطابور غير فارغ */
test('v6.69: دمج المجالس يُرفض ما دام في الطابور تعديلات', async () => {
  const { s, o } = await bootStore();
  mem['mw-remote-down'] = '1';
  await s.actCreate('portfolios', { id: 'p9', name_ar: 'جديدة', council_id: 'c2' });
  delete mem['mw-remote-down'];
  s.adapter.setNetDown(false);
  assert.equal(o.count(), 1);
  s.auth = { isOwner: true, user: { email: 'o@x' } };
  await assert.rejects(() => s.mergeCouncils('c2', 'c1'), e => e.code === 'OUTBOX_PENDING');
});

/* v6.70: المالية — upsert بالمفتاح item_id، والرفض بلا صلاحية قبل الطابور */
import * as v670 from '../js/outbox-model.js';
test('v6.70: دمج تعديلات المالية المتتالية والأساس الأقدم يغلب', () => {
  const a = { ...v670.makeEntry({ op: 'upsert', table: 'finance', key: 'w1', payload: { budget: 100 }, base: { updated_at: 't0', fields: { budget: null } } }), seq: 1 };
  const b = v670.makeEntry({ op: 'upsert', table: 'finance', key: 'w1', payload: { spent: 85, budget: 120 }, base: { updated_at: 't1', fields: { spent: null, budget: 100 } } });
  const ops = v670.coalesce([a], b);
  assert.equal(ops.add, null);
  assert.deepEqual(ops.put[0].payload, { budget: 120, spent: 85 });
  assert.equal(ops.put[0].base.updated_at, 't0');
  assert.equal(ops.put[0].base.fields.budget, null);
  /* مفتاح آخر لا يُدمج */
  const c = v670.makeEntry({ op: 'upsert', table: 'finance', key: 'w2', payload: { budget: 1 } });
  assert.equal(v670.coalesce([a], c).add, c);
  /* الإسقاط على البيانات */
  const full = { finance: [] };
  v670.applyToState(full, { ...a, payload: { budget: 100 } });
  v670.applyToState(full, { ...a, payload: { spent: 5 } });
  assert.deepEqual(full.finance, [{ budget: 100, item_id: 'w1', spent: 5 }]);
});
test('v6.70: كتابة المالية بلا صلاحية تُرفض قبل الطابور وتُصنَّف نهائية', () => {
  assert.throws(() => v670.guardFinance(false), /لا تملك صلاحية المالية/);
  assert.doesNotThrow(() => v670.guardFinance(true));
  assert.equal(v670.classifyError(v670.financeError()), 'fatal');
  assert.equal(v670.SENSITIVE_METHODS.setUserFinance, 'access');
});

/* ─── ما يصل أثناء تمريرة إعادة جارية: لا يبقى عالقاً، ولا يتكرر، ولا تدور الإعادة بلا نهاية ───
   مؤقّتات مزيّفة، وخادم يُحبس فيه الطلب بمعرّفه (gate) حتى يُفتح. */
async function replayBench(t, { fail = () => null } = {}, run) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let online = false;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get onLine() { return online; } } });
  const settle = async () => { for (let r = 0; r < 2; r++) { for (let i = 0; i < 300; i++) await Promise.resolve(); await new Promise(res => setImmediate(res)); } };
  const tick = async (ms, step = 100) => { for (let x = 0; x < ms; x += step) { t.mock.timers.tick(step); await settle(); } };
  const sent = [], gates = {};
  let inFlight = 0, most = 0, reads = 0;
  const call = async (id, v) => {
    sent.push(id); most = Math.max(most, ++inFlight);
    try { await gates[id]?.wait; const e = fail(id); if (e) throw e; return v; } finally { inFlight--; }
  };
  const remote = { create: (_t, r) => call(r.id, r), update: (_t, id, p) => call(id, { id, ...p }), logAudit: async () => {} };
  const o = await new Outbox({ memory: true }).open('u'), refresh = o.refresh.bind(o);
  o.bc?.close(); o.bc = null;   /* بلا بثّ طوابير الاختبارات الأخرى: القراءات قراءات هذا الطابور وحده */
  o.refresh = () => { reads++; return refresh(); };
  const ad = new OutboxAdapter(remote, o, { userId: 'u' });
  try {
    await run({ o, ad, sent, settle, tick, add: (id) => ad.create('concepts', { id, name: id }), left: () => o.list().map(e => `${e.key}:${e.status}`),
      hold: (id) => { gates[id] = {}; gates[id].wait = new Promise(res => { gates[id].open = res; }); return gates[id]; },
      connect: async () => { online = true; ad.replay({ force: true }).catch(() => {}); await settle(); }, stats: () => ({ most, reads }) });
  } finally { clearTimeout(ad._timer); Object.defineProperty(globalThis, 'navigator', was); t.mock.timers.reset(); }
}
for (const [name, ms] of [['والتمريرة أطول من مؤقّته (S1)', 700], ['والتمريرة تنتهي قبل مؤقّته (S1b)', 200]]) {
  test(`الطابور: تعديل يُضاف أثناء الإعادة يُرسل وحده بعدها، ${name}`, (t) => replayBench(t, {}, async ({ add, tick, settle, hold, connect, left, sent, stats }) => {
    await add('a'); await add('b'); await tick(600);
    const g = hold('b'); await connect();
    await add('c'); await tick(ms); g.open(); await settle(); await tick(5000);
    assert.deepEqual(left(), []); assert.deepEqual(sent, ['a', 'b', 'c']); assert.equal(stats().most, 1, 'طلب واحد في كل لحظة');
  }));
}
test('الطابور: «أعد المحاولة» أثناء الإعادة تُرسل بعدها (S2)', (t) => replayBench(t, {}, async ({ o, ad, add, tick, settle, hold, connect, left, sent }) => {
  await add('a'); await add('b'); const e = o.list()[0]; await o.put({ ...e, status: 'failed' }); await tick(600);
  const g = hold('b'); await connect();
  ad.retry(e.id); await settle(); g.open(); await tick(5000);
  assert.deepEqual(left(), []); assert.deepEqual(sent, ['b', 'a']);
}));
test('الطابور: المحجوب بأب مرفوض يبقى معلّقاً، بتمريرة واحدة زائدة لا بدوران (S4)', (t) => replayBench(t, { fail: id => (id === 'a' ? Object.assign(new Error('rls'), { code: '42501' }) : null) }, async ({ ad, add, tick, settle, hold, connect, left, sent, stats }) => {
  await add('a'); await add('b'); await ad.create('products', { id: 'p', concept_id: 'a' }); await tick(600);
  const g = hold('b'); await connect(); ad.replay({ force: true }); await settle(); const before = stats().reads; g.open(); await tick(5000); const after = stats().reads; await tick(120000, 500);
  assert.deepEqual(left(), ['a:failed', 'p:pending']); assert.deepEqual(sent, ['a', 'b'], 'المرفوض والمحجوب لا يُعاد إرسالهما');
  assert.deepEqual([after - before, stats().reads], [2, after], 'قراءة بعد إرسال b، ثم تمريرة زائدة واحدة، ثم سكون');
}));
test('الطابور: استيراد 40 عملاً يعود الاتصال في منتصفه يصل كله بترتيبه بلا تكرار (S6)', (t) => replayBench(t, {}, async ({ add, tick, hold, connect, left, sent, stats }) => {
  const ids = Array.from({ length: 40 }, (_, i) => 'i' + i);
  for (const id of ids.slice(0, 20)) await add(id);
  const g = hold('i19'); await connect();
  for (const id of ids.slice(20)) { await add(id); await tick(10, 10); }
  await tick(600); g.open(); await tick(10000);
  assert.deepEqual(left(), []); assert.deepEqual(sent, ids); assert.equal(stats().most, 1);
}));

/* المراجعة الأخيرة قبل v6.170.0 */
test('move-1: خط المحفظة العام في المحذوفات أو المؤرشف يُستعاد قبل أن يُلحق به العمل، فلا يختفي', async () => {
  for (const gone of [{ deleted_at: '2026-12-01T00:00:00Z', is_active: false }, { archived_at: '2026-12-01T00:00:00Z', status: 'archived' }]) {
    const remote = fakeRemote({ w: { id: 'w', parent_id: 'old', updated_at: 't0' }, theirs: { id: 'theirs', portfolio_id: 'p1', is_default_line: true, ...gone } });
    remote.fail.set('n1', { code: '23505', message: 'duplicate key value violates unique constraint "uq_wb_concepts_default_line"' });
    remote.findDefaultLine = async () => remote.rows.theirs;
    const o = await ob([line('n1', 'p1'), up('w', { parent_id: 'n1' }, { parent_id: 'old' })]);
    const r = await runReplay({ outbox: o, remote, userId: 'u' });
    assert.deepEqual([r.failed, r.conflicts.length, o.count(), remote.rows.w.parent_id], [0, 0, 0, 'theirs']);
    const l = remote.rows.theirs;
    assert.ok(!l.deleted_at && !l.archived_at && l.is_active === true && l.status !== 'archived', JSON.stringify(l));
  }
});
test('لا تعارض مع القيم الافتراضية للخادم: إضافة ثم نقل ثم إيقاف، كلها دون اتصال', async () => {
  const remote = fakeRemote({ old: { id: 'old' } }), create = remote.create;
  remote.create = async (t, row) => { const x = await create(t, row); if (t === 'projects') Object.assign(remote.rows[row.id], { status: 'active', updated_at: 't9' }); return x; };
  const add = M.makeEntry({ op: 'create', table: 'projects', key: 'w', payload: { id: 'w', parent_id: 'old' } });
  const o = await ob([add, line('n1', 'p1'), up('w', { parent_id: 'n1' }, { parent_id: 'old' }), up('w', { status: 'paused' }, { status: null })]);
  const r = await runReplay({ outbox: o, remote, userId: 'u' });
  assert.deepEqual([r.failed, r.conflicts.length, o.count()], [0, 0, 0]);
  assert.deepEqual([remote.rows.w.parent_id, remote.rows.w.status], ['n1', 'paused']);
});
test('الوقت نفسه بصيغتين ليس تعارضاً، والوقت المختلف تعارض', () => {
  const e = up('w', { archived_at: null }, { archived_at: '2026-12-25T10:00:00.000Z' });
  assert.deepEqual(M.detectConflict(e, { updated_at: 't1', archived_at: '2026-12-25T10:00:00+00:00' }), []);
  assert.equal(M.detectConflict(e, { updated_at: 't1', archived_at: '2026-12-25T11:00:00+00:00' }).length, 1);
});
test('نقل إلى محفظة أُنشئت في الطابور (portfolio_override_id) يصل بعد إنشائها', () => {
  const pf = M.makeEntry({ op: 'create', table: 'portfolios', key: 'pN', payload: { id: 'pN' } });
  const q = queued([up('w', { name: 'ب' }, { name: 'أ' }), pf, up('w', { portfolio_override_id: 'pN' }, { portfolio_override_id: 'p1' })]);
  assert.deepEqual(q.map(e => [e.op, e.key]), [['update', 'w'], ['create', 'pN'], ['update', 'w']]);
});

test('تعديل يشير إلى مسؤول أو مرحلة أُنشئا بعده في الطابور يُرسل بعدهما', () => {
  for (const [table, refTable, field] of [['tasks', 'individuals', 'assignee_individual_id'], ['project_phases', 'project_phases', 'depends_on_phase_id']]) {
    const q = queued([
      E({ op: 'create', table, key: 'a', payload: { id: 'a' } }, 1),
      E({ op: 'create', table: refTable, key: 'r', payload: { id: 'r' } }, 2),
      E({ op: 'update', table, key: 'a', payload: { [field]: 'r' } }, 3)
    ]);
    assert.deepEqual(q.map(e => [e.op, e.key]), [['create', 'a'], ['create', 'r'], ['update', 'a']], field);
    assert.deepEqual(M.refsOf(q[2]), ['r']);
  }
});

test('حذف ثم «تراجع» ثم حذف دون اتصال: الحذف الأول يبقى فيصل الخادم', () => {
  const q = queued([
    E({ op: 'remove', table: 'tasks', key: 't' }, 1),
    E({ op: 'create', table: 'tasks', key: 't', payload: { id: 't', title: 'أ' } }, 2),
    E({ op: 'remove', table: 'tasks', key: 't' }, 3)
  ]);
  assert.deepEqual(q.map(e => [e.op, e.key]), [['remove', 't']]);
});
