/* قارئ البطاقات (A4) وقناتاها (A5) وشارة الاتصال (A3): ما قُرئ متأخراً لا يغلب الأحدث، ورفض قناة لا يُسكت الأخرى */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { afterAction, cardsSig, installCardsLive, isWrite, page } from '../js/cards-live.js';
import { OutboxAdapter } from '../js/data/outbox-adapter.js';
import { Store } from '../js/store.js';
import { inOneOp } from '../js/one-op.js';
import { connState } from '../js/conn-state.js';
import { newRealtimeTables } from '../js/data/realtime-tables.js';

const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
const quiet = async (fn) => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };
const ph = (id, item, extra = {}) => ({ id, item_id: item, status: 'not_started', ...extra });
const fullOf = () => ({ features: { cards: true }, projects: [{ id: 'w1', card_type: 'brand' }, { id: 'w9' }], initiatives: [], products: [],
  card_people: [], card_reqs: [], card_updates: [{ id: 'u1', item_id: 'w1' }], card_entries: [], council_seats: [{ id: 's1' }], project_phases: [ph('g1', 'w1'), ph('z1', 'w9')] });
/* متجر صغير: كل قراءة تعيد لقطة من db كما كانت حين بدأت، ولا تصل إلا بـ go() */
function rig({ auto = true } = {}) {
  const db = fullOf(), reads = [];
  const store = { full: fullOf(), auth: { user: { id: 'me' } }, emits: 0, reloads: 0, _reapply() {}, emit() { this.emits++; }, async reload() { this.reloads++; },
    adapter: { loadCards: (ids) => {
      const { projects, initiatives, products, features, ...rows } = structuredClone(db); void projects; void initiatives; void products; void features;
      rows.project_phases = rows.project_phases.filter(p => ids.includes(p.item_id));
      return new Promise((ok, no) => { const r = { ok: () => ok(rows), no: () => no(new Error('سقطت')) }; reads.push(r); if (auto) r.ok(); });
    } } };
  return { db, store, reads };
}

test('سطر جديد في القاعدة يصل، ومراحل بقية الأعمال تبقى، وبلا جديد لا رسم', async () => {
  const { db, store } = rig();
  db.card_updates.push({ id: 'u2', item_id: 'w1' }); db.project_phases = [ph('g1', 'w1', { status: 'completed' })];
  await afterAction(store);
  assert.equal(store.full.card_updates.length, 2); assert.equal(store.emits, 1); assert.equal(store.reloads, 0);
  assert.deepEqual(store.full.project_phases.map(p => [p.id, p.status]).sort(), [['g1', 'completed'], ['z1', 'not_started']]);
  await afterAction(store); assert.equal(store.emits, 1);
});
test('المقارنة لا تعد ترتيب الأسطر ولا الحقول ولا الفارغ تغييراً', () => {
  const a = fullOf(), b = fullOf(); a.card_updates = [{ id: 'u1', item_id: 'w1' }, { id: 'u2', item_id: 'w1', done: null }]; b.card_updates = [{ item_id: 'w1', id: 'u2' }, { id: 'u1', item_id: 'w1' }];
  b.card_people = [{ id: 'cp', deleted_at: 'x' }]; assert.equal(cardsSig(a), cardsSig(b));
  b.project_phases[1].status = 'completed'; assert.equal(cardsSig(a), cardsSig(b), 'مرحلة ليست لبطاقة'); b.project_phases[0].status = 'completed'; assert.notEqual(cardsSig(a), cardsSig(b));
});
test('قراءة وصلت بعد حفظ أو حدث لا تغلبه: تُعاد مرة', async () => {
  for (const change of [(s) => s.full.council_seats.push({ id: 's2' }), (s) => { s.full = fullOf(); s.full.council_seats.push({ id: 's2' }); }]) {
    const { db, store, reads } = rig({ auto: false }), p = afterAction(store);
    db.council_seats.push({ id: 's2' }); change(store); reads[0].ok(); await tick();
    assert.equal(reads.length, 2, 'قراءة ثانية'); reads[1].ok(); await p;
    assert.deepEqual(store.full.council_seats.map(s => s.id), ['s1', 's2']);
  }
});
test('قراءة بدأت قبل الفعل ووصلت بعد قراءته لا تعيد القديم', async () => {
  const { db, store, reads } = rig({ auto: false }), doc = Object.assign(new EventTarget(), { hidden: false, querySelector: () => null }), win = new EventTarget();
  const live = installCardsLive(store, { doc, win }); live.request(); await tick(5); assert.equal(reads.length, 1);
  db.card_updates.push({ id: 'u2', item_id: 'w1' }); const p = afterAction(store); reads[1].ok(); await p;
  assert.equal(store.full.card_updates.length, 2); reads[0].ok(); await tick(5);
  assert.equal(store.full.card_updates.length, 2); assert.equal(reads.length, 2); live.stop();
});
test('قراءة فشلت أو خرج صاحبها أثناءها لا تمس شيئاً', async () => {
  for (const out of [false, true]) {
    const { db, store, reads } = rig({ auto: false }), was = JSON.stringify(store.full); db.card_updates = [];
    const p = quiet(() => afterAction(store, false)); if (out) { store.auth.user = null; reads[0].ok(); } else reads[0].no();
    await p; assert.equal(JSON.stringify(store.full), was); assert.equal(store.emits, 0);
  }
});
test('محوّل بلا loadCards: التحميل الكامل كما كان', async () => { const { store } = rig(); delete store.adapter.loadCards; await afterAction(store); assert.equal(store.reloads, 1); });

