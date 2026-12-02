/**
 * components/push-settings.js (v6.68) · نافذة «الإشعارات»
 * تفعيل الإشعارات على هذا الجهاز، والأنواع، وساعات الهدوء (بتوقيت الرياض)، وإشعار تجريبي.
 * الحالة المعروضة من pushSettingsState في push-model.js.
 */
import * as push from '../push.js';
import { pushSettingsState, TYPE_LABELS, normalizePrefs } from '../push-model.js';
import { toastSuccess, toastError } from './toast.js';
import { escapeText as esc } from '../utils.js';

const ID = 'push';
const STATUS = {
  'ios-install': 'على الآيفون والآيباد تعمل الإشعارات بعد إضافة المنصة إلى الشاشة الرئيسية.',
  unsupported: 'هذا المتصفح لا يدعم إشعارات الدفع.',
  blocked: 'الإشعارات محجوبة لهذا الموقع. اسمح بها من إعدادات المتصفح ثم عد هنا.',
  on: 'الإشعارات مفعّلة على هذا الجهاز.',
  off: 'الإشعارات غير مفعّلة على هذا الجهاز.',
};

export async function openPushSettings(auth) {
  const client = auth?.client || null;
  const userId = auth?.user?.id || null;
  const isOwner = auth ? !!auth.isOwner : true;   /* المحلي: كل الأنواع */
  const from = document.activeElement;   /* قبل أي انتظار: القائمة تُطوى بعد النقر */
  const m = mount();
  const body = m.querySelector('.push-body');
  let prefs = normalizePrefs(null), subscribed = false, busy = false;

  try { prefs = await push.loadPrefs(client); } catch {}
  try { subscribed = !!(await push.currentSubscription()); } catch {}

  function draw() {
    const st = pushSettingsState({ supported: push.isSupported(), permission: push.permission(), ios: push.isIOS(), standalone: push.isStandalone(), subscribed, isOwner });
    body.innerHTML = `
      <p class="push-status" data-mode="${st.mode}" role="status">${esc(STATUS[st.mode])}</p>
      ${st.showIosGuide ? `<ol class="push-ios">
        <li>افتح المنصة في سفاري (Safari).</li>
        <li>اضغط زر المشاركة <svg class="push-share-ico" aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M6 11v9h12v-9"/></svg> (Share) أسفل الشاشة.</li>
        <li>اختر «أضف إلى الشاشة الرئيسية» (Add to Home Screen).</li>
        <li>افتح المنصة من أيقونتها ثم عد إلى هذه النافذة. يلزم iOS 16.4 أو أحدث.</li></ol>` : ''}
      <label class="push-main"><input type="checkbox" data-main ${subscribed ? 'checked' : ''} ${st.canToggle && !busy ? '' : 'disabled'}>
        <span>تفعيل الإشعارات على هذا الجهاز</span></label>
      ${st.canToggle || subscribed ? '' : '<p class="push-note" data-other>هذا الجهاز لا يستقبل الإشعارات الآن؛ التفضيلات أدناه تُطبَّق على أجهزتك الأخرى.</p>'}
      <fieldset class="push-types"><legend>أشعرني عند</legend>
        ${st.types.map(t => `<label><input type="checkbox" name="type" value="${t}" ${prefs.types[t] ? 'checked' : ''}> <span>${esc(TYPE_LABELS[t])}</span></label>`).join('')}
      </fieldset>
      <fieldset class="push-quiet"><legend>ساعات الهدوء بتوقيت الرياض</legend>
        <label>من <input type="time" name="quiet_start" value="${esc(prefs.quiet_start)}" dir="ltr"></label>
        <label>إلى <input type="time" name="quiet_end" value="${esc(prefs.quiet_end)}" dir="ltr"></label>
        <p class="push-note">لا تصل إشعارات في هذه الساعات؛ ما فاتك يصلك بعدها مجمّعاً.</p>
      </fieldset>
      <div class="push-actions">
        <button class="btn primary" data-save ${busy ? 'disabled' : ''}>حفظ</button>
        <button class="btn ghost" data-test ${subscribed && client && !busy ? '' : 'disabled aria-describedby="push-test-why"'}>أرسل إشعاراً تجريبياً</button>
        ${subscribed && client ? '' : `<p class="push-note" id="push-test-why">${client ? 'فعّل الإشعارات على هذا الجهاز أولاً لإرسال إشعار تجريبي.' : 'الإشعار التجريبي يحتاج الاتصال بالخادم.'}</p>`}
      </div>`;
    body.querySelector('[data-main]')?.addEventListener('change', (e) => toggle(e.target.checked));
    body.querySelector('[data-save]')?.addEventListener('click', save);
    body.querySelector('[data-test]')?.addEventListener('click', test);
  }

  function readForm() {
    const types = {};
    body.querySelectorAll('input[name="type"]').forEach(i => { types[i.value] = i.checked; });
    return { ...prefs, types: { ...prefs.types, ...types },
      quiet_start: body.querySelector('[name="quiet_start"]').value, quiet_end: body.querySelector('[name="quiet_end"]').value };
  }

  async function toggle(on) {
    busy = true; draw();
    try {
      if (on) { await push.subscribe(client, userId); subscribed = true; await push.savePrefs(client, userId, readForm()); toastSuccess('فُعّلت الإشعارات على هذا الجهاز'); }
      else { await push.unsubscribe(client); subscribed = false; toastSuccess('أُوقفت الإشعارات على هذا الجهاز'); }
    } catch (e) { toastError(e.message); }
    busy = false; draw();
  }
  async function save() {
    if (busy) return;
    busy = true; draw();   /* v6.69 (UX5): لا حفظ مزدوج */
    try { prefs = await push.savePrefs(client, userId, readForm()); toastSuccess('حُفظت تفضيلات الإشعارات'); }
    catch (e) { toastError(e.message); }
    busy = false; draw();
  }
  async function test() {
    try { await push.sendTest(client); toastSuccess('أُرسل إشعار تجريبي'); }
    catch (e) { toastError(e.message); }
  }

  draw();
  open(m, from);
}

