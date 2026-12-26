/**
 * plan-phases.js (v6.13)
 * استيراد خطة مُخطِّط بصيرة كمراحل أساسية للمشروع — دوال نقية بلا DOM.
 *
 * كل مهمة في المستوى الأعلى من الخطة تصبح «مرحلة أساسية» تحمل:
 * تواريخها من أبنائها، إنجازها الموزون بالمدة، حالتها المحسوبة، ومعالمها.
 * المراحل المشتقة للقراءة فقط (_from_plan) — المخطِّط يبقى مصدر الحقيقة.
 */

import { lateTask } from './metrics.js';
import { riyadhToday } from './dates.js';
import { isSummaryTask } from './plan-normalize.js';

const DAY = 86400000;

export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

const pct = (t) => Math.max(0, Math.min(100, Number(t.percent) || 0));
const weightOf = (t) => Math.max(1, Number(t.duration) || (t.start && t.finish ? daysBetween(t.start, t.finish) : 0) || 1);

function expected(start, finish, today) {
  if (!start || !finish || today <= start) return 0;
  if (today >= finish) return 100;
  return (daysBetween(start, today) / Math.max(1, daysBetween(start, finish))) * 100;
}
function weighted(rows, val) {
  let n = 0, d = 0;
  for (const r of rows) { const w = weightOf(r); n += val(r) * w; d += w; }
  return d ? n / d : 0;
}
const isLeaf = (tasks, i) => !isSummaryTask(tasks, i);
/* L1: تعريف المهمة المتأخرة الواحد من metrics.js (كما في حكم الصحة planTaskSignals) */
const isLate = lateTask;

/* تقسيم الخطة إلى مجموعات: مهمة المستوى الأعلى + كل ما تحتها */
function groups(tasks) {
  const top = Math.min(...tasks.map(t => t.level || 0));
  const out = [];
  tasks.forEach((t, i) => {
    if ((t.level || 0) === top) out.push({ head: t, rows: [] });
    if (out.length) out[out.length - 1].rows.push({ t, leaf: isLeaf(tasks, i) });
  });
  return out;
}

/**
 * planToPhases — مراحل أساسية من خطة المخطِّط.
 * @returns {Array} بنفس شكل wb_project_phases + حقول _ إضافية
 */
export function planToPhases(plan, itemId, today = riyadhToday()) {
  const tasks = (plan?.tasks || []).filter(Boolean);
  if (!tasks.length) return [];
  const phases = [];

  for (const g of groups(tasks)) {
    const leaves = g.rows.filter(r => r.leaf).map(r => r.t);
    const work = leaves.filter(t => !t.milestone);
    const milestones = leaves.filter(t => t.milestone).map(t => ({
      name: t.name || '—', date: t.finish || t.start || null, done: pct(t) >= 100
    }));

    /* مَعلَم في المستوى الأعلى: يُلحق بالمرحلة السابقة بدل أن يصبح مرحلة */
    if (g.head.milestone && !work.length) {
      if (phases.length) phases[phases.length - 1]._milestones.push(...milestones);
      continue;
    }

    const starts = g.rows.map(r => r.t.start).filter(Boolean).sort();
    const ends = g.rows.map(r => r.t.finish).filter(Boolean).sort();
    const start = starts[0] || null;
    const end = ends[ends.length - 1] || null;
    const progress = Math.round(work.length ? weighted(work, pct) : pct(g.head));
    const late = leaves.filter(t => isLate(t, today));
    const critLate = late.filter(t => t.critical).length;

    const status = progress >= 100 ? 'completed'
      : critLate ? 'blocked'
      : (start && start <= today) || progress > 0 ? 'in_progress'
      : 'not_started';

    phases.push({
      id: `plan:${plan.id || itemId}:${g.head.wbs || phases.length + 1}`,
      item_id: itemId,
      name_ar: g.head.name || '—',
      start_date: start,
      end_date: end,
      status,
      progress,
      sort_order: phases.length,
      depends_on_phase_id: null,
      _from_plan: true,
      _wbs: g.head.wbs || '',
      _taskId: g.head.id != null ? String(g.head.id) : null,   /* v6.31: لمطابقة خط الأساس */
      _taskCount: leaves.length,
      _late: late.length,
      _critLate: critLate,
      _overdue: !!(end && end < today && progress < 100),
      _planned: Math.round(work.length ? weighted(work, t => expected(t.start, t.finish, today)) : 0),
      _milestones: milestones
    });
  }
  return phases;
}

