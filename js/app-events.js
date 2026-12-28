/**
 * app-events.js — ما لا تراه القاعدة من نفسها: الدخول والتصدير والطباعة، لـ«سجل المنصة» (wb_audit_app_event، v6_114).
 * لا ينتظرها أحد ولا توقف فعلاً: أي خطأ (دون اتصال، أو قبل الترحيل) تحذير في وحدة التحكم فقط.
 * ليست كتابة على البيانات، فلا تمر ببوابة «القيادة» (js/write-gate.js) ولا بطابور دون الاتصال.
 */
function send(adapter, ...args) {
  if (typeof adapter?.auditAppEvent !== 'function') return;   /* الوضع المحلي */
  Promise.resolve().then(() => adapter.auditAppEvent(...args)).catch(e => console.warn('app event:', args[0], e?.message || e));
}
/* دخول صريح: كلمة مرور أو مفتاح مرور أو رابط بريد؛ لا استعادة جلسة محفوظة */
export const noteSignIn = (adapter) => send(adapter, 'signin');
/* what: رمز من EXPORT_NAME (js/activity-log-model.js). format: csv أو json أو print */
export const noteExport = (adapter, what, format, rows = null) => send(adapter, 'export', what, format, rows);
