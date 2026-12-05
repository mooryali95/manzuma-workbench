/**
 * brief-model.js  (v6.26)
 * الموجز الأسبوعي: ما حدث في المجالس خلال سبعة أيام وما ينتظر، في صفحة واحدة
 * تُقرأ في دقيقة وتُنسخ أو تُطبع قبل الاجتماع. دوال نقية (tests/brief-model.test.mjs).
 *
 *  m:         نموذج المدار للمستوى (buildOrbit بلا فلتر)
 *  decisions: سجل القرارات كاملاً (يُحصر هنا بمبادرات المستوى)
 */

import { openActions } from './decisions-model.js';
import { isLate, countAr, daysAr } from './orbit-model.js';
import { finalStage } from './orbit-config.js';
import { eventLine } from './plan-events.js';

const DAY = 86400000;
const TOP = 5;

const inWindow = (iso, from, to) => { const t = Date.parse(iso || ''); return t >= from && t <= to; };
/* v6.58: حدود المدة بيوم الرياض (UTC+3 ثابت) لا UTC؛ مضمَّنة لأن نسخة _shared لا تصل إلى js/dates.js */
const isoDay = (t) => new Date(Number(t) + 3 * 3600000).toISOString().slice(0, 10);

/* v6.44: ما تغيّر في خطط الأعمال خلال المدة، عمل لكل سطر وأحدث تغييراته أولاً */
export function planChangesOf(m, events = [], from = 0, to = Date.now()) {
  const byPlan = new Map((m?.items || []).filter(i => i.raw?.planner_project_id).map(i => [String(i.raw.planner_project_id), i]));
  const groups = new Map();
  for (const e of events || []) {
    const it = byPlan.get(String(e.plan_id));
    if (!it || !inWindow(e.at, from, to)) continue;
    if (!groups.has(it.id)) groups.set(it.id, { name: it.name, council: it.council?.name_ar || '', count: 0, people: new Set(), last: [] });
    const g = groups.get(it.id);
    g.count++; g.people.add(String(e.by || '').split('@')[0]);
    g.last.push(e);
  }
  return [...groups.values()].map(g => ({ ...g, people: [...g.people].filter(Boolean),
    last: g.last.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 3) }))
    .sort((a, b) => b.count - a.count);
}

/* v6.70: المخاطر الحمراء المفتوحة في أعمال المستوى الحية (لا مبالغ في الموجز أبداً) */
export const RED_SCORE = 15;
export function redRisksOf(m, risks = [], max = 10) {
  const byId = new Map((m?.items || []).map(i => [String(i.id), i]));
  const score = (r) => Number(r.score ?? (Number(r.likelihood) || 0) * (Number(r.impact) || 0));
  return (risks || []).filter(r => r && !r.deleted_at && r.status !== 'closed' && score(r) >= RED_SCORE && byId.has(String(r.item_id)))
    .map(r => {
      const it = byId.get(String(r.item_id));
      return { id: r.id, title: r.title || '', score: score(r), item: it?.name || '', council: it?.council?.name_ar || '',
        mitigation: !!String(r.mitigation || '').trim(), review_date: r.review_date || null };
    })
    .sort((a, b) => b.score - a.score || String(a.title).localeCompare(String(b.title)))
    .slice(0, max);
}

