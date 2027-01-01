/* رأس البطاقة وما فيها و«اطلب تعديلاً» (v6_120): المرآة والنموذج ومخزن الجوال. أسماء مخترعة وحدها. والقاعدة نفسها في tests/sql/card-head.mjs وcard-contract.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardView, headOn, officeModel, reopenEffect, wireDraft } from '../js/cards-model.js';
import { runCard, visibleCards } from '../js/cards-local.js';
import { cardBody, newDraft } from '../js/card-rules.js';
import { createStore } from '../js/card-store.js';
import { addDays, riyadhToday } from '../js/dates.js';

const today = riyadhToday(), AT = `${addDays(today, -3)}T09:00:00.000Z`, ON = { answers: true, head: true }, c = { me: 'u1', owner: true, write: () => true, see: () => true };
const R = (id, kind, x = {}) => ({ id, item_id: 'w', kind, title: id, phase_id: null, sort_order: 1, created_at: AT, offer_on: null, needed: null, council_id: null, deleted_at: null, ...x });
const E = (id, req_id, x = {}) => ({ id, req_id, item_id: 'w', person_id: 'p1', state: 'proposed', created_at: AT, updated_at: AT, ...x });
const base = (x = {}) => ({ features: { cards: true, cardAnswers: true, unify: true, councilSeats: true }, councils: [{ id: 'c1', name_ar: 'مجلس أ', seat_count: 3, status: 'active', is_active: true }, { id: 'c2', name_ar: 'مجلس ب', seat_count: 6, status: 'active', is_active: true }], portfolios: [], brands: [], concepts: [], products: [], initiatives: [], orgs: [], resource_orgs: [], council_seats: [], card_links: [],
  individuals: [{ id: 'p1', name_ar: 'سالم الأول' }], projects: [{ id: 'w', name: 'عمل', card_type: 'project', council_id: 'c1', is_active: true }], project_phases: [{ id: 'g', item_id: 'w', name_ar: 'الانعقاد', start_date: '2030-02-01', end_date: '2030-02-28', status: 'not_started', progress: 0, sort_order: 1 }], card_people: [{ id: 'cp', item_id: 'w', individual_id: 'p1', role: 'main' }],
  card_reqs: [R('d1', 'dates', { phase_id: 'g' }), R('d2', 'dates', { phase_id: 'g', sort_order: 2 })], card_entries: [], card_updates: [], ...x });
const run = (s, fn, a) => { const r = runCard(s, fn, a, c, ON); if (r.phase) Object.assign(s.project_phases.find(p => p.id === r.phase.id), r.phase.patch); return r.result; }, view = (s) => cardView(s, s.projects[0]), req = (s, id) => view(s).reqs.find(r => r.id === id);

test('أضف وأزل وأعد: كلها أو لا شيء، والمكرر لا يضيف، وما كُتب باقٍ', () => {
  const s = base(), rows = [{ id: 'new-req-1', kind: 'members', title: 'الأعضاء', council: 'c1', needed: 2 }, { id: 'new-req-2', kind: 'dates', title: 'الموعد', offer: addDays(today, 5) }], u = run(s, 'req_add', { p_item: 'w', p_rows: rows }); assert.deepEqual([u.kind, u.ids, s.card_reqs.length], ['req_add', ['new-req-1', 'new-req-2'], 4]);
  run(s, 'req_add', { p_item: 'w', p_rows: rows }); assert.equal(s.card_reqs.length, 4); assert.throws(() => run(s, 'req_add', { p_item: 'w', p_rows: [{ id: 'new-req-3', kind: 'docs', title: 'وثائق' }, { id: 'new-req-4', kind: 'members', title: 'ثانية', council: 'c1' }] }), /لهذا المجلس قائمة/); assert.equal(s.card_reqs.length, 4);
  s.card_entries.push(E('e1', 'new-req-1', { name: 'عضو' })); const seen = { title: 'الأعضاء', offer_on: null, needed: 2, council_id: 'c1', phase_id: null, entries: ['e1'] }; assert.throws(() => run(s, 'req_remove', { p_req: 'new-req-1', p_seen: { ...seen, entries: [] } }), /تغيّر المطلوب/); const back = run(s, 'req_remove', { p_req: 'new-req-1', p_seen: seen });
  assert.equal(req(s, 'new-req-1'), undefined); assert.deepEqual(run(s, 'removed', { p_item: 'w' }).map(r => [r.id, r.n]), [['new-req-1', 1]]); run(s, 'undo', { p: back }); assert.equal(req(s, 'new-req-1').entries.length, 1); assert.throws(() => run(s, 'undo', { p: u }), /كُتب فيه بعد إضافته/);
});
/* يومان مؤكدان في البوابة: on1 وon2 */
const fixed = (on1, on2) => { const s = base(), pick = (q, id, on) => { s.card_entries.push(E(id, q, { value_on: on })); run(s, 'dates', { p_req: q, p_seen: [{ id, on, text: null }], p_pick: id, p_reason: null }); }; if (on1) pick('d1', 'e1', on1); if (on2) pick('d2', 'e2', on2); return s; };
test('U7 «غيّر الموعد»: ما تقوله الشاشة قبل الفعل هو ما يفعله، وتراجعه يعيده', () => {
  const end = (s) => s.project_phases[0].end_date, does = (s, q, e) => run(s, 'reopen', { p_req: q, p_entry: e, p_offer: null });
  let s = fixed('2030-02-10'); assert.equal(reopenEffect(view(s), req(s, 'd1')), 'back'); let r = does(s, 'd1', 'e1'); assert.deepEqual([r.gate, end(s)], ['moved', '2030-02-28']); run(s, 'undo', { p: r.undo }); assert.equal(end(s), '2030-02-10');
  s = fixed('2030-02-10', '2030-02-15'); assert.deepEqual([reopenEffect(view(s), req(s, 'd2')).on, reopenEffect(view(s), req(s, 'd1'))], ['2030-02-10', 'same']); r = does(s, 'd1', 'e1'); assert.deepEqual([r.gate, end(s)], ['kept', '2030-02-15']);
  s = fixed('2030-02-10'); s.project_phases[0].status = 'completed'; assert.equal(reopenEffect(view(s), req(s, 'd1')), 'same'); assert.equal(does(s, 'd1', 'e1').gate, 'kept');
});
test('U8 «اطلب تعديلاً»: وحده بلا سطر الخطة، وينتظر حتى يُرد عليه، ولا يُحسب تحديث الأسبوع', () => {
  const s = base(), body = cardBody('w', { ...wireDraft(view(s), { ...newDraft('زيارة الجهة') }), ask: '  غيّروا   الاسم ' }); assert.deepEqual(body, { id: 'w', ask: 'غيّروا الاسم' });
  s.card_asks = [{ id: 'a1', item_id: 'w', person_id: 'p1', channel: 'link', text: 'غيّروا الاسم', at: new Date().toISOString(), send_key: 'k1', reply: null }]; let v = view(s); assert.deepEqual(v.asks.map(a => [a.id, a.text, a.reply]), [['a1', 'غيّروا الاسم', null]]); assert.deepEqual([v.updates.length, v.asks[0].kind], [0, 'ask']);
  const waits = () => JSON.stringify(officeModel(s, { today }) ?? '').includes('طلب تعديل في'); assert.equal(waits(), true); s.card_asks[0].reply = 'غيّرناه'; assert.equal(waits(), false); s.features.unify = false; v = view(s); assert.equal(v.asks, undefined);
});
test('U8 للطلب رده وحده: لا يغلقه الرد على العائق، ولا يظهر رده في التحديثات، وله «تراجع»', () => {
  const s = base({ card_updates: [{ id: 'u1', item_id: 'w', person_id: 'p1', channel: 'link', blocker: 'ننتظر الموافقة', at: AT, send_key: 'k1', reply: null }], card_asks: [{ id: 'a1', item_id: 'w', person_id: 'p1', channel: 'link', text: 'غيّروا الاسم', at: AT, send_key: 'k1', reply: null, reply_by: null, reply_at: null }] });
  run(s, 'review', { p_update: 'u1', p_action: 'reply', p_text: 'نتابع' }); assert.deepEqual([s.card_asks[0].reply, officeModel(s, { today }).side.pending.length], [null, 1], 'الطلب باقٍ');
  const u = run(s, 'ask_reply', { p_ask: 'a1', p_text: 'غيّرناه' }); assert.deepEqual([view(s).asks[0].reply, s.card_updates[0].reply, officeModel(s, { today }).side.pending.length], ['غيّرناه', 'نتابع', 0]);
  const u2 = run(s, 'ask_reply', { p_ask: 'a1', p_text: 'وأضفنا المجلس' }); assert.throws(() => run(s, 'undo', { p: u }), /تغيّر الرد بعدك/); run(s, 'undo', { p: u2 }); assert.equal(s.card_asks[0].reply, 'غيّرناه'); run(s, 'undo', { p: u }); assert.deepEqual([s.card_asks[0].reply, s.card_asks[0].reply_by, s.card_asks[0].reply_at], [null, null, null]);
  run(s, 'ask_reply', { p_ask: 'a1', p_text: 'تم' }); assert.throws(() => runCard(s, 'ask_reply', { p_ask: 'a1', p_text: 'رد آخر' }, { ...c, me: 'u2' }, ON), /رد زميلك/); assert.throws(() => run(s, 'ask_reply', { p_ask: 'a1', p_text: '  ' }), /اكتب الرد/);
  assert.throws(() => runCard(s, 'ask_reply', { p_ask: 'a1', p_text: 'تم' }, { me: 'u9', owner: false, write: () => false, see: () => true }, ON), /لا تملك صلاحية/); assert.throws(() => runCard(s, 'ask_reply', { p_ask: 'a1', p_text: 'تم' }, c, { answers: true, head: false }), /فعل غير معروف/);
  const sees = (w) => visibleCards(s, { owner: false, write: () => w, see: () => true }).card_asks.length; s.projects[0].portfolio_override_id = 'pf'; s.portfolios = [{ id: 'pf', council_id: 'c1' }]; assert.deepEqual([sees(true), sees(false)], [1, 0], 'لمن يكتب في البطاقة وحده');
});
test('إعادة الإضافة بمعرّفها: نفسها إن لم يتغيّر شيء، وما عُدّل أو أُزيل بعدها يُرفض ولا يُبتلع', () => {
  const s = base(), row = { id: 'new-req-1', kind: 'docs', title: 'الوثائق' }, add = (x) => run(s, 'req_add', { p_item: 'w', p_rows: [{ ...row, ...x }] }), u = add();
  for (const x of [{ title: 'الملفات' }, { gate: 'g' }, { kind: 'place' }]) assert.throws(() => add(x), /تغيّر المطلوب/, JSON.stringify(x)); assert.deepEqual(add({ title: ' الوثائق ' }), u); run(s, 'undo', { p: u }); assert.throws(() => add(), /تغيّر المطلوب/, 'أُزيل بعدها');
  const day = { id: 'new-req-2', kind: 'dates', title: 'موعد', offer: addDays(today, 5) }; add(day); add(day); assert.throws(() => add({ ...day, offer: addDays(today, 6) }), /تغيّر المطلوب/); const m = { id: 'new-req-3', kind: 'members', title: 'أعضاء', council: 'c1', needed: 3 }; add(m); add(m); assert.throws(() => add({ ...m, needed: 2 }), /تغيّر المطلوب/); assert.throws(() => add({ ...m, council: 'c2' }), /تغيّر المطلوب/);
});
test('U8 مخزن الجوال: ضاع الرد ثم فُتحت الصفحة فلا يُرسل الطلب مرتين، والمرفوض يبقى', () => {
  let raw = null, n = 0; const make = () => createStore({ read: () => raw, write: (x) => { raw = x; return true; }, now: () => Date.parse(AT) + 864e5, uuid: () => `10000000-0000-4000-8000-00000000000${++n}` });
  const page = (asks = []) => ({ ok: true, person: 'p1', today, until: '2030-12-31', cards: [{ id: 'w', name: 'عمل', type: 'project', gates: [], reqs: [], updates: [], asks, head: {}, mine_at: null }] });
  const st = make(); st.adopt(page()); st.note('w', 'ask', 'غيّروا الاسم'); const b = st.begin(['w']); assert.deepEqual(b.body.cards, [{ id: 'w', ask: 'غيّروا الاسم' }]);
  const again = make(); again.adopt(page([{ key: b.key, at: AT, text: 'غيّروا الاسم' }])); assert.equal(again.upd('w'), null, 'وصل من قبل'); assert.deepEqual(again.unsent(), []);
  const st2 = make(); raw = null; const st3 = make(); st3.adopt(page()); st3.note('w', 'ask', 'طلب آخر'); st3.begin(['w']); const open = make(); open.adopt(page()); assert.equal(open.upd('w').ask, 'طلب آخر', 'لم يصل فيبقى'); assert.ok(st2);
});
test('U10 قبل v6_120: لا شيء يظهر، والمرآة كما كانت', () => {
  const s = base(); s.features.unify = false; assert.equal(headOn(s), false); assert.equal(headOn(base()), true); assert.throws(() => runCard(s, 'req_add', { p_item: 'w', p_rows: [] }, c, { answers: true, head: false })); assert.throws(() => runCard(s, 'undo', { p: { kind: 'reopen', req: 'd1' } }, c, { answers: true, head: false }));
});
