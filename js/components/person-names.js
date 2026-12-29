/**
 * components/person-names.js (v6_116): سؤال الاسم («ورد «أبو أحمد»، هل هو سالم؟») حيث يظهر:
 * قائمة «أسماء بلا مورد» (#workshops?sub=names)، وبطاقة الاجتماع المستورد، واعتماد بطاقة شخص في ورشة؛ وتبويب «الاجتماعات» في ملف الفرد.
 * النموذج في person-names-model.js، والأفعال في person-names-actions.js. للمالك وحده، و«القيادة» قراءة.
 */
import { nameGroups, candidates, whyOf, labelOf, withoutTitle, personKey, tasksToMove, profileMeetings, WORK_STATE } from '../person-names-model.js';
import { namesNow, namesPhase, nameBuckets, ensureNames, linkName, newPersonForName, ignoreName, restoreName, unlinkName, unlinkPreview, eventsText, decisionOf } from '../person-names-actions.js';
import { councilOfTask } from '../task-share.js';
import { dupsOf } from '../resources-model.js';
import { openForm, close as closeModal } from './modal.js';
import { confirmDiff } from './impact-dialog.js';
import { toastError } from './toast.js';
import { afterIfSame } from './undo.js';
import { isLeadView, editInOpsHtml } from './hub-tabs.js';
import { dualDate } from '../dates.js';
import { fixCouncilName, nameText as nm } from '../terms.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const S = (v) => (v == null ? '' : String(v));
const SHOWN = 3;
export const NAMES_HREF = '#workshops?sub=names';
export const NAMES_SETUP = 'لربط الأسماء بالموارد طبّق ترحيل <code>v6_116_person_names.sql</code> ثم أعد التحميل.';
/* ما فتحه المالك وما أزال علامته يبقى بعد إعادة الرسم */
const ui = { more: new Set(), off: new Set(), skip: new Set(), folds: new Set() };
const evId = (x) => `${x.ek}|${x.key}`;
const nameOf = (p) => nm(p.name_ar || '');

