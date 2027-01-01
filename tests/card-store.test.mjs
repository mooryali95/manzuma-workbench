/* v6.119: مسودة صاحب البطاقة (js/card-store.js): لا يضيع نص ولا يُرسل مرتين. الخادم مصغّر في fixtures/card-world.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../js/card-store.js';
import { cardBody, newDraft } from '../js/card-rules.js';
import { cardServer } from './fixtures/card-world.mjs';

const T = '2027-01-05', G = (id, x = {}) => ({ id, name: 'بوابة ' + id, start: '2027-02-01', end: '2027-02-28', status: 'not_started', reported_on: null, ...x });
const req = (id, kind, x = {}) => ({ id, kind, title: 'مطلوب ' + id, gate: 'g1', entries: [], ...x });
const CARDS = () => [
  { id: 'k1', name: 'براند أ', type: 'brand', gates: [G('g1'), G('g2')], updates: [], reqs: [req('d', 'dates', { offer: '2027-02-04' }), req('p', 'place'), req('m', 'members', { needed: 3 }), req('o', 'docs'), req('x', 'decision'), req('l', 'list')] },
  { id: 'k2', name: 'براند ب', type: 'brand', gates: [G('h1')], updates: [], reqs: [req('t', 'text'), req('c', 'tick'), req('y', 'date')] }];
/* جهاز فيه سجلات، وعليه نوافذ */
function device(server, { ids = { n: 0 }, clock = { t: Date.parse('2027-01-05T08:00:00Z') } } = {}) {
  const disk = new Map(), D = { disk, clock, full: false };
  D.open = (link = 'a') => {
    const key = 'mw.card2.' + link, s = createStore({
      read: () => disk.get(key) ?? null, write: (v) => { if (D.full) return false; disk.set(key, v); D.writes = (D.writes || 0) + 1; return true; }, now: () => clock.t, uuid: () => `id-${++ids.n}`,
      old: () => disk.get('mw.card.' + link) ?? null, others: () => [...disk].filter(([k]) => k.startsWith('mw.card2.') && k !== key).map(([k, raw]) => ({ key: k, raw })), erase: (k) => disk.delete(k || 'mw.card.' + link) });
    return s;
  };
  D.fresh = (link) => { const s = D.open(link); s.adopt(server.page()); return s; };
  return D;
}
const R = (s, id) => s.page().cards.flatMap(c => c.reqs).find(r => r.id === id);
const world = ({ clock, ...o } = {}) => cardServer({ today: T, cards: CARDS(), clock: () => clock?.t ?? Date.parse('2027-01-05T08:00:00Z'), ...o });
const ok = (srv, s, ids, o) => { const b = s.begin(ids, o); assert.ok(b); const r = srv.send(b.body); assert.equal(r.ok, true, r.error); s.landed(b.key, r); return b; };
const sent = (srv, card = 'k1') => srv.S.updates[card];

test('يُكتب فيبقى بعد إعادة الفتح، وما مُسح لا يعود، وفتح الصفحة لا يكتب شيئاً', () => {
  const srv = world(), D = device(srv); let s = D.fresh(); assert.equal(D.disk.size, 0, 'الفتح لا يكتب');
  s.put('k1', R(s, 'p'), '', { time: '7:00 مساءً' }); s.put('k1', R(s, 'p'), '', { text: 'القاعة' }); s.note('k1', 'done', 'أُرسلت الدعوة');
  const n = D.writes; s.put('k1', R(s, 'p'), '', { text: 'القاعة' }); s.note('k1', 'done', 'أُرسلت الدعوة'); assert.equal(D.writes, n, 'لا يُكتب المتطابق');
  s = D.fresh(); assert.deepEqual(Object.values(s.rows('k1')).map(r => [r.req, r.time, r.text]), [['p', '7:00 مساءً', 'القاعة']]); assert.equal(s.upd('k1').done, 'أُرسلت الدعوة'); assert.deepEqual(s.unsent(), ['k1']);
  s.put('k1', R(s, 'p'), '', { time: '' }); s.put('k1', R(s, 'p'), '', { text: ' ' }); s.note('k1', 'done', ''); s = D.fresh(); assert.deepEqual(s.unsent(), []); assert.deepEqual(s.lost(), []); assert.equal(s.begin(['k1']), null);
});

test('نافذتان: كلٌّ تكتب، ولا تمحو إحداهما الأخرى، وما أرسلته واحدة لا تعرضه الثانية', () => {
  const srv = world(), D = device(srv), a = D.fresh(), b = D.fresh();
  b.put('k1', R(b, 'p'), '', { text: 'مكان من الثانية' }); a.note('k1', 'done', 'من الأولى'); a.note('k2', 'next', 'ن');
  const c = D.fresh(); assert.equal(Object.values(c.rows('k1'))[0].text, 'مكان من الثانية'); assert.equal(c.upd('k1').done, 'من الأولى');
  ok(srv, b, ['k1']); a.merge(D.disk.get('mw.card2.a')); assert.deepEqual(a.unsent(), ['k2']); a.put('k2', R(a, 't'), '', { text: 'لاحق' }); assert.deepEqual(D.fresh().unsent(), ['k2'], 'حفظ الأولى لا يعيد ما أُرسل');
});

