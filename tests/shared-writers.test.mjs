/* v6_115: ما يكتب وحده أو بالجملة لا يمس مهمة كتبها غيري ولا ينسخها، والحذف والطابور يقولان الحقيقة — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = {};
globalThis.localStorage ??= { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const { reconcileCompletion } = await import('../js/completion-sync.js');
const { completionTaskTitle, councilCard } = await import('../js/council-card-model.js');
const { libraryEntries, importPlan } = await import('../js/library-model.js');
const { candidates, planGraduation } = await import('../js/graduation-model.js');
const { freshPlan } = await import('../js/fresh-start-model.js');
const { buildNetwork } = await import('../js/network-model.js');
const { writtenTasks } = await import('../js/task-core.js');
const { riskTaskOf } = await import('../js/views/risks.js');
const { SupabaseAdapter } = await import('../js/data/supabase-adapter.js');
const { RESTORE_AFTER, INSERT_ONLY, restoreShape, newRealtimeTables } = await import('../js/data/realtime-tables.js');
const M = await import('../js/outbox-model.js');
const { runReplay, Outbox } = await import('../js/outbox.js');

const council = { id: 'a', name_ar: 'التنفيذي', seat_count: 2 };
const gov = () => ({ features: { governance: true, councilReqs: true, councilSeats: true, sharing: true }, councils: [council], individuals: [{ id: 'i2', name_ar: 'سارة' }], person_accounts: [],
  council_seats: [{ id: 's2', council_id: 'a', seat_no: 2, individual_id: 'i2', status: 'proposed' }], council_reqs: [{ id: 'q1', council_id: 'a', title: 'الميثاق', status: 'doing', sort_order: 1 }], req_templates: [], tasks: [] });
test('مزامنة الإكمال: مهمة إكمال كتبها محرر آخر لا تُغلق ولا يُعدَّل نصها من جهازي', async () => {
  for (const [owner, writes] of [['u2', 0], ['u1', 1]]) {
    const f = gov(), t = { id: 't1', link_level: 'council', link_id: 'a', done: false, owner_id: owner, follow_council_id: 'a', title: completionTaskTitle(councilCard(f, council, { today: '2026-12-22' })) };
    f.tasks = [t]; f.council_seats[0].status = 'confirmed'; f.council_reqs[0].status = 'done';
    let n = 0; const s = { full: f, myUserId: 'u1', tasksEnabled: true, taskUpdate: async (id, p) => { n++; Object.assign(t, p); } };
    await reconcileCompletion(s, council); assert.equal(n, writes, owner);
  }
});
const work = { full: { features: { sharing: true }, orgs: [{ id: 'o1', name_ar: 'كيان' }], councils: [{ id: 'c1', org_id: 'o1' }], portfolios: [{ id: 'p1', council_id: 'c1' }], concepts: [{ id: 'k1', portfolio_id: 'p1', name: 'خط' }],
  products: [{ id: 'w1', concept_id: 'k1', name: 'منتج', archived_at: '2026-01-01', status: 'archived' }], initiatives: [], projects: [], individuals: [],
  tasks: [{ id: 'mine', owner_id: 'u1', title: 'لي', link_level: 'item', link_id: 'w1' }, { id: 'hers', owner_id: 'u2', title: 'لغيري', link_level: 'item', link_id: 'w1', follow_council_id: 'c1' }] }, myUserId: 'u1' };
test('المكتبة والاستيراد والتخرّج والبداية الجديدة والشبكة: مهامي وحدها', () => {
  const tasks = writtenTasks(work), e = libraryEntries(work.full, { tasks }).find(x => String(x.id) === 'w1');
  assert.equal(e.counts.tasks, 1);
  const plan = importPlan(work.full, e, { take: { tasks: true }, tasks, target: { concept_id: 'k1', portfolio_id: 'p1' }, makeId: (p) => p + Math.random() });
  assert.ok(!JSON.stringify(plan).includes('لغيري')); assert.ok(JSON.stringify(plan).includes('لي'));
  assert.deepEqual(candidates(work.full, 'w1', { tasks }).tasks.map(t => t.id), ['mine']);
  const g = planGraduation(work.full, { productId: 'w1', name: 'جديد', tasks, moveTaskIds: ['mine', 'hers'] });
  assert.ok(!JSON.stringify(g.ops || []).includes('hers'));
  assert.ok(!JSON.stringify(freshPlan(work.full, { tasks })).includes('hers'));
  assert.ok(!JSON.stringify(buildNetwork(work.full, { tasks, today: '2026-12-22', filters: {} })).includes('لغيري'));
});
test('مهمة الخطر: تُعرض مهمة غيري، ومهمتي أولاً', () => {
  const h = [{ risk_id: 'r1' }], s = { myUserId: 'u1', full: { features: { sharing: true }, tasks: [{ id: 'b', owner_id: 'u2', history: h }] } };
  assert.equal(riskTaskOf(s, 'r1').id, 'b'); s.full.tasks.push({ id: 'a', owner_id: 'u1', history: h }); assert.equal(riskTaskOf(s, 'r1').id, 'a');
});

/* ─── الحذف ─── */
const adapterWith = (deleted, still) => { const a = new SupabaseAdapter(); a.client = { from: () => { const q = { delete: () => q, update: () => q, eq: () => q, select: async () => ({ data: deleted, error: null }) }; return q; } }; a.fetchRow = async () => still; return a; };
test('remove: ما لم يُحذف وما زال قائماً خطأ، وما غاب من قبل نجاح', async () => {
  assert.equal(await adapterWith([{ id: 't' }], null).remove('tasks', 't'), true);
  assert.equal(await adapterWith([], null).remove('tasks', 't'), true);
  await assert.rejects(adapterWith([], { id: 't' }).remove('tasks', 't'), /لم يُحذف/);
  await assert.rejects(adapterWith([], { id: 'k', is_active: true }).remove('concepts', 'k'), /لم يُحذف/);
  assert.equal(await adapterWith([], { id: 'k', is_active: false }).remove('concepts', 'k'), true);
});

