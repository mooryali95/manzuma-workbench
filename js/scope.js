/**
 * scope.js (U1 «فلتر النطاق»): مصدر واحد للنطاق تقرؤه الشارة وكل الصفحات.
 * الرابط أولاً (f_o / f_c / f_pf، وصفحات التفاصيل)، ثم النطاق المحفوظ (يبقى بعد إعادة فتح المنصة).
 * المستويات: الكل ← الكيان ← المجلس (أو عدة مجالس) ← المحفظة.
 * scopeCouncilIds: المجالس الداخلة في النطاق ([] = كل المجالس)، والكيان يتسع لمجالسه.
 * لا يضيف شيئاً إلى واجهة Store العامة (مجمّدة): يقرأ store.councils وstore.full وstore.orgOf فقط.
 */
import { deriveScope } from './scope-sync.js';
import { peekScope, rememberScope } from './filters.js';

const SCOPE_PARAMS = ['f_o', 'f_c', 'f_pf', 'f_b', 'f_e'];
const liveCouncil = (store, id) => (store?.councils || []).some(c => String(c.id) === String(id));
const liveOrg = (store, id) => (store?.orgs || []).some(o => String(o.id) === String(id));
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
  const pf = mem.pf.filter(id => livePf(store, id));
  if (pf.length === 1) return deriveScope(view, { f_pf: pf[0] }, store);
  const cs = mem.c.filter(id => liveCouncil(store, id));
  if (cs.length) return deriveScope(view, { f_c: cs.join(',') }, store);
  const os = mem.o.filter(id => liveOrg(store, id));
  if (os.length === 1) return deriveScope(view, { f_o: os[0] }, store);
  return s;
}

export function currentScope(store, hash) {
  const { view, params } = hashRoute(hash);
  return resolveScope(view, params, store);
}

/* المجالس الداخلة في النطاق: [] ⇒ كل المجالس */
export function scopeCouncilIds(store, scope = currentScope(store)) {
  if (scope.councilIds?.length) return scope.councilIds.map(String);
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
  const o = (patch.o || []).map(String), c = (patch.c || []).map(String), pf = (patch.pf || []).map(String);
  let next;
  if (pf.length) {
    const p = (store?.full?.portfolios || []).find(x => String(x.id) === pf[0]);
    next = { o: [], c: p?.council_id ? [String(p.council_id)] : [], pf: [pf[0]], b: [], e: [] };
  } else if (c.length) next = { o: [], c, pf: [], b: [], e: [] };
  else if (o.length) next = { o, c: [], pf: [], b: [], e: [] };
  else next = { o: [], c: [], pf: [], b: [], e: [] };
  rememberScope(next);
  return { f_o: next.o.join(','), f_c: next.c.join(','), f_pf: next.pf.join(',') };
}
