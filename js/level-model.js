/**
 * level-model.js (V1 «شريط المستوى»)
 * المستوى هو النطاق الوحيد: منظومة قيمة (القابضة = الكل) ← الكيان ← البراند.
 * يُحمل في الرابط بمعاملين موجودين أصلاً: f_o (الكيان) وf_b (البراند)؛ بلا f_o = «منظومة قيمة».
 * المجلس (f_c، council=، c=) والمحفظة (f_pf، pf=) فلاتر داخل الصفحة لا مستويات، لكنها تكشف كيان الصفحة.
 * S2: لا تبديل تلقائي. المستوى يتغيّر باختيار صريح في الشريط (أو شارة تقول ذلك) فقط؛ فتح صفحة كيان أو مجلس
 * أو عمل من كيان آخر يُبقي المستوى ويُظهر ملاحظة «هذا العمل في <كيان> — انتقل إليه» (levelNote).
 * applyLevel(full, level): البيانات داخل المستوى (المجالس والمحافظ والأعمال والبراندات) لكل صفحة تعرضها.
 * levelRouteParams: كتابة f_o/f_b في الرابط وإسقاط فلاتر الصفحة الخارجة عن الكيان.
 * دوال نقية بلا DOM (مختبرة في tests/level-model.test.mjs). تقرأ full وحده.
 */
import { itemCouncil } from './links-model.js';
import { lifeOf } from './lifecycle-model.js';

export const TOP_NAME = 'منظومة قيمة';
export const LEVEL_PARAMS = { org: 'f_o', brand: 'f_b' };
/* صفحات شخصية أو إدارية خارج المستوى: لا تتأثر به ولا تغيّره */
export const OUTSIDE_VIEWS = new Set(['today', 'mine', 'tasks', 'workshops', 'workshop', 'workbench', 'admin']);
export const OUTSIDE_NOTE = { admin: 'الإدارة خارج المستوى', workshops: 'الورش خارج المستوى', workshop: 'الورش خارج المستوى', workbench: 'الورش خارج المستوى' };
export const outsideNote = (view) => OUTSIDE_NOTE[view] || (OUTSIDE_VIEWS.has(view) ? 'صفحة شخصية خارج المستوى' : '');

const S = (v) => (v == null ? '' : String(v));
const live = (r) => !!r && !r.deleted_at && r.is_active !== false && !r.archived_at;
const byIdRaw = (rows, id) => (id == null || id === '' ? null : (rows || []).find(r => S(r.id) === S(id)) || null);
/* الحياة كما في store.orgs / store.brands: لا محذوف ولا مؤرشف (بما يرث من الكيان) ولا معطّل */
function liveIn(full, tb, row) {
  if (!live(row)) return false;
  try { return lifeOf(full).isLive(tb, row); } catch { return true; }
}
/* S4: قاعدة واحدة لحياة الكيان (store.orgs وliveOrg وorgsList): لا محذوف ولا مؤرشف ولا is_active===false.
   الكيان المعطّل يبقى في «الإدارة» (store.allOrgs) لإعادة تفعيله. */
export const isLiveOrg = (full, o) => !!o && liveIn(full, 'orgs', o);
export const liveOrg = (full, id) => { const o = byIdRaw(full?.orgs, id); return o && liveIn(full, 'orgs', o) ? o : null; };
export const liveBrand = (full, id) => { const b = byIdRaw(full?.brands, id); return b && liveIn(full, 'brands', b) ? b : null; };
const byId = (rows, id) => (id == null || id === '' ? null : (rows || []).find(r => S(r.id) === S(id)) || null);
const one = (v) => { const a = S(v).split(',').filter(Boolean); return a.length === 1 ? a[0] : null; };
const ITEM_TABLES = ['products', 'initiatives', 'projects'];
export const TOP = Object.freeze({ orgId: null, brandId: null });

/* ─── البراند والكيان ─── */
/* كيانات البراند: الأساس (org_id) ثم علاقات wb_brand_orgs */
export function brandOrgIds(full, brand) {
  if (!brand) return [];
  const out = [];
  if (brand.org_id != null && brand.org_id !== '') out.push(S(brand.org_id));
  for (const r of full?.brand_orgs || []) if (!r.deleted_at && S(r.brand_id) === S(brand.id) && !out.includes(S(r.org_id))) out.push(S(r.org_id));
  return out;
}
export const brandInOrg = (full, brandId, orgId) => !!orgId && brandOrgIds(full, byId(full?.brands, brandId)).includes(S(orgId));
/* كيانات البراند الحية: الأساس أولاً ثم المرتبطة */
export const brandLiveOrgs = (full, brand) => brandOrgIds(full, brand).filter(id => liveOrg(full, id));

