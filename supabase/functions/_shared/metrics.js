/**
 * metrics.js (v6.75 · DM-01 / DM-02) — تعريف واحد للصحة والتأخر.
 * كان للتأخر ثلاثة تعريفات: health-model (الخطة الشاملة والمصفوفة)، وplanBand في المدار والموجز،
 * ومراحل متأخرة تُعدّ في صفحة المجالس. فقد يعرض المدار والموجز والمجالس أرقاماً متعارضة للنطاق نفسه.
 * الآن كلها تستدعي هذه الوحدة؛ والاختبار tests/metrics-parity.test.mjs يثبت تطابق المخرجات.
 *
 * القاعدة (لعمل واحد):
 *   paused    موقوف بنفسه أو تبعاً لأبيه: خارج عدّادات التأخر.
 *   noplan    لا خطة مربوطة ولا مرحلة يدوية متأخرة: لا حكم بالتأخير.
 *   late      مهمة حرجة متأخرة، أو أعلن المخطِّط «متأخر»، أو مرحلة يدوية متأخرة.
 *   at_risk   أعلن المخطِّط «معرّض»، أو (R1) معلم مفتوح يحلّ موعده خلال riskDays (٧) أيام.
 *   on_track  ما سوى ذلك.
 * P3 «من يحكم»: المنتج والمبادرة من خطتهما العامة (مراحلهما) ما دامت فيها مرحلة أو معلم مفتوح بموعد وغير مقترح
 *   (hasGeneralPlan)، وعندها لا يدخل المخطِّط الحكم؛ وإلا فمن المخطِّط. والمشروع من المخطِّط دائماً.
 * وحدة نقية بلا استيراد، منسوخة حرفياً إلى supabase/functions/_shared/metrics.js (الموجز في الخادم).
 */

export const DELAY = Object.freeze({ late: 'late', at_risk: 'at_risk', on_track: 'on_track', noplan: 'noplan', paused: 'paused' });

/* حكم صحة العنصر في الخطة الشاملة والمصفوفة والفلتر (كان في health-model):
   يضيف إلى delayBand فجوة المخطط والفعلي (نقاط مئوية) والمهام المتأخرة غير الحرجة. */
export const HEALTH_DEFAULTS = Object.freeze({ lateGap: 15, riskGap: 5, lateCritical: 1, riskDays: 7 });
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
export function itemHealth({ planned = null, actual = null, criticalLate = 0, lateTasks = 0, hasPlan = false, phasesLate = false, hasPhases = false, given = null, phasesSoon = false } = {}, cfg = null) {
  const c = { ...HEALTH_DEFAULTS, ...(cfg || {}) };
  if (!hasPlan && !hasPhases && !phasesLate) return DELAY.noplan;
  const p = num(planned), a = num(actual);
  const gap = p !== null && a !== null ? p - a : 0;
  const crit = Number(criticalLate) || 0;
  const nonCrit = Math.max(0, (Number(lateTasks) || 0) - crit);
  if (gap >= c.lateGap || crit >= c.lateCritical || phasesLate || given === 'late') return DELAY.late;
  if (gap >= c.riskGap || nonCrit > 0 || given === 'at_risk' || phasesSoon) return DELAY.at_risk;
  return DELAY.on_track;
}

/* L1: تعريف واحد للمنجز (المكتمل والملغى والمغلق)؛ scope-model يعيد تصديره لبقية الواجهة */
export const DONE = new Set(['completed', 'done', 'cancelled', 'canceled', 'closed']);
export const isDone = (status) => DONE.has(String(status ?? '').toLowerCase());

/* L1: مرحلة (أو معلم) متأخرة: غير محذوفة ولا منجزة، وانتهى موعدها end_date قبل اليوم (YYYY-MM-DD).
   v6_118: وبوابة وصل بلاغ إغلاقها (reported_on: يوم الوصول) في موعدها ليست متأخرة وهي تنتظر المكتب؛ وما وصل بعده يبقى متأخراً حتى يُؤكد */
export const latePhase = (p, today) =>
  !!(p && !p.deleted_at && !isDone(p.status) && p.end_date && String(p.end_date).slice(0, 10) < today
    && !(p.reported_on && String(p.reported_on).slice(0, 10) <= String(p.end_date).slice(0, 10)));
/* مراحل يدوية متأخرة: غير منجزة وانتهى موعدها */
export const latePhases = (phases, today) => (phases || []).filter(p => latePhase(p, today));
/* L1: مهمة خطة المخطِّط متأخرة: لم تكتمل (percent < 100) وانتهى موعدها finish */
export const lateTask = (t, today) => !!(t && t.finish && t.finish < today && Math.max(0, Math.min(100, Number(t.percent) || 0)) < 100);
/* L1: المهام العارضة المفتوحة التي فات موعدها due_date */
export const overdueTasks = (tasks, today) =>
  (tasks || []).filter(t => t && !t.deleted_at && !t.done && t.due_date && String(t.due_date).slice(0, 10) < today);
