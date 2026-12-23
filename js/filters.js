/**
 * filters.js  (v6.13)
 * فلترة موحّدة للشجرة والمدار والمصفوفة.
 *   داخل الفلتر الواحد: «أو» (منظومة أو رواد)
 *   بين الفلاتر:        «و»  (من هذين المجلسين، ويحمل هذا البراند)
 * الفلتر يُحفظ في الرابط فيُشارَك: f_o, f_c, f_pf, f_b, f_e, f_k, f_s, q
 * v6.71: f_o = الكيان (Entity)؛ بلا f_c تُشتق مجالسه في الذاكرة (f.c) ولا تُكتب في الرابط.
 */

import { pathOf, todayISO, workBrand } from './tasks-model.js';
import { normalizeAr } from './tasks-match.js';
import { renderFilterPanel } from './components/filter-panel.js';
import { visibleOrg } from './components/board-context.js';
import { healthOfItem } from './health-model.js';
import { tagStats, matchesTags, tagsOn } from './tags-model.js';   /* C3 */
import { prefs, sessionPrefs, isObject } from './prefs.js';
import { parseContext, contextParams, hasContextParams, normCtx, isDefaultCtx, TAG_KEYS as CTX_TAGS } from './context-model.js';   /* R3 */

export const FIELDS = {
  o:  { param: 'f_o',  label: 'الكيان' },   /* v6.71 */
  c:  { param: 'f_c',  label: 'المجلس' },
  pf: { param: 'f_pf', label: 'المحفظة' },
  b:  { param: 'f_b',  label: 'البراند' },
  e:  { param: 'f_e',  label: 'الجهة' },
  k:  { param: 'f_k',  label: 'النوع' },
  s:  { param: 'f_s',  label: 'الحالة' },
  tg: { param: 'tg',   label: 'وسم حر' }   /* C3: الوسوم الحرة (فلتر صفحة «كل المحافظ»، لا وسم سياق) */
};
const KINDS = [{ id: 'product', name: 'منتج' }, { id: 'initiative', name: 'مبادرة' }, { id: 'project', name: 'مشروع' }];
/* v6.56: «معرّض للخطر» خيار مستقل؛ 'plan' (بخطة) يبقى للتوافق ويشمل المعرّض وعلى المسار */
const STATUSES = [{ id: 'late', name: 'متأخر' }, { id: 'at_risk', name: 'معرّض للخطر' }, { id: 'plan', name: 'بخطة' }, { id: 'noplan', name: 'بلا خطة' }, { id: 'paused', name: 'موقوف' }];

const FH = new Set(['late', 'risk', 'need', 'ok', 'noplan', 'paused']);   /* L5: مرآة PULSE_LIST_KEYS في cockpit-model.js */
export function parseFilters(params = {}) {
  const f = { q: String(params.q || '').trim(), arch: String(params.arch || '') === '1' };   /* v6.64: «يشمل المؤرشف» */
  for (const [k, d] of Object.entries(FIELDS)) f[k] = params[d.param] ? String(params[d.param]).split(',').filter(Boolean) : [];
  if (FH.has(String(params.fh || ''))) f.fh = String(params.fh);   /* L5: قائمة رقم «نظرة» (late|risk|need) */
  return f;
}
export function serializeFilters(f) {
  const out = {};
  for (const [k, d] of Object.entries(FIELDS)) if (f[k]?.length && !(k === 'c' && f._cFromO)) out[d.param] = f[k].join(',');
  if (f.q) out.q = f.q;
  if (f.arch) out.arch = '1';
  if (f.fh) out.fh = f.fh;
  return out;
}
export const activeCount = (f) => Object.keys(FIELDS).reduce((a, k) => a + (f[k]?.length && !(k === 'c' && f._cFromO) ? 1 : 0), 0) + (f.q ? 1 : 0);

