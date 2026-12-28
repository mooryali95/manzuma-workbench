/**
 * work-page-model.js (P3): نموذج صفحة المنتج والمبادرة، نقي بلا DOM.
 * «الجاهز» و«المتبقي» و«المتأخر» صفوف مسماة من مصادرها كلها، والعدد طول القائمة نفسها فلا يختلفان.
 *   • الخطة العامة: مراحل العمل ومعالمه، والأعمال تحته، وتكليفات قراراته، والمهام المربوطة به التي يحق لك رؤيتها (وبلا v6_115 مهامك وحدها).
 *   • خطة المخطِّط (planSplit): في الثلاثة حين يحكم المخطِّط، وفي «المتأخر» وحده حين تحكم الخطة العامة.
 */
import { judgeOf, verdictOf, verdictReason, overduePhase, phaseDay, isDone, HEALTH_LABEL } from './health-model.js';
import { planSplit } from './plan-phases.js';
import { openActionRows, visibleTasksOn, isWriter, sharingOn, dueOf, isLateTask } from './task-core.js';
import { isPrivate, fromText } from './task-share.js';
import { resolveHome } from './hierarchy-model.js';
import { isCancelled } from './close-model.js';
import { gregorian, dualDate, dayDiff, riyadhToday, riyadhDay } from './dates.js';
import { forDays } from './ar.js';

const S = (v) => (v == null ? '' : String(v));

/* الخطة العامة: مراحل العمل ومعالمه المسجّلة هنا، من كل البيانات (لا المجلس الحالي وحده) وبترتيبها.
   لا phasesOfProject: تلك تعيد مراحل المخطِّط متى وصلت خطته */
export const generalPhases = (store, itemId) => (store?.full?.project_phases || store?.state?.project_phases || [])
  .filter(p => p && !p.deleted_at && S(p.item_id) === S(itemId))
  .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

/* الأعمال المباشرة تحت المنتج: الحية وحدها، ومعها المغلقة والملغاة ← [{ tb, raw }] */
export function directWorks(store, productId) {
  const full = store.full || {};
  return ['initiatives', 'projects'].flatMap(tb => (full[tb] || [])
    .filter(r => r && r.is_active !== false && (store.life?.isLive?.(tb, r) ?? !r.deleted_at) && resolveHome(r, full).directProductId === S(productId))
    .map(raw => ({ tb, raw })));
}

/* حال خطة المخطِّط: none بلا ربط · ready وصلت · loading تُحمّل · absent لم تصل */
export function plannerStateOf(store, item, online = globalThis.navigator?.onLine !== false) {
  if (!item?.planner_project_id) return 'none';
  if (store.planDataOf?.(item)) return 'ready';
  return !store.adapter?.getPlans || store.planData || store._planDataFail || !online ? 'absent' : 'loading';
}

const date = (d) => ({ text: gregorian(d), title: dualDate(d) });
const join = (...a) => a.filter(Boolean).join(' · ');
const LATE = { phase: 'متأخرة', milestone: 'متأخر', task: 'متأخرة', action: 'متأخر' };
export const KIND_WORD = { phase: 'مرحلة', milestone: 'معلم', initiative: 'مبادرة', project: 'مشروع', action: 'تكليف', task: 'مهمة' };

