/**
 * components/bulk-bar.js  (UX-5)
 * شريط التحديد المتعدد (Bulk bar) المشترك: المهام، سجل المخاطر، تكليفات القرارات.
 *  • bulkBarHtml: الشريط (العدد، تحديد الكل، الأفعال) بمعرّفات `${prefix}-bulk-${key}`
 *  • bindBulkBar: يربط مربعات التحديد بمجموعة sel ويحدّث العدد وتفعيل الأفعال دون إعادة رسم
 *  • runBulk: معاينة أثر واحدة (confirmDiff) ← التطبيق ← «تراجع» واحد للكل، كمركز الإدارة
 */

import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { confirmDiff } from './impact-dialog.js';
import { offerUndo } from './undo.js';
import { toastError } from './toast.js';

const countText = (n) => `${n} محددة`;

/* actions: [{ key, label }] ؛ total: عدد القابل للتحديد (لنص «تحديد الكل/إلغاء الكل») */
export function bulkBarHtml({ prefix, count = 0, total = 0, actions = [], label = 'تحديد متعدد' }) {
  return `<div class="tk-bulkbar bulk-bar" data-bulk="${attr(prefix)}" role="region" aria-label="${attr(label)}">
    <span data-bulk-count aria-live="polite">${esc(countText(count))}</span>
    <button class="btn sm" id="${attr(prefix)}-bulk-all">${count && count >= total ? 'إلغاء الكل' : 'تحديد الكل'}</button>
    ${actions.map(a => `<button class="btn sm" id="${attr(prefix)}-bulk-${attr(a.key)}" ${count ? '' : 'disabled'}>${esc(a.label)}</button>`).join('\n    ')}</div>`;
}

/* boxAttr: سمة مربع التحديد (قيمتها المعرّف)؛ actions: { key: (ids) => … } ؛ onAll: بعد «تحديد الكل» (افتراضياً لا إعادة رسم) */
export function bindBulkBar(root, { prefix, sel, boxAttr = 'data-sel', actions = {}, onAll } = {}) {
  const bar = root.querySelector(`[data-bulk="${prefix}"]`);
  const sync = () => {
    if (!bar) return;
    bar.querySelector('[data-bulk-count]').textContent = countText(sel.size);
    for (const k of Object.keys(actions)) { const b = bar.querySelector(`#${prefix}-bulk-${k}`); if (b) b.disabled = !sel.size; }
    const all = bar.querySelector(`#${prefix}-bulk-all`), boxes = root.querySelectorAll(`[${boxAttr}]`);
    if (all) all.textContent = sel.size && sel.size >= boxes.length ? 'إلغاء الكل' : 'تحديد الكل';
  };
  root.querySelectorAll(`[${boxAttr}]`).forEach(c => c.addEventListener('change', () => {
    const id = c.getAttribute(boxAttr);
    c.checked ? sel.add(id) : sel.delete(id);
    sync();
  }));
  bar?.querySelector(`#${prefix}-bulk-all`)?.addEventListener('click', () => {
    const boxes = [...root.querySelectorAll(`[${boxAttr}]`)];
    const on = boxes.some(c => !c.checked);
    boxes.forEach(c => { const id = c.getAttribute(boxAttr); c.checked = on; on ? sel.add(id) : sel.delete(id); });
    if (onAll) onAll(); else sync();
  });
  for (const [k, fn] of Object.entries(actions)) {
    bar?.querySelector(`#${prefix}-bulk-${k}`)?.addEventListener('click', () => { if (sel.size) fn([...sel]); });
  }
  return { sync };
}

/* معاينة واحدة ثم التطبيق ثم «تراجع» واحد. apply يعيد دالة العكس (أو null) */
export async function runBulk({ title, summary = '', items = [], note = '', confirmLabel = 'طبّق', apply, undoLabel, after }) {
  const ok = await confirmDiff({ title, summary, items, note, confirmLabel });
  if (!ok) return false;
  let undo = null;
  try { undo = await apply(); }
  catch (e) { toastError('فشل: ' + (e?.message || e)); after?.(); return false; }
  after?.();
  if (typeof undo === 'function') offerUndo(undoLabel || `${summary || title} · تراجع`, undo, after);
  return true;
}
