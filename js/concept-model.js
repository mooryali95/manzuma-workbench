/**
 * concept-model.js (v6.41)
 * إدارة المفاهيم — دوال نقية بلا DOM (مختبرة).
 *  • المحتوى: المنتجات والمبادرات والمشاريع تحت المفهوم، وتشكيلاته.
 *  • إعادة التشكيل: نقل كل المحتوى أو بعضه إلى مفهوم آخر (والمنتج ينقل معه أعماله).
 *  • الأرشفة: archived_at على المفهوم؛ المؤرشف وما تحته يغيب عن الصفحات ويبقى في «الأرشيف».
 */

const live = (a) => (a || []).filter(r => r && r.is_active !== false);
export const isArchived = (c) => !!c?.archived_at;

export function conceptContents(state, conceptId) {
  const id = String(conceptId);
  const under = (tb, kind) => live(state[tb]).filter(i => String(i.parent_id) === id).map(i => ({ ...i, _tb: tb, _kind: kind }));
  const products = under('products', 'product'), initiatives = under('initiatives', 'initiative'), projects = under('projects', 'project');
  const formations = (state.formations || []).filter(f => String(f.concept_id) === id);
  const items = [...products, ...initiatives, ...projects];
  return { products, initiatives, projects, formations, items, total: items.length, empty: !items.length && !formations.length };
}

const plural = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : `${n} ${n <= 10 ? few : many}`;
export function conceptSummary(c) {
  const parts = [];
  if (c.products.length)    parts.push(plural(c.products.length, 'منتج واحد', 'منتجان', 'منتجات', 'منتجاً'));
  if (c.initiatives.length) parts.push(plural(c.initiatives.length, 'مبادرة واحدة', 'مبادرتان', 'مبادرات', 'مبادرة'));
  if (c.projects.length)    parts.push(plural(c.projects.length, 'مشروع واحد', 'مشروعان', 'مشاريع', 'مشروعاً'));
  if (c.formations.length)  parts.push(plural(c.formations.length, 'تشكيل واحد', 'تشكيلان', 'تشكيلات', 'تشكيلاً'));
  return parts.join(' · ') || 'فارغ';
}

/**
 * خطة إعادة التشكيل: ينقل العناصر المختارة (معرّفاتها، أو null = الكل) إلى المفهوم target.
 * العمل الذي يُنقل منتجه معه يبقى تحته؛ والعمل الذي يُنقل وحده يُفك عن منتجه القديم.
 * المنتج المنقول تنتقل معه أعماله حتى إن لم تُختر.
 */
export function reshapePlan(state, conceptId, target, itemIds = null, { formations = true } = {}) {
  if (!target || String(target) === String(conceptId)) throw new Error('اختر مفهوماً آخر');
  const c = conceptContents(state, conceptId);
  const pick = itemIds ? new Set(itemIds.map(String)) : null;
  const chosen = new Set(c.items.filter(i => !pick || pick.has(String(i.id))).map(i => String(i.id)));
  for (const p of c.products) if (chosen.has(String(p.id))) {
    for (const w of [...c.initiatives, ...c.projects]) if (String(w.parent_item_id) === String(p.id)) chosen.add(String(w.id));
  }
  const steps = c.items.filter(i => chosen.has(String(i.id))).map(i => {
    const patch = { parent_id: target };
    if (i._kind !== 'product' && i.parent_item_id && !chosen.has(String(i.parent_item_id))) patch.parent_item_id = null;
    return { table: i._tb, id: i.id, patch };
  });
  if (formations && chosen.size === c.items.length) for (const f of c.formations) steps.push({ table: 'formations', id: f.id, patch: { concept_id: target } });
  return steps;
}
