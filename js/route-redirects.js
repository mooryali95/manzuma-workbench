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
export function redirectRoute(view, params = {}, { canSeePortfolios = true, canSeeTree = true, orgsEnabled = true, mode = '' } = {}) {
  const p = params || {};
  /* R5: #tasks · #mine · #queue ← أقسام «اليوم» (#today?dk=…) في «التشغيل» وحده */
  { const d = deskRedirect(view, p, mode); if (d) return d; }
  /* R5: #admin?tab=structure|tags ← #build | #tags (في الوضعين؛ الأداتان صفحتا تشغيل) */
  if (view === 'admin' && ADMIN_TOOL_ROUTES[S(p.tab)]) return { view: ADMIN_TOOL_ROUTES[S(p.tab)], params: without(p, 'tab') };
  /* R4 «الكيانات والتفصيل»: «الحوكمة» اسم مستعار لتبويبيها (#governance?gt=pf ← #board، وإلا #councils) */
  if (view === 'governance') {
    const gt = S(p.gt);
    return { view: (gt === 'pf' || gt === 'portfolios') && canSeePortfolios ? 'board' : 'councils', params: without(p, 'gt') };
  }
  /* «الكيانات» صفحة القيادة؛ مقارنة الكيانات القديمة (#lenses?lv=pf) تُحوَّل إليها في القيادة،
     و#entities في «التشغيل» تعود إلى صفحتها هناك (التشغيل بلا تغيير). الخلية القديمة lvo ← f_o */
  if (mode === 'lead' && view === 'lenses' && (S(p.lv) || 'pf') === 'pf' && orgsEnabled) {
    const next = without(p, 'lv', 'lvo', 'lvk', 'lb');
    if (p.lvo && p.lvo !== '__none' && !S(next.f_o)) next.f_o = S(p.lvo);
    return { view: 'entities', params: next };
  }
  if (mode === 'ops' && view === 'entities') return { view: 'lenses', params: { lv: 'pf', ...without(p, 'dr', 'lv') } };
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
  ['#tree?mode=big', '#map?mt=tree'],
  ['#tree?mode=cards', '#board'],
  ['#board?v=xmatrix', '#lenses?lv=pf'],
  ['#board?g=ckind', '#lenses?lv=council'],
  ['#lenses?lv=org', '#home'],
  ['#councils?cq=x&cs=late', '#councils?fq=x&fs_cs=late'],
  ['#roadmap?view=board', '#roadmap?pv=board'],
  ['#roadmap?view=plan', '#roadmap?pv=year'],
  ['#roadmap?view=annual', '#roadmap?pv=year&ys=annual&tx=1'],
  ['#roadmap?view=formation', '#roadmap?pv=year&ys=formation'],
  ['#roadmap?zoom=quarter', '#roadmap?pv=gantt&zoom=quarter'],
  /* R4 (القيادة) */
  ['#governance', '#councils'],
  ['#governance?gt=pf', '#board']
];
/* R5: تحويلات «التشغيل» وحدها (mode: 'ops') */
export const OPS_REDIRECTS = [
  ['#tasks', '#today?dk=tasks'],
  ['#mine', '#today?dk=projects'],
  ['#queue?qk=reqs', '#today?dk=queue&qk=reqs'],
  ['#admin?tab=structure&at=setup', '#build?at=setup'],
  ['#admin?tab=tags', '#tags']
];
/* R4: تحويلات «القيادة» وحدها (mode: 'lead') */
export const LEAD_REDIRECTS = [
  ['#lenses?lv=pf', '#entities'],
  ['#lenses', '#entities'],
  ['#lenses?lv=pf&lvo=o1&lvk=found', '#entities?f_o=o1']
];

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

/* مفتاح «شجرة / شبكة» في الخريطة: الرابطان بكل المعاملات (والمستوى f_o/f_b)، والحالة في mt */
export const mapMode = (params = {}) => (S(params.mt) === 'tree' ? 'tree' : S(params.mt) === 'graph' ? 'graph' : 'net');
export function mapToggleHrefs(params = {}) {
  const base = without(params || {}, 'mt', 'mode');
  const enc = (p) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null) q.set(k, v); const s = q.toString(); return '#map' + (s ? '?' + s : ''); };
  return { tree: enc({ mt: 'tree', ...base }), net: enc(base), graph: enc({ mt: 'graph', ...base }) };   /* N2: «الشبكة» */
}
export function mapToggleHtml(params = {}, { canSeeTree = true } = {}) {
  const m = mapMode(params), h = mapToggleHrefs(params);
  const a = (k, href, label) => `<a class="tk-seg-btn${m === k ? ' on' : ''}" href="${href.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" data-mt="${k}"${m === k ? ' aria-current="true"' : ''}>${label}</a>`;
  return `<div class="tk-seg mp-mt" role="group" aria-label="طريقة عرض الخريطة">${canSeeTree ? a('tree', h.tree, '🌳 شجرة') : ''}${a('net', h.net, '🗺 شبكة')}${a('graph', h.graph, '🕸 الشبكة')}</div>`;
}

/* رابط المسار المحوَّل: يُبقي القيم الفارغة (f_o= تعني «القمة» صراحةً فلا يعود مستوى محفوظ) */
export function routeHash({ view, params = {} }) {
  const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return '#' + view + (qs ? '?' + qs : '');
}
