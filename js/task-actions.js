/**
 * task-actions.js — إنجاز المهمة وإضافتها وحذفها من مكان واحد لكل الصفحات، بلا DOM.
 * الإنجاز يولّد التالية للمهمة المتكررة، والتراجع يعيد كل شيء كما كان ويُستأنف بأمان إن تعثّر.
 */
import { nextOccurrence, dbSource } from './tasks-model.js';
import { spanOf, addDays, duePatch } from './task-timeline-model.js';
import { isOpenTask } from './task-core.js';
import { softFail } from './soft-fail.js';

const find = (store, id) => (store.full?.tasks || []).find(t => String(t.id) === String(id));
const directory = (full) => (full?.features?.governance ? (full.individuals || []).filter(p => !p.deleted_at) : []);
/* المحذوف من الدليل يرفضه المتجر معرّفاً، فيبقى اسمه نصاً ولا تتعطل المتكررة */
const inDirectory = (full, id) => !full?.features?.governance || directory(full).some(p => String(p.id) === String(id));

/* المهمة التالية للمتكررة، أو null */
function nextRec(store, t) {
  if (!t.recur || !store.taskPriorityEnabled) return null;
  const due = nextOccurrence(t.due_date, t.recur), span = spanOf(t);   /* v6.44: التالية تحمل مدة الأصل */
  if (!due) return null;
  return {
    ...(store.taskStartEnabled && span?.days > 1 ? { start_date: addDays(due, 1 - span.days) } : {}),
    title: t.title, link_level: t.link_level, link_id: t.link_id, confidence: 'confirmed',
    ...(t.pf_kind ? { pf_kind: t.pf_kind } : {}),
    ...(t.assignee_individual_id && inDirectory(store.full, t.assignee_individual_id) ? { assignee_individual_id: t.assignee_individual_id } : {}),
    assignee: t.assignee || null, source: dbSource(t), priority: Number(t.priority) || 2,
    recur: t.recur, due_date: due, is_new: false
  };
}

/* التراجع عن الإنجاز: التالية تُحذف ما بقيت مفتوحة، ثم تعود المهمة. ما حُذف أو أُنجز منذئذٍ يُترك */
export async function reopenTask(store, id, { before = {}, nextId = null } = {}) {
  if (nextId && isOpenTask(find(store, nextId))) await store.taskRemove(nextId);
  if (find(store, id)) await store.taskUpdate(id, { done: false, done_at: null, ...before });
}

/* يعيد { undo, nextDue, nextId, before }. إن تعذّرت التالية عادت المهمة مفتوحة وأُبلغ الخطأ، فلا تنقطع السلسلة بصمت */
export async function finishTask(store, id) {
  const t = find(store, id);
  if (!t) throw new Error('المهمة غير موجودة');
  if (t.done) return { undo: async () => {}, nextDue: null, nextId: null, before: null };
  const before = { done: false, done_at: t.done_at ?? null, is_new: !!t.is_new };
  const rec = nextRec(store, t);
  await store.taskUpdate(id, { done: true, done_at: new Date().toISOString(), is_new: false });
  let next = null;
  if (rec) {
    try { next = await store.taskCreate(rec); }
    catch (e) { await store.taskUpdate(id, before).catch(softFail('task:rollback')); throw e; }
  }
  const nextId = next ? String(next.id) : null;
  return { undo: () => reopenTask(store, id, { before, nextId }), nextDue: next ? rec.due_date : null, nextId, before };
}

/* المسؤول بالاسم؛ المطابق لفرد واحد في الدليل يُربط به */
function assigneeOf(store, assignee, was = null) {
  const name = String(assignee || '').trim(), who = name ? directory(store.full).filter(p => String(p.name_ar || '').trim() === name) : [];
  return { assignee: name || null, ...(who.length === 1 ? { assignee_individual_id: who[0].id } : was?.assignee_individual_id ? { assignee_individual_id: null } : {}) };
}
/* مهمة على عمل */
export function createWorkTask(store, item, { title, assignee = '', due = '' } = {}) {
  return store.taskCreate({ title: String(title || '').trim().slice(0, 300), link_level: 'item', link_id: String(item.id), source: 'manual', confidence: 'confirmed',
    is_new: false, due_date: due || null, ...assigneeOf(store, assignee) });
}
/* ما يكتبه «تراجع»: مسؤول حُذف من الدليل يعود باسمه بلا معرّفه، وإلا رفضه المتجر وضاعت المهمة */
const alive = (store, row) => (row.assignee_individual_id && !inDirectory(store.full, row.assignee_individual_id) ? { ...row, assignee_individual_id: null } : row);

/* تعديل العنوان والمسؤول والموعد: يُكتب ما غيّره المستخدم وحده، فلا يُعاد اسم قديم فوق تعديل من جهاز آخر.
   يعيد دالة التراجع، أو null إن لم يتغيّر شيء */
export async function editWorkTask(store, task, { title, assignee = '', due = '' } = {}) {
  const T = (v) => String(v || '').trim(), day = String(due || '').slice(0, 10);
  const patch = { ...(T(title) === T(task.title) ? {} : { title: T(title).slice(0, 300) }),
    ...(day === String(task.due_date || '').slice(0, 10) ? {} : duePatch(task, day || null)), ...(T(assignee) === T(task.assignee) ? {} : assigneeOf(store, assignee, task)) };
  if (!Object.keys(patch).length) return null;
  const before = Object.fromEntries(Object.keys(patch).map(k => [k, task[k] ?? null]));
  await store.taskUpdate(task.id, patch);
  return async () => { if (find(store, task.id)) await store.taskUpdate(task.id, alive(store, before)); };
}

/* حذف مهمة؛ التراجع يعيد الصف نفسه بمعرّفه، فتبقى إشارة المتطلب إليها (council_reqs.task_id) */
export async function removeTaskWithUndo(store, task) {
  const row = { ...task, source: dbSource(task) };
  await store.taskRemove(row.id);
  return async () => { if (!find(store, row.id)) await store.taskCreate(alive(store, row)); };
}