/* ─── السؤال ─── */
const visible = (g) => (ui.more.has(g.key) ? g.entries : g.entries.slice(0, SHOWN));
const ticked = (g) => visible(g).filter(x => visible(g).length === 1 || !ui.off.has(evId(x)));
const nText = (g) => (visible(g).length > 1 ? ` <span data-pn-n>(${ticked(g).length})</span>` : '');
function factsText(x) {
  const w = x.work.map(k => k.text).filter(Boolean);
  return [...x.facts].map(f => (f === 'أُسند إليه' && w.length ? `${f}: ${w.slice(0, 2).join('، ')}${w.length > 2 ? '…' : ''}` : f)).join(' · ');
}
/* مجلس يرى مهمة ستنتقل يقرأ اسم من يُختار: يُقال قبل النقر */
function councilLine(store, tasks) {
  const ids = tasks.map(t => councilOfTask(store.full, t)).filter(id => id != null), names = [...new Set(ids.map(id => fixCouncilName((store.full.councils || []).find(c => S(c.id) === S(id))?.name_ar) || 'مجلس لا يظهر لك'))];
  return ids.length ? `${ids.length === 1 ? 'مهمة منها يراها' : 'مهام منها يراها'} ${names.map(n => `«${n}»`).join(' و')}: سيظهر لهم اسم من تختاره.` : '';
}
/* المهام التي سينقلها الجواب: مهمة واحدة بلا مربع تنتقل دائماً */
const going = (tasks, lead) => (tasks.length > 1 && !lead ? tasks.filter(t => !ui.skip.has(S(t.id))) : tasks);
function eventHtml(store, g, x, { lead, only }) {
  const tasks = tasksToMove(store.full, x, store.myUserId), many = visible(g).length > 1, line = councilLine(store, going(tasks, lead));
  return `<li class="pn-ev" data-pn-event="${attr(x.ek)}">
    ${many && !lead ? `<label class="wp-tick"><input type="checkbox" data-pn-ev="${attr(evId(x))}"${ui.off.has(evId(x)) ? '' : ' checked'} aria-label="${attr(`يشمل الجواب: ${x.title}`)}"></label>` : ''}
    <div class="pn-ev-main">${only ? '' : `<a class="pn-ev-t" href="${attr(x.event.href)}">${esc(nm(x.title) || 'اجتماع بلا عنوان')}</a>`}
      <small>${esc([only || !x.date ? '' : dualDate(x.date), factsText(x)].filter(Boolean).join(' · '))}</small>
      ${tasks.length > 1 && !lead ? `<ul class="pn-tasks" aria-label="المهام التي تنتقل">${tasks.map(t => `<li><label><input type="checkbox" data-pn-task="${attr(t.id)}"${ui.skip.has(S(t.id)) ? '' : ' checked'}> ${esc(t.title || 'بلا عنوان')}</label></li>`).join('')}</ul>` : ''}
      ${x.work.some(w => w.two) ? '<small class="pn-warn">تكليف باسمين، اختر منفّذه من المهمة نفسها.</small>' : ''}
      ${councilLine(store, tasks) ? `<small class="pn-warn" data-pn-council${line ? '' : ' hidden'}>${esc(line)}</small>` : ''}</div></li>`;
}
const them = (n) => (n === 1 ? 'ه' : n === 2 ? 'هما' : 'ها');
const sentence = (g) => (g.kind === 'org' ? `«${g.heard}»` : g.people.length === 1 ? `ورد «${g.heard}»، هل هو ${nameOf(g.people[0])}؟` : `ورد «${g.heard}»، من هو؟`);
const why = (g, p) => whyOf(g.heard, p, g);
function answersHtml(g, people, { ignore = true, n = '' } = {}) {
  const b = (act, label, cls = '', data = '') => `<button type="button" class="btn${cls}" data-mut data-pn-act="${act}"${data}>${label}</button>`;
  if (g.kind === 'org') return b('other', 'هذا فرد…');
  const one = g.people.length === 1 ? g.people[0] : null, shown = g.people.slice(0, 3);
  const who = one ? b('pick', `نعم، هو${n}`, ' primary', ` data-person="${attr(one.id)}"`)
    : shown.map(p => b('pick', `<span>${esc(nm(labelOf(p, people)))}${n}</span><small>${esc(why(g, p))}</small>`, ' pn-who', ` data-person="${attr(p.id)}"`)).join('');
  return `${who}${b('other', 'شخص آخر…', g.people.length ? '' : ' primary')}${b('new', 'مورد جديد…')}${ignore ? b('ignore', `تجاهل${n}`) : ''}`;
}
export function questionHtml(store, g, people, { lead = false, only = false, level = 3 } = {}) {
  const rest = g.entries.length - visible(g).length;
  return `<article class="pn-card" data-pn="${attr(g.key)}">
    <div class="pn-q"><h${level} class="pn-h" tabindex="-1" data-pn-h="${attr(only ? evId(g.entries[0]) : g.key)}">${esc(sentence(g))}</h${level}>${g.kind !== 'org' && g.people.length === 1 ? `<span class="pn-why">${esc(why(g, g.people[0]))}</span>` : ''}</div>
    <ul class="pn-evs">${visible(g).map(x => eventHtml(store, g, x, { lead, only })).join('')}</ul>
    ${rest ? `<p class="pn-rest">وورد أيضاً في ${esc(eventsText(g.entries.slice(SHOWN).map(x => x.event)))}: لا يشمل${them(rest)} الجواب. <button type="button" class="wp-link" data-pn-more>اعرض${them(rest)}</button></p>` : ''}
    ${lead ? '' : `<div class="pn-acts">${answersHtml(g, people, { n: nText(g) })}</div>`}
  </article>`;
}

