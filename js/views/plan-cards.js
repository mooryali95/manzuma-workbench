/**
 * plan-cards.js (خطة 2027، المرحلة 1): العرض الرابع للخطة، «البطاقات» (#roadmap?pv=cards). صفحة المكتب واجتماع الأسبوع:
 * من حدّث ومن لم يُحدِّث، وما ينتظر التأكيد (بوابة، أسماء، أيام مقترحة)، و«حدّث نيابة عنه». تكفي وحدها بلا روابط.
 * النموذج في cards-model.js، والأفعال في cards-actions.js، وقواعد كل نوع مطلوب في سجل KINDS (card-rules.js):
 * لكل نوع رسّام واحد في PANEL وحقول في FORM، وما لا يُعرف يُعرض نصاً.
 * ما يُكتب ولم يُحفظ يبقى في ui، فلا تمحوه إعادة الرسم.
 */
import { riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { nameText as nm } from '../terms.js';
import { BLOCKER_WITH, LIMITS, STAGES, count, dayText, draftError, gateWhen, isEmptyCard, kindOf, newDraft, planNext, reqComplete, reqRows, reqStatus, staleDay } from '../card-rules.js';
import { LINK_DAYS, MIGRATION_NOTE, cardsOn, councilChoices, daysPanel, daysSeen, linkEnd, linkLine, meetingText, memberRow, membersPanel, officeModel, waitingOf, whenText } from '../cards-model.js';
import { CODE_TEXT, canWriteCard, chooseCouncil, chooseDay, chooseMain, confirmGate, confirmMembers, copyLink, fullText, isCardOwner, linksState, newLink, officeSend, replyTo, returnDays, returnEntry, returnGate, stopLink } from '../cards-actions.js';
import { canWriteCouncil } from '../council-gate.js';
import { canEditSeats, setSeatStatus } from '../seats-actions.js';
import { editInOpsHtml, isLeadView } from '../components/hub-tabs.js';
import { openForm, reasonDialog, confirm as confirmDialog } from '../components/modal.js';
import { toastError } from '../components/toast.js';
import { parseScoped } from '../filters.js';
import { addDays } from '../dates.js';

const S = (v) => (v == null ? '' : String(v));
/* الحقول المفتوحة وما فيها. forms: البطاقة ← { draft, last, err } · seat: السطر ← المقعد المختار · codes: السطر ← ما ردّ به الخادم */
const ui = { forms: new Map(), seat: new Map(), codes: new Map(), links: null, linksOff: false };
const btn = (a, label, { cls = '', data = {} } = {}) => `<button type="button" class="btn ${cls}" data-mut data-a="${a}"${Object.entries(data).map(([k, v]) => ` data-${k}="${attr(S(v))}"`).join('')}>${esc(label)}</button>`;
const chip = (tone, text) => `<span class="plc-chip" data-tone="${tone}">${esc(text)}</span>`;
const GATE_TONE = { done: 'good', pending: 'gold', late: 'bad', active: 'info', todo: 'mute' };
const quote = (t) => `<p class="plc-back">أعاده المكتب: ${esc(t)}</p>`;

/* ═══ رسّام لكل نوع مطلوب: (card, req, ctx) ← الجسم ═══ */
const by = (e, ctx) => `${e.by ? `أضافه ${esc(nm(e.by.name_ar))}` : 'أضافه المكتب'} · ${esc(whenText(e.at, ctx.today))}`;
const simpleRow = (e, text, ctx, c, back = true) => `<li class="plc-ent"><div class="plc-ent-t"><b>${text}</b><small>${by(e, ctx)}</small>${e.state === 'returned' ? quote(e.reason) : ''}</div>
  ${back && c.write && e.state === 'recorded' ? btn('back', 'أعِد', { cls: 'plc-link', data: { c: c.id, e: e.id } }) : ''}</li>`;
const linkify = (t) => (/^https?:\/\/\S+$/i.test(t) ? `<a href="${attr(t)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : esc(t));
const plain = (say) => (c, r, ctx) => { const e = r.entries.filter(x => ['recorded', 'returned'].includes(x.state)).at(-1); return e ? `<ul class="plc-ents">${simpleRow(e, say(e), ctx, c)}</ul>` : ''; };
const PANEL = {
  members: membersHtml, dates: datesHtml,
  list: (c, r, ctx) => (r.entries.length ? `<ul class="plc-ents">${r.entries.map(e => simpleRow(e, `${esc(e.name)}${e.text ? ` <span class="plc-soft">${esc(e.text)}</span>` : ''}`, ctx, c)).join('')}</ul>` : ''),
  date: plain(e => esc(dayText(e.on))), tick: plain(() => 'تم'), text: plain(e => linkify(e.text || ''))
};
const panelOf = (kind) => PANEL[kind] || PANEL.text;
/* حقول «حدّث نيابة عنه» لكل نوع. many: عدة سطور */
const FORM = {
  members: { many: 'أضف عضواً', max: LIMITS.members, f: [['name', 'الاسم', 'text', LIMITS.name], ['title', 'الصفة', 'title', LIMITS.title], ['stage', 'أين وصلنا معه؟', 'stage']] },
  dates: { many: 'أضف يوماً', max: LIMITS.days, f: [['on', 'اليوم', 'day'], ['text', 'الوقت (اختياري)', 'text', LIMITS.dayNote]] },
  list: { many: 'أضف اسماً', max: LIMITS.members, f: [['name', 'الاسم', 'text', LIMITS.name], ['text', 'ملاحظة (اختياري)', 'text', LIMITS.note]], close: true },
  date: { f: [['on', 'اليوم', 'day']] }, tick: { f: [['ok', 'تم', 'check']] }, text: { f: [['text', 'النص أو الرابط', 'area', LIMITS.value]] }
};
const formOf = (kind) => FORM[kind] || FORM.text;

function datesHtml(c, r, ctx) {
  const p = daysPanel(c, r, ctx.today), out = (w) => (w === 'outside' ? chip('warn', 'خارج شهر الخطة') : '');
  const day = (e, more = '') => `<li class="plc-day"><div class="plc-ent-t"><b>${esc(dayText(e.on, { weekday: true }))}</b>${e.text ? `<span class="plc-soft">${esc(e.text)}</span>` : ''}<small>${by(e, ctx)}</small></div>${more}</li>`;
  if (p.chosen) return `<p class="plc-line"><b>الموعد ${esc(dayText(p.chosen.on, { weekday: true }))}</b>${p.chosen.text ? ` · ${esc(p.chosen.text)}` : ''} ${out(p.chosenWhere)}</p>
    ${p.planDay && p.chosenWhere !== 'done' ? `<p class="plc-soft">موعد البوابة في الخطة: ${esc(gateWhen(p.gate, c.reqs))}. لم يتغيّر.</p>` : ''}`;
  if (!p.options.length) return p.returned.length ? `<ul class="plc-ents">${p.returned.map(e => day(e)).join('')}</ul>${quote(p.returned[0].reason)}` : '';
  return `<p class="plc-soft">${c.write ? 'اختر يوماً واحداً.' : ''} ${p.gate?.end ? `البوابة في الخطة: ${esc(gateWhen(p.gate, c.reqs))}.` : ''}</p>
    <ul class="plc-days">${p.options.map(e => day(e, `${out(e.where)}${e.past ? chip('mute', 'مضى') : c.write ? btn('day', 'اختر هذا اليوم', { cls: 'primary', data: { c: c.id, r: r.id, e: e.id } }) : ''}`)).join('')}</ul>
    ${c.write ? `<div class="plc-acts">${btn('days-back', 'أعِد الأيام', { cls: 'plc-link', data: { c: c.id, r: r.id } })}</div>` : ''}`;
}

function membersHtml(c, r, ctx) {
  if (!r.known) return '';
  const p = membersPanel(ctx.full, r), seatsOk = c.write && (!p.council || ctx.writes(p.council.id)), waits = p.waiting.length;
  const bar = p.council && r.row.needed == null ? p.seats.map(s => (s.status === 'confirmed' ? 'fixed' : s.person ? 'in' : 'free'))
    : [...Array(Math.min(r.filled, r.needed)).fill('in'), ...Array(Math.max(0, r.needed - r.filled)).fill('free')];
  let left = waits; const cells = bar.map(k => (k === 'free' && left-- > 0 ? 'wait' : k));
  const council = p.council ? `<a href="#council?id=${attr(encodeURIComponent(p.council.id))}&sec=seats">${esc(p.councilName)}</a>`
    : c.write ? `<span class="plc-pick"><label>المجلس <select data-council="${attr(r.id)}" data-c="${attr(c.id)}"><option value="">اختر المجلس أولاً</option>${councilChoices(ctx.full, c.item, ctx.writes).map(x => `<option value="${attr(x.id)}">${esc(x.name)}${x.direct ? ' · مجلس البراند' : ''}</option>`).join('')}</select></label>${ctx.owner ? btn('council-new', 'أنشئ المجلس أولاً', { cls: 'plc-link', data: { c: c.id, r: r.id } }) : ''}</span>` : 'لم يُحدد المجلس';
  return `<div class="plc-mem">
    <p class="plc-line"><b>${r.filled} من ${r.needed} ${r.row.needed == null ? 'مقاعد' : 'أسماء'}</b>${waits ? ` · بانتظار تأكيدك ${waits}` : ''} · مثبت ${r.fixed} · ${council}</p>
    <div class="plc-bar" role="img" aria-label="${attr(`${r.filled} في المقاعد، و${waits} بانتظار التأكيد، من ${r.needed}`)}">${cells.map(k => `<i data-k="${k}"></i>`).join('')}</div>
    ${waits ? `<ul class="plc-ents">${p.waiting.map(e => waitingRow(c, r, e, p, seatsOk, ctx)).join('')}</ul>` : ''}
    ${seatsOk && p.council && waits > 1 && p.ready.length ? `<div class="plc-acts">${btn('mem-all', `أكّد الكل (${p.ready.length})`, { cls: 'primary', data: { c: c.id, r: r.id } })}${p.choose ? `<span class="plc-soft">وبقي ${count(p.choose, 'واحد يحتاج', 'اثنان يحتاجان', 'يحتاجون', 'يحتاجون')} اختيارك</span>` : ''}</div>` : ''}
    ${p.returned.length ? `<ul class="plc-ents">${p.returned.map(e => simpleRow(e, `${esc(e.name)} <span class="plc-soft">${esc(e.title)}</span>`, ctx, c)).join('')}</ul>` : ''}
    ${p.inside.length ? `<h5>في المجلس</h5><ul class="plc-ents">${p.inside.map(e => `<li class="plc-ent"><div class="plc-ent-t"><b>${esc(e.name)}</b> <span class="plc-soft">${esc(e.title)} · المقعد ${e.no}</span>${e.ahead ? `<small>قال ${esc(c.main ? nm(c.main.name_ar) : 'المكتب')}: ${esc(e.ahead.say)}</small>` : ''}</div>
      <span class="st-pill" data-state="${attr(e.seat)}">${esc(e.word)}</span>${e.ahead && ctx.act && canEditSeats(ctx.store, p.council) ? btn('ahead', e.ahead.label, { data: { r: r.id, c: c.id, e: e.id, to: e.ahead.to } }) : ''}</li>`).join('')}</ul>` : ''}
  </div>`;
}
function waitingRow(c, r, e, p, ok, ctx) {
  const d = { c: c.id, r: r.id, e: e.id }, code = ui.codes.get(e.id), free = code?.free || p.vacant;
  const ask = e.ask === 'ready' ? `<p class="plc-soft">لا أحد بهذا الاسم في الموارد. التأكيد يضيفه.</p>${ok && p.council ? btn('mem', 'أكّد', { cls: 'primary', data: d }) : ''}`
    : `<div class="plc-ask">${e.people.map(x => `<div><p>${x.seat ? `«${esc(x.label)}» له المقعد ${x.seat} من قبل.` : `هل هو «${esc(x.label)}»؟`} <span>${esc(x.why)}</span></p>${ok && p.council ? btn('mem', x.seat ? 'اربطه' : 'نعم، هو', { data: { ...d, person: x.id } }) : ''}</div>`).join('')}
      ${ok && p.council ? btn('mem', 'شخص جديد', { data: { ...d, fresh: 1 } }) : ''}</div>`;
  const said = code && (code.code === 'full' ? `${fullText(code.seats)}. <a href="#council?id=${attr(encodeURIComponent(p.council?.id || ''))}&sec=seats">افتح صفحة المجلس</a>` : esc(CODE_TEXT[code.code] || 'لم يُؤكَّد'));
  return `<li class="plc-ent plc-wait" data-entry="${attr(e.id)}"><div class="plc-ent-t"><b>${esc(e.name)}</b> <span class="plc-soft">${esc(e.title)}</span> ${chip('gold', STAGES[e.stage] || STAGES.named)}<small>${by(e, ctx)}</small></div>
    ${said ? `<p class="plc-err" role="alert">${said}</p>` : ''}${ask}
    ${c.write ? `<div class="plc-acts">${ok && p.council && free.length ? `<label class="plc-seat">المقعد <select data-seat="${attr(e.id)}"><option value="">تلقائي</option>${free.map(s => `<option value="${s.no}"${S(ui.seat.get(e.id)) === S(s.no) ? ' selected' : ''}>${s.no}${s.title ? ` · ${esc(s.title)}` : ''}</option>`).join('')}</select></label>` : ''}
      ${ok && p.council ? btn('mem-find', 'ابحث في الموارد', { cls: 'plc-link', data: d }) : ''}${btn('back', 'أعِد', { cls: 'plc-link', data: { c: c.id, e: e.id } })}</div>` : ''}</li>`;
}

/* ═══ حدّث نيابة عنه ═══ */
const blank = (kind, e) => formOf(kind).f.every(([k]) => k === 'stage' || !S(e[k]).trim());
function fieldHtml([k, label, type, max], v, at, today) {
  const id = `pcf-${at.e || 'x'}-${k}`, d = `id="${attr(id)}" data-f="${k}" data-r="${attr(at.r)}" data-e="${attr(at.e)}" data-c="${attr(at.c)}"`;
  if (type === 'check') return `<label class="plc-check"><input type="checkbox" ${d}${v ? ' checked' : ''}> ${esc(label)}</label>`;
  const box = type === 'area' ? `<textarea rows="2" maxlength="${max}" ${d}>${esc(S(v))}</textarea>`
    : type === 'stage' ? `<select ${d}>${Object.entries(STAGES).map(([x, t]) => `<option value="${x}"${(v || 'named') === x ? ' selected' : ''}>${t}</option>`).join('')}</select>`
      : type === 'day' ? `<input type="date" ${d} value="${attr(S(v))}"${at.min ? ` min="${today}"` : at.max ? ` max="${today}"` : ''}>` : `<input type="text" maxlength="${max}" ${d}${type === 'title' ? ' list="plc-titles"' : ''} value="${attr(S(v))}">`;
  return `<div class="plc-f"><label for="${attr(id)}">${esc(label)}</label>${box}</div>`;
}
/* السطور التي تُعدّل هنا: ما لم يُؤكد بعد، وما كُتب الآن */
const editable = (r, draft) => reqRows(r, draft).filter(e => ['draft', 'proposed', 'recorded', 'returned'].includes(e.state));
function reqForm(c, r, form, ctx) {
  const F = formOf(r.kind), rows = editable(r, form.draft), err = form.err?.field === 'req:' + r.id ? form.err.text : '';
  const locked = r.kind === 'dates' && r.entries.some(e => e.state === 'confirmed');
  if (locked) return '';
  const list = F.many ? rows : rows.slice(-1);
  if (!list.length && !F.many) list.push({ id: form.ids[r.id] ||= crypto.randomUUID() });
  const row = (e) => `<div class="plc-fr">${e.state === 'returned' ? quote(e.reason) : ''}${F.f.map(f => fieldHtml(f, f[0] === 'ok' ? e.state === 'recorded' || e.ok : e[f[0]], { c: c.id, r: r.id, e: e.id, min: r.kind === 'dates', max: r.kind === 'date' }, ctx.today)).join('')}${F.many ? btn('f-del', 'احذف السطر', { cls: 'plc-link', data: { c: c.id, r: r.id, e: e.id } }) : ''}</div>`;
  const close = Object.values(form.draft.entries).find(e => e.req === r.id && 'closed' in e);
  return `<fieldset class="plc-fs"><legend>${esc(r.title)}</legend><small>${esc(kindOf(r.kind).fills)}</small>${list.map(row).join('')}
    ${F.many && rows.filter(e => !staleDay(r, e)).length < F.max ? btn('f-add', `＋ ${F.many}`, { data: { c: c.id, r: r.id } }) : ''}
    ${F.close && !r.needed ? `<label class="plc-check"><input type="checkbox" data-close="${attr(r.id)}" data-c="${attr(c.id)}"${(close ? close.closed : r.closed) ? ' checked' : ''}> اكتملت القائمة</label>` : ''}
    ${err ? `<p class="plc-err" role="alert">${esc(err)}</p>` : ''}</fieldset>`;
}
function formHtml(c, ctx) {
  const form = ui.forms.get(c.id), d = form.draft, err = (f) => (form.err?.field === f ? `<p class="plc-err" role="alert">${esc(form.err.text)}</p>` : ''), id = (k) => attr(`pcd-${c.id}-${k}`);
  const area = (k, label, v, hint = '') => `<div class="plc-f"><label for="${id(k)}">${label}</label><textarea id="${id(k)}" rows="2" maxlength="${LIMITS.text}" data-d="${k}" data-c="${attr(c.id)}">${esc(v)}</textarea>${hint ? `<small>${hint}</small>` : ''}${err(k)}</div>`;
  const g = c.now.gate, radio = (v, t) => `<label class="plc-check"><input type="radio" name="${id('block')}" value="${v}" data-d="block" data-c="${attr(c.id)}"${d.block === v ? ' checked' : ''}> ${t}</label>`;
  return `<form class="plc-form" data-form="${attr(c.id)}" aria-label="${attr(`تحديث ${c.name}`)}">
    ${area('done', 'تم', d.done)}${area('next', 'القادم', d.next ?? d.plan, d.plan && d.next == null ? 'مأخوذ من الخطة. عدّله إن اختلف.' : '')}
    <fieldset class="plc-fs"><legend>العائق</legend>${radio('no', 'لا عائق')}${radio('yes', 'يوجد عائق')}
      ${d.block === 'yes' ? `${area('blocker', 'ما العائق؟', d.blocker)}<div class="plc-f"><label for="${id('with')}">عند من؟</label><select id="${id('with')}" data-d="with" data-c="${attr(c.id)}"><option value="">غير محدد</option>${Object.entries(BLOCKER_WITH).map(([k, t]) => `<option value="${k}"${d.with === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div>` : ''}</fieldset>
    ${c.reqs.map(r => reqForm(c, r, form, ctx)).join('')}
    ${g && !g.reported_on ? `<fieldset class="plc-fs"><legend>البوابة</legend><label class="plc-check"><input type="checkbox" data-d="gate" data-c="${attr(c.id)}"${d.gate ? ' checked' : ''}> أُغلقت «${esc(g.name)}»</label>
      ${d.gate ? `<div class="plc-f"><label for="${id('gate_on')}">تاريخ الإغلاق</label><input type="date" id="${id('gate_on')}" max="${ctx.today}" data-d="gate_on" data-c="${attr(c.id)}" value="${attr(d.gate.on)}">${err('gate_on')}</div>${area('evidence', 'الدليل (اختياري)', d.gate.evidence)}<small>تظهر «بانتظار التأكيد» حتى تؤكدها.</small>` : ''}</fieldset>` : ''}
    ${err('entries')}
    <div class="plc-acts"><button type="submit" class="btn primary" data-mut>احفظ التحديث</button>${btn('form-close', 'إلغاء', { data: { c: c.id } })}</div>
  </form>`;
}

/* ═══ البطاقة والكتلة ═══ */
const headChip = (r, gate) => (waitingOf(r) ? chip('gold', 'بانتظارك') : r.kind === 'members' && (!r.known || !reqComplete(r)) ? '' : chip(reqComplete(r) ? 'good' : 'mute', reqStatus(r, gate)));
function cardHtml(c, ctx) {
  const g = c.now.gate, u = c.pending, open = ui.forms.has(c.id) && c.write, act = c.write;
  const shown = c.reqs.map(r => { const body = panelOf(r.kind)(c, r, ctx), gate = c.gates.find(x => x.id === r.gate) || null, near = c.now.due.includes(r) || !g || !gate || c.gates.indexOf(gate) <= c.gates.indexOf(g);
    return { r, body, near, html: `<section class="plc-req" data-req="${attr(r.id)}" data-kind="${attr(r.kind)}"><h4>${esc(r.title)} ${headChip(r, gate)}</h4>${body}</section>` }; });
  const now = shown.filter(x => x.body || x.near), later = shown.filter(x => !x.body && !x.near);
  const last = c.last ? `<b>${esc(whenText(c.last.at, ctx.today))}</b> · ${c.lastRow.channel === 'office' ? 'المكتب' : 'من الرابط'} · ${esc(c.last.text)}` : 'لم يصل تحديث بعد';
  return `<article class="plc-card" id="plc-${attr(c.id)}" data-card="${attr(c.id)}" tabindex="-1">
    <div class="plc-top"><div class="plc-name"><h3><a href="#item?id=${attr(encodeURIComponent(c.id))}">${esc(c.name)}</a></h3>${c.contributors.length ? `<small>ومعه ${esc(c.contributors.map(p => nm(p.name_ar)).join('، '))}</small>` : ''}</div>
      <div class="plc-gate">${g ? `<b>${esc(g.name)}</b> <span data-gate-when>${esc(gateWhen(g, c.reqs))}</span> <span data-gate-state="${c.now.state.key}">${chip(GATE_TONE[c.now.state.key], c.now.state.ar)}</span>${c.now.state.note ? `<small>${esc(c.now.state.note)}</small>` : ''}` : c.gates.length ? `<span data-gate-state="done">${chip('good', 'أُغلقت البوابات كلها')}</span>` : '<span class="plc-soft">لا بوابات بعد</span>'}</div>
      ${act && !open ? btn('form', c.main ? 'حدّث نيابة عنه' : 'حدّث', { data: { c: c.id } }) : ''}</div>
    <p class="plc-last">${last}</p>
    ${c.blocker ? `<p class="plc-blk"><b>عائق${c.blocker.withAr ? ` عند ${esc(c.blocker.withAr)}` : ''}:</b> ${esc(c.blocker.text)} ${act ? btn('reply', c.blockerRow.reply ? 'عدّل الرد' : 'رد', { cls: 'plc-link', data: { c: c.id } }) : ''}${c.blockerRow.reply ? `<small>رد المكتب: ${esc(c.blockerRow.reply)}</small>` : ''}</p>` : ''}
    ${u ? `<div class="plc-ok"><p>أُبلغ بإغلاق «<b>${esc(u.gate_name)}</b>» بتاريخ ${esc(dayText(u.gate_on))}${u.evidence ? ` · الدليل: ${linkify(u.evidence)}` : ''}</p>${act ? `<div class="plc-acts">${btn('gate', `أكّد «${u.gate_name}»`, { cls: 'primary', data: { c: c.id } })}${btn('gate-back', 'أعِدها', { data: { c: c.id } })}</div>` : ''}</div>` : ''}
    ${open ? formHtml(c, ctx) : now.map(x => x.html).join('')}
    ${!open && later.length ? `<p class="plc-soft">لاحقاً: ${esc(later.map(x => x.r.title).join(' · '))}</p>` : ''}
    ${!c.main && act ? `<div class="plc-acts">${btn('main', 'اختر من يحدّث', { data: { c: c.id } })}</div>` : ''}
  </article>`;
}
function blockHtml(b, ctx) {
  const l = linkLine(b.link, ctx.today), n = b.cards.length, d = { p: b.person.id }, live = l.key === 'live';
  const state = b.updated ? chip('good', `حدّث ${whenText(b.at || b.cards[0].last.at, ctx.today)}`) : b.done ? chip('gold', `حدّث ${b.done} من ${n}`) : chip('bad', 'لم يُحدِّث بعد');
  return `<section class="plc-block" data-person="${attr(b.person.id)}"><header><h2>${esc(nm(b.person.name_ar))}</h2>${state}
      ${ui.linksOff ? '' : `<span class="plc-soft">الرابط: ${esc(l.text)}</span>`}${l.wrong ? chip('warn', 'قال: لست هذا الشخص') : ''}
      ${ctx.owner && ctx.act && !ui.linksOff ? `<div class="plc-acts">${live ? btn('copy', 'انسخ الرسالة', { cls: b.updated ? '' : 'primary', data: d }) + btn('copy-link', 'انسخ الرابط', { data: d }) : ''}${btn('link-new', 'رابط جديد', { data: d })}${live ? btn('link-stop', 'أوقف الرابط', { cls: 'danger', data: d }) : ''}</div>` : ''}</header>
    ${b.cards.map(c => cardHtml(c, ctx)).join('')}</section>`;
}
function sideHtml(m) {
  const go = (id, t) => `<li><button type="button" data-go="${attr(id)}">${esc(t)}</button></li>`, group = (h, rows, none) => (rows.length || none ? `<h3>${h}</h3>${rows.length ? `<ul>${rows.join('')}</ul>` : `<p>${none}</p>`}` : '');
  const s = m.side, who = (b) => go(b.cards[0].id, nm(b.person.name_ar) + (!b.updated && b.done ? ` · بقي ${b.cards.length - b.done} من ${b.cards.length}` : ''));
  return `<aside class="plc-side" aria-label="ملخص الاجتماع"><p class="plc-meet">اجتماع الأسبوع · ${esc(meetingText(m.meeting))}</p>
    ${group('حدّث', s.updated.map(who), 'لا أحد بعد')}${group('لم يُحدِّث', s.missing.map(who), 'الكل حدّث')}
    ${group('بانتظار تأكيدك', s.pending.map(x => go(x.card.id, x.text)), 'لا شيء')}${group('عوائق', s.blockers.map(x => go(x.card.id, x.text)), 'لا عوائق')}
    ${s.decisions.length ? `<hr><h3>قرارات الاجتماع</h3><ul>${s.decisions.map(x => `<li><a href="#item?id=${attr(encodeURIComponent(x.card.id))}">${esc(x.text)} · ${esc(x.card.name)}</a></li>`).join('')}</ul>` : ''}</aside>`;
}

let live = null;
export function renderPlanCards(body, store, router, params = {}, opts = {}) {
  const full = store.full || {};
  body.onclick = body.oninput = body.onchange = body.onsubmit = null;
  if (!cardsOn(store)) { body.innerHTML = `<div class="plc-none" data-cards-off><p><b>${full.features?.cardsUnread ? 'تعذّر تحميل البطاقات. حدّث الصفحة.' : MIGRATION_NOTE}</b></p><p>بقية الخطة تعمل كما هي.</p></div>`; return; }
  const lead = isLeadView(opts), owner = isCardOwner(store), today = riyadhToday(), act = !lead;
  const can = (item) => canWriteCard(store, item), writes = (id) => owner || canWriteCouncil(store, id);
  const m = officeModel(full, { f: parseScoped(params), links: ui.links, today, canWrite: can });
  for (const c of m.cards) c.write = act && c.write;   /* «القيادة» ترى ما ترى بلا أزرار */
  const ctx = { full, store, today, act, owner, writes };
  body.innerHTML = `<datalist id="plc-titles">${['رئيس', 'نائب', 'أمين', 'عضو'].map(t => `<option value="${t}">`).join('')}</datalist><div class="plc" data-plc${lead ? ' data-lead' : ''}><div class="plc-main">
      ${lead && full.projects ? editInOpsHtml(m.cards.some(c => can(c.item))) : ''}
      ${m.outside ? `<p class="plc-soft" data-plc-outside>${count(m.outside, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة')} خارج هذا النطاق</p>` : ''}
      ${m.blocks.map(b => blockHtml(b, ctx)).join('')}
      ${m.orphans.length ? `<section class="plc-block plc-orph" data-orphans><header><h2>بلا مسؤول</h2><span class="plc-soft">حتى تختار من يحدّثها، يحدّثها المكتب.</span></header>${m.orphans.map(c => cardHtml(c, ctx)).join('')}</section>` : ''}
      ${m.cards.length ? '' : `<div class="plc-none"><p><b>${m.total ? 'لا بطاقات في هذا النطاق.' : 'لا بطاقات بعد.'}</b></p></div>`}
    </div>${m.cards.length ? sideHtml(m) : ''}</div>`;

  /* الرسم الحيّ بعد كل فعل، ولو أعادت الصفحة رسم نفسها بينهما؛ والمؤشر يعود إلى حقله */
  live = { body, again: () => renderPlanCards(body, store, router, params, opts) };
  const draw = () => {
    if (!live.body.isConnected || !live.body.querySelector('[data-plc]')) return;
    const a = document.activeElement, id = live.body.contains(a) ? a.id : '';
    live.again();
    if (id) document.getElementById(id)?.focus({ preventScroll: true });
  };
  const loadLinks = async () => { const l = await linksState(store); const next = JSON.stringify(l), was = JSON.stringify(ui.links); ui.linksOff = l == null; ui.links = l; if (next !== was) draw(); };
  if (!body._pcLinks) { body._pcLinks = true; loadLinks(); }
  const cardOf = (id) => m.cards.find(c => c.id === id), personOf = (id) => m.blocks.find(b => S(b.person.id) === id)?.person;
  const setForm = (id, patch) => Object.assign(ui.forms.get(id), patch);
  const cleanForm = (c, form) => { for (const [id, e] of Object.entries(form.draft.entries)) { const r = c.reqs.find(q => q.id === e.req); if (!r || 'closed' in e || e.remove) continue; const old = r.entries.find(x => x.id === id);
    if (r.kind === 'tick' ? !e.ok : blank(r.kind, e)) { if (old) form.draft.entries[id] = { req: r.id, remove: true }; else delete form.draft.entries[id]; } } };
  const wire = (e) => { const { ok, ...rest } = e; return rest; };   /* ok علامة الشاشة وحدها */
  const members = async (c, r, rows) => {
    const res = await confirmMembers(store, r, rows, null);
    for (const x of rows) { ui.codes.delete(x.entry); ui.seat.delete(x.entry); }
    for (const [id, x] of Object.entries(res.rows)) ui.codes.set(id, x);
    draw();
  };
  const seatOf = (id) => (ui.seat.get(id) ? { seat: Number(ui.seat.get(id)) } : {});
  const ACTS = {
    gate: (c) => confirmGate(store, c, c.pending, draw),
    'gate-back': (c) => reasonDialog({ title: `إعادة «${c.pending.gate_name}»`, message: 'السبب يظهر لصاحب البطاقة.', confirmLabel: 'أعِدها', danger: false, onConfirm: (t) => { returnGate(store, c, c.pending, t, draw); } }),
    reply: (c) => reasonDialog({ title: 'رد على العائق', message: 'يظهر لصاحب البطاقة.', label: 'الرد', confirmLabel: 'أرسل الرد', minLength: 2, danger: false, onConfirm: (t) => { replyTo(store, c.blockerRow, t, draw); } }),
    back: (c, d) => { const e = c.reqs.flatMap(r => r.entries).find(x => x.id === d.e); reasonDialog({ title: `إعادة «${e.name || e.text || (e.on ? dayText(e.on) : 'تم')}»`, message: 'السبب يظهر لصاحب البطاقة.', confirmLabel: 'أعِد', danger: false, onConfirm: (t) => { returnEntry(store, e, t, draw); } }); },
    day: (c, d) => { const r = c.reqs.find(q => q.id === d.r), p = daysPanel(c, r, today); return chooseDay(store, r, daysSeen(p), p.options.find(e => e.id === d.e), draw); },
    'days-back': (c, d) => { const r = c.reqs.find(q => q.id === d.r), p = daysPanel(c, r, today); reasonDialog({ title: `إعادة أيام «${r.title}»`, message: 'تُعاد الأيام كلها، والسبب يظهر لصاحب البطاقة.', confirmLabel: 'أعِد الأيام', danger: false, onConfirm: (t) => { returnDays(store, r, daysSeen(p), t, draw); } }); },
    mem: (c, d) => { const r = c.reqs.find(q => q.id === d.r), e = r.entries.find(x => x.id === d.e); return members(c, r, [memberRow(e, { ...(d.person ? { person: d.person } : {}), ...(d.fresh ? { new: true } : {}), ...seatOf(e.id) })]); },
    'mem-all': (c, d) => { const r = c.reqs.find(q => q.id === d.r); return members(c, r, membersPanel(full, r).ready.map(e => memberRow(e, seatOf(e.id)))); },
    'mem-find': (c, d) => { const r = c.reqs.find(q => q.id === d.r), e = r.entries.find(x => x.id === d.e);
      openForm({ title: `من هو «${e.name}»؟`, fields: [{ name: 'person', label: 'من الموارد', type: 'select', value: '', options: peopleOptions(full) }], confirmLabel: 'أكّد', confirm: (v) => { if (!v.person) { toastError('اختر شخصاً من الموارد'); return false; } members(c, r, [memberRow(e, { person: v.person, ...seatOf(e.id) })]); } }); },
    ahead: (c, d) => { const p = membersPanel(full, c.reqs.find(q => q.id === d.r)), e = p.inside.find(x => x.id === d.e); return setSeatStatus(store, p.council, p.seats.find(s => s.no === e.no), d.to, { after: draw }); },
    'council-new': async (c, d) => { const { councilForm } = await import('./councils.js'); councilForm(store, router, null, undefined, (made) => { if (made?.id) chooseCouncil(store, c, c.reqs.find(q => q.id === d.r), made.id, draw); }); },
    main: (c) => openForm({ title: `من يحدّث ${c.name}؟`, fields: [{ name: 'person', label: 'من الموارد', type: 'select', value: '', options: peopleOptions(full) }], confirm: (v) => { if (!v.person) { toastError('اختر شخصاً من الموارد'); return false; } chooseMain(store, c, v.person, draw); } }),
    form: (c) => { if (!ui.forms.has(c.id)) ui.forms.set(c.id, { draft: newDraft(planNext(c, today)), last: null, err: null, ids: {} }); draw(); body.querySelector(`[data-form="${CSS.escape(c.id)}"] textarea`)?.focus(); },
    'form-close': (c) => { const go = () => { ui.forms.delete(c.id); draw(); }; if (isEmptyCard(ui.forms.get(c.id).draft)) go(); else confirmDialog({ title: 'ترك التحديث', message: 'ما كتبته لم يُحفظ بعد. تركه؟', confirmLabel: 'اتركه', onConfirm: go }); },
    'f-add': (c, d) => { const f = ui.forms.get(c.id), id = crypto.randomUUID(); f.draft.entries[id] = { req: d.r, ...Object.fromEntries(formOf(c.reqs.find(q => q.id === d.r).kind).f.map(([k]) => [k, k === 'stage' ? 'named' : ''])) }; draw(); body.querySelector(`[data-e="${id}"][data-f]`)?.focus(); },
    'f-del': (c, d) => { const f = ui.forms.get(c.id), old = c.reqs.flatMap(r => r.entries).some(x => x.id === d.e); if (old) f.draft.entries[d.e] = { req: d.r, remove: true }; else delete f.draft.entries[d.e]; draw(); },
    copy: (_c, d) => copyLink(store, personOf(d.p), today), 'copy-link': (_c, d) => copyLink(store, personOf(d.p), today, { message: false }),
    'link-new': (_c, d) => { const p = personOf(d.p); openForm({ title: `رابط جديد: ${nm(p.name_ar)}`, intro: 'الرابط القديم سيتوقف.', fields: [{ name: 'until', label: 'يعمل حتى', type: 'date', value: linkEnd(today), required: true }], confirmLabel: 'أنشئ الرابط',
      confirm: (v) => { if (!v.until || v.until < today || v.until > addDays(today, LINK_DAYS)) { toastError(`اختر يوماً خلال ${LINK_DAYS} يوم`); return false; } newLink(store, p, v.until, loadLinks); } }); },
    'link-stop': (_c, d) => { const p = personOf(d.p); confirmDialog({ title: 'إيقاف الرابط', message: `يتوقف رابط ${nm(p.name_ar)} الآن. لا يرجع، ويمكنك إنشاء رابط جديد.`, confirmLabel: 'أوقف الرابط', danger: true, onConfirm: () => { stopLink(store, p, loadLinks); } }); }
  };
  let busy = false;
  body.onclick = async (ev) => {
    const go = ev.target.closest('[data-go]');
    if (go) { const el = document.getElementById('plc-' + go.dataset.go); el?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); el?.focus({ preventScroll: true }); return; }
    const b = ev.target.closest('button[data-a]');
    if (!b || busy || !body.contains(b)) return;
    const c = b.dataset.c ? cardOf(b.dataset.c) : null, fn = ACTS[b.dataset.a];
    if (!fn || (b.dataset.c && !c?.write)) return;
    busy = true; b.disabled = b.dataset.a !== 'form-close';
    try { await fn(c, b.dataset); } finally { busy = false; if (b.isConnected) b.disabled = false; }
  };
  const put = (t) => {   /* الحقل ← المسودة */
    const d = t.dataset, form = ui.forms.get(d.c); if (!form) return false;
    const draft = form.draft;
    if (d.d) {
      if (d.d === 'gate') draft.gate = t.checked ? { id: cardOf(d.c).now.gate.id, on: today, evidence: '' } : null;
      else if (d.d === 'gate_on') draft.gate.on = t.value;
      else if (d.d === 'evidence') draft.gate.evidence = t.value;
      else draft[d.d] = t.value;
      return ['block', 'gate'].includes(d.d);
    }
    const c = cardOf(d.c);
    if (d.close) { const at = Object.entries(draft.entries).find(([, e]) => e.req === d.close && 'closed' in e)?.[0] || crypto.randomUUID(); draft.entries[at] = { req: d.close, closed: t.checked }; return false; }
    if (!d.f) return false;
    const r = c.reqs.find(q => q.id === d.r), old = r.entries.find(e => e.id === d.e) || {}, base = draft.entries[d.e]?.remove ? null : draft.entries[d.e];
    draft.entries[d.e] = { ...(base || { req: r.id, ...Object.fromEntries(formOf(r.kind).f.map(([k]) => [k, old[k] ?? (k === 'stage' ? 'named' : '')])) }), [d.f]: t.type === 'checkbox' ? t.checked : t.value };
    return false;
  };
  body.oninput = (ev) => { put(ev.target); };
  body.onchange = async (ev) => {
    const t = ev.target;
    if (t.dataset.seat) { ui.seat.set(t.dataset.seat, t.value); return; }
    if (t.dataset.council) { const c = cardOf(t.dataset.c); if (t.value && c?.write) await chooseCouncil(store, c, c.reqs.find(r => r.id === t.dataset.council), t.value, draw); return; }
    if (put(t)) draw();
  };
  body.onsubmit = async (ev) => {
    ev.preventDefault();
    const c = cardOf(ev.target.dataset.form), form = ui.forms.get(c?.id); if (!form || busy) return;
    cleanForm(c, form);
    const draft = { ...form.draft, entries: Object.fromEntries(Object.entries(form.draft.entries).map(([k, e]) => [k, wire(e)])) };
    const err = draftError(draft, today, c.reqs);
    setForm(c.id, { err });
    if (err) { draw(); body.querySelector(`[data-form="${CSS.escape(c.id)}"] .plc-err`)?.scrollIntoView({ block: 'center' }); return; }
    busy = true; const send = ev.target.querySelector('[type=submit]'); send.disabled = true;
    try {
      const r = await officeSend(store, c, draft, form.last, null);
      form.last = r.last;
      if (r.ok) { ui.forms.delete(c.id); draw(); }
    } finally { busy = false; if (send.isConnected) send.disabled = false; }
  };
}
const peopleOptions = (full) => [{ value: '', label: 'اختر…' }, ...(full.individuals || []).filter(p => !p.deleted_at).map(p => ({ value: S(p.id), label: nm(p.name_ar) + (p.job_title ? ` · ${p.job_title}` : '') })).sort((a, b) => a.label.localeCompare(b.label, 'ar'))];
