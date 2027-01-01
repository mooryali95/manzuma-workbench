/* «حدّث نيابة عنه»: المسودة ما لمسه المكتب وحده، فوق آخر ما وصل. وما يُقال للمكتب في بطاقة بمجلسين، ولمن يقرأ، وبعد تأكيد أول يوم.
   ومعرفة v6_119 من عمودها، لا من وجود عمل في القاعدة */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardView, daysPanel, landDraft, lostText, officeModel, personCards, settleDraft, touchRow, wireDraft } from '../js/cards-model.js';
import { newDraft } from '../js/card-rules.js';
import { addDays, riyadhToday } from '../js/dates.js';
import { readCards } from '../js/cards-live.js';
import { Store } from '../js/store.js';
import { SupabaseAdapter } from '../js/data/supabase-adapter.js';
import { createClient } from '../js/vendor/supabase-js-2.117.2.js';

const AT = '2027-01-09T09:00:00.000Z', today = riyadhToday(), plus = (n) => addDays(today, n);
const R = (id, kind, extra = {}) => ({ id, item_id: 'w', kind, title: id, phase_id: null, sort_order: 1, created_at: AT, ...extra });
const E = (id, req_id, extra = {}) => ({ id, req_id, item_id: 'w', person_id: 'p1', state: 'recorded', created_at: AT, updated_at: AT, ...extra });
const base = (extra = {}) => ({ features: { cards: true, cardAnswers: true, councilSeats: true }, councils: [{ id: 'c', name_ar: 'مجلس أ', seat_count: 6, status: 'active', is_active: true }], portfolios: [], brands: [], concepts: [], products: [], initiatives: [],
  individuals: [{ id: 'p1', name_ar: 'سالم الأول' }], council_seats: [], projects: [{ id: 'w', name: 'عمل', card_type: 'project', council_id: 'c', is_active: true }], project_phases: [], card_people: [{ id: 'cp', item_id: 'w', individual_id: 'p1', role: 'main' }],
  card_reqs: [R('rm', 'members', { council_id: 'c' }), R('rp', 'place'), R('rc', 'decision'), R('rk', 'docs'), R('rd', 'dates')],
  card_entries: [E('m1', 'rm', { state: 'proposed', name: 'عضو أول', title: 'عضو', org: 'جهة أولى', stage: 'agreed' }), E('a1', 'rp', { time_text: '7 مساءً', value_text: 'القاعة الصغرى' }), E('c1', 'rc', { value_text: 'اعتمدنا النموذج' })], card_updates: [], card_links: [], ...extra });
const view = (s) => cardView(s, s.projects[0]), row = (s, id) => s.card_entries.find(e => e.id === id);
const sent = (s, d) => { const x = settleDraft(view(s), d, () => 'new'); return { ...x, wire: wireDraft(view(s), x.draft).entries }; };