export function buildBrief({ m, decisions = [], planEvents = [], risks = [], now = Date.now(), days = 7, title = '' } = {}) {
  const to = now, from = now - days * DAY;
  const byId = new Map((m?.items || []).map(i => [String(i.id), i]));
  const scoped = (decisions || []).filter(d => byId.has(String(d.item_id)));
  const where = (d) => {
    const it = byId.get(String(d.item_id));
    return { name: it?.name || '', council: it?.council?.name_ar || '' };
  };

  const decided = scoped.filter(d => inWindow(d.decided_at, from, to))
    .sort((a, b) => String(b.decided_at).localeCompare(String(a.decided_at)))
    .map(d => ({ ...d, ...where(d) }));
  const done = scoped.filter(d => d.action && inWindow(d.action_done_at, from, to))
    .map(d => ({ ...d, ...where(d) }));
  const open = openActions(scoped, now).map(d => ({ ...d, ...where(d) }));
  const overdue = open.filter(a => a.state === 'overdue');
  const soon = open.filter(a => a.state === 'soon');

  const last = finalStage();
  const waiting = (m?.decisions || []).slice(0, TOP);
  const late = (m?.items || []).filter(i => i.stage !== last && !i.archived && isLate(i))   /* v6.75: العدّاد الموحّد (metrics.js) */
    .sort((a, b) => b.days - a.days);
  const stalled = late.slice(0, TOP);
  const moved = (m?.items || []).filter(i => !i.estimated && i.raw?.orbit_stage_at && inWindow(i.raw.orbit_stage_at, from, to)).length;

  const planned = planChangesOf(m, planEvents, from, to);
  const redAll = redRisksOf(m, risks, Infinity);

  const brief = {
    title, from: isoDay(from), to: isoDay(to), days,
    counts: {
      decided: decided.length, done: done.length, overdue: overdue.length, soon: soon.length,
      waiting: m?.decisions?.length || 0, stalled: late.length,
      moved, planChanged: planned.length, redRisks: redAll.length
    },
    redRisks: redAll.slice(0, 10), redRisksMore: Math.max(0, redAll.length - 10),
    planned: planned.slice(0, 6), plannedMore: Math.max(0, planned.length - 6),
    decided: decided.slice(0, 8), decidedMore: Math.max(0, decided.length - 8),
    done, overdue: overdue.slice(0, 8), overdueMore: Math.max(0, overdue.length - 8),
    soon: soon.slice(0, TOP), waiting, stalled,
    neck: m?.neck || null
  };
  brief.headline = briefHeadline(brief);
  return brief;
}

/* جملة الأسبوع: الإنجاز أولاً ثم ما يحتاج تدخلاً */
export function briefHeadline(b) {
  const c = b.counts;
  const good = [];
  if (c.decided) good.push(countAr(c.decided, ['قرار واحد اتُّخذ', 'قراران اتُّخذا', 'قرارات اتُّخذت', 'قراراً اتُّخذ']));
  if (c.done) good.push(countAr(c.done, ['تكليف واحد أُنجز', 'تكليفان أُنجزا', 'تكليفات أُنجزت', 'تكليفاً أُنجز']));
  if (c.planChanged) good.push(countAr(c.planChanged, ['خطة عمل واحد تحدّثت', 'خطتا عملين تحدّثتا', 'خطط أعمال تحدّثت', 'خطة عمل تحدّثت']));
  if (c.moved) good.push(countAr(c.moved, ['مبادرة واحدة تقدمت', 'مبادرتان تقدمتا', 'مبادرات تقدمت', 'مبادرة تقدمت']));
  const bad = [];
  if (c.overdue) bad.push(countAr(c.overdue, ['تكليف متأخر', 'تكليفان متأخران', 'تكليفات متأخرة', 'تكليفاً متأخراً']));
  if (c.waiting) bad.push(countAr(c.waiting, ['قرار ينتظر', 'قراران ينتظران', 'قرارات تنتظر', 'قراراً ينتظر']));
  if (c.redRisks) bad.push(countAr(c.redRisks, ['خطر أحمر مفتوح', 'خطران أحمران مفتوحان', 'مخاطر حمراء مفتوحة', 'خطراً أحمر مفتوحاً']));
  if (c.stalled) bad.push(countAr(c.stalled, ['عمل متأخر عن خطته', 'عملان متأخران عن خطتيهما', 'أعمال متأخرة عن خططها', 'عملاً متأخراً عن خطته']));
  const a = good.length ? `هذا الأسبوع: ${good.join('، ')}.` : 'أسبوع بلا قرارات أو إنجازات مسجلة.';
  const z = bad.length ? ` يحتاج تدخلاً: ${bad.join('، ')}.` : ' لا شيء متأخر أو معلّق.';
  return a + z;
}

