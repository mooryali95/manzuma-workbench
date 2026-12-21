/**
 * views/seats.js (U3 «مقاعد المجلس»، v6.119)
 *   #seats             ← كل المجالس بقِسيّها، الأحوج أولاً، بحكم «مكتمل / يحتاج إكمال / بانتظار التثبيت»
 *   #seats?council=ID  ← مجلس واحد: القوس الكبير، وبطاقة لكل مقعد بحالته وشاغله وانتمائه (داخلي/خارجي)،
 *                        وأفعال: اشغل · ادعُ · ثبّت · أعِد مقترحاً · فرّغ · الصفة، و«اطلب إكمال المجلس» وعدد المقاعد.
 * التثبيت مستقل عن الانتماء.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { affiliationIn, personOptions, gapActions } from '../governance-model.js';
import { saveMembership } from '../components/resource-memberships.js';
import { termPanel, bindTerms } from '../components/term-panel.js';
import { groupByEntity } from '../entity-group-model.js';   /* S3 */
import { entityGroupsHtml, isOwnerOf, atTopLevel } from '../components/entity-groups.js';
import { crumbsHtml } from '../components/crumbs.js';   /* S3 */
import { crumbsFor, withSection } from '../crumbs-model.js';
import { SEAT_STATES, STATE_KEYS, affKey, affLabel, seatsOf, seatSummary, councilsSeatBoard, nextStates, seatsOn, seatCount, MAX_SEATS } from '../seats-model.js';
import { canEditSeats, assignSeat, setSeatStatus, vacateSeat, setSeatTitle, setSeatCount, createPerson, requestCompletion } from '../seats-actions.js';
import { seatArcSvg } from '../components/seat-arc.js';
import { openForm, confirm as confirmDlg } from '../components/modal.js';
import { toastError } from '../components/toast.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { riyadhToday } from '../dates.js';
import { reqsOn, reqsOf, reqSummary, progressLine } from '../reqs-model.js';   /* U4 */
import { currentScope, scopeCouncilIds, councilInScope } from '../scope.js';

const STATE_VERB = { proposed: 'أعِده مقترحاً', invited: 'ادعُ', confirmed: 'ثبّت' };
const affBadge = (a) => `<span class="st-aff" data-aff="${affKey(a)}">${affLabel(a)}</span>`;
const verdictChip = (S) => `<span class="st-verdict" data-v="${S.verdict.key}">${S.verdict.key === 'complete' ? '🟢' : S.verdict.key === 'needs' ? '🔴' : '🟡'} ${esc(S.verdict.ar)}</span>`;

