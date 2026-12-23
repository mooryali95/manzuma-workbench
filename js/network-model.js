/**
 * network-model.js (N2 «خريطة الشبكة»)
 * نموذج نقي: الشبكة كاملة للمستوى الحالي في ثلاثة أعمدة: الكيان | المجالس والمحافظ | الأعمال.
 *
 *   الكيان ← مجالسه (بترتيب النوع: تأسيسي، تنفيذي، أمناء، ثم المخصص)
 *   الكيان ← مجموعات المحافظ بالنوع (🏗 تأسيس · 🌱 نمو · 🔭 رؤية) ← المحافظ ← الأعمال (المفاهيم والمنتجات والأعمال بموطنها resolveHome)
 *   المجلس ← المحافظ التي يحكمها (وصلة «يحكم»)
 *   🔗 روابط wb_item_links (متقطعة بلون الدور كخريطة العلاقات)، ومنها العابرة للكيانات.
 *   R4: «أنشأ» بين الكيانات (created_by_org_id، ومنه التخرّج N3) حافة type='created' من الأم إلى الابن.
 *
 * لكل عقدة: الاسم، النوع، الحكم (verdictOf للأعمال؛ الأسوأ للحاويات مع العدّ)، المهام المفتوحة والمتأخرة
 * (بدوال N1: taskOrgOf / taskCouncilId / taskPortfolioId؛ المنجزة خارج العدّ).
 * الصلاحية: visibleWorks (المحافظ × رؤية المجلس × الحي)، والمؤرشف والمحذوف خارجها.
 * مختبر في tests/network-model.test.mjs.
 */
import { fixCouncilName as nm } from './terms.js';   /* P1a: أسماء المجالس للعرض */
import { applyLevel, TOP, orgsList } from './level-model.js';
import { visibleWorks, seesPortfolios, liveWork } from './visible-works.js';
import { resolveHome } from './hierarchy-model.js';
import { resolvePortfolioKind, resolveCouncilKind, kindOrder } from './kind-model.js';
import { taskPfKind, PF_ICON, PF_LABEL, PF_KINDS } from './task-pf-model.js';
import { visibleLinks, LINK_ROLES } from './links-model.js';
import { verdictOfData } from './health-model.js';
import { riyadhToday } from './dates.js';
import { createdEdges, orgHref } from './created-by-model.js';   /* R4 */

const S = (v) => (v == null ? '' : String(v));
const live = (r) => !!r && !r.deleted_at && !r.archived_at && r.is_active !== false;
const enc = encodeURIComponent;
export const NONE_ORG = '_none';
/* ترتيب السوء: الأول أسوأ. الموقوف خارج الحكم */
export const VERDICT_RANK = ['late', 'at_risk', 'on_track', 'noplan'];
export const KIND_OF_TABLE = { products: 'product', initiatives: 'initiative', projects: 'project' };
const TABLE_OF = (full, id) => { for (const t of ['products', 'initiatives', 'projects']) if ((full?.[t] || []).some(r => S(r.id) === S(id))) return t; return 'projects'; };

/* فلاتر الشبكة من الرابط */
export function netFilters(params = {}) {
  const pk = PF_KINDS.includes(S(params.pk)) ? S(params.pk) : '';
  return { pk, council: S(params.f_c).split(',').filter(Boolean)[0] || '', q: S(params.nq).trim(), tasks: S(params.nt) !== '0' };
}

export const nodeHref = (n) => {
  const id = enc(S(n.rid));
  switch (n.type) {
    case 'org': return n.rid === NONE_ORG ? '#councils?f_o=&at=none' : orgHref(n.rid);
    case 'council': return `#council?id=${id}`;
    case 'portfolio': return `#portfolio?pf=${id}`;
    case 'concept': return `#concept?id=${id}`;
    case 'item': return `#item?id=${id}`;
    default: return '';
  }
};

/* الأسوأ مع العدّ */
export function aggregate(verdicts) {
  const counts = {};
  for (const v of verdicts) if (v) counts[v] = (counts[v] || 0) + 1;
  const worst = VERDICT_RANK.find(v => counts[v]) || (counts.paused ? 'paused' : null);
  return { worst, counts };
}

