/* v6_118 · مراجعة «البطاقات»: «تراجع» لا يقول «تم» وشيء لم يعد، وما لا نراه لا يُقال إنه غير موجود، ومرآة الخادم في الوضع المحلي */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* الرسائل بلا متصفح: كل رسالة بنصها وزر «تراجع» */
const toasts = [];
const el = () => {
  const on = {}, kid = {};
  const e = { children: [], style: {}, dataset: {}, isConnected: true, classList: { add() {}, remove() {} }, setAttribute() {}, append() {}, remove() {}, focus() {},
    addEventListener: (k, f) => { on[k] = f; }, querySelectorAll: () => [], querySelector: (s) => (kid[s] ||= el()), appendChild(t) { toasts.push(t); }, click: () => on.click?.() };
  return e;
};
globalThis.document = { querySelector: () => null, getElementById: () => null, createElement: el, body: { appendChild() {}, contains: () => false }, addEventListener() {} };
globalThis.location ??= { origin: 'https://x.test', hash: '' };
const said = () => toasts.map(t => t.textContent || t.querySelector('.tu-msg').textContent).filter(Boolean);
const undoBtn = () => toasts.filter(t => /toast-undo/.test(t.className)).at(-1).querySelector('.tu-btn');
const press = async (b = undoBtn()) => { const n = said().length; await b.click(); return said().slice(n).join(' | '); };

const { peopleDiff, personJobs, sendLink, setPeople, chooseCouncil, endBlocker, newFlow, flowKept, undoFlow, stopLink, addReqs, replyTo } = await import('../js/cards-actions.js');
const { membersPanel, cardView, officeModel, reqCouncil, reportedOpen, updaterOf } = await import('../js/cards-model.js');
const { runCard, reqLock } = await import('../js/cards-local.js');
const { cardTies, TIES_UNKNOWN } = await import('../js/resources-actions.js');
const { OutboxAdapter } = await import('../js/data/outbox-adapter.js');
const { offerStop, linkBarHtml, links, loadLinks } = await import('../js/components/card-links.js');

const today = '2027-01-11', AT = '2027-01-09T09:00:00.000Z';
const base = () => ({ features: { cards: true, councilSeats: true }, trash: [], concepts: [], products: [], initiatives: [], brands: [], tasks: [],
  councils: [{ id: 'c', name_ar: 'مجلس أ', seat_count: 3, status: 'active', is_active: true }, { id: 'd', name_ar: 'مجلس ب', seat_count: 3, status: 'active', is_active: true }], portfolios: [{ id: 'pf', council_id: 'c' }],
  individuals: ['p1', 'p2', 'p3', 'p4'].map((id, i) => ({ id, name_ar: ['سالم المثال', 'هند النموذج', 'ماجد التجربة', 'نورة الاختبار'][i] })), council_seats: [], resource_orgs: [], formation_members: [],
  projects: ['w', 'x'].map(id => ({ id, name: 'عمل ' + id, card_type: 'project', portfolio_id: 'pf', portfolio_override_id: 'pf', council_id: 'c', is_active: true })),
  project_phases: [{ id: 'g1', item_id: 'w', name_ar: 'تجهيز', start_date: '2027-01-01', end_date: '2027-01-31', status: 'not_started', reported_on: '2027-01-09', sort_order: 1 }],
  card_people: [{ id: 'c1', item_id: 'w', individual_id: 'p1', role: 'main' }, { id: 'c2', item_id: 'w', individual_id: 'p2', role: 'contributor' }],
  card_reqs: [{ id: 'rm', item_id: 'w', kind: 'members', title: 'الأعضاء', phase_id: 'g1', council_id: 'c', needed: null }], card_links: [],
  card_entries: [{ id: 'e1', req_id: 'rm', item_id: 'w', state: 'proposed', name: 'اسم جديد', title: null, stage: 'named', created_at: AT }],
  card_updates: [{ id: 'u', item_id: 'w', person_id: 'p1', channel: 'link', at: AT, done: 'x', recs: [], gate_id: 'g1', gate_name: 'تجهيز', gate_on: '2027-01-08', gate_state: 'pending' }] });
