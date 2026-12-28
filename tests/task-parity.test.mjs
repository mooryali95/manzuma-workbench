/* المهمة الواحدة بالعدد نفسه: «الطابور» = «اليوم» + ما ينتظر المراجعة، ومهام غيري خارج كل قائمة شخصية — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.location ??= { hash: '', search: '' };
const { buildToday } = await import('../js/today-model.js');
const { buildCockpit } = await import('../js/cockpit-model.js');
const { applyLevel } = await import('../js/level-model.js');
const { levelTest, isMine } = await import('../js/task-core.js');
const { councilTasks } = await import('../js/council-page-model.js');
const { resolveList } = await import('../js/drill-model.js');
const { Store } = await import('../js/store.js');
const { taskLists, openTaskCount } = await import('../js/views/tasks.js');
const { orgTasksHtml } = await import('../js/components/task-pf.js');
const { riyadhToday, addDays } = await import('../js/dates.js');

const T = riyadhToday(), L = addDays(T, -3), N = addDays(T, 3);
const full = () => ({
  features: { orgTasks: true, taskPriority: true },
  orgs: [{ id: 'o1', name_ar: 'ك1' }, { id: 'o2', name_ar: 'ك2' }],
  councils: [{ id: 'c1', name_ar: 'م1', org_id: 'o1' }, { id: 'c2', name_ar: 'م2', org_id: 'o1' }, { id: 'c9', name_ar: 'م9', org_id: 'o2' }],
  portfolios: [{ id: 'f1', council_id: 'c1', name_ar: 'ف1' }, { id: 'f2', council_id: 'c2', name_ar: 'ف2' }, { id: 'f9', council_id: 'c9', name_ar: 'ف9' }],
  concepts: [], products: [{ id: 'P', name: 'منتج', portfolio_id: 'f1' }],
  initiatives: [{ id: 'I', name: 'مبادرة', parent_item_id: 'P', portfolio_id: 'f1' }],
  projects: [{ id: 'B', name: 'موسوم', portfolio_id: 'f2', brand_id: 'b1' }, { id: 'X', name: 'مؤرشف', portfolio_id: 'f1', status: 'archived', archived_at: '2026-01-01' }],
  brands: [{ id: 'b1', name: 'براند', org_id: 'o1', is_active: true }], entities: [], individuals: [],
  decisions: [{ id: 1, action: 'مفتوح', item_id: 'I' }, { id: 2, action: 'مبطل', item_id: 'I', voided_at: 'x' }, { id: 3, action: 'مصحَّح', item_id: 'I' },
    { id: 4, action: 'بديله', item_id: 'I', supersedes_id: 3 }, { id: 5, action: 'بلا عمل', item_id: null }],
  tasks: [
    { id: 'late', title: 'أ', due_date: L, link_level: 'council', link_id: 'c1' }, { id: 'now', title: 'ب', due_date: T, link_level: 'item', link_id: 'I' },
    { id: 'next', title: 'ج', due_date: N, link_level: 'item', link_id: 'I' }, { id: 'c2t', title: 'د', due_date: T, link_level: 'council', link_id: 'c2' },
    { id: 'unsure', title: 'هـ', due_date: L, link_level: 'item', link_id: 'P', is_new: true, confidence: 'low' }, { id: 'none', title: 'و', due_date: T, is_new: true },
    { id: 'cmo', title: 'ز', due_date: T, link_level: 'cmo', link_id: 'cmo' }, { id: 'org', title: 'ح', due_date: T, link_level: 'org', link_id: 'o1' },
    { id: 'arch', title: 'ط', due_date: L, link_level: 'item', link_id: 'X' }, { id: 'o2t', title: 'ي', due_date: T, link_level: 'council', link_id: 'c9' },
    { id: 'btask', title: 'ك', due_date: T, link_level: 'brand', link_id: 'b1' }, { id: 'done', title: 'ل', due_date: L, done: true, link_level: 'council', link_id: 'c1' },
    { id: 'theirs', title: 'لغيري', due_date: L, link_level: 'council', link_id: 'c1', owner_id: 'x' }]
});
const queue = (f, level) => buildCockpit(f, { level, today: T, tasksOn: true, me: 'me', healthOf: () => 'noplan' }).needs.all.filter(n => n.type === 'task').map(n => n.ref).sort();
const today = (f, level) => {
  const inLv = levelTest(f, level), mine = f.tasks.filter(t => isMine(t, 'me') && inLv(t)), m = buildToday({ tasks: mine, isOwner: false, limit: 99 });
  const due = (t) => !t.done && t.due_date <= T;
  return { n: m.counts.overdue + m.counts.today, review: mine.filter(t => due(t) && ((t.is_new && t.confidence === 'low') || !t.link_level)).length, loose: mine.filter(t => due(t) && (!t.link_level || t.link_level === 'cmo')).length };
};

test('القمة: صفوف الطابور = المتأخر واليوم في «اليوم» + المستحق غير المؤكد أو بلا ربط', () => {
  const f = full(), q = queue(f, {}), t = today(f, {});
  assert.equal(q.length, t.n + t.review);
  assert.deepEqual(q, ['arch', 'btask', 'c2t', 'cmo', 'late', 'none', 'now', 'o2t', 'org', 'unsure']);
});
test('الكيان: الفرق بينهما غير المربوطة وحدها، ومهمة البراند والعمل المؤرشف لا تختفي', () => {
  const f = full(), q = queue(f, { orgId: 'o1' }), t = today(f, { orgId: 'o1' });
  assert.equal(q.length, t.n + t.review - t.loose);
  assert.deepEqual(q, ['arch', 'btask', 'c2t', 'late', 'now', 'org', 'unsure']);
});
test('البراند: مجلس أعماله لا يحمل brand_id، ومهمته تبقى في الطابور وتظهر في «اليوم»', () => {
  const f = full(), lv = { orgId: 'o1', brandId: 'b1' }, q = queue(f, lv), A = applyLevel(f, lv);
  const before = f.tasks.filter(t => isMine(t, 'me') && !t.done && t.due_date <= T && t.link_level === 'council' && A.has(t.link_id)).map(t => t.id);
  assert.deepEqual(before, ['c2t'], 'ما كان يعرضه');
  assert.deepEqual(q, ['btask', 'c2t', 'org']);
  assert.equal(today(f, lv).n - today(f, lv).loose + 1, q.length);   /* «بلا ربط» ليست في عدّ «اليوم» أصلاً */
});