test('الطلب الأول معلّق وأرسلت النافذة الثانية: لا خطأ، والأولى تقرأ الصفحة', () => {
  const srv = world(), D = device(srv), a = D.fresh(); a.note('k1', 'done', 'مرة واحدة'); const one = a.begin(['k1']);
  const b = D.fresh(); assert.equal(b.trying().sure, false, 'طلب في الطريق لا يُحكم عليه'); const two = b.begin(['k1']); assert.equal(two.key, one.key, 'القديم بمفتاحه'); b.landed(two.key, srv.send(two.body));
  assert.equal(a.failed(one.key, 'net'), false); a.adopt(srv.page()); assert.equal(a.trying(), null); assert.deepEqual(a.unsent(), []); assert.equal(sent(srv).length, 1);
});

for (const old of [false, true]) test(`رد ضائع ثم كتابة: الفرق وحده يُرسل${old ? ' (قاعدة v6_118)' : ''}`, () => {
  const srv = world({ old }), D = device(srv); let s = D.fresh();
  s.note('k1', 'done', 'الأول'); s.put('k1', R(s, 'm'), 'm1', { name: 'عضو أول' }); s.put('k1', R(s, 'm'), 'm2', { name: 'عضو ثان' });
  const b = s.begin(['k1']); srv.send(b.body); assert.equal(s.failed(b.key, 'net'), true);
  s.note('k1', 'next', 'كُتب بعده'); s = D.fresh(); assert.equal(s.trying(), null, 'عُرف أنه وصل'); assert.equal(s.upd('k1').done, ''); assert.equal(s.upd('k1').next, 'كُتب بعده'); assert.deepEqual(s.rows('k1'), {});
  const c = ok(srv, s, ['k1']); assert.deepEqual(c.body.cards, [{ id: 'k1', next: 'كُتب بعده' }]); assert.notEqual(c.key, b.key); assert.equal(srv.texts().split('الأول').length, 2, 'النص مرة واحدة');
});

for (const old of [false, true]) test(`رد ضائع وسطر تركه الخادم وكتابة جديدة: تحديث واحد، والمتروك باسمه${old ? ' (قاعدة v6_118)' : ''}`, () => {
  const srv = world({ old }), D = device(srv), s = D.fresh(); s.put('k1', R(s, 'm'), 'm1', { name: 'عضو أول' }); s.put('k1', R(s, 'p'), '', { text: 'القاعة' }); ok(srv, s, ['k1']);
  s.put('k1', R(s, 'm'), 'm1', { name: 'عضو مصحّح' }); s.note('k1', 'done', 'خبر'); srv.entries('m')[0].state = 'confirmed';
  const b = s.begin(['k1']), r = srv.send(b.body); assert.equal(r.skipped.length, 1); s.failed(b.key, 'net'); s.note('k1', 'next', 'جديد');
  s.adopt(srv.page()); assert.deepEqual(s.lost().map(x => [x.card, x.title, x.text, x.why]), [['k1', 'مطلوب m', 'عضو مصحّح', 'confirmed']]); assert.equal(s.upd('k1').done, ''); ok(srv, s, ['k1']); assert.deepEqual(sent(srv).filter(u => u.done).length, 1);
});

test('لم يصل: الجسم نفسه بمفتاحه نفسه، والمتغيّر بمفتاح جديد', () => {
  const srv = world(), D = device(srv); let s = D.fresh(); s.note('k1', 'done', 'خبر'); const a = s.begin(['k1']); s.failed(a.key, 'net'); s = D.fresh(); assert.equal(s.trying().sure, true);
  const b = s.begin(['k1']); assert.equal(b.key, a.key); s.failed(b.key, 'net'); s.note('k1', 'done', 'خبر أوضح'); s.adopt(srv.page()); const c = ok(srv, s, ['k1']); assert.notEqual(c.key, a.key); assert.deepEqual(sent(srv).map(u => u.done), ['خبر أوضح']);
});