export function renderSeats(root, store, router, params = {}) {
  const councils = (store.councils || []).filter(c => !c._virtual);
  if (!seatsOn(store)) {
    root.innerHTML = `<section class="st-hero"><h2 class="st-h">مقاعد المجالس</h2></section>
      <div class="tk-setup">لتفعيل المقاعد طبّق ترحيل <code>v6_100_council_seats.sql</code> ثم أعد التحميل.</div>`;
    return;
  }
  const council = params.council ? councils.find(c => String(c.id) === String(params.council)) : null;
  if (council) return renderOne(root, store, router, council);

  const scope = currentScope(store);
  const ids = scopeCouncilIds(store, scope);
  const board = councilsSeatBoard(store.full, councils.filter(c => councilInScope(store, c.id, ids)));
  const scopeNote = scope.label?.kind && scope.label.kind !== 'all'
    ? `<p class="st-sub">ضمن النطاق: ${esc(String(scope.label.text || '').replace(/^●\s*/, ''))}</p>` : '';
  const need = board.filter(b => !b.sum.complete).length;
  const top = atTopLevel(store);   /* S3 (R2): الكيان ثم نوع المجلس في «منظومة قيمة» */
  root.innerHTML = `
    <section class="st-hero">
      <div>
        <h2 class="st-h">مقاعد المجالس</h2>
        <p class="st-sub">${board.length ? (need ? `${need} من ${board.length} ${board.length === 1 ? 'مجلس' : 'مجالس'} لم تكتمل مقاعده بعد.` : 'كل المجالس مكتملة المقاعد.') : 'لا مجالس بعد.'}</p>
        ${scopeNote}
        <p class="st-sub"><a href="#resources?rt=ind" data-people-link>الأفراد ←</a></p>
      </div>
      <div class="st-legend" aria-label="مفتاح الحالات">${STATE_KEYS.map(k => `<span class="st-lg"><i class="st-dot-i" data-state="${k}" aria-hidden="true"></i>${SEAT_STATES[k].ar}</span>`).join('')}</div>
    </section>
    <div class="st-grid${top ? ' eg-flow' : ''}">
      ${top ? entityGroupsHtml(groupByEntity(board, b => b.council.id, store.full, { kindType: 'council' }), (items) => items.map(cardOf).join(''), { isOwner: isOwnerOf(store), orgTag: 'h3', kindTag: 'h4' }) : board.map(cardOf).join('')}
    </div>`;
}
/* بطاقة مجلس في النظرة العامة */
const cardOf = ({ council: c, seats, sum: S }) => `
        <a class="st-card" href="#seats?council=${encodeURIComponent(c.id)}" data-council="${attr(c.id)}">
          <span class="st-card-h"><span class="st-card-n">${esc(c.icon || '🏛')} ${esc(nm(c.name_ar || ''))}</span>${verdictChip(S)}</span>
          ${seatArcSvg(seats, { label: c.name_ar })}
          <span class="st-line tnum">${esc(S.line)}</span>
          <span class="st-bar" aria-hidden="true"><i style="width:${S.pct}%"></i></span>
        </a>`;

