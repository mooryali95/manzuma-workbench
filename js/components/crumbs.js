/**
 * components/crumbs.js  (S3، R1)
 * مكوّن المسار الوحيد لصفحات التفاصيل (العمل، المنتج، المفهوم، المحفظة، المجلس، البراند):
 *   منظومة قيمة › الكيان › المحفظة › المفهوم › المنتج › العمل
 * البيانات من crumbs-model.js (crumbsFor). variant: 'line' (سطر مضغوط) أو 'bar' (شريط بعنوان المستوى، صفحة العمل).
 */
import { crumbsFor, CRUMB_LEVEL } from '../crumbs-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

export function crumbsHtml(list, { variant = 'line', extraClass = '', tail = '' } = {}) {
  if (!list?.length) return '';
  const bar = variant === 'bar';
  const seg = (c) => {
    const inner = bar
      ? `<span class="cr-lv">${esc(CRUMB_LEVEL[c.level] || '')}</span><span class="cr-nm">${esc(c.label)}</span>`
      : esc(c.label);
    if (c.current) return `<li class="is-here" aria-current="page" data-cr="${attr(c.level)}">${inner}</li>`;
    if (!c.href) return `<li class="cr-none" data-cr="${attr(c.level)}">${inner}</li>`;
    return `<li data-cr="${attr(c.level)}"><a href="${attr(c.href)}">${inner}</a></li>`;
  };
  return `<nav class="mw-crumbs ${bar ? 'cr-bar' : 'cr-line'} ${extraClass}" data-crumbs aria-label="المسار"><ol>${list.map(seg).join('')}${tail}</ol></nav>`;
}

/* اختصار: المسار لهدف من full */
export const crumbsOf = (store, target, opts) => crumbsHtml(crumbsFor(store?.full, target), opts);

export function crumbsEl(store, target, opts) {
  const tpl = document.createElement('div');
  tpl.innerHTML = crumbsOf(store, target, opts);
  return tpl.firstElementChild || document.createElement('span');
}
