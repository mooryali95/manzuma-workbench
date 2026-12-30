/* G «سدّ فجوات الاتساق»: وحدات لكل إصلاح (الانتماء الفارغ، مزامنة المقعد والانتماء، فشل سطر السجل، التراجع الآمن،
   إعادة الرسم التلقائية، المتطلب المرتبط بمهمة محذوفة، خريطة المقترحات والتحديث الحي والاستعادة، شارة المحذوفات) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* DOM مصغّر يكفي toast.js */
function el(tag = 'div') {
  const e = { tagName: tag.toUpperCase(), children: [], dataset: {}, style: {}, attrs: {}, hidden: false, className: '', _text: '',
    set innerHTML(v) { this._html = v; this.children = []; if (/tu-msg/.test(v)) { const m = el('span'); m.className = 'tu-msg'; const b = el('button'); b.className = 'tu-btn'; this.children.push(m, b); } },
    get innerHTML() { return this._html || ''; },
    set textContent(v) { this._text = v; }, get textContent() { return this._text + this.children.map(c => c.textContent).join(''); },
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; },
    appendChild(c) { this.children.push(c); c.parent = this; return c; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); },
    querySelector(s) { return this.children.find(c => s === '.' + c.className) || null; },
    querySelectorAll(s) { const k = (s.match(/data-key="([^"]+)"/) || [])[1]; return this.children.filter(c => !k || c.dataset.key === k); },
    _l: {}, addEventListener(t, f) { (this._l[t] ??= []).push(f); }, click() { (this._l.click || []).forEach(f => f()); } };
  return e;
}
const body = el('body');
globalThis.document = { querySelector: () => null, createElement: el, body, addEventListener() {}, hidden: false };
globalThis.CSS ??= { escape: (s) => s };
globalThis.location = { hash: '#resources' };
/* hashchange مزيّف لعدّاد التنقل في toast.js */
const winL = {}; globalThis.addEventListener = (t, f) => { (winL[t] ??= []).push(f); };
const fireHash = () => (winL.hashchange || []).forEach(f => f());
/* MutationObserver مزيّف: mutate() يحاكي استبدال أبناء الجذر */
let moInst = null;
globalThis.MutationObserver = class { constructor(cb) { this.cb = cb; this.q = []; moInst = this; } observe() {} disconnect() {} takeRecords() { const r = this.q; this.q = []; return r; } };
const mutate = () => { moInst.q.push({}); moInst.cb([{}]); };

const { affKey, affLabel, affNext, AFF_FILTER, filterResources } = await import('../js/resources-model.js');
const { affLabel: seatAffLabel } = await import('../js/seats-model.js');
const ra = await import('../js/resources-actions.js');
const sa = await import('../js/seats-actions.js');
const { isBusy, installAutoRefresh, focusKey, uniqueEl, saveScrollers, restoreScrollers } = await import('../js/auto-refresh.js');
const { afterIfSame } = await import('../js/components/undo.js');
const { effectiveStatus, reqsOf } = await import('../js/reqs-model.js');
const { NEW_TBL, NEW_DB_TABLE, newRealtimeTables, RESTORE_AFTER, restorePlan, INSERT_ONLY } = await import('../js/data/realtime-tables.js');
const { toolsMenu } = await import('../js/admin-tabs-model.js');

const toasts = () => body.children.flatMap(c => c.children);

