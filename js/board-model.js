/**
 * board-model.js  (v6.61)
 * نموذج «كل المحافظ» بلا DOM (مختبر في tests/board-model.test.mjs).
 *   boardModel: المصفوفة (محافظ × خطوط/براندات) — نُقلت من views/board.js كما هي.
 *   rowsModel (v6.61): صف لكل محفظة: الصحة المكدّسة، المتأخر، تغطية الخطط، المستحق خلال 14 يوماً،
 *     القرارات المنتظرة (orbit_decision)، آخر تحديث. الترتيب الأسوأ أولاً والمثبّتة في الأعلى.
 * الصحة من healthOfItem، والعضوية من pathOf (تعمل في الوضعين المسطّح وغيره).
 */
import { trackLabel } from './terms.js';
import { pathOf, brandOf, todayISO } from './tasks-model.js';
import { verdictOf as healthOfItem, countedWork, isDone, judgeOf } from './health-model.js';
/* R1: الحكم الموحّد بذاكرته */
import { activeCount, matchItem } from './filters.js';
import { addDays } from './dates.js';
import { planSpan } from './roadmap-model.js';
import { resolveKind, kindList } from './kind-model.js';
import { treeHref } from './created-by-model.js';
import { activeFilter } from './context-model.js';   /* R3: مرشّح السياق كـvisibleWorks */

/* «بلا محفظة · مجلس»: مجلسه في الشجرة، بالمستوى نفسه */
export const looseHref = (f, councilId) => treeHref(f.o?.length === 1 ? f.o[0] : '', { ...(f.b?.length === 1 ? { f_b: f.b[0] } : {}), at: councilId ? 'council:' + councilId : 'none' });

export const NONE = '_';                 /* عمود «بلا خط» أو «بلا براند» */
/* R1: «العمل» منتج أو مبادرة أو مشروع كقمرة القيادة (visibleWorks)، فيتطابق عدد «كل المحافظ» مع «نظرة» */
const KINDS = new Set(['product', 'initiative', 'project']);
export const ORDER = ['late', 'at_risk', 'on_track', 'noplan', 'paused'];   /* v6.64: الموقوف آخراً وخارج المتأخر */

