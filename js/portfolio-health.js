/**
 * portfolio-health.js (v6.0)
 * تقييم صحة كل عنصر في المحفظة — دوال نقية بلا DOM (قابلة للاختبار).
 *
 * المصدر: خطة مُخطِّط بصيرة إن رُبطت (مهام فعلية)، وإلا مراحل الورشة.
 * المخرجات لكل عنصر: الإنجاز الفعلي، الإنجاز المخطط حتى اليوم، الانحراف،
 * المهام/المراحل المتأخرة، المعلم القادم، والحالة (في المسار/معرّض/متعثر/مكتمل/بلا بيانات).
 */

export const HEALTH = {
  blocked: { label: 'متعثر',        icon: '■', rank: 0 },
  risk:    { label: 'معرّض للخطر',  icon: '!', rank: 1 },
  ok:      { label: 'في المسار',     icon: '✓', rank: 2 },
  done:    { label: 'مكتمل',         icon: '◆', rank: 3 },
  none:    { label: 'بلا خطة',       icon: '○', rank: 4 }
};
export const HEALTH_ORDER = ['blocked', 'risk', 'ok', 'done', 'none'];

/* حدود الانحراف عن الخطة (نقاط مئوية) */
const RISK_VARIANCE = -10;
const BLOCK_VARIANCE = -20;