/* حالة العنصر — v6.56: من الحكم الموحّد healthOfItem (فجوة الخطة + الحرجة المتأخرة + المراحل المتأخرة).
   itemHealthStatus ← 'late' | 'at_risk' | 'on_track' | 'noplan' (الحكم الكامل).
   itemStatus يبقى بمعرّفاته القديمة للعرض ('late' | 'plan' | 'noplan'): المعرّض وعلى المسار ← 'plan'. */
export function itemHealthStatus(store, raw, today = todayISO()) {
  return healthOfItem(store, raw, today);
}
export function itemStatus(store, raw, today = todayISO()) {
  return legacyStatus(itemHealthStatus(store, raw, today), raw);
}
/* P1a: «بلا خطة» بالحكم الموحّد (لا خطة مربوطة ولا مراحل يدوية)، لا بغياب ربط المخطِّط وحده */
const legacyStatus = (h, raw) => h === 'late' || h === 'noplan' ? h : h === 'paused' && !raw.planner_project_id ? 'paused' : 'plan';
/* P1a: وصف حالة itemStatus للشجرة والخريطة، من مكان واحد؛ والحكم غير المعروف لا يُسقط الصفحة (بلا خطة) */
const STATUS_VIEW = { late: { cls: 'late', t: 'متأخر' }, plan: { cls: 'plan', t: 'بخطة' }, noplan: { cls: 'none', t: 'بلا خطة' }, paused: { cls: 'paused', t: 'موقوف' } };
export const statusView = (st) => STATUS_VIEW[st] || STATUS_VIEW.noplan;
/* مطابقة خيارات الحالة: 'late' و'at_risk' بالحكم الكامل، و'plan'/'noplan' بالمعرّف القديم */
export function statusMatches(sel, store, raw, today = todayISO()) {
  const h = itemHealthStatus(store, raw, today);
  return sel.includes(legacyStatus(h, raw)) || sel.includes(h);
}

/* هل العقدة (عنصر) تطابق الفلتر؟ */
export function matchItem(store, H, node, f, today) {
  const chain = pathOf(H.nodes, node.key);
  if (f.o?.length && !f._cFromO && !chain.some(n => n.level === 'council' && f.o.includes(String(store.orgOf?.(n.id)?.id ?? '')))) return false;
  if (f.c.length && !chain.some(n => n.level === 'council' && f.c.includes(String(n.id)))) return false;
  if (f.pf.length && !chain.some(n => n.level === 'portfolio' && f.pf.includes(String(n.id)))) return false;
  if (f.b.length) {
    const councilId = chain.find(n => n.level === 'council')?.id;
    const tag = workBrand(node, store.full?.councils?.find(c => c.id === councilId));
    if (tag ? !f.b.includes(String(tag)) : !chain.some(n => n.brandId && f.b.includes(String(n.brandId)))) return false;
  }
  if (f.e.length && !chain.some(n => n.entityId && f.e.includes(String(n.entityId)))) return false;
  if (f.k.length && !f.k.includes(node.kind)) return false;
  if (f.s.length && !statusMatches(f.s, store, node.raw, today)) return false;
  if (f.tg?.length && !matchesTags(node.raw, f.tg)) return false;   /* C3: يحمل كل الوسوم المختارة */
  if (f.q) {
    const q = normalizeAr(f.q);
    if (!chain.some(n => normalizeAr(n.name).includes(q))) return false;
  }
  return true;
}

/* مطابقة صف خام بلا هرم (للمدار) عبر مفتاح العنصر */
export function rawMatcher(store, f) {
  if (!activeCount(f)) return null;
  const H = store.hierarchy;
  const today = todayISO();
  const cache = new Map();
  return (raw) => {
    const id = String(raw.id);
    if (!cache.has(id)) { const n = H.nodes.get('item:' + id); cache.set(id, n ? matchItem(store, H, n, f, today) : false); }
    return cache.get(id);
  };
}

