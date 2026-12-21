/**
 * components/entity-groups.js  (S3، R2/R4)
 * رسم موحّد لمجموعات groupByEntity: عنوان الكيان (h2) ثم عنوان النوع (h3) ثم العناصر بدالة المستدعي.
 * «بلا كيان» آخراً، وللمالك رابط «انقل إلى كيان…» (#build؛ R5، النقل الجماعي في S4).
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { hashRoute, effectiveParams } from '../scope.js';
import { isTopLevel } from '../entity-group-model.js';

const OWNER_LINK = '#build?at=setup';   /* S5: إلى بطاقة الإعداد مباشرة */

/**
 * groups: من groupByEntity. renderItems(items, kindGroup, group) → HTML.
 * opts: { isOwner, orgTag='h2', kindTag='h3', showKinds=true, cls='', wrapKind=(html)=>html }
 */
export function entityGroupsHtml(groups, renderItems, opts = {}) {
  const { isOwner = false, orgTag = 'h2', kindTag = 'h3', showKinds = true, cls = '', orgLink = true } = opts;
  return (groups || []).map(g => {
    const n = g.kindGroups.reduce((a, k) => a + k.items.length, 0);
    const move = !g.org && isOwner ? ` <a class="eg-move" href="${OWNER_LINK}" data-eg-move>انقل إلى كيان…</a>` : '';
    const head = `<${orgTag} class="eg-org-h">${g.org ? '' : '<span aria-hidden="true">⚠ </span>'}${g.org && orgLink ? `<a href="#org?o=${attr(encodeURIComponent(g.key))}&amp;f_o=${attr(encodeURIComponent(g.key))}">${esc(nm(g.name))}</a>` : esc(nm(g.name))} <small class="tnum">${n}</small>${move}</${orgTag}>`;
    const kinds = g.kindGroups.map(k => `<div class="eg-kind" data-eg-kind="${attr(k.kind?.id ?? '')}">${showKinds && k.kind
      ? `<${kindTag} class="eg-kind-h">${esc(k.kind.label)} <small class="tnum">${k.items.length}</small></${kindTag}>` : ''}${renderItems(k.items, k, g)}</div>`).join('');
    return `<section class="eg-org ${cls}${g.org ? '' : ' eg-none'}" data-eg-org="${attr(g.key)}">${head}${kinds}</section>`;
  }).join('');
}

export const isOwnerOf = (store) => !store?.auth || !!store.auth.isOwner;

/* القمة («منظومة قيمة») للصفحة الحالية من الرابط (أو المحفوظ) */
export function atTopLevel(store) {
  try { const { view, params } = hashRoute(); return isTopLevel(store, view, params, effectiveParams(params)); } catch { return false; }
}
