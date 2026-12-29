/**
 * components/meeting-mode.js (v6.8، v6.8.3 متابعة التكليفات والمحضر)
 * وضع اجتماع المجلس: عرض متتابع بملء الشاشة يغني عن تجهيز عرض تقديمي.
 * الشريحة الأولى حكم المستوى، ثم شريحة لكل قطاع، ثم خلاصة القرارات المطلوبة.
 * التنقل: الأسهم أو المسافة أو النقر · Esc للخروج. سمة فاتحة.
 */

import { nameText as nm, TOP_NAME } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { ORBIT } from '../orbit-config.js';
import { count } from '../ar.js';   /* v6.58 (L-04، L-09): العدّ بصيغه، و«أطول وقوف» = neck.max */
import { meetingSlides, flowSentence, daysAr, planBand } from '../orbit-model.js';
import { verdictLine } from './scope-kpis.js';
import { escapeText, escapeAttr } from '../utils.js';
import { dualDate } from '../dates.js';
import { softFail } from '../soft-fail.js';

const stageLabel = (k) => ORBIT.stages.find(s => s.key === k)?.label || k;

export function openMeeting(m, { title, isOwner, verdict = null, lateCount = m.late, onOpenItem, followUp, followed = null, minutes, miSummary }) {
  /* v6.8.3: التكليفات المفتوحة أول الاجتماع، والمحضر آخره (حين يتوفر سجل القرارات) */
  const slides = [
    { kind: 'cover' },
    ...(followUp && followUp().length ? [{ kind: 'follow' }] : []),
    ...(followed && followed().n ? [{ kind: 'followed' }] : []),   /* v6_115: «يتابعها المجلس» */
    ...meetingSlides(m).map(s => ({ kind: 'sector', s })),
    { kind: 'decisions' },
    ...(miSummary ? [{ kind: 'mi' }] : []),   /* MI: آخر اجتماع مستورد للمجلس، قبل المحضر */
    ...(minutes ? [{ kind: 'minutes' }] : [])
  ];
  let i = 0;
  const el = document.createElement('div');
  el.className = 'mt';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'وضع الاجتماع');
  document.body.appendChild(el);
  document.body.classList.add('mt-open');

  const close = () => {
    document.removeEventListener('keydown', onKey);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(softFail('meeting-mode:36'));
    el.remove(); document.body.classList.remove('mt-open');
  };
  const go = (d) => { i = Math.max(0, Math.min(slides.length - 1, i + d)); draw(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); go(1); }   /* اتجاه عربي */
    else if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
    else if (e.key === 'Home') { i = 0; draw(); } else if (e.key === 'End') { i = slides.length - 1; draw(); }
  };
  document.addEventListener('keydown', onKey);
  /* ملء الشاشة على الصفحة كلها (لا على العنصر) لتظهر بطاقة المبادرة فوقه */
  document.documentElement.requestFullscreen?.().catch(softFail('meeting-mode:48'));

  const itemRow = (it, meta) => `
    <button class="mt-row" data-item="${escapeAttr(it.id)}">
      <span class="mt-row-name">${escapeText(nm(it.name))}</span>
      <span class="mt-row-meta">${meta}</span></button>`;

  const body = () => {
    const sl = slides[i];
    if (sl.kind === 'cover') {
      return `<div class="mt-cover">
        <p class="mt-kicker">${escapeText(dualDate(new Date(), { weekday: true }))}</p>
        <h1>${escapeText(title)}</h1>
        <p class="mt-verdict">${verdict ? verdictLine(verdict, flowSentence(m, isOwner)) : escapeText(flowSentence(m, isOwner))}</p>
        <div class="mt-kpis">
          ${kpi(m.items.length === 1 ? 'عمل' : m.items.length === 2 ? 'عملان' : m.items.length >= 3 && m.items.length <= 10 ? 'أعمال' : 'عملاً', m.items.length)}
          ${kpi(isOwner ? 'ينتظر قرارك' : 'ينتظر قراراً', m.decisions.length, m.decisions.length ? 'decision' : '')}
          ${kpi('متأخر', lateCount, lateCount ? 'late' : '')}
          ${kpi('تجاوز حدّ العمل', m.overWip.length, m.overWip.length ? 'late' : '')}
        </div></div>`;
    }
    if (sl.kind === 'follow') {
      const acts = followUp();
      return `<div class="mt-sector">
        <header><h2>متابعة تكليفات الاجتماعات السابقة</h2><span class="mt-sub">${count(acts.length, ['تكليف مفتوح', 'تكليفان مفتوحان', 'تكليفات مفتوحة', 'تكليفاً مفتوحاً'], { oneLabel: false })}، الأقرب موعداً أولاً</span></header>
        <div class="mt-list wide">${acts.map(a => `
          <button class="mt-row" data-item="${escapeAttr(a.item_id)}">
            <span class="mt-row-name">${escapeText(a.action)}</span>
            <span class="mt-row-meta">${escapeText(a.itemName || '')}${a.action_owner ? ` · ${escapeText(a.action_owner)}` : ''} · <b class="${a.state === 'overdue' ? 'late' : ''}">${escapeText(a.stateLabel)}</b></span>
          </button>`).join('')}</div></div>`;
    }
    if (sl.kind === 'followed') {
      const f = followed();
      return `<div class="mt-sector" data-mt="followed">
        <header><h2>يتابعها المجلس</h2><span class="mt-sub">${count(f.n, 'task')}${f.late ? ` · متأخر ${f.late}` : ''}</span></header>
        ${f.groups.map(g => `<h3>${escapeText(g.name)}</h3><ul class="mt-list wide mt-tasks">${g.rows.map(l => `<li class="mt-row"><span class="mt-row-name">${escapeText(l.task.title || 'بلا عنوان')}</span>
          <span class="mt-row-meta">${l.task.assignee ? escapeText(l.task.assignee) + ' · ' : ''}${l.late ? `<b class="late">${escapeText(l.when)}</b>` : escapeText(l.when)}</span></li>`).join('')}</ul>`).join('')}</div>`;
    }
    if (sl.kind === 'mi') {
      const r = miSummary;
      const li = (xs) => `<ul class="mt-mi-list">${xs.map(x => `<li>${escapeText(x.text)}</li>`).join('')}</ul>`;
      return `<div class="mt-sector" data-mt="mi">
        <header><h2>📥 ملخص اجتماع MI</h2><span class="mt-sub">${escapeText(r.title || '')}${r.when ? ` · ${escapeText(r.when)}` : ''}</span></header>
        ${r.summary ? `<p class="mt-mi-sum">${escapeText(r.summary)}</p>` : '<p class="mt-empty">لا ملخص لهذا الاجتماع.</p>'}
        ${(r.decisions || []).length ? `<h3>قرارات مقترحة</h3>${li(r.decisions)}` : ''}
        ${(r.actions || []).length ? `<h3>تكليفات مقترحة</h3>${li(r.actions)}` : ''}</div>`;
    }
    if (sl.kind === 'minutes') {
      const mn = minutes();
      return `<div class="mt-sector">
        <header><h2>محضر الاجتماع</h2><span class="mt-sub">${mn.count ? `${mn.count} قرار سُجّل في هذا الاجتماع` : 'لم يُسجَّل قرار بعد'}</span></header>
        ${mn.count ? `<pre class="mt-minutes">${escapeText(mn.text)}</pre>
          <p><button class="btn primary" data-copy>📋 نسخ المحضر</button></p>`
          : '<p class="mt-empty">افتح أي عمل من شريحة القرارات واضغط «اتخاذ القرار» ليُسجَّل هنا.</p>'}</div>`;
    }
    if (sl.kind === 'decisions') {
      return `<div class="mt-sector">
        <header><h2>القرارات المطلوبة في هذا الاجتماع</h2><span class="mt-sub">${m.decisions.length ? `${count(m.decisions.length, 'decision')}، الأقدم أولاً` : ''}</span></header>
        ${m.decisions.length ? `<div class="mt-list wide">${m.decisions.map(it => itemRow(it,
          `<em>${escapeText(it.decision)}</em> · ${escapeText(nm(it.council?.name_ar || ''))} · <b>${daysAr(it.decisionDays)}</b>`)).join('')}</div>`
          : '<p class="mt-empty">لا قرارات معلّقة ✓</p>'}</div>`;
    }
    const s = sl.s;
    return `<div class="mt-sector" style="--c:${escapeAttr(s.sector.color)}">
      <header><h2>${escapeText(`${s.sector.icon} ${nm(s.sector.name)}`)}</h2>
        <span class="mt-sub">${s.neck && s.neck.max ? `العنق في «${escapeText(stageLabel(s.neck.stage))}»: أطول وقوف ${daysAr(s.neck.max)}` : (s.late ? count(s.late, ['عمل متأخر', 'عملان متأخران', 'أعمال متأخرة', 'عملاً متأخراً']) : s.total ? 'لا عمل واقف في محطته' : 'لا أعمال بعد')}</span></header>
      <div class="mt-kpis">
        ${kpi('مفتوحة من حدّ ' + s.sector.wip, s.open, s.overWip ? 'late' : '')}
        ${kpi('قرارات معلّقة', s.decisions.length, s.decisions.length ? 'decision' : '')}
        ${kpi('متأخر', s.late, s.late ? 'late' : '')}
        ${kpi('مهام حرجة متأخرة', s.criticalLate, s.criticalLate ? 'late' : '')}
      </div>
      <div class="mt-cols">
        <section><h3>ينتظر قراراً</h3>${s.decisions.length ? `<div class="mt-list">${s.decisions.map(it =>
          itemRow(it, `<em>${escapeText(it.decision)}</em> · <b>${daysAr(it.decisionDays)}</b>`)).join('')}</div>` : '<p class="mt-empty">لا شيء ✓</p>'}</section>
        <section><h3>الأطول وقوفاً</h3>${s.longest.length ? `<div class="mt-list">${s.longest.map(it =>
          itemRow(it, `${escapeText(stageLabel(it.stage))} · <b class="${planBand(it)}">${daysAr(it.days)}</b>`)).join('')}</div>` : '<p class="mt-empty">لا شيء</p>'}</section>
      </div></div>`;
  };

  const draw = () => {
    el.innerHTML = `
      <div class="mt-bar">
        <span class="mt-brand" dir="ltr"><svg class="brand-mark" viewBox="0 0 74 16" aria-hidden="true" focusable="false"><circle class="bm-1" cx="8" cy="8" r="8"/><circle class="bm-2" cx="27.3" cy="8" r="8"/><circle class="bm-3" cx="46.6" cy="8" r="8"/><circle class="bm-4" cx="66" cy="8" r="8"/></svg><span class="sr-only">${escapeText(TOP_NAME)}</span></span>
        <span class="mt-title">${escapeText(title)}</span>
        <span class="mt-pos tnum">${i + 1} / ${slides.length}</span>
        <button class="btn sm" data-x aria-label="خروج من وضع الاجتماع">✕ خروج</button>
      </div>
      <main class="mt-stage" aria-live="polite">${body()}</main>
      <nav class="mt-nav">
        <button class="btn" data-prev ${i === 0 ? 'disabled' : ''} aria-label="السابق">→ السابق</button>
        <div class="mt-dots">${slides.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
        <button class="btn primary" data-next ${i === slides.length - 1 ? 'disabled' : ''} aria-label="التالي">التالي ←</button>
      </nav>`;
    el.querySelector('[data-x]').onclick = close;
    el.querySelector('[data-prev]').onclick = () => go(-1);
    el.querySelector('[data-next]').onclick = () => go(1);
    el.querySelectorAll('[data-item]').forEach(b => b.onclick = () => {
      const it = m.items.find(x => String(x.id) === b.dataset.item);
      if (it && onOpenItem) onOpenItem(it);
    });
    el.querySelector('[data-copy]')?.addEventListener('click', async (e) => {
      try { await navigator.clipboard.writeText(minutes().text); e.target.textContent = '✓ نُسخ'; }
      catch { e.target.textContent = 'تعذّر النسخ، حدّد النص وانسخه'; }
    });
    el.querySelector('[data-next]:not([disabled])')?.focus();
  };
  draw();
}

function kpi(label, value, tone = '') {
  return `<div class="mt-kpi ${tone}"><b class="tnum">${value}</b><span>${escapeText(label)}</span></div>`;
}
