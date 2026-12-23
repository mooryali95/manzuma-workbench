/**
 * views/seats.js (U3 «مقاعد المجلس»، v6.119)
 *   #seats             ← كل المجالس بقِسيّها، الأحوج أولاً، بحكم «مكتمل / يحتاج إكمال / بانتظار التثبيت»
 *   #seats?council=ID  ← يُحوَّل إلى صفحة المجلس (#council?id=ID&sec=seats، T4)؛ وقسم المقاعد فيها renderSeatsOf:
 *                        صف لكل مقعد بحالته وشاغله وانتمائه (داخلي/خارجي)، وأفعال: اشغل · ادعُ · ثبّت · أعِد مقترحاً · فرّغ · الصفة، وعدد المقاعد.
 * التثبيت مستقل عن الانتماء.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { affiliationIn } from '../governance-model.js';
import { saveMembership } from '../components/resource-memberships.js';
import { groupByEntity } from '../entity-group-model.js';   /* S3 */
import { entityGroupsHtml, isOwnerOf, atTopLevel } from '../components/entity-groups.js';
import { SEAT_STATES, STATE_KEYS, affKey, affLabel, seatsOf, seatSummary, councilsSeatBoard, nextStates, seatsOn, seatCount, MAX_SEATS } from '../seats-model.js';
import { assignSeat, setSeatStatus, vacateSeat, setSeatTitle, setSeatCount, createPerson } from '../seats-actions.js';
import { seatArcSvg } from '../components/seat-arc.js';
import { openForm, confirm as confirmDlg } from '../components/modal.js';
import { toastError } from '../components/toast.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { currentScope, scopeCouncilIds, councilInScope } from '../scope.js';

const STATE_VERB = { proposed: 'أعِده مقترحاً', invited: 'ادعُ', confirmed: 'ثبّت' };
const affBadge = (a) => `<span class="st-aff" data-aff="${affKey(a)}">${affLabel(a)}</span>`;
const verdictChip = (S) => `<span class="st-verdict" data-v="${S.verdict.key}">${S.verdict.key === 'complete' ? '🟢' : S.verdict.key === 'needs' ? '🔴' : '🟡'} ${esc(S.verdict.ar)}</span>`;

