import { Engine } from './scheduler.js';
import { combine, pctOf } from './progress.js';

/* ============================================================
   ENGINE/PLAN SUMMARY — ما تنشره الخطةُ للخطة الماستر
   ------------------------------------------------------------
   الماستر يقرأ الخلاصة لا التفاصيل: شكلٌ ثابت يكتبه التطبيق عند كلّ
   حفظ، فلا يحتاج الماستر صلاحيةً على الخطة كاملة، ولا صيغةً بين
   الأوراق تنكسر حين يُدرَج عمود (درسُ سمارت شيت).

   ما يُنشر: التواريخ، والنسبة بالقاعدة الموحّدة، وحالة الصحة، ومراحل
   المستوى الأول كما بناها صاحبها، والمعالم.
   وما لا يُنشر أبداً: المهامّ والموارد والتعليقات والتكاليف والملاحظات.

   نقيّ: يأخذ وثيقةً ويوماً، ويُعيد كائناً. الوثيقةُ الواردة لا تُمَسّ —
   الجدولةُ على نسخة.
   ============================================================ */

export const SUMMARY_VERSION = 1;

/* أيامٌ يُعَدّ بعدها البندُ الذي لم يبدأ «معرَّضاً» */
const AT_RISK_GRACE_DAYS = 0;

const iso = d => (d ? Engine.fmtISO(d) : null);

/* ============================================================
   حالةُ الصحة — ثلاثُ قيمٍ تُقرأ بنظرة
   ------------------------------------------------------------
   • late     — بندٌ غير مكتمل انقضت نهايتُه.
   • at_risk  — بندٌ حرجٌ حلّت بدايتُه ولم يبدأ.
   • on_track — ما سوى ذلك.
   والمعالمُ تُحسب كالبنود: معلَمٌ فات موعدُه ولم يتحقّق متأخّر.
   ============================================================ */
export function healthOf(tasks, today){
  const t0 = Engine.startOfDay(today);
  let late = false, risk = false;
  (tasks || []).forEach(t => {
    if (t.isSummary || !t._finish) return;
    const p = pctOf(t);
    if (p >= 100) return;
    if (Engine.startOfDay(t._finish) < t0) late = true;
    else if (t._critical && p === 0 && t._start &&
             Engine.addCalDays(Engine.startOfDay(t._start), AT_RISK_GRACE_DAYS) < t0) risk = true;
  });
  return late ? 'late' : (risk ? 'at_risk' : 'on_track');
}

/* الجدولةُ على نسخةٍ — كما يفعل السطحُ البرمجيّ (api.js) */
function scheduledCopy(doc){
  const tasks = (doc.tasks || []).map(t => ({ ...t, deps: (t.deps || []).map(d => ({ ...d })) }));
  const cal = doc.calendar || { weekendDays: [5, 6], holidays: [] };
  Engine.configureCalendar(cal);
  Engine.schedule(tasks, new Date(doc.projectStart || Date.now()), cal);
  return tasks;
}

export function summarizePlan(doc, today){
  if (!doc || !Array.isArray(doc.tasks)) throw new Error('ليست وثيقةَ خطة');
  const tasks = scheduledCopy(doc);
  const top = tasks.filter(t => (t.level || 0) === 0);
  const wd = t => (t._start && t._finish) ? Engine.workingDaysBetween(t._start, t._finish, Engine.calOf ? Engine.calOf(t) : undefined) : 0;

  let start = null, finish = null;
  tasks.forEach(t => {
    if (t._start && (!start || t._start < start)) start = t._start;
    if (t._finish && (!finish || t._finish > finish)) finish = t._finish;
  });

  return {
    v: SUMMARY_VERSION,
    planId: doc.id,
    name: doc.name || '',
    start: iso(start),
    finish: iso(finish),
    pct: combine(top.map(t => ({ t, wd: wd(t) }))),
    health: healthOf(tasks, today),
    /* المراحلُ كما بناها صاحبُ الخطة: بنود المستوى الأول الملخِّصة */
    phases: top.filter(t => t.isSummary).map(t => ({
      id: t.id, name: t.name || '', start: iso(t._start), finish: iso(t._finish), pct: pctOf(t)
    })),
    milestones: tasks.filter(t => t.milestone && !t.isSummary).map(t => ({
      id: t.id, name: t.name || '', date: iso(t._finish), done: pctOf(t) >= 100
    })),
    taskCount: tasks.filter(t => !t.isSummary).length,
    asOf: iso(today)
  };
}
