import { resolveHome } from './hierarchy-model.js';
/**
 * orbit-model.js (v6.3)
 * طبقة الحساب الوحيدة للمدار — دوال نقية قابلة للاختبار (tests/orbit-model.test.mjs).
 * كل رقم يظهر في شاشة المدار يُشتق من هنا، وفق تعريفات القسم 5 في
 * docs/orbit/ORBIT_BRIEF_v2.md
 *
 * المستويات (شكل واحد يتكرر):
 *   all       → القطاعات = المجالس
 *   council   → القطاعات = محافظ المجلس
 *   portfolio → القطاعات = نماذج (مفاهيم) المحفظة
 */

import { ORBIT, stageKeys, finalStage } from './orbit-config.js';
import { delayOfWork, isLateWork, phasesLateOf, hasGeneralPlan, phasesSoonOf, delayRollup, DELAY, HEALTH_DEFAULTS } from './metrics.js';

/* v6.58 (RC-02، D-13): اليوم وفرق الأيام بتقويم الرياض (UTC+3 بلا توقيت صيفي).
   نسخة مطابقة لـriyadhToday/riyadhDay/dayDiff في js/dates.js، مضمّنة هنا لأن هذا الملف
   له توأم في supabase/functions/_shared لا يصل إلى js/dates.js. */
const DAY = 86400000;
const RIYADH_MS = 3 * 3600000;
const ymd = (t) => new Date(t + RIYADH_MS).toISOString().slice(0, 10);
export const riyadhTodayOf = (now = Date.now()) => ymd(now instanceof Date ? now.getTime() : Number(now));
const riyadhDayOf = (d) => {
  if (d == null || d === '') return '';
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const t = d instanceof Date ? d.getTime() : Date.parse(d);
  return isNaN(t) ? '' : ymd(t);
};

