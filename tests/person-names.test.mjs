/** person-names.test.mjs (v6_116) — أسماء الاجتماعات والورش ← الأفراد: المطابقة، والجمع، والمهام، والأفعال، وما لا يُسرَّب. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/* الأفعال تعرض «تراجع»: عنصر صفحة صوري يكفي */
const toasts = [];
const node = () => { const q = {}, on = {}; return { on, children: [], style: {}, dataset: {}, classList: { add() {}, remove() {} }, append() {}, appendChild(x) { toasts.push(x); }, addEventListener(k, f) { on[k] = f; }, setAttribute() {}, removeAttribute() {}, querySelector: (k) => (q[k] ??= node()), querySelectorAll: () => [], remove() {}, contains: () => false }; };
/* آخر رسالة «تراجع»: نصها، وضغط زرها (يعيد هل تم) */
const undoToast = () => { const t = toasts.filter(x => x.className?.includes('toast-undo')).at(-1), b = t.querySelector('.tu-btn'); return { text: t.querySelector('.tu-msg').textContent, press: async () => { await b.on.click(); return b.disabled; } }; };
globalThis.document ??= { body: node(), createElement: node, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, activeElement: null };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location ??= { hash: '' };
const M = await import('../js/person-names-model.js');
const A = await import('../js/person-names-actions.js');
const LS = await import('../js/data/local-sharing.js');
const { resourceTaskIndex, whereOf } = await import('../js/resources-model.js');
const { approveCard } = await import('../js/workshop-actions.js');
const { miParams, miQuery, filterMi, taskFromAction } = await import('../js/mi-model.js');
const { tabsFor } = await import('../js/person-model.js');
const { mergeTies } = await import('../js/resources-actions.js');

const P = (...n) => n.map((name_ar, i) => ({ id: 'p' + i, name_ar }));
const names = (r) => r.people.map(p => p.name_ar).join(' | ');
const ALL = P('سالم العتيبي', 'أحمد الحربي', 'عمر السبيعي', 'عبد الله القحطاني', 'محمد بن سالم العتيبي', 'نورة القحطاني', 'علي الحربي', 'سالم');

test('جدول المطابقة: الاسم نفسه، وجزء منه، والكنية ليست اسم صاحبها', () => {
  const says = (h, want, alias, people = ALL) => { const r = M.candidates(h, people, alias); assert.equal(`${r.tier}: ${names(r)}`, want, h); };
  says('سالم', 'same: سالم | سالم العتيبي');
  says('د. سالم العتيبي', 'same: سالم العتيبي'); says('الدكتور سالم عتيبي', 'same: سالم العتيبي');
  says('سالم محمد العتيبي', 'part: سالم العتيبي'); says('محمد العتيبي', 'part: محمد بن سالم العتيبي'); says('أحمد', 'part: أحمد الحربي');
  says('أبو أحمد', 'null: '); says('أبا أحمد', 'null: ');
  says('أبو أحمد', 'alias: سالم العتيبي', ['p0']); says('أبو أحمد', 'alias: سالم العتيبي | أحمد الحربي', ['p0', 'p1']);
  says('أبو أحمد', 'null: ', ['p0'], [{ id: 'p0', name_ar: 'سالم', deleted_at: 'x' }]);
  says('أبو أحمد', 'alias: سالم العتيبي | ابو احمد', ['p0'], [...ALL, { id: 'z', name_ar: 'ابو احمد' }]);
  says('عمر', 'part: عمر السبيعي'); says('عبدالله', 'part: عبد الله القحطاني');
  says('أ. نورة', 'part: نورة القحطاني'); says('م.علي', 'part: علي الحربي'); says('أ/ علي', 'part: علي الحربي');
  says('ساره', 'same: سارة | ساره', [], P('سارة', 'ساره'));
  for (const h of ['نورا', 'أم خالد', 'عبدالله بن محمد']) says(h, 'null: ');
  /* اسم أُكِّد من قبل لا يخفي من يشبهه */
  says('سالم', 'alias: سالم الحربي | سالم العتيبي', ['p1'], P('سالم العتيبي', 'سالم الحربي'));
  says('سارة', 'alias: سماح علي | سارة القحطاني', ['p1'], P('سارة القحطاني', 'سماح علي'));
  says('محمد العتيبي', 'alias: محمد بن سالم العتيبي | محمد بن خالد العتيبي', ['p0'], P('محمد بن سالم العتيبي', 'محمد بن خالد العتيبي'));
  says('سالم العتيبي', 'alias: سالم العتيبي', ['p0'], P('سالم العتيبي', 'سالم بن محمد العتيبي'));
  assert.equal(M.whyOf('أحمد', ALL[1]), 'جزء من الاسم'); assert.equal(M.whyOf('أبو أحمد', ALL[0], { known: ['p0'] }), 'أكدته من قبل');
  assert.equal(M.labelOf({ id: 'a', name_ar: 'سارة', job_title: 'مديرة التسويق' }, [{ id: 'a', name_ar: 'سارة', job_title: 'مديرة التسويق' }, { id: 'b', name_ar: 'ساره' }]), 'سارة · مديرة التسويق');
  assert.equal(M.labelOf({ id: 'b', name_ar: 'ساره' }, [{ id: 'a', name_ar: 'سارة' }, { id: 'b', name_ar: 'ساره' }]), 'ساره · b');
});

test('ما ليس شخصاً: جهة تُطوى، وكلام عام لا يُسأل عنه', () => {
  for (const v of ['شركة رواد', 'فريق التسويق', 'الفريق التقني', 'هيئة السوق', 'مؤسسة الراجحي', 'مكتب الاستراتيجية', 'جامعة الملك سعود', 'نادي الهلال', 'مصرف الراجحي', 'صندوق التنمية']) assert.equal(M.kindOf(v), 'org', v);
  for (const v of ['الفريق', 'الجميع', 'أنا', 'المهندس', 'Speaker 1', 'متحدث ٢', 'الشركة', 'الإدارة', 'اللجنة', 'المجلس', 'القسم', 'البنك', 'المكتب', 'أعضاء المجلس', 'جميع الحضور', '...']) assert.equal(M.kindOf(v), 'none', v);
  assert.equal(M.kindOf('رواد الأثر', new Set([M.personKey('رواد الأثر')])), 'org'); assert.equal(M.kindOf('سالم'), 'person');
});

test('قراءة الاسم: نص أو كائن، والبريد والفارغ ليسا اسماً، ولا يُقسم عند «و»', () => {
  assert.equal(M.nameText({ name: 'سالم' }), 'سالم');
  for (const v of [null, undefined, 'null', {}, '[object Object]', 'a@b.com', ' ']) assert.equal(M.nameText(v), '', String(v));
  assert.deepEqual(M.splitNames('سالم، خالد'), ['سالم', 'خالد']); assert.deepEqual(M.splitNames('سالم\nخالد'), ['سالم', 'خالد']); assert.deepEqual(M.splitNames('سالم وخالد'), ['سالم وخالد']);
  assert.deepEqual(M.splitNames('أ/ علي'), ['علي']); assert.deepEqual(M.splitNames({ name: 'سالم' }), ['سالم']); assert.deepEqual(M.splitNames('وائل / ياسر'), ['وائل', 'ياسر']);
  assert.equal(M.withoutTitle('د. سالم العتيبي'), 'سالم العتيبي'); assert.equal(M.withoutTitle('أبو أحمد'), 'أبو أحمد');
});

