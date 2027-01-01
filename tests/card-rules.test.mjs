/* v6.118: قواعد «البطاقات» النقية (js/card-rules.js)، على عينة ما تعيده القاعدة */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../js/card-rules.js';
import { SEAT_STATES } from '../js/seats-model.js';
const json = (f) => JSON.parse(readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8'));
const G = { id: 'g', name: 'تجهيز', start: '2027-01-01', end: '2027-01-31', status: 'not_started', reported_on: null };

test('حالة البوابة: ليست متأخرة يوم 31 يناير، ومتأخرة في 1 فبراير', () => {
  const k = (g, d) => R.gateState({ ...G, ...g }, d).key;
  assert.equal(k({}, '2026-12-29'), 'todo'); assert.equal(k({}, '2027-01-01'), 'active');
  assert.equal(k({}, '2027-01-31'), 'active'); assert.equal(k({}, '2027-02-01'), 'late');
  assert.equal(k({ status: 'completed' }, '2027-02-01'), 'done');
  assert.deepEqual(R.gateState({ ...G, reported_on: '2027-01-31' }, '2027-02-05'), { key: 'pending', ar: 'بانتظار التأكيد', note: '' });
  assert.equal(R.gateState({ ...G, reported_on: '2027-02-01' }, '2027-02-05').note, 'أُغلقت بعد موعدها');
  assert.equal(R.gateState({ start_date: '2027-01-01', end_date: '2027-01-31', status: 'in_progress' }, '2027-02-01').key, 'late', 'صف المرحلة بأسمائه');
});

test('موعد البوابة: الشهر ما دام كاملاً، وإلا اليوم', () => {
  assert.equal(R.gateWhen(G), 'يناير'); assert.equal(R.gateWhen({ ...G, end: '2027-02-28' }), 'يناير – فبراير');
  assert.equal(R.gateWhen({ ...G, when: 'يناير، قبل السفر' }), 'يناير، قبل السفر');
  assert.equal(R.gateWhen({ ...G, when: 'يناير، قبل السفر', end: '2027-02-10' }), '10 فبراير', 'حُرّك الموعد فسقطت عبارة الخطة');
  assert.equal(R.gateWhen({}), '');
});

test('الاجتماع القادم وأول الدورة، قبل 12 يناير وبعده', () => {
  for (const [d, m, w] of [['2026-12-29', '2027-01-12', '2026-12-01'], ['2027-01-12', '2027-01-12', '2026-12-01'], ['2027-01-13', '2027-01-19', '2027-01-13'],
    ['2027-01-19', '2027-01-19', '2027-01-13'], ['2027-01-20', '2027-01-26', '2027-01-20'], ['2027-03-01', '2027-03-02', '2027-02-24']]) assert.deepEqual([R.nextMeeting(d), R.weekStart(d)], [m, w], d);
  assert.equal(R.updatedThisWeek('2027-01-05T09:00:00Z', '2027-01-11'), true, 'تحديث 5 يناير محسوب لأول اجتماع');
  assert.equal(R.updatedThisWeek('2027-01-05T09:00:00Z', '2027-01-13'), false);
  assert.equal(R.updatedThisWeek('2027-01-12T21:30:00Z', '2027-01-14'), true, 'منتصف الليل بتوقيت الرياض');
  assert.equal(R.updatedThisWeek(null, '2027-01-11'), false);
});

test('عدد الأعضاء: المنتظر لا يُحسب، والاكتمال من المقاعد وحدها', () => {
  const q = json('card-open.json').cards[0].reqs[0];
  assert.deepEqual(R.membersInfo(q), { needed: 3, filled: 3, fixed: 0, pending: 1, returned: 0, complete: true, have: 4, out: 0, blank: 0 });
  const e = (state, mine = true) => ({ state, mine });
  const r = { kind: 'members', needed: 3, filled: 1, entries: [e('confirmed'), e('proposed'), e('proposed')] };
  assert.equal(R.membersInfo(r).complete, false); assert.equal(R.reqOpen(r), false, 'سُمّي الكل والباقي على المكتب');
  assert.equal(R.reqOpen({ ...r, entries: [e('proposed')] }), true);
  assert.equal(R.reqOpen({ ...r, filled: 3, entries: [e('returned')] }), true, 'المُعاد يعود إليه');
  assert.equal(R.reqOpen({ ...r, filled: 3, entries: [e('returned', false)] }), false);
});

test('سجل الأنواع: كامل لكل نوع في القاعدة، وغير المعروف نص', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_118_plan_cards.sql', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(R.KINDS).sort(), [...[...sql.match(/CHECK \(kind IN \(([^)]+)\)\)/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]), 'place', 'docs'].sort(), 'أنواع v6_118 ومعها نوعا v6_119');
  for (const [k, v] of Object.entries(R.KINDS)) { for (const f of ['label', 'fills', 'done', 'office', 'goes']) assert.ok(v[f], k + '.' + f); for (const f of ['open', 'complete', 'status', 'rec', 'check', 'all']) assert.equal(typeof v[f], 'function', k + '.' + f); }
  for (const k of ['جديد', null, 'constructor']) { assert.equal(R.kindOf(k), R.KINDS.text); assert.equal(R.reqStatus({ kind: k }), 'لم يُسجَّل'); }
});

test('مواعيد مقترحة: يوم إلى ثلاثة، والاكتمال باختيار المكتب وحده', () => {
  const g = { id: 'g', start: '2027-02-01', end: '2027-02-28' }, q = { id: 'd', kind: 'dates', title: 'موعد الانعقاد', gate: 'g', entries: [] }, st = (entries, gate = g) => R.reqStatus({ ...q, entries }, gate);
  assert.equal(R.reqOpen(q), true); assert.equal(st([]), 'لم يُقترح يوم');
  const wait = [{ id: 'a', state: 'proposed', on: '2027-02-10', mine: true }]; assert.equal(st(wait), 'بانتظار المكتب'); assert.equal(R.reqOpen({ ...q, entries: wait }), false); assert.equal(R.reqComplete({ ...q, entries: wait }), false);
  const back = [{ ...wait[0], state: 'returned', reason: 'x' }]; assert.equal(st(back), 'أعادها المكتب'); assert.equal(R.reqOpen({ ...q, entries: back }), true);
  const yes = [{ ...wait[0], state: 'confirmed' }, { id: 'b', state: 'unchosen', on: '2027-02-12' }]; assert.equal(st(yes), 'الموعد 10 فبراير'); assert.equal(R.reqComplete({ ...q, entries: yes }), true); assert.equal(R.reqOpen({ ...q, entries: yes }), false);
  const out = [{ id: 'a', state: 'confirmed', value_on: '2027-03-20' }]; assert.equal(st(out), 'الموعد 20 مارس · خارج شهر الخطة'); assert.equal(R.datesInfo({ ...q, entries: out }, g).place, 'outside'); assert.equal(R.datesInfo({ ...q, entries: out }).place, 'none');
  assert.equal(R.gateWhen({ ...g, end: '2027-02-10' }, [{ ...q, entries: yes }]), '10 فبراير');
  assert.equal(R.gateWhen(g, [{ kind: 'dates', phase_id: 'g', entries: [{ state: 'confirmed', value_on: '2027-02-28' }] }]), '28 فبراير', 'آخر يوم في الشهر مثبّت');
  const err = (entries, req = q) => R.draftError({ ...R.newDraft(), entries }, '2027-01-11', [req])?.text || '';
  const d = (on, text) => ({ req: 'd', on, text });
  assert.equal(err({ a: d('2027-02-10', 'بعد العصر'), b: d('2027-02-11'), c: d('2027-02-12') }), ''); assert.match(err({ a: d('2027-02-10'), b: d('2027-02-11'), c: d('2027-02-12'), e: d('2027-02-13') }), /3 أيام على الأكثر/);
  assert.match(err({ x: d('2027-02-10') }, { ...q, entries: wait }), /مرتين/); assert.equal(err({ x: d('2027-02-10'), a: { req: 'd', remove: true } }, { ...q, entries: wait }), '');
  assert.match(err({ a: d('2027-01-10') }), /مضى/); assert.equal(err({ a: d('2027-01-11') }), ''); assert.match(err({ a: d('') }), /اختر/); assert.match(err({ a: d('2027-02-10', '0501234567') }), /جوال/);
});

