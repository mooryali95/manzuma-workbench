/**
 * components/brief-mailer.js  (v6.27)
 * «الموجز بالبريد»: لوحة المالك للتحكم في الإرسال الآلي.
 * تشغيل وإيقاف بزر واحد (يُحفظ فوراً)، الموعد، المستلمون، الحدود، النطاق،
 * وإرسال تجريبي أو فوري ومعاينة وسجل آخر الإرسالات.
 * الحدود نفسها مفروضة في القاعدة وفي دالة الإرسال؛ هنا للوضوح فقط.
 */

import { DAY_NAMES, LIMITS, DEFAULTS, parseRecipients, validateSettings, statusLine } from '../brief-schedule.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { toastSuccess, toastError, toastInfo } from './toast.js';

const ID = 'bm';
const KIND = { scheduled: 'مجدول', manual: 'الآن', test: 'تجريبي' };
const STATUS = { sent: 'أُرسل', skipped: 'تُخطّي', failed: 'فشل' };
const hourAr = (h) => `${h % 12 || 12}:00 ${h < 12 ? 'صباحاً' : 'مساءً'}`;
const when = (iso) => new Date(iso).toLocaleString('ar-SA', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });

export async function openBriefMailer(store) {
  const ad = store.adapter;
  const mm = mount();
  const body = mm.querySelector('.bm-body');
  open(mm);
  mm.querySelector('[data-x]').focus();

  if (!ad.getBriefSettings) {
    body.innerHTML = `<p class="bm-note">الإرسال بالبريد يعمل مع الخادم فقط، ولا يتوفر في الوضع المحلي.</p>`;
    return;
  }
  body.innerHTML = `<p class="bm-note">جارٍ التحميل…</p>`;
  let saved, log = [];
  try {
    saved = await ad.getBriefSettings();
    log = await ad.listBriefLog(10).catch(() => []);
  } catch (e) {
    const missing = /wb_brief_settings|does not exist|PGRST205|42P01|schema cache/i.test(e.message || '');
    body.innerHTML = missing
      ? `<div class="bm-setup"><b>خطوة إعداد واحدة قبل الاستخدام</b>
         <p>شغّل الملف <code>supabase/migrations/v6_27_brief_mailer.sql</code> في محرر SQL في Supabase، ثم افتح هذه النافذة من جديد. الخطوات كاملة في <code>docs/BRIEF_MAILER.md</code>.</p></div>`
      : `<p class="bm-note">تعذّر التحميل: ${esc(e.message)}</p>`;
    return;
  }
  if (!saved) { body.innerHTML = `<p class="bm-note">صف الإعدادات غير موجود. أعد تشغيل v6_27_brief_mailer.sql.</p>`; return; }

  let s = { ...DEFAULTS, subject_prefix: 'الموجز الأسبوعي', ...saved };
  let dirty = false;
  const councils = store.councils || [];

  const render = () => {
    const r = s.recipients || [];
    body.innerHTML = `
      <div class="bm-switch-row ${s.enabled ? 'on' : ''}">
        <button class="bm-switch" role="switch" aria-checked="${s.enabled}" aria-label="تشغيل الإرسال الآلي" data-toggle><span></span></button>
        <div class="bm-status"><b>${s.enabled ? 'الإرسال الآلي يعمل' : 'الإرسال الآلي متوقف'}</b><span data-status>${esc(statusLine(s))}</span></div>
      </div>

      <section class="bm-sec"><h4>الموعد <small>بتوقيت الرياض</small></h4>
        <div class="bm-days" role="group" aria-label="أيام الإرسال">
          ${DAY_NAMES.map((d, i) => `<button type="button" class="chip" data-day="${i}" data-active="${s.send_days.includes(i)}" aria-pressed="${s.send_days.includes(i)}">${d}</button>`).join('')}
        </div>
        <div class="field bm-inline"><label for="bm-hour">الساعة</label>
          <select id="bm-hour">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === s.send_hour ? ' selected' : ''}>${hourAr(h)}</option>`).join('')}</select></div>
      </section>

      <section class="bm-sec"><h4>المستلمون <small class="tnum" data-count>${r.length} من ${s.max_recipients}</small></h4>
        <div class="field"><label for="bm-to" class="sr-only">قائمة المستلمين</label>
          <textarea id="bm-to" rows="3" dir="ltr" placeholder="name@company.sa، بريد في كل سطر أو بينها فاصلة">${esc(r.join('\n'))}</textarea>
          <div class="field-help" data-bad></div></div>
      </section>

      <section class="bm-sec"><h4>الحدود المسموحة</h4>
        <div class="bm-limits">
          ${num('max_recipients', 'أقصى عدد للمستلمين', 1, LIMITS.recipients)}
          ${num('max_per_week', 'أقصى رسائل مجدولة في الأسبوع', 1, LIMITS.perWeek)}
          ${num('manual_daily_cap', 'أقصى إرسال يدوي في اليوم', 0, LIMITS.manualDaily)}
        </div>
        <label class="check-chip bm-check"><input type="checkbox" id="bm-skip"${s.skip_if_empty ? ' checked' : ''}> لا ترسل إن لم يكن هناك جديد</label>
      </section>

      <section class="bm-sec"><h4>المحتوى</h4>
        ${councils.length > 1 ? `<div class="field"><label>المجالس <small>(بلا اختيار = كل المجالس)</small></label>
          <div class="field-checks">${councils.map(c => `<label class="check-chip"><input type="checkbox" data-scope value="${attr(c.id)}"${s.scope.includes(c.id) ? ' checked' : ''}> ${esc(c.name_ar)}</label>`).join('')}</div></div>` : ''}
        <div class="field"><label for="bm-prefix">عنوان الرسالة يبدأ بـ</label>
          <input id="bm-prefix" maxlength="60" value="${attr(s.subject_prefix)}"></div>
      </section>

      <p class="bm-err" role="alert" data-err hidden></p>
      <div class="bm-actions">
        <button class="btn primary" data-save>حفظ</button>
        <button class="btn" data-test>أرسل لي نسخة تجريبية</button>
        <button class="btn" data-now>أرسل الآن</button>
        <button class="btn ghost" data-preview>معاينة</button>
      </div>

      <section class="bm-sec bm-log"><h4>آخر الإرسالات</h4>
        ${log.length ? `<ul>${log.map(l => `<li class="${l.status}"><span class="bm-k">${KIND[l.kind] || l.kind}</span>
          <span class="bm-w">${esc(when(l.sent_at))}${l.recipients_count ? ` · ${l.recipients_count} مستلم` : ''}${l.detail && l.status !== 'sent' ? `<small>${esc(l.detail)}</small>` : ''}</span>
          <span class="bm-s">${STATUS[l.status] || l.status}</span></li>`).join('')}</ul>`
          : '<p class="bm-note">لم يُرسل شيء بعد.</p>'}
      </section>`;
    bind();
  };

  const num = (k, label, lo, hi) => `<div class="field"><label for="bm-${k}">${label}</label>
    <input type="number" id="bm-${k}" data-num="${k}" min="${lo}" max="${hi}" value="${s[k]}" inputmode="numeric"><div class="field-help">من ${lo} إلى ${hi}</div></div>`;

  /* يقرأ النموذج إلى s ويعيد قائمة البريد غير الصالح */
  const read = () => {
    const p = parseRecipients(body.querySelector('#bm-to').value);
    s.recipients = p.ok;
    s.send_hour = Number(body.querySelector('#bm-hour').value);
    body.querySelectorAll('[data-num]').forEach(i => { s[i.dataset.num] = Math.trunc(Number(i.value)); });
    s.skip_if_empty = body.querySelector('#bm-skip').checked;
    s.scope = [...body.querySelectorAll('[data-scope]:checked')].map(i => i.value);
    s.subject_prefix = body.querySelector('#bm-prefix').value.trim() || 'الموجز الأسبوعي';
    return p.bad;
  };
  const err = (m) => { const e = body.querySelector('[data-err]'); e.hidden = !m; e.textContent = m || ''; };
  const refreshLive = () => {
    const bad = read();
    body.querySelector('[data-count]').textContent = `${s.recipients.length} من ${s.max_recipients}`;
    body.querySelector('[data-count]').classList.toggle('over', s.recipients.length > s.max_recipients);
    body.querySelector('[data-bad]').textContent = bad.length ? `غير صالح: ${bad.join('، ')}` : '';
    body.querySelector('[data-status]').textContent = statusLine(s);
    return bad;
  };

  const save = async (patch = {}) => {
    const bad = read();
    const next = { ...s, ...patch };
    const msg = bad.length ? `صحّح البريد غير الصالح: ${bad.join('، ')}` : validateSettings(next);
    if (msg) { err(msg); return false; }
    err('');
    const { enabled, send_days, send_hour, recipients, max_recipients, max_per_week, manual_daily_cap, scope, skip_if_empty, subject_prefix } = next;
    try {
      saved = await ad.saveBriefSettings({ enabled, send_days, send_hour, recipients, max_recipients, max_per_week, manual_daily_cap, scope, skip_if_empty, subject_prefix });
      s = { ...s, ...saved };
      dirty = false;
      return true;
    } catch (e) { err(e.message); return false; }
  };

  const busy = (btn, on, label) => { btn.disabled = on; if (label) btn.textContent = label; };

  function bind() {
    body.querySelector('[data-toggle]').onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      const ok = await save({ enabled: !s.enabled });
      btn.disabled = false;
      if (ok) { toastSuccess(s.enabled ? 'شُغّل الإرسال الآلي' : 'أُوقف الإرسال الآلي'); render(); body.querySelector('[data-toggle]').focus(); }
    };
    body.querySelectorAll('[data-day]').forEach(b => b.onclick = () => {
      read();
      const d = Number(b.dataset.day);
      s.send_days = s.send_days.includes(d) ? s.send_days.filter(x => x !== d) : [...s.send_days, d].sort();
      b.dataset.active = String(s.send_days.includes(d)); b.setAttribute('aria-pressed', b.dataset.active);
      dirty = true; refreshLive();
    });
    body.querySelectorAll('input, textarea, select').forEach(i => i.addEventListener('input', () => { dirty = true; refreshLive(); }));
    body.querySelector('[data-save]').onclick = async (e) => {
      busy(e.currentTarget, true);
      if (await save()) { toastSuccess('حُفظت الإعدادات'); render(); } else busy(e.currentTarget, false);
    };
    body.querySelector('[data-test]').onclick = (e) => run(e.currentTarget, 'test');
    const now = body.querySelector('[data-now]');
    now.onclick = () => {
      if (now.dataset.armed !== '1') {   /* تأكيد بنقرة ثانية: الإرسال لا يُسترجع */
        read();
        now.dataset.armed = '1';
        now.classList.add('danger');
        now.textContent = `تأكيد الإرسال إلى ${s.recipients.length}`;
        setTimeout(() => { if (now.isConnected && now.dataset.armed === '1') { now.dataset.armed = ''; now.classList.remove('danger'); now.textContent = 'أرسل الآن'; } }, 5000);
        return;
      }
      run(now, 'now');
    };
    body.querySelector('[data-preview]').onclick = (e) => preview(e.currentTarget);
  }

  async function run(btn, mode) {
    const label = btn.textContent;
    if (dirty && !(await save())) return;
    busy(btn, true, 'جارٍ الإرسال…');
    try {
      const r = await ad.invokeBrief(mode);
      toastSuccess(mode === 'test' ? 'أُرسلت النسخة التجريبية إلى بريدك' : `أُرسل الموجز إلى ${r.count}`);
      log = await ad.listBriefLog(10).catch(() => log);
      render();
    } catch (e) {
      toastError(e.message);
      log = await ad.listBriefLog(10).catch(() => log);
      busy(btn, false, mode === 'now' ? 'أرسل الآن' : label);
      btn.dataset.armed = ''; btn.classList.remove('danger');
    }
  }

  async function preview(btn) {
    if (dirty && !(await save())) return;
    busy(btn, true, 'جارٍ التحضير…');
    try {
      const r = await ad.invokeBrief('preview');
      const pane = mm.querySelector('.bm-preview');
      pane.querySelector('[data-subj]').textContent = r.subject + (r.empty ? ' (لا جديد هذا الأسبوع)' : '');
      pane.querySelector('iframe').srcdoc = r.html;
      pane.hidden = false; body.hidden = true;
      pane.querySelector('[data-back]').focus();
    } catch (e) { toastInfo(e.message); }
    busy(btn, false, 'معاينة');
  }

  mm.querySelector('[data-back]').onclick = () => {
    mm.querySelector('.bm-preview').hidden = true; body.hidden = false;
    body.querySelector('[data-preview]')?.focus();
  };

  render();
}

/* ─── الإطار ─── */
function mount() {
  let m = document.getElementById(ID + '-modal');
  if (m) { m.querySelector('.bm-preview').hidden = true; m.querySelector('.bm-body').hidden = false; return m; }
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = ID + '-backdrop';
  bd.addEventListener('click', close);
  document.body.appendChild(bd);
  m = document.createElement('div');
  m.className = 'modal bm-modal'; m.id = ID + '-modal';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'bm-title');
  m.innerHTML = `
    <div class="modal-head"><h3 id="bm-title">الموجز بالبريد</h3>
      <button class="btn ghost" data-x aria-label="إغلاق">✕</button></div>
    <div class="modal-body bm-body"></div>
    <div class="modal-body bm-preview" hidden>
      <div class="bm-preview-head"><button class="btn sm" data-back>→ رجوع للإعدادات</button><span data-subj></span></div>
      <iframe title="معاينة رسالة الموجز" sandbox=""></iframe>
    </div>`;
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
