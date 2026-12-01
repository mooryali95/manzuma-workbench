/**
 * components/hub-tabs.js (v6.40)
 * شريط «مساحة المحفظة» أعلى الهيكل والمحافظ ومحفظة النمو والخطة الشاملة:
 * أربع صفحات مترابطة صارت تبويبات واضحة بدل روابط متفرقة في «المزيد».
 */

import { hubTabs } from '../nav-model.js';
import { icon } from '../icons.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

let canSee = null;
/* يضبطها الموجّه بصلاحيات الحساب (null = كل شيء ظاهر) */
export const setHubAccess = (fn) => { canSee = fn || null; };

export function hubTabsHtml(store) {
  const tabs = hubTabs(store.state?.portfolios || [], location.hash.slice(1), canSee, { flat: !!store.flat });   /* v6.57 */
  if (tabs.length < 2) return '';
  /* على الجوال الشريط يُمرَّر أفقياً: أظهر التبويب الحالي بعد الرسم */
  requestAnimationFrame(() => {
    const on = document.querySelector('.hub-tabs .hub-tab.on'), bar = on?.parentElement;
    if (!on || !bar || bar.scrollWidth <= bar.clientWidth) return;
    const a = on.getBoundingClientRect(), b = bar.getBoundingClientRect();
    if (a.left < b.left) bar.scrollLeft -= b.left - a.left + 6;
    else if (a.right > b.right) bar.scrollLeft += a.right - b.right + 6;
  });
  const archived = (store.conceptArchiveEnabled ? store.archivedConcepts().length : 0) + (store.trashEnabled ? store.trash().length : 0);
  return `<nav class="hub-tabs" aria-label="مساحة المحفظة">
    ${tabs.map(t => `<a class="hub-tab${t.active ? ' on' : ''}${t.minor ? ' minor' : ''}" href="${attr(t.href)}"${t.active ? ' aria-current="page"' : ''} title="${attr(t.hint)}">
      <span class="hub-ic" aria-hidden="true">${icon(t.icon)}</span>
      <span class="hub-tx"><b>${esc(t.label)}${t.key === 'archive' && archived ? ` <i class="hub-n tnum">${archived}</i>` : ''}</b>${t.minor ? '' : `<small>${esc(t.hint)}</small>`}</span>
    </a>`).join('')}
  </nav>`;
}

/* للصفحات التي تبني DOM بعناصر لا بنص */
export function prependHubTabs(root, store) {
  const html = hubTabsHtml(store);
  if (html) root.insertAdjacentHTML('afterbegin', html);
}