export function renderSeats(root, store) {
  const councils = (store.councils || []).filter(c => !c._virtual);
  if (!seatsOn(store)) {
    root.innerHTML = `<section class="st-hero"><h2 class="st-h">مقاعد المجالس</h2></section>
      <div class="tk-setup">لتفعيل المقاعد طبّق ترحيل <code>v6_100_council_seats.sql</code> ثم أعد التحميل.</div>`;
    return;
  }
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
        <a class="st-card" href="#council?id=${encodeURIComponent(c.id)}&sec=seats" data-council="${attr(c.id)}">
          <span class="st-card-h"><span class="st-card-n">${esc(c.icon || '🏛')} ${esc(nm(c.name_ar || ''))}</span>${verdictChip(S)}</span>
          ${seatArcSvg(seats, { label: c.name_ar })}
          <span class="st-line tnum">${esc(S.line)}</span>
          <span class="st-bar" aria-hidden="true"><i style="width:${S.pct}%"></i></span>
        </a>`;

/**
 * T4: مقاعد مجلس واحد داخل صفحته (#council?id=ID، views/council.js): سطر العدّ وعدد المقاعد، ثم صف لكل مقعد.
 * host: حاوية القسم وحدها؛ after: إعادة رسم الصفحة كلها بعد كل حفظ وكل «تراجع» (فيطابق الرأس القسم)؛
 * can=false في «القيادة» أو بلا كتابة: قراءة بلا أزرار.
 */
export function renderSeatsOf(host, store, council, { can = false, after = () => {} } = {}) {
  const seats = seatsOf(store.full, council);
  const S = seatSummary(seats);
  host.innerHTML = `
    <div class="gv-sec-line"><span class="tnum" data-seat-line>${esc(S.line)}</span>${verdictChip(S)}
      ${can ? `<button type="button" class="btn sm ghost" data-count data-mut>عدد المقاعد: <b class="tnum">${seatCount(council)}</b></button>` : ''}</div>
    <div class="st-seats st-rows" role="list" aria-label="المقاعد">${seats.map(s => seatCard(s, can)).join('')}</div>`;
  const on = (sel, fn) => host.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b)));
  on('[data-fill]', b => pickPerson(store, council, Number(b.dataset.fill), after));
  on('[data-to]', b => setSeatStatus(store, council, seats.find(x => x.no === Number(b.dataset.seat)), b.dataset.to, { after }));
  on('[data-vacate]', b => {
    const s = seats.find(x => x.no === Number(b.dataset.vacate));
    confirmDlg({ title: `تفريغ المقعد ${s.no}`, message: `يُفرَّغ المقعد من «${s.person?.name_ar || ''}» ويبقى الفرد في الموارد.`, confirmLabel: 'فرّغ', danger: true,
      onConfirm: () => vacateSeat(store, council, s, { after }) });
  });
  on('[data-title]', b => {
    const s = seats.find(x => x.no === Number(b.dataset.title));
    openForm({ title: `صفة المقعد ${s.no}`, fields: [{ name: 'title', label: 'الصفة (اختياري)', value: s.title, placeholder: 'رئيس المجلس، نائب الرئيس، أمين السر…' }],
      confirm: (d) => { setSeatTitle(store, council, s, d.title, { after }); } });
  });
  on('[data-count]', () => openForm({ title: `عدد مقاعد «${council.name_ar}»`,
    fields: [{ name: 'n', label: `العدد (1–${MAX_SEATS})`, type: 'number', value: String(seatCount(council)) }],
    confirm: (d) => { const n = Number(d.n); if (!Number.isInteger(n) || n < 1 || n > MAX_SEATS) { toastError(`العدد بين 1 و${MAX_SEATS}`); return false; } setSeatCount(store, council, n, { after }); } }));
}

/* صف المقعد: الفعل التالي ظاهر (اشغل/ثبّت)، والبقية خلف «⋯» فيبقى المقعد سطراً واحداً */
function seatCard(s, can) {
  const moves = can && s.person ? nextStates(s.status) : [];
  const first = moves.includes('confirmed') ? 'confirmed' : '';
  const move = (m) => `<button type="button" class="btn sm${m === 'confirmed' ? ' primary' : ' ghost'}" data-to="${m}" data-seat="${s.no}" data-mut>${STATE_VERB[m]}</button>`;
  return `<article class="st-seat" role="listitem" data-seat="${s.no}" data-state="${s.status}">
    <span class="st-no tnum">${s.no}</span>
    <div class="st-who"><span class="st-person">${s.person ? `<b>${esc(nm(s.person.name_ar || ''))}</b> ${affBadge(s.affiliation)}` : '<span class="st-empty">مقعد شاغر</span>'}</span>${s.title ? `
      <span class="st-title">${esc(s.title)}</span>` : ''}</div>
    <span class="st-pill" data-state="${s.status}">${SEAT_STATES[s.status].icon} ${esc(s.state_ar)}</span>
    ${can ? `<div class="st-seat-a">
      ${s.person ? '' : `<button type="button" class="btn sm primary" data-fill="${s.no}" data-mut>＋ اشغل</button>`}
      ${first ? move(first) : ''}</div>
      <details class="gv-more"><summary aria-label="أفعال المقعد ${s.no}" title="أفعال أخرى">⋯</summary><div class="gv-more-a">
      ${moves.filter(m => m !== first).map(move).join('')}
      ${s.person ? `<button type="button" class="btn sm ghost" data-vacate="${s.no}">فرّغ</button>` : ''}
      <button type="button" class="btn sm ghost" data-title="${s.no}" data-mut aria-label="صفة المقعد ${s.no}">✎ الصفة</button></div></details>` : ''}
    ${s.over ? '<p class="st-over">فوق عدد المقاعد: فرّغه أو زِد العدد.</p>' : ''}
  </article>`;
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