/**
 * buildNetwork(full, level, access, opts) → { nodes: Map(id→node), order: [ids], roots: [ids], edges: [], summary }
 * opts: { verdictOf(raw)→verdict, today 'YYYY-MM-DD', filters (netFilters) }
 */
export function buildNetwork(full = {}, level = TOP, access = null, opts = {}) {
  const f = full || {};
  const today = opts.today || riyadhToday();
  const verdict = opts.verdictOf || ((raw) => verdictOfData(f, raw, today));
  const flt = { pk: '', council: '', q: '', tasks: true, ...(opts.filters || {}) };
  const lv = applyLevel(f, level);
  const seeC = typeof access?.canSeeCouncil === 'function' ? access.canSeeCouncil : null;
  const showPf = seesPortfolios(access);

  let councils = lv.councils.filter(c => !c._virtual && live(c) && (!seeC || seeC(S(c.id))));
  const orgLive = new Set(orgsList(f).map(o => o.id));
  councils = councils.filter(c => c.org_id == null || c.org_id === '' || orgLive.has(S(c.org_id)));
  if (flt.council) councils = councils.filter(c => S(c.id) === flt.council);
  const cById = new Map(councils.map(c => [S(c.id), c]));
  const pfKind = (p) => { const k = resolvePortfolioKind(p, { kinds: f.portfolio_kinds || [], council: cById.get(S(p.council_id)) }); return PF_KINDS.includes(k) ? k : 'founding'; };
  let portfolios = showPf ? lv.portfolios.filter(p => live(p) && cById.has(S(p.council_id))) : [];
  if (flt.pk) portfolios = portfolios.filter(p => pfKind(p) === flt.pk);
  const pById = new Map(portfolios.map(p => [S(p.id), p]));
  const works = visibleWorks(f, access, { level }).filter(w => pById.has(S(resolveHome(w, f).portfolioId)));
  const concepts = showPf ? (f.concepts || []).filter(c => live(c) && pById.has(S(c.portfolio_id))) : [];

  const nodes = new Map();
  const edges = [];
  const add = (n) => { const node = { tasks: 0, overdue: 0, verdict: null, counts: {}, children: [], links: 0, ...n }; node.href = nodeHref(node); nodes.set(node.id, node); if (node.parent) nodes.get(node.parent)?.children.push(node.id); return node; };
  const orgKey = (c) => (c.org_id == null || c.org_id === '' ? NONE_ORG : S(c.org_id));

  /* الكيانات: ما له مجلس في المستوى، أو كيان المستوى نفسه */
  const orgIds = [];
  for (const o of orgsList(f)) if (councils.some(c => orgKey(c) === o.id) || (S(lv.orgId) === o.id && !flt.council)) orgIds.push(o.id);
  if (councils.some(c => orgKey(c) === NONE_ORG)) orgIds.push(NONE_ORG);
  for (const oid of orgIds) {
    const o = (f.orgs || []).find(x => S(x.id) === oid);
    add({ id: 'org:' + oid, rid: oid, type: 'org', col: 0, label: o ? (o.name_ar || '') : 'بلا كيان', org: oid });
  }
  /* R4: «أنشأ» بين كيانين مرسومين (التخرّج born_from و«أنشأه» اليدوي) */
  for (const e of createdEdges(f, orgIds)) edges.push(e);
  /* المجالس بترتيب النوع */
  const ck = (c) => resolveCouncilKind(c, { kinds: f.council_kinds || [] });
  const sorted = councils.slice().sort((a, b) => kindOrder('council', ck(a), f.council_kinds || []) - kindOrder('council', ck(b), f.council_kinds || [])
    || (a.sort_order ?? 0) - (b.sort_order ?? 0) || S(a.name_ar).localeCompare(S(b.name_ar), 'ar'));
  for (const c of sorted) {
    const oid = orgKey(c);
    add({ id: 'council:' + c.id, rid: S(c.id), type: 'council', col: 1, label: nm(c.name_ar || ''), kind: ck(c) || '', parent: 'org:' + oid, org: oid, governs: [] });
    edges.push({ from: 'org:' + oid, to: 'council:' + c.id, type: 'contain' });
  }
  /* مجموعات النوع ثم المحافظ */
  for (const oid of orgIds) for (const k of PF_KINDS) {
    const pfs = portfolios.filter(p => orgKey(cById.get(S(p.council_id))) === oid && pfKind(p) === k)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || S(a.name_ar).localeCompare(S(b.name_ar), 'ar'));
    if (!pfs.length) continue;
    const gid = `kind:${oid}:${k}`;
    add({ id: gid, rid: k, type: 'kind', col: 1, label: PF_LABEL[k] || k, kind: k, icon: PF_ICON[k], parent: 'org:' + oid, org: oid });
    edges.push({ from: 'org:' + oid, to: gid, type: 'contain' });
    for (const p of pfs) {
      const pid = 'portfolio:' + p.id;
      add({ id: pid, rid: S(p.id), type: 'portfolio', col: 1, label: p.name_ar || '', kind: k, icon: PF_ICON[k], parent: gid, org: oid, council: S(p.council_id) });
      edges.push({ from: gid, to: pid, type: 'contain' });
      const cn = nodes.get('council:' + p.council_id);
      if (cn) { cn.governs.push(pid); edges.push({ from: cn.id, to: pid, type: 'govern' }); }
    }
  }
  /* الأعمال: المفاهيم ثم المنتجات والأعمال تحت محفظتها */
  for (const c of concepts) {
    const pid = 'portfolio:' + c.portfolio_id, pn = nodes.get(pid);
    add({ id: 'concept:' + c.id, rid: S(c.id), type: 'concept', col: 2, label: c.name || c.name_ar || '', kind: 'concept', parent: pid, org: pn.org, council: pn.council });
    edges.push({ from: pid, to: 'concept:' + c.id, type: 'contain' });
  }
  const workConcept = new Map();
  for (const w of works) {
    const h = resolveHome(w, f), pid = 'portfolio:' + h.portfolioId, pn = nodes.get(pid);
    const table = TABLE_OF(f, w.id);
    const v = verdict(w);
    add({ id: 'item:' + w.id, rid: S(w.id), type: 'item', col: 2, label: w.name || w.name_ar || '', kind: KIND_OF_TABLE[table], parent: pid, org: pn.org, council: pn.council, verdict: v, counts: v ? { [v]: 1 } : {} });
    edges.push({ from: pid, to: 'item:' + w.id, type: 'contain' });
    if (h.conceptId) workConcept.set('item:' + w.id, 'concept:' + h.conceptId);
  }

  /* البحث: يُبقي المطابق وأصوله وفروعه */
  if (flt.q) {
    const qq = flt.q.toLowerCase();
    const keep = new Set();
    const up = (id) => { while (id && !keep.has(id)) { keep.add(id); id = nodes.get(id)?.parent; } };
    const down = (id) => { keep.add(id); for (const c of nodes.get(id).children) down(c); };
    for (const n of nodes.values()) if (n.label.toLowerCase().includes(qq)) { up(n.id); down(n.id); }
    for (const id of [...nodes.keys()]) if (!keep.has(id)) nodes.delete(id);
    for (const n of nodes.values()) { n.children = n.children.filter(c => nodes.has(c)); if (n.governs) n.governs = n.governs.filter(c => nodes.has(c)); }
    for (let i = edges.length - 1; i >= 0; i--) if (!nodes.has(edges[i].from) || !nodes.has(edges[i].to)) edges.splice(i, 1);
  }

  /* المهام بعد كل فلتر وبحث: تُحسب المهمة فقط إن كان موطنها (أعمق عقدة) مرسوماً، ثم على أصوله المرسومة ومجلسه الحاكم */
  const tasks = (f.tasks || []).filter(t => t && !t.done && !t.deleted_at && t.link_level && t.link_level !== 'cmo');
  const brandLive = (b) => !!b && !b.deleted_at && !b.archived_at && b.is_active !== false;
  const levelOk = (t) => !flt.pk || taskPfKind(f, t) === flt.pk;
  const homeOf = (t) => {
    const lv = t.link_level, id = S(t.link_id);
    if (lv === 'item' || lv === 'concept' || lv === 'portfolio') return `${lv}:${id}`;
    if (lv === 'council') return levelOk(t) ? 'council:' + id : null;
    if (lv === 'org') return !flt.council && levelOk(t) ? 'org:' + id : null;
    if (lv === 'brand') {
      const b = (f.brands || []).find(x => S(x.id) === id);
      if (!brandLive(b)) return null;
      if (b.portfolio_id != null && nodes.has('portfolio:' + b.portfolio_id)) return 'portfolio:' + b.portfolio_id;
      return b.org_id != null && !flt.council && levelOk(t) ? 'org:' + b.org_id : null;
    }
    return null;
  };
  let openTasks = 0, overdueTasks = 0;
  for (const t of tasks) {
    const home = homeOf(t);
    if (!home || !nodes.has(home)) continue;
    const late = !!t.due_date && t.due_date < today;
    const hit = new Set();
    for (let id = home; id && nodes.has(id); id = nodes.get(id).parent) hit.add(id);
    if (workConcept.has(home) && nodes.has(workConcept.get(home))) hit.add(workConcept.get(home));
    const pfId = [...hit].find(id => id.startsWith('portfolio:'));
    const gov = pfId ? 'council:' + nodes.get(pfId).council : null;
    if (gov && nodes.has(gov)) hit.add(gov);
    openTasks++; if (late) overdueTasks++;
    for (const id of hit) { const n = nodes.get(id); n.tasks++; if (late) n.overdue++; }
  }

  /* الأحكام المجمعة للحاويات (الأسوأ) من العقد الباقية */
  const roll = (id) => {
    const n = nodes.get(id);
    if (n.type === 'item') return n.verdict ? [n.verdict] : [];
    let vs = [];
    for (const c of n.children) vs = vs.concat(roll(c));
    if (n.type === 'concept') vs = vs.concat([...workConcept].filter(([w, cc]) => cc === id && nodes.has(w)).map(([w]) => nodes.get(w).verdict).filter(Boolean));
    const a = aggregate(vs);
    n.verdict = a.worst; n.counts = a.counts;
    return n.type === 'concept' ? [] : vs;   /* أعمال المفهوم محسوبة في محفظتها مباشرة */
  };
  for (const oid of orgIds) if (nodes.has('org:' + oid)) roll('org:' + oid);
  for (const n of nodes.values()) if (n.type === 'council') { const a = aggregate(n.governs.flatMap(p => Object.entries(nodes.get(p).counts).flatMap(([v, k]) => Array(k).fill(v)))); n.verdict = a.worst; n.counts = a.counts; }

  /* 🔗 الروابط بين العقد الباقية */
  let linkCount = 0;
  const LV = visibleLinks(f);
  for (const e of LV.entries({ includeLocal: false })) {
    const from = 'item:' + e.row.id;
    if (!nodes.has(from)) continue;
    let to = `${e.link.target_kind}:${S(e.link.target_id)}`;
    if (!nodes.has(to)) to = e.target.key;
    if (!nodes.has(to) || to === from) continue;
    const cross = nodes.get(from).org !== nodes.get(to).org;
    edges.push({ from, to, type: 'link', role: e.link.role, icon: LINK_ROLES[e.link.role]?.icon || '🔗', role_ar: LINK_ROLES[e.link.role]?.ar || '', cross });
    nodes.get(from).links++; nodes.get(to).links++;
    linkCount++;
  }

  const count = (t) => [...nodes.values()].filter(n => n.type === t).length;
  const summary = {
    orgs: [...nodes.values()].filter(n => n.type === 'org' && n.rid !== NONE_ORG).length,
    councils: count('council'), portfolios: count('portfolio'), works: count('item'),
    tasks: openTasks, overdue: overdueTasks, links: edges.filter(e => e.type === 'link').length
  };
  const roots = orgIds.map(o => 'org:' + o).filter(id => nodes.has(id));
  return { nodes, roots, edges, summary, filters: flt, linkCount };
}

/* سطر الملخص */
export function summaryLine(s, { tasks = true } = {}) {
  const parts = [`${s.orgs} كيان`, `${s.councils} مجلس`, `${s.portfolios} محفظة`, `${s.works} عمل`];
  if (tasks) parts.push(`${s.tasks} مهمة مفتوحة (${s.overdue} متأخرة)`);
  parts.push(`${s.links} رابط مشترك`);
  return parts.join(' · ');
}

export { liveWork };