/* v6.58: أيام تقويمية بين يوم الرياض للتاريخ ويوم الرياض الآن (لا floor على 24 ساعة) */
export function daysSince(iso, now = Date.now()) {
  const a = riyadhDayOf(iso);
  if (!a) return 0;
  const diff = Math.round((Date.parse(riyadhTodayOf(now) + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
  return Math.max(0, diff || 0);
}

/* صياغة العدد مع «يوم» وفق قواعد العربية: يوم واحد، يومان، 3 أيام، 11 يوماً */
export function daysAr(n) {
  if (n === 0) return 'اليوم';
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومين';
  if (n <= 10) return `${n} أيام`;
  return `${n} يوماً`;
}

/* العدد مع المعدود: واحد، مثنى، 3 إلى 10 جمع، ومن 11 مفرد منصوب إن أُعطي (11 قراراً) */
export function countAr(n, [one, two, many, eleven]) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n > 10 && eleven) return `${n} ${eleven}`;
  return `${n} ${many}`;
}

export function ageBand(days) {
  if (days <= ORBIT.age.normal) return 'normal';
  if (days <= ORBIT.age.medium) return 'medium';
  return 'late';
}

/* v6.38: التأخير والصحة للأعمال المربوطة بخطة فقط، ومن الخطة نفسها:
   صحتها كما يحسبها المخطِّط (planHealth)، أو مهامها الحرجة المتأخرة.
   العمل بلا خطة «بلا خطة» لا «متأخر»، وأيام الوقوف تبقى معلومة لا حكماً.
   المهام العارضة لا تدخل هذا الحساب أبداً: المهام تبقى مهام. */
export function planBand(it) {
  /* v6.75 (DM-01/DM-02): الحكم من metrics.js، المصدر الواحد للتأخر في المجالس والمدار والموجز */
  const b = delayOfWork(it);
  if (b === DELAY.noplan) return 'noplan';
  if (b === DELAY.late) return 'late';
  if (b === DELAY.at_risk) return 'medium';
  return 'normal';   /* على المسار، أو موقوف (v6.64: الموقوف لا يُعدّ متأخراً) */
}
/* v6.55: التأخير حكم الخطة وحدها؛ انتظار القرار لا يُسقطه من عدّاد المتأخرة،
   فأخطر حالة (متأخرة وتنتظر قراراً) تُعدّ في الاثنين ويُرفع لها علَم مستقل */
export const isLate = isLateWork;
export const isLateAndDecision = (it) => !!it?.decision && isLate(it);

/* المحطة المسجّلة، أو تقدير من المراحل والخطة حين لا تُسجَّل */
export function resolveStage(item, phases = [], hasPlan = false) {
  const keys = stageKeys();
  if (keys.includes(item.orbit_stage)) return { stage: item.orbit_stage, estimated: false };
  /* التقدير بالموضع لا بالاسم، فيصمد أمام إعادة تسمية المحطات أو تغيير عددها:
     الأولى بداية، الثانية تخطيط، الوسطى تنفيذ، الأخيرة تسليم */
  let stage = keys[0];
  if (phases.length && phases.every(p => p.status === 'completed')) stage = keys[keys.length - 1];
  else if (phases.some(p => p.status === 'in_progress' || p.status === 'completed')) stage = keys[Math.floor(keys.length / 2)];
  else if (hasPlan || phases.length) stage = keys[1];
  return { stage, estimated: true };
}

/* إشارات الخطة من المخطِّط (قراءة فقط):
   آخر مَعلَم اكتمل وتاريخه، وعدد المهام الحرجة المتأخرة (إنذار مبكر) */
export function planSignals(plan, now = Date.now()) {
  const tasks = plan?.tasks || [];
  const today = riyadhTodayOf(now);   /* v6.58 (D-02): يوم الرياض لا UTC */
  let lastMilestone = null;
  let criticalLate = 0;
  tasks.forEach((t, i) => {
    const done = (t.percent || 0) >= 100;
    if (t.milestone && done) {
      const d = t.finish || t.start;
      if (d && (!lastMilestone || d > lastMilestone)) lastMilestone = d;
    }
    const isSummary = tasks[i + 1] && (tasks[i + 1].level || 0) > (t.level || 0);
    if (t.critical && !done && !isSummary && t.finish && t.finish < today) criticalLate++;
  });
  return { lastMilestone, criticalLate };
}

/* تحويل عنصر خام إلى مبادرة في القرص */
export function toInitiative(raw, ctx, now = Date.now()) {
  const { stage, estimated } = resolveStage(raw, ctx.phases || [], !!raw.planner_project_id);
  const decision = (raw.orbit_decision || '').trim() || null;
  const imp = Number(raw.orbit_importance);
  /* أيام الوقوف: منذ آخر تغيّر في المحطة أو آخر مَعلَم اكتمل في الخطة، أيهما أحدث.
     v6.58 (NL-02): الاحتياط created_at لا updated_at، فأي تعديل عادي لا يصفّر العدّاد */
  const sig = ctx.planSignal || null;
  const stageAt = raw.orbit_stage_at || raw.created_at || null;
  const since = sig?.lastMilestone && (!stageAt || new Date(sig.lastMilestone) > new Date(stageAt))
    ? sig.lastMilestone : stageAt;
  return {
    id: String(raw.id),
    name: raw.name || raw.name_ar || '',
    tb: ctx.tb,
    raw,
    sector: ctx.sector,
    council: ctx.council, portfolio: ctx.portfolio || null, concept: ctx.concept || null,
    stage, estimated,
    days: daysSince(since, now),
    lastMilestone: sig?.lastMilestone || null,
    criticalLate: sig?.criticalLate || 0,
    planHealth: ctx.planHealth || null,
    /* v6.75: مرحلة يدوية متأخرة تُحتسب كما في health-model وصفحة المجالس */
    phasesLate: phasesLateOf(ctx.phases || [], new Date(now + 3 * 3600e3).toISOString().slice(0, 10)),
    /* P3: تحكمه خطته العامة (منتج أو مبادرة)، فلا يحكمه المخطِّط في delayOfWork */
    general: hasGeneralPlan(ctx.tb, ctx.phases),
    /* R6: للعمل مراحل يدوية ← ليس «بلا خطة» في الموجز (تكافؤ verdictOf) */
    hasPhases: (ctx.phases || []).length > 0,
    /* R1: معلم مفتوح خلال riskDays ← «معرّض» (الموجز في الخادم بلا verdict) */
    phasesSoon: phasesSoonOf(ctx.phases || [], new Date(now + 3 * 3600e3).toISOString().slice(0, 10), new Date(now + 3 * 3600e3 + HEALTH_DEFAULTS.riskDays * 86400e3).toISOString().slice(0, 10)),
    importance: imp >= 1 && imp <= 3 ? imp : 2,
    decision,
    decisionDays: decision ? daysSince(raw.orbit_decision_at || raw.updated_at, now) : 0,
    planId: raw.planner_project_id || null
  };
}

/* عنق الزجاجة: المحطة ذات أعلى مجموع أيام وقوف، باستثناء ما ينتظر قراراً.
   التعادل: الأكثر أعمالاً، ثم الأسبق في التدفق (لأن المنبع يحبس ما بعده).
   v6.58 (L-01): total = المجموع (للترتيب فقط)، max = أطول وقوف فردي (للعرض)؛
   days باقٍ مرادفاً لـtotal توافقاً مع المستهلكين القدامى ولا يُعرض على أنه «أطول وقوف».
   v6.58 (G-17): المحطة المقدّرة لا تدخل العنق (تبقى معروضة موسومة «مقدّرة»). */
export const inNeck = (it, last = finalStage()) => !it.decision && !it.estimated && it.stage !== last;
export function bottleneck(items) {
  const keys = stageKeys(), last = finalStage();
  const acc = new Map(keys.map(k => [k, { stage: k, total: 0, days: 0, count: 0, max: 0 }]));
  for (const it of items) {
    if (!inNeck(it, last)) continue;
    const a = acc.get(it.stage); if (!a) continue;
    a.total += it.days; a.days = a.total; a.count++; a.max = Math.max(a.max, it.days);
  }
  const ranked = [...acc.values()].filter(a => a.count)
    .sort((x, y) => y.total - x.total || y.count - x.count
      || keys.indexOf(x.stage) - keys.indexOf(y.stage));
  return ranked[0] || null;
}

/* بناء نموذج القرص لمستوى معيّن.
   filter (اختياري، v6.14): دالة تُبقي المبادرات المطابقة فقط في القرص والقوائم والعنق.
   حِمل القطاع (حدّ العمل الجاري) يُحسب دائماً على الكل، لأنه قيد حقيقي لا يتغير بالفلترة. */
/* v6.58 (G-11): حدّ العمل للمحفظة: wb_portfolios.wip_limit ثم حدّ المجلس ثم الافتراضي */
const validWip = (v) => { const n = Number(v); return v != null && v !== '' && Number.isInteger(n) && n >= 1 && n <= 50 ? n : null; };
export const wipOf = (pfWip, councilWip) => validWip(pfWip) ?? validWip(councilWip) ?? ORBIT.wipDefault;

/* L1: opts.verdictOf(raw, tb) (اختياري) يختم على كل عمل الحكم الموحّد (health-model.verdictOf)،
   فيحسب delayRollup والعدّادات بالحكم نفسه في القيادة والتشغيل؛ بلاه (الخادم) فمن إشارات الخطة */
export function buildOrbit(store, level, now = Date.now(), filter = null, { verdictOf = null } = {}) {
  const councils = store.councils;
  let items = [];
  const sectors = new Map();
  const addSector = (s) => { if (!sectors.has(s.id)) sectors.set(s.id, { ...s, open: 0 }); return s.id; };

  const seen = new Set();
  const scopeIds = level.type === 'all' ? (level.councilIds ?? councils.map(c => c.id)) : [level.councilId];
  for (const cid of scopeIds) {
    const council = councils.find(c => c.id === cid);
    if (!council) continue;
    const s = store.scopeFor(cid, undefined, { archived: !!store.includeArchived });   /* v6.64: «يشمل المؤرشف» */
    const conceptById = new Map((s.concepts || []).map(c => [String(c.id), c]));
    const pfById = new Map((s.portfolios || []).map(p => [String(p.id), p]));
    const phasesBy = new Map();
    for (const p of s.project_phases || []) {
      const k = String(p.item_id);
      (phasesBy.get(k) || phasesBy.set(k, []).get(k)).push(p);
    }

    if (level.type === 'all') {
      addSector({ id: council.id, name: council.name_ar, icon: council.icon || '🏛',
        color: council.color || '#8B6914', wip: council.wip_limit || ORBIT.wipDefault,
        drill: { type: 'council', councilId: council.id } });
    } else if (level.type === 'council') {
      [...pfById.values()].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).forEach(pf =>
        addSector({ id: String(pf.id), name: pf.name_ar, icon: '🗂', color: pf.color || council.color || '#8B6914',
          wip: wipOf(pf.wip_limit, council.wip_limit), drill: { type: 'portfolio', councilId: cid, portfolioId: String(pf.id) } }));
    } else {
      (s.concepts || []).filter(c => c.is_active !== false && String(c.portfolio_id) === String(level.portfolioId))
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        .forEach(c => addSector({ id: String(c.id), name: c.name, icon: '💡',
          color: pfById.get(String(level.portfolioId))?.color || council.color || '#8B6914',
          wip: ORBIT.wipDefault, drill: null }));
    }

    for (const tb of ORBIT.kinds) {
      for (const raw of s[tb] || []) {
        if (raw.is_active === false) continue;
        /* موطن واحد للتصفية والتجميع والتفاصيل، بما فيه تجاوز المنتج الأب. */
        const { conceptId, portfolioId: pfId } = resolveHome(raw, s);
        if (level.type === 'all' && level.portfolioId && pfId !== String(level.portfolioId)) continue;
        const concept = conceptById.get(conceptId) || null;
        const portfolio = pfId ? pfById.get(pfId) || null : null;
        let sector;
        if (seen.has(String(raw.id))) continue;   /* عنصر محوَّل لمحفظة مجلس آخر يُحسب مرة واحدة */
        seen.add(String(raw.id));
        if (level.type === 'all') sector = council.id;
        else if (level.type === 'council') {
          sector = pfId && sectors.has(pfId) ? pfId : addSector({ id: '_uncat', name: 'غير مصنف', icon: '▫️', color: '#888780',
            wip: ORBIT.wipDefault, drill: null });
        } else {
          if (pfId !== String(level.portfolioId)) continue;
          sector = concept ? String(concept.id)
            : addSector({ id: '_loose', name: 'بلا نموذج', icon: '▫️', color: '#888780', wip: ORBIT.wipDefault, drill: null });
          if (!sectors.has(sector)) addSector({ id: sector, name: concept?.name || '', icon: '💡',
            color: council.color || '#8B6914', wip: ORBIT.wipDefault, drill: null });
        }
        items.push(toInitiative(raw, { tb, sector, council, portfolio, concept,
          phases: phasesBy.get(String(raw.id)) || [],
          planSignal: raw.planner_project_id ? store.planSignals?.get(String(raw.planner_project_id)) : null,
          planHealth: raw.planner_project_id ? store.plans?.get?.(String(raw.planner_project_id))?.health || null : null }, now));
        /* v6.64: الموقوف يظهر بشارة وخارج عدّاد المتأخر */
        if (store.life?.isPaused?.(tb, raw)) items[items.length - 1].paused = true;
        if (store.includeArchived && store.life && !store.life.isLive(tb, raw)) items[items.length - 1].archived = true;
        if (verdictOf) items[items.length - 1].verdict = verdictOf(raw, tb);
      }
    }
  }

  const last = finalStage();
  for (const it of items) if (it.stage !== last) sectors.get(it.sector).open++;
  const total = items.length;
  if (filter) items = items.filter(filter);
  const sectorList = [...sectors.values()];
  const decisions = items.filter(i => i.decision).sort((a, b) => b.decisionDays - a.decisionDays);
  const longest = items.filter(i => !i.decision && i.stage !== last)
    .sort((a, b) => b.days - a.days).slice(0, 7);
  const neck = bottleneck(items);
  let neckSector = null;
  if (neck) {
    const by = new Map();
    for (const it of items) if (inNeck(it, last) && it.stage === neck.stage) by.set(it.sector, (by.get(it.sector) || 0) + it.days);
    const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
    neckSector = top ? sectorList.find(s => s.id === top[0]) : null;
  }
  return {
    level, sectors: sectorList, items, total, filtered: !!filter, decisions, longest, neck, neckSector,
    estimated: items.filter(i => i.estimated && i.stage !== last).length,
    overWip: sectorList.filter(s => s.open > s.wip),
    late: delayRollup(items, { finalStage: last }).late,   /* v6.75: العدّاد الموحّد (metrics.js) */
    lateAndDecision: items.filter(i => i.stage !== last && isLateAndDecision(i)).length,
    noPlan: items.filter(i => i.stage !== last && !i.planId).length
  };
}

