/**
 * created-by-model.js (R4 «أنشأ / أنشأه»)
 * العلاقة بين الكيانات في الاتجاهين، على صفحات الكيانات وبطاقاتها وفي خريطة الشبكة:
 *  • الأم: «أنشأ: الأهلية للأيتام (من منتج … · تاريخ)» — كل كيان حيّ created_by_org_id = الأم.
 *    مصدرها التخرّج (born_from_item_id/born_relation/born_at، v6_111) أو «أنشأه» اليدوي (v6_105).
 *  • الابن: «أنشأه: منظومة» (مع المنتج والعلاقة إن كان تخرّجاً).
 *  • البراند (wb_brand_orgs، v6_103): الكيان الأساس «أنشأ» البراند (brand.org_id)، والكيان المرتبط بعلاقة
 *    (تابع / Powered by / شريك / مشروع مشترك) يرى «◆ البراند · أنشأه: الكيان الأساس · العلاقة».
 * التاريخ يُعاد خاماً (at) ويُنسّقه العرض عبر dates.js. نموذج نقي بلا DOM.
 */
import { isLiveOrg } from './level-model.js';
import { RELATION_LABEL } from './graduation-model.js';
import { brandRelations } from './brand-journey-model.js';

const S = (v) => (v == null ? '' : String(v));
const byId = (rows, id) => (id == null || id === '' ? null : (rows || []).find(r => S(r.id) === S(id)) || null);
const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const liveBrand = (b) => !!b && !b.deleted_at && !b.archived_at && b.is_active !== false;
/* رابط صفحة الكيان، الواحد في كل المنصة: orgHref(id) · orgHref(id, 'councils') تبويب · orgHref(id, { f_b }) معاملات */
export const orgHref = (id, extra = {}) => '#org?' + new URLSearchParams({ o: S(id), f_o: S(id), ...(typeof extra === 'string' ? { tab: extra } : extra) });
/* رابط «الشجرة»: زر «الكيانات» في القمة، وتبويب الكيان داخله. extra: { at, q, hb… } */
export const treeHref = (orgId = '', extra = {}) => (S(orgId) ? orgHref(orgId, { tab: 'tree', ...extra }) : '#councils?' + new URLSearchParams({ gv: 'tree', f_o: '', ...extra }));
export const brandHref = (b, orgId) => '#brands?' + new URLSearchParams({ b: S(b.id), f_o: S(orgId || b.org_id || ''), f_b: S(b.id) }).toString();

function productOf(full, id) {
  for (const t of ITEM_TABLES) { const r = byId(full?.[t], id); if (r) return r; }
  return null;
}
/* أصل الكيان: { via: 'graduation'|'creator', product?, relation?, relationLabel?, at? } */
function originOf(full, org) {
  if (org?.born_from_item_id) {
    const p = productOf(full, org.born_from_item_id);
    const rel = org.born_relation || 'born_from';
    return { via: 'graduation', product: p ? { id: S(p.id), name: p.name || p.name_ar || '' } : null,
      relation: rel, relationLabel: RELATION_LABEL[rel] || RELATION_LABEL.born_from, at: org.born_at || null };
  }
  return { via: 'creator', product: null, relation: null, relationLabel: '', at: null };
}

/**
 * createdRelations(full, orgId) → { created: [...], createdBy: {...}|null, brandsCreated: [...], brandsLinked: [...] }
 *  created:     الكيانات التي أنشأها (أحياء): { id, name, href, via, product, relationLabel, at }
 *  createdBy:   الكيان الذي أنشأه: { id, name, href, via, product, relationLabel, at }
 *  brandsCreated: البراندات التي كيانها الأساس هذا الكيان: { id, name, href }
 *  brandsLinked:  البراندات المرتبطة به بعلاقة، وأنشأها كيان آخر: { id, name, href, kindLabel, creator:{id,name,href}|null }
 */
