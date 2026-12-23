/* T4 «اطلب الإكمال»: مهمة الإكمال تتبع المجلس (تُحدَّث، وتُغلق باكتمال كل ما تذكره)، والنص الذي عدّله شخص لا يُمس */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { councilCard, completionTaskTitle, isMachineCompletion } from '../js/council-card-model.js';
import { trackCompletion } from '../js/completion-sync.js';

const council = { id: 'a', name_ar: 'التنفيذي', seat_count: 2 };
const F = (gov = false) => ({
  features: { governance: gov, councilReqs: true, councilSeats: true }, councils: [council], individuals: [{ id: 'i1', name_ar: 'خالد' }, { id: 'i2', name_ar: 'سارة (الأهلية)' }],
  council_seats: [{ id: 's1', council_id: 'a', seat_no: 1, individual_id: 'i1', status: 'confirmed' }, { id: 's2', council_id: 'a', seat_no: 2, individual_id: 'i2', status: 'proposed', title: 'أمين السر' }],
  council_reqs: [{ id: 'q1', council_id: 'a', title: 'الميثاق، أو اللائحة', status: 'doing', due_on: '2020-01-01', sort_order: 1 }], req_templates: [], tasks: []
});
const titleOf = (f) => completionTaskTitle(councilCard(f, council, { today: '2026-12-22' }));
const storeOf = (f) => ({ full: f, tasksEnabled: true, canSee: () => true,
  async taskUpdate(id, p) { Object.assign(f.tasks.find(t => t.id === id), p); } });
const withTask = (f, title = titleOf(f), more = {}) => { f.tasks = [{ id: 't', title, link_level: 'council', link_id: 'a', done: false, ...more }]; return f; };
const T = (f) => f.tasks[0];

test('نص المنصة يُعرف بكل صيغه، وما زاده أو غيّره شخص لا', () => {
  const f = F(), t = titleOf(f);
  assert.equal(t, 'أكمل مجلس «التنفيذي» — المقاعد: المقعد 2 (أمين السر): مقترح · سارة (الأهلية) · المتطلبات: الميثاق، أو اللائحة (متأخر)');
  assert.ok(isMachineCompletion(t, f, council));
  for (const x of [t + ' ثم أبلغ الرئيس', t.replace('الميثاق', 'مسودة الميثاق'), t.replace('سارة', 'منى'), 'أكمل مجلس «التنفيذي» — راجع مع الأمين', 'أكمل مجلس «التنفيذي»', 'أكمل مقاعد «التنفيذي»', '']) assert.ok(!isMachineCompletion(x, f, council), x);
  const g = F(); g.council_reqs = []; assert.ok(isMachineCompletion(titleOf(g), g, council), titleOf(g));
  const big = F(); big.council_reqs = Array.from({ length: 30 }, (_, i) => ({ id: 'r' + i, council_id: 'a', title: `متطلب طويل رقم ${i}`, status: 'pending', sort_order: i }));
  assert.ok(titleOf(big).length <= 300 && isMachineCompletion(titleOf(big), big, council), titleOf(big));
});
test('المقاعد أولاً ثم المتطلبات أو العكس: لا تُغلق إلا باكتمال الاثنين، و«تراجع» يعيدها', async () => {
  for (const order of ['seat', 'req']) {
    const f = withTask(F()), s = storeOf(f), t0 = T(f).title;
    const steps = { seat: () => { f.council_seats[1].status = 'confirmed'; }, req: () => { f.council_reqs[0].status = 'done'; } };
    const first = trackCompletion(s, council); steps[order](); await first();
    assert.equal(T(f).done, false); assert.notEqual(T(f).title, t0); assert.equal(T(f).title, titleOf(f));
    assert.ok(!(order === 'seat' ? /المقعد/ : /الميثاق/).test(T(f).title));
    const mid = T(f).title, second = trackCompletion(s, council); steps[order === 'seat' ? 'req' : 'seat'](); const r = await second();
    assert.equal(T(f).done, true); assert.ok(T(f).done_at); assert.match(r.note, /أُغلقت مهمة الإكمال/);
    await r.undo();
    assert.deepEqual([T(f).done, T(f).done_at, T(f).title], [false, null, mid]);
  }
});
test('النص المعدّل باليد لا يُحدَّث ولا يُغلق، ولو أغلقه مشغّل المقاعد', async () => {
  const f = withTask(F(true), null, { seat_gap_id: 'a' }); T(f).title = titleOf(f) + ' ثم أبلغ الرئيس'; const mine = T(f).title;
  const after = trackCompletion(storeOf(f), council);
  f.council_seats[1].status = 'confirmed'; f.council_reqs[0].status = 'done'; T(f).done = true; T(f).done_at = 'x';
  const r = await after();
  assert.deepEqual([T(f).title, T(f).done, r.note], [mine, false, '']);
});
test('مفتاح الإغلاق التلقائي يلازم مهمة المقاعد وحدها، و«تراجع» لا يمس ما تغيّر بعده', async () => {
  const f = withTask(F(true)), s = storeOf(f);
  let go = trackCompletion(s, council); f.council_reqs[0].status = 'done'; let r = await go();
  assert.equal(T(f).seat_gap_id, 'a');
  go = trackCompletion(s, council); f.council_reqs[0].status = 'doing'; r = await go();
  assert.equal(T(f).seat_gap_id, null);
  T(f).title = 'نص جديد'; await r.undo(); assert.equal(T(f).title, 'نص جديد');
});
test('بلا مهمة إكمال أو بلا مهام مفعّلة: لا كتابة', async () => {
  const f = F(); assert.equal((await trackCompletion(storeOf(f), council)()).note, '');
  const g = withTask(F()); assert.equal((await trackCompletion({ ...storeOf(g), tasksEnabled: false }, council)()).note, '');
});