test('تحميل كامل بدأ قبل الفعل ووصل بعده لا يعيد القديم، من reload ومن حدث غير مفهوم', async () => {
  for (const by of ['reload', 'event']) {
    const db = fullOf(); db.projects.push({ id: 'w8' }); let land, fire;
    const s = new Store({ loadAll: () => { const x = structuredClone(db); return new Promise(r => { land = () => r(x); }); }, loadCards: async () => { const x = structuredClone(db); return { ...x, project_phases: x.project_phases.filter(p => p.item_id === 'w1') }; }, subscribe: async (cb) => { fire = cb; return true; } });
    s.full = structuredClone(db); const doc = globalThis.document; globalThis.document = Object.assign(new EventTarget(), { hidden: false });
    try {
      let p; if (by === 'reload') p = s.reload(); else { await s.startRealtime(); fire({ table: 'wb_x', eventType: 'INSERT', new: { id: 1 } }); await tick(300); }
      db.project_phases = [ph('g1', 'w1', { status: 'completed' }), ph('z1', 'w9')]; db.card_updates.push({ id: 'u2', item_id: 'w1' }); await afterAction(s);
      land(); await p; await tick(5);
    } finally { globalThis.document = doc; }
    assert.equal(s.full.project_phases.find(x => x.id === 'g1').status, 'completed', by); assert.equal(s.full.card_updates.length, 2, by); assert.equal(s.full.project_phases.length, 2);
    /* وتحميل بدأ بعد الفعل هو الأحدث */
    db.card_updates.push({ id: 'u3', item_id: 'w1' }); const q = s.reload(); land(); await q; assert.equal(s.full.card_updates.length, 3);
  }
});
test('قراءة خلفية فشلت لا تعلن الانقطاع، وقراءة نجحت تنهيه، والفعل وحده يعلنه', async () => {
  let down = true; const net = async () => { if (down) throw new TypeError('Failed to fetch'); return []; };
  const a = new OutboxAdapter({ cardCall: net, loadCards: net, loadAll: net }); let reads = 0; a.addEventListener('read', () => reads++);
  await assert.rejects(a.cardCall('links_state', {})); await assert.rejects(a.loadCards([])); assert.equal(a.online, true); assert.equal(reads, 0);
  for (const read of [() => a.cardCall('links_state', {}), () => a.loadCards([]), () => a.loadAll()]) {
    down = true; await assert.rejects(a.cardCall('review', {})); assert.equal(a.online, false); down = false; await read(); assert.equal(a.online, true);
  }
  assert.equal(reads, 3);
});
test('loadCards: الجلسة لصاحب التبويب قبل القراءة وبعدها، وإلا فلا تغيير', async () => {
  const { SupabaseAdapter } = await import('../js/data/supabase-adapter.js');
  const run = async (...ids) => { let n = 0, sent = 0; const a = new SupabaseAdapter(); a.featureFlags = { councilSeats: true };
    const q = new Proxy({}, { get: (_t, k) => (k === 'then' ? (ok) => { sent++; ok({ data: [], error: null }); } : () => q) });
    a.client = { auth: { getSession: async () => { const id = ids[Math.min(n++, ids.length - 1)]; return { data: { session: id ? { user: { id } } : null } }; } }, from: () => q };
    const { store } = rig(), was = JSON.stringify(store.full); store.adapter = a; await quiet(() => afterAction(store, false)); return { same: JSON.stringify(store.full) === was, sent }; };
  assert.equal((await run('me')).same, false, 'صاحبه: تُعتمد'); assert.deepEqual(await run('other'), { same: true, sent: 0 }); assert.equal((await run('me', 'other')).same, true); assert.equal((await run(null)).same, true);
});

