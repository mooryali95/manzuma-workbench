/**
 * nav-model.js  (v6.23)
 * التنقل الرئيسي: أربع صفحات أساسية دائماً، وبقية الصفحات في «المزيد».
 * الشجرة والمحافظ والورشة أدوات عمل: تظهر لمن يكتب أو يقترح، وتُخفى عن المشاهد
 * إلا إن حُصرت صفحاته فيها صراحة. وحدة نقية بلا DOM (مختبرة).
 */

/* v6.57: icon اسم أيقونة من js/icons.js لا رمز تعبيري */
/* v6.41: الترتيب من الشخصي إلى المؤسسي: يومي ومهامي، ثم المحفظة، ثم المدار والمجالس */
export const PRIMARY = [
  { key: 'today',    icon: 'today', label: 'اليوم' },
  { key: 'tasks',    icon: 'tasks', label: 'مهامي' },
  { key: 'orbit',    icon: 'orbit', label: 'المدار' },
  { key: 'councils', icon: 'councils', label: 'المجالس' }
];

/* v6.41: «المحفظة» زر رئيسي خامس يفتح مساحتها (الهيكل · المحافظ · النمو · البراندات · الخطة الشاملة)،
   فلم تعد صفحاتها مبعثرة في «المزيد». يظهر لمن يرى الهيكل أو المحافظ. */
export const HUB = { key: 'hub', icon: 'hub', label: 'المحفظة', href: '#board' };   /* v6.56: يبدأ بـ«كل المحافظ» */

/* v6.59: وجهة «دخول» مجلس: محفظته إن كانت واحدة، وإلا «كل المحافظ» مصفّاة به */
export function councilTarget(store, councilId, access = null) {
  /* من لا يرى المحافظ يدخل المجلس عبر الشجرة الكبرى مصفّاة به (صفحته المسموحة) */
  if (access && !access.canSee('portfolios')) return access.canSee('tree') ? ['tree', { mode: 'big', f_c: councilId }] : ['today', {}];
  const pfs = (store.scopeFor?.(councilId)?.portfolios || []).filter(p => p.is_active !== false && !p.archived_at && !p.deleted_at);
  return pfs.length === 1 ? ['portfolio', { pf: pfs[0].id }] : ['board', { f_c: councilId }];
}
const HUB_ROUTES = new Set(['board', 'map', 'structure', 'portfolios', 'portfolio', 'roadmap', 'brands', 'archive', 'project', 'item', 'concept']);
/* تبويبات المساحة التي يعود إليها زر «المحفظة» (آخر ما زاره الحساب) */
const HUB_TABS = new Set(['board', 'map', 'structure', 'portfolios', 'portfolio', 'roadmap', 'brands', 'archive']);
export const isHubTab = (route) => HUB_TABS.has(String(route || '').split('?')[0]);
/* من لا يرى المحافظ (يرى الهيكل وحده) يبدأ بالهيكل، وإلا لأعاده الموجّه إلى صفحة أخرى */
/* v6.59: وجهة «المحفظة» ثابتة («كل المحافظ»)؛ كانت تعود إلى آخر تبويب فتتغيّر الوجهة بلا سبب ظاهر.
   المعامل الأول باقٍ للتوافق ولا يُستعمل */
export const hubHref = (_last = '', access = null) => (!access || access.canSee('portfolios') ? HUB.href : '#structure');

export const MORE = [
  { key: 'matrix',     icon: 'matrix', label: 'المصفوفة',   hint: 'المنتجات والبراندات في جدول واحد', flatHint: 'الخطوط والبراندات في جدول واحد' },
  { key: 'brands',     icon: 'brands', label: 'البراندات',  hint: 'المنتجات المختارة براندات، وخططها', flatHint: 'البراندات وخططها', hubless: true },
  { key: 'tree',       icon: 'tree', label: 'الشجرة الكبرى', hint: 'كل المجالس في شجرة واحدة', tool: true, gate: 'tree', href: '#tree?mode=big' },
  { key: 'workbench',  icon: 'workbench', label: 'الورشة',     hint: 'التشكيلات: من يصنع ماذا، بالسحب',   tool: true, gate: 'workbench', writers: true }
];

