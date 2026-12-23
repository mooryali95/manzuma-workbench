/**
 * close-model.js (C1 «إغلاق المشروع»)
 * حال إغلاق العمل (مبادرة أو مشروع) مقارنةً بخطته في المخطِّط، دوال نقية بلا DOM ولا متجر.
 *
 *   open            مفتوح، وليس جاهزاً للإغلاق.
 *   ready           مفتوح، وكل مهام خطته 100% (أو بلغ آخر محطة في المدار ومراحله منجزة): «جاهز للإغلاق».
 *   closed          مغلق هنا، ولا مهام مفتوحة في المخطِّط (أو لا خطة).
 *   closed_pending  مغلق هنا والمخطِّط ما زالت فيه مهام مفتوحة: «فرق مع المخطِّط».
 *
 * close_sync المخزّن حال لحظة الإغلاق فقط؛ الحال المعروضة تُشتق من الخطة الآن، فإذا أُغلقت
 * المهام في المخطِّط لاحقاً صار العمل «مكتمل ✓» دون أي كتابة.
 */
import { isSummaryTask } from './plan-normalize.js';
import { finalStage } from './orbit-config.js';

export const CLOSE_SYNC = Object.freeze(['synced', 'pending_planner', 'local']);
export const CLOSE_LABEL = Object.freeze({
  closed: 'مكتمل ✓',
  closed_pending: 'مكتمل · بانتظار المخطِّط ⚠',
  ready: 'جاهز للإغلاق'
});
export const PENDING_NOTE = 'سيظهر كفرق حتى تُغلق مهامه في المخطِّط';

export const isClosed = (raw) => !!(raw && raw.closed_at);
export const isCancelled = (r) => ['cancelled', 'canceled'].includes(String(r?.status ?? '').toLowerCase());
const pctOf = (t) => Math.max(0, Math.min(100, Number(t?.percent) || 0));

/* المهام الورقية المفتوحة (أقل من 100%) في بيانات خطة مطبّعة؛ الملخصات لا تُعدّ */
export function openPlanTasks(data) {
  const tasks = (data?.tasks || []).filter(Boolean);
  const out = [];
  tasks.forEach((t, i) => {
    if (isSummaryTask(tasks, i)) return;
    if (pctOf(t) < 100) out.push({ id: String(t.id), name: String(t.name || ''), percent: pctOf(t) });
  });
  return out;
}

/* ملخص الخطة للحكم: { fromPlan, total, open } أو null بلا خطة محمّلة */
export function planSummary(data) {
  const tasks = (data?.tasks || []).filter(Boolean);
  if (!tasks.length) return null;
  const leaves = tasks.filter((_, i) => !isSummaryTask(tasks, i));
  return { fromPlan: true, total: leaves.length, open: leaves.filter(t => pctOf(t) < 100).length };
}

/* ملخص من المراحل اليدوية للعمل غير المربوط: { fromPlan:false, total, open, stageLast } */
export function phaseSummary(phases = [], stageLast = false) {
  const live = (phases || []).filter(p => p && !p.deleted_at);
  if (!live.length) return null;
  const done = (s) => ['completed', 'done', 'closed'].includes(String(s || '').toLowerCase());
  return { fromPlan: false, total: live.length, open: live.filter(p => !done(p.status)).length, stageLast: !!stageLast };
}

/* الحكم: work صف العمل، summary من planSummary أو phaseSummary أو null */
export function closeState(work, summary = null) {
  if (!work) return 'open';
  if (isClosed(work)) {
    if (summary?.fromPlan) return summary.open > 0 ? 'closed_pending' : 'closed';
    /* بلا ملخص خطة (لم تُحمّل): نرجع إلى المختوم لحظة الإغلاق */
    return work.close_sync === 'pending_planner' ? 'closed_pending' : 'closed';
  }
  if (summary && summary.total > 0 && summary.open === 0 && (summary.fromPlan || summary.stageLast)) return 'ready';
  return 'open';
}

/* close_sync لحظة الإغلاق بحسب الخيار */
export function syncFor({ linked = false, plannerDone = false } = {}) {
  if (!linked) return 'local';
  return plannerDone ? 'synced' : 'pending_planner';
}

/* عمليات plan-edit لإكمال المهام المفتوحة (percent=100، ومعها القيمة التي رآها المستخدم للتعارض) */
export function completeOps(openTasks = []) {
  return (openTasks || []).map(t => ({ op: 'set', id: String(t.id), field: 'percent', value: 100, from: pctOf(t) }));
}

/* الرقعة: الإغلاق ثم التراجع (يمسح الحقول) */
export function closePatch({ at, by = '', note = '', sync = 'local' } = {}) {
  return { closed_at: at, closed_by: String(by || '').slice(0, 200) || null, close_note: String(note || '').trim().slice(0, 2000) || null,
    close_sync: CLOSE_SYNC.includes(sync) ? sync : 'local' };
}
export const reopenPatch = () => ({ closed_at: null, closed_by: null, close_note: null, close_sync: null });

/* تقسيم قائمة أعمال إلى مفتوحة ومكتملة (للقسم المطوي «المكتملة (n)») */
/* D1: done اختياري (health-model.isDone) فيدخل المكتمل بالحالة القديمة أيضاً */
export function splitClosed(rows = [], done = isClosed) {
  const open = [], closed = [];
  for (const r of rows || []) (done(r) ? closed : open).push(r);
  closed.sort((a, b) => String(b.closed_at || '').localeCompare(String(a.closed_at || '')));
  return { open, closed };
}

/* محوّل المتجر (بلا DOM): ملخص خطة العمل أو مراحله، ثم الحكم.
   store يكفيه planDataOf وfull.project_phases (أو idx.phases). المنتج خارج الإغلاق (له أعماله). */
export function summaryOf(store, raw) {
  if (!raw) return null;
  if (raw.planner_project_id) return planSummary(store?.planDataOf?.(raw));
  const phases = store?.idx?.phases?.get(String(raw.id)) || (store?.full?.project_phases || []).filter(p => String(p.item_id) === String(raw.id));
  return phaseSummary(phases, raw.orbit_stage === finalStage());
}
export const closeStateOf = (store, raw) => closeState(raw, summaryOf(store, raw));
