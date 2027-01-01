/**
 * context-model.js (R3 «شريط السياق»)
 * السياق الواحد للصفحات المشتركة (نظرة، المحافظ، المجالس، الخطة، اليوم) في الوضعين: فترة ووسوم.
 * الرابط:
 *   per  الفترة: y2027 | q1..q4 | m | cycle:<id>  (الافتراضي بلا per = الربع الحالي بتوقيت الرياض)
 *        وper= الفارغ صريح: «الربع الحالي» أياً كان يوم الفتح (روابط الأرقام)، كما أن f_o= الفارغ يعني القمة.
 *        الربع الحالي لا يُكتب ولا يُحفظ برقمه (q4) فلا يعلق عليه المستخدم بعد تغيّر الربع.
 *   xk   نوع المحفظة (founding,growth,vision)   xc  المجلس (معرّفات)
 *   xs   الحالة (on_track,at_risk,late,paused)  xt  نوع العمل (product,initiative,project)
 * مفاتيح جديدة لا تتعارض مع q/qt ولا مفاتيح اللوحة bl/bk/bs/bh/bq ولا f_*.
 * المرشّح النشط: app.js يضبطه لكل عرض (setActiveFilter)، وvisibleWorks وboard-model يطبّقانه،
 * فتعدّ كل الصفحات والأرقام الكبرى من المصدر نفسه. دوال نقية بلا DOM.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { periodRange, currentPer, riyadhToday, riyadhDay, MONTHS } from './dates.js';
import { resolveHome } from './hierarchy-model.js';
import { resolveKind, PORTFOLIO_KINDS } from './kind-model.js';
import { isDone } from './metrics.js';
import { isClosed } from './close-model.js';   /* D1: المغلق رسمياً منجز */

const S = (v) => (v == null ? '' : String(v));

export const PER_KEY = 'per';
export const TAGS = {
  k: { param: 'xk', label: 'المحفظة', options: PORTFOLIO_KINDS.map(k => ({ id: k.id, name: k.label_ar })) },
  c: { param: 'xc', label: 'المجلس', options: null },   /* من البيانات */
  s: { param: 'xs', label: 'الحالة', options: [{ id: 'on_track', name: 'على المسار' }, { id: 'at_risk', name: 'معرّض' }, { id: 'late', name: 'متأخر' }, { id: 'paused', name: 'موقوف' }] },
  t: { param: 'xt', label: 'النوع', options: [{ id: 'product', name: 'منتج' }, { id: 'initiative', name: 'مبادرة' }, { id: 'project', name: 'مشروع' }] }
};
export const TAG_KEYS = Object.keys(TAGS);
export const CTX_PARAMS = [PER_KEY, ...TAG_KEYS.map(k => TAGS[k].param)];
const PER_RX = /^(y\d{4}|q[1-4]|m|cycle:.+)$/;

export function parseContext(params = {}) {
  const per = PER_RX.test(S(params[PER_KEY])) ? S(params[PER_KEY]) : '';
  const tags = {};
  for (const k of TAG_KEYS) {
    const allowed = TAGS[k].options ? new Set(TAGS[k].options.map(o => o.id)) : null;
    tags[k] = S(params[TAGS[k].param]).split(',').filter(v => v && (!allowed || allowed.has(v)));
  }
  return { per, tags };
}
/* هل في الرابط حقل سياق صريح؟ (خارج الصفحات المشتركة يُطبَّق السياق عندها فقط، كقائمة رقم «نظرة») */
export const hasContextParams = (params = {}) => PER_KEY in (params || {}) || CTX_PARAMS.some(k => S(params[k]) !== '');
/* السياق الافتراضي: بلا وسوم وبالربع الحالي. الأسهم والأختام (الاتجاه) لا تُحسب إلا عليه */
export const isDefaultCtx = (ctx, now = Date.now()) => !ctx || (!ctx.per || ctx.per === currentPer(now)) && TAG_KEYS.every(k => !(ctx.tags?.[k]?.length));
export const tagCount = (ctx) => TAG_KEYS.reduce((a, k) => a + (ctx?.tags?.[k]?.length || 0), 0);

