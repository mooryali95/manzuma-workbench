/**
 * scope.js (U1 «فلتر النطاق»): مصدر واحد للنطاق تقرؤه الشارة وكل الصفحات.
 * الرابط أولاً (f_o / f_c / f_pf، وصفحات التفاصيل)، ثم النطاق المحفوظ (يبقى بعد إعادة فتح المنصة).
 * المستويات: الكل ← الكيان ← المجلس (أو عدة مجالس) ← المحفظة.
 * scopeCouncilIds: المجالس الداخلة في النطاق ([] = كل المجالس)، والكيان يتسع لمجالسه.
 * لا يضيف شيئاً إلى واجهة Store العامة (مجمّدة): يقرأ store.councils وstore.full وstore.orgOf فقط.
 */
import { deriveScope } from './scope-sync.js';
import { peekScope, rememberScope } from './filters.js';
import { brandScopeCouncilIds, liveBrand as liveBrandOf } from './level-model.js';

const SCOPE_PARAMS = ['f_o', 'f_c', 'f_pf', 'f_b', 'f_e'];
const liveCouncil = (store, id) => (store?.councils || []).some(c => String(c.id) === String(id));
const liveOrg = (store, id) => (store?.orgs || []).some(o => String(o.id) === String(id));
const liveBrand = (store, id) => !!liveBrandOf(store?.full, id);
const livePf = (store, id) => (store?.full?.portfolios || []).some(p => String(p.id) === String(id) && !p.deleted_at);

export function hashRoute(hash = (typeof location !== 'undefined' ? location.hash : '')) {
  const [view, qs = ''] = String(hash || '').replace(/^#/, '').split('?');
  return { view, params: Object.fromEntries(new URLSearchParams(qs)) };
}

/* الرابط أولاً ثم المحفوظ: نفس ما يفعله parseScoped في الصفحات */
export function resolveScope(view, params = {}, store = null) {
  const s = deriveScope(view, params, store);
  if (s.label.kind !== 'all' || s.councilId) return s;
  if (SCOPE_PARAMS.some(k => k in (params || {}))) return s;   /* حقل صريح (ولو فارغاً) يعني «الكل» */
  const mem = peekScope();
  /* T4: قائمة المجالس بمستواها؛ مجلس أو محفظة باقيان في الذاكرة من صفحة أخرى لا يحصرانها (المجلس الواحد صفحته #council) */
  const list = view === 'councils';
  const pf = list ? [] : mem.pf.filter(id => livePf(store, id));
  if (pf.length === 1) return deriveScope(view, { f_pf: pf[0] }, store);
  const cs = list ? [] : mem.c.filter(id => liveCouncil(store, id));
  if (cs.length) return deriveScope(view, { f_c: cs.join(',') }, store);
  const os = mem.o.filter(id => liveOrg(store, id));
  const bs = (mem.b || []).filter(id => liveBrand(store, id));
  if (bs.length === 1) return deriveScope(view, { f_o: os.length === 1 ? os[0] : '', f_b: bs[0] }, store);
  if (os.length === 1) return deriveScope(view, { f_o: os[0] }, store);
  return s;
}

/* V1: معاملات النطاق الفعلية: الرابط إن حمل حقلاً منها، وإلا المحفوظ (لاشتقاق المستوى) */
export function effectiveParams(params = {}) {
  const has = (k) => k in (params || {});
  /* S2: رابط بفلتر مجلس/محفظة وحده (f_c/f_pf بلا f_o/f_b) لا يُسقط الكيان المحفوظ؛ urlLevel يتحقق أن المجلس منه (_memO) */
  if ((params.f_c || params.f_pf) && !has('f_o') && !has('f_b')) {   /* f_c= الفارغ يبقى «الكل» صريحاً */
    const mem = peekScope();
    const out = { ...params };
    if (mem.o.length) { out.f_o = mem.o.join(','); out._memO = '1'; }
    if (mem.b?.length) out.f_b = mem.b.join(',');
    return out;
  }
  if (SCOPE_PARAMS.some(has)) return params || {};
  const mem = peekScope();
  const out = { ...(params || {}) };
  if (mem.o.length) out.f_o = mem.o.join(',');
  if (mem.b?.length) out.f_b = mem.b.join(',');
  if (mem.c.length) out.f_c = mem.c.join(',');
  if (mem.pf.length) out.f_pf = mem.pf.join(',');
  return out;
}

export function currentScope(store, hash) {
  const { view, params } = hashRoute(hash);
  return resolveScope(view, params, store);
}

/* المجالس الداخلة في النطاق: [] ⇒ كل المجالس */
export function scopeCouncilIds(store, scope = currentScope(store)) {
  if (scope.councilIds?.length) return scope.councilIds.map(String);
  /* V1: البراند ← مجالسه (brand_id، موطنه، أعماله الموسومة) */
  if (scope.brandId) {
    const ids = brandScopeCouncilIds(store?.full, scope.brandId, scope.orgId).filter(id => (store?.councils || []).some(c => String(c.id) === id));
    return ids.length ? ids : ['__none__'];
  }
  if (scope.orgId) {
    const ids = (store?.councils || []).filter(c => String(store.orgOf?.(c.id)?.id ?? c.org_id ?? '') === String(scope.orgId)).map(c => String(c.id));
    return ids.length ? ids : ['__none__'];
  }
  return [];
}
export function councilInScope(store, councilId, ids = scopeCouncilIds(store)) {
  return !ids.length || ids.includes(String(councilId));
}

/* الخطوة إلى الأعلى (زر ✕ في الشارة): محفظة ← مجلس ← كيان ← الكل */
export function parentScope(store, scope = currentScope(store)) {
  const k = scope.label?.kind;
  if (k === 'portfolio' && scope.councilId) return { c: [String(scope.councilId)] };
  if ((k === 'council' || k === 'councils') && scope.orgId && k === 'council') return { o: [String(scope.orgId)] };
  return {};
}

/* الكتابة الوحيدة للنطاق: تتابع تنازلي (الأعلى يمسح ما تحته) ثم تحفظه، وتعيد معاملات الرابط */
export function setScope(store, patch = {}) {
  const o = (patch.o || []).filter(Boolean).map(String), c = (patch.c || []).map(String), pf = (patch.pf || []).map(String), b = (patch.b || []).filter(Boolean).map(String);
  let next;
  if (pf.length) {
    const p = (store?.full?.portfolios || []).find(x => String(x.id) === pf[0]);
    next = { o: [], c: p?.council_id ? [String(p.council_id)] : [], pf: [pf[0]], b: [], e: [] };
  } else if (c.length) next = { o: [], c, pf: [], b: [], e: [] };
  else if (b.length) {   /* V1: البراند تحت كيانه */
    const br = (store?.full?.brands || []).find(x => String(x.id) === b[0]);
    next = { o: o.length ? o : br?.org_id ? [String(br.org_id)] : [], c: [], pf: [], b: [b[0]], e: [] };
  } else if (o.length) next = { o, c: [], pf: [], b: [], e: [] };
  else next = { o: [], c: [], pf: [], b: [], e: [] };
  rememberScope(next);
  return { f_o: next.o.join(','), f_c: next.c.join(','), f_pf: next.pf.join(','), f_b: next.b.join(',') };
}
