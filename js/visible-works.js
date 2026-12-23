/**
 * visible-works.js (L3 «الصلاحيات في الوضعين»)
 * المصفاة الواحدة للأعمال التي يحق للمستخدم أن يراها، في «القيادة» و«التشغيل» معاً:
 *   نطاق المستوى (applyLevel) × صلاحية صفحة «المحافظ» (canSee('portfolios')) × رؤية مجلس البيت × الحي وحده.
 * المبدأ: الصلاحية أولاً ثم الوضع؛ والوضع ليس صلاحية أبداً. والرؤية غير الكتابة:
 * من يرى ولا يكتب يرى العمل «للمتابعة»، والكتابة تقرر زر الفعل وحده (cockpit-model).
 * نموذج نقي بلا DOM؛ المصدر متجر (store.full) أو full مباشرة.
 */
import { applyLevel, TOP } from './level-model.js';
import { resolveHome } from './hierarchy-model.js';
import { lifeOf } from './lifecycle-model.js';
import { activeFilter } from './context-model.js';   /* R3: مرشّح السياق (فترة ووسوم) */

const S = (v) => (v == null ? '' : String(v));

/* الحي: لا محذوف ولا مؤرشف ولا معطّل */
export const liveWork = (r) => !!r && !r.deleted_at && !r.archived_at && r.is_active !== false && r.status !== 'archived';

/* هل يرى صفحة «المحافظ»؟ بلا access (الوضع المحلي بلا حصر) = نعم */
export const seesPortfolios = (access) => !access || typeof access.canSee !== 'function' || access.canSee('portfolios') !== false;

/* «المؤرشف» بعلمه أو بأبيه (خطه أو محفظته أو مجلسه أو كيانه): التعريف الواحد للعدّ وللقائمة «يشمل المؤرشف»،
   فالعمل في إحداهما وحدها دائماً */
export function archivedIn(full) {
  const life = lifeOf(full);
  return (w) => !liveWork(w) || !life.isLive('projects', w);
}

/* البيانات وقد رُفعت أرشفة الهيكل: كل المجالس والكيانات، أو مجلس بعينه وكيانه. نسخة للقراءة، والأصل كما هو */
export function unarchivedScope(full, councilId = null) {
  const cid = councilId == null ? null : S(councilId);
  const org = cid == null ? null : S((full?.councils || []).find(c => S(c.id) === cid)?.org_id);
  const raise = (rows, id) => {
    const hit = (r) => !!r && !r.deleted_at && (id == null || S(r.id) === id) && (r.archived_at || r.status === 'archived');
    return (rows || []).some(hit) ? rows.map(r => (hit(r) ? { ...r, status: 'active', archived_at: null } : r)) : rows;
  };
  const councils = raise(full?.councils, cid), orgs = raise(full?.orgs, org);
  return councils === full?.councils && orgs === full?.orgs ? full : { ...full, councils, orgs };
}

/**
 * visibleWorks(src, access, { level }) → الأعمال الحية المرئية في المستوى
 * access: { canSee(key)→bool, canSeeCouncil?(cid)→bool } أو null
 *   بلا «المحافظ» لا أعمال (هي بيانات محافظ). رؤية المجلس: تحصرها البيانات أصلاً (RLS/mw-local-access)،
 *   وcanSeeCouncil إن مُرِّرت تحصر فوقها.
 * openCouncil: صفحة مجلس بعينه تعرض أعماله ولو أُرشف هو أو كيانه (يراجعها المالك قبل الاستعادة أو الحذف)؛
 *   وما أُرشف من أعماله وخطوطه ومحافظه يبقى خارجها، وكل عدّ آخر بلا هذا الخيار.
 */
export function visibleWorks(src, access = null, { level = TOP, filter, openCouncil = null } = {}) {
  if (!seesPortfolios(access)) return [];
  const base = src?.full || src || {};
  const full = openCouncil == null ? base : unarchivedScope(base, openCouncil);
  const seeC = typeof access?.canSeeCouncil === 'function' ? access.canSeeCouncil : null;
  /* R3: filter صريح (دالة)، أو false بلا سياق، وإلا مرشّح السياق النشط للعرض الحالي */
  const ctx = filter === false ? null : typeof filter === 'function' ? filter : activeFilter();
  /* والحي بآبائه كذلك: ما أُرشف كيانه أو مجلسه أو محفظته أو خطه خارج العدّ، كالقائمة التي يفتحها الرقم (scopeFor) */
  const archived = archivedIn(full);
  return applyLevel(full, level).works.filter(w => {
    if (archived(w)) return false;
    if (ctx && !ctx(w)) return false;
    if (!seeC) return true;
    const cid = resolveHome(w, base).councilId;
    return cid == null || !!seeC(S(cid));
  });
}
