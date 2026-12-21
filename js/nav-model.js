/**
 * nav-model.js  (v6.23)
 * التنقل الرئيسي: أربع صفحات أساسية دائماً، وبقية الصفحات في «المزيد».
 * الشجرة والمحافظ والورشة أدوات عمل: تظهر لمن يكتب أو يقترح، وتُخفى عن المشاهد
 * إلا إن حُصرت صفحاته فيها صراحة. وحدة نقية بلا DOM (مختبرة).
 */

/* v6.57: icon اسم أيقونة من js/icons.js لا رمز تعبيري */
/* V2 «التبويبات الستة الثابتة»: التنقل الرئيسي ستة تبويبات يتبع محتواها المستوى في الشريط
   (منظومة قيمة ← كيان ← براند): نظرة · المحافظ · المجالس · البراندات · الموارد · الخطة.
   «اليوم» و«الورش» و«الإدارة» أيقونات في آخر الترويسة خارج المستوى (UTIL).
   كل تبويب طبقة توجيه فوق صفحات قائمة: وجهته بحسب المستوى (VARIANT) وشريط فرعي لصفحاته (SECTION_TABS).
   المنظورات والشجرة الكبرى وأقسام الخريطة/المحافظ/المجالس القديمة اندمجت فيها؛ مساراتها باقية وتُبرز تبويبها. */
const STRUCT = ['tree', 'portfolios'];
export const TABS = [
  { key: 'overview',  icon: 'overview', label: 'نظرة', lead: true },
  { key: 'hub',       icon: 'hub', label: 'المحافظ', lead: true },
  { key: 'councils',  icon: 'councils', label: 'المجالس', lead: true },
  { key: 'brands',    icon: 'brands', label: 'البراندات' },
  { key: 'resources', icon: 'people', label: 'الموارد' },
  { key: 'plan',      icon: 'roadmap', label: 'الخطة', lead: true }
];
export const UTIL = [
  { key: 'today',     icon: 'today', label: 'اليوم', hint: 'ما يحتاجك اليوم ومهامك ومشاريعك', href: '#today' },
  { key: 'workbench', icon: 'workbench', label: 'الورش', hint: 'ورش العمل والتشكيلات', href: '#workshops', gate: 'workbench', writers: true, tool: true },
  { key: 'admin',     icon: 'settings', label: 'الإدارة', hint: 'صيانة الأعمال والأرشيف والبيانات', href: '#admin?tab=works', anyGate: STRUCT }   /* R5: الهيكل والوسوم صارا أداتي تشغيل */
];
/* توافق: القائمة كلها (التبويبات ثم الأيقونات) */
export const PRIMARY = [...TABS, ...UTIL];

/* v6.41: «المحفظة» زر رئيسي خامس يفتح مساحتها (الهيكل · المحافظ · النمو · البراندات · الخطة الشاملة)،
   فلم تعد صفحاتها مبعثرة في «المزيد». يظهر لمن يرى الهيكل أو المحافظ. */
export const HUB = { key: 'hub', icon: 'hub', label: 'المحافظ', href: '#board' };   /* v6.56: يبدأ بـ«كل المحافظ» */

/* v6.59: وجهة «دخول» مجلس: محفظته إن كانت واحدة، وإلا «كل المحافظ» مصفّاة به */
export function councilTarget(store, councilId, access = null) {
  /* من لا يرى المحافظ يدخل المجلس عبر الشجرة الكبرى مصفّاة به (صفحته المسموحة) */
  if (access && !access.canSee('portfolios')) return access.canSee('tree') ? ['map', { mt: 'tree', f_c: councilId }] : ['today', {}];
  const pfs = (store.scopeFor?.(councilId)?.portfolios || []).filter(p => p.is_active !== false && !p.deleted_at);   /* v6.64: المؤرشف خارج الإسقاط */
  return pfs.length === 1 ? ['portfolio', { pf: pfs[0].id }] : ['board', { f_c: councilId }];
}
/* v6.61: المساحة ثلاثة تبويبات (كل المحافظ · المحفظة · الخطة)؛ الهيكل والخريطة والبراندات والأرشيف
   وإدارة المحافظ صارت في «المزيد» فتُبرز هناك لا على زر المحفظة */