export const phasesLateOf = (phases, today) => latePhases(phases, today).length > 0;
/* R1: معلم مفتوح (غير منجز) يحلّ موعده من اليوم حتى today + days: إشارة «معرّض للخطر» للعمل بمراحل يدوية.
   end (YYYY-MM-DD) محسوب مسبقاً لتبقى الوحدة بلا استيراد. */
export const milestoneSoon = (p, today, end) =>
  !!(p && p.is_milestone && !p.deleted_at && !isDone(p.status) && p.end_date && String(p.end_date).slice(0, 10) >= today && String(p.end_date).slice(0, 10) <= end);
export const phasesSoonOf = (phases, today, end) => (phases || []).some(p => milestoneSoon(p, today, end));

/* P3: للمنتج أو المبادرة خطة عامة تحكم: مرحلة أو معلم غير محذوف ولا منجز، بموعد نهاية، وغير «مقترح».
   المكتملة كلها أو المقترحة وحدها أو التي بلا موعد لا تأخذ الحكم من المخطِّط */
export const hasGeneralPlan = (table, phases) => (table === 'products' || table === 'initiatives')
  && (phases || []).some(p => p && !p.deleted_at && p.end_date && !isDone(p.status) && p.plan_state !== 'proposed');

/* حكم التأخر لعمل واحد من إشاراته */
/* R1: phasesSoon (معلم مفتوح خلال riskDays) ← «معرّض» كما في itemHealth، فيتفق الموجز في الخادم مع الواجهة */
/* R6: «بلا خطة» لما لا خطة له ولا مراحل يدوية فقط؛ المراحل اليدوية غير المتأخرة «على المسار» كما في verdictOf (hasPhases) */
export function delayBand({ hasPlan = false, planHealth = null, criticalLate = 0, phasesLate = false, paused = false, phasesSoon = false, hasPhases = false } = {}) {
  if (paused) return DELAY.paused;
  if (!hasPlan && !hasPhases && !phasesLate && !phasesSoon) return DELAY.noplan;
  if ((Number(criticalLate) || 0) > 0 || planHealth === 'late' || phasesLate) return DELAY.late;
  if (planHealth === 'at_risk' || phasesSoon) return DELAY.at_risk;
  return DELAY.on_track;
}

/* عمل المدار (toInitiative) ← إشارات الحكم.
   L1: إن حمل العمل الحكم الموحّد (verdict من verdictOf في الواجهة) فهو الحكم، والموقوف يبقى موقوفاً؛
   وإلا (الموجز في الخادم) فمن الإشارات */
const VERDICTS = new Set(Object.values(DELAY));
export const delayOfWork = (it) => it?.paused ? DELAY.paused : VERDICTS.has(it?.verdict) ? it.verdict : delayBand({
  /* P3: من تحكمه خطته العامة لا يدخل المخطِّط حكمه */
  hasPlan: !it?.general && !!it?.planId, planHealth: (!it?.general && it?.planHealth) || null, criticalLate: it?.general ? 0 : it?.criticalLate || 0,
  phasesLate: !!it?.phasesLate, paused: !!it?.paused, phasesSoon: !!it?.phasesSoon, hasPhases: !!it?.hasPhases
});
export const isLateWork = (it) => delayOfWork(it) === DELAY.late;

/* ملخص نطاق (مجلس أو الكل) من أعمال المدار المفتوحة: العدّاد نفسه في المجالس والمدار والموجز */
export function delayRollup(items = [], { finalStage = null } = {}) {
  const open = (items || []).filter(i => i && i.stage !== finalStage && !i.archived);
  let late = 0, atRisk = 0, noPlan = 0, paused = 0, tracked = 0;
  for (const it of open) {
    const b = delayOfWork(it);
    if (b === DELAY.late) late++;
    else if (b === DELAY.at_risk) atRisk++;
    else if (b === DELAY.noplan) noPlan++;
    else if (b === DELAY.paused) paused++;
    if (b !== DELAY.noplan && b !== DELAY.paused) tracked++;
  }
  return { open: open.length, late, atRisk, noPlan, paused, tracked };
}

/* صحة النطاق (بطاقة المجلس) من الملخص الموحّد */
export function scopeHealth({ late = 0, blocked = 0, overWip = false, tracked = 0 } = {}) {
  if (blocked || late >= 5) return { key: 'danger', label: 'يحتاج تدخل' };
  if (late || overWip)      return { key: 'warn',   label: 'تحت المراقبة' };
  if (!tracked)             return { key: 'idle',   label: 'بلا خطة زمنية' };
  return { key: 'good', label: 'على المسار' };
}
