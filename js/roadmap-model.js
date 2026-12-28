/**
 * roadmap-model.js (v6.38، v6.40)
 * «الخطة الشاملة»: جانت المحفظة كلها — دوال نقية بلا DOM.
 *
 * الصفوف هرمية: (محفظة ←) مفهوم ← منتج ← مبادرة أو مشروع.
 *  • v6.40: تجميع بالمحفظة، والجدول اليدوي (مراحل العمل) شريطاً محايداً بلا حكم،
 *    وتصفية بالصحة والبحث تُبقي آباء ما يطابق.
 *  • العمل المربوط بخطة: مداه من مهام خطته، وإنجازه وصحته من المخطِّط، ومعالمه.
 *  • العمل بلا خطة: صف بلا شريط («بلا خطة»)، ولا يدخل في حساب التأخير.
 *  • المنتج والمفهوم: مداهما يجمع ما تحتهما، وإنجازهما موزون بمدة أعمالهما.
 *  • v6.51: المنتج المربوط بخطة له صف «جاهزية المنتج» أول أبنائه: مداه وإنجازه ومعالمه
 *    من خطته، ويدخل مدى المنتج وإنجازه، بلا حكم بالتأخير (الصحة للمبادرات والمشاريع).
 */

import { riyadhToday } from './dates.js';
import { isSummaryTask } from './plan-normalize.js';
import { productTail, resolveHome } from './hierarchy-model.js';
import { norm } from './plan-pick.js';
import { itemHealth, healthInputs, isDone } from './health-model.js';
import { isCancelled } from './close-model.js';
import { lifeOf } from './lifecycle-model.js';
import { hasGeneralPlan } from './metrics.js';
import { riskSignals } from './finance-model.js';

const DAY = 86400000;
const t = (d) => Date.parse(d + 'T00:00:00Z');
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const days = (a, b) => Math.round((t(b) - t(a)) / DAY);
const live = (a) => (a || []).filter(r => r && r.is_active !== false);

/* مدى خطة ونقاطها من بياناتها المطبّعة */
export function planSpan(data, today) {
  const tasks = (data?.tasks || []).filter(Boolean);
  const st = tasks.map(x => x.start).filter(Boolean).sort();
  const fn = tasks.map(x => x.finish).filter(Boolean).sort();
  if (!st.length || !fn.length) return null;
  const leaves = tasks.filter((x, i) => !isSummaryTask(tasks, i));   /* v6.58 (D-12) */
  const work = leaves.filter(x => !x.milestone);
  let n = 0, d = 0, pn = 0;
  for (const x of work) {
    const w = Math.max(1, Number(x.duration) || (x.start && x.finish ? days(x.start, x.finish) + 1 : 1));
    const exp = !x.start || !x.finish || today < x.start ? 0 : today >= x.finish ? 100 : (days(x.start, today) + 1) / Math.max(1, days(x.start, x.finish) + 1) * 100;
    n += Math.max(0, Math.min(100, Number(x.percent) || 0)) * w; pn += exp * w; d += w;
  }
  return {
    start: st[0], finish: fn[fn.length - 1],
    actual: d ? Math.round(n / d) : 0, planned: d ? Math.round(pn / d) : 0,
    milestones: leaves.filter(x => x.milestone && (x.finish || x.start))
      .map(x => ({ name: x.name || '—', date: x.finish || x.start, done: (Number(x.percent) || 0) >= 100 }))
  };
}

/* v6.40: مدى الجدول اليدوي من مراحل العمل (project_phases) — للعرض فقط، لا صحة ولا تأخير */
export function phaseSpan(phases) {
  const ph = (phases || []).filter(x => x && x.start_date && x.end_date && !x.is_milestone);   /* S2: المعلم ◆ لا مدى ولا إنجاز */
  const milestones = (phases || []).filter(x => x?.is_milestone && x.start_date)
    .map(x => ({ name: x.name_ar || '—', date: x.start_date, done: x.status === 'completed' }));
  if (!ph.length) return milestones.length ? { start: milestones.map(m => m.date).sort()[0], finish: milestones.map(m => m.date).sort().pop(), actual: 0, milestones } : null;
  let n = 0, d = 0;
  for (const x of ph) { const w = Math.max(1, days(x.start_date, x.end_date) + 1); n += (x.status === 'completed' ? 100 : Math.max(0, Math.min(100, Number(x.progress) || 0))) * w;   /* v6.74: كـ phasesPct */ d += w; }
  return { start: ph.map(x => x.start_date).sort()[0], finish: ph.map(x => x.end_date).sort().pop(), actual: Math.round(n / d), ...(milestones.length ? { milestones } : {}) };
}

