/**
 * lenses-model.js («مركز المنظورات»)
 * ثلاث نظرات على البيانات القائمة بلا ترحيل ولا مبالغ:
 *  • المحافظ (pf): صفوف الكيانات × أنواع المحافظ (نمو · تأسيس · رؤية، و«أخرى» عند الحاجة)؛
 *    الخلية: عدد الأعمال، توزيع الصحة، المتأخر، والمرتبط من خارجها (🔗).
 *  • المجالس (council): صفوف الكيانات × أنواع المجالس؛ الخلية: المقاعد المثبتة والمتطلبات المنجزة والمتأخرة.
 *  • الكيانات (org): بطاقة لكل كيان بالبراندات والمجالس واكتمالها والمحافظ بنوعها.
 * نموذج نقي: يقرأ full (store.full أو بيانات الاختبار) ولا يكتب؛ النطاق يصل في opts.councils.
 * الصحة والحالة تُحقنان (healthOf / statusOf) فيبقى النموذج بلا متجر.
 */
import { homeOf, LINK_ROLES, visibleLinks } from './links-model.js';
import { lifeOf } from './lifecycle-model.js';
import { verdictOfData } from './health-model.js';   /* L1: الحكم الموحّد */
import { seatsOf, seatSummary } from './seats-model.js';
import { reqsOf, reqSummary } from './reqs-model.js';
import { resolveKind, kindList } from './kind-model.js';
import { resolveHome } from './hierarchy-model.js';
import { isDone } from './health-model.js';   /* D1: تعريف المنجز الواحد */

