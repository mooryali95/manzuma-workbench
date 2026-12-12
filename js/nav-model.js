/**
 * nav-model.js  (v6.23)
 * التنقل الرئيسي: أربع صفحات أساسية دائماً، وبقية الصفحات في «المزيد».
 * الشجرة والمحافظ والورشة أدوات عمل: تظهر لمن يكتب أو يقترح، وتُخفى عن المشاهد
 * إلا إن حُصرت صفحاته فيها صراحة. وحدة نقية بلا DOM (مختبرة).
 */

/* v6.57: icon اسم أيقونة من js/icons.js لا رمز تعبيري */
/* S-1 (التبسيط): القائمة ستة أقسام فقط، وكل صفحة تنتمي إلى قسم وتظهر تبويباً أعلاه (SECTION_TABS)؛
   لا «مزيد». الترتيب: اليوم · الخريطة · المحافظ (HUB، يُدرج بعد الخريطة) · المجالس · الورش · الإدارة.
   المفاتيح القديمة (today/map/hub/councils/workbench/admin) باقية فالأدلة الفارغة والاختبارات تتبعها */
const STRUCT = ['tree', 'portfolios'];
export const PRIMARY = [
  { key: 'today',     icon: 'today', label: 'اليوم' },
  { key: 'map',       icon: 'map', label: 'الخريطة', anyGate: STRUCT },
  { key: 'councils',  icon: 'councils', label: 'المجالس' },
  { key: 'workbench', icon: 'workbench', label: 'الورش', href: '#workshops', gate: 'workbench', writers: true, tool: true },
  { key: 'admin',     icon: 'portfolios', label: 'الإدارة', href: '#admin?tab=structure', anyGate: STRUCT }
];

/* v6.41: «المحفظة» زر رئيسي خامس يفتح مساحتها (الهيكل · المحافظ · النمو · البراندات · الخطة الشاملة)،
   فلم تعد صفحاتها مبعثرة في «المزيد». يظهر لمن يرى الهيكل أو المحافظ. */
export const HUB = { key: 'hub', icon: 'hub', label: 'المحافظ', href: '#board' };   /* v6.56: يبدأ بـ«كل المحافظ» */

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

/* S-1: «المزيد» أُلغي؛ صفحاته صارت تبويبات أقسامها (SECTION_TABS). يبقى المُصدَّر فارغاً للتوافق */
export const MORE = [];

/* تبويبات كل قسم. route: المسار الذي يُبرز التبويب؛ advanced: يُخفى في الوضع المبسّط إلا إن كنت فيه.
   gate/anyGate/tool/writers كما في القائمة. قسم «المحافظ» يبدأ بتبويبات hubTabs (كل المحافظ · المحفظة · الخطة) */
export const SECTION_TABS = {
  today: [
    { key: 'today', icon: 'today', label: 'اليوم', hint: 'ما يحتاجك اليوم', href: '#today' },
    { key: 'tasks', icon: 'tasks', label: 'مهامي', hint: 'مهامك بمواعيدها', href: '#tasks' },
    { key: 'mine',  icon: 'tasks', label: 'مشاريعي', hint: 'الأعمال التي تديرها أو تعمل فيها', href: '#mine' }
  ],
  map: [
    { key: 'map',       icon: 'map', label: 'الخريطة', hint: 'أين يقع كل عنصر وفروعه', href: '#map', anyGate: STRUCT },
    { key: 'lenses',    icon: 'map', label: 'المنظورات', hint: 'المحافظ والمجالس والكيانات في مصفوفة واحدة', href: '#lenses', anyGate: STRUCT },
    { key: 'relations', icon: 'map', label: 'العلاقات', hint: 'الأعمال المشتركة بين الكيانات بخطوطها', href: '#relations', anyGate: STRUCT },
    { key: 'structure', icon: 'structure', label: 'الهيكل', hint: 'المحافظ والأعمال ووسومها', flatHint: 'المحافظ والأعمال، ووسم الخط', href: '#structure', anyGate: STRUCT },
    { key: 'tree',      icon: 'tree', label: 'الشجرة الكبرى', hint: 'كل المجالس في شجرة واحدة', href: '#tree?mode=big', gate: 'tree', tool: true, advanced: true }
  ],
  hub: [
    { key: 'brands',    icon: 'brands', label: 'البراندات', hint: 'البراندات وخططها', href: '#brands' },
    { key: 'risks',     icon: 'matrix', label: 'المخاطر', hint: 'سجل مخاطر المحافظ', href: '#risks', gate: 'portfolios' },
    { key: 'matrix',    icon: 'matrix', label: 'المصفوفة', hint: 'المنتجات والبراندات في جدول', flatHint: 'الخطوط والبراندات في جدول', href: '#matrix', advanced: true },
    { key: 'snapshots', icon: 'archive', label: 'اللقطات', hint: 'صور مجمّدة للنطاق', href: '#snapshots', gate: 'portfolios', advanced: true }
  ],
  councils: [
    { key: 'councils', icon: 'councils', label: 'المجالس', hint: 'كل المجالس وكياناتها', href: '#councils' },
    { key: 'seats',    icon: 'councils', label: 'المقاعد', hint: 'أين وصل كل مجلس في مقاعده', href: '#seats' },
    { key: 'reqs',     icon: 'councils', label: 'المتطلبات', hint: 'ما أنجز كل مجلس من متطلباته، بالكيان', href: '#reqs' },
    { key: 'resources', icon: 'councils', label: 'الموارد', hint: 'الأفراد والجهات وأين يعمل كل منهم', href: '#resources' },
    { key: 'orbit',    icon: 'orbit', label: 'المدار', hint: 'المجلس في مدار، ووضع الاجتماع', href: '#orbit' }
  ],
  workbench: [
    { key: 'workshops', icon: 'workbench', label: 'ورش العمل', hint: 'المحاضر والبطاقات والاعتماد', href: '#workshops', gate: 'workbench', writers: true, tool: true },
    { key: 'workbench', icon: 'workbench', label: 'التشكيلات', hint: 'من يصنع ماذا، بالسحب', href: '#workbench', gate: 'workbench', writers: true, tool: true }
  ]
};
/* المسار ← تبويبه داخل القسم */
const TAB_OF = { today: 'today', tasks: 'tasks', mine: 'mine', map: 'map', lenses: 'lenses', relations: 'relations', structure: 'structure', tree: 'tree',
  brands: 'brands', risks: 'risks', matrix: 'matrix', snapshots: 'snapshots', snapshot: 'snapshots', compare: 'snapshots',
  councils: 'councils', org: 'councils', seats: 'seats', reqs: 'reqs', resources: 'resources', orbit: 'orbit', meeting: 'orbit', workshops: 'workshops', workshop: 'workshops', workbench: 'workbench' };

