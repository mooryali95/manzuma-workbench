/**
 * plan-cards.js (خطة 2027، المرحلة 1): العرض الرابع للخطة، «البطاقات» (#roadmap?pv=cards). صفحة المكتب واجتماع الأسبوع:
 * من حدّث ومن لم يُحدِّث، وما ينتظر التأكيد (بوابة، أسماء، أيام مقترحة)، و«حدّث نيابة عنه». تكفي وحدها بلا روابط.
 * النموذج في cards-model.js، والأفعال في cards-actions.js، وقواعد كل نوع مطلوب في سجل KINDS (card-rules.js):
 * لكل نوع رسّام واحد في PANEL وحقول في FORM، وما لا يُعرف يُعرض نصاً.
 * v6_119: الجهة وجواب العضو، والوقت والمكان، والوثائق، والقرار، واليوم المقترح، وتأكيد كل جواب. على قاعدة v6_118 وحدها لا يظهر شيء منها.
 * ما يُكتب ولم يُحفظ يبقى في ui، فلا تمحوه إعادة الرسم.
 */
import { riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { nameText as nm } from '../terms.js';
import { ANSWERS, BLOCKER_WITH, CHOICES, LIMITS, LOST_WHY, OFFICE_OK, STAGES, count, dayText, draftError, gateWhen, headOf, isEmptyCard, kindOf, newDraft, planNext, reqComplete, reqRows, reqStatus, staleDay, textError } from '../card-rules.js';
import { MIGRATION_NOTE, answerText, answersOn, blockerWhere, canOk, cardItem, cardView, cardsOn, councilChoices, daysPanel, daysSeen, decidable, landDraft, liveDraft, lostText, meetingText, memberRow, membersPanel, offerNote, officeModel, settleDraft, touchRow, waitingOf, whenText, wireDraft } from '../cards-model.js';
import { CODE_TEXT, canWriteCard, chooseCouncil, chooseDay, confirmAnswers, confirmGate, confirmMembers, endBlocker, fullText, isCardOwner, lastUndos, officeSend, replyTo, returnDays, returnEntry, returnGate } from '../cards-actions.js';
import { canWriteCouncil } from '../council-gate.js';
import { canEditSeats, setSeatStatus } from '../seats-actions.js';
import { editInOpsHtml, isLeadView } from '../components/hub-tabs.js';
import { reasonDialog, confirm as confirmDialog } from '../components/modal.js';
import { toastError, toastSuccess, toastWarn } from '../components/toast.js';
import { parseScoped } from '../filters.js';
import { inField } from '../auto-refresh.js';
import { page, readCards } from '../cards-live.js';
import { btn, chip, LINKS_OFF, linkActs, linkBarHtml, linkFlow, links, loadLinks as readLinks, retryLinks } from '../components/card-links.js';
import { openCardHead } from '../components/card-head-dialog.js';
import { cardsDialog, peopleDialog, personDialog } from '../components/card-people.js';

const S = (v) => (v == null ? '' : String(v));
/* الحقول المفتوحة وما فيها. forms: البطاقة ← { draft: ما لمسه وحده، last: آخر محاولة فشلت وtried: مسودتها، told: أجوبة أحدث قيلت عند الحفظ، err, note, sending, left: ما لم يُحفظ وسببه } · seat: السطر ← المقعد المختار · codes: السطر ← ما ردّ به الخادم ومقاعد المجلس حينها
   busy: فعل يُحفظ الآن، فالأزرار كلها تنتظر ولو أعيد الرسم · at: آخر زر ضُغط، يعود إليه المؤشر */
const ui = { forms: new Map(), seat: new Map(), codes: new Map(), busy: false, at: null };
const GATE_TONE = { done: 'good', pending: 'gold', late: 'bad', active: 'info', todo: 'mute' };
const quote = (t, to = null) => `<p class="plc-back">أعاده المكتب${to ? ` إلى ${esc(nm(to.name_ar))}` : ''}: ${esc(t)}</p>`;

/* ═══ رسّام لكل نوع مطلوب: (card, req, ctx) ← الجسم ═══ */
const by = (e, ctx) => `${e.by ? `أضافه ${e.channel === 'office' ? 'المكتب نيابة عن ' : ''}${esc(nm(e.by.name_ar))}` : 'أضافه المكتب'} · ${esc(whenText(e.at, ctx.today))}`;
const BACK = 'أعده بسبب', backBtn = (c, r, e) => btn('back', BACK, { cls: 'plc-link', data: { c: c.id, r: r.id, e: e.id } });
/* سطر وأزراره بجانبه: «تأكيد» لما لم يؤكد (v6_119)، و«أعده بسبب» */
const simpleRow = (e, text, ctx, c, r, { okChip = false } = {}) => { const act = c.write && e.state === 'recorded', ok = act && ctx.v119 && canOk(e) && r.kind !== 'list';
  return `<li class="plc-ent"${e.state === 'returned' ? ' data-back' : ''}><div class="plc-ent-t"><b>${text}</b>${okChip && e.ok ? ` ${chip('good', OFFICE_OK)}` : ''}<small>${by(e, ctx)}</small>${e.state === 'returned' ? quote(e.reason) : ''}</div>
  ${act ? `<div class="plc-acts">${ok ? btn('ok', 'تأكيد', { cls: waitingOf(r) ? 'primary' : '', data: { c: c.id, r: r.id, e: e.id } }) : ''}${backBtn(c, r, e)}</div>` : ''}</li>`; };
const linkify = (t) => (/^https?:\/\/\S+$/i.test(t) ? `<a href="${attr(t)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : esc(t));
const plain = (say) => (c, r, ctx) => { const e = r.entries.filter(x => ['recorded', 'returned'].includes(x.state)).at(-1); return e ? `<ul class="plc-ents">${simpleRow(e, say(e), ctx, c, r)}</ul>` : ''; };
const soft = (t) => `<span class="plc-soft">${t}</span>`, dots = (...x) => x.filter(Boolean).join(' · ');
const PANEL = {
  members: membersHtml, dates: datesHtml,
  list: (c, r, ctx) => { const left = r.entries.filter(canOk).length; return !r.entries.length ? '' : `<ul class="plc-ents">${r.entries.map(e => simpleRow(e, `${esc(e.name)}${e.text ? ` ${soft(esc(e.text))}` : ''}`, ctx, c, r, { okChip: true })).join('')}</ul>
    ${ctx.v119 && c.write && left ? `<div class="plc-acts">${btn('ok-all', 'تأكيد القائمة', { data: { c: c.id, r: r.id } })}</div>` : ''}`; },
  place: plain(e => dots(esc(e.time), esc(e.text))), docs: plain(e => dots(e.text && `يجهّزها: ${esc(e.text)}`, e.on && `جاهزة ${esc(dayText(e.on))}`)),
  decision: plain(e => (e.choice ? dots(esc(CHOICES[e.choice]), e.on && esc(dayText(e.on)), e.text && soft(linkify(e.text))) : linkify(e.text || ''))),
  date: plain(e => esc(dayText(e.on))), tick: plain(() => 'تم'), text: plain(e => linkify(e.text || ''))
};
const panelOf = (kind) => PANEL[kind] || PANEL.text;
/* حقول «حدّث نيابة عنه» لكل نوع. many: عدة سطور */
const MORE = {   /* v6_119 */
  members: { many: 'أضف عضواً', max: LIMITS.members, f: [['name', 'الاسم', 'text', LIMITS.name], ['org', 'الجهة', 'text', LIMITS.org], ['title', 'الصفة', 'title', LIMITS.title], ['stage', 'جوابه', 'stage']] },
  place: { f: [['time', 'الوقت', 'text', LIMITS.time, 'مثل 7:00 مساءً'], ['text', 'المكان', 'text', LIMITS.value, 'القاعة والمدينة']] },
  docs: { f: [['text', 'من يجهّزها؟', 'text', LIMITS.value], ['on', 'جاهزة في (اختياري)', 'day']] },
  decision: { f: [['choice', 'القرار', 'choice'], ['on', 'يوم القرار', 'day'], ['text', 'ملاحظة (اختياري)', 'area', LIMITS.value]] }
};
const FORM = {
  members: { many: 'أضف عضواً', max: LIMITS.members, f: [['name', 'الاسم', 'text', LIMITS.name], ['title', 'الصفة', 'title', LIMITS.title], ['stage', 'أين وصلنا معه؟', 'stage']] },
  dates: { many: 'أضف يوماً', max: LIMITS.days, f: [['on', 'اليوم', 'day'], ['text', 'الوقت (اختياري)', 'text', LIMITS.dayNote]] },
  list: { many: 'أضف اسماً', max: LIMITS.members, f: [['name', 'الاسم', 'text', LIMITS.name], ['text', 'ملاحظة (اختياري)', 'text', LIMITS.note]], close: true },
  date: { f: [['on', 'اليوم', 'day']] }, tick: { f: [['ok', 'تم', 'check']] }, text: { f: [['text', 'النص أو الرابط', 'area', LIMITS.value]] }
};
const formOf = (kind, v119) => (v119 && MORE[kind]) || FORM[kind] || FORM.text;

function datesHtml(c, r, ctx) {
  const p = daysPanel(c, r, ctx.today), out = (w) => (w === 'outside' ? chip('warn', 'خارج شهر الخطة') : '');
  const note = (e) => { const n = offerNote(e, r.offer); return n ? ` ${chip(n.key === 'yes' ? 'good' : 'mute', n.text)}` : ''; };
  const offer = r.offer ? `<p class="plc-line">اليوم المقترح: <b>${esc(dayText(r.offer, { weekday: true }))}</b></p>` : p.offerPast ? `<p class="plc-line" data-offer-past>${chip('warn', 'اليوم المقترح مضى')} ${esc(dayText(p.offerPast, { weekday: true }))}</p>` : '';
  const day = (e, more = '') => `<li class="plc-day"><div class="plc-ent-t"><b>${esc(dayText(e.on, { weekday: true }))}</b>${e.text ? `<span class="plc-soft">${esc(e.text)}</span>` : ''}${note(e)}<small>${by(e, ctx)}</small></div>${more}</li>`;
  if (p.chosen) return `<p class="plc-line"><b>الموعد ${esc(dayText(p.chosen.on, { weekday: true }))}</b>${p.chosen.text ? ` · ${esc(p.chosen.text)}` : ''} ${out(p.chosenWhere)}</p>
    ${p.planDay && p.chosenWhere !== 'done' ? `<p class="plc-soft">${p.lastDay ? `البوابة على ${esc(dayText(p.planDay))}، آخر يوم مؤكد.` : `موعد البوابة في الخطة: ${esc(gateWhen(p.gate, c.reqs))}. لم يتغيّر.`}</p>` : ''}`;
  if (!p.options.length) return p.returned.length ? `${offer}<ul class="plc-ents">${p.returned.map(e => day(e)).join('')}</ul>${quote(p.returned[0].reason)}` : offer;
  return `${offer}<p class="plc-soft">${c.write ? 'اختر يوماً واحداً.' : ''} ${!p.gate?.end ? '' : p.lastDay ? `البوابة الآن على ${esc(dayText(p.gate.end))}، آخر يوم مؤكد.` : `البوابة في الخطة: ${esc(gateWhen(p.gate, c.reqs))}.`}</p>
    <ul class="plc-days">${p.options.map(e => day(e, `${out(e.where)}${e.past ? chip('mute', 'مضى') : c.write ? btn('day', 'اختر هذا اليوم', { cls: 'primary', data: { c: c.id, r: r.id, e: e.id } }) : ''}`)).join('')}</ul>
    ${c.write ? `<div class="plc-acts">${btn('days-back', 'أعد الأيام بسبب', { cls: 'plc-link', data: { c: c.id, r: r.id } })}</div>` : ''}`;
}

function membersHtml(c, r, ctx) {
  if (r.hidden) return '<p class="plc-soft" data-council-hidden>المجلس خارج صلاحيتك</p>';
  if (!r.known) return '';
  const p = membersPanel(ctx.full, r), seatsOk = c.write && p.canConfirm && ctx.writes(p.council.id), waits = p.waiting.length;
  const have = r.filled - p.info.out, gone = new Set(p.inside.filter(e => e.out).map(e => e.no)), seatsHref = p.council ? `#council?id=${attr(encodeURIComponent(p.council.id))}&sec=seats` : '';
  const pick = c.write && (!p.council || (p.archived && !p.inside.length));   /* المؤكد فيه يثبت: يُستعاد المجلس ولا يُبدَّل */
  const bar = p.council && r.row.needed == null ? p.seats.map(s => (gone.has(s.no) ? 'out' : s.status === 'confirmed' ? 'fixed' : s.person ? 'in' : 'free'))
    : [...Array(Math.min(have, r.needed)).fill('in'), ...Array(Math.max(0, r.needed - have)).fill('free')];
  let left = waits; const cells = bar.map(k => (k === 'free' && left-- > 0 ? 'wait' : k));
  const picker = pick ? `<span class="plc-pick"><label>المجلس <select data-council="${attr(r.id)}" data-c="${attr(c.id)}"><option value="">${p.archived ? 'اختر مجلساً آخر' : 'اختر المجلس أولاً'}</option>${councilChoices(ctx.full, c.item, ctx.writes).map(x => `<option value="${attr(x.id)}">${esc(x.name)}${x.direct ? ' · مجلس البراند' : ''}</option>`).join('')}</select></label>${ctx.owner ? btn('council-new', p.archived ? 'أنشئ مجلساً' : 'أنشئ المجلس أولاً', { cls: 'plc-link', data: { c: c.id, r: r.id } }) : ''}</span>` : '';
  const council = p.council ? `<a href="${seatsHref}">${esc(p.councilName)}</a>`
    : picker || 'لم يُحدد المجلس';
  return `<div class="plc-mem">
    <p class="plc-line"><b>${have} من ${r.needed} ${r.row.needed == null ? 'مقاعد' : 'أسماء'}</b>${waits ? ` · بانتظار تأكيدك ${waits}` : ''} · مثبت ${r.fixed} · ${council}</p>
    <div class="plc-bar" role="img" aria-label="${attr(`${have} في المقاعد، و${waits} بانتظار التأكيد، من ${r.needed}`)}">${cells.map(k => `<i data-k="${k}"></i>`).join('')}</div>
    ${p.archived ? `<p class="plc-err" data-council-archived>المجلس مؤرشف. استعده لتأكيد الأعضاء${picker ? '، أو اختر غيره' : ''}.</p>${picker}` : ''}
    ${waits ? `<ul class="plc-ents">${p.waiting.map(e => waitingRow(c, r, e, p, seatsOk, ctx)).join('')}</ul>` : ''}
    ${seatsOk && waits > 1 && p.ready.length ? `<div class="plc-acts">${btn('mem-all', `أكّد الكل (${p.ready.length})`, { cls: 'primary', data: { c: c.id, r: r.id } })}${p.choose ? `<span class="plc-soft">وبقي ${count(p.choose, 'واحد يحتاج', 'اثنان يحتاجان', 'يحتاجون', 'يحتاجون')} اختيارك</span>` : ''}</div>` : ''}
    ${p.declined.length ? `<h5>اعتذروا</h5><ul class="plc-ents">${p.declined.map(e => `<li class="plc-ent" data-declined="${attr(e.id)}"><div class="plc-ent-t"><b>${esc(e.name)}</b> ${soft(dots(esc(e.org), esc(e.title)))} ${chip('bad', ANSWERS.declined)}<small>${by(e, ctx)}</small></div>${c.write ? `<div class="plc-acts">${backBtn(c, r, e)}</div>` : ''}</li>`).join('')}</ul>` : ''}
    ${p.returned.length ? `<ul class="plc-ents">${p.returned.map(e => simpleRow(e, `${esc(e.name)} ${soft(dots(esc(e.org), esc(e.title)))}`, ctx, c, r)).join('')}</ul>` : ''}
    ${p.inside.length ? `<h5>في المجلس</h5><ul class="plc-ents">${p.inside.map(e => `<li class="plc-ent"><div class="plc-ent-t"><b>${esc(e.name)}</b> ${soft(dots(esc(e.org), esc(e.title), `المقعد ${e.no}`))} <span class="st-pill" data-state="${attr(e.seat)}">${esc(e.word)}</span>${e.out ? `<p class="plc-err" data-out>اعتذر بعد التأكيد. ${seatsOk ? `<a href="${seatsHref}">فرّغ مقعده من صفحة المجلس</a>` : 'ما زال في مقعده.'}</p>` : ''}${e.ahead ? `<small>قال ${esc(c.main ? nm(c.main.name_ar) : 'المكتب')}: ${esc(e.ahead.say)}</small>` : ''}</div>
      ${e.ahead && ctx.act && canEditSeats(ctx.store, p.council) ? btn('ahead', e.ahead.label, { data: { r: r.id, c: c.id, e: e.id, to: e.ahead.to } }) : ''}</li>`).join('')}</ul>` : ''}
  </div>`;
}
const SEAT_CODES = new Set(['full', 'taken', 'choose_seat']);
/* جواب العضو كما نقله صاحب البطاقة؛ وعلى v6_118 بكلماته السابقة */
const answerChip = (e, ctx) => (ctx.v119 ? chip(e.stage === 'agreed' ? 'good' : 'mute', ANSWERS[e.stage] ? `جوابه: ${ANSWERS[e.stage]}` : NO_ANSWER) : chip('gold', STAGES[e.stage] || STAGES.named));
const NO_ANSWER = 'لم يُسأل بعد';
function waitingRow(c, r, e, p, ok, ctx) {
  const d = { c: c.id, r: r.id, e: e.id }, said0 = ui.codes.get(e.id), free = p.vacant;
  const code = said0 && (!SEAT_CODES.has(said0.code) || said0.key === p.seatsKey) ? said0 : null;   /* تغيّرت المقاعد بعد الرد: لم يعد صحيحاً */
  const ready = e.ask === 'ready', ask = ready ? ''
    : `<div class="plc-ask">${e.people.map(x => `<div><p>${x.seat ? `«${esc(x.label)}» له المقعد ${x.seat} من قبل.` : `هل هو «${esc(x.label)}»؟`} <span>${esc(x.why)}</span></p>${ok ? btn('mem', x.seat ? 'اربطه' : 'نعم، هو', { data: { ...d, person: x.id } }) : ''}</div>`).join('')}
      ${ok ? btn('mem', 'شخص جديد', { data: { ...d, fresh: 1 } }) : ''}</div>`;
  const said = code && (code.code === 'full' ? `${fullText(code.seats)}. <a href="#council?id=${attr(encodeURIComponent(p.council?.id || ''))}&sec=seats">افتح صفحة المجلس</a>` : esc(CODE_TEXT[code.code] || 'لم يُؤكَّد'));
  return `<li class="plc-ent plc-wait" data-entry="${attr(e.id)}"><div class="plc-ent-t"><b>${esc(e.name)}</b> ${soft(dots(esc(e.org), esc(e.title)))} ${answerChip(e, ctx)}<small>${by(e, ctx)}</small>${ready ? '<small>لا أحد بهذا الاسم في الموارد. التأكيد يضيفه.</small>' : ''}</div>
    ${said ? `<p class="plc-err" role="alert">${said}</p>` : ''}${ask}
    ${c.write ? `<div class="plc-acts">${ready && ok ? btn('mem', 'أكّد', { cls: 'primary', data: d }) : ''}${ok && free.length ? `<label class="plc-seat">المقعد <select data-seat="${attr(e.id)}"><option value="">تلقائي</option>${free.map(s => `<option value="${s.no}"${S(ui.seat.get(e.id)) === S(s.no) ? ' selected' : ''}>${s.no}${s.title ? ` · ${esc(s.title)}` : ''}</option>`).join('')}</select></label>` : ''}
      ${ok ? btn('mem-find', 'ابحث في الموارد', { cls: 'plc-link', data: d }) : ''}${backBtn(c, r, e)}</div>` : ''}</li>`;
}

/* ═══ حدّث نيابة عنه ═══ */
function fieldHtml([k, label, type, max, hint], v, at, today) {
  const id = `pcf-${at.e || 'x'}-${k}`, d = `id="${attr(id)}" data-f="${k}" data-r="${attr(at.r)}" data-e="${attr(at.e)}" data-c="${attr(at.c)}"`;
  if (type === 'check') return `<label class="plc-check"><input type="checkbox" ${d}${v ? ' checked' : ''}> ${esc(label)}</label>`;
  const box = type === 'area' ? `<textarea rows="2" maxlength="${max}" ${d}>${esc(S(v))}</textarea>`
    : type === 'stage' ? `<select ${d}>${Object.entries(at.v119 ? { named: NO_ANSWER, ...ANSWERS } : STAGES_118).map(([x, t]) => `<option value="${x}"${(v || 'named') === x ? ' selected' : ''}>${t}</option>`).join('')}</select>`
      : type === 'choice' ? `<select ${d}><option value="">اختر القرار</option>${Object.entries(CHOICES).map(([x, t]) => `<option value="${x}"${v === x ? ' selected' : ''}>${t}</option>`).join('')}</select>`
      : type === 'day' ? `<input type="date" ${d} value="${attr(S(v))}"${at.min ? ` min="${today}"` : at.max ? ` max="${today}"` : ''}>` : `<input type="text" maxlength="${max}" ${d}${type === 'title' ? ' list="plc-titles"' : ''}${hint ? ` placeholder="${attr(hint)}"` : ''} value="${attr(S(v))}">`;
  return `<div class="plc-f"><label for="${attr(id)}">${esc(label)}</label>${box}</div>`;
}
const { declined: _no, ...STAGES_118 } = STAGES;
/* السطور التي تُعدّل هنا: ما لم يُؤكد بعد، وما كُتب الآن */
const editable = (r, draft) => reqRows(r, draft).filter(e => ['draft', 'proposed', 'recorded', 'returned'].includes(e.state));
/* وصل جواب بعد أن بدأ المكتب يكتب: يُقال ما هو، ويختار. ما لم يلمسه يتبعه وحده */
/* ظهر مفتاح آخر محاولة في المحفوظ: وصلت وضاع ردها. ما أُرسل فيها ليس جواباً من غير المكتب، ولا يُرسل ثانية */
const landed = (c, form) => !!form.last && !!form.tried && c.updates.some(u => u.send_key === form.last.key);
const typed = (c, form) => (landed(c, form) ? landDraft(c, form.draft, JSON.parse(form.tried), form.last.body.cards[0]) : form.draft);
const leftHtml = (x, title = '') => `<p class="plc-err" data-left>${title ? `«${esc(title)}»: ` : ''}${x.text ? `<b>${esc(x.text)}</b> · ` : ''}لم يُحفظ: ${esc(x.why)}</p>`;
const newerHtml = (c, r, form) => settleDraft(c, typed(c, form)).newer.filter(x => x.req.id === r.id).map(x => `<div class="plc-newer" data-newer="${attr(x.id)}" role="${form.told ? 'alert' : 'status'}"><p>${x.gone ? 'حُذف بعد أن بدأت:' : 'وصل جواب أحدث:'} <b>${esc(answerText(r, x.now))}</b></p>
  <small>${x.gone ? 'إن حفظت كُتب من جديد كما تراه هنا.' : x.remove ? 'إن حفظت حُذف.' : 'إن حفظت بقي ما كتبته أنت، وما لم تغيّره يبقى كما وصل.'}</small>${btn('f-take', x.gone ? 'اتركه محذوفاً' : 'خذ الجواب الأحدث', { data: { c: c.id, r: r.id, e: x.id } })}</div>`).join('');
function reqForm(c, r, form, ctx) {
  const F = formOf(r.kind, ctx.v119), draft = liveDraft(c, form.draft), rows = editable(r, draft), err = form.err?.field === 'req:' + r.id ? form.err.text : '';
  const locked = r.kind === 'dates' && r.entries.some(e => e.state === 'confirmed'), left = (form.left || []).filter(x => x.req === r.id).map(x => leftHtml(x)).join('');
  if (locked) return left ? `<fieldset class="plc-fs"><legend>${esc(r.title)}</legend>${left}</fieldset>` : '';
  const list = F.many ? rows : rows.slice(-1);
  if (!list.length && !F.many) list.push({ id: form.ids[r.id] ||= crypto.randomUUID() });
  const day = (e) => r.kind !== 'decision' || ['accepted', 'declined'].includes(e.choice);   /* «لم يُقرَّر بعد» بلا يوم */
  const was = (e) => { const s = ctx.v119 && r.kind === 'decision' && r.entries.find(x => x.id === e.id); return s && !s.choice && s.text ? `<p class="plc-soft">الجواب السابق: ${esc(s.text)}</p>` : ''; };
  const row = (e) => `<div class="plc-fr">${e.state === 'returned' ? quote(e.reason, e.mine === false ? e.by : null) : ''}${was(e)}${F.f.filter(f => f[0] !== 'on' || day(e)).map(f => fieldHtml(f, f[0] === 'ok' ? (e.local ? !!e.ok : e.state === 'recorded') : was(e) ? draft.entries[e.id]?.[f[0]] : e[f[0]], { c: c.id, r: r.id, e: e.id, v119: ctx.v119, min: ['dates', 'docs'].includes(r.kind), max: ['date', 'decision'].includes(r.kind) }, ctx.today)).join('')}${F.many ? btn('f-del', 'احذف السطر', { cls: 'plc-link', data: { c: c.id, r: r.id, e: e.id } }) : ''}</div>`;
  const close = Object.values(form.draft.entries).find(e => e.req === r.id && 'closed' in e);
  return `<fieldset class="plc-fs"><legend>${esc(r.title)}</legend><small>${esc(kindOf(r.kind).fills)}</small>${left}${newerHtml(c, r, form)}
    ${r.offer && !list.some(e => e.on === r.offer && e.offer === r.offer) ? `<p class="plc-offer">اليوم المقترح: <b>${esc(dayText(r.offer, { weekday: true }))}</b> ${btn('f-offer', 'المقترح مناسب', { data: { c: c.id, r: r.id } })}</p>` : ''}${list.map(row).join('')}
    ${F.many && rows.filter(e => !staleDay(r, e) && !(ctx.v119 && r.kind === 'dates' && e.mine === false)).length < F.max ? btn('f-add', `＋ ${F.many}`, { data: { c: c.id, r: r.id } }) : ''}
    ${F.close && !r.needed ? `<label class="plc-check"><input type="checkbox" data-close="${attr(r.id)}" data-c="${attr(c.id)}"${(close ? close.closed : r.closed) ? ' checked' : ''}> اكتملت القائمة</label>` : ''}
    ${err ? `<p class="plc-err" role="alert">${esc(err)}</p>` : ''}</fieldset>`;
}
function formHtml(c, ctx) {
  const form = ui.forms.get(c.id), d = form.draft, known = (form.known ||= {}), err = (f) => (form.err?.field === f ? `<p class="plc-err" role="alert">${esc(form.err.text)}</p>` : ''), id = (k) => attr(`pcd-${c.id}-${k}`);
  const area = (k, label, v, hint = '') => `<div class="plc-f"><label for="${id(k)}">${label}</label><textarea id="${id(k)}" rows="2" maxlength="${LIMITS.text}" data-d="${k}" data-c="${attr(c.id)}">${esc(v)}</textarea>${hint ? `<small>${hint}</small>` : ''}${err(k)}</div>`;
  for (const r of c.reqs) known[r.id] = { title: r.title, kind: r.kind };   /* قد يُحذف المطلوب والنموذج مفتوح */
  /* العلامة على البوابة التي وُضعت عليها، ولو تغيّرت بوابة البطاقة. وإن أُبلغ بها أو أُغلقت بعد ذلك أُزيلت وقيل */
  const marked = d.gate && c.gates.find(x => x.id === d.gate.id);
  /* البلاغ بلاغك إن حمل مفتاح محاولتك (أو وصلت علامة البوابة قبل سطرها): تبقى، فتُعاد بمفتاحها ولا يتكرر التحديث */
  const mine = marked && form.last && (c.updates.some(u => u.send_key === form.last.key && String(u.gate_id) === d.gate.id) || (marked.reported_on && !c.pending));
  if (d.gate && (!marked || (!mine && (marked.reported_on || marked.status === 'completed')))) { form.note = marked ? `وصل إغلاق «${marked.name}» من قبل، فأُزيلت علامتك هنا.` : 'لم تعد البوابة في البطاقة، فأُزيلت علامتك هنا.'; d.gate = null; }
  const g = d.gate ? marked : c.now.gate, radio = (v, t) => `<label class="plc-check"><input type="radio" name="${id('block')}" value="${v}" data-d="block" data-c="${attr(c.id)}"${d.block === v ? ' checked' : ''}> ${t}</label>`;
  return `<form class="plc-form" data-form="${attr(c.id)}"${form.sending ? ' inert aria-busy="true"' : ''} aria-label="${attr(`تحديث ${c.name}`)}">
    ${(form.left || []).filter(x => !c.reqs.some(r => r.id === x.req)).map(x => leftHtml(x, x.title || (x.req === 'gate' ? 'البوابة' : ''))).join('')}
    ${area('done', 'تم', d.done)}${area('next', 'القادم', d.next ?? d.plan, d.plan && d.next == null ? 'مأخوذ من الخطة. عدّله إن اختلف.' : '')}
    <fieldset class="plc-fs"><legend>العائق</legend>${radio('no', 'لا عائق')}${radio('yes', 'يوجد عائق')}
      ${d.block === 'yes' ? `${area('blocker', 'ما العائق؟', d.blocker)}${ctx.v119 ? `<div class="plc-f"><label for="${id('from')}">ممن؟ (اختياري)</label><input type="text" id="${id('from')}" maxlength="${LIMITS.from}" data-d="from" data-c="${attr(c.id)}" placeholder="مثل إدارة الجهة" value="${attr(d.from)}">${err('from')}</div>` : `<div class="plc-f"><label for="${id('with')}">عند من؟</label><select id="${id('with')}" data-d="with" data-c="${attr(c.id)}"><option value="">غير محدد</option>${Object.entries(BLOCKER_WITH).map(([k, t]) => `<option value="${k}"${d.with === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`}` : ''}</fieldset>
    ${c.reqs.map(r => reqForm(c, r, form, ctx)).join('')}
    ${form.note ? `<p class="plc-err" role="alert" data-gate-note>${esc(form.note)}</p>` : ''}
    ${g && (d.gate || !g.reported_on) ? `<fieldset class="plc-fs"><legend>البوابة</legend><label class="plc-check"><input type="checkbox" data-d="gate" data-c="${attr(c.id)}"${d.gate ? ' checked' : ''}> أُغلقت «${esc(g.name)}»</label>
      ${d.gate ? `<div class="plc-f"><label for="${id('gate_on')}">تاريخ الإغلاق</label><input type="date" id="${id('gate_on')}" max="${ctx.today}" data-d="gate_on" data-c="${attr(c.id)}" value="${attr(d.gate.on)}">${err('gate_on')}</div>${area('evidence', 'الدليل (اختياري)', d.gate.evidence)}<small>تظهر «بانتظار التأكيد» حتى تؤكدها.</small>` : ''}</fieldset>` : ''}
    ${err('entries')}
    <div class="plc-acts"><button type="submit" class="btn primary" data-mut>احفظ التحديث</button>${btn('form-close', 'إلغاء', { data: { c: c.id } })}</div>
  </form>`;
}

/* ═══ البطاقة والكتلة ═══ */
/* القرار المؤكد بجوابه: «لم يُعتمد · أكّده المكتب» بلون محايد. والمحجوب لا يُطلب فيه شيء */
const okChip = (e) => (e.choice ? chip(e.choice === 'declined' ? 'mute' : 'good', `${CHOICES[e.choice]} · ${OFFICE_OK}`) : chip('good', OFFICE_OK));
const headChip = (r, gate) => (r.hidden ? '' : decidable(r.kind) && r.kind !== 'list' && r.entries.some(e => e.ok) ? okChip(r.entries.find(e => e.ok)) : !r.known && r.kind !== 'members' ? '' : waitingOf(r) ? chip('gold', 'بانتظارك') : r.kind === 'members' && (!r.known || !reqComplete(r)) ? '' : chip(reqComplete(r) ? 'good' : 'mute', reqStatus(r, gate)));
/* رأس ورقته كما يراه صاحبها، للقراءة. المسؤول اسم الكتلة فوقه، وما لا قيمة له لا يُذكر */
function headHtml(c, ctx) {
  const known = c.sees, h = headOf(known ? c : { ...c, reqs: c.reqs.map(r => ({ ...r, offer: null, entries: [] })) }, ctx.today), cell = (k, v, bad = false) => (v ? `<span${bad ? ' data-late' : ''}>${esc(k)}: <b>${esc(v)}</b></span>` : '');
  return `<p class="plc-sheet" data-head>${cell(h.dateLabel, h.date)}${cell('الشريك أو الجهة', h.partner)}${known ? cell(h.dayLabel, dayText(h.day, { weekday: true }), h.late) : ''}</p>`;
}
const HEAD = 'عدّل رأس البطاقة';
/* v6_120: طلب تعديل من الرابط ينتظر رد المكتب */
const askHtml = (c, a, act) => `<div class="plc-ok" data-ask="${attr(a.id)}"><p><b>طلب تعديل${a.by ? ` من ${esc(nm(a.by.name_ar ?? a.by))}` : ''}:</b> ${esc(a.text)}</p>${act ? `<div class="plc-acts">${btn('head', HEAD, { cls: 'primary', data: { c: c.id, ask: a.id } })}${btn('ask-reply', 'رد', { data: { c: c.id, ask: a.id } })}</div>` : ''}</div>`;
function cardHtml(c, ctx) {
  const g = c.now.gate, u = c.pending, open = ui.forms.has(c.id) && c.write, act = c.write, asks = c.sees ? (c.asks || []).filter(a => !a.reply) : [];
  const shown = c.reqs.map(r => { const body = panelOf(r.kind)(c, r, ctx), gate = c.gates.find(x => x.id === r.gate) || null, near = c.now.due.includes(r) || !g || !gate || c.gates.indexOf(gate) <= c.gates.indexOf(g);
    return { r, body, near, html: `<section class="plc-req" data-req="${attr(r.id)}" data-kind="${attr(r.kind)}" tabindex="-1"><h4>${esc(r.title)} ${headChip(r, gate)}</h4>${body}</section>` }; });
  const now = shown.filter(x => x.body || x.near), later = shown.filter(x => !x.body && !x.near);
  const last = c.last ? `<b>${esc(whenText(c.last.at, ctx.today))}</b> · ${c.lastRow.channel === 'office' ? 'المكتب' : 'من الرابط'} · ${esc(c.last.text)}` : 'لم يصل تحديث بعد';
  return `<article class="plc-card" id="plc-${attr(c.id)}" data-card="${attr(c.id)}" tabindex="-1">
    <div class="plc-top"><div class="plc-name"><h3><a href="#item?id=${attr(encodeURIComponent(c.id))}">${esc(c.name)}</a></h3>${c.contributors.length ? `<small>ومعه ${esc(c.contributors.map(p => nm(p.name_ar)).join('، '))}</small>` : ''}</div>
      <div class="plc-gate">${g ? `<b>${esc(g.name)}</b> <span data-gate-when>${esc(gateWhen(g, c.reqs))}</span> <span data-gate-state="${c.now.state.key}">${chip(GATE_TONE[c.now.state.key], c.now.state.ar)}</span>${c.now.state.note ? `<small>${esc(c.now.state.note)}</small>` : ''}` : c.gates.length ? `<span data-gate-state="done">${chip('good', 'أُغلقت البوابات كلها')}</span>` : '<span class="plc-soft">لا بوابات بعد</span>'}</div>
      ${act && !open ? `<div class="plc-acts">${btn('people', c.main ? 'من يحدّثها' : 'اختر من يحدّثها', { cls: c.main ? 'plc-link' : 'primary', data: { c: c.id } })}${btn('form', c.main ? 'حدّث نيابة عنه' : 'حدّث', { data: { c: c.id } })}${ctx.v119 && !asks.length ? btn('head', HEAD, { cls: 'plc-link', data: { c: c.id } }) : ''}</div>` : ''}</div>
    ${ctx.v119 ? headHtml(c, ctx) : ''}
    ${asks.map(a => askHtml(c, a, act && !open)).join('')}
    <p class="plc-last">${last}</p>
    ${c.blocker ? `<p class="plc-blk"><b>عائق${esc(blockerWhere(c.blocker))}:</b> ${esc(c.blocker.text)} ${act ? btn('reply', c.blockerRow.reply ? 'عدّل الرد' : 'رد', { cls: 'plc-link', data: { c: c.id } }) + btn('unblock', 'انتهى العائق', { cls: 'plc-link', data: { c: c.id } }) : ''}${c.blockerRow.reply ? `<small>رد المكتب: ${esc(c.blockerRow.reply)}</small>` : ''}</p>` : ''}
    ${u ? `<div class="plc-ok"><p>أُبلغ بإغلاق «<b>${esc(u.gate_name)}</b>» بتاريخ ${esc(dayText(u.gate_on))}${u.evidence ? ` · الدليل: ${linkify(u.evidence)}` : ''}</p>${act ? `<div class="plc-acts">${btn('gate', `أكّد «${u.gate_name}»`, { cls: 'primary', data: { c: c.id } })}${btn('gate-back', 'أعِدها', { data: { c: c.id } })}</div>` : ''}</div>` : ''}
    ${open ? formHtml(c, ctx) : now.map(x => x.html).join('')}
    ${!open && later.length ? `<p class="plc-soft">لاحقاً: ${esc(later.map(x => x.r.title).join(' · '))}</p>` : ''}
  </article>`;
}
/* الخادم يعيد لغير الكاتب صفر روابط لا خطأ: من لا يعرف لا يُقال له «بلا رابط» */
function blockHtml(b, ctx) {
  const n = b.cards.length;
  const state = b.updated ? chip('good', `حدّث ${whenText(b.at || b.cards[0].last.at, ctx.today)}`) : b.done ? chip('gold', `حدّث ${b.done} من ${n}`) : chip('bad', 'لم يُحدِّث بعد');
  return `<section class="plc-block" data-person="${attr(b.person.id)}"><header><h2>${esc(nm(b.person.name_ar))}</h2>${state}${b.cards.some(c => c.write) ? btn('his', 'بطاقاته…', { cls: 'plc-link', data: { p: b.person.id } }) : ''}
      ${ctx.owner || b.link || b.cards.some(c => canWriteCard(ctx.store, c.item)) ? linkBarHtml(b.link, b.person, { act: ctx.owner && ctx.act, today: ctx.today, primary: !b.updated }) : ''}</header>
    ${b.cards.map(c => cardHtml(c, ctx)).join('')}</section>`;
}
function sideHtml(m) {
  const go = (id, t, r = '') => `<li><button type="button" data-go="${attr(id)}"${r ? ` data-go-req="${attr(r)}"` : ''}>${esc(t)}</button></li>`, group = (h, rows, none) => (rows.length || none ? `<h3>${h}</h3>${rows.length ? `<ul>${rows.join('')}</ul>` : `<p>${none}</p>`}` : '');
  const s = m.side, who = (b) => go(b.cards[0].id, nm(b.person.name_ar) + (!b.updated && b.done ? ` · بقي ${b.cards.length - b.done} من ${b.cards.length}` : ''));
  return `<aside class="plc-side" id="plc-side" tabindex="-1" aria-label="ملخص الاجتماع"><p class="plc-meet">اجتماع الأسبوع · ${esc(meetingText(m.meeting))}</p>
    ${group('حدّث', s.updated.map(who), 'لا أحد بعد')}${group('لم يُحدِّث', s.missing.map(who), 'الكل حدّث')}
    ${group('بانتظار تأكيدك', s.pending.map(x => go(x.card.id, x.text, x.req?.id)), 'لا شيء')}${group('عوائق', s.blockers.map(x => go(x.card.id, x.text)), 'لا عوائق')}
    ${s.decisions.length ? `<hr><h3>قرارات الاجتماع</h3><ul>${s.decisions.map(x => `<li><a href="#item?id=${attr(encodeURIComponent(x.card.id))}">${esc(x.text)} · ${esc(x.card.name)}</a></li>`).join('')}</ul>` : ''}</aside>`;
}

/* على الجوال الملخص تحت البطاقات: سطر الأعداد في الأعلى يقفز إليه */
const sumHtml = (m) => { const s = m.side; return `<button type="button" class="btn plc-sum" data-go="side">${[['حدّث', s.updated.length], ['لم يُحدِّث', s.missing.length], ['بانتظار تأكيدك', s.pending.length], ['عوائق', s.blockers.length]].map(([t, n]) => `<span>${t} <b>${n}</b></span>`).join('')}</button>`; };

/* المؤشر بعد إعادة الرسم: الزر نفسه إن بقي، وإلا بطاقته. ولا يُنقل من نافذة مفتوحة ولا من حقل يكتب فيه */
function refocus(tries = 8) {
  const a = document.activeElement;
  if (!ui.at || !live?.body.isConnected) return;
  if (document.querySelector('.modal[data-open="true"]')) { if (tries) setTimeout(() => refocus(tries - 1), 120); return; }   /* النافذة تُغلق بعد الحفظ بلحظة */
  if (a && a !== document.body && !a.closest('.modal')) return;
  const same = ui.at.data && [...live.body.querySelectorAll('button[data-a]')].find(b => !b.disabled && Object.entries(ui.at.data).every(([k, v]) => b.dataset[k] === v));
  (same || document.getElementById(ui.at.card))?.focus({ preventScroll: true });
}
let linksWait = null;   /* حال الروابط وصلت والمؤشر في حقل: تُرسم بعد أن يخرج منه */
const SAVES = new Set(['gate', 'day', 'mem', 'mem-all', 'ahead']);
let live = null;
export function renderPlanCards(body, store, router, params = {}, opts = {}) {
  const full = store.full || {};
  body.onclick = body.oninput = body.onchange = body.onsubmit = null;
  if (!cardsOn(store)) { body.innerHTML = `<div class="plc-none" data-cards-off><p><b>${full.features?.cardsUnread ? 'تعذّر تحميل البطاقات. حدّث الصفحة.' : MIGRATION_NOTE}</b></p><p>بقية الخطة تعمل كما هي.</p></div>`; return; }
  const lead = isLeadView(opts), owner = isCardOwner(store), today = riyadhToday(), act = !lead;
  const can = (item) => canWriteCard(store, item), writes = (id) => owner || canWriteCouncil(store, id);
  const m = officeModel(full, { f: parseScoped(params), links: links.rows, today, canWrite: can, owner });
  for (const c of m.cards) { c.sees = c.write; c.write = act && c.write; }   /* «القيادة» ترى ما ترى بلا أزرار */
  const ctx = { full, store, today, act, owner, writes, v119: answersOn(full) };
  body.innerHTML = `<datalist id="plc-titles">${['رئيس', 'نائب', 'أمين', 'عضو'].map(t => `<option value="${t}">`).join('')}</datalist><div class="plc" data-plc${lead ? ' data-lead' : ''}><div class="plc-main">
      ${lead && full.projects ? editInOpsHtml(m.cards.some(c => can(c.item))) : ''}
      ${m.cards.length ? sumHtml(m) : ''}
      ${links.off && (owner || m.cards.some(c => can(c.item))) ? `<div class="plc-acts" data-links-off role="status"><span>${LINKS_OFF}.</span>${btn('links-retry', 'أعد المحاولة', { mut: false })}</div>` : ''}
      ${owner && act && m.total ? `<div class="plc-acts" data-link-any>${btn('link-any', '＋ رابط لشخص')}</div>` : ''}
      ${m.outside ? `<p class="plc-soft" data-plc-outside>${count(m.outside, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة')} خارج هذا النطاق</p>` : ''}
      ${m.blocks.map(b => blockHtml(b, ctx)).join('')}
      ${m.orphans.length ? `<section class="plc-block plc-orph" data-orphans><header><h2>بلا مسؤول</h2><span class="plc-soft">حتى تختار من يحدّثها، يحدّثها المكتب.</span></header>${m.orphans.map(c => cardHtml(c, ctx)).join('')}</section>` : ''}
      ${owner && m.helpers.length ? `<section class="plc-block" data-helpers><header><h2>يساعدون في بطاقات غيرهم</h2></header>${m.helpers.map(h => `<div class="plc-help" data-person="${attr(h.person.id)}"><p><b>${esc(nm(h.person.name_ar))}</b> <span class="plc-soft">${h.empty ? 'رابطه يعمل وليس له بطاقة' : esc(h.cards.map(c => c.name).join('، '))}</span></p>${act && !h.empty ? btn('his', 'بطاقاته…', { cls: 'plc-link', data: { p: h.person.id } }) : ''}${linkBarHtml(h.link, h.person, { act, today })}</div>`).join('')}</section>` : ''}
      ${m.cards.length ? '' : `<div class="plc-none"><p><b>${m.total ? 'لا بطاقات في هذا النطاق.' : 'لا بطاقات بعد.'}</b></p></div>`}
    </div>${m.cards.length ? sideHtml(m) : ''}</div>`;

  /* الرسم الحيّ بعد كل فعل، ولو أعادت الصفحة رسم نفسها بينهما؛ والمؤشر يعود إلى حقله */
  live = { body, again: () => renderPlanCards(body, store, router, params, opts) };
  const draw = () => {
    if (!live.body.isConnected || !live.body.querySelector('[data-plc]')) return;
    const a = document.activeElement, id = live.body.contains(a) ? a.id : '';
    live.again();
    if (id) document.getElementById(id)?.focus({ preventScroll: true }); else refocus();
  };
  const lock = () => { for (const x of live.body.querySelectorAll('button[data-a]:enabled, button[type=submit]:enabled, select[data-council]:enabled')) { x.disabled = true; x.dataset.lock = ''; } live.body.querySelector('[data-plc]')?.setAttribute('aria-busy', 'true'); };
  const unlock = () => { for (const x of live.body.querySelectorAll('[data-lock]')) { x.disabled = false; delete x.dataset.lock; } live.body.querySelector('[data-plc]')?.removeAttribute('aria-busy'); };
  if (ui.busy) lock();
  /* فعل واحد في كل مرة: السطر التالي قد يتغير بعد إعادة القراءة، فلا تُحفظ ضغطة ثانية بل تنتظر بوضوح */
  const during = async (fn, b = null) => {
    if (ui.busy) return;
    const r = fn(); if (!r?.then) return r;
    const say = b?.textContent; ui.busy = true; lock(); if (b) b.textContent = SAVES.has(b.dataset.a) ? 'جارٍ الحفظ…' : 'لحظة…';
    try { return await r; } finally { ui.busy = false; if (ui.at) ui.at.until = performance.now() + 3000; if (b?.isConnected) b.textContent = say; unlock(); refocus(); }   /* وقد يُعاد بناء الصفحة كلها بعد الحفظ بلحظة */
  };
  /* auto: قراءة في الخلفية أو بعد إعادة رسم، لا عند فتح الصفحة. إن تعذّرت بقي ما قُرئ من قبل بأزراره */
  const loadLinks = async (auto = false) => {
    const had = { ...links }, changed = await readLinks(store);
    if (auto && links.off && had.rows) { Object.assign(links, had); return; }
    if (!changed || linksWait) return;
    if (!inField()) { draw(); return; }
    linksWait = setInterval(() => { if (!inField()) { clearInterval(linksWait); linksWait = null; draw(); } }, 300);
  };
  page.links = () => loadLinks(true);
  /* فعل من داخل نافذة: المؤشر يعود بعد إغلاقها إلى الزر أو بطاقته، ولو بُنيت الصفحة من جديد بعد الحفظ بلحظة */
  const fromWindow = (fn) => { const at = ui.at; return async (...x) => { const keep = () => { if (at) { ui.at = at; at.until = performance.now() + 3000; } }; keep(); try { return await fn(...x); } finally { keep(); setTimeout(refocus, 0); } }; };
  const tell = (label, send) => fromWindow(async (t) => { const bad = textError(t, label, LIMITS.text); if (bad) { toastError(bad); return false; } return !!await send(t); });   /* رُفض: تبقى النافذة بما كُتب */
  if (!body._pcLinks) { body._pcLinks = true; if (!ui.busy && !(ui.at?.until > performance.now())) ui.at = null; loadLinks(!page.enter?.()); setTimeout(refocus, 0); }
  const loadAll = async () => { await readLinks(store); draw(); };
  const cardOf = (id) => m.cards.find(c => c.id === id), personOf = (id) => (full.individuals || []).find(p => S(p.id) === id);
  const setForm = (id, patch) => Object.assign(ui.forms.get(id), patch);
  const members = async (c, r, rows) => {
    const res = await confirmMembers(store, c, r, rows, null);
    for (const x of rows) { ui.codes.delete(x.entry); ui.seat.delete(x.entry); }
    const key = membersPanel(store.full, r).seatsKey;
    for (const [id, x] of Object.entries(res.rows)) ui.codes.set(id, { ...x, key });
    draw();
    return res.code !== 'error';
  };
  const seatOf = (id) => (ui.seat.get(id) ? { seat: Number(ui.seat.get(id)) } : {});
  const ACTS = {
    gate: (c) => confirmGate(store, c, c.pending, draw),
    'gate-back': (c) => reasonDialog({ title: `إعادة «${c.pending.gate_name}»`, message: 'السبب يظهر لصاحب البطاقة.', confirmLabel: 'أعِدها', danger: false, onConfirm: tell('السبب', (t) => returnGate(store, c, c.pending, t, draw)) }),
    reply: (c) => reasonDialog({ title: 'رد على العائق', message: 'يظهر لصاحب البطاقة.', label: 'الرد', confirmLabel: 'أرسل الرد', minLength: 2, danger: false, onConfirm: tell('الرد', (t) => replyTo(store, c, c.blockerRow, t, draw)) }),
    head: (c, d) => openCardHead(store, c.id, { ask: (c.asks || []).find(a => S(a.id) === d.ask) || null, after: fromWindow(() => draw()) }),
    'ask-reply': (c, d) => { const a = c.asks.find(x => S(x.id) === d.ask); reasonDialog({ title: 'رد على طلب التعديل', message: `«${a.text}»\nيظهر الرد لصاحب البطاقة.`, label: 'الرد', confirmLabel: 'أرسل الرد', minLength: 2, danger: false, onConfirm: tell('الرد', (t) => replyTo(store, c, a, t, draw)) }); },
    unblock: (c) => confirmDialog({ title: 'انتهى العائق', message: `«${c.blocker.text}»\nيُسجَّل «لا عائق» باسم المكتب ويظهر لصاحب البطاقة. لا تراجع عنه.`, confirmLabel: 'سجّل «لا عائق»', onConfirm: fromWindow(() => endBlocker(store, c, draw)) }),
    back: (c, d) => { const e = c.reqs.flatMap(r => r.entries).find(x => x.id === d.e); reasonDialog({ title: `إعادة «${e.name || CHOICES[e.choice] || dots(e.time, e.text) || (e.on ? dayText(e.on) : 'تم')}»`, message: 'السبب يظهر لصاحب البطاقة.', confirmLabel: BACK, danger: false, onConfirm: tell('السبب', (t) => returnEntry(store, c, c.reqs.find(q => q.id === d.r), e, t, draw)) }); },
    ok: (c, d) => { const r = c.reqs.find(q => q.id === d.r); return confirmAnswers(store, c, r, r.entries.filter(x => x.id === d.e), draw); },
    'ok-all': (c, d) => { const r = c.reqs.find(q => q.id === d.r); return confirmAnswers(store, c, r, r.entries.filter(canOk), draw); },
    day: (c, d) => { const r = c.reqs.find(q => q.id === d.r), p = daysPanel(c, r, today), e = p.options.find(x => x.id === d.e), go = () => chooseDay(store, c, r, daysSeen(p), e, draw);
      if (offerNote(e, r.offer)?.key !== 'old') return go();
      confirmDialog({ title: `اختيار ${dayText(e.on, { weekday: true })}`, message: 'وافق على هذا اليوم قبل أن يتغيّر المقترح، وقد سُئل من جديد. تختاره؟', confirmLabel: 'اختر هذا اليوم', onConfirm: fromWindow(go) }); },
    'days-back': (c, d) => { const r = c.reqs.find(q => q.id === d.r), p = daysPanel(c, r, today); reasonDialog({ title: `إعادة أيام «${r.title}»`, message: 'تُعاد الأيام كلها، والسبب يظهر لصاحب البطاقة.', confirmLabel: 'أعِد الأيام', danger: false, onConfirm: tell('السبب', (t) => returnDays(store, c, r, daysSeen(p), t, draw)) }); },
    mem: (c, d) => { const r = c.reqs.find(q => q.id === d.r), e = r.entries.find(x => x.id === d.e); return members(c, r, [memberRow(e, { ...(d.person ? { person: d.person } : {}), ...(d.fresh ? { new: true } : {}), ...seatOf(e.id) })]); },
    'mem-all': (c, d) => { const r = c.reqs.find(q => q.id === d.r); return members(c, r, membersPanel(full, r).ready.map(e => memberRow(e, seatOf(e.id)))); },
    'mem-find': (c, d) => { const r = c.reqs.find(q => q.id === d.r), e = r.entries.find(x => x.id === d.e);
      personDialog(store, { title: `من هو «${e.name}»؟`, q: e.name, confirmLabel: 'أكّد', confirm: fromWindow((person) => members(c, r, [memberRow(e, { person, ...seatOf(e.id) })])) }); },
    ahead: async (c, d) => { const p = membersPanel(full, c.reqs.find(q => q.id === d.r)), e = p.inside.find(x => x.id === d.e), r = await setSeatStatus(store, p.council, p.seats.find(s => s.no === e.no), d.to, { after: draw }); lastUndos(); return r; },
    'council-new': async (c, d) => { const { councilForm } = await import('./councils.js'); councilForm(store, router, null, undefined, (made) => { if (made?.id) chooseCouncil(store, c, c.reqs.find(q => q.id === d.r), made.id, draw); }); },
    form: (c) => { if (!ui.forms.has(c.id)) ui.forms.set(c.id, { draft: newDraft(planNext(c, today)), last: null, err: null, ids: {} }); draw(); body.querySelector(`[data-form="${CSS.escape(c.id)}"] textarea`)?.focus(); },
    'form-close': (c) => { const go = () => { ui.forms.delete(c.id); draw(); }; if (isEmptyCard(settleDraft(c, ui.forms.get(c.id).draft).draft)) go(); else confirmDialog({ title: 'ترك التحديث', message: 'ما كتبته لم يُحفظ بعد. تركه؟', confirmLabel: 'اتركه', onConfirm: go }); },
    'f-add': (c, d) => { const f = ui.forms.get(c.id), id = crypto.randomUUID(); f.draft.entries[id] = { req: d.r, was: null }; draw(); body.querySelector(`[data-e="${id}"][data-f]`)?.focus(); },
    'f-offer': (c, d) => { const f = ui.forms.get(c.id), r = c.reqs.find(q => q.id === d.r), own = editable(r, liveDraft(c, f.draft)).filter(e => e.mine !== false && !staleDay(r, e)), id = own.length && (own.length === 1 || own.length >= LIMITS.days) ? own[0].id : crypto.randomUUID();
      touchRow(c, f.draft, r.id, id, { on: r.offer, offer: r.offer }); draw(); },
    'f-take': (c, d) => { const f = ui.forms.get(c.id), one = kindOf(c.reqs.find(q => q.id === d.r).kind).one; for (const [id, e] of Object.entries(f.draft.entries)) if (e.req === d.r && (one || id === d.e)) delete f.draft.entries[id]; draw(); body.querySelector(`[data-form="${CSS.escape(c.id)}"] [data-r="${CSS.escape(d.r)}"][data-f]`)?.focus(); },
    'f-del': (c, d) => { const f = ui.forms.get(c.id), old = c.reqs.flatMap(r => r.entries).some(x => x.id === d.e); if (old) touchRow(c, f.draft, d.r, d.e, { remove: true }); else delete f.draft.entries[d.e]; draw(); },
    people: (c) => peopleDialog(store, c, draw), his: (_c, d) => cardsDialog(store, personOf(d.p), draw), 'link-any': () => linkFlow(store, loadAll), 'links-retry': () => retryLinks(() => loadLinks()),
    ...Object.fromEntries(['copy', 'copy-link', 'link-new', 'link-stop'].map(k => [k, (_c, d) => linkActs(store, personOf(d.p), () => loadLinks())[k]()]))
  };
  body.onclick = async (ev) => {
    const go = ev.target.closest('[data-go]');
    if (go) { const box = document.getElementById('plc-' + go.dataset.go), el = (go.dataset.goReq && box?.querySelector(`.plc-req[data-req="${CSS.escape(go.dataset.goReq)}"]`)) || box; el?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); el?.focus({ preventScroll: true }); return; }
    const b = ev.target.closest('button[data-a]');
    if (!b || ui.busy || !body.contains(b)) return;
    const c = b.dataset.c ? cardOf(b.dataset.c) : null, fn = ACTS[b.dataset.a];
    if (!fn || (b.dataset.c && !c?.write)) return;
    ui.at = { data: { ...b.dataset }, card: b.closest('[data-card]')?.id || null };
    await during(() => fn(c, b.dataset), b);
  };
  const put = (t) => {   /* الحقل ← المسودة */
    const d = t.dataset, form = ui.forms.get(d.c); if (!form) return false;
    const draft = form.draft;
    if (d.d) {
      if (d.d === 'gate') { form.note = ''; draft.gate = t.checked ? { id: cardOf(d.c).now.gate.id, on: today, evidence: '' } : null; }
      else if (d.d === 'gate_on') draft.gate.on = t.value;
      else if (d.d === 'evidence') draft.gate.evidence = t.value;
      else draft[d.d] = t.value;
      return ['block', 'gate'].includes(d.d);
    }
    const c = cardOf(d.c);
    if (d.close) { const at = Object.entries(draft.entries).find(([, e]) => e.req === d.close && 'closed' in e)?.[0] || crypto.randomUUID(); draft.entries[at] = { req: d.close, closed: t.checked }; return false; }
    if (!d.f) return false;
    if (form.err?.field === 'req:' + d.r) { form.err = null; t.closest('fieldset')?.querySelector('[data-err]')?.remove(); }   /* يصححه الآن، فلا يبقى الخطأ فوقه */
    const r = c.reqs.find(q => q.id === d.r), v = t.type === 'checkbox' ? t.checked : t.value;
    /* لمس اليوم جواب عن المقترح الحالي، ولو بقي اليوم نفسه (وتعديل الوقت وحده ليس كذلك). ويوم القرار السابق ليس يوم هذا */
    touchRow(c, draft, r.id, d.e, { [d.f]: v, ...(d.f === 'on' && r.offer ? { offer: r.offer } : {}), ...(d.f === 'choice' ? { on: '' } : {}) });
    if (d.f === 'choice') return true;
    return false;
  };
  body.oninput = (ev) => { put(ev.target); };
  body.onchange = async (ev) => {
    const t = ev.target;
    if (t.dataset.seat) { ui.seat.set(t.dataset.seat, t.value); return; }
    if (t.dataset.council) { const c = cardOf(t.dataset.c); if (t.value && c?.write) { ui.at = { data: null, card: 'plc-' + c.id }; await during(() => chooseCouncil(store, c, c.reqs.find(r => r.id === t.dataset.council), t.value, draw)); } return; }
    if (put(t)) draw();
  };
  /* البطاقة كما هي الآن في المخزن: قد يصل جواب بعد رسم النموذج */
  const cardNowOf = (c) => { const x = cardItem(store.full, c.id); return x ? { ...c, ...cardView(store.full, x.row, { canWrite: true, owner, today }) } : c; };
  const formEl = (c) => live.body.querySelector(`[data-form="${CSS.escape(c.id)}"]`);
  body.onsubmit = async (ev) => {
    ev.preventDefault();
    const shown = cardOf(ev.target.dataset.form), form = ui.forms.get(shown?.id); if (!form || ui.busy) return;
    ui.at = { data: null, card: 'plc-' + shown.id };
    /* آخر ما وصل قبل الحفظ. وإن تعذّرت القراءة أو طالت حُفظ فوق ما نعرفه */
    if (form.last || Object.keys(form.draft.entries).length) await during(() => Promise.race([readCards(store).catch(e => console.warn('cards read:', e?.message || e)), new Promise(r => setTimeout(r, 4000))]), ev.submitter);
    const c = cardNowOf(shown), again = landed(c, form), same = !!form.last && form.tried === JSON.stringify(form.draft), base = typed(c, form), ready = settleDraft(c, base), { newer } = ready;
    const lost = ready.lost.map(e => { const q = form.known?.[e.req] || { kind: 'text', title: '' }; return { req: e.req, title: q.title, text: lostText(q, e), why: LOST_WHY.gone }; }).filter(x => x.text);
    const leave = (left) => { if (left.length) ui.forms.set(c.id, { draft: newDraft(planNext(c, today)), last: null, err: null, ids: {}, left }); else ui.forms.delete(c.id);
      if (lost.length) toastWarn(`لم يُحفظ ما كتبته في «${lost[0].title}»: لم يعد مطلوباً في ${c.name}. نصه أعلى النموذج`); };
    const err = draftError(ready.check, today, c.reqs), draft = wireDraft(c, ready.draft);
    if ((again || lost.length) && isEmptyCard(draft)) {   /* حُفظ وضاع رده، أو لم يُكتب إلا في مطلوب حُذف */
      if (again) toastSuccess(`حُفظ تحديث ${c.name}`); leave(lost);
      ui.at = { data: { a: 'form', c: c.id }, card: 'plc-' + c.id }; draw(); return;
    }
    setForm(c.id, { err });
    if (err) { draw(); formEl(c)?.querySelector('.plc-err')?.scrollIntoView({ block: 'center' }); return; }
    /* وصل جواب يمس ما كتبه المكتب: يقف الحفظ مرة واحدة لكل جواب */
    const hard = newer.filter(x => x.hard), told = JSON.stringify(hard.map(x => [x.id, x.gone, answerText(x.req, x.now)]));
    if (hard.length && form.told !== told) { form.told = told; toastWarn(`لم يُحفظ بعد: وصل جواب أحدث في ${c.name}. راجعه ثم احفظ`); draw(); const at = formEl(c)?.querySelector(`[data-newer="${CSS.escape(hard[0].id)}"]`); at?.scrollIntoView({ block: 'center' }); at?.querySelector('button')?.focus({ preventScroll: true }); return; }
    /* لم يُكتب شيء، و«القادم» الظاهر من الخطة وحده: لا يُسجَّل «لا جديد» إلا بقصد */
    const send = () => during(async () => {
      form.sending = true; const f = formEl(c), resend = same && !newer.length && !ready.lost.length;
      if (!resend) {   /* المسودة بعد الإرسال هي ما أُرسل: بلا ما وصل من قبل، والسطر المحذوف بمعرّفه الجديد */
        if (again) { form.draft = base; form.last = null; }
        for (const [id, at] of Object.entries(ready.moved)) { const { was, ...e } = form.draft.entries[id]; delete form.draft.entries[id]; form.draft.entries[at] = { ...was, ...e, was: null }; }
      }
      form.tried = JSON.stringify(form.draft);
      if (f) { f.inert = true; f.setAttribute('aria-busy', 'true'); f.querySelector('[type=submit]').textContent = 'جارٍ الحفظ…'; }
      ui.at = { data: { a: 'form', c: c.id }, card: 'plc-' + c.id };
      let r = null;
      try { r = await officeSend(store, c, resend ? null : draft, form.last, null); form.last = r.last; } finally { form.sending = false; }
      if (r.ok) {   /* ما تركه الخادم يبقى أمام المكتب باسمه وسببه */
        const left = lost.concat((r.skipped || []).map(x => { const e = ready.check.entries[x.entry], q = c.reqs.find(y => y.id === x.req); return { req: x.req || 'gate', why: LOST_WHY[x.why] || LOST_WHY[''], text: e && q ? answerText(q, e) : '' }; }));
        leave(left);
      }
      draw();
    });
    if (isEmptyCard(draft)) confirmDialog({ title: 'لم تكتب شيئاً', message: `نسجّل «لا جديد» في ${c.name}؟${draft.plan ? ' وما في «القادم» يبقى في الخطة كما هو.' : ''}`, confirmLabel: 'سجّل «لا جديد»', cancelLabel: 'ارجع', onConfirm: send });
    else await send();
  };
}