test('«لا جديد»: يُعاد بمفتاح واحد، ولا يُرسل عن بطاقة فيها ما لم يُرسل', () => {
  const srv = world(), D = device(srv), s = D.fresh(); s.note('k2', 'done', 'خبر'); const a = s.begin(['k1', 'k2'], { nothing: true }); assert.deepEqual(a.body.cards, [{ id: 'k1' }, { id: 'k2', done: 'خبر' }]); s.failed(a.key, 'net'); s.adopt(srv.page());
  s.note('k2', 'done', ''); const b = s.begin(['k1'], { nothing: true }); assert.deepEqual(b.body.cards, [{ id: 'k1' }]); srv.send(b.body); s.failed(b.key, 'net'); s.adopt(srv.page()); assert.equal(s.trying(), null, 'mine_at تقدّم فوصل'); assert.equal(sent(srv).length, 1);
  const c = s.begin(['k1'], { nothing: true }); s.failed(c.key, 'net'); s.adopt(srv.page()); assert.equal(s.begin(['k1'], { nothing: true }).key, c.key); assert.equal(s.begin(['k1']).key, c.key, 'ما لم يُحسم أولاً');
});

test('ستة تحديثات أحدث ولا أثر لمفتاحنا: يُعاد القديم بمفتاحه ثم الفرق', () => {
  const srv = world(), D = device(srv), s = D.fresh(); s.note('k1', 'done', 'قديم'); const a = s.begin(['k1']); srv.send(a.body); s.failed(a.key, 'net'); for (let i = 0; i < 6; i++) srv.write('k1', 'غيره', { id: 'k1', done: 'خبر ' + i }, 'o' + i, 'office');
  s.note('k1', 'next', 'بعده'); s.adopt(srv.page()); assert.equal(s.trying().sure, false); const b = s.begin(['k1']); assert.equal(b.key, a.key); assert.deepEqual(b.body, a.body); s.landed(b.key, srv.send(b.body)); assert.equal(s.upd('k1').done, ''); ok(srv, s, ['k1']); assert.equal(sent(srv).filter(u => u.done === 'قديم').length, 1);
});

test('تراجع بعد رد ضائع: يُطلب حذفه إن وصل، ويُنسى إن لم يصل', () => {
  for (const reached of [true, false]) {
    const srv = world(), D = device(srv), s = D.fresh(); s.put('k2', R(s, 'c'), '', {}); const a = s.begin(['k2']); if (reached) srv.send(a.body); s.failed(a.key, 'net'); s.clear('k2', R(s, 'c'), '');
    assert.equal(Object.values(s.rows('k2'))[0].remove, true); s.adopt(srv.page()); assert.equal(s.unsent().length, reached ? 1 : 0); if (reached) { ok(srv, s, ['k2']); assert.equal(srv.live('c').length, 0); } assert.deepEqual(s.lost(), []);
  }
});

test('أكّد المكتب أثناء كتابته: التصحيح لا يختفي، وحالة العضو وجهته تبقيان للإرسال', () => {
  const srv = world(), D = device(srv), s = D.fresh(); for (const n of [1, 2]) s.put('k1', R(s, 'm'), 'm' + n, { name: 'عضو ' + n }); ok(srv, s, ['k1']);
  s.put('k1', R(s, 'm'), 'm1', { name: 'عضو مصحّح' }); s.put('k1', R(s, 'm'), 'm2', { stage: 'declined' }); for (const e of srv.entries('m')) e.state = 'confirmed';
  s.adopt(srv.page()); assert.deepEqual(s.lost().map(x => [x.text, x.why]), [['عضو مصحّح', 'confirmed']]); const b = ok(srv, s, ['k1']); assert.deepEqual(b.body.cards[0].entries, [{ id: 'm2', req: 'm', stage: 'declined', org: '' }], 'الاعتذار بعد التأكيد يصل'); assert.equal(srv.entries('m')[1].stage, 'declined');
  const [x] = s.lost(); s.forget(x.id); assert.deepEqual(D.fresh().lost(), []);
});

test('أُزيل المطلوب أو البطاقة أو اختير اليوم: النص يبقى باسمه وسببه، في إرسال واحد أو لعدة بطاقات', () => {
  const srv = world(), D = device(srv), s = D.fresh(); s.put('k1', R(s, 'd'), 'd1', { on: '2027-02-09', offer: '2027-02-04' }); s.put('k1', R(s, 'p'), '', { text: 'القاعة' }); s.put('k2', R(s, 't'), '', { text: 'رابط' }); s.note('k2', 'done', 'خبر ب'); s.note('k1', 'gate', { id: 'g1', on: T, evidence: 'محضر' });
  srv.cardOf('k1').reqs = srv.cardOf('k1').reqs.filter(r => r.id !== 'p'); srv.entries('d').push({ id: 'z', by: 'غيره', state: 'confirmed', on: '2027-02-04' }); srv.cardOf('k1').gates[0].status = 'completed';
  const b = s.begin(['k1', 'k2']), r = srv.send(b.body); assert.equal(r.code, 'stale'); s.failed(b.key, r.code); assert.equal(s.trying().sure, true); srv.S.cards.pop(); s.adopt(srv.page());
  assert.deepEqual(s.lost().map(x => [x.title, x.why]).sort(), [['إغلاق البوابة', 'closed'], ['مطلوب d', 'chosen'], ['مطلوب p', 'gone'], ['مطلوب t', 'card'], ['تم', 'card']].sort()); assert.ok(s.lost().find(x => x.title === 'مطلوب d').text.includes('9 فبراير')); assert.equal(s.lost().find(x => x.why === 'card').name, 'براند ب'); assert.deepEqual(s.unsent(), []);
  const q = world(), E = device(q), z = E.fresh(); z.note('k1', 'done', 'خبر'); z.note('k1', 'gate', { id: 'g1', on: T, evidence: 'محضر مهم' }); q.cardOf('k1').gates[0].status = 'completed'; const c = z.begin(['k1']); z.landed(c.key, q.send(c.body)); assert.deepEqual(z.lost().map(x => x.why), ['closed'], 'بلاغ تركه الخادم'); assert.match(z.lost()[0].text, /محضر مهم/);
});

