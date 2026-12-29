/**
 * local-sharing.js (v6_115) — مرآة قواعد المشاركة والانتماء للوضع المحلي: من يرى المهمة ومن ينجزها، والمجلس المتابع، والمقعد المثبت،
 * وإضافة فرد داخل كيان، وربط الحساب، وبيانات التواصل. دوال على حالة التخزين s بلا قراءة ولا كتابة؛ القاعدة هي المرجع.
 */
import { effectiveRole } from '../access-model.js';
import { nextOccurrence } from '../tasks-model.js';
import { nextIdOf } from '../task-actions.js';
import { goneText } from '../outbox-model.js';
import { spanOf, addDays } from '../task-timeline-model.js';

const S = (v) => (v == null ? '' : String(v));
const same = (a, b) => a != null && b != null && S(a) === S(b);
const deny = (msg, code = '42501') => { throw Object.assign(new Error(msg), { code }); };
const now = () => new Date().toISOString();
const ITEMS = ['products', 'initiatives', 'projects'];

/* مفتاح الفحص: '0' = كأن v6_115 لم يُطبَّق */
export function localSharingOn() { try { return globalThis.localStorage?.getItem('mw-local-sharing') !== '0'; } catch { return true; } }
export const localUser = (acc) => S(acc?.user_id ?? 'local');
/* سياق المستخدم المحلي: حسابه وفرده وصلاحيته في كل مجلس */
export function localCtx(s, acc) {
  const owner = !acc || acc.role === 'owner', me = localUser(acc);
  const orgOf = (c) => (s.councils || []).find(x => same(x.id, c))?.org_id ?? null;
  const role = (c) => (owner ? 'owner' : effectiveRole(acc.role, acc.rows || [], c, !!acc.all_councils, orgOf));
  const live = (c) => (s.councils || []).find(x => same(x.id, c) && !x.deleted_at);
  const person = (s.person_accounts || []).find(a => same(a.user_id, me))?.individual_id;
  return { me, owner, person: (s.individuals || []).some(p => same(p.id, person) && !p.deleted_at) ? S(person) : null, live,
    see: (c) => !!live(c) && role(c) != null, write: (c) => !!live(c) && ['owner', 'editor'].includes(role(c)) };
}

/* ─── المهمة ─── */
const mine = (t, c) => t.owner_id == null || same(t.owner_id, c.me);
const sent = (t, c) => c.person != null && same(t.share_person_id, c.person);
export const mayFinishLocal = (t, c) => mine(t, c) || sent(t, c) || (t.follow_council_id != null && c.write(t.follow_council_id));
export const seesTask = (t, c) => mayFinishLocal(t, c) || (t.follow_council_id != null && c.see(t.follow_council_id) && !!c.live(t.follow_council_id).members_see_tasks);