/* خيارات كل فلتر من البيانات الفعلية (مع احترام المجالس المختارة للمحافظ) */
export function filterOptions(store, f) {
  const H = store.hierarchy;
  /* v6.71: الكيانات، والمجالس والبراندات تتبع الكيان المختار */
  const orgs = (store.orgsEnabled ? store.orgs.filter(o => visibleOrg(store, o.id)) : []).map(o => ({ id: o.id, name: o.name_ar }));
  const inOrg = (cid) => !f.o?.length || f.o.includes(String(store.orgOf?.(cid)?.id ?? ''));
  const councils = H.list.filter(n => n.level === 'council' && inOrg(n.id)).map(n => ({ id: n.id, name: n.name }));
  const pfs = H.list.filter(n => n.level === 'portfolio')
    .filter(n => !f.c.length || f.c.includes(String(pathOf(H.nodes, n.key).find(x => x.level === 'council')?.id)))
    .map(n => ({ id: n.id, name: n.name, hint: pathOf(H.nodes, n.key).find(x => x.level === 'council')?.name }));
  const brands = (store.brandsEnabled ? store.brands : []).filter(b => !f.o?.length || !b.org_id || f.o.includes(String(b.org_id)))
    .map(b => ({ id: b.id, name: b.name, color: b.color || null }));
  const used = new Set(H.list.filter(n => n.entityId).map(n => String(n.entityId)));
  const ents = (store.full?.entities || []).filter(e => used.has(String(e.id)))
    .map(e => ({ id: e.id, name: e.name_ar })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
  const tg = tagsOn(store) ? tagStats(store.full || {}).map(t => ({ id: t.tag, name: `${t.tag} (${t.count})` })) : [];
  return { o: orgs, c: councils, pf: pfs, b: brands, e: ents, k: KINDS, s: STATUSES, tg };
}

/* ─── شريط الفلترة (v6.54: مكوّن واحد هو filter-panel لكل الصفحات) ─── */
/* filterBarHtml يضع حاوية فقط، وbindFilterBar يرسم فيها شريط filter-panel.
   النطاق (مجلس/محفظة/براند/جهة) يُحفظ في الرابط ويرافقك بين الصفحات (chooseScope). */
let pending = null;
export function filterBarHtml(store, f, { fields = ['o', 'c', 'pf', 'b', 'e', 'k', 's'], count = null, total = null, search = true, archived = false } = {}) {
  /* V1: الكيان والبراند هما المستوى (شريط المستوى وحده)، لا مجموعات في فلتر الصفحة */
  fields = fields.filter(k => k !== 'o' && k !== 'b');
  pending = { store, fields, count, total, search, archived };
  return '<div class="fb-host"></div>';
}

/* extra (اختياري): فلاتر خاصة بالصفحة تُدمج في الشريط نفسه
   { state:{q,sets,flags}, groups, flags, search, noun, count, total, onChange(st) } */
export function bindFilterBar(root, f, onChange, extra = null) {
  const host = root.querySelector('.fb-host');
  if (!host || !pending) return;
  const { store, fields, count, total, search, archived } = pending;
  pending = null;
  const opts = filterOptions(store, f);
  const groups = fields.filter(k => opts[k].length || f[k].length).map(k => ({
    key: k, label: FIELDS[k].label,
    options: opts[k].map(o => ({ value: String(o.id), label: o.hint ? `${o.name} · ${o.hint}` : o.name, dot: o.color || null }))
  }));
  const ex = extra?.state || null;
  const state = {
    q: ex ? ex.q || '' : f.q,
    sets: { ...(ex?.sets || {}), ...Object.fromEntries(fields.filter(k => f[k].length && !(k === 'c' && f._cFromO)).map(k => [k, [...f[k]]])) },
    flags: { ...(ex?.flags || {}), ...(archived && f.arch ? { arch: true } : {}) }
  };
  /* v6.64: «يشمل المؤرشف» مفتاح منطقي في الرابط (?arch=1): المؤرشف يظهر خافتاً */
  const archFlag = archived ? [{ key: 'arch', label: 'يشمل المؤرشف' }] : [];
  const fp = renderFilterPanel(host, {
    id: 'scope-' + (extra?.id || 'main'), state,
    scopeKeys: ['o', 'c', 'pf', 'b', 'e'],   /* N6: «مسح الفلاتر» يُبقي النطاق */
    groups: [...groups, ...(extra?.groups || [])], flags: [...(extra?.flags || []), ...archFlag],
    search: ex ? extra.search : (search ? { placeholder: 'بحث بالاسم…' } : null),
    onChange: (st) => {
      const nf = { q: ex ? f.q : (st.q || '').trim(), arch: archived ? !!st.flags.arch : !!f.arch };
      for (const k of Object.keys(FIELDS)) nf[k] = !fields.includes(k) ? (k === 'c' && f._cFromO ? [] : [...f[k]]) : st.sets[k] ? [...st.sets[k]] : [];   /* غير الظاهر يبقى كما هو */
      /* v6.71: تغيير الكيان يُسقط المجالس التي ليست منه */
      if (nf.o.join() !== (f.o || []).join() && nf.o.length) nf.c = nf.c.filter(id => nf.o.includes(String(store.orgOf?.(id)?.id ?? '')));
      if (nf.c.join() !== f.c.join()) nf.pf = nf.pf.filter(id => opts.pf.some(o => String(o.id) === id && (!nf.c.length || nf.c.includes(String(councilOfPf(store, id))))));
      if (ex) {
        const rest = Object.fromEntries(Object.entries(st.sets).filter(([k]) => !(k in FIELDS)));
        const { arch: _a, ...pageFlags } = st.flags;
        extra.onChange({ q: st.q || '', sets: rest, flags: pageFlags }, true);
      }
      chooseScope(nf, f);
      const before = location.hash;
      onChange(nf);
      /* الرابط لم يتغيّر (فلتر خاص بالصفحة، أو مسح نطاق مستعاد): أعد الرسم */
      if (location.hash === before) window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  });
  fp.setCount(extra?.count ?? count ?? 0, extra?.total ?? total, extra?.noun || (total != null ? 'item' : ''));
}
const councilOfPf = (store, id) => pathOf(store.hierarchy.nodes, 'portfolio:' + id).find(x => x.level === 'council')?.id;

/* توافق: التركيز يستعيده filter-panel بنفسه */
export function restoreSearchFocus() {}

/* ─── النطاق يرافقك بين الصفحات ───────────────────────────────── */
const SCOPE = ['o', 'c', 'pf', 'b', 'e'];
const SKEY = 'mi_scope';
/* U1: النطاق يُحفظ في localStorage فيعود عند فتح المنصة من جديد (كان sessionStorage)؛ ترحيل لمرة واحدة */
function memGet() {
  let s = tabGet() || prefs.getJSON(SKEY, null, isObject);
  if (!s) { s = sessionPrefs.getJSON(SKEY, null, isObject); if (s) prefs.setJSON(SKEY, s); }
  return s;
}
/* P1b: المستوى لكل تبويب متصفح (sessionStorage)، والمحفوظ (localStorage) يبذر التبويب الجديد فقط:
   تبويب آخر أو رابط مشارَك لا يغيّر مستوى هذا التبويب ولا المحفوظ. */
const TKEY = 'mi_scope_tab';
let tabOn = false;   /* تعمل طبقة التبويب بعد إقلاع التطبيق (bootTabScope) */
const tabGet = () => (tabOn ? sessionPrefs.getJSON(TKEY, null, isObject) : null);
const pack = (f) => Object.fromEntries(SCOPE.map(k => [k, k === 'c' && f._cFromO ? [] : (f[k] || []).map(String)]));
/* المحفوظ (localStorage) لا يكتبه إلا اختيار صريح: rememberScope (شريط المستوى، المبدّل، فتح كيان أو مجلس level-model.openedPlace)
   وchooseScope (لوحة الفلاتر). والرسم يقرأ الرابط بـnoteScope فيغيّر التبويب وحده: رابط صُحّح أو رُحّل أو فقد حقلاً
   في الرسم التالي ليس اختياراً. */
export function rememberScope(f) {
  const next = pack(f);
  if (tabOn) sessionPrefs.setJSON(TKEY, next);
  prefs.setJSON(SKEY, next);
}
/* لوحة الفلاتر: يُحفظ ما غيّره المستخدم وحده. prev ما كانت تعرضه اللوحة؛ فتصفية حالة أو بحث على رابط مشارَك
   لا تحفظ كيانه. الكيان والمجلس والمحفظة والبراند سلسلة واحدة تُحفظ معاً (لا مجلس تحت كيان آخر) */
export function chooseScope(f, prev = {}) {
  const next = pack(f), was = pack(prev);
  if (tabOn) sessionPrefs.setJSON(TKEY, next);
  const moved = (k) => next[k].join() !== was[k].join();
  const path = ['o', 'c', 'pf', 'b'].some(moved);
  if (!tabOn) { prefs.setJSON(SKEY, next); return; }
  if (!path && !moved('e')) return;
  const saved = pack(prefs.getJSON(SKEY, null, isObject) || {});
  prefs.setJSON(SKEY, { ...(path ? next : saved), e: moved('e') ? next.e : saved.e });
}
/* وسم المجلس على «كل المحافظ» هو فلتر المجلس الوحيد: تغييره يُسقط مجلس النطاق ومحفظته، ويبقى الكيان والبراند في كل طبقة كما هما */
export function dropScopeFilters() {
  const cut = (s) => ({ ...pack(s || {}), c: [], pf: [] });
  if (tabOn) sessionPrefs.setJSON(TKEY, cut(memGet()));
  const s = prefs.getJSON(SKEY, null, isObject);
  if (s) prefs.setJSON(SKEY, cut(s));
}
/* ما يقرؤه الرسم من الرابط: 'tab' (الافتراضي) سياق التبويب وحده · 'off' صفحات العمل: لا كتابة إطلاقاً.
   قبل إقلاع التطبيق لا طبقة تبويب (اختبارات الوحدة)، فالمحفوظ هو الطبقة الواحدة. */
let passive = 'tab';
export function setPassiveScope(mode) { passive = mode === 'off' ? 'off' : 'tab'; }
export function noteScope(f, mode = passive) {
  if (mode === 'off') return;
  if (tabOn) sessionPrefs.setJSON(TKEY, pack(f)); else rememberScope(f);
}
/* عند إقلاع الصفحة: التبويب المُعاد تحميله يُبقي مستواه، والجديد يبدأ من المحفوظ. يعيد true للتبويب الجديد */
export function bootTabScope(reloaded = false) {
  tabOn = true;
  if (reloaded && tabGet()) return false;
  sessionPrefs.remove(TKEY);
  sessionPrefs.remove(CTKEY);
  sessionPrefs.setJSON(TKEY, pack(peekScope()));
  sessionPrefs.setJSON(CTKEY, packCtx(peekContext()));
  return true;
}
/* v6.61: مسح النطاق المحفوظ صراحةً («الكل» = كل المجالس، لا استعادة لمجلس سابق) */
export function clearScope() { rememberScope({}); }
/* v6.61: قراءة النطاق المحفوظ دون حفظ (للشارة) */
export function peekScope() {
  const out = Object.fromEntries(SCOPE.map(k => [k, []]));
  const s = memGet();
  if (s) for (const k of SCOPE) out[k] = Array.isArray(s[k]) ? s[k].map(String) : [];
  return out;
}
/* v6.64: المجالس الحية (تُسجَّل عند الإقلاع). مجلس في الرابط أو المحفوظ لم يعد حياً (حُذف أو دُمج أو أُرشف)
   يُسقط فيعني النطاق «كل المجالس» */
let liveCouncils = null;
export function setLiveCouncils(fn) { liveCouncils = typeof fn === 'function' ? fn : null; }
function dropDeadCouncils(f) {
  if (!liveCouncils || !f.c?.length) return f;
  let ids;
  try { ids = new Set((liveCouncils() || []).map(String)); } catch { return f; }
  if (!ids.size) return f;
  f.c = f.c.filter(id => ids.has(String(id)));
  return f;
}
/* v6.71: الكيانات الحية ومجالس كل كيان (تُسجَّل عند الإقلاع) */
let orgResolver = null;
export function setOrgResolver(r) { orgResolver = r && typeof r.councils === 'function' ? r : null; }
function dropDeadOrgs(f) {
  if (!orgResolver || !f.o?.length) return f;
  let ids;
  try { ids = new Set((orgResolver.live?.() || []).map(String)); } catch { return f; }
  if (ids.size) f.o = f.o.filter(id => ids.has(String(id)));
  return f;
}
/* الكيان بلا مجلس صريح ⇒ f.c = مجالس الكيان (في الذاكرة فقط؛ _cFromO يمنع كتابتها في الرابط) */
function deriveOrgCouncils(f) {
  delete f._cFromO;
  if (f.c?.length || !orgResolver) return f;
  /* V1: مستوى البراند ← مجالسه (في الذاكرة فقط كالكيان) */
  if (f.b?.length === 1 && typeof orgResolver.brandCouncils === 'function') {
    const bc = (orgResolver.brandCouncils(f.b[0], f.o?.length === 1 ? f.o[0] : null) || []).map(String);
    f.c = bc.length ? bc : ['__none__'];
    Object.defineProperty(f, '_cFromO', { value: true, enumerable: false, configurable: true });
    return f;
  }
  if (!f.o?.length) return f;
  const ids = [...new Set(f.o.flatMap(o => (orgResolver.councils(o) || []).map(String)))];
  f.c = ids.length ? ids : ['__none__'];
  Object.defineProperty(f, '_cFromO', { value: true, enumerable: false, configurable: true });
  return f;
}
/* إن جاء الرابط بلا أي فلتر: يُستعاد آخر نطاق اخترته؛ وإن جاء بفلتر: يُحفظ هو */
/* R6: على «كل المحافظ» وسم السياق xc فلتر المجلس الوحيد: مجلس النطاق (المحفوظ أو من الرابط) لا يُطبَّق ولا يُكتب،
   ويبقى المحفوظ كما هو للصفحات الأخرى؛ مجالس الكيان/البراند تُشتق كالعادة */
export function parseBoardScoped(params = {}) {
  const f = parseScopedRaw(params);
  f.c = [];
  return deriveOrgCouncils(f);
}
export function parseScoped(params = {}) {
  if (params && 'o' in params && !('f_o' in params)) params = { ...params, f_o: params.o };   /* #org?o= */
  return deriveOrgCouncils(parseScopedRaw(params));
}
function parseScopedRaw(params = {}) {
  const f = dropDeadOrgs(dropDeadCouncils(parseFilters(params)));
  /* v6.55: النطاق صريح فقط إن حمل الرابط حقلاً من حقوله؛ رابط بحالة أو بحث وحده لا يمحو النطاق المحفوظ */
  /* v6.61: حقل فارغ (f_c=) صريح أيضاً: يعني «الكل» ويمسح المحفوظ */
  const explicit = SCOPE.some(k => FIELDS[k].param in params);
  if (explicit) { noteScope(f); return f; }
  const s = memGet();
  if (s) for (const k of SCOPE) f[k] = Array.isArray(s[k]) ? s[k].map(String) : [];
  return dropDeadOrgs(dropDeadCouncils(f));
}

/* ─── R3 «شريط السياق»: الفترة والوسوم ترافقك بين الصفحات كالنطاق ───
   الرابط أولاً (per/xk/xc/xs/xt)؛ رابط بلا أي منها يستعيد آخر سياق اخترته.
   كالمستوى (P1b): لكل تبويب متصفح سياقه، والمحفوظ يبذر التبويب الجديد فقط، فرابط مشارَك في تبويب لا يغيّر سياق غيره. */
const CKEY = 'mi_ctx', CTKEY = 'mi_ctx_tab';
/* الفترة الافتراضية تُحفظ «افتراضية» (فارغة) لا بربعها: اختيار الربع الحالي صراحةً = «الحالي»، فيتبع الربع التالي ولا يعلق */
const packCtx = (ctx) => { const c = normCtx(ctx); return { v: 2, per: c.per, tags: Object.fromEntries(CTX_TAGS.map(k => [k, [...(c.tags?.[k] || [])].map(String)])) }; };
/* محفوظ قديم بلا v كُتب في الربع الرابع 2026 (صدر الشريط فيه): q4 فيه هي الافتراضي وقتها لا اختياراً */
function readCtx(s) {
  const tags = Object.fromEntries(CTX_TAGS.map(k => [k, Array.isArray(s?.tags?.[k]) ? s.tags[k].map(String) : []]));
  const per = typeof s?.per === 'string' && !(s.per === 'q4' && !s.v) ? s.per : '';
  return normCtx({ per, tags });
}
const savedCtx = () => readCtx(prefs.getJSON(CKEY, null, isObject));
/* الاختيار الصريح (شريط السياق وشارته): التبويب كما اختير، والمحفوظ بما تغيّر وحده؛ فوسم يُختار على رابط مشارَك
   لا يحفظ فترة الرابط. ومسح السياق كله يمسح المحفوظ كله. ووسم المجلس لا يُحفظ وكيان التبويب غير الكيان المحفوظ. */
export function rememberContext(ctx) {
  const next = packCtx(ctx), prev = packCtx(peekContext()), out = packCtx(savedCtx());
  if (isDefaultCtx(next) || !tabOn) Object.assign(out, next);
  else {
    if (next.per !== prev.per) out.per = next.per;
    const lv = (s) => JSON.stringify([s?.o || [], s?.b || []]);
    const sameLv = lv(pack(memGet() || {})) === lv(pack(prefs.getJSON(SKEY, null, isObject) || {}));
    for (const k of CTX_TAGS) if (next.tags[k].join() !== prev.tags[k].join() && (k !== 'c' || sameLv || !next.tags.c.length)) out.tags[k] = next.tags[k];
  }
  if (tabOn) sessionPrefs.setJSON(CTKEY, next);
  prefs.setJSON(CKEY, out);
}
/* ما يقرؤه الرسم من الرابط: سياق التبويب وحده (ومنه صفحة المحفظة) */
export function noteContext(ctx) {
  if (tabOn) sessionPrefs.setJSON(CTKEY, packCtx(ctx)); else prefs.setJSON(CKEY, packCtx(ctx));
}
/* R6: إسقاط وسم المجلس من السياق (الصعود من المجلس إلى الكيان/الكل على «كل المحافظ»)؛ وبقيته كما هي في كل طبقة */
export function dropContextCouncil() {
  const cut = (c) => packCtx({ ...c, tags: { ...c.tags, c: [] } });
  const c = peekContext(), s = savedCtx();
  if (tabOn && c.tags.c.length) sessionPrefs.setJSON(CTKEY, cut(c));
  if (s.tags.c.length) prefs.setJSON(CKEY, cut(s));
}
export function peekContext() {
  const t = tabOn && sessionPrefs.getJSON(CTKEY, null, isObject);
  return t ? readCtx(t) : savedCtx();
}
export function parseScopedContext(params = {}) {
  if (hasContextParams(params)) { const c = normCtx(parseContext(params)); noteContext(c); return { ctx: c, restored: false }; }
  const mem = parseContext(contextParams(peekContext()));
  return { ctx: mem, restored: !!(mem.per || CTX_TAGS.some(k => mem.tags[k].length)) };
}