/* الصحة من الفرق بين الفعلي والمخطط، مع ما أعلنه المخطِّط (given) — v6.56: عبر الحكم الموحّد
   itemHealth (health-model.js)، فالمعلَن إشارة تُضمّ إلى الفجوة لا بديل عنها (القرار «ج»). */
export function healthOf(span, given = null, extra = {}) {
  if (!span) return given || null;
  if (span.actual >= 100) return 'done';
  return itemHealth({ planned: span.planned, actual: span.actual, hasPlan: true, given, ...extra });
}

/* G-10 (S0): المدى يشمل صف الجاهزية للعرض، والإنجاز والصحة من الأعمال وحدها */
const span = (kids) => { const any = kids.filter(k => k.start); return any.length ? { start: any.map(k => k.start).sort()[0], finish: any.map(k => k.finish).sort().pop() } : {}; };

function rollup(kids) {
  const withSpan = kids.filter(k => k.start && k.actual !== null && k.actual !== undefined);
  const any = kids.filter(k => k.start);
  if (!withSpan.length && any.length) return { start: any.map(k => k.start).sort()[0], finish: any.map(k => k.finish).sort().pop(), actual: null, planned: null, health: null };
  if (!withSpan.length) return { start: null, finish: null, actual: null, planned: null, health: null };
  /* v6.58 (D-05): الفعلي والمخطط بمقامين منفصلين، وما لا مخطط له (planned == null) لا يُعدّ مخططاً بقيمة فعليه */
  let n = 0, d = 0, pn = 0, pd = 0;
  for (const k of withSpan) {
    const w = Math.max(1, days(k.wStart || k.start, k.wFinish || k.finish) + 1);   /* G-10: وزن المنتج بمدى أعماله لا جاهزيته */
    n += k.actual * w; d += w;
    if (k.planned !== null && k.planned !== undefined) { pn += k.planned * w; pd += w; }
  }
  const order = { late: 3, at_risk: 2, on_track: 1, done: 0 };
  const worst = withSpan.map(k => k.health).filter(Boolean).sort((a, b) => (order[b] ?? 0) - (order[a] ?? 0))[0] || null;
  return {
    start: any.map(k => k.start).sort()[0],
    finish: any.map(k => k.finish).sort().pop(),
    actual: Math.round(n / d), planned: pd ? Math.round(pn / pd) : null, health: worst
  };
}

/* لا نسحب خط العمل من مجلس آخر لإظهار مشروع مخصّص هنا. نجمعه في صف عرض
   تحت محفظته الفعلية، ومع منتجه فقط إذا كان المنتج ظاهراً في الموطن نفسه. */
function roadmapGroups(state, full, selected, hideEmpty, life) {
  const rows = tb => live(state[tb]).filter(r => life.isLive(tb, r));
  const inScope = id => !selected.size || selected.has(String(id));
  const lines = new Map();
  const direct = new Map();
  for (const c of rows('concepts')) {
    const pf = String(c.portfolio_id ?? '');
    if (inScope(pf)) lines.set(String(c.id), { c, pf, products: [], works: [] });
  }
  const groupOf = home => {
    const pf = home.portfolioId || '';
    const line = lines.get(home.conceptId);
    if (line && line.pf === pf) return line;
    if (!direct.has(pf)) direct.set(pf, { c: null, pf, products: [], works: [] });
    return direct.get(pf);
  };
  const parents = new Map();
  for (const product of rows('products')) {
    const home = resolveHome(product, full);
    if (!inScope(home.portfolioId)) continue;
    const entry = { product, home, works: [] };
    groupOf(home).products.push(entry);
    parents.set(String(product.id), entry);
  }
  for (const [tb, k] of [['projects', 'project'], ['initiatives', 'initiative']]) {
    for (const r of rows(tb)) {
      const home = resolveHome(r, full);
      if (!inScope(home.portfolioId)) continue;
      const parent = parents.get(home.directProductId);
      const same = parent && parent.home.portfolioId === home.portfolioId && parent.home.councilId === home.councilId;
      (same ? parent : groupOf(home)).works.push({ r, k });
    }
  }
  return [...lines.values()].filter(g => !hideEmpty || g.products.length || g.works.length)
    .sort((a, b) => (a.c.sort_order ?? 0) - (b.c.sort_order ?? 0) || String(a.c.name).localeCompare(String(b.c.name), 'ar'))
    .concat([...direct.values()]);
}

