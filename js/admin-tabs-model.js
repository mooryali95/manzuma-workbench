/**
 * admin-tabs-model.js (v6.65)
 * «الإدارة» — المرحلة 3: مركز واحد بتبويبات. دوال نقية بلا DOM (مختبرة):
 *  التبويبات الظاهرة بحسب الدور، وصفوف كل تبويب بحالتها ومسارها وعدد أبنائها، والعدّادات،
 *  وأفعال التحديد المتعدد، وتحويل الروابط القديمة (#portfolios · #archive · #data-health)،
 *  وقائمة ⚙ المجمّعة (8 بنود على الأكثر).
 */

import { lifeOf } from './lifecycle-model.js';
import { pathOf, WORK_TABLES } from './admin-model.js';
import { normAr } from './palette-admin-model.js';
import { sortRows } from './order-model.js';

export const ADMIN_TABS = [
  { key: 'structure', label: 'الهيكل', icon: '🧭' },
  { key: 'tags', label: 'الوسوم', icon: '🏷' },
  { key: 'works', label: 'الأعمال', icon: '📦' },
  { key: 'workbench', label: 'الورشة', icon: '🛠' },
  { key: 'archive', label: 'الأرشيف والمحذوفات', icon: '🗄' },
  { key: 'data', label: 'البيانات', icon: '🗃' },
  { key: 'governance', label: 'الحوكمة', icon: '🛡', owner: true },
  { key: 'log', label: 'سجل المنصة', icon: '📜', owner: true },        /* v6_114: من فعل ماذا، ومتى، وأين (components/activity-log.js) */
  { key: 'ruya', label: 'الربط بـ«رؤية»', icon: '🔗', owner: true },   /* المرحلة 2 */
  { key: 'access', label: 'الصلاحيات', icon: '🔑', owner: true },      /* v6.80: مركز الصلاحيات (الظل) */
  { key: 'plan2027', label: 'خطة 2027', icon: '🗓', owner: true },     /* S2: استيراد «الجدول الزمني 2027» */
  { key: 'snapshots', label: 'اللقطات', icon: '📸', href: '#snapshots', gate: 'portfolios' }   /* Q3: من شريط «الخطة»؛ رابط إلى صفحتها */
];
export const STATUS_FILTERS = ['active', 'paused', 'archived'];
/* التبويبات التي تقبل الترتيب، والتي تقبل التحديد المتعدد */
export const ORDERABLE_TABS = new Set(['structure', 'tags', 'workbench']);
export const LIST_TABS = new Set(['structure', 'tags', 'works', 'workbench']);
export const MAX_TOOLS = 8;

const sid = (x) => String(x ?? '');
const nm = (r) => r?.name_ar || r?.name || '—';
const live = (arr) => (arr || []).filter(r => r && !r.deleted_at && r.is_active !== false);

/* الدور المختصر من AuthManager أو كائن بسيط؛ null (الوضع المحلي) = مالك */
export function roleOf(auth) {
  if (!auth) return { owner: true, write: true, propose: false, see: () => true };
  const see = (k) => typeof auth.canSee === 'function' ? auth.canSee(k) !== false : true;
  return { owner: !!auth.isOwner, write: !!auth.isOwner || !!auth.canWrite, propose: !!auth.canPropose, see };
}

/**
 * visibleTabs(auth) → [{ key, label, icon, readOnly, fixes }]
 *  المالك: الكل. الكاتب: الكل عدا الحوكمة. المقترح والمشاهد: الهيكل والوسوم والأعمال للقراءة، والأرشيف للقراءة.
 *  البيانات: للكاتب والمالك، وإصلاحات الصحة للمالك وحده. الورشة: لمن يرى الورشة.
 */
export function visibleTabs(auth) {
  const r = roleOf(auth);
  return ADMIN_TABS.filter(t => {
    if (t.owner) return r.owner;
    if (t.key === 'snapshots') return r.see('portfolios');   /* كبوابة التنقل القديمة ومسار #snapshots */
    if (t.key === 'data') return r.write;
    if (t.key === 'workbench') return r.write && r.see('workbench');
    return true;
  }).map(t => ({ ...t, readOnly: !r.write, fixes: t.key === 'data' ? r.owner : undefined }));
}
export function resolveTab(tab, auth) {
  const v = visibleTabs(auth).filter(t => !t.href);   /* تبويب الرابط (اللقطات) ليس لوحة داخل الإدارة */
  return (v.find(t => t.key === tab) || v[0] || { key: 'structure' }).key;
}

/* R5 «مكتب التشغيل»: «الهيكل» و«الوسوم» أداتا تشغيل خارج «الإدارة» (#build و#tags)؛ «الإدارة» صيانة وحدها.
   النموذج يبقى واحداً (الصفوف والعدّادات والأفعال)، والفرق في أين يُعرض التبويب */
