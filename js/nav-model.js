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
  const pfs = (store.scopeFor?.(councilId)?.portfolios || []).filter(p => p.is_active !== false && !p.deleted_at);   /* v6.64: المؤرشف خارج الإسقاط */
  return pfs.length === 1 ? ['portfolio', { pf: pfs[0].id }] : ['board', { f_c: councilId }];
}
/* v6.61: المساحة ثلاثة تبويبات (كل المحافظ · المحفظة · الخطة)؛ الهيكل والخريطة والبراندات والأرشيف
   وإدارة المحافظ صارت في «المزيد» فتُبرز هناك لا على زر المحفظة */
const HUB_ROUTES = new Set(['board', 'portfolio', 'roadmap', 'project', 'item', 'concept']);
const HUB_TABS = new Set(['board', 'portfolio', 'roadmap']);
export const isHubTab = (route) => HUB_TABS.has(String(route || '').split('?')[0]);
/* من لا يرى المحافظ (يرى الهيكل وحده) يبدأ بالهيكل، وإلا لأعاده الموجّه إلى صفحة أخرى */
/* v6.59: وجهة «المحفظة» ثابتة («كل المحافظ»)؛ كانت تعود إلى آخر تبويب فتتغيّر الوجهة بلا سبب ظاهر.
   المعامل الأول باقٍ للتوافق ولا يُستعمل */
export const hubHref = (_last = '', access = null) => (!access || access.canSee('portfolios') ? HUB.href : '#structure');

/* v6.61: كل ما خرج من تبويبات المساحة صار هنا. anyGate: يكفي أن يرى الحساب أحدها.
   owner: للمالك وحده (صحة البيانات) */
const STRUCT = ['tree', 'portfolios'];
export const MORE = [
  { key: 'structure',  icon: 'structure', label: 'الهيكل',    hint: 'المحافظ والأعمال، ووسوم الخط والبراند', flatHint: 'المحافظ والأعمال، ووسم الخط', anyGate: STRUCT },
  { key: 'map',        icon: 'map', label: 'الخريطة',        hint: 'أين يقع كل عنصر وفروعه', anyGate: STRUCT },
  { key: 'brands',     icon: 'brands', label: 'البراندات',  hint: 'المنتجات المختارة براندات، وخططها', flatHint: 'البراندات وخططها' },
  { key: 'risks',      icon: 'matrix', label: 'سجل المخاطر', hint: 'مخاطر كل المحافظ بالنطاق، وتصديرها (CSV)', gate: 'portfolios' },   /* v6.74 */
  { key: 'matrix',     icon: 'matrix', label: 'المصفوفة',   hint: 'المنتجات والبراندات في جدول واحد', flatHint: 'الخطوط والبراندات في جدول واحد' },
  /* v6.65: «إدارة المحافظ» و«الأرشيف» و«صحة البيانات» صارت تبويبات في مركز «الإدارة» */
  { key: 'admin',      icon: 'portfolios', label: 'الإدارة', hint: 'الهيكل والوسوم والأعمال والترتيب، والأرشيف والبيانات', anyGate: STRUCT, href: '#admin?tab=structure' },
  /* v6.85: مكتبة اللقطات (م1): صور مجمّدة للنطاق بالبصمة */
  { key: 'snapshots',  icon: 'archive', label: 'اللقطات', hint: 'صور مجمّدة للنطاق تعود إليها وتتحقّق منها بالبصمة', gate: 'portfolios' },
  /* v6.74: «مشاريعي» — أعمال الحساب بصفته مدير المشروع (PM) أو عضو فريقها */
  { key: 'mine',       icon: 'tasks', label: 'مشاريعي', hint: 'الأعمال التي تديرها أو تعمل فيها' },
  { key: 'tree',       icon: 'tree', label: 'الشجرة الكبرى', hint: 'كل المجالس في شجرة واحدة', tool: true, gate: 'tree', href: '#tree?mode=big' },
  { key: 'workbench',  icon: 'workbench', label: 'الورشة',     hint: 'التشكيلات: من يصنع ماذا، بالسحب',   tool: true, gate: 'workbench', writers: true }
];

/* المسار الحالي → مفتاح التنقل الذي يُبرز */
const ROUTE_KEY = {
  tree: 'tree', workbench: 'workbench', workshops: 'workbench', workshop: 'workbench', councils: 'councils', org: 'councils', orbit: 'orbit', meeting: 'orbit',
  tasks: 'tasks', matrix: 'matrix', today: 'today', mine: 'mine',
  /* v6.61 */
  structure: 'structure', map: 'map', brands: 'brands', risks: 'risks', snapshots: 'snapshots', snapshot: 'snapshots', compare: 'snapshots',
  /* v6.65: الروابط القديمة تُبرز «الإدارة» */
  admin: 'admin', archive: 'admin', portfolios: 'admin', 'data-health': 'admin'
};
export const navKeyOf = (route, hub = true) => {
  const v = String(route || '').split('?')[0];
  if (HUB_ROUTES.has(v)) return hub ? 'hub' : '';
  return ROUTE_KEY[v] || '';
};
const canSeeHub = (a) => !a || a.canSee('tree') || a.canSee('portfolios');

