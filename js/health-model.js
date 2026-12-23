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
 *   on_track ما سوى ذلك (ومنه العمل بمراحل يدوية غير متأخرة؛ والموجز في الخادم يطابقه، delayBand/hasPhases).
 *
 * خط الأساس (R1، قرار المالك؛ التعريف الواحد هنا، hasBaseline أدناه):
 *   للعمل خط أساس إن رُبط بخطة في المخطِّط (planner_project_id) أو كانت خطته معتمدة (plan_state = 'approved').
 *   العمل الذي فات موعد مرحلته أو معلمه وهو بلا خط أساس «متأخر» أيضاً، ويُوسم «متأخر (بلا خط أساس)» (LATE_NO_BASELINE).
 *   لا يغيّر الوسمُ الحكمَ ولا العدّ، ولا تُعاد ختم اللقطات القديمة.
 * دوال نقية بلا DOM.
 */

import { APP } from '../config.js';
import { riyadhToday, addDays, dayDiff } from './dates.js';
import { count, days, forDays } from './ar.js';
import { isSummaryTask } from './plan-normalize.js';   /* v6.58 (D-12) */
import { riskSignals, spendPct, spendAhead, AMOUNTS_ENABLED } from './finance-model.js';   /* v6.70 */
import { phasesLateOf, phasesSoonOf, latePhase, milestoneSoon, lateTask, itemHealth as metricsItemHealth, HEALTH_DEFAULTS, DELAY, isDone as statusDone } from './metrics.js';
import { visibleWorks, seesPortfolios } from './visible-works.js';
import { ctxPredicate } from './context-model.js';   /* R3 */
import { resolveHome } from './hierarchy-model.js';   /* R1: عضوية «العمل» الواحدة (كقمرة القيادة) */
import { progressOf, rollupProgress, storeCtx, kindOf } from './progress-model.js';
import { isClosed } from './close-model.js';   /* C1: العمل المغلق منجز في كل العدّادات */

export { HEALTH_DEFAULTS };
export const HEALTH_LABEL = { late: 'متأخر', at_risk: 'معرّض للخطر', on_track: 'على المسار', noplan: 'بلا خطة', paused: 'موقوف' };

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/* v6.75 (DM-01): الحكم نفسه في metrics.js؛ هنا الافتراضي من APP.health فقط */
export const itemHealth = (inp = {}, cfg = APP.health) => metricsItemHealth(inp, cfg);

/* إشارات المهام من بيانات الخطة المطبّعة: المتأخرة والحرجة المتأخرة (الأوراق غير المكتملة فقط).
   الحرجة تُعدّ كما في planSignals (orbit-model) بما فيها المعالم، فيتفق مسار المتجر ومسار البيانات */
