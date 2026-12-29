/**
 * task-core.js — تعريف واحد للمهمة في كل الصفحات: المفتوحة، والمتأخرة، و«مهامي»، وتحت أي عمل أو مستوى.
 * دوال نقية بلا DOM تقرأ full (كل المجالس) لا state. مختبرة في tests/task-core.test.mjs.
 * مهمة خطة المخطِّط ليست منها ولا تُضاف إلى عدد المهام.
 */
import { overdueTasks } from './metrics.js';
import { dayDiff, riyadhToday } from './dates.js';
import { taskCouncilId, taskInOrgScope } from './task-pf-model.js';
import { brandScopeCouncilIds } from './level-model.js';
import { openActions } from './decisions-model.js';
import { lifeOf } from './lifecycle-model.js';
import { canWriteCouncil } from './council-gate.js';

const S = (v) => (v == null ? '' : String(v));
const WORKS = ['products', 'initiatives', 'projects'];

export const isOpenTask = (t) => !!t && !t.deleted_at && !t.done;
export const dueOf = (t) => S(t?.due_date).slice(0, 10);
export const isLateTask = (t, today = riyadhToday()) => overdueTasks([t], today).length > 0;
/* done · late · today · soon (خلال 7 أيام) · open · undated */
export function taskState(t, today = riyadhToday()) {
  if (t?.done) return 'done';
  const due = dueOf(t);
  if (!due) return 'undated';
  if (isLateTask(t, today)) return 'late';
  if (due === today) return 'today';
  return dayDiff(today, due) <= 7 ? 'soon' : 'open';
}

/* ─── الحقوق: القاعدة تقرر (v6_115) وهذه مرآتها ───
   ثلاث أفكار لا تُخلط: كتبتها أنا (isWriter)، وتخصّني في قوائمي (isMine)، ولي أن أنجزها (mayFinish).
   ما يكتب وحده أو بالجملة يبدأ من isWriter، فلا يمس مهمة كتبها غيرنا */
/* بلا owner_id: صف من هذا الجهاز (المحلي ودون اتصال). ومع دخول لم يصل حسابه بعد (me فارغ) لا يُحسب صف غيره لي */
export const isWriter = (t, me) => !!t && (t.owner_id == null || (me != null && S(t.owner_id) === S(me)));
export const mayEdit = (store, t) => isWriter(t, store.myUserId);
export const sharingOn = (full) => !!full?.features?.sharing;
/* الفرد المرتبط بحسابي (ربطه المالك)، أو null */
export function myPerson(full, me) {
  if (!sharingOn(full) || me == null) return null;
  const id = (full.person_accounts || []).find(a => S(a.user_id) === S(me))?.individual_id;
  return id != null && (full.individuals || []).some(p => S(p.id) === S(id) && !p.deleted_at) ? S(id) : null;
}
/* أرسلها كاتبها إليّ بصفتي المسؤول عنها */
export const sentToMe = (t, me, full) => t?.share_person_id != null && S(t.share_person_id) === (myPerson(full, me) ?? NaN);
/* لي في «مهامي» و«اليوم» و«الطابور» والشارة */
export const isMine = (t, me, full = null) => isWriter(t, me) || sentToMe(t, me, full);
/* محرر المجلس المتابع ينجز ولا يعدّل. مجلس محذوف أو لا يظهر لي لا يفتح شيئاً */
export const followsTask = (store, t) => sharingOn(store.full) && t?.follow_council_id != null
  && (store.full.councils || []).some(c => S(c.id) === S(t.follow_council_id) && !c.deleted_at) && canWriteCouncil(store, t.follow_council_id);
export const mayFinish = (store, t) => !!t && (isMine(t, store.myUserId, store.full) || followsTask(store, t));
/* كل قائمة شخصية وعدد يبدأ من هنا */
export const myTasks = (store) => (store.full?.tasks || []).filter(t => !t.deleted_at && isMine(t, store.myUserId, store.full));
/* وكل كتابة آلية أو جماعية من هنا */
export const writtenTasks = (store) => (store.full?.tasks || []).filter(t => !t.deleted_at && isWriter(t, store.myUserId));
/* بلا ربط، أو على منظومة قيمة كلها */
export const isLoose = (t) => !t?.link_level || t.link_level === 'cmo';

