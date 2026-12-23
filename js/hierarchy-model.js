/**
 * hierarchy-model.js (v6.29)
 * الهيكلة: مفهوم ← منتج ← مبادرة أو مشروع — دوال نقية بلا DOM.
 *
 * القواعد:
 *  • المنتج نسخة من المفهوم لفئة؛ يُعرض «المفهوم · الفئة».
 *  • المبادرة والمشروع يتبعان منتجاً.
 *  • النوع يُشتق من العميل (الجهة): محتمل ← مبادرة، متعاقد ← مشروع.
 */

export const CLIENT_STATUS = { prospect: 'محتمل', contracted: 'متعاقد' };
export const KIND_OF_STATUS = { prospect: 'initiative', contracted: 'project' };
export const SECTORS = ['حكومي', 'غير ربحي', 'خاص', 'مانح', 'أخرى'];

const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْـ]/g, '');
const SEP = /^[\s\-–—·:|،,]+/;

/* «بناء الأهلية · الأيتام». إن بدأ اسم المنتج باسم المفهوم يُستبدل الفاصل بالنقطة الوسطى */
export function productLabel(conceptName, productName) {
  const c = String(conceptName ?? '').trim(), p = String(productName ?? '').trim();
  if (!c) return p;
  if (!p) return c;
  if (norm(p) === norm(c)) return c;
  if (norm(p).startsWith(norm(c) + ' ') || norm(p).startsWith(norm(c) + '-') || norm(p).startsWith(norm(c) + '–')) {
    const rest = p.slice(c.length).replace(SEP, '').trim();
    return rest ? `${c} · ${rest}` : c;
  }
  return `${c} · ${p}`;
}

/* الجزء الخاص بالفئة فقط («الأيتام»)، للتسميات القصيرة */
export function productTail(conceptName, productName) {
  const full = productLabel(conceptName, productName);
  const i = full.indexOf(' · ');
  return i > -1 ? full.slice(i + 3) : full;
}

/* النوع المطلوب لحالة العميل؛ null إن لم تكن هناك حالة (لا تغيير) */
export function kindForStatus(status) {
  return KIND_OF_STATUS[status] || null;
}

/* تحقق قبل الحفظ: رسالة عربية أو null */
export function validateWork({ kind, productId, clientId, clientStatus, strict = false }) {
  if (kind === 'product') {
    if (clientStatus) return 'المنتج لا يحمل عميلاً؛ العميل للمبادرة والمشروع';
    return null;
  }
  if (clientStatus === 'contracted' && !clientId) return 'حالة «متعاقد» تحتاج عميلاً متعاقداً: اختره من القائمة أو أضف جديداً';
  if (clientStatus && !CLIENT_STATUS[clientStatus]) return 'حالة عميل غير معروفة';
  if (strict && !productId) return 'اختر المنتج الذي تتبعه';
  return null;
}

/**
 * ترتيب عناصر المفهوم هرمياً: كل منتج ثم أعماله، ثم الأعمال بلا منتج.
 * nodes: [{ item: { id, _kind, parent_item_id } , ... }]
 * يعيد [{ node, depth, group }] — group: 'product' | 'child' | 'orphan'
 */
export function orderHierarchy(nodes) {
  const products = nodes.filter(n => n.item._kind === 'product');
  const pIds = new Set(products.map(n => String(n.item.id)));
  const works = nodes.filter(n => n.item._kind !== 'product');
  const out = [];
  for (const p of products) {
    out.push({ node: p, depth: 0, group: 'product' });
    for (const w of works) if (String(w.item.parent_item_id) === String(p.item.id)) out.push({ node: w, depth: 1, group: 'child' });
  }
  for (const w of works) if (!w.item.parent_item_id || !pIds.has(String(w.item.parent_item_id))) out.push({ node: w, depth: 0, group: 'orphan' });
  return out;
}

/**
 * تقرير ضبط الهيكلة: ما يخالف القواعد في البيانات الحالية.
 * state: { concepts, products, initiatives, projects, entities }
 */