/* ─── الجمع ─── */
const me = 'u', IND = [{ id: 's', name_ar: 'سالم العتيبي' }, { id: 'k', name_ar: 'خالد الشمري' }, { id: 'r', name_ar: 'سارة' }];
const T = (id, x = {}) => ({ id, title: 'إعداد العرض', owner_id: me, assignee: 'أبو أحمد', history: [{ mi_meeting: 'm1' }], source: 'mi', ...x });
const mi = (x = {}) => ({ id: 'm1', title: 'خطة', state: 'imported', started_at: '2026-12-20T09:00:00Z', participants: ['أبو أحمد', 'سارة'], actions: [{ text: 'إعداد العرض', owner: 'أبو أحمد' }, { text: 'مراجعة', owner: 'سارة' }, { text: 'عقد', owner: 'سالم، خالد' }], applied: { a: { 0: 't1', 1: 't2' } }, ...x });
const ws = (x = {}) => ({ id: 'w1', title: 'خطة', mi_meeting_id: 'm1', cards: [{ id: 'c1', col: 'tasks', title: 'إعداد العرض', quote: 'إعداد العرض', owner: 'أبو أحمد', state: 'approved', result: { table: 'tasks', id: 't9' } }, { id: 'c2', col: 'people', title: 'ابو احمد', state: 'proposed' }], ...x });
const F = (tasks, w = [], x = {}) => ({ individuals: structuredClone(IND), entities: [], tasks, workshops: w, ...x });
const row = (o) => ({ id: 'r' + Math.random(), source: 'mi', source_id: 'm1', name_key: 'x', heard: 'سارة', individual_id: null, task_ids: [], created_at: '1', ...o });
const st = (f, m, r) => { const e = M.heardNames(f, m, r); return { e, held: M.heldTasks(f, e, me) }; };
const of = (e, key, ek = 'mi:m1') => e.find(x => x.ek === ek && x.key === M.personKey(key));
const FULL = () => F([T('t1'), T('t2', { title: 'مراجعة', assignee: 'سارة' }), T('t9')], [ws()]);

