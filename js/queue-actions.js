/**
 * queue-actions.js (L6 «الطابور»): تنفيذ خطة الفعل الجماعي (queue-model: bulkPlan) و«تراجع» واحد قابل للاستئناف.
 * خارج Store (واجهته ثابتة) وبلا DOM: الصلاحية لكل صف بمجلسه، لا بالمجلس الحالي.
 */
import { undoPlan } from './queue-model.js';
import { miSetState } from './mi-actions.js';
import { reopenPatch } from './close-model.js';
import { resolveHome } from './hierarchy-model.js';
import { findWorkRow } from './links-model.js';
import { finishTask, reopenTask } from './task-actions.js';
import { undoable } from './one-op.js';

const nowIso = () => new Date().toISOString();

/* الكتابة في مجلس بعينه (مرآة canWrite في components/cockpit.js ← may(cid) في القمرة)، لا store.canWrite (المجلس الحالي):
   من يقترح في المجلس الحالي ويحرر في غيره يكتب في الآخر. roleIn(cid) في canWriteIn يستثني المقترِح في cid نفسه */
export function canWriteCouncil(store, cid) {
  if (cid == null || cid === '' || (store.isProposer && !store.auth?.canWriteIn)) return false;
  if (!store.auth) return store.adapter?.localCanWriteCouncil ? !!store.adapter.localCanWriteCouncil(cid) : true;
  return store.auth.canWriteIn ? !!store.auth.canWriteIn(cid) : !!store.auth.canWrite;
}
/* المقترِح في المجلس الحالي قد يكون كاتباً في cid: عندها يكتب ولا يقترح */
export const proposesIn = (store, cid) => !!store.isProposer && !canWriteCouncil(store, cid);
/* بوابة المتجر (assertWrite والمقترح) تقرأ المجلس الحالي لحظة كل كتابة، وإعادة الرسم بين كتابتين قد تعيده إلى مجلس الصفحة:
   فكل كتابة، تنفيذاً و«تراجعاً»، تدخل مجلسها قبلها مباشرة. من لا يكتب في الحالي ويكتب في cid ينتقل إليه. false = لا كتابة */
export function writeIn(store, cid) {
  if (!store.canWrite && canWriteCouncil(store, cid)) store.setCouncil?.(cid);
  return store.canWrite !== false;
}
/* مجلس السجل الآن (بعد أي نقل)؛ null لما لا مجلس له */
export function councilOfRow(store, table, id) {
  const f = store.full || {}, at = (t, x) => (f[t] || []).find(r => String(r.id) === String(x)), r = at(table, id);
  if (table === 'councils') return id;
  if (!r) return null;
  if (r.item_id != null) { const w = findWorkRow(f, r.item_id); return w ? resolveHome(w.row, f).councilId : null; }   /* مرحلة أو رابط: مجلس عمله */
  if (table === 'concepts') return at('portfolios', r.portfolio_id)?.council_id ?? r.council_id ?? null;
  return ['products', 'initiatives', 'projects'].includes(table) ? resolveHome(r, f).councilId : r.council_id ?? null;
}
export const writeRow = (store, table, id) => writeIn(store, councilOfRow(store, table, id));
/* P3: خطة العمل العامة (مراحله ومعالمه) بمجلس موطنه لا بالمجلس الحالي ← { cid, write, propose }
   write: يكتب ويُتم ويحذف؛ propose: المقترِح يضيف ويعدّل فيصير مقترحاً. مدير العمل بلا كتابة في المجلس يقرأ المراحل فقط */
