/**
 * task-actions.js — إنجاز المهمة وإضافتها وحذفها من مكان واحد لكل الصفحات، بلا DOM.
 * الإنجاز يولّد التالية للمهمة المتكررة، والتراجع يعيد كل شيء كما كان ويُستأنف بأمان إن تعثّر.
 */
import { nextOccurrence, dbSource } from './tasks-model.js';
import { spanOf, addDays, duePatch } from './task-timeline-model.js';
import { isOpenTask, isWriter, sharingOn } from './task-core.js';
import { softFail } from './soft-fail.js';

const find = (store, id) => (store.full?.tasks || []).find(t => String(t.id) === String(id));
const directory = (full) => (full?.features?.governance ? (full.individuals || []).filter(p => !p.deleted_at) : []);
/* المحذوف من الدليل يرفضه المتجر معرّفاً، فيبقى اسمه نصاً ولا تتعطل المتكررة */
const inDirectory = (full, id) => !full?.features?.governance || directory(full).some(p => String(p.id) === String(id));

/* معرّف التالية من أصلها وموعدها (مرآة wb_tasks_next_for_writer): إنجازان لمهمة واحدة لا يولّدان تاليتين */
export const nextIdOf = (id, due) => `${String(id).split('~')[0]}~${String(due).replace(/-/g, '')}`;
/* المهمة التالية للمتكررة، أو null. مع المشاركة: يراها من يرى الأصل، وعلى مرحلته */
function nextRec(store, t) {
  if (!t.recur || !store.taskPriorityEnabled) return null;
  const due = nextOccurrence(t.due_date, t.recur), span = spanOf(t);   /* v6.44: التالية تحمل مدة الأصل */
  if (!due) return null;
  return {
    ...(store.taskStartEnabled && span?.days > 1 ? { start_date: addDays(due, 1 - span.days) } : {}),
    title: t.title, link_level: t.link_level, link_id: t.link_id, confidence: 'confirmed',
    ...(t.pf_kind ? { pf_kind: t.pf_kind } : {}),
    ...(t.assignee_individual_id && inDirectory(store.full, t.assignee_individual_id) ? { assignee_individual_id: t.assignee_individual_id } : {}),
    assignee: t.assignee || null, source: dbSource(t, sharingOn(store.full)), priority: Number(t.priority) || 2,
    recur: t.recur, due_date: due, is_new: false,
    ...(sharingOn(store.full) ? {
      id: nextIdOf(t.id, due), history: [{ at: new Date().toISOString(), text: 'التالية لمهمة متكررة', next_of: String(t.id) }],
      ...(t.phase_id ? { phase_id: t.phase_id } : {}),
      ...(t.follow_work ? { follow_work: true } : t.follow_council_id ? { follow_council_id: t.follow_council_id } : {}),
      ...(t.share_person_id && inDirectory(store.full, t.share_person_id) ? { share_person_id: t.share_person_id } : {})
    } : {})
  };
}

/* التالية التي ولّدتها هذه المهمة، كتبتُها ولم يمسّها أحد: updated_at كما وُلدت */
const untouchedNext = (store, id) => (store.full?.tasks || []).find(t => isOpenTask(t) && isWriter(t, store.myUserId)
  && (t.history || []).some(h => h?.next_of != null && String(h.next_of) === String(id)) && t.updated_at != null && Date.parse(t.updated_at) === Date.parse(t.created_at));

/* إعادة الفتح من كل مكان: التالية تُحذف ما بقيت مفتوحة، ثم تعود المهمة. ما حُذف أو أُنجز منذئذٍ يُترك.
   مهمة غيري: done وحده، والخادم يحذف تاليتها. بلا nextId (من قائمة المنجز، وnull يعني لا تالية) تُحذف تالية هذه المهمة التي لم تُمس */
export async function reopenTask(store, id, { before = {}, nextId } = {}) {
  const t = find(store, id);
  if (t && !isWriter(t, store.myUserId)) { await store.taskUpdate(id, { done: false, done_at: null }); return { reload: !!t.recur }; }
  const next = nextId === undefined ? untouchedNext(store, id) : nextId && find(store, nextId);
  if (next && isOpenTask(next)) await store.taskRemove(next.id);
  if (find(store, id)) await store.taskUpdate(id, { done: false, done_at: null, ...before });
  return { reload: false };
}

/* يعيد { undo, nextDue, nextId, before, reload }. إن تعذّرت التالية عادت المهمة مفتوحة وأُبلغ الخطأ، فلا تنقطع السلسلة بصمت.
   مهمة كتبها غيري: يُرسل الإنجاز وحده، والخادم يولّد تاليتها لكاتبها. reload: على الخادم ما لم يصل (يقرؤه freshen) */