/* ─── نموذجا «شخص آخر…» و«مورد جديد…» ─── */
function otherForm(g, people, onPick, confirmLabel = 'اربط') {
  if (!people.length) { toastError('لا أفراد في الموارد بعد.'); return; }
  const first = g.people || [], rest = people.filter(p => !first.includes(p)).sort((a, b) => S(a.name_ar).localeCompare(S(b.name_ar), 'ar'));
  openForm({ title: `من هو «${g.heard}»؟`, confirmLabel,
    fields: [{ name: 'who', label: 'الفرد', type: 'select', required: true, value: '', options: [{ value: '', label: 'اختر…' }, ...[...first, ...rest].map(p => ({ value: S(p.id), label: labelOf(p, people) }))] }],
    confirm: (d) => { onPick(d.who); } });
}
function newForm(store, g, people, onNew, onPick, confirmLabel = 'أضفه واربط') {
  openForm({ title: 'مورد جديد', confirmLabel,
    fields: [{ name: 'name', label: 'الاسم', required: true, value: withoutTitle(g.heard), help: 'يُضاف خارجياً. غيّر انتماءه من ملفه متى شئت.' }],
    confirm: (d) => { onNew(d.name); } });
  const inp = document.querySelector('#modal-body [data-name="name"]'), host = document.createElement('div');
  if (!inp) return;
  host.className = 'pn-dups'; host.setAttribute('aria-live', 'polite');
  inp.closest('.field').after(host);
  const look = () => {
    const name = inp.value.trim(), key = personKey(name), hits = name ? [...new Set([...dupsOf(people, { id: '', name_ar: name }), ...people.filter(p => personKey(p.name_ar) === key)])] : [];
    host.innerHTML = hits.map(p => `<p>يوجد «${esc(nm(labelOf(p, people)))}» في الموارد. اختره بدل التكرار؟ <button type="button" class="btn sm" data-pn-dup="${attr(p.id)}">اختره</button></p>`).join('');
  };
  inp.addEventListener('input', look); look();
  host.addEventListener('click', (e) => { const b = e.target.closest('[data-pn-dup]'); if (b) { closeModal(); onPick(b.dataset.pnDup); } });
}

/* ─── الربط بالأحداث ─── */
let busy = false;
/* بعد الجواب يذهب زره: ينتقل التركيز إلى ما حل محله في المكان نفسه (within: محدد المكان، item: ما يُعدّ فيه، none: إن لم يبق شيء).
   الصفحة تُعاد لاحقاً أحياناً، فيُنتظر اختفاء ما كان مرسوماً. ولا يُنزع التركيز من موضع اختاره المالك */
