/**
 * level-model.js (V1 «شريط المستوى»)
 * المستوى هو النطاق الوحيد: منظومة قيمة (القابضة = الكل) ← الكيان ← البراند.
 * يحدد f_o الكيان وf_b البراند. قيمة f_o الفارغة تعني القمة حتى عند وجود مستوى محفوظ.
 * المجلس (f_c، council=، c=) والمحفظة (f_pf، pf=) فلاتر داخل الصفحة لا مستويات، لكنها تكشف كيان الصفحة.
 * صفحة الكيان أو البراند أو المجلس تنقل المستوى إليها. وصفحات العمل (WORK_VIEWS: العمل والمفهوم والمحفظة) لا تغيّره (P1b):
 *   المستوى ما اختاره المستخدم (الرابط ثم الذاكرة)، وموطن الصفحة من workHome يظهر في مسارها وفي سطر «📍» عند الاختلاف.
 * أما وسوم الصفحة فتصفّي داخل المستوى.
 * applyLevel(full, level): البيانات داخل المستوى (المجالس والمحافظ والأعمال والبراندات) لكل صفحة تعرضها.
 * levelRouteParams: كتابة f_o/f_b في الرابط وإسقاط فلاتر الصفحة الخارجة عن الكيان.
 * R4 «نطاق البراند» (القاعدة الموثّقة): البراند مستوى كامل في كل مكان (visibleWorks والعدّ وشبكة الكيان والدرج وشريط السياق).
 *   • داخل كيان (f_o=كيان&f_b=براند): الأعمال الموسومة بالبراند (brand_id) وموطنها في مجالس الكيان ضمن نطاق البراند
 *     (brandScopeCouncilIds)؛ فالبراند المرتبط بعدة كيانات لا يسرّب أعمال كيان آخر.
 *   • في القمة (f_o=&f_b=براند، الفارغ صريح): كل الأعمال الموسومة بالبراند عبر كل كياناته.
 *   • f_b بلا مفتاح f_o: يُفتح البراند في كيانه الأساس (السلوك القائم V1).
 * دوال نقية بلا DOM (مختبرة في tests/level-model.test.mjs). تقرأ full وحده.
 */
import { brandCouncilPaths } from './brand-journey-model.js';
import { itemCouncil } from './links-model.js';
import { lifeOf } from './lifecycle-model.js';
import { CTX_PARAMS } from './context-model.js';

export const TOP_NAME = 'منظومة قيمة';
export const LEVEL_PARAMS = { org: 'f_o', brand: 'f_b' };
/* صفحات شخصية أو إدارية خارج المستوى: لا تتأثر به ولا تغيّره */
export const OUTSIDE_VIEWS = new Set(['mine', 'tasks', 'workshops', 'workshop', 'workbench', 'admin', 'build', 'tags']);   /* R5: أداتا الهيكل والوسوم كالإدارة */
export const OUTSIDE_NOTE = { admin: 'الإدارة خارج المستوى', build: 'الهيكل خارج المستوى', tags: 'الوسوم خارج المستوى', workshops: 'الورش خارج المستوى', workshop: 'الورش خارج المستوى', workbench: 'الورش خارج المستوى' };
/* P1b: صفحات العمل: تُفتح دون أن تغيّر المستوى المختار */
export const WORK_VIEWS = new Set(['item', 'project', 'concept', 'portfolio']);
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
  return brandCouncilPaths(full, brandId).map(path => path.id);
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
  /* T4: صفحة المجلس تنقل المستوى إلى كيانه، لا إلى براندٍ يتبعه المجلس (وإلا عُدّ بعض أعماله)؛ براند المستوى المختار يبقى في resolveLevel */
  if (view === 'council' && p.id) { const l = fromCouncil(full, p.id); return l && { ...l, brandId: null }; }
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
  /* R4: f_o= الصريح مع f_b ← البراند في القمة (كل أعماله عبر كياناته)؛ وبلا f_o يُفتح في كيانه الأساس كما كان */
  const explicitTop = 'f_o' in p && !rawO.length && !p._memO;
  if (b && !orgId && !rawO.length && !explicitTop) orgId = brandLiveOrgs(full, b)[0] || null;
  if (brandId && (orgId ? !brandInOrg(full, brandId, orgId) : !(explicitTop && b))) brandId = null;
  return { orgId, brandId };
}