/* متجر مزيّف بحالة full وأفعال تكتب فيها */
function fakeStore(full, { rejectLog = false } = {}) {
  const S = String;
  const st = { full, canWrite: true, isProposer: false, auth: null, writes: [],
    async actCreate(t, rec) { if (rejectLog && t === 'affiliation_log') throw new Error('rls'); (full[t] ??= []).push({ ...rec }); st.writes.push(['c', t, rec.id]); return rec; },
    async actUpdate(t, id, patch) { const r = (full[t] || []).find(x => S(x.id) === S(id)); Object.assign(r, patch); st.writes.push(['u', t, id, patch]); return r; },
    async actRemove(t, id) { full[t] = (full[t] || []).filter(x => S(x.id) !== S(id)); st.writes.push(['r', t, id]); return true; },
    async logAudit() {} };
  return st;
}
const baseFull = () => ({ features: { resources: true }, affiliation_log: [], councils: [{ id: 'c1', name_ar: 'مجلس' }],
  individuals: [{ id: 'p1', name_ar: 'خالد', affiliation: 'internal', affiliation_at: 't0' }, { id: 'p2', name_ar: 'نورة', affiliation: null }],
  council_seats: [{ id: 's1', council_id: 'c1', seat_no: 1, individual_id: 'p1', status: 'confirmed' }] });

test('G2: الانتماء الفارغ «غير محدد» بقاعدة واحدة في الموارد والمقاعد', () => {
  assert.equal(affKey(null), 'unset'); assert.equal(affLabel(null), 'غير محدد'); assert.equal(affLabel(undefined), 'غير محدد');
  assert.equal(affLabel('external'), 'خارجي'); assert.equal(seatAffLabel(null), 'غير محدد');
  assert.deepEqual(AFF_FILTER.map(o => o.value), ['internal', 'external', 'unset']);
  assert.equal(affNext(null), 'internal', 'من «غير محدد» يُقترح داخلي');
  assert.equal(affNext('internal'), 'external');
  assert.deepEqual(filterResources([{ id: 'a' }, { id: 'b', affiliation: 'external' }], { aff: 'unset' }).map(r => r.id), ['a']);
});

test('G2: فشل سطر السجل لا يُرجع تغيير الانتماء، ويظهر خطأ دائم', async () => {
  const full = baseFull(); const store = fakeStore(full, { rejectLog: true });
  const ok = await ra.setAffiliation(store, 'ind', full.individuals[1], 'internal', 'انضم');
  assert.equal(ok, true);
  assert.equal(full.individuals[1].affiliation, 'internal', 'التغيير باقٍ');
  assert.equal(full.affiliation_log.length, 0);
  const sticky = toasts().find(t => t.dataset.sticky);
  assert.ok(sticky && /سجل الانتماء/.test(sticky.textContent), 'تنبيه دائم');
  sticky.children.find(c => c.className === 'tu-btn').click();
  assert.ok(!toasts().includes(sticky), 'يُغلق يدوياً');
});

test('G2: الإنشاء «داخلياً» يكتب سطر سجل (— ← داخلي)', async () => {
  const full = baseFull(); const store = fakeStore(full);
  const row = await ra.createResource(store, 'ind', { name_ar: 'سلمى', affiliation: 'internal' });
  assert.ok(full.affiliation_log.some(l => l.subject_id === row.id && l.from_aff === null && l.to_aff === 'internal'));
  const row2 = await ra.createResource(store, 'ind', { name_ar: 'هند', affiliation: 'external' });
  assert.ok(!full.affiliation_log.some(l => l.subject_id === row2.id), 'الخارجي بلا سطر');
  const p = await sa.createPerson(store, { name_ar: 'منى', affiliation: 'internal' });
  assert.ok(full.affiliation_log.some(l => l.subject_id === p.id && l.to_aff === 'internal'));
});

test('G3: التحويل إلى خارجي وهو مثبت ⇒ المقعد «مقترح» بخيار، ومقاعده المثبتة محسوبة', async () => {
  const full = baseFull(); const store = fakeStore(full);
  assert.deepEqual(ra.confirmedSeatsOf(full, 'p1').map(s => s.id), ['s1']);
  await ra.setAffiliation(store, 'ind', full.individuals[0], 'external', 'انتهى', { seatsToProposed: true });
  assert.equal(full.individuals[0].affiliation, 'external');
  assert.equal(full.council_seats[0].status, 'proposed');
  const full2 = baseFull(); const store2 = fakeStore(full2);
  await ra.setAffiliation(store2, 'ind', full2.individuals[0], 'external', 'انتهى');
  assert.equal(full2.council_seats[0].status, 'confirmed', 'بلا الخيار يبقى مثبتاً');
});