export function keepPlace(el, { within, item, focus = item, none }) {
  const spot = () => document.querySelector(within), i = [...(spot()?.querySelectorAll(item) || [])].findIndex(x => x === el || x.contains(el));
  return (again) => {
    const was = spot()?.firstElementChild;
    again();
    const go = (n) => {
      if (was?.isConnected && n) { requestAnimationFrame(() => go(n - 1)); return; }
      const on = document.activeElement;
      if (on && on !== document.body) return;
      const now = [...(spot()?.querySelectorAll(item) || [])], x = now[Math.min(Math.max(i, 0), now.length - 1)];
      ((x && (x.matches(focus) ? x : x.querySelector(focus))) || document.querySelector(none))?.focus({ preventScroll: true });
    };
    requestAnimationFrame(() => go(60));
  };
}
function placeOf(b) {
  const mi = b.closest('[data-mi-card]'), fold = b.closest('[data-pn-fold]');
  if (mi) { const card = `[data-mi-card="${CSS.escape(mi.dataset.miCard)}"]`; return keepPlace(b, { within: card, item: '[data-pn]', focus: '.pn-h', none: `${card} h5` }); }
  const within = fold ? `[data-pn-fold="${fold.dataset.pnFold}"]` : '[data-pn-open]';
  return keepPlace(b, { within, item: '[data-pn], [data-pn-off]', focus: '.pn-h, [data-pn-back]', none: fold ? '[data-pn-open] .pn-h, .pn-none' : '.pn-none, [data-pn-fold] summary' });
}
export function bindQuestions(root, store, groups, people, again) {
  const find = (el) => { const c = el.closest('[data-pn]'); return groups.find(g => g.key === c?.dataset.pn); };
  root.querySelectorAll('[data-pn-more]').forEach(b => b.addEventListener('click', () => { const g = find(b); const back = placeOf(b); ui.more.add(g.key); back(again); }));
  root.querySelectorAll('[data-pn-ev]').forEach(i => i.addEventListener('change', () => {
    i.checked ? ui.off.delete(i.dataset.pnEv) : ui.off.add(i.dataset.pnEv);
    const g = find(i), n = ticked(g).length, c = i.closest('[data-pn]');
    c.querySelectorAll('[data-pn-n]').forEach(s => { s.textContent = `(${n})`; });
    c.querySelectorAll('[data-pn-act]').forEach(b => { b.disabled = !n; });
  }));
  root.querySelectorAll('[data-pn] [data-pn-act]').forEach(b => { b.disabled = !ticked(find(b)).length; });
  root.querySelectorAll('[data-pn-task]').forEach(i => i.addEventListener('change', () => { 
    i.checked ? ui.skip.delete(i.dataset.pnTask) : ui.skip.add(i.dataset.pnTask);
    const ev = i.closest('[data-pn-event]'), says = ev.querySelector('[data-pn-council]'), x = find(i)?.entries.find(e => e.ek === ev.dataset.pnEvent);
    if (says && x) { const line = councilLine(store, going(tasksToMove(store.full, x, store.myUserId), false)); says.textContent = line; says.hidden = !line; }
  }));
  root.querySelectorAll('[data-pn-act]').forEach(b => b.addEventListener('click', () => {
    const g = find(b), act = b.dataset.pnAct;
    if (!g || busy) return;
    try { store.assertOnline('names'); } catch (e) { toastError(e.message); return; }
    /* ما على الشاشة وحده: علامة أزيلت من قبل ولم يعد مربعها ظاهراً لا تترك مهمة وراءها */
    const skip = [...b.closest('[data-pn]').querySelectorAll('[data-pn-task]:not(:checked)')].map(i => i.dataset.pnTask), back = placeOf(b);
    const refs = ticked(g).map(x => ({ ek: x.ek, key: x.key, was: decisionOf(x) })), opts = { heard: g.heard, skip, after: () => back(again) };
    const run = async (fn) => { if (busy) return; busy = true; try { await fn(); } finally { busy = false; } };
    const pick = (id) => run(() => linkName(store, refs, id, opts));
    if (act === 'pick') return pick(b.dataset.person);
    if (act === 'ignore') return run(() => ignoreName(store, refs, opts));
    if (act === 'other') return otherForm(g, people, (id) => { pick(id); });
    if (act === 'new') return newForm(store, g, people, (name) => { run(() => newPersonForName(store, refs, name, opts)); }, pick);
  }));
}