test('ما لم يُلمس يتبع آخر ما وصل، وما لُمس يُسأل عنه مرة', () => {
  const s = base(), d = newDraft(); touchRow(view(s), d, 'rp', 'a1', { time: '8 مساءً' });
  assert.deepEqual(Object.keys(d.entries.a1).sort(), ['req', 'time', 'was']); assert.deepEqual(sent(s, d).newer, []);
  Object.assign(row(s, 'a1'), { time_text: '9 مساءً', value_text: 'قاعة فندق الواحة' }); const x = sent(s, d);
  assert.deepEqual(x.newer.map(n => [n.id, n.hard, n.now.text]), [['a1', true, 'قاعة فندق الواحة']]); assert.deepEqual(x.wire.a1, { id: 'a1', req: 'rp', time: '8 مساءً', text: 'قاعة فندق الواحة' });
});
test('العضو: غيّر المكتب الصفة، وأرسل صاحبها الجواب والجهة: كلاهما يبقى بلا توقف. ولو لمس الجواب نفسه يُسأل', () => {
  const s = base(), d = newDraft(); touchRow(view(s), d, 'rm', 'm1', { title: 'رئيس' }); Object.assign(row(s, 'm1'), { stage: 'declined', org: 'جهة ثانية' });
  const x = sent(s, d); assert.deepEqual(x.newer.map(n => n.hard), [false]); assert.deepEqual(x.wire.m1, { id: 'm1', req: 'rm', name: 'عضو أول', title: 'رئيس', org: 'جهة ثانية', stage: 'declined' });
  touchRow(view(s), d, 'rm', 'm1', { stage: 'approached' }); assert.equal(sent(s, d).newer[0].hard, true);
});
test('قسم فارغ امتلأ والنموذج مفتوح: يُكتب فوق الجواب الذي وصل لا بدلاً منه، ويُسأل عنه', () => {
  const s = base(); s.card_entries = s.card_entries.filter(e => e.id !== 'a1'); const d = newDraft(); touchRow(view(s), d, 'rp', 'mine', { time: '8 مساءً' });
  assert.deepEqual(sent(s, d).wire, { mine: { id: 'mine', req: 'rp', time: '8 مساءً' } });
  s.card_entries.push(E('his', 'rp', { time_text: '9 مساءً', value_text: 'قاعة فندق الواحة' })); const x = sent(s, d);
  assert.equal(x.newer[0].hard, true); assert.deepEqual(x.wire, { his: { id: 'his', req: 'rp', time: '8 مساءً', text: 'قاعة فندق الواحة' } });
  touchRow(view(s), d, 'rp', 'his', { text: 'القاعة' }); assert.equal(Object.keys(d.entries).length, 1, 'سطر واحد للمطلوب ذي الجواب الواحد');
});
test('حُذف السطر والمكتب يعدّله: يُسأل، وإن أصرّ كُتب كاملاً بمعرّف جديد', () => {
  const s = base(), d = newDraft(); touchRow(view(s), d, 'rm', 'm1', { title: 'رئيس' }); row(s, 'm1').state = 'withdrawn'; const x = sent(s, d);
  assert.deepEqual([x.newer[0].gone, x.newer[0].hard], [true, true]); assert.deepEqual(x.wire.new, { id: 'new', req: 'rm', name: 'عضو أول', title: 'رئيس', org: 'جهة أولى', stage: 'agreed' });
});
test('ما ساوى المحفوظ لا يُرسل، واختيار قرار ثم تركه لا يمحو الجواب القديم', () => {
  const s = base(), d = newDraft(), c = view(s); touchRow(c, d, 'rc', 'c1', { choice: 'accepted', on: '' }); touchRow(c, d, 'rc', 'c1', { choice: '', on: '' });
  touchRow(c, d, 'rp', 'a1', { time: '7 مساءًx' }); touchRow(c, d, 'rp', 'a1', { time: '7 مساءً' }); assert.deepEqual(sent(s, d).draft.entries, {});
  touchRow(c, d, 'rp', 'a1', { time: '', text: '' }); assert.deepEqual(sent(s, d).wire, { a1: { id: 'a1', req: 'rp', remove: true } }, 'مسح كل الحقول حذف');
  touchRow(c, d, 'rc', 'c1', { text: 'ملاحظة' }); assert.equal(sent(s, d).check.entries.c1.choice, '', 'ملاحظة بلا قرار: يُطلب القرار');
});
test('بطاقة بمجلسين: كل سطر باسم مطلوبه، هنا وفي ملف الفرد', () => {
  const s = base(); s.card_reqs.push(R('أعضاء مجلس الأمناء', 'members', { council_id: 'c' })); s.card_entries.push(E('m2', 'أعضاء مجلس الأمناء', { state: 'proposed', name: 'عضو ثان', stage: 'agreed' }));
  const p = officeModel(s, { today }).side.pending; assert.deepEqual(p.slice(0, 1).concat(p.at(-1)).map(x => x.text), ['اسم واحد في «rm» · عمل', 'اسم واحد في «أعضاء مجلس الأمناء» · عمل']); assert.equal(p.at(-1).req.id, 'أعضاء مجلس الأمناء');
  assert.ok(personCards(s, 'p1', { today }).cards[0].waiting.includes('اسم واحد في «أعضاء مجلس الأمناء»'));
});
test('من يقرأ وحده لا يُقال له يوم مقترح قد تغيّر', () => {
  const s = base(); Object.assign(s.card_reqs.at(-1), { offer_on: plus(9) }); const q = cardView(s, s.projects[0], { canWrite: false }); assert.equal(q.reqs.find(r => r.id === 'rd').offer, null);
  s.card_reqs.at(-1).offer_on = plus(-2); const old = cardView(s, s.projects[0], { canWrite: false }); assert.equal(daysPanel(view(s), view(s).reqs.find(r => r.id === 'rd'), today).offerPast, plus(-2)); assert.equal(daysPanel(old, old.reqs.find(r => r.id === 'rd'), today).offerPast, null);
});
test('بوابة لها موعدان: بعد تأكيد الأول لا يُقال عن يوم الثاني إنه خارج شهر الخطة', () => {
  const s = base({ project_phases: [{ id: 'g', item_id: 'w', name_ar: 'ب', start_date: '2028-02-10', end_date: '2028-02-10', status: 'not_started', sort_order: 1 }] });
  Object.assign(s.card_reqs.at(-1), { phase_id: 'g' }); s.card_reqs.push(R('rd2', 'dates', { phase_id: 'g' })); s.card_entries.push(E('d2', 'rd2', { state: 'proposed', value_on: '2028-03-10' }));
  const at = () => { const c = view(s); return daysPanel(c, c.reqs.find(r => r.id === 'rd2'), today); }; assert.equal(at().options[0].where, 'outside');
  s.card_entries.push(E('d1', 'rd', { state: 'confirmed', value_on: '2028-02-10' })); assert.deepEqual([at().options[0].where, at().lastDay], ['unknown', true]);
});

