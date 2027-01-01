/**
 * library-model.js (H0)
 * «مكتبة الأرشيف»: كل ما أُرشف (المفاهيم وورش العمل والمنتجات والمبادرات والمشاريع) بطاقاتٍ مرتبة
 * بالكيان ثم النوع ثم الأحدث، والاستيراد نسخاً (لا نقلاً) إلى مكان في الهيكل الحالي.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { ITEM_TABLES, KIND_OF } from './tasks-model.js';
import { ownStatus } from './lifecycle-model.js';

export const LIB_KINDS = {
  concept:    { label: 'المفاهيم وورش العمل', icon: '💡' },
  product:    { label: 'المنتجات', icon: '📦' },
  initiative: { label: 'المبادرات', icon: '🚀' },
  project:    { label: 'المشاريع', icon: '🏗' },
  meeting:    { label: 'الاجتماعات', icon: '🎙' },  /* MI: المستورد فقط، للقراءة */
  workshop:   { label: 'ورش العمل', icon: '🧩' }     /* W1: المنتهية فقط، للقراءة */
};
export const LIB_ORDER = ['concept', 'product', 'initiative', 'project', 'meeting', 'workshop'];
export const NO_ORG = '__none';

const S = (v) => String(v ?? '');
const norm = (s) => S(s).toLowerCase().replace(/[ًٌٍَُِّْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const textOf = (r) => S(r.description || r.notes || r.summary || r.vision || '').trim();
export const excerpt = (s, n = 160) => { const t = S(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

/* المجلس ثم الكيان للصف: المفهوم ← محفظته، والعمل ← خطه أو محفظته */
function placeOf(full, tb, r) {
  const pf = (id) => (full.portfolios || []).find(p => S(p.id) === S(id));
  const cn = (id) => (full.concepts || []).find(c => S(c.id) === S(id));
  let councilId = r.council_id || null, p = null;
  if (tb === 'concepts') p = pf(r.portfolio_id);
  else p = pf(r.portfolio_override_id) || pf(cn(r.parent_id)?.portfolio_id);
  councilId = p?.council_id || councilId || cn(r.parent_id)?.council_id || null;
  const council = (full.councils || []).find(c => S(c.id) === S(councilId)) || null;
  const org = council ? (full.orgs || []).find(o => S(o.id) === S(council.org_id)) || null : null;
  return { portfolio: p, council, org };
}

/* tasks: المهام التي كتبتها أنا (writtenTasks)؛ مهام غيري لا تُعد ولا تُنسخ */
export function libraryEntries(full = {}, { tasks: written = full.tasks } = {}) {
  const out = [];
  const iTab = (id) => ITEM_TABLES.find(t => (full[t] || []).some(x => S(x.id) === S(id)));
  for (const tb of ['concepts', ...ITEM_TABLES]) for (const r of full[tb] || []) {
    if (r.deleted_at || ownStatus(r) !== 'archived' || r.is_default_line || r.unified_into != null) continue;   /* v6_120: الموحّد محتواه في السجل الباقي، واستيراده يعيد التكرار */
    const kind = tb === 'concepts' ? 'concept' : KIND_OF[tb];
    const { portfolio, council, org } = placeOf(full, tb, r);
    const kids = tb === 'concepts' ? ITEM_TABLES.flatMap(t => (full[t] || []).filter(x => !x.deleted_at && x.unified_into == null && S(x.parent_id) === S(r.id)).map(x => ({ ...x, _t: t }))) : [];
    const ids = new Set([S(r.id), ...kids.map(k => S(k.id))]);
    const phases = (full.project_phases || []).filter(p => !p.deleted_at && ids.has(S(p.item_id)));
    const tasks = (written || []).filter(t => t.link_level === 'item' && ids.has(S(t.link_id)));
    const decisions = (full.decisions || []).filter(d => ids.has(S(d.item_id ?? d.entity_id)));
    const text = textOf(r);
    out.push({ key: `${tb}:${r.id}`, tb, id: S(r.id), kind, name: r.name || r.name_ar || 'بلا اسم', text, excerpt: excerpt(text),
      orgId: org ? S(org.id) : NO_ORG, orgName: org?.name_ar || org?.name || 'بلا كيان', councilName: fixCouncilName(council?.name || council?.name_ar),
      portfolioName: portfolio?.name || portfolio?.name_ar || '', date: S(r.archived_at || r.updated_at || r.created_at).slice(0, 10),
      batch: r.archived_batch || null, children: kids.map(k => ({ tb: k._t, id: S(k.id), name: k.name || k.name_ar || '', kind: KIND_OF[k._t] })),
      counts: { phases: phases.length, milestones: phases.filter(p => p.is_milestone).length, tasks: tasks.length, decisions: decisions.length, works: kids.length },
      parentTb: tb === 'concepts' ? null : (r.parent_item_id ? iTab(r.parent_item_id) : null) });
  }
  return out;
}

export function filterLibrary(entries, { q = '', kinds = [], orgs = [], from = '', to = '' } = {}) {
  const nq = norm(q);
  return entries.filter(e => (!kinds.length || kinds.includes(e.kind)) && (!orgs.length || orgs.includes(e.orgId))
    && (!from || e.date >= from) && (!to || e.date <= to)
    && (!nq || norm(e.name).includes(nq) || norm(e.text).includes(nq) || e.children.some(c => norm(c.name).includes(nq))));
}

/* كيان ← نوع ← الأحدث؛ «بلا كيان» أخيراً */
export function groupLibrary(entries) {
  const orgs = new Map();
  for (const e of entries) {
    const o = orgs.get(e.orgId) || { orgId: e.orgId, orgName: e.orgName, kinds: new Map(), n: 0 };
    (o.kinds.get(e.kind) || o.kinds.set(e.kind, []).get(e.kind)).push(e); o.n++;
    orgs.set(e.orgId, o);
  }
  return [...orgs.values()].sort((a, b) => (a.orgId === NO_ORG) - (b.orgId === NO_ORG) || a.orgName.localeCompare(b.orgName, 'ar'))
    .map(o => ({ orgId: o.orgId, orgName: o.orgName, n: o.n,
      kinds: LIB_ORDER.filter(k => o.kinds.has(k)).map(k => ({ kind: k, rows: o.kinds.get(k).sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'ar')) })) }));
}

export const libCounts = (entries) => Object.fromEntries(LIB_ORDER.map(k => [k, entries.filter(e => e.kind === k).length]));

/* حقول لا تُنسخ: الهوية والحالة والأرشفة والحذف والخطة والاستيراد والمالية الموسومة */
const DROP = new Set(['id', 'unified_into', 'status', 'archived_at', 'archived_by', 'archived_batch', 'archived_prev_status', 'deleted_at', 'deleted_by', 'deleted_batch',
  'created_at', 'updated_at', 'import_batch', 'plan_state', 'plan_lane', 'plan_lane_batch', 'parent_id', 'portfolio_override_id', 'parent_item_id',
  'portfolio_id', 'council_id', 'sort_order', 'brand_id', 'entity_id', 'client_status', 'imported_from', 'contracted_at', 'contracted_by', 'planner_project_id', 'follow_council_id', 'follow_prev_id', 'card_type', 'card_partner', 'card_return_on', '_tb', '_kind', '_t']);
export const copyFields = (r) => Object.fromEntries(Object.entries(r || {}).filter(([k, v]) => !DROP.has(k) && !k.startsWith('_') && v !== undefined));

const PH_DROP = new Set(['id', 'item_id', 'created_at', 'updated_at', 'deleted_at', 'import_batch', 'plan_state', 'status', 'progress', 'actual_start', 'actual_end', 'reported_on', 'done_on', 'weight']);
/* خطة الاستيراد: عمل (أو مفهوم بأعماله) جديد بمراحله ومهامه إن طُلبت. makeId يعطي معرّفاً لكل جدول */
export function importPlan(full = {}, entry, { take = {}, tasks: written = full.tasks, makeId = (t) => t + '_' + Math.random().toString(36).slice(2, 9) } = {}) {
  const row = (tb, id) => (full[tb] || []).find(r => S(r.id) === S(id));
  const src = row(entry.tb, entry.id);
  if (!src) throw new Error('العنصر غير موجود في الأرشيف');
  const from = `${entry.tb}:${entry.id}`;
  const works = entry.tb === 'concepts' ? (take.works ? entry.children : []) : [{ tb: entry.tb, id: entry.id }];
  const idMap = new Map();
  const items = works.map(w => { const r = row(w.tb, w.id); const nid = makeId(w.tb); idMap.set(S(w.id), nid);
    return { table: w.tb, kind: KIND_OF[w.tb], id: nid, fields: { ...copyFields(r), imported_from: `${w.tb}:${w.id}` }, srcParentItem: r?.parent_item_id ? S(r.parent_item_id) : null }; });
  /* العلاقة الأبوية داخل المستورد تبقى (مبادرة تحت منتج مستورد معها) */
  for (const it of items) it.parentItemId = it.srcParentItem && idMap.has(it.srcParentItem) ? idMap.get(it.srcParentItem) : null;
  const concept = entry.tb === 'concepts' ? { id: makeId('concepts'), fields: { ...copyFields(src), imported_from: from } } : null;
  const phases = take.phases ? (full.project_phases || []).filter(p => !p.deleted_at && idMap.has(S(p.item_id)))
    .map(p => ({ id: makeId('project_phases'), fields: { ...Object.fromEntries(Object.entries(p).filter(([k]) => !PH_DROP.has(k))), item_id: idMap.get(S(p.item_id)), status: 'not_started' } })) : [];
  const tasks = take.tasks ? (written || []).filter(t => t.link_level === 'item' && idMap.has(S(t.link_id)))
    .map(t => ({ title: t.title, link_level: 'item', link_id: idMap.get(S(t.link_id)), due_date: null, assignee: t.assignee || null, done: false })) : [];
  return { concept, items, phases, tasks, from, counts: { concepts: concept ? 1 : 0, works: items.length, phases: phases.length, tasks: tasks.length } };
}

export function importSummary(plan) {
  const c = plan?.counts || {};
  const parts = [c.concepts && 'مفهوم واحد', c.works && `${c.works} ${c.works === 1 ? 'عمل' : 'أعمال'}`, c.phases && `${c.phases} مرحلة`, c.tasks && `${c.tasks} مهمة`].filter(Boolean);
  return parts.length ? `سيُنشأ ${parts.join(' و')} نسخةً جديدة · الأصل يبقى في المكتبة.` : 'لا شيء للاستيراد.';
}