/* صف واحد: { key, kind, name, small, title, slot, days, at, own, raw } */
export function phaseRow(p, today) {
  const kind = p.is_milestone ? 'milestone' : 'phase', day = phaseDay(p), late = overduePhase(p, today), done = isDone(p);
  const days = late ? dayDiff(day, today) : 0, start = S(p.start_date).slice(0, 10), started = p.status === 'in_progress';
  const small = done ? (p.is_milestone ? 'تحقّق' : 'اكتملت') : late ? `${LATE[kind]} ${forDays(days)}`
    : p.is_milestone ? (day ? gregorian(day) : 'بلا موعد')
    : p.status === 'blocked' ? 'متعثرة'
    : started ? `جارية${p.end_date ? ` · تنتهي ${gregorian(p.end_date)}` : ' · بلا موعد'}`
    : `لم تبدأ${!start ? ' · بلا موعد' : start < today ? ` · كان بدؤها ${gregorian(start)}` : ` · تبدأ ${gregorian(start)}`}`;
  return { key: 'phase:' + p.id, id: S(p.id), kind, name: p.name_ar || p.name || 'بلا اسم', small: join(small, p.plan_state === 'proposed' && 'مقترح'),
    title: day ? date(day).title : '', slot: done ? 'ready' : late ? 'late' : 'left', days, at: day || null, raw: p };
}
/* ctx { full, me }: مع v6_115 القفل لما لا يراه غيري وحده، و«من: الكاتب» لما كتبه غيري */
export function taskRow(t, today, { full = null, me = null } = {}) {
  const due = dueOf(t), late = isLateTask(t, today), days = late ? dayDiff(due, today) : 0;
  return { key: 'task:' + t.id, id: S(t.id), kind: 'task', name: t.title || 'بلا عنوان', own: true, lock: !sharingOn(full) || (isWriter(t, me) && isPrivate(full, t)), raw: t, days, at: due || null,
    small: t.done ? 'أُنجزت' : join(late ? `${LATE.task} ${forDays(days)}` : due ? gregorian(due) : 'بلا موعد', t.assignee, fromText(full, t, me)), title: due ? dualDate(due) : '',
    slot: t.done ? 'ready' : late ? 'late' : 'left' };
}
function actionRow(a, today) {
  const due = dueOf(a), late = !!due && due < today, days = late ? dayDiff(due, today) : 0;
  return { key: 'action:' + a.decisionId, id: S(a.decisionId), kind: 'action', name: a.title, raw: a, days, at: due || null, title: due ? dualDate(due) : '',
    small: join(late ? `${LATE.action} ${forDays(days)}` : due ? gregorian(due) : 'بلا موعد', a.assignee), slot: late ? 'late' : 'left' };
}
function workRow(store, { tb, raw: r }, today) {
  const kind = tb === 'projects' ? 'project' : 'initiative', done = isDone(r), v = done ? '' : verdictOf(store, r, today), late = v === 'late';
  const why = late ? verdictReason(store, r, today) : null, closed = riyadhDay(r.closed_at);
  return { key: 'work:' + r.id, id: S(r.id), kind, name: r.name || 'بلا اسم', raw: r, days: why?.days ?? why?.oldest ?? why?.ended ?? 0, at: null, title: closed ? dualDate(closed) : '',
    small: done ? (closed ? `أُغلق في ${gregorian(closed)}` : kind === 'initiative' ? 'اكتملت' : 'اكتمل') : late ? why.text || HEALTH_LABEL.late : HEALTH_LABEL[v] || HEALTH_LABEL.noplan,
    slot: done ? 'ready' : late ? 'late' : 'left' };
}
/* صف من خطة المخطِّط: للعرض وحده، يُنجَز في خطته */
export function planRow(t, slot) {
  const kind = t.milestone ? 'milestone' : t.stage ? 'phase' : 'task';
  return { key: 'plan:' + t.id, id: t.id, kind, name: t.name, plan: true, slot, days: t.daysLate, at: t.finish, title: t.finish ? dualDate(t.finish) : '',
    small: slot === 'ready' ? (t.milestone ? 'تحقّق' : 'اكتملت')
      : join(slot === 'late' ? `${LATE[kind]} ${forDays(t.daysLate)}` : t.finish ? gregorian(t.finish) : 'بلا موعد', slot === 'left' && t.percent > 0 && `${Math.round(t.percent)}%`, t.owner, t.critical && 'حرجة') };
}

/* الترتيب: المؤرّخ بأقربه، وبعده ما بلا موعد (الأحدث أولاً) */
const newest = (a, b) => S(b.raw?.created_at).localeCompare(S(a.raw?.created_at));
const nearest = (a, b) => (a.at && b.at ? a.at.localeCompare(b.at) : a.at ? -1 : b.at ? 1 : newest(a, b));
const doneAt = (r) => S(r.raw?.done_at || r.raw?.closed_at || r.at || r.raw?.updated_at);

const NOTE = {
  general: 'الحكم أعلاه من مراحل الخطة العامة ومعالمها؛ وهذه متابعات لا تغيّره.',
  planner: 'الحكم أعلاه من خطة المخطِّط؛ وهذه متابعات لا تغيّره.',
  none: 'لا خطة يُحكم بها على هذا العمل بعد؛ وهذه متابعات تحته.',
  done: 'العمل منجز؛ وهذه بقيت تحته ولم تكتمل.',
  paused: 'العمل موقوف فلا يُحكم عليه بالتأخر؛ وهذه متابعات تحته.'
};

/**
 * workSlots(store, item, { today, me, added }) →
 *   { ready, left, late: { rows, plan, n } , judge, planner, pct, note, empty, cancelled, steps: { done, total }, tasks }
 * n: العدد المعروض، أو null حين لا يُعرف بعد (خطة المخطِّط لم تصل ولا متأخر غيرها). added: مهام أضيفت في هذه الزيارة، تتقدّم «المتبقي».
 */