/**
 * buildRoadmap(state, { planOf(item)→{overall_pct, health}|null, planDataOf(item)→data|null, portfolioId, today })
 * ← { tree: [concept…], start, finish, counts }
 * concept: { key, level:'concept', id, name, href, ...span, children:[product…] }
 * product: { key, level:'product', ..., children:[work…] }
 * work:    { key, level:'initiative'|'project', ..., hasPlan, milestones }
 */
export function buildRoadmap(state, { planOf = () => null, planDataOf = () => null, brandOf = () => null, portfolioId = '',
  portfolioIds = portfolioId ? [portfolioId] : [], homeData = state, hideEmpty = false, today = riyadhToday(), groupByPortfolio = false, healthOf = null } = {}) {
  const selected = new Set(portfolioIds.map(String));
  const L = lifeOf(homeData);
  const groups = roadmapGroups(state, homeData, selected, hideEmpty, L);
  const counts = { works: 0, planned: 0, late: 0, at_risk: 0, on_track: 0, done: 0, paused: 0, noPlan: 0, manual: 0, products: 0, concepts: 0, brands: 0, brandPlans: 0, readiness: 0 };
  const phasesOf = new Map();
  /* L1: «على المسار» مع خطر أحمر مفتوح بلا معالجة ← «معرّض للخطر» (كما في healthOfItem) */
  const escalate = (h, id) => h === 'on_track' && riskSignals((homeData.risks || []).filter(k => String(k.item_id) === String(id))).unmitigatedRed ? 'at_risk' : h;
  for (const ph of state.project_phases || []) { if (ph.deleted_at) continue; const k = String(ph.item_id); if (!phasesOf.has(k)) phasesOf.set(k, []); phasesOf.get(k).push(ph); }

  const workRow = ({ r, k }) => {
    const sum = planOf(r);
    const span = r.planner_project_id ? planSpan(planDataOf(r), today) : null;
    const pct = sum?.overall_pct;
    const actual = pct !== null && pct !== undefined && pct !== '' && Number.isFinite(Number(pct)) ? Math.round(Number(pct)) : span?.actual ?? null;
    /* بلا خطة مربوطة: الجدول اليدوي إن وُجد، شريطاً محايداً بلا حكم */
    const manual = !r.planner_project_id ? phaseSpan(phasesOf.get(String(r.id))) : null;
    const row = {
      key: 'w:' + r.id, level: k, id: String(r.id), name: r.name, href: `#item?id=${encodeURIComponent(r.id)}`,
      hasPlan: !!r.planner_project_id, manual: !!manual,
      start: span?.start || manual?.start || null, finish: span?.finish || manual?.finish || null,
      actual: span ? actual : manual ? manual.actual : null, planned: span?.planned ?? null,
      health: null, verdict: null, done: isDone(r), cancelled: isCancelled(r) && !r.closed_at,
      milestones: span?.milestones || manual?.milestones || [], children: []
    };
    /* v6.56: الحكم الموحّد (نفس healthOfItem في الفلتر والمصفوفة): فجوة الخطة + الحرجة المتأخرة + المراحل.
       verdict لكل عمل؛ health (لون الشريط والتجميع) للعمل المخطَّط فقط، واليدوي يبقى محايداً */
    /* P3: المبادرة بخطة عامة مفتوحة لا يحكمها المخطِّط (judgeOf) */
    const own = phasesOf.get(String(r.id)) || [], general = hasGeneralPlan(k + 's', own);
    const hIn = healthInputs({ hasPlan: !!r.planner_project_id && !general, data: planDataOf(r), summary: sum, phases: own, today });
    row.paused = L.isPaused(k === 'project' ? 'projects' : 'initiatives', r);
    /* L1: الحكم الموحّد الممرَّر (verdictOf، بتصعيد الخطر الأحمر)؛ وبلا متجر: القاعدة نفسها من البيانات */
    row.verdict = row.paused ? 'paused' : healthOf ? healthOf(r) : escalate(itemHealth(hIn), r.id);
    if (span) row.health = actual >= 100 && !general ? 'done' : row.verdict;
    counts.works++;
    if (span) counts.planned++; else counts.noPlan++;
    if (manual) counts.manual++;
    if (row.health) counts[row.health]++;
    return row;
  };

  const tree = groups.map(({ c, pf, products, works }) => {
    const prods = products.sort((a, b) => String(a.product.name).localeCompare(String(b.product.name), 'ar'))
      .map(({ product: p, works: children }) => {
        const kids = children.map(workRow)
          .sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999') || a.name.localeCompare(b.name, 'ar'));
        counts.products++;
        /* v6.41: المنتج البراند يحمل شارته، وخطة البراند المستقلة صف أول تحته (للعرض: لا تدخل مدى المنتج ولا حساب الصحة) */
        const b = brandOf(p);
        const brandRow = b?.planner_project_id ? brandPlanRow(b, planOf(b), planDataOf(b), today) : null;
        if (b) counts.brands++;
        if (brandRow) counts.brandPlans++;
        const ready = p.planner_project_id ? readinessRow(p, planOf(p), planDataOf(p), today) : null;
        if (ready) counts.readiness++;
        const own = ready ? [ready, ...kids] : kids;   /* G-10 (S0): الجاهزية صف للعرض، لا تدخل تجميع المنتج */
        return { key: 'p:' + p.id, level: 'product', id: String(p.id), name: productTail(c?.name, p.name),
          href: `#item?id=${encodeURIComponent(p.id)}`, brand: b ? { id: String(b.id), name: b.name, color: b.color || '' } : null,
          hasReadiness: !!ready, ...(() => { const r = rollup(kids); return { ...r, wStart: r.start, wFinish: r.finish }; })(), ...span(own), children: brandRow ? [brandRow, ...own] : own };
      });
    const loose = works.map(workRow);
    if (!c) {
      const children = [...prods, ...loose];
      return { key: 'direct:' + pf, level: 'loose', id: '', name: 'أعمال مباشرة', href: '',
        portfolioId: pf, ...rollup(children), children };
    }
    const children = [...prods, ...(loose.length ? [{ key: 'x:' + c.id, level: 'loose', id: '', name: 'بلا منتج', href: '',
      ...rollup(loose), children: loose }] : [])];
    counts.concepts++;
    return { key: 'c:' + c.id, level: 'concept', id: String(c.id), name: c.name, href: `#concept?id=${encodeURIComponent(c.id)}`,
      portfolioId: pf, ...rollup(children), children };
  });

  const all = tree.flatMap(function walk(n) { return [n, ...n.children.flatMap(walk)]; }).filter(n => n.start);
  const start = all.length ? all.map(n => n.start).sort()[0] : null;
  const finish = all.length ? all.map(n => n.finish).sort().pop() : null;
  return { tree: groupByPortfolio && selected.size !== 1 ? byPortfolio(tree, state.portfolios) : tree, start, finish, counts };
}