/* P1b: موطن صفحة العمل نفسها { orgId, brandId } (أو null لصفحة غيرها أو سجل غير موجود) */
export function workHome(view, params = {}, full = null) {
  if (!WORK_VIEWS.has(view)) return null;
  const p = params || {};
  const h = pageLevel(view, { id: p.id, pf: p.pf }, full);
  return h?.known ? { orgId: h.orgId, brandId: h.brandId } : null;
}
/**
 * P1b: مستوى التبويب عند فتح صفحة عمل. يعيد المستوى الجديد، أو null (يبقى ما اختاره المستخدم).
 *  boot: أول رسم في تبويب جديد (رابط مشارَك أو جديد): مستوى الرابط، وبلا مستوى ← القمة.
 *  fresh: مدخل تاريخ لم يُرسم من قبل (رابط لُصق بمستوى صريح f_o/f_b). الرجوع إلى مدخل رُسم ليس fresh: يبقى آخر اختيار.
 */
export function workLevel(view, params = {}, full = null, { boot = false, fresh = false } = {}) {
  if (!WORK_VIEWS.has(view)) return null;
  const p = params || {};
  if (boot) return ['f_o', 'f_b', 'f_c', 'f_pf'].some(k => k in p) ? urlLevel(view, p, full) : { ...TOP };
  return fresh && ('f_o' in p || 'f_b' in p) ? urlLevel(view, p, full) : null;
}
/* P1b: رابط صفحة العمل يحمل المستوى المختار وحده؛ فلاتر الصفحات الأخرى (f_c/f_pf/council) لا تتبعها */
export function workRouteParams(params = {}, level = TOP, { keepCtx = false } = {}) {
  const out = { ...params };
  if (!keepCtx) for (const k of CTX_PARAMS) delete out[k];   /* الفترة والوسوم لا تصفّي صفحة عمل أو مفهوم؛ وبيت المحفظة يعرضها بشارته */
  for (const k of ['f_c', 'f_pf', 'council', 'f_b']) delete out[k];
  out.f_o = S(level?.orgId);
  if (level?.brandId) out.f_b = S(level.brandId);
  const keys = new Set([...Object.keys(params), ...Object.keys(out)]);
  const changed = [...keys].some(k => (k in params) !== (k in out) || S(params[k]) !== S(out[k]));
  return { params: changed ? out : params, changed };
}
/**
 * P1b: من بيت المحفظة إلى صفحة مفلترة بها { f_o, f_b?, f_pf } (تبويبات القسم وروابط الصفحة معاً).
 *  المحفظة داخل المستوى (أو في القمة): المستوى كما هو والمحفظة فلتر.
 *  خارجه: ينتقل المستوى إلى كيان المحفظة (بتنبيه «انتقلت إلى…» المعتاد)، فلا يسقط الفلتر بصمت.
 */
export function portfolioScopeParams(full, pfId, level = TOP) {
  const pf = byId(full?.portfolios, pfId);
  const inside = (!level?.orgId && !level?.brandId) || !pf || applyLevel(full, level).has(pf.council_id);
  const at = inside ? level : { orgId: pf.council_id != null ? fromCouncil(full, pf.council_id)?.orgId : null, brandId: null };
  return { f_o: S(at?.orgId), ...(at?.brandId ? { f_b: S(at.brandId) } : {}), f_pf: S(pfId) };
}
/**
 * P1b: هل فتح المستخدم صفحة كيان أو براند أو مجلس؟ { o, b, c } لحفظها، أو null (صفحة أخرى: مستواها للتبويب وحده).
 *  الصفحات: الكيان (#org?o=)، البراند (#brands?b=)، «الكيانات» (كل الكيانات) والملخص بمستوى صريح، والمجلس (#council?id=، وروابطه القديمة #councils?f_c= · #seats · #reqs?council=).
 *  بقية الروابط (محفظة، خطة، قائمة رقم) تحمل المستوى ولا تختاره.
 */