export function createdRelations(full = {}, orgId = null) {
  const org = byId(full?.orgs, orgId);
  const out = { created: [], createdBy: null, brandsCreated: [], brandsLinked: [] };
  if (!org) return out;
  for (const o of full?.orgs || []) {
    if (S(o.created_by_org_id) !== S(org.id) || S(o.id) === S(org.id) || !isLiveOrg(full, o)) continue;
    out.created.push({ id: S(o.id), name: o.name_ar || '', href: orgHref(o.id), ...originOf(full, o) });
  }
  out.created.sort((a, b) => S(a.at).localeCompare(S(b.at)) || a.name.localeCompare(b.name, 'ar'));
  const parent = byId(full?.orgs, org.created_by_org_id);
  if (parent && S(parent.id) !== S(org.id) && isLiveOrg(full, parent)) {
    out.createdBy = { id: S(parent.id), name: parent.name_ar || '', href: orgHref(parent.id), ...originOf(full, org) };
  }
  for (const b of full?.brands || []) {
    if (!liveBrand(b)) continue;
    if (S(b.org_id) === S(org.id)) { out.brandsCreated.push({ id: S(b.id), name: b.name_ar || b.name || '', href: brandHref(b, org.id) }); continue; }
    const rel = brandRelations(full, b).find(r => !r.primary && r.orgId === S(org.id));
    if (!rel) continue;
    const prim = byId(full?.orgs, b.org_id);
    out.brandsLinked.push({ id: S(b.id), name: b.name_ar || b.name || '', href: brandHref(b, org.id), kindLabel: rel.kindLabel,
      creator: prim && isLiveOrg(full, prim) ? { id: S(prim.id), name: prim.name_ar || '', href: orgHref(prim.id) } : null });
  }
  const ar = (a, b) => a.name.localeCompare(b.name, 'ar');
  out.brandsCreated.sort(ar); out.brandsLinked.sort(ar);
  return out;
}

/* أسطر العرض (نص + رابط)؛ fmt(at) يُنسّق التاريخ (dualDate من dates.js) */
export function createdLines(rel, { fmt = (x) => S(x) } = {}) {
  const tail = (x) => {
    const bits = [];
    if (x.product) bits.push(`من منتج ${x.product.name}`);
    if (x.at) bits.push(fmt(x.at));
    return bits.length ? ` (${bits.join(' · ')})` : '';
  };
  const lines = [];
  if (rel?.createdBy) lines.push({ dir: 'by', key: 'org:' + rel.createdBy.id, prefix: 'أنشأه:', name: rel.createdBy.name, href: rel.createdBy.href, tail: tail(rel.createdBy) });
  for (const c of rel?.created || []) lines.push({ dir: 'made', key: 'org:' + c.id, prefix: 'أنشأ:', name: c.name, href: c.href, tail: tail(c) });
  for (const b of rel?.brandsCreated || []) lines.push({ dir: 'made', key: 'brand:' + b.id, prefix: 'أنشأ:', name: '◆ ' + b.name, href: b.href, tail: '' });
  for (const b of rel?.brandsLinked || []) lines.push({ dir: 'by', key: 'brand:' + b.id, prefix: '◆ ' + b.name + ' · أنشأه:', name: b.creator ? b.creator.name : '—', href: b.creator ? b.creator.href : b.href, tail: b.kindLabel ? ` (${b.kindLabel})` : '' });
  return lines;
}

/* حواف «أنشأ» بين الكيانات لخريطة الشبكة: { from:'org:أم', to:'org:ابن', type:'created' } */
export function createdEdges(full = {}, orgIds = null) {
  const keep = orgIds ? new Set([...orgIds].map(S)) : null;
  const out = [];
  for (const o of full?.orgs || []) {
    const p = S(o.created_by_org_id);
    if (!p || p === S(o.id) || !isLiveOrg(full, o) || !isLiveOrg(full, byId(full?.orgs, p))) continue;
    if (keep && (!keep.has(p) || !keep.has(S(o.id)))) continue;
    out.push({ from: 'org:' + p, to: 'org:' + S(o.id), type: 'created' });
  }
  return out;
}