test('الجمع: المستورد وحده، والورشة المفتوحة منه جزء منه، والتكليف المنسوخ سطر واحد', () => {
  assert.equal(M.heardNames(F([]), [mi({ state: 'new' })], []).length, 0, 'الجديد لا أسماء فيه');
  const e = M.heardNames(FULL(), [mi()], []), a = of(e, 'أبو أحمد');
  assert.equal(e.filter(x => x.key === a.key).length, 1); assert.equal(a.work.length, 1); assert.deepEqual(a.work[0].tasks, ['t1', 't9']);
  assert.deepEqual([...a.facts], ['حضر', 'أُسند إليه', 'ذُكر']); assert.equal(a.date, '2026-12-20'); assert.match(a.event.href, /sub=mi&mid=m1$/);
  assert.equal(M.heardNames(F([], [ws({ mi_meeting_id: null, deleted_at: 'x' })]), [], []).length, 0, 'ورشة محذوفة');
  assert.equal(M.heardNames(F([], [ws({ mi_meeting_id: null, cards: [{ col: 'people', title: 'سالم', state: 'dropped' }] })]), [], []).length, 0, 'بطاقة مُسقطة');
  assert.match(M.heardNames(F([], [ws({ mi_meeting_id: null })]), [], [])[0].event.href, /^#workshop\?id=w1$/);
});

test('الحالة: التجاهل يُحمل ما لم يظهر من يطابق، والاسم المحفوظ من حدث حي وحده، والأحدث يحسم', () => {
  const m2 = (n) => mi({ id: 'm2', applied: {}, participants: [n], actions: [] });
  let x = of(st(F([]), [mi({ participants: ['زياد'] }), m2('زياد')], [row({ heard: 'زياد' })]).e, 'زياد', 'mi:m2');
  assert.ok(x.state === 'ignored' && x.carried);
  assert.equal(of(st(F([]), [mi({ participants: ['خالد'] }), m2('خالد')], [row({ heard: 'خالد' })]).e, 'خالد', 'mi:m2').state, 'open', 'يوجد من يطابق: يُسأل');
  const linked = row({ heard: 'أبو أحمد', individual_id: 's' });
  x = of(st(F([]), [mi(), m2('ابو احمد')], [linked]).e, 'أبو أحمد', 'mi:m2');
  assert.ok(x.state === 'open' && names(x.cand) === 'سالم العتيبي' && x.known[0] === 's', 'يُقترح ولا يُربط');
  assert.equal(of(st(F([]), [mi({ state: 'new' }), m2('ابو احمد')], [linked]).e, 'أبو أحمد', 'mi:m2').cand.people.length, 0, 'الحدث غاب: غاب معه');
  const m3 = mi({ id: 'm3', applied: {}, participants: ['أبو أحمد'], actions: [] });
  x = of(st(F([]), [mi(), m2('ابو احمد'), m3], [linked, row({ source_id: 'm2', heard: 'أبو أحمد' })]).e, 'أبو أحمد', 'mi:m3');
  assert.ok(x.state === 'open' && names(x.cand) === 'سالم العتيبي', 'رُبط مرة وتُجوهل مرة: يُسأل');
  const two = [row({ id: 'o', name_key: 'old', heard: 'أبو أحمد', individual_id: 's', created_at: '1' }), row({ id: 'n', name_key: 'new', heard: 'أبو أحمد', individual_id: 'k', created_at: '2' })];
  x = of(st(F([]), [mi()], two).e, 'أبو أحمد'); assert.equal(x.row.id, 'n'); assert.deepEqual(x.extra.map(r => r.id), ['o']);
  assert.equal(of(st(F([], [], { individuals: [{ ...IND[0], deleted_at: 'x' }] }), [mi()], [linked]).e, 'أبو أحمد').state, 'open', 'الفرد في المحذوفات: غير محسوم');
});

test('ما ينتقل: ما كتبه المالك نصاً بالاسم نفسه، ومعه التالية من المتكررة، والمشاركة بلا اسم بعنوانها', () => {
  const ids = (f, key = 'أبو أحمد') => M.tasksToMove(f, of(M.heardNames(f, [mi()], []), key), me).map(t => t.id);
  assert.deepEqual(ids(FULL()), ['t1', 't9']);
  assert.deepEqual(ids(F([T('t1', { owner_id: 'z' }), T('t9', { assignee_individual_id: 'k' })], [ws()])), []);
  assert.deepEqual(ids(F([T('t1', { deleted_at: 'x' })])), []); assert.deepEqual(ids(F([T('t1', { assignee: 'خالد' })])), []);
  assert.deepEqual(ids(F([T('t1', { assignee: null, follow_council_id: 'c' })])), ['t1']); assert.deepEqual(ids(F([T('t1', { assignee: null })])), [], 'خاصة أُفرغ اسمها');
  assert.deepEqual(ids(F([T('t2', { title: 'مراجعة', assignee: 'سارة', done: true }), T('t2~2', { title: 'مراجعة', assignee: 'سارة', history: [{ next_of: 't2' }] })]), 'سارة'), ['t2', 't2~2']);
  const f = F([T('t3', { title: 'عقد', assignee: 'سالم، خالد' })]);
  assert.deepEqual(M.tasksToMove(f, of(M.heardNames(f, [mi({ applied: { a: { 2: 't3' } } })], []), 'سالم'), me), [], 'تكليف باسمين');
  /* بطاقة عُدّل عنوانها وشُوركت بلا اسم */
  const w = ws(); w.cards[0].title = 'إعداد العرض النهائي';
  assert.deepEqual(ids(F([T('t9', { title: 'إعداد العرض النهائي', assignee: null, follow_council_id: 'c' })], [w])), ['t9']);
});

test('ما يعود بـ«ليس هو»: ما نقله الربط وما زال عليه وحده، ومهمة المجلس بلا اسم', () => {
  const L = row({ heard: 'أبو أحمد', individual_id: 's', task_ids: ['a', 'b', 'c', 'd', 'e'] }), on = { assignee_individual_id: 's' };
  const back = M.tasksToReturn(F([T('a', on), T('b', { assignee_individual_id: 'k' }), T('c', { ...on, deleted_at: 'x' }), T('d', { ...on, owner_id: 'z' }), T('e', { ...on, follow_council_id: 'c' }), T('hand', on)]), L, me);
  assert.deepEqual(back.map(x => [x.id, x.patch.assignee]), [['a', 'أبو أحمد'], ['e', null]]);
  assert.ok(back.every(x => x.patch.assignee_individual_id === null && x.patch.share_person_id === null));
});

test('المهام النصية: تنتظر الجواب، أو أُجيب عنها، أو كما كانت حين يغيب الحدث', () => {
  assert.equal(st(FULL(), [mi()], []).held.get('t2'), 'ask'); assert.equal(st(FULL(), [mi()], [row()]).held.get('t2'), 'off');
  assert.equal(st(FULL(), [mi({ state: 'new' })], []).held.get('t2'), undefined);
  assert.equal(st(F([T('tw', { assignee: 'سارة' })], [{ id: 'w2', deleted_at: 'x', cards: [{ col: 'tasks', title: 'إعداد العرض', owner: 'سارة', state: 'approved', result: { table: 'tasks', id: 'tw' } }] }]), [], []).held.size, 0);
  assert.equal(st(F([T('t2', { title: 'مراجعة', assignee: 'سارة', done: true }), T('t2~2', { assignee: 'سارة', history: [{ next_of: 't2' }] })]), [mi()], []).held.get('t2~2'), 'ask');
});

test('«أين يعمل»: بلا held كما كان، ومعه مهمة الاجتماع سؤال، واليدوية والجهة كما هما', () => {
  const f = F([T('t2', { assignee: 'سارة' }), T('man', { assignee: 'سارة' }), T('co', { assignee: 'شركة رواد' })], [], { entities: [{ id: 'e1', name_ar: 'شركة رواد' }] });
  const at = (ix, k, id) => whereOf(f, k, id, ix).tasks.map(t => t.id);
  assert.deepEqual(at(resourceTaskIndex(f), 'ind', 'r'), ['t2', 'man']); assert.deepEqual(at(resourceTaskIndex(f, {}), 'ind', 'r'), ['t2', 'man']);
  const ix = resourceTaskIndex(f, { held: new Map([['t2', 'ask'], ['co', 'ask']]) });
  assert.deepEqual(at(ix, 'ind', 'r'), ['man']); assert.deepEqual(ix.unconfirmed.get('r').map(t => t.id), ['t2']); assert.deepEqual(at(ix, 'ent', 'e1'), ['co']);
  assert.equal(resourceTaskIndex(f, { held: new Map([['t2', 'off']]) }).unconfirmed, undefined);
});

test('ملف الفرد: اسمان في اجتماع واحد مدخل واحد، وحالات التكليف', () => {
  const m = mi({ participants: ['سالم'], actions: [{ text: 'أ', owner: 'أبو أحمد' }, { text: 'ب', owner: 'سالم' }, { text: 'ج', owner: 'سالم' }, { text: 'د', owner: 'سالم' }, { text: 'هـ', owner: 'سالم' }], applied: { a: { 0: 'x1', 2: 'x2', 3: 'x3', 4: 'x4' } } });
  const f = F([T('x1', { assignee_individual_id: 's' }), T('x2', { assignee_individual_id: 's', done: true }), T('x3', { assignee_individual_id: 'k' })]);
  const rows = [row({ heard: 'أبو أحمد', individual_id: 's' }), row({ heard: 'سالم', individual_id: 's' }), row({ heard: 'اسم غاب', individual_id: 'k' })];
  const events = M.liveEvents(f, [m]), e = M.heardNames(f, [m], rows, new Set(), events), list = M.profileMeetings(e, rows, 's', { tasks: f.tasks, events });
  assert.equal(list.length, 1); assert.deepEqual(new Set(list[0].names.map(n => n.heard)), new Set(['أبو أحمد', 'سالم']));
  assert.deepEqual(Object.fromEntries(list[0].work.map(w => [w.text, w.state])), { 'أ': 'open', 'ب': 'none', 'ج': 'done', 'د': 'other', 'هـ': 'gone' });
  assert.equal(M.profileMeetings(e, rows, 'k', { tasks: f.tasks, events })[0].names[0].gone, true);
});

/* ─── الأفعال على مرآة القاعدة ─── */
function fakeStore({ owner = true, full = {}, rows = [], feed = [], online = true } = {}) {
  const s = { individuals: full.individuals || structuredClone(IND), person_names: rows, tasks: full.tasks || [] }, c = { owner, me }, log = [];
  const store = { log, s, online, myUserId: owner ? me : 'other', auth: { isOwner: owner }, canWrite: true, canPropose: false, tasksEnabled: true, trashEnabled: false,
    full: { features: { sharing: true, governance: true, resources: true, workshops: true }, councils: [], orgs: [], entities: [], portfolios: [{ id: 'pf', council_id: null }], concepts: [], products: [], initiatives: [], projects: [], workshops: full.workshops || [], person_accounts: [], ...full, individuals: s.individuals, tasks: s.tasks },
    markLocalWrite() {}, assertWrite() {}, reload: async () => {}, emit() {}, assertOnline(k) { if (!store.online) throw Object.assign(new Error('دون اتصال'), { kind: k }); },
    logAudit(x) { log.push(['audit', x]); },
    adapter: { personNames: async () => LS.readNames(s, c), savePersonNames: async (r) => LS.writeNames(s, r, c), removePersonNames: async (ids) => LS.dropNames(s, ids, c),
      miCall: async () => ({}), miRows: async () => feed, miPatch: async (id, p) => Object.assign(feed.find(r => r.id === id), p) },
    actCreate: async (tb, r) => { log.push(['create', tb, r]); store.full[tb] = [...(store.full[tb] || []), r]; if (tb === 'individuals') s.individuals = store.full[tb]; return r; },
    actUpdate: async (tb, id, p) => Object.assign(store.full[tb].find(r => r.id === id), p),
    actRemove: async (tb, id) => { store.full[tb] = store.full[tb].filter(r => r.id !== id); },
    taskCreate: async (r) => { const t = { id: 'new' + store.full.tasks.length, owner_id: me, ...r }; store.full.tasks.push(t); return t; },
    taskUpdate: async (id, p) => Object.assign(store.full.tasks.find(t => t.id === id), p), taskRemove: async (id) => { store.full.tasks = store.full.tasks.filter(t => t.id !== id); } };
  return store;
}
const fresh = async (o) => { const store = fakeStore(o); await A.ensureNames(fakeStore({ owner: false })); A.namesOn(fakeStore({ owner: false })); await A.ensureNames(store, { fresh: true }); const { miRefresh } = await import('../js/mi-actions.js'); if (o.owner !== false && store.online) await miRefresh(store, { sync: false }); return store; };

test('الربط: صف لكل حدث ومعرّفات مهامه، والمهام إلى الفرد باسمه الرسمي، ويبقى صف واحد للمفتاح', async () => {
  const old = [row({ id: 'o', name_key: 'old', heard: 'أبو أحمد', created_at: '1' }), row({ id: 'n', name_key: 'k2', heard: 'أبو أحمد', created_at: '2' })];
  const store = await fresh({ full: FULL(), feed: [mi()], rows: old });
  assert.ok(A.namesOn(store));
  assert.equal(await A.linkName(store, [{ ek: 'mi:m1', key: M.personKey('أبو أحمد') }], 's', { skip: ['t9'] }), true);
  assert.deepEqual(store.s.person_names.map(r => [r.id, r.name_key, r.individual_id, r.task_ids]), [['n', 'k2', 's', ['t1']]]);
  const t = (id) => store.full.tasks.find(x => x.id === id);
  assert.equal(t('t1').assignee, 'سالم العتيبي'); assert.equal(t('t1').assignee_individual_id, 's'); assert.equal(t('t9').assignee_individual_id, undefined, 'أُزيلت علامتها');
  assert.deepEqual(A.linkedTaskIds(store, 's'), ['t1']);
  assert.deepEqual(await mergeTies(store, { id: 's' }, A.linkedTaskIds(store, 's')), []); assert.deepEqual(await mergeTies(store, { id: 's' }), ['مهام كتبتها أنت']);
  const undos = []; await A.moveNamesOnMerge(store, { id: 's' }, { id: 'k', name_ar: 'خالد الشمري' }, undos);
  assert.equal(store.s.person_names[0].individual_id, 'k'); assert.equal(t('t1').assignee_individual_id, 'k');
  for (const u of undos.reverse()) await u();
  assert.equal(t('t1').assignee_individual_id, 's'); assert.equal(store.s.person_names[0].individual_id, 's');
  await A.unlinkName(store, 'n');
  assert.equal(store.s.person_names.length, 0); assert.equal(t('t1').assignee, 'أبو أحمد'); assert.equal(t('t1').assignee_individual_id, null);
  assert.ok(!store.log.some(l => l[0] === 'audit'));
});

test('فشل نصف الربط يعيد ما سبق، ودون اتصال لا يُكتب شيء', async () => {
  const store = await fresh({ full: FULL(), feed: [mi()] }), ref = [{ ek: 'mi:m1', key: M.personKey('أبو أحمد') }], real = store.taskUpdate;
  let n = 0; store.taskUpdate = async (id, p) => { if (++n === 2) throw new Error('انقطع'); return real(id, p); };
  assert.equal(await A.linkName(store, ref, 's'), false);
  assert.equal(store.s.person_names.length, 0); assert.ok(store.full.tasks.every(t => t.assignee_individual_id == null));
  store.online = false; assert.equal(await A.linkName(store, ref, 's'), false); assert.equal(store.s.person_names.length, 0);
});

test('فرد جديد من اسم: خارجي وبلا ملاحظة ولا عنوان اجتماع', async () => {
  const store = await fresh({ full: FULL(), feed: [mi()] });
  assert.equal(await A.newPersonForName(store, [{ ek: 'mi:m1', key: M.personKey('أبو أحمد') }], 'ماجد العنزي'), true);
  const rec = store.log.find(l => l[0] === 'create' && l[1] === 'individuals')[2];
  assert.deepEqual(Object.keys(rec).sort(), ['affiliation', 'affiliation_at', 'id', 'name_ar']); assert.equal(rec.affiliation, 'external');
});

test('الاعتماد قبل التأكيد: مجلس لا يقرأ الاسم، و«أنا وحدي» يبقيه، وبعد التأكيد إلى الفرد', async () => {
  const feed = () => [mi({ applied: {} })], act = async (store, share, i = 0) => (await A.approveMiActions(store, store.feed0, [i], null, share)).created.map(c => store.full.tasks.find(t => t.id === c.id))[0];
  const mk = async (rows) => { const f = feed(), s = await fresh({ full: F([]), feed: f, rows }); s.feed0 = f[0]; return s; };
  assert.equal((await act(await mk([]), { follow_council_id: 'c1' })).assignee, null); assert.equal((await act(await mk([]), {})).assignee, 'أبو أحمد');
  assert.equal((await act(await mk([]), { follow_work: true }, 2)).assignee, null, 'تكليف باسمين');
  const s = await mk([row({ heard: 'أبو أحمد', individual_id: 's' })]), t = await act(s, { follow_council_id: 'c1' });
  assert.equal(t.assignee_individual_id, 's'); assert.equal(t.assignee, 'سالم العتيبي'); assert.deepEqual(s.s.person_names[0].task_ids, [t.id]);
});

test('الاعتماد من ورشة MI: لا عنوان ولا ملاحظة ولا اقتباس في ما يُنشأ؛ والورشة العادية كما كانت', async () => {
  for (const isMi of [true, false]) for (const col of ['people', 'entities', 'works', 'ideas']) {
    const card = { id: 'c', col, title: 'عنوان البطاقة', note: 'ملاحظة سرية', quote: 'اقتباس سري', state: 'proposed' };
    const w = { id: 'w', title: 'اجتماع مغلق', mi_meeting_id: isMi ? 'm1' : null, cards: [card] }, store = fakeStore({ full: { workshops: [w] } });
    await approveCard(store, w, card, { mode: 'create', portfolioId: 'pf' });
    const rec = JSON.stringify(store.log.filter(l => l[0] === 'create').at(-1)[2]);
    assert.equal(/ملاحظة سرية/.test(rec), !isMi, `${col} ملاحظة`); assert.equal(/اجتماع مغلق|وُلد في|اقتباس/.test(rec), !isMi, `${col} وسم`); assert.match(rec, /عنوان البطاقة/);
  }
});

test('«مورد جديد…» من بطاقة شخص: موسوم بورشته العادية، وبلا نص من ورشة MI', async () => {
  for (const isMi of [true, false]) {
    const card = { id: 'c', col: 'people', title: 'ماجد', note: 'ملاحظة سرية', state: 'proposed' }, w = { id: 'w', title: 'لقاء الشركاء', mi_meeting_id: isMi ? 'm1' : null, cards: [card] };
    const store = await fresh({ full: F([], [w]), feed: [mi()] }), r = await A.approvePersonCard(store, w, card, { name: 'ماجد العنزي' });
    const rec = store.log.find(l => l[0] === 'create' && l[1] === 'individuals')[2];
    assert.equal(/ملاحظة سرية[^]*لقاء الشركاء/.test(rec.notes || ''), !isMi); assert.equal('notes' in rec, !isMi);
    assert.ok(r.linked); assert.equal(store.s.person_names[0].source, isMi ? 'mi' : 'workshop');
    await r.undo(store); assert.equal(store.s.person_names.length, 0); assert.ok(!store.full.individuals.some(p => p.name_ar === 'ماجد العنزي')); assert.equal(store.full.workshops[0].cards[0].state, 'proposed');
  }
});
test('اجتماع واحد في الرابط: mid ذهاباً وإياباً، ويُعثر على المستورد بلا ms', () => {
  assert.deepEqual(miQuery(miParams({ mid: 'm1' })), { mid: 'm1' }); assert.deepEqual(miQuery(miParams({})), {}); assert.equal('mid' in miParams({}), false);
  assert.deepEqual(filterMi([mi(), mi({ id: 'm2' })], miParams({ mid: 'm1' })).map(r => r.id), ['m1']);
  assert.equal(taskFromAction({}, { text: 'x', owner: { name: ' سالم ' } }).assignee, 'سالم'); assert.equal(taskFromAction({}, { text: 'x' }).assignee, null);
});

test('تبويب «الاجتماعات»: للمالك ومع الميزة وحدها', async () => {
  const store = await fresh({ full: FULL(), feed: [mi()] }), keys = (s, id) => tabsFor(s, id).map(t => t.key).join();
  assert.equal(keys(store, 's'), 'overview,works,meetings,data');
  const self = fakeStore({ owner: false }); self.canWrite = false; self.full.person_accounts = [{ individual_id: 's', user_id: 'other' }];
  assert.equal(keys(self, 's'), 'overview,works,data', 'صاحبها'); assert.equal(keys(self, 'k'), 'overview,works', 'مشاهد');
  store.adapter.personNames = async () => { throw Object.assign(new Error('x'), { code: '42P01' }); };
  A.namesOn(self); assert.equal(await A.ensureNames(store), false); assert.equal(A.namesPhase(store), 'off'); assert.equal(keys(store, 's'), 'overview,works,data', 'قبل الترحيل');
  assert.deepEqual(A.heldFor(store), {}); assert.equal(A.openCount(store), 0);
});

test('غير المالك: لا طلب للأسماء، وما في الذاكرة يسقط', async () => {
  const store = await fresh({ full: FULL(), feed: [mi()] }); assert.ok(A.openCount(store) > 0);
  const other = fakeStore({ owner: false }); let asked = 0; other.adapter.personNames = async () => { asked++; return []; };
  assert.equal(await A.ensureNames(other), false); A.openNames(other); assert.equal(asked, 0); assert.equal(A.openCount(other), 0); assert.equal(A.namesNow(other), null);
  assert.equal(await A.linkName(other, [], 's'), false);
});

test('المصدر: لا سجل قديم، ولا تدخل الأسماء store.full ولا التحميل ولا النسخة', async () => {
  const read = (p) => readFile(new URL(`../js/${p}`, import.meta.url), 'utf8');
  assert.ok(!/logAudit/.test(await read('person-names-actions.js')));
  const sb = await read('data/supabase-adapter.js'), i = sb.indexOf('async loadAll'), all = sb.slice(i, sb.indexOf('\n  }\n', i));
  assert.ok(i > 0 && !/person_names/.test(all)); assert.equal(sb.match(/wb_person_names/g).length, 4);
  assert.match(await read('data/local-adapter.js'), /person_names: _pn, \.\.\.live/);
  for (const p of ['store.js', 'data/realtime-tables.js', 'data/outbox-adapter.js']) assert.ok(!/person_names/.test(await read(p)), p);
});

/* ─── مراجعة ما قبل الدمج: لكل ملاحظة حالة ─── */
const REF = (h, ek = 'mi:m1') => ({ ek, key: M.personKey(h) });
const task = (store, id) => store.full.tasks.find(t => t.id === id);
test('DB-1: نص المنفّذ في بطاقة ورشة لا يصل إلى مجلس ولو كان بريداً، و«أنا وحدي» يبقيه', async () => {
  for (const owner of ['سالم العتيبي salem@example.com', 'salem@example.com']) {
    const run = async (share) => {
      const card = { id: 'c', col: 'tasks', title: 'عقد', owner, state: 'proposed' }, w = { id: 'w', title: 'لقاء', cards: [card] }, store = await fresh({ full: F([], [w]) });
      return task(store, (await A.approveTaskCard(store, w, card, { itemId: null }, share)).created[0].id).assignee;
    };
    assert.equal(await run({ follow_council_id: 'c1' }), null, owner); assert.equal(await run({ follow_work: true }), null, owner); assert.equal(await run({}), owner, 'أنا وحدي');
  }
});

test('M1: إجابة جديدة بعد حذف الفرد المربوط تنقل مهام الربط القديم وتحفظها، و«تراجع» يعيدها إلى الاسم المسموع', async () => {
  const on = { assignee: 'فلان', assignee_individual_id: 'gone', share_person_id: 'gone' };
  const mk = () => fresh({ full: F([T('t1', on), T('t9', { ...on, follow_council_id: 'c1' })], [ws()], { individuals: [...structuredClone(IND), { id: 'gone', name_ar: 'فلان', deleted_at: 'x' }] }), feed: [mi()], rows: [row({ id: 'L', heard: 'أبو أحمد', individual_id: 'gone', task_ids: ['t1', 't9'] })] });
  const store = await mk();
  assert.equal(await A.linkName(store, [REF('أبو أحمد')], 's'), true);
  assert.deepEqual(['t1', 't9'].map(i => [task(store, i).assignee_individual_id, task(store, i).share_person_id]), [['s', null], ['s', null]]); assert.deepEqual(store.s.person_names[0].task_ids, ['t1', 't9']);
  assert.equal(await undoToast().press(), true);
  assert.equal(store.s.person_names[0].individual_id, 'gone'); assert.deepEqual(['t1', 't9'].map(i => [task(store, i).assignee, task(store, i).assignee_individual_id]), [['أبو أحمد', null], [null, null]]);
});

test('M2 وADP-3: اعتماد تكليفات فشل ثانيها: ما أُنشئ يُضاف إلى صف الاسم، ويعود مع الخطأ', async () => {
  const m = mi({ applied: {}, actions: [{ text: 'أ', owner: 'أبو أحمد' }, { text: 'ب', owner: 'أبو أحمد' }] });
  const mk = async () => { const s = await fresh({ full: F([]), feed: [m], rows: [row({ heard: 'أبو أحمد', individual_id: 's' })] }), real = s.taskCreate; let n = 0; s.taskCreate = async (r) => { if (++n === 2) throw new Error('انقطع'); return real(r); }; return s; };
  let store = await mk(), err = await A.approveMiActions(store, m, [0, 1], null, {}).catch(e => e);
  assert.equal(err.message, 'انقطع'); assert.equal(err.created.length, 1); assert.equal(err.kept, true); assert.ok(err.row.applied.a);
  assert.deepEqual(store.s.person_names[0].task_ids, [err.created[0].id]);
  m.applied = {}; store = await mk(); store.adapter.savePersonNames = async () => { throw new Error('x'); };
  err = await A.approveMiActions(store, m, [0, 1], null, {}).catch(e => e); assert.equal(err.kept, false, 'يُقال إن ارتباطها لم يُحفظ');
  assert.match(await readFile(new URL('../js/components/mi-inbox.js', import.meta.url), 'utf8'), /created: e\.created, kept: e\.kept/);
});

test('M3: «N/A» وأمثالها لا أحد، ولا تُقسم اسمين', () => {
  for (const v of ['N/A', 'n/a', ' N / A ', 'none', 'غير معروف', 'لم يُحدَّد', 'لم يحدد']) assert.deepEqual(M.splitNames(v), [], v);
});

test('M5: البريد بجوار الاسم يُحذف وحده ويبقى الاسم', () => {
  for (const v of ['سالم العتيبي salem@example.com', 'سالم العتيبي <s@x.com>', 'سالم العتيبي (s@x.com)', 'سالم العتيبي، s@x.com', 's@x.com؛ سالم العتيبي']) { assert.equal(M.nameText(v), 'سالم العتيبي', v); assert.deepEqual(M.splitNames(v), ['سالم العتيبي'], v); }
  for (const v of ['a@b.com', '<a@b.com>', '(a@b.com)']) assert.equal(M.nameText(v), '', v);
  assert.equal(taskFromAction({}, { text: 'x', owner: 'سالم <s@x.com>' }).assignee, 'سالم');
  /* مهمة قديمة نصها فيه البريد تنتقل مع اسمها */
  const f = F([T('t1', { assignee: 'أبو أحمد <s@x.com>' })]), x = of(M.heardNames(f, [mi({ actions: [{ text: 'إعداد العرض', owner: 'أبو أحمد <s@x.com>' }] })], []), 'أبو أحمد');
  assert.deepEqual(M.tasksToMove(f, x, me).map(t => t.id), ['t1']);
});

test('M6: بطاقة صارت باسمين لا تُطوى في تكليف باسم واحد، ولا العكس', () => {
  const w = ws(); w.cards[0].owner = 'أبو أحمد، سارة';
  const f = F([T('t1'), T('t9', { assignee: null, follow_council_id: 'c' })], [w]), x = of(M.heardNames(f, [mi()], []), 'أبو أحمد');
  assert.deepEqual(x.work.map(k => [!!k.two, k.tasks]), [[false, ['t1']], [true, ['t9']]]); assert.deepEqual(M.tasksToMove(f, x, me).map(t => t.id), ['t1']);
  const back = ws(), y = of(M.heardNames(F([T('t9')], [back]), [mi({ actions: [{ text: 'إعداد العرض', owner: 'أبو أحمد، سارة' }] })], []), 'أبو أحمد');
  assert.deepEqual(y.work.map(k => [!!k.two, k.tasks]), [[true, ['t1']], [false, ['t9']]]);
});

test('ADP-1: «تراجع» دون اتصال لا يمس مهمة ولا صفاً، في الربط والفرد الجديد و«ليس هو» والدمج', async () => {
  const { mergeResource } = await import('../js/resources-actions.js'), rowsOn = (p, ids) => [row({ id: 'L', heard: 'أبو أحمد', individual_id: p, task_ids: ids })];
  const cases = {
    'الربط': [{}, (s) => A.linkName(s, [REF('أبو أحمد')], 's')],
    'فرد جديد': [{}, (s) => A.newPersonForName(s, [REF('أبو أحمد')], 'ماجد')],
    'ليس هو': [{ rows: rowsOn('s', ['t1']), t: { assignee: 'سالم العتيبي', assignee_individual_id: 's' } }, (s) => A.unlinkName(s, 'L')],
    'الدمج': [{ rows: rowsOn('s', ['t1']), t: { assignee: 'سالم العتيبي', assignee_individual_id: 's' } }, (s) => mergeResource(s, 'ind', IND[0], IND[1])]
  };
  /* off: عُرف الانقطاع. stale: لم يُعرف بعد، والمهام تدخل الطابور والأسماء تُرفض */
  for (const [name, [o, run]] of Object.entries(cases)) for (const how of ['off', 'stale']) {
    const store = await fresh({ full: F([T('t1', o.t)], [], { council_seats: [], resource_orgs: [] }), feed: [mi()], rows: structuredClone(o.rows || []) });
    assert.equal(await run(store), true, name);
    const was = JSON.stringify([store.s.person_names, store.full.tasks]), real = store.taskUpdate; let sent = 0;
    if (how === 'off') store.online = false; else for (const k of ['savePersonNames', 'removePersonNames']) store.adapter[k] = async () => { throw Object.assign(new Error('Failed to fetch'), { kind: 'names' }); };
    store.taskUpdate = async (...a) => { sent++; return real(...a); };
    const failed = !(await undoToast().press());   /* الزر يعود صالحاً إن تعذّر التراجع */
    assert.equal(sent, 0, `${name} ${how}`); assert.equal(JSON.stringify([store.s.person_names, store.full.tasks]), was, `${name} ${how}`);
    assert.ok(failed, `${name} ${how}: لا يقال «تم التراجع»`);
  }
});

test('ADP-2: حفظ فشل بعد أول صف يعود كله، في الربط والدمج', async () => {
  const two = () => [mi(), mi({ id: 'm2', actions: [], applied: {}, participants: ['أبو أحمد'] })];
  const half = (store) => { const real = store.adapter.savePersonNames; let n = 0; store.adapter.savePersonNames = async (rows) => { if (++n > 1) return real(rows); await real(rows.slice(0, 1)); throw new Error('انقطع'); }; };
  let store = await fresh({ full: F([]), feed: two(), rows: ['m1', 'm2'].map(m => row({ id: m, source_id: m, heard: 'أبو أحمد', created_at: m })) }); half(store);
  assert.equal(await A.linkName(store, [REF('أبو أحمد'), REF('أبو أحمد', 'mi:m2')], 's'), false);
  assert.deepEqual(store.s.person_names.map(r => r.individual_id), [null, null]);
  store = await fresh({ full: F([]), feed: two(), rows: ['m1', 'm2'].map(m => row({ id: m, source_id: m, heard: 'أبو أحمد', individual_id: 's' })) }); half(store);
  const undos = []; await assert.rejects(A.moveNamesOnMerge(store, IND[0], IND[1], undos), /انقطع/);
  for (const u of undos.reverse()) await u();
  assert.deepEqual(store.s.person_names.map(r => r.individual_id), ['s', 's']);
});

test('ADP-4: جواب على صفحة قديمة يُرفض ولا يكتب فوق جواب جهاز آخر', async () => {
  const key = REF('أبو أحمد');
  for (const [name, run] of Object.entries({ 'ربط': (s) => A.linkName(s, [key], 'k'), 'تجاهل': (s) => A.ignoreName(s, [key]), 'فرد جديد': (s) => A.newPersonForName(s, [key], 'ماجد') })) {
    const store = await fresh({ full: FULL(), feed: [mi()] });
    store.s.person_names = [row({ id: 'other', heard: 'أبو أحمد', individual_id: 's', task_ids: ['t1'] })]; Object.assign(task(store, 't1'), { assignee_individual_id: 's' });   /* من جهاز آخر */
    assert.equal(await run(store), false, name);
    assert.deepEqual(store.s.person_names.map(r => [r.id, r.individual_id, r.task_ids]), [['other', 's', ['t1']]], name); assert.equal(store.full.individuals.length, IND.length, name); assert.equal(task(store, 't1').assignee_individual_id, 's');
  }
  /* ما رآه المالك لا ما وصل إلى الذاكرة بعد أن فُتح النموذج */
  let store = await fresh({ full: FULL(), feed: [mi()], rows: [row({ heard: 'أبو أحمد', individual_id: 's' })] });
  assert.equal(await A.linkName(store, [{ ...key, was: '' }], 'k'), false); assert.equal(store.s.person_names[0].individual_id, 's');
  /* «ليس هو» بعد أن غيّره جهاز آخر */
  store = await fresh({ full: FULL(), feed: [mi()], rows: [row({ id: 'L', heard: 'أبو أحمد', individual_id: 's' })] }); store.s.person_names[0].individual_id = 'k';
  assert.equal(await A.unlinkName(store, 'L'), false); assert.equal(store.s.person_names[0].individual_id, 'k');
  /* وبطاقة الشخص في ورشة: لا تُعتمد ولا يُنشأ فرد */
  const card = { id: 'c', col: 'people', title: 'أبو أحمد', state: 'proposed' }, w = { id: 'w', title: 'لقاء', cards: [card] };
  store = await fresh({ full: F([], [w]) }); store.s.person_names = [row({ source: 'workshop', source_id: 'w', heard: 'أبو أحمد', individual_id: 's' })];
  await assert.rejects(A.approvePersonCard(store, w, card, { name: 'ماجد', was: '' }), /تغيّرت الأسماء/); assert.equal(store.full.individuals.length, IND.length); assert.equal(store.full.workshops[0].cards[0].state, 'proposed');
});

test('ui-2: التجاهل يشمل ما عليه العلامة وما يصل بعده، لا ما كان على القائمة', async () => {
  const at = (d) => new Date(Date.UTC(2026, 11, d)).toISOString(), m = (id, d) => mi({ id, participants: ['زياد'], actions: [], applied: {}, imported_at: at(d) });
  const state = (rows, feed, ek) => of(M.heardNames(F([]), feed, rows), 'زياد', ek);
  const no = row({ heard: 'زياد', created_at: at(10) });
  assert.equal(state([no], [m('m1', 1), m('m2', 9)], 'mi:m2').state, 'open', 'كان على القائمة'); assert.equal(state([no], [m('m1', 1), m('m2', 11)], 'mi:m2').carried, true, 'وصل بعده');
  const w = (d) => [{ id: 'w', title: 'و', created_at: at(d), cards: [{ id: 'c', col: 'people', title: 'زياد', state: 'proposed' }] }], ofW = (d) => of(M.heardNames(F([], w(d)), [m('m1', 1)], [no]), 'زياد', 'workshop:w').state;
  assert.equal(ofW(9), 'open'); assert.equal(ofW(11), 'ignored');
  const store = await fresh({ full: F([]), feed: [m('m1', 1), m('m2', 9)] });
  assert.equal(await A.ignoreName(store, [REF('زياد')]), true); assert.equal(A.openCount(store), 1); assert.ok(!/ولن يُسأل/.test(undoToast().text), 'بقي سؤال: لا وعد');
  assert.equal(await A.ignoreName(store, [REF('زياد', 'mi:m2')]), true); assert.equal(A.openCount(store), 0); assert.match(undoToast().text, /ولن يُسأل عنه لاحقاً/);
});

test('ui-5: «يعود الاسم إلى القائمة» حين يعود سؤالاً فقط', async () => {
  const at = (d) => new Date(Date.UTC(2026, 11, d)).toISOString(), m = (id, d, n = 'زياد') => mi({ id, participants: [n], actions: [], applied: {}, imported_at: at(d) });
  const asks = async (feed, rows) => A.unlinkPreview(await fresh({ full: F([]), feed, rows }), 'L').asks, L = row({ id: 'L', heard: 'زياد', individual_id: 's', created_at: at(12) });
  assert.equal(await asks([m('m1', 1)], [L]), true); assert.equal(await asks([m('m1', 1, 'خالد')], [L]), false, 'غاب عن نسخة الاجتماع');
  const no = row({ source_id: 'm2', heard: 'زياد', created_at: at(10) });
  assert.equal(await asks([m('m1', 1), m('m2', 2)], [L, no]), true, 'تُجوهل في غيره وهذا كان على القائمة'); assert.equal(await asks([m('m1', 11), m('m2', 2)], [L, no]), false, 'يُحمل إليه التجاهل');
});

test('ui-7: يوم الاجتماع بتوقيت الرياض', () => {
  const day = (x, w = []) => M.heardNames(F([], w), x ? [mi(x)] : [], [])[0].date;
  assert.equal(day({ started_at: '2026-12-10T22:30:00Z' }), '2026-12-11'); assert.equal(day({ started_at: '2026-12-10T09:00:00Z' }), '2026-12-10');
  assert.equal(day(null, [ws({ mi_meeting_id: null, held_on: '2026-12-10' })]), '2026-12-10'); assert.equal(day({ started_at: null }), '');
});

/* ─── المراجعة الثانية ─── */
const DAY = (d) => new Date(Date.UTC(2026, 11, d)).toISOString();
const ZIAD = (id, d) => mi({ id, participants: ['زياد'], actions: [], applied: {}, imported_at: DAY(d) });
const says = (store, h, ek) => { const x = A.namesNow(store).entries.find(e => e.ek === ek && e.key === M.personKey(h)); return x.carried ? 'carried' : x.state; };

test('act-1: «أرجِع» ثم «تراجع» يعيد التجاهل كما كان، ومعه ما حُمل إليه', async () => {
  const store = await fresh({ full: F([]), feed: [ZIAD('m1', 1), ZIAD('m2', 11)], rows: [row({ id: 'n', heard: 'زياد', created_at: DAY(10) })] });
  assert.equal(says(store, 'زياد', 'mi:m2'), 'carried');
  assert.equal(await A.restoreName(store, 'زياد'), true); assert.equal(A.openCount(store), 1);
  assert.equal(await undoToast().press(), true); assert.equal(A.openCount(store), 0); assert.equal(says(store, 'زياد', 'mi:m2'), 'carried'); assert.equal(store.s.person_names[0].created_at, DAY(10));
});

test('act-1: طلب القاعدة: وقت القرار حين يُعطى وحده، ودفعة مختلطة لا ترسل فراغاً', async () => {
  const { SupabaseAdapter } = await import('../js/data/supabase-adapter.js'), { createClient } = await import('../js/vendor/supabase-js-2.117.2.js');
  const sent = [], sb = new SupabaseAdapter();
  sb.client = createClient('http://db.test', 'anon', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async (url, init = {}) => { const body = JSON.parse(init.body); sent.push({ method: init.method, body, prefer: new Headers(init.headers).get('Prefer') || '', url: new URL(url) }); return new Response(JSON.stringify([].concat(body)), { status: 200, headers: { 'content-type': 'application/json' } }); } } });
  const r = (x) => ({ source: 'mi', source_id: 'm1', name_key: 'زياد', heard: 'زياد', individual_id: null, task_ids: [], ...x });
  await sb.savePersonNames([r({ id: 'a', created_at: DAY(3) }), r({ id: 'b' }), r({ created_at: DAY(4) }), r({ name_key: 'منى' })]);
  assert.deepEqual(sent.map(x => x.method), ['PATCH', 'PATCH', 'POST']); assert.equal(sent[0].body.created_at, DAY(3)); assert.ok(!('created_at' in sent[1].body));
  const up = sent[2]; assert.equal(up.body[0].created_at, DAY(4)); assert.ok(!('created_at' in up.body[1])); assert.match(up.prefer, /missing=default/); assert.match(up.prefer, /merge-duplicates/); assert.equal(up.url.searchParams.get('on_conflict'), 'source,source_id,name_key');
});

