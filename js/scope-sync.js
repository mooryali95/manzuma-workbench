/**
 * scope-sync.js  (v6.60)
 * اشتقاق النطاق من الرابط في نقطة واحدة: المجلس والمحفظة ونص الشارة.
 * القاعدة الواحدة (v6.61): الرابط هو مصدر النطاق. بلا f_c/pf ⇒ «الكل» = كل المجالس في كل صفحة،
 * و f_c=X ⇒ مجلس X فقط. store.councilId يُزامَن من الرابط للكتابة فقط، ولا يضيّق صفحات البيانات.
 * «كل المحافظ» في المبدّل أو شريحة «الكل» تمسح النطاق المحفوظ (clearScope) فلا يعود مجلس قديم.
 * وحدة نقية بلا DOM (مختبرة). store يكفي فيه: councils, full, councilOfNode, inScope, currentCouncil.
 */

import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { liveBrand, listValue } from './level-model.js';

/**
 * v6.64: رابط قديم بمجلس لم يعد حياً (حُذف، دُمج، أُرشف) ← معاملات بلا ذلك المجلس.
 * يعيد { params, changed }؛ changed=true ⇒ يُعاد كتابة الرابط (replaceState) ويُنبَّه مرة: «عُرضت كل المجالس».
 */
export function dropStaleCouncil(view, params = {}, store = null) {
  const councils = store?.councils;
  if (!councils?.length) return { params, changed: false };
  const live = new Set(councils.map(c => String(c.id)));
  const out = { ...params };
  let changed = false;
  if (out.council && !live.has(String(out.council))) { delete out.council; changed = true; }
  if (['orbit', 'meeting', 'admin', 'build', 'tags'].includes(view) && out.c && !live.has(String(out.c))) { delete out.c; changed = true; }
  if (out.f_c) {
    const ids = String(out.f_c).split(',').filter(Boolean);
    const keep = ids.filter(id => live.has(String(id)));
    if (keep.length !== ids.length) { changed = true; if (keep.length) out.f_c = listValue(view, out.f_c, keep); else delete out.f_c; }
  }
  return { params: changed ? out : params, changed };
}
export const STALE_COUNCIL_MSG = 'المجلس المطلوب لم يعد متاحاً، عُرضت كل المجالس';