export function workSlots(store, item, { today = riyadhToday(), added = [], online } = {}) {
  const phases = generalPhases(store, item.id).map(p => phaseRow(p, today));
  const kids = directWorks(store, item.id).filter(({ raw }) => !isCancelled(raw) || raw.closed_at).map(w => workRow(store, w, today));
  const actions = openActionRows(store.full?.decisions, Date.parse(today + 'T12:00:00+03:00')).filter(a => S(a.link_id) === S(item.id)).map(a => actionRow(a, today));
  const tasks = store.tasksEnabled ? visibleTasksOn(store.full, item.id, store.myUserId).map(t => taskRow(t, today, { full: store.full, me: store.myUserId })) : [];
  const judge = judgeOf(store, item), planner = plannerStateOf(store, item, online);
  const split = planner === 'ready' ? planSplit(store.planDataOf(item), today) : { ready: [], late: [], left: [] };
  const plan = (slot, on) => (on ? split[slot].map(t => planRow(t, slot)) : []);
  const at = (slot, ...lists) => lists.flat().filter(r => r.slot === slot), isNew = new Set(added.map(S)), fresh = (r) => r.own && isNew.has(r.id);
  const own = at('left', tasks, actions, phases).sort(nearest);
  const out = {
    ready: { rows: at('ready', phases, kids, tasks).sort((a, b) => doneAt(b).localeCompare(doneAt(a))), plan: plan('ready', judge !== 'general').sort((a, b) => S(b.at).localeCompare(S(a.at))) },
    left: { rows: [...own.filter(fresh), ...own.filter(r => !fresh(r)), ...at('left', kids)], plan: plan('left', judge !== 'general').sort(nearest) },
    late: { rows: at('late', phases, kids, actions, tasks).sort((a, b) => b.days - a.days), plan: plan('late', true) }
  };
  for (const s of Object.values(out)) { s.n = s.rows.length + s.plan.length; for (const r of s.rows) if (fresh(r)) r.fresh = true; }
  const waiting = planner === 'loading' || planner === 'absent', total = out.ready.n + out.left.n + out.late.n;
  const overall = store.planOf?.(item)?.overall_pct, pct = item.planner_project_id && Number.isFinite(Number(overall ?? NaN)) ? Math.round(Number(overall)) : null;
  const verdict = isDone(item) ? 'done' : verdictOf(store, item, today);
  const cause = judge === 'planner' && verdict === 'at_risk' && split.late.some(t => !t.milestone);   /* المهام الفائتة نفسها سبب الحكم */
  const why = verdict === 'done' || verdict === 'paused' ? verdict : judge === 'phases' ? 'general' : judge;
  return {
    ...out, late: { ...out.late, n: waiting && !out.late.n ? null : out.late.n },
    judge, planner, pct, verdict, planDone: split.ready.length,
    note: verdict !== 'late' && out.late.n && !cause ? NOTE[why] : '',
    empty: !total && !item.planner_project_id, cancelled: isCancelled(item) && !item.closed_at,
    steps: { done: phases.filter(p => p.slot === 'ready').length, total: phases.length }, tasks: tasks.filter(r => r.lock).length   /* ما لا يراه غيري */
  };
}

/* نص القائمة الفارغة. لا «لم يكتمل شيء» والمخطِّط يقول إن شيئاً أُنجز */
export function emptyText(slot, m) {
  if (slot === 'left') return 'لا شيء متبقٍّ.';
  if (slot === 'late') return m.planner === 'loading' || m.planner === 'absent' ? '' : 'لا شيء متأخر.';
  if (!(m.pct > 0)) return 'لم يكتمل شيء بعد.';
  return m.planDone || m.planner !== 'ready' ? `لم يكتمل شيء في الخطة العامة بعد؛ والـ${m.pct}% إنجاز خطة المخطِّط.` : `لا مهمة مكتملة في المخطِّط بعد؛ والـ${m.pct}% إنجاز جزئي.`;
}
export const plannerText = (state) => (state === 'loading' ? 'تُحمّل مهام المخطِّط…' : state === 'absent' ? 'لم تصل مهام المخطِّط؛ افتح الخطة لتراها.' : '');

/* ما يظهر قبل «أظهر الباقي»، والمضاف في هذه الزيارة ظاهر دائماً */
export const LIMITS = { late: [5, 3], left: [4, 3], ready: [3, 3] };
export function shownRows(rows, slot, { narrow = false, all = false } = {}) {
  const n = LIMITS[slot][narrow ? 1 : 0];
  return all ? rows : rows.filter((r, i) => i < n || r.fresh);
}
