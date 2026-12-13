/**
 * portfolio-home-model.js (v6.61، «بيت المحفظة» — المفهوم §4)
 * نموذج نقي بلا DOM لصفحة #portfolio?pf=: المسار والأشقاء، شريط الصحة، ستة مؤشرات،
 * «يحتاج تدخلك»، وقائمة كل المشاريع. مختبر في tests/portfolio-home-model.test.mjs.
 *
 *  portfolioHome(store, pfId, { today, staleDays = 14, dueDays = 14, maxExceptions = 7 })
 *   ← { portfolio, council, siblings:[{id,name,late}], health:{late,at_risk,on_track,noplan},
 *       kpis:{active,late,atRisk,coverage,due14,decisions}, exceptions:[{id,name,reason,kind,due,owner}], items:[...] }
 *
 * v6.61: العضوية = المحفظة الفعلية (portfolio_override_id إن وُجد، وإلا محفظة المفهوم الأم)،
 *   فتصح في الوضعين المسطّح والعادي كما في store.effectivePortfolioId.
 * v6.61: الصحة من healthOfItem، والتغطية بتعريف «كل المحافظ» (board-model): غير المكتمل الذي له planner_project_id، ومتوسط الإنجاز ليس مؤشراً رئيسياً.
 * v6.61: القرار المعلّق = orbit_decision غير فارغ على العنصر (كما في orbit-model).
 */

import { portfolioFinance, financeIndexSSOT, groupByItem, withoutAmounts } from './finance-model.js';   /* v6.70 */
import { healthOfItem } from './health-model.js';
import { riyadhToday, dayDiff } from './dates.js';
import { count } from './ar.js';
import { dueDateOf } from './board-model.js';
import { lifeOf } from './lifecycle-model.js';
import { resolveHome } from './hierarchy-model.js';

/* v6.64: الحيّ بالمصفاة الموحّدة (lifecycle-model.isLive): لا المؤرشف بنفسه أو تبعاً لمحفظته أو مجلسه، ولا المحذوف */
const live = (data, tb) => { const L = lifeOf(data); return (data?.[tb] || []).filter(r => r && r.is_active !== false && L.isLive(tb, r)); };
const DONE = new Set(['completed', 'done', 'cancelled', 'canceled', 'closed']);
export const HEALTH_ORDER = { late: 0, at_risk: 1, noplan: 2, on_track: 3 };
export const EXC_ORDER = { late: 0, at_risk: 1, noplan: 2, stale: 3 };
const isoDay = (v) => (v ? String(v).slice(0, 10) : null);

/* v6.61: البيانات الكاملة (المحفظة قد تكون في مجلس غير المجلس الحالي)، وإلا إسقاط المجلس */
const dataOf = (store) => store?.full || store?.state || {};

/* المحفظة الفعلية لعنصر (نسخة نقية من store.effectivePortfolioId) */
export function effectivePf(item, conceptById) {
  if (item?.portfolio_override_id != null && item.portfolio_override_id !== '') return String(item.portfolio_override_id);
  const c = conceptById.get(String(item?.parent_id));
  return c?.portfolio_id != null ? String(c.portfolio_id) : null;
}
/* S1: المحفظة الفعلية بـresolveHome (يشمل الشكل القديم parent_id → منتج، وportfolio_id المباشر) */
function homePf(item, data, concepts) {
  const pf = effectivePf(item, concepts);
  if (pf != null) return pf;
  const h = resolveHome(item, data);
  return !h.conceptId || concepts.has(h.conceptId) ? h.portfolioId : null;   /* المفهوم المؤرشف لا يعطي موطناً */
}

/* أعمال التنفيذ (مبادرات ومشاريع) في المحفظة، موسومة بجدولها */
export function membersOf(data, pfId) {
  const concepts = new Map(live(data, 'concepts').map(c => [String(c.id), c]));
  const id = String(pfId);
  const out = [];
  for (const tb of ['initiatives', 'projects'])
    for (const r of live(data, tb)) if (homePf(r, data, concepts) === id) out.push({ ...r, _tb: tb });
  return { items: out, concepts };
}

