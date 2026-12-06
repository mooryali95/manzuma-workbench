/**
 * outbox-ui.js
 * «الكتابة دون اتصال» في الواجهة:
 *  • شارة الرأس #outbox-badge: «⏳ N تعديلات بانتظار الاتصال» (تختفي عند الصفر).
 *  • ورقة القائمة: كل مدخل بملخصه ووقته وحاله، مع «أعد المحاولة» و«تجاهل».
 *  • حوار التعارض: الحقل | نسختي | نسختهم، مع «احتفظ بنسختي» و«خذ نسختهم».
 *  • الأفعال الحساسة: كل عنصر يحمل data-needs-online="purge|merge|access|void" يُعطَّل دون اتصال مع سبب ظاهر.
 */

import { same } from '../outbox-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { count } from '../ar.js';
import { dateTime, dualDate } from '../dates.js';
import { statusLabelAr, PHASE_STATUSES } from '../models.js';
import { toast, toastSuccess, toastError } from './toast.js';
import { confirm as confirmDialog } from './modal.js';
import { tableAr, fieldAr } from '../data/outbox-adapter.js';
import { softFail } from '../soft-fail.js';

const STATUS = { pending: 'بانتظار الاتصال', inflight: 'قيد الإرسال', failed: 'فشل', conflict: 'تعارض', auth: 'بانتظار الدخول' };
/* حصر Tab داخل حوار (v6.69: مشترك بين القائمة وحوار التعارض) */
export function trapTab(box, ev) {
  if (ev.key !== 'Tab') return;
  const f = [...box.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')];
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (!box.contains(document.activeElement)) { ev.preventDefault(); first.focus(); }
  else if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
  else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
}
/* عرض القيمة بحسب نوعها: التاريخ عبر dates.js، والحالة بعربيتها، والقائمة مفصولة، والكائن ملخصاً */
export function show(v, field = '') {
  if (v == null || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'نعم' : 'لا';
  if (Array.isArray(v)) return v.length ? v.map(x => show(x)).join('، ') : '—';
  if (typeof v === 'object') return `(${count(Object.keys(v).length, 'field')})`;
  const t = String(v);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t)) return field === 'deleted_at' ? 'محذوف ' + dateTime(t) : dateTime(t);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return dualDate(t);
  if (field === 'status' && PHASE_STATUSES[t]) return statusLabelAr(t);
  return t;
}
/* رسائل الأخطاء المعروفة بالعربية؛ النص الخام في التلميح فقط */
export function errorAr(msg) {
  const m = String(msg || '');
  if (!m) return '';
  if (/[\u0600-\u06FF]/.test(m)) return m;
  if (/fetch|network|timeout|Load failed|ERR_/i.test(m)) return 'تعذّر الاتصال بالخادم';
  if (/permission|row-level|denied|forbidden|42501|403/i.test(m)) return 'رُفض لعدم الصلاحية';
  if (/jwt|token|401/i.test(m)) return 'انتهت الجلسة';
  return 'رفض الخادم التعديل';
}
export const badgeText = (n) => `⏳ ${count(n, 'edit')} بانتظار الاتصال`;

