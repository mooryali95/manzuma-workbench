/**
 * board-model.js  (v6.61)
 * نموذج «كل المحافظ» بلا DOM (مختبر في tests/board-model.test.mjs).
 *   boardModel: المصفوفة (محافظ × خطوط/براندات) — نُقلت من views/board.js كما هي.
 *   rowsModel (v6.61): صف لكل محفظة: الصحة المكدّسة، المتأخر، تغطية الخطط، المستحق خلال 14 يوماً،
 *     القرارات المنتظرة (orbit_decision)، آخر تحديث. الترتيب الأسوأ أولاً والمثبّتة في الأعلى.
 * الصحة من healthOfItem، والعضوية من pathOf (تعمل في الوضعين المسطّح وغيره).
 */
import { pathOf, brandOf, todayISO } from './tasks-model.js';
import { healthOfItem } from './health-model.js';
import { activeCount, matchItem } from './filters.js';
import { addDays } from './dates.js';
import { planSpan } from './roadmap-model.js';

export const NONE = '_';                 /* عمود «بلا خط» أو «بلا براند» */
const KINDS = new Set(['initiative', 'project']);
export const ORDER = ['late', 'at_risk', 'on_track', 'noplan'];

/* ─── النموذج (بلا DOM) ───────────────────────────────────────── */
/* group: 'line' | 'brand'. يعيد { kpi, councils:[{id,name,rows:[{pf,cells:Map}]}], cols, items } */
export function boardModel(store, f, group = 'line', today = todayISO()) {
  const H = store.hierarchy;
  const fOn = activeCount(f) > 0;
  const brandName = new Map((store.brands || []).map(b => [String(b.id), b]));
  const items = [];
  for (const n of H.list) {
    if (n.level !== 'item' || n.hidden || !KINDS.has(n.kind)) continue;
    if (fOn && !matchItem(store, H, n, f, today)) continue;
    const p = pathOf(H.nodes, n.key);
    const pf = p.find(x => x.level === 'portfolio');
    if (!pf) continue;            /* بلا محفظة: خارج هذه الصفحة */
    const council = p.find(x => x.level === 'council') || null;
    const bid = brandOf(n);
    const col = group === 'brand' ? (bid != null ? String(bid) : NONE) : (n.lineId != null ? String(n.lineId) : NONE);
    items.push({ node: n, pf, council, col, brandId: bid, health: healthOfItem(store, n.raw, today), hasPlan: !!n.planId });
  }
  /* الأعمدة: بحسب العدد تنازلياً، و«بلا…» آخراً */
  const colMap = new Map();
  for (const it of items) {
    if (!colMap.has(it.col)) {
      const b = brandName.get(it.col);
      const name = it.col === NONE ? (group === 'brand' ? 'بلا براند' : 'بلا خط')
        : group === 'brand' ? (b?.name || H.nodes.get('brand:' + it.col)?.name || '—') : (it.node.lineName || '—');
      colMap.set(it.col, { key: it.col, name, color: group === 'brand' ? (b?.color || null) : null, n: 0, isDefault: group === 'line' && it.node.lineDefault });
    }
    colMap.get(it.col).n++;
  }
  const cols = [...colMap.values()].sort((a, b) => (a.key === NONE) - (b.key === NONE) || b.n - a.n || a.name.localeCompare(b.name, 'ar'));
  /* الصفوف: كل محفظة في النطاق (ولو فارغة)، تحت مجلسها */
  const pfNodes = H.list.filter(n => n.level === 'portfolio' && !n.hidden).filter(n => {
    const cid = pathOf(H.nodes, n.key).find(x => x.level === 'council')?.id;
    return (!f.c.length || f.c.includes(String(cid))) && (!f.pf.length || f.pf.includes(String(n.id)));
  });
  const byCouncil = new Map();
  for (const pf of pfNodes) {
    const c = pathOf(H.nodes, pf.key).find(x => x.level === 'council') || { id: '', name: 'بلا مجلس' };
    if (!byCouncil.has(c.id)) byCouncil.set(c.id, { id: c.id, name: c.name, color: c.color || null, rows: [] });
    const cells = new Map();
    for (const it of items.filter(x => x.pf.key === pf.key)) {
      const cell = cells.get(it.col) || { n: 0, late: 0, at_risk: 0, on_track: 0, noplan: 0 };
      cell.n++; cell[it.health]++;
      cells.set(it.col, cell);
    }
    byCouncil.get(c.id).rows.push({ pf, cells, total: [...cells.values()].reduce((a, x) => a + x.n, 0) });
  }
  const count = (h) => items.filter(x => x.health === h).length;
  const kpi = {
    active: items.length,
    initiatives: items.filter(x => x.node.kind === 'initiative').length,
    projects: items.filter(x => x.node.kind === 'project').length,
    late: count('late'), at_risk: count('at_risk'),
    coverage: items.length ? Math.round(100 * items.filter(x => x.hasPlan).length / items.length) : 0
  };
  return { kpi, councils: [...byCouncil.values()], cols, items };
}

