/**
 * components/card-head-dialog.js (v6_119 القيم، v6_120 الإضافة والإزالة و«غيّر الموعد» وطلب التعديل)
 * «رأس البطاقة»: الشريك ويوم الإعادة، واليوم المقترح لكل موعد، ومقاعد كل قائمة، وما يُضاف أو يُزال.
 * «حفظ» يرسل ما تغيّر وحده، ومعه ما كان محفوظاً حين بدأ الكتابة. والإضافة والإزالة و«غيّر الموعد» تُحفظ في الحال ولكل منها «تراجع».
 * ما كُتب يبقى حتى يُحفظ أو يُترك بقصد: بعد الرفض، وبعد تغيير زميل («صار الآن: …»)، وبعد كل فعل آخر في النافذة.
 */
import { addReqs, editHead, isCardOwner, removeReq, removedReqs, reopenDay, replyTo, restoreReq } from '../cards-actions.js';
import { cardItem, cardView, councilChoices, daysPanel, headOn, offerNote, reopenEffect, reqCount, reqCouncil } from '../cards-model.js';
import { LIMITS, count, dayText, headOf, kindOf, textError } from '../card-rules.js';
import { canWriteCouncil } from '../council-gate.js';
import { fixCouncilName, nameText as nm } from '../terms.js';
import { norm } from '../plan-pick.js';
import { riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { shell } from './work-merge-dialog.js';

const S = (v) => (v == null ? '' : String(v));
const LAST = '2035-12-31', NEW = '__new', SAID = 'عدّلناه';
const ADDS = [['dates', 'موعد مقترح'], ['members', 'قائمة أعضاء مجلس'], ['place', 'الوقت والمكان'], ['docs', 'الوثائق']];
const WROTE = { members: ['اسم واحد', 'اسمان', 'أسماء', 'اسماً'], list: ['اسم واحد', 'اسمان', 'أسماء', 'اسماً'], dates: ['يوم واحد', 'يومان', 'أيام', 'يوماً'] };
const wrote = (kind, n) => count(n, ...(WROTE[kind] || ['جواب واحد', 'جوابان', 'أجوبة', 'جواباً']));
const seatsText = (n) => `للمجلس ${count(n, 'مقعد واحد', 'مقعدان', 'مقاعد', 'مقعداً')}. غيّر عددها من صفحة المجلس`;
const full = (d) => dayText(d, { weekday: true });

/* ask: الطلب الذي فُتحت منه. after: إعادة رسم الصفحة */
export function openCardHead(store, id, { ask: from = null, after = () => {} } = {}) {
  const today = riyadhToday(), owner = isCardOwner(store), writes = (c) => owner || canWriteCouncil(store, c);
  const read = () => { const x = cardItem(store.full, id); return x ? cardView(store.full, x.row, { canWrite: true, owner, today }) : null; };
  let card = read(); if (!card) return;
  const more = headOn(store.full);
  /* typed: الحقل ← ما كُتب · seen: ما كان محفوظاً عند أول كتابة · now: ما صار إليه بعدها */
  const st = { typed: {}, seen: {}, now: {}, err: {}, open: null, add: null, tell: !!from, busy: '', fail: '', leave: false, gone: null, goneErr: false, goneOpen: false, answer: false, answerText: SAID };
  const { m, close, ask } = shell('wm-modal ch-modal', 'ch-h', { busy: () => {
    if (st.busy) return true;
    if (st.leave) { st.leave = false; render(); return true; }
    if (dirty().length || st.add?.touched) { st.leave = true; render('[data-ch-stay]'); return true; }
    return false;
  } });

  /* ═══ الحقول: المفتاح ← الخام في القاعدة ونصه في الحقل ═══ */
  const reqOf = (key) => card.reqs.find(r => r.id === key.slice(2));
  const raw = (key) => (key === 'partner' ? card.item.card_partner ?? null : key === 'return_on' ? card.item.card_return_on ?? null : key[0] === 'o' ? reqOf(key)?.row.offer_on ?? null : reqOf(key)?.row.needed ?? null);
  const shown = (key) => (key[0] === 's' && key[1] === ':' ? S(reqOf(key)?.needed) : S(raw(key)));
  const val = (key) => (key in st.typed ? st.typed[key] : shown(key));
  const say = (key) => { const v = shown(key); return !v ? 'فارغ' : /^\d{4}-/.test(v) ? full(v) : v; };
  const dirty = () => Object.keys(st.typed);
  /* بعد كل قراءة: ما غيّره غيره يُقال، وما أُزيل يسقط مع حقله، وما صار كالمحفوظ ليس تعديلاً */
  function sync() {
    card = read() || card;
    for (const key of dirty()) {
      if (key[1] === ':' && !reqOf(key)) { for (const o of [st.typed, st.seen, st.now, st.err]) delete o[key]; continue; }
      if (key[0] === 'o' && key[1] === ':' && daysPanel(card, reqOf(key), today).chosen) { for (const o of [st.typed, st.seen, st.now, st.err]) delete o[key]; continue; }
      if (S(raw(key)) !== S(st.seen[key])) { st.now[key] = say(key); st.seen[key] = raw(key); }
      if (S(st.typed[key]).trim() === shown(key)) { for (const o of [st.typed, st.seen, st.now, st.err]) delete o[key]; }
    }
  }
  const input = (key, label, type, { hint = '', max = '', min = '', notes = [] } = {}) => {
    const fid = 'ch-' + key.replace(':', '-'), err = st.err[key], now = st.now[key];
    return `<div class="ch-f${err ? ' is-miss' : ''}"><label for="${attr(fid)}">${esc(label)}</label>
      <input id="${attr(fid)}" data-ch="${attr(key)}" type="${type}"${type === 'number' ? ' inputmode="numeric" min="1" max="30"' : ''}${max && type === 'text' ? ` maxlength="${max}"` : ''}${min ? ` min="${min}"` : ''} value="${attr(val(key))}"${err ? ' aria-invalid="true"' : ''} aria-describedby="${attr(fid)}-n">
      <div id="${attr(fid)}-n">${err ? `<p class="wm-err" role="alert">${esc(err)}</p>` : ''}${now ? `<p class="ch-now" role="status">صار الآن: <b>${esc(now)}</b></p>` : ''}${[hint, ...notes].filter(Boolean).map(t => `<p class="ch-n">${t}</p>`).join('')}</div></div>`;
  };

  /* ═══ كتلة لكل مطلوب ═══ */
  const openIs = (what, r) => st.open?.what === what && st.open.req === r.id;
  const act = (what, label, r, cls = 'btn sm') => `<button type="button" class="${cls}" data-ch-act="${what}" data-r="${attr(r.id)}">${esc(label)}</button>`;
  function body(r) {
    if (r.kind === 'dates') {
      const p = daysPanel(card, r, today);
      if (p.chosen) return `<p class="ch-day">الموعد المؤكد: <b>${esc(full(p.chosen.on))}</b></p>${!more ? '' : openIs('move', r) ? moveHtml(r, p.chosen) : act('move', 'غيّر الموعد…', r)}`;
      const offer = S(r.row.offer_on), yes = r.entries.some(e => e.state === 'proposed' && offer && offerNote(e, offer)?.key === 'yes');
      return input('o:' + r.id, 'اليوم المقترح', 'date', { min: today, notes: [yes ? 'وافق عليه صاحب البطاقة. إن غيّرته أو أفرغته يُسأل من جديد' : '', p.offerPast ? 'مضى هذا اليوم' : ''] });
    }
    if (r.kind === 'members') {
      if (r.hidden) return '<p class="ch-n">المجلس خارج صلاحيتك، فلا تغيّر عدد مقاعده.</p>';
      const { council } = reqCouncil(store.full, r.row, owner), all = council ? allSeats(council.id) : 0;
      return input('s:' + r.id, 'عدد المقاعد', 'number', { notes: [council ? `${esc(fixCouncilName(council.name_ar))} · <a href="#council?id=${attr(encodeURIComponent(council.id))}&sec=seats">${esc(seatsText(all).split('. ')[0])}</a>` : 'لم يُحدَّد المجلس بعد. تختاره من البطاقة.'] });
    }
    return `<p class="ch-n">${esc(kindOf(r.kind).label)}</p>`;
  }
  const allSeats = (cid) => reqCount(store.full, { id: '', council_id: cid, needed: null }, { owner }).needed;
  const live = (r) => r.entries.length;
  const removeHtml = (r) => { const chosen = r.kind === 'dates' && r.entries.some(e => e.state === 'confirmed'), n = live(r);
    return `<div class="ch-ask" role="group" aria-label="${attr(`إزالة ${r.title}`)}"><p>${chosen ? 'اختير يوم لهذا الموعد. غيّر الموعد أولاً، ثم أزله.' : n ? `يُزال «${esc(r.title)}» من البطاقة. ما كُتب فيه (${esc(wrote(r.kind, n))}) يبقى محفوظاً، وتستطيع إعادته.` : `يُزال «${esc(r.title)}» من البطاقة، وتستطيع إعادته.`}</p>
      <div class="ch-acts">${chosen ? '' : `<button type="button" class="btn danger" data-lock data-ch-do="remove" data-r="${attr(r.id)}">${st.busy === 'remove' ? 'جارٍ الحفظ…' : 'أزله'}</button>`}<button type="button" class="btn" data-ch-do="shut">${chosen ? 'حسناً' : 'رجوع'}</button></div></div>`; };
  function moveHtml(r, e) {
    const to = reopenEffect(card, r), effect = to === 'back' ? 'ويعود موعد الخطة إلى ما كان قبله.' : to && typeof to === 'object' ? `ويصير موعد الخطة ${dayText(to.on)}${to.name ? ` (موعد ${to.name.replace(/^موعد\s+/, '')})` : ''}.` : 'ولا يتغيّر موعد الخطة.';
    return `<div class="ch-ask" role="group" aria-label="${attr(`تغيير ${r.title}`)}"><div class="ch-f${st.open.err ? ' is-miss' : ''}"><label for="ch-move">اليوم الجديد المقترح (اختياري)</label><input id="ch-move" type="date" min="${today}" value="${attr(st.open.day || '')}" data-ch-move aria-describedby="ch-move-n"><div id="ch-move-n">${st.open.err ? `<p class="wm-err" role="alert">${esc(st.open.err)}</p>` : ''}</div></div>
      <p data-ch-effect>يعود الاختيار إلى صاحب البطاقة، ${esc(effect)}</p>
      <div class="ch-acts"><button type="button" class="btn primary" data-ch-do="move" data-r="${attr(r.id)}" data-e="${attr(e.id)}">${st.busy === 'move' ? 'جارٍ الحفظ…' : 'غيّر الموعد'}</button><button type="button" class="btn" data-ch-do="shut">رجوع</button></div></div>`;
  }
  const block = (r) => `<section class="ch-b" data-ch-req="${attr(r.id)}" aria-label="${attr(r.title)}"><header><h4>${esc(r.title)}</h4>${more && !openIs('remove', r) ? act('remove', 'أزله…', r, 'btn sm ghost ch-rm') : ''}</header>${body(r)}${openIs('remove', r) ? removeHtml(r) : ''}</section>`;

  /* ═══ أضف ═══ */
  const bare = (t) => S(t).replace(/^(أعضاء|أسماء|قائمة)\s+/, '').trim();
  const nextGate = () => card.gates.find(g => g.status !== 'completed' && !g.reported_on)?.id || card.gates.find(g => g.status !== 'completed')?.id || '';
  const choices = () => { const used = new Set(card.reqs.filter(r => r.kind === 'members').map(r => S(r.row.council_id))); return councilChoices(store.full, card.item, writes).filter(c => !used.has(c.id)); };
  function startAdd(kind) {
    const dates = card.reqs.filter(r => r.kind === 'dates'), lonely = card.reqs.filter(r => r.kind === 'members').find(r => !dates.some(d => norm(d.title).includes(norm(bare(r.title))))), none = kind === 'members' && !choices().length;
    st.add = { kind, ids: [crypto.randomUUID(), crypto.randomUUID()], err: {}, gate: (kind === 'dates' && lonely?.gate) || nextGate(), day: '', title: kind === 'dates' ? (lonely ? `موعد ${bare(lonely.title)}`.slice(0, LIMITS.name) : '') : kind === 'place' ? 'الوقت والمكان' : kind === 'docs' ? 'الوثائق' : '', council: none ? NEW : '', name: '', seats: '6', date: true, touched: false };
  }
  const field = (k, label, html) => `<div class="ch-f${st.add.err[k] ? ' is-miss' : ''}"><label for="ch-a-${k}">${esc(label)}</label>${html}${st.add.err[k] ? `<p class="wm-err" role="alert" id="ch-a-${k}-n">${esc(st.add.err[k])}</p>` : ''}</div>`;
  const box = (k, type, x = '') => `<input id="ch-a-${k}" data-ch-a="${k}" type="${type}" value="${attr(st.add[k])}" ${x}${st.add.err[k] ? ` aria-invalid="true" aria-describedby="ch-a-${k}-n"` : ''}>`;
  function addHtml() {
    const a = st.add;
    if (!a) return `<div class="ch-kinds">${ADDS.map(([k, t]) => `<button type="button" class="btn" data-ch-add="${k}">＋ ${t}</button>`).join('')}</div>`;
    const gate = field('gate', 'المرحلة', `<select id="ch-a-gate" data-ch-a="gate">${card.gates.map(g => `<option value="${attr(g.id)}"${a.gate === g.id ? ' selected' : ''}>${esc(g.name)}${g.status === 'completed' ? ' (تمت)' : ''}</option>`).join('')}<option value=""${!a.gate ? ' selected' : ''}>بلا مرحلة</option></select>`);
    const day = (label) => field('day', label, box('day', 'date', `min="${today}"`)), list = choices();
    const fields = a.kind === 'dates' ? field('title', 'موعد ماذا؟', box('title', 'text', `maxlength="${LIMITS.name}" placeholder="مثل: موعد المجلس التأسيسي"`)) + day('اليوم المقترح (اختياري)') + gate
      : a.kind === 'members' ? (list.length ? field('council', 'المجلس', `<select id="ch-a-council" data-ch-a="council"><option value="">اختر المجلس</option>${list.map(c => `<option value="${attr(c.id)}"${a.council === c.id ? ' selected' : ''}>${esc(c.name)}${c.direct ? ' · مجلس البراند' : ''}</option>`).join('')}<option value="${NEW}"${a.council === NEW ? ' selected' : ''}>لم يُنشأ المجلس بعد</option></select>`) : '')
        + (a.council === NEW ? field('name', 'اسم المجلس', box('name', 'text', 'maxlength="70" placeholder="مثل: المجلس التأسيسي"')) + `<p class="ch-n">${owner ? 'تُضاف القائمة الآن، ثم تنشئ المجلس أو تختاره من البطاقة.' : 'ينشئ المجلس مالك المنصة، ثم تختاره من البطاقة.'}</p>` : '')
        + field('seats', 'عدد المقاعد', box('seats', 'number', 'inputmode="numeric" min="1" max="30"')) + gate
        + `<label class="wm-r ch-tick"><input type="checkbox" data-ch-a="date"${a.date ? ' checked' : ''}><span><b>أضف موعد انعقاده أيضاً</b></span></label>${a.date ? day('اليوم المقترح (اختياري)') : ''}`
        : field('title', 'العنوان', box('title', 'text', `maxlength="${LIMITS.name}"`)) + gate;
    return `<form class="ch-ask" data-ch-form aria-label="${attr(ADDS.find(x => x[0] === a.kind)[1])}" novalidate><h4 tabindex="-1" id="ch-add-h">${ADDS.find(x => x[0] === a.kind)[1]}</h4>${fields}
      <div class="ch-acts"><button type="submit" class="btn primary">${st.busy === 'add' ? 'جارٍ الحفظ…' : 'أضف'}</button><button type="button" class="btn" data-ch-do="add-off">إلغاء</button></div></form>`;
  }
  /* الأسطر المرسلة، أو null ومعه الأخطاء تحت حقولها */
  function addRows() {
    const a = st.add, err = a.err = {}, title = a.title.trim(), dayBad = a.day && a.day < today ? 'اليوم المقترح مضى. اختر يوماً قادماً' : a.day > LAST ? 'راجع سنة اليوم المقترح' : '';
    const dup = (t) => (card.reqs.some(r => norm(r.title) === norm(t)) ? `في البطاقة «${t}» من قبل` : ''), base = { gate: a.gate || null, council: null, needed: null, offer: null };
    if (a.kind !== 'members') {
      err.title = title.length < 2 ? (a.kind === 'dates' ? 'اكتب موعد ماذا' : 'اكتب العنوان') : textError(title, 'العنوان', LIMITS.name) || dup(title);
      if (a.kind === 'dates') err.day = dayBad;
      return Object.values(err).some(Boolean) ? null : [{ ...base, id: a.ids[0], kind: a.kind, title, offer: a.kind === 'dates' ? a.day || null : null }];
    }
    const made = a.council === NEW, name = made ? a.name.trim() : choices().find(c => c.id === a.council)?.name || '', all = made ? 6 : a.council ? allSeats(a.council) : 30, n = Number(a.seats);
    if (!a.council) err.council = 'اختر المجلس';
    else if (made) err.name = name.length < 2 ? 'اكتب اسم المجلس' : textError(name, 'اسم المجلس', 70);
    err.seats = !Number.isInteger(n) || n < 1 || n > 30 ? 'عدد المقاعد بين 1 و30' : !made && n > all ? seatsText(all) : '';
    if (a.date) err.day = dayBad;
    const long = (t) => t.slice(0, LIMITS.name).trim(), who = long(`أعضاء ${name}`), when = long(`موعد ${name}`);
    if (name) err[made ? 'name' : 'council'] ||= dup(who) || (a.date ? dup(when) : '');
    if (Object.values(err).some(Boolean)) return null;
    return [{ ...base, id: a.ids[0], kind: 'members', title: who, council: made ? null : a.council, needed: n === all ? null : n }, ...(a.date ? [{ ...base, id: a.ids[1], kind: 'dates', title: when, offer: a.day || null }] : [])];
  }

  /* ═══ أُزيل من البطاقة ═══ */
  async function readGone() {
    if (!more) return;
    try { const r = await removedReqs(store, card); if (r?.error) throw new Error(r.error); st.gone = r || []; st.goneErr = false; } catch { st.goneErr = true; }
    if (m.isConnected) render();
  }
  const goneHtml = () => (st.goneErr ? '<p class="ch-n" role="status">تعذّرت قراءة ما أُزيل من البطاقة. <button type="button" class="btn sm" data-ch-do="gone-retry">أعد المحاولة</button></p>'
    : !st.gone?.length ? '' : `<details class="ch-gone"${st.goneOpen ? ' open' : ''}><summary>أُزيل من البطاقة · <span class="tnum">${st.gone.length}</span></summary><ul>${st.gone.map(x => `<li><span><b>${esc(x.title)}</b>${Number(x.n) ? `<small>فيه ${esc(wrote(x.kind, Number(x.n)))}</small>` : ''}</span><button type="button" class="btn sm" data-ch-do="restore" data-g="${attr(x.id)}" aria-label="${attr(`أعد ${x.title}`)}">${st.busy === 'restore:' + x.id ? 'لحظة…' : 'أعده'}</button></li>`).join('')}</ul></details>`);

  /* ═══ الطلب ═══ */
  const wait = () => (card.asks || []).filter(a => !a.reply), target = () => wait().find(a => from && S(a.id) === S(from.id)) || wait()[0] || null;
  const askHtml = () => { const a = target(); if (!a) return ''; const n = wait().length;
    return `<div class="ch-req" data-ch-ask><p><b>طلب تعديل${a.by ? ` من ${esc(nm(a.by.name_ar ?? a.by))}` : ''}:</b> ${esc(a.text)}</p>${n > 1 ? `<p class="ch-n">وفي البطاقة ${count(n - 1, 'طلب آخر', 'طلبان آخران', 'طلبات أخرى', 'طلباً آخر')} بانتظار الرد.</p>` : ''}
      ${st.answer ? `<div class="ch-f"><label for="ch-answer">الرد</label><input id="ch-answer" type="text" maxlength="${LIMITS.text}" data-ch-answer value="${attr(st.answerText)}"></div><div class="ch-acts"><button type="button" class="btn primary" data-ch-do="answer">${st.busy === 'answer' ? 'جارٍ الإرسال…' : 'أرسل الرد'}</button><button type="button" class="btn" data-ch-do="answer-off">لاحقاً</button></div>` : ''}</div>`; };

  function render(to = '') {
    const a = document.activeElement, was = m.contains(a) ? a.id || '' : '', top = m.querySelector('.modal-body')?.scrollTop || 0, busy = !!st.busy;
    st.goneOpen = m.querySelector('.ch-gone')?.open ?? st.goneOpen;
    const other = !S(val('partner')).trim() && card.reqs.filter(r => r.kind === 'members').length > 1 ? headOf({ ...card, head: { ...card.head, partner: null } }, today).partner : '';
    m.toggleAttribute('data-busy', busy); if (busy) m.setAttribute('aria-busy', 'true'); else m.removeAttribute('aria-busy');
    m.innerHTML = `<div class="modal-head"><div><h3 id="ch-h" tabindex="-1">رأس البطاقة</h3><small class="wm-step">${esc(card.name)}</small></div><button class="btn sm ghost" type="button" data-ch-x aria-label="إغلاق"${busy ? ' disabled' : ''}>✕</button></div>
      <div class="modal-body"${busy ? ' inert' : ''}>${askHtml()}
        ${input('partner', 'الشريك أو الجهة', 'text', { max: 80, hint: other ? `يظهر الآن: ${esc(other)}` : 'اتركه فارغاً إن لم يُعرف بعد' })}
        ${input('return_on', 'تُعاد في', 'date', { min: today })}
        ${card.reqs.length ? `<h4 class="ch-h">ما في البطاقة</h4>${card.reqs.map(block).join('')}` : '<p class="ch-n">لا شيء مطلوب في البطاقة بعد.</p>'}
        ${more ? `<section class="ch-add" aria-labelledby="ch-add-t"><h4 class="ch-h" id="ch-add-t">أضف إلى البطاقة</h4>${addHtml()}</section>${goneHtml()}` : owner ? '<p class="ch-n" data-ch-later>الإضافة والإزالة بعد تشغيل ملف v6_120.</p>' : ''}</div>
      ${st.leave ? `<div class="wm-state ch-leave" role="alert"><span>${st.add?.touched && !dirty().length ? 'ما كتبته في الإضافة لم يُحفظ.' : 'لديك تعديل لم يُحفظ.'}</span><span class="ch-acts"><button type="button" class="btn sm" data-ch-stay>تابع التعديل</button><button type="button" class="btn sm ghost" data-ch-leave>اتركه</button></span></div>` : st.fail ? `<div class="wm-state is-err" role="alert">${esc(st.fail)}</div>` : ''}
      <div class="modal-foot wm-foot">${target() && !st.answer ? `<label class="ch-tell"><input type="checkbox" data-ch-tell${st.tell ? ' checked' : ''}${busy ? ' disabled' : ''}> أبلغ صاحب الطلب: ${SAID}</label>` : ''}
        <button class="btn primary" type="button" data-ch-save${busy ? ' disabled' : ''}>${st.busy === 'save' ? 'جارٍ الحفظ…' : 'حفظ'}</button><button class="btn" type="button" data-ch-x${busy ? ' disabled' : ''}>إلغاء</button></div>`;
    m.querySelector('.modal-body').scrollTop = top;
    const el = (to && m.querySelector(to)) || (was && m.querySelector('#' + CSS.escape(was))) || (m.contains(document.activeElement) ? null : m.querySelector('#ch-h'));
    if (el) { el.focus({ preventScroll: true }); if (to) el.scrollIntoView({ block: 'nearest' }); }
  }
  /* الأفعال التي تُحفظ في الحال: ما كُتب في الحقول الأخرى يبقى. then(تم؟) يضبط الحال قبل الرسم ويعيد موضع التركيز */
  const offline = () => (store.online === false ? 'تعديل البطاقة يحتاج اتصالاً' : '');
  async function run(name, fn, then) {
    if (st.busy) return; if (offline()) { st.fail = offline(); return render(); }
    st.fail = ''; st.busy = name; render();
    let ok = null; try { ok = await fn(); } catch (e) { st.fail = S(e?.message || e); } finally { st.busy = ''; }
    const good = !!ok && !ok.error; sync(); const to = then?.(good) || '';
    if (good && target()) st.answer = true;
    if (!m.isConnected) return; render(good && st.answer ? '#ch-answer' : to); readGone();
  }
  /* «تراجع» من الرسالة والنافذة مفتوحة: تُقرأ من جديد */
  const redraw = () => { after(); if (m.isConnected && !st.busy) { sync(); render(); readGone(); } };

  async function save() {
    sync(); st.err = {}; st.fail = '';
    for (const key of dirty()) {
      const v = S(st.typed[key]).trim();
      if (key === 'partner') st.err[key] = v && textError(v, 'الشريك أو الجهة', 80);
      else if (key === 'return_on' || key[0] === 'o') st.err[key] = !v ? '' : v < today ? (key === 'return_on' ? 'يوم الإعادة مضى. اختر يوماً قادماً' : 'اليوم المقترح مضى. اختر يوماً قادماً') : v > LAST ? 'راجع سنة هذا اليوم' : '';
      else { const n = Number(v), c = reqCouncil(store.full, reqOf(key).row, owner).council, all = c ? allSeats(c.id) : 30; st.err[key] = !v || !Number.isInteger(n) || n < 1 || n > 30 ? 'عدد المقاعد بين 1 و30' : n > all ? seatsText(all) : ''; }
      if (!st.err[key]) delete st.err[key];
    }
    if (Object.keys(st.err).length) return render('[aria-invalid]');
    if (offline()) { st.fail = offline(); return render(); }
    const tell = st.tell && target(), patch = {}, seen = {};
    if (!dirty().length && !tell) { close(); return; }
    for (const key of dirty()) {
      const v = S(st.typed[key]).trim() || null;
      if (key[1] !== ':') { patch[key] = v; seen[key] = st.seen[key]; continue; }
      const g = key[0] === 'o' ? 'offers' : 'seats'; (patch[g] ||= {})[reqOf(key).id] = g === 'seats' ? Number(v) : v; (seen[g] ||= {})[reqOf(key).id] = st.seen[key];
    }
    st.busy = 'save'; st.now = {}; render();
    let ok = true;
    try { if (Object.keys(patch).length) ok = await editHead(store, card, patch, seen, redraw); } catch { ok = null; }
    if (ok && tell) { try { await replyTo(store, card, tell, SAID, after); } catch { /* الحفظ باقٍ، و«رد» باقٍ في البطاقة */ } }
    st.busy = '';
    if (ok) { st.typed = {}; close(); after(); return; }
    sync(); if (!m.isConnected) return;
    st.fail = Object.keys(st.now).length ? 'لم يُحفظ: غيّره زميل قبلك. راجع ما صار إليه ثم احفظ.' : 'لم يُحفظ. ما كتبته باقٍ هنا.'; render(Object.keys(st.now).length ? `[data-ch="${CSS.escape(Object.keys(st.now)[0])}"]` : '');
  }

  const DO = {
    shut: () => { const r = st.open; st.open = null; render(r ? `[data-ch-act="${r.what}"][data-r="${CSS.escape(r.req)}"]` : ''); },
    remove: (d) => { const r = card.reqs.find(x => x.id === d.r); return run('remove', () => removeReq(store, card, r, redraw), (ok) => { if (ok) { st.open = null; return '#ch-h'; } return ''; }); },
    move: (d) => { const day = S(st.open.day); st.open.err = day && day < today ? 'اليوم المقترح مضى. اختر يوماً قادماً' : day > LAST ? 'راجع سنة هذا اليوم' : ''; if (st.open.err) return render('#ch-move');
      const r = card.reqs.find(x => x.id === d.r), e = r.entries.find(x => x.id === d.e); return run('move', () => reopenDay(store, card, r, e, day || null, redraw), (ok) => { if (ok) { st.open = null; return `#${CSS.escape('ch-o-' + r.id)}`; } return ''; }); },
    restore: (d) => { const x = st.gone.find(g => S(g.id) === d.g); st.goneOpen = true; return run('restore:' + x.id, () => restoreReq(store, card, x, redraw)); },
    'add-off': () => { const k = st.add.kind; st.add = null; render(`[data-ch-add="${k}"]`); },
    'gone-retry': () => readGone(),
    'answer-off': () => { st.answer = false; render(); },
    answer: () => { const t = st.answerText.trim(), a = target(); if (textError(t, 'الرد', LIMITS.text) || t.length < 2 || !a) return; return run('answer', () => replyTo(store, card, a, t, redraw), (ok) => { st.answer = !ok; return ''; }); }
  };
  m.addEventListener('click', (ev) => {
    const b = ev.target.closest('button, a'); if (!b || st.busy) return; const d = b.dataset;
    if (b.matches('a[href]')) { if (dirty().length || st.add?.touched) { ev.preventDefault(); ask(); } else close(); return; }
    if ('chX' in d) return ask();
    if ('chStay' in d) { st.leave = false; return render(); }
    if ('chLeave' in d) return close();
    if (m.dataset.modeLock) return;
    if ('chSave' in d) return save();
    if (d.chAdd) { startAdd(d.chAdd); return render('#ch-add-h'); }
    if (d.chAct) { st.open = { what: d.chAct, req: d.r }; return render(d.chAct === 'move' ? '#ch-move' : '[data-ch-do="remove"], [data-ch-do="shut"]'); }
    if (d.chDo) return DO[d.chDo]?.(d);
  });
  m.addEventListener('submit', (ev) => { ev.preventDefault(); if (st.busy || m.dataset.modeLock) return; const rows = addRows(); if (!rows) return render('.ch-ask [aria-invalid], .ch-ask .is-miss select');
    run('add', () => addReqs(store, card, rows, redraw), (ok) => { if (ok) { st.add = null; return `[data-ch-req="${CSS.escape(rows[0].id)}"] input`; } return ''; }); });
  m.addEventListener('input', (ev) => {
    const t = ev.target, d = t.dataset;
    if (d.ch) { if (!(d.ch in st.seen)) st.seen[d.ch] = raw(d.ch); st.typed[d.ch] = t.value; if (S(t.value).trim() === shown(d.ch)) { delete st.typed[d.ch]; delete st.seen[d.ch]; } }
    else if ('chMove' in d) st.open.day = t.value; else if ('chAnswer' in d) st.answerText = t.value;
    else if (d.chA && t.type !== 'checkbox' && t.tagName !== 'SELECT') { st.add[d.chA] = t.value; st.add.touched = true; if (d.chA === 'seats') st.add.own = true; }
  });
  m.addEventListener('change', (ev) => {
    const t = ev.target, d = t.dataset;
    if ('chTell' in d) { st.tell = t.checked; return; }
    if (!d.chA || (t.type !== 'checkbox' && t.tagName !== 'SELECT')) return;
    st.add[d.chA] = t.type === 'checkbox' ? t.checked : t.value; st.add.touched = true; st.add.err = {};
    if (d.chA === 'council' && !st.add.own) st.add.seats = S(t.value && t.value !== NEW ? allSeats(t.value) : 6);
    render(t.id ? '#' + t.id : '[data-ch-a="date"]');
  });
  render('#ch-h'); readGone();
}