/* المسار الحالي → القسم الذي يُبرز */
const ROUTE_KEY = {
  today: 'today', tasks: 'today', mine: 'today',
  map: 'map', lenses: 'map', relations: 'map', structure: 'map', tree: 'map',
  brands: 'hub', risks: 'hub', matrix: 'hub', snapshots: 'hub', snapshot: 'hub', compare: 'hub',
  councils: 'councils', org: 'councils', seats: 'councils', reqs: 'councils', resources: 'councils', orbit: 'councils', meeting: 'councils',
  workbench: 'workbench', workshops: 'workbench', workshop: 'workbench',
  /* v6.65: الروابط القديمة تُبرز «الإدارة» */
  admin: 'admin', archive: 'admin', portfolios: 'admin', 'data-health': 'admin'
};
export const navKeyOf = (route, hub = true) => {
  const v = String(route || '').split('?')[0];
  if (HUB_ROUTES.has(v) || ROUTE_KEY[v] === 'hub') return hub ? 'hub' : '';
  return ROUTE_KEY[v] || '';
};
const canSeeHub = (a) => !a || a.canSee('tree') || a.canSee('portfolios');
const allowed = (item, a) => {
  if (!a) return true;
  if (item.owner && !a.isOwner) return false;
  if (item.gate && !a.canSee(item.gate)) return false;
  if (item.anyGate && !item.anyGate.some(k => a.canSee(k))) return false;
  if (item.writers && !a.canWrite) return false;
  /* أدوات العمل للمشاهد: فقط إن منحه المالك إياها صراحة */
  if (item.tool && !a.canWrite && !a.canPropose && !a.restricted) return false;
  return true;
};

/**
 * access: { canSee(key)→bool, canWrite, canPropose, restricted, isOwner }
 *   restricted = المالك حصر صفحاته (allowed_views ليست null)
 * null = بلا مصادقة (الوضع المحلي): كل شيء ظاهر.
 */
export function buildNav(access = null) {
  const a = access;
  const hub = canSeeHub(a);
  const primary = PRIMARY.filter(i => allowed(i, a)).map(({ anyGate, gate, writers, tool, ...i }) => i);
  /* بلا المحافظ: يبقى القسم إن سُمح بإحدى صفحاته (البراندات، المصفوفة…)، ويفتح أولها */
  const own = hub ? null : SECTION_TABS.hub.find(t => allowed(t, a) && !t.advanced);
  const entry = hub ? HUB : own ? { ...HUB, href: own.href } : null;
  const at = primary.findIndex(i => i.key === 'map');
  if (entry) primary.splice(at < 0 ? 1 : at + 1, 0, entry);
  return { primary, more: [], hub: !!entry };
}

/* S-1: تبويبات القسم الحالي. يعيد [] إن لم يكن المسار تبويباً في قسم (صفحة عمل، الإدارة…) أو بقي تبويب واحد.
   opts: { canSee, access (لبوابات tool/writers)، flat, pf, pfName, advanced } */
export function sectionTabs(route = '', { access = null, flat = false, pf = '', pfName = '', advanced = false } = {}) {
  const view = String(route || '').split('?')[0];
  const sec = navKeyOf(route, true);
  let tabs = [];
  if (sec === 'hub') {
    tabs = hubTabs(route, access ? (k) => access.canSee(k) : null, { flat, pf, pfName });
    if (!tabs.some(t => t.active) && !TAB_OF[view]) return [];   /* صفحة عمل أو مفهوم: بلا شريط */
  } else if (!SECTION_TABS[sec] || !TAB_OF[view]) return [];
  const own = (SECTION_TABS[sec] || []).filter(t => allowed(t, access)).map(({ flatHint, ...t }) => ({
    ...t, ...(flat && flatHint ? { hint: flatHint } : {}), active: TAB_OF[view] === t.key }));
  tabs = [...tabs, ...own].filter(t => advanced || !t.advanced || t.active);
  return tabs.length < 2 ? [] : tabs;
}
/* هل في القسم الحالي تبويبات متقدمة مخفية؟ (لزر «إظهار المتقدم») */
export function hiddenAdvanced(route = '', opts = {}) {
  const all = sectionTabs(route, { ...opts, advanced: true });
  const shown = sectionTabs(route, { ...opts, advanced: false });
  return all.length - shown.length;
}

/* توافق: لا «مزيد» بعد S-1 */
export function activeMore() { return null; }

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