export function planAccess(store, item) {
  const cid = resolveHome(item, store.full || store.state || {}).councilId ?? null;
  const write = cid != null ? canWriteCouncil(store, cid) : !store.isProposer && !!store.canWriteItem?.(item);
  return { cid, write, propose: !write && (store.auth?.canProposeIn ? cid != null && !!store.auth.canProposeIn(cid) : proposesIn(store, cid)) };
}
/* البوابة قبل كل كتابة في خطة العمل، و«تراجع» منها: قد يكون المستخدم انتقل إلى مجلس آخر */
export function enterPlan(store, item, { propose = false } = {}) {
  const a = planAccess(store, item);
  if (!a.write && !(propose && a.propose)) throw new Error('صلاحيتك على مجلس هذا العمل للقراءة فقط');
  if (a.propose && String(store.councilId ?? '') !== String(a.cid)) store.setCouncil?.(a.cid);
  else writeIn(store, a.cid);
}
/* تنفيذ الخطة خطوة خطوة؛ فشل جزئي ← عكس ما طُبّق (لا نصف دفعة بلا تراجع). يعيد دالة «تراجع» واحدة.
   «تراجع» قابل للاستئناف: كل خطوة عكس تُعلَّم عند نجاحها، فالإعادة بعد فشل تتخطى ما عُكس،
   والمهمة الغائبة أصلاً (حُذفت) تُعدّ معكوسة. */
export const execPlan = (store, plan) => undoable(store, (s) => runPlan(s, plan));   /* الفعل عملية واحدة في «سجل المنصة»، و«تراجعه» عملية */
async function runPlan(store, plan) {
  const done = [];
  const assertWrite = (cid) => { if (!canWriteCouncil(store, cid)) throw new Error('لا تملك صلاحية الكتابة في هذا المجلس'); };
  try {
    for (const o of plan.ops) {
      if (o.op === 'reqTask') {
        assertWrite(o.councilId);
        const task = await store.taskCreate(o.task);
        if (!task) throw new Error('تعذّر إنشاء المهمة');
        const rec = { op: o.op, taskId: String(task.id), reqId: o.reqId, before: null };
        done.push(rec);
        const row = (store.full?.council_reqs || []).find(r => String(r.id) === o.reqId);
        const before = { task_id: row?.task_id ?? null, status: row?.status ?? 'pending', due_on: row?.due_on ?? null };
        writeIn(store, o.councilId);
        await store.actUpdate('council_reqs', o.reqId, { task_id: String(task.id), status: 'doing', updated_at: nowIso() }, `إسناد «${row?.title || ''}» من الطابور`);
        rec.before = before;
      } else if (o.op === 'seatTask') {
        assertWrite(o.councilId);
        const task = await store.taskCreate(o.task);
        if (!task) throw new Error('تعذّر إنشاء المهمة');
        done.push({ op: o.op, taskId: String(task.id) });
      } else if (o.op === 'taskDone') {
        const { before, nextId } = await finishTask(store, o.id);
        done.push({ op: o.op, id: o.id, before, nextId });
      } else if (o.op === 'miIgnore') {
        await miSetState(store, { id: o.id }, 'ignored');
        done.push({ op: o.op, id: o.id });
      } else if (o.op === 'closeFormal') {
        /* D1: إغلاق هنا فقط عبر actUpdate (يصطف دون اتصال كأي تعديل)؛ لا plan-edit */
        writeRow(store, o.table, o.id);
        await store.actUpdate(o.table, o.id, o.patch, `إغلاق رسمي «${o.title}» من الطابور`);
        done.push({ op: o.op, table: o.table, id: o.id });
      }
    }
  } catch (e) { await revertSteps(store, undoPlan(done), new Set()).catch(() => {}); throw e; }
  const steps = undoPlan(done), reverted = new Set();
  return () => revertSteps(store, steps, reverted);
}
const hasTask = (store, id) => (store.full?.tasks || []).some(t => String(t.id) === String(id) && !t.deleted_at);
export async function revertSteps(store, steps, reverted) {
  for (let i = 0; i < steps.length; i++) {
    if (reverted.has(i)) continue;
    const s = steps[i];
    if (s.undo === 'removeTask') { if (hasTask(store, s.id)) await store.taskRemove(s.id); }
    else if (s.undo === 'restoreReq') { writeRow(store, 'council_reqs', s.id); await store.actUpdate('council_reqs', s.id, s.before, 'تراجع عن الإسناد'); }
    else if (s.undo === 'taskOpen') await reopenTask(store, s.id, s);
    else if (s.undo === 'miState') await miSetState(store, { id: s.id }, s.state);
    else if (s.undo === 'reopen') { writeRow(store, s.table, s.id); await store.actUpdate(s.table, s.id, reopenPatch(), 'تراجع عن الإغلاق الرسمي'); }
    reverted.add(i);
  }
}

