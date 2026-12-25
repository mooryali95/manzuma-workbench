/* مراجعة الشجرة الثانية: دور مختلط (محرر في مجلس، ومقترِح أو مشاهد في مجلس الصفحة). بوابة المتجر تقرأ المجلس الحالي لحظة كل كتابة،
   وصفحة مجلس آخر تعيده بعد كل حفظ (app.js). فكل فعل يُختبر هنا على المتجر الحقيقي تنفيذاً و«تراجعاً»: يكتب مباشرة، بلا مقترح ولا خطأ */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { oneSourceSeed } from './fixtures/one-source-seed.mjs';
const mem = new Map([['mw_mode', 'ops']]);
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
/* DOM أدنى للتنبيه: نصه، وزر «تراجع»، وزر ✕ لما يبقى */
let toasts = [];
const el = () => { const q = {}, on = {}, x = { style: {}, dataset: {}, kids: [], classList: { add() {}, remove() {}, contains: () => false }, className: '', textContent: '', on, children: [],
  setAttribute() {}, addEventListener(e, fn) { on[e] = fn; }, remove() {}, closest: () => null, querySelectorAll: () => [], querySelector: (s) => (q[s] ||= el()), append(c) { x.kids.push(c); },
  appendChild(c) { toasts.push(c); }, q }; return x; };
globalThis.document = { createElement: el, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, body: el() };
globalThis.window = globalThis.window || { addEventListener() {} };
const { Store } = await import('../js/store.js');
const { AuthManager } = await import('../js/auth.js');
const { runMove, runMoves } = await import('../js/components/move-dialog.js');
const { addLink, removeLink, canLink } = await import('../js/links-actions.js');
const { bulkPlan } = await import('../js/queue-model.js');
const { execPlan } = await import('../js/queue-actions.js');
const { execEdit, MOVED_SINCE } = await import('../js/works-table-actions.js');
const { editPlan, workRows } = await import('../js/works-table-model.js');
const { assignSeat, setSeatStatus, vacateSeat, setSeatTitle, setSeatCount } = await import('../js/seats-actions.js');
const { seatsOf } = await import('../js/seats-model.js');
const { setReqStatus, addReq, removeReq } = await import('../js/reqs-actions.js');
const { canCloseWork, reopenWork } = await import('../js/components/close-work.js');
const { offerUndoEdit } = await import('../js/components/undo.js');
const { resolveHome } = await import('../js/hierarchy-model.js');

const T = '2026-12-25', copy = (x) => JSON.parse(JSON.stringify(x)), all = (f) => [...f.products, ...f.initiatives, ...f.projects];
const PAGE = 'c_m_exec', MINE = ['c_a_exec', 'c_c_exec'];
function world(pageRole) {
  const f = oneSourceSeed(T);
  Object.assign(f, { features: { itemLinks: true, lifecycle: true, trash: true, governance: false, councilReqs: true, councilSeats: true }, formations: [], req_templates: [],
    individuals: [{ id: 'i1', name_ar: 'سارة' }], council_seats: [{ id: 's1', council_id: 'c_a_exec', seat_no: 1, individual_id: 'i1', status: 'proposed' }],
    council_reqs: [{ id: 'q1', council_id: 'c_a_exec', title: 'الميثاق', status: 'pending', due_on: '2026-12-01', sort_order: 1 }, { id: 'q2', council_id: 'c_a_exec', title: 'اللائحة', status: 'pending', sort_order: 2 }] });
  const db = f, proposals = [], writes = [];
  const net = () => new Promise(r => setTimeout(r, 2));   /* الخادم أبطأ من إعادة الرسم */
  const s = new Store({
    async create(t, r) { await net(); writes.push([s.councilId, t, 'create']); return { ...r }; },
    async update(t, id, p) { await net(); writes.push([s.councilId, t, id]); return { ...(db[t] || []).find(r => String(r.id) === String(id)), ...p }; },
    async remove() { await net(); return true; }, async createProposal(p) { proposals.push(p); }, async logAudit() {} });
  const auth = new AuthManager(null);
  Object.assign(auth, { user: { id: 'u', email: 'u@x' }, role: 'editor', councilRows: [...f.councils.map(c => ({ council_id: c.id, role: MINE.includes(c.id) ? 'editor' : pageRole })), { council_id: null, role: pageRole }] });
  s.full = f; s.councilId = PAGE; s.attachAuth(auth); s._project();
  s.subscribe(() => setTimeout(() => { if (s.councilId !== PAGE) s.setCouncil(PAGE); }));   /* صفحة PAGE تعيد مجلسها مع كل رسم (auto-refresh.js: بعد مهلة، لا داخل الفعل) */
  return { s, f, proposals, writes, item: (id) => all(f).find(w => w.id === id) };
}
const lastUndo = () => toasts.filter(t => t.q?.['.tu-btn']).at(-1);
const text = (t) => t.q['.tu-msg'].textContent;
const said = () => toasts.map(t => (t.q?.['.tu-msg'] ? text(t) : t.textContent)).join(' | ');
const settle = () => new Promise(r => setTimeout(r, 4));
const click = async (t) => { await settle(); await t.q['.tu-btn'].on.click(); await settle(); };
beforeEach(() => { toasts = []; });
const snap = (f) => copy(Object.fromEntries(['concepts', 'products', 'projects', 'project_phases', 'council_seats', 'council_reqs', 'councils'].map(t => [t, f[t].map(({ updated_at, status_changed_at, status_changed_by, ...r }) => Object.fromEntries(Object.entries(r).filter(([k, v]) => v != null && !/archived/.test(k))))])));