/* براندات الكيان (الأساس أولاً ثم المرتبطة) بالاسم */
export function brandsOfOrg(full, orgId) {
  if (!orgId) return [];
  if (!liveOrg(full, orgId)) return [];
  return (full?.brands || []).filter(b => liveIn(full, 'brands', b) && brandOrgIds(full, b).includes(S(orgId)))
    .map(b => ({ id: S(b.id), name: b.name_ar || b.name || '', color: b.color || null, primary: S(b.org_id) === S(orgId) }))
    .sort((a, b) => (b.primary - a.primary) || a.name.localeCompare(b.name, 'ar'));
}

export function orgsList(full) {
  return (full?.orgs || []).filter(o => liveIn(full, 'orgs', o)).slice()
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || S(a.name_ar).localeCompare(S(b.name_ar), 'ar'))
    .map(o => ({ id: S(o.id), name: o.name_ar || '' }));
}

/* مجالس البراند: brand_id على المجلس، ومجلس موطنه (portfolio_id)، ومجالس أعماله الموسومة به */
export function brandCouncilIds(full, brandId) {
  const b = byId(full?.brands, brandId);
  if (!b) return [];
  const ids = new Set();
  for (const c of full?.councils || []) if (!c.deleted_at && S(c.brand_id) === S(b.id)) ids.add(S(c.id));
  const home = byId(full?.portfolios, b.portfolio_id);
  if (home?.council_id != null) ids.add(S(home.council_id));
  for (const t of ITEM_TABLES) for (const r of full?.[t] || []) {
    if (r.deleted_at || S(r.brand_id) !== S(b.id)) continue;
    const cid = itemCouncil(full, r);
    if (cid != null) ids.add(S(cid));
  }
  return [...ids];
}
/* V1: نطاق البراند داخل كيان المستوى: مجالس البراند ∩ مجالس الكيان (البراند المرتبط لا يسرّب كياناً آخر) */
export function brandScopeCouncilIds(full, brandId, orgId = null) {
  const ids = brandCouncilIds(full, brandId);
  if (!orgId) return ids;
  return ids.filter(id => S(byIdRaw(full?.councils, id)?.org_id) === S(orgId));
}

/* ─── كيان الصفحة ─── */
function fromCouncil(full, cid) {
  const c = byId(full?.councils, cid);
  if (!c) return null;
  const orgId = liveOrg(full, c.org_id) ? S(c.org_id) : null;
  const brandId = orgId && liveBrand(full, c.brand_id) && brandInOrg(full, c.brand_id, orgId) ? S(c.brand_id) : null;
  return { known: true, orgId, brandId, councilId: S(c.id) };
}
function findItem(full, id) {
  for (const t of ITEM_TABLES) { const r = byId(full?.[t], id); if (r) return r; }
  return null;
}

function fallbackLevel(full, brandId, councilId) {
  const b = liveBrand(full, brandId);
  const orgs = b ? brandLiveOrgs(full, b) : [];
  if (orgs.length) return { known: true, orgId: orgs[0], brandId: S(b.id), councilId };
  return { known: true, orgId: null, brandId: null, councilId };
}

/**
 * ما تقوله الصفحة عن كيانها: { known, orgId|null, brandId|null, councilId|null } أو null (لا شيء).
 * known=true مع orgId=null ⇒ الصفحة خارج أي كيان (مجلس بلا كيان) ⇒ المستوى «منظومة قيمة».
 */