const HUB_TABS = new Set(['board', 'portfolio', 'roadmap']);
export const isHubTab = (route) => HUB_TABS.has(String(route || '').split('?')[0]);
/* من لا يرى المحافظ (يرى الهيكل وحده) يبدأ بالهيكل، وإلا لأعاده الموجّه إلى صفحة أخرى */
/* v6.59: وجهة «المحفظة» ثابتة («كل المحافظ»)؛ كانت تعود إلى آخر تبويب فتتغيّر الوجهة بلا سبب ظاهر.
   المعامل الأول باقٍ للتوافق ولا يُستعمل */
export const hubHref = (_last = '', access = null) => (!access || access.canSee('portfolios') ? HUB.href : '#structure');

/* S-1: «المزيد» أُلغي؛ صفحاته صارت تبويبات أقسامها (SECTION_TABS). يبقى المُصدَّر فارغاً للتوافق */
export const MORE = [];

/* الشريط الفرعي لكل تبويب (وللأيقونتين اليوم والورش). advanced: يُخفى في الوضع المبسّط إلا إن كنت فيه.
   gate/anyGate/tool/writers كما في القائمة؛ التبويب الذي حُجبت كل صفحاته يُخفى */
export const SECTION_TABS = {
  overview: [
    { key: 'overview', icon: 'overview', label: 'نظرة', hint: 'الكيانات وما يحتاج انتباهاً', href: '#home', anyGate: STRUCT, lead: true }
  ],
  hub: [
    { key: 'board',     icon: 'board', label: 'كل المحافظ', hint: 'المحافظ والخطوط والصحة في نظرة', href: '#board', gate: 'portfolios', lead: true },
    { key: 'pflens',    icon: 'matrix', label: 'عبر الكيانات', hint: 'الكيانات × تأسيس، نمو، رؤية', href: '#lenses?lv=pf', anyGate: STRUCT },
    { key: 'map',       icon: 'map', label: 'الخريطة', hint: 'أين يقع كل عنصر وفروعه، شجرةً أو شبكة', href: '#map', anyGate: STRUCT },
    /* R5 «مكتب التشغيل»: تحرير الهيكل والوسوم خرجا من «الإدارة» إلى هنا (تحت الخريطة) */
    { key: 'build',     icon: 'structure', label: 'تحرير الهيكل', hint: 'المجالس والمحافظ وترتيبها، والكيانات ومعالج الهيكل', href: '#build', anyGate: STRUCT },
    { key: 'tags',      icon: 'structure', label: 'الوسوم', hint: 'الوسوم (الخطوط) وترتيبها', href: '#tags', anyGate: STRUCT },
    { key: 'netmap',    icon: 'map', label: 'الشبكة', hint: 'الكيانات ومجالسها ومحافظها وأعمالها ومهامها في شبكة واحدة', href: '#map?mt=graph', anyGate: STRUCT },   /* N2 */
    { key: 'relations', icon: 'map', label: 'العلاقات', hint: 'الأعمال المشتركة بين الكيانات بخطوطها', href: '#relations', anyGate: STRUCT },
    { key: 'structure', icon: 'structure', label: 'الهيكل', hint: 'المحافظ والأعمال ووسومها', flatHint: 'المحافظ والأعمال، ووسم الخط', href: '#structure', anyGate: STRUCT },
    { key: 'risks',     icon: 'matrix', label: 'المخاطر', hint: 'سجل مخاطر المحافظ', href: '#risks', gate: 'portfolios' }
    /* S5: «الشجرة الكبرى» صارت مفتاح «شجرة / شبكة» داخل الخريطة (#map?mt=tree) */
  ],
  councils: [
    { key: 'councils', icon: 'councils', label: 'المجالس', hint: 'بطاقة لكل مجلس: المقاعد والمتطلبات والاجتماع القادم', href: '#councils', lead: true },
    { key: 'clens',    icon: 'matrix', label: 'بالنوع', hint: 'كل المجالس مجمّعة بنوعها عبر الكيانات', href: '#lenses?lv=council', anyGate: STRUCT },
    /* Q4: في «القيادة» بطاقة المجلس الموحدة وحدها؛ المقاعد والمتطلبات من روابط البطاقة وفي «التشغيل» */
    { key: 'seats',    icon: 'councils', label: 'المقاعد', hint: 'أين وصل كل مجلس في مقاعده', href: '#seats' },
    { key: 'reqs',     icon: 'councils', label: 'المتطلبات', hint: 'ما أنجز كل مجلس من متطلباته، بالكيان', href: '#reqs' },
    { key: 'orbit',    icon: 'orbit', label: 'المدار', hint: 'المجلس في مدار، ووضع الاجتماع', href: '#orbit' }
  ],
  brands: [
    { key: 'brands', icon: 'brands', label: 'البراندات', hint: 'البراندات وكياناتها ورحلاتها', href: '#brands' },
    { key: 'matrix', icon: 'matrix', label: 'المصفوفة', hint: 'المنتجات والبراندات في جدول', flatHint: 'الخطوط والبراندات في جدول', href: '#matrix', advanced: true }
  ],
  resources: [
    { key: 'resources', icon: 'people', label: 'الموارد', hint: 'الأفراد والجهات وأين يعمل كل منهم', href: '#resources' }
  ],
  /* Q3 «الخطة صفحة واحدة»: الصفحات السبع صارت صفحة واحدة بمبدّل عرض (السنة · اللوحة · الجانت)
     وشرائح داخلها؛ فلا شريط فرعي. «اللقطات» انتقلت إلى «الإدارة» (ومسارها #snapshots باقٍ) */
  plan: [
    { key: 'plan', icon: 'roadmap', label: 'الخطة', hint: 'هدف العام ومستهدفاته، والسنة واللوحة والجانت في صفحة واحدة', href: '#roadmap?pv=year', anyGate: STRUCT, lead: true }
  ],
  today: [
    { key: 'today', icon: 'today', label: 'اليوم', hint: 'ما يحتاجك اليوم', href: '#today' },
    { key: 'tasks', icon: 'tasks', label: 'مهامي', hint: 'مهامك بمواعيدها', href: '#tasks' },
    { key: 'mine',  icon: 'tasks', label: 'مشاريعي', hint: 'الأعمال التي تديرها أو تعمل فيها', href: '#mine' },
    /* L6: «يحتاج قرارك» كاملاً بأفعال جماعية؛ يتبع المستوى (ليس صفحة شخصية) */
    { key: 'queue', icon: 'tasks', label: 'الطابور', hint: 'كل ما يحتاج انتباهك، بتحديد متعدد', href: '#queue' }
  ],
  workbench: [
    { key: 'workshops', icon: 'workbench', label: 'ورش العمل', hint: 'المحاضر والبطاقات والاعتماد', href: '#workshops', gate: 'workbench', writers: true, tool: true },
    { key: 'workbench', icon: 'workbench', label: 'التشكيلات', hint: 'من يصنع ماذا، بالسحب', href: '#workbench', gate: 'workbench', writers: true, tool: true }
  ]
};
/* وجهة التبويب بحسب المستوى: في القمة الصفحة الأفقية، وداخل الكيان (أو البراند) صفحته */
const VARIANT = {
  overview:  { top: () => ({ href: '#home', anyGate: STRUCT }),   /* S5 */
               org: (o) => ({ href: `#org?o=${encodeURIComponent(o)}`, gate: 'portfolios' }) },
  /* L4: «المحافظ» تبدأ بـ«كل المحافظ» في المستويين (داخل الكيان مصفّاة به: #board?f_o=…) */
  hub:       { top: () => ({ href: '#board', gate: 'portfolios' }), org: (o) => ({ href: `#board?f_o=${encodeURIComponent(o)}`, gate: 'portfolios' }) },
  councils:  { top: () => ({ href: '#councils' }), org: () => ({ href: '#councils' }) },   /* Q4: البطاقة الموحدة في المستويين */
  brands:    { top: () => ({ href: '#brands' }), org: () => ({ href: '#brands' }) },
  resources: { top: () => ({ href: '#resources' }), org: () => ({ href: '#resources' }) },
  plan:      { top: () => ({ href: '#roadmap?pv=year', anyGate: STRUCT }), org: () => ({ href: '#roadmap?pv=year', anyGate: STRUCT }) }
};
/* المسار ← التبويب الفرعي؛ والفرعي ← التبويب */
const SUB_OF = { build: 'build', tags: 'tags', today: 'today', tasks: 'tasks', mine: 'mine', queue: 'queue', org: 'overview', home: 'overview',
  board: 'board', portfolio: 'portfolio', map: 'map', relations: 'relations', structure: 'structure', risks: 'risks', tree: 'map',
  councils: 'councils', seats: 'seats', reqs: 'reqs', orbit: 'orbit', meeting: 'orbit',
  brands: 'brands', matrix: 'matrix', resources: 'resources',
  workshops: 'workshops', workshop: 'workshops', workbench: 'workbench' };