test('act-6: التجاهل فوق ربط قديم وقته الآن: ما كان على القائمة يبقى سؤالاً، و«تراجع» يعيد الوقت القديم', async () => {
  const store = await fresh({ full: F([], [], { individuals: [{ id: 'gone', name_ar: 'فلان', deleted_at: 'x' }] }), feed: [{ ...ZIAD('m1', 1), imported_at: '2020-01-01T00:00:00Z' }, { ...ZIAD('m2', 5), imported_at: '2020-01-05T00:00:00Z' }], rows: [row({ id: 'n', heard: 'زياد', individual_id: 'gone', created_at: '2020-01-02T00:00:00Z' })] });
  assert.equal(await A.ignoreName(store, [REF('زياد')]), true);
  assert.equal(says(store, 'زياد', 'mi:m2'), 'open'); assert.ok(!/ولن يُسأل/.test(undoToast().text));
  assert.equal(await undoToast().press(), true); assert.deepEqual([store.s.person_names[0].individual_id, store.s.person_names[0].created_at], ['gone', '2020-01-02T00:00:00Z']);
});

test('act-2: «تراجع» عن الدمج يجرّب كل المهام ويقول ما تعذّر، والضغطة الثانية تكمل الباقي وحده', async () => {
  const { mergeResource } = await import('../js/resources-actions.js'), on = { assignee: 'سالم العتيبي', assignee_individual_id: 's' };
  const store = await fresh({ full: F([T('t1', on), T('t9', on)], [ws()], { council_seats: [], resource_orgs: [], entities: [] }), feed: [mi()], rows: [row({ id: 'L', heard: 'أبو أحمد', individual_id: 's', task_ids: ['t1', 't9'] })] });
  assert.equal(await mergeResource(store, 'ind', IND[0], IND[1]), true); assert.deepEqual(store.full.tasks.map(t => t.assignee_individual_id), ['k', 'k']);
  const real = store.taskUpdate, sent = []; let fails = 1;
  store.taskUpdate = async (id, p) => { sent.push(id); if (fails-- > 0) throw new Error('رفض الخادم'); return real(id, p); };
  const button = undoToast();
  assert.equal(await button.press(), false, 'لا يقال «تم التراجع»'); assert.equal(sent.length, 2); assert.deepEqual(store.full.tasks.map(t => t.assignee_individual_id).sort(), ['k', 's']); assert.equal(store.s.person_names[0].individual_id, 's');
  const bad = sent[0]; assert.equal(await button.press(), true); assert.deepEqual(sent.slice(2), [bad], 'ما عاد لا يُكرَّر'); assert.deepEqual(store.full.tasks.map(t => t.assignee_individual_id), ['s', 's']);
});

