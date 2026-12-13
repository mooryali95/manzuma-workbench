/**
 * reqs-model.js (U4 «متطلبات المجلس ومهامه»)
 * قوالب متطلبات مبنية للكيان (org_id × council_kind، والفارغ = الكل)، ولكل مجلس قائمة متطلبات بحالة:
 *   لم يبدأ ○ · جارٍ ◐ · منجز ● · لا ينطبق —
 * المتطلب المسند بمهمة يتبع اكتمالها (منجزة ← منجز، أُعيد فتحها ← جارٍ)، ومتطلب «المقاعد» محسوب من مقاعد المجلس.
 * نموذج نقي: يقرأ full ولا يكتب.
 */
import { seatsOf, seatSummary } from './seats-model.js';

export const REQ_STATES = {
  pending: { ar: 'لم يبدأ',  icon: '○', order: 0 },
  doing:   { ar: 'جارٍ',     icon: '◐', order: 1 },
  done:    { ar: 'منجز',     icon: '●', order: 2 },
  na:      { ar: 'لا ينطبق', icon: '—', order: 3 }
};
export const REQ_KEYS = Object.keys(REQ_STATES);
export const MAX_TITLE = 200;
export const MAX_NOTE = 500;

/* مرآة بذرة الترحيل v6_102 */
export const DEFAULT_REQ_TEMPLATES = [
  { id: 'rqt_seats',   org_id: null, council_kind: null, title: 'اكتمال المقاعد', auto_kind: 'seats', sort_order: 10 },
  { id: 'rqt_charter', org_id: null, council_kind: null, title: 'الميثاق أو اللائحة', auto_kind: null, sort_order: 20 },
  { id: 'rqt_first',   org_id: null, council_kind: null, title: 'الاجتماع الأول', auto_kind: null, sort_order: 30 },
  { id: 'rqt_plan',    org_id: null, council_kind: null, title: 'اعتماد الخطة', auto_kind: null, sort_order: 40 },
  { id: 'rqt_sec',     org_id: null, council_kind: null, title: 'تعيين أمين السر', auto_kind: null, sort_order: 50 },
  { id: 'rqt_fin',     org_id: null, council_kind: null, title: 'اعتماد الصلاحيات المالية', auto_kind: null, sort_order: 60 },
  { id: 'rqt_report',  org_id: null, council_kind: null, title: 'التقرير الدوري الأول', auto_kind: null, sort_order: 70 }
];

const S = (v) => (v == null ? '' : String(v));
const norm = (t) => S(t).trim().replace(/\s+/g, ' ');
export const reqsOn = (store) => !!store?.full?.features?.councilReqs;
export const liveTemplates = (full) => (Array.isArray(full?.req_templates) ? full.req_templates : DEFAULT_REQ_TEMPLATES).filter(t => !t.deleted_at);

/* درجة انطباق القالب على المجلس: كيان+نوع 3 · كيان 2 · نوع 1 · افتراضي 0 · لا ينطبق -1 */
export function templateTier(t, council) {
  const o = S(t?.org_id), k = S(t?.council_kind);
  if (o && o !== S(council?.org_id)) return -1;
  if (k && k !== S(council?.kind)) return -1;
  return (o ? 2 : 0) + (k ? 1 : 0);
}

/* قوالب المجلس: اتحاد الطبقات، والأخص يغلب عند تطابق العنوان؛ بالترتيب */
export function templatesFor(full, council) {
  const best = new Map();
  for (const t of liveTemplates(full)) {
    const tier = templateTier(t, council);
    if (tier < 0) continue;
    const key = norm(t.title);
    const cur = best.get(key);
    if (!cur || tier > cur.tier) best.set(key, { t, tier });
  }
  return [...best.values()].map(x => ({ ...x.t, tier: x.tier }))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || norm(a.title).localeCompare(norm(b.title), 'ar'));
}

export const reqRowsOf = (full, councilId) => (full?.council_reqs || [])
  .filter(r => !r.deleted_at && S(r.council_id) === S(councilId))
  .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || S(a.created_at).localeCompare(S(b.created_at)));

/* صفوف البذر: قوالب المجلس غير الموجودة فيه بعد (بالقالب أو بالعنوان) */
export function seedRows(full, council) {
  const rows = reqRowsOf(full, council?.id);
  /* المحذوف ناعماً من قالب لا يُعرض للبذر مجدداً (حذفه قرار، وتراجعه يعيده) */
  const haveT = new Set((full?.council_reqs || []).filter(r => S(r.council_id) === S(council?.id)).map(r => S(r.template_id)).filter(Boolean));
  const haveN = new Set(rows.map(r => norm(r.title)));
  const top = rows.reduce((m, r) => Math.max(m, Number(r.sort_order) || 0), 0);
  return templatesFor(full, council).filter(t => !haveT.has(S(t.id)) && !haveN.has(norm(t.title)))
    .map((t, i) => ({ council_id: S(council.id), template_id: S(t.id), title: norm(t.title).slice(0, MAX_TITLE), status: 'pending',
      auto_kind: t.auto_kind || null, sort_order: top + (i + 1) * 10 }));
}

