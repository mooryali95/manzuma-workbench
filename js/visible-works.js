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

/**
 * visibleWorks(src, access, { level }) → الأعمال الحية المرئية في المستوى
 * access: { canSee(key)→bool, canSeeCouncil?(cid)→bool } أو null
 *   بلا «المحافظ» لا أعمال (هي بيانات محافظ). رؤية المجلس: تحصرها البيانات أصلاً (RLS/mw-local-access)،
 *   وcanSeeCouncil إن مُرِّرت تحصر فوقها.
 */
export function visibleWorks(src, access = null, { level = TOP, filter } = {}) {
  if (!seesPortfolios(access)) return [];
  const full = src?.full || src || {};
  const seeC = typeof access?.canSeeCouncil === 'function' ? access.canSeeCouncil : null;
  /* R3: filter صريح (دالة)، أو false بلا سياق، وإلا مرشّح السياق النشط للعرض الحالي */
  const ctx = filter === false ? null : typeof filter === 'function' ? filter : activeFilter();
  /* والحي بآبائه كذلك: ما أُرشف كيانه أو مجلسه أو محفظته أو خطه خارج العدّ، كالقائمة التي يفتحها الرقم (scopeFor) */
  const life = lifeOf(full);
  return applyLevel(full, level).works.filter(w => {
    if (!liveWork(w) || !life.isLive('projects', w)) return false;
    if (ctx && !ctx(w)) return false;
    if (!seeC) return true;
    const cid = resolveHome(w, full).councilId;
    return cid == null || !!seeC(S(cid));
  });
}