export function hierarchyIssues(state) {
  const concepts = new Map((state.concepts || []).map(c => [String(c.id), c]));
  const live = (a) => (a || []).filter(r => r.is_active !== false);
  const products = live(state.products);
  const pById = new Map(products.map(p => [String(p.id), p]));
  const works = [
    ...live(state.initiatives).map(r => ({ ...r, _kind: 'initiative' })),
    ...live(state.projects).map(r => ({ ...r, _kind: 'project' }))];

  const noProduct = works.filter(w => !w.parent_item_id || !pById.has(String(w.parent_item_id)));
  const crossConcept = works.filter(w => {
    const p = pById.get(String(w.parent_item_id));
    return p && w.parent_id && p.parent_id && String(p.parent_id) !== String(w.parent_id);
  });
  const noClient = works.filter(w => !w.entity_id);
  const mismatch = works.filter(w => w.client_status && KIND_OF_STATUS[w.client_status] !== w._kind);
  const sameName = products.filter(p => {
    const c = concepts.get(String(p.parent_id));
    return c && norm(c.name) === norm(p.name);
  });
  const total = noProduct.length + crossConcept.length + noClient.length + mismatch.length + sameName.length;
  return { noProduct, crossConcept, noClient, mismatch, sameName, total };
}

/* المنتجات المتاحة لعمل: منتجات مفهومه أولاً، مرتبة بالاسم المعروض */
export function productOptions(state, conceptId) {
  const concepts = new Map((state.concepts || []).map(c => [String(c.id), c]));
  return (state.products || []).filter(p => p.is_active !== false)
    .map(p => ({ id: String(p.id), conceptId: String(p.parent_id || ''),
      label: productLabel(concepts.get(String(p.parent_id))?.name, p.name) }))
    .sort((a, b) => (b.conceptId === String(conceptId)) - (a.conceptId === String(conceptId)) || a.label.localeCompare(b.label, 'ar'));
}

/* ملخص لكل عميل: عدد المبادرات (محتمل) والمشاريع (متعاقد) */
export function clientSummary(entities, state) {
  const works = [
    ...(state.initiatives || []).map(r => ({ ...r, _kind: 'initiative' })),
    ...(state.projects || []).map(r => ({ ...r, _kind: 'project' }))].filter(r => r.is_active !== false);
  return (entities || []).map(e => {
    const mine = works.filter(w => String(w.entity_id) === String(e.id));
    return { entity: e, initiatives: mine.filter(w => w._kind === 'initiative'), projects: mine.filter(w => w._kind === 'project') };
  }).sort((a, b) => (b.projects.length + b.initiatives.length) - (a.projects.length + a.initiatives.length)
    || String(a.entity.name_ar).localeCompare(String(b.entity.name_ar), 'ar'));
}

/* بحث في العملاء (يتجاهل الهمزات والتاء المربوطة) */
export function matchClient(entities, q) {
  const n = norm(q);
  if (!n) return entities || [];
  return (entities || []).filter(e => norm(e.name_ar).includes(n));
}

/**
 * v6.31: تجميع الإنجاز صعوداً: المشروع ← المنتج ← المفهوم ← المحفظة ← المجلس.
 * nodes: [{ key, parentKey, level }]، pctOf(node) ← نسبة العنصر من خطته أو null.
 * لكل عقدة متوسط نسب العناصر التي تحتها (ومنها هي) ولها خطة، وعددها.
 * يعيد Map key ← { pct, n }
 */
export function rollupProgress(nodes, pctOf) {
  const byKey = new Map(nodes.map(n => [n.key, n]));
  const acc = new Map();
  for (const n of nodes) {
    const v = pctOf(n);
    if (v === null || v === undefined || !Number.isFinite(Number(v))) continue;
    const seen = new Set();
    for (let k = n.key; k && !seen.has(k); k = byKey.get(k)?.parentKey) {
      seen.add(k);
      const a = acc.get(k) || { sum: 0, n: 0 };
      a.sum += Number(v); a.n++;
      acc.set(k, a);
    }
  }
  return new Map([...acc].map(([k, a]) => [k, { pct: Math.round(a.sum / a.n), n: a.n }]));
}

/* ─── S1: موطن العمل من مصدر واحد ───
 * resolveHome(work, full) → { conceptId, productId, portfolioId, councilId }
 * يتسامح مع الأشكال كلها:
 *   - الحديث: parent_id = المفهوم، parent_item_id = المنتج
 *   - القديم: parent_id يشير إلى منتج (المنتج = الأب، والمفهوم = parent_id للمنتج)
 *   - parent_item_id إلى عمل غير منتج: يرث موطن ذلك العمل
 *   - portfolio_override_id ثم portfolio_id ثم council_id المباشر
 * المحفظة: التجاوز ← portfolio_id ← محفظة المفهوم؛ المجلس: مجلس المحفظة ← مجلس المفهوم ← council_id. */