test('سجّله غيره أو سُحب سطره: ما كتبه بعدها سطر جديد، لا بمعرّف مسحوب', () => {
  const srv = world(), D = device(srv), s = D.fresh(); s.put('k1', R(s, 'p'), '', { text: 'القاعة' }); ok(srv, s, ['k1']); s.put('k1', R(s, 'p'), '', { text: 'القاعة الكبرى' }); srv.write('k1', 'غيره', { id: 'k1', entries: [{ id: 'other', req: 'p', text: 'مكان غيره' }] }, 'o', 'link');
  s.adopt(srv.page()); const b = ok(srv, s, ['k1']); assert.deepEqual(s.lost(), []); assert.deepEqual(srv.live('p').map(e => e.text), ['القاعة الكبرى']); assert.notEqual(b.body.cards[0].entries[0].id, 'other');
});

test('المسح والحقول: المحفوظ يُرسل كاملاً، وبعد الإرسال لا يبقى شيء', () => {
  const srv = world(), D = device(srv), s = D.fresh(); s.put('k1', R(s, 'p'), '', { time: '7', text: 'القاعة' }); s.put('k1', R(s, 'o'), '', { text: 'المكتب', on: '2027-02-01' }); s.put('k1', R(s, 'm'), 'm1', { name: 'عضو أول', org: 'جهة' }); ok(srv, s, ['k1']);
  s.put('k1', R(s, 'p'), '', { time: '' }); s.put('k1', R(s, 'o'), '', { on: '' }); s.put('k1', R(s, 'm'), 'm1', { org: '' }); ok(srv, s, ['k1']); assert.deepEqual(s.unsent(), []); assert.equal(srv.live('p')[0].time, undefined); assert.equal(srv.live('o')[0].on, undefined); assert.equal(srv.live('m')[0].org, undefined);
  s.put('k1', R(s, 'p'), '', { text: 'القاعة الأخرى' }); s.put('k1', R(s, 'p'), '', { text: 'القاعة' }); assert.deepEqual(s.unsent(), [], 'عاد إلى المحفوظ فلا شيء يُرسل'); s.put('k1', R(s, 'm'), 'm1', { name: '', org: '' }); ok(srv, s, ['k1']); assert.equal(srv.live('m').length, 0);
});

test('القرار: تغيير الاختيار يمسح يومه، والإصرار على اليوم السابق يُرسل باليوم المقترح الجديد', () => {
  const srv = world(), D = device(srv), s = D.fresh(); s.put('k1', R(s, 'x'), '', { choice: 'accepted' }); s.put('k1', R(s, 'x'), '', { on: '2027-01-02' }); s.put('k1', R(s, 'x'), '', { choice: 'declined' }); assert.equal(Object.values(s.rows('k1'))[0].on, '');
  s.clear('k1', R(s, 'x'), ''); s.put('k1', R(s, 'd'), 'd1', { on: '2027-02-04', offer: '2027-02-04' }); ok(srv, s, ['k1']); srv.reqOf('d').offer = '2027-02-11'; s.adopt(srv.page());
  s.put('k1', R(s, 'd'), 'd1', { on: '2027-02-04', offer: '2027-02-11' }); assert.deepEqual(s.unsent(), ['k1']); ok(srv, s, ['k1']); assert.deepEqual([srv.live('d')[0].on, srv.live('d')[0].offer], ['2027-02-04', '2027-02-11']);
  srv.write('k1', 'سالم التجريبي', { id: 'k1', entries: [{ id: 'c1', req: 'x', choice: 'accepted', on: '2027-01-02' }] }, 'zz'); srv.live('x')[0].state = 'returned'; s.adopt(srv.page()); s.put('k1', R(s, 'x'), '', { choice: 'accepted' }); assert.deepEqual(s.unsent(), ['k1'], 'أُعيد فأجاب بالجواب نفسه');
});

