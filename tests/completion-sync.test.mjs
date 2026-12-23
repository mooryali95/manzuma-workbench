/* T4 «اطلب الإكمال»: مهمة الإكمال تتبع المجلس (تُحدَّث، وتُغلق باكتمال كل ما تذكره)، والنص الذي عدّله شخص لا يُمس */
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { councilCard, completionTaskTitle, isMachineCompletion } from '../js/council-card-model.js';
import { reconcileCompletion } from '../js/completion-sync.js';
import { reflectSeatCompletion, autoClosed } from '../js/seats-model.js';

const council = { id: 'a', name_ar: 'التنفيذي', seat_count: 2 };
const F = (gov = false) => ({
  features: { governance: gov, councilReqs: true, councilSeats: true }, councils: [council], individuals: [{ id: 'i1', name_ar: 'خالد' }, { id: 'i2', name_ar: 'سارة (الأهلية)' }],
  council_seats: [{ id: 's1', council_id: 'a', seat_no: 1, individual_id: 'i1', status: 'confirmed' }, { id: 's2', council_id: 'a', seat_no: 2, individual_id: 'i2', status: 'proposed', title: 'أمين السر' }],
  council_reqs: [{ id: 'q1', council_id: 'a', title: 'الميثاق، أو اللائحة', status: 'doing', due_on: '2020-01-01', sort_order: 1 }], req_templates: [], tasks: []
});
const titleOf = (f) => completionTaskTitle(councilCard(f, council, { today: '2026-12-22' }));
const storeOf = (f, o = {}) => ({ full: f, tasksEnabled: true, writes: 0, ...o,
  async taskUpdate(id, p) { this.writes++; if (this.fail) throw new Error('شبكة'); Object.assign(f.tasks.find(t => t.id === id), p); } });
const seatIs = (f, status) => { f.council_seats[1].status = status; reflectSeatCompletion(f, 'council_seats', f.council_seats[1]); };   /* مرآة مشغّل v6_106 */
const reqIs = (f, status) => { f.council_reqs[0].status = status; };
let n = 0;
const withTask = (f, title = titleOf(f), more = {}) => { f.tasks = [{ id: 't' + (++n), title, link_level: 'council', link_id: 'a', done: false, ...more }]; return f; };
const T = (f) => f.tasks[0];