export const TOOL_TABS = { structure: '#build', tags: '#tags' };
export const maintTabs = (auth) => visibleTabs(auth).filter(t => !TOOL_TABS[t.key]);
/* T5: قسما «إعداد الهيكل» (بيت واحد لتحرير الهيكل والوسوم) */
export const TOOL_LABELS = { structure: 'الكيانات والمجالس والمحافظ', tags: 'الوسوم والبراندات' };
export const toolTabs = (auth) => visibleTabs(auth).filter(t => TOOL_TABS[t.key]).map(t => ({ ...t, label: TOOL_LABELS[t.key] || t.label, href: TOOL_TABS[t.key] }));
export function resolveMaintTab(tab, auth) {
  const v = maintTabs(auth).filter(t => !t.href);
  return (v.find(t => t.key === tab) || v[0] || { key: 'works' }).key;
}

/* المجلس الذي ينتمي إليه الصف (للحصر بنطاق المجلس) */
function councilOf(s, kind, row) {
  const pf = (id) => (s.portfolios || []).find(p => sid(p.id) === sid(id));
  const line = (id) => (s.concepts || []).find(c => sid(c.id) === sid(id));
  if (kind === 'council') return sid(row.id);
  if (kind === 'portfolio') return sid(row.council_id);
  if (kind === 'line') return sid(pf(row.portfolio_id)?.council_id ?? row.council_id);
  if (kind === 'work') { const l = line(row.parent_id); return sid(pf(row.portfolio_override_id || l?.portfolio_id)?.council_id ?? l?.council_id ?? row.council_id); }
  if (kind === 'formation') { const l = line(row.concept_id); return sid(pf(l?.portfolio_id)?.council_id ?? l?.council_id ?? row.council_id); }
  return '';
}

/* عدد الأبناء المباشرين واسم المعدود */
function childrenOf(s, kind, row) {
  const id = sid(row.id);
  if (kind === 'council') return { n: live(s.portfolios).filter(p => sid(p.council_id) === id).length, noun: 'portfolio' };
  if (kind === 'portfolio') return { n: live(s.concepts).filter(c => sid(c.portfolio_id) === id && !c.is_default_line).length, noun: 'line' };
  if (kind === 'line') return { n: WORK_TABLES.reduce((a, tb) => a + live(s[tb]).filter(w => sid(w.parent_id) === id).length, 0), noun: 'work' };
  if (kind === 'brand') return { n: WORK_TABLES.reduce((a, tb) => a + live(s[tb]).filter(w => sid(w.brand_id) === id).length, 0), noun: 'work' };
  if (kind === 'formation') return { n: (s.formation_members || []).filter(m => sid(m.formation_id) === id).length, noun: 'member' };
  return { n: 0, noun: '' };
}

/* المصادر لكل تبويب: [kind, table, rows] */
function sourcesOf(s, tab) {
  const notDel = (a) => (a || []).filter(r => r && !r.deleted_at && r.is_active !== false);
  if (tab === 'structure') return [['council', 'councils', notDel(s.councils)], ['portfolio', 'portfolios', notDel(s.portfolios)]];
  if (tab === 'tags') return [['line', 'concepts', notDel(s.concepts).filter(c => !c.is_default_line)], ['brand', 'brands', notDel(s.brands)]];
  if (tab === 'works') return WORK_TABLES.map(tb => ['work', tb, notDel(s[tb])]);
  if (tab === 'workbench') return [['formation', 'formations', notDel(s.formations)]];
  return [];
}

/**
 * rowsFor(state, tab, { q, status, councilId }) → [{ kind, id, table, name, path, status, children, noun, parent, sort_order, row }]
 * status: '' أو 'all' = الكل؛ وإلا active|paused|archived بالحالة الفعلية (الموروثة).
 */
export function rowsFor(state, tab, { q = '', status = '', councilId = '' } = {}) {
  const s = state || {};
  const L = lifeOf(s);
  const nq = normAr(String(q || '').trim());
  const out = [];
  for (const [kind, table, rows] of sourcesOf(s, tab)) {
    for (const row of sortRows(rows)) {
      const st = L.status(table, row);
      if (status && status !== 'all' && st !== status) continue;
      if (councilId && kind !== 'brand' && councilOf(s, kind, row) !== sid(councilId)) continue;
      const path = pathOf(s, kind, row);
      if (nq && !normAr(nm(row) + ' ' + path.join(' ')).includes(nq)) continue;
      const c = childrenOf(s, kind, row);
      out.push({ kind, id: sid(row.id), table, name: nm(row), path, status: st, children: c.n, noun: c.noun,
        parent: kind === 'portfolio' ? sid(row.council_id) : kind === 'formation' ? sid(row.concept_id) : kind === 'line' ? sid(row.portfolio_id) : '',
        sort_order: row.sort_order ?? 0, row });
    }
  }
  return out;
}

