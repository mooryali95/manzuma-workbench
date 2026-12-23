/**
 * route-redirects.js (S5 «دمج المكرر»)
 * خريطة واحدة للمسارات المكررة ← صفحتها المعتمدة. دوال نقية بلا DOM (مختبرة).
 * لا يُحذف شيء للمستخدم: كل مسار قديم يُحوَّل (replaceState) بكل معاملاته ومستواه (f_o/f_b).
 *
 *  القرار:
 *   • مقارنة الكيانات (كيان × نوع المحفظة) صفحتها المعتمدة #lenses?lv=pf (وجهة «المحافظ» في القمة،
 *     وفيها تفصيل الخلية وشريط الصحة)؛ #board?v=xmatrix يُحوَّل إليها.
 *   • المجالس بالنوع صفحتها المعتمدة #lenses?lv=council؛ #board?g=ckind يُحوَّل إليها.
 *   • «نظرة» في القمة #home؛ #lenses?lv=org يُحوَّل إليه (وداخل الكيان يبقى #org?o=).
 *   • الشجرة الكبرى صارت مفتاحاً داخل الخريطة (#map?mt=tree)؛ #tree و#tree?mode=big يُحوَّلان إليها،
 *     و#tree?mode=cards يبقى «كل المحافظ» كما كان (v6.61).
 *   • #matrix (المنتجات × البراندات) ليس مكرراً لمقارنة الكيانات فيبقى في «البراندات».
 *   • Q3 «الخطة صفحة واحدة»: #roadmap?view=board|plan|annual|formation ← #roadmap?pv=… (plan-unify-model.js)،
 *     و#roadmap بمعاملات الجانت ← pv=gantt. الملف التنفيذي ونظرة 2027 صفحتان وثيقتان باقيتان.
 *   • N4: «الوارد من MI» في قسم «الورش»: #admin?tab=archive&sub=mi ← #workshops?sub=mi.
 *   • T4 «صفحة المجلس»: #councils?f_c=ID (مجلس واحد) و#councils?council=ID و#seats?council=ID و#reqs?council=ID ← #council?id=ID[&sec=…].
 *   • T5 «بيت واحد لكل وظيفة»: الخرائط صفحة واحدة #map بثلاثة أوضاع (mt=tree|rel|graph)؛
 *     #relations ← #map?mt=rel، وmt=net القديم ← «حول عنصر» (#map بلا mt).
 */

import { legacyPlanParams } from './plan-unify-model.js';
import { deskRedirect } from './desk-model.js';   /* R5 */

/* R5 «مكتب التشغيل»: «الهيكل» و«الوسوم» خرجا من «الإدارة» إلى أدوات التشغيل؛ الروابط العميقة القديمة تُحوَّل بمعاملاتها */
export const ADMIN_TOOL_ROUTES = { structure: 'build', tags: 'tags' };

const S = (x) => String(x ?? '');
const without = (p, ...keys) => { const o = { ...p }; for (const k of keys) delete o[k]; return o; };

/**
 * redirectRoute(view, params, { canSeePortfolios }) → { view, params } أو null
 */
