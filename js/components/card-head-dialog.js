/**
 * components/card-head-dialog.js (v6_119 القيم، v6_120 الإضافة والإزالة و«غيّر الموعد» وطلب التعديل)
 * «رأس البطاقة»: الشريك ويوم الإعادة، واليوم المقترح لكل موعد، ومقاعد كل قائمة، وما يُضاف أو يُزال.
 * «حفظ» يرسل ما تغيّر وحده، ومعه ما كان محفوظاً حين بدأ الكتابة. والإضافة والإزالة و«غيّر الموعد» تُحفظ في الحال ولكل منها «تراجع».
 * ما كُتب يبقى حتى يُحفظ أو يُترك بقصد: بعد الرفض، وبعد تغيير زميل («صار الآن: …»)، وبعد كل فعل آخر في النافذة.
 * مصدر واحد لما لم يُحفظ: pending(). الحفظ والإغلاق والروابط وتبديل الوضع ووصول جديد من زميل تسأله كلها، وما لم يعد له مكان يُقال بنصه (drop).
 * ولا يُقال لصاحب البطاقة «عدّلناه» إلا عن الطلب الذي اختير له، وبعد تغيير تم فعلاً (changed).
 */
import { addReqs, editHead, isCardOwner, lastUndos, removeReq, removedReqs, reopenDay, replyTo, restoreReq } from '../cards-actions.js';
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
  /* typed: الحقل ← ما كُتب · seen: ما كان محفوظاً عند أول كتابة · now: ما صار إليه بعدها · told: ما عُرض عليه منه · title: اسم خانته · disp: ما هو معروض في الحقل الآن
     lost: ما لم يعد له مكان، بنصه · moves: المطلوب ← اليوم الجديد تحت «غيّر الموعد» · tell: الطلب الذي يُبلَّغ · answer: { id, text, err } · acts: ما فُعل في الحال */
  const st = { typed: {}, seen: {}, now: {}, told: {}, title: {}, err: {}, lost: [], moves: {}, open: null, add: null, tell: from ? S(from.id) : '', busy: '', fail: '', holds: null, kept: '', leave: null, gone: null, goneErr: false, goneOpen: false, answer: null, acts: [], sig: '', disp: {}, names: {} };
  const { m, close, ask } = shell('wm-modal ch-modal', 'ch-h', { dirty: () => pending().length > 0, busy: () => {
    if (st.busy) return true;
    if (st.leave) { st.leave = null; render(); return true; }
    sync(); if (untold()) { render(); return true; }
    if (pending().length) { st.leave = {}; render('[data-ch-stay]'); return true; }
    return false;
  } });
  /* كل ما كُتب ولم يُحفظ: الحقول، ونموذج «أضف»، واليوم الجديد، والرد */
  const pending = () => [...(dirty().length ? ['fields'] : []), ...(st.add?.touched ? ['add'] : []), ...(Object.values(st.moves).some(x => x.day) ? ['move'] : []), ...(st.answer && st.answer.text !== SAID ? ['answer'] : [])];
  const untold = () => st.lost.some(x => !x.told) || Object.keys(st.now).some(k => st.told[k] !== st.now[k]);
  const changed = () => st.acts.some(still => still());
  const drop = (text) => { st.lost.push({ text, told: false }); };

  /* ═══ الحقول: المفتاح ← الخام في القاعدة ونصه في الحقل ═══ */
  const reqOf = (key) => card.reqs.find(r => r.id === key.slice(2));
  const raw = (key) => (key === 'partner' ? card.item.card_partner ?? null : key === 'return_on' ? card.item.card_return_on ?? null : key[0] === 'o' ? reqOf(key)?.row.offer_on ?? null : reqOf(key)?.row.needed ?? null);
  const shown = (key) => (key[0] === 's' && key[1] === ':' ? S(reqOf(key)?.needed) : S(raw(key)));
  const val = (key) => (key in st.typed ? st.typed[key] : shown(key));
  const say = (key) => { const v = shown(key); return !v ? 'فارغ' : /^\d{4}-/.test(v) ? full(v) : v; };
  const dirty = () => Object.keys(st.typed);
  /* بعد كل قراءة: ما غيّره غيره يُقال، وما لم يعد له مكان يُقال بنصه، وما صار كالمحفوظ ليس تعديلاً */
  const KEYED = ['typed', 'seen', 'now', 'told', 'err', 'title'];
  const forget = (key) => { for (const k of KEYED) delete st[k][key]; };
  function sync() {
    card = read() || card;
    for (const key of dirty()) {
      const part = key[1] === ':', q = part ? reqOf(key) : null, v = S(st.typed[key]).trim(), what = key[0] === 'o' ? (v ? `اليوم المقترح ${/^\d{4}-/.test(v) ? full(v) : v}` : 'إفراغ اليوم المقترح') : v ? `عدد المقاعد ${v}` : 'إفراغ عدد المقاعد';
      if (part && !q) { drop(`لم يُحفظ ${what} في «${st.title[key]}»: أُزيل من البطاقة.`); forget(key); continue; }
      const day = key[0] === 'o' && part ? daysPanel(card, q, today).chosen : null;
      if (day) { drop(`لم يُحفظ ${what} في «${q.title}»: اختير ${full(day.on)} موعداً.`); forget(key); continue; }
      if (part && q.kind === 'members' && q.hidden) { drop(`لم يُحفظ ${what} في «${q.title}»: المجلس خارج صلاحيتك.`); forget(key); continue; }
      if (S(raw(key)) !== S(st.seen[key])) { st.now[key] = say(key); st.seen[key] = raw(key); }
      if (v === shown(key) || (key[0] === 's' && part && v && Number(v) === Number(shown(key)))) forget(key);
    }
    for (const [id, x] of Object.entries(st.moves)) {
      const q = card.reqs.find(r => r.id === id), e = q && daysPanel(card, q, today).chosen;
      if (e && e.id === x.e) continue;
      if (x.day) drop(`لم يُحفظ اليوم الجديد ${full(x.day)} لـ«${x.title}»: ${!q ? 'أُزيل من البطاقة' : e ? `صار موعده المؤكد ${full(e.on)}` : 'لم يعد له موعد مؤكد'}.`);
      delete st.moves[id];
    }
    if (st.open && !card.reqs.some(r => r.id === st.open.req)) st.open = null;
    const a = st.add, made = a && card.reqs.find(r => r.id === a.ids[0]);
    if (made) {
      /* ضاع الجواب ووصلت الإضافة: ما غيّره بعدها يُنقل إلى خانته أو يُقال */
      const q = a.kind === 'members' ? card.reqs.find(r => r.id === a.ids[1]) : made, same = S(made.row.council_id) === (a.council === NEW ? '' : a.council), key = q && q.kind === 'dates' ? 'o:' + q.id : '';
      const title = a.kind === 'members' ? (a.council === NEW ? (made.title === `أعضاء ${a.name.trim()}`.slice(0, LIMITS.name).trim() ? '' : a.name.trim()) : same ? '' : fixCouncilName((store.full.councils || []).find(c => S(c.id) === a.council)?.name_ar) || 'مجلس آخر') : a.title.trim() !== S(made.title) ? a.title.trim() : '';
      let moved = false; const more2 = [title && `«${title}»`, a.gate !== S(made.gate) && `المرحلة «${card.gates.find(g => g.id === a.gate)?.name || 'بلا مرحلة'}»`].filter(Boolean);
      if (key && S(a.day) !== S(q.row.offer_on)) { st.typed[key] = a.day; st.seen[key] = raw(key); st.title[key] = q.title; moved = true; }
      if (a.kind === 'members' && !made.hidden && same && Number(a.seats) !== Number(made.needed)) { const k = 's:' + made.id; st.typed[k] = a.seats; st.seen[k] = raw(k); st.title[k] = made.title; moved = true; }
      if (a.kind === 'members' && !q && a.date) more2.push(`موعد انعقاده${a.day ? ` ${full(a.day)}` : ''}`);
      /* ما وصل هو ما أُرسل: رسالته تكفي */
      if (!a.ok || more2.length || moved) drop(`أُضيف «${made.title}» من محاولتك السابقة.${more2.length ? ` ولم يُحفظ ما غيّرته بعدها: ${more2.join('، ')}.` : moved ? ' وما غيّرته بعدها في خانته، ولم يُحفظ بعد.' : ''}`);
      if (!a.ok) st.acts.push(() => card.reqs.some(r => r.id === made.id)); st.add = null;
    }
    const open = new Set(wait().map(x => S(x.id)));
    if (st.tell && !open.has(st.tell)) st.tell = '';
    if (st.answer && !open.has(st.answer.id)) { if (st.answer.text !== SAID && !arrived(st.answer.id, st.answer.text)) drop(`لم يُرسل ردك «${st.answer.text.trim()}»: رُدّ على هذا الطلب من قبل.`); st.answer = null; }
  }
  /* هل وصل ردنا نفسه وضاع جوابه؟ */
  const arrived = (id, text) => (card.asks || []).some(a => S(a.id) === id && S(a.reply).trim() === text.trim());
  const nowHtml = (key) => (st.now[key] ? `<p class="ch-now" role="status">صار الآن: <b>${esc(st.now[key])}</b></p>` : '');
  const lostHtml = () => [...st.lost].reverse().map(x => `<p>${esc(x.text)}</p>`).join('');   /* الأحدث أولاً، وما وقف عنده «حفظ» مرة يُزال في الضغطة التالية */
  const input = (key, label, type, { hint = '', max = '', min = '', notes = [] } = {}) => {
    const fid = 'ch-' + key.replace(':', '-'), err = st.err[key]; st.disp[key] = raw(key); if (key[1] === ':') st.names[key] = S(reqOf(key)?.title);
    return `<div class="ch-f${err ? ' is-miss' : ''}"><label for="${attr(fid)}">${esc(label)}</label>
      <input id="${attr(fid)}" data-ch="${attr(key)}" type="${type}"${type === 'number' ? ' inputmode="numeric" min="1" max="30"' : ''}${max && type === 'text' ? ` maxlength="${max}"` : ''}${min ? ` min="${min}"` : ''} value="${attr(val(key))}"${err ? ' aria-invalid="true"' : ''} aria-describedby="${attr(fid)}-n">
      <div id="${attr(fid)}-n">${err ? `<p class="wm-err" role="alert">${esc(err)}</p>` : ''}<div data-ch-now="${attr(key)}">${nowHtml(key)}</div>${[hint, ...notes].filter(Boolean).map(t => `<p class="ch-n">${t}</p>`).join('')}</div></div>`;
  };

  /* ═══ كتلة لكل مطلوب ═══ */
  const openIs = (what, r) => st.open?.what === what && st.open.req === r.id;
  const act = (what, label, r, cls = 'btn sm') => `<button type="button" class="${cls}" data-ch-act="${what}" data-r="${attr(r.id)}" aria-label="${attr(`${label} ${r.title}`)}">${esc(label)}</button>`;
  function body(r) {
    if (r.kind === 'dates') {
      const p = daysPanel(card, r, today);
      if (p.chosen) return `<p class="ch-day">الموعد المؤكد: <b>${esc(full(p.chosen.on))}</b></p>${!more ? '' : st.moves[r.id] ? moveHtml(r, p.chosen) : act('move', 'غيّر الموعد…', r)}`;
      const offer = S(r.row.offer_on), yes = r.entries.some(e => e.state === 'proposed' && offer && offerNote(e, offer)?.key === 'yes');
      return input('o:' + r.id, 'اليوم المقترح', 'date', { min: today, notes: [yes ? 'وافق عليه صاحب البطاقة. إن غيّرته أو أفرغته يُسأل من جديد' : '', p.offerPast ? 'مضى هذا اليوم' : ''] });
    }
    if (r.kind === 'members') {
      if (r.hidden) return '<p class="ch-n">المجلس خارج صلاحيتك، فلا تغيّر عدد مقاعده.</p>';
      const { council } = reqCouncil(store.full, r.row, owner), all = council ? allSeats(council.id) : 0;
      return input('s:' + r.id, 'عدد المقاعد', 'number', { notes: [council ? `${esc(fixCouncilName(council.name_ar))} · <a href="#council?id=${attr(encodeURIComponent(council.id))}&sec=seats">${esc(seatsText(all).split('. ')[0])}</a>` : 'لم يُحدَّد المجلس بعد. تختاره من البطاقة.'] });
    }
    const kind = kindOf(r.kind).label; return kind === r.title ? '' : `<p class="ch-n">${esc(kind)}</p>`;
  }
  const allSeats = (cid) => reqCount(store.full, { id: '', council_id: cid, needed: null }, { owner }).needed;
  const live = (r) => r.entries.length;
  const removeHtml = (r) => { const chosen = r.kind === 'dates' && r.entries.some(e => e.state === 'confirmed'), n = live(r);
    return `<div class="ch-ask" role="group" aria-label="${attr(`إزالة ${r.title}`)}"><p>${chosen ? 'اختير يوم لهذا الموعد. غيّر الموعد أولاً، ثم أزله.' : n ? `يُزال «${esc(r.title)}» من البطاقة. ما كُتب فيه (${esc(wrote(r.kind, n))}) يبقى محفوظاً، وتستطيع إعادته.` : `يُزال «${esc(r.title)}» من البطاقة، وتستطيع إعادته.`}</p>
      <div class="ch-acts">${chosen ? '' : `<button type="button" class="btn danger" data-lock data-ch-do="remove" data-r="${attr(r.id)}">${st.busy === 'remove' ? 'جارٍ الحفظ…' : 'أزله'}</button>`}<button type="button" class="btn" data-ch-do="shut">${chosen ? 'حسناً' : 'رجوع'}</button></div></div>`; };
  function moveHtml(r, e) {
    const x = st.moves[r.id], fid = 'ch-move-' + r.id, to = reopenEffect(card, r), effect = to === 'back' ? 'ويعود موعد الخطة إلى ما كان قبله.' : to && typeof to === 'object' ? `ويصير موعد الخطة ${dayText(to.on)}${to.name ? ` (موعد ${to.name.replace(/^موعد\s+/, '')})` : ''}.` : 'ولا يتغيّر موعد الخطة.';
    return `<div class="ch-ask" role="group" aria-label="${attr(`تغيير ${r.title}`)}"><div class="ch-f${x.err ? ' is-miss' : ''}"><label for="${attr(fid)}">اليوم الجديد المقترح (اختياري)</label><input id="${attr(fid)}" type="date" min="${today}" value="${attr(x.day)}" data-ch-move="${attr(r.id)}"${x.err ? ' aria-invalid="true"' : ''} aria-describedby="${attr(fid)}-n"><div id="${attr(fid)}-n">${x.err ? `<p class="wm-err" role="alert">${esc(x.err)}</p>` : ''}</div></div>
      <p data-ch-effect>يعود الاختيار إلى صاحب البطاقة، ${esc(effect)}</p>
      <div class="ch-acts"><button type="button" class="btn primary" data-ch-do="move" data-r="${attr(r.id)}" data-e="${attr(e.id)}">${st.busy === 'move' ? 'جارٍ الحفظ…' : 'غيّر الموعد'}</button><button type="button" class="btn" data-ch-do="move-off" data-r="${attr(r.id)}">رجوع</button></div></div>`;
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
    if (a.gate && !card.gates.some(g => g.id === a.gate)) { a.gate = ''; err.gate = 'أُزيلت هذه المرحلة. اختر غيرها أو اتركه بلا مرحلة'; if (Object.values(err).some(Boolean)) return null; }
    const dup = (t) => (card.reqs.some(r => norm(r.title) === norm(t)) ? `في البطاقة «${t}» من قبل` : ''), base = { gate: a.gate || null, council: null, needed: null, offer: null };
    if (a.kind !== 'members') {
      err.title = title.length < 2 ? (a.kind === 'dates' ? 'اكتب موعد ماذا' : 'اكتب العنوان') : textError(title, 'العنوان', LIMITS.name) || dup(title);
      if (a.kind === 'dates') err.day = dayBad;
      return Object.values(err).some(Boolean) ? null : [{ ...base, id: a.ids[0], kind: a.kind, title, offer: a.kind === 'dates' ? a.day || null : null }];
    }
    const made = a.council === NEW, free = choices(), name = made ? a.name.trim() : free.find(c => c.id === a.council)?.name || '', all = made ? 6 : a.council ? allSeats(a.council) : 30, n = Number(a.seats);
    if (!a.council) err.council = 'اختر المجلس';
    else if (!made && !free.some(c => c.id === a.council)) { err.council = 'أُضيف هذا المجلس إلى البطاقة من قبل. اختر غيره'; a.council = ''; }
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
  const wait = () => (card.asks || []).filter(a => !a.reply), target = () => wait().find(a => S(a.id) === st.answer?.id) || wait().find(a => from && S(a.id) === S(from.id)) || wait()[0] || null;
  const askHtml = () => { const a = target(); if (!a) return ''; const n = wait().length;
    return `<div class="ch-req" data-ch-ask><p><b>طلب تعديل${a.by ? ` من ${esc(nm(a.by.name_ar ?? a.by))}` : ''}:</b> ${esc(a.text)}</p>${n > 1 ? `<p class="ch-n">وفي البطاقة ${count(n - 1, 'طلب آخر', 'طلبان آخران', 'طلبات أخرى', 'طلباً آخر')} بانتظار الرد.</p>` : ''}
      ${st.answer?.id === S(a.id) ? `<div class="ch-f${st.answer.err ? ' is-miss' : ''}"><label for="ch-answer">الرد</label><input id="ch-answer" type="text" maxlength="${LIMITS.text}" data-ch-answer value="${attr(st.answer.text)}"${st.answer.err ? ' aria-invalid="true"' : ''} aria-describedby="ch-answer-n"><div id="ch-answer-n">${st.answer.err ? `<p class="wm-err" role="alert">${esc(st.answer.err)}</p>` : ''}</div></div><div class="ch-acts"><button type="button" class="btn primary" data-ch-do="answer">${st.busy === 'answer' ? 'جارٍ الإرسال…' : 'أرسل الرد'}</button><button type="button" class="btn" data-ch-do="answer-off">لاحقاً</button></div>` : ''}</div>`; };

  const LEFT = { fields: 'لديك تعديل لم يُحفظ.', add: 'ما كتبته في الإضافة لم يُحفظ.', move: 'اليوم الجديد لم يُحفظ.', answer: 'الرد الذي كتبته لم يُرسل.' };
  const leftText = () => { const p = pending(); return p.length > 1 ? 'لديك أكثر من تعديل لم يُحفظ.' : LEFT[p[0]] || LEFT.fields; };
  /* كل رسم يقرأ الحال أولاً: حقل اختفى مكانه لا يختفي ما كُتب فيه صامتاً، أياً كانت الضغطة التي أعادت الرسم */
  /* مكان التركيز قبل الرسم، ليعود إلى الزر نفسه بعده ولو بلا معرّف */
  function where(el) {
    if (!el || !m.contains(el)) return ''; if (el.id) return '#' + CSS.escape(el.id); if (el.matches('.ch-gone > summary')) return '.ch-gone > summary';
    if (el.matches('a[href]')) return `a[href="${CSS.escape(el.getAttribute('href'))}"]`; if (el.matches('[data-ch-form] [type="submit"]')) return '[data-ch-form] [type="submit"]';
    const own = [...el.attributes].filter(x => /^data-(ch-.+|ch|r|g)$/.test(x.name)).map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join('');
    return own && `${el.closest('.modal-head') ? '.modal-head ' : el.closest('.modal-foot') ? '.modal-foot ' : ''}${own}`;
  }
  /* رسالة سببها زال (holds) لا تبقى: لا يُطلب منه زر لم يعد موجوداً */
  const stale = () => !!st.fail && !!st.holds && !st.holds();
  const fail = (text, holds = null) => { st.fail = text; st.holds = holds; };
  const bar = () => (st.leave ? `<div class="wm-state ch-leave" role="alert"><span>${leftText()}</span><span class="ch-acts"><button type="button" class="btn sm" data-ch-stay>تابع التعديل</button><button type="button" class="btn sm ghost" data-ch-leave>اتركه</button></span></div>` : st.fail ? `<div class="wm-state is-err" role="alert">${esc(st.fail)}</div>` : '');
  const clear = () => { const was = st.fail + !!st.leave; if (stale()) st.fail = ''; if (st.leave && !pending().length) st.leave = null; return was !== st.fail + !!st.leave; };
  /* وهو يكتب: السطر وحده، بلا رسم النافذة */
  const settle = () => { const el = m.querySelector('.wm-state'); if (clear() && el) el.outerHTML = bar(); };
  function render(to = '') {
    sync();
    const lock = m.querySelector('.mode-lock-note'), busy = !!st.busy, was = (!busy && st.kept) || where(document.activeElement), top = m.querySelector('.modal-body')?.scrollTop || 0;
    st.kept = busy ? st.kept || was : ''; clear();
    st.goneOpen = m.querySelector('.ch-gone')?.open ?? st.goneOpen;
    const other = !S(val('partner')).trim() && card.reqs.filter(r => r.kind === 'members').length > 1 ? headOf({ ...card, head: { ...card.head, partner: null } }, today).partner : '';
    m.toggleAttribute('data-busy', busy); if (busy) m.setAttribute('aria-busy', 'true'); else m.removeAttribute('aria-busy');
    m.innerHTML = `<div class="modal-head"><div><h3 id="ch-h" tabindex="-1">رأس البطاقة</h3><small class="wm-step">${esc(card.name)}</small></div><button class="btn sm ghost" type="button" data-ch-x aria-label="إغلاق"${busy ? ' disabled' : ''}>✕</button></div>
      <div class="modal-body"${busy ? ' inert' : ''}>${askHtml()}
        ${input('partner', 'الشريك أو الجهة', 'text', { max: 80, hint: other ? `يظهر الآن: ${esc(other)}` : 'اتركه فارغاً إن لم يُعرف بعد' })}
        ${input('return_on', 'تُعاد في', 'date', { min: today })}
        ${card.reqs.length ? `<h4 class="ch-h">ما في البطاقة</h4>${card.reqs.map(block).join('')}` : '<p class="ch-n">لا شيء مطلوب في البطاقة بعد.</p>'}
        ${more ? `<section class="ch-add" aria-labelledby="ch-add-t"><h4 class="ch-h" id="ch-add-t">أضف إلى البطاقة</h4>${addHtml()}</section>${goneHtml()}` : owner ? '<p class="ch-n" data-ch-later>الإضافة والإزالة بعد تشغيل ملف v6_120.</p>' : ''}</div>
      <div class="ch-lost" role="alert" tabindex="0" data-ch-lost>${lostHtml()}</div>
      ${bar()}
      <div class="modal-foot wm-foot">${target() && !st.answer ? `<label class="ch-tell"><input type="checkbox" data-ch-tell="${attr(target().id)}"${st.tell === S(target().id) ? ' checked' : ''}${busy ? ' disabled' : ''}> أبلغ صاحب الطلب: ${SAID}</label>` : ''}
        <button class="btn primary" type="button" data-ch-save${busy ? ' disabled' : ''}>${st.busy === 'save' ? 'جارٍ الحفظ…' : 'حفظ'}</button><button class="btn" type="button" data-ch-x${busy ? ' disabled' : ''}>إلغاء</button></div>`;
    m.querySelector('.modal-body').scrollTop = top; st.sig = sigOf(); tellNow();
    if (m.dataset.modeLock) { if (lock) m.querySelector('.modal-body').prepend(lock); m.querySelectorAll('.btn.primary, .btn.danger, [data-lock]').forEach(b => { if (!b.disabled) { b.disabled = true; b.dataset.lockedBy = 'mode'; } }); }
    const el = (to && m.querySelector(to)) || (was && m.querySelector(was)) || (m.contains(document.activeElement) ? null : m.querySelector('#ch-h'));
    if (el) { el.focus({ preventScroll: true }); if (document.activeElement !== el) m.querySelector('#ch-h').focus({ preventScroll: true }); if (to) el.scrollIntoView({ block: 'nearest' }); }
  }
  const tellNow = () => { st.told = { ...st.now }; for (const x of st.lost) x.told = true; };
  const sigOf = () => JSON.stringify([card.item.card_partner, card.item.card_return_on, card.reqs.map(r => [r.id, r.title, r.gate, r.row.offer_on, r.needed, r.row.council_id, r.hidden, r.entries.map(e => [e.id, e.state])]), card.gates.map(g => [g.id, g.name, g.status, g.end]), (card.asks || []).map(x => [x.id, !!x.reply])]);
  /* وصل جديد من زميل والنافذة مفتوحة: يُرسم في الحال. وإن كان يكتب في حقل فما يخصه وحده في مكانه، والباقي حين يترك الحقل */
  let pressed = -Infinity, later = 0; const pressing = () => performance.now() - pressed < 800;   /* لا رسم بين ضغط الزر ونقرته */
  const typing = () => m.contains(document.activeElement) && document.activeElement.matches('input:not([type="checkbox"]), select');
  function news() {
    if (!m.isConnected) { off(); return; }
    if (st.busy) return;
    sync(); if (sigOf() === st.sig && !untold()) return;
    if (!typing() && !pressing() && !m.dataset.modeLock) return render();
    settle();
    for (const el of m.querySelectorAll('[data-ch-now]')) { const h = nowHtml(el.dataset.chNow); if (el.innerHTML !== h) el.innerHTML = h; if (h) st.told[el.dataset.chNow] = st.now[el.dataset.chNow]; }
    const box = m.querySelector('[data-ch-lost]'); if (st.lost.some(x => !x.told)) { box.innerHTML = lostHtml(); for (const x of st.lost) x.told = true; }
    clearTimeout(later); later = setTimeout(news, 400);
  }
  const off = store.subscribe(news);
  m.addEventListener('pointerdown', () => { pressed = performance.now(); }); m.addEventListener('click', () => { pressed = -Infinity; }, true);
  /* الأفعال التي تُحفظ في الحال: ما كُتب في الحقول الأخرى يبقى. then(تم؟) يضبط الحال قبل الرسم ويعيد موضع التركيز */
  const offline = () => (store.online === false ? 'تعديل البطاقة يحتاج اتصالاً' : '');
  async function run(name, fn, then, still = null) {
    if (st.busy) return; st.leave = null; if (offline()) { fail(offline()); return render(); }
    st.fail = ''; st.busy = name; render();
    let ok = null; try { ok = await fn(); } catch (e) { fail(S(e?.message || e)); } finally { st.busy = ''; }
    const good = !!ok && !ok.error, to = then?.(good) || ''; if (good && still) st.acts.push(still); sync(); lastUndos(1);
    const t = target(); let asks = false; if (good && still && t && !st.answer && (!from || S(t.id) === S(from.id))) { st.answer = { id: S(t.id), text: SAID, err: '' }; asks = true; }
    if (!m.isConnected) return; render(asks ? '#ch-answer' : to); readGone();
  }
  /* «تراجع» من الرسالة والنافذة مفتوحة: تُقرأ من جديد */
  const redraw = () => { after(); if (m.isConnected) lastUndos(1); if (m.isConnected && !st.busy) { st.fail = ''; sync(); render(); readGone(); } };

  const replyError = (t) => (t.length < 2 ? 'اكتب الرد' : textError(t, 'الرد', LIMITS.text));
  const NOTHING = 'لم يتغيّر شيء بعد. اكتب له ما قررت';
  const NONE = 'لم تغيّر شيئاً بعد. عدّل أولاً، أو أزل علامة «أبلغ صاحب الطلب».';
  const TOLD = 'لم يُحفظ: غيّره زميل قبلك. راجع ما صار إليه ثم احفظ.';
  /* إلى أول حقل غيّره زميل ولم يُعرض بعد */
  const nowAt = () => { const k = Object.keys(st.now).find(x => st.told[x] !== st.now[x]); return k ? `[data-ch="${CSS.escape(k)}"]` : ''; };
  async function save() {
    st.lost = st.lost.filter(x => !x.stop); sync(); st.err = {}; st.fail = ''; st.leave = null;
    if (untold() || st.lost.some(x => !x.stop)) { const at = nowAt(); fail(at ? TOLD : ''); for (const x of st.lost) x.stop = true; return render(at); }   /* ما لم يعد له مكان يوقف «حفظ» مرة، ولو ظهر قبل الضغطة بلحظة */
    /* ما له زره لا يُترك خلف «حفظ» */
    if (st.add?.touched) { fail(`«${ADDS.find(x => x[0] === st.add.kind)[1]}» لم يُضف بعد. اضغط «أضف» أو «إلغاء» عنده، ثم احفظ.`, () => !!st.add?.touched); return render('[data-ch-form] [type="submit"]'); }
    const mv = Object.keys(st.moves).find(k => st.moves[k].day); if (mv) { fail('اليوم الجديد لم يُحفظ بعد. اضغط «غيّر الموعد» أو «رجوع» عنده، ثم احفظ.', () => !!st.moves[mv]?.day); return render(`[data-ch-do="move"][data-r="${CSS.escape(mv)}"]`); }
    for (const key of dirty()) {
      const v = S(st.typed[key]).trim();
      if (key === 'partner') st.err[key] = v && textError(v, 'الشريك أو الجهة', 80);
      else if (key === 'return_on' || key[0] === 'o') st.err[key] = !v ? '' : v < today ? (key === 'return_on' ? 'يوم الإعادة مضى. اختر يوماً قادماً' : 'اليوم المقترح مضى. اختر يوماً قادماً') : v > LAST ? 'راجع سنة هذا اليوم' : '';
      else { const n = Number(v), c = reqCouncil(store.full, reqOf(key).row, owner).council, all = c ? allSeats(c.id) : 30; st.err[key] = !v || !Number.isInteger(n) || n < 1 || n > 30 ? 'عدد المقاعد بين 1 و30' : n > all ? seatsText(all) : ''; }
      if (!st.err[key]) delete st.err[key];
    }
    if (Object.keys(st.err).length) return render('[aria-invalid]');
    /* الرد المفتوح يُرسل بنصه إن كتبه، أو كان عن الطلب الذي فُتحت منه؛ وإلا فالعلامة. و«عدّلناه» بعد تغيير وحده */
    const box = st.answer, own = box && box.text !== SAID, to = box ? (own || (from && box.id === S(from.id) && st.tell === box.id) ? box.id : '') : st.tell, text = own ? box.text.trim() : SAID;
    if (own) { box.err = replyError(text); if (box.err) return render('#ch-answer'); }
    if (to && !own && !dirty().length && !changed()) { if (!box) { fail(NONE, () => !!st.tell && !changed() && !dirty().length); return render('[data-ch-tell]'); } box.err = NOTHING; return render('#ch-answer'); }
    if (!dirty().length && !to) { close(); return; }
    if (offline()) { fail(offline()); return render(); }
    const tell = to && wait().find(a => S(a.id) === to), patch = {}, seen = {};
    for (const key of dirty()) {
      const v = S(st.typed[key]).trim() || null;
      if (key[1] !== ':') { patch[key] = v; seen[key] = st.seen[key]; continue; }
      const g = key[0] === 'o' ? 'offers' : 'seats'; (patch[g] ||= {})[reqOf(key).id] = g === 'seats' ? Number(v) : v; (seen[g] ||= {})[reqOf(key).id] = st.seen[key];
    }
    const wrote = Object.keys(patch).length > 0, put = dirty().map(k => [k, S(raw(k))]);   /* ما كان محفوظاً قبل هذا الحفظ: إن عاد إليه فليس تعديلاً */
    st.busy = 'save'; render();
    let ok = true, sent = true;
    try { if (wrote) ok = await editHead(store, card, patch, seen, redraw); } catch { ok = null; }
    if (!ok) { sync(); ok = !dirty().length && !untold(); }   /* ضاع الجواب ووصل الحفظ: كل ما كتبه محفوظ كما كتبه */
    if (ok && wrote) for (const key of dirty()) forget(key);
    if (ok && tell) { try { sent = await replyTo(store, card, tell, text, redraw); } catch { sent = null; } if (!sent) { card = read() || card; sent = arrived(to, text); } }
    st.busy = ''; lastUndos(1);
    if (ok && sent) { close(); after(); return; }
    if (!m.isConnected) return;
    sync();
    if (ok) { st.answer ||= wait().some(a => S(a.id) === to) ? { id: to, text, err: '' } : null; if (wrote) st.acts.push(() => put.some(([k, was]) => (k[1] !== ':' || reqOf(k)) && S(raw(k)) !== was)); fail(`${wrote ? 'حُفظ رأس البطاقة، و' : ''}لم يُرسل الرد. أعد إرساله.`, () => !!st.answer); return render(st.answer ? '#ch-answer' : ''); }
    const at = nowAt(); fail(at ? TOLD : st.lost.some(x => !x.told) ? '' : 'لم يُحفظ. ما كتبته باقٍ هنا.'); render(at);
  }

  const DO = {
    shut: () => { const r = st.open; st.open = null; render(r ? `[data-ch-act="${r.what}"][data-r="${CSS.escape(r.req)}"]` : ''); },
    remove: (d) => { const r = ready(d.r); if (!r) return;
      if (S(st.open?.n) !== S(live(r))) { st.open = { ...st.open, n: live(r) }; fail('تغيّر ما كُتب فيه الآن. راجعه ثم أعد الضغط.', () => !!st.open); return render('[data-ch-do="remove"]'); }
      return run('remove', () => removeReq(store, card, r, redraw), (ok) => { if (ok) { st.open = null; return '#ch-h'; } return ''; }, () => !card.reqs.some(x => x.id === r.id)); },
    move: (d) => { const r = ready(d.r), x = r && st.moves[r.id]; if (!x) return; const day = S(x.day), fid = '#' + CSS.escape('ch-move-' + r.id);
      x.err = day && day < today ? 'اليوم المقترح مضى. اختر يوماً قادماً' : day > LAST ? 'راجع سنة هذا اليوم' : ''; if (x.err) return render(fid);
      const e = r.entries.find(y => y.id === x.e); return run('move', () => reopenDay(store, card, r, e, day || null, redraw), (ok) => { if (ok) { delete st.moves[r.id]; return '#' + CSS.escape('ch-o-' + r.id); } return fid; }, () => !card.reqs.find(y => y.id === r.id)?.entries.some(y => y.id === e.id && y.state === 'confirmed')); },
    'move-off': (d) => { delete st.moves[d.r]; render(`[data-ch-act="move"][data-r="${CSS.escape(d.r)}"]`); },
    restore: (d) => { const x = st.gone.find(g => S(g.id) === d.g); st.goneOpen = true; return run('restore:' + x.id, () => restoreReq(store, card, x, redraw), null, () => card.reqs.some(r => r.id === S(x.id))); },
    'add-off': () => { const k = st.add.kind; st.add = null; render(`[data-ch-add="${k}"]`); },
    'gone-retry': () => readGone(),
    'answer-off': () => { st.answer = null; render('[data-ch-tell]'); },
    answer: () => { sync(); const x = st.answer, a = x && wait().find(y => S(y.id) === x.id); if (!a) return render();
      const t = x.text.trim(); x.err = replyError(t) || (t === SAID && !changed() ? NOTHING : ''); if (x.err) return render('#ch-answer');
      return run('answer', () => replyTo(store, card, a, t, redraw), (ok) => { if (ok) { st.answer = null; if (st.tell === x.id) st.tell = ''; return '#ch-h'; } return '#ch-answer'; }); }
  };
  /* الفعل على ما هو معروض: إن أُزيل أو تغيّر موعده قيل ذلك ولم يُرسل شيء */
  const ready = (id) => { sync(); const r = card.reqs.find(x => x.id === id); if (!r || untold()) { render(); return null; } return r; };
  m.addEventListener('click', (ev) => {
    const b = ev.target.closest('button, a'); if (!b || st.busy) return; const d = b.dataset;
    if (b.matches('a[href]')) { sync(); if (untold() || pending().length) { ev.preventDefault(); ask(); if (st.leave) st.leave.to = b.getAttribute('href'); } else close(); return; }
    if ('chX' in d) return ask();
    if ('chStay' in d) { st.leave = null; return render(); }
    if ('chLeave' in d) { const to = st.leave?.to; close(); if (to) location.hash = to; return; }
    if (m.dataset.modeLock) return;
    st.fail = ''; st.leave = null;   /* كل فعل يقول رسالته هو */
    if ('chSave' in d) return save();
    if (d.chAdd) { startAdd(d.chAdd); return render('#ch-add-h'); }
    if (d.chAct) { const r = card.reqs.find(x => x.id === d.r); if (!r) return render();
      if (d.chAct === 'move') { st.moves[r.id] = { e: daysPanel(card, r, today).chosen?.id, title: r.title, day: '', err: '' }; return render('#' + CSS.escape('ch-move-' + r.id)); }
      st.open = { what: d.chAct, req: d.r, n: live(r) }; return render('[data-ch-do="remove"], [data-ch-do="shut"]'); }
    if (d.chDo) return DO[d.chDo]?.(d);
  });
  m.addEventListener('submit', (ev) => { ev.preventDefault(); if (st.busy || m.dataset.modeLock) return; st.fail = ''; st.leave = null; sync(); if (!st.add || untold()) return render(); const rows = addRows(); if (!rows) return render('.ch-ask [aria-invalid], .ch-ask .is-miss select');
    run('add', () => addReqs(store, card, rows, redraw), (ok) => { if (ok && st.add) { st.add.ok = true; return `[data-ch-req="${CSS.escape(rows[0].id)}"] input`; } return ''; }, () => card.reqs.some(r => r.id === rows[0].id)); });
  m.addEventListener('input', (ev) => {
    const t = ev.target, d = t.dataset;
    if (d.ch) { if (!(d.ch in st.seen)) { st.seen[d.ch] = st.disp[d.ch]; st.title[d.ch] = st.names[d.ch] || ''; } st.typed[d.ch] = t.value; if (S(t.value).trim() === shown(d.ch)) { const now = st.now[d.ch]; forget(d.ch); if (now) { const el = m.querySelector(`[data-ch-now="${CSS.escape(d.ch)}"]`); if (el) el.innerHTML = ''; } } }
    else if (d.chMove) { if (st.moves[d.chMove]) st.moves[d.chMove].day = t.value; } else if ('chAnswer' in d) { if (st.answer) { st.answer.text = t.value; if (st.answer.err) { st.answer.err = ''; t.removeAttribute('aria-invalid'); t.closest('.ch-f').classList.remove('is-miss'); m.querySelector('#ch-answer-n').innerHTML = ''; } } }
    else if (d.chA && t.type !== 'checkbox' && t.tagName !== 'SELECT') { st.add[d.chA] = t.value; st.add.touched = true; if (d.chA === 'seats') st.add.own = true; }
    settle();
  });
  m.addEventListener('change', (ev) => {
    const t = ev.target, d = t.dataset;
    if ('chTell' in d) { st.tell = t.checked ? d.chTell : ''; st.fail = ''; return render(); }
    if (!d.chA || (t.type !== 'checkbox' && t.tagName !== 'SELECT')) return;
    st.add[d.chA] = t.type === 'checkbox' ? t.checked : t.value; st.add.touched = true; st.add.err = {};
    if (d.chA === 'council' && !st.add.own) st.add.seats = S(t.value && t.value !== NEW ? allSeats(t.value) : 6);
    render(t.id ? '#' + t.id : '[data-ch-a="date"]');
  });
  render('#ch-h'); lastUndos(1); readGone();
}