/* ─── القائمة ─── */
const PHASE = { loading: 'جارٍ التحميل…', offline: 'أسماء الاجتماعات تُقرأ مع الاتصال.', denied: 'أسماء الاجتماعات والورش للمالك وحده.' };
export function phaseHtml(store) {
  const p = namesPhase(store);
  return p === 'off' ? `<div class="tk-setup" data-names="off">${NAMES_SETUP}</div>`
    : p === 'error' ? '<div class="tk-empty" data-names="error">تعذّرت القراءة. أعد المحاولة. <button type="button" class="btn sm" data-names-retry>أعد المحاولة</button></div>'
    : `<div class="tk-empty" data-names="${p}" role="status">${PHASE[p] || ''}</div>`;
}
export function bindRetry(root, store, again) {
  root.querySelector('[data-names-retry]')?.addEventListener('click', async (e) => { e.currentTarget.disabled = true; await ensureNames(store, { fresh: true }); again(); });
}
export function renderNamesPanel(panel, store, again) {
  const now = namesNow(store), lead = isLeadView();
  if (!now) { panel.innerHTML = phaseHtml(store); bindRetry(panel, store, again); return; }
  const { open, orgs, ignored } = nameBuckets(now), people = now.people;
  const fold = (key, title, n, body) => (n ? `<details class="wp-fold pn-fold" data-pn-fold="${key}"${ui.folds.has(key) ? ' open' : ''}><summary>${title} (${n})</summary>${body}</details>` : '');
  panel.innerHTML = `<div class="pn-top"><p class="tk-sub pn-lead">أسماء وردت في اجتماعاتك المستوردة وورشك. لا يُربط اسم بأحد إلا باختيارك.</p>${open.length + orgs.length + ignored.length ? editInOpsHtml(true, 'btn', '✎ أجب في التشغيل') : ''}</div>
    ${open.length ? `<div class="pn-list" data-pn-open>${open.map(g => questionHtml(store, g, people, { lead })).join('')}</div>`
      : '<p class="tk-empty pn-none" data-names="none" tabindex="-1">لا أسماء تنتظرك. تظهر هنا أسماء الاجتماعات بعد استيرادها.</p>'}
    ${fold('orgs', 'جهات وليست أفراداً', orgs.length, `<div class="pn-list">${orgs.map(g => questionHtml(store, g, people, { lead })).join('')}</div>`)}
    ${fold('ignored', 'المتجاهَلة', ignored.length, `<ul class="wp-list">${ignored.map(g => `<li class="wp-row" data-pn-off="${attr(g.key)}"><span class="wp-main"><span class="wp-name">${esc(g.heard)}</span><small>${esc(eventsText(g.entries.map(x => x.event)))}</small></span>${lead ? '' : `<button type="button" class="btn" data-mut data-pn-back="${attr(g.key)}">أرجِع</button>`}</li>`).join('')}</ul>`)}`;
  bindQuestions(panel, store, [...open, ...orgs], people, again);
  panel.querySelectorAll('[data-pn-fold]').forEach(d => d.addEventListener('toggle', () => { d.open ? ui.folds.add(d.dataset.pnFold) : ui.folds.delete(d.dataset.pnFold); }));
  panel.querySelectorAll('[data-pn-back]').forEach(b => b.addEventListener('click', async () => {
    const g = ignored.find(x => x.key === b.dataset.pnBack);
    const back = placeOf(b);
    b.disabled = true;
    await restoreName(store, g.key, { heard: g.heard, after: () => back(again) });
  }));
}

/* ─── في بطاقة الاجتماع المستورد: أسماؤه التي تنتظر ─── */
const groupsOf = (now, ek) => { const b = nameGroups(now.entries.filter(x => x.ek === ek), now.people); return b.open; };
export function miNamesHtml(store, now, r) {
  const open = now ? groupsOf(now, `mi:${r.id}`) : [];
  return open.length ? `<section class="pn-block" data-mi="names"><h6>من هؤلاء؟</h6>${open.map(g => questionHtml(store, g, now.people, { lead: isLeadView(), only: true, level: 6 })).join('')}</section>` : '';
}
export function bindMiNames(panel, store, now, again) {
  if (!now) return;
  panel.querySelectorAll('[data-mi="names"]').forEach(box => bindQuestions(box, store, groupsOf(now, `mi:${box.closest('[data-mi-card]').dataset.miCard}`), now.people, again));
}