export function pageLevel(view, params = {}, full = null) {
  const p = params || {};
  if (view === 'org' && p.o) return liveOrg(full, p.o) ? { known: true, orgId: S(p.o), brandId: null, councilId: null, orgPage: true } : null;
  if (view === 'brands' && p.b) {
    const b = liveBrand(full, p.b);
    const orgs = b ? brandLiveOrgs(full, b) : [];
    if (!orgs.length) return null;
    /* البراند المرتبط بالكيان الحالي يُفتح فيه (بلا انتقال)، وإلا كيانه الأساس أو أول كيان مرتبط */
    const cur = urlLevel(view, p, full).orgId;
    return { known: true, orgId: cur && orgs.includes(cur) ? cur : orgs[0], brandId: S(b.id), councilId: null, brandPage: true };
  }
  if ((view === 'item' || view === 'project') && p.id) {
    const r = findItem(full, p.id);
    if (!r) return null;
    const cid = itemCouncil(full, r);
    const base = cid != null ? fromCouncil(full, cid) : null;
    if (base?.orgId) {
      const bid = r.brand_id && liveBrand(full, r.brand_id) && brandInOrg(full, r.brand_id, base.orgId) ? S(r.brand_id) : base.brandId;
      return { ...base, brandId: bid };
    }
    /* عمل يتيم أو مجلسه بلا كيان: براند العمل ← كيانه، وإلا «منظومة قيمة» (لا يبقى كيان قديم) */
    return fallbackLevel(full, r.brand_id, base?.councilId || null);
  }
  if (view === 'concept' && p.id) {
    const c = byId(full?.concepts, p.id);
    if (!c) return null;
    const pf = byId(full?.portfolios, c.portfolio_id);
    const cid = pf?.council_id ?? c?.council_id;
    const base = cid != null ? fromCouncil(full, cid) : null;
    if (base?.orgId) return base;
    return fallbackLevel(full, c.brand_id, base?.councilId || null);
  }
  const cid = p.council || ((view === 'orbit' || view === 'meeting') && p.c) || null;
  if (cid) return fromCouncil(full, cid);
  const pfId = (view === 'portfolio' && p.pf) || one(p.f_pf);
  if (pfId) { const pf = byId(full?.portfolios, pfId); if (pf?.council_id != null) return fromCouncil(full, pf.council_id); }
  const fc = S(p.f_c).split(',').filter(Boolean);
  if (fc.length === 1) return fromCouncil(full, fc[0]);
  if (fc.length > 1) {
    const ls = fc.map(id => fromCouncil(full, id)).filter(Boolean);
    const orgs = [...new Set(ls.map(l => l.orgId))];
    if (ls.length && orgs.length === 1) return { known: true, orgId: orgs[0], brandId: null, councilId: null };
  }
  return null;
}

/* كيان فلتر الصفحة (f_c أو f_pf): معرّف الكيان، أو null (مجلس بلا كيان)، أو undefined (لا فلتر/كيانات مختلفة) */
function filterOrg(full, p) {
  const cs = S(p.f_c).split(',').filter(Boolean);
  const pfs = S(p.f_pf).split(',').filter(Boolean).map(id => byId(full?.portfolios, id)?.council_id).filter(v => v != null);
  const ids = [...cs, ...pfs.map(S)].filter(id => byId(full?.councils, id));
  if (!ids.length) return undefined;
  const orgs = [...new Set(ids.map(id => { const c = byId(full?.councils, id); return liveOrg(full, c.org_id) ? S(c.org_id) : null; }))];
  return orgs.length === 1 ? orgs[0] : undefined;
}

/* المستوى المكتوب في الرابط (أو الكيان المحفوظ حين يُمرَّر ضمن params) */
export function urlLevel(view, params = {}, full = null) {
  const p = params || {};
  /* قيم متعددة (روابط قديمة أو اختيار متعدد محفوظ): الحي الوحيد، وإلا لا شيء */
  const pickOne = (v, ok) => { const a = S(v).split(',').filter(Boolean).filter(id => ok(full, id)); return a.length === 1 ? a[0] : null; };
  const rawO = S(p.f_o).split(',').filter(Boolean);
  let orgId = pickOne(p.f_o, liveOrg);
  let brandId = pickOne(p.f_b, liveBrand);
  /* S2: فلتر مجلس/محفظة بلا كيان صريح: الكيان المحفوظ إن كان المجلس منه، وإلا كيان المجلس */
  if (p._memO || (!('f_o' in p) && !S(p.f_b))) {
    const cOrg = filterOrg(full, p);
    if (cOrg !== undefined && cOrg !== orgId) {
      brandId = null;
      orgId = cOrg;
    } else if (p._memO && brandId && cOrg) {
      /* البراند المحفوظ يسقط إن خرج المجلس عن نطاقه (فالفلتر الصريح يغلب الذاكرة) */
      const cs = S(p.f_c).split(',').filter(Boolean);
      if (cs.length && !cs.every(id => brandScopeCouncilIds(full, brandId, orgId).includes(S(id)))) brandId = null;
    }
  }
  const b = brandId ? liveBrand(full, brandId) : null;
  if (b && !orgId && !rawO.length) orgId = brandLiveOrgs(full, b)[0] || null;
  if (brandId && !brandInOrg(full, brandId, orgId)) brandId = null;
  return { orgId, brandId };
}