/* الموعد: مصدر واحد مع «كل المحافظ» (board-model dueDateOf) — v6.61 */
const dueOf = (store, raw, today) => dueDateOf(store, raw, today);

/* آخر تحديث: الأحدث بين العنصر وملخص خطته */
function updatedOf(store, raw) {
  const s = raw.planner_project_id ? store?.planOf?.(raw) : null;
  return [raw.updated_at, s?.updated_at, s?.synced_at].map(isoDay).filter(Boolean).sort().pop() || null;
}

/* جملة السبب لكل نوع استثناء */
export function reasonOf(kind, { due = null, today, staleFor = 0, decision = null } = {}) {
  if (kind === 'late') {
    const d = due ? dayDiff(due, today) : 0;
    return d > 0 ? `متأخر عن خطته، وموعده مضى منذ ${count(d, 'day')}` : 'متأخر عن خطته';
  }
  if (kind === 'at_risk') return decision ? 'معرّض للخطر وينتظر قراراً' : 'معرّض للخطر: فجوة عن الخطة أو مهام متأخرة';
  if (kind === 'noplan') return 'بلا خطة مربوطة ولا مراحل';
  if (kind === 'stale') return `بلا تحديث منذ ${count(staleFor, 'day')}`;
  return '';
}

export function portfolioHome(store, pfId, { today = riyadhToday(), staleDays = 14, dueDays = 14, maxExceptions = 7, healthOf = null } = {}) {
  const data = dataOf(store);
  const id = String(pfId ?? '');
  const portfolio = live(data, 'portfolios').find(p => String(p.id) === id) || null;
  const councils = store?.councils || data.councils || store?.full?.councils || [];
  const council = portfolio?.council_id != null ? councils.find(c => String(c.id) === String(portfolio.council_id)) || null : null;
  const hOf = healthOf || ((raw) => healthOfItem(store, raw, today));

  const { items: raws, concepts } = membersOf(data, id);
  const brands = new Map((store?.brands || data.brands || []).map(b => [String(b.id), b]));
  const items = raws.map(raw => {
    const line = concepts.get(String(resolveHome(raw, data).conceptId));
    const brand = raw.brand_id != null ? brands.get(String(raw.brand_id)) : null;
    const due = dueOf(store, raw, today);
    const updated = updatedOf(store, raw);
    const done = DONE.has(String(raw.status || '').toLowerCase());
    return {
      id: String(raw.id), name: raw.name || '—', kind: raw._tb === 'projects' ? 'project' : 'initiative', tb: raw._tb,
      health: hOf(raw), due, updated, owner: raw.owner || null, done,
      decision: String(raw.orbit_decision || '').trim() || null,
      lineId: line && !line.is_default_line ? String(line.id) : null, lineName: line && !line.is_default_line ? (line.name || '') : '',
      brandId: brand ? String(brand.id) : null, brandName: brand ? (brand.name_ar || brand.name || '') : '',
      raw
    };
  }).sort((a, b) => (HEALTH_ORDER[a.health] ?? 9) - (HEALTH_ORDER[b.health] ?? 9)
    || (a.due || '9999').localeCompare(b.due || '9999') || a.name.localeCompare(b.name, 'ar'));

  const active = items.filter(i => !i.done);
  const health = { late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0 };   /* v6.64: الموقوف خارج المتأخر */
  for (const i of active) health[i.health] = (health[i.health] || 0) + 1;

  /* v6.61: تغطية الخطط بتعريف «كل المحافظ» نفسه (board-model rowsModel): الأعمال غير المكتملة، وما له خطة مربوطة (planner_project_id) */
  const coverageOf = { withPlan: active.filter(i => i.raw?.planner_project_id).length, total: active.length };
  const cov = coverageOf.total ? Math.round(100 * coverageOf.withPlan / coverageOf.total) : null;
  const kpis = {
    active: active.length,
    late: health.late,
    atRisk: health.at_risk,
    coverage: cov,
    coverageOf,
    due14: active.filter(i => i.due && i.due >= today && dayDiff(today, i.due) <= dueDays).length,
    decisions: active.filter(i => i.decision).length
  };

  /* «يحتاج تدخلك»: متأخر ← معرّض ← بلا خطة ← بلا تحديث أكثر من staleDays */
  const ex = [];
  for (const i of active) {
    let kind = ['late', 'at_risk', 'noplan'].includes(i.health) ? i.health : null;
    const staleFor = i.updated ? dayDiff(i.updated, today) : null;
    if (!kind && staleFor != null && staleFor > staleDays) kind = 'stale';
    if (!kind) continue;
    ex.push({ id: i.id, name: i.name, kind, tb: i.tb, due: i.due, owner: i.owner,
      reason: reasonOf(kind, { due: i.due, today, staleFor, decision: i.decision }), _s: staleFor ?? 0 });
  }
  ex.sort((a, b) => EXC_ORDER[a.kind] - EXC_ORDER[b.kind]
    || (a.kind === 'stale' ? b._s - a._s : (a.due || '9999').localeCompare(b.due || '9999'))
    || a.name.localeCompare(b.name, 'ar'));
  const exceptions = ex.slice(0, maxExceptions).map(({ _s, ...e }) => e);

  /* الأشقاء: محافظ المجلس نفسه بترتيب الأسوأ أولاً (عدد المتأخر) */
  let siblings = [];
  if (portfolio) {
    const same = live(data, 'portfolios').filter(p => String(p.council_id ?? '') === String(portfolio.council_id ?? ''));
    siblings = same.map(p => {
      const late = String(p.id) === id ? health.late
        : membersOf(data, p.id).items.filter(r => !DONE.has(String(r.status || '').toLowerCase()) && hOf(r) === 'late').length;
      return { id: String(p.id), name: p.name_ar || p.name || '', late, so: p.sort_order ?? 0 };
    }).sort((a, b) => b.late - a.late || a.so - b.so || a.name.localeCompare(b.name, 'ar'))
      .map(({ so, ...s }) => s);
  }

  /* v6.70: الميزانية والصرف والمخاطر الحمراء والقيمة (المبالغ لمن يملك «المالية» فقط) */
  const finance = withoutAmounts(portfolioFinance(items.map(i => i.raw), financeIndexSSOT({ finance: data.finance || [], links: data.fin_links || [], snapshots: data.fin_snapshot || [] }),
    groupByItem((data.risks || []).filter(r => !r.deleted_at)), { canFinance: !!store?.canFinance }));

  return { portfolio, council, siblings, health, kpis, exceptions, items, finance };
}

