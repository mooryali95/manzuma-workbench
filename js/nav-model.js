/**
 * nav-model.js  (v6.23)
 * التنقل الرئيسي: أربع صفحات أساسية دائماً، وبقية الصفحات في «المزيد».
 * الشجرة والمحافظ والورشة أدوات عمل: تظهر لمن يكتب أو يقترح، وتُخفى عن المشاهد
 * إلا إن حُصرت صفحاته فيها صراحة. وحدة نقية بلا DOM (مختبرة).
 */

export const PRIMARY = [
  { key: 'today',    icon: '☀',  label: 'اليوم' },
  { key: 'orbit',    icon: '🪐', label: 'المدار' },
  { key: 'councils', icon: '🏛', label: 'المجالس' },
  { key: 'tasks',    icon: '✓',  label: 'مهامي' }
];

export const MORE = [
  { key: 'structure',  icon: '🧭', label: 'الهيكل',     hint: 'المفاهيم والمنتجات والمبادرات والمشاريع', gate: 'structure' },
  { key: 'roadmap',    icon: '🗓', label: 'الخطة الشاملة', hint: 'جانت المحفظة كلها: المفاهيم والمنتجات والأعمال', gate: 'structure' },
  { key: 'matrix',     icon: '▦',  label: 'المصفوفة',   hint: 'المنتجات والبراندات في جدول واحد' },
  { key: 'brands',     icon: '◆',  label: 'البراندات',  hint: 'هوية كل منتج' },
  { key: 'tree',       icon: '🌳', label: 'الشجرة',     hint: 'الهيكل الكامل للمجلس',   tool: true, gate: 'tree' },
  { key: 'portfolios', icon: '📊', label: 'المحافظ',    hint: 'المحافظ ومشاريعها',      tool: true, gate: 'portfolios' },
  { key: 'workbench',  icon: '🛠', label: 'الورشة',     hint: 'التشكيلات: من يصنع ماذا، بالسحب',   tool: true, gate: 'workbench', writers: true }
];

/* المسار الحالي → مفتاح التنقل الذي يُبرز */
const ROUTE_KEY = {
  tree: 'tree', portfolios: 'portfolios', portfolio: 'portfolios', project: 'structure', item: 'structure', concept: 'structure', structure: 'structure', roadmap: 'roadmap',
  workbench: 'workbench', councils: 'councils', orbit: 'orbit', meeting: 'orbit',
  tasks: 'tasks', brands: 'brands', matrix: 'matrix', today: 'today'
};
export const navKeyOf = (route) => ROUTE_KEY[String(route || '').split('?')[0]] || '';

/**
 * access: { canSee(key)→bool, canWrite, canPropose, restricted }
 *   restricted = المالك حصر صفحاته (allowed_views ليست null)
 * null = بلا مصادقة (الوضع المحلي): كل شيء ظاهر.
 */
export function buildNav(access = null) {
  const a = access;
  const more = MORE.filter(item => {
    if (!a) return true;
    if (item.gate === 'structure') { if (!a.canSee('tree') && !a.canSee('portfolios')) return false; }
    else if (item.gate && !a.canSee(item.gate)) return false;
    if (item.writers && !a.canWrite) return false;
    /* أدوات العمل للمشاهد: فقط إن منحه المالك إياها صراحة */
    if (item.tool && !a.canWrite && !a.canPropose && !a.restricted) return false;
    return true;
  });
  return { primary: PRIMARY.slice(), more };
}

/* هل الصفحة الحالية من «المزيد»؟ يعيد عنصرها ليعرض الزر اسمها */
export function activeMore(nav, route) {
  const k = navKeyOf(route);
  return nav.more.find(i => i.key === k) || null;
}