test('G3 (F3): فشل بعد حفظ الانتماء يُرجع المقاعد فقط، ويبقى الانتماء وسطر سجله', async () => {
  const full = baseFull(); const store = fakeStore(full);
  const orig = store.logAudit; store.logAudit = async () => { throw new Error('audit down'); };
  const ok = await ra.setAffiliation(store, 'ind', full.individuals[0], 'external', 'انتهى', { seatsToProposed: true });
  store.logAudit = orig;
  assert.equal(ok, false);
  assert.equal(full.individuals[0].affiliation, 'external', 'الانتماء باقٍ');
  assert.equal(full.affiliation_log.length, 1, 'سطر السجل باقٍ (لا حذف)');
  assert.equal(full.council_seats[0].status, 'confirmed', 'المقعد أُرجع');
});

test('G3: restoreAffIfUnchanged لا يكتب فوق تغيير لاحق', async () => {
  const full = baseFull(); const store = fakeStore(full);
  full.individuals[1].affiliation = 'internal'; full.individuals[1].affiliation_at = 'T1';
  assert.equal(await ra.restoreAffIfUnchanged(store, 'ind', 'p2', 'internal', 'T1', { affiliation: null, affiliation_at: null }), true);
  assert.equal(full.individuals[1].affiliation, null);
  full.individuals[1].affiliation = 'external'; full.individuals[1].affiliation_at = 'T2';
  assert.equal(await ra.restoreAffIfUnchanged(store, 'ind', 'p2', 'internal', 'T1', { affiliation: null, affiliation_at: null }), false);
  assert.equal(full.individuals[1].affiliation, 'external', 'اليدوي باقٍ');
});

test('G3: تغييرات المقعد مستقلة عن الانتماء العام', async () => {
  const full = baseFull(); const store = fakeStore(full);
  const council = full.councils[0];
  const seat = { no: 1, row: full.council_seats[0], person: full.individuals[0], status: 'confirmed' };
  await sa.setSeatStatus(store, council, seat, 'invited');
  assert.equal(full.council_seats[0].status, 'invited');
  await sa.setSeatStatus(store, council, seat, 'confirmed');
  await sa.vacateSeat(store, council, { ...seat, row: full.council_seats[0] });
  assert.equal(full.council_seats[0].status, 'vacant');
  assert.equal(full.individuals[0].affiliation, 'internal');
  assert.equal(full.affiliation_log.length, 0);
  assert.ok(store.writes.every(([,table]) => table === 'council_seats'));
});

test('v6_115: التثبيت يجعله داخلياً في كيان المجلس وحده (تكتبه القاعدة)، والعام كما هو، ونقرأ بعد الفعل و«تراجعه»', async () => {
  const full = { ...baseFull(), features: { resources: true, governance: true, sharing: true }, orgs: [{ id: 'o1', name_ar: 'منظومة' }], resource_orgs: [] }; const store = fakeStore(full);
  Object.assign(full.councils[0], { org_id: 'o1' }); Object.assign(full.council_seats[0], { status: 'invited', individual_id: 'p2' });
  let reads = 0;
  store.reload = async () => { reads++; full.resource_orgs = full.council_seats[0].status === 'confirmed' ? [{ id: 'r', org_id: 'o1', individual_id: 'p2', affiliation: 'internal' }] : []; };
  await sa.setSeatStatus(store, full.councils[0], { no: 1, row: full.council_seats[0], person: full.individuals[1], status: 'invited' }, 'confirmed');
  assert.equal(reads, 1); assert.ok(store.writes.every(([, table]) => table === 'council_seats'), 'لا كتابة انتماء من الواجهة');
  assert.equal(full.individuals[1].affiliation, null); assert.equal(full.affiliation_log.length, 0);
  assert.ok(toasts().some(t => /والانتماء إلى «منظومة»: داخلي/.test(t.textContent)), 'الرسالة تقول ما حدث');
});

