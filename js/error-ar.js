/**
 * error-ar.js  (v6.73 · WP5)
 * خريطة أخطاء عربية: لا يُعرض نص الخطأ الخام (err.message الإنجليزي) للمستخدم.
 * النص العربي الصادر من التطبيق نفسه يمرّ كما هو؛ وغيره يُطابق بأنماط معروفة، وإلا فنص احتياطي.
 */
const AR = /[؀-ۿ]/;
const MAP = [
  [/failed to fetch|networkerror|network request failed|load failed|offline|err_internet/i, 'تعذّر الاتصال بالخادم. تحقّق من الشبكة وأعد المحاولة.'],
  [/timeout|timed out|aborted|abort/i, 'انتهت مهلة الطلب. أعد المحاولة بعد قليل.'],
  [/jwt|unauthori[sz]ed|\b401\b|not authenticated|session/i, 'انتهت الجلسة. سجّل الدخول من جديد.'],
  [/forbidden|\b403\b|permission|row-level security|rls|not allowed/i, 'لا تملك صلاحية هذا الإجراء.'],
  [/secret|not configured|vault/i, 'الربط بـ«رؤية» غير مهيّأ بعد (السر غير موضوع).'],
  [/conflict|\b409\b|duplicate key|unique/i, 'تعارض مع تعديل آخر. حدّث الصفحة وأعد المحاولة.'],
  [/\b5\d\d\b|bad gateway|service unavailable|internal server/i, 'الخدمة غير متاحة الآن. أعد المحاولة لاحقاً.'],
  [/not found|\b404\b/i, 'العنصر المطلوب غير موجود.'],
];

export function errorAr(err, fallback = 'تعذّر إتمام العملية. أعد المحاولة.') {
  const msg = typeof err === 'string' ? err : (err?.message || err?.error || '');
  if (!msg) return fallback;
  if (AR.test(msg)) return msg;
  for (const [re, ar] of MAP) if (re.test(msg)) return ar;
  return fallback;
}

/* ─── تفاصيل الخطأ الخام بعد البادئة العربية (رمز PostgREST + الرسالة) ───
   يُنقّى من الأسرار (JWT، مفاتيح، رموز طويلة) ويُقصّ. PGRST204 (ذاكرة المخطط) يُضاف له تلميح للمالك. */
const SECRET_RX = [/eyJ[\w-]{8,}\.[\w-]{8,}(\.[\w-]+)?/g, /\b(sk|pk|sb|key|token|secret|bearer)[-_ ]?[\w-]{12,}/gi, /\b[A-Za-z0-9_-]{32,}\b/g];
export function errorDetail(err) {
  if (!err || typeof err === 'string') return '';
  const code = String(err.code || '').trim();
  let msg = String(err.message || err.error || err.details || '').trim();
  if (!msg || AR.test(msg)) return code && !AR.test(msg) ? code : '';
  for (const re of SECRET_RX) msg = msg.replace(re, '…');
  if (msg.length > 160) msg = msg.slice(0, 159) + '…';
  return code ? `${code}: ${msg}` : msg;
}
export const SCHEMA_HINT = "حدّث مخطط قاعدة البيانات: NOTIFY pgrst, 'reload schema'";
/* «تعذّر الإغلاق — PGRST204: Could not find…» (+ تلميح المخطط للمالك) */
export function errorArDetail(err, prefix, { owner = false } = {}) {
  const base = errorAr(err, prefix);
  const d = errorDetail(err);
  let out = d && base === prefix ? `${prefix} — ${d}` : d ? `${prefix} — ${base} (${d})` : (base === prefix ? prefix : `${prefix} — ${base}`);
  if (owner && String(err?.code || '') === 'PGRST204') out += ` · ${SCHEMA_HINT}`;
  return out;
}
