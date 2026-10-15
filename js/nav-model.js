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
  { key: 'tasks',    icon: '✓',  label: 'مهامي' },
  /* v6.41: مساحة المحفظة في التنقل الرئيسي (الهيكل · المحافظ · محفظة النمو · الخطة الشاملة).
     الرابط يفتح آخر تبويب زاره الحساب فيها، والخطة الشاملة أولاً */
  { key: 'hub',      icon: '🗂', label: 'المحفظة', href: '#roadmap', gate: 'structure' }
];

export const MORE = [
  { key: 'matrix',     icon: '▦',  label: 'المصفوفة',   hint: 'المنتجات والبراندات في جدول واحد' },
  { key: 'brands',     icon: '◆',  label: 'البراندات',  hint: 'هوية كل منتج' },
  { key: 'tree',       icon: '🌳', label: 'الشجرة',     hint: 'الهيكل الكامل للمجلس',   tool: true, gate: 'tree' },
  { key: 'workbench',  icon: '🛠', label: 'الورشة',     hint: 'التشكيلات: من يصنع ماذا، بالسحب',   tool: true, gate: 'workbench', writers: true }
];

/* المسار الحالي → مفتاح التنقل الذي يُبرز */
const ROUTE_KEY = {
  tree: 'tree', portfolios: 'hub', portfolio: 'hub', project: 'hub', item: 'hub', concept: 'hub', structure: 'hub', roadmap: 'hub',
  workbench: 'workbench', councils: 'councils', orbit: 'orbit', meeting: 'orbit',
  tasks: 'tasks', brands: 'brands', matrix: 'matrix', today: 'today'
};
export const navKeyOf = (route) => ROUTE_KEY[String(route || '').split('?')[0]] || '';

/**
 * access: { canSee(key)→bool, canWrite, canPropose, restricted }
 *   restricted = المالك حصر صفحاته (allowed_views ليست null)
 * null = بلا مصادقة (الوضع المحلي): كل شيء ظاهر.
 */
const structureOk = (a) => !a || a.canSee('tree') || a.canSee('portfolios');

export function buildNav(access = null) {
  const a = access;
  const primary = PRIMARY.filter(i => i.gate !== 'structure' || structureOk(a));
  const more = MORE.filter(item => {
    if (!a) return true;
    if (item.gate && !a.canSee(item.gate)) return false;
    if (item.writers && !a.canWrite) return false;
    /* أدوات العمل للمشاهد: فقط إن منحه المالك إياها صراحة */
    if (item.tool && !a.canWrite && !a.canPropose && !a.restricted) return false;
    return true;
  });
  return { primary, more };
}

/* هل الصفحة الحالية من «المزيد»؟ يعيد عنصرها ليعرض الزر اسمها */
export function activeMore(nav, route) {
  const k = navKeyOf(route);
  return nav.more.find(i => i.key === k) || null;
}

/* ─── v6.40: مساحة المحفظة — تبويبات تجمع الهيكل والمحافظ ومحفظة النمو والخطة الشاملة ───
   route: المسار الحالي (structure|portfolios|portfolio?pf=…|roadmap…) ← التبويبات مع النشط منها.
   canSee كما في buildNav؛ محفظة النمو تُعرف بمفتاحها growth (أو اسمها). */
export function growthPortfolio(portfolios = []) {
  return (portfolios || []).find(p => p && (p.key === 'growth' || p.id === 'pf_growth'))
    || (portfolios || []).find(p => /النمو/.test(p?.name_ar || '')) || null;
}

export function hubTabs(portfolios = [], route = '', canSee = null) {
  const [view, qs = ''] = String(route || '').split('?');
  const pf = new URLSearchParams(qs).get('pf') || '';
  const growth = growthPortfolio(portfolios);
  const see = (k) => !canSee || canSee(k);
  const structureOk = see('tree') || see('portfolios');
  const tabs = [
    structureOk && { key: 'structure', icon: '🧭', label: 'الهيكل', hint: 'المفاهيم والمنتجات والأعمال', href: '#structure' },
    see('portfolios') && { key: 'portfolios', icon: '🗂', label: 'المحافظ', hint: 'كل المحافظ ومفاهيمها', href: '#portfolios' },
    see('portfolios') && growth && { key: 'growth', icon: '🌱', label: growth.name_ar || 'محفظة النمو', hint: 'المفاهيم في طور التوسع', href: `#portfolio?pf=${encodeURIComponent(growth.id)}` },
    structureOk && { key: 'roadmap', icon: '🗓', label: 'الخطة الشاملة', hint: 'جانت المحفظة كلها', href: '#roadmap' }
  ].filter(Boolean);
  const active = view === 'portfolio' ? (growth && String(pf) === String(growth.id) ? 'growth' : 'portfolios')
    : ({ structure: 'structure', portfolios: 'portfolios', roadmap: 'roadmap' }[view] || '');
  return tabs.map(t => ({ ...t, active: t.key === active }));
}

/* v6.41: آخر تبويب زاره الحساب في مساحة المحفظة — رابط «المحفظة» يعود إليه */
export function hubHref(lastRoute = '') {
  const v = String(lastRoute || '').split('?')[0];
  return ['structure', 'portfolios', 'portfolio', 'roadmap'].includes(v) ? '#' + lastRoute : '#roadmap';
}