test('قائمة أسماء: بالعدد، أو بقول صاحبها', () => {
  const q = { id: 'l', kind: 'list', title: 'قائمة الجهات' }, two = [{ id: '1', state: 'recorded', name: 'جهة أ' }, { id: '2', state: 'recorded', name: 'جهة ب' }], s = (x) => R.reqStatus({ ...q, ...x });
  assert.equal(s({}), 'لم يُسجَّل'); assert.equal(s({ needed: 2, entries: two.slice(1) }), '1 من 2'); assert.equal(s({ needed: 2, entries: two }), 'اكتملت القائمة: 2');
  assert.equal(s({ entries: two }), '2 حتى الآن'); assert.equal(R.reqOpen({ ...q, entries: two }), true); assert.equal(R.reqOpen({ ...q, entries: two, closed: true }), false); assert.equal(R.reqOpen({ ...q, entries: two, closed_at: 'x' }), false);
  assert.equal(R.reqComplete({ ...q, closed: true, entries: [] }), false);
  const err = (entries) => R.draftError({ ...R.newDraft(), entries }, '2027-01-11', [q])?.text || '';
  assert.equal(err({ a: { req: 'l', name: 'جهة' }, c: { req: 'l', closed: true } }), ''); assert.match(err({ a: { req: 'l', name: ' ' } }), /اكتب الاسم/); assert.match(err({ a: { req: 'l', name: 'جهة', text: 'a@b.co' } }), /بريد/);
});

test('البوابة التي في اليد، وما عليه، وما بعدها', () => {
  const card = { gates: [{ ...G, id: 'a' }, { ...G, id: 'b', name: 'تأسيسي', start: '2027-02-01', end: '2027-02-28' }],
    reqs: [{ id: '1', title: 'قائمة', kind: 'members', gate: 'a', needed: 6, filled: 0, entries: [] }, { id: '2', title: 'الموعد', kind: 'date', gate: 'b', entries: [] }, { id: '3', title: 'وثيقة', kind: 'text', gate: null, entries: [{ state: 'recorded' }] }] };
  let n = R.cardNow(card, '2027-01-05');
  assert.deepEqual([n.gate.id, n.due.map(x => x.id), n.next.text, n.next.when], ['a', ['1'], 'الموعد', 'فبراير']);
  card.gates[0].reported_on = '2027-01-05'; n = R.cardNow(card, '2027-01-05'); assert.equal(n.gate.id, 'b'); assert.deepEqual(n.due.map(x => x.id), ['1', '2']); assert.equal(n.next, null);
  assert.equal(R.planNext(card, '2027-01-05'), 'قائمة');
  card.gates[0].reported_on = null; card.reqs[1].kind = 'dates'; assert.deepEqual(R.cardNow(card, '2027-01-05').due.map(x => x.id), ['1', '2'], 'الأيام تُقترح والبوابة التي قبلها في اليد'); card.reqs[1].kind = 'date';
  card.gates[0].reported_on = null; card.reqs[1].entries = [{ state: 'returned', mine: true }]; assert.deepEqual(R.cardNow(card, '2027-01-05').due.map(x => x.id), ['1', '2'], 'المُعاد عليه الآن ولو كان لبوابة قادمة');
  assert.deepEqual(R.cardNow({}, '2027-01-05'), { gate: null, state: null, due: [], next: null });
});

test('آخر تحديث: السطر الفارغ يحدّث الوقت وحده، والقائمة تُكتب بعددها', () => {
  const at = (d) => `2027-01-${d}T08:00:00Z`;
  assert.equal(R.latestLine([]), null);
  assert.deepEqual(R.latestLine([{ at: at('05'), done: 'وصلت الدعوة' }, { at: at('07'), nothing: true }]), { text: 'وصلت الدعوة', at: at('07') });
  assert.equal(R.latestLine([{ at: at('07'), nothing: true }]).text, 'لا جديد');
  const recs = (...r) => R.latestLine([{ at: at('05'), recs: r }]).text;
  assert.equal(recs({ kind: 'members', title: 'قائمة الأعضاء', n: 3 }), 'سُجّل 3 أعضاء'); assert.equal(recs({ kind: 'members', title: 'ق', n: 1 }), 'سُجّل عضو واحد');
  assert.equal(recs({ kind: 'members', title: 'ق', stages: 1 }), 'حُدّثت حالة عضو');
  assert.equal(recs({ kind: 'date', title: 'انعقاد التأسيسي', on: '2027-02-10' }, { kind: 'text', title: 'وثيقة التأسيس' }), 'سُجّل انعقاد التأسيسي: 10 فبراير · سُجّل: وثيقة التأسيس');
  assert.equal(recs({ kind: 'dates', title: 'موعد الانعقاد', n: 3 }), 'اقتُرح 3 أيام: موعد الانعقاد'); assert.equal(recs({ kind: 'list', title: 'قائمة الجهات', n: 2 }), 'قائمة الجهات: سُجّل اسمان'); assert.equal(recs({ kind: 'list', title: 'قائمة الجهات', n: 1, closed: true }), 'اكتملت قائمة الجهات');
  assert.equal(recs({ kind: 'tick', title: 'التواصل', n: 0 }), 'أُلغي ما سُجّل: التواصل');
  assert.equal(R.latestLine([{ at: at('05'), gate_name: 'تجهيز', recs: [] }]).text, 'أُبلغ بإغلاق «تجهيز»');
});

test('العائق يبقى مفتوحاً حتى «لا عائق»؛ و«لا جديد» لا يغلقه', () => {
  const ups = [{ at: '1', blocker: 'لا مالك', blocker_with: 'manager' }, { at: '2', nothing: true }, { at: '3', done: 'x' }];
  assert.deepEqual(R.openBlocker(ups), { text: 'لا مالك', with: 'manager', withAr: 'مدير المحفظة', from: '', at: '1' });
  assert.equal(R.openBlocker([{ at: '1', blocker: 'خطاب', blocker_from: 'إدارة الجهة' }]).from, 'إدارة الجهة');
  assert.equal(R.openBlocker([...ups, { at: '4', no_blocker: true }]), null); assert.equal(R.openBlocker([]), null);
});

test('الجوال والبريد: العينات نفسها التي تفحصها القاعدة', () => {
  const c = json('contact-cases.json');
  for (const t of c.refused) assert.equal(R.hasContact(t), true, t);
  for (const t of c.allowed) assert.equal(R.hasContact(t), false, t);
  assert.equal(R.textError('ا'.repeat(300), 'تم'), ''); assert.match(R.textError('ا'.repeat(301), 'تم'), /أطول من 300/);
});

test('الاسم نفسه بكتابة مختلفة', () => {
  assert.ok(R.sameName('أحمد  الفاتح', 'احمد الفاتح')); assert.ok(R.sameName('سُميّة', 'سميه')); assert.ok(!R.sameName('', '')); assert.ok(!R.sameName('أحمد', 'أحمد علي'));
});