/* ─── اعتماد بطاقة شخص في ورشة: السؤال نفسه، وجوابه هو الاعتماد ─── null: أُلغي */
export function askCardPerson(store, { x, now }, card) {
  const stored = card.match?.kind === 'individual' && !card.match.none ? [S(card.match.id)] : [], cards = [...new Set([...stored, ...x.cardPeople])];
  const g = { key: x.key, heard: x.heard, kind: 'person', entries: [x], known: x.known, cards, people: candidates(x.heard, now.people, [...cards, ...x.known]).people };
  const tasks = tasksToMove(store.full, x, store.myUserId), line = councilLine(store, tasks);
  return new Promise((resolve) => {
    let next = null;
    openForm({ title: 'اعتماد شخص من الورشة', confirm: () => false, cancel: () => { ok.hidden = false; next ? setTimeout(next, 60) : resolve(null); },
      intro: `<div class="pn-card pn-ask" data-pn-ask><div class="pn-q"><p class="pn-h">${esc(sentence(g))}</p>${g.people.length === 1 ? `<span class="pn-why">${esc(why(g, g.people[0]))}</span>` : ''}</div>
        <p class="muted">تُعتمد البطاقة ويُربط الاسم بمن تختاره${tasks.length ? '، وتنتقل إليه مهامه المعتمدة من هنا' : ''}.</p>${line ? `<p class="pn-warn">${esc(line)}</p>` : ''}
        <div class="pn-acts">${answersHtml(g, now.people, { ignore: false })}</div></div>` });
    const ok = document.querySelector('#modal-confirm');
    ok.hidden = true;   /* الجواب زر من الأزرار أعلاه؛ يعود الزر عند الإغلاق */
    setTimeout(() => document.querySelector('[data-pn-ask] button')?.focus(), 100);   /* لا حقل فيها: أول جواب، فلوحة المفاتيح تعمل */
    document.querySelector('[data-pn-ask]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pn-act]');
      if (!b) return;
      const done = (pick) => resolve(pick), asked = { ...g, heard: x.heard };
      next = b.dataset.pnAct === 'pick' ? () => done({ personId: b.dataset.person })
        : b.dataset.pnAct === 'other' ? () => otherForm(asked, now.people, (id) => done({ personId: id }), 'اعتمد واربط')
        : () => newForm(store, asked, now.people, (name) => done({ name }), (id) => done({ personId: id }), 'أضفه واعتمد');
      closeModal();
    });
  });
}

