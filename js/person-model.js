/**
 * person-model.js (v6_115): نموذج صفحة الفرد، نقي بلا DOM: ترويسته، ومجالسه، ومهامه الظاهرة للناظر، وأعماله، وسجل انتمائه.
 * لا درجة ولا تقييم لأحد. «الاجتماعات» (v6_116) للمالك وحده. المهام ما أعاده الخادم للناظر وحده.
 */
import { scopedWhere } from './components/resource-memberships.js';
import { affLabel, resourceTaskIndex, AFFILIATION } from './resources-model.js';
import { membership } from './governance-model.js';
import { myPerson } from './task-core.js';
import { taskLine, byUrgency } from './task-lines.js';
import { riyadhToday } from './dates.js';
import { count } from './ar.js';
import { fixCouncilName, nameText as nm } from './terms.js';
import { canEditResources } from './resources-actions.js';
import { namesOn, heldFor } from './person-names-actions.js';

const S = (v) => (v == null ? '' : String(v));
const find = (rows, id) => (rows || []).find(r => S(r.id) === S(id) && !r.deleted_at) || null;
const TITLES = new Set(['د', 'م', 'أ', 'ا', 'الدكتور', 'الدكتورة', 'المهندس', 'المهندسة', 'الأستاذ', 'الأستاذة', 'الشيخ', 'السيد', 'السيدة', 'أبو', 'dr', 'mr', 'mrs', 'eng']);
export const WORK_KIND = { products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' };

/* الحرفان الأولان من أول كلمتين في الاسم، بلا لقب ولا «ال» */
export function initials(name) {
  const words = S(name).replace(/[.،,ـ()«»]/g, ' ').split(/\s+/).filter(Boolean), real = words.filter(w => !TITLES.has(w.toLowerCase()));
  return (real.length ? real : words).slice(0, 2).map(w => [...(/^ال../.test(w) ? w.slice(2) : w)][0]).join(' ');
}

/* «البيانات والسجل»: المالك، ومن يعدّل الموارد، وصاحبها. غيرهم: الاسم والمسمى والمهام المشاركة وحدها */
export const isOwner = (store) => (store.auth ? !!store.auth.isOwner : store.adapter?.localIsOwner?.() !== false);
export const isSelf = (store, id) => myPerson(store.full, store.myUserId) === S(id);
export const maySeeData = (store, id) => isOwner(store) || canEditResources(store) || isSelf(store, id);
export const TABS = [{ key: 'overview', label: 'نظرة' }, { key: 'works', label: 'المهام والأعمال' }, { key: 'meetings', label: 'الاجتماعات' }, { key: 'data', label: 'البيانات والسجل' }];
export const tabsFor = (store, id) => TABS.filter(t => (t.key === 'data' ? maySeeData(store, id) : t.key === 'meetings' ? isOwner(store) && namesOn(store) : true));
export const tabOf = (store, id, key) => (tabsFor(store, id).some(t => t.key === key) ? key : 'overview');

export const LATE_TASK = ['مهمة متأخرة', 'مهمتان متأخرتان', 'مهام متأخرة', 'مهمة متأخرة'], SEAT = ['مقعد', 'مقعدان', 'مقاعد', 'مقعداً'];
export function attentionText(late, seats) {
  const a = [late && count(late, LATE_TASK), seats && `${count(seats, SEAT)} بانتظار التثبيت`].filter(Boolean);
  return a.length ? `${a.join('، و')}.` : '';
}

/** personPage(store, rec, { ids, orgId }) — ids فارغة: بلا نطاق */
export function personPage(store, rec, { ids = [], orgId = null, today = riyadhToday(), index } = {}) {
  const full = store.full || {}, id = S(rec.id);
  const w = scopedWhere(full, 'ind', id, index ??= resourceTaskIndex(full, heldFor(store)), ids, orgId);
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
    chips: [...orgs.map(({ o, m }) => ({ key: m.affiliation, text: `انتماء ${affLabel(m.affiliation)}: ${nm(o.name_ar)}` })).sort((a, b) => Number(b.key === 'internal') - Number(a.key === 'internal')),
      ...(confirmed ? [{ key: 'seats', text: confirmed === 1 ? 'عضو في مجلس' : confirmed === 2 ? 'عضو في مجلسين' : `عضو في ${count(confirmed, 'council')}` }] : [])],
    seats, open, done, loose: w.loose || 0, unconfirmed: index.unconfirmed?.get(id)?.length || 0, ambiguous: w.ambiguous, formations: w.formations, groups: [...groups.values()],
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
        from: affLabel(r.from_aff), to: r.to_aff == null ? 'بلا انتماء' : affLabel(r.to_aff) };
    });
}