/**
 * access: { canSee(key)→bool, canWrite, canPropose, restricted, isOwner }
 *   restricted = المالك حصر صفحاته (allowed_views ليست null)
 * null = بلا مصادقة (الوضع المحلي): كل شيء ظاهر.
 */
/* v6.57: opts.flat = المحفظة المسطّحة (المفهوم ← وسم «الخط»، المنتج ← وسم «البراند») فتتبدّل التلميحات */
export function buildNav(access = null, { flat = false } = {}) {
  const a = access;
  const hub = canSeeHub(a);
  const more = MORE.filter(item => {
    if (!a) return true;
    if (item.owner && !a.isOwner) return false;      /* v6.61 */
    if (item.gate && !a.canSee(item.gate)) return false;
    if (item.anyGate && !item.anyGate.some(k => a.canSee(k))) return false;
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
  { keys: 'g l', label: 'الإدارة',      href: '#admin?tab=structure', hub: true },   /* v6.65: كانت «المحافظ» */
  { keys: 'g b', label: 'البراندات',    href: '#brands' },
  { keys: 'g r', label: 'الخطة الشاملة', href: '#roadmap',    hub: true },
  { keys: 'g x', label: 'المصفوفة',     href: '#matrix' },
  { keys: 'g a', label: 'الأرشيف والمحذوفات', href: '#admin?tab=archive', hub: true },
  /* v6.60: مبدّل الشارة والمثبّتات (أفعال لا روابط؛ يلتقطها app.js) */
  { keys: 'g p', label: 'مبدّل النطاق', action: 'switcher', gate: 'portfolios' },
  /* X1: «/» وCtrl/⌘K للوحة الأوامر لكل الأدوار (يلتقطها command-palette.js)؛ «c» إنشاء سريع للمحررين */
  { keys: '/',   label: 'لوحة الأوامر', action: 'palette' },
  { keys: 'Ctrl/⌘ K', label: 'لوحة الأوامر', action: 'palette' },
  { keys: 'c',   label: 'إنشاء…', action: 'create', write: true },
  { keys: 'Ctrl/⌘ 1..9', label: 'المحفظة المثبّتة', action: 'pinned', gate: 'portfolios' }
];
/* v6.60: هل الاختصار فعلٌ مسموح؟ ('switcher' | 'pinned' | 'palette' | 'create') */
export function shortcutAction(keys, access = null) {
  const s = SHORTCUTS.find(x => x.keys === keys && x.action);
  if (!s) return null;
  if (s.gate && access && !access.canSee(s.gate)) return null;
  if (s.write && access && !access.canWrite) return null;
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
  board: 'المحافظ والخطوط والصحة في نظرة'
};

export function growthPortfolio(portfolios = []) {
  return (portfolios || []).find(p => p && (p.key === 'growth' || p.id === 'pf_growth'))
    || (portfolios || []).find(p => /النمو/.test(p?.name_ar || '')) || null;
}

/* v6.61: ثلاثة تبويبات (المفهوم §6): «كل المحافظ» ← «المحفظة» (حين تكون في النطاق) ← «الخطة» بنطاقها.
   route: المسار الحالي؛ opts.pf: المحفظة في النطاق إن لم تكن في الرابط؛ opts.pfName اسمها للتلميح.
   البقية في «المزيد» (buildNav). */
export function hubTabs(route = '', canSee = null, { flat = false, pf = '', pfName = '' } = {}) {
  const H = flat ? FLAT_HINTS : null;
  const [view, qs = ''] = String(route || '').split('?');
  const q = new URLSearchParams(qs);
  const cur = ((view === 'portfolio' || view === 'roadmap') && q.get('pf')) || pf || '';
  const see = (k) => !canSee || canSee(k);
  const structureOk = see('tree') || see('portfolios');
  const enc = encodeURIComponent;
  const tabs = [
    see('portfolios') && { key: 'board', icon: 'board', label: 'كل المحافظ', hint: 'المحافظ والخطوط والصحة في نظرة', href: '#board' },
    see('portfolios') && cur && { key: 'portfolio', icon: 'portfolios', label: 'المحفظة', hint: pfName || 'بيت المحفظة: الخطوط والصحة والقرارات', href: `#portfolio?pf=${enc(cur)}` },
    structureOk && { key: 'roadmap', icon: 'roadmap', label: 'الخطة', hint: cur ? 'جانت المحفظة الحالية' : 'جانت المحفظة كلها', href: cur ? `#roadmap?pf=${enc(cur)}` : '#roadmap' }
  ].filter(Boolean);
  const active = { board: 'board', portfolio: 'portfolio', roadmap: 'roadmap' }[view] || '';
  return tabs.map(t => ({ ...t, ...(H && H[t.key] ? { hint: H[t.key] } : {}), active: t.key === active }));
}
