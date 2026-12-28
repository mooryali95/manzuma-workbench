/**
 * person-model.js (v6_115): نموذج صفحة الفرد، نقي بلا DOM: ترويسته، ومجالسه، ومهامه الظاهرة للناظر، وأعماله، وسجل انتمائه.
 * لا درجة ولا تقييم لأحد، ولا قسم اجتماعات في هذه المرحلة. المهام ما أعاده الخادم للناظر وحده.
 */
import { scopedWhere } from './components/resource-memberships.js';
import { affLabel, resourceTaskIndex, AFFILIATION } from './resources-model.js';
import { membership } from './governance-model.js';
import { isLateTask, dueOf, isLoose, myPerson } from './task-core.js';
import { taskKey } from './tasks-model.js';
import { linkedWork } from './task-share.js';
import { dayDiff, dualDate, riyadhToday } from './dates.js';
import { count, forDays } from './ar.js';
import { fixCouncilName, nameText as nm } from './terms.js';
import { canEditResources } from './resources-actions.js';

const S = (v) => (v == null ? '' : String(v));
const find = (rows, id) => (rows || []).find(r => S(r.id) === S(id) && !r.deleted_at) || null;
const TITLES = new Set(['د', 'م', 'أ', 'ا', 'الدكتور', 'الدكتورة', 'المهندس', 'المهندسة', 'الأستاذ', 'الأستاذة', 'الشيخ', 'السيد', 'السيدة', 'أبو', 'dr', 'mr', 'mrs', 'eng']);
export const WORK_KIND = { products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' };

/* الحرفان الأولان من أول كلمتين في الاسم، بلا لقب ولا «ال» */
export function initials(name) {
  const words = S(name).replace(/[.،,ـ]/g, ' ').split(/\s+/).filter(Boolean), real = words.filter(w => !TITLES.has(w.toLowerCase()));
  return (real.length ? real : words).slice(0, 2).map(w => [...(/^ال../.test(w) ? w.slice(2) : w)][0]).join(' ');
}

/* «البيانات والسجل»: المالك، ومن يعدّل الموارد، وصاحبها. غيرهم: الاسم والمسمى والمهام المشاركة وحدها */
export const isOwner = (store) => (store.auth ? !!store.auth.isOwner : store.adapter?.localIsOwner?.() !== false);
export const isSelf = (store, id) => myPerson(store.full, store.myUserId) === S(id);
export const maySeeData = (store, id) => isOwner(store) || canEditResources(store) || isSelf(store, id);
export const TABS = [{ key: 'overview', label: 'نظرة' }, { key: 'works', label: 'المهام والأعمال' }, { key: 'data', label: 'البيانات والسجل' }];
export const tabsFor = (store, id) => TABS.filter(t => t.key !== 'data' || maySeeData(store, id));
export const tabOf = (store, id, key) => (tabsFor(store, id).some(t => t.key === key) ? key : 'overview');

const LATE_TASK = ['مهمة متأخرة', 'مهمتان متأخرتان', 'مهام متأخرة', 'مهمة متأخرة'], SEAT = ['مقعد', 'مقعدان', 'مقاعد', 'مقعداً'];
export function attentionText(late, seats) {
  const a = [late && count(late, LATE_TASK), seats && `${count(seats, SEAT)} بانتظار التثبيت`].filter(Boolean);
  return a.length ? `${a.join('، و')}.` : '';
}

/* مكان المهمة للعرض: لا معرّف خام ولا اسم لا يظهر للناظر */
export function placeOf(full, t) {
  if (isLoose(t)) return { key: 'none', name: t.link_level === 'cmo' ? 'منظومة قيمة' : 'بلا ربط', href: null };
  const w = linkedWork(full, t);
  if (w) return { key: 'item:' + w.row.id, name: nm(w.row.name || ''), href: `#item?id=${encodeURIComponent(w.row.id)}` };
  const row = { council: full.councils, portfolio: full.portfolios, concept: full.concepts, org: full.orgs, brand: full.brands }[t.link_level];
  const r = row && find(row, t.link_id);
  return r ? { key: taskKey(t), name: t.link_level === 'council' ? fixCouncilName(r.name_ar) : nm(r.name_ar || r.name || ''), href: t.link_level === 'council' ? `#council?id=${encodeURIComponent(r.id)}` : null }
    : { key: 'hidden', name: 'أعمال لا تظهر لك', href: null };
}

export function taskLine(full, t, today = riyadhToday()) {
  const due = dueOf(t), late = isLateTask(t, today), place = placeOf(full, t);
  return { task: t, id: S(t.id), late, days: late ? dayDiff(due, today) : 0, place, byName: !t.assignee_individual_id,
    when: t.done ? 'أُنجزت' : late ? `متأخرة ${forDays(dayDiff(due, today))}` : due ? dualDate(due) : 'بلا موعد', date: late ? dualDate(due) : '' };
}
/* المتأخرة أولاً (الأقدم)، ثم الأقرب موعداً، ثم ما بلا موعد */
export const byUrgency = (a, b) => Number(b.late) - Number(a.late) || b.days - a.days || (dueOf(a.task) || '9').localeCompare(dueOf(b.task) || '9');

/** personPage(store, rec, { ids, orgId }) — ids فارغة: بلا نطاق */
export function personPage(store, rec, { ids = [], orgId = null, today = riyadhToday(), index } = {}) {
  const full = store.full || {}, id = S(rec.id);
  const w = scopedWhere(full, 'ind', id, index || resourceTaskIndex(full), ids, orgId);
  const orgName = (oid) => nm(find(full.orgs, oid)?.name_ar || '');
  const lines = w.tasks.map(t => taskLine(full, t, today)), open = lines.filter(l => !l.task.done).sort(byUrgency);
  const done = lines.filter(l => l.task.done).sort((a, b) => S(b.task.done_at).localeCompare(S(a.task.done_at)));
  const works = Object.keys(WORK_KIND).flatMap(tb => (full[tb] || []).filter(r => r.is_active !== false && (store.life?.isLive?.(tb, r) ?? !r.deleted_at)).map(raw => ({ tb, raw })));
  const seats = w.seats.map(s => ({ ...s, councilName: fixCouncilName(s.council.name_ar), org: orgName(s.council.org_id) }));
  const confirmed = new Set(seats.filter(s => s.status === 'confirmed').map(s => S(s.council_id))).size, waiting = seats.filter(s => s.status !== 'confirmed').length;
  const ent = rec.entity_id ? find(full.entities, rec.entity_id) : null;
  const orgs = (store.orgs || full.orgs || []).map(o => ({ o, m: membership(full, id, o.id) })).filter(x => x.m && AFFILIATION[x.m.affiliation]);
  const groups = new Map();
  for (const l of open) (groups.get(l.place.key) || groups.set(l.place.key, { place: l.place, rows: [] }).get(l.place.key)).rows.push(l);
  return {
    initials: initials(rec.name_ar), role: S(rec.job_title).trim() || S(rec.sector).trim(), entity: ent && { id: ent.id, name: nm(ent.name_ar || '') },
    chips: [...orgs.map(({ o, m }) => ({ key: m.affiliation, text: `${affLabel(m.affiliation)} في ${nm(o.name_ar)}` })).sort((a, b) => Number(b.key === 'internal') - Number(a.key === 'internal')),
      ...(confirmed ? [{ key: 'seats', text: confirmed === 1 ? 'عضو في مجلس' : confirmed === 2 ? 'عضو في مجلسين' : `عضو في ${count(confirmed, 'council')}` }] : [])],
    seats, open, done, loose: w.loose || 0, ambiguous: w.ambiguous, formations: w.formations, groups: [...groups.values()],
    responsible: works.filter(({ raw }) => S(raw.responsible_id) === id), team: works.filter(({ raw }) => S(raw.responsible_id) !== id && (raw.team_ids || []).some(x => S(x) === id)),
    attention: attentionText(open.filter(l => l.late).length, waiting)
  };
}

/* سجل الانتماء كله في قائمة واحدة، الأحدث أولاً: العام، وما في كل كيان */
export function affiliationLines(full, id) {
  return (full?.affiliation_log || []).filter(r => r.subject_kind === 'individual' && S(r.subject_id) === S(id))
    .sort((a, b) => S(b.created_at).localeCompare(S(a.created_at)))
    .map(r => {
      const org = r.org_id != null ? find(full.orgs, r.org_id) : null;
      return { at: r.created_at, reason: r.reason || '', where: r.org_id == null ? 'الانتماء العام' : org ? `في ${nm(org.name_ar)}` : 'في كيان لا يظهر لك',
        from: affLabel(r.from_aff), to: r.to_aff == null ? 'لم يعد منتمياً' : affLabel(r.to_aff) };
    });
}