test('المسودة: ما جاء من الخطة ولم يُلمس لا يُحسب، ويُرسل مع غيره', () => {
  const d = R.newDraft('الانعقاد'); assert.ok(R.isEmptyCard(d)); assert.deepEqual(R.cardBody('k', d), { id: 'k' }); assert.ok(R.isEmptyCard(null));
  assert.deepEqual(R.cardBody('k', { ...d, done: ' تم ' }), { id: 'k', done: 'تم', next: 'الانعقاد' });
  assert.deepEqual(R.cardBody('k', { ...d, next: '' , done: 'x' }), { id: 'k', done: 'x' }, 'مسحها عمداً');
  assert.deepEqual(R.cardBody('k', { ...d, next: 'غيره' }), { id: 'k', next: 'غيره' });
  assert.deepEqual(R.cardBody('k', { ...R.newDraft(), block: 'yes', blocker: 'لا مالك', with: 'office', entries: { u: { req: 'r', name: 'عضو' } } }), { id: 'k', blocker: { text: 'لا مالك', with: 'office' }, entries: [{ id: 'u', req: 'r', name: 'عضو' }] });
  assert.equal(R.isEmptyCard({ ...R.newDraft(), block: 'yes' }), false, 'عائق بلا نص: يُسأل عنه ولا يُرسل «لا جديد»');
  const err = (x) => R.draftError({ ...R.newDraft(), ...x }, '2027-01-11')?.field;
  assert.equal(err({}), undefined); assert.equal(err({ block: 'yes' }), 'blocker'); assert.equal(err({ done: '0501234567' }), 'done');
  assert.equal(err({ gate: { id: 'g', on: '2027-01-12' } }), 'gate_on'); assert.equal(err({ gate: { id: 'g', on: '2027-01-11' } }), undefined);
});

test('المفتاح: الجسم نفسه بمفتاحه، وأي تغيير بمفتاح جديد', () => {
  let n = 0; const id = () => 'u' + ++n, d = { ...R.newDraft(), done: 'أ' }, rows = [{ id: 'k1', draft: d }, { id: 'k2', draft: null }];
  const a = R.sendBody(rows, null, id); assert.deepEqual(a, { key: 'u1', body: { key: 'u1', cards: [{ id: 'k1', done: 'أ' }, { id: 'k2' }] } });
  assert.equal(R.sendBody(rows, JSON.parse(JSON.stringify(a)), id).key, 'u1');
  assert.equal(R.sendBody([{ id: 'k1', draft: { ...d, done: 'ب' } }, rows[1]], a, id).key, 'u2');
  assert.equal(R.sendBody([rows[0]], a, id).key, 'u3');
});

test('كلمات المقعد كلمات المنصة نفسها', () => { for (const [k, v] of Object.entries(R.SEAT_WORDS)) assert.equal(SEAT_STATES[k].ar, v); });

test('البوابة المنقولة إلى شهر كامل آخر لا تعرض عبارة شهرها القديم', () => {
  const g = (m, when) => ({ id: 'g', start: `2027-0${m}-01`, end: m === 2 ? '2027-02-28' : '2027-03-31', when });
  assert.equal(R.gateWhen(g(2, 'فبراير، قبل رمضان')), 'فبراير، قبل رمضان'); assert.equal(R.gateWhen(g(3, 'فبراير، قبل رمضان')), 'مارس'); assert.equal(R.gateWhen(g(3, 'مارس، بعد العيد')), 'مارس، بعد العيد');
  for (const t of ['فبراير، قبل رمضان', 'فبراير، في رمضان']) assert.equal(R.gateWhen(g(2, t)), t);
  assert.equal(R.gateWhen(g(3, 'بعد العيد')), 'مارس', 'عبارة لا تسمّي الشهر لا تحل محله');
  assert.equal(R.gateWhen(g(3, 'يشمل ورشة')), 'مارس', 'وصف وليس موعداً'); assert.equal(R.gateWhen(g(3, 'ممارسة وتدريب')), 'مارس');
  const long = (when) => R.gateWhen({ id: 'x', start: '2027-02-01', end: '2027-03-31', when });
  assert.equal(long('فبراير، قبل رمضان'), 'فبراير – مارس', 'امتدت إلى مارس فسقطت عبارة فبراير'); assert.equal(long('فبراير ومارس'), 'فبراير ومارس');
  assert.equal(R.gateWhen(g(2, 'فبراير ومارس')), 'فبراير', 'قُصرت فسقطت العبارة');
});
test('يوم حدث لا يكون قادماً، ويوم مُسوّد بعد اختيار المكتب لا يحبس البطاقة', () => {
  const T = '2027-01-05', err = (req, e) => R.draftError({ ...R.newDraft(), entries: { x: { req: 'r', ...e } } }, T, [{ id: 'r', entries: [], ...req }])?.text;
  assert.equal(err({ kind: 'date' }, { on: '2027-01-06' }), 'اليوم لم يأتِ بعد'); assert.equal(err({ kind: 'date' }, { on: T }), undefined);
  const chosen = { kind: 'dates', entries: [{ id: 'a', state: 'confirmed', on: '2027-02-10' }] }; assert.equal(err(chosen, { on: '2027-02-10' }), undefined); assert.equal(err(chosen, { on: '2027-01-01' }), undefined);
});
test('أيام أعادها المكتب ولم تُعدَّل لا تُحسب من الثلاثة، وما اقترحه غيره منها لا يظهر', () => {
  const back = (id, mine) => ({ id, state: 'returned', on: '2027-02-0' + id, mine }), day = (n) => ({ req: 'r', on: '2027-02-1' + n });
  const req = { id: 'r', kind: 'dates', entries: [back('1', true), back('2', true), back('3', false)] }, d = (n) => ({ ...R.newDraft(), entries: Object.fromEntries(Array.from({ length: n }, (_, i) => ['n' + i, day(i)])) });
  assert.deepEqual(R.reqRows(req, null).map(e => e.id), ['1', '2']); assert.equal(R.draftError(d(3), '2027-01-05', [req]), null); assert.match(R.draftError(d(4), '2027-01-05', [req]).text, /3 أيام/);
});

/* ─── v6.119: بطاقة المالك ─── */
const T = '2027-01-05', GA = { id: 'ga', name: 'تجهيز', start: '2027-01-01', end: '2027-01-31', status: 'not_started' }, GB = { id: 'gb', name: 'انعقاد', start: '2027-02-01', end: '2027-02-28', status: 'not_started' }, GC = { id: 'gc', name: 'المشروع', start: '2027-04-01', end: '2027-04-30', status: 'not_started' };
const q = (id, kind, x = {}) => ({ id, kind, title: id, gate: 'gb', offer: null, entries: [], ...(kind === 'members' ? { needed: 3, filled: 0, fixed: 0 } : {}), ...x });
const e = (id, state, x = {}) => ({ id, state, mine: true, ...x });
const council = (x = {}) => ({ id: 'k', name: 'براند', type: 'brand', head: { who: 'المسؤول', partner: null, return_on: null }, gates: [GA, GB, GC], mine_at: null, updates: [],
  reqs: [q('m', 'members', { title: 'أعضاء المجلس التأسيسي', gate: 'ga' }), q('d', 'dates'), q('p', 'place'), q('o', 'docs'), q('t', 'text', { title: 'وثيقة التشغيل', gate: 'gc' })], ...x });
const secs = (c, rows = {}, upd = null, today = T) => R.sections(c, rows, upd, today), byKey = (c, k, rows, upd, today) => secs(c, rows, upd, today).find(s => s.key === k);

test('أقسام الورقة: خمسة بالترتيب وكلها عليه الآن، وما بعدها «لاحقاً» بلا رقم', () => {
  const s = secs(council());
  assert.deepEqual(s.filter(x => x.n).map(x => [x.n, x.title]), [[1, 'التاريخ'], [2, 'الوقت والمكان'], [3, 'أعضاء المجلس'], [4, 'الوثائق'], [5, 'العائق']]);
  assert.deepEqual(s.filter(x => !x.n).map(x => x.key), ['t'], 'نص لبوابة بعيدة ليس عليه الآن'); assert.deepEqual(R.cardNow(council(), T).due.map(r => r.id), ['m', 'd', 'p', 'o']);
  assert.deepEqual(R.progress(s), { done: 0, all: 5 }); assert.ok(s.every(x => x.state === 'empty' && x.words === 'فارغ'));
  const back = council(); back.reqs[4].entries = [e('1', 'returned', { text: 'x', reason: 'ناقص' })]; assert.equal(byKey(back, 't').n, 5, 'المُعاد يخرج من «لاحقاً»');
  const project = council({ reqs: [q('d', 'dates', { gate: 'gc' }), q('p', 'place', { gate: 'gb' })] }); assert.deepEqual(secs(project).map(x => [x.key, x.n]), [['place', 1], ['block', 2], ['d', null]], 'بلا أعضاء: قاعدة البوابة كما كانت');
  const two = council(); two.reqs.push(q('m2', 'members', { title: 'أعضاء المجلس الفقهي', gate: 'gc' })); assert.deepEqual(byKey(two, 'members').reqs.map(r => r.id), ['m', 'm2'], 'مجلسان في قسم واحد ولو بعد بوابتين');
});