/* v6.58: جسم جملة العنق (مشترك مع «اليوم»): «أطول وقوف» = max دائماً لا المجموع */
export const WORK = ['عمل', 'عملان', 'أعمال', 'عملاً'];
export function neckBody(n) {
  if (n.count === 1) return `عمل واحد واقف ${daysAr(n.max)}`;
  return `${countAr(n.count, WORK)} بمتوسط وقوف ${daysAr(Math.round(n.total / n.count))}، أقدمها ${daysAr(n.max)}`;
}

/* جملة حركة العمل في المحطات (القرارات، العنق، حدّ العمل): وصف ثانوي لا حكم.
   P1a: الحكم من execVerdict وحدها (exec-summary-model.js)؛ وبلا ما يُقال ← '' (لا «بلا اختناق ظاهر» وفي النطاق متأخر) */
export function flowSentence(m, isOwner = true) {
  const stageLabel = (k) => ORBIT.stages.find(s => s.key === k)?.label || k;
  /* v6.58 (L-04): «عمل/أعمال» للعدّ المختلط، و«مبادرة/مشروع» شارة نوع فقط */
  if (!m.items.length) return m.filtered ? 'لا أعمال تطابق الفلاتر الحالية.' : 'لا أعمال في هذا المستوى بعد.';
  const parts = [];
  if (m.decisions.length) {
    const who = isOwner ? 'تنتظرك' : 'تنتظر قرار منظومة قيمة';
    parts.push(`${countAr(m.decisions.length, ['قرار واحد', 'قراران', 'قرارات', 'قراراً'])} ${who}، أقدمها ${m.decisions[0].decisionDays ? 'منذ ' + daysAr(m.decisions[0].decisionDays) : 'من اليوم'}`
      /* v6.55: المتأخر المنتظر قراراً يُسمّى صراحة لأنه أخطر ما في القائمة */
      + (m.lateAndDecision ? `، ${m.lateAndDecision === 1 ? 'منها واحدة متأخرة' : `منها ${m.lateAndDecision} متأخرة`}` : ''));
  }
  if (m.neck && m.neck.max > 0) {
    /* v6.14: المتوسط والأقدم يُقرآن أسرع من مجموع الأيام */
    parts.push(`العنق في «${stageLabel(m.neck.stage)}»${m.neckSector ? ` لدى «${m.neckSector.name}»` : ''}: ` + neckBody(m.neck));
  }
  if (m.overWip.length) parts.push(`${m.overWip.map(s => `«${s.name}»`).join(' و')} ${m.overWip.length > 1 ? 'تجاوزت' : 'تجاوز'} حدّ العمل الجاري`);
  if (!parts.length) return '';
  return parts.join('. ') + '.';
}