/* معاملات الرابط للسياق. perDefault: الفترة الافتراضية تُكتب صراحةً «per=» (روابط الأرقام الكبرى)، لا بربعها الحالي */
export function contextParams(ctx, { now = Date.now(), perDefault = false } = {}) {
  const out = {};
  const { per } = normCtx(ctx, now);
  if (per || perDefault) out[PER_KEY] = per;
  for (const k of TAG_KEYS) if (ctx?.tags?.[k]?.length) out[TAGS[k].param] = ctx.tags[k].join(',');
  return out;
}
/* يضيف السياق إلى رابط hash («#structure?fh=late») دون أن يمس بقية معاملاته.
   الفترة تُكتب دائماً (والافتراضية per= الفارغ): صفحات الأرقام لا تطبّق إلا السياق الصريح في رابطها */
export function withCtx(href, ctx, opts = {}) {
  const [path, qs = ''] = S(href).split('?');
  const q = new URLSearchParams(qs);
  for (const k of CTX_PARAMS) q.delete(k);
  for (const [k, v] of Object.entries(contextParams(ctx, { perDefault: true, ...opts }))) q.set(k, v);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/* دورات المجالس (wb_council_terms، الحوكمة v6_106): المخطَّطة والنشطة والمغلقة ذات البداية */
const TERM_STATE = { planned: 'مخطَّطة', active: 'نشطة', closed: 'مغلقة' };
export function cycleOptions(full = {}) {
  const cname = new Map((full.councils || []).map(c => [S(c.id), fixCouncilName(c.name_ar || c.name || S(c.id))]));
  return (full.council_terms || []).filter(t => t && !t.deleted_at && t.starts_on && cname.has(S(t.council_id)))
    .map(t => ({ id: S(t.id), from: S(t.starts_on).slice(0, 10), to: t.ends_on ? S(t.ends_on).slice(0, 10) : null,
      label: `دورة ${cname.get(S(t.council_id))} (${TERM_STATE[t.state] || ''})`.replace(' ()', '') }))
    .sort((a, b) => b.from.localeCompare(a.from));
}
export const ctxRange = (ctx, full = {}, now = Date.now()) => periodRange(ctx?.per, now, { cycles: cycleOptions(full) });

/* خيارات الفترة للرقاقة: الأرباع الأربعة، الشهر، 2027، ودورات المجالس إن وُجدت */
export function periodOptions(full = {}, now = Date.now()) {
  const y = riyadhToday(now).slice(0, 4), mo = Number(riyadhToday(now).slice(5, 7));
  return [
    ...['q1', 'q2', 'q3', 'q4'].map(q => ({ id: q, label: periodRange(q, now).label })),
    { id: 'm', label: `${MONTHS[mo - 1]} ${y}` },
    { id: 'y2027', label: '2027' },
    ...cycleOptions(full).map(c => ({ id: 'cycle:' + c.id, label: c.label, cycle: true }))
  ];
}

/* مدى العمل من مراحله ومعالمه (project_phases): أقدم بداية وآخر نهاية؛ بلا تواريخ ← null */
/* الفهرس يُبنى لكل مرشّح (ctxPredicate) لا يُخزَّن على المصفوفة، فلا يتقادم إن عُدّلت المراحل في مكانها */
function spanIndex(full) {
  const arr = full.project_phases || [];
  const ix = new Map();
  for (const p of arr) {
    if (!p || p.deleted_at) continue;
    const a = S(p.start_date || p.end_date).slice(0, 10), b = S(p.end_date || p.start_date).slice(0, 10);
    if (!a) continue;
    const k = S(p.item_id), cur = ix.get(k);
    ix.set(k, cur ? { from: a < cur.from ? a : cur.from, to: b > cur.to ? b : cur.to } : { from: a, to: b });
  }
  return ix;
}
export const workSpan = (full, raw, ix = spanIndex(full || {})) => ix.get(S(raw?.id)) || null;
/* العمل داخل الفترة: بلا تواريخ يبقى (لا يُسقط ما لا نعرف موعده)، ومداه يتقاطع معها،
   أو انتهى موعده قبلها وما زال مفتوحاً (المتأخر يُحمل إلى الفترة اللاحقة ولا يختفي) */
export function spanInPeriod(full, raw, range, today = riyadhToday(), ix) {
  const sp = workSpan(full, raw, ix);
  if (!sp) return true;
  if (sp.from <= range.to && sp.to >= range.from) return true;
  /* يُحمل المتأخر المفتوح وحده؛ المنجز الذي انتهى قبل الفترة خارجها */
  return sp.to < range.from && sp.to < today && !isDone(raw?.status) && !isClosed(raw);
}
/* والمغلق رسمياً ينتمي أيضاً إلى الفترة التي فيها يوم إغلاقه بتوقيت الرياض، ولو انتهت مراحله قبلها.
   «المكتمل» بالحالة بلا closed_at لا يُعرف يوم إغلاقه، فيبقى بمداه وحده */
export function workInPeriod(full, raw, range, today = riyadhToday(), ix) {
  if (spanInPeriod(full, raw, range, today, ix)) return true;
  const day = isClosed(raw) ? riyadhDay(raw.closed_at) : '';
  return !!day && day >= range.from && day <= range.to;
}

const ITEM_KIND = { products: 'product', initiatives: 'initiative', projects: 'project' };
const KINDS = new WeakMap();
export function workType(full, raw) {
  const t = S(raw?.entity_type);
  if (TAGS.t.options.some(o => o.id === t)) return t;
  let ix = KINDS.get(full);
  if (!ix) { ix = new Map(); for (const [tb, k] of Object.entries(ITEM_KIND)) for (const r of full?.[tb] || []) ix.set(S(r.id), k); KINDS.set(full, ix); }
  return ix.get(S(raw?.id)) || '';
}
export function workPortfolioKind(full, raw, kinds = full?.portfolio_kinds || []) {
  const h = resolveHome(raw, full);
  const pf = h.portfolioId != null ? (full.portfolios || []).find(p => S(p.id) === S(h.portfolioId)) : null;
  if (!pf) return '';
  const council = (full.councils || []).find(c => S(c.id) === S(pf.council_id));
  return resolveKind('portfolio', pf, { kinds: (kinds || []).filter(k => !k.deleted_at), council }) || '';
}

/* المرشّح الواحد: (raw) → bool. verdict(raw) للحالة (verdictOf من health-model يمرّره المستدعي)
   fn للعدّ بمدى المراحل وحده: المدار وخريطة الشبكة ومؤشرات المجالس تمرّر به المنجز أيضاً، فلا يتحرك رقم فيها بيوم إغلاق.
   fn.finished لقوائم المنجز («المكتملة (n)» والمؤرشفة): يزيد عليه يوم الإغلاق. وللعمل الحي هما سواء */
export function ctxPredicate(full = {}, ctx = {}, { verdict = null, now = Date.now(), today = riyadhToday(now) } = {}) {
  const range = ctxRange(ctx, full, now);
  const T = ctx.tags || {};
  const sets = Object.fromEntries(TAG_KEYS.map(k => [k, new Set((T[k] || []).map(S))]));
  const ix = spanIndex(full);
  const test = (inPer) => (raw) => {
    if (!raw) return false;
    if (!inPer(full, raw, range, today, ix)) return false;
    if (sets.t.size && !sets.t.has(workType(full, raw))) return false;
    if (sets.c.size && !sets.c.has(S(resolveHome(raw, full).councilId))) return false;
    if (sets.k.size && !sets.k.has(workPortfolioKind(full, raw))) return false;
    if (sets.s.size) { const v = verdict ? verdict(raw) : ''; if (!sets.s.has(S(v))) return false; }
    return true;
  };
  const fn = test(spanInPeriod);
  fn.finished = test(workInPeriod);
  fn.range = range;
  fn.ctx = ctx;
  return fn;
}

/* سطر الملخص: «الربع الرابع 2026 · نمو · متأخر» */
export function ctxSummary(ctx = {}, full = {}, now = Date.now()) {
  const parts = [ctxRange(ctx, full, now).label];
  const cname = new Map((full.councils || []).map(c => [S(c.id), fixCouncilName(c.name_ar || c.name || S(c.id))]));
  for (const k of ['k', 'c', 's', 't']) for (const v of ctx.tags?.[k] || []) {
    parts.push(k === 'c' ? (cname.get(S(v)) || v) : (TAGS[k].options.find(o => o.id === v)?.name || v));
  }
  return parts.join(' · ');
}

/* ─── المرشّح النشط للعرض الحالي (يضبطه app.js قبل الرسم) ─── */
let ACTIVE = null;
export function setActiveFilter(fn) { ACTIVE = typeof fn === 'function' ? fn : null; }
export const activeFilter = () => ACTIVE;
/* المرشّح لقوائم المنجز والمؤرشف (يزيد يوم الإغلاق)؛ مرشّح بلا finished أو بلا مرشّح كما هو */
export const finishedFilter = (fn = ACTIVE) => fn?.finished || fn;
/* P1a: الطريق الواحد لروابط الأرقام: كل رابط رقم صحة أو حكم يمر من هنا فيحمل سياق الصفحة (الفترة والوسوم)،
   فعدد صفوف القائمة التي يفتحها = الرقم. بلا سياق نشط يبقى الرابط كما هو */
export const ctxHref = (href) => (ACTIVE?.ctx && href ? withCtx(href, ACTIVE.ctx) : href);
/* «لا أعمال»: بسياق نشط قد تكون أعماله خارج الفترة (السنة القادمة)، فلا يُقال «بعد» */
export const emptyScopeText = () => (isTagged() ? 'لا أعمال تطابق الفلتر في هذا النطاق' : ACTIVE?.ctx ? 'لا أعمال في هذا النطاق ضمن الفترة المختارة' : 'لا أعمال في هذا النطاق بعد');
/* هل على الصفحة وسوم نشطة؟ (الحكم عندها «ضمن الفلتر»؛ الفترة وحدها ليست فلتراً) */
export const isTagged = () => tagCount(ACTIVE?.ctx) > 0;
/* الفترة الحالية المكتوبة صراحة = الافتراضية: لا تُحفظ فلا تتقادم مع الربع التالي */
export const normCtx = (ctx, now = Date.now()) => ({ per: ctx?.per && ctx.per !== currentPer(now) ? ctx.per : '', tags: ctx?.tags || {} });
/* المجالس المختارة بوسم المجلس (null = بلا وسم): كيان بلا مجلس مختار «خارج الفلتر» لا «على المسار» */
export const taggedCouncils = () => { const c = ACTIVE?.ctx?.tags?.c || []; return c.length ? new Set(c.map(S)) : null; };
export function orgsInFilter(full = {}) {
  const cs = taggedCouncils();
  return cs && new Set((full.councils || []).filter(c => cs.has(S(c.id))).map(c => S(c.org_id)));
}

/* المهمة داخل الفترة: بلا موعد تبقى، وموعدها فيها، أو متأخرة مفتوحة (تُحمل كالعمل) */
export function taskInPeriod(t, range, today = riyadhToday()) {
  if (!range) return true;
  const d = S(t?.due_date).slice(0, 10);
  if (!d) return true;
  if (d >= range.from && d <= range.to) return true;
  return !t.done && d < today && d < range.from;
}

/* الروابط القديمة: f_k (نوع العمل) ← xt، وf_s (الحالة) ← xs: late/at_risk كما هما، و«بخطة» (plan) ← على المسار + معرّض.
   «بلا خطة» (noplan) لا وسم له فيُسقط. يعيد معاملات جديدة أو null إن لم يكن شيء.
   (فلتر المجلس القديم على #board في migrateBoardCouncil أدناه) */
export function migrateLegacyTags(params = {}) {
  if (!('f_k' in params) && !('f_s' in params)) return null;
  const out = { ...params };
  const add = (key, vals) => { const cur = S(out[key]).split(',').filter(Boolean); const v = [...new Set([...cur, ...vals])]; if (v.length) out[key] = v.join(','); };
  const k = S(params.f_k).split(',').filter(v => TAGS.t.options.some(o => o.id === v));
  const s = S(params.f_s).split(',').flatMap(v => v === 'plan' ? ['on_track', 'at_risk'] : ['late', 'at_risk', 'paused'].includes(v) ? [v] : []);
  delete out.f_k; delete out.f_s;
  add('xt', k); add('xs', s);
  return out;
}

/* R6: على «كل المحافظ» (#board) فلتر المجلس وسم السياق xc وحده (رقائق f_c أُزيلت).
   رابط #board بـf_c (قديم، أو من المبدّل/الشارة/الخريطة) يُنقل: f_c=X ← وسم المجلس X بدل وسم المجلس السابق،
   وf_c= الفارغ («كل المجالس» صراحة) ← بلا وسم مجلس. بقية السياق (الفترة والوسوم الأخرى) من الرابط إن حمله وإلا من المحفوظ (base).
   وفي غير #board يبقى f_c نطاقاً حقيقياً للصفحة (المجالس، البناء، المدار…). يعيد { params, ctx } أو null */
export function migrateBoardCouncil(params = {}, base = { per: '', tags: {} }) {
  if (!('f_c' in params)) return null;
  const from = hasContextParams(params) ? parseContext(params) : (base || { per: '', tags: {} });
  const ctx = { per: from.per || '', tags: { ...(from.tags || {}), c: S(params.f_c).split(',').filter(Boolean) } };
  const out = { ...params };
  delete out.f_c;
  for (const k of CTX_PARAMS) delete out[k];
  return { params: { ...out, ...contextParams(ctx) }, ctx };
}