/* v6.69 (UX4): التركيز يدخل النافذة ويُحصر فيها، ويعود إلى زر القائمة عند الإغلاق */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
let opener = null;

/* ─── الإطار (كما في passkeys) ─── */
function mount() {
  let m = document.getElementById(ID + '-modal');
  if (m) return m;
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = ID + '-backdrop';
  bd.addEventListener('click', close);
  document.body.appendChild(bd);
  m = document.createElement('div');
  m.className = 'modal push-modal'; m.id = ID + '-modal';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'push-title');
  m.innerHTML = `
    <div class="modal-head"><h3 id="push-title">🔔 الإشعارات</h3>
      <button class="btn ghost" data-close aria-label="إغلاق">✕</button></div>
    <div class="modal-body push-body"></div>`;
  document.body.appendChild(m);
  m.querySelector('[data-close]').addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (m.dataset.open !== 'true') return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...m.querySelectorAll(FOCUSABLE)];
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (!m.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  return m;
}
function open(m, a = document.activeElement) {
  /* الفاتح داخل قائمة الأدوات المطوية؛ نعود إلى زر القائمة نفسه */
  opener = a?.closest?.('[role="menu"]') ? (document.querySelector('[aria-controls="' + a.closest('[role="menu"]').id + '"]') || a) : a;
  m.dataset.open = 'true'; document.getElementById(ID + '-backdrop').dataset.open = 'true';
  setTimeout(() => (m.querySelector('.push-body ' + FOCUSABLE) || m.querySelector('[data-close]'))?.focus(), 30);
}
export function close() {
  const m = document.getElementById(ID + '-modal'); if (m) m.dataset.open = 'false';
  const bd = document.getElementById(ID + '-backdrop'); if (bd) bd.dataset.open = 'false';
  const back = opener; opener = null;
  if (back && back.isConnected && back.offsetParent !== null) back.focus?.();
  else document.querySelector('#btn-account, #btn-tools')?.focus?.();
}
