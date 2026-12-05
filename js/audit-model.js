/* v6.77: نموذج عرض سجل التدقيق الموثوق (wb_audit) — منطق نقي بلا DOM، مختبَر في tests/audit-model.test.mjs
 * المصدر الموثوق: wb_audit يكتبه مشغّل القاعدة ولا تكتبه الواجهة. wb_audit_log ملخصات نصية تكتبها الواجهة. */

export const AUDIT_PAGE = 50;

/* الجداول المغطاة بالمشغّل وتسمياتها (v6_56b + v6_77) */
export const AUDIT_TABLES = [
  ['wb_user_roles', 'أدوار المستخدمين'],
  ['wb_council_access', 'صلاحيات المجالس'],
  ['wb_org_access', 'منح الكيانات'],
  ['wb_invites', 'الدعوات'],
  ['wb_councils', 'المجالس'],
  ['wb_portfolios', 'المحافظ'],
  ['wb_brands', 'البراندات'],
  ['wb_concepts', 'المفاهيم'],
  ['wb_items', 'الأعمال'],
  ['wb_decisions', 'القرارات'],
];
const TABLE_LABEL = Object.fromEntries(AUDIT_TABLES);
export const tableLabel = (t) => TABLE_LABEL[t] || String(t || '—');
export const PERMISSION_TABLES = new Set(['wb_user_roles', 'wb_council_access', 'wb_org_access', 'wb_invites']);

export const ACTION_LABEL = { INSERT: 'إضافة', UPDATE: 'تعديل', DELETE: 'حذف' };

/* حجب دفاعي في العرض أيضاً (الخادم يحجب قبل الكتابة وعند القراءة) */
const SECRET_KEY = /(^|_)(token|secret|password|hash|otp|api_key)s?($|_)/i;
export const isSecretKey = (k) => SECRET_KEY.test(String(k));
export function redact(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj ?? null;
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = isSecretKey(k) ? '[محجوب]' : v;
  return out;
}

/* المفاتيح التي تغيّرت بين الصورتين (بلا الطوابع الزمنية الآلية) */
const NOISE = new Set(['updated_at']);
export function changedKeys(oldRow, newRow) {
  const o = oldRow || {}, n = newRow || {};
  const keys = new Set([...Object.keys(o), ...Object.keys(n)]);
  return [...keys].filter(k => !NOISE.has(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k])).sort();
}

const show = (v) => v == null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);
/* سطر لكل حقل متغيّر: [المفتاح، قبل، بعد] — مقصوص للعرض */
export function diffLines(row, max = 8) {
  const o = redact(row?.old_row), n = redact(row?.new_row);
  const cut = (s) => s.length > 80 ? s.slice(0, 79) + '…' : s;
  return changedKeys(o, n).slice(0, max).map(k => [k, cut(show(o?.[k])), cut(show(n?.[k]))]);
}

/* تحويل مرشّحات الواجهة إلى معاملات wb_audit_list بعد التحقق */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/* اليوم بتوقيت الرياض (+03:00) ليتّسق مع js/dates.js */
const dayStart = (d) => `${d}T00:00:00+03:00`;
const nextDay = (d) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
export function auditQuery(f = {}, page = 0, size = AUDIT_PAGE) {
  const table = TABLE_LABEL[f.table] ? f.table : null;
  const actor = UUID.test(String(f.actor || '')) ? String(f.actor).toLowerCase() : null;
  let from = DAY.test(f.from || '') ? f.from : null;
  let to = DAY.test(f.to || '') ? f.to : null;
  if (from && to && from > to) [from, to] = [to, from];
  const lim = Math.min(Math.max(Number(size) || AUDIT_PAGE, 1), 200);
  return {
    p_table: table, p_actor: actor,
    p_from: from ? dayStart(from) : null,
    p_to: to ? dayStart(nextDay(to)) : null,   /* «إلى» شاملة لليوم كله */
    p_limit: lim,
    p_offset: Math.max(Number(page) || 0, 0) * lim,
  };
}

export function pageInfo(rows, page = 0, size = AUDIT_PAGE) {
  const total = Number(rows?.[0]?.total ?? 0) || 0;
  const pages = Math.max(1, Math.ceil(total / size));
  return { total, page, pages, hasPrev: page > 0, hasNext: (page + 1) * size < total };
}

/* اسم الفاعل: البريد إن وُجد، وإلا «النظام» لعمليات القاعدة بلا مستخدم */
export const actorLabel = (r) => r?.actor_email || (r?.actor ? String(r.actor).slice(0, 8) + '…' : 'النظام');
