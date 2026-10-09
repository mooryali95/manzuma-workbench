/**
 * views/meeting.js (v6.7)
 * وضع اجتماع المجلس: جدول أعمال متتابع يُبنى تلقائياً من المدار، شريحة شريحة:
 *   1. الافتتاح: الحكم والأرقام الأربعة
 *   2. متابعة التكليفات السابقة (تُعلَّم «أُنجز» في الجلسة)
 *   3. قرار لكل مبادرة تنتظر قراراً (يُتخذ ويُكلَّف في مكانه)
 *   4. الأطول وقوفاً (ويمكن رفع أي منها للقرار فوراً)
 *   5. المحضر: كل ما تقرر وأُنجز منذ بدء الاجتماع، للنسخ أو الطباعة
 * المسار: #meeting[?c=ID[&pf=ID]] بنفس مستويات المدار.
 * التنقل: الأزرار، أو الأسهم (← التالي في الاتجاه العربي)، وEsc للخروج.
 */

import { ORBIT, applyStages } from '../orbit-config.js';
import { buildOrbit, verdict, ageBand, daysAr } from '../orbit-model.js';
import { followUp, minutesText } from '../decisions-model.js';
import { resolveLevel, levelTitle, routeParams, stageLabel } from './orbit.js';
import { decideFormHtml, bindDecideForm, actionRowHtml, bindDoneToggles, statePill } from '../components/decisions-ui.js';
import { escapeText, escapeAttr } from '../utils.js';
import { toastSuccess, toastError } from '../components/toast.js';

const SESSION_KEY = 'manzuma.meeting.';
let cursor = 0;
let lastKey = '';
let dirty = false;          /* نموذج قيد الكتابة: لا يُعاد الرسم من تحديث حي */
let keyHandler = null;
let order = [];             /* ترتيب شرائح القرار ثابت طوال الاجتماع */

const today = () => new Date().toISOString().slice(0, 10);

/* بداية الاجتماع تُحفظ للجلسة، فتحديث الصفحة لا يضيّع المحضر */
function sessionStart(key, reset = false) {
  const k = SESSION_KEY + key;
  try {
    let v = reset ? null : sessionStorage.getItem(k);
    if (!v) { v = new Date().toISOString(); sessionStorage.setItem(k, v); }
    return v;
  } catch { return new Date(Date.now() - 6 * 3600000).toISOString(); }
}

