/**
 * data-setup-model.js (S4 «ترتيب بياناتك»)
 * دوال نقية بلا DOM لترتيب بيانات الإنتاج قبل الكيانات (مختبرة في tests/data-setup-model.test.mjs):
 *  • مجالس بلا كيان ← «انقل إلى كيان…» بمعاينة («سيُنقل 2 مجلس و6 محافظ إلى منظومة»).
 *    المحفظة لا تحمل org_id (لا عمود في wb_portfolios): كيانها يُشتق من مجلسها، فلا يُكتب لها شيء.
 *  • أنواع مخزّنة باسم بديل ('foundation'، 'executive'، 'board'، كلمات عربية) ← المفاتيح القياسية.
 *  • أعمال بالشكل القديم (parent_id يشير إلى منتج) ← الشكل الحديث (parent_id = المفهوم، parent_item_id = المنتج)،
 *    ولا يُقترح إصلاح يغيّر موطن العمل (resolveHome قبل = بعد). لا حذف أبداً.
 *  • «أنشأه» (created_by_org_id): لا كيان ينشئ نفسه ولا حلقة.
 */
import { canonicalKind } from './kind-model.js';
import { resolveHome } from './hierarchy-model.js';
import { isLiveOrg } from './level-model.js';

const S = (v) => (v == null ? '' : String(v));
const alive = (r) => !!r && !r.deleted_at && r.is_active !== false && r.status !== 'archived' && !r.archived_at;
const byId = (rows, id) => (id == null || id === '' ? null : (rows || []).find(r => S(r.id) === S(id)) || null);

export function councilsWithoutOrg(full) {
  /* S4: بلا كيان = لا org_id، أو كيان غير موجود أو غير حي (محذوف، مؤرشف، is_active=false) — قاعدة isLiveOrg نفسها */
  const orgs = full?.orgs || [];
  return (full?.councils || []).filter(c => alive(c) && !c._virtual
    && (c.org_id == null || c.org_id === '' || !isLiveOrg(full, byId(orgs, c.org_id))))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}
export const portfoliosOf = (full, councilIds) => {
  const ids = new Set((councilIds || []).map(S));
  return (full?.portfolios || []).filter(p => !p.deleted_at && p.is_active !== false && ids.has(S(p.council_id)));
};

/* مفرد/مثنى/جمع مبسّط لنص المعاينة */
const n = (k, one, many) => `${k} ${k === 1 || k === 2 || k > 10 ? one : many}`;
export function moveText(councils, portfolios, orgName) {
  return `سيُنقل ${n(councils, 'مجلس', 'مجالس')}${portfolios ? ` و${n(portfolios, 'محفظة', 'محافظ')}` : ''} إلى ${orgName}`;
}

/**
 * planMove(full, councilIds, { orgId, newOrg }) → { ops, councils, portfolios, text, orgName } | { error }
 * newOrg: { id, name_ar } لكيان يُنشأ في الدفعة نفسها.
 */
export function planMove(full, councilIds, { orgId = null, newOrg = null } = {}) {
  const ids = [...new Set((councilIds || []).map(S).filter(Boolean))];
  if (!ids.length) return { error: 'اختر مجلساً واحداً على الأقل' };
  let target = null;
  const ops = [];
  if (newOrg) {
    const name = S(newOrg.name_ar).trim();
    if (!name) return { error: 'اسم الكيان مطلوب' };
    const clash = (full?.orgs || []).find(o => !o.deleted_at && S(o.name_ar).trim() === name);
    if (clash) return { error: `الكيان «${name}» موجود: اختره من القائمة` };
    target = { id: S(newOrg.id), name_ar: name };
    ops.push({ op: 'create', table: 'orgs', record: { id: target.id, name_ar: name, kind: 'company', has_finance: false,
      ruya_company_id: null, sort_order: (full?.orgs || []).length + 1, status: 'active' } });
  } else {
    const o = byId(full?.orgs, orgId);
    if (!o || o.deleted_at) return { error: 'اختر كياناً' };
    target = o;
  }
  const councils = ids.map(id => byId(full?.councils, id)).filter(Boolean);
  for (const c of councils) if (S(c.org_id) !== S(target.id)) ops.push({ op: 'update', table: 'councils', id: S(c.id), patch: { org_id: S(target.id) } });
  const pfs = portfoliosOf(full, councils.map(c => c.id));
  return { ops, councils: councils.length, portfolios: pfs.length, orgId: S(target.id), orgName: target.name_ar,
    text: moveText(councils.length, pfs.length, target.name_ar) };
}