/* الحالة الفعلية: المقاعد محسوبة، والمسند يتبع مهمته */
export function effectiveStatus(full, council, row) {
  const st = REQ_KEYS.includes(row?.status) ? row.status : 'pending';
  if (st === 'na') return 'na';
  if (row?.auto_kind === 'seats' && council) {
    const sum = seatSummary(seatsOf(full, council));
    return sum.complete ? 'done' : sum.confirmed > 0 ? 'doing' : 'pending';
  }
  if (row?.task_id) {
    const task = (full?.tasks || []).find(t => S(t.id) === S(row.task_id) && !t.deleted_at);   /* G: المحذوفة = غير مرتبط */
    if (task) return task.done ? 'done' : st === 'done' || st === 'pending' ? 'doing' : st;
  }
  return st;
}

export const isOverdue = (row, status, today) => !!(row?.due_on && today && S(row.due_on).slice(0, 10) < today && status !== 'done' && status !== 'na');

/* قائمة متطلبات المجلس بحالتها الفعلية */
export function reqsOf(full, council, today = '') {
  return reqRowsOf(full, council?.id).map(row => {
    const status = effectiveStatus(full, council, row);
    const task = row.task_id ? (full?.tasks || []).find(t => S(t.id) === S(row.task_id) && !t.deleted_at) || null : null;
    const owner = row.owner_individual_id ? (full?.individuals || []).find(p => S(p.id) === S(row.owner_individual_id) && !p.deleted_at) || null : null;
    return { row, id: row.id, title: row.title, status, state_ar: REQ_STATES[status].ar, icon: REQ_STATES[status].icon,
      task, owner, taskOpen: !!(task && !task.done && status !== 'na'), auto: row.auto_kind || null, overdue: isOverdue(row, status, today) };
  });
}

/* الملخص: المنجز من المنطبق (لا ينطبق خارج العدّ)، والمتأخر */
export function reqSummary(list) {
  const applicable = list.filter(r => r.status !== 'na');
  const done = applicable.filter(r => r.status === 'done').length;
  const overdue = list.filter(r => r.overdue).length;
  const total = applicable.length;
  return { total, done, overdue, missing: total - done, seeded: list.length > 0, complete: total > 0 && done === total,
    pct: total ? Math.round(done / total * 100) : 0, line: `المتطلبات ${done}/${total}` + (overdue ? ` · ⚠ ${overdue} متأخر` : '') };
}

/* سطر بطاقة المجلس: «المقاعد 4/6 · المتطلبات 3/7 · ⚠ 1 متأخر» */
export function progressLine(seatSum, reqSum) {
  const parts = [];
  if (seatSum) parts.push(`المقاعد ${seatSum.confirmed}/${seatSum.total}`);
  if (reqSum?.seeded) parts.push(`المتطلبات ${reqSum.done}/${reqSum.total}`);
  if (reqSum?.overdue) parts.push(`⚠ ${reqSum.overdue} متأخر`);
  return parts.join(' · ');
}

/* ما يجب حفظه ليطابق المخزَّن الحالة الفعلية (المسند بمهمة، والمقاعد) */
export function syncPatches(full, councils) {
  const out = [];
  for (const c of councils || []) {
    for (const row of reqRowsOf(full, c.id)) {
      if (!row.task_id && row.auto_kind !== 'seats') continue;
      const st = effectiveStatus(full, c, row);
      if (st !== row.status) out.push({ id: row.id, council_id: S(c.id), from: row.status, status: st });
    }
  }
  return out;
}

/* المصفوفة: رأس لكل كيان، ثم صف لكل مجلس؛ الأعمدة اتحاد العناوين بترتيبها */
export function reqMatrix(full, councils, { orgs = [], kinds = [], lens = 'org', today = '', kind = '', status = '', overdue = false } = {}) {
  const orgName = new Map((orgs || []).map(o => [S(o.id), o.name_ar || '']));
  const colOrder = new Map();
  const rowsAll = [];
  for (const c of councils || []) {
    if (kind && S(c.kind) !== S(kind)) continue;
    const list = reqsOf(full, c, today);
    const sum = reqSummary(list);
    if (status && !list.some(r => r.status === status)) continue;
    if (overdue && !sum.overdue) continue;
    for (const r of list) {
      const k = norm(r.title), so = Number(r.row.sort_order) || 0;
      if (!colOrder.has(k) || colOrder.get(k).so > so) colOrder.set(k, { title: r.title, so });
    }
    rowsAll.push({ council: c, list, sum, cells: new Map(list.map(r => [norm(r.title), r])) });
  }
  const columns = [...colOrder.entries()].sort((a, b) => a[1].so - b[1].so || a[0].localeCompare(b[0], 'ar')).map(([key, v]) => ({ key, title: v.title }));
  const kindName = new Map((kinds || []).map(k => [S(k.id), k.label_ar || S(k.id)]));
  const kindOrd = new Map((kinds || []).map((k, i) => [S(k.id), k.sort_order ?? i]));
  const groups = new Map();
  for (const r of rowsAll) {
    r.org_name = S(r.council.org_id) ? (orgName.get(S(r.council.org_id)) || 'كيان') : 'بلا كيان';
    const gid = lens === 'kind' ? S(r.council.kind) : S(r.council.org_id);
    const name = lens === 'kind' ? (gid ? (kindName.get(gid) || gid) : 'بلا نوع') : r.org_name;
    if (!groups.has(gid)) groups.set(gid, { org: { id: gid, name_ar: name }, key: gid, name_ar: name, rows: [] });
    groups.get(gid).rows.push(r);
  }
  const ord = (g) => lens === 'kind' ? (g.key ? Number(kindOrd.get(g.key) ?? 999) : 1e9) : 0;
  const out = [...groups.values()].sort((a, b) => ord(a) - ord(b) || Number(!a.key) - Number(!b.key) || a.name_ar.localeCompare(b.name_ar, 'ar'));
  for (const g of out) {
    g.rows.sort((a, b) => Number(a.sum.complete) - Number(b.sum.complete) || a.sum.pct - b.sum.pct
      || S(a.council.name_ar).localeCompare(S(b.council.name_ar), 'ar'));
    g.agg = groupAggregate(g.rows);
  }
  return { columns, groups: out, count: rowsAll.length };
}

