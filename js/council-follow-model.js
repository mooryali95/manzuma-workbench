/**
 * council-follow-model.js (v6_115): «يتابعها المجلس»: قائمة واحدة لصفحة المجلس وقائمة العدّاد (drill-model) وشريحة الاجتماع. نقي بلا DOM.
 * القاعدة تعيد للناظر ما يحق له وحده؛ وما على عمل لا يظهر له يُجمع بلا اسم ولا معرّف ولا رابط.
 */
import { isOpenTask, isMine, isWriter } from './task-core.js';
import { reachOf } from './task-share.js';
import { taskLine, byUrgency } from './task-lines.js';
import { resolveHome } from './hierarchy-model.js';
import { isDone } from './health-model.js';
import { lifeOf } from './lifecycle-model.js';
import { riyadhToday } from './dates.js';

const S = (v) => (v == null ? '' : String(v));
const HIDDEN = 'أعمال لا تظهر لك';

/* councilFollowed(full, councilId, today, { skip }) → { n, late, groups: [{ key, name, href, rows }] }
   بحسب العمل، وما فيه متأخر أولاً (الأقدم)، ثم «على المجلس مباشرة»، ثم ما لا يظهر. skip: مهمة الاجتماع القادم، تُعرض وحدها */
export function councilFollowed(full, councilId, today = riyadhToday(), { skip = null } = {}) {
  const cid = S(councilId), groups = new Map();
  let n = 0, late = 0;
  for (const t of full?.tasks || []) {
    if (!isOpenTask(t) || S(t.follow_council_id) !== cid || (skip != null && S(t.id) === S(skip))) continue;
    const l = taskLine(full, t, today), direct = t.link_level === 'council' && S(t.link_id) === cid;
    const key = direct ? 'direct' : l.place.key;
    if (!groups.has(key)) groups.set(key, { key, name: direct ? 'على المجلس مباشرة' : l.place.name, href: direct ? null : l.place.href, rows: [] });
    groups.get(key).rows.push(l);
    n++; if (l.late) late++;
  }
  const last = { direct: 1, hidden: 2 }, worst = (g) => g.rows[0]?.days || 0;
  const out = [...groups.values()];
  for (const g of out) g.rows.sort(byUrgency);
  out.sort((a, b) => (last[a.key] || 0) - (last[b.key] || 0) || worst(b) - worst(a) || a.name.localeCompare(b.name, 'ar'));
  return { n, late, groups: out };
}
export { HIDDEN };

/* مهامي على المجلس نفسه مما لا يتابعه هو: خاصة بي أو وصلتني وحدي */
export const councilPrivate = (full, councilId, me, today = riyadhToday(), { skip = null } = {}) => (full?.tasks || [])
  .filter(t => isOpenTask(t) && isMine(t, me, full) && t.link_level === 'council' && S(t.link_id) === S(councilId) && S(t.follow_council_id) !== S(councilId) && S(t.id) !== S(skip))
  .map(t => taskLine(full, t, today)).sort(byUrgency);
/* ما كتبتُه ولا يتابعه مجلس: يُعرض عليّ أن أشاركه */
export const sharable = (tasks, me) => tasks.filter(t => isOpenTask(t) && isWriter(t, me) && reachOf(t) === 'me');

/* منتجات المجلس ومبادراته الجارية التي لا يتابعها مجلس ← [{ table, raw }] */
export function unfollowedWorks(full, councilId) {
  const life = lifeOf(full);
  return ['products', 'initiatives'].flatMap(table => (full?.[table] || [])
    .filter(r => r.is_active !== false && life.isLive(table, r) && !isDone(r) && r.follow_council_id == null && S(resolveHome(r, full).councilId) === S(councilId))
    .map(raw => ({ table, raw })));
}
