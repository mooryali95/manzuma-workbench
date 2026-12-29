/**
 * today-model.js  (v6.17)
 * صفحة «اليوم»: دوال نقية تجمع ما يحتاج صاحب القرار الآن من المهام والمدار.
 * لا تقرأ المتجر مباشرة؛ الصفحة تمرر المهام ونماذج المدار المبنية سلفاً.
 */

import { fixCouncilName, TOP_NAME } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { briefOf, groupTasks } from './tasks-model.js';
import { daysAr, countAr, neckBody } from './orbit-model.js';
import { count, verb, agree } from './ar.js';
import { finalStage, ORBIT } from './orbit-config.js';
import { delayOfWork } from './metrics.js';
import { pulseHref, HEALTH_LIST } from './cockpit-model.js';
import { activeFilter } from './context-model.js';

/* v6.39: صحة الأعمال المفتوحة من خططها (بلا خطة: لا حكم) */
/* v6.56: حكم الصحة يُمرَّر (healthOf(it) ← late|at_risk|on_track|noplan) لتوحيد قاعدة التأخر في الصفحة
   مع «من ينزلق» (healthOfItem)؛ الافتراضي من planBand ليبقى نقياً قابلاً للاختبار */
/* L1: الافتراضي محوّل الحكم الموحّد (delayOfWork: الحكم المختوم verdict على العمل، وإلا الإشارات) */
export const bandHealth = (it) => delayOfWork(it);
export function workHealth(items = [], healthOf = bandHealth) {
  const last = finalStage();
  const h = { late: 0, risk: 0, ok: 0, noPlan: 0, total: 0 };
  for (const it of items) {
    if (it.stage === last) continue;
    h.total++;
    const v = healthOf(it);
    if (v === 'late') h.late++; else if (v === 'at_risk') h.risk++; else if (v === 'on_track') h.ok++; else h.noPlan++;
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
 *  isOwner:  القرارات «تنتظرك» للمالك و«تنتظر Value» لغيره
 *  limit:    أقصى عدد لبنود «ابدأ بهذا»
 */
export const DECISION_QUOTA = 3;
export function buildToday({ tasks = [], all = null, councils = [], isOwner = true, now = Date.now(), limit = 6, pending = null, hidden = false, wrote = null } = {}) {
  const brief = briefOf(wrote ? tasks.filter(wrote) : tasks);   /* wrote: مراجعة الجديد لكاتبه وحده (v6_115) */
  /* الملتقطة بربط غير مؤكد تُعرض كبند واحد للمراجعة، وما عداها في قوائمه */
  const lowIds = new Set(brief.low.map(t => String(t.id)));
  const g = groupTasks(tasks.filter(t => !lowIds.has(String(t.id))), now);
  const overdue = g.overdue, today = g.today;
  const unsure = brief.low.length + brief.inbox.length;
  const decisions = isOwner && all ? all.decisions : [];

  /* v6.58 (D-15): حصة لكل نوع: 3 قرارات على الأكثر، ثم المتأخر، ثم مهام اليوم، ثم بقية القرارات حتى الحد،
     فلا تُخفي القرارات الكثيرة المهام المتأخرة. ما زاد يظهر في «+N» (more). */
  const focus = [];
  for (const d of decisions) focus.push({ kind: 'decision', item: d });
  for (const t of overdue) focus.push({ kind: 'overdue', task: t });
  for (const t of today) focus.push({ kind: 'today', task: t });
  const picked = new Set();
  const take = (f) => { if (picked.size < limit && !picked.has(f)) picked.add(f); };
  focus.filter(f => f.kind === 'decision').slice(0, DECISION_QUOTA).forEach(take);
  focus.filter(f => f.kind === 'overdue').forEach(take);
  focus.filter(f => f.kind === 'today').forEach(take);
  focus.forEach(take);
  const order = { decision: 0, overdue: 1, today: 2 };
  const shown = [...picked].sort((a, b) => order[a.kind] - order[b.kind]);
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
    more: Math.max(0, focus.length - picked.size),
    /* P1a: عدد القرارات من kpi-model (كعنوان القسم) إن مُرّر؛ والمدار لا يعدّ قرارات المنتجات ولا الخطة */
    headline: headline(pending == null ? counts : { ...counts, decisions: pending }, isOwner, hidden),
    councils: councils.map(({ council, model, late, hidden: h, works }) => councilLine(council, model, late, h, works))
      .sort((a, b) => b.weight - a.weight)
  };
}

/* جملة واحدة تلخص اليوم، الأهم أولاً */
export function headline(c, isOwner = true, hidden = false) {
  const parts = [];
  /* v6.58 (L-09): الفعل يتبع العدد: قرار واحد ينتظرك، قراران ينتظرانك، 3 قرارات تنتظرك */
  if (c.decisions) parts.push(`${count(c.decisions, 'decision')} ${isOwner ? verb(c.decisions, ['ينتظرك', 'ينتظرانك', 'تنتظرك']) : verb(c.decisions, [`ينتظر ${TOP_NAME}`, `ينتظران ${TOP_NAME}`, `تنتظر ${TOP_NAME}`])}`);
  if (c.overdue) parts.push(`${countAr(c.overdue, ['مهمة متأخرة', 'مهمتان متأخرتان', 'مهام متأخرة', 'مهمة متأخرة'])}`);
  if (c.today) parts.push(`${countAr(c.today, ['مهمة اليوم', 'مهمتان اليوم', 'مهام اليوم', 'مهمة اليوم'])}`);
  if (!parts.length && hidden && !c.unsure) return 'لا مهام عاجلة لك اليوم.';   /* P1a: أعمال المحافظ محجوبة: لا «كل شيء في مساره» */
  if (!parts.length) return c.unsure ? 'لا شيء عاجل. راجع ما التقطته ليُربط بجهته.' : 'لا شيء عاجل اليوم. كل شيء في مساره.';
  return parts.join('، ') + '.';
}

/* سطر المجلس: حالته بكلمة، ووزن للترتيب (الأحوج للانتباه أولاً) */
/* hidden: بلا «المحافظ» لا يُذكر المتأخر ولا «على المسار»؛ حركة المدار (القرارات والوقوف) كما هي */
/* works: أعمال المجلس المعدودة (بما فيها المنتجات) إن مُرّر؛ والمدار بلا منتجات، فخلوّه وحده ليس «لا أعمال» */
export function councilLine(council, m0, late = null, hidden = false, works = 0) {
  const m = hidden ? { ...m0, late: 0 } : late == null ? m0 : { ...m0, late: Number(late) || 0 };   /* P1a: المتأخر بالحكم الواحد (بما فيه المنتجات)، لا أعمال المدار وحدها */
  const open = m.sectors.reduce((s, x) => s + x.open, 0);
  const any = m.items.length || Number(works) > 0;
  const tone = m.decisions.length || m.late ? 'warn' : any && !hidden ? 'ok' : 'idle';
  const facts = [];
  if (m.decisions.length) facts.push(countAr(m.decisions.length, ['قرار معلّق', 'قراران معلّقان', 'قرارات معلّقة', 'قراراً معلّقاً']));
  /* v6.58 (L-04): «عمل/أعمال» للعدّ، و(L-01) «أطول وقوف» = neck.max لا المجموع */
  if (m.late) facts.push(countAr(m.late, ['عمل متأخر', 'عملان متأخران', 'أعمال متأخرة', 'عملاً متأخراً']));
  if (m.neck && m.neck.max > 0 && !facts.length) facts.push(`أطول وقوف ${daysAr(m.neck.max)}`);
  if (!facts.length) facts.push(hidden ? 'الحكم غير متاح لحسابك' : any ? 'على المسار' : noWorks());
  return {
    id: council.id, name: fixCouncilName(council.name_ar), icon: council.icon || '🏛', color: council.color || null,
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

/* P1a: خانة الصحة تفتح قائمة أعمالها بالحكم نفسه (#structure?fh=…)، فعدد صفوفها = الرقم؛ لا المصفوفة ولا الخطة */
export const healthHref = (h, level = {}) => pulseHref(HEALTH_LIST[h] || 'late', level || {});

/* ─── v6.56: «اليوم» لوحة قرار ─── */

/* v6.56: الصفحة الأولى: المالك (أو بلا دخول) ← «اليوم»، وغيره ← «كل المحافظ» */
export function landingRoute(auth) {
  return !auth || auth.isOwner ? 'today' : 'board';
}

/* v6.56: «ينتظر قرارك»: الأقدم أولاً، مع علم المتأخر المنتظر قراراً */
/* v6.56: علم التأخر بحكم الصحة الممرَّر نفسه (healthOfItem في الصفحة) */
export function pendingDecisions(decisions = [], healthOf = bandHealth) {
  return decisions.filter(d => d && d.decision)
    .map(d => ({ ...d, lateFlag: healthOf(d) === 'late' }))
    .sort((a, b) => (b.decisionDays || 0) - (a.decisionDays || 0) || (b.lateFlag - a.lateFlag));
}

const noWorks = () => (activeFilter() ? 'لا أعمال في الفترة المختارة' : 'لا أعمال بعد');
/* v6.56: جملة الاختناق وحدها من نموذج المدار (تظهر دائماً، ولو وُجدت قرارات أو متأخرات) */
/* works: كما في councilLine؛ مجلس كل أعماله منتجات له أعمال، ومتأخره يُذكر وإن خلا المدار */
export function neckSentence(m, late = null, hidden = false, works = 0) {
  if (!m || (!m.items?.length && (hidden || !(Number(works) > 0)))) return hidden ? 'لا أعمال في مداره.' : noWorks() + '.';
  const n = m.neck;
  /* P1a: الجملة تبدأ بالمتأخر، ولا تقول «بلا اختناق» وفي المجلس عمل متأخر (late من الحكم الموحّد) */
  const nLate = hidden ? 0 : Number(late ?? m.late) || 0;
  const lead = nLate ? `${count(nLate, 'work')} ${agree(nLate, ['متأخر', 'متأخران', 'متأخرة', 'متأخراً'])}` : '';
  if (!n || !(n.max > 0)) {
    if (m.overWip?.length) return `${lead ? lead + '؛ ' : ''}${m.overWip.map(s => `«${s.name}»`).join(' و')} ${m.overWip.length > 1 ? 'تجاوزت' : 'تجاوز'} حدّ العمل الجاري.`;
    if (hidden) return 'لا عمل واقف في محطته.';
    return lead ? `${lead} عن الموعد.` : 'لا عمل متأخر ولا واقف في محطته.';
  }
  const label = ORBIT.stages.find(s => s.key === n.stage)?.label || n.stage;
  const where = m.neckSector ? ` لدى «${m.neckSector.name}»` : '';
  const body = neckBody({ ...n, total: n.total ?? n.days });
  return `${lead ? lead + '؛ ' : ''}العنق في «${label}»${where}: ${body}.`;
}

/* v6.56: اختناق كل مجلس: [{ council, model }] ← أسطر مرتبة بالأطول وقوفاً.
   v6.58 (NL-01): الترتيب بأطول وقوف فردي (neck.max) لا بالمجموع، فلا يتقدم المجلس الأكثر أعمالاً؛
   التعادل بالمجموع ثم الاسم */
export function bottlenecks(councils = []) {
  return councils.map(({ council, model, late = null, hidden = false, works = 0 }) => ({
    id: council.id, name: fixCouncilName(council.name_ar), icon: council.icon || '🏛',
    sentence: neckSentence(model, late, hidden, works), late: hidden ? 0 : Number(late ?? model?.late) || 0, days: model?.neck?.max || 0, total: model?.neck?.total ?? model?.neck?.days ?? 0
  })).sort((a, b) => b.days - a.days || b.total - a.total);
}

/* v6.56: تجميع الصحة الموحدة بالمحفظة.
   rows: [{ portfolio:{id,name_ar}, council?, health:'late'|'at_risk'|'on_track'|'noplan' }]
   التغطية «صحة X من Y» = ما له خطة (أي حكم غير «بلا خطة») من الإجمالي */
const HEALTH_KEYS = new Set(['late', 'at_risk', 'on_track', 'noplan']);
export function portfolioHealth(rows = []) {
  const by = new Map();
  for (const r of rows) {
    if (!r?.portfolio) continue;
    const k = String(r.portfolio.id);
    const a = by.get(k) || by.set(k, { id: k, name: r.portfolio.name_ar || r.portfolio.name || '', council: r.council || null,
      late: 0, at_risk: 0, on_track: 0, noplan: 0, total: 0, planned: 0 }).get(k);
    a.total++;
    /* v6.56: يُطبَّع الحكم مرة واحدة (غير المعروف/غير المعرّف ← noplan) فلا يتجاوز noplan+planned الإجمالي */
    const v = HEALTH_KEYS.has(r.health) ? r.health : 'noplan';
    a[v]++;
    if (v !== 'noplan') a.planned++;
  }
  return [...by.values()];
}

export const coverageText = (p) => `صحة ${p.planned} من ${p.total}`;

/* v6.56: «من ينزلق»: الأحوج للانتباه أولاً (المتأخر، ثم المعرّض، ثم ضعف التغطية)، ويُستبعد السليم تماماً */
export function rankPortfolios(list = [], n = 5) {
  const cov = (p) => p.total ? p.planned / p.total : 1;
  return list.filter(p => p.late || p.at_risk || p.planned < p.total)
    .sort((a, b) => b.late - a.late || b.at_risk - a.at_risk || cov(a) - cov(b) || b.total - a.total || a.name.localeCompare(b.name, 'ar'))
    .slice(0, n);
}

export const portfolioHref = (p) => '#portfolio?pf=' + encodeURIComponent(String(p.id));

/* v6.57: اتجاه أسبوعي على «اليوم»: لقطة لكل جهاز في localStorage ('mi_week_snap')
   بالأسبوع الحالي والسابق فقط، وسهم بجانب كل خانة مقارنةً بالأسبوع الماضي */
export const WEEK_SNAP_KEY = 'mi_week_snap';
/* R1: مفتاح لقطة الأسبوع بالمستوى؛ القمة = المفتاح القديم (توافق) */
export const weekSnapKey = (level = null) => level?.orgId ? `${WEEK_SNAP_KEY}:o=${level.orgId}${level.brandId ? ':b=' + level.brandId : ''}` : WEEK_SNAP_KEY;
/* أسبوع ISO (يبدأ الاثنين، والأسبوع الأول فيه أول خميس) بصيغة '2026-W49' */
export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear();
  const wk = Math.ceil(((d - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${String(wk).padStart(2, '0')}`;
}
/* المفاتيح التي الزيادة فيها سيئة؛ on_track الزيادة فيه جيدة؛ noplan محايد بقاعدة «الزيادة سيئة» أيضاً */
const UP_IS_GOOD = new Set(['on_track']);
const arDigits = (n) => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
/* trendOf: null بلا لقطة سابقة؛ وإلا {dir:'up'|'down'|'same', delta, good, text} */
export function trendOf(prev, cur, key) {
  const p = prev?.counts?.[key] ?? prev?.[key];
  const c = cur?.counts?.[key] ?? cur?.[key];
  if (typeof p !== 'number' || typeof c !== 'number') return null;
  const delta = c - p;
  if (!delta) return { dir: 'same', delta: 0, good: null, text: 'كما في الأسبوع الماضي' };
  const dir = delta > 0 ? 'up' : 'down';
  const good = UP_IS_GOOD.has(key) ? delta > 0 : delta < 0;
  return { dir, delta, good, text: `${delta > 0 ? 'أكثر' : 'أقل'} بـ ${arDigits(Math.abs(delta))} من الأسبوع الماضي` };
}
/* يدمج عدّ هذا الأسبوع في اللقطات ويعيد {snaps, prev}: يبقى الحالي والسابق فقط.
   P3: rule إصدار قاعدة الحكم؛ السابق المعدود بقاعدة أخرى يُترك منه ما يتبعها (المتأخر والمعرّض وعلى المسار)، كختم الملخص */
export function rollWeekSnap(stored, counts, week, rule = null) {
  const list = (Array.isArray(stored) ? stored : stored ? [stored] : [])
    .filter(s => s && typeof s.week === 'string' && s.counts);
  const older = list.filter(s => s.week < week).sort((a, b) => (a.week < b.week ? 1 : -1));
  const prev = older[0] || null;
  const snaps = [...(prev ? [prev] : []), { week, counts: { ...counts }, ...(rule ? { rule } : {}) }];
  if (!prev || !rule || prev.rule === rule) return { snaps, prev };
  const { decisions, noplan } = prev.counts;
  return { snaps, prev: { ...prev, counts: { decisions, noplan } } };
}