export function todayIso(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

/* النسبة المتوقعة لمهمة في تاريخ معيّن (خطي بين البداية والنهاية) */
function expectedPct(start, finish, today) {
  if (!start || !finish) return 0;
  if (today <= start) return 0;
  if (today >= finish) return 100;
  const span = Math.max(1, daysBetween(start, finish));
  return Math.min(100, Math.max(0, (daysBetween(start, today) / span) * 100));
}

/* المهام الورقية: ما ليس له أبناء (الملخّصات تُستبعد لتفادي العد المزدوج) */
export function leafTasks(tasks) {
  return (tasks || []).filter((t, i) => {
    const next = tasks[i + 1];
    return !(next && (next.level || 0) > (t.level || 0));
  });
}

function weighted(rows, valueOf, weightOf) {
  let num = 0, den = 0;
  for (const r of rows) {
    const w = weightOf(r);
    num += valueOf(r) * w;
    den += w;
  }
  return den ? num / den : 0;
}

/* ─── من خطة المخطط ─── */
function fromPlan(plan, today) {
  const leaves = leafTasks(plan.tasks);
  const work = leaves.filter(t => !t.milestone);
  const weightOf = (t) => Math.max(1, Number(t.duration) || daysBetween(t.start, t.finish) || 1);

  const actual = weighted(work, t => Number(t.percent) || 0, weightOf);
  const planned = weighted(work, t => expectedPct(t.start, t.finish, today), weightOf);

  const late = leaves
    .filter(t => t.finish && t.finish < today && (Number(t.percent) || 0) < 100)
    .map(t => ({
      name: t.name || '—', wbs: t.wbs || '', critical: !!t.critical,
      milestone: !!t.milestone, finish: t.finish, daysLate: daysBetween(t.finish, today)
    }))
    .sort((a, b) => (b.critical - a.critical) || (b.daysLate - a.daysLate));

  const stalled = work.filter(t =>
    t.start && t.start < today && (!t.finish || t.finish >= today) && !(Number(t.percent) > 0)).length;

  const upcoming = leaves
    .filter(t => t.milestone && (Number(t.percent) || 0) < 100 && t.finish && t.finish >= today)
    .sort((a, b) => (a.finish < b.finish ? -1 : 1))[0];

  const finishes = leaves.map(t => t.finish).filter(Boolean).sort();
  return {
    source: 'plan',
    planName: plan.name || '',
    taskCount: leaves.length,
    actual: Math.round(actual),
    planned: Math.round(planned),
    late,
    critLate: late.filter(t => t.critical).length,
    blockedPhases: 0,
    stalled,
    nextMilestone: upcoming ? { name: upcoming.name || '—', date: upcoming.finish } : null,
    end: finishes[finishes.length - 1] || null
  };
}

/* ─── من مراحل الورشة ─── */
function fromPhases(phases, today) {
  const weightOf = (p) => Math.max(1, daysBetween(p.start_date, p.end_date) || 1);
  const actual = weighted(phases, p => p.status === 'completed' ? 100 : (Number(p.progress) || 0), weightOf);
  const planned = weighted(phases, p => expectedPct(p.start_date, p.end_date, today), weightOf);

  const late = phases
    .filter(p => p.status !== 'completed' && p.end_date && p.end_date < today)
    .map(p => ({
      name: p.name_ar || '—', wbs: '', critical: p.status === 'blocked',
      milestone: false, finish: p.end_date, daysLate: daysBetween(p.end_date, today)
    }))
    .sort((a, b) => (b.critical - a.critical) || (b.daysLate - a.daysLate));

  const upcoming = phases
    .filter(p => p.status !== 'completed' && p.end_date && p.end_date >= today)
    .sort((a, b) => (a.end_date < b.end_date ? -1 : 1))[0];

  const ends = phases.map(p => p.end_date).filter(Boolean).sort();
  return {
    source: 'phases',
    planName: '',
    taskCount: phases.length,
    actual: Math.round(actual),
    planned: Math.round(planned),
    late,
    critLate: 0,
    blockedPhases: phases.filter(p => p.status === 'blocked').length,
    stalled: phases.filter(p => p.status === 'not_started' && p.start_date && p.start_date < today).length,
    nextMilestone: upcoming ? { name: upcoming.name_ar || '—', date: upcoming.end_date } : null,
    end: ends[ends.length - 1] || null
  };
}

/**
 * assessItem — يحسب صحة عنصر واحد.
 * @param {object|null} plan    بيانات خطة المخطط (data) أو null
 * @param {Array}       phases  مراحل الورشة للعنصر
 * @param {string}      today   YYYY-MM-DD
 */
export function assessItem(plan, phases, today = todayIso()) {
  let m;
  if (plan && plan.tasks && plan.tasks.length) m = fromPlan(plan, today);
  else if (phases && phases.length) m = fromPhases(phases, today);
  else {
    return {
      source: 'none', health: 'none', actual: 0, planned: 0, variance: 0,
      late: [], critLate: 0, blockedPhases: 0, stalled: 0, maxLate: 0,
      nextMilestone: null, end: null, taskCount: 0, planName: '', reasons: [], score: 0
    };
  }

  const variance = m.actual - m.planned;
  const maxLate = m.late.length ? Math.max(...m.late.map(t => t.daysLate)) : 0;

  const reasons = [];
  if (m.critLate) reasons.push(`${m.critLate} مهمة حرجة متأخرة`);
  if (m.blockedPhases) reasons.push(`${m.blockedPhases} مرحلة متعثرة`);
  const nonCritLate = m.late.filter(t => !t.critical).length;
  if (nonCritLate > 0) reasons.push(`${nonCritLate} ${m.source === 'plan' ? 'مهمة' : 'مرحلة'} متأخرة`);
  if (variance <= RISK_VARIANCE) reasons.push(`خلف الخطة بـ ${Math.abs(variance)} نقطة`);
  if (m.stalled) reasons.push(`${m.stalled} لم تبدأ رغم حلول موعدها`);

  let health;
  if (m.actual >= 100) health = 'done';
  else if (m.critLate || m.blockedPhases || variance <= BLOCK_VARIANCE) health = 'blocked';
  else if (m.late.length || variance <= RISK_VARIANCE || m.stalled) health = 'risk';
  else health = 'ok';

  /* شدة الاختناق لترتيب القائمة */
  const score = health === 'done' ? 0 :
    m.critLate * 30 + m.blockedPhases * 30 + m.late.length * 8 +
    Math.min(60, maxLate) + Math.max(0, -variance) + m.stalled * 4;

  return { ...m, health, variance, maxLate, reasons, score };
}

/* تجميع صحة مجموعة عناصر (لمحفظة أو للمجموع) */
export function summarize(rows) {
  const counts = Object.fromEntries(HEALTH_ORDER.map(k => [k, 0]));
  rows.forEach(r => { counts[r.h.health]++; });
  const measured = rows.filter(r => r.h.source !== 'none');
  const avg = measured.length
    ? Math.round(measured.reduce((s, r) => s + r.h.actual, 0) / measured.length) : 0;
  return {
    total: rows.length,
    counts,
    avg,
    linked: rows.filter(r => r.h.source === 'plan').length,
    attention: counts.blocked + counts.risk
  };
}
