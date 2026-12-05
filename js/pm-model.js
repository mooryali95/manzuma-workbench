/**
 * pm-model.js  (v6.74 — مسار PM)
 * مدير المشروع على مستوى العمل: صفوف wb_item_members { item_id, user_id, role: 'pm'|'member' }.
 * وحدة نقية بلا DOM (مختبرة). الفرض الفعلي في القاعدة (v6_74_pm_item_members.sql)؛
 * هنا ما تحتاجه الواجهة: من يدير ماذا، و«مشاريعي»، وهل يعدّل الحساب هذا العمل.
 */

export const ITEM_ROLES = ['pm', 'member'];
export const ROLE_LABEL = { pm: 'مدير المشروع (PM)', member: 'عضو الفريق' };
/* معرّف الحساب في الوضع المحلي (بلا مصادقة) */
export const LOCAL_USER = 'local';

export const isItemRole = (r) => ITEM_ROLES.includes(r);
const sid = (v) => String(v ?? '');

/* صفوف صالحة فقط، بلا تكرار (آخر صف للزوج نفسه يغلب) */
export function normMembers(rows) {
  const m = new Map();
  for (const r of rows || []) {
    if (!r || r.item_id == null || r.user_id == null || !isItemRole(r.role)) continue;
    m.set(sid(r.item_id) + '|' + sid(r.user_id), { item_id: sid(r.item_id), user_id: sid(r.user_id), role: r.role });
  }
  return [...m.values()];
}

/* أعمال المستخدم بدورها: Map(item_id → role) */
export function rolesOf(rows, userId) {
  const out = new Map();
  if (userId == null) return out;
  for (const r of normMembers(rows)) if (r.user_id === sid(userId)) out.set(r.item_id, r.role);
  return out;
}
export const pmItemIds = (rows, userId) => new Set([...rolesOf(rows, userId)].filter(([, r]) => r === 'pm').map(([id]) => id));
export const isPmOf = (rows, userId, itemId) => pmItemIds(rows, userId).has(sid(itemId));

/* أعضاء عمل واحد، المدير أولاً */
export function membersOf(rows, itemId) {
  return normMembers(rows).filter(r => r.item_id === sid(itemId))
    .sort((a, b) => (a.role === 'pm' ? 0 : 1) - (b.role === 'pm' ? 0 : 1) || a.user_id.localeCompare(b.user_id));
}

/* هل يعدّل الحساب هذا العمل؟ الكاتب في المجلس (غير المقترِح) أو مديره.
   مدير العمل يعدّل حقوله فقط؛ الإنشاء والأرشفة والحذف تبقى لصلاحية المجلس. */
export function canEditItem({ canWrite = false, isProposer = false, rows = [], userId = null } = {}, itemId) {
  if (canWrite && !isProposer) return true;
  return isPmOf(rows, userId, itemId);
}

/* الحقول البنيوية التي لا يغيّرها مدير العمل (مرآة حارس القاعدة wb_items_pm_guard) */
export const PM_LOCKED = ['parent_id', 'parent_item_id', 'entity_type', 'is_active', 'deleted_at', 'status',
  'archived_at', 'portfolio_override_id', 'org_id', 'trash_batch'];
/* row: السجل الحالي؛ الحقل المقفل يُحسب فقط إن تغيّرت قيمته (نماذج التعديل ترسل كل الحقول) */
export function pmPatchBlocked(patch, row = null) {
  const same = (a, b) => (a ?? null) === (b ?? null) || String(a ?? '') === String(b ?? '');
  return Object.keys(patch || {}).filter(k => PM_LOCKED.includes(k) && !(row && same(patch[k], row[k])));
}

/* «مشاريعي»: أعمال الحساب الحية مرتبة (المدارة أولاً ثم بالاسم).
   items: كل الأعمال [{ id, name, entity_type, ... }]؛ isLive: دالة دورة الحياة */
export function myWorks(items, rows, userId, { isLive = (x) => x && x.is_active !== false && !x.deleted_at } = {}) {
  const roles = rolesOf(rows, userId);
  return (items || []).filter(i => roles.has(sid(i.id)) && isLive(i))
    .map(i => ({ item: i, role: roles.get(sid(i.id)) }))
    .sort((a, b) => (a.role === 'pm' ? 0 : 1) - (b.role === 'pm' ? 0 : 1)
      || String(a.item.name || '').localeCompare(String(b.item.name || ''), 'ar'));
}

/* تسمية مستخدم للقوائم: البريد أو الاسم */
export const userLabel = (u) => String(u?.email || u?.name || u?.label || '').trim();

/* خيارات منتقي المسؤول: من wb_assignable_users مع إبقاء النص القديم ظاهراً إن لم يطابق أحداً */
export function assigneeOptions(users, current = '') {
  const seen = new Set();
  const opts = [];
  for (const u of users || []) {
    const label = userLabel(u);
    const id = u?.user_id ?? u?.id;
    if (!label || id == null || seen.has(label)) continue;
    seen.add(label);
    opts.push({ value: sid(id), label });
  }
  opts.sort((a, b) => a.label.localeCompare(b.label, 'ar'));
  const cur = String(current || '').trim();
  const legacy = cur && !seen.has(cur) ? { value: '', label: cur, legacy: true } : null;
  return { options: opts, legacy };
}

/* معرّف المستخدم للنص المكتوب إن طابق مستخدماً، وإلا null (النص يبقى للعرض) */
export function resolveAssignee(users, text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const u = (users || []).find(x => userLabel(x) === t);
  return u ? sid(u.user_id ?? u.id) : null;
}
