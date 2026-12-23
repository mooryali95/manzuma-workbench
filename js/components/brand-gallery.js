/**
 * components/brand-gallery.js
 * معرض البراندات («كل البراندات» وتبويب البراندات في صفحة الكيان).
 *  • في القمة: كل براند مرة واحدة تحت كيانه الأساس، و«🔗 مرتبط بـ» حين يخدم غيره، و«بلا كيان» آخراً.
 *  • داخل كيان: مجمّعة بنوع العلاقة؛ براندات الكيان أولاً ثم المرتبطة (🔗 وكيانها الأساس، لا تُعدّ).
 */
import { nameText as nm } from '../terms.js';
import { HEALTH } from '../plan-pick.js';
import { pathOf } from '../tasks-model.js';
import { groupByEntity } from '../entity-group-model.js';
import { entityGroupsHtml, isOwnerOf } from './entity-groups.js';
import { brandLiveOrgs } from '../level-model.js';
import { orgBrandGroups, PRIMARY } from '../brand-journey-model.js';
import { textMatch, getFilter, syncFilter, saveFilter } from '../filter-model.js';
import { renderFilterPanel } from './filter-panel.js';
import { viewAccess } from './cockpit.js';
import { visibleOrg } from './board-context.js';
import { seesPortfolios } from '../visible-works.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const S = (v) => (v == null ? '' : String(v));
const rowOf = (store, x) => (store.full?.brands || []).find(r => S(r.id) === S(x.id)) || x;
const orgName = (store, id) => { const o = (store.full?.orgs || []).find(r => S(r.id) === S(id)); return nm(o?.name_ar || o?.name || ''); };

/* بطاقة البراند: منتجه ومفهومه ومحفظته، وخطته، وتطبيقاته */
function brandCard(store, x, { orgId = null } = {}) {
  const access = viewAccess(store), see = (id) => visibleOrg(store, id, access), seePf = seesPortfolios(access);   /* الخط والمحفظة والمنتج والخطة لمن يرى «المحافظ» وحده */
  const H = store.hierarchy, o = store.brandOrigin(x.id), on = H.nodes.get('item:' + o?.id);
  const path = on ? pathOf(H.nodes, on.key) : [];
  const concept = path.find(n => n.kind === 'concept') || (on ? H.nodes.get('concept:' + on.lineId) : null), pf = path.find(n => n.kind === 'portfolio');
  const plan = x.planner_project_id ? store.planOf(x) : null;
  const pct = plan && Number.isFinite(Number(plan.overall_pct)) && plan.overall_pct !== null && plan.overall_pct !== '' ? Math.round(Number(plan.overall_pct)) : null;
  const h = HEALTH[plan?.health];
  const nApps = H.list.filter(n => n.level === 'item' && S(n.brandId) === S(x.id) && n.key !== on?.key).length;
  const orgs = store.orgsEnabled ? brandLiveOrgs(store.full, rowOf(store, x)) : [];
  const linked = !!orgId && orgs[0] !== S(orgId);
  const also = (linked ? orgs.slice(0, 1) : orgs.slice(1)).filter(see);
  return `<a class="bx-card" href="#brands?b=${attr(encodeURIComponent(x.id))}" data-brand="${attr(x.id)}"${linked ? ' data-linked="1"' : ''} style="--br:${attr(x.color || 'var(--brand-gold-deep)')}">
      <span class="bx-top"><b class="bx-name">◆ ${esc(nm(x.name))}</b>${seePf && !o ? '<span class="bx-tag">بلا منتج</span>' : ''}</span>
      ${also.length ? `<span class="bx-link" data-brand-linked>🔗 ${linked ? 'كيانه' : 'مرتبط بـ'} ${esc(also.map(id => orgName(store, id)).join('، '))}</span>` : ''}
      ${!seePf ? '' : `<span class="bx-path">${concept ? `💡 ${esc(nm(concept.name))}` : ''}${pf ? ` <i>·</i> 🗂 ${esc(nm(pf.name))}` : ''}${!concept && !pf ? (o && store.life.isLive('products', o) ? `📦 ${esc(nm(o.name))}` : 'براند قديم بلا منتج أصل') : ''}</span>
      <span class="bx-plan">${x.planner_project_id
        ? `<span class="bx-bar"><i style="width:${pct ?? 0}%"></i></span><span class="tnum">${pct !== null ? pct + '%' : '—'}</span>${h ? `<span class="pp-h ${h.cls}">${h.label}</span>` : ''}`
        : '<span class="bx-noplan">بلا خطة بعد</span>'}</span>
      <span class="bx-meta tnum">${nApps ? `${nApps} ${nApps === 1 ? 'تطبيق' : nApps === 2 ? 'تطبيقان' : 'تطبيقات'}` : 'لا تطبيقات بعد'}</span>`}
    </a>`;
}