/* المسار الحالي → مفتاح التنقل الذي يُبرز */
const ROUTE_KEY = {
  tree: 'tree', workbench: 'workbench', councils: 'councils', orbit: 'orbit', meeting: 'orbit',
  tasks: 'tasks', matrix: 'matrix', today: 'today'
};
export const navKeyOf = (route, hub = true) => {
  const v = String(route || '').split('?')[0];
  if (HUB_ROUTES.has(v)) return hub ? 'hub' : (v === 'brands' ? 'brands' : '');
  return ROUTE_KEY[v] || '';
};
const canSeeHub = (a) => !a || a.canSee('tree') || a.canSee('portfolios');

/**
 * access: { canSee(key)→bool, canWrite, canPropose, restricted }
 *   restricted = المالك حصر صفحاته (allowed_views ليست null)
 * null = بلا مصادقة (الوضع المحلي): كل شيء ظاهر.
 */
/* v6.57: opts.flat = المحفظة المسطّحة (المفهوم ← وسم «الخط»، المنتج ← وسم «البراند») فتتبدّل التلميحات */
export function buildNav(access = null, { flat = false } = {}) {
  const a = access;
  const hub = canSeeHub(a);
  const more = MORE.filter(item => {
    if (item.hubless && hub) return false;          /* البراندات تبويب في مساحة المحفظة */
    if (!a) return true;
    if (item.gate && !a.canSee(item.gate)) return false;
    if (item.writers && !a.canWrite) return false;
    /* أدوات العمل للمشاهد: فقط إن منحه المالك إياها صراحة */
    if (item.tool && !a.canWrite && !a.canPropose && !a.restricted) return false;
    return true;
  }).map(({ flatHint, ...item }) => flat && flatHint ? { ...item, hint: flatHint } : item);
  const primary = PRIMARY.slice();
  if (hub) primary.splice(2, 0, HUB);
  return { primary, more, hub };
}

/* هل الصفحة الحالية من «المزيد»؟ يعيد عنصرها ليعرض الزر اسمها */
export function activeMore(nav, route) {
  const k = navKeyOf(route, nav.hub !== false);
  return nav.more.find(i => i.key === k) || null;
}

/* ─── v6.41: اختصارات لوحة المفاتيح: حرف g ثم حرف الصفحة (مثل Gmail وLinear) ─── */
export const SHORTCUTS = [
  { keys: 'g t', label: 'اليوم',        href: '#today' },
  { keys: 'g o', label: 'المدار',       href: '#orbit' },
  { keys: 'g c', label: 'المجالس',      href: '#councils' },
  { keys: 'g m', label: 'مهامي',        href: '#tasks' },
  { keys: 'g s', label: 'الهيكل',       href: '#structure',  hub: true },
  { keys: 'g w', label: 'الخريطة',      href: '#map',        hub: true },
  { keys: 'g h', label: 'كل المحافظ',   href: '#board',      gate: 'portfolios' },   /* v6.56 */
  { keys: 'g l', label: 'المحافظ',      href: '#portfolios', gate: 'portfolios' },   /* v6.60: كانت g p */
  { keys: 'g b', label: 'البراندات',    href: '#brands' },
  { keys: 'g r', label: 'الخطة الشاملة', href: '#roadmap',    hub: true },
  { keys: 'g x', label: 'المصفوفة',     href: '#matrix' },
  { keys: 'g a', label: 'الأرشيف والمحذوفات', href: '#archive', hub: true },
  /* v6.60: مبدّل الشارة والمثبّتات (أفعال لا روابط؛ يلتقطها app.js) */
  { keys: 'g p', label: 'مبدّل النطاق', action: 'switcher', gate: 'portfolios' },
  { keys: '/',   label: 'مبدّل النطاق', action: 'switcher', gate: 'portfolios' },
  { keys: 'Ctrl/⌘ 1..9', label: 'المحفظة المثبّتة', action: 'pinned', gate: 'portfolios' }
];
/* v6.60: هل الاختصار فعلٌ مسموح؟ ('switcher' | 'pinned') */
export function shortcutAction(keys, access = null) {
  const s = SHORTCUTS.find(x => x.keys === keys && x.action);
  if (!s) return null;
  if (s.gate && access && !access.canSee(s.gate)) return null;
  return s.action;
}
/* الحرف الثاني بعد g ← الوجهة المسموحة (أو null) */
export function shortcutTarget(key, access = null) {
  const s = SHORTCUTS.find(x => x.keys === 'g ' + String(key || '').toLowerCase());
  if (!s || !s.href) return null;   /* v6.60: الأفعال بلا وجهة */
  if (s.hub && !canSeeHub(access)) return null;
  if (s.gate && access && !access.canSee(s.gate)) return null;
  return s.href;
}

