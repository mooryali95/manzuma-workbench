/**
 * own-action.js: هل التغيّر الواصل الآن صدى فعل المستخدم نفسه؟ يُقاس من نهاية الفعل لا من بدايته: الحفظ وقراءة ما بعده قد يأخذان ثواني.
 * يُسكت رسالة «من جهاز آخر» و«وصل تحديث جديد» وحدهما، ولا يمنع البيانات أبداً. الساعة performance لا تتأثر بتغيير وقت الجهاز.
 */
const ECHO = 2500;
const now = () => globalThis.performance.now();
let running = 0, at = -Infinity;
export const own = {
  mark() { at = now(); },
  async during(fn) { running++; try { return await fn(); } finally { running--; at = now(); } },
  get recent() { return running > 0 || now() - at < ECHO; }
};
