/**
 * components/created-by.js (R4 «أنشأ / أنشأه»)
 * سطور العلاقة في الاتجاهين على صفحات الكيان وبطاقاته وفي الشبكة، وكل اسم رابط إلى بيت الطرف الآخر.
 * النموذج في js/created-by-model.js، والتاريخ عبر dates.js.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { createdRelations, createdLines } from '../created-by-model.js';
import { dualDate } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

export function createdHtml(full, orgId, { compact = false } = {}) {
  const lines = createdLines(createdRelations(full, orgId), { fmt: (x) => dualDate(x) });
  if (!lines.length) return '';
  return `<ul class="en-created${compact ? ' compact' : ''}" data-created aria-label="أنشأ / أنشأه">${lines.map(l => `<li data-created-dir="${attr(l.dir)}" data-created-key="${attr(l.key)}">
    <span class="en-cr-p">${l.dir === 'by' ? '🌱' : '🌿'} ${esc(l.prefix)}</span> <a href="${attr(l.href)}">${esc(nm(l.name))}</a>${l.tail && !compact ? ` <small class="it-muted">${esc(l.tail)}</small>` : ''}</li>`).join('')}</ul>`;
}
