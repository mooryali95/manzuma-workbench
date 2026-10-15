/**
 * item-model.js (v6.33)
 * صفحة العنصر الموحّدة وصفحة «الهيكل» — دوال نقية بلا DOM.
 *
 * كل عنصر (منتج، مبادرة، مشروع) له صفحة واحدة بالشكل نفسه:
 *   المسار (المجلس ← المحفظة ← المفهوم ← المنتج) ← العنوان والحالة ← المراحل
 *   ← تبويبات: نظرة عامة · الأعمال (للمنتج) · الخطة والجدول الزمني · القرارات.
 */

import { productLabel, productTail, CLIENT_STATUS } from './hierarchy-model.js';

export const KIND = {
  product:    { table: 'products',    ar: 'منتج',   icon: '📦', plural: 'المنتجات' },
  initiative: { table: 'initiatives', ar: 'مبادرة', icon: '🚀', plural: 'المبادرات' },
  project:    { table: 'projects',    ar: 'مشروع',  icon: '🏗', plural: 'المشاريع' }
};
const KIND_OF_TABLE = { products: 'product', initiatives: 'initiative', projects: 'project' };

const live = (a) => (a || []).filter(r => r && r.is_active !== false);
const byId = (a, id) => (a || []).find(r => String(r.id) === String(id)) || null;

/* العنصر ونوعه من معرّفه */
export function findItem(state, id) {
  for (const [tb, kind] of Object.entries(KIND_OF_TABLE)) {
    const item = byId(live(state[tb]), id);
    if (item) return { item, kind, table: tb };
  }
  return null;
}

/**
 * سياق العنصر: آباؤه وأبناؤه.
 * يعيد { item, kind, table, concept, product, portfolio, council, children, title, path }
 */
export function itemContext(state, id) {
  const f = findItem(state, id);
  if (!f) return null;
  const { item, kind } = f;
  const concept = byId(state.concepts, item.parent_id);
  const product = kind === 'product' ? null : byId(live(state.products), item.parent_item_id);
  const pfId = item.portfolio_override_id || concept?.portfolio_id;
  const portfolio = byId(state.portfolios, pfId);
  const council = byId(state.councils, concept?.council_id || portfolio?.council_id);
  const children = kind !== 'product' ? [] : [
    ...live(state.initiatives).map(r => ({ ...r, _kind: 'initiative' })),
    ...live(state.projects).map(r => ({ ...r, _kind: 'project' }))
  ].filter(r => String(r.parent_item_id) === String(item.id))
   .sort((a, b) => (a._kind === b._kind ? 0 : a._kind === 'project' ? -1 : 1) || String(a.name).localeCompare(String(b.name), 'ar'));
  const title = kind === 'product' ? productTail(concept?.name, item.name) : item.name;
  const path = [
    council && { level: 'council', label: council.name_ar, href: '#councils' },
    portfolio && { level: 'portfolio', label: portfolio.name_ar, href: `#portfolio?pf=${encodeURIComponent(portfolio.id)}` },
    concept && { level: 'concept', label: concept.name, href: `#concept?id=${encodeURIComponent(concept.id)}` },
    product && { level: 'product', label: productTail(concept?.name, product.name), href: `#item?id=${encodeURIComponent(product.id)}` }
  ].filter(Boolean);
  return { ...f, concept, product, portfolio, council, children, title, path };
}

/**
 * صفوف صفحة «الهيكل» لنوع واحد.
 * opts: { kind, conceptId, q, pctOf(item)→number|null, entities }
 * كل صف: { id, kind, name, concept, product, client, clientStatus, owner, pct, hasPlan, href }
 */
