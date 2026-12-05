/**
 * components/undo.js (v6.48)
 * التراجع بعد الفعل بدل سؤال إضافي قبله (أفضل الممارسات للأفعال القابلة للعكس):
 *  • بعد الحذف إلى المحذوفات: «حُذف X · تراجع» يستعيده فوراً مع ما حُذف معه.
 *  • بعد حفظ تعديل: «حُفظت تعديلات X · تراجع» يعيد القيم السابقة للحقول التي تغيّرت فقط.
 */

import { toastUndo, toastSuccess } from './toast.js';

export function offerUndoDelete(store, table, id, label, after) {
  if (!store.trashEnabled) { toastSuccess(`حُذف «${label}»`); return; }
  toastUndo(`حُذف «${label}» إلى المحذوفات`, async () => {
    const entry = (store.full.trash || []).find(t => t._tb === table && String(t.id) === String(id));
    if (!entry) throw new Error('لم يُعثر عليه في المحذوفات');
    await store.restoreTrash(entry);
    after?.();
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
  toastUndo(`حُفظت تعديلات «${label}»`, async () => {
    await store.actUpdate(table, before.id, back, `تراجع عن تعديل «${label}»`);
    await store.logAudit({ action: 'undo_edit', entity_type: table, entity_id: String(before.id), summary_ar: `تراجع عن تعديل «${label}»` });
    after?.();
  });
}

/* v6.80: تراجع عام لفعل قابل للعكس (منح الصلاحيات): الفعل نُفِّذ، و«تراجع» يشغّل العكس */
export function offerUndo(message, undo, after) {
  toastUndo(message, async () => { await undo(); after?.(); });
}
