/**
 * write-gate.js (T2 «هيكل واحد للوضعين»)
 * بوابة الكتابة الواحدة: في «القيادة» على صفحة تُقرأ (leadReadOnly) يُرفض كل تعديل في طبقة البيانات
 * (Store.assertWrite وStore.markLocalWrite اللذان تمر بهما كل كتابة)، مهما كان الزر أو الاختصار.
 * التطبيق يضبط المِجسّ (setWriteGate) والمنبّه (onRefuse: رسالة هادئة بزر «انتقل إلى التشغيل»).
 * act: اسم الفعل حين يستثنيه المِجسّ في صفحته (P1b: 'decision' = اعتماد القرار على صفحات التفاصيل)؛ وغيره يُرفض كما كان.
 * الوضع لا يمنح صلاحية: البوابة ترفض فقط، والصلاحيات تُفحص بعدها كما هي.
 */
export const LEAD_RO_MSG = 'التعديل من «التشغيل»: «القيادة» للقراءة هنا';
let probe = null, notify = null, bypass = 0;
export function setWriteGate(fn, onRefuse = null) {
  probe = typeof fn === 'function' ? fn : null;
  notify = typeof onRefuse === 'function' ? onRefuse : null;
}
/* كتابة نظامية (تنظيف تلقائي، مزامنة) لا يطلبها المستخدم: تمر */
export async function systemWrite(fn) { bypass++; try { return await fn(); } finally { bypass--; } }
export function checkWriteGate(act = '') {
  if (bypass || !probe || !probe(act)) return;
  try { notify?.(); } catch { /* المنبّه اختياري */ }
  throw Object.assign(new Error(LEAD_RO_MSG), { code: 'LEAD_READONLY' });
}
/* سؤال صامت بلا تنبيه: ليعرض الزر اسمه الصحيح قبل الضغط («انتقل إلى التشغيل…» حين تُرفض الكتابة هنا) */
export const writeOpen = (act = '') => !!bypass || !probe || !probe(act);
/* هل تمر الكتابة الآن؟ (يعرض التنبيه نفسه إن رُفضت) لمن يفحص قبل تغيير حالة نافذته */
export function writeAllowed(act = '') { try { checkWriteGate(act); return true; } catch { return false; } }
/* P1b: كتابة المخطِّط (savePlanOps، setPlanBaseline) لا تمر بـStore، فتمر من هنا: البوابة أولاً ثم الكتابة */
export async function plannerWrite(fn) { checkWriteGate(); return fn(); }
