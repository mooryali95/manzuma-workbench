/**
 * components/undo.js (v6.48)
 * التراجع بعد الفعل بدل سؤال إضافي قبله (أفضل الممارسات للأفعال القابلة للعكس):
 *  • بعد الحذف إلى المحذوفات: «حُذف X · تراجع» يستعيده فوراً مع ما حُذف معه.
 *  • بعد حفظ تعديل: «حُفظت تعديلات X · تراجع» يعيد القيم السابقة للحقول التي تغيّرت فقط.
 */

import { toastUndo, toastSuccess, setUndoRepaint, navSeq } from './toast.js';

/* G: «تراجع» بعد مغادرة الصفحة. القرار: يبقى التنبيه بعد التنقل (إغلاقه عند hashchange يُضيّع فرصة التراجع
   على من انتقل ليتحقق من الأثر)، لكن after المرتبط بالصفحة القديمة لا يُستدعى إن تغيّر الرابط؛ يُعاد رسم الصفحة
   الحالية بدله (refreshHook = router.softRefresh). */
let refreshHook = null;
export function setUndoRefresh(fn) { refreshHook = typeof fn === 'function' ? fn : null; setUndoRepaint(refreshHook); }
/* يغلّف after: يُستدعى إن بقي الرابط كما كان عند عرض التنبيه، وإلا إعادة رسم الصفحة الحالية */
/* G (AR5): المقارنة بعدّاد التنقل (hashchange) لا بالرابط كاملاً: تغيير الفلاتر على الصفحة نفسها ليس مغادرة */
export function afterIfSame(after, seq = navSeq()) {
  return () => {
    if (navSeq() === seq) after?.();   /* وإلا: toastUndo يعيد رسم الصفحة الحالية بعد التراجع */
  };
}

export function offerUndoDelete(store, table, id, label, after) {
  if (!store.trashEnabled) { toastSuccess(`حُذف «${label}»`); return; }
  const back = afterIfSame(after);
  toastUndo(`حُذف «${label}» إلى المحذوفات`, async () => {
    const entry = (store.full.trash || []).find(t => t._tb === table && String(t.id) === String(id));
    if (!entry) throw new Error('لم يُعثر عليه في المحذوفات');
    await store.restoreTrash(entry);
    back();
  });
}

/* before: السجل قبل الحفظ، patch: ما حُفظ. يعيد القيم السابقة لما تغيّر فقط */
export function offerUndoEdit(store, table, before, patch, label, after) {
  const back = {};
  for (const k of Object.keys(patch || {})) {
    const was = before?.[k] ?? null, now = patch[k] ?? null;
    if (JSON.stringify(was) !== JSON.stringify(now)) back[k] = was;
  }
  if (!Object.keys(back).length) { toastSuccess('حُفظ'); return; }
  const then = afterIfSame(after);
  toastUndo(`حُفظت تعديلات «${label}»`, async () => {
    await store.actUpdate(table, before.id, back, `تراجع عن تعديل «${label}»`);
    await store.logAudit({ action: 'undo_edit', entity_type: table, entity_id: String(before.id), summary_ar: `تراجع عن تعديل «${label}»` });
    then();
  });
}

/* v6.80: تراجع عام لفعل قابل للعكس (منح الصلاحيات): الفعل نُفِّذ، و«تراجع» يشغّل العكس */
export function offerUndo(message, undo, after) {
  const then = afterIfSame(after);
  toastUndo(message, async () => { await undo(); then(); });
}
