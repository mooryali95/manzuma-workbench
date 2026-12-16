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
 */

const S = (x) => String(x ?? '');
const without = (p, ...keys) => { const o = { ...p }; for (const k of keys) delete o[k]; return o; };

/**
 * redirectRoute(view, params, { canSeePortfolios }) → { view, params } أو null
 */
export function redirectRoute(view, params = {}, { canSeePortfolios = true, canSeeTree = true, orgsEnabled = true } = {}) {
  const p = params || {};
  /* وحّد رابط الجانت قبل اشتقاق المستوى. f_pf الصريح يسبق pf القديم حتى عند المسح. */
  if ((view === 'roadmap' || view === 'structure') && ('pf' in p || 'council' in p)) {
    const next = without(p, 'pf', 'council');
    if ('pf' in p) next.f_pf ??= p.pf;
    if ('council' in p) next.f_c ??= p.council;
    return { view, params: next };
  }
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
  ['#lenses?lv=org', '#home']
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
export const mapMode = (params = {}) => (S(params.mt) === 'tree' ? 'tree' : 'net');
export function mapToggleHrefs(params = {}) {
  const base = without(params || {}, 'mt', 'mode');
  const enc = (p) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null) q.set(k, v); const s = q.toString(); return '#map' + (s ? '?' + s : ''); };
  return { tree: enc({ mt: 'tree', ...base }), net: enc(base) };
}
export function mapToggleHtml(params = {}, { canSeeTree = true } = {}) {
  if (!canSeeTree) return '';
  const m = mapMode(params), h = mapToggleHrefs(params);
  const a = (k, href, label) => `<a class="tk-seg-btn${m === k ? ' on' : ''}" href="${href.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" data-mt="${k}"${m === k ? ' aria-current="true"' : ''}>${label}</a>`;
  return `<div class="tk-seg mp-mt" role="group" aria-label="طريقة عرض الخريطة">${a('tree', h.tree, '🌳 شجرة')}${a('net', h.net, '🗺 شبكة')}</div>`;
}

/* رابط المسار المحوَّل: يُبقي القيم الفارغة (f_o= تعني «القمة» صراحةً فلا يعود مستوى محفوظ) */
export function routeHash({ view, params = {} }) {
  const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return '#' + view + (qs ? '?' + qs : '');
}
