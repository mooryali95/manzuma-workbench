/**
 * health-model.js  (v6.56)
 * حكم صحة واحد لكل عنصر (مبادرة أو مشروع)، تستعمله الخطة الشاملة والمصفوفة والفلتر،
 * فيأخذ العنصر الحكم نفسه في كل مكان. القرار «ج»: يجمع إشارتين معاً:
 *   (١) فجوة الخطة: المخطط حتى اليوم ناقص الفعلي (نقاط مئوية).
 *   (٢) عدد المهام الحرجة المتأخرة في الخطة.
 *
 * القاعدة (cfg = APP.health):
 *   noplan   لا خطة مربوطة ولا مراحل يدوية.
 *   late     الفجوة ≥ lateGap (١٥) أو الحرجة المتأخرة ≥ lateCritical (١) أو مرحلة يدوية متأخرة
 *            أو أن المخطِّط نفسه أعلن «متأخر».
 *   at_risk  الفجوة ≥ riskGap (٥) أو مهام متأخرة غير حرجة أو أن المخطِّط أعلن «معرّض».
 *   on_track ما سوى ذلك.
 * دوال نقية بلا DOM.
 */

import { APP } from '../config.js';
import { riyadhToday } from './dates.js';
import { isSummaryTask } from './plan-normalize.js';   /* v6.58 (D-12) */
import { riskSignals, spendPct, spendAhead, AMOUNTS_ENABLED } from './finance-model.js';   /* v6.70 */
import { progressOf, rollupProgress, storeCtx, kindOf } from './progress-model.js';

export const HEALTH_DEFAULTS = { lateGap: 15, riskGap: 5, lateCritical: 1 };
export const HEALTH_LABEL = { late: 'متأخر', at_risk: 'معرّض للخطر', on_track: 'على المسار', noplan: 'بلا خطة', paused: 'موقوف' };

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function itemHealth({ planned = null, actual = null, criticalLate = 0, lateTasks = 0, hasPlan = false, phasesLate = false, hasPhases = false, given = null } = {}, cfg = APP.health) {
  const c = { ...HEALTH_DEFAULTS, ...(cfg || {}) };
  if (!hasPlan && !hasPhases && !phasesLate) return 'noplan';
  const p = num(planned), a = num(actual);
  const gap = p !== null && a !== null ? p - a : 0;
  const crit = Number(criticalLate) || 0;
  const nonCrit = Math.max(0, (Number(lateTasks) || 0) - crit);
  if (gap >= c.lateGap || crit >= c.lateCritical || phasesLate || given === 'late') return 'late';
  if (gap >= c.riskGap || nonCrit > 0 || given === 'at_risk') return 'at_risk';
  return 'on_track';
}

/* إشارات المهام من بيانات الخطة المطبّعة: المتأخرة والحرجة المتأخرة (الأوراق غير المكتملة فقط).
   الحرجة تُعدّ كما في planSignals (orbit-model) بما فيها المعالم، فيتفق مسار المتجر ومسار البيانات */
export function planTaskSignals(data, today) {
  const tasks = (data?.tasks || []).filter(Boolean);
  let lateTasks = 0, criticalLate = 0;
  tasks.forEach((t, i) => {
    if (isSummaryTask(tasks, i) ||   /* v6.58 (D-12): علامة الملخص من plan-normalize */
        (Number(t.percent) || 0) >= 100 || !(t.finish && t.finish < today)) return;
    if (t.critical) criticalLate++;
    if (!t.milestone) lateTasks++;
  });
  return { lateTasks, criticalLate };
}

/* المخطط حتى اليوم والفعلي من الأوراق، موزوناً بالمدة (مثل planSpan في roadmap-model) */
export function planProgress(data, today) {
  const tasks = (data?.tasks || []).filter(Boolean);
  const day = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  let n = 0, pn = 0, d = 0;
  tasks.forEach((x, i) => {
    if (isSummaryTask(tasks, i)) return;
    if (x.milestone) return;
    const w = Math.max(1, Number(x.duration) || (x.start && x.finish ? day(x.start, x.finish) + 1 : 1));
    const exp = !x.start || !x.finish || today < x.start ? 0 : today >= x.finish ? 100 : (day(x.start, today) + 1) / Math.max(1, day(x.start, x.finish) + 1) * 100;
    n += Math.max(0, Math.min(100, Number(x.percent) || 0)) * w; pn += exp * w; d += w;
  });
  return d ? { actual: Math.round(n / d), planned: Math.round(pn / d) } : null;
}

