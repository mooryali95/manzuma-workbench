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
  assert.deepEqual(R.membersInfo(q), { needed: 3, filled: 3, fixed: 0, pending: 1, returned: 0, complete: true });
  const e = (state, mine = true) => ({ state, mine });
  const r = { kind: 'members', needed: 3, filled: 1, entries: [e('confirmed'), e('proposed'), e('proposed')] };
  assert.equal(R.membersInfo(r).complete, false); assert.equal(R.reqOpen(r), false, 'سُمّي الكل والباقي على المكتب');
  assert.equal(R.reqOpen({ ...r, entries: [e('proposed')] }), true);
  assert.equal(R.reqOpen({ ...r, filled: 3, entries: [e('returned')] }), true, 'المُعاد يعود إليه');
  assert.equal(R.reqOpen({ ...r, filled: 3, entries: [e('returned', false)] }), false);
});

test('سجل الأنواع: كامل لكل نوع في القاعدة، وغير المعروف نص', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_118_plan_cards.sql', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(R.KINDS).sort(), [...sql.match(/CHECK \(kind IN \(([^)]+)\)\)/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]).sort());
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
  assert.deepEqual(R.openBlocker(ups), { text: 'لا مالك', with: 'manager', withAr: 'مدير المحفظة', at: '1' });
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