/* أسوأ حالة في الخلية تحدد لونها */
export const cellTone = (c) => !c?.n ? '' : ORDER.find(h => c[h] > 0) || 'noplan';

/* ─── v6.61: عرض «صفوف» ─────────────────────────────────────────── */
export const DUE_DAYS = 14;
const DONE = new Set(['completed', 'done', 'cancelled', 'canceled', 'closed']);

/* v6.61: موعد العمل بتعريف «بيت المحفظة» نفسه (portfolio-home-model dueOf) ليتطابق «مستحق خلال 14 يوماً» بين الصفحتين:
   نهاية الخطة المربوطة، وإلا آخر نهاية مرحلة يدوية. مُصدَّر ليستعمله بيت المحفظة بدل نسخته. */
export function dueDateOf(store, raw, today = todayISO()) {
  const data = raw?.planner_project_id ? store?.planDataOf?.(raw) : null;
  const fin = data ? planSpan(data, today)?.finish : null;
  if (fin) return String(fin).slice(0, 10);
  const ph = store?.manualPhasesOf ? store.manualPhasesOf(raw.id)
    : (store?.idx?.phases?.get(String(raw.id)) || (store?.full || store?.state || {}).project_phases || []).filter(p => String(p.item_id) === String(raw.id));
  const ends = (ph || []).map(p => p?.end_date).filter(Boolean).map(d => String(d).slice(0, 10)).sort();
  return ends.length ? ends[ends.length - 1] : null;
}
const latestOf = (a, b) => (!a ? b : !b ? a : (String(a) > String(b) ? a : b));

/* مقارنة «الأسوأ أولاً»: المتأخر تنازلياً، ثم المعرّض تنازلياً، ثم التغطية تصاعدياً، ثم الاسم */
export function worstFirst(a, b) {
  return b.late - a.late || b.health.at_risk - a.health.at_risk
    || (a.coverage ?? 101) - (b.coverage ?? 101) || String(a.name).localeCompare(String(b.name), 'ar');
}

/* opts: { pinned:[pfId], groupByCouncil:bool, today }. f: فلاتر الشريط الموحّد (parseScoped).
   يعيد { rows, groups:[{id,name,rows}]|null, total:{n,late,at_risk,on_track,noplan,coverage,due,decisions}, councils:[{id,name,color,n}] } */