/* ملخص رأس المجموعة: عدد المجالس، متوسط الإنجاز، المتأخر، والمتطلب الأكثر نقصاً */
export function groupAggregate(rows) {
  const miss = new Map();
  let pct = 0, overdue = 0;
  for (const r of rows) {
    pct += r.sum.pct; overdue += r.sum.overdue;
    for (const q of r.list) if (q.status !== 'done' && q.status !== 'na') { const k = norm(q.title); const m = miss.get(k) || { title: q.title, n: 0 }; m.n++; miss.set(k, m); }
  }
  const top = [...miss.values()].sort((a, b) => b.n - a.n || a.title.localeCompare(b.title, 'ar'))[0] || null;
  return { councils: rows.length, avg: rows.length ? Math.round(pct / rows.length) : 0, overdue, mostMissing: top ? { title: top.title, count: top.n } : null };
}
export const LENSES = { org: 'حسب الكيان', kind: 'حسب نوع المجلس' };

/* عنوان مهمة «اطلب الاستكمال» */
export function completionTitle(council, list) {
  const open = list.filter(r => r.status !== 'done' && r.status !== 'na');
  const sum = reqSummary(list);
  const items = open.map(r => `${r.title}${r.overdue ? ' (متأخر)' : ''}`).join('، ');
  const t = `استكمل متطلبات «${council?.name_ar || ''}»: ${sum.missing} من ${sum.total} غير منجزة — ${items}`;
  return t.length > 300 ? t.slice(0, 297) + '…' : t;
}

/* عنوان مهمة متطلب واحد */
export const reqTaskTitle = (council, req) => {
  const t = `متطلب «${req?.title || ''}» لمجلس «${council?.name_ar || ''}»`;
  return t.length > 300 ? t.slice(0, 297) + '…' : t;
};

/* القوالب مجمّعة بالكيان ثم النوع (لمحرر القوالب) */
export function templateGroups(full, { orgs = [], kinds = [] } = {}) {
  const oName = (id) => id ? ((orgs || []).find(o => S(o.id) === S(id))?.name_ar || 'كيان') : 'كل الكيانات (افتراضي)';
  const kName = (id) => id ? ((kinds || []).find(k => S(k.id) === S(id))?.label_ar || id) : 'كل الأنواع';
  const g = new Map();
  for (const t of liveTemplates(full)) {
    const o = S(t.org_id), k = S(t.council_kind);
    if (!g.has(o)) g.set(o, { org_id: o || null, name_ar: oName(o), kinds: new Map() });
    const og = g.get(o);
    if (!og.kinds.has(k)) og.kinds.set(k, { council_kind: k || null, label_ar: kName(k), items: [] });
    og.kinds.get(k).items.push(t);
  }
  return [...g.values()].sort((a, b) => Number(!!a.org_id) - Number(!!b.org_id) || a.name_ar.localeCompare(b.name_ar, 'ar'))
    .map(og => ({ ...og, kinds: [...og.kinds.values()].sort((a, b) => Number(!!a.council_kind) - Number(!!b.council_kind) || a.label_ar.localeCompare(b.label_ar, 'ar'))
      .map(kg => ({ ...kg, items: kg.items.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)) })) }));
}

/* نقل عنصر خطوة في قائمة مرتبة: يعيد ترقيمات sort_order الجديدة للعنصرين أو null */
export function swapOrder(list, id, dir) {
  const i = list.findIndex(x => S(x.id) === S(id)), j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= list.length) return null;
  const a = list[i], b = list[j];
  const ao = Number(a.sort_order ?? (i + 1) * 10), bo = Number(b.sort_order ?? (j + 1) * 10);
  const [na, nb] = ao === bo ? [bo + (dir < 0 ? -1 : 1), ao] : [bo, ao];
  return [{ id: a.id, from: a.sort_order ?? null, to: na }, { id: b.id, from: b.sort_order ?? null, to: nb }];
}
