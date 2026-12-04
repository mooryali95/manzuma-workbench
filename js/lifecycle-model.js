/**
 * lifecycle-model.js (v6.64)
 * دورة الحياة الموحّدة: نشط ← موقوف ← مؤرشف (ثم المحذوفات). دوال نقية بلا DOM (مختبرة).
 *
 * الحالة المخزّنة (status) لا تتغير بأرشفة الأب أو إيقافه. الحالة الفعلية = أقوى حالة على السلسلة
 * (مؤرشف > موقوف > نشط): العمل ← خطه (parent_id) أو محفظته المتجاوزة ← المحفظة ← المجلس.
 * فإذا استُعيد الأب عاد الأبناء بحالاتهم كما كانت.
 */

export const STATUSES = ['active', 'paused', 'archived'];
export const STATUS_LABEL = { active: 'نشط', paused: 'موقوف', archived: 'مؤرشف' };
const RANK = { active: 0, paused: 1, archived: 2 };

/* مدة الاحتفاظ في المحذوفات بحسب الجدول (قرار المالك): 90 للمحافظ والمجالس، والباقي بالإعداد (30 افتراضياً) */
export const RETENTION_BY_TABLE = { portfolios: 90, councils: 90, orgs: 90 };   /* v6.71: والكيانات */
export const DEFAULT_RETENTION_DAYS = 30;

const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const sid = (x) => String(x);

/* الحالة المخزّنة: status، أو archived_at للسجلات القديمة، وإلا نشط */
export function ownStatus(row) {
  if (!row) return 'active';
  if (STATUSES.includes(row.status)) return row.status === 'active' && row.archived_at ? 'archived' : row.status;
  return row.archived_at ? 'archived' : 'active';
}
export const isOwnArchived = (row) => ownStatus(row) === 'archived';

/**
 * lifeOf(full) → سياق واحد مفهرس لكل لقطة: { parents, status, info, isLive, isCounted, isPaused }.
 * يُبنى مرة لكل إسقاط (store) أو لكل استدعاء منفرد (الدوال أدناه)، فلا ذاكرة مخبّأة تتقادم.
 */
export function lifeOf(full) {
  const f = full || {};
  const byId = (arr) => new Map((arr || []).map(r => [sid(r.id), r]));
  const ix = { orgs: byId(f.orgs), councils: byId(f.councils), portfolios: byId(f.portfolios), concepts: byId(f.concepts) };
  const memo = new Map();
  /* v6.71: الكيان أب المجلس والبراند؛ أرشفته تُخفي ما تحته */
  const org = (id) => id != null && ix.orgs.get(sid(id)) ? { tb: 'orgs', row: ix.orgs.get(sid(id)) } : null;
  const council = (id) => id != null && ix.councils.get(sid(id)) ? { tb: 'councils', row: ix.councils.get(sid(id)) } : null;
  const pf = (id) => id != null && ix.portfolios.get(sid(id)) ? { tb: 'portfolios', row: ix.portfolios.get(sid(id)) } : null;
  const line = (id) => id != null && ix.concepts.get(sid(id)) ? { tb: 'concepts', row: ix.concepts.get(sid(id)) } : null;
  /* الآباء المباشرون: العمل ← خطه ومحفظته المتجاوزة؛ الخط ← محفظته وإلا مجلسه؛ المحفظة ← مجلسها؛ التشكيل ← خطه وإلا مجلسه */
  const parents = (tb, row) => {
    if (!row) return [];
    if (ITEM_TABLES.includes(tb)) {
      const out = [line(row.parent_id), pf(row.portfolio_override_id)].filter(Boolean);
      if (!out.length) { const c = council(row.council_id); if (c) out.push(c); }
      return out;
    }
    if (tb === 'concepts') return [row.portfolio_id != null ? pf(row.portfolio_id) : council(row.council_id)].filter(Boolean);
    if (tb === 'portfolios') return [council(row.council_id)].filter(Boolean);
    if (tb === 'councils' || tb === 'brands') return [org(row.org_id)].filter(Boolean);
    if (tb === 'formations') return [row.concept_id != null ? line(row.concept_id) : council(row.council_id)].filter(Boolean);
    return [];
  };
  const resolve = (tb, row, depth = 0) => {
    const own = ownStatus(row);
    if (own === 'archived' || depth > 6) return { status: own, from: null };
    const k = tb + ':' + sid(row.id);
    if (memo.has(k)) return memo.get(k);
    let best = { status: own, from: null };
    for (const p of parents(tb, row)) {
      const r = resolve(p.tb, p.row, depth + 1);
      if (RANK[r.status] > RANK[best.status]) best = { status: r.status, from: r.from || p };
      if (best.status === 'archived') break;
    }
    memo.set(k, best);
    return best;
  };
  const status = (tb, row) => row ? resolve(tb, row).status : 'active';
  return {
    parents, status,
    info(tb, row) {
      const r = resolve(tb, row), own = ownStatus(row);
      const from = r.status !== own && r.from ? { tb: r.from.tb, id: r.from.row.id, name: r.from.row.name_ar || r.from.row.name || '—' } : null;
      return { own, effective: r.status, inheritedFrom: from };
    },
    isLive: (tb, row) => !!row && !row.deleted_at && status(tb, row) !== 'archived',
    isCounted: (tb, row) => !!row && !row.deleted_at && status(tb, row) === 'active',
    isPaused: (tb, row) => !!row && !row.deleted_at && status(tb, row) === 'paused'
  };
}

export const buildParents = (full) => lifeOf(full).parents;
export const effectiveStatus = (full, tb, row) => lifeOf(full).status(tb, row);
/* { own, effective, inheritedFrom: { tb, id, name } | null } */
export const statusInfo = (full, tb, row) => lifeOf(full).info(tb, row);
/* حيّ = ليس مؤرشفاً فعلياً ولا محذوفاً */
export const isLive = (full, tb, row) => lifeOf(full).isLive(tb, row);
/* يُحسب في مؤشرات التأخر والصحة والإنذار = نشط فعلياً */
export const isCounted = (full, tb, row) => lifeOf(full).isCounted(tb, row);
export const isPaused = (full, tb, row) => lifeOf(full).isPaused(tb, row);

/* مدة الاحتفاظ: المصدر الوحيد في trash-model.js (retentionFor) ويُبنى على RETENTION_BY_TABLE أعلاه */

/* ما يُحفظ عند تغيير الحالة. الأرشفة تحفظ الحالة السابقة (prev) لتعود إليها الاستعادة؛
   الإيقاف والتنشيط يمسحان آثار أرشفة قديمة كي لا تمسّها استعادة دفعتها لاحقاً */
const CLEAR_ARCH = { archived_at: null, archived_by: null, archived_batch: null, archived_prev_status: null };
export function statusPatch(status, { at = new Date().toISOString(), by = null, batch = null, prev = null } = {}) {
  if (status === 'archived') return { status: 'archived', archived_at: at, archived_by: by, archived_batch: batch,
    archived_prev_status: prev === 'paused' ? 'paused' : null };
  if (status === 'paused') return { status: 'paused', ...CLEAR_ARCH };
  return { status: 'active', ...CLEAR_ARCH };
}
/* الحالة التي تعود إليها الاستعادة من الأرشيف */
export const restoredStatus = (row) => row?.archived_prev_status === 'paused' ? 'paused' : 'active';

/* شارة الحالة: مصدر واحد لنص «موقوف/مؤرشف» */
export const statusBadgeText = (s) => s === 'active' ? '' : STATUS_LABEL[s] || '';
