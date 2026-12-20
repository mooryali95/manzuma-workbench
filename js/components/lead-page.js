/**
 * components/lead-page.js (R2 «الوضع يصل إلى الصفحة»)
 * أدوات صفحات «القيادة» المشتركة:
 *  - leadReadOnly(el): يُسقط من جسم صفحة مضمَّن (أجسام «الخطة») أدوات التشغيل: الخانات وأشرطة الأفعال الجماعية
 *    وأزرار «＋ …» وأدوات التحرير؛ ويُبقي الفعلين المسموحين في القيادة: اعتماد القرار/الخطة وضبط هدف السنة (للمالك).
 *  - observeLeadReadOnly(el): يعيد التطبيق كلما أعاد الجسم رسم نفسه.
 * الصفحات التي تملك قالب قيادة خاصاً (نظرة، المحافظ، المجالس، اليوم) لا تحتاجه: قالبها يُرسم بلا أدوات أصلاً.
 */
/* المسموح في «القيادة»: اعتماد (data-approve*، data-ap-plan = هدف السنة) */
const KEEP = '.fp-opt, .fp-opt *, [data-filter-panel] *, .filter-panel *, [data-gk], [data-ap-plan], [data-approve], [data-cb-approve], [data-plan-approve], [data-exec-approve], [data-exec-goal]';
const DROP = [
  'input[type="checkbox"]', '[data-bulk]', '.bulk-bar', '.ad-bulk', '[data-found-project]', '[data-found-council]',
  '[data-found-org]', '[data-found-new]', '[data-found-attach]', '[data-found-detach]', '[data-ap-add]', '[data-ap-link]', '[data-ap-edit]', '[data-ap-unlink]', '[data-add-step]', '[data-build]'
].join(', ');

export function leadReadOnly(el) {
  if (!el) return 0;
  let n = 0;
  for (const x of el.querySelectorAll(DROP)) {
    /* الفلترة قراءة: خيارات مكوّن الفلترة وفلاتر اللوحة (data-gk) تبقى */
    if (x.matches(KEEP) || x.closest('.fp-opt, .fp, [data-gk]')) continue;
    /* الخانة داخل <label>: يُسقط الوسم كله فلا يبقى نصّ بلا عنصر */
    const host = x.matches('input[type="checkbox"]') ? (x.closest('label') || x) : x;
    host.remove(); n++;
  }
  for (const b of el.querySelectorAll('button, a.btn')) {
    if (b.matches(KEEP) || !b.isConnected) continue;
    if (/^\s*[＋+]/.test(b.textContent || '')) { b.remove(); n++; }
  }
  return n;
}

export function observeLeadReadOnly(el) {
  if (!el || typeof MutationObserver === 'undefined') return null;
  leadReadOnly(el);
  let busy = false;
  const mo = new MutationObserver(() => {
    if (!el.isConnected) { mo.disconnect(); return; }   /* الجسم فُصل (تنقّل أو رسم جديد): لا مراقب يتسرّب */
    if (busy) return;
    busy = true;
    try { leadReadOnly(el); } finally { busy = false; }
  });
  mo.observe(el, { childList: true, subtree: true });
  return mo;
}
