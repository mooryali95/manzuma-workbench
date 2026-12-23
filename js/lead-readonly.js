/**
 * lead-readonly.js (T2 «هيكل واحد للوضعين»)
 * في «القيادة» تُفتح صفحات التشغيل كما هي بكثافة القراءة: بلا شريط ولا تحويل.
 * المنع الحقيقي في طبقة البيانات (write-gate.js: كل كتابة تُرفض برسالة بزر «انتقل إلى التشغيل»).
 * والإخفاء اختياري بعلامة صريحة لا بنص الزر: #app-root[data-ro="lead"] يخفي [data-mut] وسمات أفعال التعديل
 * المسماة في MUT_SELECTOR (css/components.css بالقائمة نفسها). الفلاتر والفرز والإغلاق والتنقل لا تُمس.
 */
/* سمات أفعال التعديل المعروفة (علامات صريحة في مواضع رسمها)؛ مرآة القاعدة في css/components.css */
export const MUT_SELECTOR = '[data-mut], [data-add], [data-add-here], [data-kind-add], [data-del], [data-remove], [data-edit], [data-save], [data-move], [data-tmove], [data-tadd], [data-tedit], [data-tdel], [data-done], [data-sel], [data-dec], [data-prio], [data-q-sel], [data-q-close-all], [data-wt-sel], [data-wt-edit], [data-assign], [data-grant], [data-revoke], [data-gap], [data-vacate], [data-unlink], [data-unset], [data-merge], [data-aff-change], [data-ws-act], [data-ws-add], [data-ws-move], [data-mi-act], [data-tr], [data-fs], [data-pc], [data-dh], [data-bl-a], [data-pi-undo], [data-drag], [data-cc-request], [data-cc-schedule], [data-sheet], [data-bind-council], [data-detach], [data-seed-all], [data-request-all], [data-add-council], [data-move-org], [data-eg-move], .drag-handle';

/* on: الصفحة الحالية تُقرأ في «القيادة» */
export function syncLeadReadOnly(root, on) {
  if (!root) return false;
  if (!on) { delete root.dataset.ro; return false; }
  root.dataset.ro = 'lead';
  return true;
}
