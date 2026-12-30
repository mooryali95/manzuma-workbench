/**
 * resources-model.js (U2 «الموارد»)
 * الموارد = الأفراد (wb_individuals) والجهات (wb_entities). لكل مورد انتماء: داخلي أو خارجي، وللجهة أدوار،
 * والفرد قد يمثل جهة (entity_id). «أين يعمل»: المقاعد والتشكيلات والمهام. سجل تحولات الانتماء في wb_affiliation_log (v6_101).
 * نموذج نقي: يقرأ full ولا يكتب.
 */
import { taskCouncilId, taskOrgOf } from './task-pf-model.js';
import { resolveHome } from './hierarchy-model.js';

export const AFFILIATION = { internal: { ar: 'داخلي' }, external: { ar: 'خارجي' } };
/* G: الانتماء الفارغ (NULL — أفراد قبل v6_100) «غير محدد»، لا «خارجي». قاعدة واحدة لكل الصفحات */
export const AFF_UNSET = 'unset';
export const AFF_UNSET_AR = 'غير محدد';
export const affKey = (a) => (AFFILIATION[a] ? a : AFF_UNSET);
export const affLabel = (a) => (AFFILIATION[a] ? AFFILIATION[a].ar : AFF_UNSET_AR);
/* خيارات مرشّح الانتماء: الكل · داخلي · خارجي · غير محدد */
export const AFF_FILTER = [...Object.entries(AFFILIATION).map(([v, a]) => ({ value: v, label: a.ar })), { value: AFF_UNSET, label: AFF_UNSET_AR }];
/* الانتماء المقترح في نموذج التغيير: عكس الحالي، ومن «غير محدد» ← داخلي */
export const affNext = (a) => (a === 'internal' ? 'external' : 'internal');
export const ENTITY_ROLES = {
  donor:      { ar: 'مانح' },
  partner:    { ar: 'شريك' },
  provider:   { ar: 'مقدّم خدمة' },
  client:     { ar: 'عميل' },
  government: { ar: 'جهة حكومية' }
};
export const ROLE_KEYS = Object.keys(ENTITY_ROLES);
export const KIND = {
  ind: { table: 'individuals', subject: 'individual', ar: 'فرد', plural: 'الأفراد', icon: '👤' },
  ent: { table: 'entities',    subject: 'entity',     ar: 'جهة', plural: 'الجهات',  icon: '🏢' }
};
export const kindKey = (k) => (k === 'ent' || k === 'entity' || k === 'entities') ? 'ent' : 'ind';
export const resourcesOn = (store) => !!store?.full?.features?.resources;

const S = (v) => String(v ?? '');
const live = (rows) => (rows || []).filter(r => r && !r.deleted_at);
const byId = (rows, id) => (rows || []).find(r => S(r.id) === S(id)) || null;

