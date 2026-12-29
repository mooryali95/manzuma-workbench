/**
 * map-model.js (v6.51)
 * «الخريطة»: لأي عقدة في الهيكل، أين تقع وما يتفرع منها — دوال نقية بلا DOM.
 *
 *   الأصول: منظومة قيمة ← المجلس ← المحفظة ← المفهوم ← المنتج (حتى أب العقدة)
 *   العقدة: نوعها واسمها وأعداد ما تحتها بكل مستوى وإنجازها المجمّع
 *   الفروع: أبناؤها المباشرون، ولكل فرع أبناؤه (الأحفاد) وأعداده
 *   الإخوة: من يشاركها الأب نفسه
 *
 * H = store.hierarchy ({ nodes: Map, list }) من buildHierarchy في tasks-model.js.
 */

import { responsibleName } from './responsible.js';
import { chain, RANK, LEVEL } from './tasks-model.js';
import { productTail } from './hierarchy-model.js';
import { normalizeAr } from './tasks-match.js';

export const MAP_LEVELS = ['cmo', 'council', 'portfolio', 'concept', 'product', 'initiative', 'project'];
const ITEM_KINDS = ['product', 'initiative', 'project'];
/* v6.56: العقد المخفية (المفهوم والمنتج في المحفظة المسطّحة) لا تُرسم عقداً في الخريطة */
const isTree = (n) => n && n.level !== 'brand' && !n.hidden;

/* v6.56: مفهوم العنصر (الخط): من سلسلته في الوضع العادي، ومن lineId في المسطّح */
export function conceptOf(H, n) {
  if (!n) return null;
  return chain(H.nodes, n.key).find(x => x.level === 'concept')
    || (n.lineId != null ? H.nodes.get('concept:' + n.lineId) : null) || null;
}

/* v6.56: الخط وسماً (لا عقدة) حين يكون مفهومه مخفياً — أي في الوضع المسطّح فقط */
export function lineTagOf(H, n) {
  if (!n || n.level !== 'item' || n.lineId == null) return null;
  const c = H.nodes.get('concept:' + n.lineId);
  return c?.hidden ? { id: n.lineId, name: n.lineName || c.name || '' } : null;
}

/* الاسم المعروض: المنتج بجزئه الخاص («الأيتام») لأن مفهومه ظاهر فوقه */
export function mapName(H, n) {
  if (!n) return '';
  if (n.kind === 'product') {
    const c = conceptOf(H, n);
    return productTail(c?.name, n.name) || n.name;
  }
  return n.name || '';
}

/* المجلس الذي تتبعه العقدة (أو null لمنظومة قيمة) */
export function councilOf(H, key) {
  return chain(H.nodes, key).find(n => n.level === 'council') || null;
}

/* رابط صفحة العقدة الكاملة. يحمل ?council= ليتحوّل التطبيق إلى مجلسها
   (صفحات العنصر والمفهوم والمحفظة تقرأ المجلس الحالي وحده). */
export function pageHref(H, n) {
  if (!n) return '#map';
  const c = n.level === 'council' ? n : councilOf(H, n.key);
  const cq = c ? `&council=${encodeURIComponent(c.id)}` : '';
  const id = encodeURIComponent(n.id);
  switch (n.level) {
    case 'cmo':       return '#councils?f_o=';
    case 'council':   return `#council?id=${id}`;
    case 'portfolio': return `#portfolio?pf=${id}${cq}`;
    case 'concept':   return `#concept?id=${id}${cq}`;
    case 'item':      return `#item?id=${id}${cq}`;
    default:          return '#map';
  }
}

export const mapHref = (key) => key ? `#map?key=${encodeURIComponent(key)}` : '#map';

/* أبناء كل عقدة (بلا البراندات)، مرتبة: الأعلى رتبة ثم المشاريع قبل المبادرات ثم الاسم */
export function childrenIndex(H) {
  if (H._mapKids) return H._mapKids;
  const kids = new Map();
  for (const n of H.list) {
    if (!isTree(n) || !n.parentKey) continue;
    if (!kids.has(n.parentKey)) kids.set(n.parentKey, []);
    kids.get(n.parentKey).push(n);
  }
  const ord = (n) => n.kind === 'project' ? 4.5 : RANK[n.kind] ?? 9;
  for (const list of kids.values())
    list.sort((a, b) => ord(a) - ord(b) || String(a.name).localeCompare(String(b.name), 'ar'));
  /* يُخزَّن على الفهرس نفسه: store.hierarchy يُبنى من جديد عند أي تغيير */
  Object.defineProperty(H, '_mapKids', { value: kids, enumerable: false, configurable: true });
  return kids;
}

/* أعداد ما تحت العقدة بكل مستوى (بلا العقدة نفسها) */
export function descendantCounts(H, key) {
  const kids = childrenIndex(H);
  const out = { portfolio: 0, concept: 0, product: 0, initiative: 0, project: 0, total: 0 };
  const stack = [...(kids.get(key) || [])];
  const seen = new Set([key]);
  while (stack.length) {
    const n = stack.pop();
    if (seen.has(n.key)) continue;
    seen.add(n.key);
    if (out[n.kind] !== undefined) out[n.kind]++;
    if (n.kind !== 'council') out.total++;
    stack.push(...(kids.get(n.key) || []));
  }
  return out;
}