test('حالات القسم بكلماتها، أول ما ينطبق', () => {
  const c = council({ reqs: [q('p', 'place', { gate: 'ga' }), q('x', 'decision', { gate: 'ga' })] }), w = (k, entries, rows) => { const i = k === 'place' ? 0 : 1; c.reqs[i].entries = entries; return byKey(c, k, rows).words; };
  assert.equal(w('place', []), 'فارغ'); assert.equal(w('place', [], { a: { req: 'p', time: '7' } }), 'محفوظ في جهازك'); assert.equal(w('place', [e('a', 'recorded', { time: '7' })]), 'عند المكتب'); assert.equal(w('place', [e('a', 'recorded', { time: '7', ok: true })]), 'أكّده المكتب');
  assert.equal(w('place', [e('a', 'returned', { time: '7', reason: 'أي قاعة؟' })]), 'أُعيد بسبب: أي قاعة؟'); assert.equal(w('place', [e('a', 'returned', { time: '7', reason: 'أي قاعة؟' })], { a: { req: 'p', text: 'الكبرى' } }), 'محفوظ في جهازك', 'صُحّح ولم يُرسل');
  assert.equal(w('x', [e('a', 'recorded', { choice: 'waiting' })]), 'لم يُقرَّر بعد'); assert.equal(byKey(c, 'x').done, false);
  assert.equal(w('x', [e('a', 'recorded', { choice: 'accepted', on: '2027-01-02' })]), 'عند المكتب'); assert.equal(w('x', [e('a', 'recorded', { text: 'جواب قديم' })]), 'عند المكتب');
});

test('عدّ الأعضاء: المعتذر والمُعاد لا يُحسبان، وما عيّنه المكتب يُحسب، ولا يُطلب سابع', () => {
  const r = (x) => q('m', 'members', { needed: 6, ...x }), m = (x, rows) => { const y = r(x), i = R.membersInfo(y, R.reqRows(y, { entries: rows || {} })); return [i.have, i.blank, i.complete]; };
  const sent = (n, x) => Array.from({ length: n }, (_, i) => e('s' + i, 'proposed', { name: 'عضو مثال', stage: 'agreed', ...x }));
  assert.deepEqual(m({ entries: sent(6) }), [6, 0, false]); assert.deepEqual(m({ entries: [...sent(5), e('z', 'proposed', { name: 'معتذر', stage: 'declined' })] }), [5, 1, false], 'اعتذار واحد يفتح سطراً واحداً');
  assert.deepEqual(m({ filled: 4 }), [4, 2, false], 'أربعة مقاعد من المكتب: سطران فارغان');
  assert.deepEqual(m({ filled: 6, entries: [e('c', 'confirmed', { name: 'عضو', stage: 'declined' })] }), [5, 1, false], 'اعتذر بعد التأكيد'); assert.equal(R.membersInfo(r({ filled: 6, entries: [e('c', 'confirmed', { stage: 'declined' })] })).out, 1);
  assert.deepEqual(m({ entries: [...sent(5), e('z', 'returned', { name: 'اسم', mine: false })] }), [5, 1, false], 'مُعاد زميله لا يُحسب');
  assert.deepEqual(m({ entries: [...sent(5), e('z', 'returned', { name: 'اسم' })] }), [5, 0, false], 'مُعاده هو يُصحَّح في مكانه'); assert.deepEqual(m({ entries: [...sent(5), e('z', 'returned', { name: 'اسم' })] }, { z: { req: 'm', name: 'الاسم كاملاً' } }), [6, 0, false]);
  assert.deepEqual(m({ entries: sent(5) }, { n: { req: 'm', name: 'أ' } }), [5, 0, false], 'اسم لم يكتمل: لا يُحسب ولا يفتح سطراً ثانياً');
  const c = council(); c.reqs[0].needed = 6; c.reqs[0].entries = [...sent(5, { mine: false }), e('z', 'returned', { name: 'اسم', mine: false })]; const s = byKey(c, 'members'); assert.deepEqual([s.done, s.state, s.words], [false, 'office', 'عند المكتب · 5 من 6']);
  c.reqs[0].entries = []; assert.equal(R.reqOpen(c.reqs[0]), true); c.reqs[0].entries = sent(6); assert.equal(byKey(c, 'members').words, 'عند المكتب'); assert.equal(R.reqOpen(c.reqs[0]), false);
});

test('تغيّر اليوم المقترح: يُسأل من جديد، وجواب بلا offer لا يتغيّر', () => {
  const d = (x, offer = '2027-02-11') => { const c = council(); c.reqs[1] = q('d', 'dates', { offer, entries: [e('a', 'proposed', x)] }); return byKey(c, 'dates'); };
  const old = d({ on: '2027-02-04', offer: '2027-02-04' }); assert.deepEqual([old.moved, old.state, old.done], [true, 'empty', false]);
  assert.equal(d({ on: '2027-02-04' }).state, 'office', 'بلا offer'); assert.equal(d({ on: '2027-02-11', offer: '2027-02-04' }).moved, false, 'اختار اليوم الجديد من قبل'); assert.equal(d({ on: '2027-02-04', offer: '2027-02-11' }).moved, false, 'أصرّ على يومه'); 
  /* سُحب المقترح (v6_120): قبوله له يُسأل عنه من جديد، ما لم يمضِ يومه. ويوم مضى يخفيه الخادم وحده ليس سحباً */
  assert.equal(d({ on: '2027-02-04', offer: '2027-02-04' }, null).moved, true, 'سُحب'); assert.equal(d({ on: '2027-02-09', offer: '2027-02-04' }, null).moved, false, 'يومه هو'); assert.equal(d({ on: '2027-02-04' }, null).moved, false, 'بلا مقترح من الأصل'); assert.equal(d({ on: '2026-12-02', offer: '2026-12-02' }, null).moved, false, 'مضى');
  const gone = q('d', 'dates', { offer: null, entries: [e('a', 'proposed', { on: '2027-02-04', offer: '2027-02-04' })] }), kept = gone.entries[0];
  assert.equal(R.movedDay(gone, kept, '2027-02-04'), true); assert.equal(R.movedDay(gone, null, '2027-02-05'), false);
  assert.equal(R.sameAnswer(gone, { on: '2027-02-04' }, kept), false, 'كتب اليوم نفسه بعد السحب: جواب جديد'); assert.equal(R.wireRow(gone, { id: 'a', on: '2027-02-04' }, kept).offer, ''); assert.equal(R.wireRow(gone, { id: 'a', text: 'عصراً' }, kept).offer, '2027-02-04');
  const c = council(); c.reqs[1] = q('d', 'dates', { offer: '2027-02-11', entries: [e('a', 'proposed', { on: '2027-02-04', offer: '2027-02-04' })] }); assert.ok(R.cardNow(c, T).due.some(r => r.id === 'd'), '«عليه الآن» عند المكتب مثله');
  assert.equal(byKey(c, 'dates', { a: { req: 'd', on: '2027-02-04', offer: '2027-02-11' } }).state, 'device');
});