export function structureRows(state, { kind, conceptId = '', portfolioId = '', q = '', pctOf = () => null } = {}) {
  const concepts = new Map((state.concepts || []).map(c => [String(c.id), c]));
  const products = new Map(live(state.products).map(p => [String(p.id), p]));
  const ents = new Map((state.entities || []).map(e => [String(e.id), e]));
  const norm = (s) => String(s ?? '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const nq = norm(q);
  return live(state[KIND[kind].table])
    .filter(r => !conceptId || String(r.parent_id) === String(conceptId))
    /* v6.35: المحفظة الفعلية: تجاوز العنصر إن وُجد، وإلا محفظة مفهومه */
    .filter(r => !portfolioId || String(r.portfolio_override_id || concepts.get(String(r.parent_id))?.portfolio_id || '') === String(portfolioId))
    .map(r => {
      const c = concepts.get(String(r.parent_id));
      const p = kind === 'product' ? null : products.get(String(r.parent_item_id));
      const e = ents.get(String(r.entity_id));
      const pct = pctOf(r);
      return {
        id: String(r.id), kind,
        name: kind === 'product' ? productLabel(c?.name, r.name) : r.name,
        concept: c?.name || '', conceptId: c ? String(c.id) : '',
        product: p ? productTail(c?.name, p.name) : '',
        client: e?.name_ar || '', clientStatus: CLIENT_STATUS[r.client_status] || '',
        owner: r.orbit_owner || r.owner || '',
        pct: pct === null || pct === undefined ? null : Math.round(pct),
        hasPlan: !!r.planner_project_id,
        children: kind === 'product'
          ? [...live(state.initiatives), ...live(state.projects)].filter(w => String(w.parent_item_id) === String(r.id)).length : null,
        href: `#item?id=${encodeURIComponent(r.id)}`
      };
    })
    .filter(r => !nq || norm([r.name, r.concept, r.product, r.client, r.owner].join(' ')).includes(nq))
    .sort((a, b) => a.concept.localeCompare(b.concept, 'ar') || (a.product || '').localeCompare(b.product || '', 'ar') || a.name.localeCompare(b.name, 'ar'));
}

/* أعداد التبويبات */
export function structureCounts(state) {
  return {
    concept: live(state.concepts).length,
    product: live(state.products).length,
    initiative: live(state.initiatives).length,
    project: live(state.projects).length
  };
}

/* ─── v6.34: صفحة المفهوم ─── */

/**
 * سياق المفهوم: محفظته ومجلسه، ومنتجاته (مع عدد أعمال كل منها)، وكل أعماله.
 * يعيد { concept, portfolio, council, products, works, orphans, path, counts }
 */
export function conceptContext(state, id) {
  const concept = byId(live(state.concepts), id);
  if (!concept) return null;
  const portfolio = byId(state.portfolios, concept.portfolio_id);
  const council = byId(state.councils, concept.council_id || portfolio?.council_id);
  const works = [
    ...live(state.projects).map(r => ({ ...r, _kind: 'project' })),
    ...live(state.initiatives).map(r => ({ ...r, _kind: 'initiative' }))
  ].filter(w => String(w.parent_id) === String(concept.id));
  const products = live(state.products).filter(p => String(p.parent_id) === String(concept.id))
    .map(p => ({ ...p, _kind: 'product', _label: productTail(concept.name, p.name),
      _works: works.filter(w => String(w.parent_item_id) === String(p.id)) }))
    .sort((a, b) => b._works.length - a._works.length || a._label.localeCompare(b._label, 'ar'));
  const pIds = new Set(products.map(p => String(p.id)));
  const orphans = works.filter(w => !pIds.has(String(w.parent_item_id)));
  const path = [
    council && { level: 'council', label: council.name_ar, href: '#councils' },
    portfolio && { level: 'portfolio', label: portfolio.name_ar, href: `#portfolio?pf=${encodeURIComponent(portfolio.id)}` }
  ].filter(Boolean);
  return {
    concept, portfolio, council, products, works, orphans, path,
    counts: { products: products.length, projects: works.filter(w => w._kind === 'project').length,
              initiatives: works.filter(w => w._kind === 'initiative').length }
  };
}

/* ─── v6.34: «＋ جديد» — الأب المطلوب لكل مستوى ─── */
export const CREATE_LEVELS = [
  { key: 'concept',    icon: '💡', ar: 'مفهوم',  hint: 'فكرة أم تجمع منتجات',              parent: 'portfolio' },
  { key: 'product',    icon: '📦', ar: 'منتج',   hint: 'نسخة من المفهوم لفئة محددة',        parent: 'concept' },
  { key: 'initiative', icon: '🚀', ar: 'مبادرة', hint: 'عمل تحت منتج، عميله محتمل',         parent: 'product' },
  { key: 'project',    icon: '🏗', ar: 'مشروع',  hint: 'عمل تحت منتج، عميله متعاقد',        parent: 'product' }
];

/* خيارات الأب لمستوى: [{ value, label }] مرتبة بالاسم */
export function parentOptions(state, level) {
  const parent = CREATE_LEVELS.find(l => l.key === level)?.parent;
  const byName = (a, b) => a.label.localeCompare(b.label, 'ar');
  if (parent === 'portfolio') return (state.portfolios || []).map(p => ({ value: String(p.id), label: p.name_ar })).sort(byName);
  if (parent === 'concept') return live(state.concepts).map(c => ({ value: String(c.id), label: c.name })).sort(byName);
  if (parent === 'product') {
    const concepts = new Map((state.concepts || []).map(c => [String(c.id), c]));
    return live(state.products).map(p => ({ value: String(p.id), label: productLabel(concepts.get(String(p.parent_id))?.name, p.name) })).sort(byName);
  }
  return [];
}