/* كل فعل: من صفحة مجلس لا يكتب فيه، على ما في مجلس يكتب فيه؛ ثم «تراجع» يعيد كل شيء */
const rowsOf = (s, ids) => workRows(s.full, ids.map(id => all(s.full).find(w => w.id === id)), { home: (w) => resolveHome(w, s.full), today: T, verdict: () => 'late', phasesOf: (id) => s.full.project_phases.filter(p => p.item_id === id), canWrite: () => true });
const edit = (field, value, o) => async (w) => { const u = await execEdit(w.s, editPlan(rowsOf(w.s, ['w_a_exec_ok', 'w_a_exec_late', 'w_c_exec_ok']), field, value, o)); await settle(); return u; };
const byToast = (run) => async (w) => { await run(w); const t = lastUndo(); assert.ok(t, 'لا «تراجع»: ' + said()); return () => click(t); };
const council = (w) => w.f.councils.find(c => c.id === 'c_a_exec');
const DO = {
  'نقل عمل إلى مجلس آخر': byToast(({ s }) => runMove(s, { kind: 'work', id: 'w_a_exec_ok', dest: 'pf_c_exec' })),
  'نقل مفهوم بأعماله': byToast(({ s }) => runMove(s, { kind: 'concept', id: 'k_a_exec', dest: 'pf_c_exec' })),
  'نقل المحدد (الإدارة)': byToast(({ s }) => runMoves(s, [{ kind: 'work', id: 'w_a_exec_ok' }, { kind: 'work', id: 'w_a_exec_late' }], 'pf_c_exec')),
  'جدول الأعمال: المسؤول': edit('owner', 'نورة'), 'جدول الأعمال: الموعد': edit('due', '2027-06-01'), 'جدول الأعمال: المحفظة': edit('pf', 'pf_c_exec'),
  'جدول الأعمال: الحالة': edit('status', 'paused'), 'جدول الأعمال: الأرشفة': edit('status', '', { archive: true }),
  'الطابور: إسناد متطلبات': async ({ s }) => { const u = await execPlan(s, bulkPlan(s.full, [{ type: 'reqs', ref: 'الميثاق', cids: ['c_a_exec'] }, { type: 'reqs', ref: 'اللائحة', cids: ['c_a_exec'] }], { today: T })); await settle(); return u; },
  'تعديل من ورقة': byToast(async ({ s, item }) => { const b = copy(item('w_a_exec_ok')); s.setCouncil('c_a_exec'); await s.actUpdate('projects', b.id, { name: 'اسم آخر' }); offerUndoEdit(s, 'projects', b, { name: 'اسم آخر' }, b.name); }),
};
for (const role of ['contributor', 'viewer']) for (const [name, run] of Object.entries(DO)) test(`${role === 'viewer' ? 'مشاهد' : 'مقترِح'} في مجلس الصفحة، ومحرر في مجلس الصف — ${name}: يكتب ويتراجع مباشرة`, async () => {
  const w = world(role), before = snap(w.f);
  const undo = await run(w);
  assert.notDeepEqual(snap(w.f), before, 'الفعل غيّر شيئاً: ' + said());
  await undo();
  assert.deepEqual(w.proposals, [], 'لا مقترح شارد');
  assert.ok(!/تعذّر|صلاحية|لم يكتمل/.test(said()), said());
  const after = snap(w.f);
  for (const t of Object.keys(before)) assert.deepEqual(after[t].filter(r => before[t].some(b => b.id === r.id)), before[t], t);
  assert.ok(w.writes.length);
});