test('سطر الإرسال: الجديد بما مُلئ، والمحفوظ بكل حقوله، والفارغ يُمسح', () => {
  const P = q('p', 'place'), M = q('m', 'members'), O = q('o', 'docs'), D = q('d', 'dates', { offer: '2027-02-11' }), X = q('x', 'decision');
  assert.deepEqual(R.wireRow(P, { id: 'a', time: ' 7 ', text: '' }), { id: 'a', req: 'p', time: '7' });
  assert.deepEqual(R.wireRow(P, { id: 'a', time: '' }, e('a', 'recorded', { time: '7', text: 'القاعة' })), { id: 'a', req: 'p', time: '', text: 'القاعة' });
  assert.deepEqual(R.wireRow(O, { id: 'a', on: '' }, e('a', 'recorded', { text: 'المكتب', on: '2027-02-01' })), { id: 'a', req: 'o', text: 'المكتب', on: '' });
  assert.deepEqual(R.wireRow(M, { id: 'a', name: 'عضو مثال', org: 'جهة', stage: '' }), { id: 'a', req: 'm', name: 'عضو مثال', org: 'جهة' });
  assert.deepEqual(R.wireRow(M, { id: 'a', stage: 'declined' }, e('a', 'confirmed', { name: 'عضو', title: 'رئيس' })), { id: 'a', req: 'm', stage: 'declined' });
  assert.deepEqual(R.wireRow(M, { id: 'a', stage: 'agreed' }, e('a', 'returned', { name: 'عضو', title: 'رئيس', org: 'جهة' })), { id: 'a', req: 'm', name: 'عضو', title: 'رئيس', org: 'جهة', stage: 'agreed' }, 'المُعاد كاملاً، والصفة التي لا تُعرض تبقى');
  assert.equal(R.wireRow(D, { id: 'a', on: '2027-02-04' }).offer, '2027-02-11'); const was = e('a', 'proposed', { on: '2027-02-04', offer: '2027-02-04' });
  assert.deepEqual(R.wireRow(D, { id: 'a', text: 'عصراً' }, was), { id: 'a', req: 'd', on: '2027-02-04', text: 'عصراً', offer: '2027-02-04' }, 'الوقت وحده يُبقي ما وافق عليه'); assert.equal(R.wireRow(D, { id: 'a', on: '2027-02-04', offer: '2027-02-11' }, was).offer, '2027-02-11'); assert.equal(R.wireRow(D, { id: 'a', on: '2027-02-09' }, was).offer, '2027-02-11');
  const { offer: _, ...D118 } = D; assert.ok(!('offer' in R.wireRow(D118, { id: 'a', on: '2027-02-04' })), 'قاعدة قبل v6_119');
  const wait = e('a', 'recorded', { choice: 'waiting', on: '2026-12-20', text: 'ملاحظة' }); assert.equal(R.wireRow(X, { id: 'a', choice: 'accepted' }, wait).on, '', 'يوم «لم يُقرَّر بعد» ليس يوم القرار'); assert.equal(R.wireRow(X, { id: 'a', choice: 'waiting', on: '2027-01-01' }).on, undefined);
  assert.equal(R.reqRows({ ...X, entries: [wait] }, { entries: { a: { req: 'x', choice: 'accepted' } } })[0].on, '', 'ولا يُعرض في حقله'); assert.equal(R.wireRow(X, { id: 'a', text: 'غيرها' }, e('a', 'recorded', { choice: 'accepted', on: '2027-01-02' })).on, '2027-01-02');
  assert.deepEqual(R.wireRow(X, { id: 'a', choice: 'accepted', on: '2027-01-02' }, e('a', 'recorded', { text: 'جواب قديم' })), { id: 'a', req: 'x', choice: 'accepted', on: '2027-01-02', text: '' }, 'النص القديم لا يصير ملاحظة');
  assert.deepEqual(R.wireRow(X, { id: 'a', text: 'جواب' }), { id: 'a', req: 'x', text: 'جواب' }); assert.deepEqual(R.wireRow(P, { id: 'a', remove: true }), { id: 'a', req: 'p', remove: true }); assert.deepEqual(R.wireRow(q('l', 'list'), { id: 'closed', closed: true }), { req: 'l', closed: true });
  assert.equal(R.sameAnswer(D, { on: '2027-02-04' }, was), true); assert.equal(R.sameAnswer(D, { on: '2027-02-04', offer: '2027-02-11' }, was), false, 'الإصرار على اليوم السابق جواب جديد'); assert.equal(R.sameAnswer(P, { time: '7 ' }, e('a', 'recorded', { time: '7', text: 'x' })), true); assert.equal(R.sameAnswer(P, { remove: true }, null), true);
});

test('أخطاء السطور بنصوصها', () => {
  const er = (kind, row, x) => R.rowError(q('r', kind, x), row, T);
  assert.equal(er('dates', { on: '' }, { offer: '2027-02-04' }), 'اختر اليوم البديل، أو اختر «المقترح مناسب»'); assert.equal(er('dates', { on: '' }), 'اختر اليوم المقترح');
  assert.equal(er('place', { time: ' ' }), 'اكتب الوقت أو المكان'); assert.equal(er('docs', {}), 'اكتب من يجهّز الوثائق أو متى تكون جاهزة'); assert.match(er('docs', { on: '2027-01-04' }), /جاهزة مضى/); assert.equal(er('docs', { on: T }), ''); assert.equal(er('docs', { on: '2036-01-01' }), 'راجع سنة جاهزية الوثائق');
  assert.equal(er('decision', { choice: '' }), 'اختر القرار'); assert.equal(er('decision', { choice: 'accepted' }), 'اختر يوم القرار'); assert.equal(er('decision', { choice: 'declined', on: '2027-01-06' }), 'يوم القرار لم يأتِ بعد'); assert.equal(er('decision', { choice: 'accepted', on: '2025-12-31' }), 'راجع سنة القرار'); assert.equal(er('decision', { choice: 'waiting' }), '');
  assert.match(er('members', { name: 'عضو مثال', org: 'ج'.repeat(81) }), /«الجهة» أطول من 80/); assert.match(er('place', { time: '0501234567' }), /«الوقت»/);
  const three = [1, 2, 3].map(i => e('o' + i, 'proposed', { on: '2027-02-0' + i, mine: false })), rows = { a: { req: 'd', on: '2027-02-01' } };
  assert.equal(R.draftError({ ...R.newDraft(), entries: rows }, T, [q('d', 'dates', { entries: three })]), null, 'بعد v6_119 لكل شخص أيامه'); const { offer: _, ...d118 } = q('d', 'dates', { entries: three }); assert.match(R.draftError({ ...R.newDraft(), entries: rows }, T, [d118]).text, /3 أيام/);
  const c = council(); assert.deepEqual(R.cardError(c, { a: { req: 'm', org: 'جهة' } }, null, T), { req: 'm', id: 'a', text: 'اكتب اسم العضو' }); assert.equal(R.cardError(c, {}, { block: 'yes', blocker: 'x', from: '0501234567' }, T).field, 'from'); assert.equal(R.cardError(c, {}, null, T), null);
  assert.deepEqual(R.cardBody('k', { ...R.newDraft(), block: 'yes', blocker: 'خطاب', from: 'الجهة' }).blocker, { text: 'خطاب', from: 'الجهة' });
});

/* بطاقة أُجيب عن أقسامها كلها عند المكتب */
const full = (x = {}) => { const c = council({ mine_at: '2027-01-05T08:00:00Z', updates: [{ at: '2027-01-05T08:00:00Z', mine: true, no_blocker: true }], ...x }); c.reqs[0].filled = 3; c.reqs[1].entries = [e('1', 'proposed', { on: '2027-02-04' })]; c.reqs[2].entries = [e('2', 'recorded', { time: '7' })]; c.reqs[3].entries = [e('3', 'recorded', { text: 'المكتب' })]; return c; };
const row = (c, rows = {}, upd = null, today = T) => ({ card: c, secs: R.sections(c, rows, upd, today), rows, upd, unsent: !!Object.keys(rows).length || !!upd });

