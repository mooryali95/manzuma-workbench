/**
 * crumbs-model.js  (S3 «الكيان في كل مكان»، R1)
 * مسار واحد لكل صفحات التفاصيل: منظومة قيمة › الكيان › المجلس › المحفظة › المفهوم › المنتج › العمل
 * (وللمجلس: منظومة قيمة › الكيان › المجلس؛ وللبراند: منظومة قيمة › الكيان › البراند).
 * كل حلقة تفتح صفحتها هي (P1b). «منظومة قيمة» والكيان والمجلس تضبط المستوى (f_o)؛ أما المحفظة والمفهوم والمنتج
 * فصفحات عمل لا تغيّر المستوى المختار، فروابطها بلا f_o.
 * المستويات الغائبة تُتخطّى، والمجلس بلا كيان يُظهر «بلا كيان» (بلا رابط).
 * دالة نقية بلا DOM (مختبرة في tests/crumbs-model.test.mjs). تقرأ full وحده.
 */
import { resolveHome } from './hierarchy-model.js';
import { TOP_NAME, liveOrg, liveBrand, brandLiveOrgs } from './level-model.js';
import { NO_ORG_LABEL } from './entity-group-model.js';

const S = (v) => (v == null ? '' : String(v));
const byId = (rows, id) => (id == null || id === '' ? null : (rows || []).find(r => S(r.id) === S(id)) || null);
const enc = encodeURIComponent;
const WORK_TABLES = ['initiatives', 'projects'];

export const CRUMB_LEVEL = {
  top: 'المستوى', org: 'الكيان', council: 'المجلس', portfolio: 'المحفظة', concept: 'المفهوم',
  product: 'المنتج', initiative: 'المبادرة', project: 'المشروع', brand: 'البراند'
};

const lv = (orgId) => `f_o=${enc(S(orgId))}`;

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
    current = { level: 'council', label: council.name_ar || council.name || '', href: null, current: true };
  } else if (kind === 'brand') {
    brand = liveBrand(full, id) || byId(full.brands, id);
    if (!brand) return [];
    org = liveOrg(full, brandLiveOrgs(full, brand)[0]);
    current = { level: 'brand', label: brand.name_ar || brand.name || '', href: null, current: true };
  } else if (kind === 'org') {
    org = liveOrg(full, id);
    if (!org) return [];
    return [{ level: 'top', label: TOP_NAME, href: `#board?${lv('')}` }, { level: 'org', label: org.name_ar || '', href: null, current: true }];
  } else return [];
  if (!org && kind !== 'brand') org = council ? liveOrg(full, council.org_id) : null;
  const oid = org ? S(org.id) : '';
  const out = [{ level: 'top', label: TOP_NAME, href: `#board?${lv('')}` }];
  out.push(org ? { level: 'org', label: org.name_ar || '', href: `#org?o=${enc(oid)}&${lv(oid)}` }
    : { level: 'org', label: NO_ORG_LABEL, href: null, none: true });
  /* P1b (nav-10): المجلس حلقة ثابتة بين الكيان والمحفظة، ورابطه صفحة المجلس نفسه */
  if (kind !== 'council' && kind !== 'brand' && council) out.push({ level: 'council', label: council.name_ar || council.name || '', href: `#councils?council=${enc(council.id)}` });
  if (portfolio) out.push({ level: 'portfolio', label: portfolio.name_ar || portfolio.name || '', href: `#portfolio?pf=${enc(portfolio.id)}` });
  if (concept && !concept.is_default_line) out.push({ level: 'concept', label: concept.name || '', href: `#concept?id=${enc(concept.id)}` });
  if (product) out.push({ level: 'product', label: product.name || '', href: `#item?id=${enc(product.id)}` });
  if (current) out.push(current);
  return out;
}

/* حلقة قسم قبل الحالي (مثل «المقاعد» أو «المتطلبات» في صفحة المجلس) */
export function withSection(list, section) {
  if (!list?.length || !section) return list || [];
  const i = list.findIndex(c => c.current);
  const at = i < 0 ? list.length : i;
  return [...list.slice(0, at), { level: 'section', ...section }, ...list.slice(at)];
}
