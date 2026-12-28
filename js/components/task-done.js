/**
 * components/task-done.js — «أُنجزت» بزر «تراجع» لكل خانة إنجاز: مهمة أو عدة مهام، بإشعار واحد.
 * منفصل عن task-actions.js لأن undo.js يستورد queue-actions.js، وهذا يستورد task-actions.js.
 * after يُستدعى بعد الإنجاز وبعد «تراجع». يعيد false إن تعذّر (والرسالة هنا).
 */
import { finishTask } from '../task-actions.js';
import { offerUndo } from './undo.js';
import { toastFail } from './toast.js';
import { count } from '../ar.js';
import { undoable } from '../one-op.js';
import { gregorian } from '../dates.js';

export async function finishWithToast(store, ids, after) {
  const list = [].concat(ids).map(String), done = [];
  try {
    const undo = await undoable(store, async (s) => {   /* عملية واحدة في «سجل المنصة»، و«تراجعها» عملية */
      const revert = async () => { while (done.length) { await done[done.length - 1].undo(); done.pop(); } };   /* يُستأنف من حيث توقف */
      try { for (const id of list) done.push(await finishTask(s, id)); }
      catch (e) { await revert().catch(() => {}); throw e; }   /* لا نصف دفعة بلا تراجع */
      return revert;
    });
    const t = (store.full.tasks || []).find(x => String(x.id) === list[0]), due = done[0]?.nextDue;
    if (list.length) offerUndo(list.length > 1 ? `أُنجزت ${count(list.length, 'task')}` : `أُنجزت «${t?.title || ''}»${due ? ` · التالية ${gregorian(due)}` : ''}`, undo, after);
    after?.();
    return true;
  } catch (e) {
    toastFail('إنجاز المهمة', e); after?.();
    return false;
  }
}