test('الدليل: الترتيب، والمكتملة غير المرسلة بعد المُعادة، والأسبوع الجديد لا يعيد فتح الأقسام', () => {
  const g = (...l) => R.guide(l, T).map(x => [x.id, x.reason]), id = (c, x) => ({ ...c, id: x });
  const back = id(full(), 'back'); back.reqs[2].entries = [e('2', 'returned', { time: '7', reason: 'x' })];
  const ready = id(full(), 'send'); ready.reqs[2].entries = []; const moved = id(full(), 'moved'); moved.reqs[1] = q('d', 'dates', { offer: '2027-02-11', entries: [e('1', 'proposed', { on: '2027-02-04', offer: '2027-02-04' })] });
  const list = [row(id(full(), 'done')), row(id(full({ mine_at: null }), 'week')), row(id(council(), 'fill')), row(moved), row(ready, { a: { req: 'p', time: '7' } }), row(back)];
  assert.deepEqual(g(...list), [['back', 'back'], ['send', 'send'], ['moved', 'moved'], ['fill', 'fill'], ['week', 'week'], ['done', 'done']]);
  const [b, s, m, f, w, d] = R.guide(list, T); assert.deepEqual([b.line, b.button, b.sec, b.when], ['أُعيد إليك: الوقت والمكان', 'صحّحه', 'place', 'حتى الثلاثاء 12 يناير']); assert.deepEqual([s.line, s.button], ['اكتملت ولم تُرسل', 'راجعها وأرسلها']); assert.deepEqual([m.line, m.button], ['تغيّر اليوم المقترح', 'أجب عنه']); assert.deepEqual([f.line, f.button, f.sec], ['المطلوب الآن: التاريخ', 'ابدأ', 'dates']); assert.equal(w.button, 'اكتب التحديث'); assert.deepEqual([d.line, d.when, d.button], ['لا شيء عليك الآن', '', '']);
  const noBlock = council(); noBlock.reqs = noBlock.reqs.slice(1, 2).concat(council().reqs.slice(0, 1)); noBlock.reqs[1].filled = 3; { const x = R.guide([row(noBlock, { a: { req: 'd', on: '2027-02-04' } })], T)[0]; assert.deepEqual([x.reason, x.sec, x.ask], ['fill', 'block', 'هل يمنعك شيء، أو لا عائق؟'], 'العائق الذي لم يُجب عنه قبل الإرسال'); assert.equal(R.guide([row(noBlock, { a: { req: 'd', on: '2027-02-04' } }, { block: 'no' })], T)[0].line, 'اكتملت ولم تُرسل'); }
  const asks = full({ updates: [] }); assert.deepEqual([R.guide([row(asks)], T)[0].reason, R.guide([row(asks)], T)[0].sec], ['fill', 'block'], 'العائق يُسأل عنه آخراً'); asks.reqs[2].entries = []; assert.equal(R.guide([row(asks)], T)[0].sec, 'place');
  const week = full(), W = '2027-01-14', r = R.guide([row(week, {}, null, W)], W)[0]; assert.equal(r.reason, 'week'); assert.deepEqual(R.progress(R.sections(week, {}, null, W)), { done: 5, all: 5 });
  assert.equal(R.guide([row(council(), { a: { req: 'p', time: '7' } })], T)[0].button, 'أكمل');
});

test('الدليل: «لم يُقرَّر بعد» يُسأل عنه مرة في الأسبوع، واليوم الفائت أولاً', () => {
  const c = full(); c.reqs.push(q('x', 'decision', { title: 'اعتماد النموذج', gate: 'ga', entries: [e('9', 'recorded', { choice: 'waiting' })] }));
  assert.equal(R.guide([row(c)], T)[0].reason, 'done'); const g = R.guide([row(c, {}, null, '2027-01-14')], '2027-01-14')[0]; assert.deepEqual([g.reason, g.line, g.sec], ['fill', 'هل صدر القرار؟ اعتماد النموذج', 'x']); assert.deepEqual(R.progress(secs(c)), { done: 5, all: 6 });
  { const x = R.guide([row(c, { n: { req: 'p', time: '8' } })], T)[0]; assert.equal(x.reason, 'send', 'القرار المنتظر لا يحبس الإرسال'); assert.doesNotMatch(x.line + x.ask, /اكتمل/); assert.match(x.ask, /بقي قرار لم يصدر بعد/); }
  { const x = R.guide([row(c)], T)[0]; assert.equal(x.ask, 'بقي قرار لم يصدر بعد.'); assert.deepEqual([x.full, x.wait, x.rest, x.left], [false, true, [], 'بقي قرار لم يصدر بعد']); }
  const a = { ...council(), id: 'a' }, b = { ...council({ head: { who: null, partner: null, return_on: '2027-01-03' } }), id: 'b' }, n = { ...council({ head: { who: null, partner: null, return_on: '2027-01-08' } }), id: 'n' }, z = { ...council(), id: 'z' };
  assert.deepEqual(R.guide([row(a), row(z, { a: { req: 'p', time: '7' } }), row(n), row(b)], T).map(x => x.id), ['b', 'n', 'z', 'a'], 'الفائت، ثم الأقرب، ثم ما بدأه'); assert.equal(R.guide([row(b)], T)[0].when, 'فات موعده الأحد 3 يناير');
});

