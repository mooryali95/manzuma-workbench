/**
 * components/brief.js  (v6.26)
 * نافذة «الموجز الأسبوعي»: تُفتح من «اليوم» (كل المجالس) ومن المدار (المستوى الحالي).
 * تُنسخ نصاً للإرسال، أو تُطبع صفحة واحدة نظيفة قبل الاجتماع.
 */

import { nameText as nm, fixCouncilName } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { buildBrief, briefText } from '../brief-model.js';
import { buildOrbit, daysAr } from '../orbit-model.js';
import { dueAr } from '../decisions-model.js';
import { eventLine } from '../plan-events.js';
import { escapeText as esc } from '../utils.js';
import { toastSuccess, toastInfo } from './toast.js';
import { gregorian } from '../dates.js';
import { softFail } from '../soft-fail.js';
import { verdictFn } from '../health-model.js';   /* L1: الحكم الموحّد */
import { noteExport } from '../app-events.js';

const ID = 'brief';
const fmtDay = (iso) => gregorian(iso, { year: false });

/* level: { type:'all' } أو مستوى المدار؛ title: اسم المستوى */
/* نموذج الموجز مشترك مع الخادم ويحمل الاسم المخزّن؛ يُصحَّح اسم المجلس هنا للعرض والنسخ دون مسّ السجل */
const named = (b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, k === 'title' ? fixCouncilName(v) : !Array.isArray(v) ? v : v.map(r => !r?.council ? r
  : { ...r, council: typeof r.council === 'string' ? fixCouncilName(r.council) : { ...r.council, name_ar: fixCouncilName(r.council.name_ar) } })]));
export function openBrief(store, level = { type: 'all' }, title = 'كل المجالس') {
  const m = buildOrbit(store, level, Date.now(), null, { verdictOf: verdictFn(store) });   /* L1 */
  let b = named(buildBrief({ m, decisions: store.decisions || [], risks: store.full?.risks || [], title }));
  const mm = mount();
  mm.querySelector('#br-title').textContent = 'الموجز الأسبوعي';
  mm.querySelector('.br-body').innerHTML = bodyHtml(b);
  /* v6.44: تغييرات الخطط تصل بعد الفتح فيُعاد رسم الموجز بها */
  store.adapter?.listPlanEvents?.(new Date(Date.now() - 8 * 86400000).toISOString(), 1000).then(ev => {
    if (!ev?.length || !mm.isConnected) return;
    b = named(buildBrief({ m, decisions: store.decisions || [], risks: store.full?.risks || [], planEvents: ev, title }));
    mm.querySelector('.br-body').innerHTML = bodyHtml(b);
  }).catch(softFail('brief:30'));
  mm.querySelector('[data-copy]').textContent = '⧉ نسخ';
  mm.querySelector('[data-copy]').onclick = async (e) => {
    try { await navigator.clipboard.writeText(briefText(b)); e.currentTarget.textContent = '✓ نُسخ'; toastSuccess('نُسخ الموجز، الصقه في رسالة أو بريد'); }
    catch { toastInfo('تعذّر النسخ من هذا المتصفح'); }
  };
  mm.querySelector('[data-print]').onclick = () => {
    document.body.classList.add('br-printing');
    noteExport(store.adapter, 'brief', 'print');
    window.print();
  };
  open(mm);
  mm.querySelector('[data-x]').focus();
}