test('act-3: «أرجِع» بعد أن رُبط الاسم من جهاز آخر يُرفض ولا يحذف الربط', async () => {
  const store = await fresh({ full: F([T('t1')]), feed: [mi()], rows: [row({ id: 'n', heard: 'أبو أحمد' })] });
  store.s.person_names = [row({ id: 'n', heard: 'أبو أحمد', individual_id: 's', task_ids: ['t1'] })];
  assert.equal(await A.restoreName(store, M.personKey('أبو أحمد')), false); assert.deepEqual(store.s.person_names.map(r => [r.individual_id, r.task_ids]), [['s', ['t1']]]);
});

test('act-4: اعتماد بربط قديم لا يكتب فوق ربط جهاز آخر، ويُقال إن الارتباط لم يُحفظ', async () => {
  const other = () => [row({ id: 'B', heard: 'أبو أحمد', individual_id: 'k', task_ids: ['t9'] })], mine = () => [row({ id: 'A', heard: 'أبو أحمد', individual_id: 's' })], left = (s) => s.s.person_names.map(r => [r.individual_id, r.task_ids]);
  const m = mi({ applied: {} }); let store = await fresh({ full: F([]), feed: [m], rows: mine() }); store.s.person_names = other();
  assert.equal((await A.approveMiActions(store, m, [0], null, {})).kept, false); assert.deepEqual(left(store), [['k', ['t9']]]);
  const card = { id: 'c', col: 'tasks', title: 'عقد', owner: 'أبو أحمد', state: 'proposed' }, w = { id: 'w', title: 'و', mi_meeting_id: 'm1', cards: [card] };
  store = await fresh({ full: F([], [w]), feed: [mi()], rows: mine() }); store.s.person_names = other();
  assert.equal((await A.approveTaskCard(store, w, card, { itemId: null }, {})).kept, false); assert.deepEqual(left(store), [['k', ['t9']]]);
});