test('الربط وفكّه بـ«تراجعهما» من صفحة مجلس آخر، والسطر في مجلس لا يكتب فيه لا يُعرض', async () => {
  for (const role of ['contributor', 'viewer']) {
    const w = world(role), live = () => w.f.item_links.filter(l => !l.deleted_at).length, n = live();
    assert.equal(canLink(w.s, w.item('w_m_exec_ok')), false); assert.ok(canLink(w.s, w.item('w_a_exec_late')));
    assert.ok(await addLink(w.s, w.item('w_a_exec_late'), 'portfolio', 'pf_c_exec', 'serves'), said());
    assert.equal(live(), n + 1); await click(lastUndo()); assert.equal(live(), n);
    assert.ok(await removeLink(w.s, w.f.item_links.find(l => l.id === 'lk1')), said());
    assert.equal(live(), n - 1); await settle(); await click(lastUndo()); assert.equal(live(), n);
    assert.deepEqual(w.proposals, []); assert.ok(!/تعذّر/.test(said()), said());
  }
});

test('الإغلاق وإعادة الفتح بمجلس العمل لا بالمجلس الحالي', async () => {
  for (const role of ['contributor', 'viewer']) {
    const w = world(role), a = w.item('w_a_exec_ok');
    assert.ok(canCloseWork(w.s, a, { anyMode: true })); assert.ok(!canCloseWork(w.s, w.item('w_m_exec_ok'), { anyMode: true }));
    a.closed_at = T; a.closed_by = 'u@x';
    await reopenWork(w.s, a); assert.equal(w.item(a.id).closed_at, null, said());
    await click(lastUndo()); assert.equal(w.item(a.id).closed_at, T, said()); assert.deepEqual(w.proposals, []);
  }
});

/* المقاعد والمتطلبات تُعرض والمجلس هو الحالي؛ و«تراجع» يُضغط بعد الانتقال إلى صفحة أخرى */
test('المقاعد والمتطلبات: «تراجع» بعد الانتقال إلى مجلس لا يكتب فيه يكتب في مجلسه', async () => {
  const seat = (s, c) => seatsOf(s.full, c)[0];
  const acts = [(s, c) => (s.full.individuals.push({ id: 'i2', name_ar: 'خالد' }), assignSeat(s, c, 2, 'i2')), (s, c) => setSeatStatus(s, c, seat(s, c), 'confirmed'), (s, c) => vacateSeat(s, c, seat(s, c)), (s, c) => setSeatTitle(s, c, seat(s, c), 'الأمين'), (s, c) => setSeatCount(s, c, 8),
    (s, c) => setReqStatus(s, c, s.full.council_reqs[0], 'done'), (s, c) => addReq(s, c, { title: 'جديد' }), (s, c) => removeReq(s, c, s.full.council_reqs[0])];
  for (const role of ['contributor', 'viewer']) for (const [i, act] of acts.entries()) {
    toasts = [];
    const w = world(role), before = snap(w.f); let page = 'c_a_exec';
    w.s.subscribers.clear(); w.s.setCouncil(page);
    await act(w.s, council(w)); const t = lastUndo(); assert.ok(t, i + ': ' + said());
    w.s.subscribe(() => setTimeout(() => { if (w.s.councilId !== PAGE) w.s.setCouncil(PAGE); })); w.s.setCouncil(PAGE);
    await click(t);
    assert.deepEqual(w.proposals, [], 'فعل ' + i); assert.ok(!/تعذّر/.test(said()), i + ': ' + said());
    const kept = snap(w.f); for (const tb of ['council_seats', 'council_reqs', 'councils']) assert.deepEqual(kept[tb].filter(r => before[tb].some(b => b.id === r.id)), before[tb], `${i}: ${tb}`);
  }
});