const HOME_TABLES = ['products', 'initiatives', 'projects'];
const sid = (v) => (v == null || v === '' ? null : String(v));
const homeIndex = new WeakMap();
const HOME_KEYS = ['concepts', 'products', 'portfolios', ...HOME_TABLES];
/* الفهرس مخبّأ على البيانات ويُعاد بناؤه إن تغيّر مرجع جدول أو طوله */
function indexOf(full) {
  const f = full && typeof full === 'object' ? full : {};
  const sig = HOME_KEYS.map(k => [f[k], (f[k] || []).length]);
  let ix = homeIndex.get(f);
  if (ix && ix.sig.every(([a, n], i) => a === sig[i][0] && n === sig[i][1])) return ix;
  /* الحي وحده: لا is_active=false ولا deleted_at ولا مؤرشف */
  const alive = (r) => r && r.is_active !== false && !r.deleted_at && r.status !== 'archived';
  const m = (rows) => new Map((rows || []).filter(alive).map(r => [String(r.id), r]));
  const works = new Map();
  for (const t of HOME_TABLES) for (const r of f[t] || []) if (alive(r)) works.set(String(r.id), { t, r });
  ix = { sig, concepts: m(f.concepts), products: m(f.products), portfolios: m(f.portfolios), works,
    deadPf: new Set((f.portfolios || []).filter(r => r && !alive(r)).map(r => String(r.id))) };
  homeIndex.set(f, ix);
  return ix;
}
export function resolveHome(work, full, _seen = new Set()) {
  const out = { conceptId: null, productId: null, directProductId: null, portfolioId: null, councilId: null };
  if (!work) return out;
  const ix = indexOf(full);
  const pid = sid(work.parent_id), piid = sid(work.parent_item_id);
  let concept = pid ? ix.concepts.get(pid) || null : null;
  let product = null, up = null;
  if (piid) {
    if (ix.products.has(piid)) product = ix.products.get(piid);
    else { const w = ix.works.get(piid); if (w && !_seen.has(piid)) up = w.r; }
  }
  if (!concept && pid && !product) {
    if (ix.products.has(pid)) product = ix.products.get(pid);   /* الشكل القديم */
    else { const w = ix.works.get(pid); if (w && !_seen.has(pid) && !up) up = w.r; }
  }
  if (!concept && product?.parent_id) concept = ix.concepts.get(String(product.parent_id)) || null;
  let inherited = null;
  if (up) { _seen.add(String(work.id)); inherited = resolveHome(up, full, _seen); }
  out.directProductId = product ? String(product.id) : null;           /* الابن المباشر وحده (للعدّ) */
  out.productId = out.directProductId || inherited?.productId || null;  /* للنطاق والتصفية */
  out.conceptId = concept ? String(concept.id) : inherited?.conceptId || null;
  /* الأسبقية: تجاوز العمل ← تجاوز المنتج الأب ← محفظة المفهوم ← portfolio_id المباشر ← الموروث */
  /* المحفظة الميتة (معطّلة/محذوفة/مؤرشفة) تُتخطّى؛ غير المعروفة (خارج النطاق) تبقى */
  const live = (id) => (id && !ix.deadPf.has(id) ? id : null);
  out.portfolioId = live(sid(work.portfolio_override_id)) || live(sid(product?.portfolio_override_id)) || live(sid(concept?.portfolio_id))
    || live(sid(work.portfolio_id)) || live(sid(product?.portfolio_id)) || inherited?.portfolioId || null;
  const pf = out.portfolioId ? ix.portfolios.get(out.portfolioId) : null;
  out.councilId = sid(pf?.council_id) || sid(concept?.council_id) || sid(work.council_id) || sid(product?.council_id) || inherited?.councilId || null;
  return out;
}

/* التعديل الفوري قد يبدّل صفاً من دون أن يغير طول المصفوفة. */
export function invalidateHome(full) { if (full) homeIndex.delete(full); }

/* تستخدمه لوحة المجلس والموجز من المخزن نفسه أو من صفوف الخادم. */
export function inHomeCouncil(item, full, councilId, pfIds, cIds, legacyCouncil) {
  const home = resolveHome(item, full);
  if (home.councilId != null) return String(home.councilId) === String(councilId);
  if (home.portfolioId != null) return pfIds.has(String(home.portfolioId));
  return !full.orgs?.length && (cIds.has(String(item.parent_id)) || (!item.parent_id && legacyCouncil === councilId));
}

/* عند قراءة wb_items مجمّعة من القاعدة. */
export function rawHomeContext({ items = [], portfolios = [], concepts = [] }) {
  const products = [], initiatives = [], projects = [];
  for (const i of items) (i.entity_type === 'منتج' ? products : i.entity_type === 'مبادرة' ? initiatives : projects).push(i);
  return { products, initiatives, projects, portfolios, concepts };
}