function bodyHtml(b) {
  const c = b.counts;
  const at = (r) => [r.name, r.council].filter(Boolean).map(esc).join(' · ');
  const sec = (head, n, rows, tone = '', more = 0) => rows.length ? `
    <section class="br-sec ${tone}">
      <h4>${esc(head)} <span class="tnum">${n}</span></h4>
      <ul>${rows.join('')}</ul>
      ${more ? `<p class="br-more">و${more} أخرى في التطبيق.</p>` : ''}
    </section>` : '';
  const li = (main, sub, end = '') => `<li><span class="br-main"><b>${main}</b>${sub ? `<small>${sub}</small>` : ''}</span>${end ? `<span class="br-end tnum">${end}</span>` : ''}</li>`;

  const kpi = (n, label, tone = '') => `<div class="br-kpi ${tone}"><b class="tnum">${n}</b><span>${esc(label)}</span></div>`;
  const body = [
    sec('تكليفات متأخرة', c.overdue, b.overdue.map(r => li(esc(r.action), [r.action_owner && esc(r.action_owner), at(r)].filter(Boolean).join(' · '), esc(dueAr(r)))), 'late', b.overdueMore),
    sec('قرارات تنتظر المجلس', c.waiting, b.waiting.map(r => li(esc(nm(r.name)), esc(r.decision), r.decisionDays ? 'منذ ' + esc(daysAr(r.decisionDays)) : 'اليوم')), 'decision'),
    sec('متأخرة عن خطتها', c.stalled, b.stalled.map(r => li(esc(nm(r.name)), esc(nm(r.council?.name_ar || '')), r.criticalLate ? `${r.criticalLate} حرجة` : '')), 'late'),
    sec('قرارات الأسبوع', c.decided, b.decided.map(r => li(esc(r.outcome), at(r) + (r.action ? ` · تكليف: ${esc(r.action)}` : ''))), 'good', b.decidedMore),
    sec('تستحق خلال أيام', c.soon, b.soon.map(r => li(esc(r.action), [r.action_owner && esc(r.action_owner), at(r)].filter(Boolean).join(' · '), esc(dueAr(r))))),
    sec('تكليفات أُنجزت', c.done, b.done.map(r => li(esc(r.action), [r.action_owner && esc(r.action_owner), at(r)].filter(Boolean).join(' · '))), 'good'),
    sec('ما تغيّر في الخطط', c.planChanged || 0, (b.planned || []).map(r => li(esc(nm(r.name)), r.last.map(e => esc(eventLine(e))).join('<br>'), `${r.count} تغيير`)), '', b.plannedMore)
  ].join('');

  return `
    <p class="br-period">${esc(b.title)} · من ${esc(fmtDay(b.from))} إلى ${esc(fmtDay(b.to))}</p>
    <p class="br-headline">${esc(b.headline)}</p>
    <div class="br-kpis">
      ${kpi(c.decided, 'قرارات الأسبوع', c.decided ? 'good' : '')}
      ${kpi(c.done, 'تكليفات أُنجزت', c.done ? 'good' : '')}
      ${kpi(c.overdue, 'تكليفات متأخرة', c.overdue ? 'late' : '')}
      ${kpi(c.waiting, 'ينتظر قراراً', c.waiting ? 'decision' : '')}
    </div>
    ${body || '<p class="br-empty">لا شيء يستحق الذكر هذا الأسبوع.</p>'}`;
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
  m.className = 'modal br-modal'; m.id = ID + '-modal';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'br-title');
  m.innerHTML = `
    <div class="modal-head"><h3 id="br-title">الموجز الأسبوعي</h3>
      <span class="br-actions">
        <button class="btn sm" data-copy>⧉ نسخ</button>
        <button class="btn sm" data-print>⎙ طباعة</button>
        <button class="btn ghost" data-x aria-label="إغلاق">✕</button>
      </span></div>
    <div class="modal-body br-body" tabindex="0" aria-label="محتوى الموجز"></div>`;
  document.body.appendChild(m);
  m.querySelector('[data-x]').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.dataset.open === 'true') close(); });
  window.addEventListener('afterprint', () => document.body.classList.remove('br-printing'));
  return m;
}
function open(m) { m.dataset.open = 'true'; document.getElementById(ID + '-backdrop').dataset.open = 'true'; }
function close() {
  const m = document.getElementById(ID + '-modal'); if (m) m.dataset.open = 'false';
  const bd = document.getElementById(ID + '-backdrop'); if (bd) bd.dataset.open = 'false';
}