/* الإنجاز المجمّع: متوسط نسب العناصر التي لها خطة في العقدة وما تحتها */
export function rollup(H, key, pctOf) {
  if (!pctOf) return null;
  const kids = childrenIndex(H);
  let sum = 0, n = 0;
  const stack = [H.nodes.get(key)];
  const seen = new Set();
  while (stack.length) {
    const x = stack.pop();
    if (!x || seen.has(x.key)) continue;
    seen.add(x.key);
    if (x.level === 'item') {
      const v = pctOf(x);
      if (v !== null && v !== undefined && Number.isFinite(Number(v))) { sum += Number(v); n++; }
    }
    stack.push(...(kids.get(x.key) || []));
  }
  return n ? { pct: Math.round(sum / n), n } : null;
}

/* ملخص صغير لعدد ما تحت العقدة: «٣ منتجات · ٥ أعمال» */
export function countsLabel(c) {
  const parts = [];
  const add = (v, one, two, many) => { if (v) parts.push(v === 1 ? one : v === 2 ? two : `${v} ${many}`); };
  add(c.portfolio, 'محفظة', 'محفظتان', 'محافظ');
  add(c.concept, 'مفهوم', 'مفهومان', 'مفاهيم');
  add(c.product, 'منتج', 'منتجان', 'منتجات');
  add(c.project, 'مشروع', 'مشروعان', 'مشاريع');
  add(c.initiative, 'مبادرة', 'مبادرتان', 'مبادرات');
  return parts.join(' · ');
}

/**
 * عدسة العقدة: كل ما يلزم لرسم موقعها.
 * opts: { pctOf(node)→number|null, statusOf(node)→'late'|'plan'|'noplan', grandLimit }
 * يعيد null إن لم توجد العقدة.
 */
export function lensOf(H, key, { pctOf = null, statusOf = null, grandLimit = 6, full = null } = {}) {
  const node = H.nodes.get(key);
  if (!isTree(node)) return null;
  const kids = childrenIndex(H);
  const ancestors = chain(H.nodes, key).slice(0, -1);
  const parent = ancestors[ancestors.length - 1] || null;
  const wrap = (n) => ({
    key: n.key, level: n.level, kind: n.kind, id: n.id, name: mapName(H, n),
    icon: n.level === 'council' && n.icon ? n.icon : LEVEL[n.kind]?.icon || '•',
    levelLabel: LEVEL[n.kind]?.label || '', color: n.color || null,
    /* الحالة للمبادرات والمشاريع وحدها: التأخر يُحسب من الخطط، والمنتج حاوية */
    status: (n.kind === 'initiative' || n.kind === 'project') && statusOf ? statusOf(n) : null,
    planId: n.planId || null, href: pageHref(H, n), mapHref: mapHref(n.key),
    line: lineTagOf(H, n)
  });
  const children = (kids.get(key) || []).map(c => {
    const g = kids.get(c.key) || [];
    const counts = descendantCounts(H, c.key);
    return { ...wrap(c), counts, countsText: countsLabel(counts), progress: rollup(H, c.key, pctOf),
      grand: g.slice(0, grandLimit).map(wrap), grandMore: Math.max(0, g.length - grandLimit) };
  });
  const siblings = parent ? (kids.get(parent.key) || []).filter(s => s.key !== key).map(wrap) : [];
  const counts = descendantCounts(H, key);
  const raw = node.raw || {};
  return {
    node: { ...wrap(node), counts, countsText: countsLabel(counts), progress: rollup(H, key, pctOf),
      entityId: node.entityId || null, brandId: node.brandId || null, planId: node.planId || null,
      clientStatus: raw.client_status || null, owner: responsibleName(full, raw, raw.orbit_owner || raw.owner || '') },
    ancestors: ancestors.map(wrap),
    parent: parent ? wrap(parent) : null,
    children, siblings,
    /* تجميع الفروع حسب مستواها (مجلس: محافظ ثم مفاهيم بلا محفظة ثم أعمال بلا مفهوم) */
    groups: groupChildren(children)
  };
}

const GROUP_TITLE = {
  council: 'المجالس', portfolio: 'المحافظ', concept: 'المفاهيم', product: 'المنتجات',
  project: 'المشاريع', initiative: 'المبادرات'
};
function groupChildren(children) {
  const out = [];
  for (const c of children) {
    const k = c.kind;
    let g = out.find(x => x.kind === k);
    if (!g) { g = { kind: k, title: GROUP_TITLE[k] || LEVEL[k]?.label || '', items: [] }; out.push(g); }
    g.items.push(c);
  }
  return out;
}

/**
 * بحث في كل العقد (يتجاهل الهمزات والتاء المربوطة).
 * يعيد [{ key, kind, name, icon, levelLabel, path }] — path: أسماء الأصول بلا منظومة قيمة.
 * الترتيب: الجذر آخراً (S1) ← يبدأ بالنص ← الأعلى رتبة ← الاسم.
 */