const TAB_OF_SUB = { portfolio: 'hub' };
for (const [sec, list] of Object.entries(SECTION_TABS)) for (const t of list) TAB_OF_SUB[t.key] = sec;
/* صفحات العمل والمفهوم تحت «المحافظ» بلا شريط؛ والروابط القديمة للإدارة تُبرز أيقونتها */
const HUB_DETAIL = new Set(['item', 'project', 'concept']);
const ADMIN_ROUTES = new Set(['admin', 'archive', 'portfolios', 'data-health', 'snapshots', 'snapshot', 'compare']);   /* Q3: اللقطات في «الإدارة» */
/* المسار ← { tab, sub } (tab: أحد TABS أو today|workbench|admin، أو '') */
export function routeTab(route = '') {
  const [v, qs = ''] = String(route || '').split('?');
  const q = new URLSearchParams(qs);
  if (v === 'lenses') {
    const lv = q.get('lv');
    return lv === 'org' ? { tab: 'overview', sub: 'overview' } : lv === 'council' ? { tab: 'councils', sub: 'clens' } : { tab: 'hub', sub: 'pflens' };
  }
  if (v === 'roadmap' && q.get('view') === 'overview') return { tab: 'overview', sub: 'overview' };
  if (v === 'roadmap') return { tab: 'plan', sub: 'plan' };
  if (v === 'map' && q.get('mt') === 'graph') return { tab: 'hub', sub: 'netmap' };   /* N2: «الشبكة» */   /* Q3: صفحة واحدة (والملف التنفيذي منها) */
  if (HUB_DETAIL.has(v)) return { tab: 'hub', sub: '' };
  if (ADMIN_ROUTES.has(v)) return { tab: 'admin', sub: '' };
  const sub = SUB_OF[v];
  return sub ? { tab: TAB_OF_SUB[sub] || '', sub } : { tab: '', sub: '' };
}
export const navKeyOf = (route, hub = true) => {
  const { tab } = routeTab(route);
  return tab === 'hub' && !hub ? '' : tab;
};
const canSeeHub = (a) => !a || a.canSee('tree') || a.canSee('portfolios');
const allowed = (item, a) => {
  if (!a || !item) return !!item;
  if (item.owner && !a.isOwner) return false;
  if (item.gate && !a.canSee(item.gate)) return false;
  if (item.anyGate && !item.anyGate.some(k => a.canSee(k))) return false;
  if (item.writers && !a.canWrite) return false;
  /* أدوات العمل للمشاهد: فقط إن منحه المالك إياها صراحة */
  if (item.tool && !a.canWrite && !a.canPropose && !a.restricted) return false;
  return true;
};
/* التبويب ظاهر إن سُمحت إحدى صفحاته */
export const tabAllowed = (key, a = null) => (SECTION_TABS[key] || []).some(i => allowed(i, a));