const neutral = (e) => {
  if (!e || typeof e !== 'object') return { text: 'تعديل سابق' };
  if ('by' in e || 'next_of' in e) return e;
  const o = { ...e };
  for (const k of ['from', 'to']) if (/^(org|brand):/.test(S(o[k]))) delete o[k];
  o.text = 'mi_meeting' in e ? 'من اجتماع' : 'workshop' in e ? 'من ورشة' : 'risk_id' in e ? 'من سجل المخاطر' : S(e.text).startsWith('نُقلت') ? 'نُقلت' : 'تعديل سابق';
  return o;
};
/* مرآة wb_tasks_share_guard: يعيد الصف كما يُحفظ، أو يرفض */
export function guardTask(s, row, prev, c) {
  const n = { ...row };
  if (!same(n.share_person_id, n.assignee_individual_id)) n.share_person_id = null;
  if (prev && !mine(prev, c)) {
    if (!seesTask(prev, c)) deny(goneText('tasks', true), 'PGRST116');
    if (!mayFinishLocal(prev, c)) deny(goneText('tasks', true), 'PGRST116');
    const free = new Set(['done', 'done_at', 'is_new', 'updated_at']), keys = new Set([...Object.keys(n), ...Object.keys(prev)]);
    for (const k of keys) if (!free.has(k) && JSON.stringify(n[k] ?? null) !== JSON.stringify(prev[k] ?? null)) deny('هذه المهمة كتبها غيرك: لك أن تنجزها، ولا تعدّلها');
    const out = { ...prev, done: !!n.done };
    if (!!n.done !== !!prev.done) {
      const who = (s.individuals || []).find(p => same(p.id, c.person))?.name_ar;
      out.done_at = n.done ? now() : null;
      if (!n.done) out.seat_gap_id = null;
      out.history = [...(prev.history || []), { at: now(), by: c.me, text: (n.done ? 'الإنجاز: ' : 'إعادة الفتح: ') + (who ? `«${who}»` : 'محرر المجلس المتابع') }];
    }
    return out;
  }
  if (prev && prev.owner_id != null && !same(n.owner_id, prev.owner_id)) deny('لا يتغيّر كاتب المهمة');
  const moved = !!prev && (S(n.link_level) !== S(prev.link_level) || S(n.link_id) !== S(prev.link_id));
  if (!prev || (n.follow_work && !prev.follow_work)) {
    if (n.follow_work) {
      const w = n.link_level === 'item' ? ITEMS.flatMap(t => s[t] || []).find(x => same(x.id, n.link_id)) : null;
      n.follow_council_id = w?.follow_council_id ?? null;
      n.follow_work = (n.follow_council_id ?? w?.follow_prev_id) != null;   /* أُزيل مجلسه: تنتظر عودته هو */
    }
  } else if (prev.follow_work && n.follow_work && (moved || S(n.follow_council_id) !== S(prev.follow_council_id))) n.follow_work = false;
  if (!n.follow_work && n.follow_council_id != null && (!prev || S(n.follow_council_id) !== S(prev.follow_council_id)) && !c.see(n.follow_council_id)) deny('لا تشارك مهمة مع مجلس لا تراه');
  if (n.phase_id != null && (!prev || moved || S(n.phase_id) !== S(prev.phase_id))
      && !(n.link_level === 'item' && (s.project_phases || []).some(p => same(p.id, n.phase_id) && same(p.item_id, n.link_id)))) {
    if (moved && same(n.phase_id, prev.phase_id)) n.phase_id = null; else deny('المرحلة ليست من مراحل هذا العمل', '23514');
  }
  if (n.share_person_id != null || n.follow_council_id != null || n.follow_work) { n.alts = null; if (Array.isArray(n.history)) n.history = n.history.map(neutral); }
  return n;
}
/* مرآة wb_tasks_next_for_writer: تالية المتكررة لكاتبها حين ينجزها غيره */
export function nextForWriter(s, t, prev, c) {
  if (mine(t, c) || !t.recur || !!t.done === !!prev.done) return;
  if (!t.done) { s.tasks = s.tasks.filter(x => !(same(x.owner_id, t.owner_id) && !x.done && x.updated_at === x.created_at && (x.history || []).some(h => same(h?.next_of, t.id)))); return; }
  const due = nextOccurrence(t.due_date, t.recur), id = due && nextIdOf(t.id, due);
  if (!due || s.tasks.some(x => same(x.id, id))) return;
  const at = now(), days = spanOf(t)?.days || 1;
  const keep = ['owner_id', 'title', 'link_level', 'link_id', 'source', 'assignee', 'assignee_individual_id', 'share_person_id', 'follow_council_id', 'follow_work', 'phase_id', 'pf_kind', 'priority', 'recur'];
  s.tasks.push({ ...Object.fromEntries(keep.filter(k => t[k] !== undefined).map(k => [k, t[k]])), id, due_date: due, ...(days > 1 ? { start_date: addDays(due, 1 - days) } : {}), confidence: 'confirmed', done: false, is_new: false,
    history: [{ at, text: 'التالية لمهمة متكررة', next_of: S(t.id) }], created_at: at, updated_at: at });
}