/* تطبيع الاسم العربي: الهمزات ← ا، ة ← ه، ى ← ي، بلا تشكيل ولا تطويل، والمسافات واحدة */
export function normName(s) {
  return S(s).replace(/[ً-ْـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

export const listOf = (full, kind) => live(full?.[KIND[kindKey(kind)].table]);

/* المجالس التي يعمل فيها المورد (لحصر النطاق) */
function formationCouncil(full, f) {
  if (f?.council_id) return S(f.council_id);
  const c = f?.concept_id ? byId(full?.concepts, f.concept_id) : null;
  return c?.council_id ? S(c.council_id) : '';
}

/* سجلات المهام القديمة تحمل نصاً فقط. نطابقه مرة لكل عرض، قبل تصفية القائمة
   حتى لا يجعل إخفاء أحد المتشابهين اسم الآخر فريداً بالخطأ. */
/* held (v6_116، للمالك وحده): مهام نصية من اجتماع أو ورشة حية: 'ask' اسمها ينتظر جوابه، و'off' أجاب ولم تُنقل.
   تغيب عن ملف الفرد الذي طابق اسمها، وما ينتظر الجواب في index.unconfirmed. الجهات كما هي */
export function resourceTaskIndex(full, { held = null } = {}) {
  const index = new Map();
  for (const t of full?.tasks || []) {
    if (t.deleted_at) continue;
    if (t.assignee_individual_id) {
      const id = String(t.assignee_individual_id);
      index.byId ??= new Map();
      if (!index.byId.has(id)) index.byId.set(id, []);
      index.byId.get(id).push(t);
      continue;
    }
    const name = normName(t.assignee);
    if (!name || t.deleted_at) continue;
    if (!index.has(name)) index.set(name, { candidates: 0, tasks: [] });
    index.get(name).tasks.push(t);
  }
  for (const table of ['individuals', 'entities']) for (const r of full?.[table] || []) {
    if (r.deleted_at) continue;
    const match = index.get(normName(r.name_ar));
    if (match) { match.candidates++; if (table === 'individuals') match.person = S(r.id); }
  }
  if (held?.size) for (const m of index.values()) if (m.candidates === 1 && m.person) {
    const ask = m.tasks.filter(t => held.get(S(t.id)) === 'ask');
    if (ask.length) (index.unconfirmed ??= new Map()).set(m.person, ask);
    m.tasks = m.tasks.filter(t => !held.has(S(t.id)));
  }
  /* v6_115: مكان كل مهمة مرة واحدة: مجلسها (ولو كانت على عمل أو محفظة) وكيانها */
  if (full?.features?.sharing) index.places = new Map((full.tasks || []).filter(t => !t.deleted_at)
    .map(t => [S(t.id), { councilId: S(taskCouncilId(full, t)), orgId: S(taskOrgOf(full, t)?.id) }]));
  return index;
}
export const taskPlace = (index, t) => index?.places?.get(S(t?.id)) || null;

/* v6_118: مجالس البطاقات التي يحدّثها: من يحدّث بطاقة في كيان يظهر فيه */
function cardCouncils(full, id) {
  if (!full?.features?.cards) return [];
  const his = new Set((full.card_people || []).filter(r => !r.deleted_at && S(r.individual_id) === id).map(r => S(r.item_id)));
  if (!his.size) return [];
  return ['projects', 'initiatives', 'products'].flatMap(t => full[t] || []).filter(w => his.has(S(w.id)) && w.card_type && !w.deleted_at && !w.archived_at && w.is_active !== false).map(w => S(resolveHome(w, full).councilId)).filter(Boolean);
}
export function whereOf(full, kind, id, index = resourceTaskIndex(full)) {
  const k = kindKey(kind);
  const sid = S(id);
  const councils = full?.councils || [];
  const forms = live(full?.formations);
  const seats = k === 'ind'
    ? live(full?.council_seats).filter(s => S(s.individual_id) === sid && s.status && s.status !== 'vacant')
      .map(s => ({ ...s, council: byId(councils, s.council_id) })).filter(s => s.council && !s.council.deleted_at)
      .sort((a, b) => S(a.council.name_ar).localeCompare(S(b.council.name_ar), 'ar') || Number(a.seat_no) - Number(b.seat_no))
    : [];
  const links = k === 'ind' ? (full?.formation_members || []).filter(m => S(m.individual_id) === sid)
    : (full?.formation_entities || []).filter(m => S(m.entity_id) === sid);
  const formations = links.map(m => byId(forms, m.formation_id)).filter(Boolean)
    .map(f => ({ formation: f, councilId: formationCouncil(full, f), council: byId(councils, formationCouncil(full, f)) }));
  const rec = byId(full?.[KIND[k].table], id);
  const name = normName(rec?.name_ar);
  const match = !rec?.deleted_at && index.get(name);
  const ambiguous = match?.candidates > 1;
  const direct = k === 'ind' && !rec?.deleted_at ? index.byId?.get(sid) : null;
  const tasks = [...(direct || []), ...(match?.candidates === 1 ? match.tasks : [])];
  const councilIds = [...new Set([...seats.map(s => S(s.council_id)), ...formations.map(f => f.councilId).filter(Boolean), ...(k === 'ind' ? cardCouncils(full, sid) : []),
    ...tasks.map(t => taskPlace(index, t)?.councilId).filter(Boolean)])];
  const orgIds = [...new Set(tasks.map(t => taskPlace(index, t)?.orgId).filter(Boolean))];
  return { orgIds, seats, formations, works: [], tasks, ambiguous, councilIds,
    count: seats.length + formations.length + tasks.length };
}

export function whereLine(w) {
  const parts = [];
  if (w.seats.length) parts.push(`${w.seats.length} ${w.seats.length === 1 ? 'مقعد' : 'مقاعد'}`);
  if (w.formations.length) parts.push(`${w.formations.length} ${w.formations.length === 1 ? 'تشكيل' : 'تشكيلات'}`);
  if (w.tasks.length) parts.push(`${w.tasks.length} ${w.tasks.length === 1 ? 'مهمة' : 'مهام'}`);
  if (w.ambiguous) parts.push('تشابه أسماء يحتاج مراجعة');
  return parts.length ? parts.join(' · ') : 'لا يعمل في شيء بعد';
}

/* الفلترة: الانتماء والدور والقطاع والبحث */
export function filterResources(list, { aff = '', role = '', sector = '', q = '' } = {}, { notes = true } = {}) {   /* notes:false لمن لا يفتح «البيانات والسجل» */
  const nq = normName(q);
  return (list || []).filter(r => {
    if (aff && affKey(r.affiliation) !== aff) return false;
    if (role && !(Array.isArray(r.roles) && r.roles.includes(role))) return false;
    if (sector && S(r.sector) !== sector) return false;
    if (nq && !normName(`${r.name_ar || ''} ${r.job_title || ''} ${r.sector || ''} ${notes ? r.notes || '' : ''}`).includes(nq)) return false;
    return true;
  }).sort((a, b) => S(a.name_ar).localeCompare(S(b.name_ar), 'ar'));
}

/* المكرر المحتمل: مجموعات بالاسم المطبَّع */
export function dupCandidates(list) {
  const m = new Map();
  for (const r of live(list)) { const k = normName(r.name_ar); if (!k) continue; (m.get(k) || m.set(k, []).get(k)).push(r); }
  return [...m.values()].filter(g => g.length > 1);
}
export const dupsOf = (list, rec) => live(list).filter(r => S(r.id) !== S(rec?.id) && normName(r.name_ar) === normName(rec?.name_ar));

/* سجل الانتماء: الأحدث أولاً */
export function affHistory(full, kind, id) {
  const subj = KIND[kindKey(kind)].subject;
  return (full?.affiliation_log || []).filter(r => r.subject_kind === subj && S(r.subject_id) === S(id))
    .sort((a, b) => S(b.created_at).localeCompare(S(a.created_at)));
}

export const representatives = (full, entityId) => live(full?.individuals).filter(p => S(p.entity_id) === S(entityId))
  .sort((a, b) => S(a.name_ar).localeCompare(S(b.name_ar), 'ar'));

export const sectorsOf = (list) => [...new Set(live(list).map(r => S(r.sector).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));

/* حصر النطاق: ids فارغة ⇒ الكل؛ وإلا من يعمل في مجلس داخل النطاق فقط. orgId: النطاق كيان كامل، فتدخل المهام التي عليه مباشرة */
export function inScope(full, kind, rec, ids, index, orgId = null) {
  if (!ids?.length) return true;
  const w = whereOf(full, kind, rec.id, index);
  return w.councilIds.some(c => ids.includes(c)) || (orgId != null && w.orgIds.includes(S(orgId)));
}

/* معاينة الدمج: ما سيُنقل من «from» إلى «into» */
export function mergePlan(full, kind, from, into) {
  const k = kindKey(kind);
  const f = S(from?.id), t = S(into?.id);
  if (!f || !t || f === t) return null;
  const seats = k === 'ind' ? live(full?.council_seats).filter(s => S(s.individual_id) === f) : [];
  const memTable = k === 'ind' ? 'formation_members' : 'formation_entities';
  const col = k === 'ind' ? 'individual_id' : 'entity_id';
  const mems = (full?.[memTable] || []).filter(m => S(m[col]) === f);
  const intoForms = new Set((full?.[memTable] || []).filter(m => S(m[col]) === t).map(m => S(m.formation_id)));
  const reps = k === 'ent' ? live(full?.individuals).filter(p => S(p.entity_id) === f) : [];
  /* الأعمال التي تشير إلى الجهة عميلاً (wb_items.entity_id) تنتقل معها */
  const items = k === 'ent' ? ['products', 'initiatives', 'projects'].flatMap(tb => live(full?.[tb]).filter(r => S(r.entity_id) === f).map(r => ({ tb, id: r.id }))) : [];
  const clash = seats.filter(s => s.status !== 'vacant' && live(full?.council_seats).some(x => S(x.individual_id) === t && S(x.council_id) === S(s.council_id) && x.status !== 'vacant'));
  return { seats, members: mems.map(m => ({ ...m, dup: intoForms.has(S(m.formation_id)) })), reps, items, clash,
    line: [seats.length && `${seats.length} مقعد`, mems.length && `${mems.length} تشكيل`, reps.length && `${reps.length} ممثل`, items.length && `${items.length} عمل`].filter(Boolean).join(' · ') || 'لا شيء ينقل' };
}
