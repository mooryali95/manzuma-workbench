/**
 * components/reports.js  (v6.28)
 * مراقبة الأخطاء وملاحظات الأعضاء.
 * • installErrorMonitor: يلتقط أخطاء المتصفح ويرسلها بهدوء (لا يزعج المستخدم).
 * • openFeedback: «💬 أرسل ملاحظة» لكل عضو، ومعها الصفحة التي هو فيها.
 * • openReports: لوحة المالك: الأخطاء والملاحظات، مع «تمت المعالجة».
 */

import { APP } from '../../config.js';
import { fromEvent, createGate, feedbackReport, sortReports } from '../report-model.js';
import { escapeText as esc } from '../utils.js';
import { openForm } from './modal.js';
import { toastSuccess, toastError } from './toast.js';

const ID = 'rp';
const pageNow = () => (location.hash.slice(1) || APP.default_view).slice(0, 300);
const meta = () => ({ version: APP.version, agent: navigator.userAgent.slice(0, 300) });
const when = (iso) => new Date(iso).toLocaleString('ar-SA', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });

let installed = false;
export function installErrorMonitor(adapter) {
  if (installed || !adapter?.sendReport) return;
  installed = true;
  const gate = createGate();
  let sending = false;   /* خطأ أثناء الإرسال نفسه لا يُرسَل (لا حلقة) */
  const handle = (ev) => {
    if (sending) return;
    const r = fromEvent(ev, pageNow());
    if (!gate(r)) return;
    sending = true;
    adapter.sendReport({ ...r, ...meta() })
      .catch(() => { /* الجدول غير منشأ أو لا شبكة: صمت */ })
      .finally(() => { sending = false; });
  };
  window.addEventListener('error', handle);
  window.addEventListener('unhandledrejection', handle);
}

export function openFeedback(adapter) {
  if (!adapter?.sendReport) { toastError('الملاحظات تعمل مع الخادم فقط'); return; }
  const page = pageNow();
  openForm({
    title: '💬 أرسل ملاحظة',
    confirmLabel: 'إرسال',
    fields: [{ name: 'text', label: 'ما الذي لاحظته أو تقترحه؟', type: 'textarea', required: true,
      help: `تصل للمالك مع اسم الصفحة التي أنت فيها (${page.split('?')[0]}).` }],
    confirm: async ({ text }) => {
      const r = feedbackReport(text, page);
      if (r.error) { toastError(r.error); return false; }
      try {
        await adapter.sendReport({ ...r, ...meta() });
        toastSuccess('وصلت ملاحظتك. شكراً لك');
      } catch (e) {
        const missing = /wb_report|does not exist|PGRST202|42883|schema cache/i.test(e.message || '');
        toastError(missing ? 'الملاحظات لم تُفعَّل بعد على الخادم. أبلغ المالك' : (e.message || 'تعذّر الإرسال'));
        return false;
      }
    }
  });
}

export async function refreshReportsBadge(adapter) {
  const b = document.getElementById('reports-badge');
  if (!b || !adapter?.reportsOpenCount) return;
  try {
    const n = await adapter.reportsOpenCount();
    b.textContent = n > 99 ? '99+' : String(n);
    b.hidden = !n;
  } catch { b.hidden = true; }
}