export function renderMeeting(root, store, router, params = {}) {
  applyStages(store.full?.orbit_stages);
  const level = resolveLevel(store, params);
  if (level.councilId) store.setCouncil(level.councilId);
  const key = JSON.stringify(level);
  if (key !== lastKey) { cursor = 0; lastKey = key; dirty = false; order = []; }
  if (dirty && root.querySelector('.mt')) return;   /* لا نمسح ما يُكتب الآن */

  const start = sessionStart(key);
  const m = buildOrbit(store, level);
  const title = levelTitle(store, level);
  const ids = new Set(m.items.map(i => i.id));
  const byId = new Map(m.items.map(i => [i.id, i]));
  const enabled = store.decisionsEnabled;
  const log = enabled ? store.decisions.filter(d => ids.has(String(d.item_id))) : [];
  const fu = enabled ? followUp(log, null) : { open: [], overdue: 0 };
  /* هامش دقيقة لفرق الساعة بين الجهاز والخادم */
  const t0 = Date.parse(start) - 60000;
  const after = (iso) => iso && Date.parse(iso) >= t0;
  const madeNow = log.filter(d => after(d.decided_at))
    .sort((a, b) => Date.parse(a.decided_at) - Date.parse(b.decided_at));
  const doneNow = log.filter(d => d.action && after(d.action_done_at));

  /* شرائح القرار: المنتظرة الآن + ما تقرر في هذا الاجتماع (يبقى في مكانه بعلامة ✓) */
  const decidedIds = new Set(madeNow.map(d => String(d.item_id)));
  /* الأقدم انتظاراً أولاً، وما يُضاف أثناء الاجتماع يلحق بالآخر؛ القرار المتخذ يبقى في موضعه */
  const decisionItems = [
    ...m.decisions,
    ...m.items.filter(i => !i.decision && decidedIds.has(i.id))
  ];
  for (const it of decisionItems) if (!order.includes(it.id)) order.push(it.id);
  decisionItems.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

  const slides = [{ kind: 'open' }];
  if (fu.open.length || doneNow.length) slides.push({ kind: 'actions' });
  decisionItems.forEach(it => slides.push({ kind: 'decision', it }));
  if (m.longest.length) slides.push({ kind: 'stuck' });
  slides.push({ kind: 'minutes' });
  cursor = Math.max(0, Math.min(cursor, slides.length - 1));
  const sl = slides[cursor];

  const ctx = { store, router, level, m, fu, byId, madeNow, doneNow, log, title, start, enabled };
  const isOwner = !store.auth || store.auth.isOwner;

  root.innerHTML = `
    <section class="mt" aria-roledescription="عرض الاجتماع">
      <header class="mt-top">
        <button class="btn-icon" data-exit aria-label="خروج من الاجتماع (Esc)" title="خروج (Esc)">✕</button>
        <div class="mt-top-title">
          <p>اجتماع · ${escapeText(today())}</p>
          <h2>${escapeText(title)}</h2>
        </div>
        <span class="mt-step tnum" aria-live="polite">${cursor + 1} / ${slides.length}</span>
      </header>
      <nav class="mt-rail" aria-label="جدول الأعمال">
        ${slides.map((s, i) => `<button class="mt-pip ${s.kind}${i === cursor ? ' on' : ''}${pipDone(s, decidedIds) ? ' done' : ''}"
          data-go="${i}" aria-label="${escapeAttr(pipLabel(s))}" title="${escapeAttr(pipLabel(s))}"></button>`).join('')}
      </nav>
      <article class="mt-slide" data-kind="${sl.kind}">
        ${slideHtml(sl, ctx, isOwner, decidedIds)}
      </article>
      <footer class="mt-nav">
        <button class="btn" data-prev ${cursor === 0 ? 'disabled' : ''}>→ السابق</button>
        <span class="mt-next-label">${cursor < slides.length - 1 ? escapeText(pipLabel(slides[cursor + 1])) : ''}</span>
        <button class="btn primary" data-next ${cursor === slides.length - 1 ? 'disabled' : ''}>التالي ←</button>
      </footer>
    </section>`;

  const go = (i) => { cursor = Math.max(0, Math.min(i, slides.length - 1)); dirty = false; renderMeeting(root, store, router, params); };
  root.querySelector('[data-prev]').addEventListener('click', () => go(cursor - 1));
  root.querySelector('[data-next]').addEventListener('click', () => go(cursor + 1));
  root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(+b.dataset.go)));
  root.querySelector('[data-exit]').addEventListener('click', () => router.navigate('orbit', routeParams(level)));

  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = (e) => {
    if (!location.hash.startsWith('#meeting')) { document.removeEventListener('keydown', keyHandler); keyHandler = null; return; }
    if (e.target.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('.ob-card-bg, .modal')) return;
    if (e.key === 'ArrowLeft' || e.key === 'PageDown') { e.preventDefault(); go(cursor + 1); }
    else if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); go(cursor - 1); }
    else if (e.key === 'Escape') router.navigate('orbit', routeParams(level));
  };
  document.addEventListener('keydown', keyHandler);

  wireSlide(root, sl, ctx, () => renderMeeting(root, store, router, params), () => go(cursor + 1), params);
}

function pipLabel(s) {
  return s.kind === 'open' ? 'الافتتاح'
    : s.kind === 'actions' ? 'متابعة التكليفات'
    : s.kind === 'decision' ? `قرار: ${s.it.name}`
    : s.kind === 'stuck' ? 'الأطول وقوفاً' : 'المحضر';
}
const pipDone = (s, decidedIds) => s.kind === 'decision' && !s.it.decision && decidedIds.has(s.it.id);