export function openedPlace(view, params = {}, level = TOP) {
  const p = params || {};
  const c = view === 'councils' ? one(p.f_c) : null;
  const open = (view === 'org' && p.o) || (view === 'brands' && p.b) || (['home', 'councils'].includes(view) && 'f_o' in p)
    || (view === 'council' && p.id) || c || (['seats', 'reqs'].includes(view) && one(p.council));
  return open ? { o: level?.orgId ? [S(level.orgId)] : [], b: level?.brandId ? [S(level.brandId)] : [], c: c ? [c] : [] } : null;
}
const WORK_THIS = { item: 'هذا العمل', project: 'هذا العمل', concept: 'هذا المفهوم', portfolio: 'هذه المحفظة' };
/**
 * P1b: سطر «📍» حين يعيش العمل خارج المستوى المختار: { text, name, href } أو null (داخله أو في القمة).
 * القمة تضم الجميع فالمسار يكفي؛ والبراند يقارن داخل الكيان نفسه.
 */
export function awayNote(full, view, level, home) {
  if (!home || (!level?.orgId && !level?.brandId)) return null;
  const outOrg = !!level.orgId && S(home.orgId) !== S(level.orgId);
  const outBrand = !!level.brandId && S(home.brandId) !== S(level.brandId);
  if (!outOrg && !outBrand) return null;
  const at = outOrg ? { orgId: home.orgId, brandId: null } : home;
  const name = home.orgId || (!outOrg && home.brandId) ? levelName(full, at) : '';
  const where = !name ? 'خارج أي كيان' : outOrg || home.brandId ? `في «${name}»` : 'خارج هذا البراند';
  return { text: `${WORK_THIS[view] || 'هذا العمل'} ${where}، ومستواك «${levelName(full, level)}» كما هو`,
    name: outOrg ? name : '', href: outOrg && home.orgId ? `#org?o=${encodeURIComponent(S(home.orgId))}&f_o=${encodeURIComponent(S(home.orgId))}` : '' };
}

/* الموطن الصريح للصفحة يسبق الذاكرة والرابط القديم (إلا صفحات العمل: المستوى المختار يبقى). لا نستنتج مستوى من وسوم التصفية هنا. */
export function resolveLevel(view, params = {}, full = null) {
  const level = urlLevel(view, params, full);
  /* البراند في القمة مكتوباً في رابط مجلس (f_o=&f_b=): صفحته بأعمال البراند فيه، ولو بلا عمل أو في كيان غير مرتبط به */
  if (view === 'council' && level.brandId && !level.orgId) return level;
  if (OUTSIDE_VIEWS.has(view) || WORK_VIEWS.has(view)) return level;
  const detail = { ...params };
  delete detail.f_c;
  delete detail.f_pf;
  const page = pageLevel(view, detail, full);
  if (!page?.known) return level;
  const { orgId, brandId } = page;
  if (!brandId && level.brandId && orgId === level.orgId &&
      (page.orgPage || brandScopeCouncilIds(full, level.brandId, orgId).includes(page.councilId))) return level;
  return { orgId, brandId };
}

/**
 * S2: البيانات داخل المستوى. يعيد { top, orgId, brandId, councilIds:Set|null (null = الكل), councils, portfolios, works, brands, has(cid) }.
 * القمة: كل الحي. الكيان: مجالسه (org_id). البراند: مجالس البراند داخل الكيان (brandScopeCouncilIds).
 */
export function applyLevel(full, level = TOP) {
  const orgId = liveOrg(full, level?.orgId) ? S(level.orgId) : null;
  /* R4: البراند في القمة (بلا كيان) مستوى كامل: كل أعماله الموسومة به عبر كل كياناته */
  const brandId = liveBrand(full, level?.brandId) && (orgId ? brandInOrg(full, level.brandId, orgId) : true) ? S(level.brandId) : null;
  const allCouncils = (full?.councils || []).filter(c => !c.deleted_at && !c.archived_at);
  let ids = null;
  if (brandId) ids = new Set(brandScopeCouncilIds(full, brandId, orgId));
  else if (orgId) ids = new Set(allCouncils.filter(c => S(c.org_id) === orgId).map(c => S(c.id)));
  const has = (cid) => !ids || ids.has(S(cid));
  const councils = allCouncils.filter(c => has(c.id));
  const portfolios = (full?.portfolios || []).filter(p => !p.deleted_at && has(p.council_id));
  const works = [];
  for (const t of ITEM_TABLES) for (const r of full?.[t] || []) {
    if (r.deleted_at || (brandId && S(r.brand_id) !== brandId)) continue;
    if (!ids) { works.push(r); continue; }
    const cid = itemCouncil(full, r);
    /* البراند في القمة: الوسم وحده يكفي (أي مجلس من أي كيان) */
    if (brandId && !orgId) { works.push(r); continue; }
    if (cid != null ? ids.has(S(cid)) : (brandId ? S(r.brand_id) === brandId : brandInOrg(full, r.brand_id, orgId))) works.push(r);
  }
  const brands = brandId ? (full?.brands || []).filter(b => S(b.id) === brandId)
    : orgId ? (full?.brands || []).filter(b => brandsOfOrg(full, orgId).some(x => x.id === S(b.id)))
    : (full?.brands || []).filter(b => liveIn(full, 'brands', b));
  return { top: !orgId && !brandId, orgId, brandId, councilIds: ids, councils, portfolios, works, brands, has };
}