export const LENS_KEYS = ['pf', 'council', 'org'];
export const LENS_LABEL = { pf: 'المحافظ', council: 'المجالس', org: 'الكيانات' };
export const lensOf = (v) => (LENS_KEYS.includes(v) ? v : 'pf');
export const OTHER = '_other';
export const NO_ORG = '_none';
export const HEALTH_KEYS = ['on_track', 'at_risk', 'late'];
const WORK_TABLES = ['products', 'initiatives', 'projects'];
export const WORK_KIND_LABEL = { products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' };

const S = (v) => (v == null ? '' : String(v));
const live = (r) => !!r && !r.deleted_at && !r.archived_at && r.is_active !== false;
const bySort = (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0);
const blankHealth = () => ({ on_track: 0, at_risk: 0, late: 0, other: 0 });

/* L1: لا قاعدة بديلة: الافتراضي بلا متجر هو الحكم الموحّد من البيانات (verdictOfData) */
export const healthBucket = (h) => (HEALTH_KEYS.includes(h) ? h : 'other');

/* السياق المشترك: المجالس والكيانات والأنواع والأعمال الحية، كلٌّ بموطنه.
   opts.works: الأعمال المعدودة في مستوى الصفحة (worksAtLevel)؛ إن مُرّرت عُدّ منها وحدها، فمجموع الخلايا وسطر «خارج المحافظ» = رقم الصفحة.
   opts.within: مسند ما يخص الصفحة (أعمال البراند)؛ ما سقط بالفترة أو الوسوم منه يبقى في outsideByPf ليُعرض باهتاً بلا عدّ. */
export function lensContext(full, opts = {}) {
  const today = opts.today || '';
  /* الحالة الفعلية (الموروثة من الخط والمحفظة والمجلس والكيان) من lifecycle-model، أو المحقونة من store.life */
  const life = opts.statusOf ? null : lifeOf(full || {});
  const statusOf = opts.statusOf || ((r, t) => life.status(t, r));
  const graph = visibleLinks(full || {});
  const visibleCouncils = new Map(graph.councils.map(c => [S(c.id), c]));
  const councils = (opts.councils || graph.councils).filter(c => graph.visible.has(S(c.id)) && !c._virtual && statusOf(c, 'councils') !== 'archived');
  const cById = new Map(councils.map(c => [S(c.id), c]));
  const allOrgs = (opts.orgs || full?.orgs || []).filter(o => live(o) && statusOf(o, 'orgs') !== 'archived').sort(bySort);
  const ckRaw = opts.councilKinds || full?.council_kinds || [], pkRaw = opts.portfolioKinds || full?.portfolio_kinds || [];
  const ckinds = kindList('council', ckRaw), pkinds = kindList('portfolio', pkRaw);   /* S1: القياسية أولاً بترتيبها */
  const orgOfCouncil = (c) => (c?.org_id && allOrgs.some(o => S(o.id) === S(c.org_id)) ? S(c.org_id) : NO_ORG);

  /* صفوف الكيانات: ما له مجلس في النطاق، وبلا نطاق كل كيان حي؛ «بلا كيان» إن وُجد مجلس بلا كيان */
  const withCouncil = new Set(councils.map(orgOfCouncil));
  let rows = allOrgs.filter(o => (opts.restricted ? withCouncil.has(S(o.id)) : true)).map(o => ({ id: S(o.id), name: o.name_ar || o.name || '' }));
  if (withCouncil.has(NO_ORG)) rows.push({ id: NO_ORG, name: 'بلا كيان' });
  if (opts.org) rows = rows.filter(r => r.id === S(opts.org));

  const pkindOf = (p, c) => {
    const k = resolveKind('portfolio', p, { kinds: pkRaw, council: c });
    return k && pkinds.some(x => S(x.id) === k) ? k : OTHER;
  };
  const ckindOf = (c) => { const k = resolveKind('council', c, { kinds: ckRaw }); return k && ckinds.some(x => S(x.id) === k) ? k : OTHER; };

  const portfolios = (full?.portfolios || []).filter(p => live(p) && statusOf(p, 'portfolios') !== 'archived' && (!opts.portfolioId || S(p.id) === S(opts.portfolioId)) && cById.has(S(p.council_id))).slice().sort(bySort)
    .map(p => { const c = cById.get(S(p.council_id)); return { id: S(p.id), name: p.name_ar || '', row: p, councilId: S(c.id), councilName: c.name_ar || '', org: orgOfCouncil(c), kind: pkindOf(p, c) }; });
  const pfById = new Map(portfolios.map(p => [p.id, p]));

  /* المراحل مفهرسة مرة واحدة */
  const phasesBy = new Map();
  for (const ph of full?.project_phases || []) { if (ph.deleted_at) continue; const k = S(ph.item_id); (phasesBy.get(k) || phasesBy.set(k, []).get(k)).push(ph); }

  /* المفاهيم الحية وحدها تعطي موطناً (المحذوف والمؤرشف لا) */
  const concepts = new Map((full?.concepts || []).filter(c => live(c) && statusOf(c, 'concepts') !== 'archived').map(c => [S(c.id), c]));
  const allConceptIds = new Set((full?.concepts || []).map(c => S(c.id)));
  const items = new Map();
  for (const t of WORK_TABLES) for (const r of full?.[t] || []) items.set(S(r.id), { t, r });
  /* موطن العمل بقاعدة links-model.itemPortfolio نفسها (التجاوز ثم خط الأب)، فيتفق «الموطن» و«المرتبط».
     الامتداد الوحيد: العمل الفرعي بلا خط (parent_item_id) يرث موطن العمل الأب، وitemPortfolio يعيد له null
     فلا يُعدّ «موطنه هنا» هناك؛ لذا يُستبعد المرتبط الذي موطنه (بهذه القاعدة) في المحفظة نفسها. */
  const pfOfItem = (r, depth = 0) => {
    if (!r || depth > 6) return '';
    const h = resolveHome(r, full);   /* S1: يتسامح مع parent_id المشير إلى منتج */
    if (h.conceptId && allConceptIds.has(h.conceptId) && !concepts.has(h.conceptId)) return '';   /* خطه محذوف أو مؤرشف */
    return S(h.portfolioId || '');
  };
  /* العمل حي: غير محذوف، وغير مؤرشف بنفسه ولا بآبائه (والعمل الأب كذلك) */
  const workLive = (t, r, depth = 0) => {
    if (!live(r) || statusOf(r, t) === 'archived' || depth > 6) return false;
    const pid = r.parent_item_id || (concepts.has(S(r.parent_id)) ? null : r.parent_id);
    const parent = pid ? items.get(S(pid)) : null;
    return parent ? workLive(parent.t, parent.r, depth + 1) : true;
  };
  const healthOf = opts.healthOf || ((r) => verdictOfData(full, r, today || undefined));
  const workOf = (t, r) => {
    const ph = phasesBy.get(S(r.id)) || [];
    const starts = ph.map(p => S(p.start_date).slice(0, 10)).filter(Boolean).sort();
    const ends = ph.map(p => S(p.end_date).slice(0, 10)).filter(Boolean).sort();
    const health = healthOf(r);
    return { id: S(r.id), table: t, name: r.name || r.name_ar || '', kindLabel: r.entity_type || WORK_KIND_LABEL[t],
      health, bucket: healthBucket(health), status: statusOf(r, t), start: starts[0] || '', end: ends[ends.length - 1] || '',
      overdue: healthBucket(health) === 'late' ? 1 : 0 };   /* P1a: العمل المتأخر بالحكم الواحد، لا عدد مراحله */
  };
  const counted = opts.works ? new Set(opts.works.map(w => S(w.id))) : null;
  const keep = counted ? (r) => counted.has(S(r.id)) : opts.keep;
  const put = (m, k, v) => (m.get(k) || m.set(k, []).get(k)).push(v);
  const worksByPf = new Map(), outsideByPf = new Map();
  const homeById = new Map();   /* العمل الحي ← موطنه (أي محفظة حية، داخل النطاق أو خارجه) */
  for (const { t, r } of items.values()) {
    if (!workLive(t, r) || isDone(r)) continue;   /* D1: المنجز (المغلق والمكتمل) خارج العدّ */
    const pf = pfOfItem(r);
    homeById.set(S(r.id), pf);                   /* الروابط علاقة لا صحة: لا يصفّيها شريط السياق */
    if (!pfById.has(pf)) continue;
    if (!keep || keep(r)) put(worksByPf, pf, workOf(t, r));   /* P1a: مرشّح شريط السياق (الكيانات والملخص) */
    else if (!opts.within || opts.within(r)) put(outsideByPf, pf, workOf(t, r));
  }
  for (const m of [worksByPf, outsideByPf]) for (const list of m.values()) list.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  /* لا نُظهر ارتباط العمل إذا كان موطنه خارج النطاق المسموح. */
  const homeInScope = (id) => { const h = homeById.get(id); return h !== undefined && (opts.restricted ? pfById.has(h) : true); };
  /* نفس روابط الخريطة. قد يكون الهدف مجلساً بلا محفظة أو عملاً في محفظة أخرى. */
  const linksByPf = new Map(), sharedByOrg = new Map(), directByCouncil = new Map();
  for (const { link, home, target } of graph.entries()) {
    const id = S(link.item_id), pf = target.pfId;
    if (!homeInScope(id) || !cById.has(target.councilId) || (opts.portfolioId && pf !== S(opts.portfolioId))) continue;
    const dest = orgOfCouncil(cById.get(target.councilId));
    const source = orgOfCouncil(visibleCouncils.get(S(home.councilId)));
    if (source !== dest) {
      if (!sharedByOrg.has(dest)) sharedByOrg.set(dest, new Set());
      sharedByOrg.get(dest).add(id);
    }
    if (!pf) {   /* مرتبط بالمجلس مباشرة بلا محفظة: يُسرد ولا يُعدّ */
      if (S(home.councilId) !== S(target.councilId)) {
        const d = directByCouncil.get(S(target.councilId)) || directByCouncil.set(S(target.councilId), new Map()).get(S(target.councilId));
        (d.get(id) || d.set(id, new Set()).get(id)).add(link.role);
      }
      continue;
    }
    if (!pfById.has(pf)) continue;
    const m = linksByPf.get(pf) || linksByPf.set(pf, new Map()).get(pf);
    const roles = m.get(id) || m.set(id, new Set()).get(id);
    roles.add(link.role);
  }
  return { full, today, councils, cById, rows, ckinds, pkinds, portfolios, pfById, worksByPf, outsideByPf, directByCouncil, works: opts.works || null, orgOfCouncil, ckindOf, workOf, healthOf, items, linksByPf, sharedByOrg, homeById, homeInScope, statusOf };
}

/* العمل المرتبط بصيغة العمل نفسها، وشارة موطنه واسم كيانه */
function linkedRow(ctx, id, roles) {
  const { t, r } = ctx.items.get(id);
  const c = (ctx.full?.councils || []).find(x => S(x.id) === S(resolveHome(r, ctx.full).councilId));
  const org = c?.org_id ? (ctx.full?.orgs || []).find(o => S(o.id) === S(c.org_id) && live(o)) : null;
  return { ...ctx.workOf(t, r), linked: true, home: homeOf(ctx.full, r)?.label || '', orgName: org?.name_ar || org?.name || 'بلا كيان', roles: [...roles].map(k => LINK_ROLES[k]?.ar || k) };
}
const byName = (a, b) => a.name.localeCompare(b.name, 'ar');
/* الأعمال المرتبطة بمحفظة من خارجها (🔗) */
export function sharedInto(ctx, pfId) {
  const out = [];
  for (const [id, roles] of ctx.linksByPf.get(pfId) || []) {
    if (!ctx.homeInScope(id) || ctx.homeById.get(id) === pfId) continue;   /* حي، موطنه في النطاق، وليس هنا */
    out.push(linkedRow(ctx, id, roles));
  }
  return out.sort(byName);
}
/* الأعمال المرتبطة بمجلس مباشرة بلا محفظة */
export const directInto = (ctx, councilId) => [...(ctx.directByCouncil.get(S(councilId)) || [])].map(([id, roles]) => linkedRow(ctx, id, roles)).sort(byName);

const colsOf = (kinds, used) => {
  const cols = kinds.map(k => ({ id: S(k.id), label: k.label_ar || S(k.id), color: k.color || null }));
  if (used.has(OTHER)) cols.push({ id: OTHER, label: 'أخرى', color: null });
  return cols;
};

/* ─── منظور المحافظ ─── */
export function pfLens(full, opts = {}) {
  const ctx = opts.ctx || lensContext(full, opts);
  const rowIds = new Set(ctx.rows.map(r => r.id));
  const pfs = ctx.portfolios.filter(p => rowIds.has(p.org));
  const cols = colsOf(ctx.pkinds, new Set(pfs.map(p => p.kind)));
  const blank = () => ({ n: 0, health: blankHealth(), overdue: 0, shared: 0, pfs: 0 });
  const cells = {};
  const total = Object.fromEntries(cols.map(c => [c.id, blank()]));
  const sharedIds = {};   /* مفتاح الخلية أو العمود ← معرّفات المرتبط المميزة */
  for (const r of ctx.rows) for (const c of cols) cells[r.id + '|' + c.id] = blank();
  for (const r of ctx.rows) for (const c of cols) {
    const cell = cells[r.id + '|' + c.id];
    const here = pfs.filter(p => p.org === r.id && p.kind === c.id);
    const own = new Set();
    for (const p of here) {
      cell.pfs++;
      for (const w of ctx.worksByPf.get(p.id) || []) { own.add(w.id); cell.n++; cell.health[w.bucket]++; if (w.overdue) cell.overdue++; }
    }
    const shared = new Set();
    for (const p of here) for (const w of sharedInto(ctx, p.id)) if (!own.has(w.id)) shared.add(w.id);
    cell.shared = shared.size;
    sharedIds[r.id + '|' + c.id] = shared;
    const colOwn = sharedIds['own|' + c.id] || (sharedIds['own|' + c.id] = new Set());
    for (const id of own) colOwn.add(id);
    const colShared = sharedIds['col|' + c.id] || (sharedIds['col|' + c.id] = new Set());
    for (const id of shared) colShared.add(id);
    const t = total[c.id];
    t.n += cell.n; t.overdue += cell.overdue; t.pfs += cell.pfs;
    for (const k of Object.keys(t.health)) t.health[k] += cell.health[k];
  }
  /* 🔗 المجموع: أعمال مميزة مرتبطة بالنوع من خارجه (ما موطنه في النوع نفسه لا يُعدّ) */
  for (const c of cols) {
    const own = sharedIds['own|' + c.id] || new Set();
    total[c.id].shared = [...(sharedIds['col|' + c.id] || [])].filter(id => !own.has(id)).length;
  }
  return { rows: ctx.rows, cols, cells, total, sharedIds };
}

/* تفاصيل خلية: محافظ الكيان من النوع بأعمالها (📍 موطن) والمرتبطة بها (🔗) */
export function pfCellDetail(full, orgId, kindId, opts = {}) {
  const ctx = opts.ctx || lensContext(full, opts);
  const col = colsOf(ctx.pkinds, new Set([kindId])).find(c => c.id === S(kindId));
  const org = ctx.rows.find(r => r.id === S(orgId));
  if (!org || !col) return null;
  const portfolios = ctx.portfolios.filter(p => p.org === org.id && p.kind === col.id).map(p => {
    const works = (ctx.worksByPf.get(p.id) || []).map(w => ({ ...w, linked: false }));
    const own = new Set(works.map(w => w.id));
    return { id: p.id, name: p.name, councilId: p.councilId, councilName: p.councilName, works, linked: sharedInto(ctx, p.id).filter(w => !own.has(w.id)) };
  });
  return { org, kind: col, portfolios };
}

/* ─── منظور المجالس ─── */
export function councilFacts(full, c, today = '') {
  const seats = seatSummary(seatsOf(full, c));
  const reqs = reqSummary(reqsOf(full, c, today));
  return { id: S(c.id), name: c.name_ar || '', icon: c.icon || '', seats: { confirmed: seats.confirmed, total: seats.total, complete: seats.complete },
    reqs: { done: reqs.done, total: reqs.total, overdue: reqs.overdue, seeded: reqs.seeded, complete: reqs.complete } };
}
export function councilLens(full, opts = {}) {
  const ctx = opts.ctx || lensContext(full, opts);
  const rowIds = new Set(ctx.rows.map(r => r.id));
  const cs = ctx.councils.filter(c => rowIds.has(ctx.orgOfCouncil(c)));
  const cols = colsOf(ctx.ckinds, new Set(cs.map(ctx.ckindOf)));
  const cells = {};
  for (const r of ctx.rows) for (const k of cols) cells[r.id + '|' + k.id] = [];
  for (const c of cs) cells[ctx.orgOfCouncil(c) + '|' + ctx.ckindOf(c)]?.push(councilFacts(full, c, ctx.today));
  return { rows: ctx.rows, cols, cells };
}

/* ─── منظور الكيانات ─── */
export function orgLens(full, opts = {}) {
  const ctx = opts.ctx || lensContext(full, opts);
  const pf = pfLens(full, { ...opts, ctx });
  return ctx.rows.map(r => {
    const councils = ctx.councils.filter(c => ctx.orgOfCouncil(c) === r.id).map(c => {
      const k = ctx.ckinds.find(x => S(x.id) === ctx.ckindOf(c));
      return { ...councilFacts(full, c, ctx.today), kindLabel: k?.label_ar || 'أخرى' };
    });
    const kinds = pf.cols.map(c => ({ id: c.id, label: c.label, ...pf.cells[r.id + '|' + c.id] })).filter(k => k.pfs);
    const brands = r.id === NO_ORG ? 0 : (full?.brands || []).filter(b => live(b) && ctx.statusOf(b, 'brands') !== 'archived' && S(b.org_id) === r.id).length;
    /* تعدّد المجالس أو الأدوار لا يكرر العمل عند الكيان المستضيف. */
    return { id: r.id, name: r.name, brands, councils, kinds,
      works: kinds.reduce((s, k) => s + k.n, 0), shared: ctx.sharedByOrg.get(r.id)?.size || 0 };
  });
}

/* المعاملات المقبولة في الرابط */
export function lensParams(params = {}) {
  return { lv: lensOf(params.lv), kind: S(params.lvk), org: S(params.lvo) };
}