/* السابق والتالي بين الأشقاء (دائري) */
export function neighbors(siblings, pfId) {
  const i = (siblings || []).findIndex(s => s.id === String(pfId));
  if (i < 0 || siblings.length < 2) return { prev: null, next: null };
  const n = siblings.length;
  return { prev: siblings[(i - 1 + n) % n], next: siblings[(i + 1) % n] };
}

/* ترشيح قائمة المشاريع بالحالة الموحّدة { q, sets:{ kind, health, line, brand } } */
export function filterItems(items, f = {}, norm = (s) => String(s || '').toLowerCase()) {
  const q = norm(f.q || '').trim();
  const ok = (key, v) => !(f.sets?.[key]?.length) || f.sets[key].includes(String(v ?? ''));
  return (items || []).filter(i => ok('kind', i.kind) && ok('health', i.health) && ok('line', i.lineId ?? '')
    && ok('brand', i.brandId ?? '') && (!q || norm(i.name).includes(q)));
}

/* التجميع: 'none' | 'line' | 'brand' ← [{ key, label, items }] */
export function groupItems(items, by = 'none') {
  if (by !== 'line' && by !== 'brand') return [{ key: '', label: '', items }];
  const m = new Map();
  for (const i of items) {
    const k = (by === 'line' ? i.lineId : i.brandId) || '';
    const label = (by === 'line' ? i.lineName : i.brandName) || (by === 'line' ? 'بلا خط' : 'بلا براند');
    if (!m.has(k)) m.set(k, { key: k, label, items: [] });
    m.get(k).items.push(i);
  }
  return [...m.values()].sort((a, b) => (a.key === '') - (b.key === '') || a.label.localeCompare(b.label, 'ar'));
}

