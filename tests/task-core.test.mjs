/* تعريف المهمة الواحد: مفتوحة، متأخرة، لي، بلا ربط، تحت عمل، داخل مستوى — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOpenTask, isLateTask, taskState, isMine, myTasks, isLoose, underWork, worksUnder, inLevel, openActionRows, ownTasks } from '../js/task-core.js';
import { buildHierarchy, isUnder, taskKey } from '../js/tasks-model.js';
import { taskInOrgScope } from '../js/task-pf-model.js';

const D = '2026-12-26';
test('مفتوحة ومتأخرة وبلا موعد: اليوم ليس متأخراً', () => {
  assert.equal(isOpenTask({ id: 1 }), true); assert.equal(isOpenTask({ done: true }), false); assert.equal(isOpenTask({ deleted_at: 'x' }), false); assert.equal(isOpenTask(null), false);
  const st = (due_date, done) => taskState({ due_date, done }, D);
  assert.deepEqual([st('2026-12-25'), st(D), st('2027-01-02'), st('2027-01-03'), st(null), st('2026-12-25', true)], ['late', 'today', 'soon', 'open', 'undated', 'done']);
  assert.equal(isLateTask({ due_date: D }, D), false); assert.equal(isLateTask({ due_date: '2026-12-25T10:00:00Z' }, D), true);
  assert.deepEqual([{}, { link_level: 'cmo' }, { link_level: 'item', link_id: 1 }].map(isLoose), [true, true, false]);
});
test('مهامي: بلا مالك أو بلا مستخدم معروف لي، وصف غيري خارجها', () => {
  assert.equal(isMine({ id: 1 }, 'me'), true); assert.equal(isMine({ owner_id: 'x' }, null), true); assert.equal(isMine({ owner_id: 'x' }, 'me'), false); assert.equal(isMine({ owner_id: 'me' }, 'me'), true);
  const full = { tasks: [{ id: 'a' }, { id: 'b', owner_id: 'x' }, { id: 'c', owner_id: 'me', deleted_at: 'x' }, { id: 'd', owner_id: 'me', link_level: 'item', link_id: 7 }, { id: 'e', owner_id: 'x', link_level: 'item', link_id: '7' }] };
  assert.deepEqual(myTasks({ full, myUserId: 'me' }).map(t => t.id), ['a', 'd']);
  assert.deepEqual(ownTasks(full, '7', 'me').map(t => t.id), ['d']);
});

/* منتج ← مبادرة (parent_item_id) ← مشروع، ومشروع بالشكل الأقدم (parent_id = المنتج)، ومفهوم يحمل معرّف المنتج نفسه */
const full = {
  councils: [{ id: 'c1', name_ar: 'م1', org_id: 'o1' }, { id: 'c2', name_ar: 'م2', org_id: 'o1' }, { id: 'c9', name_ar: 'م9', org_id: 'o2' }],
  orgs: [{ id: 'o1', name_ar: 'ك1' }, { id: 'o2', name_ar: 'ك2' }],
  portfolios: [{ id: 'f1', council_id: 'c1', name_ar: 'ف1' }, { id: 'f2', council_id: 'c2', name_ar: 'ف2' }],
  concepts: [{ id: 'k1', portfolio_id: 'f1', name: 'خط' }, { id: 'P', portfolio_id: 'f1', name: 'يشارك المنتج معرّفه' }],
  products: [{ id: 'P', name: 'منتج', parent_id: 'k1' }, { id: 'Q', name: 'منتج آخر', parent_id: 'k1' }],
  initiatives: [{ id: 'I', name: 'مبادرة', parent_id: 'k1', parent_item_id: 'P' }, { id: 'X', name: 'مؤرشفة', parent_id: 'k1', parent_item_id: 'P', archived_at: '2026-01-01', status: 'archived' }],
  projects: [{ id: 'J', name: 'مشروع', parent_item_id: 'I' }, { id: 'L', name: 'أقدم', parent_id: 'Q' }, { id: 'M', name: 'في المفهوم لا المنتج', parent_id: 'P' }, { id: 'B2', name: 'موسوم', parent_id: 'k1', portfolio_id: 'f2', portfolio_override_id: 'f2', brand_id: 'b1' }],
  brands: [{ id: 'b1', name: 'براند', org_id: 'o1', is_active: true }]
};
const on = (id, link_level = 'item') => ({ link_level, link_id: id });
test('تحت عمل: الشكلان، والمتداخل، بلا المؤرشف وبلا خلط مستويين بمعرّف واحد، ولا أثر للتسطيح', () => {
  assert.deepEqual(['P', 'I', 'J', 'X', 'L', 'M'].map(id => underWork(full, on(id), 'P')), [true, true, true, false, false, false]);
  assert.equal(underWork(full, on('L'), 'Q'), true, 'parent_id إلى منتج');
  assert.equal(underWork(full, on('P', 'concept'), 'P'), false, 'مهمة المفهوم ليست مهمة المنتج');
  assert.deepEqual([...worksUnder(full, 'I')], ['I', 'J']);
  assert.equal(underWork({ ...full, initiatives: [{ id: 'a', parent_item_id: 'b' }, { id: 'b', parent_item_id: 'a' }] }, on('a'), 'z'), false, 'حلقة لا تعلّق');
  const flat = buildHierarchy(full, full.councils, { flat: true }).nodes;
  assert.equal(isUnder(flat, taskKey(on('I')), 'item:P'), false, 'سلسلة التسطيح تقطع المبادرة عن المنتج، فلا يُعتمد عليها');
});
test('داخل المستوى: البراند يشمل مجالس أعماله، وغير المربوطة بالخيار', () => {
  const c2 = on('c2', 'council');
  assert.equal(taskInOrgScope(full, c2, { brandId: 'b1' }), false, 'القاعدة القديمة وحدها تفوّتها');
  assert.equal(inLevel(full, c2, { brandId: 'b1' }), true);
  assert.equal(inLevel(full, on('c9', 'council'), { brandId: 'b1' }), false);
  assert.equal(inLevel(full, c2, { orgId: 'o1' }), true); assert.equal(inLevel(full, c2, { orgId: 'o2' }), false);
  assert.deepEqual([inLevel(full, {}, { orgId: 'o1' }), inLevel(full, {}, { orgId: 'o1' }, { loose: false }), inLevel(full, {}, {}, { loose: false })], [true, false, true]);
});
test('التكليف المفتوح: لا مُبطَل ولا مُصحَّح ولا بلا عمل', () => {
  const d = (id, x) => ({ id, action: 'ت' + id, item_id: 'P', ...x });
  const rows = openActionRows([d(1, { action_due: '2026-12-30' }), d(2, { voided_at: 'x' }), d(3), d(4, { supersedes_id: 3, action_due: '2026-12-20' }), d(5, { item_id: null }), d(6, { action_done_at: 'x' }), d(7)]);
  assert.deepEqual(rows.map(r => r.decisionId), [4, 1, 7]);
  assert.deepEqual([rows[0].id, rows[0].link_level, rows[0].source], ['dec:4', 'item', 'decision']);
});
