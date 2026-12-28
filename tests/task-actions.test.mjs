/* إنجاز المهمة من مكان واحد: التالية للمتكررة، والتراجع، والفشل — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { finishTask, createWorkTask, editWorkTask, removeTaskWithUndo } from '../js/task-actions.js';
import { Store } from '../js/store.js';

const build = (tasks, features = { taskPriority: true, taskStart: true }, over = {}) => {
  const s = new Store({ async create(_t, r) { return { ...r }; }, async update(_t, id, p) { return { id, ...p }; }, async remove() {}, ...over });
  s.full = { tasks, features, concepts: [], portfolios: [], products: [], initiatives: [], projects: [], individuals: [{ id: 'p1', name_ar: 'سارة' }, { id: 'p2', name_ar: 'نورة' }, { id: 'p3', name_ar: 'نورة' }] };
  return s;
};
const R = { id: 'r', title: 'تقرير', recur: 'weekly', due_date: '2026-01-05', start_date: '2026-01-04', link_level: 'council', link_id: 'c1', pf_kind: 'growth', assignee: 'سارة', assignee_individual_id: 'p1', source: 'mi', is_new: true, done: false };

test('المتكررة تولّد تالية واحدة بمسارها ومسؤولها ومدتها، والتراجع يحذفها ويعيد الأصل', async () => {
  const s = build([{ ...R }]);
  const f = await finishTask(s, 'r');
  assert.equal(s.full.tasks.length, 2);
  const n = s.full.tasks.find(t => t.id !== 'r');
  assert.deepEqual([n.pf_kind, n.assignee_individual_id, n.assignee, n.recur, n.done, n.is_new, n.source, n.link_id], ['growth', 'p1', 'سارة', 'weekly', false, false, 'manual', 'c1']);
  assert.equal(n.due_date, f.nextDue); assert.ok(n.start_date < n.due_date);
  await f.undo();
  assert.deepEqual(s.full.tasks.map(t => [t.id, t.done, t.done_at, t.is_new]), [['r', false, null, true]]);
});
test('التراجع يترك التالية إن أُنجزت، وغير المتكررة والمنجزة أصلاً بلا تالية', async () => {
  const s = build([{ ...R }, { id: 'x', title: 'س', done: false }]);
  const f = await finishTask(s, 'r');
  await s.taskUpdate(f.nextId, { done: true });
  await f.undo();
  assert.equal(s.full.tasks.length, 3);
  assert.equal((await finishTask(s, 'x')).nextDue, null);
  const again = await finishTask(s, 'x');
  await again.undo(); assert.equal(s.full.tasks.find(t => t.id === 'x').done, true, 'نقرة ثانية لا تفعل شيئاً');
  await assert.rejects(finishTask(s, 'zz'), /غير موجودة/);
});
test('تعذّر إنشاء التالية يعيد المهمة مفتوحة ويُبلَّغ الخطأ', async () => {
  const s = build([{ ...R }], undefined, { async create() { throw new Error('رفض'); } });
  await assert.rejects(finishTask(s, 'r'), /رفض/);
  assert.deepEqual([s.full.tasks.length, s.full.tasks[0].done, s.full.tasks[0].is_new], [1, false, true]);
});
test('مهمة على عمل: الاسم يُربط بفرد واحد مطابق فقط وحين يكون الدليل مفعّلاً', async () => {
  const s = build([], { governance: true });
  const a = await createWorkTask(s, { id: 9 }, { title: ' أ ', assignee: 'سارة', due: '2027-01-01' });
  assert.deepEqual([a.title, a.link_level, a.link_id, a.source, a.confidence, a.is_new, a.due_date, a.assignee_individual_id], ['أ', 'item', '9', 'manual', 'confirmed', false, '2027-01-01', 'p1']);
  const b = await createWorkTask(s, { id: 9 }, { title: 'ب', assignee: 'نورة' });
  assert.deepEqual([b.assignee, b.assignee_individual_id, b.due_date], ['نورة', undefined, null], 'اسمان متشابهان');
  assert.equal((await createWorkTask(build([]), { id: 9 }, { title: 'ج', assignee: 'سارة' })).assignee_individual_id, undefined);
});
test('الحذف والتراجع بالمعرّف نفسه، والمصدر الأقدم يُكتب بما تقبله القاعدة', async () => {
  const s = build([{ ...R }]);
  const undo = await removeTaskWithUndo(s, s.full.tasks[0]);
  assert.equal(s.full.tasks.length, 0);
  await undo(); await undo();
  assert.deepEqual(s.full.tasks.map(t => [t.id, t.pf_kind, t.source]), [['r', 'growth', 'manual']]);
});
test('لا خانة إنجاز تكتب done بنفسها: كلها من finishTask، وإلا انقطعت المتكررة بصمت', () => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith('.js') ? [`${d}/${e.name}`] : []);
  const root = new URL('../js', import.meta.url).pathname;
  const bad = walk(root).filter(p => !p.endsWith('/task-actions.js') && /taskUpdate\([^)]*\{\s*done: true/.test(readFileSync(p, 'utf8')));
  assert.deepEqual(bad.map(p => p.slice(root.length)), []);
});
test('مسؤول حُذف من الدليل لا يعطّل المتكررة: التالية باسمه نصاً', async () => {
  const s = build([{ ...R }], { taskPriority: true, taskStart: true, governance: true });
  s.full.individuals[0].deleted_at = '2026-01-01';
  const f = await finishTask(s, 'r'), n = s.full.tasks.find(t => t.id === f.nextId);
  assert.equal(s.full.tasks.find(t => t.id === 'r').done, true);
  assert.deepEqual([n.assignee, n.assignee_individual_id ?? null], ['سارة', null]);
});
test('تعديل الموعد وحده لا يعيد اسماً قديماً، ولا يكتب شيئاً إن لم يتغيّر شيء', async () => {
  const s = build([{ id: 'x', title: 'قديم', due_date: '2027-01-01', done: false }]), opened = { ...s.full.tasks[0] };
  await s.taskUpdate('x', { title: 'جديد' });
  const undo = await editWorkTask(s, opened, { title: 'قديم', assignee: '', due: '2027-02-01' });
  const row = () => { const t = s.full.tasks[0]; return [t.title, t.due_date]; };
  assert.deepEqual(row(), ['جديد', '2027-02-01']);
  await undo(); assert.deepEqual(row(), ['جديد', '2027-01-01']);
  assert.equal(await editWorkTask(s, s.full.tasks[0], { title: ' جديد ', due: '2027-01-01' }), null);
});
test('«تراجع» بعد حذف المهمة أو تغيير مسؤولها يعمل ولو حُذف المسؤول السابق من الدليل', async () => {
  const s = build([{ ...R }, { ...R, id: 'e' }], { taskPriority: true, taskStart: true, governance: true });
  s.full.individuals[0].deleted_at = '2026-01-01';
  const t = (id) => { const x = s.full.tasks.find(y => y.id === id); return [x?.assignee, x?.assignee_individual_id ?? null]; };
  const back = await removeTaskWithUndo(s, s.full.tasks[0]);
  await back(); assert.deepEqual(t('r'), ['سارة', null]);
  const e = s.full.tasks.find(x => x.id === 'e'), undo = await editWorkTask(s, { ...e }, { title: e.title, assignee: 'منى', due: e.due_date });
  assert.equal(t('e')[0], 'منى');
  await undo(); assert.deepEqual(t('e'), ['سارة', null]);
});