/**
 * L6: فلاتر الصفحة المتسقة مع مستوى جديد. تغيير الكيان/البراند من الشريط يُسقط f_c/f_pf التي لا تنتمي إليه:
 *  المجلس ينتمي إن كان من مجالس المستوى (كيانه = الكيان الجديد، وفي البراند: ضمن نطاق البراند)،
 *  والمحفظة إن كان مجلسها كذلك. في القمة (بلا كيان) يسقط الاثنان: الفلتر يعيد اشتقاق كيان قديم.
 *  params: { f_c, f_pf } ← { f_c, f_pf } نصوص (فارغة = لا فلتر)
 */
export function coherentPageFilters(full, level = TOP, params = {}) {
  const L = applyLevel(full, level);
  if (L.top) return { f_c: '', f_pf: '' };
  const ids = (v) => S(v).split(',').filter(Boolean);
  const live = (r) => !!r && !r.deleted_at && !r.archived_at && r.is_active !== false;   /* المحذوف والمؤرشف يسقطان */
  const c = ids(params.f_c).filter(id => { const x = byId(full?.councils, id); return live(x) && L.has(id); });
  const pf = ids(params.f_pf).filter(id => { const p = byId(full?.portfolios, id); return live(p) && p.council_id != null && live(byId(full?.councils, p.council_id)) && L.has(p.council_id); });
  return { f_c: c.join(','), f_pf: pf.join(',') };
}

export const levelKey = (l) => `${S(l?.orgId)}|${S(l?.brandId)}`;
export const sameLevel = (a, b) => levelKey(a) === levelKey(b);
export const levelParams = (l) => ({ f_o: S(l?.orgId), f_b: S(l?.brandId) });

/* اسم المستوى: البراند ثم الكيان ثم «منظومة قيمة» */
export function levelName(full, l) {
  const o = liveOrg(full, l?.orgId);
  const b = o || l?.brandId ? liveBrand(full, l?.brandId) : null;
  if (b) return b.name_ar || b.name || '';
  return o ? o.name_ar || '' : TOP_NAME;
}
/* اسم مكان (مجلس أو كيان أو محفظة) في جملة حكم: على مستوى البراند الأعمال أعمال البراند فيه وحدها، فالفاعل «البراند في المكان» لا المكان */
export const nameAtLevel = (full, l, place) => (l?.brandId && liveBrand(full, l.brandId) ? `${levelName(full, l)} في ${place}` : place);
/* مسند «من أعمال البراند في المستوى» على الصف الخام؛ null خارج مستوى البراند (المستوى عندها مجالسه) */
export function brandWorks(full, l) {
  if (!l?.brandId || !liveBrand(full, l.brandId)) return null;
  const ids = new Set(applyLevel(full, l).works.map(w => S(w.id)));
  return (raw) => ids.has(S(raw?.id));
}
/* عنوان #board بالمستوى: «الأعمال»، ومعه اسم الكيان أو البراند داخله («كل المحافظ» اسم صفحة أخرى) */
export const worksTitle = (full, l) => (l?.orgId && liveOrg(full, l.orgId) ? `الأعمال · ${levelName(full, l)}` : 'الأعمال');
export function levelTrail(full, l) {
  const out = [{ level: 'top', id: null, name: TOP_NAME }];
  const o = liveOrg(full, l?.orgId);
  if (o) out.push({ level: 'org', id: S(o.id), name: o.name_ar || '' });
  const b = liveBrand(full, l?.brandId);   /* R4: والبراند في القمة تحت «منظومة قيمة» مباشرة */
  if (b) out.push({ level: 'brand', id: S(b.id), name: b.name_ar || b.name || '' });
  return out;
}