/* v6.41: صف خطة البراند: مداه وإنجازه ومعالمه من خطته، بلا حكم بالتأخير (الصحة للمبادرات والمشاريع فقط) */
function brandPlanRow(b, sum, data, today) {
  const span = planSpan(data, today);
  const pct = sum?.overall_pct;
  const actual = pct !== null && pct !== undefined && pct !== '' && Number.isFinite(Number(pct)) ? Math.round(Number(pct)) : span?.actual ?? null;
  return { key: 'b:' + b.id, level: 'brand', id: String(b.id), name: 'خطة البراند', href: `#brands?b=${encodeURIComponent(b.id)}`,
    color: b.color || '', hasPlan: true, start: span?.start || null, finish: span?.finish || null,
    actual: span ? actual : null, planned: null, health: null, milestones: span?.milestones || [], children: [] };
}

/* v6.51: صف خطة جاهزية المنتج: من خطته المربوطة، للعرض بلا حكم بالتأخير */
function readinessRow(p, sum, data, today) {
  const span = planSpan(data, today);
  const pct = sum?.overall_pct;
  const actual = pct !== null && pct !== undefined && pct !== '' && Number.isFinite(Number(pct)) ? Math.round(Number(pct)) : span?.actual ?? null;
  return { key: 'r:' + p.id, level: 'readiness', id: String(p.id), name: 'جاهزية المنتج', href: `#item?id=${encodeURIComponent(p.id)}&tab=plan`,
    hasPlan: true, start: span?.start || null, finish: span?.finish || null,
    actual: span ? actual : actual ?? null, planned: null, health: null, milestones: span?.milestones || [], children: [] };
}

/* v6.41: البراندات فقط — المنتجات المختارة براندات وما تحتها، وآباؤها */
export function brandsOnly(tree) {
  const walk = (n) => {
    if (n.level === 'product') return n.brand ? n : null;
    if (!n.children?.length) return null;
    const kids = n.children.map(walk).filter(Boolean);
    return kids.length ? { ...n, children: kids } : null;
  };
  return tree.map(walk).filter(Boolean);
}