/* يُلحق المستوى (f_o/f_b) بالرابط إن لم يكن فيه */
export function withLevel(href = '', level = null) {
  if (!level?.orgId && !level?.brandId) return href;
  const [path, qs = ''] = String(href).split('?');
  const q = new URLSearchParams(qs);
  /* R4: البراند في القمة يُكتب f_o=&f_b=B (الفارغ صريح) فيبقى عبر التبويبات */
  if (!q.has('f_o')) q.set('f_o', String(level.orgId || ''));
  if (level.brandId && !q.has('f_b')) q.set('f_b', String(level.brandId));
  const s = q.toString();
  return path + (s ? '?' + s : '');
}
/* وجهة التبويب بالمستوى: الصفحة المناسبة إن سُمحت، وإلا أول صفحة مسموحة فيه. الأيقونات خارج المستوى */
export function tabHref(key, level = null, access = null, route = '') {
  const u = UTIL.find(i => i.key === key);
  if (u) return u.href;
  /* R4: تبويبا القيادة الجديدان */
  if (key === 'entities') return withLevel('#entities', level);
  if (key === 'governance') {
    const g = govTabs(access, level)[0];
    return withWorkScope(g ? g.href : withLevel('#councils', level), route);
  }
  const V = VARIANT[key];
  const v = V ? (level?.orgId ? V.org(level.orgId, level.brandId) : V.top()) : null;
  const list = SECTION_TABS[key] || [];
  const first = list.find(i => allowed(i, access) && !i.advanced) || list.find(i => allowed(i, access));
  const href = v && allowed(v, access) ? v.href : first?.href || '#' + key;
  return withWorkScope(withLevel(href, level), route);
}
/* النطاق يرافق طرق عرض العمل فقط. اختيار مالك أو مستوى جديد يبدأ بنطاقه الصريح. */
function withWorkScope(href, route) {
  if (!route) return href;
  const [path, search] = href.split('?');
  if (!['#board', '#roadmap', '#map', '#structure', '#org', '#home'].includes(path)) return href;
  const [view, qs] = route.split('?');
  const from = new URLSearchParams(qs);
  const to = new URLSearchParams(search);
  if (view === 'portfolio' && from.get('pf')) {
    from.set('f_pf', from.get('pf'));
    from.delete('f_c');
  }
  for (const k of ['f_c', 'f_pf', 'f_e']) {
    const value = from.get(k);
    if (value && !to.has(k)) to.set(k, value);
  }
  if (view === 'roadmap' && path === '#roadmap' && /^\d{4}$/.test(from.get('year'))) to.set('year', from.get('year'));
  return to.size ? path + '?' + to : path;
}
/* هل المسار هو وجهة تبويبه بهذا المستوى؟ (تبديل المستوى عندها ينقل إلى وجهة المستوى الجديد) */
export function isTabLanding(route = '', level = null, access = null) {
  const { tab } = routeTab(route);
  if (!VARIANT[tab]) return false;
  const want = tabHref(tab, level, access).slice(1);
  const strip = (r) => { const [v, qs = ''] = String(r).split('?'); const q = new URLSearchParams(qs);
    for (const k of [...q.keys()]) if (/^f_/.test(k)) q.delete(k);
    return v + '?' + [...q.entries()].map(([k, x]) => k + '=' + x).sort().join('&'); };
  return strip(route) === strip(want);
}