function renderOne(root, store, router, council) {
  const draw = () => renderOne(root, store, router, (store.councils || []).find(c => String(c.id) === String(council.id)) || council);
  const seats = seatsOf(store.full, council);
  const S = seatSummary(seats);
  const pending = (store.full.tasks || []).some(t => t.seat_gap_id === council.id && !t.done && !t.deleted_at);
  const can = canEditSeats(store, council);
  root.innerHTML = `
    ${crumbsHtml(withSection(crumbsFor(store.full, { kind: 'council', id: council.id }), { label: 'المقاعد', href: '#seats' }), { extraClass: 'st-crumbs' })}
    <section class="st-hero st-hero-one">
      <div class="st-arc-wrap">${seatArcSvg(seats, { size: 'lg', label: council.name_ar })}
        <div class="st-arc-mid"><b class="tnum">${S.confirmed}/${S.total}</b><span>مثبت</span></div>
      </div>
      <div class="st-hero-t">
        <h2 class="st-h">${esc(council.icon || '🏛')} ${esc(nm(council.name_ar || ''))}</h2>
        <p class="st-sub">${verdictChip(S)} <span class="tnum" data-seat-line>${esc(S.line)}</span></p>
        ${reqsOn(store) ? (() => { const R = reqSummary(reqsOf(store.full, council, riyadhToday())); return `<p class="st-sub tnum"><a class="cn-reqs" data-reqs href="#reqs?council=${encodeURIComponent(council.id)}"${R.overdue ? ' data-late="1"' : ''}>${esc(progressLine(S, R))}</a></p>`; })() : ''}
        <div class="st-acts">
          ${pending && !S.complete ? `<a class="btn sm" href="#tasks?node=council:${encodeURIComponent(council.id)}" data-open-gap>مهمة متابعة مفتوحة</a>` : can && !S.complete && store.tasksEnabled ? '<button type="button" class="btn sm primary" data-complete>📨 اطلب إكمال المجلس</button>' : ''}
          ${can ? `<button type="button" class="btn sm ghost" data-count>عدد المقاعد: <b class="tnum">${seatCount(council)}</b></button>` : ''}
          <a class="btn sm ghost" href="#councils">المجالس</a>
        </div>
      </div>
    </section>
    ${!S.complete ? `<section class="rs-sec" data-seat-gap><h3 class="rs-h3">إكمال المجلس · ${S.missing}</h3>
      <div class="st-acts">${gapActions(seats).map(g => `<button type="button" class="btn sm ghost" data-gap="${g.no}">${g.action} · مقعد ${g.no}</button>`).join('')}</div></section>` : ''}
    ${termPanel(store, council)}
    <div class="st-seats"  role="list" aria-label="المقاعد">
      ${seats.map(s => seatCard(s, can)).join('')}
    </div>`;

  bindTerms(root, store, council, draw);
  root.querySelectorAll('[data-gap]').forEach(b => b.onclick = () => {
    const card = root.querySelector('.st-seat[data-seat="' + b.dataset.gap + '"]');
    card?.scrollIntoView({ block: 'center' });
    card?.querySelector('button')?.focus({ preventScroll: true });
  });
  root.querySelectorAll('[data-fill]').forEach(b => b.addEventListener('click', () => pickPerson(store, council, Number(b.dataset.fill), draw)));
  root.querySelectorAll('[data-to]').forEach(b => b.addEventListener('click', () => {
    const s = seats.find(x => x.no === Number(b.dataset.seat));
    setSeatStatus(store, council, s, b.dataset.to, { after: draw });
  }));
  root.querySelectorAll('[data-vacate]').forEach(b => b.addEventListener('click', () => {
    const s = seats.find(x => x.no === Number(b.dataset.vacate));
    confirmDlg({ title: `تفريغ المقعد ${s.no}`, message: `يُفرَّغ المقعد من «${s.person?.name_ar || ''}» ويبقى الفرد في الموارد.`, confirmLabel: 'فرّغ', danger: true,
      onConfirm: () => vacateSeat(store, council, s, { after: draw }) });
  }));
  root.querySelectorAll('[data-title]').forEach(b => b.addEventListener('click', () => {
    const s = seats.find(x => x.no === Number(b.dataset.title));
    openForm({ title: `صفة المقعد ${s.no}`, fields: [{ name: 'title', label: 'الصفة (اختياري)', value: s.title, placeholder: 'رئيس المجلس، نائب الرئيس، أمين السر…' }],
      confirm: (d) => { setSeatTitle(store, council, s, d.title, { after: draw }); } });
  }));
  root.querySelector('[data-count]')?.addEventListener('click', () => openForm({ title: `عدد مقاعد «${council.name_ar}»`,
    fields: [{ name: 'n', label: `العدد (1–${MAX_SEATS})`, type: 'number', value: String(seatCount(council)) }],
    confirm: (d) => { const n = Number(d.n); if (!Number.isInteger(n) || n < 1 || n > MAX_SEATS) { toastError(`العدد بين 1 و${MAX_SEATS}`); return false; } setSeatCount(store, council, n, { after: draw }); } }));
  root.querySelector('[data-complete]')?.addEventListener('click', () => openForm({ title: 'اطلب إكمال المجلس',
    intro: `تُنشأ مهمة على المجلس بالمقاعد غير المثبتة (${S.missing} من ${S.total}).`,
    fields: [...(store.full.features?.governance ? [{ name: 'person_id', label: 'اختر فرداً من الدليل', type: 'select', options: [{ value: '', label: 'دون ربط بفرد' }, ...personOptions(store.full)] }] : []),
      { name: 'assignee', label: 'المسؤول عن الإكمال', placeholder: 'اسم أو جهة' }, { name: 'due_date', label: 'الموعد', type: 'date', value: plusDays(14) }],
    confirmLabel: 'أنشئ المهمة',
    confirm: async (d) => { const r = await requestCompletion(store, council, { assignee: d.assignee, assignee_individual_id: d.person_id, due_date: d.due_date || null, after: draw }); return r ? undefined : false; } }));
}