/* ─── الأنواع ─── */
const KIND_TABLES = [['councils', 'council'], ['portfolios', 'portfolio']];
export function kindFixes(full) {
  const out = [];
  for (const [tb, type] of KIND_TABLES) for (const r of full?.[tb] || []) {
    if (r.deleted_at || r.kind == null || r.kind === '') continue;
    const to = canonicalKind(type, r.kind);
    if (to && to !== S(r.kind)) out.push({ table: tb, id: S(r.id), name: r.name_ar || r.name || S(r.id), from: S(r.kind), to });
  }
  return out;
}
export const kindOps = (fixes) => (fixes || []).map(f => ({ op: 'update', table: f.table, id: f.id, patch: { kind: f.to } }));

/* ─── شكل العمل ─── */
const WORK_TABLES = ['initiatives', 'projects'];
const sameHome = (a, b) => ['conceptId', 'productId', 'portfolioId', 'councilId'].every(k => S(a[k]) === S(b[k]));
export function workShapeFixes(full) {
  const products = new Map((full?.products || []).filter(alive).map(p => [S(p.id), p]));
  const concepts = new Set((full?.concepts || []).map(c => S(c.id)));
  const out = [];
  for (const tb of WORK_TABLES) for (const w of full?.[tb] || []) {
    if (!alive(w)) continue;
    const pid = S(w.parent_id);
    if (!pid || concepts.has(pid) || !products.has(pid)) continue;          /* الحديث أو غير منتج */
    if (w.parent_item_id != null && w.parent_item_id !== '' && S(w.parent_item_id) !== pid) continue;   /* ملتبس: يُترك */
    const p = products.get(pid);
    const patch = { parent_id: p.parent_id == null || p.parent_id === '' ? null : S(p.parent_id), parent_item_id: pid };
    const before = resolveHome(w, full);
    const after = resolveHome({ ...w, ...patch }, full);
    if (!sameHome(before, after)) continue;                                   /* لا يغيّر الموطن أبداً */
    out.push({ table: tb, id: S(w.id), name: w.name || w.name_ar || S(w.id), product: p.name || p.name_ar || pid, patch });
  }
  return out;
}
export const workOps = (fixes) => (fixes || []).map(f => ({ op: 'update', table: f.table, id: f.id, patch: { ...f.patch } }));

/* ─── «أنشأه» ─── */
/* رسالة عربية أو null: لا كيان ينشئ نفسه، ولا حلقة (أ أنشأ ب وب أنشأ أ) */
export function creatorError(full, orgId, creatorId) {
  if (creatorId == null || creatorId === '') return null;
  if (S(orgId) === S(creatorId)) return 'لا يُنشئ الكيان نفسه';
  const orgs = full?.orgs || [];
  const c = byId(orgs, creatorId);
  if (!c || c.deleted_at) return 'الكيان المُنشئ غير موجود';
  const seen = new Set([S(orgId)]);
  for (let k = S(creatorId); k; k = S(byId(orgs, k)?.created_by_org_id)) {
    if (seen.has(k)) return 'حلقة: هذا الكيان أنشأ (بطريق مباشر أو غير مباشر) الكيان الذي تختاره';
    seen.add(k);
  }
  return null;
}
export function creatorOf(full, org) {
  const c = org?.created_by_org_id != null ? byId(full?.orgs, org.created_by_org_id) : null;
  return c && !c.deleted_at ? c : null;
}
export const creatorLine = (full, org) => { const c = creatorOf(full, org); return c ? `🌱 أنشأه: ${c.name_ar}` : ''; };
/* الكيانات المرشحة «أنشأه» لكيان: كل كيان غير محذوف إلا ما يصنع حلقة */
export const creatorOptions = (full, orgId) => (full?.orgs || [])
  .filter(o => !o.deleted_at && !creatorError(full, orgId, o.id))
  .map(o => ({ id: S(o.id), name: o.name_ar, live: isLiveOrg(full, o) }));

/* ملخص للبطاقة واللافتة */
export function setupSummary(full) {
  const noOrg = councilsWithoutOrg(full);
  return { noOrg: noOrg.length, kinds: kindFixes(full).length, works: workShapeFixes(full).length };
}
export const bannerText = (k) => (k === 1 ? 'لديك مجلس واحد بلا كيان — رتّبه' : `لديك ${k} مجالس بلا كيان — رتّبها`);