/**
 * access: { canSee(key)→bool, canWrite, canPropose, restricted, isOwner }
 *   restricted = المالك حصر صفحاته (allowed_views ليست null)
 * null = بلا مصادقة (الوضع المحلي): كل شيء ظاهر.
 * يعيد { tabs (الستة المسموحة)، util (أيقونات خارج المستوى)، primary (الاثنان معاً للتوافق)، hub }
 */
export function buildNav(access = null) {
  const a = access;
  const strip = ({ anyGate, gate, writers, tool, ...i }) => i;
  const tabs = TABS.filter(t => tabAllowed(t.key, a)).map(strip);
  const util = UTIL.filter(i => allowed(i, a)).map(strip);
  return { tabs, util, primary: [...tabs, ...util], more: [], hub: tabs.some(t => t.key === 'hub') };
}

/* ─── Q2: الوضعان «القيادة» (lead، الافتراضي) و«التشغيل» (ops: كل شيء) ───
   العضوية تصريحية: lead: true على التبويب أو الصفحة. لا يُحذف شيء: كل رابط يعمل في الوضعين،
   والصلاحيات تُطبَّق فوق الوضع. التفضيل القديم «المتقدم» (wb_nav_advanced=1) يُرحَّل إلى «التشغيل». */
export const MODES = [
  { key: 'lead', label: 'القيادة', badge: 'القيادة: للحكم والقرار', hint: 'للحكم والقرار: ملخص تنفيذي وبطاقات للقراءة، والفعل اعتماد القرار وهدف السنة' },
  { key: 'ops',  label: 'التشغيل', badge: 'التشغيل: للعمل اليومي', hint: 'للعمل اليومي: كل الصفحات والأدوات والقوائم بالإضافة والتحرير' }
];
export const DEFAULT_MODE = 'lead';
/* R2: شارة الوضع بجوار المفتاح */
export const modeBadge = (mode = DEFAULT_MODE) => (MODES.find(m => m.key === mode) || MODES[0]).badge;
export const MODE_PREF = 'wb_nav_mode';
export const LEGACY_ADVANCED_PREF = 'wb_nav_advanced';
/* modePref: القيمة المحفوظة للوضع؛ advancedPref: تفضيل «المتقدم» القديم */
export function resolveMode(modePref = null, advancedPref = null) {
  if (MODES.some(m => m.key === modePref)) return modePref;
  return advancedPref === '1' ? 'ops' : DEFAULT_MODE;
}
/* ─── R4 «الكيانات والتفصيل»: تنقل «القيادة» أربعة تبويبات بالضبط ───
   الملخص (نظرة/بيت الكيان) · الكيانات (#entities: بطاقات في القمة، وشبكة المحافظ × المجالس داخل الكيان)
   · الحوكمة (المجالس والمحافظ تبويبين في صفحة واحدة: #councils و#board) · الخطة.
   «التشغيل» بتبويباته الستة كما هو (TABS). */