export function searchMap(H, q, limit = 12) {
  const nq = normalizeAr(q);
  if (!nq) return [];
  const hits = [];
  for (const n of H.list) {
    if (!isTree(n)) continue;
    const name = mapName(H, n);
    const nn = normalizeAr(name), full = normalizeAr(n.name);
    const al = (n.aliases || []).map(normalizeAr);
    const starts = nn.startsWith(nq) || al.some(a => a.startsWith(nq));
    if (!starts && !nn.includes(nq) && !full.includes(nq) && !al.some(a => a.includes(nq))) continue;
    hits.push({ n, name, starts });
  }
  hits.sort((a, b) => ((a.n.level === 'cmo') - (b.n.level === 'cmo')) || (b.starts - a.starts) || (RANK[a.n.kind] - RANK[b.n.kind]) || a.name.localeCompare(b.name, 'ar'));
  return hits.slice(0, limit).map(({ n, name }) => ({
    key: n.key, kind: n.kind, name, icon: n.level === 'council' && n.icon ? n.icon : LEVEL[n.kind]?.icon || '•',
    levelLabel: LEVEL[n.kind]?.label || '',
    path: chain(H.nodes, n.key).slice(0, -1).filter(x => x.level !== 'cmo').map(x => mapName(H, x)).join(' ‹ ')
  }));
}

/* مفتاح العقدة من نوع الصفحة ومعرّفها (للروابط من صفحات العنصر والمفهوم والمحفظة) */
export function keyFor(level, id) {
  if (!id) return '';
  if (ITEM_KINDS.includes(level)) return 'item:' + id;
  return `${level}:${id}`;
}

/* نقطة البداية حين لا تُحدَّد عقدة: المجلس الحالي إن وُجد، وإلا منظومة قيمة */
export function defaultKey(H, councilId) {
  const k = 'council:' + councilId;
  return councilId && H.nodes.has(k) ? k : 'cmo:cmo';
}

/* ─── v6.51: الخطط والجدول الزمني في الخريطة ─── */

/**
 * تغطية الخطط في العقدة وما تحتها: كل مبادرة ومشروع له خطة؟ وكل منتج له خطة جاهزية؟
 * يعيد { works, worksPlanned, products, productsPlanned, missing: [عقدة ملفوفة كما في lensOf] }
 */
export function planCoverage(H, key) {
  const kids = childrenIndex(H);
  const out = { works: 0, worksPlanned: 0, products: 0, productsPlanned: 0, missing: [] };
  const stack = [H.nodes.get(key)];
  const seen = new Set();
  while (stack.length) {
    const n = stack.pop();
    if (!n || seen.has(n.key)) continue;
    seen.add(n.key);
    if (n.level === 'item') {
      const has = !!n.planId;
      if (n.kind === 'product') { out.products++; if (has) out.productsPlanned++; }
      else { out.works++; if (has) out.worksPlanned++; }
      if (!has) out.missing.push({ key: n.key, id: n.id, kind: n.kind, name: mapName(H, n),
        icon: LEVEL[n.kind]?.icon || '•', levelLabel: LEVEL[n.kind]?.label || '', href: pageHref(H, n), mapHref: mapHref(n.key) });
    }
    stack.push(...(kids.get(n.key) || []));
  }
  const ord = { product: 0, project: 1, initiative: 2 };
  out.missing.sort((a, b) => ord[a.kind] - ord[b.kind] || a.name.localeCompare(b.name, 'ar'));
  return out;
}

/* مفتاح صف الخطة الشاملة (roadmap-model) المقابل لعقدة الخريطة */
export function roadmapKeyOf(n) {
  if (!n) return '';
  if (n.level === 'portfolio') return 'f:' + n.id;
  if (n.level === 'concept') return 'c:' + n.id;
  if (n.level === 'item') return (n.kind === 'product' ? 'p:' : 'w:') + n.id;
  return '';
}

/**
 * جزء الخطة الشاملة الخاص بالعقدة، مسطّحاً للعرض: [{ node, depth }]
 * tree: من buildRoadmap(..., { groupByPortfolio: true }). المجلس ومنظومة قيمة: الشجرة كلها.
 * maxDepth: أعمق مستوى يُعرض تحت الجذر (المجلس: المحافظ والمفاهيم فقط، حتى لا يطول).
 */
export function timelineRows(tree, n, maxDepth = 3) {
  const want = roadmapKeyOf(n);
  let roots = tree;
  if (want) {
    const find = (list) => { for (const x of list) { if (x.key === want) return x; const f = find(x.children || []); if (f) return f; } return null; };
    const hit = find(tree);
    roots = hit ? [hit] : [];
  }
  const out = [];
  const walk = (x, d) => { out.push({ node: x, depth: d }); if (d < maxDepth) (x.children || []).forEach(c => walk(c, d + 1)); };
  roots.forEach(r => walk(r, 0));
  return out;
}