test('العائق: لا يُرسل الجواب نفسه ثانية، وما كُتب في حقل لا يحبس حقلاً وصل', () => {
  const srv = world(), D = device(srv), s = D.fresh(); s.note('k1', 'block', { block: 'yes', blocker: 'خطاب', from: 'الجهة' }); s.note('k1', 'done', 'الأول'); const b = s.begin(['k1']); s.note('k1', 'next', 'أثناء الإرسال'); s.landed(b.key, srv.send(b.body));
  assert.deepEqual(s.upd('k1'), { done: '', next: 'أثناء الإرسال', block: null, blocker: '', from: '', with: '', gate: null }); s.note('k1', 'block', { block: 'yes', blocker: 'خطاب', from: 'الجهة' }); assert.equal(s.upd('k1').block, null); assert.deepEqual(ok(srv, s, ['k1']).body.cards, [{ id: 'k1', next: 'أثناء الإرسال' }]);
});

test('الجهاز لا يحفظ: يبقى في الذاكرة ويُقال', () => { const srv = world(), D = device(srv); D.full = true; const s = D.fresh(); assert.equal(s.put('k1', R(s, 'p'), '', { text: 'القاعة' }).saved, false); assert.equal(s.saved(), false); s.note('k1', 'done', 'خبر'); assert.equal(Object.values(s.rows('k1'))[0].text, 'القاعة'); ok(srv, s, ['k1']); assert.deepEqual(s.unsent(), []); });

test('«عدّله» على جواب غيره (A5): ما مسحه يُمسح ولا يعود من سطر غيره، ويوم مضى لم يغيّره يمر (A6)', () => {
  const srv = world(), D = device(srv), put = (e) => srv.write('k1', 'غيره', { id: 'k1', entries: [e] }, 'o' + e.id, 'link'); put({ id: 'z1', req: 'p', time: '8', text: 'قاعة غيره' }); put({ id: 'z2', req: 'o', text: 'مكتب غيره', on: '2027-02-01' }); srv.entries('o')[0].on = '2027-01-02';
  let s = D.fresh(); s.put('k1', R(s, 'p'), '', { copy: true, time: '8', text: 'قاعة غيره' }); s.put('k1', R(s, 'p'), '', { time: '' }); s.put('k1', R(s, 'o'), '', { copy: true, text: 'مكتب غيره', on: '2027-01-02' }); s.put('k1', R(s, 'o'), '', { text: 'مكتبي' }); s = D.fresh();
  const b = ok(srv, s, ['k1']); assert.ok(b.body.cards[0].entries.every(e => !('copy' in e))); assert.deepEqual(srv.live('p').map(e => [e.time, e.text]), [[undefined, 'قاعة غيره']]); assert.deepEqual(srv.live('o').map(e => [e.on, e.text]), [['2027-01-02', 'مكتبي']]); assert.deepEqual(s.unsent(), []); assert.deepEqual(s.lost(), []);
});

test('كتب أثناء الإرسال فوق ما لم يُسجَّل: الأحدث يبقى للإرسال بسطر جديد، ولا يُحسب على الرد القديم', () => {
  const srv = world(), D = device(srv), s = D.fresh(); s.put('k1', R(s, 'p'), '', { text: 'القاعة الأولى' }); ok(srv, s, ['k1']);
  s.put('k1', R(s, 'p'), '', { text: 'القاعة الثانية' }); const b = s.begin(['k1']); s.put('k1', R(s, 'p'), '', { text: 'القاعة الثالثة' });
  srv.write('k1', 'غيره', { id: 'k1', entries: [{ id: 'z9', req: 'p', text: 'قاعة غيره' }] }, 'kz', 'link'); const r = srv.send(b.body); assert.equal(r.skipped.length, 1); s.landed(b.key, r);
  assert.deepEqual(s.lost(), []); assert.deepEqual(s.unsent(), ['k1']); ok(srv, s, ['k1']); assert.deepEqual(srv.live('p').map(e => e.text), ['القاعة الثالثة']);
});

