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

const DAY = 86400000;

export function daysSince(iso, now = Date.now()) {
  if (!iso) return 0;
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY));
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
  if (!it?.planId) return 'noplan';
  if (it.criticalLate || it.planHealth === 'late') return 'late';
  if (it.planHealth === 'at_risk') return 'medium';
  return 'normal';
}
/* v6.55: التأخير حكم الخطة وحدها؛ انتظار القرار لا يُسقطه من عدّاد المتأخرة،
   فأخطر حالة (متأخرة وتنتظر قراراً) تُعدّ في الاثنين ويُرفع لها علَم مستقل */
export const isLate = (it) => planBand(it) === 'late';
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
  const today = new Date(now).toISOString().slice(0, 10);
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
  /* أيام الوقوف: منذ آخر تغيّر في المحطة أو آخر مَعلَم اكتمل في الخطة، أيهما أحدث */
  const sig = ctx.planSignal || null;
  const stageAt = raw.orbit_stage_at || raw.updated_at || raw.created_at;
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
    importance: imp >= 1 && imp <= 3 ? imp : 2,
    decision,
    decisionDays: decision ? daysSince(raw.orbit_decision_at || raw.updated_at, now) : 0,
    planId: raw.planner_project_id || null
  };
}

/* عنق الزجاجة: المحطة ذات أعلى مجموع أيام وقوف، باستثناء ما ينتظر قراراً.
   التعادل: الأكثر مبادرات، ثم الأسبق في التدفق (لأن المنبع يحبس ما بعده). */
export function bottleneck(items) {
  const keys = stageKeys(), last = finalStage();
  const acc = new Map(keys.map(k => [k, { stage: k, days: 0, count: 0, max: 0 }]));
  for (const it of items) {
    if (it.decision || it.stage === last) continue;
    const a = acc.get(it.stage); a.days += it.days; a.count++; a.max = Math.max(a.max, it.days);
  }
  const ranked = [...acc.values()].filter(a => a.count)
    .sort((x, y) => y.days - x.days || y.count - x.count
      || keys.indexOf(x.stage) - keys.indexOf(y.stage));
  return ranked[0] || null;
}

/* بناء نموذج القرص لمستوى معيّن.
   filter (اختياري، v6.14): دالة تُبقي المبادرات المطابقة فقط في القرص والقوائم والعنق.
   حِمل القطاع (حدّ العمل الجاري) يُحسب دائماً على الكل، لأنه قيد حقيقي لا يتغير بالفلترة. */
export function buildOrbit(store, level, now = Date.now(), filter = null) {
  const councils = store.councils;
  let items = [];
  const sectors = new Map();
  const addSector = (s) => { if (!sectors.has(s.id)) sectors.set(s.id, { ...s, open: 0 }); return s.id; };

  const seen = new Set();
  const scopeIds = level.type === 'all' ? councils.map(c => c.id) : [level.councilId];
  for (const cid of scopeIds) {
    const council = councils.find(c => c.id === cid);
    if (!council) continue;
    const s = store.scopeFor(cid);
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
          wip: ORBIT.wipDefault, drill: { type: 'portfolio', councilId: cid, portfolioId: String(pf.id) } }));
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
        const concept = conceptById.get(String(raw.parent_id)) || null;
        const pfId = raw.portfolio_override_id ? String(raw.portfolio_override_id)
                   : (concept?.portfolio_id ? String(concept.portfolio_id) : null);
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
    for (const it of items) if (!it.decision && it.stage === neck.stage) by.set(it.sector, (by.get(it.sector) || 0) + it.days);
    const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
    neckSector = top ? sectorList.find(s => s.id === top[0]) : null;
  }
  return {
    level, sectors: sectorList, items, total, filtered: !!filter, decisions, longest, neck, neckSector,
    overWip: sectorList.filter(s => s.open > s.wip),
    late: items.filter(i => i.stage !== last && isLate(i)).length,
    lateAndDecision: items.filter(i => i.stage !== last && isLateAndDecision(i)).length,
    noPlan: items.filter(i => i.stage !== last && !i.planId).length
  };
}

/* جملة الحكم أعلى الصفحة */
export function verdict(m, isOwner = true) {
  const stageLabel = (k) => ORBIT.stages.find(s => s.key === k)?.label || k;
  if (!m.items.length) return m.filtered ? 'لا مبادرات تطابق الفلاتر الحالية.' : 'لا مبادرات في هذا المستوى بعد.';
  const parts = [];
  if (m.decisions.length) {
    const who = isOwner ? 'تنتظرك' : 'تنتظر قرار المكتب الأم';
    parts.push(`${countAr(m.decisions.length, ['قرار واحد', 'قراران', 'قرارات', 'قراراً'])} ${who}، أقدمها ${m.decisions[0].decisionDays ? 'منذ ' + daysAr(m.decisions[0].decisionDays) : 'من اليوم'}`
      /* v6.55: المتأخر المنتظر قراراً يُسمّى صراحة لأنه أخطر ما في القائمة */
      + (m.lateAndDecision ? `، ${m.lateAndDecision === 1 ? 'منها واحدة متأخرة عن خطتها' : `منها ${m.lateAndDecision} متأخرة عن خطتها`}` : ''));
  }
  if (m.neck && m.neck.days > 0) {
    /* v6.14: المتوسط والأقدم يُقرآن أسرع من مجموع الأيام */
    const n = m.neck.count, avg = Math.round(m.neck.days / n);
    parts.push(`العنق في «${stageLabel(m.neck.stage)}»${m.neckSector ? ` لدى «${m.neckSector.name}»` : ''}: `
      + (n === 1 ? `مبادرة واقفة ${daysAr(m.neck.days)}` : `${countAr(n, ['مبادرة', 'مبادرتان', 'مبادرات', 'مبادرة'])} بمتوسط وقوف ${daysAr(avg)}، أقدمها ${daysAr(m.neck.max)}`));
  }
  if (m.overWip.length) parts.push(`${m.overWip.map(s => `«${s.name}»`).join(' و')} ${m.overWip.length > 1 ? 'تجاوزت' : 'تجاوز'} حدّ العمل الجاري`);
  if (!parts.length) return 'المحفظة تتحرك بلا اختناق ظاهر.';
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
      late: open.filter(isLate).length,
      lateAndDecision: open.filter(isLateAndDecision).length,
      criticalLate: items.reduce((a, i) => a + (i.criticalLate || 0), 0),
      neck: bottleneck(items),
      decisions: items.filter(i => i.decision).sort((a, b) => b.decisionDays - a.decisionDays),
      longest: open.filter(i => !i.decision).sort((a, b) => b.days - a.days).slice(0, 3)
    };
  });
  return [...slides.filter(x => x.total), ...slides.filter(x => !x.total)];
}
