/**
 * views/login.js  (v4.4, v6.9 استعادة كلمة المرور)
 * Auth gate screens: sign-in / sign-up toggle + pending-activation.
 * Rendered into the app root BEFORE the store boots.
 */

import { APP } from '../../config.js';
import { escapeText } from '../utils.js';
import { ROLE_LABELS, passwordProblem, PASSWORD_MIN } from '../auth.js';

/**
 * renderLogin(root, auth, onSuccess)
 * onSuccess(user) is called after a successful sign-in/up WITH a session.
 */
export function renderLogin(root, auth, onSuccess, { notice = '' } = {}) {
  let mode = 'signin';   /* signin | signup | forgot */
  let lastEmail = '';

  const SUB    = { signin: 'سجّل دخولك للمتابعة', signup: 'أنشئ حساباً جديداً',
                   forgot: 'أدخل بريدك وسنرسل لك رابطاً لتعيين كلمة مرور جديدة' };
  const ACTION = { signin: 'تسجيل الدخول', signup: 'إنشاء الحساب', forgot: 'إرسال الرابط' };

  const draw = () => {
    root.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card">
          <div class="auth-logo">🏛</div>
          <h1 class="auth-title" dir="ltr">${escapeText(APP.brand)}</h1>
          <p class="auth-sub">${SUB[mode]}</p>
          ${notice ? `<div class="auth-error" role="alert">${escapeText(notice)}</div>` : ''}

          <div class="field">
            <label for="auth-email">البريد الإلكتروني</label>
            <input type="email" id="auth-email" dir="ltr" placeholder="name@example.com" autocomplete="email"
                   value="${escapeText(lastEmail)}">
          </div>
          ${mode !== 'forgot' ? `
          <div class="field">
            <label for="auth-pass">كلمة المرور</label>
            <input type="password" id="auth-pass" dir="ltr" placeholder="••••••••"
                   autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}">
            ${mode === 'signin' ? '<a href="#" class="auth-forgot" id="auth-forgot">نسيت كلمة المرور؟</a>' : ''}
          </div>` : ''}
          ${mode === 'signup' ? `
          <div class="field">
            <label for="auth-pass2">تأكيد كلمة المرور</label>
            <input type="password" id="auth-pass2" dir="ltr" placeholder="••••••••" autocomplete="new-password">
            <div class="auth-hint">${PASSWORD_MIN} أحرف على الأقل، تجمع بين حروف وأرقام</div>
          </div>` : ''}

          <div class="auth-error" id="auth-error" role="alert" hidden></div>

          <button class="btn primary auth-submit" id="auth-submit">${ACTION[mode]}</button>

          <div class="auth-switch">
            ${mode === 'signin'
              ? 'لا تملك حساباً؟ <a href="#" id="auth-toggle" data-to="signup">إنشاء حساب</a>'
              : '<a href="#" id="auth-toggle" data-to="signin">العودة لتسجيل الدخول</a>'}
          </div>
          <div class="auth-note">
            ${mode === 'signup'
              ? 'الحسابات الجديدة تبقى «بانتظار التفعيل» حتى يفعّلها مالك النظام.'
              : ''}
          </div>
        </div>
      </div>
    `;

    const emailEl = root.querySelector('#auth-email');
    const passEl  = root.querySelector('#auth-pass');
    const pass2El = root.querySelector('#auth-pass2');
    const errEl   = root.querySelector('#auth-error');
    const btn     = root.querySelector('#auth-submit');

    const showError = (msg) => { errEl.textContent = msg; errEl.hidden = false; };
    const card = (icon, title, html) => {
      root.querySelector('.auth-card').innerHTML = `
        <div class="auth-logo">${icon}</div>
        <h1 class="auth-title">${title}</h1>
        <p class="auth-sub">${html}</p>
        <button class="btn auth-submit" id="auth-back">العودة لتسجيل الدخول</button>`;
      root.querySelector('#auth-back').addEventListener('click', () => { mode = 'signin'; notice = ''; draw(); });
    };

    const submit = async () => {
      const email = emailEl.value.trim();
      lastEmail = email;
      const pass  = passEl?.value ?? '';
      errEl.hidden = true;
      if (!email) { showError('أدخل البريد الإلكتروني'); return; }
      if (mode !== 'forgot' && !pass) { showError('أدخل كلمة المرور'); return; }
      if (mode === 'signup') {
        const problem = passwordProblem(pass, pass2El.value);
        if (problem) { showError(problem); return; }
      }
      btn.disabled = true;
      btn.textContent = 'جارٍ المعالجة…';
      try {
        if (mode === 'signin') {
          const user = await auth.signIn(email, pass);
          onSuccess(user);
        } else if (mode === 'forgot') {
          await auth.requestPasswordReset(email);
          /* رسالة واحدة سواء كان البريد مسجلاً أم لا، كي لا تكشف الحسابات */
          card('✉️', 'تحقق من بريدك',
            `إن كان <b dir="ltr">${escapeText(email)}</b> مسجّلاً فستصلك رسالة فيها رابط لتعيين كلمة مرور جديدة.<br>افتح الرابط من هذا الجهاز.`);
        } else {
          const res = await auth.signUp(email, pass);
          if (res.needsConfirmation) {
            card('✉️', 'تحقق من بريدك',
              `أرسلنا رابط تأكيد إلى<br><b dir="ltr">${escapeText(email)}</b><br>بعد التأكيد عُد وسجّل دخولك.`);
          } else {
            onSuccess(res.user);
          }
        }
      } catch (e) {
        showError(e.message);
        btn.disabled = false;
        btn.textContent = ACTION[mode];
      }
    };

    btn.addEventListener('click', submit);
    [emailEl, passEl, pass2El].filter(Boolean).forEach(el =>
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); }));
    root.querySelector('#auth-toggle')?.addEventListener('click', (e) => {
      e.preventDefault();
      lastEmail = emailEl.value.trim();
      mode = e.currentTarget.dataset.to;
      notice = '';
      draw();
    });
    root.querySelector('#auth-forgot')?.addEventListener('click', (e) => {
      e.preventDefault();
      lastEmail = emailEl.value.trim();
      mode = 'forgot';
      notice = '';
      draw();
    });
    setTimeout(() => (lastEmail && passEl ? passEl : emailEl).focus(), 80);
  };

  draw();
}

/** v6.9: تعيين كلمة مرور جديدة بعد فتح رابط الاستعادة */
export function renderSetPassword(root, auth, onDone) {
  root.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card">
        <div class="auth-logo">🔑</div>
        <h1 class="auth-title">كلمة مرور جديدة</h1>
        <p class="auth-sub">للحساب <b dir="ltr">${escapeText(auth.user?.email || '')}</b></p>
        <div class="field">
          <label for="auth-pass">كلمة المرور الجديدة</label>
          <input type="password" id="auth-pass" dir="ltr" placeholder="••••••••" autocomplete="new-password">
        </div>
        <div class="field">
          <label for="auth-pass2">تأكيد كلمة المرور</label>
          <input type="password" id="auth-pass2" dir="ltr" placeholder="••••••••" autocomplete="new-password">
          <div class="auth-hint">${PASSWORD_MIN} أحرف على الأقل، تجمع بين حروف وأرقام</div>
        </div>
        <div class="auth-error" id="auth-error" role="alert" hidden></div>
        <button class="btn primary auth-submit" id="auth-submit">حفظ والدخول</button>
      </div>
    </div>
  `;
  const passEl = root.querySelector('#auth-pass');
  const pass2El = root.querySelector('#auth-pass2');
  const errEl = root.querySelector('#auth-error');
  const btn = root.querySelector('#auth-submit');
  const submit = async () => {
    errEl.hidden = true;
    const problem = passwordProblem(passEl.value, pass2El.value);
    if (problem) { errEl.textContent = problem; errEl.hidden = false; return; }
    btn.disabled = true;
    btn.textContent = 'جارٍ الحفظ…';
    try {
      await auth.updatePassword(passEl.value);
      onDone();
    } catch (e) {
      errEl.textContent = e.message; errEl.hidden = false;
      btn.disabled = false;
      btn.textContent = 'حفظ والدخول';
    }
  };
  btn.addEventListener('click', submit);
  [passEl, pass2El].forEach(el => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); }));
  setTimeout(() => passEl.focus(), 80);
}

/** شاشة «بانتظار التفعيل» — للحسابات بدور pending */
export function renderPending(root, auth, onSignOut) {
  root.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card">
        <div class="auth-logo">⏳</div>
        <h1 class="auth-title">حسابك بانتظار التفعيل</h1>
        <p class="auth-sub">
          مرحباً <b dir="ltr">${escapeText(auth.user?.email || '')}</b><br>
          أُنشئ حسابك بنجاح بدور «${escapeText(ROLE_LABELS.pending)}».<br>
          اطلب من مالك النظام تفعيلك من نافذة «المستخدمون»، ثم حدّث الصفحة.
        </p>
        <button class="btn auth-submit" id="auth-refresh">🔄 تحقّق من التفعيل</button>
        <button class="btn ghost auth-submit" id="auth-signout" style="margin-top:8px">تسجيل الخروج</button>
      </div>
    </div>
  `;
  root.querySelector('#auth-refresh').addEventListener('click', async () => {
    await auth.fetchRole();
    if (auth.canRead) location.reload();
  });
  root.querySelector('#auth-signout').addEventListener('click', async () => {
    await auth.signOut();
    onSignOut();
  });
}