/* ─── العمل والمجلس المتابع (wb_items_follow_guard وwb_items_follow_tasks) ─── */
export function guardFollow(row, prev, c) {
  const was = prev?.follow_council_id ?? null, to = row.follow_council_id ?? null, n = { ...row };
  if (!prev) { if ('follow_prev_id' in n) n.follow_prev_id = null; } else if (S(was) !== S(to)) n.follow_prev_id = to == null ? was : null; else if ('follow_prev_id' in n) n.follow_prev_id = prev.follow_prev_id ?? null;
  if (S(was) !== S(to) && ((was != null && !c.write(was)) || (to != null && !c.write(to)))) deny('تغيير المجلس المتابع لمن يكتب فيه');
  return n;
}
export function followTasks(s, row, prev) {
  const was = prev.follow_council_id ?? null, to = row.follow_council_id ?? null;
  if (S(was) === S(to)) return;
  for (const t of s.tasks || []) if (t.link_level === 'item' && same(t.link_id, row.id) && t.follow_work) {
    if (was == null && S(to) !== S(prev.follow_prev_id)) { if (t.follow_council_id == null) t.follow_work = false; } else t.follow_council_id = to;
    t.updated_at = now();
  }
}
/* مرآة ما زاده v6_115 على wb_merge_councils */
export function mergeFollow(s, src, dst) {
  for (const r of [...ITEMS, 'tasks'].flatMap(t => s[t] || [])) for (const k of ['follow_council_id', 'follow_prev_id']) if (same(r[k], src)) r[k] = dst;
}
export function guardCouncil(row, prev, c) {
  if (!!row.members_see_tasks !== !!prev?.members_see_tasks && !c.owner) deny('فتح مهام المجلس لأعضائه للمالك وحده');
}

/* ─── الانتماء والمقعد المثبت ─── */
/* بلا سبب: السطر يقرؤه من يرى الكيان، والسبب يكشف مقعداً في مجلس لا يراه */
export function logOrg(s, row, prev, reason = null) {
  const a = prev && !prev.deleted_at ? prev.affiliation : null, b = row.deleted_at ? null : row.affiliation;
  if (a === b) return;
  (s.affiliation_log ??= []).push({ id: 'aff_' + Math.random().toString(36).slice(2, 11), subject_kind: 'individual', subject_id: S(row.individual_id), from_aff: a, to_aff: b, org_id: S(row.org_id), reason, created_at: now() });
}
/* seat_prev هنا وحده مرآة جدول wb_resource_orgs_prev، ولا يقرؤه أحد من المتصفح: لا تعتمد عليه واجهة.
   ما غيّره المالك بيده لا يعيده انتهاء المقعد؛ وتعديل السعة، أو الإزالة ثم «تراجع»، لا يغيّر الأصل */
const FORGET = { seat_prev: null, seat_by: null, seat_at: null, seat_ended: null };
export const handOrg = (row, prev) => (row.affiliation === prev.affiliation || !prev.seat_prev ? row : { ...row, ...FORGET });
/* المثبتون الآن: فرد في مجلس من كيان (المجلس المؤرشف باقٍ، والمحذوف off لا يُعد، ويُحفظ لأجل استعادته) */
export function confirmedOf(s) {
  const org = new Map((s.councils || []).filter(c => c.org_id != null).map(c => [S(c.id), S(c.org_id)])), trashed = new Set((s.councils || []).filter(c => c.deleted_at).map(c => S(c.id)));
  return (s.council_seats || []).filter(x => !x.deleted_at && x.status === 'confirmed' && x.individual_id != null && org.has(S(x.council_id)))
    .map(x => ({ p: S(x.individual_id), o: org.get(S(x.council_id)), off: trashed.has(S(x.council_id)), k: `${x.individual_id}|${x.council_id}|${org.get(S(x.council_id))}` }));
}
/* بعد كل كتابة على المقاعد أو المجالس: من ثُبّت صار داخلياً في كيان مجلسه، ومن انتهى آخر مقاعده فيه عاد إلى ما كان.
   واستعادة مجلس تعيد ما أنهاه حذفه وحده: من جعله المالك خارجياً أو أزاله ومقعده قائم يبقى كما اختار */