const OWNER = { me: 'u1', owner: true, write: () => true, see: () => true };
const card = (s, id = 'w') => ({ id, item: s.projects.find(p => p.id === id), name: 'عمل ' + id });
const live = (s, id = 'w') => s.card_people.filter(r => !r.deleted_at && r.item_id === id).map(r => `${r.individual_id}:${r.role}`).sort().join(' ');
function shop(s, { owner = true, linksState = null } = {}) {
  let fail = null;
  const st = { full: s, auth: { isOwner: owner, canWriteCouncil: () => true, canWrite: true, councilRole: () => 'editor' }, fail: (f) => { fail = f; }, markLocalWrite() {}, assertOnline() {}, reload: async () => {}, enterCouncil() {},
    actUpdate: async (t, id, p) => { fail?.('update', t, id, p); Object.assign(s[t].find(r => r.id === id), p); }, actCreate: async (t, r) => { fail?.('create', t, r); s[t].push(r); return r; },
    adapter: { cardCall: async (fn, a) => { fail?.(fn, a); return fn === 'links_state' && linksState ? linksState() : runCard(s, fn, a, OWNER).result; } } };
  return st;
}

test('«تراجع» عمّن يحدّث: إن فشلت خطوة أكملتها الضغطة الثانية، ولا يقال «تم» وشيء لم يعد', async () => {
  const s = base(), st = shop(s);
  assert.equal(await setPeople(st, [{ card: card(s), want: new Map([['p4', 'main'], ['p2', 'contributor']]) }], 'تبديل'), true); assert.equal(live(s), 'p2:contributor p4:main');
  const b = undoBtn(); st.fail((op, t, id, p) => { if (id === 'c1' && p.deleted_at === null) throw new Error('رُفض الآن'); });
  assert.match(await press(b), /تعذّر التراجع/); assert.equal(live(s), 'p2:contributor'); assert.match(await press(b), /تعذّر التراجع/, 'والثانية لا تكذب');
  st.fail(null); assert.match(await press(b), /تم التراجع/); assert.equal(live(s), 'p1:main p2:contributor');
});
test('«تراجع» لا يمحو تغيير زميل بعد الفعل، والفشل الذي بقي نصفه يُقال', async () => {
  const s = base(), st = shop(s);
  await setPeople(st, [{ card: card(s), want: new Map([['p1', 'main'], ['p2', 'contributor'], ['p4', 'contributor']]) }], 'إضافة'); s.card_people.push({ id: 'zz', item_id: 'w', individual_id: 'p3', role: 'contributor' });
  assert.match(await press(), /تغيّر من يحدّث البطاقة بعد فعلك/); assert.equal(live(s), 'p1:main p2:contributor p3:contributor p4:contributor');
  const s2 = base(), st2 = shop(s2); let n = 0; st2.fail((op) => { if (['update', 'create'].includes(op) && ++n > 1) throw new Error('انقطع'); });
  const at = said().length; assert.equal(await setPeople(st2, [{ card: card(s2), want: new Map([['p4', 'main']]) }], 'تبديل'), false); assert.match(said().slice(at).join(), /حُفظ جزء من التغيير/);
});
test('نافذة «من يحدّثها» تطبّق ما غيّرته أنت فوق ما في البطاقة الآن', () => {
  const s = base(), was = { main: 'p1', helpers: ['p2'] }, got = (now) => { const w = peopleDiff(s, 'w', was, now); return w && [...w].map(([k, r]) => `${k}:${r}`).sort().join(' '); };
  s.card_people.push({ id: 'c3', item_id: 'w', individual_id: 'p3', role: 'contributor' });   /* أضافه زميل وهي مفتوحة */
  assert.equal(got({ main: 'p1', helpers: ['p2', 'p4'] }), 'p1:main p2:contributor p3:contributor p4:contributor');
  assert.equal(got({ main: 'p1', helpers: [] }), 'p1:main p3:contributor'); assert.equal(got({ main: 'p2', helpers: ['p2'] }), 'p2:main p3:contributor');
  assert.equal(got({ main: 'p2', helpers: ['p2', 'p1'] }), 'p1:contributor p2:main p3:contributor');
  s.card_people[0].role = 'contributor'; s.card_people[2].role = 'main';   /* وغيّر الزميل الأساس */
  assert.equal(got({ main: 'p2', helpers: ['p2'] }), null, 'غيّر الاثنان الأساس'); assert.match(got({ main: 'p1', helpers: ['p2', 'p4'] }), /p3:main/, 'ومن لم يلمسه لا يعيده');
});
test('«بطاقات {الاسم}»: إضافة ورفع واستبدال مع إبقاء القديم، في حفظ واحد و«تراجع» واحد', async () => {
  const s = base(); s.projects.push({ ...s.projects[1], id: 'y', name: 'عمل y' }); s.card_people.push({ id: 'c3', item_id: 'y', individual_id: 'p4', role: 'main' });
  const st = shop(s), W = (main, ...helpers) => ({ main, helpers }), before = ['w', 'x', 'y'].map(id => live(s, id));
  /* p4: يُضاف إلى x، ويُرفع من y، ويحل محل p1 في w ويبقى p1 مساعداً */
  const { jobs, moved } = personJobs(s, 'p4', [{ card: card(s, 'w'), was: W('p1', 'p2'), role: 'main', keep: true }, { card: card(s, 'x'), was: W(''), role: 'main' }, { card: card(s, 'y'), was: W('p4'), role: null }]);
  assert.deepEqual([jobs.length, moved.length], [3, 0]); const n = toasts.length; assert.equal(await setPeople(st, jobs, 'بطاقات نورة'), true); assert.equal(toasts.length - n, 1, 'رسالة واحدة');
  assert.deepEqual(['w', 'x', 'y'].map(id => live(s, id)), ['p1:contributor p2:contributor p4:main', 'p4:main', '']);
  assert.match(await press(), /تم التراجع/); assert.deepEqual(['w', 'x', 'y'].map(id => live(s, id)), before);
  const out = personJobs(s, 'p4', [{ card: card(s), was: W('p1', 'p2'), role: 'main', keep: false }]).jobs[0].want; assert.deepEqual([...out].sort(), [['p2', 'contributor'], ['p4', 'main']], '«ترتفع من رابطه»');
  assert.deepEqual([...personJobs(s, 'p2', [{ card: card(s), was: W('p1', 'p2'), role: null }]).jobs[0].want], [['p1', 'main']]);
  assert.equal(personJobs(s, 'p2', [{ card: card(s), was: W('p1', 'p2'), role: 'contributor' }]).jobs.length, 0, 'ما لم يتغيّر لا يُكتب');
});
test('«بطاقات {الاسم}»: محرران على بطاقة واحدة: من غيّر بعد فتح النافذة لا يُمحى اختياره، وما أضافه يبقى', () => {
  const s = base(), row = (role, more = {}) => ({ card: card(s), was: { main: 'p1', helpers: ['p2'] }, role, keep: true, ...more });
  s.card_people.push({ id: 'c3', item_id: 'w', individual_id: 'p3', role: 'contributor' });
  assert.deepEqual([...personJobs(s, 'p4', [row('contributor')]).jobs[0].want].sort(), [['p1', 'main'], ['p2', 'contributor'], ['p3', 'contributor'], ['p4', 'contributor']]);
  s.card_people[0].deleted_at = AT; s.card_people[2].role = 'main';   /* وضع الزميل p3 مكان p1 */
  const r = personJobs(s, 'p4', [row('main'), { card: card(s, 'x'), was: { main: '', helpers: [] }, role: 'main' }]); assert.deepEqual(r.moved.map(c => c.name), ['عمل w']);
  assert.equal(personJobs(s, 'p1', [row(null)]).moved.length, 1, 'ورفع من رفعه الزميل واستبدله: يُقال');
});
test('«رابط لشخص»: «تراجع» واحد يعيد البطاقات، ويوقف رابطه، ويزيل من أضافه إن لم يُستعمل', async () => {
  const s = base(), st = shop(s), spec = { name: 'زياد المضاف', picks: [{ card: card(s), role: 'main' }, { card: card(s, 'x'), role: 'main' }], until: '2027-03-31', today };
  const RealDate = Date; globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : ['2027-01-11T08:00:00Z'])); } static now() { return RealDate.parse('2027-01-11T08:00:00Z'); } };
  try {
    const at = said().length, r = await sendLink(st, spec); assert.equal(r.ok, true); const id = r.person.id;
    assert.match(said().slice(at).join(), /«تراجع» يوقف هذا الرابط، ويزيل زياد المضاف من الموارد/); assert.match(live(s), new RegExp(id + ':main'));
    assert.match(await press(), /تم التراجع/); assert.equal(live(s), 'p1:main p2:contributor'); assert.equal(live(s, 'x'), ''); assert.ok(s.card_links.every(l => l.stopped_at)); assert.ok(!s.individuals.some(p => p.id === id));
    /* استُعمل قبل التراجع: يبقى ويُقال */
    const k = await sendLink(st, { ...spec, name: 'ثابت المضاف' }); s.brands.push({ id: 'b', owner_individual_id: k.person.id }); assert.match(await press(), /بقي ثابت المضاف في الموارد/); assert.ok(s.individuals.some(p => p.id === k.person.id));
    /* فشل الرابط بعد الإضافة: يُقال ما بقي، والمحاولة الثانية بلا شخص ثانٍ، و«تراجع» يعيد الاثنتين */
    const flow = newFlow(); st.fail((fn) => { if (fn === 'link') throw new Error('انقطع'); }); const n = s.individuals.length, m = said().length;
    const f = await sendLink(st, { ...spec, name: 'راكان المضاف', flow }); assert.equal(f.ok, false); assert.match(f.error, /انقطع/); assert.equal(flowKept(flow), 'أُضيف راكان المضاف إلى الموارد، وحُفظت بطاقاته'); assert.equal(said().length, m, 'الفشل يُقال في النافذة، لا برسالة فوقها');
    st.fail(null); const g = await sendLink(st, { ...spec, person: f.person, name: '', picks: [], flow }); assert.equal(g.ok, true); assert.equal(s.individuals.length, n + 1);
    await press(); assert.equal(s.individuals.length, n); assert.equal(live(s), 'p1:main p2:contributor');
    /* كل خطوة تحمل صاحبها: رابط لغير من أُضيف يقف هو، ومن أُضيف هو من يُزال */
    const mix = newFlow(); st.fail((fn) => { if (fn === 'link') throw new Error('انقطع'); }); const a = await sendLink(st, { ...spec, name: 'مضاف بالخطأ', flow: mix }); st.fail(null);
    const c = s.individuals.length; assert.equal((await sendLink(st, { ...spec, person: s.individuals.find(p => p.id === 'p3'), picks: [{ card: card(s, 'x'), role: 'contributor' }], flow: mix })).ok, true);
    assert.match(said().at(-1), /ويزيل مضاف بالخطأ من الموارد/); assert.match(await press(), /تم التراجع/); assert.ok(s.individuals.some(p => p.id === 'p3')); assert.ok(!s.individuals.some(p => p.id === a.person.id)); assert.equal(s.individuals.length, c - 1); assert.ok(s.card_links.every(l => l.stopped_at));
    /* من أُزيل من الموارد لا يوضع على بطاقة */
    const d = await sendLink(st, { ...spec, person: a.person, name: '' }); assert.equal(d.ok, false); assert.match(d.error, /لم يعد في الموارد/); assert.equal(live(s), 'p1:main p2:contributor');
    assert.equal(await undoFlow(st, newFlow()), '', 'ولا شيء للتراجع: لا خطأ');
  } finally { globalThis.Date = RealDate; }
});
test('«تراجع» بعد رد ضائع: رابط من أُضيف يقف، والبيانات تُقرأ ولو فشل التراجع', async () => {
  const RealDate = Date; globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : ['2027-01-11T08:00:00Z'])); } static now() { return RealDate.parse('2027-01-11T08:00:00Z'); } };
  const lose = (st, fn, when = () => true) => { const was = st.adapter.cardCall; let n = 0; st.adapter.cardCall = async (f, a) => { const r = await was(f, a); if (f === fn && when(a) && !n++) throw new Error('انقطع'); return r; }; };
  try {
    for (const retry of [true, false]) {
      const s = base(), st = shop(s), flow = newFlow(), spec = { name: 'زياد المضاف', picks: [{ card: card(s, 'x'), role: 'main' }], until: '2027-03-31', today, flow }; lose(st, 'link');
      const f = await sendLink(st, spec); assert.equal(f.ok, false); assert.equal(s.card_links.length, 1);
      if (retry) { assert.equal((await sendLink(st, { ...spec, person: f.person, name: '', picks: [], until: null })).ok, true); assert.match(said().at(-1), /يوقف هذا الرابط، ويزيل زياد المضاف/); const say = await press(); assert.match(say, /تم التراجع/); assert.doesNotMatch(say, /بقي/); }
      else assert.equal(await undoFlow(st, flow), '');
      assert.ok(s.card_links.every(l => l.stopped_at)); assert.ok(!s.individuals.some(p => p.id === f.person.id));
    }
    const s = base(), st = shop(s), flow = newFlow(); st.fail((fn) => { if (fn === 'link') throw new Error('انقطع'); }); let reads = 0; st.reload = async () => { reads++; };
    await sendLink(st, { name: 'زياد المضاف', picks: [{ card: card(s, 'x'), role: 'main' }], until: '2027-03-31', today, flow }); st.fail((fn) => { if (fn === 'undo') throw new Error('انقطع'); }); reads = 0;
    await assert.rejects(undoFlow(st, flow), /انقطع/); assert.ok(reads, 'فشل التراجع: يُعاد القراءة'); assert.ok(flow.made); st.fail(null); lose(st, 'undo'); await undoFlow(st, flow); assert.equal(flow.made, null, 'تم وضاع رده: لا يُحسب باقياً'); assert.equal(s.individuals.length, 4);
  } finally { globalThis.Date = RealDate; }
});
test('من رُفع من آخر بطاقاته: غير المالك يُقال له ما يعرفه، والمالك يوقف الجميع', async () => {
  const s = base(); let read = 0; const st = shop(s, { owner: false, linksState: () => (read++ ? [] : [{ person_id: 'p2', state: 'live' }]) }), seen = [];
  await setPeople(st, [{ card: card(s), want: new Map([['p1', 'main']]) }], 'رفع', { onEmpty: (p) => seen.push(...p.map(x => x.id)) }); assert.deepEqual(seen, ['p2']);
  const at = said().length; offerStop(st, () => {})([s.individuals[1]]); assert.match(said().slice(at).join(), /لم تبق لـهند النموذج بطاقة عندك، ورابطه يعمل/); assert.ok(!/فارغاً/.test(said().slice(at).join()));
  const o = base(), sh = shop(o); o.card_links = ['p1', 'p2'].map(p => ({ id: 'l' + p, person_id: p, token: 't', until: '2099-01-01' })); assert.equal(await stopLink(sh, o.individuals.slice(0, 2)), true); assert.ok(o.card_links.every(l => l.stopped_at));
});
test('حال الرابط: لم يُقرأ، وتعذّر، وبلا رابط: ثلاثة أشياء', async () => {
  const p = { id: 'p1' }, bar = () => linkBarHtml(null, p, { act: true, today, retry: true });
  Object.assign(links, { rows: null, off: false }); assert.match(bar(), /جارٍ التحميل/); assert.doesNotMatch(bar(), /بلا رابط|link-new/);
  const st = { adapter: { cardCall: async () => { throw new Error('x'); } } }; assert.equal(await loadLinks(st), true, 'التعذّر يعيد الرسم'); assert.match(bar(), /تعذّر تحميل الروابط/); assert.match(bar(), /أعد المحاولة/); assert.doesNotMatch(bar(), /بلا رابط|link-new/);
  st.adapter.cardCall = async () => []; assert.equal(await loadLinks(st), true); assert.match(bar(), /بلا رابط/); assert.match(bar(), /أنشئ رابطاً/);
});
test('مجلس القائمة: مخفي ومؤرشف ومحذوف وغير محدَّد: لكل واحد قوله', async () => {
  const s = base(), req = s.card_reqs[0], full = { ...s, councils: s.councils.slice(1) };
  assert.equal(reqCouncil(full, req, false).hidden, true); assert.equal(reqCouncil(full, req, true).hidden, false, 'المالك يرى الكل فالغائب محذوف'); assert.equal(reqCouncil({ ...full, trash: [{ _tb: 'councils', id: 'c' }] }, req, false).hidden, false); assert.equal(reqCouncil(full, { council_id: null }, false).hidden, false);
  const v = cardView(full, s.projects[0], { owner: false }).reqs[0]; assert.deepEqual([v.hidden, v.known], [true, false]); assert.equal(officeModel(full, { today, owner: false }).cards[0].waits.length, 0);
  const st = shop(full, { owner: false }), n = said().length; assert.equal(await chooseCouncil(st, card(s), { row: req, title: 'الأعضاء' }, 'd', null), false); assert.equal(req.council_id, 'c'); assert.match(said().slice(n).join(), /خارج صلاحيتك/);
  s.councils[0].status = 'archived'; const p = membersPanel(s, cardView(s, s.projects[0]).reqs[0]); assert.deepEqual([p.archived, p.canConfirm], [true, false]);
  assert.equal(runCard(s, 'members', { p_req: 'rm', p_rows: [{ entry: 'e1', name: 'اسم جديد', title: null }] }, OWNER).result.code, 'no_council', 'والوضع المحلي كالخادم');
});
test('قفل مجلس القائمة محلياً: القائم المؤكد فيه يثبت، والمحذوف يُستبدل، والمخفي لا يُمس', () => {
  const s = base(), q = s.card_reqs[0], to = { council_id: 'd' }; reqLock(s, q, to, OWNER);
  Object.assign(s.card_entries[0], { state: 'confirmed', seat_id: 's1', individual_id: 'p3' }); s.council_seats.push({ id: 's1', council_id: 'c', seat_no: 1, individual_id: 'p3', status: 'proposed' });
  assert.throws(() => reqLock(s, q, to, OWNER), /أُكد أعضاء/); s.councils[0].deleted_at = AT; reqLock(s, q, to, OWNER); reqLock(s, { ...q, council_id: 'd' }, { council_id: 'c' }, OWNER);
  delete s.councils[0].deleted_at; s.council_seats[0].status = 'vacant'; reqLock(s, q, to, OWNER); Object.assign(s.council_seats[0], { status: 'proposed', individual_id: 'p4' }); reqLock(s, q, to, OWNER); s.council_seats[0].individual_id = 'p3';
  assert.throws(() => reqLock(s, q, to, { owner: false, see: () => false }), /خارج صلاحيتك/);
});
test('قبل الدمج والحذف: الخادم يجيب، وتعذّر السؤال يوقف الفعل', async () => {
  const s = base(); s.card_links = [{ id: 'l', person_id: 'p1', token: 't', until: '2099-01-01' }]; const st = shop(s);
  assert.deepEqual(await cardTies(st, 'p1'), ['يحدّث بطاقات', 'رابط يعمل']); assert.deepEqual(await cardTies(st, 'p4'), []);
  st.full = { ...s, card_people: [] }; assert.equal((await cardTies(st, 'p1')).length, 2, 'ولو لم أر بطاقته');
  st.fail(() => { throw new Error('x'); }); await assert.rejects(cardTies(st, 'p1'), { message: TIES_UNKNOWN });
  st.full = { features: { cards: false, cardsUnread: true } }; await assert.rejects(cardTies(st, 'p1'), { message: TIES_UNKNOWN }); st.full = { features: { cards: false } }; assert.deepEqual(await cardTies(st, 'p1'), []);
  assert.throws(() => runCard(base(), 'ties', { p_person: 'p1' }, { owner: false, write: () => false, see: () => true }), /صلاحية/);
});
test('من يحدّث البطاقة ومجلسها لا يدخلان الطابور: يُحفظان الآن أو يُرفضان', async () => {
  const net = () => { throw new TypeError('Failed to fetch'); }, a = new OutboxAdapter({ update: async () => net(), create: async () => net() }, undefined, { userId: 'u1' });
  await assert.rejects(a.update('card_people', 'c1', { role: 'main' }), /Failed to fetch/); await assert.rejects(a.create('card_reqs', { id: 'z' }), /يحتاج اتصالاً/); assert.equal(a.pendingCount, 0);
});
test('ما بانتظار تأكيدك لمن يكتب، وفي صفحة العمل بوابتها ومن يحدّثها', () => {
  const s = base(); assert.equal(officeModel(s, { today, canWrite: () => false }).side.pending.length, 0); assert.ok(officeModel(s, { today }).side.pending.length);
  assert.equal(reportedOpen(s.project_phases[0]), true); assert.equal(reportedOpen({ reported_on: AT, status: 'completed' }), false); assert.equal(updaterOf(s, s.projects[0]).id, 'p1'); s.features.cards = false; assert.equal(updaterOf(s, s.projects[0]), null);
});
test('لا «تراجع» يفرّغ قائمته قبل أن ينجح', () => {
  for (const f of ['js/cards-actions.js', 'js/cards-local.js', 'js/cards-model.js', 'js/components/card-links.js', 'js/components/person-cards.js', 'js/views/plan-cards.js', 'js/resources-actions.js']) assert.doesNotMatch(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), /splice\(0\)/, f);
});

