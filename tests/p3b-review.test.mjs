/* v6_115: ما أصلحته المراجعة المستقلة للمرحلة 3ب. كل فحص هنا يفشل على الشيفرة قبل الإصلاح — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const mem = {};
globalThis.localStorage ??= { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const F = { sharing: true, governance: true, resources: true };

test('keepAffiliation: «تراجع» يطلب المحفوظ لمن لم يكن داخلياً وصار داخلياً، ولا يمس غيره', async () => {
  const { keepAffiliation } = await import('../js/seat-affiliation.js');
  const calls = [], council = { id: 'c1', org_id: 'o1' }, row = (individual_id, affiliation) => ({ org_id: 'o1', individual_id, affiliation });
  const store = { full: { features: F, resource_orgs: [row('ext', 'external'), row('in', 'internal')] }, adapter: { seatUndo: async (...a) => { calls.push(a); return true; } }, reload: async () => { calls.push('reload'); } };
  const back = keepAffiliation(store, ['ext', 'in', 'none', null].map(id => ({ council, id })));
  store.full.resource_orgs = [row('ext', 'internal'), row('in', 'internal')];
  await back(); assert.deepEqual(calls, [['c1', 'ext'], 'reload']);
  store.full.resource_orgs = [row('ext', 'external')]; calls.length = 0; await back(); assert.deepEqual(calls, []);
  /* بلا الترحيل: لا شيء */
  const off = { ...store, full: { features: {}, resource_orgs: [] } }, b2 = keepAffiliation(off, [{ council, id: 'ext' }]);
  off.full.resource_orgs = [row('ext', 'internal')]; await b2(); assert.deepEqual(calls, []);
});

test('ذاكرة المقعد لا تقرؤها واجهة: القاعدة لا ترسلها', () => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(new URL(e.name + '/', d)) : [new URL(e.name, d)]));
  const users = walk(new URL('../js/', import.meta.url)).filter(f => /seat_prev/.test(readFileSync(f, 'utf8'))).map(f => f.pathname.split('/').pop());
  assert.deepEqual(users, ['local-sharing.js']);
});

test('mergeTies: مهمة كتبها غيري لا تمنع الدمج، وانتماء المقعد المثبت لا يمنعه', async () => {
  const { mergeTies } = await import('../js/resources-actions.js');
  const store = { myUserId: 'me', adapter: {}, full: { features: F, councils: [{ id: 'c1', org_id: 'o1' }], council_seats: [{ id: 's', council_id: 'c1', individual_id: 'p', status: 'confirmed' }],
    resource_orgs: [{ org_id: 'o1', individual_id: 'p', affiliation: 'internal' }], tasks: [{ id: 't', owner_id: 'u2', assignee_individual_id: 'p' }] } };
  assert.deepEqual(await mergeTies(store, { id: 'p' }), []);
  store.full.tasks.push({ id: 'm', owner_id: 'me', assignee_individual_id: 'p' }); store.full.resource_orgs.push({ org_id: 'o2', individual_id: 'p', affiliation: 'internal' });
  assert.deepEqual(await mergeTies(store, { id: 'p' }), ['انتماء إلى كيان', 'مهام كتبتها أنت']);
  store.full.tasks[1].done = true; assert.deepEqual(await mergeTies(store, { id: 'p' }), ['انتماء إلى كيان'], 'والمنجزة لا تمنع');
});

test('taskUpdate: أساس المقارنة في الطابور هو الصف قبل التعديل', async () => {
  const { Store } = await import('../js/store.js'), { OutboxAdapter } = await import('../js/data/outbox-adapter.js'), { Outbox } = await import('../js/outbox.js');
  const ob = new Outbox({ memory: true }); await ob.open('me');
  const box = new OutboxAdapter({ update: async () => { throw new TypeError('Failed to fetch'); } }, ob, { userId: 'me' }), s = new Store(box);
  box.attachStore(s); box.schedule = () => {}; box.setNetDown(true);
  s.full = { features: {}, tasks: [{ id: 't', title: 'قديم', updated_at: 'u0' }] };
  let shown = null; const p = s.taskUpdate('t', { title: 'جديد' }); shown = s.full.tasks[0].title; await p;
  assert.equal(shown, 'جديد', 'يظهر فوراً');
  assert.deepEqual(box.entries.map(e => e.base), [{ updated_at: 'u0', fields: { title: 'قديم' } }]);
  s.adapter = { update: async () => { throw new Error('مرفوض'); } }; await assert.rejects(s.taskUpdate('t', { title: 'ثالث' }), /مرفوض/);
  assert.equal(s.full.tasks[0].title, 'جديد', 'المرفوض يعود');
});

