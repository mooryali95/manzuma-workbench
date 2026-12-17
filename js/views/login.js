/**
 * views/login.js  (v4.4, v6.9 استعادة كلمة المرور)
 * Auth gate screens: sign-in / sign-up toggle + pending-activation.
 * Rendered into the app root BEFORE the store boots.
 */

import { APP } from '../../config.js';
import { escapeText } from '../utils.js';
import { ROLE_LABELS, passwordProblem, PASSWORD_MIN, AuthManager } from '../auth.js';

/**
 * renderLogin(root, auth, onSuccess)
 * onSuccess(user) is called after a successful sign-in/up WITH a session.
 */
export function renderLogin(root, auth, onSuccess, { notice = '' } = {}) {
  let mode = 'signin';   /* signin | signup | forgot | link */
  let lastEmail = '';
  let pkAbort = null;     /* v6.18: طلب مفتاح المرور الصامت (الملء التلقائي) */
  const passkeys = AuthManager.passkeySupported && !!auth.client?.auth?.signInWithPasskey;

  const SUB    = { signin: 'سجّل دخولك للمتابعة', signup: 'أنشئ حساباً جديداً',
                   forgot: 'أدخل بريدك وسنرسل لك رابطاً لتعيين كلمة مرور جديدة',
                   link: 'أدخل بريدك وسنرسل لك رابط دخول مباشر' };
  const ACTION = { signin: 'تسجيل الدخول', signup: 'إنشاء الحساب', forgot: 'إرسال الرابط', link: 'إرسال رابط الدخول' };
  const stopSilent = () => { try { pkAbort?.abort(); } catch {} pkAbort = null; };
  const done = (user) => { stopSilent(); onSuccess(user); };

  const draw = () => {
    root.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card">
          <div class="auth-logo auth-mark"><svg class="brand-mark" viewBox="0 0 74 16" aria-hidden="true" focusable="false"><circle class="bm-1" cx="8" cy="8" r="8"/><circle class="bm-2" cx="27.3" cy="8" r="8"/><circle class="bm-3" cx="46.6" cy="8" r="8"/><circle class="bm-4" cx="66" cy="8" r="8"/></svg></div>
          <h1 class="auth-title">${escapeText(APP.brand)}</h1>
          <p class="auth-sub">${SUB[mode]}</p>
          ${notice ? `<div class="auth-error" role="alert">${escapeText(notice)}</div>` : ''}

          ${mode === 'signin' && passkeys ? `
          <button class="btn primary auth-submit auth-passkey" id="auth-passkey">
            <span aria-hidden="true">🔑</span> الدخول بمفتاح المرور</button>
          <div class="auth-hint auth-passkey-hint">بالبصمة أو الوجه أو رمز الجهاز</div>
          <div class="auth-or"><span>أو بالبريد</span></div>` : ''}

          <div class="field">
            <label for="auth-email">البريد الإلكتروني</label>
            <input type="email" id="auth-email" dir="ltr" placeholder="name@example.com"
                   autocomplete="${mode === 'signin' && passkeys ? 'username webauthn' : 'email'}"
                   value="${escapeText(lastEmail)}">
          </div>
          ${mode !== 'forgot' && mode !== 'link' ? `
          <div class="field">
            <label for="auth-pass">كلمة المرور</label>
            <input type="password" id="auth-pass" dir="ltr" placeholder="••••••••"
                   autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}">
            ${mode === 'signin' ? `<div class="auth-links">
              <a href="#" class="auth-forgot" id="auth-forgot">نسيت كلمة المرور؟</a>
              <a href="#" class="auth-forgot" id="auth-link">رابط دخول بالبريد</a></div>` : ''}
          </div>` : ''}
          ${mode === 'signup' ? `
          <div class="field">
            <label for="auth-pass2">تأكيد كلمة المرور</label>
            <input type="password" id="auth-pass2" dir="ltr" placeholder="••••••••" autocomplete="new-password">
            <div class="auth-hint">${PASSWORD_MIN} أحرف على الأقل، تجمع بين حروف وأرقام</div>
          </div>` : ''}

          <div class="auth-error" id="auth-error" role="alert" hidden></div>

          <button class="btn ${mode === 'signin' && passkeys ? '' : 'primary '}auth-submit" id="auth-submit">${ACTION[mode]}</button>

          <div class="auth-switch">
            ${mode !== 'signin'
              ? '<a href="#" id="auth-toggle" data-to="signin">العودة لتسجيل الدخول</a>'
              : APP.allow_signup
                ? 'لا تملك حساباً؟ <a href="#" id="auth-toggle" data-to="signup">إنشاء حساب</a>'
                : '<span class="auth-invite">الدخول بدعوة. لا تملك دعوة؟ اطلبها من مسؤول المنصة.</span>'}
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
      if (mode !== 'forgot' && mode !== 'link' && !pass) { showError('أدخل كلمة المرور'); return; }
      if (mode === 'signup') {
        const problem = passwordProblem(pass, pass2El.value);
        if (problem) { showError(problem); return; }
      }
      btn.disabled = true;
      btn.textContent = 'جارٍ المعالجة…';
      try {
        if (mode === 'signin') {
          const user = await auth.signIn(email, pass);
          done(user);
        } else if (mode === 'link') {
          await auth.sendLoginLink(email, { create: false });
          card('✉️', 'تحقق من بريدك',
            `إن كان <b dir="ltr">${escapeText(email)}</b> مسجّلاً فستصلك رسالة فيها رابط دخول.<br>افتح الرابط من هذا الجهاز.`);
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
            done(res.user);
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
    root.querySelectorAll('#auth-forgot, #auth-link').forEach(a => a.addEventListener('click', (e) => {
      e.preventDefault();
      lastEmail = emailEl.value.trim();
      mode = e.currentTarget.id === 'auth-link' ? 'link' : 'forgot';
      notice = '';
      draw();
    }));

    /* v6.18: مفتاح المرور. الزر صريح، والملء التلقائي يعرض المفاتيح عند لمس حقل البريد */
    const pkBtn = root.querySelector('#auth-passkey');
    pkBtn?.addEventListener('click', async () => {
      errEl.hidden = true;
      stopSilent();
      pkBtn.disabled = true;
      try { done(await auth.signInWithPasskey()); }
      catch (e) { if (!e.cancelled) showError(e.message); pkBtn.disabled = false; startSilent(); }
    });
    const startSilent = async () => {
      if (mode !== 'signin' || !passkeys || pkAbort) return;
      try { if (!(await window.PublicKeyCredential.isConditionalMediationAvailable?.())) return; } catch { return; }
      pkAbort = new AbortController();
      const signal = pkAbort.signal;
      try { done(await auth.signInWithPasskey({ conditional: true, signal })); }
      catch (e) { if (!signal.aborted && !e.cancelled) showError(e.message); if (pkAbort?.signal === signal) pkAbort = null; }
    };
    if (mode === 'signin') startSilent(); else stopSilent();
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