/* الأعمال تحت عمل (وهو منها). الصعود بـparent_item_id، فإن خلا فبـparent_id حين يشير إلى عمل لا مفهوم (الشكل الأقدم).
   لا تُستعمل سلسلة الهيكل: وضع التسطيح يقطعها عن المنتج */
export function worksUnder(full, workId, { isLive = lifeOf(full).isLive } = {}) {
  const f = full || {}, rows = new Map(), concepts = new Set((f.concepts || []).map(c => S(c.id)));
  for (const tb of WORKS) for (const r of f[tb] || []) rows.set(S(r.id), { tb, r });
  const up = (r) => S(r.parent_item_id) || (concepts.has(S(r.parent_id)) || !rows.has(S(r.parent_id)) ? '' : S(r.parent_id));
  const out = new Set([S(workId)]);
  for (const [id, { tb, r }] of rows) {
    if (!isLive(tb, r)) continue;
    for (let p = up(r), seen = new Set([id]); p && !seen.has(p); p = rows.has(p) ? up(rows.get(p).r) : '') {
      if (p === S(workId)) { out.add(id); break; }
      seen.add(p);
    }
  }
  return out;
}
export const underWork = (full, t, workId, opts) => t?.link_level === 'item' && worksUnder(full, workId, opts).has(S(t.link_id));

/* داخل المستوى (كيان أو براند)؟ البراند يشمل أيضاً مهام مجالس أعماله. loose:false يُسقط غير المربوطة حين يُختار مستوى */
export function levelTest(full, { orgId = null, brandId = null } = {}, { loose = true } = {}) {
  if (orgId == null && brandId == null) return () => true;
  const councils = brandId == null ? null : new Set(brandScopeCouncilIds(full, brandId, orgId).map(S));
  return (t) => {
    if (isLoose(t)) return loose;
    const cid = councils && taskCouncilId(full, t);
    /* براند مشترك بين كيانين: مجلس الكيان المختار وحده */
    if (cid != null && orgId != null && S((full.councils || []).find(c => S(c.id) === S(cid))?.org_id) !== S(orgId)) return false;
    if (taskInOrgScope(full, t, { orgId, brandId })) return true;
    return cid != null && !!councils?.has(S(cid));
  };
}
export const inLevel = (full, t, level, opts) => levelTest(full, level, opts)(t);

/* تكليفات القرارات المفتوحة على الأعمال بشكل المهمة: بلا المُبطَل والمُصحَّح. المتأخر والأقرب أولاً، وما بلا موعد آخراً */
export function openActionRows(decisions, now = Date.now()) {
  return openActions(decisions, now).filter(d => d.item_id != null)
    .map(d => ({
      id: 'dec:' + d.id, decisionId: d.id, title: d.action, outcome: d.outcome || '',
      assignee: d.action_owner || null, due_date: d.action_due || null,
      link_level: 'item', link_id: d.item_id, source: 'decision', priority: 2,
      decided_at: d.decided_at || null, done: false
    }))
    .sort((a, b) => (a.due_date || '\uffff').localeCompare(b.due_date || '\uffff')
      || S(a.decided_at).localeCompare(S(b.decided_at)));
}

/* كل مهمة حية على هذا العمل يحق لي رؤيتها (القاعدة تعيد ما يحق وحده): قوائم صفحة العمل ورحلته. بلا v6_115 مهامي وحدها */
export const visibleTasksOn = (full, itemId, me) => (sharingOn(full)
  ? (full.tasks || []).filter(t => !t.deleted_at && t.link_level === 'item' && S(t.link_id) === S(itemId)) : ownTasks(full, itemId, me));
/* مهامي المربوطة بهذا العمل نفسه */
export const ownTasks = (full, itemId, me) => (full?.tasks || [])
  .filter(t => !t.deleted_at && t.link_level === 'item' && S(t.link_id) === S(itemId) && isMine(t, me, full));
