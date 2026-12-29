/**
 * components/undo.js (v6.48)
 * التراجع بعد الفعل بدل سؤال إضافي قبله (أفضل الممارسات للأفعال القابلة للعكس):
 *  • بعد الحذف إلى المحذوفات: «حُذف X · تراجع» يستعيده فوراً مع ما حُذف معه.
 *  • بعد حفظ تعديل: «حُفظت تعديلات X · تراجع» يعيد القيم السابقة للحقول التي تغيّرت فقط.
 */

import { toastUndo, toastSuccess, toastWarn, setUndoRepaint, navSeq } from './toast.js';
import { kindForStatus } from '../hierarchy-model.js';
import { writeRow } from '../queue-actions.js';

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
    writeRow(store, table, before.id);   /* قد تكون الصفحة الآن مجلساً آخر */
    await store.actUpdate(table, before.id, back, `تراجع عن تعديل «${label}»`);
    if (back.client_status === 'contracted') await restoreContract(store, table, before);
    await store.logAudit({ action: 'undo_edit', entity_type: table, entity_id: String(before.id), summary_ar: `تراجع عن تعديل «${label}»` });
    then();
  });
}

/* P1b: «تراجع» عن تحويل النوع: الحقول السابقة والنوع في تحديث واحد (قاعدة الخادم wb_items_client_rule تشتق النوع من حالة
   العميل، فتحديثان متتاليان يتركانه بالنوع الجديد)، ثم ختم التعاقد السابق.
   before: السجل قبل التحويل؛ from/to: النوع قبله وبعده؛ was: حقول أخرى غيّرها الحفظ نفسه. */
export function offerUndoConvert(store, { before, from, to, was = {}, message, after }) {
  /* نوع يخالف حالة العميل (بيانات قديمة) لا يقبله الخادم من جديد: لا نعد بتراجع لا يتم */
  const st = before.client_status || null;
  if (from !== 'product' && st && kindForStatus(st) !== from) { toastSuccess(message); return; }
  offerUndo(message, async () => {
    await store.convertItemKind({ id: before.id, name: before.name }, to, from,
      { ...was, client_status: st, entity_id: before.entity_id ?? null });
    await restoreContract(store, from, before);
  }, after);
}
const TABLE_OF_KIND = { product: 'products', initiative: 'initiatives', project: 'projects' };
/* العودة إلى «متعاقد» تختم الآن والمستخدم الحالي في الخادم؛ والقاعدة لا تعمل على تحديث الختمين وحدهما فيعودان كما كانا.
   إن تعذّر ذلك قيل صراحةً ما لم يُستعد. */
async function restoreContract(store, kind, before) {
  if (before.client_status !== 'contracted' || !before.contracted_at) return;
  try { await store.actUpdate(TABLE_OF_KIND[kind] || kind, before.id, { contracted_at: before.contracted_at, contracted_by: before.contracted_by ?? null }); }
  catch (e) { console.warn('contract stamp:', e?.message || e); toastWarn('عاد النوع والعميل، ولم يُستعد تاريخ التعاقد السابق ولا من سجّله'); }
}

/* v6.80: تراجع عام لفعل قابل للعكس (منح الصلاحيات): الفعل نُفِّذ، و«تراجع» يشغّل العكس */
export function offerUndo(message, undo, after, opts) {
  const then = afterIfSame(after);
  return toastUndo(message, async () => { await undo(); then(); }, opts);
}