test('act-4: تعذّر قراءة الأسماء لا يوقف الاعتماد', async () => {
  const m = mi({ applied: {} }), store = await fresh({ full: F([]), feed: [m], rows: [row({ heard: 'أبو أحمد', individual_id: 's' })] }); store.adapter.personNames = async () => { throw new Error('503'); };
  const r = await A.approveMiActions(store, m, [0], null, {}); assert.equal(task(store, r.created[0].id).assignee_individual_id, 's'); assert.equal(r.kept, false);
  const card = { id: 'c', col: 'people', title: 'منى', state: 'proposed' }, w = { id: 'w', title: 'و', cards: [card] }, two = await fresh({ full: F([], [w]) }); two.adapter.personNames = async () => { throw new Error('503'); };
  assert.equal((await A.approvePersonCard(two, w, card, { personId: 's', was: '' })).person.id, 's');
});

test('act-5: «ليس هو» يقارن بصاحب الصفحة لا بما وصل إلى الذاكرة', async () => {
  const store = await fresh({ full: FULL(), feed: [mi()], rows: [row({ id: 'L', heard: 'أبو أحمد', individual_id: 's' })] });
  store.s.person_names[0].individual_id = 'k'; await A.ensureNames(store, { fresh: true });
  assert.equal(await A.unlinkName(store, 'L', { was: 's' }), false); assert.equal(store.s.person_names[0].individual_id, 'k');
  assert.match(await readFile(new URL('../js/components/person-names.js', import.meta.url), 'utf8'), /unlinkName\(store, row\.id, \{ was: S\(rec\.id\)/);
});

test('act-7: تعذّرت قراءة الأسماء: مجلس لا يصله الاسم المسموع، و«أنا وحدي» كما كان؛ وقبل الترحيل لا تغيير', async () => {
  const run = async (share, code) => {
    const card = { id: 'c', col: 'tasks', title: 'عقد', owner: 'a@b.com', state: 'proposed' }, w = { id: 'w', title: 'و', cards: [card] }, m = mi({ applied: {} }), store = fakeStore({ full: F([], [w]), feed: [m] });
    A.namesOn(fakeStore({ owner: false })); store.adapter.personNames = async () => { throw Object.assign(new Error('503'), { code }); };
    await A.ensureNames(store); assert.equal(A.namesPhase(store), code ? 'off' : 'error');
    const a = await A.approveMiActions(store, m, [0], null, share), b = await A.approveTaskCard(store, w, card, { itemId: null }, share);
    return [!!A.namesOrBlank(store), task(store, a.created[0].id).assignee, task(store, b.created[0].id).assignee];
  };
  assert.deepEqual(await run({ follow_council_id: 'c1' }), [true, null, null]); assert.deepEqual(await run({}), [true, 'أبو أحمد', 'a@b.com']);
  assert.deepEqual(await run({ follow_council_id: 'c1' }, '42P01'), [false, 'أبو أحمد', 'a@b.com']); assert.equal(A.namesOrBlank(fakeStore({ owner: false })), null);
});

test('act-8: حُفظ الربط وضاع رده: يُقرأ ثم يُزال، والاسم سؤال من جديد', async () => {
  const store = await fresh({ full: FULL(), feed: [mi()] }), real = store.adapter.savePersonNames; let n = 0;
  store.adapter.savePersonNames = async (r) => { const out = await real(r); if (!n++) throw new Error('timeout'); return out; };
  assert.equal(await A.linkName(store, [REF('أبو أحمد')], 's'), false);
  assert.equal(store.s.person_names.length, 0); assert.equal(says(store, 'أبو أحمد', 'mi:m1'), 'open'); assert.equal(A.heldFor(store).held.get('t1'), 'ask');
});

test('M5-r1: البريد فاصل، فلا يأخذ معه آخر الاسم ولا يجمع اسمين', () => {
  for (const v of ['سالم العتيبي/salem@x.com', 'سالم العتيبي:s@x.com', 'سالم العتيبي-s@x.com', 'سالم العتيبي - s@x.com', 'سالم العتيبي|s@x.com', 'سالم العتيبي [s@x.com]', 's@x.com/سالم العتيبي']) { assert.equal(M.nameText(v), 'سالم العتيبي', v); assert.deepEqual(M.splitNames(v), ['سالم العتيبي'], v); }
  for (const v of ['سالم <s@x.com> خالد <k@x.com>', 'سالم، <s@x.com>، خالد']) { assert.equal(M.nameText(v), 'سالم، خالد', v); assert.deepEqual(M.splitNames(v), ['سالم', 'خالد'], v); }
  assert.equal(M.nameText('سالم@شركة'), ''); assert.equal(M.nameText('سالم،خالد'), 'سالم،خالد', 'بلا بريد كما هو');
});