export function syncAffiliation(s, before, me = null) {
  const now_ = confirmedOf(s), after = now_.filter(x => !x.off), rows = (s.resource_orgs ??= []);
  const had = new Set(before.filter(x => !x.off).map(x => x.k)), was = new Set(before.map(x => x.k)), has = new Set(after.map(x => x.k)), any = new Set(now_.map(x => x.k));
  for (const x of before) if (!(x.off ? any : has).has(x.k) && !after.some(y => y.p === x.p && y.o === x.o)) seatRestore(s, x.p, x.o);
  for (const x of after) if (!had.has(x.k)) {
    const r = liveOrg(s, x.p, x.o), id = `ro:${x.o}:${x.p}`, mark = (seat_prev) => ({ affiliation: 'internal', seat_prev, seat_by: me, seat_at: now(), seat_ended: null, deleted_at: null });
    if (was.has(x.k)) {   /* استُعيد مجلسه */
      const all = rows.filter(y => same(y.individual_id, x.p) && same(y.org_id, x.o));
      if (all.length && !(r ? r.seat_prev : all.some(y => y.seat_ended && y.seat_prev === 'none'))) continue;
    }
    if (r) { if (r.affiliation === 'external') putOrg(s, r, mark('external')); else if (r.seat_prev) r.seat_by = null; continue; }   /* داخلي بمقعد آخر: لا يزيله «تراجع» عن الأول */
    const old = rows.find(y => y.id === id);
    if (old) putOrg(s, old, mark('none'));
    else { const n = { id, org_id: x.o, individual_id: x.p, ...mark('none'), created_at: now(), updated_at: now() }; rows.push(n); logOrg(s, n, null); }
  }
}
const liveOrg = (s, p, o) => (s.resource_orgs || []).find(r => !r.deleted_at && same(r.individual_id, p) && same(r.org_id, o));
const putOrg = (s, r, patch) => { const prev = { ...r }; Object.assign(r, patch, { updated_at: now() }); logOrg(s, r, prev); };
/* wb_seat_restore: يعيد ما كان وينسى، إلا إن بقي له مقعد في مجلس محذوف من الكيان */
function seatRestore(s, p, o) {
  const r = liveOrg(s, p, o), keep = confirmedOf(s).some(x => x.off && same(x.p, p) && same(x.o, o));
  if (r?.seat_prev === 'none') putOrg(s, r, { deleted_at: now() }); else if (r?.seat_prev === 'external') putOrg(s, r, { affiliation: 'external' });
  for (const x of s.resource_orgs || []) if (same(x.individual_id, p) && same(x.org_id, o) && x.seat_prev) Object.assign(x, keep && x === r ? { seat_by: null, seat_ended: true } : FORGET);
}
/* wb_seat_undo: ما كتبه المستخدم نفسه للتو يعود كما كان، ولو بقي مقعد مثبت */
export function seatUndo(s, councilId, personId, c) {
  const o = c.live(councilId)?.org_id;
  if (o == null || !c.write(councilId)) deny('التراجع عن المقعد لمن يكتب في المجلس');
  const r = liveOrg(s, personId, o);
  if (!r?.seat_prev || !same(r.seat_by, c.me) || Date.parse(r.seat_at) < Date.now() - 36e5) return false;
  seatRestore(s, personId, o);
  return true;
}