/* ─── الطابور ─── */
const entry = { op: 'update', table: 'tasks', key: 't', payload: { done: true, done_at: '2026-01-02T10:00:00Z' }, base: { updated_at: 'x', fields: { done: false, done_at: null } } };
test('إنجازان دون اتصال لمهمة واحدة ليسا تعارضاً، وإنجاز بعد إعادة فتح تعارض', () => {
  assert.ok(!M.detectConflict(entry, { id: 't', updated_at: 'y', done: true, done_at: '2026-01-02T09:00:00Z' })?.length);
  assert.ok(M.detectConflict({ ...entry, payload: { done: true, title: 'أ' }, base: { updated_at: 'x', fields: { done: false, title: 'ب' } } }, { id: 't', updated_at: 'y', done: true, title: 'ج' })?.length);
});
test('مهمة لم تعد متاحة: جملتها مع المشاركة وحدها، وغيرها وبلا الترحيل كما كان', async () => {
  M.setSharing(false);
  for (const t of ['tasks', 'projects']) assert.equal(M.errorText({ code: 'PGRST116' }, t), 'السجل حُذف على الخادم', t);
  M.setSharing(true);
  assert.equal(M.errorText({ code: 'PGRST116' }, 'tasks'), 'لم تعد هذه المهمة متاحة لك.');
  assert.equal(M.errorText({ code: 'PGRST116' }, 'projects'), 'السجل حُذف على الخادم');
  for (const k of ['responsible_id', 'follow_council_id', 'phase_id', 'share_person_id']) assert.ok(M.FK_FIELDS.includes(k), k);
  const { applyEntry } = await import('../js/outbox.js');
  assert.deepEqual(await applyEntry({ fetchRow: async () => null }, entry), { failed: 'لم تعد هذه المهمة متاحة لك.' });
  M.setSharing(false); assert.deepEqual(await applyEntry({ fetchRow: async () => null }, entry), { failed: 'السجل حُذف على الخادم' });
});