const serve = (st, s) => { st.adapter.loadCards = async () => Object.fromEntries(['card_people', 'card_reqs', 'card_updates', 'card_entries', 'council_seats'].filter(t => s[t]).map(t => [t, [...s[t]]])); st._reapply ||= () => {}; st.emit ||= () => {}; return st; };   /* s هنا بيانات الخادم */
test('«انتهى العائق»: باسم المكتب، والإعادة بالمفتاح نفسه، ولا يغيّر من حدّث، ولا يغلق عائقاً أحدث', async () => {
  const s = base(), st = serve(shop(s), s); Object.assign(s.card_updates[0], { blocker: 'لا مالك', blocker_with: 'office', at: '2026-01-09T09:00:00.000Z' });
  const view = () => officeModel(s, { today }).cards.find(c => c.id === 'w'), c = view(), was = officeModel(s, { today }).blocks[0].updated; let n = 0;
  st.adapter.cardCall = ((run) => async (fn, a) => { const r = await run(fn, a); if (fn === 'office_send' && !n++) throw new Error('انقطع'); return r; })(st.adapter.cardCall);
  assert.equal(await endBlocker(st, c, null), false);
  const stale = { ...st, full: { ...s, card_updates: s.card_updates.filter(u => !u.no_blocker) } }; assert.equal(await endBlocker(stale, c, null), true, 'ضاع الرد، والصفحة لم تعرف: المفتاح نفسه');
  assert.equal(await endBlocker(st, c, null), true); assert.match(said().at(-1), /سُجّل «لا عائق»/, 'والصفحة عرفت: لا يُكتب مرتين');
  const mine = s.card_updates.filter(u => u.no_blocker); assert.equal(mine.length, 1); assert.deepEqual([mine[0].person_id, mine[0].channel], [null, 'office']);
  assert.equal(view().blocker, null); assert.equal(officeModel(s, { today }).blocks[0].updated, was);
  s.card_updates.push({ ...s.card_updates[0], id: 'u9', at: '2099-01-30T09:00:00.000Z', blocker: 'عائق أحدث' }); const said0 = said().length;
  await endBlocker(st, c, null); assert.match(said().slice(said0).join(), /تغيّر العائق/); assert.equal(s.card_updates.filter(u => u.no_blocker).length, 1);
});
test('«انتهى العائق» يقرأ من الخادم أولاً: عائق أحدث لم تره الصفحة لا يُغلق، وإن تعذّرت القراءة لا يُكتب شيء', async () => {
  const s = base(), st = serve(shop(s), s); Object.assign(s.card_updates[0], { blocker: 'لا مالك', blocker_with: 'office', at: '2026-01-09T09:00:00.000Z' });
  const view = () => officeModel(s, { today }).cards.find(c => c.id === 'w'), c = view(), closed = () => s.card_updates.filter(u => u.no_blocker).length, tell = async () => { const n = said().length; return [await endBlocker(st, c, null), said().slice(n).join()]; };
  const good = st.adapter.loadCards;
  for (const why of [new TypeError('Failed to fetch'), new Error('قراءة البطاقات ناقصة')]) { st.adapter.loadCards = async () => { throw why; }; const [ok, t] = await tell(); assert.equal(ok, false); assert.match(t, /تعذّر التحقق من آخر عائق/); assert.equal(closed(), 0); }
  st.adapter.loadCards = async () => { const got = await good(); got.card_updates.push({ ...s.card_updates[0], id: 'uB', at: '2026-01-10T09:00:00.000Z', blocker: 'عائق من الرابط' }); return got; };
  const [, t] = await tell(); assert.match(t, /تغيّر العائق/); assert.equal(closed(), 0); assert.equal(view().blocker.text, 'عائق من الرابط');
});
test('U8 «رد» يذهب إلى مكانه، وإضافة ضاع ردها لا تُكرر ولا تبتلع تعديلاً', async () => {
  const AT = new Date().toISOString(), s = { features: { cards: true, cardAnswers: true, unify: true, councilSeats: true }, councils: [], portfolios: [], brands: [], concepts: [], products: [], initiatives: [], orgs: [], council_seats: [], card_links: [], individuals: [], projects: [{ id: 'w', name: 'عمل', card_type: 'project', is_active: true }], project_phases: [], card_people: [], card_reqs: [], card_entries: [], card_updates: [] }, calls = [];
  const view = () => cardView(s, s.projects[0]), run = (_s, fn, a) => runCard(s, fn, a, { me: 'u1', owner: true, write: () => true, see: () => true }, { answers: true, head: true }).result; let lose = true;
  const store = { full: s, auth: { isOwner: true }, markLocalWrite() {}, assertOnline() {}, emit() {}, _reapply() {}, async reload() {}, adapter: { async cardCall(fn, a) { calls.push(fn); const r = run(s, fn, a); if (fn === 'req_add' && lose) { lose = false; throw new Error('انقطع الاتصال'); } return r; } } };
  const card = { ...view(), item: s.projects[0] }, row = { id: 'new-req-1', kind: 'docs', title: 'الوثائق' };
  s.card_asks = [{ id: 'a1', item_id: 'w', text: 'ط', at: AT, reply: null }]; s.card_updates.push({ id: 'u1', item_id: 'w', blocker: 'ع', at: AT });
  await replyTo(store, card, view().asks[0], 'تم'); await replyTo(store, card, view().updates[0], 'نتابع'); assert.deepEqual(calls.splice(0), ['ask_reply', 'review']);
  const u = await addReqs(store, card, [row]); assert.deepEqual(u, { kind: 'req_add', item: 'w', ids: ['new-req-1'] }, 'وصل الحفظ وضاع الرد'); assert.equal(s.card_reqs.filter(r => r.title === 'الوثائق').length, 1);
  const again = await addReqs(store, card, [{ ...row, title: 'الملفات' }]); assert.ok(again, 'تُغلق خانة الإضافة'); assert.deepEqual(s.card_reqs.filter(r => r.id === row.id).map(r => r.title), ['الوثائق']); assert.match(said().at(-1), /أُضيف «الوثائق» إلى .* من محاولتك السابقة/); await press(); assert.ok(s.card_reqs.find(r => r.id === row.id).deleted_at);
  s.card_reqs = []; assert.equal(await addReqs(store, card, [{ id: 'bad', kind: 'docs', title: 'وثائق' }]), null, 'المرفوض يبقى في خانته');
});