export function planTaskSignals(data, today) {
  const tasks = (data?.tasks || []).filter(Boolean);
  let lateTasks = 0, criticalLate = 0;
  tasks.forEach((t, i) => {
    if (isSummaryTask(tasks, i) ||   /* v6.58 (D-12): علامة الملخص من plan-normalize */
        !lateTask(t, today)) return;   /* L1: تعريف المهمة المتأخرة من metrics.js */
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
/* v6.75: من metrics.js (التعريف الواحد للتأخر) */
export { phasesLateOf };

/* مدخلات الحكم من بيانات خطة عنصر (مشترك بين المسارات الثلاثة) */
export function healthInputs({ hasPlan, data = null, summary = null, signals = null, phases = [], today, riskDays = APP.health?.riskDays ?? HEALTH_DEFAULTS.riskDays }) {
  const prog = hasPlan ? planProgress(data, today) : null;
  const ts = hasPlan && data ? planTaskSignals(data, today) : { lateTasks: 0, criticalLate: 0 };
  const pct = num(summary?.overall_pct);
  return {
    hasPlan: !!hasPlan, hasPhases: !!(phases || []).length,
    planned: prog?.planned ?? null, actual: pct !== null ? Math.round(pct) : prog?.actual ?? null,
    criticalLate: Math.max(ts.criticalLate, Number(signals?.criticalLate) || 0), lateTasks: ts.lateTasks,
    phasesLate: phasesLateOf(phases, today), given: hasPlan ? summary?.health || null : null,
    /* R1: معلم مفتوح خلال riskDays ← «معرّض للخطر» (قاعدة الخطر الواحدة للأعمال بمراحل يدوية وبخطة) */
    phasesSoon: phasesSoonOf(phases, today, addDays(today, riskDays))
  };
}

/* v6.70: تحذيرات تُضاف إلى الحكم: خطر أحمر مفتوح بلا معالجة، وصرف يسبق الإنجاز */
export const WARNINGS = {
  risk_unmitigated: 'خطر أحمر مفتوح بلا معالجة',
  spend_ahead: 'صرف يسبق الإنجاز'
};
export function healthWarnings(store, raw, today = riyadhToday()) {
  if (!raw || isClosed(raw)) return [];
  /* المؤرشف والموقوف خارج التحذيرات كما في healthOfItem */
  const life = store?.life;
  if (life?.isPaused?.('products', raw) || (life?.isLive && !life.isLive('products', raw))) return [];
  const out = [];
  const risks = store?.risksOf?.(raw.id) || [];
  if (riskSignals(risks).unmitigatedRed) out.push({ key: 'risk_unmitigated', text: WARNINGS.risk_unmitigated });
  /* v6.71: نسبة الصرف مشتقة من المبالغ ومصدرها «رؤية»؛ لا تحذير صرف حتى الربط */
  const fin = AMOUNTS_ENABLED ? (store?.financeOf?.(raw.id) ?? store?.getFinance?.(raw.id)) : null;   /* v6.75 (FIN-2) */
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
  /* C1: المغلق منجز أولاً (قبل الموقوف): لا تأخر ولا خطر، ويخرج من العدّادات عبر countedWork */
  if (isClosed(raw)) return DELAY.on_track;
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

/* ─── L1 «مصدر واحد للحكم» ───────────────────────────────────────
   verdictOf هو الحكم: healthOfItem (فجوة الخطة + الحرجة + المراحل + تصعيد الخطر الأحمر + الموقوف)
   مع ذاكرة لكل عنصر ويوم. الذاكرة تُبطل حين تتبدل فهارس المتجر (كل emit) أو الخطط أو إشاراتها،
   أو حين يأتي صف العنصر بكائن آخر. كل رقم صحة أو تأخر معروض يمر من هنا أو من محوّلاته:
   lateOf، وverdictFn (لـ buildOrbit ← delayOfWork/delayRollup في metrics.js). */
const MEMO = new WeakMap();
const tokensOf = (store) => [store?._idx ?? store?.idx, store?.plans, store?.planData, store?.planSignals, store?._planSignalsVer, store?.full?.risks, store?.full?.project_phases];
export function verdictOf(store, raw, today = riyadhToday()) {
  if (!raw) return DELAY.noplan;
  if (!store || typeof store !== 'object') return healthOfItem(store, raw, today);
  const tok = tokensOf(store);
  let m = MEMO.get(store);
  if (!m || m.tok.some((t, i) => t !== tok[i])) { m = { tok, map: new Map() }; MEMO.set(store, m); }
  const key = String(raw.id) + '|' + today;
  const hit = m.map.get(key);
  if (hit && hit.raw === raw) return hit.v;
  const v = healthOfItem(store, raw, today);
  m.map.set(key, { raw, v });
  return v;
}
/* «متأخر» بالحكم الموحّد */
export const lateOf = (store, raw, today = riyadhToday()) => verdictOf(store, raw, today) === DELAY.late;
/* دالة حكم جاهزة للنماذج النقية (healthOf) ولـ buildOrbit(…, { verdictOf }) */
export const verdictFn = (store, today = riyadhToday()) => (raw) => verdictOf(store, raw, today);
/* الحكم نفسه للنماذج النقية التي لا تملك متجراً (البيانات الكاملة full فقط): healthOfItem على متجر أدنى
   (المراحل والمخاطر من full، بلا خطط محمّلة)، فلا قاعدة بديلة متباعدة. الموقوف يُقرأ من lifeOf إن مُرِّر. */
const DATA_STORES = new WeakMap();
export function dataStore(full = {}, life = null) {
  if (!full || typeof full !== 'object') full = {};
  let s = DATA_STORES.get(full);
  if (!s || s.life !== life) {
    s = { full, life, risksOf: (id) => (full.risks || []).filter(r => r && !r.deleted_at && String(r.item_id) === String(id)) };
    DATA_STORES.set(full, s);
  }
  return s;
}
export const verdictOfData = (full, raw, today = riyadhToday(), life = null) => verdictOf(dataStore(full, life), raw, today);

/* ─── R1 «مصدر واحد للأرقام» ─────────────────────────────────────
   كل صفحة تعرض «أعمال / متأخر / معرّض» (نظرة وقمرة القيادة، كل المحافظ، المجالس، اليوم، الخطة، المنظورات، الطابور)
   تعدّ من هنا: العمل = منتج أو مبادرة أو مشروع حيّ مرئي في المستوى (visibleWorks) وغير منجز، والحكم = verdictOf. */
export const TALLY_KEYS = ['late', 'at_risk', 'on_track', 'noplan', 'paused'];
export const emptyTally = () => ({ n: 0, late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0 });
/* العمل المعدود: حيّ (visibleWorks) وغير منجز. C1: المغلق (closed_at) منجز كالمكتمل، هنا وحده */
/* D1 «المكتمل واحد في كل مكان»: التعريف الواحد للعمل المنجز = مغلق رسمياً (closed_at) أو حالته منجزة
   (completed القديمة، ومعها done/closed/cancelled من metrics.DONE). كل عدّ أو قائمة تستثني المنجز تستعمله. */
export const isDone = (raw) => !!raw && (isClosed(raw) || statusDone(raw.status));
/* المكتمل بالحالة القديمة ولم يُغلق رسمياً بعد (حاجة «أغلقه رسمياً» في قمرة القيادة والطابور) */
export const needsFormalClose = (raw) => !!raw && !isClosed(raw) && String(raw.status ?? '').toLowerCase() === 'completed';
export const countedWork = (raw) => !!raw && !isDone(raw);
/* الأعمال المعدودة في المستوى (level من resolveLevel؛ access كما في قمرة القيادة) */
/* R3: filters = { per, tags } (سياق صريح) أو null/undefined ← مرشّح السياق النشط للعرض الحالي */
export function contextFilter(store, filters, today = riyadhToday()) {
  if (!filters) return undefined;
  return ctxPredicate(store?.full || store || {}, filters, { verdict: (r) => verdictOf(store, r, today), today, now: Date.parse(today + 'T12:00:00+03:00') });
}
/* P1a: الخطة تعرض السنة كاملة والملخص ربعه الحالي: كم من أعمالها المعدودة خارج الربع (لحاشية الفرق) */
export function outsidePeriod(store, works = []) {
  const f = contextFilter(store, { per: '', tags: {} });
  return (works || []).filter(w => countedWork(w) && !f(w)).length;
}
export function worksAtLevel(store, level = null, access = null, filters = null, today = riyadhToday(), { openCouncil = null } = {}) {
  return visibleWorks(store?.full || store || {}, access, { level: level || undefined, filter: contextFilter(store, filters, today), openCouncil }).filter(countedWork);
}
/* عدّاد الحكم لقائمة أعمال (صفوف خام) */
export function verdictTally(store, works = [], today = riyadhToday()) {
  const t = emptyTally();
  for (const w of works || []) {
    if (!countedWork(w)) continue;
    const v = verdictOf(store, w, today);
    t.n++; t[TALLY_KEYS.includes(v) ? v : 'noplan']++;
  }
  return t;
}
/* الأعمال المعدودة في مجالس بعينها (موطن العمل resolveHome)، ومحفظة اختيارية: لصفحة المجالس ونطاقها.
   level: مستوى الصفحة؛ على البراند تُعدّ أعماله وحدها (كالقائمة التي يفتحها الرقم)، لا أعمال مجالسه كلها.
   openCouncil: مجلس الصفحة المفتوحة، تُعدّ أعماله ولو أُرشف (visibleWorks) */
export function worksInCouncils(store, councilIds = [], { pfId = null, access = null, filters = null, level = null, openCouncil = null } = {}) {
  const full = store?.full || store || {};
  const ids = new Set((councilIds || []).map(String));
  return worksAtLevel(store, level?.brandId ? level : null, access, filters, undefined, { openCouncil }).filter(w => {
    const h = resolveHome(w, full);
    if (pfId != null && pfId !== '' && String(h.portfolioId ?? '') !== String(pfId)) return false;
    return h.councilId != null && ids.has(String(h.councilId));
  });
}
/* عدّاد المستوى كاملاً: الرقم الذي يجب أن تعرضه كل الصفحات للنطاق نفسه */
export const levelTally = (store, { level = null, access = null, today = riyadhToday(), per, tags } = {}) =>
  withHidden(verdictTally(store, worksAtLevel(store, level, access, per !== undefined || tags ? { per: per || '', tags: tags || {} } : null, today), today), access);
/* P1a: بلا «المحافظ» العدّاد صفرٌ لأنه محجوب لا لأنه لا متأخر: hidden يمنع الصفحة من قوله */
export const withHidden = (tally, access) => (seesPortfolios(access) ? tally : { ...tally, hidden: true });

/* R1: قاعدة خط الأساس موثّقة في رأس الملف (التعريف الواحد) */
export const LATE_NO_BASELINE = 'متأخر (بلا خط أساس)';
export const hasBaseline = (raw) => !!(raw?.planner_project_id || raw?.plan_state === 'approved');
export function verdictLabel(store, raw, today = riyadhToday()) {
  const v = verdictOf(store, raw, today);
  if (v === DELAY.late && !hasBaseline(raw)) return LATE_NO_BASELINE;
  return HEALTH_LABEL[v] || HEALTH_LABEL.noplan;
}

/* ─── P1a «العمل المتأخر يشرح نفسه»: سبب الحكم بسطر واحد ───
   المصدر الواحد لسطر الطابور وصفحة العمل ودرج القيادة: «متأخر 5 أيام: مرحلة «التأسيس القانوني» لم تكتمل». */
const S = (v) => (v == null ? '' : String(v));
const phaseDay = (p) => S(p?.end_date || p?.start_date).slice(0, 10);
/* المرحلة أو المعلم الذي فات موعده ولم يكتمل (المعلم بلا نهاية يُقاس ببدايته) */
export const overduePhase = (p, today) => !!p && !p.deleted_at && !statusDone(p.status)
  && (latePhase(p, today) || (!!p.is_milestone && !p.end_date && !!phaseDay(p) && phaseDay(p) < today));
/* الأسوأ: الأقدم موعداً ← { phase, name, milestone, days } أو null */
export function worstOverdue(phases = [], today = riyadhToday()) {
  let worst = null;
  for (const p of phases || []) {
    if (!overduePhase(p, today)) continue;
    const d = dayDiff(phaseDay(p), today);
    if (!worst || d > worst.days) worst = { phase: p, name: p.name_ar || p.name || '', milestone: !!p.is_milestone, days: d };
  }
  return worst;
}
const phaseWord = (x) => `${x.milestone ? 'معلم' : 'مرحلة'} ${x.name ? `«${x.name}»` : 'بلا اسم'}`;
/* نص السبب من الحكم وأسوأ مرحلة وإشارات الخطة (نقي) */
export function reasonText(verdict, { worst = null, soon = null, inputs = null, red = false, today = '', baseline = true, linked = false } = {}) {
  const tail = verdict === DELAY.late && !baseline ? ' · بلا خط أساس' : '';
  /* المعلم المفتوح الذي فات موعده لا يغيّر الحكم وحده؛ والمخطِّط يُذكر لعمل مربوط به وحده (linked) */
  if (worst && verdict !== DELAY.at_risk && verdict !== DELAY.late) return `${phaseWord(worst)} ${worst.milestone ? 'متأخر' : 'متأخرة'} ${forDays(worst.days)}${linked ? '، والحكم من خطته في المخطِّط' : ''}`;
  if (worst && verdict === DELAY.late) return `متأخر ${forDays(worst.days)}: ${phaseWord(worst)} ${worst.milestone ? 'لم يتحقق' : 'لم تكتمل'}${tail}`;
  const i = inputs || {};
  const gap = i.planned != null && i.actual != null ? i.planned - i.actual : 0;
  const cfg = { ...HEALTH_DEFAULTS, ...(APP.health || {}) };
  if (verdict === DELAY.late) {
    if (i.criticalLate) return `متأخر: ${count(i.criticalLate, ['مهمة حرجة', 'مهمتان حرجتان', 'مهام حرجة', 'مهمة حرجة'], { oneLabel: false })} فات موعدها في خطته${tail}`;
    if (gap >= cfg.lateGap) return `متأخر: إنجازه أقل من المخطط بـ${gap} نقطة${tail}`;
    if (i.given === 'late') return `متأخر: أعلن المخطِّط تأخره${tail}`;
    return `متأخر بحكم الصحة${tail}`;
  }
  if (verdict === DELAY.at_risk) {
    if (red) return 'معرّض للخطر: خطر أحمر مفتوح بلا معالجة';
    if (soon) { const d = dayDiff(today, phaseDay(soon)); return `معرّض للخطر: معلم «${soon.name_ar || soon.name || ''}» ${d === 0 ? 'موعده اليوم' : 'خلال ' + (d === 1 ? 'يوم واحد' : days(d))}`; }
    if (i.lateTasks) return `معرّض للخطر: ${count(i.lateTasks, 'task')} فات موعدها في خطته`;
    if (gap >= cfg.riskGap) return `معرّض للخطر: إنجازه أقل من المخطط بـ${gap} نقاط`;
    if (i.given === 'at_risk') return 'معرّض للخطر: أعلنه المخطِّط';
    return 'معرّض للخطر بحكم الصحة';
  }
  return '';
}
/* من المتجر: { verdict, label, text, days, worst } للعمل. المنجز والموقوف والمؤرشف بلا سبب تأخر */
export function verdictReason(store, raw, today = riyadhToday()) {
  const verdict = isDone(raw) ? DELAY.on_track : verdictOf(store, raw, today);
  const label = verdictLabel(store, raw, today);
  const none = { verdict, label, text: '', days: null, worst: null };
  if (!raw || isDone(raw) || verdict === 'paused') return none;
  const phases = store?.idx?.phases?.get(S(raw.id)) || (store?.full?.project_phases || []).filter(p => S(p.item_id) === S(raw.id));
  const worst = worstOverdue(phases, today);
  if (!worst && verdict !== DELAY.late && verdict !== DELAY.at_risk) return none;
  let inputs = null, soon = null, red = false;
  if (verdict === DELAY.at_risk || (verdict === DELAY.late && !worst)) {
    const pid = S(raw.planner_project_id);
    inputs = healthInputs({ hasPlan: !!pid, today, phases, data: pid ? store?.planDataOf?.(raw) || null : null,
      summary: pid ? store?.planOf?.(raw) || null : null, signals: pid ? store?.planSignals?.get?.(pid) || null : null });
    const end = addDays(today, APP.health?.riskDays ?? HEALTH_DEFAULTS.riskDays);
    soon = phases.filter(p => milestoneSoon(p, today, end)).sort((a, b) => phaseDay(a).localeCompare(phaseDay(b)))[0] || null;
    red = !soon && !inputs.lateTasks && riskSignals(store?.risksOf?.(raw.id) || []).unmitigatedRed;
  }
  return { ...none, text: reasonText(verdict, { worst, soon, inputs, red, today, baseline: hasBaseline(raw), linked: !!raw.planner_project_id }), days: worst ? worst.days : null, worst };
}