/* ─── الاستعادة ─── */
test('الاستعادة: الانتماء قبل المقاعد، والحسابات بعد الأفراد وإدراج وحده، والمجلس المتابع الحيّ وحده', () => {
  assert.ok(RESTORE_AFTER.indexOf('resource_orgs') < RESTORE_AFTER.indexOf('council_seats')); assert.ok(INSERT_ONLY.has('person_accounts'));
  const snap = { councils: [{ id: 'c1', members_see_tasks: true }, { id: 'c2', deleted_at: 'x' }], products: [{ id: 'a', follow_council_id: 'c1', follow_prev_id: 'c9' }, { id: 'b', follow_council_id: 'c2' }], person_accounts: [{ individual_id: 'p', user_id: 'u' }], individuals: [{ id: 'p', job_title: 'مدير' }] };
  const own = restoreShape(snap, { sharing: true, owner: true });
  assert.deepEqual(own.products, [{ id: 'a', follow_council_id: 'c1' }, { id: 'b', follow_council_id: null }]); assert.equal(own.person_accounts.length, 1); assert.equal(own.councils[0].members_see_tasks, true);
  const ed = restoreShape(snap, { sharing: true, owner: false });
  assert.deepEqual([ed.products[0], ed.person_accounts, 'members_see_tasks' in ed.councils[0]], [{ id: 'a' }, [], false]);
  const off = restoreShape(snap, { sharing: false });
  assert.ok(!/follow_|job_title|members_see/.test(JSON.stringify(off)));
  assert.equal(snap.products[0].follow_prev_id, 'c9', 'لا يعدّل المدخل');
  assert.ok(newRealtimeTables({ sharing: true }).includes('wb_person_accounts') && !newRealtimeTables({}).includes('wb_person_accounts'));
});

/* ─── الفحص عند التحميل ─── */
const fakeClient = (reply) => { const asked = []; const q = (table) => { let sel = ''; const b = new Proxy(function () {}, { get: (_t, k) => k === 'then' ? (ok, no) => Promise.resolve(reply(table, sel) || { data: [], error: null, count: 0 }).then(ok, no) : (...a) => { if (k === 'select') { sel = a[0]; asked.push(table + ':' + sel); } return b; } }); return b; };
  return { asked, from: q, rpc: () => q('rpc') }; };
test('الفحص: بلا v6_115 العلم مطفأ ولا تُقرأ الحسابات؛ وفشل قراءة الحسابات لا يطفئ العلم', async () => {
  const load = async (reply) => { const a = new SupabaseAdapter(); a.client = fakeClient(reply); return [await a.loadAll(), a]; };
  const missing = { data: null, error: { code: '42703', message: 'column does not exist' } };
  let [f, a] = await load((t, s) => (t === 'wb_tasks' && /share_person_id/.test(s) ? missing : null));
  assert.equal(f.features.sharing, false); assert.equal(f.features.governance, true); assert.deepEqual(f.person_accounts, []); assert.ok(!a.client.asked.some(x => x.startsWith('wb_person_')));
  [f, a] = await load((t) => (t === 'wb_person_accounts' ? { data: null, error: { code: '42P01', message: 'x' } } : null));
  assert.deepEqual([f.features.sharing, f.person_accounts, f.features.governance], [true, [], true]); assert.ok(!a.client.asked.some(x => x.startsWith('wb_person_contacts')));
});
test('الفحص: فشل القراءة ليس «لم يُطبَّق» ولا «لا حساب»: يُعاد مرة، ثم يبقى ما عُرف، وإلا فشل التحميل', async () => {
  const a = new SupabaseAdapter(), acc = [{ user_id: 'u', individual_id: 'p' }], net = { data: null, error: { code: '', message: 'Failed to fetch' } };
  let probe = null, accounts = null, asked = 0;
  a.client = fakeClient((t, s) => (t === 'wb_tasks' && /share_person_id/.test(s) ? (asked++, probe) : t === 'wb_person_accounts' ? accounts || { data: acc, error: null, count: 1 } : null));
  probe = net; await assert.rejects(a.loadAll(), /Load failed \(sharing\)/); assert.equal(asked, 2, 'أُعيدت مرة');
  probe = null; accounts = net; let f = await a.loadAll();
  assert.deepEqual([f.features.sharing, f.features.accountsUnknown, f.person_accounts], [true, true, []]);
  accounts = null; f = await a.loadAll(); assert.deepEqual([f.features.accountsUnknown, f.person_accounts], [false, acc]);
  accounts = net; f = await a.loadAll(); assert.deepEqual([f.features.accountsUnknown, f.person_accounts], [false, acc], 'تبقى القائمة السابقة');
  probe = net; f = await a.loadAll(); assert.equal(f.features.sharing, true, 'يبقى ما عُرف');
  probe = { data: null, error: { code: 'PGRST204', message: 'x' } }; f = await a.loadAll(); assert.equal(f.features.sharing, false);
  probe = net; f = await a.loadAll(); assert.equal(f.features.sharing, false);
});
