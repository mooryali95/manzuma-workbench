/**
 * components/council-card.js (Q4 «بطاقة المجلس الموحدة»)
 * يرسم بطاقة المجلس فوق js/council-card-model.js: الرأس، قوس المقاعد، شريط المتطلبات، الاجتماع القادم، والأفعال.
 * والمجموعات بملخصها (عدد المجالس، متوسط الإنجاز، المتطلب الأكثر نقصاً). الألوان من css/council-card.css (tokens وحدها).
 */
import { nameText as nm, saidIn } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { seatArcSvg } from './seat-arc.js';
import { beside } from '../ar.js';
import { dualDate } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const tone = (k) => ({ complete: 'good', needs: 'warn', late: 'danger' }[k] || 'warn');

function seatsHtml(c) {
  if (!c.seats) return '';
  return `<a class="cc-seats cn-seats" data-seats href="${attr(c.hrefs.seats)}" title="مقاعد المجلس">
      ${seatArcSvg(c.seats.list, { label: nm(c.name) })}
      <span class="cc-seats-line tnum" data-cc-seats>${esc(c.seats.line)}</span></a>`;
}

function reqsHtml(c) {
  const r = c.reqs;
  if (!r) return '';
  if (!r.seeded) return `<a class="cc-reqs" data-reqs data-cc-reqs href="${attr(c.hrefs.reqs)}"><span class="cc-reqs-h">المتطلبات</span><span class="cc-muted">لم تُنشأ متطلبات</span></a>`;
  return `<a class="cc-reqs" data-reqs data-cc-reqs href="${attr(c.hrefs.reqs)}"${r.overdue ? ' data-late="1"' : ''}>
      <span class="cc-reqs-h tnum">المتطلبات ${r.done}/${r.total}${r.overdue ? ` <b class="cc-late" data-cc-overdue="${r.overdue}">⚠ ${r.overdue} متأخر</b>` : ''}</span>
      <span class="cc-bar" role="img" aria-label="${attr(`المتطلبات ${r.done} من ${r.total}`)}"><i style="width:${r.pct}%"></i></span>
      ${r.firstMissing ? `<span class="cc-miss" data-cc-first>الناقص أولاً: ${esc(r.firstMissing)}</span>` : '<span class="cc-miss done">كل المتطلبات منجزة</span>'}</a>`;
}

function meetingHtml(c, can, by = '') {
  const m = c.meeting;
  if (m) return `<p class="cc-meet" data-cc-meeting="${attr(m.date)}"><span aria-hidden="true">📅</span>
      <span>الاجتماع القادم: <b>${esc(dualDate(m.date))}</b>${m.pending ? ` · <span class="tnum">${m.pending}</span> ${m.pending === 1 ? 'قرار معلّق' : 'قرارات معلّقة'}` : ''}</span>
      ${by ? `<small class="cc-muted" data-cc-by>الموعد من ${esc(by)}، ولا يعدّله غير كاتبه.</small>` : can ? `<button class="btn sm" type="button" data-cc-schedule="${attr(c.id)}">تعديل</button>` : ''}</p>`;
  return `<p class="cc-meet none" data-cc-meeting=""><span aria-hidden="true">📅</span><span>لا اجتماع مجدول${c.pending ? ` · <span class="tnum">${c.pending}</span> ${c.pending === 1 ? 'قرار معلّق' : 'قرارات معلّقة'}` : ''}</span>
      ${can ? `<button class="btn sm" type="button" data-cc-schedule="${attr(c.id)}">جدولة</button>` : ''}</p>`;
}

/**
 * councilCardHtml(card, opts) — opts: { can (الكتابة)، current، extra (HTML بعد الرأس)، tools (أزرار ✎ ⚙) }
 */
export function councilCardHtml(c, { can = false, current = false, extra = '', tools = '', color = '', by = {} } = {}) {
  /* السطر الثاني يضيف إلى الاسم ولا يعيده: ما قاله الاسم (النوع، الكيان) يسقط منه */
  const track = c.track && !String(c.kind?.label || '').startsWith(c.track) ? c.track : '';
  const sub = [c.kind && { t: c.kind.label, at: ` class="kind-chip" data-kind="${attr(c.kind.id)}"` }, track && { t: track, at: ' data-track' }, c.org?.name && { t: nm(c.org.name) }, c.brand?.name && { t: c.brand.name }].filter(x => x && !saidIn(c.name, x.t));
  const needsMore = c.status !== 'complete';
  return `<article class="cn-card cc-card${current ? ' current' : ''}" data-enter="${attr(c.id)}" data-cc="${attr(c.id)}" data-cc-status="${attr(c.status)}" aria-label="${attr(nm(c.name))}"${color ? ` style="--cn:${attr(color)}"` : ''}>
    <header class="cc-head">
      <span class="cc-icon" aria-hidden="true">${esc(c.icon)}</span>
      <div class="cc-title">
        <h3 class="cc-name">${esc(nm(c.name))}</h3>
        ${sub.length ? `<p class="cc-sub">${sub.map(s => `<span${s.at || ''}>${esc(s.t)}</span>`).join('<i aria-hidden="true">·</i>')}</p>` : ''}
      </div>
      <span class="cc-status ${tone(c.status)}" data-cc-state>${esc(c.status_ar)}</span>
    </header>
    ${extra}
    <div class="cc-body">${seatsHtml(c)}${reqsHtml(c)}</div>
    ${meetingHtml(c, can, by.meeting)}
    <footer class="cc-actions">
      <button class="btn sm" type="button" data-meeting="${attr(c.id)}">▶ وضع الاجتماع</button>
      ${can && needsMore && by.request ? `<small class="cc-muted" data-cc-asked>الطلب من ${esc(by.request)}</small>` : can && needsMore ? `<button class="btn sm" type="button" data-cc-request="${attr(c.id)}">اطلب الإكمال</button>` : ''}
      <span class="cc-tools">${tools}</span>
      <button class="btn sm primary" type="button" data-enter="${attr(c.id)}" data-cc-open aria-label="${attr(`افتح ${nm(c.name)}`)}">افتح ←</button>
    </footer>
  </article>`;
}

/* ملخص المجموعة فوقها */
export function groupSummaryHtml(s) {
  if (!s || !s.councils) return '';
  return `<p class="cc-gsum" data-cc-gsum>
    <span><b class="tnum">${s.councils}</b> ${beside(s.councils, 'council')}</span>
    <span>متوسط الإنجاز <b class="tnum">${s.avg}٪</b></span>
    ${s.mostMissing ? `<span class="cc-gmiss" data-cc-gmiss>${esc(s.mostMissing.title)} ناقص في <b class="tnum">${s.mostMissing.count}</b> من <b class="tnum">${s.mostMissing.of}</b></span>` : '<span class="cc-gok">لا متطلبات ناقصة</span>'}
  </p>`;
}
