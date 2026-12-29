/**
 * components/share-field.js (v6_115): «من يراها؟» في كل نموذج مهمة: جملة واحدة، و«غيّر» يفتح الاختيار.
 * القواعد والنصوص في task-share.js. بلا الترحيل لا يُرسم شيء.
 */
import { shareDefault, reachText, reachPatch, reachOf, linkedWork, hasAccount, personName } from '../task-share.js';
import { sharingOn, myPerson } from '../task-core.js';
import { nameText as nm } from '../terms.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

let seq = 0;
/**
 * shareField(host, store, draft, { mem, task, open, only }) → { sync(), patch(), text() }
 * draft(): { link_level, link_id, assignee, assignee_individual_id } كما في النموذج الآن.
 * mem: { reach, send } يبقى فيه الاختيار (لهذه الزيارة). task: مهمة قائمة تُعدَّل. auto: الافتراض «أنا وحدي» (الاجتماع والورشة).
 */
export function shareField(host, store, draft, { mem = {}, task = null, auto = false, onChange = null } = {}) {
  const full = store.full, me = store.myUserId, on = sharingOn(full), id = `sf-${++seq}`;
  if (!on || !host) return { sync() {}, patch: () => ({}), text: () => '' };
  if (task) mem.reach ??= reachOf(task);
  const councils = () => (store.councils || []).filter(c => !c._virtual);
  const visible = (cid) => councils().some(c => String(c.id) === String(cid));
  /* الاختيار الذي لم يعد له معنى (عمل بلا مجلس متابع) يعود إلى الافتراض */
  const now = () => {
    const d = draft(), def = shareDefault(full, me, d, { auto }), w = linkedWork(full, d), follow = w?.row.follow_council_id ?? null;
    let reach = mem.reach ?? reachOf(def);
    const waiting = task?.follow_work && follow == null && String(task.link_id) === String(d.link_id);
    if (reach === 'work' && follow == null && !waiting) reach = 'me';
    const who = d.assignee_individual_id, can = hasAccount(full, who) && String(who) !== String(myPerson(full, me) ?? '');
    /* مهمة قائمة لم يتغيّر منفّذها تبقى كما هي؛ ومن اختير الآن تُرسل إليه ما لم يُلغَ */
    const still = task && (task.assignee_individual_id != null ? String(task.assignee_individual_id) === String(who) : !!task.assignee && String(task.assignee).trim() === String(d.assignee || '').trim());
    const send = can && (mem.send ?? (auto ? false : still ? task.share_person_id != null : true));
    /* لم يتغيّر مسؤولها ولم يلمس أحد الخانة: لا يُكتب من أُرسلت إليه، ولو غاب حسابه الآن */
    const keep = !!task && still && task.assignee_individual_id != null && mem.send == null;
    return { d, w, follow, reach, can, send, keep };
  };
  const row = (s) => ({ ...s.d, ...(task && s.reach === 'work' && s.follow == null ? { id: task.id } : {}), ...reachPatch(s.reach), share_person_id: s.keep ? task.share_person_id ?? null : s.send ? String(s.d.assignee_individual_id) : null });
  host.classList.add('sf');
  const paint = () => {
    const s = now(), other = s.reach !== 'work' && s.reach !== 'me', cs = councils();
    const work = s.follow != null || s.reach === 'work' ? `<option value="work"${s.reach === 'work' ? ' selected' : ''}>${esc(`مجلس ${s.w?.the || 'العمل'}: ${nm(cs.find(c => String(c.id) === String(s.follow))?.name_ar || (s.follow == null ? 'لا مجلس الآن' : 'لا يظهر لك'))}`)}</option>` : '';
    host.innerHTML = `<p class="sf-line"><span data-reach aria-live="polite">${esc(reachText(full, row(s), me))}</span> <button type="button" class="wp-link" data-sf-edit aria-expanded="${!!mem.open}" aria-controls="${id}">غيّر<span class="sr-only"> من يراها</span></button></p>
      <div class="sf-more" id="${id}"${mem.open ? '' : ' hidden'}>
        <label>من يراها؟<select data-sf-reach>${work}<option value="me"${s.reach === 'me' ? ' selected' : ''}>${s.send ? `أنا و${esc(nm(personName(full, s.d.assignee_individual_id)))}` : 'أنا وحدي'}</option>${cs.length ? `<option value="other"${other ? ' selected' : ''}>${work ? 'مجلس آخر…' : 'مجلس…'}</option>` : ''}</select></label>
        ${other ? `<label>المجلس<select data-sf-council>${cs.map(c => `<option value="${attr(c.id)}"${String(c.id) === s.reach ? ' selected' : ''}>${esc(nm(c.name_ar))}</option>`).join('')}${visible(s.reach) ? '' : `<option value="${attr(s.reach)}" selected>مجلس لا يظهر لك</option>`}</select></label>` : ''}
        ${s.can ? `<label class="sf-send"><input type="checkbox" data-sf-send${s.send ? ' checked' : ''}> أرسلها إلى ${esc(nm(personName(full, s.d.assignee_individual_id)))}</label>` : ''}
      </div><input type="hidden" data-name="reach" value="${attr(`${s.reach}|${s.send}`)}">`;
  };
  /* إعادة الرسم لا تُضيّع التركيز في «من يراها؟» */
  const repaint = () => { const k = ['data-sf-edit', 'data-sf-reach', 'data-sf-council', 'data-sf-send'].find(a => document.activeElement?.hasAttribute?.(a)); paint(); if (k) host.querySelector(`[${k}]`)?.focus(); onChange?.(); };
  host.addEventListener('click', (e) => { if (e.target.closest('[data-sf-edit]')) { mem.open = !mem.open; repaint(); } });
  host.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-sf-reach]')) mem.reach = el.value === 'other' ? String((draft().link_level === 'council' && visible(draft().link_id) ? draft().link_id : null) ?? councils()[0].id) : el.value;
    else if (el.matches('[data-sf-council]')) mem.reach = el.value;
    else if (el.matches('[data-sf-send]')) mem.send = el.checked;
    else return;
    e.stopPropagation(); repaint();
  });
  paint();
  return {
    sync: paint,
    text: () => reachText(full, row(now()), me),
    /* ما يُحفظ. المسؤول ومن تُرسل إليه يُكتبان معاً دائماً */
    patch() {
      const s = now(), who = s.d.assignee_individual_id ?? null;
      if (!task) return { ...reachPatch(s.reach), ...(who != null ? { share_person_id: s.send ? String(who) : null } : {}) };
      const send = s.send ? String(who) : null, moved = !s.keep && (String(who ?? '') !== String(task.assignee_individual_id ?? '') || String(send ?? '') !== String(task.share_person_id ?? ''));
      return { ...(s.reach === reachOf(task) ? {} : reachPatch(s.reach, { existing: true })), ...(moved ? { assignee_individual_id: who, share_person_id: send } : {}) };
    }
  };
}
/* «من يراها؟» داخل نافذة معاينة مفتوحة (الاجتماع والورشة)، والافتراض «أنا وحدي» */
export function shareInModal(store, draft) {
  if (!sharingOn(store.full)) return null;
  const host = document.createElement('div');
  document.querySelector('#modal-body')?.append(host);
  return shareField(host, store, draft, { auto: true });
}
