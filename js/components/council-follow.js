/**
 * components/council-follow.js (v6_115): قسم «يتابعها المجلس» في صفحة المجلس، ومهامي الخاصة عليه تحته، والمتابعة بالجملة.
 * القائمة من council-follow-model.js (وهي قائمة العدّاد وشريحة الاجتماع نفسها). الخانة لمن له أن ينجز، ولو لم يكن محرراً. «القيادة» قراءة.
 */
import { councilFollowed, councilPrivate, sharable, unfollowedWorks } from '../council-follow-model.js';
import { mayFinish, isWriter } from '../task-core.js';
import { isPrivate, namesText } from '../task-share.js';
import { setFollow, mayFollow, followCouncils } from '../follow-actions.js';
import { openShareTasks } from './work-people.js';
import { finishWithToast, tooSoon, oneKey, focusBack } from './task-done.js';
import { openForm } from './modal.js';
import { offerUndo } from './undo.js';
import { toastFail, toastError } from './toast.js';
import { fixCouncilName, nameText as nm } from '../terms.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const S = (v) => (v == null ? '' : String(v));
const nameOf = (council) => nm(fixCouncilName(council.name_ar || ''));

/* { followed, mine, number }: number رقم شريط القفز، أو '' لمن لا يعرف العدد (ليس محرراً والخيار مغلق) */
export function councilTaskView(store, council, { today, skip = null, writer = false } = {}) {
  const followed = councilFollowed(store.full, council.id, today, { skip }), open = !!council.members_see_tasks;
  return { followed, mine: councilPrivate(store.full, council.id, store.myUserId, today, { skip }), open, writer, number: writer || open ? followed.n : '' };
}
export const mayFinishHere = (store, v) => [...v.followed.groups.flatMap(g => g.rows), ...v.mine].some(l => mayFinish(store, l.task));

const rowHtml = (store, l, lead) => {
  const t = l.task, lock = isWriter(t, store.myUserId) && isPrivate(store.full, t);
  return `<li data-gv-task="${attr(l.id)}"${l.late ? ' data-late' : ''}>${!lead && mayFinish(store, t) ? `<button type="button" class="gv-tick" data-gv-done="${attr(l.id)}" data-mut aria-label="${attr('أنجز: ' + (t.title || ''))}"></button>` : ''}
    <span class="gv-li-t"><span>${esc(t.title || 'بلا عنوان')}${lock ? ' <span class="wp-lock" role="img" aria-label="لك وحدك" title="لك وحدك">🔒</span>' : ''}</span><small>${esc([l.when, l.date, ...namesText(store.full, t, store.myUserId)].filter(Boolean).join(' · '))}</small></span></li>`;
};