/* براندات المعرض بعد البحث (العدد المعروض = عدد البطاقات) */
export const galleryBrands = (store, { q = '', brandId = '' } = {}) => (store.brands || []).filter(x => (!brandId || S(x.id) === S(brandId))
  && textMatch(q, x.name, x.description, ...(store.orgsEnabled ? brandLiveOrgs(store.full, rowOf(store, x)).map(id => orgName(store, id)) : [])));

const NO_MATCH = 'لا براندات تطابق البحث.';
export function brandGalleryHtml(store, { orgId = null, q = '', brandId = '' } = {}) {
  const list = galleryBrands(store, { q, brandId });
  if (orgId) {
    const seen = new Set(list.map(x => S(x.id)));
    const groups = orgBrandGroups(store.full, orgId).map(g => ({ ...g, brands: g.brands.map(b => list.find(x => S(x.id) === S(b.id))).filter(b => b && seen.has(S(b.id))) })).filter(g => g.brands.length);
    if (!groups.length) return `<p class="tk-empty">${q ? NO_MATCH : 'لا براندات لهذا الكيان.'}</p>`;
    return groups.map(g => `<section class="bx-rel" data-bgroup="${attr(g.id === PRIMARY ? 'primary' : g.id)}"><h3 class="eg-kind-h">${esc(g.label)} <small class="tnum">${g.brands.length}</small></h3>
      <div class="bx-gallery" aria-label="${attr(g.label)}">${g.brands.map(x => brandCard(store, x, { orgId })).join('')}</div></section>`).join('');
  }
  if (!list.length) return `<p class="tk-empty">${q ? NO_MATCH : 'لا براندات بعد.'}</p>`;
  const cards = (arr) => arr.map(x => brandCard(store, x)).join('');
  return `<section class="bx-gallery${store.orgsEnabled ? ' eg-flow' : ''}" aria-label="كل البراندات">${store.orgsEnabled
    ? entityGroupsHtml(groupByEntity(list, () => null, store.full, { kindType: null, getOrgId: x => brandLiveOrgs(store.full, rowOf(store, x))[0] ?? null }), cards, { isOwner: isOwnerOf(store), orgTag: 'h3', showKinds: false })
    : cards(list)}</section>`;
}

/* ─── «كل البراندات»: البحث والأزرار ثم المعرض ─── */
const filter = getFilter('councilsBrands');
export function brandPageHtml(store, { orgId = null, brandId = '', lead = false } = {}) {
  syncFilter('councilsBrands');
  const canPick = !lead && store.canWrite && !store.isProposer;   /* الاختيار ينشئ براندات من المنتجات مباشرة: للمحرر لا للمقترِح */
  return `<div class="cc-bar-tools"><div class="cl-links"><a class="btn sm" href="#matrix">المصفوفة ←</a></div>
      ${canPick ? '<a class="btn sm primary" href="#brands?pick=1" data-brand-pick>☑ اختر البراندات</a>' : ''}</div>
    ${(store.brands || []).length > 3 || filter.q ? '<div id="bx-filters"></div>' : ''}
    ${brandGalleryHtml(store, { orgId, q: filter.q, brandId })}`;
}
export function bindBrandPage(root, { total = 0, again = () => {} } = {}) {
  const fh = root.querySelector('#bx-filters');
  if (fh) renderFilterPanel(fh, { id: 'councilsBrands', state: filter, search: { placeholder: 'ابحث باسم البراند أو كيانه…' }, groups: [], flags: [],
    onChange: (st) => { saveFilter('councilsBrands', st); again(); } }).setCount(root.querySelectorAll('.bx-card').length, total, 'brand');
}