export const LEAD_TABS = [
  { key: 'overview',   icon: 'overview', label: 'الملخص', lead: true, anyGate: STRUCT },
  { key: 'entities',   icon: 'matrix', label: 'الكيانات', lead: true, anyGate: STRUCT, href: '#entities' },
  { key: 'governance', icon: 'councils', label: 'الحوكمة', lead: true, href: '#councils' },
  { key: 'plan',       icon: 'roadmap', label: 'الخطة', lead: true, anyGate: STRUCT }
];
/* تبويبا «الحوكمة» داخل الصفحة الواحدة (القيادة) */
export const GOV_TABS = [
  { key: 'councils', label: 'المجالس', href: '#councils' },
  { key: 'board', label: 'المحافظ', href: '#board', gate: 'portfolios' }
];
export const govTabs = (access = null, level = null) => GOV_TABS.filter(t => allowed(t, access)).map(({ gate, ...t }) => ({ ...t, href: withLevel(t.href, level) }));
/* مسارات تتبع «الحوكمة» و«الكيانات» في القيادة */
const GOV_ROUTES = new Set(['councils', 'board', 'portfolio']);
export function leadNavKeyOf(route = '') {
  const [v, qs = ''] = String(route || '').split('?');
  if (v === 'entities') return 'entities';
  if (v === 'lenses' && (new URLSearchParams(qs).get('lv') || 'pf') === 'pf') return 'entities';
  if (GOV_ROUTES.has(v)) return 'governance';
  const { tab } = routeTab(route);
  return tab === 'overview' || tab === 'plan' ? tab : '';
}
/* التنقل الظاهر بالوضع: في «القيادة» التبويبات الأربعة (LEAD_TABS) بالصلاحيات */
export function navForMode(mode = DEFAULT_MODE, access = null, route = '', level = null) {
  const nav = buildNav(access);
  if (mode !== 'lead') return nav;
  /* L4: أربعة تبويبات ثابتة؛ لا يُحقن تبويب مؤقت لصفحة تشغيل (شريط «صفحة تشغيل» بدلاً منه) */
  /* وتبويب القيادة لا يهبط أبداً على صفحة تشغيل */
  const strip = ({ anyGate, gate, writers, tool, ...i }) => i;
  const tabs = LEAD_TABS.filter(t => allowed(t, access) && !isOpsOnlyRoute(tabHref(t.key, level, access).slice(1))).map(strip);
  return { ...nav, tabs, primary: [...tabs, ...nav.util] };
}
/* L4: صفحة تشغيل؟ (في «القيادة» تُفتح برابط فيظهر فوقها شريط «صفحة تشغيل — العودة إلى نظرة»).
   صفحات القيادة: نظرة، كل المحافظ وبيت المحفظة، المجالس، الخطة؛ وصفحات التفاصيل (العمل والمفهوم) و«اليوم» ليست تشغيلاً */
const LEAD_DETAIL = new Set(['item', 'project', 'concept', 'portfolio']);
/* L5: قائمة رقم «نظرة» (#structure?fh=late|risk|need) امتداد لـ«نظرة» لا صفحة تشغيل؛ مرآة PULSE_KEYS في cockpit-model.js */
export const PULSE_ROUTE_KEYS = ['late', 'risk', 'need'];
export function isOpsOnlyRoute(route = '') {
  const [v, qs = ''] = String(route || '').split('?');
  if (!v || LEAD_DETAIL.has(v)) return false;
  if (v === 'structure' && PULSE_ROUTE_KEYS.includes(new URLSearchParams(qs).get('fh') || '')) return false;
  if (v === 'entities') return false;   /* R4: «الكيانات» صفحة قيادة */
  const { tab, sub } = routeTab(route);
  if (tab === 'admin' || tab === 'workbench') return true;
  if (!tab || tab === 'today') return false;
  if (!TABS.find(t => t.key === tab)?.lead) return true;
  return !!sub && !isLeadPage(sub);
}
/* L4: صفحة البداية بالوضع: «القيادة» ← نظرة للجميع؛ «التشغيل» ← السلوك القائم (fallback) */
export const startRouteFor = (mode = DEFAULT_MODE, fallback = 'today') => (mode === 'lead' ? 'home' : fallback);
/* L4: أدوات الترويسة (＋ إضافة، ⚙، الورش، الإدارة) في «التشغيل» وحده، والصلاحيات فوقها */
export const showsTools = (mode = DEFAULT_MODE) => mode !== 'lead';
/* الصفحات المخفية في «القيادة» داخل الأقسام (لاختبار العضوية والتلميح) */
export const isLeadPage = (key) => Object.values(SECTION_TABS).flat().some(t => t.key === key && t.lead);