export function redirectRoute(view, params = {}, { canSeePortfolios = true, canSeeTree = true, orgsEnabled = true } = {}) {
  const p = params || {};
  /* R5/T2: #tasks · #mine · #queue ← أقسام «اليوم» (#today?dk=…) في الوضعين */
  { const d = deskRedirect(view, p); if (d) return d; }
  /* R5: #admin?tab=structure|tags ← #build | #tags (في الوضعين؛ الأداتان صفحتا تشغيل) */
  if (view === 'admin' && ADMIN_TOOL_ROUTES[S(p.tab)]) return { view: ADMIN_TOOL_ROUTES[S(p.tab)], params: without(p, 'tab') };
  /* R4 «الكيانات والتفصيل»: «الحوكمة» اسم مستعار لتبويبيها (#governance?gt=pf ← #board، وإلا #councils) */
  if (view === 'governance') {
    const gt = S(p.gt);
    return { view: (gt === 'pf' || gt === 'portfolios') && canSeePortfolios ? 'board' : 'councils', params: without(p, 'gt') };
  }
  /* T2 «هيكل واحد للوضعين»: لا تحويل بالوضع. #entities صفحة «الكيانات» و#lenses?lv=pf «عبر الكيانات» في الوضعين */
  if (view === 'entities' && !orgsEnabled) return { view: 'lenses', params: { lv: 'pf', ...without(p, 'dr', 'lv') } };
  /* وحّد رابط الجانت قبل اشتقاق المستوى. f_pf الصريح يسبق pf القديم حتى عند المسح. */
  if ((view === 'roadmap' || view === 'structure') && ('pf' in p || 'council' in p)) {
    const next = without(p, 'pf', 'council');
    if ('pf' in p) next.f_pf ??= p.pf;
    if ('council' in p) next.f_c ??= p.council;
    /* Q3: #roadmap?pf= رابط الجانت القديم: يبقى جانتاً في الصفحة الموحدة */
    if (view === 'roadmap' && !('pv' in p) && !('view' in p)) return { view, params: { pv: 'gantt', ...next } };
    return { view, params: next };
  }
  /* Q3: صفحات الخطة السبع صارت صفحة واحدة بمبدّل عرض (بعد توحيد النطاق أعلاه) */
  if (view === 'roadmap') { const next = legacyPlanParams(p); if (next) return { view, params: next }; }
  /* بلا كيانات: «نظرة» تعود إلى وجهتها السابقة (#lenses?lv=org) */
  if (view === 'home' && !orgsEnabled) return { view: 'lenses', params: { lv: 'org', ...p } };
  /* T5: «خريطة العلاقات» وضع داخل الخريطة: #relations?… ← #map?mt=rel&… بكل معاملاتها */
  if (view === 'relations') return { view: 'map', params: { mt: 'rel', ...without(p, 'mt') } };
  /* T5: معامل الوضع القديم mt=net («🗺 شبكة» = حول عنصر) ← الخريطة بلا mt */
  if (view === 'map' && S(p.mt) === 'net') return { view: 'map', params: without(p, 'mt') };
  if (view === 'tree') {
    if (p.mode === 'cards') {
      const keep = {};
      for (const [k, v] of Object.entries(p)) if (k.startsWith('f_')) keep[k] = v;
      return canSeePortfolios || !canSeeTree ? { view: 'board', params: keep } : { view: 'map', params: { mt: 'tree', ...keep } };
    }
    return { view: 'map', params: { mt: 'tree', ...without(p, 'mode', 'mt') } };
  }
  /* Q4: اختصارا البطاقة الموحدة cq (البحث) وcs (الحالة) ← فلاتر الصفحة الموحّدة fq وfs_cs */
  if (view === 'councils' && ('cq' in p || 'cs' in p)) {
    const next = without(p, 'cq', 'cs');
    if ('cq' in p && !('fq' in p) && S(p.cq)) next.fq = S(p.cq);
    if ('cs' in p && !('fs_cs' in p) && S(p.cs)) next.fs_cs = S(p.cs);
    return { view, params: next };
  }
  /* T4: رابط صريح إلى مجلس واحد ← صفحته. القائمة (أكثر من مجلس، أو «X,» بقيت من قائمة) والفلتر الفارغ يبقيان على «المجالس»؛
     والمجلس المحفوظ في الذاكرة لا يصل إلى هنا: التحويل من معاملات الرابط وحدها قبل استعادة المحفوظ */
  if (['councils', 'seats', 'reqs'].includes(view)) {
    const id = S(p.council) || (view === 'councils' && !S(p.f_c).includes(',') ? S(p.f_c) : '');
    if (id) return { view: 'council', params: { id, ...(view === 'councils' ? {} : { sec: view }), ...without(p, 'council', 'f_c', 'f_pf', 'id', 'sec', 'tpl') } };
  }
  /* N4: «الوارد من MI» صار في قسم «الورش»؛ #admin?tab=archive&sub=mi (ومنه #archive?sub=mi) ← #workshops?sub=mi بمعاملاته */
  if (view === 'admin' && S(p.tab) === 'archive' && S(p.sub) === 'mi') return { view: 'workshops', params: { sub: 'mi', ...without(p, 'tab', 'sub') } };
  if (view === 'board' && p.v === 'xmatrix') return { view: 'lenses', params: { lv: 'pf', ...without(p, 'v', 'lv', 'g', 'cell') } };
  if (view === 'board' && p.g === 'ckind') return { view: 'lenses', params: { lv: 'council', ...without(p, 'g', 'lv', 'v', 'cell') } };
  if (view === 'lenses' && S(p.lv) === 'org' && orgsEnabled) return { view: 'home', params: without(p, 'lv', 'lvo', 'lvk', 'lb') };
  return null;
}