/* v6.74: سطر الكيان في الموجز: ما يحتاج تدخلاً بلا مبالغ */
export function orgFacts(c = {}) {
  const f = [];
  if (c.waiting) f.push(countAr(c.waiting, ['قرار ينتظر', 'قراران ينتظران', 'قرارات تنتظر', 'قراراً ينتظر']));
  if (c.stalled) f.push(countAr(c.stalled, ['عمل متأخر', 'عملان متأخران', 'أعمال متأخرة', 'عملاً متأخراً']));
  if (c.overdue) f.push(countAr(c.overdue, ['تكليف متأخر', 'تكليفان متأخران', 'تكليفات متأخرة', 'تكليفاً متأخراً']));
  if (c.redRisks) f.push(countAr(c.redRisks, ['خطر أحمر', 'خطران أحمران', 'مخاطر حمراء', 'خطراً أحمر']));
  return f.length ? f.join('، ') : 'لا شيء متأخر أو معلّق';
}

/* الموجز نصاً عادياً للنسخ أو الإرسال */
export function briefText(b) {
  const L = [`الموجز الأسبوعي${b.title ? ': ' + b.title : ''}`, `من ${b.from} إلى ${b.to}`, '', b.headline];
  const sec = (head, rows, fmt, more = 0) => {
    if (!rows.length) return;
    L.push('', head);
    rows.forEach((r, i) => L.push(`${i + 1}. ${fmt(r)}`));
    if (more) L.push(`و${more} أخرى في التطبيق.`);
  };
  const at = (r) => [r.name, r.council].filter(Boolean).join(' · ');
  sec('قرارات الأسبوع', b.decided, r => `${at(r)}: ${r.outcome}${r.action ? ` (تكليف: ${r.action}${r.action_owner ? '، ' + r.action_owner : ''})` : ''}`, b.decidedMore);
  sec('تكليفات متأخرة', b.overdue, r => `${r.action}${r.action_owner ? ' · ' + r.action_owner : ''} · متأخر ${daysAr(-r.left)} · ${at(r)}`, b.overdueMore);
  sec('تستحق خلال أيام', b.soon, r => `${r.action}${r.action_owner ? ' · ' + r.action_owner : ''} · ${r.action_due} · ${at(r)}`);
  sec('قرارات تنتظر المجلس', b.waiting, r => `${r.name}: ${r.decision} · منذ ${daysAr(r.decisionDays)}`);
  sec('متأخرة عن خطتها', b.stalled, r => `${r.name}${r.criticalLate ? ` · ${r.criticalLate} مهام حرجة متأخرة` : ''}${r.council?.name_ar ? ' · ' + r.council.name_ar : ''}`);
  sec('المخاطر الحمراء (Red risks)', b.redRisks || [], r => `${r.title} · الدرجة ${r.score}${r.item ? ' · ' + r.item : ''}${r.council ? ' · ' + r.council : ''}${r.mitigation ? '' : ' · بلا معالجة'}`, b.redRisksMore);
  sec('حسب الكيان (By entity)', b.byOrg || [], r => `${r.name}: ${orgFacts(r.counts)}`);
  sec('تكليفات أُنجزت', b.done, r => `${r.action}${r.action_owner ? ' · ' + r.action_owner : ''}`);
  sec('ما تغيّر في الخطط', b.planned || [], r => `${r.name}: ${r.count} تغيير${r.people.length ? ' · ' + r.people.join('، ') : ''}${r.last[0] ? ' · آخرها: ' + eventLine(r.last[0]) : ''}`, b.plannedMore);
  return L.join('\n');
}
