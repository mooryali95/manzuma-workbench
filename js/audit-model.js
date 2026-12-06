/* v6.77: نموذج عرض سجل التدقيق الموثوق (wb_audit) — منطق نقي بلا DOM، مختبَر في tests/audit-model.test.mjs
 * المصدر الموثوق: wb_audit يكتبه مشغّل القاعدة ولا تكتبه الواجهة. wb_audit_log ملخصات نصية تكتبها الواجهة. */

import { csvCell } from './exec-model.js';
import { dateTime } from './dates.js';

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

/* v6.82 (N3): تسميات عربية للحقول في الفروق؛ المفتاح غير المعروف يظهر كما هو */
export const FIELD_LABEL = {
  name: 'الاسم', name_ar: 'الاسم', description: 'الوصف', owner: 'المسؤول', orbit_owner: 'مسؤول المدار',
  entity_type: 'النوع', parent_id: 'المفهوم', parent_item_id: 'المنتج الأم', formation_id: 'التشكيل',
  brand_id: 'البراند', entity_id: 'العميل', client_status: 'حالة العميل', contracted_at: 'تاريخ التعاقد',
  contracted_by: 'متعاقد بواسطة', orbit_stage: 'المرحلة', orbit_stage_at: 'تاريخ المرحلة',
  orbit_decision: 'القرار المنتظر', orbit_decision_at: 'تاريخ القرار', orbit_importance: 'الأهمية',
  planner_project_id: 'الخطة المربوطة', linked_bot_entity_id: 'الجهة المربوطة', sort_order: 'الترتيب',
  is_active: 'نشط', status: 'الحالة', archived_at: 'تاريخ الأرشفة', deleted_at: 'تاريخ الحذف',
  portfolio_id: 'المحفظة', portfolio_override_id: 'المحفظة (تجاوز)', council_id: 'المجلس', org_id: 'الكيان',
  role: 'الدور', email: 'البريد', user_id: 'المستخدم', created_at: 'تاريخ الإنشاء', created_by: 'أنشأه',
};
export const fieldLabel = (k) => FIELD_LABEL[k] || String(k);
/* كالسابق مع التسمية العربية: [المفتاح، التسمية، قبل، بعد] */
export const labeledDiff = (row, max = 8) => diffLines(row, max).map(([k, a, b]) => [k, fieldLabel(k), a, b]);

/* v6.82 (N3): سجل عنصر واحد. wb_audit_list لا يرشّح بالمعرّف، فنقرأ صفحات الجدول ونرشّح هنا
 * (المالك فقط، يُفرض في القاعدة). نتوقف عند تجميع «want» أو نهاية السجل أو حدّ المسح.
 * بديل احتياطي لما قبل ترحيل v6_82_audit_row_filter (انظر loadRowHistory). */
export const ROW_HISTORY_PAGE = 20;
export async function scanRowHistory(list, { table, rowId, offset = 0, want = ROW_HISTORY_PAGE, chunk = 200, maxChunks = 10 } = {}) {
  const rid = String(rowId ?? '');
  const out = [];
  let off = Math.max(Number(offset) || 0, 0), total = null, n = 0;
  if (!TABLE_LABEL[table] || !rid) return { rows: out, offset: off, done: true, total: 0 };
  while (out.length < want && n < maxChunks) {
    const rows = await list({ p_table: table, p_actor: null, p_from: null, p_to: null, p_limit: chunk, p_offset: off }) || [];
    n++;
    if (total == null) total = Number(rows[0]?.total ?? 0) || 0;
    let used = 0;
    for (const r of rows) {
      used++;
      if (String(r.row_id) === rid) { out.push(r); if (out.length >= want) break; }
    }
    off += used;
    if (rows.length < chunk && used === rows.length) return { rows: out, offset: off, done: true, total };
  }
  return { rows: out, offset: off, done: total != null && off >= total, total: total ?? 0 };
}