export async function finishTask(store, id) {
  const t = find(store, id);
  if (!t) throw new Error('المهمة غير موجودة');
  if (t.done) return { undo: async () => {}, nextDue: null, nextId: null, before: null, reload: false };
  const done_at = new Date().toISOString();
  if (!isWriter(t, store.myUserId)) {
    await store.taskUpdate(id, { done: true, done_at });
    return { undo: () => reopenTask(store, id), nextDue: null, nextId: null, before: { done: false, done_at: null }, reload: !!t.recur };
  }
  const before = { done: false, done_at: t.done_at ?? null, is_new: !!t.is_new };
  const rec = nextRec(store, t);
  await store.taskUpdate(id, { done: true, done_at, is_new: false });
  let next = null, reload = false;
  if (rec && !(rec.id && find(store, rec.id))) {
    try { next = await store.taskCreate(rec); }
    catch (e) {
      /* 23505: وُلدت التالية نفسها من جهاز آخر أو من الخادم. الإنجاز صحيح، ولا يحذفها «تراجع» هذا */
      if (rec.id && e?.code === '23505') reload = true;
      else { await store.taskUpdate(id, before).catch(softFail('task:rollback')); throw e; }
    }
  }
  const nextId = next ? String(next.id) : null;
  return { undo: () => reopenTask(store, id, { before, nextId }), nextDue: next ? rec.due_date : null, nextId, before, reload };
}
/* بعد إنجاز ولّد الخادم تاليته: قراءة واحدة حين يوجد اتصال. فشلها لا يمس الإنجاز */
export function freshen(store, results) {
  if (![].concat(results).some(r => r?.reload) || !store.online) return null;
  return store.reload().catch(softFail('task:next'));
}

/* المسؤول بالاسم؛ المطابق لفرد واحد في الدليل يُربط به. والمتشابهون يُختارون بمعرّفهم: «الاسم · المعرّف» */
export const personLabel = (p, same) => (same ? `${p.name_ar} · ${p.id}` : p.name_ar);
export function assigneeOf(store, assignee, was = null) {
  const name = String(assignee || '').trim(), all = name ? directory(store.full) : [];
  const exact = all.filter(p => personLabel(p, true) === name), who = exact.length ? exact : all.filter(p => String(p.name_ar || '').trim() === name);
  return { assignee: exact.length ? exact[0].name_ar : name || null, ...(who.length === 1 ? { assignee_individual_id: who[0].id } : was?.assignee_individual_id ? { assignee_individual_id: null } : {}) };
}
/* مهمة على عمل. share: ما اختاره الكاتب في «من يراها؟» (task-share.js) */
export function createWorkTask(store, item, { title, assignee = '', due = '', phase = '', share = {} } = {}) {
  return store.taskCreate({ title: String(title || '').trim().slice(0, 300), link_level: 'item', link_id: String(item.id), source: 'manual', confidence: 'confirmed',
    is_new: false, due_date: due || null, ...(phase ? { phase_id: phase } : {}), ...assigneeOf(store, assignee), ...share });
}
/* ما يكتبه «تراجع»: مسؤول حُذف من الدليل يعود باسمه بلا معرّفه، وإلا رفضه المتجر وضاعت المهمة */
export const alive = (store, row) => {
  const { follow_council_id, ...rest } = row, out = row.follow_work ? rest : row;   /* مجلس العمل تملؤه القاعدة */
  return row.assignee_individual_id && !inDirectory(store.full, row.assignee_individual_id) ? { ...out, assignee_individual_id: null, ...(row.share_person_id ? { share_person_id: null } : {}) } : out;
};

/* تعديل العنوان والمسؤول والموعد: يُكتب ما غيّره المستخدم وحده، فلا يُعاد اسم قديم فوق تعديل من جهاز آخر.
   يعيد دالة التراجع، أو null إن لم يتغيّر شيء */
export async function editWorkTask(store, task, { title, assignee = '', due = '', phase, share = {} } = {}) {
  const T = (v) => String(v || '').trim(), day = String(due || '').slice(0, 10), found = assigneeOf(store, assignee, task);
  const named = T(assignee) === T(task.assignee) || (found.assignee === (task.assignee || null) && String(found.assignee_individual_id ?? '') === String(task.assignee_individual_id ?? '')) ? {} : found;
  const patch = { ...(T(title) === T(task.title) ? {} : { title: T(title).slice(0, 300) }),
    ...(day === String(task.due_date || '').slice(0, 10) ? {} : duePatch(task, day || null)), ...named,
    ...(phase === undefined || String(phase || '') === String(task.phase_id || '') ? {} : { phase_id: phase || null }), ...share };
  if (!Object.keys(patch).length) return null;
  const before = Object.fromEntries([...new Set([...Object.keys(patch), ...('follow_work' in patch ? ['follow_council_id'] : []), ...('follow_council_id' in patch ? ['follow_work'] : [])])].map(k => [k, task[k] ?? (k === 'follow_work' ? false : null)]));
  await store.taskUpdate(task.id, patch);
  return async () => { if (find(store, task.id)) await store.taskUpdate(task.id, alive(store, before)); };
}

/* حذف مهمة؛ التراجع يعيد الصف نفسه بمعرّفه، فتبقى إشارة المتطلب إليها (council_reqs.task_id) */
export async function removeTaskWithUndo(store, task) {
  const row = { ...task, source: dbSource(task, sharingOn(store.full)) };
  await store.taskRemove(row.id);
  return async () => { if (!find(store, row.id)) await store.taskCreate(alive(store, row)); };
}
