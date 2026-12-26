/* P3 «الجاهز، المتبقي، المتأخر»: العدد طول القائمة، وكل عمل في قائمة واحدة، والنصوص لا تناقض الحكم — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workSlots, generalPhases, emptyText, plannerText, shownRows, plannerStateOf, phaseRow } from '../js/work-page-model.js';
import { lifeOf } from '../js/lifecycle-model.js';

const T = '2026-12-20';
const ph = (id, end, x = {}) => ({ id, item_id: 'p', name_ar: id, start_date: x.start_date || end, end_date: end, status: 'not_started', ...x });
const tk = (id, x = {}) => ({ id, title: id, link_level: 'item', link_id: 'p', done: false, owner_id: 'me', created_at: '2026-01-01', ...x });
const kid = (id, x = {}) => ({ id, name: id, parent_item_id: 'p', is_active: true, ...x });
function mk({ phases = [], tasks = [], kids = [], decisions = [], plan = null, pct = null, linked = !!plan, product = {}, extra = {} } = {}) {
  const full = { councils: [], portfolios: [], concepts: [], products: [{ id: 'p', name: 'منتج', is_active: true, ...(linked ? { planner_project_id: 'X' } : {}), ...product }], initiatives: kids, projects: [], tasks, decisions, project_phases: phases };
  const store = { full, tasksEnabled: true, myUserId: 'me', life: lifeOf(full), adapter: { getPlans() {} },
    planDataOf: (r) => (plan && r.planner_project_id === 'X' ? plan : null), planOf: (r) => (pct != null && r.planner_project_id === 'X' ? { overall_pct: pct } : null), ...extra };
  if (plan) store.planData = new Map([['X', plan]]);
  return { store, item: full.products[0], m: workSlots(store, full.products[0], { today: T, online: true }) };
}
const pt = (name, finish, percent = 0, x = {}) => ({ id: name, name, level: 0, start: '2026-01-01', finish, percent, ...x });
const LATE = { tasks: [pt('أ', '2026-12-01', 63), pt('ب', '2026-10-01'), pt('ج', '2026-11-01')] };
const keys = (l) => l.map(r => r.id);

test('العدد طول القائمة، وكل عمل حي في قائمة واحدة إلا الملغى، والمؤرشف خارجها', () => {
  const { m } = mk({ phases: [ph('s1', '2026-12-01'), ph('s2', '2027-01-05'), ph('s3', '2026-11-01', { status: 'completed' })], tasks: [tk('t1', { due_date: '2026-12-10' }), tk('t2'), tk('t3', { done: true }), tk('other', { owner_id: 'x' })],
    kids: [kid('a'), kid('b', { closed_at: '2026-12-01T00:00:00Z' }), kid('c', { status: 'cancelled' }), kid('d', { status: 'archived', archived_at: '2026-01-01' }), kid('e', { is_active: false }), kid('f', { parent_item_id: 'z' })] });
  for (const s of ['ready', 'left', 'late']) assert.equal(m[s].n, m[s].rows.length + m[s].plan.length);
  assert.deepEqual(['ready', 'left', 'late'].flatMap(s => keys(m[s].rows.filter(r => r.key.startsWith('work:')))).sort(), ['a', 'b']);
  assert.deepEqual(keys(m.late.rows), ['s1', 't1'], 'الأكثر تأخراً أولاً');
  assert.deepEqual(keys(m.left.rows), ['s2', 't2', 'a'], 'المؤرّخ، ثم ما بلا موعد، ثم الأعمال');
  assert.deepEqual(m.steps, { done: 1, total: 3 });
  assert.ok(!JSON.stringify(m).includes('"other"'), 'مهمة غيري لا تظهر');
});
test('حالة المالك: 9% وسبع مهام فائتة وأربع مبادرات بلا خطة', () => {
  const plan = { tasks: Array.from({ length: 7 }, (_, i) => pt('م' + i, `2026-0${i + 1}-15`, i ? 0 : 63)) };
  const { m } = mk({ plan, pct: 9, kids: ['1', '2', '3', '4'].map(x => kid(x)) });
  assert.equal(m.late.n, 7); assert.equal(m.left.n, 4); assert.equal(m.ready.n, 0);
  assert.equal(emptyText('ready', m), 'لا مهمة مكتملة في المخطِّط بعد؛ والـ9% إنجاز جزئي.');
  assert.equal(m.late.plan[0].name, 'م0'); assert.ok(m.left.rows.every(r => r.small === 'بلا خطة'));
  assert.equal(m.empty, false); assert.equal(m.note, '', 'الحكم متأخر فلا سطر تفسير');
});
test('من يحكم: المخطِّط في الثلاثة، والخطة العامة تُبقي متأخره وحده بسطر التفسير', () => {
  const plan = { tasks: [...LATE.tasks, pt('تم', '2026-10-01', 100), pt('لاحق', '2027-02-01')] };
  const a = mk({ plan, pct: 20 }).m;
  assert.deepEqual([a.ready.plan.length, a.left.plan.length, a.late.plan.length], [1, 1, 3]);
  const b = mk({ plan, pct: 20, phases: [ph('s', '2027-01-05')] }).m;
  assert.equal(b.judge, 'general');
  assert.deepEqual([b.ready.plan.length, b.left.plan.length, b.late.plan.length], [0, 0, 3]);
  assert.match(b.note, /الخطة العامة/);
  assert.match(emptyText('ready', b), /في الخطة العامة بعد؛ والـ20%/, 'في المخطِّط مكتمل، فلا يُنفى');
});
test('سطر التفسير يظهر فقط حين لا يكون الحكم متأخراً وفي «المتأخر» صفوف', () => {
  const late = [tk('t', { due_date: '2026-12-01' })];
  assert.match(mk({ tasks: late }).m.note, /لا خطة يُحكم بها/);
  assert.match(mk({ tasks: late, plan: { tasks: [pt('لاحق', '2027-02-01', 0, { start: '2027-01-01' })] }, pct: 0 }).m.note, /من خطة المخطِّط/);
  assert.match(mk({ tasks: late, product: { closed_at: '2026-12-02T00:00:00Z' } }).m.note, /منجز/);
  assert.equal(mk({ phases: [ph('s', '2026-12-01')], tasks: late }).m.note, '');
  assert.equal(mk({ tasks: [tk('t')] }).m.note, '');
});
test('«لا خطة ولا مهام» لا تظهر لعمل مربوط، و«لم يكتمل شيء» لا تُقال ونسبة المخطِّط فوق الصفر', () => {
  assert.equal(mk().m.empty, true);
  assert.equal(emptyText('ready', mk().m), 'لم يكتمل شيء بعد.');
  assert.equal(mk({ plan: LATE, pct: 5 }).m.empty, false);
  assert.equal(mk({ plan: { tasks: [pt('لاحق', '2027-02-01')] }, pct: 0 }).m.empty, false);
  const wait = mk({ linked: true, pct: 9 }).m;
  assert.equal(wait.empty, false); assert.equal(wait.planner, 'loading'); assert.equal(wait.late.n, null, 'لا صفر قبل وصول الخطة');
  for (const m of [wait, mk({ plan: LATE, pct: 5 }).m, mk({ plan: LATE, pct: 5, phases: [ph('s', '2027-01-05')] }).m]) assert.doesNotMatch(emptyText('ready', m), /^لم يكتمل شيء بعد/);
  assert.equal(mk({ linked: true, tasks: [tk('t', { due_date: '2026-12-01' })] }).m.late.n, 1, 'والمتأخر المعروف يُعدّ');
});
test('حال خطة المخطِّط: تُحمّل، أو لم تصل', () => {
  const { store, item } = mk({ linked: true });
  assert.equal(plannerStateOf(store, item, true), 'loading');
  assert.equal(plannerStateOf(store, item, false), 'absent');
  assert.equal(plannerStateOf({ ...store, planData: new Map() }, item, true), 'absent');
  assert.equal(plannerStateOf({ ...store, _planDataFail: true }, item, true), 'absent');
  assert.match(plannerText('absent'), /لم تصل/);
});
test('الحد وما أضيف في هذه الزيارة: ظاهر دائماً وأول «المتبقي»', () => {
  const { store, item } = mk({ tasks: ['1', '2', '3', '4', '5'].map(x => tk(x, { due_date: '2027-01-0' + x })) });
  store.full.tasks.push(tk('new'), tk('newlate', { due_date: '2026-12-19' }));
  const m = workSlots(store, item, { today: T, added: ['new', 'newlate'] });
  assert.equal(m.left.rows[0].id, 'new');
  assert.equal(shownRows(m.left.rows, 'left').length, 4); assert.equal(shownRows(m.left.rows, 'left', { narrow: true }).length, 3);
  assert.equal(shownRows(m.left.rows, 'left', { all: true }).length, 6);
  const many = [...Array(6)].map((_, i) => ({ id: i })); many[5].fresh = true;
  assert.deepEqual(shownRows(many, 'late', { narrow: true }).map(r => r.id), [0, 1, 2, 5]);
});
test('التكليفات: المُبطَل والمُصحَّح والمنجز وما بلا عمل خارج الصفحة', () => {
  const d = (id, x = {}) => ({ id, item_id: 'p', outcome: 'ق', action: 'ت' + id, decided_at: '2026-12-01T00:00:00Z', ...x });
  const { m } = mk({ decisions: [d('1', { action_due: '2026-12-05', action_owner: 'سعد' }), d('2', { voided_at: '2026-12-02T00:00:00Z' }), d('3'), d('4', { supersedes_id: '3' }), d('5', { item_id: null }), d('6', { action_done_at: '2026-12-03T00:00:00Z' }), d('7', { item_id: 'z' })] });
  assert.deepEqual(keys(m.late.rows), ['1']); assert.equal(m.late.rows[0].small, 'متأخر 15 يوماً · سعد');
  assert.deepEqual(keys(m.left.rows), ['4']);
});
test('سطر المرحلة: «مقترح» لما يقولها وحده، والمعلم موعد، والتأنيث صحيح', () => {
  assert.equal(phaseRow(ph('a', '2027-01-05', { start_date: '2027-01-01' }), T).small, 'لم تبدأ · تبدأ 1 يناير 2027');
  assert.equal(phaseRow(ph('a', '2027-01-05', { status: 'in_progress', plan_state: 'proposed' }), T).small, 'جارية · تنتهي 5 يناير 2027 · مقترح');
  assert.equal(phaseRow(ph('a', '2026-12-19', { is_milestone: true }), T).small, 'متأخر يوماً واحداً');
  assert.equal(phaseRow(ph('a', '2026-12-18'), T).small, 'متأخرة يومين');
  assert.equal(phaseRow(ph('a', null), T).small, 'لم تبدأ · بلا موعد');
});
test('الملغى بلا قوائم، ومراحل المخطِّط لا تدخل الخطة العامة', () => {
  assert.equal(mk({ product: { status: 'cancelled' } }).m.cancelled, true);
  const { store } = mk({ plan: LATE, phases: [ph('s', '2027-01-05', { sort_order: 2 }), ph('r', '2027-01-04', { sort_order: 1 }), ph('d', '2027-01-04', { deleted_at: 'x' })] });
  assert.deepEqual(generalPhases(store, 'p').map(x => x.id), ['r', 's']);
});
test('لا يُقال «لا تغيّره» والمهمة الفائتة نفسها سبب «معرّض»؛ والمعلم الفائت وحده ليس سبباً', () => {
  const near = [pt('تم', '2026-12-01', 100, { duration: 70 }), pt('لاحق', '2027-02-01', 28, { duration: 30, start: '2026-12-10' })];
  const a = mk({ plan: { tasks: [...near, pt('ب', '2026-12-17', 95, { duration: 30 })] }, pct: 75 }).m;
  assert.equal(a.verdict, 'at_risk'); assert.equal(a.late.n, 1); assert.equal(a.note, '');
  const b = mk({ plan: { tasks: [...near, pt('ب', '2026-12-17', 95, { duration: 0, milestone: true, start: '2026-12-17' })] }, pct: 75 }).m;
  assert.equal(b.late.n, 1); assert.notEqual(b.verdict, 'late'); assert.match(b.note, /من خطة المخطِّط/, b.verdict);
});
test('العمل المتأخر بمخطِّطه يُرتَّب بأيامه الحقيقية', () => {
  const { m } = mk({ linked: false, plan: { tasks: [pt('عقد', '2026-04-01', 0, { critical: true }), pt('لاحق', '2027-03-01')] }, kids: [...[1, 2, 3, 4, 5].map(n => kid('late' + n)), kid('old', { planner_project_id: 'X' })],
    phases: [1, 2, 3, 4, 5].map(n => ({ ...ph('s' + n, `2026-12-${20 - n}`), item_id: 'late' + n })) });
  assert.deepEqual(keys(m.late.rows), ['old', 'late5', 'late4', 'late3', 'late2', 'late1']);
  assert.equal(m.late.rows[0].days, 263); assert.ok(shownRows(m.late.rows, 'late', { narrow: true }).some(r => r.id === 'old'));
});