test('G1: isBusy — نافذة aria-modal أو حقل مركّز يؤجل الرسم', () => {
  const mk = (els, active) => ({ querySelectorAll: (s) => els.filter(e => e.sel === s), activeElement: active, body: {} });
  const visible = { sel: '[aria-modal="true"]', hidden: false, closest: () => null, getAttribute: () => null };
  assert.equal(isBusy(mk([visible], null)), true);
  assert.equal(isBusy(mk([{ ...visible, hidden: true }], null)), false);
  assert.equal(isBusy(mk([], { tagName: 'INPUT', type: 'search' })), true);
  assert.equal(isBusy(mk([], { tagName: 'INPUT', type: 'checkbox' })), false);
  assert.equal(isBusy(mk([], { tagName: 'BUTTON' })), false);
  assert.equal(focusKey({ id: '', getAttribute: (k) => (k === 'data-rid' ? 'x' : null), getAttributeNames: () => ['class', 'data-rid'] }), '[data-rid="x"]');
});

test('G1: installAutoRefresh يجمع الإشعارات بإطار ويؤجل وهو مشغول ويقطع الحلقة', async () => {
  let subs = []; const store = { subscribe: (f) => { subs.push(f); return () => { subs = subs.filter(x => x !== f); }; } };
  let n = 0, busy = false, frames = [];
  const ar = installAutoRefresh({ store, refresh: () => n++, doc: null, win: null, raf: (f) => frames.push(f), busy: () => busy });
  subs.forEach(f => f()); subs.forEach(f => f());
  assert.equal(frames.length, 1, 'إطار واحد لعدة إشعارات');
  frames.shift()(); assert.equal(n, 1);
  busy = true; subs.forEach(f => f()); frames.shift()(); assert.equal(n, 1, 'مؤجَّل وهو مشغول'); assert.equal(ar.pending, true);
  busy = false; ar.flush(); assert.equal(n, 2, 'يُرسم عند الإغلاق');
  for (let i = 0; i < 6; i++) ar.flush();
  assert.equal(ar.tripped, true, 'قاطع الحلقة');
  ar.stop(); assert.equal(subs.length, 0);
});

test('G1 (AR5): afterIfSame — بعد تنقل فعلي (hashchange) لا يُستدعى after القديم، وتغيير الفلاتر ليس تنقلاً', () => {
  let called = 0;
  const f = afterIfSame(() => called++);
  globalThis.location.hash = '#resources?ra=external';   /* replaceState للفلتر: لا hashchange */
  f(); assert.equal(called, 1);
  fireHash();
  f(); assert.equal(called, 1);
});

test('G1 (AR1): لا رسم مكرر إن أعادت الصفحة رسم نفسها بعد الإشعار', () => {
  let subs = []; const store = { subscribe: (f) => { subs.push(f); return () => {}; } };
  let n = 0, frames = [];
  installAutoRefresh({ store, refresh: () => n++, root: {}, doc: null, win: null, raf: (f) => frames.push(f), busy: () => false });
  subs.forEach(f => f()); mutate(); frames.shift()();
  assert.equal(n, 0, 'after رسم الصفحة ⇒ تخطٍّ');
  subs.forEach(f => f()); frames.shift()();
  assert.equal(n, 1, 'بلا رسم ذاتي ⇒ رسم تلقائي');
});

test('G1 (AR2): السحب الجاري يجعل الواجهة مشغولة', () => {
  const doc = (sel) => ({ querySelectorAll: (s) => (s.includes(sel) ? [{}] : []), activeElement: null, body: {} });
  assert.equal(isBusy(doc('.is-reordering')), true);
  assert.equal(isBusy({ querySelectorAll: () => [], activeElement: null }, { dragging: true }), true);
  assert.equal(isBusy({ querySelectorAll: () => [], activeElement: null }), false);
});