/* الشريط الفرعي للتبويب الحالي. [] إن لم يكن للمسار تبويب بصفحات (صفحة عمل، الإدارة…) أو بقي تبويب واحد.
   opts: { access, flat, pf, pfName, advanced, level (يُلحق بالروابط داخل المستوى), mode ('lead'|'ops'؛ فارغ = السلوك القديم بـadvanced) } */
export function sectionTabs(route = '', { access = null, flat = false, pf = '', pfName = '', advanced = false, level = null, mode = '' } = {}) {
  /* Q2: «التشغيل» كل شيء؛ وفي «القيادة» قسم خارجها (البراندات…) بلغته برابط يُعرض كاملاً بمتقدّمه */
  /* L4: «القيادة» بلا أشرطة فرعية إطلاقاً */
  if (mode === 'lead') return [];
  /* R5: «اليوم» في «التشغيل» مكتب بأقسامه (dk) فلا شريط فرعي فوقه */
  if (mode === 'ops' && routeTab(route).tab === 'today') return [];
  if (mode === 'ops' || (mode === 'lead' && !TABS.find(t => t.key === routeTab(route).tab)?.lead)) advanced = true;
  const [view, qs = ''] = String(route || '').split('?');
  const { tab, sub } = routeTab(route);
  const list = SECTION_TABS[tab];
  if (!list || !sub) return [];
  let tabs = list.filter(t => allowed(t, access)).map(({ flatHint, ...t }) => ({
    ...t, ...(flat && flatHint ? { hint: flatHint } : {}), active: t.key === sub }));
  if (tab === 'hub') {
    const cur = (view === 'portfolio' && new URLSearchParams(qs).get('pf')) || pf || '';
    if (cur && (!access || access.canSee('portfolios'))) {
      const at = tabs.findIndex(t => t.key === 'board');
      tabs.splice(at + 1, 0, { key: 'portfolio', icon: 'portfolios', label: 'المحفظة', hint: pfName || 'بيت المحفظة: الخطوط والصحة والقرارات',
        href: `#portfolio?pf=${encodeURIComponent(cur)}`, active: sub === 'portfolio' });
    }
  }
  /* شريط بتبويب ظاهر واحد يبقى إن خلفه تبويب متقدم (زر «المتقدم» يكشفه)، كي لا تصير صفحة بلا مدخل */
  const total = tabs.length;
  tabs = tabs.filter(t => advanced || !t.advanced || t.active);
  /* Q2: «القيادة» تُبقي في أقسامها صفحات القائد وحدها (lead)، والنشطة تبقى ظاهرة كي لا يتيه.
     قسم خارج القيادة (البراندات، الموارد…) بلغته برابط: شريطه كاملاً */
  if (mode === 'lead' && TABS.find(t => t.key === tab)?.lead) {
    tabs = tabs.filter(t => t.lead || t.active || t.key === 'portfolio');
    if (tabs.length < 2) return [];
  }
  if (level && tab !== 'today' && tab !== 'workbench') tabs = tabs.map(t => ({ ...t, href: withLevel(t.href, level) }));
  return total < 2 ? [] : tabs.map(t => ({ ...t, href: withWorkScope(t.href, route) }));
}
/* هل في القسم الحالي تبويبات متقدمة مخفية؟ (لزر «إظهار المتقدم») */
export function hiddenAdvanced(route = '', opts = {}) {
  const all = sectionTabs(route, { ...opts, advanced: true });
  const shown = sectionTabs(route, { ...opts, advanced: false });
  return all.length - shown.length;
}

/* ─── L6: أدوات «التشغيل» مجمّعة بالفعل: متابعة · بناء · صيانة ───
   قائمة «الأدوات» في الترويسة (التشغيل وحده)؛ لا تحذف شيئاً: كل صفحة تبقى في شريط قسمها، وهذه فهرس بالفعل.
   level: المستوى يُلحق بروابط صفحات المستوى (لا بالصفحات الشخصية ولا بالإدارة). */