test('النقل ثم «تراجع»: المرحلة ومتابعة مجلس العمل تعودان؛ وبلا الترحيل لا يُكتب شيء منهما', async () => {
  const { linkWas, linkBack } = await import('../js/task-share.js'), { Store } = await import('../js/store.js');
  const full = { features: F, project_phases: [{ id: 'ph' }], tasks: [{ id: 't', link_level: 'item', link_id: 'w', follow_work: true, follow_council_id: 'c', phase_id: 'ph' }] };
  assert.deepEqual(linkWas(full, full.tasks[0]), { phase_id: 'ph', follow_work: true }); assert.deepEqual(linkWas({ features: {} }, full.tasks[0]), {});
  assert.deepEqual(linkBack({ project_phases: [] }, { link_id: 'w', phase_id: 'ph' }), { link_id: 'w' });
  /* تخرّج المنتج: المهمة تنتقل إلى الكيان، و«تراجع» الهيكل يعيدها */
  const sent = [], s = new Store({ update: async (t, id, p) => { sent.push(p); return null; } }); s.full = full; s.auth = null;
  const u = await s._applyOps([{ op: 'update', table: 'tasks', id: 't', patch: { link_level: 'org', link_id: 'o' } }]);
  await s.undoStructure(u); assert.deepEqual(sent[1], { link_level: 'item', link_id: 'w', phase_id: 'ph', follow_work: true });
  full.features = {}; full.tasks[0] = { id: 't', link_level: 'item', link_id: 'w', phase_id: 'ph', follow_work: true }; sent.length = 0;
  await s.undoStructure(await s._applyOps([{ op: 'update', table: 'tasks', id: 't', patch: { link_id: 'o' } }])); assert.deepEqual(sent[1], { link_id: 'w' });
});

test('نموذج المهمة: ما لم يُلمس لا يُكتب، والحسابات التي لم تُقرأ ليست «لا حساب»', async () => {
  const { shareField } = await import('../js/components/share-field.js');
  const host = () => ({ classList: { add() {} }, addEventListener() {}, querySelector: () => null, innerHTML: '' });
  const task = { id: 't', owner_id: 'me', title: 'أ', assignee: 'سالم', assignee_individual_id: 'p', share_person_id: 'p' }, d = () => ({ assignee: 'سالم', assignee_individual_id: 'p' });
  const store = (features, person_accounts = []) => ({ myUserId: 'me', councils: [], full: { features: { ...F, ...features }, individuals: [{ id: 'p', name_ar: 'سالم' }, { id: 'q', name_ar: 'نورة' }], person_accounts, councils: [], tasks: [task] } });
  const gone = shareField(host(), store({ accountsUnknown: true }), d, { task }); assert.deepEqual(gone.patch(), {});
  assert.match(gone.text(), /وتظهر|تظهر/); assert.doesNotMatch(gone.text(), /لن تصل|وحدك/);
  assert.deepEqual(shareField(host(), store({}), d, { task }).patch(), {}, 'فُصل حسابه: المشاركة لا تضيع بتعديل العنوان');
  const other = shareField(host(), store({ accountsUnknown: true }), () => ({ assignee: 'نورة', assignee_individual_id: 'q' }), { task });
  assert.deepEqual(other.patch(), { assignee_individual_id: 'q', share_person_id: null }); assert.match(other.text(), /تعذّرت قراءة الحسابات/);
  const linked = store({}, [{ user_id: 'u', individual_id: 'p' }]);
  assert.deepEqual(shareField(host(), linked, d, { task, mem: { send: false } }).patch(), { assignee_individual_id: 'p', share_person_id: null }, 'من ألغى الإرسال يُلغى');
});

test('جملة مهمة المجلس تذكر من اختير لها، و«المسؤول كما كان» بمعرّفه ومشاركته', async () => {
  const { councilReach, assigneeWas } = await import('../js/task-share.js');
  const store = { myUserId: 'me', full: { features: F, councils: [{ id: 'c', name_ar: 'التنفيذي' }], individuals: [{ id: 'p', name_ar: 'سالم' }], person_accounts: [{ user_id: 'u', individual_id: 'p' }] } };
  assert.doesNotMatch(councilReach(store, { id: 'c' }), /سالم/); assert.match(councilReach(store, { id: 'c' }, { assignee_individual_id: 'p' }), /«مهامي» عند سالم/);
  const t = { assignee: 'سالم', assignee_individual_id: 'p', share_person_id: 'p' };
  assert.deepEqual(assigneeWas(store.full, t), t); assert.deepEqual(assigneeWas({ features: {} }, t), { assignee: 'سالم' });
});