export function councilTasksHtml(store, council, v, { lead = false, archived = false } = {}) {
  const { followed: f, mine, open, writer } = v, act = writer && !lead && !archived;
  const none = act ? 'لا مهام يتابعها المجلس. اختر «يتابعه» في صفحة المنتج.' : writer || open ? 'لا مهام يتابعها المجلس.' : 'مهام المجلس يراها محرروه فقط.';
  const say = !writer ? (f.n && !open ? 'مهام المجلس يراها محرروه فقط؛ وهذه ما وصلك منها.' : '') : open ? 'يراها أعضاء المجلس، وينجزها محرروه.' : 'يراها محررو المجلس وينجزونها.';
  const loose = act ? unfollowedWorks(store.full, council.id).filter(w => mayFollow(store, w.table, w.raw)) : [], share = act ? sharable(mine.map(l => l.task), store.myUserId) : [];
  return `<h4 class="gv-h4">يتابعها المجلس${v.number === '' ? '' : ` <small class="tnum">${f.n}</small>`}</h4>${say ? `<p class="gv-note" data-gv-reach>${say}</p>` : ''}
    ${f.n ? f.groups.map(g => `<div class="gv-tg" data-gv-group="${attr(g.key === 'hidden' ? 'hidden' : g.key)}"><p class="gv-tg-h">${g.href ? `<a href="${attr(g.href)}">${esc(g.name)}</a>` : esc(g.name)} <small class="tnum">${g.rows.length}</small></p><ul class="gv-list">${g.rows.map(l => rowHtml(store, l, lead)).join('')}</ul></div>`).join('')
      : `<p class="it-muted" data-gv-none>${none}</p>`}
    ${loose.length ? `<div class="gv-loose" data-gv-loose><p>${loose.length === 1 ? 'واحد' : loose.length} من منتجات المجلس ومبادراته لا ${loose.length === 1 ? 'يتابعه' : 'يتابعها'} مجلس. <button type="button" class="wp-link" data-gv-followall data-mut>اجعل «${esc(nameOf(council))}» ${loose.length === 1 ? 'يتابعه' : 'يتابعها'}</button></p><p class="gv-note">المهام القائمة لا تظهر حتى يشاركها كتّابها.</p></div>` : ''}
    ${mine.length ? `<h4 class="gv-h4 gv-mine">${mine.every(l => isWriter(l.task, store.myUserId)) ? 'مهامك الخاصة على المجلس' : 'مهام تخصك على المجلس ولا يتابعها'} <small class="tnum">(${mine.length})</small></h4><ul class="gv-list" data-gv-mine>${mine.map(l => rowHtml(store, l, lead)).join('')}</ul>${share.length ? '<p class="gv-more-l"><button type="button" class="wp-link" data-gv-share data-mut>شاركها مع المجلس…</button></p>' : ''}` : ''}`;
}

/* الخانة تُربط لكل من له أن ينجز، قبل بوابة المحرر في الصفحة */
export function bindCouncilTasks(page, store, council, v, { again }) {
  oneKey(store, page.querySelectorAll('[data-gv-done]'));
  page.querySelectorAll('[data-gv-done]').forEach(b => b.addEventListener('click', () => {
    if (tooSoon(store)) return;
    const back = focusBack('data-gv-done', b.dataset.gvDone, '[data-gv-sec="tasks"] .gv-h3');
    finishWithToast(store, b.dataset.gvDone, () => { again(); back(); });
  }));
  page.querySelector('[data-gv-share]')?.addEventListener('click', () => openShareTasks(store, sharable(v.mine.map(l => l.task), store.myUserId), S(council.id), { council: nameOf(council), after: again }));
  page.querySelector('[data-gv-followall]')?.addEventListener('click', () => followAll(store, council, again));
}
/* متابعة بالجملة: بالأسماء وخاناتها، و«تراجع» واحد */
export function followAll(store, council, after) {
  const works = unfollowedWorks(store.full, council.id).filter(w => mayFollow(store, w.table, w.raw)), name = nameOf(council);
  if (!works.length || !followCouncils(store).some(c => S(c.id) === S(council.id))) return;
  openForm({ title: `اجعل «${name}» يتابعها`, confirmLabel: 'احفظ', intro: 'المهام القائمة لا تظهر حتى يشاركها كتّابها.',
    fields: [{ name: 'ids', label: 'المنتجات والمبادرات', type: 'checks', rows: true, value: works.map(w => S(w.raw.id)), options: works.map(w => ({ value: S(w.raw.id), label: nm(w.raw.name || 'بلا اسم') })) }],
    confirm: async (d) => {
      const picked = works.filter(w => (d.ids || []).includes(S(w.raw.id)));
      if (!picked.length) { toastError('حدّد عملاً واحداً على الأقل'); return false; }
      try {
        const undo = await setFollow(store, picked, S(council.id));
        if (undo) offerUndo(`يتابع «${name}» الآن ${picked.length === 1 ? 'عملاً واحداً' : picked.length === 2 ? 'عملين' : count(picked.length, 'work')}`, undo, after);
        after?.();
      } catch (e) { toastFail('حفظ المجلس المتابع', e); after?.(); return false; }
    } });
}
