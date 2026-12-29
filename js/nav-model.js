/**
 * nav-model.js  (T4 ب «الكيان في الأعلى»)
 * خمسة تبويبات ثابتة في الوضعين: اليوم · الملخص · الكيانات · الموارد · الخطة. «الورش» و«الإدارة» أيقونات خارج المستوى (UTIL).
 * «الكيانات» (#councils) كل الكيانات دائماً، بأربعة أزرار: الكيانات · كل المجالس · كل المحافظ · كل البراندات (gv).
 * الصلاحية على بند التبويب نفسه (gate/anyGate). بقية الصفحات (الهيكل، الخريطة، المدار…) في قائمة ⚙ الأدوات.
 * وحدة نقية بلا DOM (مختبرة).
 */
import { PULSE, PULSE_LIST_KEYS } from './cockpit-model.js';

const STRUCT = ['tree', 'portfolios'];
export const TABS = [
  { key: 'today',     icon: 'today', label: 'اليوم', hint: 'ما يحتاجك اليوم ومهامك ومشاريعك' },
  { key: 'overview',  icon: 'overview', label: 'الملخص', anyGate: STRUCT },
  { key: 'councils',  icon: 'org', label: 'الكيانات' },   /* المفتاح باقٍ: data-nav والتفضيلات المحفوظة */
  { key: 'resources', icon: 'people', label: 'الموارد' },
  { key: 'plan',      icon: 'roadmap', label: 'الخطة', anyGate: STRUCT }
];
export const TAB_KEYS = TABS.map(t => t.key);
export const UTIL = [
  { key: 'workbench', icon: 'workbench', label: 'الورش', hint: 'ورش العمل والتشكيلات', href: '#workshops', gate: 'workbench', writers: true, tool: true },
  { key: 'admin',     icon: 'settings', label: 'الإدارة', hint: 'صيانة الأعمال والأرشيف والبيانات', href: '#admin?tab=works', anyGate: STRUCT }   /* R5: الهيكل والوسوم صارا أداتي تشغيل */
];
/* القائمة كلها (التبويبات ثم الأيقونات) */
export const PRIMARY = [...TABS, ...UTIL];

/* T4: وجهة «افتح المجلس» صفحته لكل من يراه (بلا «المحافظ» تعرض مقاعده ومتطلباته ومهامه وحدها) */
export function councilTarget(_store, councilId) {
  return ['council', { id: String(councilId) }];
}

/* الشريط الفرعي: أزرار «الكيانات» الخمسة، وأقسام «اليوم» و«الورش».
   gate/anyGate/tool/writers كما في القائمة؛ feature: ميزة قد تكون معطّلة في المساحة (orgs · brands) */