/* الخطوات الثلاث التالية من خطة المخطِّط:
   أول ثلاث مهام غير مكتملة، المسار الحرج أولاً ثم أقرب تاريخ بدء. */
export function nextSteps(plan, n = 3) {
  const tasks = plan?.tasks || [];
  const leaf = tasks.filter((t, i) => !(tasks[i + 1] && (tasks[i + 1].level || 0) > (t.level || 0)));
  return leaf.filter(t => (t.percent || 0) < 100)
    .sort((a, b) => (b.critical ? 1 : 0) - (a.critical ? 1 : 0)
      || String(a.start || '9999').localeCompare(String(b.start || '9999')))
    .slice(0, n);
}

/* وضع الاجتماع: شريحة لكل قطاع بمؤشراته وعنقه وقراراته وأطول وقوفه.
   القطاعات الفارغة تُطوى في الآخر حتى لا تضيع وقت الاجتماع. */
export function meetingSlides(m) {
  const last = finalStage();
  const slides = m.sectors.map(s => {
    const items = m.items.filter(i => i.sector === s.id);
    const open = items.filter(i => i.stage !== last);
    return {
      sector: s,
      total: items.length,
      open: open.length,
      overWip: open.length > s.wip,
      late: delayRollup(open, { finalStage: last }).late,
      lateAndDecision: open.filter(isLateAndDecision).length,
      criticalLate: items.reduce((a, i) => a + (i.criticalLate || 0), 0),
      neck: bottleneck(items),
      decisions: items.filter(i => i.decision).sort((a, b) => b.decisionDays - a.decisionDays),
      longest: open.filter(i => !i.decision).sort((a, b) => b.days - a.days).slice(0, 3)
    };
  });
  return [...slides.filter(x => x.total), ...slides.filter(x => !x.total)];
}