/* ─── v6.40: مساحة المحفظة — تبويبات تجمع الهيكل والمحافظ ومحفظة النمو والخطة الشاملة ───
   route: المسار الحالي (structure|portfolios|portfolio?pf=…|roadmap…) ← التبويبات مع النشط منها.
   canSee كما في buildNav؛ محفظة النمو تُعرف بمفتاحها growth (أو اسمها). */
/* v6.57: تلميحات التبويبات في الوضع المسطّح */
const FLAT_HINTS = {
  board: 'المحافظ والخطوط والصحة في نظرة',
  portfolios: 'كل المحافظ وخطوطها',
  growth: 'الخطوط في طور التوسع',
  structure: 'المحافظ والخطوط والأعمال',
  brands: 'البراندات وخططها'
};

export function growthPortfolio(portfolios = []) {
  return (portfolios || []).find(p => p && (p.key === 'growth' || p.id === 'pf_growth'))
    || (portfolios || []).find(p => /النمو/.test(p?.name_ar || '')) || null;
}

/* v6.57: الوسيط الرابع { flat } يبدّل التلميحات إلى مصطلحات المحفظة المسطّحة (الخطوط والبراندات) */
export function hubTabs(portfolios = [], route = '', canSee = null, { flat = false } = {}) {
  const H = flat ? FLAT_HINTS : null;
  const [view, qs = ''] = String(route || '').split('?');
  const pf = new URLSearchParams(qs).get('pf') || '';
  const growth = growthPortfolio(portfolios);
  const see = (k) => !canSee || canSee(k);
  const structureOk = see('tree') || see('portfolios');
  /* v6.41: من الأعم إلى الأخص: المحافظ ← محفظة النمو ← الهيكل ← البراندات ← الخطة الشاملة، والأرشيف آخراً */
  const tabs = [
    /* v6.56: «كل المحافظ» أول التبويبات: مصفوفة المحافظ × الخطوط أو البراندات */
    see('portfolios') && { key: 'board', icon: 'board', label: 'كل المحافظ', hint: 'المحافظ والخطوط والصحة في نظرة', href: '#board' },
    see('portfolios') && { key: 'portfolios', icon: 'portfolios', label: 'المحافظ', hint: 'كل المحافظ ومفاهيمها', href: '#portfolios' },
    see('portfolios') && growth && { key: 'growth', icon: 'growth', label: growth.name_ar || 'محفظة النمو', hint: 'المفاهيم في طور التوسع', href: `#portfolio?pf=${encodeURIComponent(growth.id)}` },
    structureOk && { key: 'structure', icon: 'structure', label: 'الهيكل', hint: 'المفاهيم والمنتجات والأعمال', href: '#structure' },
    /* v6.51: أين يقع أي عنصر وما يتفرع منه */
    structureOk && { key: 'map', icon: 'map', label: 'الخريطة', hint: 'أين يقع كل عنصر وفروعه', href: '#map' },
    structureOk && { key: 'brands', icon: 'brands',label: 'البراندات', hint: 'منتجات اخترتها براندات', href: '#brands' },
    structureOk && { key: 'roadmap', icon: 'roadmap', label: 'الخطة الشاملة', hint: 'جانت المحفظة كلها', href: '#roadmap' },
    structureOk && { key: 'archive', icon: 'archive', label: 'الأرشيف', hint: 'المؤرشف والمحذوفات', href: '#archive', minor: true }
  ].filter(Boolean);
  const active = view === 'portfolio' ? (growth && String(pf) === String(growth.id) ? 'growth' : 'portfolios')
    : ({ board: 'board', map: 'map', structure: 'structure', portfolios: 'portfolios', roadmap: 'roadmap', brands: 'brands', archive: 'archive' }[view] || '');
  return tabs.map(t => ({ ...t, ...(H && H[t.key] ? { hint: H[t.key] } : {}), active: t.key === active }));
}