/* مراحل يدوية متأخرة: غير مكتملة وانتهى موعدها */
export const phasesLateOf = (phases, today) => (phases || []).some(p => p && p.status !== 'completed' && p.end_date && p.end_date < today);

/* مدخلات الحكم من بيانات خطة عنصر (مشترك بين المسارات الثلاثة) */
export function healthInputs({ hasPlan, data = null, summary = null, signals = null, phases = [], today }) {
  const prog = hasPlan ? planProgress(data, today) : null;
  const ts = hasPlan && data ? planTaskSignals(data, today) : { lateTasks: 0, criticalLate: 0 };
  const pct = num(summary?.overall_pct);
  return {
    hasPlan: !!hasPlan, hasPhases: !!(phases || []).length,
    planned: prog?.planned ?? null, actual: pct !== null ? Math.round(pct) : prog?.actual ?? null,
    criticalLate: Math.max(ts.criticalLate, Number(signals?.criticalLate) || 0), lateTasks: ts.lateTasks,
    phasesLate: phasesLateOf(phases, today), given: hasPlan ? summary?.health || null : null
  };
}

/* v6.70: تحذيرات تُضاف إلى الحكم: خطر أحمر مفتوح بلا معالجة، وصرف يسبق الإنجاز */
export const WARNINGS = {
  risk_unmitigated: 'خطر أحمر مفتوح بلا معالجة',
  spend_ahead: 'صرف يسبق الإنجاز'
};
export function healthWarnings(store, raw, today = riyadhToday()) {
  if (!raw) return [];
  /* المؤرشف والموقوف خارج التحذيرات كما في healthOfItem */
  const life = store?.life;
  if (life?.isPaused?.('products', raw) || (life?.isLive && !life.isLive('products', raw))) return [];
  const out = [];
  const risks = store?.risksOf?.(raw.id) || [];
  if (riskSignals(risks).unmitigatedRed) out.push({ key: 'risk_unmitigated', text: WARNINGS.risk_unmitigated });
  /* v6.71: نسبة الصرف مشتقة من المبالغ ومصدرها «رؤية»؛ لا تحذير صرف حتى الربط */
  const fin = AMOUNTS_ENABLED ? store?.getFinance?.(raw.id) : null;
  const pct = spendPct(fin);
  if (pct !== null) {
    const ctx = storeCtx(store, today);
    const prog = kindOf(raw) === 'product'
      ? rollupProgress(store?.childrenOf?.(raw.id) || [], ctx).pct
      : (p => (p.covered ? p.pct : null))(progressOf(raw, ctx));
    if (prog != null && spendAhead(pct, prog)) out.push({ key: 'spend_ahead', text: WARNINGS.spend_ahead });
  }
  return out;
}

/* محوّل المتجر: يجمع المدخلات من store.planOf / planDataOf / planSignals / المراحل */
export function healthOfItem(store, raw, today = riyadhToday(), cfg = APP.health) {
  /* v6.64: الموقوف (بنفسه أو تبعاً لأبيه) خارج مؤشرات التأخر والخطر والإنذار */
  if (raw && store?.life?.isPaused?.('products', raw)) return 'paused';
  const pid = raw?.planner_project_id ? String(raw.planner_project_id) : '';
  const phases = store?.idx?.phases?.get(String(raw.id)) || (store?.full?.project_phases || []).filter(p => String(p.item_id) === String(raw.id));
  const base = itemHealth(healthInputs({
    hasPlan: !!pid, today, phases,
    data: pid ? store?.planDataOf?.(raw) || null : null,
    summary: pid ? store?.planOf?.(raw) || null : null,
    signals: pid ? store?.planSignals?.get(pid) || null : null
  }), cfg);
  /* v6.70: خطر أحمر مفتوح بلا معالجة يرفع «على المسار» إلى «معرّض للخطر» */
  if (base === 'on_track' && riskSignals(store?.risksOf?.(raw.id) || []).unmitigatedRed) return 'at_risk';
  return base;
}