test('نقرة مزدوجة: الثانية تُهمل والخانة تعود، والمتأنية تُقبل، وبلا الترحيل لا حارس', async () => {
  const { tooSoon } = await import('../js/components/task-done.js'), on = { full: { features: F } }, off = { full: { features: {} } };
  const real = performance.now, at = (ms) => { performance.now = () => ms; };
  try {
    at(1e6); assert.equal(tooSoon(on), false);
    at(1e6 + 170); const box = { type: 'checkbox', checked: true }; assert.equal(tooSoon(on, box), true); assert.equal(box.checked, false); assert.equal(tooSoon(off), false);
    at(1e6 + 450); assert.equal(tooSoon(on), false);
  } finally { performance.now = real; }
});

test('صفحة المجلس: عنوان مهامي صادق حين تصلني من غيري، والمفرد والمثنى بصيغتهما', async () => {
  const { councilTasksHtml } = await import('../js/components/council-follow.js');
  const council = { id: 'c', name_ar: 'المجلس التنفيذي' }, line = (owner_id) => ({ id: owner_id, when: '', date: '', task: { id: owner_id, owner_id, title: 'أ', link_level: 'council', link_id: 'c' } });
  const work = (id) => ({ id, name: id, council_id: 'c' }), store = { myUserId: 'me', online: true, canWrite: true, councils: [council], full: { features: F, councils: [council], products: [], individuals: [], person_accounts: [] } };
  const html = (mine, opts = {}) => councilTasksHtml(store, council, { followed: { n: 0, late: 0, groups: [] }, mine, open: false, writer: true, number: 0 }, opts);
  assert.match(html([line('me')]), /مهامك الخاصة على المجلس/); assert.match(html([line('me'), line('u2')]), /مهام تخصك على المجلس ولا يتابعها/);
  assert.match(html([]), /اختر «يتابعه»/); assert.doesNotMatch(html([], { lead: true }), /اختر «يتابعه»/); assert.doesNotMatch(html([], { archived: true }), /اختر «يتابعه»/);
});
test('من كتب المهمة لنفسه يُسمّى مرة، ومن كتبها لغيره يُذكر', async () => {
  const { namesText } = await import('../js/task-share.js'), full = { features: F, individuals: [{ id: 'p', name_ar: 'سالم' }], person_accounts: [{ user_id: 'u', individual_id: 'p' }] };
  const T = (id, name) => namesText(full, { owner_id: 'u', assignee: name, assignee_individual_id: id }, 'me').filter(Boolean);
  assert.deepEqual(T('p', 'سالم'), ['سالم']); assert.deepEqual(T('q', 'نورة'), ['نورة', 'من: سالم']);
});
test('نصوص الأفراد لا تفترض جنساً', () => {
  const src = ['views/person.js', 'task-share.js', 'components/share-field.js', 'seats-actions.js', 'person-model.js', 'person-actions.js'].map(f => readFileSync(new URL('../js/' + f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
  for (const x of ['يمثّل', 'وصار داخلياً', 'حتى يربط المالك حسابه', 'لم ترسلها إليه', 'أرسلها إليه', 'ليس مسؤولاً', 'منتمياً', 'بيانات تواصله']) assert.ok(!src.includes(x), x);
});

/* ─── المراجعة الثانية ─── */
/* مخزن حقيقي فوق LocalAdapter وإشعار مزيّف: نضغط «تراجع» كما في الصفحة */
async function liveStore(seats) {
  const { LocalAdapter } = await import('../js/data/local-adapter.js'), { Store } = await import('../js/store.js');
  localStorage.removeItem('mw-local-access');
  localStorage.setItem('manzuma_wb_v4', JSON.stringify({ orgs: [], council_kinds: [], portfolio_kinds: [], portfolios: [], concepts: [], products: [], tasks: [], councils: [{ id: 'c1', name_ar: 'أ', org_id: 'o1' }, { id: 'c2', name_ar: 'ب', org_id: 'o1' }],
    individuals: [{ id: 'p', name_ar: 'سالم', affiliation: 'internal' }, { id: 'q', name_ar: 'سالم م', affiliation: 'internal' }], resource_orgs: [{ id: 'm', org_id: 'o1', individual_id: 'p', affiliation: 'external' }], affiliation_log: [],
    council_seats: seats.map((c, i) => ({ id: 's' + i, council_id: c, seat_no: 1, individual_id: 'p', status: 'confirmed' })) }));
  const s = new Store(new LocalAdapter()); await s.reload(); s.full.features = { ...s.full.features, sharing: true, governance: false };
  const load = s.reload.bind(s); s.reload = async (...a) => { const r = await load(...a); s.full.features = { ...s.full.features, sharing: true, governance: false }; return r; };
  const raw = () => JSON.parse(localStorage.getItem('manzuma_wb_v4'));
  return { s, raw, aff: (p = 'p') => raw().resource_orgs.find(r => r.individual_id === p && !r.deleted_at)?.affiliation ?? null };
}
/* أقل ما يحتاجه toast.js من الصفحة */
function fakePage() {
  const made = [], node = () => { const on = {}, kids = {}, n = { on, children: [], style: {}, dataset: {}, setAttribute() {}, append() {}, appendChild: (c) => c, remove() {}, addEventListener: (k, f) => { on[k] = f; },
    querySelector: (q) => (kids[q] ??= node()), querySelectorAll: () => [] }; made.push(n); return n; };
  const was = globalThis.document; globalThis.document = { createElement: node, body: node(), querySelector: () => null, querySelectorAll: () => [] };
  return { made, end: () => { globalThis.document = was; } };
}
test('تغيير الانتماء العام يعيد مقاعده إلى «مقترح»: «تراجع» يعيد الانتماء إلى الكيان كما كان، ولو بمقعدين فيه، وكذلك فشل الفعل', async () => {
  const { setAffiliation } = await import('../js/resources-actions.js');
  for (const seats of [['c1'], ['c1', 'c2']]) {
    const page = fakePage();
    try {
      const { s, raw, aff } = await liveStore(seats), st = () => raw().council_seats.map(x => x.status).join();
      assert.equal(await setAffiliation(s, 'ind', s.full.individuals[0], 'external', 'سبب', { seatsToProposed: true }), true); assert.equal(st(), seats.map(() => 'proposed').join());
      const btn = page.made.filter(n => n.on.click && /تراجع/.test(n.textContent || '')).pop(); assert.ok(btn, 'زر «تراجع»');
      await btn.on.click();
      assert.deepEqual([raw().individuals[0].affiliation, st(), aff()], ['internal', seats.map(() => 'confirmed').join(), 'external'], seats.join());
      /* فشل بعد تحريك المقاعد */
      const b = await liveStore(seats); b.s.logAudit = async () => { throw new Error('سجل'); };
      assert.equal(await setAffiliation(b.s, 'ind', b.s.full.individuals[0], 'external', 'سبب', { seatsToProposed: true }), false);
      assert.deepEqual([b.raw().council_seats.every(x => x.status === 'confirmed'), b.aff()], [true, 'external'], 'فشل: ' + seats.join());
    } finally { page.end(); }
  }
});
test('مفتاح واحد ينجز مهمة واحدة: تكرار Enter والمسافة يُهمل على كل قائمة، ومفاتيح التنقل لا، وبلا الترحيل كما كان', async () => {
  const { oneKey } = await import('../js/components/task-done.js'), on = { full: { features: F } }, off = { full: { features: {} } };
  const press = (store, e) => { let f, stopped = false; oneKey(store, [{ addEventListener: (k, fn) => { assert.equal(k, 'keydown'); f = fn; } }]); f({ preventDefault: () => { stopped = true; }, ...e }); return stopped; };
  assert.deepEqual([press(on, { key: 'Enter', repeat: true }), press(on, { key: ' ', repeat: true }), press(on, { key: 'Enter', repeat: false }), press(on, { key: 'Tab', repeat: true }), press(off, { key: 'Enter', repeat: true })], [true, true, false, false, false]);
  /* كل صفحة تستعمل حارس النقرة المزدوجة تستعمل هذا */
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(new URL(e.name + '/', d)) : [new URL(e.name, d)]));
  const lists = walk(new URL('../js/', import.meta.url)).filter(f => !/task-done\.js$/.test(f.pathname)).map(f => [f.pathname.split('/').pop(), readFileSync(f, 'utf8')]).filter(([, x]) => /tooSoon\(/.test(x));
  assert.equal(lists.length, 6); for (const [n, x] of lists) assert.match(x, /oneKey\(|dropRepeat\(/, n);
});