test('متى يقرأ: ثبوت القناة مرة لكل عودة، والتبويب، وواحدة في كل مرة وبينها مهلة', async () => {
  const { store, reads } = rig(); let t = 1e6;
  const doc = Object.assign(new EventTarget(), { hidden: false, querySelector: () => ({}) }), win = Object.assign(new EventTarget(), { location: { hash: '#today' } });
  let links = 0; page.links = () => links++;
  const live = installCardsLive(store, { doc, win, now: () => t });
  live.channel({ joined: true, ok: null }); live.channel({ joined: true, ok: true }); await tick(5); assert.equal(reads.length, 1); assert.equal(links, 1);
  live.channel({ joined: false, ok: null }); t += 6000; live.channel({ joined: true, ok: null }); await tick(5); assert.equal(reads.length, 2);
  t += 6000; doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange')); await tick(5); assert.equal(reads.length, 2);
  doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange')); await tick(5); assert.equal(reads.length, 3);
  live.request(); await tick(20); assert.equal(reads.length, 3, 'المهلة لم تنقضِ');
  live.stop(); page.links = null; t += 9000; live.request(); await tick(5); assert.equal(reads.length, 3);
  const b = installCardsLive(store, { doc, win, now: () => t }); page.enter(); await tick(5); assert.equal(reads.length, 4, 'فتح الصفحة'); t += 9000; page.enter(); await tick(5); assert.equal(reads.length, 4, 'إعادة رسمها ليست فتحاً'); b.stop();
});

test('شارة الاتصال: «مزامنة حية» بتأكيد كل القنوات وحده', () => {
  const on = { joined: true, ok: true }, no = { joined: true, ok: false }, na = { joined: true, ok: null };
  assert.equal(connState({ rt: {} })[1], 'متصل'); assert.equal(connState({ rt: { cards: on, rest: na } })[1], 'متصل'); assert.equal(connState({ rt: { cards: on, rest: no } })[1], 'متصل');
  assert.equal(connState({ rt: { cards: on, rest: on } })[1], 'متصل · مزامنة حية'); assert.equal(connState({ booting: true })[0], 'loading');
  assert.deepEqual(connState({ trouble: ['error', 'غير متصل بالإنترنت'], rt: { cards: on } }), ['error', 'غير متصل بالإنترنت']); assert.equal(connState({ local: true })[0], 'local');
});

