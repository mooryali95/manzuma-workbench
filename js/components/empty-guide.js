/**
 * empty-guide.js  (N5)
 * المكوّن الوحيد للحالة الفارغة المرشدة: شريط فوق الصفحة (خارج #app-root فلا تمسحه الصفحات الكسولة).
 * المحتوى من empty-guide-model.js؛ زر الكتابة يظهر للكاتب وحده.
 */
import { emptyGuideFor } from '../empty-guide-model.js';
import { escapeText, escapeAttr } from '../utils.js';

function slotFor(appRoot) {
  let slot = document.getElementById('empty-guide-slot');
  if (!slot && appRoot?.parentNode) {
    slot = document.createElement('div');
    slot.id = 'empty-guide-slot';
    appRoot.parentNode.insertBefore(slot, appRoot);
  }
  return slot;
}

/* route: «view?qs» الحالي؛ onNew: يفتح الإنشاء السريع */
export function syncEmptyGuide(appRoot, route, state, { canWrite = true, onNew } = {}) {
  const slot = slotFor(appRoot);
  if (!slot) return null;
  const g = emptyGuideFor(route, state, { canWrite });
  if (!g) { slot.innerHTML = ''; return null; }
  const a = g.action;
  const btn = !a ? '' : a.kind === 'new'
    ? `<button class="btn primary" type="button" data-eg-new>${escapeText(a.label)}</button>`
    : `<a class="btn" href="${escapeAttr(a.href)}">${escapeText(a.label)}</a>`;
  slot.innerHTML = `<section class="empty-guide" role="status" data-empty-guide="${escapeAttr(g.key)}">
    <p class="eg-text">${escapeText(g.text)}</p>
    <p class="eg-first">${escapeText(g.first)}</p>
    ${btn ? `<div class="eg-act">${btn}</div>` : ''}
  </section>`;
  slot.querySelector('[data-eg-new]')?.addEventListener('click', () => onNew?.());
  return g;
}
