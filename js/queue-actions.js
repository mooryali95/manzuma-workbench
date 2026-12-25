/**
 * queue-actions.js (L6 «الطابور»): تنفيذ خطة الفعل الجماعي (queue-model: bulkPlan) و«تراجع» واحد قابل للاستئناف.
 * خارج Store (واجهته ثابتة) وبلا DOM: الصلاحية لكل صف بمجلسه، لا بالمجلس الحالي.
 */
import { undoPlan } from './queue-model.js';
import { miSetState } from './mi-actions.js';
import { reopenPatch } from './close-model.js';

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
/* بوابة المتجر (assertWrite والمقترح) تقرأ المجلس الحالي: من لا يكتب فيه ويكتب في cid ينتقل إليه قبل الفعل. false = لا كتابة */
export function writeIn(store, cid) {
  if (!store.canWrite && canWriteCouncil(store, cid)) store.setCouncil?.(cid);
  return store.canWrite !== false;
}
/* تنفيذ الخطة خطوة خطوة؛ فشل جزئي ← عكس ما طُبّق (لا نصف دفعة بلا تراجع). يعيد دالة «تراجع» واحدة.
   «تراجع» قابل للاستئناف: كل خطوة عكس تُعلَّم عند نجاحها، فالإعادة بعد فشل تتخطى ما عُكس،
   والمهمة الغائبة أصلاً (حُذفت) تُعدّ معكوسة. */
export async function execPlan(store, plan) {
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
        await store.actUpdate('council_reqs', o.reqId, { task_id: String(task.id), status: 'doing', updated_at: nowIso() }, `إسناد «${row?.title || ''}» من الطابور`);
        rec.before = before;
      } else if (o.op === 'seatTask') {
        assertWrite(o.councilId);
        const task = await store.taskCreate(o.task);
        if (!task) throw new Error('تعذّر إنشاء المهمة');
        done.push({ op: o.op, taskId: String(task.id) });
      } else if (o.op === 'taskDone') {
        await store.taskUpdate(o.id, { done: true, done_at: nowIso() });
        done.push({ op: o.op, id: o.id });
      } else if (o.op === 'miIgnore') {
        await miSetState(store, { id: o.id }, 'ignored');
        done.push({ op: o.op, id: o.id });
      } else if (o.op === 'closeFormal') {
        /* D1: إغلاق هنا فقط عبر actUpdate (يصطف دون اتصال كأي تعديل)؛ لا plan-edit */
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
    else if (s.undo === 'restoreReq') await store.actUpdate('council_reqs', s.id, s.before, 'تراجع عن الإسناد');
    else if (s.undo === 'taskOpen') { if (hasTask(store, s.id)) await store.taskUpdate(s.id, { done: false, done_at: null }); }
    else if (s.undo === 'miState') await miSetState(store, { id: s.id }, s.state);
    else if (s.undo === 'reopen') await store.actUpdate(s.table, s.id, reopenPatch(), 'تراجع عن الإغلاق الرسمي');
    reverted.add(i);
  }
}