/**
 * S2: المستوى هو ما في الرابط (أو المحفوظ) وحده؛ الصفحة لا تغيّره. البراند يبقى إن كان من الكيان.
 */
export function resolveLevel(view, params = {}, full = null) {
  return urlLevel(view, params, full);
}

/* كلمة الصفحة في الملاحظة */
const NOTE_NOUN = { item: 'هذا العمل', project: 'هذا العمل', concept: 'هذا المفهوم', portfolio: 'هذه المحفظة', org: 'هذا الكيان', brands: 'هذا البراند' };
/**
 * S2: ملاحظة حين تقع الصفحة في كيان غير كيان المستوى: { text, action, level } أو null.
 * لا ملاحظة في «منظومة قيمة» (القمة تشمل كل شيء)، ولا لفلاتر الصفحة (f_c/f_pf) — هي فلاتر لا صفحات.
 */
export function levelNote(view, params = {}, full = null, level = null) {
  if (OUTSIDE_VIEWS.has(view)) return null;
  const lv = level || resolveLevel(view, params, full);
  if (!lv?.orgId) return null;
  const p = { ...(params || {}) };
  delete p.f_c; delete p.f_pf;
  const page = pageLevel(view, p, full);
  if (!page || !page.known || S(page.orgId) === S(lv.orgId)) return null;
  const noun = NOTE_NOUN[view] || 'هذا المجلس';
  if (!page.orgId) return { text: `${noun} خارج ${levelName(full, { orgId: lv.orgId })}`, action: `انتقل إلى ${TOP_NAME}`, level: { ...TOP } };
  const brandId = page.brandId && brandInOrg(full, page.brandId, page.orgId) ? page.brandId : null;
  const o = liveOrg(full, page.orgId);
  return { text: `${noun} في ${o?.name_ar || ''}`, action: 'انتقل إليه', level: { orgId: page.orgId, brandId } };
}

/**
 * S2: البيانات داخل المستوى. يعيد { top, orgId, brandId, councilIds:Set|null (null = الكل), councils, portfolios, works, brands, has(cid) }.
 * القمة: كل الحي. الكيان: مجالسه (org_id). البراند: مجالس البراند داخل الكيان (brandScopeCouncilIds).
 */
export function applyLevel(full, level = TOP) {
  const orgId = liveOrg(full, level?.orgId) ? S(level.orgId) : null;
  const brandId = orgId && liveBrand(full, level?.brandId) && brandInOrg(full, level.brandId, orgId) ? S(level.brandId) : null;
  const allCouncils = (full?.councils || []).filter(c => !c.deleted_at && !c.archived_at);
  let ids = null;
  if (brandId) ids = new Set(brandScopeCouncilIds(full, brandId, orgId));
  else if (orgId) ids = new Set(allCouncils.filter(c => S(c.org_id) === orgId).map(c => S(c.id)));
  const has = (cid) => !ids || ids.has(S(cid));
  const councils = allCouncils.filter(c => has(c.id));
  const portfolios = (full?.portfolios || []).filter(p => !p.deleted_at && has(p.council_id));
  const works = [];
  for (const t of ITEM_TABLES) for (const r of full?.[t] || []) {
    if (r.deleted_at) continue;
    if (!ids) { works.push(r); continue; }
    const cid = itemCouncil(full, r);
    if (cid != null ? ids.has(S(cid)) : (brandId ? S(r.brand_id) === brandId : brandInOrg(full, r.brand_id, orgId))) works.push(r);
  }
  const brands = brandId ? (full?.brands || []).filter(b => S(b.id) === brandId)
    : orgId ? (full?.brands || []).filter(b => brandsOfOrg(full, orgId).some(x => x.id === S(b.id)))
    : (full?.brands || []).filter(b => liveIn(full, 'brands', b));
  return { top: !orgId, orgId, brandId, councilIds: ids, councils, portfolios, works, brands, has };
}