test('جواب أُعيد وكُتب كما كان: يُرسل، فلا يبقى معاداً', () => {
  const s = base(), d = newDraft(); Object.assign(row(s, 'a1'), { state: 'returned', reason: 'تأكد من القاعة' }); touchRow(view(s), d, 'rp', 'a1', { text: 'القاعة' }); touchRow(view(s), d, 'rp', 'a1', { text: 'القاعة الصغرى' });
  assert.deepEqual(sent(s, d).wire, { a1: { id: 'a1', req: 'rp', time: '7 مساءً', text: 'القاعة الصغرى' } });
});
test('ضاع الرد ثم كُتب حقل آخر: ما حُفظ ليس جواباً أحدث ولا يُرسل ثانية، وما كُتب بعده وحده يُقارن', () => {
  const s = base(), d = { ...newDraft('خطة'), done: 'خبر', block: 'no' }; touchRow(view(s), d, 'rp', 'a1', { time: '8 مساءً' }); touchRow(view(s), d, 'rk', 'k1', { text: 'مكتب' });
  const tried = structuredClone(d), body = { id: 'w', entries: Object.values(sent(s, d).wire) }; row(s, 'a1').time_text = '8 مساءً'; s.card_entries.push(E('k1', 'rk', { value_text: 'مكتب' }));
  assert.deepEqual(sent(s, landDraft(view(s), d, tried, body)).draft, { ...newDraft(''), entries: {} }, 'لم يُكتب بعدها شيء');
  touchRow(view(s), d, 'rp', 'a1', { text: 'قاعة أخرى' }); d.next = 'نجتمع'; let x = sent(s, landDraft(view(s), d, tried, body));
  assert.deepEqual([x.newer, x.wire, x.draft.done, x.draft.block, x.draft.next], [[], { a1: { id: 'a1', req: 'rp', time: '8 مساءً', text: 'قاعة أخرى' } }, '', null, 'نجتمع']);
  row(s, 'a1').value_text = 'قاعة صاحبها'; x = sent(s, landDraft(view(s), d, tried, body)); assert.deepEqual([x.newer.length, x.newer[0].hard], [1, true], 'وجواب غيره بعد ما حُفظ يُسأل عنه');
});
test('ضاع رد الحذف ثم كُتب السطر من جديد: بمعرّف جديد', () => {
  const s = base(), d = newDraft(); touchRow(view(s), d, 'rp', 'a1', { time: '', text: '' }); const tried = structuredClone(d), body = { id: 'w', entries: Object.values(sent(s, d).wire) }; row(s, 'a1').state = 'withdrawn';
  touchRow(view(s), d, 'rp', 'a1', { time: '9 مساءً' }); const x = sent(s, landDraft(view(s), d, tried, body, () => 'n2')); assert.deepEqual([x.newer, x.wire], [[], { n2: { id: 'n2', req: 'rp', time: '9 مساءً' } }]);
});
test('مطلوب حُذف والنموذج مفتوح: لا يُرسل ولا يحبس غيره، ونصه يُقال', () => {
  const s = base(), d = newDraft(); touchRow(view(s), d, 'rp', 'a1', { time: '8 مساءً' }); touchRow(view(s), d, 'rk', 'k1', { text: 'مكتب' }); s.card_reqs = s.card_reqs.filter(r => r.id !== 'rp');
  const x = sent(s, d); assert.deepEqual([Object.keys(x.wire), Object.keys(x.check.entries), x.lost.length], [['k1'], ['k1'], 1]); assert.equal(lostText({ kind: 'place' }, x.lost[0]), '8 مساءً · القاعة الصغرى');
  assert.equal(lostText({ kind: 'place' }, { req: 'rp', was: { time: '8' }, time: '8' }), ''); assert.equal(lostText({ kind: 'list' }, { req: 'rl', closed: true }), 'اكتملت القائمة');
});