test('G1 (AR3/AR4): التركيز والتمرير الداخلي يُستعادان بمفتاح فريد فقط', () => {
  const a = { id: '', scrollTop: 40, scrollLeft: 0, getAttribute: (k) => (k === 'data-lane' ? 'q1' : null), getAttributeNames: () => ['data-lane'] };
  const b = { id: '', scrollTop: 0, scrollLeft: 9, getAttribute: (k) => (k === 'data-row' ? '' : null), getAttributeNames: () => ['data-row'] };
  const b2 = { ...b };
  let all = [a, b, b2];
  const root = { querySelectorAll: (s) => (s === '*' ? all : all.filter(e => focusKey(e) === s)) };
  assert.equal(uniqueEl(root, '[data-row]'), null, 'غير فريد ⇒ لا استعادة');
  assert.equal(uniqueEl(root, '[data-lane="q1"]'), a);
  const saved = saveScrollers(root);
  assert.deepEqual(saved.map(x => x.k), ['[data-lane="q1"]']);
  const a2 = { ...a, scrollTop: 0 }; all = [a2, b, b2];
  restoreScrollers(root, saved);
  assert.equal(a2.scrollTop, 40);
});

test('G5: المتطلب المرتبط بمهمة محذوفة = غير مرتبط', () => {
  const full = { tasks: [{ id: 't1', done: true, deleted_at: '2026-01-01' }], council_reqs: [{ id: 'r1', council_id: 'c1', title: 'x', status: 'pending', task_id: 't1' }] };
  assert.equal(effectiveStatus(full, { id: 'c1' }, full.council_reqs[0]), 'pending');
  assert.equal(reqsOf(full, { id: 'c1' })[0].task, null);
  full.tasks[0].deleted_at = null;
  assert.equal(effectiveStatus(full, { id: 'c1' }, full.council_reqs[0]), 'done');
});

test('G5: «أين يعمل» يقرأ done لا status', () => {
  const src = readFileSync(new URL('../js/views/resources.js', import.meta.url), 'utf8');
  assert.ok(src.includes('t.done ?') && !src.includes("t.status === 'done'"));
});

test('G4: بطاقة الورشة من السجل الحي، لا «فرد خارجي جديد» ثابتاً', () => {
  const src = readFileSync(new URL('../js/views/workshops.js', import.meta.url), 'utf8');
  assert.ok(!src.includes("'👤 فرد خارجي جديد'") && src.includes('affLabel(p.affiliation)'));
});

test('G6: بند «المحذوفات» له badgeId يُحدَّث من الاشتراك', () => {
  const own = toolsMenu({ role: 'owner', isOwner: true, canWrite: true }, { trash: 2 });
  const it = own.flatMap(g => g.items).find(i => i.id === 'tm-trash');
  assert.equal(it.badgeId, 'trash-badge'); assert.equal(it.badge, 2);
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("getElementById('trash-badge')") && app.includes('store.subscribe(() => syncTrashBadge())'));
});

