/**
 * trash-model.js (v6.48)
 * 🗑 المحذوفات — دوال نقية بلا DOM (مختبرة).
 * الحذف لا يمحو: يختم السجل بـ deleted_at ويُنقل إلى «المحذوفات»، ويُستعاد منها خلال مدة الاحتفاظ
 * (30 أو 90 يوماً)، ثم يُحذف نهائياً. ما حُذف معاً (مفهوم وأعماله) يحمل deleted_batch واحداً فيُستعاد معاً.
 */

import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { RETENTION_BY_TABLE } from './lifecycle-model.js';

/* v6.64: المجلس يدخل المحذوفات (يُمحى آخراً، بعد المحافظ) */
export const TRASH_TABLES = ['portfolios', 'concepts', 'products', 'initiatives', 'projects', 'brands', 'formations', 'individuals', 'entities', 'councils', 'orgs'];
/* الجداول التي تُخفى أيضاً بـ is_active=false (كانت تُحذف حذفاً ليّناً قبل المحذوفات) */
export const SOFT_TABLES = new Set(['concepts', 'products', 'initiatives', 'projects', 'brands', 'councils']);
export const RETENTION_OPTIONS = [30, 90];
export const DEFAULT_RETENTION = 30;

export const TRASH_KINDS = {
  portfolios:  { icon: '🗂', label: 'محفظة',  group: 'المحافظ' },
  concepts:    { icon: '💡', label: 'مفهوم',  group: 'المفاهيم' },
  products:    { icon: '📦', label: 'منتج',   group: 'المنتجات' },
  initiatives: { icon: '🚀', label: 'مبادرة', group: 'المبادرات' },
  projects:    { icon: '🏗', label: 'مشروع',  group: 'المشاريع' },
  brands:      { icon: '◆',  label: 'براند',  group: 'البراندات' },
  formations:  { icon: '👥', label: 'تشكيل',  group: 'التشكيلات' },
  individuals: { icon: '👤', label: 'فرد',    group: 'الأفراد' },
  entities:    { icon: '🏢', label: 'كيان',   group: 'الكيانات' },
  councils:    { icon: '🏛', label: 'مجلس',   group: 'المجالس' },
  orgs:        { icon: '🏢', label: 'كيان',   group: 'الكيانات' }   /* v6.71 */
};
/* ترتيب الحذف النهائي: الأبناء قبل الآباء كي لا يمنعه مفتاح أجنبي */
const PURGE_ORDER = ['products', 'initiatives', 'projects', 'formations', 'brands', 'concepts', 'individuals', 'entities', 'portfolios', 'councils', 'orgs'];
export const PURGE_TABLES = PURGE_ORDER;

export const nameOf = (r) => fixCouncilName(r?.name_ar || r?.name) || '—';
export const normRetention = (d) => RETENTION_OPTIONS.includes(Number(d)) ? Number(d) : DEFAULT_RETENTION;
/* v6.64: مدة الاحتفاظ بحسب الجدول: 90 للمحافظ والمجالس (ثابتة)، والإعداد (30 أو 90) للباقي */
export const retentionFor = (tb, setting) => RETENTION_BY_TABLE[tb] ?? normRetention(setting);

/* السجل المحذوف → المحذوفات، والمستعاد (بلا deleted_at) → جدوله. يعدّل full في مكانه ويعيد هل تغيّر شيء */
export function sweepTrash(full) {
  if (!full) return false;
  let changed = false;
  const trash = (full.trash ||= []);
  for (const tb of TRASH_TABLES) {
    const rows = full[tb];
    if (!Array.isArray(rows) || !rows.some(r => r?.deleted_at)) continue;
    const keep = [];
    for (const r of rows) {
      if (!r?.deleted_at) { keep.push(r); continue; }
      const i = trash.findIndex(t => t._tb === tb && String(t.id) === String(r.id));
      if (i > -1) trash[i] = { ...r, _tb: tb }; else trash.push({ ...r, _tb: tb });
      changed = true;
    }
    full[tb] = keep;
  }
  for (let i = trash.length - 1; i >= 0; i--) {
    const t = trash[i];
    if (t.deleted_at) continue;
    const { _tb, ...row } = t;
    trash.splice(i, 1);
    if (Array.isArray(full[_tb]) && !full[_tb].some(r => String(r.id) === String(row.id))) full[_tb].push(row);
    changed = true;
  }
  return changed;
}

const DAY = 86400000;
/* الأيام الباقية قبل الحذف النهائي (0 = اليوم) */
export function daysLeft(row, retention = DEFAULT_RETENTION, now = Date.now()) {
  const at = Date.parse(row?.deleted_at);
  if (!at) return retention;
  return Math.max(0, Math.ceil((at + normRetention(retention) * DAY - now) / DAY));
}
export const isExpired = (row, retention, now = Date.now()) =>
  !!row?.deleted_at && Date.parse(row.deleted_at) + normRetention(retention) * DAY <= now;