/* ─── القناتان بمقبس مزيف: الخادم يرفض القائمة كلها إن كان فيها جدول غير منشور، والعميل يرى SUBSCRIBED مع ذلك ─── */
async function sockets(bad) {
  const { SupabaseAdapter } = await import('../js/data/supabase-adapter.js'), { createClient } = await import('../js/vendor/supabase-js-2.117.2.js');
  const chans = {}, live = { sock: null };
  class WS { static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    constructor() { this.readyState = 0; live.sock = this; setTimeout(() => { this.readyState = 1; this.onopen?.({}); }, 2); }
    send(d) {
      const m = JSON.parse(d), arr = Array.isArray(m), [jr, ref, topic, ev, p] = arr ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload];
      const out = (e, pl, r = null) => setTimeout(() => this.onmessage?.({ data: JSON.stringify(arr ? [jr, r, topic, e, pl] : { join_ref: jr, ref: r, topic, event: e, payload: pl }) }), 2);
      if (ev !== 'phx_join') { out('phx_reply', { status: 'ok', response: {} }, ref); return; }
      const pc = p.config.postgres_changes, ok = !pc.some(x => bad.has(x.table)); chans[topic.replace('realtime:', '')] = { tables: pc.map(x => x.table), ok, out };
      out('phx_reply', { status: 'ok', response: { postgres_changes: pc.map((x, i) => ({ id: i + 1, ...x })) } }, ref);
      setTimeout(() => out('system', { extension: 'postgres_changes', status: ok ? 'ok' : 'error', message: 'x', channel: topic }), 5);
    }
    close() { this.readyState = 3; this.onclose?.({ code: 1000 }); } }
  const a = new SupabaseAdapter(), states = {}, joins = [], got = [];
  a.client = createClient('http://x.invalid', 'k', { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: WS, reconnectAfterMs: () => 30 } });
  Object.assign(a, { hasCouncils: true, hasOrgs: true, hasBrands: true, featureFlags: { councilSeats: true, cards: true, councilReqs: true } });
  const ok = await a.subscribe((e) => got.push(e.table), (n, s) => { states[n] = s; joins.push([n, s.joined]); }); await tick(40);
  const send = (ch, table) => { const c = chans[ch]; if (c.ok) c.out('postgres_changes', { ids: [c.tables.indexOf(table) + 1], data: { schema: 'public', table, type: 'INSERT', commit_timestamp: 'x', columns: [{ name: 'id', type: 'text' }], record: { id: 'n' }, errors: null } }); return tick(20); };
  return { a, ok, states, joins, got, chans, send, live, shut: () => { live.sock.close(); return a.client.realtime.disconnect(); } };
}
test('جدول غير منشور يُسقط «wb-realtime» وحدها، وأحداث البطاقات تصل، والشارة لا تدّعي', () => quiet(async () => {
  const s = await sockets(new Set(['wb_orgs'])); assert.equal(s.ok, true);
  assert.deepEqual(s.states, { cards: { joined: true, ok: true }, rest: { joined: true, ok: false } }); assert.equal(connState({ rt: s.states })[1], 'متصل');
  await s.send('wb-cards', 'wb_card_updates'); await s.send('wb-realtime', 'wb_items'); assert.deepEqual(s.got, ['wb_card_updates']);
  assert.ok(!s.chans['wb-realtime'].tables.some(t => s.chans['wb-cards'].tables.includes(t)), 'لا جدول في القناتين');
  /* انقطاع ثم عودة: ثبوت واحد جديد، فقراءة واحدة تسد ما فات */
  const { store, reads } = rig(), win = new EventTarget(), doc = Object.assign(new EventTarget(), { hidden: false, querySelector: () => null });
  const live = installCardsLive(store, { doc, win, now: () => performance.now() * 1000 }); live.channel(s.states.cards); await tick(10); assert.equal(reads.length, 1);
  s.joins.length = 0; s.live.sock.readyState = 3; s.live.sock.onclose?.({ code: 1006 });
  for (let i = 0; i < 300 && !s.joins.some(([n, j]) => n === 'cards' && j); i++) await tick(20);
  const seq = s.joins.filter(([n]) => n === 'cards').map(([, j]) => j); assert.ok(seq.includes(false), 'الانقطاع يُعرف'); for (const j of seq) live.channel({ joined: j, ok: null });
  await tick(20); assert.equal(reads.length, 2); live.stop(); await s.a.unsubscribe(); assert.equal(s.a.rtChannels.length, 0); await s.shut();
}));
test('كل جدول في «wb-cards» له أمر نشر في الترحيلات', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url), sql = readdirSync(dir).filter(f => f.endsWith('.sql')).map(f => readFileSync(new URL(f, dir), 'utf8')).filter(t => /supabase_realtime/.test(t) && /ADD TABLE/i.test(t));
  const tables = newRealtimeTables({ cards: true, unify: true, councilSeats: true }); assert.equal(tables.length, 6);
  for (const t of tables) assert.ok(sql.some(x => new RegExp(`'${t}'|ADD TABLE[^;]*\\b${t}\\b`, 'i').test(x)), t);
});