export function mountOutboxUI({ store, adapter, onSynced = null }) {
  if (!adapter?.isOutbox) return null;
  const outbox = adapter.outbox;
  let sheet = null, conflictOpen = false;
  const conflictQueue = [];

  const ensureBadge = () => {
    let b = document.getElementById('outbox-badge');
    const conn = document.getElementById('conn');
    if (!b && conn) {
      b = document.createElement('button');
      b.type = 'button'; b.id = 'outbox-badge'; b.className = 'outbox-badge';
      b.setAttribute('aria-haspopup', 'dialog');
      b.addEventListener('click', openList);
      conn.after(b);
    }
    if (!b) return;
    const list = outbox.list();
    const n = list.length;
    b.hidden = n === 0;
    b.innerHTML = `<span aria-hidden="true">⏳</span> <span class="oq-b-full">${esc(badgeText(n).replace(/^⏳ /, ''))}</span><span class="oq-b-short tnum" aria-hidden="true">${n}</span>`;
    b.setAttribute('aria-label', badgeText(n));
    const warn = list.some(e => e.status === 'failed' || e.status === 'conflict' || e.status === 'auth' || (e.attempts || 0) >= 8);
    b.dataset.state = warn ? 'warn' : 'pending';
    b.title = warn ? 'بعض التعديلات تحتاج قرارك' : 'تُرسل تلقائياً عند عودة الاتصال';
    if (outbox.volatile) b.title += ' — هذا المتصفح لا يحفظ الطابور بعد إعادة التحميل';
  };

  /* ─── ورقة القائمة ─── */
  function renderList() {
    if (!sheet) return;
    const list = outbox.list();
    sheet.querySelector('.oq-body').innerHTML = list.length ? `<ol class="oq-list">${list.map(e => `
      <li class="oq-row" data-id="${attr(e.id)}" data-status="${attr(e.status)}">
        <div class="oq-main">
          <b class="oq-sum">${esc(e.summary || tableAr(e.table))}</b>
          <span class="oq-meta"><span>${esc(tableAr(e.table))}</span> · <span class="tnum">${esc(dateTime(e.ts))}</span></span>
          <span class="oq-st"${e.lastError ? ` title="${attr(e.lastError)}"` : ''}>${esc(STATUS[e.status] || e.status)}${e.lastError && e.status !== 'pending' ? ` — ${esc(errorAr(e.lastError))}` : ''}${e.status === 'pending' && (e.attempts || 0) >= 8 ? ' (تكررت المحاولة)' : ''}</span>
        </div>
        <div class="oq-acts">
          ${e.status === 'conflict' ? '<button class="btn sm primary" type="button" data-oq="resolve">حلّ التعارض</button>' : ''}
          <button class="btn sm" type="button" data-oq="retry">أعد المحاولة</button>
          <button class="btn sm ghost danger" type="button" data-oq="discard">تجاهل</button>
        </div>
      </li>`).join('')}</ol>` : '<p class="oq-empty">لا تعديلات بانتظار الاتصال.</p>';
  }
  function openList() {
    closeList();
    const back = document.createElement('div');
    back.className = 'oq-backdrop';
    sheet = document.createElement('div');
    sheet.className = 'oq-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'التعديلات بانتظار الاتصال');
    sheet.innerHTML = `<header class="oq-head"><b>التعديلات بانتظار الاتصال</b>
        <button class="btn ghost sm" type="button" data-oq="close" aria-label="إغلاق">✕</button></header>
      <p class="oq-note">حُفظت على هذا الجهاز، وتُرسل بالترتيب عند عودة الاتصال.${outbox.volatile ? ' هذا المتصفح لا يحفظها بعد إعادة التحميل.' : ''}</p>
      <div class="oq-body"></div>`;
    sheet._back = back;
    document.body.append(back, sheet);
    back.addEventListener('click', closeList);
    /* v6.69 (UX7): Esc على مستوى الوثيقة، وTab محصور في الورقة (ما لم يعلُها حوار) */
    const box = sheet;
    sheet._key = (e) => {
      if (conflictOpen || document.querySelector('.modal[data-open="true"]')) return;
      if (e.key === 'Escape') { e.preventDefault(); closeList(); return; }
      trapTab(box, e);
    };
    document.addEventListener('keydown', sheet._key);
    sheet.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-oq]');
      if (!b) return;
      if (b.dataset.oq === 'close') return closeList();
      const id = b.closest('.oq-row')?.dataset.id;
      const e = id && outbox.get(id);
      if (!e) return;
      if (b.dataset.oq === 'retry') {
        b.disabled = true;
        const r = await adapter.retry(id).catch(err => { toastError(String(err?.message || err)); return null; });
        if (r?.applied) await onSynced?.();
        renderList();
      } else if (b.dataset.oq === 'resolve') {
        openConflictDialog(e);
      } else if (b.dataset.oq === 'discard') {
        confirmDialog({
          title: 'تجاهل التعديل', message: `«${e.summary || ''}» لن يُرسل، ويعود السجل كما على الخادم.`,
          confirmLabel: 'تجاهل', danger: true,
          onConfirm: async () => { await adapter.discard(id); await store.reload().catch(softFail('outbox-ui:142')); await onSynced?.(); renderList();
            setTimeout(() => (sheet?.querySelector('[data-oq="discard"]') || sheet?.querySelector('[data-oq="close"]'))?.focus(), 80); }
        });
      }
    });
    renderList();
    sheet.querySelector('[data-oq="close"]').focus();
  }
  function closeList() {
    if (!sheet) return;
    if (sheet._key) document.removeEventListener('keydown', sheet._key);
    sheet._back?.remove(); sheet.remove(); sheet = null;
    document.getElementById('outbox-badge')?.focus?.();
  }

  /* ─── حوار التعارض ─── */
  function openConflictDialog(entry) {
    if (conflictOpen) { if (!conflictQueue.some(x => x.id === entry.id)) conflictQueue.push(entry); return; }
    const diffs = entry.conflict?.diffs || [];
    const isRemove = !!entry.conflict?.remove;
    const opener = document.activeElement;
    conflictOpen = true;
    const back = document.createElement('div');
    back.className = 'oq-backdrop oq-cf-back';
    back.dataset.cf = 'later';
    const dlg = document.createElement('div');
    dlg.className = 'oq-sheet oq-conflict';
    dlg.setAttribute('role', 'alertdialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-labelledby', 'oq-cf-title');
    dlg.innerHTML = `<header class="oq-head"><b id="oq-cf-title">تعارض: ${esc(entry.summary || tableAr(entry.table))}</b></header>
      <p class="oq-note">${isRemove ? 'عدّل غيرك هذا السجل بعد أن حذفته دون اتصال. أتحذفه رغم ذلك أم تبقي نسختهم؟' : 'عدّل غيرك هذا السجل بعد آخر نسخة رأيتها. اختر النسخة التي تبقى.'}</p>
      <div class="oq-table" role="table">
        <div class="oq-tr oq-th" role="row"><span role="columnheader">الحقل</span><span role="columnheader">نسختي</span><span role="columnheader">نسختهم</span></div>
        ${diffs.map(d => {
          const showBase = !same(d.base, d.mine) && !same(d.base, d.theirs) && !(isRemove && d.field === 'updated_at');
          return `<div class="oq-tr" role="row">
          <span role="cell" class="oq-f" dir="auto">${esc(fieldAr(d.field))}</span>
          <span role="cell" class="oq-mine" dir="auto">${esc(isRemove && d.field === 'updated_at' ? 'حذف السجل' : show(d.mine, d.field))}</span>
          <span role="cell" class="oq-theirs" dir="auto">${esc(show(d.theirs, d.field))}${showBase ? `<small class="oq-base">النسخة الأصلية: ${esc(show(d.base, d.field))}</small>` : ''}</span>
        </div>`; }).join('')}
      </div>
      <div class="oq-cf-acts">
        <button class="btn primary" type="button" data-cf="mine">احتفظ بنسختي</button>
        <button class="btn" type="button" data-cf="theirs">خذ نسختهم</button>
        <button class="btn ghost" type="button" data-cf="later">قرّر لاحقاً</button>
      </div>`;
    document.body.append(back, dlg);
    const close = () => {
      back.remove(); dlg.remove(); conflictOpen = false;
      const badge = document.getElementById('outbox-badge');
      (badge && !badge.hidden ? badge : opener)?.focus?.();
      const next = conflictQueue.shift();
      if (next && outbox.get(next.id)?.status === 'conflict') openConflictDialog(outbox.get(next.id));
    };
    /* Escape = «قرّر لاحقاً»، وTab محصور داخل الحوار */
    dlg.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); return; }
      trapTab(dlg, ev);
    });
    back.addEventListener('click', () => close());
    dlg.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-cf]');
      if (!b) return;
      if (b.dataset.cf === 'later') { close(); return; }
      dlg.querySelectorAll('button').forEach(x => { x.disabled = true; });
      try {
        if (b.dataset.cf === 'mine') {
          const r = await adapter.keepMine(entry.id);
          if (r?.applied) toastSuccess('أُرسلت نسختك');
        } else {
          await adapter.takeTheirs(entry.id);
          toastSuccess('أُخذت نسختهم');
        }
        await store.reload().catch(softFail('outbox-ui:216'));
        await onSynced?.();
      } catch (err) { toastError(String(err?.message || err)); }
      close();
      renderList();
    });
    dlg.querySelector('[data-cf="mine"]').focus();
  }

  /* ─── الأحداث ─── */
  let lastToast = 0;
  adapter.addEventListener('queued', () => {
    if (Date.now() - lastToast > 3000) { lastToast = Date.now(); toast('حُفظ على هذا الجهاز، وسيُرسَل عند عودة الاتصال', 'info', 2800, { key: 'conn' }); }
  });
  adapter.addEventListener('conflict', (e) => openConflictDialog(e.detail));
  adapter.addEventListener('decision-synced', (e) => {
    const d = e.detail || {};
    toast(`أُرسل القرار المتخذ دون اتصال (${dateTime(d.at)})، وسُجّل على الخادم ${d.serverAt ? dateTime(d.serverAt) : 'الآن'}`, 'info');
  });
  adapter.addEventListener('auth', () => toastError('انتهت الجلسة؛ سجّل الدخول ليُرسَل ما حُفظ على هذا الجهاز'));
  adapter.addEventListener('replayed', async (e) => { if (e.detail?.applied) { await store.reload().catch(softFail('outbox-ui:236')); await onSynced?.(); } });
  adapter.addEventListener('net', () => { store.emit?.(); syncGuards(); });
  outbox.addEventListener('change', () => { ensureBadge(); renderList(); });
  outbox.addEventListener('remote-applied', async () => { await store.reload().catch(softFail('outbox-ui:239')); await onSynced?.(); });
  outbox.addEventListener('remote-changed', () => store.reload().then(() => onSynced?.()).catch(softFail('outbox-ui:240')));
  store.subscribe?.(() => { ensureBadge(); syncGuards(); });

  installOnlineGuards(store);
  ensureBadge();
  /* قد تكون التعارضات محفوظة من جلسة سابقة */
  const pendingConflict = outbox.list().find(e => e.status === 'conflict');
  if (pendingConflict) setTimeout(() => openConflictDialog(pendingConflict), 300);
  return { ensureBadge, openList, openConflictDialog };
}