/* { total, active, paused, archived } للتبويب (بالنوع الرئيس فيه إن مُرِّر) */
export function countsFor(state, tab, councilId = '', kind = null) {
  const rows = rowsFor(state, tab, { councilId }).filter(r => !kind || r.kind === kind);
  const c = { total: rows.length, active: 0, paused: 0, archived: 0 };
  for (const r of rows) c[r.status] = (c[r.status] || 0) + 1;
  return c;
}
/* النوع الرئيس لكل تبويب (للعدّاد والتحديد) */
export const MAIN_KIND = { structure: 'portfolio', tags: 'line', works: 'work', workbench: 'formation' };
export const KIND_NOUN = { council: 'council', portfolio: 'portfolio', line: 'line', brand: 'brand', work: 'work', formation: 'formation' };

/* أفعال شريط التحديد بحسب التبويب والدور */
export function bulkActions(tab, auth) {
  const r = roleOf(auth);
  if (!r.write || !LIST_TABS.has(tab)) return [];
  const out = [
    { id: 'archive', label: 'أرشفة', icon: '🗄' },
    { id: 'pause', label: 'إيقاف', icon: '⏸' }
  ];
  if (tab === 'works' || tab === 'tags') out.push({ id: 'move', label: 'نقل إلى…', icon: '🗂' });
  if (tab === 'works') out.push({ id: 'retag', label: 'تغيير الوسم…', icon: '🏷' });
  out.push({ id: 'delete', label: 'حذف…', icon: '🗑', danger: true });
  return out;
}

/* ─── الروابط القديمة ─── */
const LEGACY = { portfolios: 'structure', archive: 'archive', 'data-health': 'data' };
/** redirectLegacy(view, params) → { view:'admin', params } أو null. يحفظ كل معاملات النطاق والحالة والبحث. */
export function redirectLegacy(view, params = {}) {
  const tab = LEGACY[view];
  if (!tab) return null;
  const p = { ...params };
  if (view === 'archive' && 'tab' in p) { if (p.tab === 'trash') p.sub = 'trash'; else if (p.tab) p.sub = 'archived'; delete p.tab; }
  else delete p.tab;
  return { view: 'admin', params: { tab, ...p } };
}
export function hashOf({ view, params = {} }) {
  const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return '#' + view + (qs ? '?' + qs : '');
}
/* رابط تبويب مع النطاق الحالي (c · pf · brand · entity وحقول f_*) */
export const SCOPE_KEYS = ['o', 'c', 'council', 'pf', 'brand', 'entity', 'f_o', 'f_c', 'f_pf', 'f_b', 'f_e'];   /* v6.71: o/f_o الكيان */
export function adminHref(tab, params = {}, extra = {}) {
  const keep = {};
  for (const k of SCOPE_KEYS) if (params[k]) keep[k] = params[k];
  return hashOf({ view: 'admin', params: { tab, ...keep, ...extra } });
}

/**
 * toolsMenu(auth, { trash, pending, reports, flatAvailable }) → [{ head, items:[{ id, label, href?, manage?, badgeId?, badge? }] }]
 * 8 بنود على الأكثر. مفاتيح المرور والدليل والملاحظات انتقلت إلى قائمة الحساب.
 */
export function toolsMenu(auth, { trash = 0 } = {}) {
  const r = roleOf(auth);
  const groups = [];
  const admin = [{ id: 'tm-admin', label: 'مركز الإدارة', icon: '⚙', href: '#admin?tab=works' }];   /* R5 */
  if (r.write) {
    admin.push({ id: 'tm-trash', label: 'المحذوفات', icon: '↺', href: '#admin?tab=archive&sub=trash', badge: trash || 0, badgeId: 'trash-badge' });
    admin.push({ id: 'tm-manage', label: 'بحث الإدارة…', icon: '🔎', manage: true });
  }
  groups.push({ head: 'إدارة', items: admin });
  if (r.owner) groups.push({ head: 'البيانات', items: [{ id: 'tm-data', label: 'البيانات…', icon: '🗃', href: '#admin?tab=data' }] });
  else if (r.write) groups.push({ head: 'البيانات', items: [
    { id: 'btn-export', label: 'تصدير نسخة احتياطية', icon: '⇩' },
    { id: 'btn-import', label: 'استيراد نسخة احتياطية', icon: '⇪' },
    { id: 'btn-baseline', label: 'تثبيت خط الأساس', icon: '🎯' }] });
  else groups.push({ head: 'البيانات', items: [{ id: 'btn-export', label: 'تصدير نسخة احتياطية', icon: '⇩' }] });
  if (r.owner) groups.push({ head: 'الحوكمة', items: [
    { id: 'btn-proposals', label: 'المقترحات', icon: '📥', badgeId: 'pending-badge' },
    { id: 'btn-users', label: 'الصلاحيات', icon: '👥' },
    { id: 'btn-reports', label: 'الأخطاء والملاحظات', icon: '🩺', badgeId: 'reports-badge' },
    /* السقف 8: الموجز بالبريد ومفتاح «المسطّح» في تبويب الحوكمة، على نقرة واحدة من هنا */
    { id: 'tm-gov', label: 'الحوكمة… (البريد، المسطّح)', icon: '🛡', href: '#admin?tab=governance' }] });
  return groups;
}
export const toolsCount = (groups) => groups.reduce((a, g) => a + g.items.length, 0);
