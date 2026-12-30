/**
 * components/card-people.js (خطة 2027): من على البطاقة، من جهتين. يقرؤه «البطاقات» و«بطاقاته» في ملف الفرد.
 *  - peopleDialog: «من يحدّثها» لبطاقة: المسؤول عن التحديث ومن يساعده.
 *  - cardsDialog: «بطاقات {الاسم}» لشخص: كل بطاقة تملك تعديلها، ودوره فيها.
 *  - personDialog: اختيار شخص واحد («من هو؟»)، أو شيء واحد من قائمة أخرى (person-give.js).
 * الحفظ كله فرق عمّا كان حين فُتحت النافذة (peopleDiff)، فلا يُمحى اختيار زميل بصمت.
 */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { nameText as nm } from '../terms.js';
import { count } from '../card-rules.js';
import { cardItems, cardPicks } from '../cards-model.js';
import { PEOPLE_MOVED, canWriteCard, isCardOwner, peopleDiff, personJobs, setPeople } from '../cards-actions.js';
import { linkOf, links, loadLinks, offerStop } from './card-links.js';
import { chosenHtml, personPicker } from './person-picker.js';
import { openForm } from './modal.js';
import { toastError } from './toast.js';

const S = (v) => (v == null ? '' : String(v));
const nameOf = (store, id) => nm((store.full.individuals || []).find(p => S(p.id) === S(id))?.name_ar);
const k = (key, label, cls = '', id = '') => `<button type="button" class="btn ${cls}" data-k="${key}"${id ? ` data-id="${attr(id)}"` : ''}>${esc(label)}</button>`;
const hidden = (name, value = '') => `<input type="hidden" data-name="${name}" value="${attr(value)}">`;
/* النافذة تعرف أنها تغيّرت من حقولها المخفية */
const put = (root, name, value) => { const h = root.querySelector(`input[data-name="${name}"]`); if (h.value !== value) { h.value = value; h.dispatchEvent(new Event('change', { bubbles: true })); } };
export const LIVE_NOTE = 'رابطه يعمل، فستظهر له البطاقة وما كُتب فيها الآن';
const LIVE_WAIT = 'الرابط: جارٍ التحميل…', LIVE_UNKNOWN = 'تعذّر معرفة هل رابطه يعمل';
/* ما يُقال عن رابط من يُضاف. المالك تصله الروابط كلها؛ وغيره، أو إن تعذّرت قراءتها، يُسأل الخادم عنه وحده (ties).
   تعيد النص الآن، وتنادي told(المعرّف، النص) حين يصل الجواب */
function liveNote(store, told) {
  const got = new Map();
  return (id) => {
    const l = linkOf(id);
    if (l || (links.rows && isCardOwner(store))) return l?.state === 'live' ? LIVE_NOTE : '';
    if (!got.has(id)) {
      got.set(id, LIVE_WAIT);
      (async () => (await store.adapter.cardCall('ties', { p_person: id }))?.link)().catch((e) => { console.warn('card ties:', e?.message || e); })
        .then((live) => { got.set(id, live === true ? LIVE_NOTE : live === false ? '' : LIVE_UNKNOWN); told(id, got.get(id)); });
    }
    return got.get(id);
  };
}
const HALF = 'اختر الاسم من النتائج، أو امسح ما كتبته';
/* تنبيه «رابطه يعمل» يحتاج حال الروابط: تُقرأ مرة إن لم تُقرأ بعد */
const ready = async (store) => { if (!links.rows && !links.off) await loadLinks(store); };

/* نافذة تختار شخصاً واحداً من الموارد. confirm(المعرّف)
   list: { label, find, ph, none, of(id) → { name, note }, more(id) → HTML تحت ما اختير } لاختيار غير الأشخاص */