/* ─── الأفعال الحساسة ─── */
let guardStore = null;
export function offlineGuard(btn, kind, store = guardStore) {
  if (!btn || !store) return;
  const off = !store.online;
  const reason = store.offlineReason ? store.offlineReason(kind) : '';
  const noteOf = () => btn.classList.contains('os-item') ? btn.querySelector(':scope > .offline-reason-note')
    : (btn.nextElementSibling?.classList.contains('offline-reason-note') ? btn.nextElementSibling : null);
  let note = noteOf();
  if (off) {
    if (btn.dataset.olWas == null) {
      btn.dataset.olWas = btn.disabled ? '1' : '0';
      /* v6.69 (UX2): حال «غير مسموح» الأصلية (aria-disabled) والعنوان تُحفظان وتُعادان */
      btn.dataset.olAria = btn.getAttribute('aria-disabled') ?? '';
      btn.dataset.olTitle = btn.getAttribute('title') ?? '';
    }
    const notAllowed = btn.dataset.olAria === 'true';
    btn.disabled = true;
    btn.setAttribute('aria-disabled', 'true');
    if (notAllowed) return;   /* سببه الأصلي ظاهر (os-why)؛ لا سبب ثانٍ فوقه */
    btn.title = reason;
    if (!note) {
      note = document.createElement('span');
      note.className = 'offline-reason-note';
      note.id = 'olr-' + Math.random().toString(36).slice(2, 8);
      if (btn.classList.contains('os-item')) btn.append(note); else btn.after(note);
    }
    note.textContent = reason;
    btn.setAttribute('aria-describedby', note.id);
  } else if (btn.dataset.olWas != null) {
    btn.disabled = btn.dataset.olWas === '1';
    const aria = btn.dataset.olAria, title = btn.dataset.olTitle;
    if (aria) btn.setAttribute('aria-disabled', aria); else if (!btn.disabled) btn.removeAttribute('aria-disabled');
    if (title) btn.title = title; else btn.removeAttribute('title');
    delete btn.dataset.olWas; delete btn.dataset.olAria; delete btn.dataset.olTitle;
    btn.removeAttribute('aria-describedby');
    note?.remove();
  }
}
export function syncGuards(root = typeof document !== 'undefined' ? document : null) {
  if (!root || !guardStore) return;
  root.querySelectorAll('[data-needs-online]').forEach(b => offlineGuard(b, b.dataset.needsOnline));
}
export function installOnlineGuards(store) {
  if (guardStore) { guardStore = store; return; }
  guardStore = store;
  let t = null;
  const later = () => { clearTimeout(t); t = setTimeout(() => syncGuards(), 30); };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('online', () => { guardStore.emit?.(); syncGuards(); });
  window.addEventListener('offline', () => { guardStore.emit?.(); syncGuards(); });
  /* حارس النقر: ولو فات التعطيل لحظة، لا يمر فعل حساس دون اتصال */
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-needs-online]');
    if (b && guardStore && !guardStore.online) {
      e.preventDefault(); e.stopImmediatePropagation();
      toast(guardStore.offlineReason(b.dataset.needsOnline), 'warning');
    }
  }, true);
  syncGuards();
}