/* المسارات القديمة للاختبار والتوثيق: القديم ← الجديد */
export const REDIRECTS = [
  ['#tree', '#map?mt=tree'],
  /* T5: الخرائط الثلاث صفحة واحدة بأوضاع */
  ['#relations', '#map?mt=rel'],
  ['#relations?rl_a=1&rl_v=tree', '#map?mt=rel&rl_a=1&rl_v=tree'],
  ['#map?mt=net&key=council%3Ac1', '#map?key=council%3Ac1'],
  ['#tree?mode=big', '#map?mt=tree'],
  ['#tree?mode=cards', '#board'],
  ['#board?v=xmatrix', '#lenses?lv=pf'],
  ['#board?g=ckind', '#lenses?lv=council'],
  ['#lenses?lv=org', '#home'],
  ['#councils?cq=x&cs=late', '#councils?fq=x&fs_cs=late'],
  /* T4: صفحة المجلس الواحد */
  ['#councils?f_c=c1', '#council?id=c1'],
  ['#councils?council=c1&f_o=o1', '#council?id=c1&f_o=o1'],
  ['#seats?council=c1', '#council?id=c1&sec=seats'],
  ['#reqs?council=c1', '#council?id=c1&sec=reqs'],
  ['#roadmap?view=board', '#roadmap?pv=board'],
  ['#roadmap?view=plan', '#roadmap?pv=year'],
  ['#roadmap?view=annual', '#roadmap?pv=year&ys=annual&tx=1'],
  ['#roadmap?view=formation', '#roadmap?pv=year&ys=formation'],
  ['#roadmap?zoom=quarter', '#roadmap?pv=gantt&zoom=quarter'],
  /* R4 (القيادة) */
  ['#governance', '#councils'],
  ['#governance?gt=pf', '#board'],
  /* R5/T2: المكتب والأدوات (في الوضعين) */
  ['#tasks', '#today?dk=tasks'],
  ['#mine', '#today?dk=projects'],
  ['#queue?qk=reqs', '#today?dk=queue&qk=reqs'],
  ['#admin?tab=structure&at=setup', '#build?at=setup'],
  ['#admin?tab=tags', '#tags']
];
/* T2: لم تعد تحويلات بالوضع؛ يبقى المُصدَّران فارغين للتوافق (الوضع لا يغيّر وجهة أي رابط) */
export const OPS_REDIRECTS = [];
export const LEAD_REDIRECTS = [];