export function personDialog(store, { title, q = '', confirmLabel, confirm, note = '', list = null }) {
  let id = '', pick = null;
  const chosen = () => (list ? chosenHtml(store, '', list.of(id)) : chosenHtml(store, id));
  openForm({ title, intro: `<div class="plk" data-picker="person">${note ? `<p class="plc-soft">${esc(note)}</p>` : ''}<div data-pk></div>${hidden('person')}</div>`, confirmLabel, confirm: () => {
    if (pick?.typed()) { toastError(HALF); pick.focus(true); return false; }
    if (!id) { toastError(list ? 'اختر من القائمة' : 'اختر شخصاً من القائمة'); return false; }
    return confirm(id);
  } });
  const root = document.querySelector('#modal-body [data-picker]'), box = root.querySelector('[data-pk]');
  /* «غيّره»: من اختير يبقى ظاهراً فوق القائمة حتى يُختار غيره */
  const open = (text) => { box.innerHTML = `${id ? `<div class="plk-one">${chosen()}</div>` : ''}<div data-list></div>`; pick = personPicker(box.querySelector('[data-list]'), store, { id: 'plk-q-person', q: text, ...(list ? { label: list.label, find: list.find, ph: list.ph, none: list.none } : {}), onPick: (x) => { id = x; show(); }, onBack: id ? show : null }); };
  const show = () => { pick = null; put(root, 'person', id); box.innerHTML = `<div class="plk-one">${chosen()}<div class="plc-acts">${k('again', 'غيّره', 'plc-link')}</div></div>${list?.more?.(id) || ''}`; box.querySelector('button').focus(); };
  box.addEventListener('click', (e) => { if (e.target.closest('[data-k="again"]')) { open(''); pick.focus(); } });
  open(q); setTimeout(() => pick?.focus(), 100);
}

/* ═══ من يحدّث البطاقة ═══ */
export async function peopleDialog(store, card, after) {
  await ready(store);
  const was = { main: S(card.main?.id), helpers: card.contributors.map(p => S(p.id)) }, mine = [was.main, ...was.helpers].filter(Boolean);
  /* open: المنتقي المفتوح · ask: ضغط «أزله» ولم يؤكد */
  /* lifted: مكانه بين المساعدين قبل أن يُختار مسؤولاً، يعود إليه إن اختير غيره */
  const st = { main: was.main, helpers: [...was.helpers], open: was.main ? '' : 'main', ask: false, lifted: -1 };
  const setMain = (id) => {
    if (st.lifted >= 0) st.helpers.splice(st.lifted, 0, st.main);
    st.lifted = st.helpers.indexOf(id); st.helpers = st.helpers.filter(x => x !== id); st.main = id;
  };
  let pick = null;
  openForm({ title: `من يحدّث ${card.name}؟`, edit: !!was.main, confirm: save,
    intro: `<div class="plk" data-who>${hidden('main', was.main)}${hidden('helpers', was.helpers.join())}${hidden('half')}
      <section class="plk-sec" data-w="main"></section><section class="plk-sec" data-w="add"></section><p class="plc-soft" data-w="gone" role="status"></p><p class="plc-err" role="alert" data-w="err" hidden></p></div>` });
  const root = document.querySelector('#modal-body [data-who]'), at = (key) => root.querySelector(`[data-w="${key}"]`), ok = document.getElementById('modal-confirm');
  const say = (t) => { at('err').textContent = t; at('err').hidden = !t; if (t) at('err').scrollIntoView({ block: 'nearest' }); };
  const main = () => (st.ask ? '' : st.main);
  const note = liveNote(store, (id, t) => { for (const p of root.querySelectorAll('[data-live]')) if (p.dataset.live === id) { p.textContent = t; p.hidden = !t; } });
  const live = (id) => { const t = mine.includes(id) ? '' : note(id); return t ? `<p class="plk-live" data-live="${attr(id)}" role="status">${t}</p>` : ''; };
  const tag = (id) => { const now = mine.includes(id) ? ' الآن' : ''; return id === st.main ? `يحدّثها${now}` : st.helpers.includes(id) ? `يساعد فيها${now}` : ''; };
  const picker = (which) => {
    pick = personPicker(at(which).querySelector('[data-pk]'), store, { id: `plk-q-${which}`, label: which === 'main' ? 'من يحدّثها؟' : 'من يساعد فيها؟', tag,
      off: (id) => id === st.main || (which === 'add' && st.helpers.includes(id)),   /* من يساعد فيها يصير هو من يحدّثها، ولا يُكتب مرتين */
      onType: (t) => { say(''); put(root, 'half', t ? '1' : ''); },
      onBack: which === 'add' || st.main ? () => { st.open = ''; draw(which === 'main' ? 'change' : 'add'); } : null,
      onPick: (id) => { if (which === 'main') setMain(id); else st.helpers.push(id); st.open = ''; draw(which === 'main' ? 'change' : 'add'); } });
  };
  function draw(focus) {
    pick = null; say('');
    const old = was.main && st.main !== was.main && !st.helpers.includes(was.main) ? was.main : '', opening = st.open === 'main';
    at('main').innerHTML = `${opening && !st.main ? '' : '<h4>المسؤول عن التحديث</h4>'}${st.main ? `<div class="plk-one">${chosenHtml(store, st.main)}${opening || st.ask ? '' : `<div class="plc-acts">${k('change', 'غيّره', 'plc-link')}${k('drop', 'أزله', 'plc-link')}</div>`}${live(st.main)}</div>` : ''}
      ${st.ask ? `<div class="plk-ask" role="alert"><p>ستبقى البطاقة بلا مسؤول، ولن تظهر في رابط ${esc(nameOf(store, st.main))}.</p>${k('stay', 'رجوع')}</div>` : ''}
      ${old && !opening && !st.ask ? `<div class="plk-old">${k('keep', `يبقى ${nameOf(store, old)} مساعداً`, '', old)}</div>` : ''}
      ${opening ? '<div data-pk></div>' : st.main ? '' : k('change', 'اختر من يحدّثها')}`;
    at('add').innerHTML = `${st.helpers.length || st.main ? `<h4>${st.main && !st.ask ? 'يساعده' : 'يساعد فيها'}</h4>` : ''}${st.helpers.map(id => `<div class="plk-one">${chosenHtml(store, id)}<div class="plc-acts">${k('out', `أزِل ${nameOf(store, id)}`, 'plc-link', id)}</div>${live(id)}</div>`).join('')}
      ${st.open === 'add' ? '<div data-pk></div>' : k('add', '＋ أضف مساعداً')}`;
    const gone = mine.filter(id => id !== st.main && !st.helpers.includes(id));   /* ومن سُئل عنه قيل له في سؤاله */
    at('gone').textContent = gone.length ? `بعد الحفظ لا تظهر البطاقة في رابط ${gone.map(id => nameOf(store, id)).join('، ')}.` : '';
    ok.textContent = st.ask ? 'احفظ بلا مسؤول' : 'حفظ'; ok.className = st.ask ? 'btn danger' : 'btn primary';
    put(root, 'main', main()); put(root, 'helpers', st.helpers.join()); put(root, 'half', '');
    if (st.open) picker(st.open);
    if (focus) (pick || root.querySelector(`[data-k="${focus}"]`))?.focus();
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]'), id = b?.dataset.id; if (!b) return;
    const act = { change: () => { st.open = 'main'; draw('change'); }, add: () => { st.open = 'add'; draw('add'); }, stay: () => { st.ask = false; draw('drop'); },
      drop: () => { st.open = ''; if (was.main) st.ask = true; else { setMain(''); st.open = 'main'; } draw('stay'); },
      keep: () => { st.helpers.push(id); draw('change'); }, out: () => { st.helpers = st.helpers.filter(x => x !== id); draw('add'); } }[b.dataset.k];
    act?.();
  });
  draw(); setTimeout(() => (pick || root.querySelector('[data-k="change"]'))?.focus(), 100);

  function save() {
    if (pick?.typed()) { say(HALF); pick.focus(true); return false; }
    const now = { main: main(), helpers: [...st.helpers] };
    if (now.main === was.main && now.helpers.join() === was.helpers.join()) { say('اختر من يحدّثها من القائمة'); return false; }
    const want = peopleDiff(store.full, card.id, was, now);
    if (!want) { say(PEOPLE_MOVED); return false; }   /* اختار زميل غيره وهذه النافذة مفتوحة */
    const with_ = now.helpers.map(id => nameOf(store, id)).join('، ');
    return setPeople(store, [{ card, want }], `${card.name}: ${now.main ? `يحدّثها ${nameOf(store, now.main)}` : 'بلا مسؤول عن التحديث'}${with_ ? `، ${now.main ? 'ومعه' : 'ويساعد فيها'} ${with_}` : ''}`, { after, onEmpty: offerStop(store, after) });
  }
}