/* ─── سجل الصفحة السابقة ─── */
const old118 = (x) => JSON.stringify({ drafts: {}, forms: {}, last: null, fail: null, ...x });
test('سجل v6.118: المسودات والنموذج المفتوح تنتقل مرة، ويُحذف السجل بعد الحفظ وحده', () => {
  const srv = world(), D = device(srv), rec = old118({ drafts: { k1: { ...newDraft('من الخطة'), done: 'خبر قديم', block: 'yes', blocker: 'لا مالك', with: 'office', entries: { a1: { req: 'm', name: 'عضو قديم', title: 'رئيس' }, a2: { req: 'd', on: '', text: '' }, a3: { req: 'زال', text: 'لم يعد مطلوباً' } } } }, forms: { l: { id: '', name: 'اسم لم يُضف', title: '', text: 'ملاحظة', stage: '' } } });
  D.disk.set('mw.card.a', rec); D.full = true; D.fresh(); assert.ok(D.disk.has('mw.card.a'), 'لم يُحفظ فلا يُحذف'); D.full = false; const s = D.fresh(); assert.ok(!D.disk.has('mw.card.a'));
  assert.equal(s.upd('k1').done, 'خبر قديم'); assert.equal(s.upd('k1').next, null, '«القادم» من الخطة ليس كلامه'); assert.deepEqual(s.upd('k1').with, 'office'); assert.deepEqual(Object.values(s.rows('k1')).map(r => r.name).sort(), ['اسم لم يُضف', 'عضو قديم']); assert.deepEqual(s.lost().map(x => [x.text, x.why]), [['لم يعد مطلوباً', 'gone']]);
});
test('سجل v6.118: «عدّل ما أرسلت» بلا تغيير يُهمل، وآخر محاولة تُسأل عنها الصفحة ولو بلا fail', () => {
  const d = { ...newDraft(), done: 'وصل من قبل' }, srv = world(), D = device(srv); D.disk.set('mw.card.a', old118({ drafts: { k1: { ...d, from: JSON.stringify(cardBody('k1', { ...d, from: '' })) } } })); assert.deepEqual(D.fresh().unsent(), []);
  for (const fail of [null, { ids: ['k1'], text: '' }]) for (const old of [false, true]) {
    const w = world({ old }), E = device(w), draft = { ...newDraft(), done: 'هل وصل؟', entries: { a1: { req: 'm', name: 'عضو مثال' } } }, body = { key: 'old-key', cards: [cardBody('k1', draft)] }; w.send(body); E.disk.set('mw.card.a', old118({ drafts: { k1: { ...draft, next: 'كُتب بعده' } }, last: { key: 'old-key', body, ids: ['k1'] }, fail }));
    const s = E.fresh(); assert.equal(s.trying(), null); assert.deepEqual(s.rows('k1'), {}); assert.equal(s.upd('k1').done, ''); assert.equal(s.upd('k1').next, 'كُتب بعده');
    const n = world({ old }), F = device(n); F.disk.set('mw.card.a', old118({ drafts: { k1: draft }, last: { key: 'old-key', body, ids: ['k1'] }, fail })); const z = F.fresh(); ok(n, z, ['k1']); assert.equal(sent(n).length, 1); assert.equal(n.live('m').length, 1, 'لم يصل فيُرسل مرة');
  }
});

test('الرابط المجدَّد: ما لم يُرسل في السابق يُعرض لصاحبه وحده، وينتقل بلا إرسال مكرر', () => {
  const srv = world(), D = device(srv), a = D.fresh('a'); a.note('k1', 'done', 'خبر السابق'); a.put('k1', R(a, 'p'), '', { text: 'القاعة' }); const b = a.begin(['k1']); srv.send(b.body); a.failed(b.key, 'net'); a.note('k1', 'next', 'لم يُرسل');
  const other = cardServer({ person: 'شخص آخر', today: T, cards: CARDS() }), z = D.open('c'); z.adopt(other.page()); assert.equal(z.left(), null, 'لا يُعرض لغيره');
  const n = D.fresh('b'); assert.match(n.left().text, /لم يُرسل/); assert.deepEqual(n.left().cards, ['براند أ']); assert.equal(n.take(), true); assert.equal(n.left(), null); assert.ok(!D.disk.has('mw.card2.a')); assert.deepEqual(ok(srv, n, ['k1']).body.cards, [{ id: 'k1', next: 'لم يُرسل' }]); assert.equal(sent(srv).filter(u => u.done).length, 1);
});