/* v6.60: view + params + store ← { councilId|null, pfId|null, label } */
export function deriveScope(view, params = {}, store = null) {
  const p = params || {};
  const councils = store?.councils || [];
  const councilById = (id) => councils.find(c => String(c.id) === String(id)) || null;
  let councilId = null, pfId = null, kind = 'all', portfolio = null, orgId = null, multi = null;

  /* ?council= صريح في أي مسار يغلب */
  if (p.council) councilId = p.council;
  else if (view === 'council' && p.id) councilId = p.id;   /* T4: صفحة المجلس */
  else if ((view === 'orbit' || view === 'meeting' || view === 'admin' || view === 'build' || view === 'tags') && p.c) councilId = p.c;   /* v6.65: مركز الإدارة بمجلس؛ R5: وأداتا الهيكل والوسوم */
  else if (view === 'portfolio' && p.pf) {
    pfId = String(p.pf);
    portfolio = (store?.full?.portfolios || store?.state?.portfolios || []).find(x => String(x.id) === pfId) || null;
    if (portfolio) councilId = portfolio.council_id || store?.currentCouncil?.id || null;
  /* P1b: صفحة العمل والمفهوم من مجلسها هي في كل رسم، لا من فلتر أو مجلس باقٍ من صفحة أخرى */
  } else if ((view === 'item' || view === 'project' || view === 'concept') && p.id) {
    councilId = store?.councilOfNode?.((view === 'concept' ? 'concept:' : 'item:') + p.id) ?? null;
  } else if (p.f_pf && String(p.f_pf).split(',').filter(Boolean).length === 1) {   /* U1: محفظة في أي صفحة */
    pfId = String(p.f_pf).split(',')[0];
    portfolio = (store?.full?.portfolios || store?.state?.portfolios || []).find(x => String(x.id) === pfId) || null;
    if (portfolio) councilId = portfolio.council_id || null; else pfId = null;
  } else if (p.f_c) {   /* U1: المجلس في أي صفحة، لا في اللوحة وحدها */
    const ids = String(p.f_c).split(',').filter(Boolean).filter(id => councilById(id) || !councils.length);
    if (ids.length === 1) councilId = ids[0];
    else if (ids.length > 1) multi = ids;
  }

  const council = councilId ? councilById(councilId) : null;
  /* V1: البراند مستوى تحت الكيان (f_b واحد بلا مجلس ولا محفظة) */
  const bOne = String(p.f_b || '').split(',').filter(Boolean);
  const brand = !council && !portfolio && !multi && bOne.length === 1 ? liveBrand(store?.full, bOne[0]) : null;
  /* v6.71: الكيان — من مجلس النطاق، أو من f_o / #org?o= */
  if (council?.org_id) orgId = String(council.org_id);
  else if (view === 'org' && p.o) orgId = String(p.o);
  else if (p.f_o && String(p.f_o).split(',').filter(Boolean).length === 1) orgId = String(p.f_o).split(',')[0];
  else if (brand?.org_id && !('f_o' in p && !String(p.f_o ?? ''))) orgId = String(brand.org_id);   /* R4: f_o= الصريح ← البراند في القمة */
  const org = orgId ? (store?.orgs || []).find(o => String(o.id) === orgId) || null : null;
  /* U1: نوع الشارة لا يتوقف على الصفحة */
  if (portfolio) kind = 'portfolio';
  else if (council) kind = 'council';
  else if (multi) kind = 'councils';
  else if (brand) kind = 'brand';
  else if (org) kind = 'org';

  const label = { kind, dot: '', org: org?.name_ar || '', council: '', portfolio: '', text: '◎ كل المحافظ', short: 'كل المحافظ', color: '' };
  if (kind === 'portfolio') {
    const cn = fixCouncilName(council?.short_ar || council?.name_ar);
    label.dot = '●';
    label.council = cn;
    label.portfolio = portfolio.name_ar || portfolio.name || '';
    label.color = portfolio.color || council?.color || '';
    label.short = label.portfolio;
    label.text = cn ? `● ${cn} › ${label.portfolio}` : `● ${label.portfolio}`;
  } else if (kind === 'councils') {   /* U1: عدة مجالس ← «مجلسان» / «N مجالس» لا «كل المحافظ» */
    label.dot = '●';
    label.short = multi.length === 2 ? 'مجلسان' : `${multi.length} مجالس`;
    label.text = `● ${label.short}`;
  } else if (kind === 'brand') {
    label.dot = '●';
    label.brand = brand.name_ar || brand.name || '';
    label.short = label.brand;
    label.text = label.org ? `● ${label.org} › ${label.brand}` : `● ${label.brand}`;
  } else if (kind === 'org') {
    label.dot = '●';
    label.short = label.org;
    label.text = `● ${label.org}`;
  } else if (kind === 'council') {
    label.dot = '●';
    label.council = fixCouncilName(council.name_ar);
    label.color = council.color || '';
    label.short = label.council;
    label.text = `● ${label.council}`;
  }
  /* v6.64: مجلس غير حي لا يُعاد (كان يُعاد معرّفه فيُضبط عليه المتجر) */
  const dead = councilId && !council && councils.length > 0;
  return { councilId: council ? council.id : (dead ? null : (councilId || null)), councilIds: council ? [String(council.id)] : (multi || []), pfId, orgId: org ? org.id : null, brandId: brand ? String(brand.id) : null, label };
}

/* v6.60: هل يُفتح المبدّل بهذا المفتاح؟ يتجاهل الكتابة والنوافذ المفتوحة */
export function isTypingTarget(t) {
  return !!t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName || '') || !!t.isContentEditable);
}

/* v6.60: Ctrl/⌘ + رقم ← فهرس المثبّتة (0..8) أو -1 */
export function pinnedIndexOf(e) {
  if (!e || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return -1;
  const m = /^(?:Digit)?([1-9])$/.exec(e.code?.startsWith('Digit') ? e.code : String(e.key || ''));
  return m ? Number(m[1]) - 1 : -1;
}

/* v6.61: بيانات الصفحة حسب النطاق: [] ⇒ كل المجالس (اتحاد إسقاطاتها)، وإلا المجالس المختارة فقط */
export function scopedState(store, councilIds = []) {
  const all = (store?.councils || []).map(c => String(c.id));
  const ids = (councilIds || []).map(String).filter(id => all.includes(id));
  /* U1: طُلبت مجالس ولا شيء منها حي (كيان بلا مجالس ← ['__none__']) ⇒ لا بيانات، لا «كل المجالس» */
  if ((councilIds || []).length && !ids.length) {
    const base = (store?.scopeFor && all.length ? store.scopeFor(store.councils[0].id) : store?.state) || {};
    return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Array.isArray(v) ? [] : v]));
  }
  const pick = ids.length ? ids : all;
  if (!store?.scopeFor || !pick.length) return store?.state || {};
  const parts = pick.map(id => store.scopeFor((store.councils.find(c => String(c.id) === id) || {}).id));
  const out = { ...parts[0] };
  for (const k of Object.keys(out)) if (Array.isArray(out[k])) {
    const seen = new Set(); out[k] = [];
    for (const p of parts) for (const r of (p[k] || [])) { const key = r?.id != null ? String(r.id) : null; if (key && seen.has(key)) continue; if (key) seen.add(key); out[k].push(r); }
  }
  return out;
}