test('G7/G8: الجداول الجديدة في الاشتراك الحي وتطبيق الحدث وخريطة المقترحات والاستعادة', async () => {
  for (const t of ['council_seats', 'affiliation_log', 'council_reqs', 'req_templates', 'item_links', 'brand_orgs', 'brand_stages', 'brand_relation_kinds', 'workshops']) {
    assert.equal(NEW_TBL[t], 'wb_' + t); assert.equal(NEW_DB_TABLE['wb_' + t], t);
  }
  assert.deepEqual(newRealtimeTables({ councilSeats: true }), ['wb_council_seats']);
  assert.deepEqual(newRealtimeTables({}), []);
  assert.equal(newRealtimeTables({ workshops: 1, itemLinks: 1, councilSeats: 1, resources: 1, councilReqs: 1, brandJourney: 1 }).length, 9);
  assert.ok(RESTORE_AFTER.indexOf('req_templates') < RESTORE_AFTER.indexOf('council_reqs'), 'F1: القوالب قبل المتطلبات');
  assert.ok(RESTORE_AFTER.indexOf('brand_relation_kinds') < RESTORE_AFTER.indexOf('brand_orgs'));
  assert.ok(INSERT_ONLY.has('affiliation_log'), 'F4: السجل إدراج بلا تحديث');
  /* F2: الكيانات والأنواع، ثم المجالس بلا brand_id، المحافظ، البراندات، ثم ترقيع brand_id */
  const plan = restorePlan({ councils: [{ id: 'c', brand_id: 'b' }] }).map(x => x.table + (x.strip?.length ? '-strip' : '') + (x.patch ? '+patch' : ''));
  assert.deepEqual(plan.slice(0, 7), ['orgs', 'council_kinds', 'portfolio_kinds', 'councils-strip', 'portfolios', 'brands', 'councils+patch']);
  assert.deepEqual(restorePlan({ councils: [{ id: 'c' }] }).map(x => x.table).slice(3, 6), ['councils', 'portfolios', 'brands']);
  const sup = readFileSync(new URL('../js/data/supabase-adapter.js', import.meta.url), 'utf8');
  assert.ok(sup.includes('...newRealtimeTables(this.featureFlags)'));
  assert.ok(sup.includes('for (const t of RESTORE_AFTER)') && sup.includes('restorePlan(snap)') && sup.includes('INSERT_ONLY.has(t)'));
  /* applyRemote: صف مقعد جديد يُطبَّق، والمحذوف ناعماً يُزال */
  globalThis.document.hidden = false;
  const { Store } = await import('../js/store.js');
  const s = Object.create(Store.prototype);
  s.full = { council_seats: [], trash: [] };
  s._arr = (t) => (s.full[t] ??= []);
  assert.equal(s.applyRemote({ table: 'wb_council_seats', eventType: 'INSERT', new: { id: 's1', status: 'proposed' } }), true);
  assert.equal(s.full.council_seats.length, 1);
  assert.equal(s.applyRemote({ table: 'wb_council_seats', eventType: 'UPDATE', new: { id: 's1', deleted_at: '2026-01-01' } }), true);
  assert.equal(s.full.council_seats.length, 0);
  assert.equal(s.applyRemote({ table: 'wb_affiliation_log', eventType: 'INSERT', new: { id: 'a1', to_aff: 'internal' } }), true);
  /* المقترحات: الاسم بالبادئة */
  let sent = null;
  const p = Object.create(Store.prototype);
  Object.defineProperty(p, 'isProposer', { get: () => true });
  p.assertOnline = () => {}; p.state = {}; p.councilId = 'c1';
  p.adapter = { createProposal: async (x) => { sent = x; } };
  await p._maybePropose('create', 'affiliation_log', { id: 'a1' }, null, 's').catch(() => {});
  assert.equal(sent?.target_table ?? sent?.table ?? sent?.targetTable, 'wb_affiliation_log');
});

test('الساعة الثابتة أو المتراجعة في الجهاز لا توقف إعادة الرسم التلقائي', async () => {
  const real = Date.now, subs = []; let n = 0, frames = [];
  Date.now = () => 1000;
  try {
    const h = installAutoRefresh({ store: { subscribe: (f) => { subs.push(f); return () => {}; } }, refresh: () => { n++; }, doc: null, win: null, raf: (f) => frames.push(f), busy: () => false });
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 6; i++) { subs[0](); const f = frames; frames = []; f.forEach(x => x()); await wait(260); }
    assert.equal(n, 6); h.stop();
  } finally { Date.now = real; }
});