/* v6.82 (K): سجل العنصر عبر wb_audit_for_row (مرشّح في الخادم + صفحات بالمفتاح على (at, id)).
 * قبل تطبيق الترحيل تعيد القاعدة 42883/PGRST202 فنرجع إلى المسح أعلاه ونبقى عليه للجلسة. */
export const isMissingRpc = (e) => {
  const c = String(e?.code || ''), m = String(e?.message || '');
  if (c === '42883' || c === 'PGRST202') return true;
  return /wb_audit_for_row/.test(m) && /(does not exist|could not find)/i.test(m);
};
export function rowHistoryQuery(table, rowId, cursor = null, size = ROW_HISTORY_PAGE) {
  const rid = String(rowId ?? '');
  if (!TABLE_LABEL[table] || !rid || rid.length > 200) return null;
  const at = cursor && typeof cursor.at === 'string' && !Number.isNaN(Date.parse(cursor.at)) ? cursor.at : null;
  const id = at && Number.isSafeInteger(Number(cursor.id)) ? Number(cursor.id) : null;
  return { p_table: table, p_row_id: rid, p_before: at, p_limit: Math.min(Math.max(Number(size) || ROW_HISTORY_PAGE, 1), 200), p_before_id: id };
}
/* المؤشر التالي = آخر صف؛ صفحة أقصر من المطلوب تعني النهاية */
export function nextRowCursor(rows = [], size = ROW_HISTORY_PAGE) {
  const last = rows[rows.length - 1];
  const done = rows.length < size || !last;
  return { cursor: done ? null : { at: String(last.at), id: last.id }, done };
}
/* حالة الصفحات: { mode: 'rpc'|'scan', cursor, offset }. الحالة لا تتقدّم إلا بعد نجاح التحميل فيبقى «المزيد» قابلاً للإعادة */
export async function loadRowHistory({ forRow, list } = {}, state = {}, { table, rowId, want = ROW_HISTORY_PAGE } = {}) {
  let mode = state.mode || (typeof forRow === 'function' ? 'rpc' : 'scan');
  if (mode === 'rpc') {
    const q = rowHistoryQuery(table, rowId, state.cursor, want);
    if (!q) return { rows: [], done: true, state: { ...state, mode } };
    try {
      const rows = (await forRow(q)) || [];
      const { cursor, done } = nextRowCursor(rows, q.p_limit);
      return { rows, done, state: { ...state, mode, cursor } };
    } catch (e) {
      if (!isMissingRpc(e) || typeof list !== 'function') throw e;
      mode = 'scan';
      /* الصفحة الأولى فقط تُعاد بالمسح؛ ما بعدها نادر (ترحيل أُزيل أثناء الجلسة) فنبدأ من الأول */
      state = { mode, offset: 0 };
    }
  }
  if (typeof list !== 'function') return { rows: [], done: true, state: { ...state, mode } };
  const res = await scanRowHistory(list, { table, rowId, offset: state.offset || 0, want });
  return { rows: res.rows, done: res.done, state: { ...state, mode: 'scan', offset: res.offset } };
}

/* v6.82 (X4): CSV لما يظهر بالضبط — صف لكل حقل متغيّر بقيم محجوبة كما في العرض. BOM لـ Excel العربي */
export const AUDIT_CSV_COLS = ['التاريخ', 'المستخدم', 'الجدول', 'المعرّف (ID)', 'الإجراء', 'الحقل', 'قبل', 'بعد'];
export function auditCsv(rows = [], { max = 8 } = {}) {
  const line = (a) => a.map(csvCell).join(',');
  const body = [];
  for (const r of rows) {
    const base = [dateTime(r.at), actorLabel(r), tableLabel(r.table_name), r.row_id ?? '', ACTION_LABEL[r.action] || r.action || ''];
    const lines = labeledDiff(r, max);
    if (!lines.length) body.push(line([...base, '', '', '']));
    for (const [, l, a, b] of lines) body.push(line([...base, l, a, b]));
  }
  return '\uFEFF' + [line(AUDIT_CSV_COLS), ...body].join('\r\n');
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