const storeOf = (f, flat = false) => { const s = new Store({ recordDecision() {} }); s.full = f; f.features.flatPortfolio = true; f.settings = { flat_portfolio: flat }; s.auth = { user: { id: 'me' }, isOwner: true, canWrite: true }; s._project(); return s; };
test('مهام غيري خارج مهامي وعددها وقائمة المجلس ودرجه وبطاقة الكيان', () => {
  const f = full(), s = storeOf(f);
  assert.ok(!taskLists(s).scoped.some(t => t.id === 'theirs'));
  assert.equal(openTaskCount(s), f.tasks.filter(t => !t.done && t.id !== 'theirs').length + 2);
  assert.deepEqual(councilTasks(f, 'c1', { today: T, me: 'me' }).own.map(t => t.id), ['late']);
  assert.deepEqual(resolveList(f, 'council:c1:tasks', { today: T, me: 'me' }).rows.map(r => r.id), ['late'], 'الدرج = صفحة المجلس');
  assert.ok(!orgTasksHtml(s, f.orgs[0]).includes('لغيري'));
});
test('التكليف المُبطَل والمُصحَّح وبلا عمل خارج مهامي', () => {
  assert.deepEqual(taskLists(storeOf(full())).scopedActs.map(a => a.decisionId).sort(), [1, 4]);
});
test('مهام المنتج تشمل مبادراته، في وضع التسطيح أيضاً', () => {
  for (const flat of [false, true]) {
    const s = storeOf(full(), flat);
    if (flat) assert.equal(s.hierarchy.nodes.get('item:P').hidden, true, 'التسطيح مفعّل فعلاً');
    assert.deepEqual(taskLists(s, { node: 'item:P' }).scoped.map(t => t.id), ['now', 'next', 'unsure'], 'flat=' + flat);
    assert.deepEqual(taskLists(s, { node: 'item:P', scope: 'self' }).scoped.map(t => t.id), ['unsure']);
  }
});
test('براند مشترك بين كيانين: كل كيان بمهامه، والعمل المؤرشف لا يختفي', () => {
  const f = full();
  f.brands[0].id = 'b1'; f.brand_orgs = [{ org_id: 'o2', brand_id: 'b1' }];
  f.projects.push({ id: 'B9', name: 'موسوم 2', portfolio_id: 'f9', brand_id: 'b1' }, { id: 'BX', name: 'مؤرشف موسوم', portfolio_id: 'f9', brand_id: 'b1', status: 'archived', archived_at: '2026-01-01' });
  f.tasks = [{ id: 't1', title: 'أ', due_date: L, link_level: 'item', link_id: 'B' }, { id: 't2', title: 'ب', due_date: L, link_level: 'item', link_id: 'B9' }, { id: 'tx', title: 'ج', due_date: L, link_level: 'item', link_id: 'BX' }];
  assert.deepEqual(queue(f, { orgId: 'o1', brandId: 'b1' }), ['t1']);
  assert.deepEqual(queue(f, { orgId: 'o2', brandId: 'b1' }), ['t2', 'tx']);
  assert.deepEqual(queue(f, { brandId: 'b1' }), ['t1', 't2', 'tx']);
});