/* ─── فرد داخل كيان، والحساب، والتواصل ─── */
export function addPersonIn(s, orgId, p, c) {
  if (!(s.orgs || []).some(o => same(o.id, orgId) && !o.deleted_at) || !(c.owner || (s.councils || []).some(x => same(x.org_id, orgId) && c.write(x.id)))) deny('لا صلاحية لإضافة فرد إلى هذا الكيان');
  if (!S(p.name_ar).trim()) deny('اكتب الاسم', '23514');
  const row = { id: p.id, name_ar: S(p.name_ar).trim(), affiliation: p.affiliation || 'external', affiliation_at: now(), job_title: S(p.job_title).trim() || null, sector: p.sector || null, notes: p.notes || null, entity_id: p.entity_id || null, created_at: now(), updated_at: now() };
  (s.individuals ??= []).push(row);
  const m = { id: `ro:${orgId}:${row.id}`, org_id: S(orgId), individual_id: row.id, affiliation: row.affiliation, created_at: now(), updated_at: now() };
  (s.resource_orgs ??= []).push(m); logOrg(s, m, null, 'أُضيف داخل الكيان');
  return row;
}
export function linkAccount(s, personId, userId, c) {
  if (!c.owner) deny('ربط الحساب للمالك وحده');
  if ((s.person_accounts ??= []).some(a => same(a.individual_id, personId) || same(a.user_id, userId))) deny('الحساب أو الفرد مرتبط من قبل', '23505');
  const row = { individual_id: S(personId), user_id: S(userId), created_at: now() };
  s.person_accounts.push(row); return row;
}
export function unlinkAccount(s, personId, c) { if (!c.owner) deny('ربط الحساب للمالك وحده'); s.person_accounts = (s.person_accounts || []).filter(a => !same(a.individual_id, personId)); return true; }
export function readContact(s, personId, c) { return c.owner || same(c.person, personId) ? { ...((s.person_contacts || {})[S(personId)] || {}) } : null; }
export function writeContact(s, personId, { phone = null, email = null } = {}, c) {
  if (!c.owner) deny('بيانات التواصل يكتبها المالك وحده');
  return ((s.person_contacts ??= {})[S(personId)] = { phone: S(phone).trim() || null, email: S(email).trim() || null, updated_at: now() });
}

/* ─── v6_116: قرارات المالك في أسماء الاجتماعات والورش ─── */
/* مفتاح الفحص: '0' = كأن v6_116 لم يُطبَّق (وهو يحتاج v6_115) */
export function localNamesOn() { try { return localSharingOn() && globalThis.localStorage?.getItem('mw-local-names') !== '0'; } catch { return localSharingOn(); } }
const needNames = () => { if (!localNamesOn()) deny("Could not find the table 'public.wb_person_names' in the schema cache", 'PGRST205'); };
const person = (s, id) => (s.individuals || []).some(p => same(p.id, id));
export function readNames(s, c) {
  needNames();
  return c.owner ? (s.person_names || []).filter(r => r.individual_id == null || person(s, r.individual_id)).map(r => ({ ...r, task_ids: [...(r.task_ids || [])] })) : [];
}
export function writeNames(s, rows, c) {
  needNames();
  if (!c.owner) deny('أسماء الاجتماعات والورش للمالك وحده');
  const all = (s.person_names ??= []);
  return (rows || []).map(r => {
    if (r.individual_id != null && !person(s, r.individual_id)) deny('الفرد غير موجود', '23503');
    const v = { individual_id: r.individual_id ?? null, task_ids: (r.task_ids || []).map(S), ...(r.created_at ? { created_at: r.created_at } : {}) };
    let row = r.id && all.find(x => same(x.id, r.id)) || all.find(x => x.source === r.source && same(x.source_id, r.source_id) && x.name_key === r.name_key);
    if (row) Object.assign(row, v);
    else all.push(row = { id: 'pn_' + Math.random().toString(36).slice(2, 11), source: r.source, source_id: S(r.source_id), name_key: r.name_key, heard: r.heard, created_by: c.me, created_at: now(), ...v });
    return { ...row, task_ids: [...row.task_ids] };
  });
}
export function dropNames(s, ids, c) {
  needNames();
  if (!c.owner) deny('أسماء الاجتماعات والورش للمالك وحده');
  s.person_names = (s.person_names || []).filter(r => !(ids || []).some(id => same(id, r.id)));
  return true;
}