/* v6.40: المحفظة صفاً أعلى المفاهيم، بترتيبها، و«غير مصنف» آخراً */
function byPortfolio(tree, portfolios) {
  const pfs = live(portfolios).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const known = new Set(pfs.map(p => String(p.id)));
  const groups = [...pfs.map(p => ({ id: String(p.id), name: p.name_ar || p.name || '—', color: p.color || '', key: p.key || '' })),
    { id: '', name: 'غير مصنف', color: '', key: 'uncat' }];
  return groups.map(g => {
    const kids = tree.filter(c => g.id ? c.portfolioId === g.id : !known.has(c.portfolioId));
    return { key: 'f:' + (g.id || 'uncat'), level: 'portfolio', id: g.id, name: g.name, color: g.color, pfKey: g.key,
      href: g.id ? `#portfolio?pf=${encodeURIComponent(g.id)}` : '', ...rollup(kids), children: kids };
  }).filter(g => g.children.length);
}

/* v6.40: تصفية بالصحة والبحث. health: late|at_risk|on_track|done|noplan|paused (healthKey).
   العمل يُطابق بصحته أو اسمه؛ الآباء يبقون إن طابق أحد أبنائهم، والأب يطابق باسمه فيبقى بكل ما تحته. */
/* P1a: خانة العمل في «الخطة الشاملة»: منجز، وإلا الحكم الواحد (verdict) للمخطَّط واليدوي معاً */
export const healthKey = (n) => (n.done || n.health === 'done' ? 'done' : n.verdict || 'noplan');
export function healthCounts(tree = []) {
  const out = { late: 0, at_risk: 0, on_track: 0, done: 0, noplan: 0, paused: 0 };
  const walk = (n) => { if (n.level === 'initiative' || n.level === 'project') out[healthKey(n)]++; n.children.forEach(walk); };
  tree.forEach(walk);
  return out;
}
export function filterTree(tree, { health = '', q = '' } = {}) {
  if (!health && !q) return tree;
  const nq = norm(q.trim());
  const isWork = (n) => n.level === 'initiative' || n.level === 'project';
  const okHealth = (n) => !health || healthKey(n) === health;
  const okName = (n) => !nq || norm(n.name).includes(nq);
  const walk = (n, parentHit) => {
    if (isWork(n)) return okHealth(n) && (parentHit || okName(n)) ? n : null;
    const hit = parentHit || (!!nq && okName(n));
    const kids = n.children.map(c => walk(c, hit)).filter(Boolean);
    if (kids.length || (hit && !health)) return { ...n, children: kids };
    return null;
  };
  return tree.map(n => walk(n, false)).filter(Boolean);
}

/* الصفوف الظاهرة بحسب الطيّ: [{ node, depth }] */
export function visibleRows(tree, collapsed = new Set()) {
  const out = [];
  const walk = (n, depth) => { out.push({ node: n, depth }); if (!collapsed.has(n.key)) n.children.forEach(c => walk(c, depth + 1)); };
  tree.forEach(n => walk(n, 0));
  return out;
}

/* محور الزمن: من أول الشهر قبل البداية إلى آخر الشهر بعد النهاية (مع اليوم دائماً)، وعلامات شهر أو ربع */
export function timeline(start, finish, today, zoom = 'month') {
  const lo = [start, today].filter(Boolean).sort()[0];
  const hi = [finish, today].filter(Boolean).sort().pop();
  if (!lo || !hi) return null;
  const a = new Date(t(lo)); a.setUTCDate(1);
  const b = new Date(t(hi)); b.setUTCMonth(b.getUTCMonth() + 1, 1);
  if (zoom === 'quarter') { a.setUTCMonth(Math.floor(a.getUTCMonth() / 3) * 3); b.setUTCMonth(Math.ceil(b.getUTCMonth() / 3) * 3); }
  const from = iso(a.getTime()), to = iso(b.getTime());
  const span = Math.max(1, days(from, to));
  const ticks = [];
  const c = new Date(a);
  const step = zoom === 'quarter' ? 3 : 1;
  while (c.getTime() < b.getTime()) {
    const d = iso(c.getTime());
    ticks.push({ date: d, pos: days(from, d) / span, month: c.getUTCMonth(), year: c.getUTCFullYear() });
    c.setUTCMonth(c.getUTCMonth() + step);
  }
  return { from, to, span, ticks, pos: (d) => Math.max(0, Math.min(1, days(from, d) / span)) };
}