/* التنبيه عند تغيّر المستوى بغير الشريط (شارة صريحة): null حين لا تغيّر، أو أول رسم، أو اختيار من الشريط نفسه */
export function switchToast(full, prev, next, { byBar = false } = {}) {
  if (!prev || byBar || sameLevel(prev, next)) return null;
  return `انتقلت إلى ${levelName(full, next)}`;
}

/* T4: قائمة مجالس بقي منها واحد تبقى قائمة («X,») فلا يقرؤها الموجّه رابطاً إلى صفحة ذلك المجلس */
export const asList = (view, v) => (view === 'councils' && S(v) && !S(v).includes(',') ? S(v) + ',' : v);
export const listValue = (view, raw, keep) => keep.join(',') + (view === 'councils' && keep.length === 1 && S(raw).includes(',') ? ',' : '');
/**
 * معاملات الرابط بعد ضبط المستوى: تكتب f_o/f_b، وتُسقط فلاتر الصفحة (f_c، f_pf) التي لا تنتمي للكيان.
 * eff: المعاملات الفعلية (الرابط أو المحفوظ). يعيد { params, changed }.
 */
export function levelRouteParams(view, params = {}, eff = params, level = TOP, full = null) {
  const out = { ...params };
  const top = !level?.orgId;
  const fromMem = !['f_o', 'f_c', 'f_pf', 'f_b'].some(k => k in params);
  /* R6: «كل المحافظ» بمجلس نطاق محفوظ: لا يُكتب شيء (المجلس وسم xc، والكتابة الصريحة تحجب نطاق المجلس عن الشارة) */
  if (fromMem && view === 'board' && eff.f_c) return { params, changed: false };
  /* فلاتر محفوظة ترافق التنقل تُكتب صراحة كي لا يمحوها المستوى الصريح */
  /* T4: صفحة المجلس لا يُكتب في رابطها فلتر؛ و«الكيانات» وصفحة الكيان لا يصفّيهما مجلس أو محفظة محفوظان: الصريح في الرابط وحده */
  if (view === 'council') { delete out.f_c; delete out.f_pf; }
  else if (fromMem && view !== 'councils' && view !== 'org') {
    if (eff.f_c) out.f_c = eff.f_c;
    if (eff.f_pf) out.f_pf = eff.f_pf;
  }
  if (!top) {
    /* S2: في مستوى البراند: داخل نطاق البراند وحده (brandScopeCouncilIds) */
    const bScope = level.brandId ? new Set(brandScopeCouncilIds(full, level.brandId, level.orgId)) : null;
    const inOrg = (cid) => { const c = byId(full?.councils, cid); return !c || (S(c.org_id) === S(level.orgId) && (!bScope || bScope.has(S(c.id)))); };
    if (out.f_c) { const keep = S(out.f_c).split(',').filter(Boolean).filter(inOrg); if (keep.length) out.f_c = listValue(view, out.f_c, keep); else delete out.f_c; }
    if (out.f_pf) { const keep = S(out.f_pf).split(',').filter(Boolean).filter(id => inOrg(byId(full?.portfolios, id)?.council_id)); if (keep.length) out.f_pf = keep.join(','); else delete out.f_pf; }
    out.f_o = S(level.orgId);
    if (level.brandId) out.f_b = S(level.brandId); else if (out.f_b) out.f_b = '';
  } else {
    /* «الكيانات» بعدة كيانات (f_o=a,b): قائمة مضيّقة في القمة، لا مستوى */
    out.f_o = view === 'councils' && S(params.f_o).includes(',') ? params.f_o : '';
    if (level?.brandId) out.f_b = S(level.brandId);   /* R4: البراند في القمة */
    else if ('f_b' in out || S(eff.f_b)) out.f_b = '';
  }
  for (const k of ['f_c', 'f_pf']) if (k in out && out[k] === undefined) delete out[k];
  const keys = new Set([...Object.keys(params), ...Object.keys(out)]);
  const changed = [...keys].some(k => S(params[k]) !== S(out[k]) || ((k in params) !== (k in out)));
  return { params: changed ? out : params, changed };
}
