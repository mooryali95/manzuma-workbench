/**
 * components/task-done.js — «أُنجزت» بزر «تراجع» لكل خانة إنجاز: مهمة أو عدة مهام، بإشعار واحد.
 * منفصل عن task-actions.js لأن undo.js يستورد queue-actions.js، وهذا يستورد task-actions.js.
 * after يُستدعى بعد الإنجاز وبعد «تراجع». يعيد false إن تعذّر (والرسالة هنا).
 */
import { finishTask, reopenTask, freshen } from '../task-actions.js';
import { sharingOn, isWriter } from '../task-core.js';
import { offerUndo } from './undo.js';
import { toastFail } from './toast.js';
import { count } from '../ar.js';
import { inOneOp, undoable } from '../one-op.js';
import { gregorian } from '../dates.js';

/* نقرة مزدوجة: القائمة تُعاد فيقع الصف التالي تحت المؤشر، والنقرة الثانية تنجزه. فتُهمل علامة تتبع أخرى قبل 400 مللي ثانية */
let lastTick = -Infinity;
export function tooSoon(store, box) {
  if (!sharingOn(store.full)) return false;
  const now = performance.now(), hit = now - lastTick < 400;
  if (!hit) lastTick = now;
  else if (box?.type === 'checkbox') box.checked = !box.checked;
  return hit;
}
/* مفتاح واحد ينجز مهمة واحدة: من أبقى Enter مضغوطاً ينتقل تركيزه إلى الخانة التالية، فيُهمل تكرار المفتاح عليها */
export const dropRepeat = (store, e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ') && sharingOn(store.full)) e.preventDefault(); };
export const oneKey = (store, boxes) => { for (const b of boxes) b.addEventListener('keydown', (e) => dropRepeat(store, e)); };
/* بعد الإنجاز يعود التركيز إلى الخانة التالية، وبعد «تراجع» إلى الخانة نفسها، وإلا إلى عنوان القائمة. لا يُسحب ممن انتقل؛
   وزر «تراجع» في الإشعار يزول بعد الضغط، فالتركيز عليه مفقود */
export function focusBack(key, id, head) {
  const all = [...document.querySelectorAll(`[${key}]`)].map(x => x.getAttribute(key)), i = all.indexOf(String(id)), next = all[i + 1] ?? all[i - 1];
  let ids = [next, id];
  return () => {
    const a = document.activeElement;
    if (a && a !== document.body && !a.closest('.toast')) return;
    const el = ids.map(v => [...document.querySelectorAll(`[${key}]`)].find(x => x.getAttribute(key) === String(v) && x.offsetParent)).find(Boolean) || document.querySelector(head);
    ids = [id, next];
    if (el && !el.matches('a[href],button,input,[tabindex]')) el.tabIndex = -1;
    el?.focus({ preventScroll: true });
  };
}
export async function finishWithToast(store, ids, after) {
  const list = [].concat(ids).map(String), done = [];
  let all = [];
  try {
    const undo = await undoable(store, async (s) => {   /* عملية واحدة في «سجل المنصة»، و«تراجعها» عملية */
      const revert = async () => { while (done.length) { await done[done.length - 1].undo(); done.pop(); } freshen(store, all); };   /* يُستأنف من حيث توقف */
      try { for (const id of list) done.push(await finishTask(s, id)); }
      catch (e) { await revert().catch(() => {}); throw e; }   /* لا نصف دفعة بلا تراجع */
      all = done.slice();
      return revert;
    });
    const t = (store.full.tasks || []).find(x => String(x.id) === list[0]), due = done[0]?.nextDue;
    const others = sharingOn(store.full) && !store.online && list.some(id => { const x = (store.full.tasks || []).find(r => String(r.id) === id); return x && !isWriter(x, store.myUserId); });
    if (others) offerUndo('حُفظ الإنجاز على جهازك، ويُرسل حين يعود الاتصال.', undo, after);
    else if (list.length) offerUndo(list.length > 1 ? `أُنجزت ${count(list.length, 'task')}` : `أُنجزت «${t?.title || ''}»${due ? ` · التالية ${gregorian(due)}` : ''}`, undo, after);
    after?.();
  } catch (e) {
    toastFail('إنجاز المهمة', e); after?.();
    return false;
  }
  freshen(store, all);   /* خارج try: فشل القراءة لا يقول إن الإنجاز فشل */
  return true;
}

/* «أعد فتحها» من قائمة المنجز في أي صفحة */
export async function reopenWithToast(store, id, after, opts) {
  let res = null;
  try { res = await inOneOp(store, (s) => reopenTask(s, id, opts)); }
  catch (e) { toastFail('تحديث المهمة', e); after?.(); return false; }
  after?.();
  freshen(store, res);
  return true;
}