test('نص المنصة يُعرف بكل صيغه، وما زاده أو غيّره شخص لا', () => {
  const f = F(), t = titleOf(f);
  assert.equal(t, 'أكمل مجلس «التنفيذي» — المقاعد: المقعد 2 (أمين السر): مقترح · سارة (الأهلية) · المتطلبات: الميثاق، أو اللائحة (متأخر)');
  assert.ok(isMachineCompletion(t, f, council));
  for (const x of [t + ' ثم أبلغ الرئيس', t.replace('الميثاق', 'مسودة الميثاق'), titleOf({ ...f, council_reqs: [{ ...f.council_reqs[0], status: 'done' }] }) + ' ثم أبلغ الرئيس', 'أكمل مجلس «التنفيذي» — راجع مع الأمين', 'أكمل مجلس «التنفيذي»', 'أكمل مقاعد «التنفيذي»', '']) assert.ok(!isMachineCompletion(x, f, council), x);
  const g = F(); g.council_reqs = []; assert.ok(isMachineCompletion(titleOf(g), g, council), titleOf(g));
  const big = F(); big.council_reqs = Array.from({ length: 30 }, (_, i) => ({ id: 'r' + i, council_id: 'a', title: `متطلب طويل رقم ${i}`, status: 'pending', sort_order: i }));
  assert.ok(titleOf(big).length <= 300 && isMachineCompletion(titleOf(big), big, council), titleOf(big));
});
test('DS5: المهمة من حال المجلس الآن بأي ترتيب للحفظ و«تراجع»، ولا كتابة بلا تغيير', async () => {
  const f = withTask(F()), s = storeOf(f), t0 = T(f).title, go = () => reconcileCompletion(s, council);
  assert.equal(await go(), ''); assert.equal(s.writes, 0);
  seatIs(f, 'confirmed'); assert.equal(await go(), ''); assert.ok(!/المقعد/.test(T(f).title) && !T(f).done);
  reqIs(f, 'done'); assert.match(await go(), /أُغلقت مهمة الإكمال/); assert.ok(T(f).done && T(f).done_at);
  /* «تراجع» الأقدم أولاً: المقعد يعود وحده */
  seatIs(f, 'proposed'); assert.match(await go(), /أُعيد فتح مهمة الإكمال/);
  assert.deepEqual([T(f).done, T(f).done_at], [false, null]); assert.ok(/المقعد 2/.test(T(f).title) && !/الميثاق/.test(T(f).title));
  reqIs(f, 'doing'); await go(); assert.equal(T(f).title, t0);
  const w = s.writes; await go(); await go(); assert.equal(s.writes, w, 'لا حلقة كتابة');
});
test('DS1: أغلقها مشغّل المقاعد والمتطلبات ناقصة: تُفتح بنصها الحالي وبلا مفتاحه', async () => {
  const f = withTask(F(true), undefined, { seat_gap_id: 'a' });
  seatIs(f, 'confirmed'); assert.equal(T(f).done, true);
  assert.match(await reconcileCompletion(storeOf(f), council), /أُعيد فتح/);
  assert.deepEqual([T(f).done, T(f).seat_gap_id, T(f).title], [false, null, titleOf(f)]);
});
test('DS2: إعادة تسمية الشاغل: النص يبقى نص المنصة، والإغلاق الصحيح لا يُنقض ولو كان النص مشكوكاً فيه', async () => {
  const f = withTask(Object.assign(F(true), { council_reqs: [{ id: 'q', council_id: 'a', title: 'اللائحة', status: 'done' }] }), undefined, { seat_gap_id: 'a' }), s = storeOf(f);
  f.individuals[1].name_ar = 'سارة الحربي';
  await reconcileCompletion(s, council); assert.match(T(f).title, /سارة الحربي$/);
  T(f).title += ' ثم أبلغ الرئيس'; seatIs(f, 'confirmed'); const w = s.writes;
  assert.match(await reconcileCompletion(s, council), /أُغلقت/, 'إغلاق المشغّل يُقال'); assert.equal(await reconcileCompletion(s, council), '', 'مرة واحدة'); assert.deepEqual([T(f).done, s.writes], [true, w]);
});
test('النص المعدّل باليد: لا يُحدَّث ولا يُغلق، وإن أغلقه المشغّل والنقص باقٍ يُفتح بنصه', async () => {
  const f = withTask(F(true), undefined, { seat_gap_id: 'a' }); T(f).title += ' ثم أبلغ الرئيس'; const mine = T(f).title, s = storeOf(f);
  seatIs(f, 'confirmed'); await reconcileCompletion(s, council);
  assert.deepEqual([T(f).title, T(f).done, T(f).seat_gap_id], [mine, false, null]);
  reqIs(f, 'done'); assert.equal(await reconcileCompletion(s, council), ''); assert.equal(T(f).done, false);
});
test('DS3: أكمل المجلسَ غيرُ صاحبها: تُغلق حين يفتح صاحبها الصفحة، وما أنجزه بيده لا يُفتح أبداً', async () => {
  const f = withTask(F()); f.council_seats[1].status = 'confirmed'; reqIs(f, 'done');
  assert.match(await reconcileCompletion(storeOf(f), council), /أُغلقت/); assert.equal(T(f).done, true);
  const g = withTask(F(), undefined, { done: true, done_at: 'x' }), s = storeOf(g);
  assert.equal(await reconcileCompletion(s, council), ''); assert.deepEqual([T(g).done, s.writes], [true, 0]);
  const h = withTask(F()); h.council_seats[1].status = 'confirmed'; const o = storeOf(h, { online: false }); await reconcileCompletion(o, council); assert.equal(o.writes, 0);
});
test('DS3: فشل الكتابة لا يصير حلقة مع إعادة الرسم', async () => {
  const f = withTask(F()); seatIs(f, 'confirmed'); const s = storeOf(f, { fail: true }), warn = console.warn; console.warn = () => {};
  try { for (let i = 0; i < 5; i++) await reconcileCompletion(s, council); } finally { console.warn = warn; }
  assert.equal(s.writes, 1);
});
test('DS4: متطلب بمهمة مسندة: إنجازها يغلق مهمة الإكمال والتراجع عنه يعيدها، وكل ذلك برسالة', async () => {
  const f = withTask(F()); f.council_seats[1].status = 'confirmed'; f.council_reqs[0].task_id = 'k'; f.tasks.push({ id: 'k', title: 'الميثاق', link_level: 'council', link_id: 'a', done: false });
  const s = storeOf(f, { canWrite: true, online: true, async actUpdate(table, id, p) { Object.assign(f[table].find(r => r.id === id), p); } }), k = f.tasks[1];
  await reconcileCompletion(s, council);
  const { syncReqs } = await import('../js/reqs-actions.js');
  const said = [], box = { children: [], setAttribute() {}, appendChild(x) { said.push(x.textContent); }, querySelectorAll: () => [] };
  globalThis.document = { querySelector: () => box, createElement: () => ({ style: {}, dataset: {}, remove() {} }) };
  try {
    k.done = true; await syncReqs(s, [council]); assert.deepEqual([f.council_reqs[0].status, T(f).done], ['done', true]);
    k.done = false; await syncReqs(s, [council]); assert.deepEqual([f.council_reqs[0].status, T(f).done], ['doing', false]);
  } finally { delete globalThis.document; }
  assert.deepEqual(said, ['أُغلقت مهمة الإكمال', 'أُعيد فتح مهمة الإكمال بما بقي']);
});
test('DS6: عدد المقاعد من نموذج المجلس: يُغلق بما يكتمل ويضيف الشواغر الجديدة، وكل الحفظ والتراجع بالدالة نفسها', async () => {
  const c = { id: 'a', name_ar: 'التنفيذي', seat_count: 3 }, f = F(); f.councils = [c]; f.council_seats[1].status = 'confirmed'; reqIs(f, 'done');
  f.tasks = [{ id: 'd6', title: completionTaskTitle(councilCard(f, c, { today: '2026-12-22' })), link_level: 'council', link_id: 'a', done: false }];
  const s = storeOf(f);
  c.seat_count = 4; await reconcileCompletion(s, c); assert.match(T(f).title, /المقعد 3: شاغر، المقعد 4: شاغر/);
  c.seat_count = 2; await reconcileCompletion(s, c); assert.equal(T(f).done, true);
  assert.match(readFileSync(new URL('../js/views/councils.js', import.meta.url), 'utf8'), /'تم الحفظ' \+ await completionNote\(store, c\)/);
});
test('مفتاح المشغّل يلازم مهمة المقاعد وحدها ولا يتكرر، والمتطلب المعاد تسميته يُحدَّث نصه', async () => {
  const f = withTask(F(true)), s = storeOf(f);
  reqIs(f, 'done'); await reconcileCompletion(s, council); assert.equal(T(f).seat_gap_id, 'a');
  f.council_reqs[0].title = 'اللائحة'; reqIs(f, 'doing'); await reconcileCompletion(s, council); assert.equal(T(f).seat_gap_id, null);
  f.council_reqs[0].title = 'الدليل'; await reconcileCompletion(s, council, { was: ['اللائحة'] }); assert.match(T(f).title, /المتطلبات: الدليل \(متأخر\)$/);
  assert.ok(!autoClosed.has(T(f).id));
});
test('بلا مهمة إكمال أو بلا مهام مفعّلة: لا كتابة', async () => {
  const s = storeOf(F()); await reconcileCompletion(s, council); assert.equal(s.writes, 0);
  const g = withTask(F()); seatIs(g, 'confirmed'); const o = storeOf(g, { tasksEnabled: false }); await reconcileCompletion(o, council); assert.equal(o.writes, 0);
});