/* ─── تبويب «الاجتماعات» في ملف الفرد ─── */
export const meetingsOf = (store, id) => { const now = namesNow(store); return now ? profileMeetings(now.entries, now.rows, id, { tasks: store.full.tasks, events: now.events }) : []; };
export function meetingsHtml(store, list, { lead }) {
  const org = (id) => nm((store.full.orgs || []).find(o => S(o.id) === S(id) && !o.deleted_at)?.name_ar || '');
  const and = (names) => names.map(n => `«${n}»`).join(' و');
  const waiting = namesNow(store) && nameBuckets(namesNow(store)).open.length;
  const rows = list.map(m => `<li class="pn-mt" data-mt="${attr(m.ek)}">
      <div class="pn-mt-h"><a class="pn-ev-t" href="${attr(m.event.href)}">${esc(nm(m.title) || 'اجتماع بلا عنوان')}</a><small>${esc([m.date && dualDate(m.date), org(m.orgId)].filter(Boolean).join(' · '))}</small></div>
      <p class="pn-mt-f">${[...m.facts].map(f => `<span class="psn-pill">${esc(f)}</span>`).join(' ')} <small>ورد باسم ${esc(and([...new Set(m.names.map(n => n.heard))]))}</small></p>
      ${m.names.filter(n => n.gone).map(n => `<p class="pn-warn">${m.names.length > 1 ? `«${esc(n.heard)}»: ` : ''}لم يعد الاسم في نسخة الاجتماع الحالية.</p>`).join('')}
      ${m.work.length ? `<ul class="pn-work">${m.work.map(w => `<li>${esc(w.text)} <small data-st="${w.state}">${w.state === 'open' || w.state === 'done' ? 'في المهام · ' : ''}${WORK_STATE[w.state]}</small></li>`).join('')}</ul>` : ''}
      ${lead ? '' : `<button type="button" class="btn" data-not-him="${attr(m.ek)}" data-mut aria-label="${attr(`ليس هو في: ${m.title}`)}">ليس هو…</button>`}</li>`).join('');
  return `<section class="wp-card psn-card" data-card="meetings"><h2 class="sr-only">الاجتماعات</h2>${list.length ? `<ul class="wp-list">${rows}</ul>`
    : `<p class="wp-none">لا اجتماعات مرتبطة به بعد.${waiting ? ` <a href="${NAMES_HREF}">راجع الأسماء التي تنتظرك</a>` : ''}</p>`}
    <p class="wp-foot">تراها أنت وحدك. لا يعني غياب اجتماع من هنا أنه لم يحضره: لا يرسل MI قائمة الحضور دائماً.</p></section>`;
}
export function bindMeetings(root, store, rec, list, again) {
  root.querySelectorAll('[data-not-him]').forEach(b => b.addEventListener('click', () => {
    const m = list.find(x => x.ek === b.dataset.notHim);
    try { store.assertOnline('names'); } catch (e) { toastError(e.message); return; }
    const back = keepPlace(b, { within: '[data-card="meetings"]', item: '[data-not-him]', none: '.it-tab.on' }), after = afterIfSame(() => back(again));   /* غادر الصفحة أثناء الحفظ: لا يُرسم فوق غيرها */
    if (m.names.length === 1) return undoLink(store, rec, m, m.names[0].row, after);
    openForm({ title: m.names.length > 2 ? 'أي الأسماء ليس هو؟' : 'أي الاسمين ليس هو؟', confirmLabel: 'التالي', fields: [{ name: 'row', label: 'الاسم', type: 'select', value: S(m.names[0].row.id), options: m.names.map(n => ({ value: S(n.row.id), label: n.heard })) }],
      confirm: (d) => { setTimeout(() => undoLink(store, rec, m, m.names.find(n => S(n.row.id) === d.row).row, after), 60); } });
  }));
}
async function undoLink(store, rec, m, row, again) {
  const p = unlinkPreview(store, row.id);
  if (!p) { again(); return; }
  const councils = [...new Set(p.tasks.map(({ task }) => councilOfTask(store.full, task)).filter(id => id != null).map(id => `«${fixCouncilName((store.full.councils || []).find(c => S(c.id) === S(id))?.name_ar) || 'مجلس لا يظهر لك'}»`))];
  const ok = await confirmDiff({ title: 'فك الربط', confirmLabel: 'ليس هو',
    summary: `«${row.heard}» في «${m.title}» ليس ${rec.name_ar}. ${p.asks ? 'يعود الاسم إلى القائمة' : 'يُحذف الربط'}${p.tasks.length ? '، وتعود هذه المهام كما كانت' : ''}.`,
    items: p.tasks.length ? p.tasks.map(({ task, patch }) => ({ head: task.title || 'بلا عنوان', minus: [rec.name_ar], plus: [patch.assignee ? `«${patch.assignee}»` : 'بلا اسم'] })) : [{ head: `«${row.heard}»`, minus: [rec.name_ar], plus: [p.asks ? 'ينتظر جوابك' : 'بلا ربط'] }],
    note: [councils.length && `يراها ${councils.join(' و')}: يُحذف منها اسمه ولا يظهر لهم الاسم المسموع.`, p.tasks.some(({ task }) => task.share_person_id != null) && 'ما أُرسل إليه منها لن يصل إليه بعد الآن.'].filter(Boolean).join(' ') });
  if (ok) await unlinkName(store, row.id, { was: S(rec.id), after: again });
}
