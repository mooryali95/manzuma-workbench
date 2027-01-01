/**
 * components/modal.js
 * Modal dialogs with form support.
 */

import { escapeText, escapeAttr } from '../utils.js';
import { toastError, toastInfo } from './toast.js';
import { guardEdit } from './edit-guard.js';
import { focusKey, uniqueEl } from '../auto-refresh.js';

let modalEl = null, backdropEl = null;
let onConfirm = null, onCancel = null;
let dirty = false;            /* v6.7: حماية ما كُتب من الإغلاق العرضي */
let isDanger = false;         /* v6.7: Enter لا يؤكد فعلاً خطراً */
let returnFocus = null;       /* v6.7: يعود التركيز لما فتح النافذة */
let returnKey = null;         /* P3: ومفتاحه إن أُعيد رسم الصفحة قبل الإغلاق */
let initial = null;           /* v6.48: قيم النموذج عند فتحه (نماذج التعديل) */
let discardArmed = false, discardTimer = null;
const sameData = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isDirty = () => dirty && (!initial || !sameData(collectFormData(), initial));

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
  /* v6.48: «إلغاء» مع تعديلات غير محفوظة يطلب تأكيداً في مكانه (ضغطة ثانية «تجاهل التعديلات») */
  const cancelBtn = () => modalEl.querySelector('#modal-cancel');
  const disarm = () => { discardArmed = false; clearTimeout(discardTimer); const b = cancelBtn(); if (b?.dataset.label) { b.textContent = b.dataset.label; b.classList.remove('confirm-discard'); } };
  const armDiscard = () => {
    const b = cancelBtn();
    discardArmed = true;
    b.dataset.label = b.dataset.label || b.textContent;
    b.textContent = 'تجاهل التعديلات؟';
    b.classList.add('confirm-discard');
    b.focus();
    clearTimeout(discardTimer);
    discardTimer = setTimeout(disarm, 5000);
  };
  const softClose = () => {
    if (!isDirty()) return close();
    modalEl.classList.remove('shake'); void modalEl.offsetWidth;
    modalEl.classList.add('shake');
    if (!discardArmed) armDiscard();
    toastInfo('لديك تعديلات غير محفوظة. اضغط «تجاهل التعديلات» لإغلاقها دون حفظ');
  };
  backdropEl.addEventListener('click', softClose);
  modalEl.addEventListener('input', () => { dirty = true; if (discardArmed) disarm(); });
  modalEl.addEventListener('change', () => { dirty = true; });
  cancelBtn().addEventListener('click', () => {
    if (!discardArmed && isDirty()) { armDiscard(); return; }
    disarm(); close();
  });
  modalEl.querySelector('#modal-confirm').addEventListener('click', async () => {
    const btn = modalEl.querySelector('#modal-confirm');
    if (btn.dataset.busy === '1' || modalEl.dataset.modeLock) return;            /* منع الإرسال المزدوج */

    modalEl.querySelectorAll('.field-invalid').forEach(clearField);
    /* تحقق مرئي: الحقول الإلزامية الفارغة تتوهج ولا يُغلق النموذج */
    let firstInvalid = null;
    modalEl.querySelectorAll('[data-required="1"]').forEach(inp => {
      const empty = !(inp.value && String(inp.value).trim());
      if (empty) markField(inp, 'هذا الحقل مطلوب'); else clearField(inp.closest('.field'));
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
      /* v6.48: نموذج تعديل بلا تغيير: لا كتابة ولا سجل */
      if (initial && sameData(result, initial)) { toastInfo('لا تغييرات للحفظ'); close(); return; }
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

/* P1b (task-08): الخطأ على الحقل نفسه: إطار وaria-invalid ورسالة تحته مرتبطة به، والتركيز عليه.
   يعيد false إن لم يوجد الحقل (فيعرض المستدعي تنبيهاً عاماً) */
let fieldErrN = 0;
function markField(inp, msg) {
  const wrap = inp.closest('.field');
  if (!wrap) return false;
  let box = wrap.querySelector('.field-error');
  if (!box) { box = document.createElement('div'); box.className = 'field-error'; inp.after(box); }
  if (!box.id) box.id = `field-error-${++fieldErrN}`;
  box.textContent = msg;
  wrap.classList.add('field-invalid');
  inp.setAttribute('aria-invalid', 'true');
  inp.setAttribute('aria-describedby', box.id);
  return true;
}
function clearField(wrap) {
  wrap.classList.remove('field-invalid');
  wrap.querySelectorAll('[aria-invalid]').forEach(x => { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); });
}
export function fieldError(name, msg) {
  const inp = modalEl?.dataset.open === 'true' ? modalEl.querySelector(`[data-name="${CSS.escape(String(name))}"]`) : null;
  if (!inp || !markField(inp, msg)) return false;
  { const d = inp.closest('details'); if (d) d.open = true; }
  inp.focus();
  inp.closest('.field').scrollIntoView({ block: 'nearest' });
  return true;
}

/* قيمة قُرئت بعد فتح النموذج: تُعرض ولا تُعدّ تعديلاً من المستخدم */
export function fillField(name, value) {
  const inp = modalEl?.querySelector(`[data-name="${CSS.escape(String(name))}"]`);
  if (!inp) return;
  inp.value = value;
  if (initial) initial[name] = inp.value.trim();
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
  initial = null;
  discardArmed = false; clearTimeout(discardTimer);
  const cbn = modalEl.querySelector('#modal-cancel');
  if (cbn?.dataset.label) { cbn.textContent = cbn.dataset.label; delete cbn.dataset.label; cbn.classList.remove('confirm-discard'); }
  if (cb) cb();
  if (returnFocus?.isConnected) returnFocus.focus();
  else uniqueEl(document, returnKey)?.focus({ preventScroll: true });
  returnFocus = returnKey = null;
  /* زر الفتح أُعيد رسمه: لا يبقى التركيز في حقل النافذة المغلقة، فيُحسب كتابةً توقف إعادة الرسم التلقائية */
  if (modalEl.contains(document.activeElement)) document.activeElement.blur();
}

/* لا تنقل التركيز من حقل اختاره المستخدم قبل اكتمال ظهور النافذة. */
let initialFocusTimer;
function focusOnOpen(target, delay) {
  clearTimeout(initialFocusTimer);
  initialFocusTimer = setTimeout(() => {
    if (modalEl.dataset.open === 'true' && target?.isConnected && !modalEl.contains(document.activeElement)) target.focus();
  }, delay);
}

function openShell() {
  if (modalEl.dataset.open !== 'true') { returnFocus = document.activeElement; returnKey = focusKey(returnFocus); }
  dirty = false;
  /* فوق أي نافذة أخرى مفتوحة (مثل لوحة المقترحات) */
  document.body.append(backdropEl, modalEl);
  backdropEl.dataset.open = 'true';
  modalEl.dataset.open = 'true';
  guardEdit(modalEl, { close, dirty: isDirty });   /* P1b: تبديل الوضع والنافذة مفتوحة */
}

/**
 * openForm({ title, fields, confirm, cancel })
 *
 * fields: [{ name, label, type?, value?, options?, placeholder?, required?, more? }]
 * more: true يضع الحقل تحت «تفاصيل أكثر» المطوية (P3)، للحقول التي لا يحتاجها أغلب الإدخال
 */
export function openForm({ title='إضافة', fields=[], confirm, cancel, confirmLabel='حفظ', cancelLabel='إلغاء', intro='', danger=false, edit=false }) {
  ensure();
  modalEl.querySelector('#modal-title').textContent = title;
  const cbtn = modalEl.querySelector('#modal-confirm');
  cbtn.textContent = confirmLabel;
  cbtn.className = danger ? 'btn danger' : 'btn primary';   /* لا يرث لون خطر سابقاً */
  cbtn.disabled = false;                                    /* لا يرث تعطيل نافذة السبب */
  modalEl.querySelector('#modal-cancel').textContent  = cancelLabel;

  const body = modalEl.querySelector('#modal-body');
  body.innerHTML = '';
  /* v6.41: مقدمة HTML موثوقة (يبنيها المستدعي مهرَّبة) فوق الحقول، مثل تحذير الحذف */
  if (intro) body.insertAdjacentHTML('beforeend', `<div class="modal-intro">${intro}</div>`);
  let more = null;
  for (const f of fields) {
    if (f.more && !more) { more = document.createElement('details'); more.className = 'field-more'; more.innerHTML = '<summary>تفاصيل أكثر</summary>'; }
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
      inputHtml = `<div class="field-checks${f.rows ? ' as-rows' : ''}" data-checks="${escapeAttr(f.name)}">${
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
    const lid = `mf-${++fieldErrN}`;   /* P1b: كل حقل باسمه المرئي لقارئ الشاشة */
    wrap.innerHTML = `<label for="${lid}">${escapeText(f.label)}${reqStar}</label>${inputHtml}` +
      (f.required ? `<div class="field-error">هذا الحقل مطلوب</div>` : '') +
      (f.help ? `<div class="field-help">${escapeText(f.help)}</div>` : '');
    (f.more ? more : body).appendChild(wrap);
    { const c = wrap.querySelector('[data-name]'); if (c) c.id = lid; else wrap.querySelector('label')?.removeAttribute('for'); }
    wrap.addEventListener('input', () => clearField(wrap));
    if (f.required) {
      const inp = wrap.querySelector('[data-name]');
      inp.dataset.required = '1';
      inp.setAttribute('aria-required', 'true');
    }
  }

  if (more) body.appendChild(more);

  onConfirm = (data) => {
    if (confirm) return confirm(data);
  };
  onCancel = cancel;
  isDanger = !!danger;

  openShell();
  /* v6.48: نموذج التعديل يعرف قيمه الأولى: «لا تغييرات» بدل حفظ فارغ، وتأكيد قبل تجاهل ما تغيّر */
  initial = edit ? collectFormData() : null;
  focusOnOpen(body.querySelector('[data-name]'), 100);
}

/* v6.x (UX-2): رسالة التأكيد وعنوان زرّه إلزاميان — لا سؤال تأكيد عام؛ تُذكر العاقبة والفعل (نمط brands.js) */
export function confirm({ title='تأكيد', message, confirmLabel, cancelLabel='إلغاء', danger=false, onConfirm:cb }) {
  if (!message || !String(message).trim() || !confirmLabel || !String(confirmLabel).trim()) {
    throw new Error('confirm: message and confirmLabel are required');
  }
  ensure();
  modalEl.querySelector('#modal-title').textContent = title;
  const body = modalEl.querySelector('#modal-body');
  body.innerHTML = `<p style="margin:0;font-size:13px;color:var(--ink-2);line-height:1.7;white-space:pre-line">${escapeText(message)}</p>`;
  modalEl.querySelector('#modal-confirm').textContent = confirmLabel;
  modalEl.querySelector('#modal-confirm').disabled = false;
  isDanger = danger || /حذف|إزالة/.test(confirmLabel) || /حذف/.test(title);
  modalEl.querySelector('#modal-confirm').className = 'btn ' + (isDanger ? 'danger' : 'primary');
  modalEl.querySelector('#modal-cancel').textContent = cancelLabel;
  onConfirm = () => { if (cb) return cb(); };
  onCancel = null;
  openShell();
  /* الفعل الخطر لا يكون الافتراضي: التركيز على «إلغاء» */
  focusOnOpen(modalEl.querySelector(isDanger ? '#modal-cancel' : '#modal-confirm'), 50);
}



/**
 * reasonDialog({ title, message, label, confirmLabel, minLength, danger, onConfirm(reason) })
 * بديل window.prompt: حقل نصي، وزر التأكيد معطَّل حتى يبلغ السبب الحد الأدنى.
 * إن رفض onConfirm (false أو خطأ) تبقى النافذة مفتوحة بما كُتب، والتركيز يعود لما فتحها عند الإغلاق.
 */
export function reasonDialog({ title, message, label = 'السبب', placeholder = '', confirmLabel, cancelLabel = 'إلغاء', minLength = 3, danger = true, onConfirm: cb }) {
  if (!message || !confirmLabel) throw new Error('reasonDialog: message and confirmLabel are required');
  ensure();
  modalEl.querySelector('#modal-title').textContent = title || confirmLabel;
  const body = modalEl.querySelector('#modal-body');
  body.innerHTML = `<p style="margin:0 0 10px;font-size:13px;color:var(--ink-2);line-height:1.7;white-space:pre-line">${escapeText(message)}</p>
    <div class="field"><label for="modal-reason">${escapeText(label)} <span style="color:var(--danger)">*</span></label>
    <textarea id="modal-reason" data-name="reason" rows="3" placeholder="${escapeAttr(placeholder)}" aria-describedby="modal-reason-help"></textarea>
    <div class="field-help" id="modal-reason-help">${minLength} أحرف على الأقل</div></div>`;
  const btn = modalEl.querySelector('#modal-confirm');
  btn.textContent = confirmLabel;
  btn.className = 'btn ' + (danger ? 'danger' : 'primary');
  modalEl.querySelector('#modal-cancel').textContent = cancelLabel;
  const ta = body.querySelector('#modal-reason');
  const sync = () => { btn.disabled = ta.value.trim().length < minLength; };
  ta.addEventListener('input', sync);
  sync();
  isDanger = !!danger;
  onConfirm = (data) => {
    const reason = String(data.reason || '').trim();
    if (reason.length < minLength) { ta.focus(); return false; }
    if (cb) return cb(reason);
  };
  onCancel = null;
  openShell();
  focusOnOpen(ta, 50);
}