export function rowsModel(store, f, { pinned = [], groupByCouncil = false, today = todayISO() } = {}) {
  const H = store.hierarchy;
  const pinSet = new Set(pinned.map(String));
  const until = addDays(today, DUE_DAYS);
  /* كل المحافظ الظاهرة (رقائق المجالس تُبنى منها قبل فلتر المجلس) */
  const all = H.list.filter(n => n.level === 'portfolio' && !n.hidden).map(pf => {
    const c = pathOf(H.nodes, pf.key).find(x => x.level === 'council') || null;
    return { pf, council: c };
  });
  const cMap = new Map();
  for (const { council: c } of all) {
    const id = c ? String(c.id) : '';
    if (!cMap.has(id)) cMap.set(id, { id, name: c?.name || 'بلا مجلس', color: c?.color || null, n: 0 });
    cMap.get(id).n++;
  }
  const q = String(f.q || '').trim();
  const inScope = all.filter(({ pf, council }) =>
    (!f.c.length || f.c.includes(String(council?.id))) && (!f.pf.length || f.pf.includes(String(pf.id))));
  const rowOf = new Map(inScope.map(({ pf, council }) => [pf.key, {
    id: String(pf.id), key: pf.key, name: pf.name, color: pf.color || pf.raw?.color || null,
    councilId: council ? String(council.id) : '', councilName: council?.name || 'بلا مجلس',
    pinned: pinSet.has(String(pf.id)), n: 0, withPlan: 0, coverage: null,
    health: { late: 0, at_risk: 0, on_track: 0, noplan: 0 }, late: 0, due: 0, decisions: 0,
    updated: pf.raw?.updated_at || null
  }]));
  const rowById = new Map([...rowOf.values()].map(r => [r.id, r]));
  /* البحث (q) يطابق اسم المحفظة أو أحد عناصرها؛ بقية الفلاتر تحصر العناصر */
  const fItems = { ...f, q: '' };
  const fiOn = activeCount(fItems) > 0;
  const hit = new Set();
  const norm = (s) => String(s || '').toLowerCase();
  for (const n of H.list) {
    if (n.level !== 'item' || n.hidden || !KINDS.has(n.kind)) continue;
    /* v6.61: العضوية بالمحفظة الفعلية (portfolio_override_id أولاً) كبيت المحفظة، وإلا مسار الشجرة */
    const ov = n.raw?.portfolio_override_id;
    const pfn = pathOf(H.nodes, n.key).find(x => x.level === 'portfolio');
    const r = (ov != null && ov !== '') ? rowById.get(String(ov)) : (pfn && rowOf.get(pfn.key));
    if (!r) continue;
    if (fiOn && !matchItem(store, H, n, fItems, today)) continue;
    if (q && norm(n.name).includes(norm(q))) hit.add(r.key);
    const raw = n.raw || {};
    if (DONE.has(String(raw.status || '').toLowerCase())) continue;
    const h = healthOfItem(store, raw, today);
    r.n++; r.health[h]++;
    if (n.planId || raw.planner_project_id) r.withPlan++;
    { const d = dueDateOf(store, raw, today); if (d && d >= today && d <= until) r.due++; }
    if (String(raw.orbit_decision || '').trim()) r.decisions++;
    r.updated = latestOf(r.updated, raw.updated_at || null);
  }
  let rows = [...rowOf.values()];
  for (const r of rows) { r.late = r.health.late; r.coverage = r.n ? Math.round(100 * r.withPlan / r.n) : null; }
  if (q) rows = rows.filter(r => hit.has(r.key) || norm(r.name).includes(norm(q)) || norm(r.councilName).includes(norm(q)));
  if (f.b.length || f.e.length || f.k.length || f.s.length) rows = rows.filter(r => r.n > 0);   /* فلاتر العناصر تُخفي المحافظ الخالية */
  rows.sort((a, b) => (b.pinned - a.pinned) || worstFirst(a, b));
  const sum = (k) => rows.reduce((a, r) => a + (typeof k === 'function' ? k(r) : r[k]), 0);
  const n = sum('n'), wp = sum('withPlan');
  const total = {
    portfolios: rows.length, n, late: sum(r => r.health.late), at_risk: sum(r => r.health.at_risk),
    on_track: sum(r => r.health.on_track), noplan: sum(r => r.health.noplan),
    coverage: n ? Math.round(100 * wp / n) : null, due: sum('due'), decisions: sum('decisions')
  };
  let groups = null;
  if (groupByCouncil) {
    const g = new Map();
    for (const r of rows) {
      if (!g.has(r.councilId)) g.set(r.councilId, { id: r.councilId, name: r.councilName, rows: [] });
      g.get(r.councilId).rows.push(r);
    }
    groups = [...g.values()];
  }
  const councils = [...cMap.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ar'));
  return { rows, groups, total, councils };
}
