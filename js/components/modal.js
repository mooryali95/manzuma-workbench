/**
 * components/modal.js
 * Modal dialogs with form support.
 */

import { escapeText, escapeAttr } from '../utils.js';
import { toastError, toastInfo } from './toast.js';

let modalEl = null, backdropEl = null;
let onConfirm = null, onCancel = null;
let dirty = false;            /* v6.7: حماية ما كُتب من الإغلاق العرضي */
let isDanger = false;         /* v6.7: Enter لا يؤكد فعلاً خطراً */
let returnFocus = null;       /* v6.7: يعود التركيز لما فتح النافذة */

function ensure() {
  if (modalEl) return;
  backdropEl = document.createElement('div');
  backdropEl.className = 'backdrop';
  document.body.appendChild(backdropEl);

  modalEl = document.createElement('div');
  modalEl.className = 'modal';
  modalEl.setAttribute('role', 'dialog');
  modalEl.setAttribute('aria-modal', 'true');
  modalEl.setAttribute('aria-labelledby', 'modal-title');
  modalEl.innerHTML = `
    <div class="modal-head">
      <h3 id="modal-title">إضافة</h3>
    </div>
    <div class="modal-body" id="modal-body"></div>
    <div class="modal-foot">
      <button class="btn" id="modal-cancel">إلغاء</button>
      <button class="btn primary" id="modal-confirm">حفظ</button>
    </div>
  `;
  document.body.appendChild(modalEl);

  /* نقرة خارج النافذة أو Esc لا تُضيّع ما كُتب: تنبيه بدل الإغلاق */
  const softClose = () => {
    if (!dirty) return close();
    modalEl.classList.remove('shake'); void modalEl.offsetWidth;
    modalEl.classList.add('shake');
    toastInfo('لديك تعديلات غير محفوظة. اضغط «إلغاء» لتجاهلها');
  };
  backdropEl.addEventListener('click', softClose);
  modalEl.addEventListener('input', () => { dirty = true; });
  modalEl.querySelector('#modal-cancel').addEventListener('click', () => close());
  modalEl.querySelector('#modal-confirm').addEventListener('click', async () => {
    const btn = modalEl.querySelector('#modal-confirm');
    if (btn.dataset.busy === '1') return;            /* منع الإرسال المزدوج */

    /* تحقق مرئي: الحقول الإلزامية الفارغة تتوهج ولا يُغلق النموذج */
    let firstInvalid = null;
    modalEl.querySelectorAll('[data-required="1"]').forEach(inp => {
      const empty = !(inp.value && String(inp.value).trim());
      inp.closest('.field').classList.toggle('field-invalid', empty);
      if (empty && !firstInvalid) firstInvalid = inp;
    });
    if (firstInvalid) {
      firstInvalid.focus();
      modalEl.classList.remove('shake'); void modalEl.offsetWidth;
      modalEl.classList.add('shake');
      return;
    }

    if (onConfirm) {
      const result = collectFormData();
      btn.dataset.busy = '1';
      const oldLabel = btn.textContent;
      btn.textContent = 'جارٍ الحفظ…';
      btn.disabled = true;
      try {
        const r = await onConfirm(result);          /* انتظار حقيقي للوعود */
        if (r === false) return;                    /* رفض تحقق من المستدعي — يبقى مفتوحاً */
      } catch (err) {
        if (err && err.code === 'PROPOSAL_SUBMITTED') {
          /* مقترِح: أُرسل كمقترح معلّق — نغلق بهدوء (المستدعي يعرض التوست) */
        } else {
          /* خطأ لم يلتقطه المستدعي: يُعرض والنافذة تبقى بما فيها */
          console.error(err);
          toastError('فشل الحفظ: ' + (err?.message || err));
          return;
        }
      } finally {
        btn.dataset.busy = '';
        btn.textContent = oldLabel;
        btn.disabled = false;
      }
    }
    close();
  });
  document.addEventListener('keydown', (e) => {
    if (modalEl.dataset.open === 'true') {
      if (e.key === 'Escape') softClose();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !isDanger
          && !/TEXTAREA|BUTTON|SELECT/.test(e.target.tagName)) {
        e.preventDefault();
        modalEl.querySelector('#modal-confirm').click();
      }
      /* حصر التنقل بـ Tab داخل النافذة */
      if (e.key === 'Tab') {
        const f = [...modalEl.querySelectorAll('input, select, textarea, button')].filter(x => !x.disabled && x.offsetParent);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
  });
}

function collectFormData() {
  const out = {};
  modalEl.querySelectorAll('[data-name]').forEach(inp => {
    out[inp.dataset.name] = inp.value.trim ? inp.value.trim() : inp.value;
  });
  /* v6.2: حقول الاختيار المتعدد → مصفوفة القيم المؤشَّرة */
  modalEl.querySelectorAll('[data-checks]').forEach(box => {
    out[box.dataset.checks] = [...box.querySelectorAll('input:checked')].map(i => i.value);
  });
  return out;
}

export function close() {
  if (!modalEl) return;
  backdropEl.dataset.open = 'false';
  modalEl.dataset.open = 'false';
  const cb = onCancel;
  onConfirm = null;
  onCancel  = null;
  dirty = false;
  if (cb) cb();
  if (returnFocus?.isConnected) returnFocus.focus();
  returnFocus = null;
}

function openShell() {
  if (modalEl.dataset.open !== 'true') returnFocus = document.activeElement;
  dirty = false;
  /* فوق أي نافذة أخرى مفتوحة (مثل لوحة المقترحات) */
  document.body.append(backdropEl, modalEl);
  backdropEl.dataset.open = 'true';
  modalEl.dataset.open = 'true';
}

/**
 * openForm({ title, fields, confirm, cancel })
 *
 * fields: [{ name, label, type?, value?, options?, placeholder?, required? }]
 */
export function openForm({ title='إضافة', fields=[], confirm, cancel, confirmLabel='حفظ', cancelLabel='إلغاء', intro='', danger=false }) {
  ensure();
  modalEl.querySelector('#modal-title').textContent = title;
  const cbtn = modalEl.querySelector('#modal-confirm');
  cbtn.textContent = confirmLabel;
  cbtn.className = danger ? 'btn danger' : 'btn primary';   /* لا يرث لون خطر سابقاً */
  modalEl.querySelector('#modal-cancel').textContent  = cancelLabel;

  const body = modalEl.querySelector('#modal-body');
  body.innerHTML = '';
  /* v6.41: مقدمة HTML موثوقة (يبنيها المستدعي مهرَّبة) فوق الحقول، مثل تحذير الحذف */
  if (intro) body.insertAdjacentHTML('beforeend', `<div class="modal-intro">${intro}</div>`);
  for (const f of fields) {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    let inputHtml = '';
    const reqStar = f.required ? ' <span style="color:var(--danger)">*</span>' : '';
    const val = (f.value ?? '');
    if (f.type === 'select') {
      const opts = (f.options || []).map(o => {
        const v = typeof o === 'string' ? o : o.value;
        const l = typeof o === 'string' ? o : (o.label ?? o.value);
        const sel = String(v) === String(val) ? ' selected' : '';
        return `<option value="${escapeAttr(v)}"${sel}>${escapeText(l)}</option>`;
      }).join('');
      inputHtml = `<select data-name="${escapeAttr(f.name)}">${opts}</select>`;
    } else if (f.type === 'checks') {
      const chosen = new Set((Array.isArray(f.value) ? f.value : []).map(String));
      inputHtml = `<div class="field-checks" data-checks="${escapeAttr(f.name)}">${
        (f.options || []).map(o => `<label class="check-chip"><input type="checkbox" value="${escapeAttr(o.value)}"${chosen.has(String(o.value)) ? ' checked' : ''}> ${escapeText(o.label)}</label>`).join('')
      }</div>`;
    } else if (f.type === 'textarea') {
      inputHtml = `<textarea data-name="${escapeAttr(f.name)}" placeholder="${escapeAttr(f.placeholder||'')}">${escapeText(val)}</textarea>`;
    } else if (f.type === 'date') {
      inputHtml = `<input type="date" data-name="${escapeAttr(f.name)}" value="${escapeAttr(val)}">`;
    } else if (f.type === 'number') {
      const min = f.min !== undefined ? ` min="${f.min}"` : '';
      const max = f.max !== undefined ? ` max="${f.max}"` : '';
      inputHtml = `<input type="number" data-name="${escapeAttr(f.name)}" value="${escapeAttr(val)}"${min}${max}>`;
    } else {
      inputHtml = `<input type="text" data-name="${escapeAttr(f.name)}" value="${escapeAttr(val)}" placeholder="${escapeAttr(f.placeholder||'')}">`;
    }
    wrap.innerHTML = `<label>${escapeText(f.label)}${reqStar}</label>${inputHtml}` +
      (f.required ? `<div class="field-error">هذا الحقل مطلوب</div>` : '') +
      (f.help ? `<div class="field-help">${escapeText(f.help)}</div>` : '');
    body.appendChild(wrap);
    if (f.required) {
      const inp = wrap.querySelector('[data-name]');
      inp.dataset.required = '1';
      inp.addEventListener('input', () => wrap.classList.remove('field-invalid'));
    }
  }

  onConfirm = (data) => {
    if (confirm) return confirm(data);
  };
  onCancel = cancel;
  isDanger = !!danger;

  openShell();
  setTimeout(() => {
    const first = body.querySelector('[data-name]');
    if (first) first.focus();
  }, 100);
}

export function confirm({ title='تأكيد', message='هل أنت متأكد؟', confirmLabel='تأكيد', cancelLabel='إلغاء', danger=false, onConfirm:cb }) {
  ensure();
  modalEl.querySelector('#modal-title').textContent = title;
  const body = modalEl.querySelector('#modal-body');
  body.innerHTML = `<p style="margin:0;font-size:13px;color:var(--ink-2);line-height:1.7;white-space:pre-line">${escapeText(message)}</p>`;
  modalEl.querySelector('#modal-confirm').textContent = confirmLabel;
  isDanger = danger || /حذف|إزالة/.test(confirmLabel) || /حذف/.test(title);
  modalEl.querySelector('#modal-confirm').className = 'btn ' + (isDanger ? 'danger' : 'primary');
  modalEl.querySelector('#modal-cancel').textContent = cancelLabel;
  onConfirm = () => { if (cb) return cb(); };
  onCancel = null;
  openShell();
  /* الفعل الخطر لا يكون الافتراضي: التركيز على «إلغاء» */
  setTimeout(() => modalEl.querySelector(isDanger ? '#modal-cancel' : '#modal-confirm')?.focus(), 50);
}


