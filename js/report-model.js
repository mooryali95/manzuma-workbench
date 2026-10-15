/**
 * report-model.js (v6.28)
 * مراقبة الأخطاء وملاحظات الأعضاء — دوال نقية بلا DOM ولا شبكة.
 * تحوّل حدث الخطأ إلى بلاغ مختصر نظيف، وتقرر هل يُرسل (حدود الجلسة والتكرار).
 */

export const LIMITS = { perSession: 20, repeatMs: 60000, message: 2000, detail: 4000 };

/* أخطاء لا علاقة لها بالتطبيق: إضافات المتصفح، وضجيج ResizeObserver، وسكربتات خارجية بلا تفاصيل */
const NOISE = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /chrome-extension:|moz-extension:|safari-extension:/i,
  /Non-Error promise rejection captured/i
];

/* إخفاء ما قد يكون سرّاً: رموز الدخول ومفاتيح JWT والبريد وقيم الاستعلام في الروابط */
export function scrub(s) {
  return String(s ?? '')
    .replace(/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g, '[jwt]')
    .replace(/\b(sb_[a-z]+_|cfut_|sk-|re_)[\w-]{8,}/gi, '[key]')
    .replace(/(access_token|refresh_token|token|code|apikey)=[^&\s#]+/gi, '$1=[…]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]');
}

/* البصمة: نوع الخطأ ورسالته بلا أرقام متغيرة، ومكانه بلا رقم العمود */
export function fingerprint(message, source = '') {
  const norm = String(message).replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 200);
  const where = String(source).replace(/\?.*$/, '').replace(/:\d+$/, '');
  let h = 5381;
  for (const ch of norm + '|' + where) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0;
  return 'e' + h.toString(36);
}

/* حدث error أو unhandledrejection ← بلاغ، أو null إن كان ضجيجاً */
export function fromEvent(ev, page = '') {
  const err = ev?.error || ev?.reason;
  let message = err?.message || ev?.message || (typeof ev?.reason === 'string' ? ev.reason : '') || String(err ?? '');
  if (!message || message === 'undefined') return null;
  const name = err?.name && err.name !== 'Error' ? err.name + ': ' : '';
  message = name + message;
  const source = ev?.filename ? `${ev.filename}:${ev.lineno || 0}` : '';
  if (NOISE.some(r => r.test(message) || r.test(source))) return null;
  const stack = String(err?.stack || '').split('\n').slice(0, 8).join('\n');
  return {
    kind: 'error',
    message: scrub(message).slice(0, LIMITS.message),
    detail: scrub([source, stack].filter(Boolean).join('\n')).slice(0, LIMITS.detail) || null,
    page: scrub(page).slice(0, 300),
    fingerprint: fingerprint(message, source || stack.split('\n')[1] || '')
  };
}

/* مُرشِّح الجلسة: لا أكثر من perSession بلاغاً، ولا تكرار البصمة خلال repeatMs */
export function createGate(limits = LIMITS) {
  const seen = new Map();
  let sent = 0;
  return (report, now = Date.now()) => {
    if (!report || sent >= limits.perSession) return false;
    const last = seen.get(report.fingerprint);
    if (last !== undefined && now - last < limits.repeatMs) return false;
    seen.set(report.fingerprint, now);
    sent++;
    return true;
  };
}

/* ملاحظة العضو: تنظيف وتحقق برسالة عربية */
export function feedbackReport(text, page = '') {
  const message = String(text ?? '').trim();
  if (message.length < 3) return { error: 'اكتب ملاحظتك في كلمات قليلة على الأقل' };
  if (message.length > LIMITS.message) return { error: `الملاحظة أطول من ${LIMITS.message} حرف` };
  return { kind: 'feedback', message, detail: null, page: scrub(page).slice(0, 300), fingerprint: null };
}

/* ترتيب لوحة المالك: الجديد أولاً، ثم الأحدث ظهوراً */
export function sortReports(rows) {
  return [...rows].sort((a, b) =>
    (a.status === 'new' ? 0 : 1) - (b.status === 'new' ? 0 : 1) ||
    String(b.last_seen).localeCompare(String(a.last_seen)));
}
