/**
 * today-model.js  (v6.17)
 * صفحة «اليوم»: دوال نقية تجمع ما يحتاج صاحب القرار الآن من المهام والمدار.
 * لا تقرأ المتجر مباشرة؛ الصفحة تمرر المهام ونماذج المدار المبنية سلفاً.
 */

import { briefOf, groupTasks } from './tasks-model.js';
import { daysAr, countAr, planBand } from './orbit-model.js';
import { finalStage } from './orbit-config.js';

/* v6.39: صحة الأعمال المفتوحة من خططها (بلا خطة: لا حكم) */
export function workHealth(items = []) {
  const last = finalStage();
  const h = { late: 0, risk: 0, ok: 0, noPlan: 0, total: 0 };
  for (const it of items) {
    if (it.stage === last) continue;
    h.total++;
    const b = planBand(it);
    if (b === 'late') h.late++; else if (b === 'medium') h.risk++; else if (b === 'normal') h.ok++; else h.noPlan++;
  }
  return h;
}

/* تحية بحسب الساعة المحلية */
export function greeting(now = Date.now()) {
  const h = new Date(now).getHours();
  return h >= 4 && h < 12 ? 'صباح الخير' : 'مساء الخير';
}

/* عدّ عربي مختصر: ١ قرار · ٢ قراران · ٣ قرارات */
export { countAr };   /* v6.25: نُقلت إلى orbit-model لتُستخدم في كل الواجهات */

/**
 * يبني نموذج «اليوم».
 *  tasks:    مهام كل المجالس (store.tasks)
 *  all:      نموذج المدار لكل المجالس (buildOrbit بمستوى 'all')، أو null
 *  councils: [{ council, model }] نموذج المدار لكل مجلس
 *  isOwner:  القرارات «تنتظرك» للمالك و«تنتظر المكتب الأم» لغيره
 *  limit:    أقصى عدد لبنود «ابدأ بهذا»
 */
export function buildToday({ tasks = [], all = null, councils = [], isOwner = true, now = Date.now(), limit = 6 } = {}) {
  const brief = briefOf(tasks);
  /* الملتقطة بربط غير مؤكد تُعرض كبند واحد للمراجعة، وما عداها في قوائمه */
  const lowIds = new Set(brief.low.map(t => String(t.id)));
  const g = groupTasks(tasks.filter(t => !lowIds.has(String(t.id))), now);
  const overdue = g.overdue, today = g.today;
  const unsure = brief.low.length + brief.inbox.length;
  const decisions = isOwner && all ? all.decisions : [];

  const focus = [];
  for (const d of decisions) focus.push({ kind: 'decision', item: d });
  for (const t of overdue) focus.push({ kind: 'overdue', task: t });
  for (const t of today) focus.push({ kind: 'today', task: t });
  const shown = focus.slice(0, limit);
  if (unsure) shown.push({ kind: 'unsure', count: unsure });

  const counts = {
    decisions: all ? all.decisions.length : 0,
    overdue: overdue.length,
    today: today.length,
    unsure,
    late: all ? all.late : 0
  };

  return {
    counts,
    focus: shown,
    more: Math.max(0, focus.length - limit),
    headline: headline(counts, isOwner),
    councils: councils.map(({ council, model }) => councilLine(council, model))
      .sort((a, b) => b.weight - a.weight)
  };
}

/* جملة واحدة تلخص اليوم، الأهم أولاً */
export function headline(c, isOwner = true) {
  const parts = [];
  if (c.decisions) parts.push(`${countAr(c.decisions, ['قرار واحد', 'قراران', 'قرارات'])} ${isOwner ? 'تنتظرك' : 'تنتظر المكتب الأم'}`);
  if (c.overdue) parts.push(`${countAr(c.overdue, ['مهمة متأخرة', 'مهمتان متأخرتان', 'مهام متأخرة'])}`);
  if (c.today) parts.push(`${countAr(c.today, ['مهمة اليوم', 'مهمتان اليوم', 'مهام اليوم'])}`);
  if (!parts.length) return c.unsure ? 'لا شيء عاجل. راجع ما التقطته ليُربط بجهته.' : 'لا شيء عاجل اليوم. كل شيء في مساره.';
  return parts.join('، ') + '.';
}

/* سطر المجلس: حالته بكلمة، ووزن للترتيب (الأحوج للانتباه أولاً) */
export function councilLine(council, m) {
  const open = m.sectors.reduce((s, x) => s + x.open, 0);
  const tone = m.decisions.length || m.late ? 'warn' : m.items.length ? 'ok' : 'idle';
  const facts = [];
  if (m.decisions.length) facts.push(countAr(m.decisions.length, ['قرار معلّق', 'قراران معلّقان', 'قرارات معلّقة']));
  if (m.late) facts.push(countAr(m.late, ['مبادرة متأخرة', 'مبادرتان متأخرتان', 'مبادرات متأخرة']));
  if (m.neck && m.neck.days > 0 && !facts.length) facts.push(`أطول وقوف ${daysAr(m.neck.days)}`);
  if (!facts.length) facts.push(m.items.length ? 'يتحرك بلا اختناق' : 'لا مبادرات بعد');
  return {
    id: council.id, name: council.name_ar, icon: council.icon || '🏛', color: council.color || null,
    open, decisions: m.decisions.length, late: m.late, tone, facts,
    weight: m.decisions.length * 100 + m.late * 10 + (open ? 1 : 0)
  };
}

/* v6.55: رابط القرار يفتح بطاقته في المدار مباشرة (i)، لا المدار العام */
export function decisionHref(it) {
  const q = new URLSearchParams();
  if (it?.council?.id != null) q.set('c', String(it.council.id));
  if (it?.id != null) q.set('i', String(it.id));
  const s = q.toString();
  return '#orbit' + (s ? '?' + s : '');
}

/* v6.55: خانة الصحة: مجلس واحد ← الخطة الشاملة بحالتها، عدة مجالس ← المصفوفة لكلها بحالة المصفي
   (المصفي يعرف متأخر/بخطة/بلا خطة، فالمعرّضة للخطر وفي المسار تذهبان إلى «بخطة») */
/* حالة المصفوفة بالمعنى نفسه فقط؛ «معرّضة» و«سليمة» لا مقابل لهما فتفتح المصفوفة بلا تصفية */
const HEALTH_TO_STATUS = { late: 'late', noplan: 'noplan' };
export function healthHref(h, oneCouncil = true) {
  if (oneCouncil) return '#roadmap?h=' + encodeURIComponent(h);
  const s = HEALTH_TO_STATUS[h];
  return s ? '#matrix?f_s=' + s : '#matrix';
}
