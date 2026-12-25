import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { isPlanLane, planRows } from './council-board-model.js';
import { resolveHome } from './hierarchy-model.js';
import { supersedeMap } from './decisions-model.js';
import { parseScoped, rawMatcher, serializeFilters } from './filters.js';
import { scopedState } from './scope-sync.js';

/* الإسقاط يحدّد السجلات المتاحة، ثم تُطبّق فلاتر الشجرة مرة واحدة قبل أي تجميع.
   يظل store.full مرجع النسب حتى إذا لم يكن المنتج أو خط العمل ضمن النتائج. */
export function planningScope(store, params, { includeOtherPortfolios = false } = {}) {
  const f = parseScoped(params);
  const scoped = scopedState(store, f.c);
  /* يحتاج شريط الهيكل أعداد كل محفظة قبل اختيار إحداها. */
  const match = rawMatcher(store, includeOtherPortfolios ? { ...f, _cFromO: f._cFromO, pf: [] } : f);
  const state = { ...scoped };
  for (const table of ['products', 'initiatives', 'projects']) {
    state[table] = (scoped[table] || []).filter(r => r.is_active !== false && !r.deleted_at
      && !r.archived_at && r.status !== 'archived' && (!match || match(r)));
  }
  const breakdown = `المنتجات ${state.products.length} · المبادرات ${state.initiatives.length} · المشاريع ${state.projects.length}`;
  return { f, state, breakdown };
}

/* يظل رابط القمة صريحاً حتى عند فتحه وفي المتصفح نطاق محفوظ. */
export const planParams = f => ({ f_o: '', ...serializeFilters(f) });

/* نفس أولوية صفحة العمل، لكل المجالس. المعالم اليدوية مستقلة عن مراحل المخطّط.
   لا نضيف المراحل المحسوبة إلى المخزن أو نمرّر لها حالة اعتماد قابلة للكتابة. */
export function councilData(store, scoped) {
  const linked = new Map();
  const ids = new Set();
  for (const table of ['products', 'initiatives', 'projects']) {
    for (const item of scoped[table] || []) {
      ids.add(String(item.id));
      const phases = store.planPhasesOf?.(item);
      if (phases?.length) linked.set(String(item.id), phases);
    }
  }
  const manual = store.full?.project_phases || scoped.project_phases || [];
  const project_phases = manual.filter(p => ids.has(String(p.item_id)) && !p.deleted_at && (p.is_milestone || !linked.has(String(p.item_id))));
  for (const phases of linked.values()) project_phases.push(...phases);
  return { ...scoped, project_phases };
}

function current(phases, today) {
  const active = phases.filter(p => ['in_progress', 'blocked'].includes(p.status));
  if (active.length) return active;
  return phases.filter(p => p.start_date <= today && (p.end_date || p.start_date) >= today && p.status !== 'completed');
}

export function overviewOf(store, data, match, today, year = 2027) {
  const byItem = new Map();
  for (const p of data.project_phases) {
    if (p.is_milestone || p.deleted_at) continue;
    const id = String(p.item_id);
    if (!byItem.has(id)) byItem.set(id, []);
    byItem.get(id).push(p);
  }
  const decisions = store.decisions || [];
  const { supersededBy } = supersedeMap(decisions);
  const latest = new Map();
  for (const d of decisions) {
    if (d.voided_at || d.deleted_at || supersededBy.has(String(d.id))) continue;
    const key = String(d.item_id);
    if (!latest.has(key) || latest.get(key).decided_at < d.decided_at) latest.set(key, d);
  }
  const finance = store.financeIndex;
  const portfolios = new Map((store.full.portfolios || []).map(p => [String(p.id), p]));
  const councils = new Map((store.councils || []).map(c => [String(c.id), fixCouncilName(c.name_ar)]));
  const groups = new Map();
  const rows = planRows(data, { year, match });
  for (const row of rows) {
    const { id, raw, phases } = row;
    const home = resolveHome(raw, store.full);
    const pf = portfolios.get(home.portfolioId);
    const key = JSON.stringify([home.councilId, home.portfolioId]);
    if (!groups.has(key)) groups.set(key, { portfolio: pf, council: councils.get(home.councilId), rows: [] });
    row.now = current(byItem.get(id) || [], today);
    // آخر تاريخ تغطيه الخطة داخل السنة، مع إظهار التوازي وعدم تمديد مرحلة منتهية.
    const last = phases.reduce((date, p) => p.end > date ? p.end : date, '');
    const at = last > year+'-12-31' ? year+'-12-31' : last;
    row.home = home;
    row.end = phases.filter(p => p.start <= at && p.end >= at);
    row.pending = String(raw.orbit_decision || '').trim();
    row.outcome = latest.get(id)?.outcome;
    row.classified = isPlanLane(row.lane);
    const kpi = finance?.get(id);
    if (kpi && !kpi.deleted_at) row.kpi = { name: kpi.kpi_name, target: kpi.kpi_target, actual: kpi.kpi_actual, unit: kpi.kpi_unit };
    groups.get(key).rows.push(row);
  }
  return { rows, groups: [...groups.values()] };
}