/* ─── النموذج (بلا DOM) ───────────────────────────────────────── */
/* group: 'line' | 'brand'. يعيد { kpi, councils:[{id,name,rows:[{pf,cells:Map}]}], cols, items } */
export function boardModel(store, f, group = 'line', today = todayISO()) {
  const H = store.hierarchy;
  const fc = f.c.map(String);
  const pfC = (pf) => String(pathOf(H.nodes, pf.key).find(x => x.level === 'council')?.id ?? '');
  const fpf = f.pf.map(String);
  const fSc = { ...f, c: [], pf: [] };
  const fOn = activeCount(fSc) > 0;
  const brandName = new Map((store.brands || []).map(b => [String(b.id), b]));
  const items = [];
  const cx = activeFilter();
  for (const n of H.list) {
    if (n.level !== 'item' || n.hidden || !KINDS.has(n.kind)) continue;
    if (isDone(n.raw)) continue;   /* D1: المنجز (المغلق والمكتمل) خارج المصفوفة كما في levelTally */
    if (cx && !cx(n.raw || {})) continue;
    if (fOn && !matchItem(store, H, n, fSc, today)) continue;
    const p = pathOf(H.nodes, n.key);
    const ov = n.home?.portfolioId ?? n.raw?.portfolio_override_id;   /* S1: resolveHome */
    const council = p.find(x => x.level === 'council') || null;
    let pf = (ov != null && ov !== '') ? H.nodes.get('portfolio:' + ov) : null;
    if (pf?.hidden) continue;
    pf = pf || p.find(x => x.level === 'portfolio') || null;
    if (!pf) {                    /* v6.61: بلا محفظة → صف «بلا محفظة · المجلس» */
      if (fpf.length) continue;
      const cid = council ? String(council.id) : '';
      pf = { key: 'c:' + cid, id: 'c:' + cid, synthetic: true, councilId: cid, council, name: 'بلا محفظة · ' + (council?.name || 'بلا مجلس') };
    }
    const pcid = pf.synthetic ? pf.councilId : String(pathOf(H.nodes, pf.key).find(x => x.level === 'council')?.id ?? '');
    if (fc.length && !fc.includes(pcid)) continue;
    if (!pf.synthetic && fpf.length && !fpf.includes(String(pf.id))) continue;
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
  const pfNodes = H.list.filter(n => n.level === 'portfolio' && !n.hidden).filter(n =>
    (!fc.length || fc.includes(pfC(n))) && (!fpf.length || fpf.includes(String(n.id))));
  /* صفوف «بلا محفظة» (لها أعمال فقط) */
  for (const it of items) if (it.pf.synthetic && !pfNodes.includes(it.pf) && !pfNodes.some(x => x.key === it.pf.key)) pfNodes.push(it.pf);
  const byCouncil = new Map();
  for (const pf of pfNodes) {
    const c = (pf.synthetic ? pf.council : pathOf(H.nodes, pf.key).find(x => x.level === 'council')) || { id: '', name: 'بلا مجلس' };
    if (!byCouncil.has(c.id)) byCouncil.set(c.id, { id: c.id, name: c.name, color: c.color || null, rows: [] });
    const cells = new Map();
    for (const it of items.filter(x => x.pf.key === pf.key)) {
      const cell = cells.get(it.col) || { n: 0, late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0 };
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

/* v6.61: موعد العمل بتعريف «بيت المحفظة» نفسه (portfolio-home-model dueOf) ليتطابق «مستحق خلال 14 يوماً» بين الصفحتين:
   نهاية الخطة المربوطة، وإلا آخر نهاية مرحلة يدوية. P3: ومن تحكمه خطته العامة فآخر موعد معتمد مفتوح فيها، فلا يناقض التاريخ حكمه. مُصدَّر ليستعمله بيت المحفظة بدل نسخته. */
export function dueDateOf(store, raw, today = todayISO()) {
  const general = !!raw?.planner_project_id && judgeOf(store, raw) === 'general';
  const data = raw?.planner_project_id && !general ? store?.planDataOf?.(raw) : null;
  const fin = data ? planSpan(data, today)?.finish : null;
  if (fin) return String(fin).slice(0, 10);
  const ph = store?.manualPhasesOf ? store.manualPhasesOf(raw.id)
    : (store?.idx?.phases?.get(String(raw.id)) || (store?.full || store?.state || {}).project_phases || []).filter(p => String(p.item_id) === String(raw.id));
  const ends = (ph || []).filter(p => !general || (!p.deleted_at && !isDone(p) && p.plan_state !== 'proposed')).map(p => p?.end_date).filter(Boolean).map(d => String(d).slice(0, 10)).sort();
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
  /* S2: روابط «بلا محفظة» تحمل المستوى */
  const pinSet = new Set(pinned.map(String));
  const until = addDays(today, DUE_DAYS);
  const cOf = (key) => pathOf(H.nodes, key).find(x => x.level === 'council') || null;
  /* كل المحافظ الظاهرة */
  const all = H.list.filter(n => n.level === 'portfolio' && !n.hidden).map(pf => ({ pf, council: cOf(pf.key) }));
  const pfCouncil = new Map(all.map(({ pf, council }) => [String(pf.id), council ? String(council.id) : '']));
  /* تقاطع المجلس والمحفظة. التعارض ينتج صفراً ولا يوسّع النطاق إلى المجلس كله. */
  const fc = f.c.map(String);
  const fpf = f.pf.map(String);
  const inC = (cid) => !fc.length || fc.includes(String(cid ?? ''));
  /* رقائق المجالس: كل المجالس المقروءة مع عدد أعمالها (قبل فلتر المجلس) */
  const cMap = new Map();
  const cEntry = (c) => {
    const id = c ? String(c.id) : '';
    if (!cMap.has(id)) cMap.set(id, { id, name: c?.name || c?.name_ar || 'بلا مجلس', color: c?.color || null, n: 0 });
    return cMap.get(id);
  };
  for (const n of H.list) if (n.level === 'council' && !n.hidden) cEntry(n);
  for (const { council } of all) cEntry(council);
  const mkRow = (o) => ({ pinned: false, n: 0, withPlan: 0, coverage: null, works: [],
    health: { late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0 }, late: 0, due: 0, decisions: 0, updated: null, ...o });
  const q = String(f.q || '').trim();
  const inScope = all.filter(({ pf, council }) => inC(council?.id) && (!fpf.length || fpf.includes(String(pf.id))));
  const rowOf = new Map(inScope.map(({ pf, council }) => [pf.key, mkRow({
    id: String(pf.id), key: pf.key, name: pf.name, color: pf.color || pf.raw?.color || null,
    councilId: council ? String(council.id) : '', councilName: council?.name || 'بلا مجلس',
    track: trackLabel((store.full?.portfolios || []).find(p => String(p.id) === String(pf.id)) || pf.raw || pf,
      { council: (store.full?.councils || []).find(c => String(c.id) === String(council?.id ?? '')) }),   /* T3: «نمو · المجلس التنفيذي» */
    pinned: pinSet.has(String(pf.id)), updated: pf.raw?.updated_at || null,
    href: '#portfolio?pf=' + encodeURIComponent(String(pf.id))
  })]));
  const rowById = new Map([...rowOf.values()].map(r => [r.id, r]));
  /* صف «بلا محفظة» لكل مجلس: أعمال تحت مفهوم بلا محفظة أو مباشرة تحت المجلس */
  const looseRow = (c) => {
    const cid = c ? String(c.id) : '';
    const key = 'c:' + cid;
    if (!rowOf.has(key)) rowOf.set(key, mkRow({ id: key, key, synthetic: true,
      name: 'بلا محفظة · ' + (c?.name || 'بلا مجلس'), color: null, councilId: cid, councilName: c?.name || 'بلا مجلس',
      href: looseHref(f, cid) }));
    return rowOf.get(key);
  };
  /* البحث (q) يطابق اسم المحفظة أو أحد عناصرها؛ بقية الفلاتر تحصر العناصر (النطاق يُطبَّق هنا لا في matchItem) */
  const fItems = { ...f, q: '', c: [], pf: [] };
  const fiOn = activeCount(fItems) > 0;
  const hit = new Set();
  const cx = activeFilter();
  const norm = (s) => String(s || '').toLowerCase();
  for (const n of H.list) {
    if (n.level !== 'item' || n.hidden || !KINDS.has(n.kind)) continue;
    const raw = n.raw || {};
    if (!countedWork(raw)) continue;   /* C1: المنجز والمغلق كـlevelTally */
    if (cx && !cx(raw)) continue;
    if (fiOn && !matchItem(store, H, n, fItems, today)) continue;
    /* v6.61: العضوية بالمحفظة الفعلية (portfolio_override_id أولاً) كبيت المحفظة، وإلا مسار الشجرة */
    const ov = n.home?.portfolioId ?? raw.portfolio_override_id;   /* S1: resolveHome */
    if (ov && H.nodes.get('portfolio:' + ov)?.hidden) continue;
    const path = pathOf(H.nodes, n.key);
    const pfn = path.find(x => x.level === 'portfolio');
    /* F1: موطن resolveHome إن كان محفظة معروفة، وإلا مسار الشجرة (كـboardModel) */
    const pfId = (ov != null && ov !== '' && pfCouncil.has(String(ov))) ? String(ov) : (pfn ? String(pfn.id) : null);
    const council = path.find(x => x.level === 'council') || null;
    const cid = pfId != null && pfCouncil.has(pfId) ? pfCouncil.get(pfId) : (council ? String(council.id) : '');
    cEntry(cid === (council ? String(council.id) : '') ? council : H.nodes.get('council:' + cid) || { id: cid }).n++;
    if (!inC(cid)) continue;
    let r;
    if (pfId != null && pfCouncil.has(pfId)) r = rowById.get(pfId);
    else { if (fpf.length) continue; r = looseRow(cid === (council ? String(council.id) : '') ? council : H.nodes.get('council:' + cid)); }
    if (!r) continue;
    if (q && norm(n.name).includes(norm(q))) hit.add(r.key);
    const h = healthOfItem(store, raw, today);
    r.n++; r.health[h]++;
    r.works.push(raw);   /* v6.70: لأعمدة المالية ومصفوفة القيمة مقابل التكلفة */
    if (h !== 'noplan') r.withPlan++;   /* T1: التغطية بقاعدة واحدة (kpi-model.coveragePct): خطة أو مراحل */
    { const d = dueDateOf(store, raw, today); if (d && d >= today && d <= until) r.due++; }
    if (String(raw.orbit_decision || '').trim()) r.decisions++;
    r.updated = latestOf(r.updated, raw.updated_at || null);
  }
  let rows = [...rowOf.values()];
  for (const r of rows) { r.late = r.health.late; r.coverage = r.n ? Math.round(100 * r.withPlan / r.n) : null; }
  if (q) rows = rows.filter(r => hit.has(r.key) || norm(r.name).includes(norm(q)) || norm(r.councilName).includes(norm(q)));
  if (f.b.length || f.e.length || f.k.length || f.s.length) rows = rows.filter(r => r.n > 0);   /* فلاتر العناصر تُخفي المحافظ الخالية */
  /* صفوف «بلا محفظة» آخر مجلسها؛ ثم المثبّتة */
  rows.sort((a, b) => (!!a.synthetic - !!b.synthetic) || (b.pinned - a.pinned) || worstFirst(a, b));
  const sum = (k) => rows.reduce((a, r) => a + (typeof k === 'function' ? k(r) : r[k]), 0);
  const n = sum('n'), wp = sum('withPlan');
  const total = {
    portfolios: rows.filter(r => !r.synthetic).length, loose: rows.filter(r => r.synthetic).length, n, late: sum(r => r.health.late), at_risk: sum(r => r.health.at_risk),
    on_track: sum(r => r.health.on_track), noplan: sum(r => r.health.noplan), paused: sum(r => r.health.paused),   /* P1a: الأحكام الخمسة تجمع n */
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
  const councils = [...cMap.values()].filter(c => c.id).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ar'));
  return { rows, groups, total, councils, scope: { c: fc, pf: fpf } };
}

/* ─── v6.71: التجميع بالكيان أو نوع المجلس أو نوع المحفظة، والمقارنة الأفقية ─── */
export const GROUP_BY = { org: 'الكيان', ckind: 'نوع المجلس', pkind: 'المسار' };
const NO_ORG = '_no_org', NO_KIND = '_no_kind';

function structIndex(store) {
  const f = store.full || {};
  const councils = new Map((f.councils || []).map(c => [String(c.id), c]));
  const pfs = new Map((f.portfolios || []).map(p => [String(p.id), p]));
  const orgs = new Map((store.orgs || []).map(o => [String(o.id), o]));
  const ck = new Map(kindList('council', store.councilKinds).map(k => [String(k.id), k]));
  const pk = new Map(kindList('portfolio', store.portfolioKinds).map(k => [String(k.id), k]));
  return { councils, pfs, orgs, ck, pk, ckRaw: store.councilKinds || [], pkRaw: store.portfolioKinds || [] };
}
/* مفتاح المجموعة لصف من rowsModel */
function keyOf(ix, r, by) {
  const c = ix.councils.get(String(r.councilId));
  if (by === 'org') { const o = c?.org_id != null ? ix.orgs.get(String(c.org_id)) : null; return o ? [String(o.id), o.name_ar, o.sort_order ?? 0] : [NO_ORG, 'بلا كيان', 1e9]; }
  if (by === 'ckind') { const ckId = resolveKind('council', c, { kinds: ix.ckRaw }); const k = ckId ? ix.ck.get(ckId) : null; return k ? [String(k.id), k.label_ar, k.sort_order ?? 0] : [NO_KIND, 'بلا نوع', 1e9]; }
  const p = r.synthetic ? null : ix.pfs.get(String(r.id));
  const pkId = p ? resolveKind('portfolio', p, { kinds: ix.pkRaw, council: c }) : null;
  const k = pkId ? ix.pk.get(pkId) : null;
  return k ? [String(k.id), k.label_ar, k.sort_order ?? 0] : [NO_KIND, 'بلا نوع', 1e9];
}
/* rows (من rowsModel) ← [{ id, name, rows }] بترتيب المجموعات */
export function groupRows(store, rows = [], by = 'org') {
  const ix = structIndex(store);
  const m = new Map();
  for (const r of rows) {
    const [id, name, so] = keyOf(ix, r, by);
    if (!m.has(id)) m.set(id, { id, name, so, rows: [] });
    m.get(id).rows.push(r);
  }
  return [...m.values()].sort((a, b) => a.so - b.so || String(a.name).localeCompare(String(b.name), 'ar')).map(({ so, ...g }) => g);
}

/* صحة خلية مجمّعة: النقطة الأسوأ، والدرجة = نسبة «على المسار» من الأعمال غير الموقوفة */
export function cellHealth(h, n) {
  if (!n) return { dot: 'empty', score: null, n: 0 };
  const active = n - (h.paused || 0);
  const dot = h.late ? 'late' : h.at_risk ? 'at_risk' : h.on_track ? 'on_track' : h.noplan ? 'noplan' : 'paused';
  return { dot, score: active > 0 ? Math.round(100 * (h.on_track || 0) / active) : null, n };
}

/* المقارنة الأفقية: صفوف الكيانات × أعمدة أنواع المحافظ؛ الخلية صحة محافظ ذلك النوع في الكيان.
   rows من rowsModel (النطاق والفلاتر مطبّقة). يعيد { cols:[{id,name}], rows:[{id,name,cells:Map}] } */
export function orgKindMatrix(store, rows = []) {
  const ix = structIndex(store);
  const cols = [...ix.pk.values()].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map(k => ({ id: String(k.id), name: k.label_ar, color: k.color || null }));
  const acc = new Map();
  const ensure = (id, name, so) => {
    if (!acc.has(id)) acc.set(id, { id, name, so, cells: new Map(), pfs: new Map() });
    return acc.get(id);
  };
  for (const o of ix.orgs.values()) ensure(String(o.id), o.name_ar, o.sort_order ?? 0);
  let anyKind = false;
  for (const r of rows) {
    if (r.synthetic) continue;
    const [oid, oname, so] = keyOf(ix, r, 'org');
    const [kid] = keyOf(ix, r, 'pkind');
    if (kid === NO_KIND) continue;
    anyKind = true;
    const row = ensure(oid, oname, so);
    const cell = row.cells.get(kid) || { h: { late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0 }, n: 0, pfs: [] };
    for (const k of Object.keys(cell.h)) cell.h[k] += r.health?.[k] || 0;
    cell.n += r.n || 0;
    cell.pfs.push({ id: r.id, name: r.name });
    row.cells.set(kid, cell);
  }
  const out = [...acc.values()].filter(r => r.id !== NO_ORG || r.cells.size)
    .sort((a, b) => a.so - b.so || String(a.name).localeCompare(String(b.name), 'ar'))
    .map(r => ({ id: r.id, name: r.name, cells: new Map(cols.map(c => {
      const x = r.cells.get(c.id);
      return [c.id, x ? { ...cellHealth(x.h, x.n), health: x.h, pfs: x.pfs } : null];
    })) }));
  return { cols, rows: out, empty: !anyKind };
}