export const levelKey = (l) => `${S(l?.orgId)}|${S(l?.brandId)}`;
export const sameLevel = (a, b) => levelKey(a) === levelKey(b);
export const levelParams = (l) => ({ f_o: S(l?.orgId), f_b: S(l?.brandId) });

/* اسم المستوى: البراند ثم الكيان ثم «منظومة قيمة» */
export function levelName(full, l) {
  const o = liveOrg(full, l?.orgId);
  const b = o ? liveBrand(full, l?.brandId) : null;
  if (b) return b.name_ar || b.name || '';
  return o ? o.name_ar || '' : TOP_NAME;
}
export function levelTrail(full, l) {
  const out = [{ level: 'top', id: null, name: TOP_NAME }];
  const o = liveOrg(full, l?.orgId);
  if (o) out.push({ level: 'org', id: S(o.id), name: o.name_ar || '' });
  const b = o ? liveBrand(full, l?.brandId) : null;
  if (b) out.push({ level: 'brand', id: S(b.id), name: b.name_ar || b.name || '' });
  return out;
}

/* التنبيه عند تغيّر المستوى بغير الشريط (شارة صريحة): null حين لا تغيّر، أو أول رسم، أو اختيار من الشريط نفسه */
export function switchToast(full, prev, next, { byBar = false } = {}) {
  if (!prev || byBar || sameLevel(prev, next)) return null;
  return `انتقلت إلى ${levelName(full, next)}`;
}

/**
 * معاملات الرابط بعد ضبط المستوى: تكتب f_o/f_b، وتُسقط فلاتر الصفحة (f_c، f_pf) التي لا تنتمي للكيان.
 * eff: المعاملات الفعلية (الرابط أو المحفوظ). يعيد { params, changed }.
 */
export function levelRouteParams(view, params = {}, eff = params, level = TOP, full = null) {
  const out = { ...params };
  const top = !level?.orgId;
  const fromMem = !['f_o', 'f_c', 'f_pf', 'f_b'].some(k => k in params);
  /* في القمة: مستوى محفوظ أو في الرابط (ميت أو متعدد) يُمسح صراحة، فلا يبقى فلتر خفي */
  const staleTop = top && (S(eff.f_o) || S(eff.f_b) || S(params.f_o) || S(params.f_b));
  /* فلاتر محفوظة ترافق التنقل تُكتب صراحة كي لا يمحوها المستوى الصريح */
  if ((!top || staleTop) && fromMem) {
    if (eff.f_c) out.f_c = eff.f_c;
    if (eff.f_pf) out.f_pf = eff.f_pf;
  }
  if (!top) {
    /* S2: في مستوى البراند: داخل نطاق البراند وحده (brandScopeCouncilIds) */
    const bScope = level.brandId ? new Set(brandScopeCouncilIds(full, level.brandId, level.orgId)) : null;
    const inOrg = (cid) => { const c = byId(full?.councils, cid); return !c || (S(c.org_id) === S(level.orgId) && (!bScope || bScope.has(S(c.id)))); };
    if (out.f_c) { const keep = S(out.f_c).split(',').filter(Boolean).filter(inOrg); if (keep.length) out.f_c = keep.join(','); else delete out.f_c; }
    if (out.f_pf) { const keep = S(out.f_pf).split(',').filter(Boolean).filter(id => inOrg(byId(full?.portfolios, id)?.council_id)); if (keep.length) out.f_pf = keep.join(','); else delete out.f_pf; }
    out.f_o = S(level.orgId);
    if (level.brandId) out.f_b = S(level.brandId); else if (out.f_b) out.f_b = '';
  } else if (staleTop) {
    out.f_o = '';
    if ('f_b' in out || S(eff.f_b)) out.f_b = '';
  }
  for (const k of ['f_c', 'f_pf']) if (k in out && out[k] === undefined) delete out[k];
  const keys = new Set([...Object.keys(params), ...Object.keys(out)]);
  const changed = [...keys].some(k => S(params[k]) !== S(out[k]) || ((k in params) !== (k in out)));
  return { params: changed ? out : params, changed };
}