const server = (fail) => createClient('https://x.test', 'k', { auth: { persistSession: false }, global: { fetch: async (url) => { const u = new URL(url), code = /\/wb_items$/.test(u.pathname) && u.searchParams.get('select') === 'card_return_on' ? fail : null;
  if (code === 'net') throw new TypeError('Failed to fetch');
  return new Response(JSON.stringify(code ? { code, message: code } : []), { status: code ? 400 : 200 }); } } });
const flags = async (fail) => { const a = new SupabaseAdapter(); a.client = server(fail); const w = console.warn; console.warn = () => {}; try { const f = (await a.loadAll()).features; return [f.cards, f.cardAnswers, f.cardAnswersUnread]; } finally { console.warn = w; } };
test('v6_119 يُعرف من عموده ولو خلت القاعدة من الأعمال، وخطأ الشبكة لا يعني أنه لم يُطبَّق', async () => {
  assert.deepEqual(await flags(null), [true, true, false]); assert.deepEqual(await flags('42703'), [true, false, false]); assert.deepEqual((await flags('net')).slice(1), [false, true]); assert.deepEqual((await flags('57014')).slice(1), [false, true]);
});
test('والاستعادة تُرفض ما دام ذلك غير معروف', async () => {
  let wrote = 0; const st = Object.create(Store.prototype); Object.defineProperties(st, { adapter: { value: { importSnapshot: async () => { wrote++; return {}; } } }, assertWrite: { value: () => {} }, markLocalWrite: { value: () => {} }, reload: { value: async () => {} }, auth: { value: null }, full: { value: { features: { cards: true, cardAnswersUnread: true } } } });
  const file = { meta: { app: 'manzuma-workbench' }, data: {} }; await assert.rejects(st.importSnapshot(file), /تعذّر التحقق من ملفات البطاقات/); assert.equal(wrote, 0);
  st.full.features.cardAnswersUnread = false; await st.importSnapshot(file); assert.equal(wrote, 1);
});
test('طُبّق v6_119 والصفحة مفتوحة: تحميل كامل مرة، لا دمج بأعمدة لا تعرفها', async () => {
  const s = base(); s.features.cardAnswers = false; let loads = 0, to = false; const got = { card_reqs: [{ ...s.card_reqs[0], offer_on: null }], card_entries: s.card_entries, card_people: s.card_people, card_updates: [] };
  const store = { full: s, auth: null, adapter: { loadCards: async () => got }, emit() {}, _reapply() {}, reload: async () => { loads++; store.full = { ...base(), features: { ...s.features, cardAnswers: to, cardAnswersUnread: loads === 1 } }; } };
  await readCards(store); await readCards(store); assert.equal(loads, 2, 'لم يُعرف بعد: يُعاد'); await readCards(store); assert.equal(loads, 2, 'عُرف: لا يتكرر');
});
