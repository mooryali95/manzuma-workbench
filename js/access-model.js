/**
 * access-model.js  (v6.18 · v6.62: «كل المجالس» علم صريح)
 * الصلاحيات متعددة المستويات: دوال نقية تطابق منطق قاعدة البيانات
 * (supabase/migrations/v6_18_permissions.sql) كي تعرض الواجهة ما يسمح به الخادم.
 *
 * المستويات: الدور العام (السقف) · الدور داخل كل مجلس (يخفض ولا يرفع) · الصفحات.
 */

export const RANK = { pending: 0, viewer: 1, contributor: 2, editor: 3, owner: 4 };

export const ROLE_INFO = {
  owner:       { label: 'مالك',            hint: 'كل شيء، ومنه إدارة الصلاحيات' },
  editor:      { label: 'محرر',            hint: 'يضيف ويعدّل ويحذف' },
  contributor: { label: 'مقترِح',          hint: 'يقترح تعديلات يعتمدها المالك' },
  viewer:      { label: 'مشاهد',           hint: 'يقرأ فقط' },
  pending:     { label: 'بانتظار التفعيل', hint: 'لا يرى شيئاً بعد' }
};

/* الأدوار التي تُمنح بالدعوة أو داخل المجلس (المالك يُرقّى من قائمة الأدوار فقط) */
export const GRANTABLE = ['editor', 'contributor', 'viewer'];

/* الصفحات التي يمكن حصرها (بقية الصفحات متاحة لكل نشط) */
export const PAGES = [
  { key: 'tree',       label: 'الشجرة' },
  { key: 'portfolios', label: 'المحافظ والمشاريع' },
  { key: 'workbench',  label: 'الورشة' }
];

/* v6.70: صلاحية «المالية» — ترى المبالغ (SAR) وتعدّلها؛ المالك يملكها دائماً */
export const FINANCE = { key: 'finance', label: 'المالية', hint: 'يرى المبالغ (SAR) ويعدّلها' };
export const canFinance = ({ role, finance } = {}) => role === 'owner' || (!!finance && !!role && role !== 'pending');

export const lower = (a, b) => (RANK[a] ?? 0) <= (RANK[b] ?? 0) ? a : b;

/**
 * الدور الفعلي في مجلس.
 *  global: الدور العام · rows: [{council_id, role|null}] صفوف هذا المستخدم
 *  cid: المجلس (null = أعلى دور في أي مجلس)
 * يعيد null حين لا وصول.
 *  allCouncils (v6.62): علم «كل المجالس» الصريح من wb_user_roles.all_councils.
 *   undefined = السلوك القديم (بلا صفوف = كل المجالس)، false = بلا صفوف = لا وصول.
 */
export function effectiveRole(global, rows = [], cid = null, allCouncils) {
  if (!global || global === 'pending') return null;
  if (global === 'owner') return 'owner';
  if (!rows.length) return allCouncils === false ? null : global;
  if (cid == null) {
    return rows.map(r => lower(r.role || global, global))
      .sort((a, b) => RANK[b] - RANK[a])[0];
  }
  const row = rows.find(r => r.council_id === cid);
  return row ? lower(row.role || global, global) : null;
}

/**
 * من اختيارات الواجهة إلى صفوف قاعدة البيانات.
 *  choice: { [councilId]: 'none' | 'inherit' | 'editor' | 'contributor' | 'viewer' }
 * إن كانت كل المجالس «بالدور العام» تُعاد مصفوفة فارغة (= كل المجالس، بلا حصر).
 *  opts.allCouncils (v6.62): true = منح «كل المجالس» صراحة (مصفوفة فارغة، والخادم يضبط
 *   all_councils=true)؛ false = حصر صريح: صف لكل مجلس مختار ولو كانت كلها بالدور العام،
 *   فلا تُفتح المجالس الجديدة له تلقائياً. undefined = السلوك القديم.
 */
export function grantsFromChoice(choice, councilIds, global, opts = {}) {
  if (opts.allCouncils === true) return [];
  const picked = councilIds.filter(id => (choice[id] || 'inherit') !== 'none');
  const asGlobal = (v) => v === 'inherit' || v === global;
  if (opts.allCouncils !== false && picked.length === councilIds.length && picked.every(id => asGlobal(choice[id] || 'inherit'))) return [];
  return picked.map(id => {
    const v = choice[id] || 'inherit';
    return { council_id: id, role: asGlobal(v) ? null : v };
  });
}

/* العكس: من صفوف قاعدة البيانات إلى اختيارات الواجهة */
export function choiceFromGrants(rows, councilIds) {
  const out = {};
  for (const id of councilIds) {
    if (!rows.length) { out[id] = 'inherit'; continue; }
    const r = rows.find(x => x.council_id === id);
    out[id] = !r ? 'none' : (r.role || 'inherit');
  }
  return out;
}

/* ملخص بشري بسطر: «محرر · مشاهد في مجلس مهر · بلا وصول لمجلس جود · الشجرة فقط» */
export function accessSummary({ role, rows = [], views = null, allCouncils, finance = false }, councils = []) {
  if (role === 'owner') return 'مالك: كل المجالس وكل الصفحات';
  if (!role || role === 'pending') return 'لا وصول حتى يُفعَّل';
  const parts = [ROLE_INFO[role]?.label || role];
  /* v6.62: بلا صفوف وبلا «كل المجالس» = لا يرى أي مجلس (الوصول مغلق افتراضياً) */
  if (!rows.length && allCouncils === false) parts.push('بلا وصول لأي مجلس');
  else if (!rows.length && allCouncils === true && councils.length > 1) parts.push('كل المجالس');
  if (rows.length) {
    const name = (id) => councils.find(c => c.id === id)?.name_ar || id;
    const byRole = new Map();
    for (const c of councils) {
      const eff = effectiveRole(role, rows, c.id);
      const k = eff || 'none';
      if (eff === role) continue;
      (byRole.get(k) || byRole.set(k, []).get(k)).push(name(c.id));
    }
    const allowed = councils.filter(c => effectiveRole(role, rows, c.id)).length;
    if (allowed && allowed < councils.length && byRole.size === 1 && byRole.has('none')) {
      parts.push(`في ${councils.filter(c => effectiveRole(role, rows, c.id)).map(c => name(c.id)).join('، ')} فقط`);
    } else {
      for (const [k, names] of byRole) {
        parts.push(k === 'none' ? `بلا وصول: ${names.join('، ')}` : `${ROLE_INFO[k].label} في ${names.join('، ')}`);
      }
    }
  }
  if (Array.isArray(views)) {
    parts.push(views.length ? PAGES.filter(p => views.includes(p.key)).map(p => p.label).join(' و') + ' فقط' : 'الصفحات العامة فقط');
  }
  if (finance) parts.push(FINANCE.label);   /* v6.70 */
  return parts.join(' · ');
}

/* بريد صالح بشكل معقول (التحقق النهائي في الخادم) */
export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());
