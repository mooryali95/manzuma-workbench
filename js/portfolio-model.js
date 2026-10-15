/**
 * portfolio-model.js (v6.41)
 * إدارة المحافظ — دوال نقية بلا DOM (مختبرة).
 * حذف المحفظة لا يحذف ما فيها: مفاهيمها وما تحتها تُنقل أولاً إلى محفظة أخرى أو إلى «غير مصنف»،
 * والعناصر التي أُسندت إليها بالتجاوز تعود لمحفظة مفهومها.
 */

const live = (a) => (a || []).filter(r => r && r.is_active !== false);

/* محتوى المحفظة: مفاهيمها، وما تحت مفاهيمها، والعناصر الواردة إليها بالتجاوز */
export function portfolioContents(state, pfId) {
  const id = String(pfId);
  const concepts = live(state.concepts).filter(c => String(c.portfolio_id) === id);
  const cIds = new Set(concepts.map(c => String(c.id)));
  const under = (tb) => live(state[tb]).filter(i => cIds.has(String(i.parent_id)));
  const products = under('products'), initiatives = under('initiatives'), projects = under('projects');
  const overrides = ['products', 'initiatives', 'projects']
    .flatMap(tb => live(state[tb]).filter(i => String(i.portfolio_override_id) === id).map(i => ({ ...i, _tb: tb })));
  const total = concepts.length + products.length + initiatives.length + projects.length + overrides.length;
  return { concepts, products, initiatives, projects, overrides, total, empty: total === 0 };
}

const plural = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : `${n} ${n <= 10 ? few : many}`;

/* سطر عربي واحد بما في المحفظة: «3 مفاهيم · منتجان · 5 مشاريع» */
export function contentsSummary(c) {
  const parts = [];
  if (c.concepts.length)    parts.push(plural(c.concepts.length, 'مفهوم واحد', 'مفهومان', 'مفاهيم', 'مفهوماً'));
  if (c.products.length)    parts.push(plural(c.products.length, 'منتج واحد', 'منتجان', 'منتجات', 'منتجاً'));
  if (c.initiatives.length) parts.push(plural(c.initiatives.length, 'مبادرة واحدة', 'مبادرتان', 'مبادرات', 'مبادرة'));
  if (c.projects.length)    parts.push(plural(c.projects.length, 'مشروع واحد', 'مشروعان', 'مشاريع', 'مشروعاً'));
  if (c.overrides.length)   parts.push(plural(c.overrides.length, 'عنصر مُسند إليها', 'عنصران مُسندان إليها', 'عناصر مُسندة إليها', 'عنصراً مُسنداً إليها'));
  return parts.join(' · ');
}

/* خطة الحذف: ما يُحدَّث قبل حذف المحفظة. target = معرّف محفظة أخرى أو null («غير مصنف»).
   councilId: المفهوم غير المصنف يُنسب لمجلسه بنفسه، فيُختم بمجلس المحفظة كي لا يغيب عنه. */
export function deletionPlan(state, pfId, target = null, { councilId = null } = {}) {
  if (target != null && String(target) === String(pfId)) throw new Error('لا تُنقل المحفظة إلى نفسها');
  const c = portfolioContents(state, pfId);
  return [
    ...c.concepts.map(x => ({ table: 'concepts', id: x.id,
      patch: target == null && councilId ? { portfolio_id: null, council_id: councilId } : { portfolio_id: target ?? null } })),
    ...c.overrides.map(x => ({ table: x._tb, id: x.id, patch: { portfolio_override_id: null } }))
  ];
}