/**
 * planSplit — كل ورقة في الخطة (والمعالم منها) في قائمة واحدة: ready المكتملة، وlate التي فات موعدها، وleft الباقية.
 * منها تُسمّى المتأخرات في صفحة العمل وفي سبب الحكم، فلا يختلف العدد عن الأسماء. end: آخر موعد في الخطة.
 */
export function planSplit(plan, today = riyadhToday()) {
  const tasks = (plan?.tasks || []).filter(Boolean);
  const out = { ready: [], late: [], left: [], end: null };
  tasks.forEach((t, i) => {
    if (!isLeaf(tasks, i)) return;
    const late = isLate(t, today);
    if (t.finish && (!out.end || t.finish > out.end)) out.end = t.finish;
    out[pct(t) >= 100 ? 'ready' : late ? 'late' : 'left'].push({
      id: String(t.id ?? t.wbs ?? i), name: t.name || '—', wbs: t.wbs || '', critical: !!t.critical, milestone: !!t.milestone,
      stage: plan.dates === 'summary' && !t.milestone,   /* صفوف الملخص مراحل لا مهام */
      owner: t.owner || '', start: t.start || null, finish: t.finish || null, percent: pct(t), daysLate: late ? daysBetween(t.finish, today) : 0
    });
  });
  out.late.sort((a, b) => b.daysLate - a.daysLate);
  return out;
}

/**
 * planOverview — حالة المشروع كلها من الخطة (للوحة الحالة في صفحة المشروع).
 */
export function planOverview(plan, today = riyadhToday()) {
  const tasks = (plan?.tasks || []).filter(Boolean);
  const leaves = tasks.filter((_, i) => isLeaf(tasks, i));
  const work = leaves.filter(t => !t.milestone);
  const actual = Math.round(weighted(work, pct));
  const planned = Math.round(weighted(work, t => expected(t.start, t.finish, today)));
  const variance = actual - planned;

  const late = planSplit(plan, today).late
    .sort((a, b) => (b.critical - a.critical) || (b.daysLate - a.daysLate));
  const critLate = late.filter(t => t.critical).length;

  const next = leaves
    .filter(t => t.milestone && pct(t) < 100 && (t.finish || t.start) >= today)
    .sort((a, b) => ((a.finish || a.start) < (b.finish || b.start) ? -1 : 1))[0];
  const ends = leaves.map(t => t.finish).filter(Boolean).sort();
  const starts = leaves.map(t => t.start).filter(Boolean).sort();

  const health = actual >= 100 ? 'done'
    : critLate || variance <= -20 ? 'blocked'
    : late.length || variance <= -10 ? 'risk'
    : 'ok';

  return {
    name: plan?.name || '',
    taskCount: leaves.length,
    actual, planned, variance, health,
    late, critLate,
    done: work.filter(t => pct(t) >= 100).length,
    active: work.filter(t => pct(t) > 0 && pct(t) < 100).length,
    start: starts[0] || null,
    end: ends[ends.length - 1] || null,
    daysLeft: ends.length ? daysBetween(today, ends[ends.length - 1]) : null,
    nextMilestone: next ? { name: next.name || '—', date: next.finish || next.start } : null
  };
}

export const HEALTH_AR = {
  ok:      { label: 'في المسار',    icon: '✓' },
  risk:    { label: 'معرّض للخطر', icon: '!' },
  blocked: { label: 'متعثر',       icon: '■' },
  done:    { label: 'مكتمل',        icon: '◆' }
};
