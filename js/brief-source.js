/**
 * brief-source.js  (v6.27)
 * الموجز من صفوف القاعدة مباشرة، بلا Store ولا DOM، ليعمل في دالة الإرسال
 * على الخادم كما يعمل في التطبيق. قواعد حصر المجلس مطابقة لـ Store.scopeFor
 * (يتحقق الاختبار من تطابق النتيجة مع Store نفسه).
 * نسخة مطابقة في supabase/functions/_shared/ (يتحقق الاختبار من التطابق).
 *
 * rows: { councils, portfolios, concepts, items, project_phases, decisions, orbit_stages, risks (v6.70), orgs (v6.74) }
 * v6.74: مع كيانين فأكثر يُرفق الموجز ملخصاً لكل كيان (byOrg) بلا أي مبالغ.
 *   items: صفوف wb_items الخام (entity_type: منتج | مبادرة | مشروع)
 */

import { buildOrbit } from './orbit-model.js';
import { applyStages } from './orbit-config.js';
import { buildBrief } from './brief-model.js';
import { lifeOf } from './lifecycle-model.js';

const DEFAULT_COUNCIL = 'council_manzuma';
const KIND_TABLE = { 'منتج': 'products', 'مبادرة': 'initiatives', 'مشروع': 'projects' };
const ITEM_TABLES = ['products', 'initiatives', 'projects'];

/* متجر مصغّر بما يحتاجه buildOrbit فقط */
export function miniStore(rows = {}) {
  const full = {
    portfolios: rows.portfolios || [], concepts: (rows.concepts || []).filter(c => c.is_active !== false),
    project_phases: rows.project_phases || [], products: [], initiatives: [], projects: []
  };
  for (const it of rows.items || []) {
    if (it.is_active === false) continue;
    const t = KIND_TABLE[it.entity_type];
    if (t) full[t].push(it);
  }
  /* v6.64: مصفاة واحدة مع التطبيق (lifecycle-model): المؤرشف بنفسه أو تبعاً لأبيه (خط، محفظة متجاوزة، محفظة، مجلس)
     والمحذوف خارج الموجز؛ والموقوف يبقى ظاهراً ولا يُعدّ متأخراً (store.life.isPaused في buildOrbit) */
  full.councils = rows.councils || [];
  full.orgs = rows.orgs || [];
  const life = lifeOf(full);
  const councils = full.councils.filter(c => c.is_active !== false && life.isLive('councils', c))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  return {
    councils,
    life,
    planSignals: null,
    scopeFor(councilId) {
      const mine = (r) => (r.council_id || DEFAULT_COUNCIL) === councilId;
      const out = {};
      out.portfolios = full.portfolios.filter(p => mine(p) && life.isLive('portfolios', p));
      const pfIds = new Set(out.portfolios.map(p => String(p.id)));
      out.concepts = full.concepts.filter(c => life.isLive('concepts', c) && (c.portfolio_id ? pfIds.has(String(c.portfolio_id)) : mine(c)));
      const cIds = new Set(out.concepts.map(c => String(c.id)));
      const itemIn = (tb) => (i) => life.isLive(tb, i) &&
        (cIds.has(String(i.parent_id)) ||
        (i.portfolio_override_id && pfIds.has(String(i.portfolio_override_id))) ||
        (!i.parent_id && mine(i)));
      ITEM_TABLES.forEach(t => out[t] = full[t].filter(itemIn(t)));
      const iIds = new Set(ITEM_TABLES.flatMap(t => out[t].map(i => String(i.id))));
      out.project_phases = full.project_phases.filter(p => iIds.has(String(p.item_id)));
      return out;
    }
  };
}

/* الموجز لمجالس محددة (scope: قائمة معرّفات، أو فارغة = كل المجالس) */
export function briefFromRows(rows, { scope = null, now = Date.now(), days = 7 } = {}) {
  applyStages(rows.orbit_stages);
  const store = miniStore(rows);
  const ids = scope?.length ? store.councils.filter(c => scope.includes(c.id)) : store.councils;
  if (scope?.length) store.councils = ids;
  const one = ids.length === 1;
  const level = one ? { type: 'council', councilId: ids[0].id } : { type: 'all' };
  const title = one ? ids[0].name_ar : (scope?.length ? ids.map(c => c.name_ar).join('، ') : 'كل المجالس');
  const m = buildOrbit(store, level, now);
  const b = buildBrief({ m, decisions: rows.decisions || [], planEvents: rows.plan_events || [], risks: rows.risks || [], now, days, title });
  const groups = orgGroups(rows, ids, store.life);
  if (groups.length > 1) {
    b.byOrg = groups.map(g => {
      const s2 = miniStore(rows);
      s2.councils = g.councils;
      const gb = buildBrief({ m: buildOrbit(s2, { type: 'all' }, now), decisions: rows.decisions || [], planEvents: rows.plan_events || [], risks: rows.risks || [], now, days, title: g.name });
      return { id: g.id, name: g.name, headline: gb.headline, counts: gb.counts };
    });
  }
  return b;
}

/* v6.74: مجالس النطاق مجمّعة بكيانها الحي بترتيبه، و«بلا كيان» آخراً (فارغة إن لم تُفعَّل الكيانات) */
export function orgGroups(rows, councils, life) {
  const orgs = (rows.orgs || []).filter(o => !o.deleted_at && (!life || life.isLive('orgs', o)))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name_ar).localeCompare(String(b.name_ar), 'ar'));
  if (!orgs.length) return [];
  const out = orgs.map(o => ({ id: String(o.id), name: o.name_ar || '', councils: councils.filter(c => String(c.org_id ?? '') === String(o.id)) }));
  const known = new Set(out.map(g => g.id));
  const rest = councils.filter(c => !known.has(String(c.org_id ?? '')));
  if (rest.length) out.push({ id: '', name: 'بلا كيان', councils: rest });
  return out.filter(g => g.councils.length);
}

/* هل في الموجز ما يستحق الإرسال؟ */
export function briefIsEmpty(b) {
  const c = b?.counts || {};
  return !(c.decided || c.done || c.overdue || c.soon || c.waiting || c.stalled || c.planChanged || c.redRisks);
}
