/**
 * crumbs-model.js  (S3 «الكيان في كل مكان»، R1، T4 ب)
 * مسار واحد لكل الصفحات، يبدأ بـ«الكيانات»: الكيانات › الكيان › المجلس › المحفظة › المفهوم › المنتج › العمل
 * (وللبراند: الكيانات › الكيان › البراند). صفحات التفاصيل من crumbsFor، وصفحات القوائم من crumbsForPage.
 * كل حلقة تفتح صفحتها هي (P1b). «الكيانات» والكيان والمجلس تضبط المستوى (f_o)؛ أما المحفظة والمفهوم والمنتج
 * فصفحات عمل لا تغيّر المستوى المختار، فروابطها بلا f_o.
 * المستويات الغائبة تُتخطّى، والمجلس بلا كيان يفتح مجموعة «بلا كيان» في «الكيانات».
 * دالة نقية بلا DOM (مختبرة في tests/crumbs-model.test.mjs). تقرأ full وحده.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { resolveHome } from './hierarchy-model.js';
import { OUTSIDE_VIEWS, liveOrg, liveBrand, brandLiveOrgs } from './level-model.js';
import { NO_ORG_LABEL } from './entity-group-model.js';
import { ORG_TAB_NAMES, pageName, isPulseList } from './nav-model.js';

const S = (v) => (v == null ? '' : String(v));
const byId = (rows, id) => (id == null || id === '' ? null : (rows || []).find(r => S(r.id) === S(id)) || null);
const enc = encodeURIComponent;
const WORK_TABLES = ['initiatives', 'projects'];

export const CRUMB_LEVEL = {
  top: 'الكل', org: 'الكيان', council: 'المجلس', portfolio: 'المحفظة', concept: 'المفهوم',
  product: 'المنتج', initiative: 'المبادرة', project: 'المشروع', brand: 'البراند'
};

const ROOT = { level: 'top', label: 'الكيانات', href: '#councils?f_o=' };
const NO_ORG_CRUMB = { level: 'org', label: NO_ORG_LABEL, href: '#councils?f_o=&at=none', none: true };
const orgCrumb = (o) => ({ level: 'org', label: o.name_ar || '', href: `#org?o=${enc(S(o.id))}&f_o=${enc(S(o.id))}` });
/* قائمة المحافظ: تبويبها في صفحة الكيان، و«كل المحافظ» في القمة */
const pfListCrumb = (o) => (o ? { level: 'section', label: ORG_TAB_NAMES.portfolios, href: `${orgCrumb(o).href}&tab=portfolios` }
  : { level: 'section', label: 'كل المحافظ', href: '#councils?gv=pf&f_o=' });
const councilCrumb = (c) => ({ level: 'council', label: fixCouncilName(c.name_ar || c.name), href: `#council?id=${enc(c.id)}` });
const portfolioCrumb = (p) => ({ level: 'portfolio', label: p.name_ar || p.name || '', href: `#portfolio?pf=${enc(p.id)}` });
/* المحفظة الافتراضية «غير مصنف» (بلا سجل) */
export const uncatCrumbs = (label) => [ROOT, pfListCrumb(null), { level: 'portfolio', label, current: true }];

/**
 * crumbsFor(full, { kind, id }) → [{ level, label, href|null, current? }]
 * kind: 'item' (منتج/مبادرة/مشروع) | 'concept' | 'portfolio' | 'council' | 'brand' | 'org'
 */