/* ─── مراجعة 704ffd5: الدليل يقرر وحده ماذا يُطلب ولماذا ─── */
const ask = (c, rows, upd, today = T) => R.guide([row(c, rows, upd, today)], today)[0];
test('«حتى» ليوم الإعادة نفسه، واليوم نفسه «اليوم» وليس فائتاً (15، 22)', () => {
  const c = (d) => council({ head: { who: null, partner: null, return_on: d } }); assert.equal(ask(c('2027-01-20')).when, 'حتى الأربعاء 20 يناير'); assert.deepEqual([ask(c(T)).when, ask(c(T)).late, R.headOf(c(T), T).dayLabel, R.headOf(c(T), T).day], ['اليوم، الثلاثاء 5 يناير', false, 'تُعاد في', T]);
});
test('التحديث الأسبوعي للاجتماع القادم لا ليوم الإعادة، وما وصل فللذي بعده (20)', () => {
  const x = { head: { who: null, partner: null, return_on: '2027-02-10' }, mine_at: '2027-01-14T08:00:00Z' }, c = full(x); let g = ask(c, {}, null, '2027-01-14'); assert.deepEqual([g.reason, g.day], ['done', '2027-01-26'], 'تحديث هذا الأسبوع وصل');
  g = ask(c, {}, null, '2027-01-21'); assert.deepEqual([g.reason, g.day, g.when], ['week', '2027-01-26', 'حتى الثلاثاء 26 يناير']); assert.deepEqual([ask(c, {}, null, '2027-01-26').when, ask(c, {}, null, '2027-01-26').late], ['اليوم، الثلاثاء 26 يناير', false]);
  const past = full({ ...x, head: { ...x.head, return_on: '2027-01-08' } }), h = R.headOf(past, '2027-01-14'); assert.deepEqual([h.dayLabel, h.day], ['التحديث القادم', '2027-01-26'], 'الرأس واللوحة بيوم واحد');
});
test('السؤال عن المطلوب المفتوح لا الأول، وباسمه إن كانا اثنين (18)', () => {
  const two = (second) => { const c = full(); c.reqs[1] = q('d', 'dates', { title: 'الأول', offer: '2027-02-04', entries: [e('1', 'proposed', { on: '2027-02-04', offer: '2027-02-04' })] }); c.reqs.push(q('d2', 'dates', { title: 'الثاني', offer: '2027-02-18', ...second })); return ask(c); };
  let g = two({}); assert.deepEqual([g.req, g.ask], ['d2', 'الثاني: هل يناسبك الخميس 18 فبراير 2027؟']); g = two({ entries: [e('2', 'proposed', { on: '2027-02-11', offer: '2027-02-11' })] }); assert.deepEqual([g.reason, g.req, g.ask], ['moved', 'd2', 'الثاني: هل يناسبك الخميس 18 فبراير 2027؟']);
  const m = full(); m.reqs.push(q('m2', 'members', { title: 'المجلس الفقهي', needed: 6, filled: 1 })); assert.match(ask(m).ask, /^المجلس الفقهي: سجّلت 1 من 6/); const one = council({ reqs: [q('d', 'dates', { offer: '2027-02-04' })] }); assert.equal(ask(one).ask, 'هل يناسبك الخميس 4 فبراير 2027؟', 'وحده بلا اسم');
  const { offer: _, ...old } = q('m', 'members'); assert.doesNotMatch(ask(council({ reqs: [old] })).ask, /الجهة/, 'قبل v6_119 لا حقل للجهة');
});
test('جواب يُرد: الدليل يقول السبب (10)', () => {
  const g = ask(council(), { a: { req: 'p', time: '7', text: 'القاعة 0551234567' } }); assert.deepEqual([g.reason, g.sec, g.req, g.button, g.ask], ['bad', 'place', 'p', 'صحّحه', 'لا تكتب رقم جوال أو بريداً في «المكان»']); assert.equal(g.err.id, 'a');
  assert.equal(ask(council(), { a: { req: 'o', text: 'المكتب', on: '2027-01-02' } }).reason, 'bad'); const w = ask(council(), {}, { done: 'اتصل 0551234567', block: null }); assert.deepEqual([w.reason, w.sec, w.title], ['bad', null, 'تحديث الأسبوع']); assert.equal(ask(council(), {}, { done: '', block: 'yes', blocker: '' }).sec, 'block');
});
test('قائمة بلا عدد: يُقال كيف تكتمل (11)', () => {
  const l = (x, rows) => ask(council({ updates: [{ at: '2027-01-05T08:00:00Z', mine: true, no_blocker: true }], reqs: [q('l', 'list', { title: 'الجهات', gate: 'ga', ...x })] }), rows), n = (k) => Array.from({ length: k }, (_, i) => e('n' + i, 'recorded', { name: 'جهة ' + i }));
  assert.equal(l({}).ask, 'اكتب الأسماء.'); assert.equal(l({ entries: n(3) }).ask, 'سجّلت 3 أسماء. أضف غيرها، أو اضغط «اكتملت القائمة».'); assert.equal(l({ entries: n(2), needed: 5 }).ask, 'سجّلت 2 من 5. اكتب الباقي.'); assert.equal(l({ entries: n(3) }, { closed: { req: 'l', closed: true } }).reason, 'send');
});
test('ما بقي في البطاقة بأسماء أقسامه (8)', () => { const c = council(); c.reqs[1].entries = [e('1', 'proposed', { on: '2027-02-04' })]; c.reqs[2].entries = [e('2', 'recorded', { time: '7' })]; assert.equal(ask(c).left, 'بقي في هذه البطاقة: الأعضاء، الوثائق، العائق'); assert.deepEqual([ask(full()).left, ask(full()).full], ['', true]); });
test('قواعد بلا فحص من قبل (22): بعض المؤكد ليس «أكّده المكتب»، والرأس لغير المحسوم، ولا مسؤول بدل الفارغ، ويوم باقٍ بعد اختيار المكتب', () => {
  const c = council(); c.reqs[0].entries = [e('1', 'confirmed', { name: 'عضو أول' }), e('2', 'proposed', { name: 'عضو ثان' }), e('3', 'proposed', { name: 'عضو ثالث' })]; c.reqs[0].filled = 1; assert.deepEqual([byKey(c, 'members').state, byKey(c, 'members').words], ['office', 'عند المكتب']);
  const d = council(); d.reqs[1] = q('d', 'dates', { entries: [e('1', 'confirmed', { on: '2027-02-10' })] }); d.reqs.push(q('d2', 'dates', { offer: '2027-02-18' })); assert.deepEqual([R.headOf(d, T).dateLabel, R.headOf(d, T).date], ['التاريخ', 'd: 10 فبراير · d2: 18 فبراير (مقترح)'].map((x, i) => i ? x.replace(/ (?!·|d2)/g, '\u00a0').replace('·\u00a0', '· ') : x));
  assert.equal(R.headOf(council({ owner: 'مالك البراند', head: { who: null, partner: null, return_on: null } }), T).who, '');
  const x = council({ reqs: [q('d', 'dates', { entries: [e('1', 'confirmed', { on: '2027-02-10' })] })] }); assert.equal(R.cardError(x, { z: { req: 'd', on: '2026-12-01' } }, null, T), null); assert.equal(R.draftError({ ...R.newDraft(), entries: { z: { req: 'd', on: '2026-12-01' } } }, T, x.reqs), null);
});

test('الرأس: يوم واحد للبطاقة، والتاريخ باسمه، ولا خانة فارغة', () => {
  const h = (x, today = T) => R.headOf(council(x), today), head = (x) => ({ head: { who: 'المسؤول', partner: null, return_on: null, ...x } });
  assert.deepEqual([h().who, h().dateLabel, h().date, h().partner, h().dayLabel, h().day, h().late], ['المسؤول', 'شهر الخطة', 'فبراير 2027', '', 'تُعاد في', '2027-01-12', false]);
  const reqs = council().reqs; reqs[1] = q('d', 'dates', { offer: '2027-02-04' }); assert.deepEqual([h({ reqs }).dateLabel, h({ reqs }).date], ['التاريخ المقترح', 'الخميس 4 فبراير 2027']);
  reqs[1] = q('d', 'dates', { entries: [e('1', 'confirmed', { on: '2027-02-10' })] }); assert.deepEqual([h({ reqs }).dateLabel, h({ reqs }).date], ['التاريخ', 'الأربعاء 10 فبراير 2027']);
  assert.equal(h({ gates: [GA, { ...GB, end: '2027-02-10' }] }).dateLabel, 'موعد الخطة'); assert.equal(h({ gates: [] }).date, '');
  assert.deepEqual([h(head({ return_on: '2027-01-20' })).day, h(head({ return_on: '2027-01-20' })).dayLabel], ['2027-01-20', 'تُعاد في']); assert.deepEqual([h(head({ return_on: '2027-01-03' })).dayLabel, h(head({ return_on: '2027-01-03' })).late], ['فات موعد الإعادة', true]);
  assert.equal(R.headOf(full(head({ return_on: '2027-01-03' })), T).dayLabel, 'التحديث القادم', 'لا شيء مفتوح: الموعد الفائت لا يُذكر');
  const two = [...council().reqs, q('m2', 'members', { title: 'أسماء المجلس الفقهي' })]; assert.equal(h({ reqs: two }).partner, 'مجلسان: التأسيسي والفقهي'); two[5].title = 'أعضاء المجلس'; assert.equal(h({ reqs: two }).partner, 'مجلسان'); assert.equal(h({ reqs: two, ...head({ partner: 'جهة شريكة' }) }).partner, 'جهة شريكة');
  const { head: _, ...old } = council({ owner: 'مالك البراند' }); assert.equal(R.headOf(old, T).who, 'مالك البراند', 'قبل v6_119');
  const c = council(head({ return_on: '2027-01-20' })); assert.equal(R.guide([row(c)], T)[0].day, R.headOf(c, T).day, 'الرأس والدليل بيوم واحد');
});