export async function openReports(adapter) {
  const m = mount();
  const body = m.querySelector('.rp-body');
  open(m);
  m.querySelector('[data-x]').focus();
  if (!adapter?.listReports) { body.innerHTML = `<p class="bm-note">تعمل مع الخادم فقط.</p>`; return; }

  let rows = [], filter = 'new';
  body.innerHTML = `<p class="bm-note">جارٍ التحميل…</p>`;
  try { rows = await adapter.listReports(150); }
  catch (e) {
    const missing = /wb_reports|does not exist|PGRST205|42P01|schema cache/i.test(e.message || '');
    body.innerHTML = missing
      ? `<div class="bm-setup"><b>خطوة إعداد واحدة</b><p>شغّل <code>supabase/migrations/v6_28_reports.sql</code> في محرر SQL في Supabase، ثم افتح هذه النافذة من جديد.</p></div>`
      : `<p class="bm-note">تعذّر التحميل: ${esc(e.message)}</p>`;
    return;
  }

  const render = () => {
    const shown = sortReports(rows).filter(r =>
      filter === 'all' ? true : filter === 'new' ? r.status === 'new' : r.kind === filter);
    const count = (f) => rows.filter(r => f === 'new' ? r.status === 'new' : r.kind === f).length;
    body.innerHTML = `
      <div class="rp-tabs" role="tablist">
        ${[['new', 'جديد'], ['error', 'أخطاء'], ['feedback', 'ملاحظات'], ['all', 'الكل']].map(([k, l]) =>
          `<button class="chip" role="tab" data-f="${k}" data-active="${filter === k}" aria-selected="${filter === k}">${l}${k === 'all' ? '' : ` <small>${count(k)}</small>`}</button>`).join('')}
      </div>
      ${shown.length ? `<ul class="rp-list">${shown.map(r => `
        <li class="rp-item ${r.status}" data-kind="${r.kind}">
          <div class="rp-top">
            <span class="rp-kind">${r.kind === 'error' ? '⚠ خطأ' : '💬 ملاحظة'}</span>
            ${r.hits > 1 ? `<span class="rp-hits">تكرر ${r.hits} مرة</span>` : ''}
            <span class="rp-when">${esc(when(r.last_seen))}</span>
          </div>
          <div class="rp-msg">${esc(r.message)}</div>
          <div class="rp-meta">${esc(r.email || 'عضو')} · <code>${esc((r.page || '').split('?')[0])}</code>${r.app_version ? ` · ${esc(r.app_version)}` : ''}</div>
          ${r.detail ? `<details><summary>التفاصيل</summary><pre dir="ltr">${esc(r.detail)}</pre></details>` : ''}
          <button class="btn sm" data-id="${r.id}" data-to="${r.status === 'new' ? 'done' : 'new'}">${r.status === 'new' ? '✓ تمت المعالجة' : '↺ أعد فتحه'}</button>
        </li>`).join('')}</ul>`
      : `<p class="bm-note">${filter === 'new' ? 'لا جديد. كل شيء هادئ ✓' : 'لا شيء هنا.'}</p>`}`;
  };
  render();

  body.onclick = async (e) => {
    const f = e.target.closest('[data-f]');
    if (f) { filter = f.dataset.f; render(); return; }
    const b = e.target.closest('[data-id]');
    if (!b) return;
    b.disabled = true;
    try {
      await adapter.setReportStatus(b.dataset.id, b.dataset.to);
      const r = rows.find(x => String(x.id) === b.dataset.id);
      if (r) r.status = b.dataset.to;
      render();
      refreshReportsBadge(adapter);
    } catch (err) { b.disabled = false; toastError(err.message || 'تعذّر الحفظ'); }
  };
}

function mount() {
  let m = document.getElementById(ID + '-modal');
  if (m) return m;
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = ID + '-backdrop';
  bd.addEventListener('click', close);
  document.body.appendChild(bd);
  m = document.createElement('div');
  m.className = 'modal bm-modal'; m.id = ID + '-modal';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'rp-title');
  m.innerHTML = `
    <div class="modal-head"><h3 id="rp-title">الأخطاء والملاحظات</h3>
      <button class="btn ghost" data-x aria-label="إغلاق">✕</button></div>
    <div class="modal-body rp-body"></div>`;
  document.body.appendChild(m);
  m.querySelector('[data-x]').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.dataset.open === 'true') close(); });
  return m;
}
function open(m) { m.dataset.open = 'true'; document.getElementById(ID + '-backdrop').dataset.open = 'true'; }
function close() {
  const m = document.getElementById(ID + '-modal'); if (m) m.dataset.open = 'false';
  const bd = document.getElementById(ID + '-backdrop'); if (bd) bd.dataset.open = 'false';
}