/* ─── حارس التحميل الكامل: ما حُفظ والقراءة في الطريق لا تمحوه قراءة أقدم (R1، 6.3) ─── */
/* كل قراءة لقطة من db حين بدأت، ولا تصل إلا بـ reads[i]() */
function slow(extra = {}) {
  const db = { features: {}, individuals: [{ id: 'p', name_ar: 'عادل', job_title: null }], projects: [], initiatives: [], products: [] }, reads = [];
  const s = new Store({ loadAll: () => { const x = structuredClone(db); return new Promise(ok => reads.push(() => ok(x))); },
    update: async (t, id, patch) => Object.assign(db[t].find(r => r.id === id), patch) && structuredClone(db[t].find(r => r.id === id)), logAudit: async () => {}, ...extra });
  s.full = structuredClone(db); return { db, reads, s, title: () => s.full.individuals[0].job_title };
}
test('حفظ أثناء تحميل كامل: القراءة الأقدم تُترك وتُعاد، ولا تمحو المسمى', async () => {
  const { reads, s, title } = slow(), p = s.reload(); await tick();
  await s.actUpdate('individuals', 'p', { job_title: 'مدير برامج' }); assert.equal(title(), 'مدير برامج');
  reads[0](); await tick(); assert.equal(title(), 'مدير برامج'); assert.equal(reads.length, 2, 'قراءة ثانية'); reads[1](); await p; assert.equal(title(), 'مدير برامج');
});
test('والكتابة من أي طريق تُعدّ: ما تكتبه الملفات عبر store.adapter، ونسخة العملية الواحدة، والفاشلة', async () => {
  for (const [name, write] of Object.entries({ startTerm: (s) => s.adapter.startTerm('c'), addPersonIn: (s) => s.adapter.addPersonIn('o', {}), 'cardCall review': (s) => s.adapter.cardCall('review', {}),
    scoped: (s) => inOneOp(s, (x) => x.adapter.startTerm('c')), fails: (s) => s.adapter.linkAccount('p', 'u').catch(() => {}) })) {
    const put = (db) => { db.individuals[0].job_title = 'جديد'; }, a = { startTerm: async () => put(a.db), addPersonIn: async () => put(a.db), cardCall: async () => put(a.db), linkAccount: async () => { put(a.db); throw new Error('انقطع'); } };
    a.scoped = () => ({ startTerm: a.startTerm });
    const { db, reads, s, title } = slow(a); a.db = db; const p = s.reload(); await tick(); await write(s);
    reads[0](); await tick(); assert.equal(reads.length, 2, name); reads[1](); await p; assert.equal(title(), 'جديد', name);
  }
});
test('كتابة بدأت قبل القراءة وانتهت أثناءها تُعدّ أيضاً، والقراءات لا تُعدّ', async () => {
  let done; const { db, reads, s, title } = slow({ startTerm: () => new Promise(ok => { done = ok; }), personContact: async () => ({}), listUsers: async () => [], cardCall: async () => [] });
  const w = s.adapter.startTerm('c'), p = s.reload(); await tick(); db.individuals[0].job_title = 'جديد'; done(); await w; reads[0](); await tick(); assert.equal(reads.length, 2);
  await s.adapter.personContact('p'); await s.adapter.listUsers(); await s.adapter.cardCall('links_state', {}); reads[1](); await p; assert.equal(reads.length, 2); assert.equal(title(), 'جديد');
});
test('كتابات متلاحقة: أربع قراءات ثم يبقى ما على الشاشة، وقراءة لاحقة واحدة', async () => {
  const { reads, s, title } = slow(), p = s.reload(); let emits = 0; s.subscribe?.(() => emits++);
  for (let i = 0; i < 4; i++) { await tick(); await s.actUpdate('individuals', 'p', { job_title: `م${i}` }); reads[i](); }
  await p; assert.equal(reads.length, 4); assert.equal(title(), 'م3');
  await tick(1100); assert.equal(reads.length, 5, 'القراءة اللاحقة'); reads[4](); await tick(); assert.equal(title(), 'م3');
});
test('تحميلان معاً: الأقدم إن وصل متأخراً لا يغلب الأحدث', async () => {
  const { db, reads, s, title } = slow(), a = s.reload(); db.individuals[0].job_title = 'من جهاز آخر'; const b = s.reload(); await tick();
  reads[1](); await b; assert.equal(title(), 'من جهاز آخر'); reads[0](); await a; assert.equal(title(), 'من جهاز آخر');
});
test('ترتيب بالسحب يبقى فوق تحميل اعتُمد وحفظه جارٍ', async () => {
  let done; const { db, reads, s } = slow({ upsertOrder: () => new Promise(ok => { done = ok; }) }); db.individuals[0].sort_order = 1; s.full.individuals[0].sort_order = 1;
  s.assertWrite = () => {}; const w = s.actReorder('individuals', [{ key: 'p', sort_order: 9 }]); await tick(); const p = s.reload(); await tick(); reads[0](); await p; done(); await w;
  assert.equal(s.full.individuals[0].sort_order, 9);
});
test('قرار بمسؤول مرتبط وتصحيحه وإبطاله يُعدّ كلٌّ منها: قراءة بدأت قبله لا تمحوه', async () => {
  const [{ SupabaseAdapter }, { voidDecision }] = await Promise.all([import('../js/data/supabase-adapter.js'), import('../js/components/decisions-ui.js')]);
  for (const [name, act] of Object.entries({ owner: (s) => s.recordDecision('projects', { id: 'w' }, { outcome: 'نعم', owner_id: 'u2' }), fix: (s) => s.recordDecision('projects', { id: 'w' }, { outcome: 'نعم', supersedes: 'd0' }), void: (s) => voidDecision(s, 'd0', 'خطأ') })) {
    const db = { features: {}, individuals: [], projects: [{ id: 'w', name: 'ع', orbit_decision: 'نبدأ؟' }], initiatives: [], products: [], decisions: [{ id: 'd0', item_id: 'w', outcome: 'لا' }] }, reads = [], a = new SupabaseAdapter();
    a.loadAll = () => { const x = structuredClone(db); return new Promise(ok => reads.push(() => ok(x))); }; a.listItemMembers = async () => [];
    a.client = { rpc: async (fn, p) => { if (fn === 'wb_void_decision') { Object.assign(db.decisions[0], { voided_at: 'x' }); return { data: { voided_at: 'x' } }; } const r = { id: 'd1', item_id: 'w', outcome: p.p_outcome, owner_id: p.p_owner_id }; db.decisions.unshift(r); return { data: [r] }; } };
    const s = new Store(a); s.full = structuredClone(db); s.assertWrite = s.assertOnline = () => {};
    const p = s.reload(); await tick(); await act(s); reads[0](); await tick(); assert.equal(reads.length, 2, name); reads[1](); await p;
    if (name === 'void') assert.equal(s.full.decisions[0].voided_at, 'x'); else assert.equal(s.full.decisions[0].id, 'd1', name);
  }
});
test('مديرو المشاريع يُقرؤون مع كل محاولة، ولا يُحفظون إلا مع ما اعتُمد', async () => {
  const srv = []; const { reads, s } = slow({ listItemMembers: async () => structuredClone(srv), setItemMember: async (item_id, user_id, role) => { srv.push({ item_id, user_id, role }); } }); s.assertWrite = s.assertOnline = () => {};
  const p = s.reload(); await tick(); await s.setItemMember('w', 'u2', 'pm'); assert.equal(s.itemMembers.length, 1);
  reads[0](); await tick(); assert.equal(s.itemMembers.length, 1, 'المتروكة لا تمس القائمة'); reads[1](); await p; assert.equal(s.itemMembers.length, 1);
  /* تحميلان معاً: الأقدم إن وصل متأخراً لا يعيد قائمته */
  const a = s.reload(); await tick(); srv.push({ item_id: 'w9', user_id: 'u3', role: 'pm' }); const b = s.reload(); await tick(); reads[3](); await b; assert.equal(s.itemMembers.length, 2); reads[2](); await a; assert.equal(s.itemMembers.length, 2);
});
test('كل ما في المحوّلات مصنّف: القراءات بأسمائها هنا، وما عداها يُعدّ كتابة', async () => {
  const [{ LocalAdapter }, { SupabaseAdapter }] = await Promise.all([import('../js/data/local-adapter.js'), import('../js/data/supabase-adapter.js')]);
  const names = [...new Set([LocalAdapter, SupabaseAdapter, OutboxAdapter].flatMap(c => Object.getOwnPropertyNames(c.prototype)))].filter(n => !n.startsWith('_') && n !== 'constructor');
  for (const n of ['create', 'update', 'remove', 'purge', 'upsertOrder', 'addMember', 'removeMember', 'addFormationEntity', 'removeFormationEntity', 'setSetting', 'mergeCouncils', 'recordDecision', 'recordDecisionLinked', 'voidDecision', 'recordChangeDecision', 'saveFinance', 'setFinanceLink', 'setItemMember',
    'savePersonContact', 'savePersonNames', 'removePersonNames', 'linkAccount', 'unlinkAccount', 'addPersonIn', 'startTerm', 'seatUndo', 'miCall', 'miPatch', 'importSnapshot', 'createProposal', 'approveProposal', 'syncPlans', 'linkPlan', 'ruyaSync', 'captureSnapshot', 'approveBaseline', 'keepMine', 'takeTheirs'])
    assert.ok(names.includes(n) && isWrite(n), n);
  /* قائمة ما لا يُعدّ كما هي: اسم جديد يدخلها يُراجَع هنا */
  const reads = names.filter(n => !isWrite(n)).sort();
  assert.deepEqual(reads.filter(n => /^(save|set|create|add|remove|delete|update|move|link|unlink|approve|reject|send|import|record|merge|purge|start|sync|invoke|propose|revoke)/.test(n)), []);
  assert.ok(isWrite('cardCall', ['review']) && !isWrite('cardCall', ['links_state']) && !isWrite('cardCall', ['ties']));
  assert.ok(isWrite('unifyCall', ['do']) && !isWrite('unifyCall', ['state']) && !isWrite('unifyCall', ['preview']) && !isWrite('cardCall', ['removed']));   /* v6_120 */
});
