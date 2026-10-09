/**
 * components/passkeys.js  (v6.18)
 * مفاتيح المرور: الدخول بالبصمة أو الوجه أو رمز الجهاز بدل كلمة المرور.
 *  - نافذة «مفاتيح المرور»: عرض المفاتيح المسجلة وإضافة مفتاح لهذا الجهاز وحذف مفتاح
 *  - تذكير لطيف مرة واحدة لمن لا يملك مفتاحاً على جهاز يدعمها
 */

import { AuthManager } from '../auth.js';
import { toastSuccess, toastError } from './toast.js';
import { confirm as confirmDialog } from './modal.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const NUDGE_KEY = 'mi_pk_nudge';
const ID = 'pk';

const fmt = (d) => d ? new Date(d).toLocaleDateString('ar-SA', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export async function openPasskeysModal(auth) {
  const m = mount();
  const body = m.querySelector('.pk-body');
  let list = [];
  let busy = false;

  async function refresh() {
    try { list = await auth.listPasskeys(); }
    catch (e) { body.innerHTML = `<p class="pk-err">${esc(e.message)}</p>`; return false; }
    draw(); return true;
  }

  function draw() {
    body.innerHTML = `
      <p class="pk-lead">ادخل ببصمتك أو وجهك أو رمز جهازك، بلا كلمة مرور. المفتاح يبقى على جهازك ولا يُرسل للخادم.</p>
      ${list.length ? `<ul class="pk-list">${list.map(k => `
        <li class="pk-item">
          <span class="pk-ico" aria-hidden="true">🔑</span>
          <span class="pk-main"><b>${esc(k.friendly_name || 'مفتاح مرور')}</b>
            <span>أُضيف ${esc(fmt(k.created_at))}${k.last_used_at ? ` · آخر استخدام ${esc(fmt(k.last_used_at))}` : ''}</span></span>
          <button class="btn ghost pk-del" data-del="${attr(k.id)}" aria-label="حذف المفتاح">حذف</button>
        </li>`).join('')}</ul>`
        : '<p class="pk-empty">لا مفاتيح مرور لحسابك بعد.</p>'}
      ${AuthManager.passkeySupported
        ? `<button class="btn primary pk-add" data-add ${busy ? 'disabled' : ''}>＋ أضف مفتاحاً لهذا الجهاز</button>`
        : '<p class="pk-empty">هذا المتصفح لا يدعم مفاتيح المرور.</p>'}
      <p class="pk-note">أضف مفتاحاً لكل جهاز تستخدمه (الجوال والحاسب). كلمة المرور تبقى طريقاً احتياطياً.</p>`;
    body.querySelector('[data-add]')?.addEventListener('click', add);
    body.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => del(b.dataset.del)));
  }

  async function add() {
    busy = true; draw();
    try {
      await auth.registerPasskey();
      try { localStorage.setItem(NUDGE_KEY, 'done'); } catch {}
      toastSuccess('أُضيف مفتاح المرور. ادخل به في المرة القادمة');
    } catch (e) {
      if (!e.cancelled) toastError(e.message);
    } finally { busy = false; await refresh(); }
  }

  function del(id) {
    confirmDialog({
      title: 'حذف مفتاح المرور', message: 'لن تستطيع الدخول بهذا المفتاح بعد حذفه.',
      confirmLabel: 'حذف', danger: true,
      onConfirm: async () => {
        try { await auth.deletePasskey(id); toastSuccess('حُذف المفتاح'); }
        catch (e) { toastError(e.message); }
        await refresh();
      }
    });
  }

  body.innerHTML = '<p class="pk-lead">جارٍ التحميل…</p>';
  open(m);
  await refresh();
}

/**
 * تذكير بإضافة مفتاح مرور: يظهر مرة حتى يضيفه أو يرفضه.
 * force: بعد الدخول برابط بريد (دعوة) يظهر ولو سبق تأجيله.
 */
export async function maybeNudgePasskey(auth, { force = false } = {}) {
  if (!AuthManager.passkeySupported || !auth?.user) return;
  let state = null;
  try { state = localStorage.getItem(NUDGE_KEY); } catch {}
  if (state === 'done' || (state === 'later' && !force)) return;
  let keys;
  try { keys = await auth.listPasskeys(); } catch { return; }   /* غير مفعّلة في الخادم: لا تذكير */
  if (keys.length) { try { localStorage.setItem(NUDGE_KEY, 'done'); } catch {} return; }

  const bar = document.createElement('div');
  bar.className = 'pk-nudge';
  bar.setAttribute('role', 'dialog');
  bar.setAttribute('aria-label', 'إضافة مفتاح مرور');
  bar.innerHTML = `
    <span class="pk-nudge-ico" aria-hidden="true">🔑</span>
    <span class="pk-nudge-text"><b>ادخل ببصمتك في المرة القادمة</b>
      <span>أضف مفتاح مرور لهذا الجهاز بدل كتابة كلمة المرور.</span></span>
    <button class="btn primary" data-yes>أضف الآن</button>
    <button class="btn ghost" data-later>لاحقاً</button>`;
  document.body.appendChild(bar);
  const done = (v) => { try { localStorage.setItem(NUDGE_KEY, v); } catch {} bar.remove(); };
  bar.querySelector('[data-later]').addEventListener('click', () => done('later'));
  bar.querySelector('[data-yes]').addEventListener('click', async () => {
    try {
      await auth.registerPasskey();
      done('done');
      toastSuccess('أُضيف مفتاح المرور. ادخل به في المرة القادمة');
    } catch (e) { if (!e.cancelled) toastError(e.message); }
  });
}

/* ─── الإطار ─── */
function mount() {
  let m = document.getElementById(ID + '-modal');
  if (m) return m;
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = ID + '-backdrop';
  bd.addEventListener('click', close);
  document.body.appendChild(bd);
  m = document.createElement('div');
  m.className = 'modal pk-modal'; m.id = ID + '-modal';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'pk-title');
  m.innerHTML = `
    <div class="modal-head"><h3 id="pk-title">🔑 مفاتيح المرور</h3>
      <button class="btn ghost" data-close aria-label="إغلاق">✕</button></div>
    <div class="modal-body pk-body"></div>`;
  document.body.appendChild(m);
  m.querySelector('[data-close]').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.dataset.open === 'true') close(); });
  return m;
}
function open(m) { m.dataset.open = 'true'; document.getElementById(ID + '-backdrop').dataset.open = 'true'; }
function close() {
  const m = document.getElementById(ID + '-modal'); if (m) m.dataset.open = 'false';
  const bd = document.getElementById(ID + '-backdrop'); if (bd) bd.dataset.open = 'false';
}
