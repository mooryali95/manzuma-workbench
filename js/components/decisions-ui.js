/**
 * components/decisions-ui.js (v6.7)
 * قطع واجهة سجل القرارات المشتركة بين بطاقة المدار وصفحة المشروع ووضع الاجتماع:
 *   - نموذج اتخاذ القرار (القرار + تكليف اختياري: ماذا، من، متى)
 *   - سجل قرارات المبادرة مع حالة كل تكليف
 *   - صف تكليف في قوائم المتابعة
 * الحساب في decisions-model.js؛ هنا الرسم والربط فقط.
 */

import { actionState, dueAr, validateDecision } from '../decisions-model.js';
import { escapeText, escapeAttr } from '../utils.js';
import { toastSuccess, toastError } from './toast.js';

const STATE_LABEL = { done: 'أُنجز', overdue: 'متأخر', soon: 'قريب', open: 'مفتوح' };
const day = (iso) => String(iso || '').slice(0, 10);

/* أسماء الأفراد لاقتراح المسؤول (قائمة واحدة في الصفحة) */
function ensureOwnersList(store) {
  let dl = document.getElementById('dc-owners');
  if (!dl) {
    dl = document.createElement('datalist');
    dl.id = 'dc-owners';
    document.body.appendChild(dl);
  }
  const names = [...new Set((store.full?.individuals || []).map(p => p.name_ar || p.name).filter(Boolean))];
  dl.innerHTML = names.map(n => `<option value="${escapeAttr(n)}">`).join('');
}

export function decideFormHtml(question, { cancelLabel = 'إلغاء' } = {}) {
  return `
    <form class="dc-form" data-decide novalidate>
      ${question ? `<p class="dc-q"><span>السؤال</span>${escapeText(question)}</p>` : ''}
      <label class="wide">القرار<textarea name="outcome" rows="2" maxlength="500" required placeholder="ما انتهى إليه المجلس"></textarea></label>
      <label class="wide">التكليف (اختياري)<input name="action" maxlength="280" placeholder="الخطوة التي تترتب على القرار"></label>
      <label>المسؤول<input name="owner" maxlength="80" list="dc-owners" placeholder="الاسم"></label>
      <label>الموعد<input name="due" type="date"></label>
      <p class="dc-err" role="alert" hidden></p>
      <div class="dc-form-actions">
        <button class="btn primary sm" type="submit">✓ اعتماد القرار</button>
        <button class="btn sm" type="button" data-cancel>${escapeText(cancelLabel)}</button>
      </div>
    </form>`;
}

/* يربط نموذج القرار؛ onDone(row) بعد الحفظ، onCancel عند الإلغاء */
export function bindDecideForm(form, store, it, { onDone, onCancel, autofocus = true } = {}) {
  if (!form) return;
  ensureOwnersList(store);
  const err = form.querySelector('.dc-err');
  if (autofocus) form.querySelector('[name="outcome"]')?.focus();
  form.querySelector('[data-cancel]')?.addEventListener('click', () => onCancel?.());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const input = {
      outcome: String(f.get('outcome') || '').trim(),
      action: String(f.get('action') || '').trim(),
      owner: String(f.get('owner') || '').trim(),
      due: String(f.get('due') || '')
    };
    const bad = validateDecision(input);
    if (bad) { err.textContent = bad; err.hidden = false; return; }
    err.hidden = true;
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true; btn.textContent = 'جارٍ الحفظ…';
    try {
      const row = await store.recordDecision(it.tb, { id: it.raw?.id ?? it.id, name: it.name }, input);
      toastSuccess(row.action ? 'سُجّل القرار وأُضيف التكليف للمتابعة' : 'سُجّل القرار');
      onDone?.(row);
    } catch (e2) {
      btn.disabled = false; btn.textContent = '✓ اعتماد القرار';
      toastError(/wb_record_decision|wb_decisions|function/.test(e2.message || '')
        ? 'طبّق ترحيل سجل القرارات أولاً' : 'فشل: ' + e2.message);
    }
  });
}

export function statePill(d, now = Date.now()) {
  const st = actionState(d, now);
  if (st === 'none') return '';
  const txt = st === 'done' ? STATE_LABEL.done : dueAr(d, now);
  return `<span class="dc-pill ${st}">${escapeText(txt)}</span>`;
}

/* سجل قرارات مبادرة واحدة */
export function historyHtml(list, canWrite, limit = 6) {
  if (!list.length) return '<p class="ob-none">لا قرارات مسجّلة بعد.</p>';
  const shown = list.slice(0, limit);
  return `<ol class="dc-hist">${shown.map(d => `
    <li>
      <div class="dc-hist-top"><b>${escapeText(d.outcome)}</b><span class="tnum">${escapeText(day(d.decided_at))}</span></div>
      ${d.question ? `<p class="dc-hist-q">${escapeText(d.question)}</p>` : ''}
      ${d.action ? actionLine(d, canWrite) : ''}
    </li>`).join('')}</ol>
    ${list.length > limit ? `<p class="ob-none">و${list.length - limit} قرارات أقدم.</p>` : ''}`;
}

function actionLine(d, canWrite) {
  const done = !!d.action_done_at;
  return `<label class="dc-act${done ? ' done' : ''}">
    ${canWrite ? `<input type="checkbox" data-done="${escapeAttr(d.id)}"${done ? ' checked' : ''} aria-label="أُنجز التكليف">` : '<span class="dc-act-dot"></span>'}
    <span class="dc-act-txt">${escapeText(d.action)}${d.action_owner ? ` <em>· ${escapeText(d.action_owner)}</em>` : ''}</span>
    ${statePill(d)}
  </label>`;
}

/* صف تكليف في قوائم المتابعة (المدار، الاجتماع، صفحة المجالس) */
export function actionRowHtml(a, itemName, where = '', canWrite = false) {
  return `<div class="dc-row ${a.state}">
    ${canWrite ? `<input type="checkbox" data-done="${escapeAttr(a.id)}" aria-label="أُنجز: ${escapeAttr(a.action)}">` : ''}
    <button class="dc-row-main" data-item="${escapeAttr(a.item_id)}">
      <span class="dc-row-act">${escapeText(a.action)}</span>
      <span class="dc-row-meta">${escapeText(itemName || '')}${where ? ` · ${escapeText(where)}` : ''}${a.action_owner ? ` · ${escapeText(a.action_owner)}` : ''}</span>
    </button>
    ${statePill(a)}
  </div>`;
}

/* يربط مربعات «أُنجز» داخل جذر معيّن */
export function bindDoneToggles(root, store, onChange, attrName = 'data-done') {
  root.querySelectorAll(`input[${attrName}]`).forEach(cb => cb.addEventListener('change', async (e) => {
    e.stopPropagation();
    cb.disabled = true;
    try {
      await store.setActionDone(cb.getAttribute(attrName), cb.checked);
      if (cb.checked) toastSuccess('أُنجز التكليف');
      onChange?.();
    } catch (err) {
      cb.checked = !cb.checked; cb.disabled = false;
      toastError('فشل: ' + err.message);
    }
  }));
}
