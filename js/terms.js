/**
 * terms.js  (T3 «لغة واحدة»)
 * مسرد المصطلحات الواحد ودوال العرض للأسماء. دوال نقية بلا DOM.
 *
 *   «المسارات» (track): الأنواع الثلاثة تأسيس/نمو/رؤية — لا تُسمّى «المحافظ».
 *   «محفظة»: سجل محفظة حقيقي فقط (wb_portfolios).
 *
 *   displayName('المجلس الأمناء — منظومة', 'منظومة') → «مجلس الأمناء»
 *   trackCouncil('نمو', 'المجلس التنفيذي')          → «نمو · المجلس التنفيذي»
 *   countsLine({ track: 3, portfolio: 15 })          → «3 مسارات · 15 محفظة»
 *
 * العرض فقط: لا يُكتب شيء في البيانات المخزنة. الأسماء المخزنة بالخطأ «المجلس الأمناء»
 * تُصحَّح عند رسم حقول الأسماء (nameText/displayName)، لا في النص الحر ولا في قيم النماذج.
 */
import { PORTFOLIO_KINDS, resolvePortfolioKind } from './kind-model.js';
import { count } from './ar.js';

export const TERMS = Object.freeze({
  track:     { label: 'المسار',  plural: 'المسارات', def: 'النوع الثابت للعمل: تأسيس ثم نمو ثم رؤية. ثلاثة مسارات في كل كيان.' },
  portfolio: { label: 'المحفظة', plural: 'المحافظ',  def: 'سجل محفظة حقيقي في كيان، يتبع مجلساً ويحمل مسارًا واحداً.' },
  council:   { label: 'المجلس',  plural: 'المجالس',  def: 'جهة الحوكمة التي تعتمد قرارات المحفظة.' },
  org:       { label: 'الكيان',  plural: 'الكيانات', def: 'الشركة أو الجهة التي تملك المجالس والمحافظ.' }
});

export const TRACK_NOUN = ['مسار', 'مساران', 'مسارات', 'مساراً'];
/* D3 (قرار المالك): اسم القمة واسم المنصة «Value» وحده، بلا ترجمة. المصدر الواحد لكل js/ (level-model يعيد تصديره)؛
   config.js (APP.brand) وindex.html والبيان يحملون القيمة نفسها، وorbit-model نسخة خادمية فيكتبها حرفاً: اختبار no-legacy-root-name يحرسها */
export const TOP_NAME = 'Value';
/* الاسم داخل جملة نصّية (بلا HTML): بعده علامة اتجاه (U+200F) كي لا يقفز رقم يلي الفاصلة إلى يمين الاسم اللاتيني («تنتظر Value، 15 مهمة») */
export const TOP_SAY = TOP_NAME + '\u200F';
/* الاسم السابق: للمطابقة في نص قديم فقط («مهمة لمنظومة قيمة: …»)، ولا يُعرض */
export const TOP_NAME_WAS = 'منظومة قيمة';
const S = (v) => (v == null ? '' : String(v));

/* اسم المسار من معرّف النوع أو من صف المحفظة («نمو») */
export function trackLabel(pfOrKind, opts) {
  if (!pfOrKind) return '';
  const id = typeof pfOrKind === 'string' ? pfOrKind : resolvePortfolioKind(pfOrKind, opts);
  return PORTFOLIO_KINDS.find(k => k.id === id)?.label_ar || '';
}

/* «المجلس الأمناء» ← «مجلس الأمناء» (خطأ قديم في أسماء مخزنة؛ يُصحَّح عند العرض) */
const TYPO = /المجلس\s+(ال[أا]مناء)/g;
export function fixCouncilName(s) {
  const t = S(s);
  return t.includes('المجلس') ? t.replace(TYPO, 'مجلس $1') : t;
}

/* لاحقة الكيان «— منظومة» أو « · منظومة» في آخر الاسم تُحذف داخل نطاق ذلك الكيان */
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function stripOrgSuffix(name, orgName) {
  const t = S(name), o = S(orgName).trim();
  if (!o || !t.endsWith(o) || t === o) return t;
  return t.replace(new RegExp(`\\s*[—–·]\\s*${esc(o)}$`), '').trim() || t;
}

/* اسم العرض: يصحّح ويحذف لاحقة كيان النطاق. obj صف (name_ar/name) أو نص؛ scopeOrg صف كيان أو اسمه */
export function displayName(obj, scopeOrg = null) {
  const name = typeof obj === 'string' ? obj : S(obj?.name_ar ?? obj?.name);
  const org = typeof scopeOrg === 'string' ? scopeOrg : S(scopeOrg?.name_ar ?? scopeOrg?.name);
  return stripOrgSuffix(fixCouncilName(name), org);
}

/* الزوج على البطاقة: «نمو · المجلس التنفيذي»؛ وإن كان اسم المجلس يحمل المسار نفسه يكفي اسم واحد */
export function trackCouncil(track, councilName) {
  const t = S(track).trim(), c = nameText(councilName).trim();   /* اسم المجلس بالنطاق المحيط */
  if (!t) return c;
  if (!c) return t;
  return c.includes(t) ? c : `${t} · ${c}`;
}

/* الأعداد بمعدودها: «3 مسارات · 15 محفظة» */
const NOUN = { track: TRACK_NOUN, portfolio: 'portfolio', council: 'council', org: 'org', work: 'work' };
export function countsLine(parts = {}) {
  return Object.entries(parts).filter(([, n]) => n != null)
    .map(([k, n]) => count(n, NOUN[k] || k, { zero: false })).join(' · ');
}

/* ─── النطاق المحيط للعرض: escapeText يصحّح ويحذف لاحقة كيان المستوى الحالي ───
   يضبطه الموجّه عند كل رسم (app.js). null في القمة: تبقى اللاحقة لتمييز الكيانات. */
let scopeOrgName = '';
export function setDisplayScope(orgName) { scopeOrgName = S(orgName).trim(); }
export function displayScope() { return scopeOrgName; }
/* اسم سجل (كيان/مجلس/محفظة/براند) للعرض بالنطاق المحيط — للأسماء وحدها، لا للنص الحر ولا لقيم النماذج */
export function nameText(s) {
  const t = fixCouncilName(s);
  if (!scopeOrgName || !t.includes(scopeOrgName)) return t;
  /* اسم مركّب من أسماء («مفهوم — منظومة · منتج»، «مجلس › محفظة»): كل جزء يُعامل اسماً بلاحقة في آخره */
  const parts = t.split(/( · | › )/).map((x, i) => i % 2 ? x : stripOrgSuffix(x, scopeOrgName));
  if (parts.length > 2 && parts[parts.length - 1].trim() === scopeOrgName) parts.splice(-2);   /* «نمو · ‹الكيان›» ← «نمو» */
  return parts.join('');
}

/* الاسم بكلماته الدالّة وحدها (بلا «مجلس» و«ال» وفواصل وياء النسبة): للمقارنة لا للعرض */
export const bareName = (s) => String(s ?? '').replace(/[أإآ]/g, 'ا').replace(/مجلس/g, ' ').replace(/[—–\-·()]/g, ' ').split(/\s+/).map(w => w.replace(/^ال/, '').replace(/(.{4,})ي$/, '$1')).filter(Boolean).join(' ');
/* هل يقول الاسم هذا الجزء أصلاً؟ («المجلس التنفيذي — ملكة» يقول «تنفيذي» و«ملكة») */
export const saidIn = (name, part) => {
  const has = new Set(bareName(name).split(' ')), p = bareName(part).split(' ').filter(Boolean);
  return p.length > 0 && p.every(w => has.has(w));
};