/* ─── الشرائح ─── */
function slideHtml(sl, ctx, isOwner, decidedIds) {
  const { m, fu, madeNow, store } = ctx;
  if (sl.kind === 'open') {
    const neck = m.neck ? `${stageLabel(m.neck.stage)}${m.neckSector ? ` · ${m.neckSector.name}` : ''}` : 'لا عنق ظاهر';
    return `
      <p class="mt-eyebrow">الافتتاح</p>
      <p class="mt-verdict">${escapeText(verdict(m, isOwner))}</p>
      <div class="mt-nums">
        ${num('قرارات تنتظر', m.decisions.length, m.decisions.length ? 'decision' : '')}
        ${ctx.enabled ? num('تكليفات مفتوحة', fu.open.length) : ''}
        ${ctx.enabled ? num('متأخرة عن موعدها', fu.overdue, fu.overdue ? 'late' : '') : ''}
        ${num('مبادرات متأخرة الوقوف', m.late, m.late ? 'late' : '')}
      </div>
      <p class="mt-neck"><span>عنق الزجاجة</span>${escapeText(neck)}</p>
      ${!ctx.enabled ? '<p class="mt-note">لحفظ القرارات وتكليفاتها في سجل دائم طبّق ترحيل <code>supabase/migrations/v6_7_decisions.sql</code>. الاجتماع يعمل الآن للعرض فقط.</p>' : ''}
      <p class="mt-hint">جدول الأعمال مبني من المدار: التكليفات السابقة، ثم القرارات المنتظرة، ثم الأطول وقوفاً، ثم المحضر.</p>`;
  }
  if (sl.kind === 'actions') {
    const where = (a) => whereOf(ctx.byId.get(String(a.item_id)), ctx.level);
    return `
      <p class="mt-eyebrow">متابعة التكليفات</p>
      <h3 class="mt-h">${fu.open.length ? `${fu.open.length} ${fu.open.length === 1 ? 'تكليف مفتوح' : 'تكليفات مفتوحة'}${fu.overdue ? `، ${fu.overdue} متأخرة` : ''}` : 'كل التكليفات أُنجزت ✓'}</h3>
      <div class="mt-actions">${fu.open.map(a => actionRowHtml(a, ctx.byId.get(String(a.item_id))?.name, where(a), store.canWrite)).join('')}</div>
      ${ctx.doneNow.length ? `<h4 class="mt-sub">أُنجز في هذا الاجتماع</h4>
        <div class="mt-actions">${ctx.doneNow.map(a => actionRowHtml({ ...a, state: 'done' }, ctx.byId.get(String(a.item_id))?.name, where(a), false)).join('')}</div>` : ''}`;
  }
  if (sl.kind === 'decision') {
    const it = sl.it;
    const made = madeNow.filter(d => String(d.item_id) === it.id).at(-1);
    const path = [it.council?.name_ar, it.portfolio?.name_ar, it.concept?.name].filter(Boolean).join(' ‹ ');
    return `
      <p class="mt-eyebrow">قرار</p>
      <p class="mt-path">${escapeText(path)}</p>
      <h3 class="mt-h big">${escapeText(it.name)}</h3>
      <div class="mt-facts">
        <span>المحطة <b>${escapeText(stageLabel(it.stage))}${it.estimated ? ' (مقدّرة)' : ''}</b></span>
        <span>واقفة <b class="tnum ${ageBand(it.days)}">${escapeText(daysAr(it.days))}</b></span>
        <span>الأهمية <b>${ORBIT.importance[it.importance]}</b></span>
        ${it.criticalLate ? `<span class="warn">مهام حرجة متأخرة <b class="tnum">${it.criticalLate}</b></span>` : ''}
      </div>
      ${it.decision ? `
        <div class="mt-question"><span>السؤال المطروح · منذ ${escapeText(daysAr(it.decisionDays))}</span><p>${escapeText(it.decision)}</p></div>
        ${ctx.enabled && store.canWrite ? `<div class="mt-decide">${decideFormHtml(null, { cancelLabel: 'تأجيل للاجتماع القادم' })}</div>`
          : `<p class="mt-note">${store.canWrite ? 'طبّق ترحيل سجل القرارات لاتخاذ القرار من هنا.' : 'اتخاذ القرار لمن له صلاحية الكتابة.'}</p>`}`
      : made ? `
        <div class="mt-made">
          <span>✓ اتُّخذ القرار في هذا الاجتماع</span>
          ${made.question ? `<p class="mt-made-q">${escapeText(made.question)}</p>` : ''}
          <p class="mt-made-o">${escapeText(made.outcome)}</p>
          ${made.action ? `<p class="mt-made-a">التكليف: ${escapeText(made.action)}${made.action_owner ? ` · ${escapeText(made.action_owner)}` : ''} ${statePill(made)}</p>` : ''}
        </div>` : ''}
      <button class="btn sm" data-open-item>صفحة المشروع</button>`;
  }
  if (sl.kind === 'stuck') {
    return `
      <p class="mt-eyebrow">الأطول وقوفاً</p>
      <h3 class="mt-h">ما الذي يحرّك هذه المبادرات؟</h3>
      <div class="mt-stuck">
        ${m.longest.slice(0, 6).map(it => `
          <div class="mt-stuck-row" data-row="${escapeAttr(it.id)}">
            <div class="mt-stuck-main">
              <b>${escapeText(it.name)}</b>
              <span>${escapeText(whereOf(it, ctx.level))} · ${escapeText(stageLabel(it.stage))}</span>
            </div>
            <span class="mt-stuck-days tnum ${ageBand(it.days)}">${escapeText(daysAr(it.days))}</span>
            ${store.canWrite || store.isProposer ? `<button class="btn sm" data-raise="${escapeAttr(it.id)}">ارفع للقرار</button>` : ''}
          </div>`).join('')}
      </div>`;
  }
  /* المحضر */
  const names = new Map([...ctx.byId.values()].map(i => [i.id, i.name]));
  return `
    <p class="mt-eyebrow">المحضر</p>
    <h3 class="mt-h">${madeNow.length ? `${madeNow.length} ${madeNow.length === 1 ? 'قرار' : 'قرارات'} في هذا الاجتماع` : 'لم تُتخذ قرارات بعد'}</h3>
    ${madeNow.length ? `<ol class="mt-minutes">${madeNow.map(d => `
      <li><b>${escapeText(names.get(String(d.item_id)) || '')}</b>
        <p>${escapeText(d.outcome)}</p>
        ${d.action ? `<p class="mt-made-a">التكليف: ${escapeText(d.action)}${d.action_owner ? ` · ${escapeText(d.action_owner)}` : ''}${d.action_due ? ` · ${escapeText(d.action_due)}` : ''}</p>` : ''}
      </li>`).join('')}</ol>` : '<p class="ob-none">القرارات التي تُعتمد في الشرائح السابقة تظهر هنا تلقائياً.</p>'}
    ${ctx.doneNow.length ? `<p class="mt-sub">وأُنجز ${ctx.doneNow.length} ${ctx.doneNow.length === 1 ? 'تكليف' : 'تكليفات'} من اجتماعات سابقة.</p>` : ''}
    <div class="mt-min-acts">
      <button class="btn primary sm" data-copy ${madeNow.length || ctx.doneNow.length ? '' : 'disabled'}>⧉ نسخ المحضر</button>
      <button class="btn sm" data-print>⎙ طباعة</button>
      <button class="btn sm" data-new title="يبدأ محضراً جديداً من الآن">↺ اجتماع جديد</button>
    </div>`;
}