/* ─── CC-4: هندسة القرص (نقية، نُقلت من views/orbit.js بلا تغيير سلوك) ─── */
export const polar = (r, a) => [r * Math.sin(a), -r * Math.cos(a)];
export function arcPath(r1, r2, a1, a2) {
  const [x1, y1] = polar(r2, a1), [x2, y2] = polar(r2, a2);
  const [x3, y3] = polar(r1, a2), [x4, y4] = polar(r1, a1);
  const large = a2 - a1 > Math.PI ? 1 : 0;
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${r2} ${r2} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} `
       + `L${x3.toFixed(1)} ${y3.toFixed(1)} A${r1} ${r1} 0 ${large} 0 ${x4.toFixed(1)} ${y4.toFixed(1)}Z`;
}
/* v6.14: زاوية القطاع بحجم مبادراته، والقطاع الفارغ شريحة رفيعة لا نصف القرص */
export function sectorAngles(m) {
  const n = m.sectors.length;
  if (!n) return [];
  const count = new Map(m.sectors.map(s => [s.id, 0]));
  for (const it of m.items) count.set(it.sector, (count.get(it.sector) || 0) + 1);
  const total = m.items.length;
  const minShare = n === 1 ? 1 : Math.min(0.12, 0.5 / n);
  const raw = m.sectors.map(s => total ? Math.max(count.get(s.id) / total, minShare) : 1 / n);
  const sum = raw.reduce((a, b) => a + b, 0);
  let a = 0;
  return raw.map(r => { const a1 = a; a += (r / sum) * 2 * Math.PI; return [a1, a]; });
}
export const trimText = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
