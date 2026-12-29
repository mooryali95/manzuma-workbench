/**
 * components/card-links.js (خطة 2027): روابط البطاقات ومن يحدّثها. تقرؤه «البطاقات» و«بطاقاته» في ملف الفرد، فالأفعال واحدة.
 *  - linkBarHtml / linkActs: حال الرابط وأزراره (انسخ، رابط جديد، أوقف). للمالك وحده.
 *  - linkFlow: «رابط لشخص» لأي أحد: من الموارد أو اسم جديد، ثم بطاقاته، ثم الرسالة.
 *  - peopleDialog: أساس البطاقة والمساهمون.
 * الرمز لا يصل إلى هنا أبداً: النسخ كله في cards-actions.js.
 */
import { addDays, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { nameText as nm } from '../terms.js';
import { dayText } from '../card-rules.js';
import { LINK_DAYS, cardPicks, findPeople, linkEnd, linkLine } from '../cards-model.js';
import { copyLink, isCardOwner, linksState, newLink, sendLink, setPeople, stopLink } from '../cards-actions.js';
import { confirm as confirmDialog, openForm } from './modal.js';
import { toastError, toastInfo } from './toast.js';

const S = (v) => (v == null ? '' : String(v));
export const btn = (a, label, { cls = '', data = {} } = {}) => `<button type="button" class="btn ${cls}" data-mut data-a="${a}"${Object.entries(data).map(([k, v]) => ` data-${k}="${attr(S(v))}"`).join('')}>${esc(label)}</button>`;
export const chip = (tone, text) => `<span class="plc-chip" data-tone="${tone}">${esc(text)}</span>`;

/* حال الروابط كما قُرئت آخر مرة، بلا رمز. off: تعذّرت قراءتها */
export const links = { rows: null, off: false };
export async function loadLinks(store) {
  const l = await linksState(store), changed = JSON.stringify(l) !== JSON.stringify(links.rows);
  links.off = l == null; links.rows = l;
  return changed;
}
export const linkOf = (id) => (links.rows || []).find(l => S(l.person_id) === S(id)) || null;

export function linkBarHtml(link, person, { act, today, primary = false }) {
  const l = linkLine(link, today), d = { data: { p: person.id } }, live = l.key === 'live';
  return `<span class="plc-soft">الرابط: ${esc(l.text)}</span>${l.wrong ? chip('warn', 'قال: لست هذا الشخص') : ''}${act ? `<div class="plc-acts">${live ? btn('copy', 'انسخ الرسالة', { cls: primary ? 'primary' : '', ...d }) + btn('copy-link', 'انسخ الرابط', d) : ''}${btn('link-new', 'رابط جديد', d)}${live ? btn('link-stop', 'أوقف الرابط', { cls: 'danger', ...d }) : ''}</div>` : ''}`;
}
const badEnd = (v, today) => (!v || v < today || v > addDays(today, LINK_DAYS) ? `اختر يوماً خلال ${LINK_DAYS} يوم` : '');
/* after: بعد أي تغيّر في الرابط */
export const linkActs = (store, person, after) => {
  const today = riyadhToday();
  return {
    copy: () => copyLink(store, person, today), 'copy-link': () => copyLink(store, person, today, { message: false }),
    'link-new': () => openForm({ title: `رابط جديد: ${nm(person.name_ar)}`, intro: 'الرابط القديم سيتوقف.', fields: [{ name: 'until', label: 'يعمل حتى', type: 'date', value: linkEnd(today), required: true }], confirmLabel: 'أنشئ الرابط',
      confirm: (v) => { const e = badEnd(v.until, today); if (e) { toastError(e); return false; } newLink(store, person, v.until, after); } }),
    'link-stop': () => confirmDialog({ title: 'إيقاف الرابط', message: `يتوقف رابط ${nm(person.name_ar)} الآن. لا يرجع، ويمكنك إنشاء رابط جديد.`, confirmLabel: 'أوقف الرابط', danger: true, onConfirm: () => { stopLink(store, person, after); } })
  };
};
/* لم تبق له بطاقة ورابطه يعمل. بعد إغلاق النافذة الحالية */
export const offerStop = (store, after) => (people) => {
  const p = people[0], name = nm(p.name_ar), text = `لم تبق بطاقة لـ${name}، فرابطه سيُفتح فارغاً.`;
  if (!isCardOwner(store)) { toastInfo(`${text} إيقافه للمالك.`); return; }
  setTimeout(() => confirmDialog({ title: 'رابط بلا بطاقات', message: `${text} توقفه؟`, confirmLabel: 'أوقف الرابط', cancelLabel: 'اتركه', danger: true, onConfirm: () => { stopLink(store, p, after); } }), 50);
};

/* ═══ من يحدّث البطاقة ═══ */
export const peopleOptions = (full, first = 'اختر…') => [{ value: '', label: first }, ...(full.individuals || []).filter(p => !p.deleted_at).map(p => ({ value: S(p.id), label: nm(p.name_ar) + (p.job_title ? ` · ${p.job_title}` : '') })).sort((a, b) => a.label.localeCompare(b.label, 'ar'))];
export function peopleDialog(store, card, after) {
  const main = S(card.main?.id), helpers = card.contributors.map(p => S(p.id));
  openForm({ title: `من يحدّث ${card.name}؟`, edit: true, intro: '<p class="plc-dlg">من ترفعه لا تظهر هذه البطاقة في رابطه.</p>',
    fields: [{ name: 'main', label: 'الأساس', type: 'select', value: main, options: peopleOptions(store.full, 'بلا مسؤول') },
      ...(helpers.length ? [{ name: 'keep', label: 'المساهمون (أزل العلامة لرفعه)', type: 'checks', rows: true, value: helpers, options: card.contributors.map(p => ({ value: S(p.id), label: nm(p.name_ar) })) }] : []),
      { name: 'add', label: 'أضف مساهماً (اختياري)', type: 'select', value: '', options: peopleOptions(store.full) }],
    confirm: (v) => {
      const want = new Map([...(v.keep || []), v.add].filter(Boolean).map(id => [S(id), 'contributor']));
      if (v.main) want.set(S(v.main), 'main');
      return setPeople(store, [{ card, want }], `حُفظ من يحدّث ${card.name}`, { after, onEmpty: offerStop(store, after) });
    } });
}

/* ═══ «رابط لشخص» ═══ */
export async function linkFlow(store, after) {
  try { store.assertOnline('cards'); } catch (e) { toastError(e.message); return; }
  await loadLinks(store);
  const today = riyadhToday(), st = { q: '', person: null, name: '', renew: false, picks: new Map() };
  const who = () => st.person || st.name, link = () => (st.person ? linkOf(st.person.id) : null), live = () => link()?.state === 'live';
  openForm({ title: 'رابط لشخص', intro: `<div class="plk" data-plk><div data-plk-who></div><div data-plk-cards></div><p class="plc-err" role="alert" data-plk-err hidden></p></div>`, confirmLabel: 'أنشئ الرابط وانسخ الرسالة',
    fields: [{ name: 'until', label: 'يعمل حتى', type: 'date', value: linkEnd(today), required: true }], confirm: save });
  const root = document.querySelector('[data-plk]'), at = (k) => root.querySelector(`[data-plk-${k}]`), until = document.querySelector('#modal-body [data-name="until"]').closest('.field');
  const say = (t) => { const e = at('err'); e.textContent = t; e.hidden = !t; if (t) e.scrollIntoView({ block: 'nearest' }); };
  const option = (p, note) => `<li><button type="button" class="btn" data-k="pick" data-id="${attr(p.id)}"><b>${esc(nm(p.label))}</b>${note ? ` <small>${esc(note)}</small>` : ''}</button></li>`;
  const found = () => {
    const r = findPeople(store.full, st.q), t = st.q.trim();
    if (t.length < 2) return '';
    return `${r.similar.length ? `<p class="plc-soft">في الموارد اسم مشابه. هل هو نفسه؟</p><ul>${r.similar.map(p => option(p, p.job || p.why)).join('')}</ul>` : ''}${r.others.length ? `<ul>${r.others.map(p => option(p, p.job)).join('')}</ul>` : ''}
      <button type="button" class="btn plc-link" data-k="new">${r.similar.length ? `ليس أحدهم. أضف «${esc(t)}» شخصاً جديداً` : `＋ أضف «${esc(t)}» إلى الموارد`}</button>`;
  };
  const drawWho = () => {
    const l = link();
    at('who').innerHTML = who() ? `<p class="plk-who"><b>${esc(st.person ? nm(st.person.name_ar) : st.name)}</b>${st.person ? '' : ' <small>جديد، يُضاف إلى الموارد</small>'} <button type="button" class="btn plc-link" data-k="again">غيّره</button></p>
        ${live() ? `<p class="plc-soft">له رابط يعمل حتى ${esc(dayText(l.until))}، ويبقى كما هو.</p><label class="plc-check"><input type="checkbox" data-k="renew"${st.renew ? ' checked' : ''}> أنشئ رابطاً جديداً، والقديم يتوقف</label>` : ''}`
      : `<label for="plk-q">الشخص</label><input type="text" id="plk-q" maxlength="80" autocomplete="off" placeholder="ابحث في الموارد أو اكتب اسماً جديداً" value="${attr(st.q)}"><div data-plk-found aria-live="polite">${found()}</div>`;
    const keep = live() && !st.renew;
    until.hidden = keep; document.getElementById('modal-confirm').textContent = keep ? 'انسخ الرسالة' : 'أنشئ الرابط وانسخ الرسالة';
  };
  const drawCards = () => {
    if (!who()) { at('cards').innerHTML = ''; return; }
    at('cards').innerHTML = `<fieldset class="plk-cards"><legend>بطاقاته</legend>${cardPicks(store.full, st.person?.id ?? null).map(c => {
      const other = c.main && S(c.main.id) !== S(st.person?.id) ? nm(c.main.name_ar) : '', role = st.picks.get(c.id) || c.role, on = !!role;
      const note = c.role === 'main' ? 'هو أساسها الآن' : `${c.role ? 'مساهم فيها الآن · ' : ''}${other ? `الأساس: ${other}` : 'بلا أساس'}`;
      return `<div class="plk-card"><label class="plc-check"><input type="checkbox" data-k="card" data-id="${attr(c.id)}"${on ? ' checked' : ''}${c.role ? ' disabled' : ''}><span>${esc(c.name)}<small>${esc(note)}</small></span></label>
        ${on && c.role !== 'main' ? `<select data-k="role" data-id="${attr(c.id)}" aria-label="${attr(`دوره في ${c.name}`)}"><option value="contributor"${role !== 'main' ? ' selected' : ''}>مساهم</option><option value="main"${role === 'main' ? ' selected' : ''}>${other ? `أساس بدل ${esc(other)}` : 'أساس'}</option></select>` : ''}</div>`;
    }).join('')}</fieldset>`;
  };
  const chosen = (person, name = '') => { Object.assign(st, { person, name, renew: false }); st.picks.clear(); say(''); drawWho(); drawCards(); root.querySelector('[data-k="card"]:not(:disabled)')?.focus(); };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    if (b.dataset.k === 'pick') chosen(store.full.individuals.find(p => S(p.id) === b.dataset.id));
    if (b.dataset.k === 'new') chosen(null, st.q.trim());
    if (b.dataset.k === 'again') { chosen(null); root.querySelector('#plk-q').focus(); }
  });
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'plk-q') { e.preventDefault(); e.stopPropagation(); } });   /* لا يحفظ النافذة قبل الاختيار */
  root.addEventListener('input', (e) => { if (e.target.id === 'plk-q') { st.q = e.target.value; at('found').innerHTML = found(); } });
  root.addEventListener('change', (e) => {
    const { k, id } = e.target.dataset;
    if (k === 'renew') { st.renew = e.target.checked; drawWho(); root.querySelector('[data-k="renew"]').focus(); }
    if (k === 'role') st.picks.set(id, e.target.value);
    if (k === 'card') { const c = cardPicks(store.full).find(x => x.id === id); if (e.target.checked) st.picks.set(id, c.main ? 'contributor' : 'main'); else st.picks.delete(id); say(''); drawCards(); root.querySelector(`[data-k="card"][data-id="${CSS.escape(id)}"]`)?.focus(); }
  });
  drawWho(); setTimeout(() => root.querySelector('#plk-q')?.focus(), 100);

  async function save(v) {
    const all = cardPicks(store.full, st.person?.id ?? null), picks = all.filter(c => st.picks.has(c.id) && st.picks.get(c.id) !== c.role).map(c => ({ card: c, role: st.picks.get(c.id) })), fresh = !live() || st.renew;
    const bad = !who() ? 'اختر الشخص من القائمة، أو أضفه إلى الموارد' : !picks.length && !all.some(c => c.role) ? 'اختر بطاقة واحدة على الأقل' : fresh ? badEnd(v.until, today) : '';
    say(bad); if (bad) return false;
    /* النافذة مفتوحة الآن: سؤال «أوقف رابطه؟» عمّن رُفع ينتظر إغلاقها. وبعد «تراجع» يظهر فوراً */
    let open = true, left = null; const stop = offerStop(store, after);
    const r = await sendLink(store, { person: st.person, name: st.name, picks, until: fresh ? v.until : null, today }, { onEmpty: (p) => { if (open) left = p; else stop(p); } });
    open = false;
    if (!r.ok) { if (r.person && !st.person) { st.person = r.person; st.name = ''; drawWho(); drawCards(); } await after?.(); return false; }
    await after?.();
    if (left && r.copied) stop(left);
    if (!r.copied) setTimeout(() => confirmDialog({ title: 'الرابط جاهز', message: `المتصفح لم يسمح بالنسخ. انسخ رسالة ${nm(r.person.name_ar)} من هنا.`, confirmLabel: 'انسخ الرسالة', cancelLabel: 'إغلاق', onConfirm: () => { copyLink(store, r.person, today).then(() => { if (left) stop(left); }); } }), 50);
    return true;
  }
}