export const OPS_GROUPS = [
  { key: 'follow', label: 'متابعة', items: [
    { key: 'today', icon: '☀', label: 'اليوم', href: '#today', personal: true },
    { key: 'tasks', icon: '✅', label: 'مهامي', href: '#today?dk=tasks', personal: true },   /* R5: أقسام المكتب */
    { key: 'queue', icon: '⚖', label: 'الطابور', href: '#today?dk=queue' },
    { key: 'matrix', icon: '▦', label: 'المصفوفة', href: '#matrix' },
    { key: 'orbit', icon: '◎', label: 'المدار', href: '#orbit' },
    { key: 'risks', icon: '⚠', label: 'المخاطر', href: '#risks', gate: 'portfolios' }] },
  { key: 'build', label: 'بناء', items: [
    { key: 'structure', icon: '🧱', label: 'الهيكل', href: '#structure', anyGate: STRUCT },
    { key: 'build', icon: '🧭', label: 'تحرير الهيكل', href: '#build', anyGate: STRUCT, personal: true },   /* R5 */
    { key: 'tags', icon: '🏷', label: 'الوسوم', href: '#tags', anyGate: STRUCT, personal: true },        /* R5 */
    { key: 'map', icon: '🗺', label: 'الخريطة', href: '#map', anyGate: STRUCT },
    { key: 'relations', icon: '🔗', label: 'العلاقات', href: '#relations', anyGate: STRUCT },
    { key: 'gantt', icon: '📊', label: 'الجانت', href: '#roadmap?pv=gantt', anyGate: STRUCT },
    { key: 'workshops', icon: '🛠', label: 'الورش', href: '#workshops', gate: 'workbench', writers: true, tool: true, personal: true }] },
  { key: 'maint', label: 'صيانة', items: [
    { key: 'admin', icon: '⚙', label: 'الإدارة', href: '#admin?tab=works', anyGate: STRUCT, personal: true },
    { key: 'snapshots', icon: '📸', label: 'اللقطات', href: '#snapshots', gate: 'portfolios' },
    { key: 'plan2027', icon: '🗓', label: 'استيراد الخطة', href: '#admin?tab=plan2027', owner: true, personal: true },
    { key: 'mi', icon: '📥', label: 'الوارد من MI', href: '#workshops?sub=mi', owner: true, personal: true }] }
];
/* المجموعات المسموحة (الفارغة تُحذف)؛ active: مفتاح البند المطابق للمسار الحالي */
export function opsToolGroups(access = null, level = null, route = '') {
  const [v, qs = ''] = String(route || '').split('?');
  const q = new URLSearchParams(qs);
  const activeKey = v === 'roadmap' ? (q.get('pv') === 'gantt' ? 'gantt' : '') : v === 'admin' && q.get('tab') === 'plan2027' ? 'plan2027'
    : (v === 'workshops' || v === 'archive') && q.get('sub') === 'mi' ? 'mi' : v === 'admin' ? 'admin'
    : v === 'today' && ['tasks', 'queue'].includes(q.get('dk')) ? q.get('dk') : v;   /* R5: أقسام المكتب */
  return OPS_GROUPS.map(g => ({ key: g.key, label: g.label, items: g.items.filter(i => allowed(i, access))
    .map(({ gate, anyGate, writers, tool, owner, personal, ...i }) => ({ ...i, href: personal ? i.href : withLevel(i.href, level), active: i.key === activeKey })) }))
    .filter(g => g.items.length);
}
export const isOpsToolsMode = (mode = DEFAULT_MODE) => mode === 'ops';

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
  { keys: 'g l', label: 'الإدارة',      href: '#admin?tab=works', hub: true },   /* v6.65: كانت «المحافظ» */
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
  const selected = view === 'roadmap' ? q.get('f_pf') ?? q.get('pf') : view === 'portfolio' ? q.get('pf') : null;
  const cur = String(selected ?? pf ?? '');
  const see = (k) => !canSee || canSee(k);
  const structureOk = see('tree') || see('portfolios');
  const enc = encodeURIComponent;
  const tabs = [
    see('portfolios') && { key: 'board', icon: 'board', label: 'كل المحافظ', hint: 'المحافظ والخطوط والصحة في نظرة', href: '#board' },
    see('portfolios') && cur && !cur.includes(',') && { key: 'portfolio', icon: 'portfolios', label: 'المحفظة', hint: pfName || 'بيت المحفظة: الخطوط والصحة والقرارات', href: `#portfolio?pf=${enc(cur)}` },
    structureOk && { key: 'roadmap', icon: 'roadmap', label: 'الخطة', hint: cur ? 'جانت المحفظة الحالية' : 'جانت المحفظة كلها', href: cur ? `#roadmap?f_pf=${enc(cur)}` : '#roadmap' }
  ].filter(Boolean);
  const active = { board: 'board', portfolio: 'portfolio', roadmap: 'roadmap' }[view] || '';
  return tabs.map(t => ({ ...t, ...(H && H[t.key] ? { hint: H[t.key] } : {}), active: t.key === active }));
}