/* ─── move-2 وmove-3 وmove-4 ─── */
const mine = () => { const w = world('editor'); w.s.subscribers.clear(); return w; };
const place = (w, id) => { const h = resolveHome(w.item(id), w.f); return [h.councilId, h.portfolioId, h.conceptId].join('/'); };
test('move-2: المحدد ينتقل بآبائه أولاً، فلا ينفك العمل عن منتجه بأي ترتيب، و«تراجع» واحد للدفعة', async () => {
  for (const flip of [false, true]) {
    toasts = [];
    const w = mine(); w.f.products.push({ id: 'pr', name: 'منتج', parent_id: 'k_a_exec', is_active: true });
    w.f.projects.push({ id: 'kid', name: 'فرع', parent_id: 'k_a_exec', parent_item_id: 'pr', is_active: true });
    w.f.projects.push({ id: 'far', name: 'في محفظة أخرى', parent_id: 'k_a_exec', parent_item_id: 'pr', portfolio_override_id: 'pf_m_exec', is_active: true });
    const before = snap(w.f), pick = [{ kind: 'work', id: 'kid' }, { kind: 'work', id: 'far' }, { kind: 'work', id: 'pr' }];
    assert.ok(await runMoves(w.s, flip ? pick.reverse() : pick, 'pf_c_exec'));
    assert.equal(w.item('kid').parent_item_id, 'pr', 'بقي تحت منتجه');
    assert.deepEqual(['pr', 'kid', 'far'].map(id => place(w, id).split('/')[1]), ['pf_c_exec', 'pf_c_exec', 'pf_c_exec'], 'ولم يُتخط المحدد الذي لم يلحق بمنتجه');
    assert.equal(toasts.filter(t => t.q['.tu-btn']).length, 1); await click(lastUndo());
    const now = snap(w.f); for (const t of ['products', 'projects', 'concepts']) assert.deepEqual(now[t].filter(r => before[t].some(b => b.id === r.id)), before[t]);
  }
});
test('move-3: تراجع نقل أقدم بعد نقل لاحق يُرفض ولا يكتب شيئاً؛ والثاني ثم الأول يعودان', async () => {
  const w = mine(), id = 'w_a_exec_ok', from = place(w, id);
  await runMove(w.s, { kind: 'work', id, dest: 'pf_c_exec' }); const first = lastUndo();
  await runMove(w.s, { kind: 'work', id, dest: 'pf_m_exec' }); const second = lastUndo(), at = place(w, id), n = w.writes.length;
  await click(first); assert.equal(place(w, id), at, 'لا مكان ثالث'); assert.equal(w.writes.length, n); assert.ok(said().includes(MOVED_SINCE), said());
  await click(second); assert.ok(place(w, id).startsWith('c_c_exec/pf_c_exec/'));
  await click(first); assert.equal(place(w, id), from);
});
test('move-3: مفهوم نُقل ثم نُقل عمل منه وحده: لا نصف تراجع. وتراجع توقف في منتصفه يُستأنف', async () => {
  const w = mine(), own = (x) => x.f.projects.filter(p => p.parent_id === 'k_a_exec').forEach(p => { p.portfolio_override_id = 'pf_a_exec'; });
  own(w); await runMove(w.s, { kind: 'concept', id: 'k_a_exec', dest: 'pf_c_exec' }); const u = lastUndo();
  await runMove(w.s, { kind: 'work', id: 'w_a_exec_ok', dest: 'pf_m_exec' }); const n = w.writes.length, at = snap(w.f);
  await click(u); assert.equal(w.writes.length, n); assert.deepEqual(snap(w.f), at); assert.ok(said().includes(MOVED_SINCE), said());
  /* الاستئناف: ينقطع بعد أول صف، ثم يكمل */
  toasts = []; const v = mine(); own(v);
  const start = snap(v.f); await runMove(v.s, { kind: 'concept', id: 'k_a_exec', dest: 'pf_c_exec' }); const x = lastUndo(), real = v.s.adapter.update; let c = 0;
  v.s.adapter.update = async (...a) => { if (c++ === 1) throw new Error('Failed to fetch'); return real(...a); };
  await click(x); assert.ok(/تعذّر التراجع/.test(said()) && !said().includes(MOVED_SINCE), said());
  assert.notDeepEqual(snap(v.f), start); v.s.adapter.update = real; await click(x);
  assert.deepEqual(snap(v.f), start);
});
test('move-4: السبب بالعربية وما بعده باقٍ، والنقل الناقص يبقى تنبيهه حتى يُغلق', async () => {
  const w = mine(), real = w.s.adapter.update; let c = 0;
  w.f.projects.filter(p => p.parent_id === 'k_a_exec').forEach(p => { p.portfolio_override_id = 'pf_a_exec'; });
  w.s.adapter.update = async (...a) => { if (++c === 2) throw new Error('Failed to fetch'); return real(...a); };
  await runMove(w.s, { kind: 'concept', id: 'k_a_exec', dest: 'pf_c_exec' });
  assert.match(said(), /تعذّر النقل: [^|]*أُعيد ما نُقل كما كان/); assert.ok(!/Failed to fetch/.test(said()));
  toasts = []; c = 0; w.s.adapter.update = async (...a) => { if (++c >= 2) throw new Error('Failed to fetch'); return real(...a); };
  await runMove(w.s, { kind: 'concept', id: 'k_a_exec', dest: 'pf_c_exec' });
  const t = lastUndo(); assert.match(text(t), /^لم يكتمل النقل، وبقي منه 1: .*«تراجع» يعيد الباقي$/); assert.ok(!/Failed to fetch/.test(text(t)));
  assert.equal(t.kids.length, 1, 'زر ✕، فلا مؤقّت'); assert.ok('tuClose' in t.kids[0].dataset);
  w.s.adapter.update = real; await click(t); assert.equal(w.f.concepts.find(x => x.id === 'k_a_exec').portfolio_id, 'pf_a_exec');
});
