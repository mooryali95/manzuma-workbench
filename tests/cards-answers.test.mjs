/* v6_119: ما يراه المكتب من أجوبة البطاقة وما يفعله بها: الجهة والمعتذر، والوقت والمكان، والوثائق، والقرار، واليوم المقترح، والتأكيد، ورأس البطاقة، والنسخ.
   مطابقة القواعد لدوال القاعدة نفسها في tests/sql/card-contract.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blockerWhere, canOk, cardView, daysPanel, decideRows, entrySeen, membersPanel, offerNote, officeModel, waitingOf, wireDraft } from '../js/cards-model.js';
import { runCard } from '../js/cards-local.js';
import { confirmAnswers, editHead, returnEntry } from '../js/cards-actions.js';
import { restoreShape } from '../js/data/realtime-tables.js';
import { copyFields } from '../js/library-model.js';
import { count } from '../js/card-rules.js';
import { addDays, riyadhToday } from '../js/dates.js';

const AT = '2027-01-09T09:00:00.000Z', today = riyadhToday(), plus = (n) => addDays(today, n), src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const R = (id, kind, extra = {}) => ({ id, item_id: 'w', kind, title: id, phase_id: null, sort_order: 1, created_at: AT, ...extra });
const E = (id, req_id, extra = {}) => ({ id, req_id, item_id: 'w', person_id: 'p1', state: 'recorded', created_at: AT, updated_at: AT, ...extra });
const base = () => ({ features: { cards: true, cardAnswers: true, councilSeats: true },
  councils: [{ id: 'c', name_ar: 'مجلس أ', seat_count: 3, status: 'active', is_active: true }], portfolios: [], brands: [{ id: 'b', name: 'براند أ', owner_individual_id: 'p2' }], concepts: [], products: [], initiatives: [],
  individuals: [{ id: 'p1', name_ar: 'سالم الأول' }, { id: 'p2', name_ar: 'هند الثانية' }], council_seats: [],
  projects: [{ id: 'w', name: 'عمل', card_type: 'brand', brand_id: 'b', council_id: 'c', is_active: true, card_partner: 'جهة شريكة', card_return_on: null }], project_phases: [],
  card_people: [{ id: 'cp', item_id: 'w', individual_id: 'p1', role: 'main' }],
  card_reqs: [R('rm', 'members', { council_id: 'c' }), R('rd', 'dates', { offer_on: plus(9) }), R('rp', 'place'), R('rk', 'docs'), R('rc', 'decision'), R('rl', 'list', { needed: 2 }), R('rt', 'text')],
  card_entries: [E('m1', 'rm', { state: 'proposed', name: 'عضو أول', org: 'جهة أولى', stage: 'agreed' }), E('m2', 'rm', { state: 'proposed', name: 'عضو ثان', stage: 'declined' }),
    E('d1', 'rd', { state: 'proposed', value_on: plus(9), offer_seen: plus(9) }), E('d2', 'rd', { state: 'proposed', value_on: plus(5), offer_seen: plus(5) }), E('d3', 'rd', { state: 'proposed', value_on: plus(6), offer_seen: plus(5) }), E('d4', 'rd', { state: 'proposed', value_on: plus(7) }),
    E('a1', 'rp', { time_text: '7 مساءً', value_text: 'القاعة' }), E('k1', 'rk', { value_text: 'مكتب المشروع', value_on: plus(3) }), E('c1', 'rc', { choice: 'accepted', value_on: today }),
    E('l1', 'rl', { name: 'جهة أ' }), E('l2', 'rl', { name: 'جهة ب' }), E('t1', 'rt', { value_text: 'نص' })],
  card_updates: [], card_links: [] });
const ctx = { me: 'u1', owner: true, write: () => true, see: () => true }, v119 = { answers: true };
const view = (s) => cardView(s, s.projects[0]), reqOf = (s, id) => view(s).reqs.find(r => r.id === id), row = (s, id) => s.card_entries.find(e => e.id === id);
const run = (s, fn, a) => runCard(s, fn, a, ctx, v119).result;
const refuses = (f, text) => assert.throws(f, (e) => { assert.equal(e.message, text); return true; });

test('cardView: حقول v6_119 حين يعرفها الخادم، ولا شيء منها على v6_118', () => {
  const s = base(), c = view(s);
  assert.deepEqual(c.head, { who: 'سالم الأول', partner: 'جهة شريكة', return_on: null }); assert.equal(c.owner, 'هند الثانية'); assert.equal(reqOf(s, 'rd').offer, plus(9)); assert.equal(reqOf(s, 'rp').offer, null);
  assert.deepEqual([reqOf(s, 'rp').entries[0].time, reqOf(s, 'rc').entries[0].choice, reqOf(s, 'rm').entries[0].org], ['7 مساءً', 'accepted', 'جهة أولى']);
  s.card_people = []; assert.equal(view(s).head.who, 'هند الثانية');
  s.card_reqs[1].offer_on = plus(-1); assert.equal(reqOf(s, 'rd').offer, null, 'المقترح الذي مضى لا يُعرض'); assert.equal(daysPanel(view(s), reqOf(s, 'rd'), today).offerPast, plus(-1));
  s.features.cardAnswers = false; const old = view(s); assert.equal('head' in old, false); assert.equal('offer' in old.reqs[0], false); assert.equal('org' in old.reqs[0].entries[0], false);
});
test('ما ينتظر المكتب: المعتذر و«لم يُقرَّر بعد» والقائمة والنص لا تُعدّ، والمؤكد يخرج', () => {
  const s = base(), n = (id) => waitingOf(reqOf(s, id));
  assert.deepEqual(['rm', 'rd', 'rp', 'rk', 'rc', 'rl', 'rt'].map(n), [1, 4, 1, 1, 1, 0, 0]);
  row(s, 'c1').choice = 'waiting'; row(s, 'a1').ok_at = AT; assert.deepEqual(['rp', 'rc'].map(n), [0, 0]); assert.equal(canOk(reqOf(s, 'rc').entries[0]), false);
  row(s, 'c1').choice = null; assert.equal(n('rc'), 0, 'نص قديم لا ينتظر');
  assert.ok(officeModel(s, { today }).side.pending.some(p => p.text === 'جواب «rk» في براند أ'));
  s.features.cardAnswers = false; assert.deepEqual(['rk', 'rc'].map(n), [0, 0]);
});
test('المعتذر: لا يدخل التأكيد، ومن اعتذر بعد التأكيد لا يُحسب في مقاعد المجلس', () => {
  const s = base(), p = membersPanel(s, reqOf(s, 'rm'));
  assert.deepEqual([p.waiting.map(w => w.id), p.declined.map(w => w.id), p.ready.length], [['m1'], ['m2'], 1]);
  refuses(() => run(s, 'members', { p_req: 'rm', p_rows: [{ entry: 'm1', name: 'عضو أول', title: null, new: true }, { entry: 'm2', name: 'عضو ثان', title: null, new: true }] }), 'اعتذر عضو ثان، فلا يؤكد. حدّث الصفحة');
  const t = base(); run(t, 'members', { p_req: 'rm', p_rows: [{ entry: 'm1', name: 'عضو أول', title: null, new: true }] });
  runCard(t, 'office_send', { p_item: 'w', p_person: 'p1', p_key: 'k', p_card: { entries: [{ id: 'm1', req: 'rm', stage: 'declined' }] } }, ctx, v119);
  const q = membersPanel(t, reqOf(t, 'rm')); assert.equal(q.inside[0].out, true); assert.equal(q.info.out, 1); assert.equal(q.info.have, 0);
});
test('اليوم المقترح: أربع حالات، وبلا مقترح لا شيء', () => {
  const s = base(), r = reqOf(s, 'rd'), says = (id) => offerNote(r.entries.find(e => e.id === id), r.offer)?.key ?? null;
  assert.deepEqual(['d1', 'd2', 'd3', 'd4'].map(says), ['yes', 'old', 'other', null]);
  assert.equal(offerNote({ on: plus(5), offer: plus(5) }, null).key, 'old');
});
test('التأكيد: مرة، ولا يتكرر، و«تراجع»، وما تغيّر وحده وقته أو يومه أو قراره يُرفض', () => {
  const s = base(), rows = (id) => decideRows(reqOf(s, id).entries);
  const u = run(s, 'decide', { p_rows: rows('rp'), p_reason: null }); assert.deepEqual(u, { kind: 'decide', rows: ['a1'] }); assert.equal(reqOf(s, 'rp').entries[0].ok, true);
  assert.deepEqual(run(s, 'decide', { p_rows: rows('rp'), p_reason: null }).rows, []); run(s, 'undo', { p: u }); assert.equal(row(s, 'a1').ok_at, null);
  for (const [id, r, k, v] of [['a1', 'rp', 'time_text', '8'], ['k1', 'rk', 'value_on', plus(4)], ['c1', 'rc', 'choice', 'declined']]) { const seen = rows(r); row(s, id)[k] = v; refuses(() => run(s, 'decide', { p_rows: seen, p_reason: 'راجعه' }), 'تغيّر المطلوب. حدّث الصفحة'); }
  const l = run(s, 'decide', { p_rows: rows('rl'), p_reason: null }); assert.equal(l.rows.length, 2); row(s, 'l2').ok_at = null; refuses(() => run(s, 'undo', { p: l }), 'تغيّر السطر بعد فعلك'); assert.ok(row(s, 'l1').ok_at, 'كلها أو لا شيء');
  row(s, 'c1').choice = 'waiting'; refuses(() => run(s, 'decide', { p_rows: rows('rc'), p_reason: null }), 'لم يُقرَّر بعد، فلا يؤكد');
});
test('إعادة جواب مؤكد ثم «تراجع»: «أكّده المكتب» يعود', () => {
  const s = base(); run(s, 'decide', { p_rows: decideRows(reqOf(s, 'rk').entries), p_reason: null });
  const u = run(s, 'decide', { p_rows: decideRows(reqOf(s, 'rk').entries), p_reason: 'من المسؤول؟' });
  assert.deepEqual([row(s, 'k1').state, reqOf(s, 'rk').entries[0].ok, reqOf(s, 'rk').entries[0].reason], ['returned', false, 'من المسؤول؟']);
  run(s, 'undo', { p: u }); assert.equal(reqOf(s, 'rk').entries[0].ok, true);
});
test('رأس البطاقة: الشريك والإعادة والمقترح والمقاعد، و«تراجع»، وما تغيّر يُرفض كله', () => {
  const s = base(), patch = { partner: ' جهة أخرى ', return_on: plus(7), offers: { rd: plus(12) }, seats: { rm: 2 } }, seen = { partner: 'جهة شريكة', return_on: null, offers: { rd: plus(9) }, seats: { rm: 3 } };
  const u = run(s, 'edit', { p_item: 'w', p_patch: patch, p_seen: seen }); assert.deepEqual(u.set, { partner: 'جهة أخرى', return_on: plus(7), offers: { rd: plus(12) }, seats: { rm: 2 } }); assert.deepEqual(u.was.seats, { rm: null });
  refuses(() => run(s, 'edit', { p_item: 'w', p_patch: patch, p_seen: seen }), 'تغيّر المطلوب. حدّث الصفحة');
  run(s, 'undo', { p: u }); assert.deepEqual([s.projects[0].card_partner, s.card_reqs[1].offer_on, s.card_reqs[0].needed], ['جهة شريكة', plus(9), null]);
  refuses(() => run(s, 'edit', { p_item: 'w', p_patch: { seats: { rm: 4 } }, p_seen: { seats: { rm: 3 } } }), 'للمجلس 3 مقاعد. غيّر عددها من صفحة المجلس');
});
test('«حدّث نيابة عنه»: wireDraft يرسل الحقول كلها، والوقت وحده لا يغيّر المقترح الذي أجاب عنه', () => {
  const s = base(), c = view(s), d = wireDraft(c, { done: '', entries: { a1: { req: 'rp', time: '8 مساءً', text: 'القاعة' }, d3: { req: 'rd', on: plus(6), text: '5 عصراً' }, d2: { req: 'rd', on: plus(5), text: '', offer: plus(9) }, m2: { req: 'rm', name: 'عضو ثان', org: 'جهة ثانية', title: '', stage: 'approached' } } });
  assert.deepEqual(d.entries.a1, { id: 'a1', req: 'rp', time: '8 مساءً', text: 'القاعة' }); assert.equal(d.entries.d3.offer, plus(5)); assert.equal(d.entries.d2.offer, plus(9), 'لمس اليوم جواب عن المقترح الحالي');
  assert.deepEqual(d.entries.m2, { id: 'm2', req: 'rm', stage: 'approached', org: 'جهة ثانية' });
  assert.equal(blockerWhere({ from: 'إدارة الجهة', withAr: 'المكتب' }), ' من إدارة الجهة'); assert.equal(blockerWhere({ withAr: 'المكتب' }), ' عند المكتب');
});
test('قاعدة v6_118 وحدها: لا «معتذر» ولا decide ولا edit، والإعادة بالدالة السابقة', async () => {
  const s = base(), old = { answers: false }; refuses(() => runCard(s, 'office_send', { p_item: 'w', p_person: 'p1', p_key: 'k', p_card: { entries: [{ id: 'm1', req: 'rm', stage: 'declined' }] } }, ctx, old), 'حالة العضو غير معروفة');
  for (const fn of ['decide', 'edit']) refuses(() => runCard(s, fn, {}, ctx, old), 'فعل غير معروف');
  const calls = [], store = (answers) => ({ full: { features: { cards: true, cardAnswers: answers } }, adapter: { cardCall: async (fn, a) => { calls.push([fn, a]); throw new Error('يكفي'); } }, markLocalWrite() {}, assertOnline() {}, reload: async () => {} }), e = { id: 'a1', text: 'القاعة', time: '7' };
  globalThis.document ??= { createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {}, querySelector: () => null, addEventListener() {}, remove() {} }), body: { appendChild() {} }, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} };
  const safe = (p) => p.catch(() => {});
  await safe(returnEntry(store(true), { name: 'أ' }, { kind: 'place' }, e, 'س')); await safe(returnEntry(store(false), { name: 'أ' }, { kind: 'text' }, e, 'س')); await safe(returnEntry(store(true), { name: 'أ' }, { kind: 'members' }, { id: 'm1', name: 'أ' }, 'س'));
  await safe(confirmAnswers(store(true), { name: 'أ' }, { title: 'المكان' }, [e])); await safe(editHead(store(true), { id: 'w', name: 'أ' }, { partner: 'ب' }, { partner: null }));
  assert.deepEqual(calls.map(c => c[0]), ['decide', 'return', 'return', 'decide', 'edit']); assert.deepEqual(calls[0][1].p_rows, [{ entry: 'a1', seen: { text: 'القاعة', time: '7' } }]); assert.deepEqual(entrySeen({ value_on: '2027-01-01', value_text: '' }), { on: '2027-01-01' });
});
test('النسخ: لا أعمدة جديدة في المكتبة، وإلى قاعدة v6_118 تُحذف الأعمدة ويُذكر ما لا تعرفه', () => {
  assert.deepEqual(copyFields({ name: 'ن', card_partner: 'ش', card_return_on: today }), { name: 'ن' });
  const s = base(); s.card_updates = [{ id: 'u', blocker: 'خطاب', blocker_from: 'إدارة الجهة' }]; const keep = structuredClone(s), out = restoreShape(s, { cards: true, answers: false });
  assert.deepEqual(out.card_reqs.map(r => r.kind), ['members', 'dates', 'decision', 'list', 'text']); assert.ok(out.card_reqs.every(r => !('offer_on' in r))); assert.ok(out.card_entries.every(e => !['org', 'time_text', 'choice', 'offer_seen', 'ok_at'].some(k => k in e)));
  assert.equal(out.card_entries.some(e => ['rp', 'rk'].includes(e.req_id)), false); assert.equal(out.card_entries.find(e => e.id === 'm2').stage, 'named'); assert.equal(out.card_entries.find(e => e.id === 'c1').value_text, 'اعتُمد');
  assert.equal(out.card_updates[0].blocker, 'خطاب · من إدارة الجهة'); assert.equal('card_partner' in out.projects[0], false); assert.deepEqual(out.card_skipped.map(x => [x.id, x.why]), [['rp', '«rp» يحتاج ملف v6_119'], ['rk', '«rk» يحتاج ملف v6_119']]);
  assert.deepEqual(s, keep, 'النسخة نفسها لا تتغير'); const all = restoreShape(s, { cards: true, answers: true }); assert.equal(all.card_reqs.length, 7); assert.equal(all.card_entries.find(e => e.id === 'm1').org, 'جهة أولى');
});
test('ذاكرة مواعيد البوابات لا تدخل اللقطات ولا القراءة، وأعمدة v6_119 لها أسماء في السجل', () => {
  assert.equal(/gate_memo|offer_on|card_return_on/.test(src('js/baseline-model.js')), false); assert.match(src('js/data/local-adapter.js'), /_cardGateMemo: _gm, person_names: _pn, \.\.\.live/);
  for (const k of ['card_partner', 'card_return_on', 'offer_on']) assert.match(src('js/activity-log-model.js'), new RegExp(`${k}:'`)); assert.equal(count(3, 'أ', 'ب', 'ج', 'د'), '3 ج');
});
