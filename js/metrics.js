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
 *   at_risk   أعلن المخطِّط «معرّض».
 *   on_track  ما سوى ذلك.
 * وحدة نقية بلا استيراد، منسوخة حرفياً إلى supabase/functions/_shared/metrics.js (الموجز في الخادم).
 */

export const DELAY = Object.freeze({ late: 'late', at_risk: 'at_risk', on_track: 'on_track', noplan: 'noplan', paused: 'paused' });

/* حكم صحة العنصر في الخطة الشاملة والمصفوفة والفلتر (كان في health-model):
   يضيف إلى delayBand فجوة المخطط والفعلي (نقاط مئوية) والمهام المتأخرة غير الحرجة. */
export const HEALTH_DEFAULTS = Object.freeze({ lateGap: 15, riskGap: 5, lateCritical: 1 });
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
export function itemHealth({ planned = null, actual = null, criticalLate = 0, lateTasks = 0, hasPlan = false, phasesLate = false, hasPhases = false, given = null } = {}, cfg = null) {
  const c = { ...HEALTH_DEFAULTS, ...(cfg || {}) };
  if (!hasPlan && !hasPhases && !phasesLate) return DELAY.noplan;
  const p = num(planned), a = num(actual);
  const gap = p !== null && a !== null ? p - a : 0;
  const crit = Number(criticalLate) || 0;
  const nonCrit = Math.max(0, (Number(lateTasks) || 0) - crit);
  if (gap >= c.lateGap || crit >= c.lateCritical || phasesLate || given === 'late') return DELAY.late;
  if (gap >= c.riskGap || nonCrit > 0 || given === 'at_risk') return DELAY.at_risk;
  return DELAY.on_track;
}

/* مراحل يدوية متأخرة: غير مكتملة وانتهى موعدها (today بصيغة YYYY-MM-DD) */
export const latePhases = (phases, today) =>
  (phases || []).filter(p => p && p.status !== 'completed' && p.end_date && p.end_date < today);
export const phasesLateOf = (phases, today) => latePhases(phases, today).length > 0;

/* حكم التأخر لعمل واحد من إشاراته */
export function delayBand({ hasPlan = false, planHealth = null, criticalLate = 0, phasesLate = false, paused = false } = {}) {
  if (paused) return DELAY.paused;
  if (!hasPlan && !phasesLate) return DELAY.noplan;
  if ((Number(criticalLate) || 0) > 0 || planHealth === 'late' || phasesLate) return DELAY.late;
  if (planHealth === 'at_risk') return DELAY.at_risk;
  return DELAY.on_track;
}

/* عمل المدار (toInitiative) ← إشارات الحكم */
export const delayOfWork = (it) => delayBand({
  hasPlan: !!it?.planId, planHealth: it?.planHealth || null, criticalLate: it?.criticalLate || 0,
  phasesLate: !!it?.phasesLate, paused: !!it?.paused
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