function num(label, n, tone = '') {
  return `<div class="mt-num ${tone}"><b class="tnum">${n}</b><span>${escapeText(label)}</span></div>`;
}
function whereOf(it, level) {
  if (!it) return '';
  return level.type === 'all' ? (it.council?.name_ar || '') : (it.portfolio?.name_ar || it.concept?.name || '');
}

/* ─── ربط الشريحة ─── */
function wireSlide(root, sl, ctx, rerender, next, params) {
  const { store, router } = ctx;
  bindDoneToggles(root, store, rerender);
  root.querySelectorAll('.dc-row-main[data-item]').forEach(b => b.addEventListener('click', () => openItem(ctx, b.dataset.item)));

  if (sl.kind === 'decision') {
    root.querySelector('[data-open-item]')?.addEventListener('click', () => openItem(ctx, sl.it.id));
    const form = root.querySelector('[data-decide]');
    if (form) {
      form.addEventListener('input', () => { dirty = true; }, { once: true });
      bindDecideForm(form, store, sl.it, {
        onDone: () => { dirty = false; rerender(); },
        onCancel: () => { dirty = false; next(); },
        autofocus: false
      });
    }
  }

  root.querySelectorAll('[data-raise]').forEach(b => b.addEventListener('click', () => {
    const row = b.closest('.mt-stuck-row');
    if (row.querySelector('form')) return;
    const it = ctx.byId.get(b.dataset.raise);
    const f = document.createElement('form');
    f.className = 'mt-raise';
    f.innerHTML = `<input name="q" maxlength="280" required placeholder="ما السؤال الذي يحتاج قرار المجلس؟" aria-label="السؤال">
      <button class="btn primary sm" type="submit">أضف لجدول الأعمال</button>`;
    row.appendChild(f);
    const inp = f.querySelector('input');
    inp.focus();
    inp.addEventListener('input', () => { dirty = true; }, { once: true });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = inp.value.trim();
      if (!q) return;
      try {
        await store.actUpdate(it.tb, it.raw.id, { orbit_decision: q }, `رفع للقرار: «${it.name}»`);
        toastSuccess('أُضيف لجدول الأعمال');
        dirty = false; rerender();
      } catch (err) {
        if (err.code === 'PROPOSAL_SUBMITTED') { dirty = false; return; }
        toastError('فشل: ' + err.message);
      }
    });
  }));

  if (sl.kind === 'minutes') {
    root.querySelector('[data-copy]')?.addEventListener('click', async () => {
      const names = new Map([...ctx.byId.values()].map(i => [i.id, i.name]));
      const text = minutesText({ title: ctx.title, date: today(), decisions: ctx.madeNow, names, followed: ctx.doneNow });
      try { await navigator.clipboard.writeText(text); toastSuccess('نُسخ المحضر'); }
      catch { toastError('تعذّر النسخ من المتصفح'); }
    });
    root.querySelector('[data-print]')?.addEventListener('click', () => window.print());
    root.querySelector('[data-new]')?.addEventListener('click', () => {
      sessionStart(JSON.stringify(ctx.level), true);
      cursor = 0; order = [];
      toastSuccess('بدأ اجتماع جديد');
      renderMeeting(root, store, router, params);
    });
  }
}

function openItem(ctx, id) {
  const it = ctx.byId.get(String(id));
  if (!it) return;
  if (it.council?.id) ctx.store.setCouncil(it.council.id);
  ctx.router.navigate('project', { id: it.id });
}
