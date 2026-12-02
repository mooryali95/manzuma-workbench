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
        <button class="btn ghost" data-test ${subscribed && client && !busy ? '' : 'disabled'}>أرسل إشعاراً تجريبياً</button>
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
      if (on) { await push.subscribe(client); subscribed = true; await push.savePrefs(client, userId, readForm()); toastSuccess('فُعّلت الإشعارات على هذا الجهاز'); }
      else { await push.unsubscribe(client); subscribed = false; toastSuccess('أُوقفت الإشعارات على هذا الجهاز'); }
    } catch (e) { toastError(e.message); }
    busy = false; draw();
  }
  async function save() {
    try { prefs = await push.savePrefs(client, userId, readForm()); toastSuccess('حُفظت تفضيلات الإشعارات'); }
    catch (e) { toastError(e.message); }
    draw();
  }
  async function test() {
    try { await push.sendTest(client); toastSuccess('أُرسل إشعار تجريبي'); }
    catch (e) { toastError(e.message); }
  }

  draw();
  open(m);
}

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
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.dataset.open === 'true') close(); });
  return m;
}
function open(m) { m.dataset.open = 'true'; document.getElementById(ID + '-backdrop').dataset.open = 'true'; }
export function close() {
  const m = document.getElementById(ID + '-modal'); if (m) m.dataset.open = 'false';
  const bd = document.getElementById(ID + '-backdrop'); if (bd) bd.dataset.open = 'false';
}