/* ما يُستعاد مع السجل: كل ما حُذف في الدفعة نفسها */
export function batchOf(trash, entry) {
  if (!entry) return [];
  if (!entry.deleted_batch) return [entry];
  return trash.filter(t => t.deleted_batch === entry.deleted_batch);
}
export const purgeOrder = (rows) => rows.slice().sort((a, b) => PURGE_ORDER.indexOf(a._tb) - PURGE_ORDER.indexOf(b._tb));

/* المجلس الذي يتبعه المحذوف: بنفسه، أو بمحفظته، أو بمفهومه (حيّاً أو محذوفاً). العام (الأفراد، الكيانات، البراندات) = null */
export function councilOf(full, row, fallback) {
  const pool = (tb) => [...(full?.[tb] || []), ...(full?.trash || []).filter(t => t._tb === tb)];
  const pfCouncil = (id) => { const p = pool('portfolios').find(x => String(x.id) === String(id)); return p ? (p.council_id || fallback) : null; };
  const conceptCouncil = (id) => {
    const c = pool('concepts').find(x => String(x.id) === String(id));
    if (!c) return null;
    return c.portfolio_id ? pfCouncil(c.portfolio_id) || c.council_id || fallback : (c.council_id || fallback);
  };
  switch (row._tb) {
    case 'councils':   return row.id;
    case 'portfolios': return row.council_id || fallback;
    case 'concepts':   return row.portfolio_id ? pfCouncil(row.portfolio_id) || row.council_id || fallback : (row.council_id || fallback);
    case 'formations': return row.concept_id ? conceptCouncil(row.concept_id) || row.council_id || fallback : (row.council_id || fallback);
    case 'products': case 'initiatives': case 'projects':
      return (row.parent_id && conceptCouncil(row.parent_id)) || (row.portfolio_override_id && pfCouncil(row.portfolio_override_id)) || row.council_id || fallback;
    default: return null;
  }
}

/* أين كان: «من محفظة النمو · مفهوم بناء الأهلية» */
export function originOf(full, row) {
  const pool = (tb) => [...(full?.[tb] || []), ...(full?.trash || []).filter(t => t._tb === tb)];
  const find = (tb, id) => id != null ? pool(tb).find(x => String(x.id) === String(id)) : null;
  const parts = [];
  if (['products', 'initiatives', 'projects'].includes(row._tb)) {
    const c = find('concepts', row.parent_id);
    const pf = find('portfolios', c?.portfolio_id);
    if (pf) parts.push(`🗂 ${nameOf(pf)}`);
    if (c) parts.push(`💡 ${nameOf(c)}`);
    const p = find('products', row.parent_item_id);
    if (p) parts.push(`📦 ${nameOf(p)}`);
  } else if (row._tb === 'concepts') {
    const pf = find('portfolios', row.portfolio_id);
    parts.push(`🗂 ${pf ? nameOf(pf) : 'غير مصنف'}`);
  } else if (row._tb === 'formations') {
    const c = find('concepts', row.concept_id);
    if (c) parts.push(`💡 ${nameOf(c)}`);
  }
  return parts.join(' · ');
}

/* قائمة المحذوفات للعرض: الأحدث أولاً، مع ما حُذف معه، وتصفية بالنوع والبحث */
export function trashList(trash, { kind = null, q = '', normFn = (s) => String(s || '').toLowerCase() } = {}) {
  const nq = normFn(q);
  return (trash || [])
    .filter(t => t.deleted_at && (!kind || t._tb === kind) && (!nq || normFn(nameOf(t)).includes(nq)))
    .sort((a, b) => String(b.deleted_at).localeCompare(String(a.deleted_at)));
}
export function kindCounts(trash) {
  const out = {};
  for (const t of trash || []) if (t.deleted_at) out[t._tb] = (out[t._tb] || 0) + 1;
  return out;
}

/* للعرض: ما حُذف معاً يظهر صفاً واحداً بأعلى مستوياته (المفهوم قبل منتجاته، والمنتج قبل أعماله) */
const LEAD_ORDER = ['orgs', 'councils', 'portfolios', 'concepts', 'products', 'initiatives', 'projects', 'formations', 'brands', 'individuals', 'entities'];
export function groupBatches(list) {
  const groups = new Map(), out = [];
  for (const t of list) {
    const key = t.deleted_batch || (t._tb + ':' + t.id);
    let g = groups.get(key);
    if (!g) { g = { rows: [] }; groups.set(key, g); out.push(g); }
    g.rows.push(t);
  }
  return out.map(g => {
    const rows = g.rows.slice().sort((a, b) => LEAD_ORDER.indexOf(a._tb) - LEAD_ORDER.indexOf(b._tb));
    return { lead: rows[0], mates: rows.slice(1) };
  });
}
