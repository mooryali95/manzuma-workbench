/**
 * progress-model.js (v6.58، RC-01 «رقم إنجاز واحد»)
 * دالة إنجاز واحدة تستعملها المجالس والمحافظ والشجرة والمصفوفة، فيرى المجلس الرقم نفسه في كل شاشة.
 *
 *  progressOf(item, ctx) ← { pct, covered, source, readiness }
 *    • source 'plan'   : الخطة المربوطة — نسبة المخطِّط المعلنة، وإلا الفعلي من أوراقها موزوناً بالمدة.
 *    • source 'phases' : المراحل اليدوية موزونة بمدتها (end − start + 1)، وبأوزان متساوية إن غابت التواريخ.
 *    • source 'none'   : لا خطة ولا مراحل ← covered: false، ويُستبعد من مقام التجميع.
 *    • المرحلة المكتملة (status 'completed') تُعدّ 100، وكذلك العنصر المكتمل المغطّى.
 *  rollupProgress(items, ctx) ← { pct, coverage: { withPlan, total } }
 *    متوسط ما له خطة أو مراحل من أعمال التنفيذ (مبادرات ومشاريع) فقط؛ ما بلا خطة يُعدّ في total لا في المقام.
 *    G-10: خطة المنتج خطة «جاهزية» لا تنفيذ، فلا تدخل تجميع الإنجاز (readiness: true في progressOf).
 *  ctx: { planOf(item), planDataOf(item), phasesOf(item), today }
 * دوال نقية بلا DOM.
 */

import { dayDiff, riyadhToday } from './dates.js';
import { planProgress } from './health-model.js';

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const clamp = (v) => Math.max(0, Math.min(100, Number(v) || 0));
const live = (a) => (a || []).filter(r => r && r.is_active !== false);

/* نوع العنصر: من _tb أو table أو entity_type */
export function kindOf(item) {
  const tb = item?._tb || item?.table || item?._table || '';
  if (tb) return tb === 'projects' ? 'project' : tb === 'initiatives' ? 'initiative' : tb === 'products' ? 'product' : tb === 'concepts' ? 'concept' : tb;
  const e = item?.entity_type || item?._kind || item?.kind || '';
  return { 'مشروع': 'project', 'مبادرة': 'initiative', 'منتج': 'product', 'مفهوم': 'concept' }[e] || e || 'project';
}
export const isExecution = (item) => ['project', 'initiative'].includes(kindOf(item));

/* إنجاز المراحل اليدوية موزوناً بالمدة؛ متساوية الأوزان إن لم تكن لأي منها تواريخ */
export function phasesPct(phases) {
  const ph = live(phases).filter(p => !p.is_milestone);   /* S2: المعلم نقطة لا مدة، فلا يدخل الإنجاز (كـ phaseSpan) */
  if (!ph.length) return null;
  /* v6.58: تواريخ معكوسة (النهاية قبل البداية) = بلا تواريخ، فتتساوى الأوزان */
  const dated = ph.every(p => p.start_date && p.end_date && dayDiff(p.start_date, p.end_date) >= 0);
  let n = 0, d = 0;
  for (const p of ph) {
    const w = dated ? Math.max(1, dayDiff(p.start_date, p.end_date) + 1) : 1;
    const v = p.status === 'completed' ? 100 : clamp(p.progress);
    n += v * w; d += w;
  }
  return Math.round(n / d);
}

export function progressOf(item, ctx = {}) {
  const { planOf = () => null, planDataOf = () => null, phasesOf = () => [], today = riyadhToday() } = ctx;
  const readiness = kindOf(item) === 'product';
  const done = item?.status === 'completed';
  if (item?.planner_project_id) {
    let pct = num(planOf(item)?.overall_pct);
    if (pct === null) { const data = planDataOf(item); if (data) pct = planProgress(data, today)?.actual ?? null; }
    if (pct !== null) return { pct: done ? 100 : Math.round(clamp(pct)), covered: true, source: 'plan', readiness };
  }
  const ph = phasesPct(phasesOf(item));
  if (ph !== null) return { pct: done ? 100 : ph, covered: true, source: 'phases', readiness };
  /* v6.58 (PMO-2): العمل المغلق مكتمل ومغطّى وإن لم تكن له خطة */
  if (done) return { pct: 100, covered: true, source: 'status', readiness };
  return { pct: 0, covered: false, source: 'none', readiness };
}

export function rollupProgress(items, ctx = {}) {
  const exec = (items || []).filter(i => i && i.is_active !== false && isExecution(i));
  const got = exec.map(i => progressOf(i, ctx)).filter(p => p.covered);
  return {
    pct: got.length ? Math.round(got.reduce((a, p) => a + p.pct, 0) / got.length) : null,
    coverage: { withPlan: got.length, total: exec.length }
  };
}

/* «بخطة X من Y» بجانب النسبة */
export const coverageText = (c) => `بخطة ${c?.withPlan ?? 0} من ${c?.total ?? 0}`;
export const pctText = (r) => (r?.pct == null ? '—' : r.pct + '%');

/* سياق من المتجر: الخطة وبياناتها، والمراحل اليدوية فقط (مراحل الخطة المستوردة تكرار لها) */
export function storeCtx(store, today = riyadhToday()) {
  /* v6.58: فهرسة المراحل مرة واحدة حين لا يوفّر المتجر manualPhasesOf */
  let idx = null;
  const indexed = (id) => {
    if (!idx) {
      idx = new Map();
      for (const p of store?.full?.project_phases || store?.project_phases || []) {
        const k = String(p.item_id); (idx.get(k) || idx.set(k, []).get(k)).push(p);
      }
    }
    return idx.get(String(id)) || [];
  };
  return {
    today,
    planOf: (i) => store?.planOf?.(i) || null,
    planDataOf: (i) => store?.planDataOf?.(i) || null,
    phasesOf: (i) => store?.manualPhasesOf ? store.manualPhasesOf(i.id)
      : indexed(i.id)
  };
}

/* عناصر المحفظة الفعلية كما تعدّها الشجرة الكبرى: ما تحت مفاهيمها ولم يُسند لغيرها، والوارد إليها بالتجاوز.
   conceptIds اختياري (محفظة «غير مصنف»). يعيد العناصر الخام لتمريرها إلى rollupProgress. */
export function portfolioWorks(store, pfId, concepts = null) {
  const cs = concepts || store?.conceptsInPortfolio?.(pfId) || [];
  const out = [];
  for (const c of cs) for (const raw of store?.childrenOf?.(c.id) || []) {
    const eff = store.effectivePortfolioId?.(raw);
    if (eff && pfId != null && String(eff) !== String(pfId)) continue;
    out.push(raw);
  }
  if (pfId != null) out.push(...(store?.incomingItemsOfPortfolio?.(pfId) || []));
  return out;
}