export function crumbsFor(full, { kind, id } = {}) {
  if (!full || id == null) return [];
  let council = null, portfolio = null, concept = null, product = null, current = null, org = null, brand = null;
  if (kind === 'item' || kind === 'product' || kind === 'initiative' || kind === 'project') {
    const pr = byId(full.products, id);
    let work = null, wKind = 'product';
    if (!pr) for (const t of WORK_TABLES) { const r = byId(full[t], id); if (r) { work = r; wKind = t === 'projects' ? 'project' : 'initiative'; break; } }
    const row = pr || work;
    if (!row) return [];
    const h = resolveHome(row, full);
    portfolio = byId(full.portfolios, h.portfolioId);
    concept = byId(full.concepts, h.conceptId);
    product = pr ? null : byId(full.products, h.productId);
    council = byId(full.councils, h.councilId);
    current = { level: wKind, label: row.name || row.name_ar || '', href: null, current: true };
  } else if (kind === 'concept') {
    concept = byId(full.concepts, id);
    if (!concept) return [];
    portfolio = byId(full.portfolios, concept.portfolio_id);
    council = byId(full.councils, portfolio?.council_id ?? concept.council_id);
    current = { level: 'concept', label: concept.name || '', href: null, current: true };
    concept = null;
  } else if (kind === 'portfolio') {
    portfolio = byId(full.portfolios, id);
    if (!portfolio) return [];
    council = byId(full.councils, portfolio.council_id);
    current = { level: 'portfolio', label: portfolio.name_ar || portfolio.name || '', href: null, current: true };
    portfolio = null;
  } else if (kind === 'council') {
    council = byId(full.councils, id);
    if (!council) return [];
    current = { level: 'council', label: fixCouncilName(council.name_ar || council.name), href: null, current: true };
  } else if (kind === 'brand') {
    brand = liveBrand(full, id) || byId(full.brands, id);
    if (!brand) return [];
    org = liveOrg(full, brandLiveOrgs(full, brand)[0]);
    current = { level: 'brand', label: brand.name_ar || brand.name || '', href: null, current: true };
  } else if (kind === 'org') {
    org = liveOrg(full, id);
    if (!org) return [];
    return [ROOT, { level: 'org', label: org.name_ar || '', href: null, current: true }];
  } else return [];
  if (!org && kind !== 'brand') org = council ? liveOrg(full, council.org_id) : null;
  const out = [ROOT, org ? orgCrumb(org) : NO_ORG_CRUMB];
  /* P1b (nav-10): المجلس حلقة ثابتة بين الكيان والمحفظة، ورابطه صفحة المجلس نفسه */
  if (kind !== 'council' && kind !== 'brand' && council) out.push(councilCrumb(council));
  if (portfolio) out.push(portfolioCrumb(portfolio));
  if (concept && !concept.is_default_line) out.push({ level: 'concept', label: concept.name || '', href: `#concept?id=${enc(concept.id)}` });
  if (product) out.push({ level: 'product', label: product.name || '', href: `#item?id=${enc(product.id)}` });
  if (current) out.push(current);
  return out;
}

/* الصفحات التي يرسم الغلاف مسارها (صفحات التفاصيل ترسم مسارها بنفسها، و«الكيانات» و«الملخص» و«اليوم» و«الموارد» و«الخطة» و«الإدارة» بلا مسار) */
const PAGES = new Set(['board', 'risks', 'structure', 'map', 'matrix', 'orbit', 'meeting', 'build', 'tags', 'reqs']);
/**
 * crumbsForPage(full, { view, params, level }) → حلقات صفحة القائمة أو [].
 * level: المستوى الساري { orgId }؛ والكيان لا يُذكر فوق صفحة خارج المستوى.
 */
export function crumbsForPage(full, { view, params = {}, level = null } = {}) {
  if (!full) return [];
  const route = `${view}?${new URLSearchParams(params)}`;
  const here = (label = pageName(route, full)) => ({ level: 'page', label, href: null, current: true });
  if (view === 'org') {
    const list = crumbsFor(full, { kind: 'org', id: params.o });
    return list.length && ORG_TAB_NAMES[params.tab] ? [ROOT, orgCrumb(liveOrg(full, params.o)), here()] : list;
  }
  const org = OUTSIDE_VIEWS.has(view) ? null : liveOrg(full, level?.orgId);
  const at = org ? [ROOT, orgCrumb(org)] : [ROOT];
  if (view === 'brands' && params.pick && !params.b && !params.f_b) return [...at, { level: 'section', label: 'كل البراندات', href: '#councils?gv=brands&f_o=' }, here('اختر البراندات')];
  if (!PAGES.has(view) || (view === 'reqs' && !params.tpl) || (isPulseList(route) && !params.bk)) return [];
  if (view === 'board' || view === 'risks') return [...at, pfListCrumb(org), here()];
  const council = ['orbit', 'meeting', 'matrix'].includes(view) ? byId(full.councils, params.c || params.council) : null;
  const pf = view === 'orbit' ? byId(full.portfolios, params.pf) : null;
  return [...at, council && councilCrumb(council), pf && portfolioCrumb(pf), here()].filter(Boolean);
}

/* حلقة قسم قبل الحالي (مثل «المقاعد» أو «المتطلبات» في صفحة المجلس) */
export function withSection(list, section) {
  if (!list?.length || !section) return list || [];
  const i = list.findIndex(c => c.current);
  const at = i < 0 ? list.length : i;
  return [...list.slice(0, at), { level: 'section', ...section }, ...list.slice(at)];
}
