/**
 * governance-tree-model.js (T4 «صفحة المجلس»)
 * فرع المجلس الواحد: مجلس ← محفظة ← مفهوم ← منتج ← عمل، من موطن كل عمل (resolveHome) لا من تخمين.
 * نموذج نقي: يقرأ full وقائمة أعمال جاهزة (visibleWorks: الصلاحية والحي)، ولا يحسب حكماً ولا يعدّ متأخراً
 * (ذلك من health-model). تستعمله صفحة المجلس اليوم، ولوحة الكيانات في الخطوة التالية.
 */
import { resolveHome } from './hierarchy-model.js';
import { resolvePortfolioKind, kindOrder, kindLabel } from './kind-model.js';

const S = (v) => (v == null ? '' : String(v));
const nameOf = (r) => r?.name_ar || r?.name || '';
const TABLES = [['products', 'product'], ['initiatives', 'initiative'], ['projects', 'project']];

/* ترتيب المسارات: تأسيس ثم نمو ثم رؤية ثم غيرها، ثم ترتيب المحفظة */
const kindOfPf = (p, kinds, councils) => resolvePortfolioKind(p, { kinds, council: councils?.get(S(p.council_id)) || null });
export function sortPortfolios(rows = [], kinds = [], councils = null) {
  const rank = (p) => kindOrder('portfolio', kindOfPf(p, kinds, councils), kinds);
  return rows.slice().sort((a, b) => rank(a) - rank(b) || (a.sort_order ?? 0) - (b.sort_order ?? 0) || nameOf(a).localeCompare(nameOf(b), 'ar'));
}

/**
 * branchOf(full, councilId, works) → { groups: [node], count }
 *   works: صفوف خام موطنها أي مجلس؛ يؤخذ منها ما موطنه هذا المجلس.
 *   node: { key, type: 'portfolio'|'direct'|'concept'|'product'|'initiative'|'project', id, name, row, archived?, kindLabel?, children: [node], n }
 *   n: عدد الأعمال تحت العقدة (ومعها هي إن كانت عملاً). مجموع n للمجموعات = count دائماً، فلا يسقط عمل بصمت.
 *   المجموعة 'direct': أعمال ومفاهيم على المجلس بلا محفظة.
 *   homeOf: موطن العمل (الافتراضي resolveHome). archived: «يشمل المؤرشف» يسرد المحافظ والمفاهيم المؤرشفة ولو بلا أعمال، بعلامتها.
 */
export function branchOf(full = {}, councilId, works = [], { homeOf = (w) => resolveHome(w, full), archived = false } = {}) {
  const cid = S(councilId);
  const kinds = full.portfolio_kinds || [], councils = new Map((full.councils || []).map(c => [S(c.id), c]));
  const typeOf = new Map();
  for (const [tb, k] of TABLES) for (const r of full[tb] || []) typeOf.set(S(r.id), k);
  const mine = [];
  for (const w of works) {
    const h = homeOf(w);
    if (S(h.councilId) === cid) mine.push({ w, h });
  }
  const pfRow = new Map((full.portfolios || []).map(p => [S(p.id), p]));
  const live = (p) => !p.deleted_at && !p.archived_at && p.is_active !== false;
  const used = new Set(mine.map(x => S(x.h.portfolioId)).filter(id => pfRow.has(id)));
  const pfs = sortPortfolios([...pfRow.values()].filter(p => used.has(S(p.id)) || (S(p.council_id) === cid && !p.deleted_at && (archived || live(p)))), kinds, councils);
  const groups = pfs.map(p => ({ key: 'pf:' + S(p.id), type: 'portfolio', id: S(p.id), name: nameOf(p), row: p, archived: !live(p),
    kind: kindOfPf(p, kinds, councils) || '', kindLabel: kindLabel('portfolio', kindOfPf(p, kinds, councils), kinds) || '', children: [], n: 0 }));
  const byPf = new Map(groups.map(g => [g.id, g]));
  const direct = { key: 'direct', type: 'direct', id: cid, name: 'على المجلس مباشرة', row: null, children: [], n: 0 };
  const boxOf = (pfId) => byPf.get(S(pfId)) || direct;

  /* المفاهيم الحية (غير الافتراضية) تظهر ولو بلا أعمال: هي مما يحمله المجلس */
  const concepts = new Map();
  for (const c of (full.concepts || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))) {
    if (c.deleted_at || c.is_default_line || (!archived && !live(c))) continue;
    const pf = pfRow.get(S(c.portfolio_id));
    if (!(pf ? byPf.has(S(pf.id)) : S(c.council_id) === cid)) continue;
    const node = { key: 'c:' + S(c.id), type: 'concept', id: S(c.id), name: nameOf(c), row: c, ...(live(c) ? {} : { archived: true }), children: [], n: 0 };
    concepts.set(node.id, { node, box: boxOf(c.portfolio_id) });
    boxOf(c.portfolio_id).children.push(node);
  }

  const nodes = new Map(mine.map(({ w, h }) => [S(w.id), { key: 'w:' + S(w.id), type: typeOf.get(S(w.id)) || 'project', id: S(w.id), name: nameOf(w), row: w, home: h, children: [], n: 1 }]));
  const parentOf = (x) => nodes.get(S(x.row.parent_item_id)) || nodes.get(S(x.home.productId)) || null;
  for (const x of nodes.values()) {
    let p = parentOf(x);
    /* الأب في محفظة أخرى، أو سلسلة تعود إلى العمل نفسه: يُعرض العمل تحت مفهومه أو محفظته */
    const seen = new Set([x.id]);
    for (let q = p; q; q = parentOf(q)) { if (seen.has(q.id)) { p = null; break; } seen.add(q.id); }
    if (p && S(p.home.portfolioId) !== S(x.home.portfolioId)) p = null;
    if (p) { p.children.push(x); continue; }
    const box = boxOf(x.home.portfolioId), c = concepts.get(S(x.home.conceptId));
    (c && c.box === box ? c.node : box).children.push(x);
  }
  const sum = (n) => (n.n = (n.home ? 1 : 0) + n.children.reduce((a, c) => a + sum(c), 0));
  const all = [...groups, ...(direct.children.length ? [direct] : [])];
  const count = all.reduce((a, g) => a + sum(g), 0);
  return { groups: all, count };
}

/* كل عقد الفرع (بالعمق) */
export function* walk(nodes = []) { for (const n of nodes) { yield n; yield* walk(n.children); } }

/**
 * openPath(groups, isLate) → مفاتيح العقد التي تُفتح ابتداءً: أول محفظة فيها عمل متأخر وما فوق أعمالها المتأخرة،
 * وإلا المحفظة الوحيدة. isLate(row): من health-model.
 */
export function openPath(groups = [], isLate = () => false) {
  const open = new Set();
  const mark = (n) => { let hit = n.home ? !!isLate(n.row) : false; for (const c of n.children) if (mark(c)) { open.add(n.key); hit = true; } return hit; };
  for (const g of groups) if (mark(g)) return open;
  if (groups.length === 1) open.add(groups[0].key);
  return open;
}