/* ─── سلسلة عشوائية ببذرة: كل نص لم يمسحه في السطور أو الملاحظات أو عند المكتب أو في lost؛ ولا نص في تحديثين؛ ولا مفتاح بجسمين ─── */
const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function run(seed, old, steps) {
  const rnd = rng(seed), pick = (a) => a[Math.floor(rnd() * a.length)], clock = { t: Date.parse('2027-01-05T08:00:00Z') }, srv = world({ old, clock }), D = device(srv, { clock });
  let link = 'L0', tabs = [D.fresh(link)], n = 0; const texts = new Map(), bodies = new Map(), trail = [], open = [];   /* texts: نص ← موضعه الذي كُتب فيه */
  const word = () => `نص${seed}ـ${++n}ـ`, at = (card, req, slot, f) => [card, req, slot, f].join('|');
  /* ما كُتب فوقه أو مسحه بنفسه لا يُطلب */
  const typed = (place, v) => { for (const [k, p] of texts) if (p === place) texts.delete(k); if (v) texts.set(v, place); }, wipe = (prefix) => { for (const [k, p] of texts) if (p.startsWith(prefix)) texts.delete(k); };
  const seen = (b) => { const j = JSON.stringify(b.body.cards); assert.ok(!bodies.has(b.key) || bodies.get(b.key) === j, `بذرة ${seed}: مفتاح بجسمين`); bodies.set(b.key, j); };
  for (let i = 0; i < steps; i++) {
    clock.t += Math.floor(rnd() * (rnd() < 0.8 ? 3000 : 20000));   /* المعلّق ينتهي قبل مهلة الصفحة، أو لا يصل */ const s = pick(tabs), p = s.page(), c = p.cards.length ? pick(p.cards) : null, k = rnd(); let what = '';
    if (!c || k < 0.06) { what = 'قراءة'; s.adopt(srv.page()); }
    else if (k < 0.36) {
      const r = c.reqs.length ? pick(c.reqs) : null; if (!r || ['tick', 'date'].includes(r.kind)) { if (r) { what = 'علامة'; s.put(c.id, r, '', r.kind === 'tick' ? {} : { on: '2027-01-02' }); } }
      else {
        const mine = r.entries.filter(e => e.mine !== false && ['proposed', 'recorded', 'returned', 'confirmed'].includes(e.state)).map(e => e.id), held = Object.values(s.rows(c.id)).filter(x => x.req === r.id && x.slot !== 'closed').map(x => x.slot), many = ['members', 'dates', 'list'].includes(r.kind);
        const slots = [...new Set([...mine, ...held])], slot = !many ? '' : slots.length && rnd() < 0.5 ? pick(slots) : slots.length < 3 ? `s${seed}-${++n}` : pick(slots), w = word(), f = { members: pick(['name', 'org']), dates: 'text', list: pick(['name', 'text']), place: pick(['time', 'text']) }[r.kind] || 'text';
        if (r.kind === 'dates' && r.entries.some(e => e.state === 'confirmed')) continue; if (old && f === 'org') continue;
        const row = r.entries.find(e => e.id === slot), cur = Object.values(s.rows(c.id)).find(x => x.req === r.id && x.slot === slot), full = { ...row, ...(cur?.remove ? {} : cur) };
        if (row?.state === 'confirmed' && f === 'name' && rnd() < 0.5) continue;
        const patch = { [f]: w }; what = `كتب ${r.id}.${f} ${w}`;
        if (['members', 'list'].includes(r.kind) && !full.name && f !== 'name') { const m = word(); patch.name = m; typed(at(c.id, r.id, slot, 'name'), m); }
        if (r.kind === 'dates') { patch.on = full.on || `2027-02-${String(10 + (n % 15)).padStart(2, '0')}`; patch.offer = r.offer ?? ''; }
        typed(at(c.id, r.id, slot, f), w); s.put(c.id, r, slot, patch);
      }
    } else if (k < 0.52) {
      const f = pick(['done', 'next', 'block', 'gate']), w = word(), g = c.gates.find(x => x.status !== 'completed'); if (f === 'gate' && !g) continue; what = `كتب ${f} ${w}`; typed(at(c.id, '#', '', f), w);
      s.note(c.id, f, f === 'block' ? { block: 'yes', blocker: w, from: '' } : f === 'gate' ? { id: g.id, on: T, evidence: w } : w);
    } else if (k < 0.57) { const f = pick(['done', 'next', 'block', 'gate']); what = 'مسح ' + f; wipe(at(c.id, '#', '', f)); s.note(c.id, f, f === 'block' || f === 'gate' ? null : ''); }
    else if (k < 0.62) { const x = pick(Object.values(s.rows(c.id)).filter(y => y.slot !== 'closed').concat(null)); if (!x) continue; const r = c.reqs.find(y => y.id === x.req); if (!r) continue; what = 'حذف ' + x.req; wipe(at(c.id, x.req, x.slot, '')); s.clear(c.id, r, x.slot); }
    else if (k < 0.82) {
      if (open.some(o => o.s === s)) continue;   /* الصفحة مشغولة بإرسالها */
      const ids = rnd() < 0.5 ? [c.id] : p.cards.map(x => x.id), b = s.begin(ids, { nothing: rnd() < 0.15 }); if (!b) continue; seen(b); const how = rnd(); what = `أرسل ${how < 0.5 ? 'ووصل' : how < 0.7 ? 'وضاع الرد' : how < 0.85 ? 'ولم يصل' : 'ومعلّق'}`;
      if (how < 0.5) { const r = srv.send(b.body); if (r.ok) s.landed(b.key, r); else { s.failed(b.key, r.code); s.adopt(srv.page()); } } else if (how < 0.7) { srv.send(b.body); s.failed(b.key, 'net'); if (rnd() < 0.6) s.adopt(srv.page()); } else if (how < 0.85) { s.failed(b.key, 'net'); if (rnd() < 0.6) s.adopt(srv.page()); } else open.push({ s, b, at: clock.t });
    } else if (k < 0.86 && open.length) { const { s: o, b, at: since } = open.shift(), late = clock.t - since > 25000; what = 'انتهى المعلّق'; if (!tabs.includes(o)) { if (!late) srv.send(b.body); continue; } const r = !late && rnd() < 0.7 ? srv.send(b.body) : null; if (r?.ok) o.landed(b.key, r); else if (!o.failed(b.key, r?.code || 'net')) o.adopt(srv.page()); }
    else if (k < 0.9) { what = 'تحميل أو نافذة'; const t = D.fresh(link); if (tabs.length > 1 || rnd() < 0.5) tabs[Math.floor(rnd() * tabs.length)] = t; else tabs.push(t); }
    else if (k < 0.915) { what = 'رابط جديد'; if (open.length) continue; link = 'L' + i; const t = D.fresh(link); tabs = [t]; if (t.left()) { clock.t += 40000; t.adopt(srv.page()); t.take(); } }
    else {
      const sc = pick(srv.S.cards), r = pick(sc.reqs), e = r && pick(srv.live(r.id).concat(null)), z = rnd(); what = 'المكتب';
      if (z < 0.3 && e?.state === 'proposed') { if (r.kind === 'dates') for (const y of srv.live(r.id)) if (y !== e && y.state === 'proposed') y.state = 'unchosen'; e.state = 'confirmed'; what = 'أكّد ' + r.id; } else if (z < 0.6 && e && ['proposed', 'recorded'].includes(e.state)) { e.state = 'returned'; e.reason = 'ناقص'; what = 'أعاد ' + r.id; }
      else if (z < 0.7) { const d = srv.reqOf('d'); if (d && !old) d.offer = pick(['2027-02-04', '2027-02-11', null]); } else if (z < 0.76 && sc.reqs.length > 2) { sc.reqs.splice(sc.reqs.indexOf(r), 1); what = 'أزال ' + r.id; } else if (z < 0.8) { const g = pick(sc.gates); g.status = 'completed'; } else if (z < 0.86 && r.kind === 'place') srv.write(sc.id, 'غيره', { id: sc.id, entries: [{ id: 'x' + i, req: r.id, text: 'مكان غيره' }] }, 'o' + i, 'link');
    }
    trail.push(what);
    /* ─── بعد كل خطوة ─── */
    const look = D.open(link), here = JSON.stringify([...srv.S.cards, { id: 'k2' }].map(x => [look.rows(x.id), look.upd(x.id)])) + JSON.stringify(look.lost()) + tabs.map(t => JSON.stringify(t.lost())).join(), there = JSON.stringify(srv.S.entries) + JSON.stringify(srv.S.updates);
    srv.ever = (srv.ever || '') + (srv.seen === there ? '' : (srv.seen = there));   /* وصل إلى المكتب في وقت ما، ولو حلّ غيره محله بعدها */
    for (const w of texts.keys()) assert.ok(here.includes(w) || srv.ever.includes(w), `بذرة ${seed}${old ? ' (118)' : ''}: ضاع ${w} بعد: ${trail.slice(-(process.env.CARD_TRAIL || 8)).join(' ← ')}`);
    for (const [id, ups] of Object.entries(srv.S.updates)) for (const f of ['done', 'next', 'blocker', 'evidence']) { const v = ups.map(u => u[f]).filter(Boolean); assert.equal(new Set(v).size, v.length, `بذرة ${seed}${old ? ' (118)' : ''}: نص مرتين في ${id}.${f} بعد: ${trail.slice(-(process.env.CARD_TRAIL || 8)).join(' ← ')}`); }
  }
  /* ينتهي كل شيء: يُرسل الباقي فلا يبقى شيء في الجهاز */
  clock.t += 60000; const s = D.fresh(link);
  for (const c of s.page().cards) for (const x of Object.values(s.rows(c.id))) { const r = c.reqs.find(y => y.id === x.req); if (['members', 'list'].includes(r.kind) && !x.remove && x.slot !== 'closed' && !x.name && !r.entries.some(e => e.id === x.slot)) s.put(c.id, r, x.slot, { name: word() }); }   /* سطر بلا اسم: الصفحة تسأل عنه قبل الإرسال */
  for (let i = 0; i < 6 && (s.unsent().length || s.trying()); i++) { const b = s.begin(s.unsent()); if (!b) break; seen(b); const r = srv.send(b.body); if (r.ok) s.landed(b.key, r); else { assert.fail(`بذرة ${seed}: ${r.error}`); } }
  assert.deepEqual(s.unsent(), [], `بذرة ${seed}: بقي ما لا يُرسل`);
}
for (const old of [false, true]) test(`200 بذرة × 80 خطوة${old ? ' على قاعدة v6_118' : ''}`, () => { const only = Number(process.env.CARD_SEED || 0); for (let s = only || 1; s <= (only || 200); s++) run(s, old, 80); });