/* ═══ «بطاقات {الاسم}» ═══ */
/* هل له ما يعدّله هنا: بطاقة واحدة على الأقل يكتب فيها */
export const canEditCards = (store) => cardItems(store.full).some(({ row }) => canWriteCard(store, row));
export async function cardsDialog(store, person, after) {
  await ready(store);
  const id = S(person.id), name = nm(person.name_ar), all = cardPicks(store.full, id);
  /* was: من كان على كل بطاقة حين فُتحت النافذة */
  const rows = all.filter(c => canWriteCard(store, c.item)).map(c => {
    const on = (store.full.card_people || []).filter(r => !r.deleted_at && S(r.item_id) === c.id && (store.full.individuals || []).some(p => S(p.id) === S(r.individual_id) && !p.deleted_at));
    return { card: c, was: { main: S(c.main?.id), helpers: on.filter(r => r.role !== 'main').map(r => S(r.individual_id)) }, mine: c.role, role: c.role, keep: true };
  }), outside = all.length - rows.length;
  openForm({ title: `بطاقات ${name}`, edit: true, confirm: save,
    intro: `<div class="plk" data-his>${hidden('picks')}<p class="plk-live" data-h="live" role="status" hidden></p><div data-h="cards"></div>${outside ? `<p class="plc-soft" data-h="outside">${count(outside, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة')} خارج صلاحيتك، فلا تُعدَّل هنا.</p>` : ''}<p class="plc-err" role="alert" data-h="err" hidden></p></div>` });
  const root = document.querySelector('#modal-body [data-his]'), at = (key) => root.querySelector(`[data-h="${key}"]`);
  const say = (t) => { at('err').textContent = t; at('err').hidden = !t; if (t) at('err').scrollIntoView({ block: 'nearest' }); };
  const line = (r, i) => {
    const c = r.card, other = r.was.main && r.was.main !== id ? nameOf(store, r.was.main) : '', on = !!r.role;
    const now = r.mine === 'main' ? 'يحدّثها الآن' : `${r.mine ? 'يساعد فيها الآن · ' : ''}${other ? `يحدّثها الآن ${other}` : 'بلا مسؤول عن التحديث'}`;
    const warn = r.mine === 'main' && r.role !== 'main' ? `ستبقى البطاقة بلا مسؤول${on ? '' : '، ولن تظهر في رابطه'}` : r.mine && !on ? 'لن تظهر في رابطه' : '';
    const opt = (v, t, sel) => `<option value="${v}"${sel ? ' selected' : ''}>${esc(t)}</option>`;
    return `<div class="plk-card" data-row="${attr(c.id)}"><label class="plc-check"><input type="checkbox" data-k="on" data-i="${i}"${on ? ' checked' : ''}><span><b>${esc(c.name)}</b><small>${esc(now)}</small></span></label>
      ${on ? `<select data-k="role" data-i="${i}" aria-label="${attr(`دوره في ${c.name}`)}">${opt('main', 'يحدّثها', r.role === 'main')}${opt('contributor', 'يساعد فيها', r.role !== 'main')}</select>` : ''}
      ${r.role === 'main' && other ? `<select class="plk-wide" data-k="keep" data-i="${i}" aria-label="${attr(`ماذا عن ${other} في ${c.name}؟`)}">${opt('1', `يبقى ${other} مساعداً`, r.keep)}${opt('', 'ترتفع من رابطه', !r.keep)}</select>` : ''}
      ${warn ? `<p class="plk-warn">${warn}</p>` : ''}</div>`;
  };
  const changed = () => rows.filter(r => r.role !== r.mine);
  const note = liveNote(store, () => showLive());
  function showLive() { const t = rows.some(r => r.role && !r.mine) ? note(id) : ''; at('live').textContent = t; at('live').hidden = !t; }
  const draw = (focus) => {
    const his = rows.filter(r => r.mine), part = (title, l) => (l.length ? `<fieldset class="plk-cards"><legend>${title}</legend>${l.map(r => line(r, rows.indexOf(r))).join('')}</fieldset>` : '');
    at('cards').innerHTML = part('بطاقاته الآن', his) + part(his.length ? 'بطاقات أخرى' : 'البطاقات', rows.filter(r => !r.mine)) || '<p class="plc-soft">لا بطاقة تملك تعديلها.</p>';
    showLive();
    put(root, 'picks', changed().map(r => `${r.card.id}:${r.role || ''}:${r.role === 'main' && r.keep ? 1 : ''}`).join());
    if (focus) root.querySelector(`[data-k="${focus[0]}"][data-i="${focus[1]}"]`)?.focus();
  };
  root.addEventListener('change', (e) => {
    const { k: key, i } = e.target.dataset, r = rows[i]; if (!r) return;
    if (key === 'on') r.role = e.target.checked ? r.mine || (r.was.main ? 'contributor' : 'main') : null;
    if (key === 'role') r.role = e.target.value;
    if (key === 'keep') r.keep = !!e.target.value;
    say(''); draw([key, i]);
  });
  draw(); setTimeout(() => root.querySelector('[data-k="on"]')?.focus(), 100);

  function save() {
    const { jobs, moved } = personJobs(store.full, id, rows);
    if (moved.length) { say(`تغيّر من يحدّث ${moved.map(c => c.name).join('، ')} وأنت هنا، فلم يُحفظ شيء. أغلق النافذة وراجعها`); return false; }
    const n = rows.filter(r => r.role).length;
    return setPeople(store, jobs, `بطاقات ${name}: ${n ? count(n, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة') : 'لا بطاقة'}${outside && isCardOwner(store) === false ? ' عندك' : ''}`, { after, onEmpty: offerStop(store, after) });
  }
}