test('الرأس وفيه موعدان: كل مجلس بيومه وحاله، نصاً وبيانات، ولا يُنسب يوم مجلس إلى آخر', () => {
  const NB = /\u00a0/g, two = (a, b, x = {}) => R.headOf(council({ reqs: [q('m', 'members', { title: 'أعضاء المجلس التأسيسي' }), q('m2', 'members', { title: 'أعضاء المجلس الفقهي' }), q('d', 'dates', { title: 'موعد المجلس التأسيسي', ...a }), q('d2', 'dates', { title: 'موعد المجلس الفقهي', ...b })], ...x }), T), on = (d) => ({ entries: [e('c' + d, 'confirmed', { on: d })] }), txt = (h) => [h.dateLabel, h.date.replace(NB, ' ')];
  const h = two(on('2027-02-10'), { offer: '2027-02-18' }); assert.deepEqual(txt(h), ['التاريخ', 'التأسيسي: 10 فبراير · الفقهي: 18 فبراير (مقترح)']); assert.deepEqual(h.date.split(' '), ['التأسيسي:\u00a010\u00a0فبراير', '·', 'الفقهي:\u00a018\u00a0فبراير\u00a0(مقترح)'], 'لا ينكسر إلا بين مجلسين');
  assert.deepEqual(h.dates.map(d => [d.req, d.name, d.state, d.on, d.text]), [['d', 'التأسيسي', '', '2027-02-10', 'الأربعاء 10 فبراير 2027'], ['d2', 'الفقهي', 'مقترح', '2027-02-18', 'الخميس 18 فبراير 2027']]);
  assert.deepEqual(txt(two({ offer: '2027-02-10' }, { offer: '2027-02-18' })), ['التاريخ المقترح', 'التأسيسي: 10 فبراير · الفقهي: 18 فبراير']); assert.deepEqual(txt(two({ offer: '2027-02-10' }, { offer: '2027-02-10' })), ['التاريخ المقترح', 'الأربعاء 10 فبراير 2027'], 'يوم واحد يكفي'); assert.deepEqual(txt(two(on('2027-02-10'), on('2027-02-10'))), ['التاريخ', 'الأربعاء 10 فبراير 2027']);
  assert.deepEqual(txt(two(on('2027-02-10'), { offer: '2027-02-10' })), ['التاريخ', 'التأسيسي: 10 فبراير · الفقهي: 10 فبراير (مقترح)'], 'اليوم نفسه بحالتين'); assert.deepEqual(txt(two({}, {})), ['شهر الخطة', 'فبراير 2027']);
  assert.deepEqual(txt(two(on('2027-02-10'), {}, { gates: [GA, { ...GB, end: '2027-02-10' }] })), ['التاريخ', 'التأسيسي: 10 فبراير · الفقهي: فبراير (شهر الخطة)'], 'البوابة انتقلت إلى يوم الأول'); assert.match(txt(two({ offer: '2027-02-10' }, { gate: null }))[1], /الفقهي: لم يُحدَّد$/); assert.deepEqual(txt(two({ offer: '2027-12-30' }, { offer: '2028-01-06' }))[1], 'التأسيسي: 30 ديسمبر 2027 · الفقهي: 6 يناير 2028');
  assert.deepEqual(two({ title: 'الموعد الأول', gate: 'ga' }, { offer: '2027-02-18' }).dates[0].name, 'الموعد الأول'); assert.deepEqual(R.headOf(council(), T).dates.length, 1);
});

test('أسماء الخطوات: كلمات كاملة، بلا كلمة الفعل، ولا يتشابه اثنان', () => {
  const names = (...titles) => R.sections({ reqs: titles.map((title, i) => q('r' + i, 'text', { title, gate: null })), gates: [] }, {}, null, T).filter(s => s.key !== 'block').map(s => s.label);
  assert.deepEqual(names('تسمية الدولتين', 'انعقاد اللقاء الأول', 'الاستراتيجية الإعلامية للبراند', 'قائمة'), ['الدولتين', 'اللقاء الأول', 'الاستراتيجية الإعلامية', 'قائمة']);
  assert.deepEqual(names('قائمة الجهات الشريكة الأولى', 'تحديد الجهات الشريكة الثانية'), ['الجهات الشريكة الأولى', 'الجهات الشريكة الثانية']); assert.deepEqual(names('وثيقة', 'وثيقة', 'الوثائق'), ['وثيقة', 'وثيقة (2)', 'الوثائق (2)']);
});

test('أسباب ما لم يصل: لكل سبب من الخادم جملة، وقبل v6_119 جملة عامة', () => { for (const w of ['confirmed', 'chosen', 'closed', 'taken', 'gone', 'card', '']) assert.ok(R.LOST_WHY[w].length > 5, w); });

test('v6.119 (A5): نسخة «عدّله» تُرسل كل حقولها والفارغ يُمسح، والجديد العادي يحذف الفارغ', () => {
  const P = { id: 'p', kind: 'place', title: 'المكان', offer: null, entries: [{ id: 'z', mine: false, state: 'recorded', time: '7', text: 'القاعة' }] }, O = { ...P, id: 'o', kind: 'docs', entries: [] };
  assert.deepEqual(R.wireRow(P, { id: 'a', copy: true, text: 'قاعة أخرى', time: '' }), { id: 'a', req: 'p', time: '', text: 'قاعة أخرى' }); assert.deepEqual(R.wireRow(P, { id: 'a', copy: true, text: 'قاعة أخرى' }), { id: 'a', req: 'p', time: '', text: 'قاعة أخرى' });
  assert.deepEqual(R.wireRow(O, { id: 'a', copy: true, text: 'المكتب' }), { id: 'a', req: 'o', text: 'المكتب', on: '' }); assert.deepEqual(R.wireRow(P, { id: 'a', text: 'قاعة أخرى', time: '' }), { id: 'a', req: 'p', text: 'قاعة أخرى' });
});
test('v6.119 (A6): يوم الوثائق الماضي يُرفض إن تغيّر وحده', () => {
  const past = '2027-01-02', O = { id: 'o', kind: 'docs', title: 'الوثائق', offer: null, entries: [{ id: 'a', mine: true, state: 'recorded', text: 'المكتب', on: past }] }, T = '2027-01-05';
  assert.equal(R.rowError(O, { id: 'a', text: 'مكتب المشروع', on: past }, T), ''); assert.match(R.rowError(O, { id: 'a', text: 'المكتب', on: '2027-01-03' }, T), /مضى/); assert.match(R.rowError(O, { id: 'b', text: 'المكتب', on: past }, T), /مضى/, 'سطر جديد');
  const C = { ...O, entries: [{ ...O.entries[0], mine: false }] }; assert.equal(R.rowError(C, { id: 'b', copy: true, text: 'غيره', on: past }, T), ''); assert.match(R.rowError(C, { id: 'b', copy: true, text: 'غيره', on: '2027-01-03' }, T), /مضى/);
  assert.equal(R.rowError({ ...C, entries: [{ ...C.entries[0], state: 'returned' }] }, { id: 'b', copy: true, text: 'غيره', on: past }, T), '', 'وجواب غيره المُعاد حيّ');
  assert.equal(R.draftError({ ...R.newDraft(), entries: { a: { req: 'o', text: 'مكتب المشروع', on: past } } }, T, [O]), null); assert.equal(R.cardError({ reqs: [O] }, { a: { req: 'o', text: 'مكتب المشروع' } }, null, T), null);
});
test('سطر الإرسال: حقل لم يصل في المحفوظ لا يُرسل فارغاً (نافذة مفتوحة قبل v6_119)، وما وصل فارغاً يُرسل', () => {
  const P = { id: 'p', kind: 'place' }, M = { id: 'm', kind: 'members', offer: null };
  assert.deepEqual(R.wireRow(P, { id: 'a', text: 'قاعة أخرى' }, { id: 'a', state: 'recorded', text: 'القاعة' }), { id: 'a', req: 'p', text: 'قاعة أخرى' });
  assert.deepEqual(R.wireRow(M, { id: 'a', stage: 'agreed' }, { id: 'a', state: 'proposed', name: 'عضو', title: '', stage: 'named' }), { id: 'a', req: 'm', stage: 'agreed' });
  assert.deepEqual(R.wireRow(P, { id: 'a', time: '', text: 'القاعة' }, { id: 'a', state: 'recorded', text: 'القاعة', time: '7' }), { id: 'a', req: 'p', time: '', text: 'القاعة' }, 'ما مسحه يُمسح');
  assert.deepEqual(R.wireRow(P, { id: 'a', text: 'أخرى' }, { id: 'a', state: 'recorded', text: 'القاعة', time: null }), { id: 'a', req: 'p', time: '', text: 'أخرى' });
});
