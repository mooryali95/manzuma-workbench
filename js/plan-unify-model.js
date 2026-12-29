/**
 * plan-unify-model.js (Q3 «الخطة صفحة واحدة»)
 * صفحة «الخطة» واحدة: ترويسة ثابتة (هدف العام والمستهدفات السبع والملف التنفيذي) ومبدّل عرض
 *   pv = year (السنة: المحافظ ومسار المنتجات والطاقة) | board (لوحة المجلس) | gantt (الجانت) | cards (البطاقات واجتماع الأسبوع).
 * داخل «السنة» شرائح العرض ys = '' (المحفظة) | formation (التأسيس والتنفيذ) | annual (الخطط والمستهدفات)،
 * وtx=1 يفتح شريط المستهدفات. دوال نقية بلا DOM (مختبرة).
 *
 * الروابط القديمة (#roadmap?view=…) تُحوَّل بكل معاملاتها (route-redirects.js):
 *   view=board → pv=board · view=plan → pv=year · view=annual → pv=year&ys=annual&tx=1
 *   view=formation → pv=year&ys=formation · #roadmap بمعاملات الجانت → pv=gantt
 *   view=executive و view=overview صفحتان وثيقتان تبقيان كما هما (الطباعة والعرض)، ويفتح الأول زر الترويسة.
 */

export const PLAN_VIEWS = ['year', 'board', 'gantt', 'cards'];
export const PLAN_VIEW_LABEL = { year: 'السنة', board: 'اللوحة', gantt: 'الجانت', cards: 'البطاقات' };
export const YEAR_SECTIONS = ['', 'formation', 'annual'];
export const YEAR_SECTION_LABEL = { '': 'المحفظة', formation: 'التأسيس والتنفيذ', annual: 'الخطط والمستهدفات' };
/* معاملات تخص عرضاً واحداً (تسقط عند التبديل)؛ النطاق f_* والسنة يرافقان التبديل */
export const GANTT_KEYS = ['zoom', 'h', 'br', 'rq'];
export const BOARD_KEYS = ['bl', 'bk', 'bs', 'bh', 'bq', 'qt', 'z'];
/* الصفحات الوثيقة التي تبقى خارج الصفحة الموحدة */
export const DOC_VIEWS = new Set(['executive', 'overview']);
const LEGACY = { board: { pv: 'board' }, plan: { pv: 'year' }, annual: { pv: 'year', ys: 'annual', tx: '1' }, formation: { pv: 'year', ys: 'formation' } };

const S = (x) => String(x ?? '');
const has = (p, keys) => keys.some(k => Object.prototype.hasOwnProperty.call(p, k));

/* العرض الحالي من المعاملات */
export function planView(params = {}) {
  const p = params || {};
  if (PLAN_VIEWS.includes(S(p.pv))) return S(p.pv);
  if (S(p.view) === 'board') return 'board';
  if (has(p, GANTT_KEYS)) return 'gantt';
  if (has(p, BOARD_KEYS)) return 'board';
  return 'year';
}
/* شريحة «السنة» الحالية */
export const yearSection = (params = {}) => (YEAR_SECTIONS.includes(S(params?.ys)) ? S(params.ys) : '');
export const targetsOpen = (params = {}) => S(params?.tx) === '1' || yearSection(params) === 'annual';

/**
 * legacyPlanParams(params) → معاملات الصفحة الموحدة أو null (لا تحويل).
 * يحفظ كل المعاملات الأخرى (النطاق والسنة والفلاتر) بترتيبها بعد pv.
 */
export function legacyPlanParams(params = {}) {
  const p = params || {};
  const v = S(p.view);
  if (v && DOC_VIEWS.has(v)) return null;
  const rest = { ...p }; delete rest.view;
  if (LEGACY[v]) {
    const add = LEGACY[v];
    const out = { ...add };
    for (const [k, x] of Object.entries(rest)) if (!(k in add)) out[k] = x;
    return out;
  }
  if (v) return { pv: planView(rest), ...rest };   /* عرض مجهول: إلى الافتراضي بمعاملاته */
  if ('pv' in p) return null;
  if (has(p, GANTT_KEYS)) return { pv: 'gantt', ...p };
  if (has(p, BOARD_KEYS)) return { pv: 'board', ...p };
  return null;
}

/* معاملات النطاق التي ترافق التبديل بين العروض */
export function scopeOf(params = {}) {
  const out = {};
  for (const [k, v] of Object.entries(params || {})) if ((/^f_/.test(k) || k === 'year') && v !== undefined && v !== null) out[k] = v;
  return out;
}
const enc = (p) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null) q.set(k, v);   /* f_o= الفارغ صريح: «القمة» */
  const s = q.toString();
  return '#roadmap' + (s ? '?' + s : '');
};
/* رابط عرض في الصفحة الموحدة بالنطاق الحالي (والسنة). المستهدفات المفتوحة ترافق التبديل */
export function planHref(params = {}, pv = 'year', extra = {}) {
  const base = scopeOf(params);
  const keepTx = targetsOpen(params) && !('tx' in extra) ? { tx: '1' } : {};
  return enc({ pv, ...base, ...keepTx, ...extra });
}
export function planSwitchHrefs(params = {}) {
  return Object.fromEntries(PLAN_VIEWS.map(v => [v, planHref(params, v)]));
}
/* روابط شرائح «السنة» */
export function yearSectionHrefs(params = {}) {
  return Object.fromEntries(YEAR_SECTIONS.map(s => [s, planHref(params, 'year', s ? { ys: s, ...(s === 'annual' ? { tx: '1' } : {}) } : {})]));
}
/* الملف التنفيذي: صفحته الوثيقة بالنطاق والسنة */
export function executiveHref(params = {}) {
  const q = new URLSearchParams({ view: 'executive' });
  for (const [k, v] of Object.entries(scopeOf(params))) q.set(k, v);
  return '#roadmap?' + q.toString();
}
