/**
 * components/card-links.js (خطة 2027): روابط البطاقات. تقرؤه «البطاقات» و«بطاقاته» في ملف الفرد، فالأفعال واحدة.
 *  - linkBarHtml / linkActs: حال الرابط وأزراره (انسخ، رابط جديد، أوقف). للمالك وحده.
 *  - linkFlow: «رابط لشخص» لأي أحد: من الموارد أو اسم جديد، ثم بطاقاته، ثم الرسالة.
 *  من يحدّث البطاقة وبطاقات الشخص في card-people.js، واختيار الشخص في person-picker.js.
 * الرمز لا يصل إلى هنا أبداً: النسخ كله في cards-actions.js.
 */
import { addDays, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { nameText as nm } from '../terms.js';
import { dayText } from '../card-rules.js';
import { LINK_DAYS, cardPicks, linkEnd, linkLine } from '../cards-model.js';
import { copyLink, flowKept, flowOpen, isCardOwner, keptToast, linksState, newFlow, newLink, sendLink, stopLink, undoFlow } from '../cards-actions.js';
import { confirm as confirmDialog, openForm } from './modal.js';
import { chosenHtml, personPicker } from './person-picker.js';
import { toastError, toastInfo } from './toast.js';

const S = (v) => (v == null ? '' : String(v));
/* mut: يغيّر شيئاً، فيختفي في «القيادة». «أعد المحاولة» قراءة */
export const btn = (a, label, { cls = '', data = {}, mut = true } = {}) => `<button type="button" class="btn ${cls}"${mut ? ' data-mut' : ''} data-a="${a}"${Object.entries(data).map(([k, v]) => ` data-${k}="${attr(S(v))}"`).join('')}>${esc(label)}</button>`;
export const chip = (tone, text) => `<span class="plc-chip" data-tone="${tone}">${esc(text)}</span>`;

/* حال الروابط كما قُرئت آخر مرة، بلا رمز. rows = null: لم تُقرأ بعد، وoff: تعذّرت قراءتها. وفي الحالين لا نقول «بلا رابط» */
export const links = { rows: null, off: false };
export async function loadLinks(store) {
  const l = await linksState(store), changed = links.off !== (l == null) || JSON.stringify(l) !== JSON.stringify(links.rows);
  links.off = l == null; links.rows = l;
  return changed;
}
export const linkOf = (id) => (links.rows || []).find(l => S(l.person_id) === S(id)) || null;

/* act: يملك أزراره. retry: زر «أعد المحاولة» هنا، أو في أعلى الصفحة إن كثرت الأسطر */
export function linkBarHtml(link, person, { act, today, primary = false, retry = false }) {
  if (links.off) return `<span class="plc-soft" data-link-off>${LINKS_OFF}</span>${retry ? `<div class="plc-acts">${btn('links-retry', 'أعد المحاولة', { mut: false })}</div>` : ''}`;
  if (!links.rows) return '<span class="plc-soft" data-link-wait>الرابط: جارٍ التحميل…</span>';
  const l = linkLine(link, today), d = { data: { p: person.id } }, live = l.key === 'live';
  return `<span class="plc-soft">الرابط: ${esc(l.text)}</span>${l.wrong ? chip('warn', 'قال: لست هذا الشخص') : ''}${act ? `<div class="plc-acts">${live ? btn('copy', 'انسخ الرسالة', { cls: primary ? 'primary' : '', ...d }) + btn('copy-link', 'انسخ الرابط', d) : ''}${btn('link-new', live ? 'رابط جديد' : 'أنشئ رابطاً', d)}${live ? btn('link-stop', 'أوقف الرابط', { cls: 'danger', ...d }) : ''}</div>` : ''}`;
}
export const LINKS_OFF = 'تعذّر تحميل الروابط';
/* بعد «أعد المحاولة»: إن بقي التعذّر قيل */
export const retryLinks = async (load) => { await load(); if (links.off) toastError(`${LINKS_OFF}. أعد المحاولة بعد قليل`); };
const badEnd = (v, today) => (!v || v < today || v > addDays(today, LINK_DAYS) ? `اختر يوماً خلال ${LINK_DAYS} يوم` : '');
/* after: بعد أي تغيّر في الرابط */
export const linkActs = (store, person, after) => {
  const today = riyadhToday();
  return {
    copy: () => copyLink(store, person, today), 'copy-link': () => copyLink(store, person, today, { message: false }),
    'link-new': () => openForm({ title: `رابط جديد: ${nm(person.name_ar)}`, intro: linkOf(person.id)?.state === 'live' ? 'الرابط القديم سيتوقف.' : '', fields: [{ name: 'until', label: 'يعمل حتى', type: 'date', value: linkEnd(today), required: true }], confirmLabel: 'أنشئ الرابط',
      confirm: (v) => { const e = badEnd(v.until, today); if (e) { toastError(e); return false; } return newLink(store, person, v.until, after).then(ok => { if (ok) dropUnfinished(person.id); return ok; }); } }),
    'link-stop': () => confirmDialog({ title: 'إيقاف الرابط', message: `يتوقف رابط ${nm(person.name_ar)} الآن. لا يرجع، ويمكنك إنشاء رابط جديد.`, confirmLabel: 'أوقف الرابط', danger: true, onConfirm: () => stopLink(store, person, after) }),
    'links-retry': () => retryLinks(after)
  };
};
/* لم تبق لهم بطاقة وروابطهم تعمل: سؤال واحد بأسمائهم. بعد إغلاق النافذة الحالية.
   وغير المالك لا يرى بطاقاتهم كلها، فلا يُقال إن الرابط سيُفتح فارغاً */
export const offerStop = (store, after) => (people) => {
  const one = people.length === 1, names = people.map(p => nm(p.name_ar)).join('، ');
  if (!isCardOwner(store)) { toastInfo(one ? `لم تبق لـ${names} بطاقة عندك، ورابطه يعمل. إيقافه للمالك.` : `لم تبق عندك بطاقة لهؤلاء، وروابطهم تعمل: ${names}. إيقافها للمالك.`); return; }
  setTimeout(() => document.querySelector('.modal[data-open="true"]') ? toastInfo(`لم تبق بطاقة لـ${names}، والرابط يعمل. أوقفه من «البطاقات».`)   /* لا سؤال فوق نافذة مفتوحة */
    : confirmDialog({ title: one ? 'رابط بلا بطاقات' : 'روابط بلا بطاقات', confirmLabel: one ? 'أوقف الرابط' : 'أوقف الروابط', cancelLabel: one ? 'اتركه' : 'اتركها', danger: true,
    message: one ? `لم تبق بطاقة لـ${names}، فرابطه سيُفتح فارغاً. توقفه؟` : `لم تبق بطاقة لهؤلاء، فروابطهم ستُفتح فارغة: ${names}. توقفها؟`, onConfirm: () => stopLink(store, people, after) }), 50);
};

/* ═══ «رابط لشخص» ═══ */
/* ما أُغلقت نافذته قبل إنشاء الرابط: الشخص ← { flow, toast }. يعيد ما فيها إن بقيت رسالتها، ويغلقها */
const unfinished = new Map();
function dropUnfinished(id) {
  const u = unfinished.get(S(id)); unfinished.delete(S(id));
  if (!u?.toast.isConnected || !flowOpen(u.flow)) return null;
  u.toast.remove(); return u.flow;
}
export async function linkFlow(store, after) {
  try { store.assertOnline('cards'); } catch (e) { toastError(e.message); return; }
  await loadLinks(store);
  if (links.off) { toastError('تعذّرت قراءة حال الروابط. أعد المحاولة'); return; }   /* وإلا ظُن رابطه العامل «بلا رابط» فأُوقف بلا قول */
  let busy = false, closed = false, left = null, done = false;
  const flow = newFlow(), stop = offerStop(store, after), today = riyadhToday(), st = { person: null, name: '', changing: false, renew: false, picks: new Map() }; let pick = null;
  const who = () => st.person || st.name, link = () => (st.person ? linkOf(st.person.id) : null), live = () => link()?.state === 'live';
  openForm({ title: 'رابط لشخص', intro: `<div class="plk" data-plk><div data-plk-who></div><div data-plk-cards></div><p class="plc-err" role="alert" data-plk-err hidden></p><div class="plk-kept" data-plk-kept></div></div>`, confirmLabel: 'أنشئ الرابط وانسخ الرسالة',
    fields: [{ name: 'until', label: 'يعمل حتى', type: 'date', value: linkEnd(today), required: true }], confirm: save, cancel: () => { closed = true; handOver(); } });
  const root = document.querySelector('[data-plk]'), at = (k) => root.querySelector(`[data-plk-${k}]`), until = document.querySelector('#modal-body [data-name="until"]').closest('.field');
  const shown = () => !closed && root.isConnected;   /* زر الحفظ مشترك بين النوافذ */
  const say = (t) => { const e = at('err'); e.textContent = t; e.hidden = !t; if (t) e.scrollIntoView({ block: 'nearest' }); };
  const drawWho = () => {
    const l = link();
    pick = null;
    at('who').innerHTML = `${who() ? `<div class="plk-one">${chosenHtml(store, st.person?.id, { name: st.name, note: 'جديد، يُضاف إلى الموارد' })}${flowOpen(flow) || st.changing ? '' : `<div class="plc-acts"><button type="button" class="btn plc-link" data-k="again">غيّره</button></div>`}</div>` : ''}
        ${live() && !st.changing ? `<p class="plc-soft">له رابط يعمل حتى ${esc(dayText(l.until))}، ويبقى كما هو.</p><label class="plc-check"><input type="checkbox" data-k="renew"${st.renew ? ' checked' : ''}> أنشئ رابطاً جديداً، والقديم يتوقف</label>` : ''}${!who() || st.changing ? '<div data-plk-found></div>' : ''}`;
    /* «غيّره» يفتح القائمة ويبقي من اختير حتى يُختار غيره */
    if (!who() || st.changing) pick = personPicker(at('found'), store, { hint: 'ليس في القائمة؟ اكتب اسمه لتضيفه.', q: st.changing ? st.name : '', onType: () => say(''), onNew: (name) => chosen(null, name),
      onPick: (id) => chosen(store.full.individuals.find(p => S(p.id) === id)), onBack: st.changing ? () => { st.changing = false; drawWho(); root.querySelector('[data-k="again"]')?.focus(); } : null });
    const keep = live() && !st.renew;
    until.hidden = keep; if (shown()) document.getElementById('modal-confirm').textContent = keep ? 'انسخ الرسالة' : 'أنشئ الرابط وانسخ الرسالة';
  };
  const drawCards = () => {
    if (!who()) { at('cards').innerHTML = ''; return; }
    at('cards').innerHTML = `<fieldset class="plk-cards"><legend>بطاقاته</legend>${cardPicks(store.full, st.person?.id ?? null).map(c => {
      const other = c.main && S(c.main.id) !== S(st.person?.id) ? nm(c.main.name_ar) : '', role = st.picks.get(c.id)?.role || c.role, on = !!role;
      const note = c.role === 'main' ? 'يحدّثها الآن' : `${c.role ? 'يساعد فيها الآن · ' : ''}${other ? `يحدّثها الآن ${other}` : 'بلا مسؤول عن التحديث'}`;
      return `<div class="plk-card"><label class="plc-check"><input type="checkbox" data-k="card" data-id="${attr(c.id)}"${on ? ' checked' : ''}${c.role ? ' disabled' : ''}><span><b>${esc(c.name)}</b><small>${esc(note)}</small></span></label>
        ${on && c.role !== 'main' ? `<select data-k="role" data-id="${attr(c.id)}" aria-label="${attr(`دوره في ${c.name}`)}"><option value="contributor"${role !== 'main' ? ' selected' : ''}>يساعد فيها</option><option value="main"${role === 'main' ? ' selected' : ''}>${other ? `يحدّثها بدل ${esc(other)}` : 'يحدّثها'}</option></select>` : ''}</div>`;
    }).join('')}</fieldset>`;
  };
  const chosen = (person, name = '') => { Object.assign(st, { person, name, changing: false, renew: false }); st.picks.clear(); say(''); drawWho(); drawCards(); root.querySelector('[data-k="card"]:not(:disabled)')?.focus(); };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    if (b.dataset.k === 'undo') undo();
    if (b.dataset.k === 'again') { st.changing = true; say(''); drawWho(); pick.focus(); }
  });
  root.addEventListener('change', (e) => {
    const { k, id } = e.target.dataset;
    if (k === 'renew') { st.renew = e.target.checked; drawWho(); root.querySelector('[data-k="renew"]').focus(); }
    const c = cardPicks(store.full).find(x => x.id === id), pick = (role) => st.picks.set(id, { role, main: S(c?.main?.id) });   /* main: من يحدّثها حين اختار */
    if (k === 'role') pick(e.target.value);
    if (k === 'card') { if (e.target.checked) pick(c.main ? 'contributor' : 'main'); else st.picks.delete(id); say(''); drawCards(); root.querySelector(`[data-k="card"][data-id="${CSS.escape(id)}"]`)?.focus(); }
  });
  /* ما حُفظ قبل الفشل: يُقال هنا مع «تراجع»، والشخص ثابت حتى تنجح المحاولة أو يُعاد كل شيء */
  const drawKept = () => { at('kept').innerHTML = flowOpen(flow) ? `<p>${esc(`${flowKept(flow)}.`)} أعد المحاولة، أو تراجع عمّا حُفظ.</p><button type="button" class="btn" data-k="undo">↶ تراجع</button>` : ''; };
  const redraw = () => { drawWho(); drawCards(); drawKept(); };
  drawWho(); setTimeout(() => pick?.focus(), 100);

  async function save(v) {
    const all = cardPicks(store.full, st.person?.id ?? null), picks = all.filter(c => st.picks.has(c.id) && st.picks.get(c.id).role !== c.role).map(c => ({ card: c, role: st.picks.get(c.id).role })), fresh = !live() || st.renew;
    const bad = !who() ? 'اختر الشخص من القائمة، أو أضفه إلى الموارد' : st.changing && pick?.typed() && pick.typed() !== st.name ? 'اختر الاسم من النتائج، أو امسح ما كتبته' : !picks.length && !all.some(c => c.role) ? 'اختر بطاقة واحدة على الأقل' : fresh ? badEnd(v.until, today) : '';
    say(bad); if (bad) return false;
    const moved = picks.filter(p => p.role === 'main' && S(p.card.main?.id) !== st.picks.get(p.card.id).main);
    if (moved.length) { for (const p of moved) st.picks.delete(p.card.id); drawCards(); say(`تغيّر من يحدّث ${moved.map(p => p.card.name).join('، ')} وأنت هنا. اختر من جديد`); return false; }
    st.changing = false; adopt(); lock(true);
    /* سؤال «أوقف رابطه؟» عمّن رُفع ينتظر إغلاق النافذة. وبعد «تراجع» من الرسالة يظهر فوراً */
    let r;
    try { r = await sendLink(store, { person: st.person, name: st.name, picks, until: fresh ? v.until : null, renew: live(), today, flow }, { undone: after, onEmpty: ask }); } finally { lock(false); }
    if (!r.ok) {
      if (!st.person && flow.made) { st.person = r.person; st.name = ''; }
      else if (st.person && !flowOpen(flow) && !store.full.individuals.some(p => S(p.id) === S(st.person.id) && !p.deleted_at)) { st.person = null; st.picks.clear(); }
      await after?.(); redraw(); say(`لم يُنشأ الرابط: ${r.error}`);
      if (closed) { toastError(`لم يُنشأ الرابط: ${r.error}`); handOver(); }
      else setTimeout(() => { if (shown() && document.activeElement === document.body) document.getElementById('modal-confirm').focus(); }, 0);
      return false;
    }
    done = true;
    await after?.();
    if (left && r.copied) stop(left);
    if (!r.copied) setTimeout(() => confirmDialog({ title: 'الرابط جاهز', message: `المتصفح لم يسمح بالنسخ. انسخ رسالة ${nm(r.person.name_ar)} من هنا.`, confirmLabel: 'انسخ الرسالة', cancelLabel: 'إغلاق', onConfirm: () => { copyLink(store, r.person, today).then(() => { if (left) stop(left); }); } }), 50);
    return !closed;   /* أُغلقت أثناء الحفظ: لا تُغلق نافذة غيرها */
  }
  /* له رسالة «ولم يُنشأ الرابط» باقية من نافذة سابقة: تُغلق، ويُكمل هذا الحفظ ما فيها، فيبقى «تراجع» واحد صحيح */
  function adopt() { const old = dropUnfinished(st.person?.id); if (old && !flowOpen(flow)) Object.assign(flow, old); }
  function ask(people) { if (busy || (!done && !closed)) left = people; else stop(people); }
  function lock(on) { busy = on; root.inert = on; if (shown()) document.getElementById('modal-confirm').disabled = on; }
  /* أُغلقت وبقي شيء محفوظ: رسالة واحدة تحمل «تراجع» */
  function handOver() { if (busy || done || !flowOpen(flow)) return; done = true; unfinished.set(S(st.person.id), { flow, toast: keptToast(store, flow, after, stop) }); if (left) stop(left); }
  async function undo() {
    if (busy) return;
    say(''); lock(true); at('kept').querySelector('button').textContent = 'جارٍ التراجع…';
    let bad = '', note = ''; const typed = flow.made?.name;
    try { note = await undoFlow(store, flow); } catch (e) { bad = `تعذّر التراجع: ${e?.message || e}`; }
    lock(false); left = null;
    if (!flow.made && st.person && !store.full.individuals.some(p => S(p.id) === S(st.person.id) && !p.deleted_at)) Object.assign(st, { person: null, name: typed || '' });   /* عاد اسماً يُضاف من جديد */
    await after?.(); redraw(); say(bad || note);
    if (closed) { if (bad || note) toastError(bad || note); handOver(); } else (!bad && pick ? pick : root.querySelector(bad ? '[data-k="undo"]' : '[data-k="again"]'))?.focus();
  }
}