export const SECTION_TABS = {
  councils: [
    { key: 'entities', icon: 'org', label: 'الكيانات', hint: 'كل كيان بمجالسه ومحافظه', href: '#councils?f_o=', feature: 'orgs' },
    { key: 'councils', icon: 'councils', label: 'كل المجالس', short: 'المجالس', hint: 'مجالس كل الكيانات بنوعها', href: '#councils?gv=councils&f_o=' },
    { key: 'pf',       icon: 'board', label: 'كل المحافظ', short: 'المحافظ', hint: 'محافظ كل الكيانات بنوعها', href: '#councils?gv=pf&f_o=', gate: 'portfolios' },
    { key: 'brands',   icon: 'brands', label: 'كل البراندات', short: 'البراندات', hint: 'البراندات بكياناتها', href: '#councils?gv=brands&f_o=', feature: 'brands' },
    { key: 'tree',     icon: 'tree', label: 'الشجرة', hint: 'كل كيان بكل ما تحته', href: '#councils?gv=tree&f_o=', gate: 'tree' }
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
/* زر «الكيانات» ← تبويب صفحة الكيان الداخلي (tab)؛ والزر الأول ← «نظرة» (بلا tab) */
export const ORG_TAB_OF_GV = { councils: 'councils', pf: 'portfolios', brands: 'brands', tree: 'tree' };
export const GV_OF_ORG_TAB = Object.fromEntries(Object.entries(ORG_TAB_OF_GV).map(([gv, tab]) => [tab, gv]));

/* المسار ← التبويب الذي يُبرز */
const VIEWS_OF = {
  today: ['today', 'tasks', 'mine', 'queue'],
  overview: ['home'],
  councils: ['councils', 'council', 'org', 'entities', 'seats', 'reqs', 'orbit', 'meeting', 'board', 'portfolio', 'risks', 'map', 'relations', 'tree',
    'structure', 'build', 'tags', 'item', 'project', 'concept', 'brands', 'matrix', 'lenses'],
  resources: ['resources'],
  plan: ['roadmap'],
  admin: ['admin', 'archive', 'portfolios', 'data-health', 'snapshots', 'snapshot', 'compare'],   /* Q3: اللقطات في «الإدارة» */
  workbench: ['workshops', 'workshop', 'workbench']
};
const TAB_OF = Object.fromEntries(Object.entries(VIEWS_OF).flatMap(([tab, views]) => views.map(v => [v, tab])));
const parse = (route) => { const [v, qs = ''] = String(route || '').split('?'); return [v, new URLSearchParams(qs)]; };
/* L5: مفاتيح قائمة الرقم (#structure?fh=…) */
export const PULSE_ROUTE_KEYS = PULSE_LIST_KEYS;
const pulseList = (v, q) => v === 'structure' && PULSE_ROUTE_KEYS.includes(q.get('fh') || '');
export const isPulseList = (route) => pulseList(...parse(route));
/* المسار ← { tab, sub } (tab: أحد TABS أو workbench|admin، أو ''؛ sub: بند الشريط الفرعي إن كان للصفحة شريط) */
export function routeTab(route = '') {
  const [v, q] = parse(route);
  /* قائمة رقم «الملخص» تتبعه، إلا إن فُتحت من «الكيانات» أو من كيان (bk) */
  if ((pulseList(v, q) && !q.get('bk')) || (v === 'roadmap' && q.get('view') === 'overview')) return { tab: 'overview', sub: '' };
  const tab = TAB_OF[v] || '';
  const sub = v === 'councils' ? (ORG_TAB_OF_GV[q.get('gv')] ? q.get('gv') : 'entities')
    : tab === 'today' ? v : tab === 'workbench' ? (v === 'workbench' ? v : 'workshops') : '';
  return { tab, sub };
}
export const navKeyOf = (route) => routeTab(route).tab;
const canSeeHub = (a) => !a || a.canSee('tree') || a.canSee('portfolios');
const allowed = (item, a) => {
  if (!a || !item) return !!item;
  if (item.owner && !a.isOwner) return false;
  if (item.gate && !a.canSee(item.gate)) return false;
  if (item.anyGate && !item.anyGate.some(k => a.canSee(k))) return false;
  if (item.finance && a.canFinance === false) return false;
  if (item.writers && !a.canWrite) return false;
  /* أدوات العمل للمشاهد: فقط إن منحه المالك إياها صراحة */
  if (item.tool && !a.canWrite && !a.canPropose && !a.restricted) return false;
  return true;
};
/* التبويب ظاهر إن سمحت بوابته */
export const tabAllowed = (key, a = null) => allowed(PRIMARY.find(t => t.key === key), a);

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
/* روابط «الكيانات» في القمة دائماً؛ وبراند القمة وحده يبقى (براند الكيان يخص كيانه) */
const atTop = (href, level) => (level?.brandId && !level.orgId ? withLevel(href, level) : href);
/* وجهة التبويب بالمستوى. «اليوم» والأيقونات خارج المستوى، و«الكيانات» كل الكيانات أينما كنت */
export function tabHref(key, level = null, access = null, route = '') {
  const u = UTIL.find(i => i.key === key);
  if (u) return u.href;
  if (key === 'councils') return atTop('#councils?f_o=', level);
  if (key === 'today' || !tabAllowed(key, access)) return '#today';
  return workScopeHref(withLevel({ overview: '#home', plan: '#roadmap?pv=year' }[key] || '#' + key, level), route, { main: true });
}
/* النطاق يرافق طرق عرض العمل فقط (الأعمال، المخاطر، الهيكل، الخريطة، الخطة). اختيار مالك أو مستوى جديد يبدأ بنطاقه الصريح.
   P1b: التبويب الرئيسي (main) من بيت المحفظة يعيد إلى مستوى المستخدم بلا فلتر المحفظة؛ وروابط الأدوات تبقيها فلتراً
   في المستوى نفسه (f_o= الصريح في القمة كي لا يُشتق كيان المحفظة منها)، أو في كيانها إن كانت خارجه (pfScope). */
export function workScopeHref(href, route, { main = false, pfScope = null } = {}) {
  if (!route) return href;
  const [path, search] = href.split('?');
  if (!['#board', '#risks', '#roadmap', '#map', '#structure', '#home'].includes(path)) return href;
  const [view, from] = parse(route);
  const to = new URLSearchParams(search);
  if (view === 'portfolio' && from.get('pf') && !main) {
    from.set('f_pf', from.get('pf'));
    from.delete('f_c');
    /* محفظة خارج المستوى: الرابط ينقل إلى كيانها (portfolioScopeParams)، فالكيان والمحفظة فيه متفقان دائماً */
    if (pfScope) { to.set('f_o', pfScope.f_o || ''); if (pfScope.f_b) to.set('f_b', pfScope.f_b); else to.delete('f_b'); }
    else if (!to.has('f_o')) to.set('f_o', '');
  }
  for (const k of ['f_c', 'f_pf', 'f_e']) {
    const value = from.get(k);
    if (value && !to.has(k)) to.set(k, value);
  }
  if (view === 'roadmap' && path === '#roadmap' && /^\d{4}$/.test(from.get('year'))) to.set('year', from.get('year'));
  return to.size ? path + '?' + to : path;
}

/* الشريط الفرعي للصفحة الحالية، أو [] (صفحة بلا شريط، أو بقي بند واحد). active: البند الحالي.
   opts: { access, level (براند القمة يُلحق بالروابط), mode ('lead'|'ops'), orgs, brands (الميزات المفعّلة) } */
export function sectionTabs(route = '', { access = null, level = null, mode = '', orgs = true, brands = true } = {}) {
  const { tab, sub } = routeTab(route);
  /* T2: «اليوم» مكتب بأقسامه (dk) فلا شريط فوقه */
  if (!sub || (mode && tab === 'today')) return [];
  const on = { orgs, brands };
  const list = (SECTION_TABS[tab] || []).filter(t => allowed(t, access) && (!t.feature || on[t.feature]));
  /* زر محجوب أو معطّل في الرابط: الصفحة ترسم أول زر مسموح */
  const cur = list.some(t => t.key === sub) ? sub : tab === 'councils' ? list[0]?.key : '';
  return list.length < 2 ? [] : list.map(({ gate, writers, tool, feature, ...t }) => ({ ...t, href: tab === 'councils' ? atTop(t.href, level) : t.href, active: t.key === cur }));
}

/* P1b (nav-11، mob-08): اسم الصفحة كما في زرها أو قائمتها، أو اسم السجل في صفحات التفاصيل */
const PAGE_NAMES = { board: 'الأعمال', risks: 'المخاطر', map: 'الخريطة', relations: 'الخريطة', structure: 'الهيكل', matrix: 'المصفوفة', orbit: 'المدار', meeting: 'وضع الاجتماع',
  build: 'إعداد الهيكل', tags: 'الوسوم', reqs: 'قوالب المتطلبات', brands: 'البراندات', portfolio: 'المحفظة',
  archive: 'الأرشيف', snapshots: 'اللقطات', snapshot: 'لقطة', compare: 'مقارنة اللقطات', admin: 'الإدارة' };
const DESK_NAMES = { tasks: 'مهامي', projects: 'مشاريعي', queue: 'الطابور' };
export const ORG_TAB_NAMES = { councils: 'المجالس', portfolios: 'المحافظ', brands: 'البراندات', tree: 'الشجرة' };
/* أقسام صفحة الكيان لهذا المستخدم، والقسم المعروض فعلاً: ما لا يفتحه يصير أول قسم متاح */
export const orgTabs = (access = null, { brands = true } = {}) => { const see = (k) => !access || access.canSee(k) !== false, pf = see('portfolios'); return [pf && '', 'councils', pf && 'portfolios', brands && 'brands', see('tree') && 'tree'].filter(t => typeof t === 'string'); };
export const shownOrgTab = (tab, tabs) => (tabs.includes(tab || '') ? tab || '' : tabs[0]);
export function pageName(route = '', full = null, opts = {}) {
  const [v, q] = parse(route);
  if (v === 'org') { const t = ORG_TAB_NAMES[shownOrgTab(q.get('tab'), orgTabs(opts.access, opts))]; if (t) return t; }
  const rec = (tbs, id) => { for (const t of tbs) { const r = id && (full?.[t] || []).find(x => String(x.id) === String(id)); if (r) return r.name_ar || r.name || ''; } return ''; };
  const own = v === 'item' || v === 'project' ? rec(['products', 'initiatives', 'projects'], q.get('id'))
    : v === 'concept' ? rec(['concepts'], q.get('id')) : v === 'portfolio' ? rec(['portfolios'], q.get('pf'))
    : v === 'council' ? rec(['councils'], q.get('id')) : v === 'org' ? rec(['orgs'], q.get('o')) : v === 'brands' ? rec(['brands'], q.get('b')) : '';
  if (own) return own;
  if (pulseList(v, q)) return PULSE[q.get('fh')].title;
  if (PAGE_NAMES[v]) return PAGE_NAMES[v];
  if (v === 'today' && DESK_NAMES[q.get('dk')]) return DESK_NAMES[q.get('dk')];
  return sectionTabs(route, opts).find(t => t.active)?.label || PRIMARY.find(t => t.key === navKeyOf(route))?.label || '';
}
/* عنوان المتصفح: «الصفحة · المستوى أو الفلتر · المنصة» بلا تكرار (القمة اسمها اسم المنصة) */
export function documentTitle(parts = [], brand = '') {
  const out = [];
  for (const p of [...parts, brand]) { const s = String(p || '').trim(); if (s && !out.includes(s)) out.push(s); }
  return out.join(' · ');
}

/**
 * access: { canSee(key)→bool, canWrite, canPropose, canFinance, restricted, isOwner }
 *   restricted = المالك حصر صفحاته (allowed_views ليست null)
 * null = بلا مصادقة (الوضع المحلي): كل شيء ظاهر.
 * يعيد { tabs (المسموحة)، util (أيقونات خارج المستوى)، primary (الاثنان معاً) }
 */
export function buildNav(access = null) {
  const strip = ({ anyGate, gate, writers, tool, ...i }) => i;
  const tabs = TABS.filter(t => allowed(t, access)).map(strip);
  const util = UTIL.filter(i => allowed(i, access)).map(strip);
  return { tabs, util, primary: [...tabs, ...util] };
}

/* ─── Q2: الوضعان «القيادة» (lead، الافتراضي) و«التشغيل» (ops) ───
   T2 «هيكل واحد للوضعين»: الوجهات والأسماء والمسارات واحدة في الوضعين (TABS وSECTION_TABS).
   الوضع يغيّر ثلاثة أشياء فقط: صفحة البداية (القيادة ← الملخص #home، التشغيل ← اليوم #today)،
   والكثافة (tokens.css)، والأفعال الظاهرة (القيادة قراءة إلا اعتماد القرار وهدف السنة).
   الوضع لا يمنح صلاحية: الصلاحيات تُطبَّق فوقه كما هي. التفضيل القديم «المتقدم» (wb_nav_advanced=1) يُرحَّل إلى «التشغيل». */
export const MODES = [
  { key: 'lead', label: 'القيادة', hint: 'ملخص للقرار: الصفحات نفسها للقراءة، والفعل اعتماد القرار وهدف السنة' },
  { key: 'ops',  label: 'التشغيل', hint: 'مكتب العمل اليومي: الصفحات نفسها بالإضافة والتحرير والأدوات' }
];
/* T2: وصف مفتاح الوضع (لقارئ الشاشة، وظاهراً في قائمة الحساب) */
export const MODE_NOTE = 'القيادة: ملخص للقرار — التشغيل: مكتب العمل اليومي';
export const DEFAULT_MODE = 'lead';
export const MODE_PREF = 'wb_nav_mode';
export const LEGACY_ADVANCED_PREF = 'wb_nav_advanced';
/* modePref: القيمة المحفوظة للوضع؛ advancedPref: تفضيل «المتقدم» القديم */
export function resolveMode(modePref = null, advancedPref = null) {
  if (MODES.some(m => m.key === modePref)) return modePref;
  return advancedPref === '1' ? 'ops' : DEFAULT_MODE;
}
/* T2: التنقل واحد في الوضعين (buildNav بالصلاحيات)؛ المعامل mode باقٍ للتوافق ولا يغيّر شيئاً */
export function navForMode(_mode = DEFAULT_MODE, access = null) {
  return buildNav(access);
}
const LEAD_DETAIL = new Set(['item', 'project', 'concept', 'portfolio', 'council']);   /* T4: وصفحة المجلس */
/* P1b: اعتماد القرار باقٍ في «القيادة» على صفحات التفاصيل (بوابة الكتابة تستثني فعل 'decision' هناك وحده) */
export const leadDecides = (route = '') => LEAD_DETAIL.has(String(route || '').split('?')[0]);
/* صفحة تشغيل (أدوات وقوائم تحرير)؟ في «القيادة» تُفتح كما هي بكثافة القراءة: بلا أفعال تعديل، وبلا شريط ولا تحويل.
   قائمة رقم «الملخص» (#structure?fh=…) امتداد له لا صفحة تشغيل */
const OPS_VIEWS = new Set(['brands', 'matrix', 'risks', 'map', 'relations', 'structure', 'seats', 'reqs', 'orbit', 'meeting', 'build', 'tags', 'resources',
  ...VIEWS_OF.admin, ...VIEWS_OF.workbench]);
export function isOpsOnlyRoute(route = '') {
  const [v, q] = parse(route);
  return OPS_VIEWS.has(v) && !pulseList(v, q);
}
/* T2: هل تُعرض الصفحة في «القيادة» للقراءة (تُخفى أفعال التعديل)؟ صفحات التشغيل، وأقسام المكتب غير «اليوم»
   (مهامي · مشاريعي · الطابور: قوائم عمل)، وصفحات التفاصيل (العمل والمفهوم والمحفظة) مع بقاء اعتماد القرار فيها.
   القرار وهدف السنة في صفحات القراءة فيبقى فعلهما. */
export function leadReadOnly(route = '') {
  const [v, q] = parse(route);
  if (LEAD_DETAIL.has(v)) return true;   /* P1b: العمل والمفهوم والمحفظة: قراءة، والتعديل بزر «عدّل في التشغيل» */
  if (['tasks', 'mine', 'queue', 'councils', 'org'].includes(v)) return true;   /* T4: والكيانات وصفحة الكيان */
  if (v === 'roadmap' && q.get('pv') === 'cards') return true;   /* v6_118: البطاقات تأكيد وتحديث، فهي للقراءة في «القيادة» */
  if (v === 'today') { const dk = q.get('dk'); return !!dk && dk !== 'today'; }
  return isOpsOnlyRoute(route);
}
/* T2: صفحة البداية بالوضع: «القيادة» ← الملخص (#home)، «التشغيل» ← اليوم (#today: المكتب) */
export const startRouteFor = (mode = DEFAULT_MODE) => (mode === 'lead' ? 'home' : 'today');
/* L4: أفعال الترويسة (＋ إضافة، وصيانة ⚙) في «التشغيل» وحده، والصلاحيات فوقها؛ والوجهات في الوضعين */
export const showsTools = (mode = DEFAULT_MODE) => mode !== 'lead';

/* ─── L6: أدوات «التشغيل» مجمّعة بالفعل: متابعة · بناء · صيانة ───
   قائمة «الأدوات» في الترويسة: بيت الصفحات التي ليست في التبويبات. وفي «القيادة» صفحات القراءة منها وحدها (LEAD_TOOLS).
   level: المستوى ونطاق العمل يُلحقان بروابط صفحات المستوى (لا بالصفحات الشخصية ولا بالإدارة). */
export const OPS_GROUPS = [
  { key: 'follow', label: 'متابعة', items: [
    { key: 'today', icon: '☀', label: 'اليوم', href: '#today', personal: true },
    { key: 'tasks', icon: '✅', label: 'مهامي', href: '#today?dk=tasks', personal: true },   /* R5: أقسام المكتب */
    { key: 'queue', icon: '⚖', label: 'الطابور', href: '#today?dk=queue' },
    { key: 'matrix', icon: '▦', label: 'المصفوفة', href: '#matrix' },
    { key: 'orbit', icon: '◎', label: 'المدار', href: '#orbit' },
    { key: 'risks', icon: '⚠', label: 'المخاطر', href: '#risks', gate: 'portfolios', finance: true }] },
  { key: 'build', label: 'بناء', items: [
    { key: 'structure', icon: '🧱', label: 'الهيكل', href: '#structure', anyGate: STRUCT },
    /* T5: «إعداد الهيكل» بيت الهيكل والوسوم (#build · #tags)، و«الخريطة» بأوضاعها الثلاثة (العلاقات وضع فيها) */
    { key: 'build', icon: '🧭', label: 'إعداد الهيكل', href: '#build', anyGate: STRUCT, personal: true },   /* R5 */
    { key: 'map', icon: '🗺', label: 'الخريطة', href: '#map', anyGate: STRUCT },
    { key: 'gantt', icon: '📊', label: 'الجانت', href: '#roadmap?pv=gantt', anyGate: STRUCT },
    { key: 'workshops', icon: '🛠', label: 'الورش', href: '#workshops', gate: 'workbench', writers: true, tool: true, personal: true }] },
  { key: 'maint', label: 'صيانة', items: [
    { key: 'admin', icon: '⚙', label: 'الإدارة', href: '#admin?tab=works', anyGate: STRUCT, personal: true },
    { key: 'snapshots', icon: '📸', label: 'اللقطات', href: '#snapshots', gate: 'portfolios' },
    { key: 'plan2027', icon: '🗓', label: 'استيراد الخطة', href: '#admin?tab=plan2027', owner: true, personal: true },
    { key: 'mi', icon: '📥', label: 'الوارد من MI', href: '#workshops?sub=mi', owner: true, personal: true }] }
];
/* المجموعات المسموحة (الفارغة تُحذف)؛ active: مفتاح البند المطابق للمسار الحالي. في «القيادة» مجموعة واحدة بصفحات القراءة */
const LEAD_TOOLS = ['structure', 'build', 'map', 'orbit', 'matrix'];
export function opsToolGroups(access = null, level = null, route = '', { mode = 'ops', pfScope = null } = {}) {
  const [v, q] = parse(route);
  const activeKey = v === 'tags' ? 'build' : v === 'relations' ? 'map' : v === 'roadmap' ? (q.get('pv') === 'gantt' ? 'gantt' : '') : v === 'admin' && q.get('tab') === 'plan2027' ? 'plan2027'
    : (v === 'workshops' || v === 'archive') && q.get('sub') === 'mi' ? 'mi' : v === 'admin' ? 'admin'
    : v === 'today' && ['tasks', 'queue'].includes(q.get('dk')) ? q.get('dk') : v;   /* R5: أقسام المكتب */
  const all = OPS_GROUPS.flatMap(g => g.items);
  const groups = mode !== 'lead' ? OPS_GROUPS : [{ key: 'read', label: 'الأدوات', items: LEAD_TOOLS.map(k => all.find(i => i.key === k)) }];
  return groups.map(g => ({ key: g.key, label: g.label, items: g.items.filter(i => allowed(i, access))
    .map(({ gate, anyGate, writers, tool, owner, personal, finance, ...i }) => ({ ...i, href: personal ? i.href : workScopeHref(withLevel(i.href, level), route, { pfScope }), active: i.key === activeKey })) }))
    .filter(g => g.items.length);
}

/* ─── v6.41: اختصارات لوحة المفاتيح: حرف g ثم حرف الصفحة (مثل Gmail وLinear) ─── */
export const SHORTCUTS = [
  { keys: 'g t', label: 'اليوم',        href: '#today' },
  { keys: 'g o', label: 'المدار',       href: '#orbit' },
  { keys: 'g c', label: 'الكيانات',     href: '#councils?f_o=' },
  { keys: 'g m', label: 'مهامي',        href: '#tasks' },
  { keys: 'g s', label: 'الهيكل',       href: '#structure',  hub: true },
  { keys: 'g w', label: 'الخريطة',      href: '#map',        hub: true },
  { keys: 'g h', label: 'كل المحافظ',   href: '#councils?gv=pf&f_o=', gate: 'portfolios' },
  { keys: 'g l', label: 'الإدارة',      href: '#admin?tab=works', hub: true },   /* v6.65: كانت «المحافظ» */
  { keys: 'g b', label: 'كل البراندات', href: '#councils?gv=brands&f_o=' },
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