/* تحويل رابط كامل (#view?qs) — للاختبار ولمن يحمل روابط محفوظة */
export function redirectHash(hash = '', opts = {}) {
  const [v, qs = ''] = S(hash).replace(/^#/, '').split('?');
  const params = Object.fromEntries(new URLSearchParams(qs));
  const r = redirectRoute(v, params, opts);
  if (!r) return null;
  const q = new URLSearchParams();
  for (const [k, x] of Object.entries(r.params)) if (x !== undefined && x !== null) q.set(k, x);
  const s = q.toString();
  return '#' + r.view + (s ? '?' + s : '');
}

/* T5 «بيت واحد لكل وظيفة»: الخريطة صفحة واحدة (#map) بثلاثة أوضاع بأسماء مميزة في mt:
     tree  «🌳 شجرة»            — الشجرة كاملة (mt=tree) أو حول عنصر (بلا mt، ?key=…: «ينتمي إلى · يتفرع منه»)
     rel   «🔗 خريطة العلاقات»  — الأعمال المشتركة بين الكيانات بخطوطها (كانت #relations)
     graph «🕸 شبكة الكيانات»   — الكيانات ومجالسها ومحافظها وأعمالها (كانت «الشبكة»)
   الروابط تحمل كل المعاملات (والمستوى f_o/f_b)، والحالة في mt */
export const MAP_MODES = [
  { key: 'tree', icon: '🌳', label: 'شجرة', hint: 'الشجرة كاملة، أو حول عنصر: أين يقع وما يتفرع منه' },
  { key: 'rel', icon: '🔗', label: 'خريطة العلاقات', hint: 'الأعمال المشتركة بين الكيانات بخطوطها' },
  { key: 'graph', icon: '🕸', label: 'شبكة الكيانات', hint: 'الكيانات ومجالسها ومحافظها وأعمالها في شبكة واحدة' }
];
export const mapMode = (params = {}) => (S(params.mt) === 'graph' ? 'graph' : S(params.mt) === 'rel' ? 'rel' : 'tree');
/* داخل «شجرة»: الشجرة كاملة (all) أو حول عنصر (focus) */
export const mapTreeView = (params = {}) => (S(params.mt) === 'tree' ? 'all' : 'focus');
export function mapToggleHrefs(params = {}) {
  const base = without(params || {}, 'mt', 'mode');
  const enc = (p) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null) q.set(k, v); const s = q.toString(); return '#map' + (s ? '?' + s : ''); };
  return { tree: enc({ mt: 'tree', ...base }), focus: enc(base), rel: enc({ mt: 'rel', ...base }), graph: enc({ mt: 'graph', ...base }) };
}
const hrefAttr = (h) => h.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
export function mapToggleHtml(params = {}, { canSeeTree = true } = {}) {
  const m = mapMode(params), h = mapToggleHrefs(params);
  /* «شجرة» تفتح الشجرة كاملة لمن يراها، وإلا «حول عنصر» (الخريطة بلا صلاحية «الشجرة») */
  const href = { tree: canSeeTree ? h.tree : h.focus, rel: h.rel, graph: h.graph };
  const a = (M) => `<a class="tk-seg-btn${m === M.key ? ' on' : ''}" href="${hrefAttr(href[M.key])}" data-mt="${M.key}" title="${M.hint}"${m === M.key ? ' aria-current="true"' : ''}><span aria-hidden="true">${M.icon}</span> ${M.label}</a>`;
  const main = `<div class="tk-seg mp-mt" role="group" aria-label="وضع الخريطة">${MAP_MODES.map(a).join('')}</div>`;
  if (m !== 'tree' || !canSeeTree) return main;
  const tv = mapTreeView(params);
  const b = (k, hr, label) => `<a class="tk-seg-btn${tv === k ? ' on' : ''}" href="${hrefAttr(hr)}" data-tv="${k}"${tv === k ? ' aria-current="true"' : ''}>${label}</a>`;
  return main + `<div class="tk-seg mp-tv" role="group" aria-label="عرض الشجرة">${b('all', h.tree, 'الشجرة كاملة')}${b('focus', h.focus, 'حول عنصر')}</div>`;
}

/* رابط المسار المحوَّل: يُبقي القيم الفارغة (f_o= تعني «القمة» صراحةً فلا يعود مستوى محفوظ) */
export function routeHash({ view, params = {} }) {
  const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return '#' + view + (qs ? '?' + qs : '');
}