function seatCard(s, can) {
  const moves = can && s.person ? nextStates(s.status) : [];
  return `<article class="st-seat" role="listitem" data-seat="${s.no}" data-state="${s.status}">
    <header class="st-seat-h"><span class="st-no tnum">${s.no}</span><span class="st-title">${esc(s.title || 'عضو')}</span>
      <span class="st-pill" data-state="${s.status}">${SEAT_STATES[s.status].icon} ${esc(s.state_ar)}</span></header>
    <div class="st-person">${s.person ? `<b>${esc(nm(s.person.name_ar || ''))}</b> ${affBadge(s.affiliation)}` : '<span class="st-empty">مقعد شاغر</span>'}</div>
    ${s.over ? '<p class="st-over">فوق عدد المقاعد: فرّغه أو زِد العدد.</p>' : ''}
    ${can ? `<div class="st-seat-a">
      ${s.person ? '' : `<button type="button" class="btn sm primary" data-fill="${s.no}">＋ اشغل</button>`}
      ${moves.map(m => `<button type="button" class="btn sm${m === 'confirmed' ? ' primary' : ' ghost'}" data-to="${m}" data-seat="${s.no}">${STATE_VERB[m]}</button>`).join('')}
      ${s.person ? `<button type="button" class="btn sm ghost" data-vacate="${s.no}">فرّغ</button>` : ''}
      <button type="button" class="btn sm ghost" data-title="${s.no}" aria-label="صفة المقعد ${s.no}">✎ الصفة</button>
    </div>` : ''}
  </article>`;
}

function plusDays(n) {
  const d = new Date(riyadhToday() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* اختيار شاغل المقعد: من الموارد أو فرد جديد (خارجي افتراضياً) */
function pickPerson(store, council, no, after) {
  const people = (store.full?.individuals || []).filter(p => !p.deleted_at)
    .sort((a, b) => String(a.name_ar || '').localeCompare(String(b.name_ar || ''), 'ar'));
  openForm({
    title: `اشغل المقعد ${no} في «${council.name_ar}»`,
    fields: [
      { name: 'person', label: 'الفرد', type: 'select', value: people.length ? '' : '__new',
        options: [{ value: '', label: '— اختر من الموارد —' }, { value: '__new', label: '＋ فرد جديد…' },
          ...people.map(p => ({ value: String(p.id), label: `${p.name_ar} · ${affLabel(affiliationIn(store.full, p, council.org_id))} · ${p.id}` }))] },
      { name: 'new_name', label: 'اسم الفرد الجديد', placeholder: 'يُملأ عند اختيار «فرد جديد»' },
      { name: 'new_aff', label: 'انتماؤه', type: 'select', value: 'external', options: [{ value: 'external', label: 'خارجي' }, { value: 'internal', label: 'داخلي' }] },
      { name: 'status', label: 'الحالة', type: 'select', value: 'proposed',
        options: ['proposed', 'invited', 'confirmed'].map(k => ({ value: k, label: SEAT_STATES[k].ar })) }
    ],
    confirmLabel: 'اشغل',
    confirm: async (d) => {
      let id = d.person;
      if (!id) { toastError('اختر فرداً أو «فرد جديد»'); return false; }
      if (id === '__new') {
        if (!String(d.new_name || '').trim()) { toastError('اكتب اسم الفرد الجديد'); return false; }
        try { const p = await createPerson(store, { name_ar: d.new_name, affiliation: d.new_aff }); id = p?.id;
          if (id && council.org_id && store.full.features?.governance && (!store.auth || store.auth.isOwner))
            await saveMembership(store, p, council.org_id, d.new_aff);
        }
        catch (e) { toastError('تعذّر إضافة الفرد: ' + (e?.message || e)); return false; }
        if (!id) return false;
      }
      const ok = await assignSeat(store, council, no, id, { status: d.status, after });
      return ok ? undefined : false;
    }
  });
}
