/**
 * lead-readonly.js (T2 «هيكل واحد للوضعين»)
 * في «القيادة» تُفتح صفحات التشغيل كما هي بكثافة القراءة: بلا شريط ولا تحويل، وتُخفى أفعال التعديل فيها
 * (إضافة، تحرير، حذف، أرشفة، نقل، تحديد متعدد، سحب). الوضع لا يمنح ولا يسحب صلاحية؛ يخفي الأفعال فقط،
 * والتبديل إلى «التشغيل» يعيدها لمن يملك صلاحيتها. الفلاتر والبحث والتنقل تبقى.
 */

/* أفعال التعديل بنص الزر (عربي) أو رموزه */
export const MUTATING_RE = /(＋|^\s*\+|إضافة|أضف|حذف|احذف|تعديل|عدّل|حرّر|تحرير|حفظ|احفظ|أرشف|أرشفة|استرجع|أرجِع|انقل|نقل إلى|أنشئ|إنشاء|فعّل|تفعيل|استورد|أغلق|إغلاق|عيّن|تعيين|امنح|منح|رتّب|ترتيب|ادمج|دمج|ابدأ|اعتمد|اعتماد|تجاهل|سجّل|ارفع|رفع|غيّر|التقط|أصلح|إصلاح|ألغِ|تراجع|✎|✏|🗑)/;
/* حاويات لا تُمس: الفلاتر والبحث والتنقل والحوارات */
const KEEP = '.fp-pop, .fp, [class^="fp-"], .filter-panel, .flt, [data-filter], nav, [role="tablist"], [role="dialog"], .modal, .sheet, .drill-drawer, .dd';

export function isMutatingControl(el) {
  if (!el || el.closest(KEEP)) return false;
  if (el.matches('input[type="checkbox"], [draggable="true"], [contenteditable="true"], [data-drag], .drag-handle')) return true;
  if (!el.matches('button, [role="button"], a.btn')) return false;
  if (el.matches('a.btn') && !el.matches('[data-act], [data-action]')) return false;   /* الروابط تنقّل لا فعل */
  const t = `${el.textContent || ''} ${el.getAttribute('aria-label') || ''}`.trim();
  return MUTATING_RE.test(t);
}

function sweep(root) {
  for (const el of root.querySelectorAll('button, [role="button"], a.btn, input[type="checkbox"], [draggable="true"], [contenteditable="true"], [data-drag], .drag-handle')) {
    if (el.hasAttribute('data-ro-hidden') || !isMutatingControl(el)) continue;
    el.setAttribute('data-ro-hidden', '');
    el.hidden = true;
    if (el.getAttribute('draggable') === 'true') el.setAttribute('draggable', 'false');
  }
}

let observer = null;
/* on: الصفحة الحالية تُقرأ في «القيادة»؛ يعيد الحالة */
export function syncLeadReadOnly(root, on) {
  if (!root) return false;
  if (observer) { observer.disconnect(); observer = null; }
  if (!on) { delete root.dataset.ro; return false; }
  root.dataset.ro = 'lead';
  sweep(root);
  if (typeof MutationObserver === 'function') {
    observer = new MutationObserver(() => sweep(root));
    observer.observe(root, { childList: true, subtree: true });
  }
  return true;
}
