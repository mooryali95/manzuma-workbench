import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { membership, loadIn, affiliationIn } from '../governance-model.js';
import { affLabel, affKey, whereOf, inScope, taskPlace } from '../resources-model.js';
import { isLoose, sharingOn } from '../task-core.js';
import { SEAT_STATES } from '../seats-model.js';
import { uid } from '../models.js';
import { openForm, close } from './modal.js';
import { removeMembership } from '../resources-actions.js';
import { toastError, toastSuccess } from './toast.js';

const states = { available: 'متاح', full: 'مكتمل السعة', over: 'فوق السعة', unset: 'سعة غير محددة' };
const owner = store => store.canWrite && !store.isProposer && (store.auth ? store.auth.isOwner : store.adapter?.localIsOwner?.() !== false);
const orgsOf = (store, oid) => (store.orgs || []).filter(o => !oid || String(o.id) === String(oid));

export function resourceFilters(store, ids, params) {
  const select = (key, text, entries) => `<label class="rs-f"><span>${text}</span><select data-f="${key}">
    <option value="">الكل</option>${entries.map(([v, label]) =>
      `<option value="${attr(v)}"${params[key] === v ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
  const councils = (store.councils || []).filter(c => !c._virtual && (!ids.length || ids.includes(String(c.id))));
  const available = new Set(councils.filter(c => !params.rc || String(c.id) === params.rc).map(c => String(c.id)));
  const titles = new Set((store.full.council_seats || []).filter(s => !s.deleted_at && available.has(String(s.council_id)) && s.status !== 'vacant')
    .map(s => s.title?.trim() || 'عضو'));
  return select('rc', 'المجلس', councils.map(c => [String(c.id), nm(c.name_ar)])) +
    (titles.size ? select('rtitle', 'صفة المقعد', [...titles].sort((a,b) => a.localeCompare(b,'ar')).map(v => [v,v])) : '') +
    select('rst', 'حالة العضوية', Object.entries(SEAT_STATES).filter(([k]) => k !== 'vacant').map(([k, v]) => [k, v.ar])) +
    (store.full.features?.governance ? select('rcap', 'سعة الفرد', Object.entries(states)) : '');
}

/* النطاق كيان كامل بلا مجلس ولا براند ⇒ معرّفه، وإلا null */
export const wholeOrg = (scope) => (scope?.orgId && !scope.brandId && !scope.councilIds?.length ? String(scope.orgId) : null);

/* loose: مهام بلا ربط (v6_115)، لا تُعد داخل كيان ولا مجلس */
export function scopedWhere(full, k, id, index, ids, orgId = null) {
  const w = whereOf(full, k, id, index);
  if (!ids?.length) return w;
  w.seats = w.seats.filter(s => ids.includes(String(s.council_id)));
  w.formations = w.formations.filter(f => ids.includes(String(f.councilId)));
  if (index?.places) {
    w.loose = w.tasks.filter(t => isLoose(t) && !t.done).length;
    w.tasks = w.tasks.filter(t => { const p = taskPlace(index, t); return !!p && (ids.includes(p.councilId) || (orgId != null && p.orgId === String(orgId))); });
  } else w.tasks = w.tasks.filter(t => t.link_level === 'council' && ids.includes(String(t.link_id)));
  w.count = w.seats.length + w.formations.length + w.tasks.length;
  return w;
}

export function resourceRows(store, list, k, scope, ids, params, index) {
  const full = store.full;
  const rc = k === 'ind' && params.rc;
  const filterIds = rc ? [rc] : ids;
  if (rc && ids.length && !ids.includes(rc)) return [];
  const oid = rc ? full.councils?.find(c => String(c.id) === rc)?.org_id : scope.orgId;
  const byOrg = k === 'ind' && full.features?.governance;
  return list.flatMap(person => {
    const included = !filterIds.length || inScope(full, k, person, filterIds, index, rc ? null : wholeOrg(scope));
    const direct = byOrg && oid && !rc && !scope.brandId && !scope.councilIds?.length && membership(full, person.id, oid);
    if (!included && !direct) return [];
    if (k !== 'ind') return [person];
    const w = scopedWhere(full, k, person.id, index, filterIds, rc ? null : wholeOrg(scope));
    if ((params.rst || params.rtitle) && !w.seats.some(s => (!params.rst || s.status === params.rst) &&
      (!params.rtitle || (s.title?.trim() || 'عضو') === params.rtitle))) return [];
    const orgs = byOrg ? orgsOf(store, oid).filter(o => oid || membership(full, person.id, o.id)) : [];
    const facets = orgs.map(o => ({ name: o.name_ar, aff: affiliationIn(full, person, o.id), ...loadIn(full, person.id, o.id) }));
    if ((params.rcap || params.ra) && facets.length && !facets.some(f => (!params.rcap || params.rcap === f.state)
      && (!params.ra || params.ra === affKey(f.aff)))) return [];
    if (!facets.length && ((params.rcap && params.rcap !== 'unset') || (params.ra && params.ra !== affKey(person.affiliation)))) return [];
    return [{ ...person, facets, affiliation: facets.length === 1 ? facets[0].aff : person.affiliation }];
  });
}

export function facetLine(f) {
  const state = f.state === 'available' ? 'المتبقي ' + (f.capacity - f.used) : states[f.state];
  return `<span class="rs-load" data-cap="${attr(f.state)}"><b>${esc(nm(f.name))}</b> ${affLabel(f.aff)}
    <bdi class="tnum" dir="ltr">${f.used}/${f.capacity ?? '—'}</bdi><span class="rs-load-state">${state}</span></span>`;
}

const confirmedHere = (full, pid, oid) => (full.council_seats || []).some(s => !s.deleted_at && s.status === 'confirmed' && String(s.individual_id) === String(pid)
  && (full.councils || []).some(c => String(c.id) === String(s.council_id) && !c.deleted_at && String(c.org_id) === String(oid)));
/* person: داخل صفحة الفرد (v6_115): مهمته من الترويسة، ولا أزرار في «القيادة» */
export function membershipPanel(store, rec, oid, { person = false, lead = false } = {}) {
  if (!store.full.features?.governance) return '';
  const rows = orgsOf(store, oid).map(o => {
    const m = membership(store.full, rec.id, o.id);
    const load = loadIn(store.full, rec.id, o.id);
    if (!m && !load.used) return '';
    return `<li>${facetLine({ name: o.name_ar, aff: m?.affiliation, ...load })}
      ${owner(store) && !lead ? `<button class="btn ghost sm" data-member="${attr(o.id)}"${person ? ` data-mut aria-label="${attr(`تعديل الانتماء إلى ${o.name_ar}`)}"` : ''}>تعديل</button>` : ''}</li>`;
  }).join('');
  return `<section class="rs-sec" data-memberships><h3 class="rs-h3">انتماء الفرد وسعته في كل كيان</h3>
    <p class="rs-sub">تُحسب المقاعد المشغولة، بما فيها الدعوات والترشيحات. يبقى التصنيف العام مستقلاً.</p>
    ${rows ? '<ul class="rs-ul">' + rows + '</ul>' : ''}
    <div class="rs-acts">${owner(store) && !lead && orgsOf(store, oid).some(o => !membership(store.full, rec.id, o.id)) ? `<button class="btn sm" data-member=""${person ? ' data-mut' : ''}>＋ ربط بكيان</button>` : ''}
    ${store.tasksEnabled && !person ? '<button class="btn sm primary" data-person-task>＋ إسناد مهمة</button>' : ''}</div></section>`;
}

export async function saveMembership(store, person, orgId, affiliation, capacity = null) {
  if (!owner(store) || !store.full.features?.governance || !orgsOf(store, orgId).length || !orgId) throw new Error('الربط متاح للمالك داخل كيان نشط');
  if (capacity != null && (!Number.isInteger(capacity) || capacity < 0 || capacity > 999)) throw new Error('أدخل سعة صحيحة من صفر إلى ٩٩٩');
  store.assertOnline('الانتماء');
  const old = membership(store.full, person.id, orgId);
  const fields = { affiliation, capacity };
  if (old) return store.actUpdate('resource_orgs', old.id, fields);
  return store.actCreate('resource_orgs', { id: uid('member'), org_id: orgId, individual_id: person.id, ...fields });
}

export function bindMemberships(root, store, rec, oid, ids, draw) {
  root.querySelectorAll('[data-member]').forEach(b => b.onclick = () => {
    const id = b.dataset.member;
    const m = membership(store.full, rec.id, id);
    const choices = orgsOf(store, id || oid).filter(o => id || !membership(store.full, rec.id, o.id));
    openForm({ title: 'الانتماء والسعة', fields: [
      { name: 'org', label: 'الكيان', type: 'select', value: id, options: choices.map(o => ({ value: o.id, label: o.name_ar })) },
      { name: 'aff', label: 'الانتماء هنا', type: 'select', value: m?.affiliation || 'external',
        options: [{ value: 'internal', label: 'داخلي' }, { value: 'external', label: 'خارجي' }] },
      { name: 'cap', label: sharingOn(store.full) ? 'عدد المقاعد المتزامنة المتاحة في الكيان (اختياري)' : 'عدد المقاعد المتزامنة المتاحة له في الكيان (اختياري)', type: 'number', min: 0, max: 999, value: m?.capacity ?? '' }
    ], ...(m && sharingOn(store.full) ? { intro: `<button type="button" class="btn sm" data-leave data-mut>أزل الانتماء</button>${confirmedHere(store.full, rec.id, id) ? ' <span class="wp-foot">يبقى المقعد المثبت هنا، ويزول الانتماء وحده.</span>' : ''}` } : {}), confirm: async d => {
      try { await saveMembership(store, rec, d.org, d.aff, d.cap === '' || d.cap == null ? null : Number(d.cap)); draw(); }
      catch (e) { toastError(e.message); return false; }
    } });
    document.querySelector('#modal-body [data-leave]')?.addEventListener('click', () => { close(); removeMembership(store, rec, m, choices[0]?.name_ar || '', { after: draw }); });
  });
  root.querySelector('[data-person-task]')?.addEventListener('click', () => openForm({
    title: 'إسناد مهمة إلى ' + rec.name_ar, intro: `ستبقى المهمة في قائمتك الشخصية مرتبطة بمعرّف الفرد <bdi dir="ltr">${esc(rec.id)}</bdi>.`,
    fields: [{ name: 'title', label: 'المهمة', required: true }, { name: 'due_date', label: 'الموعد', type: 'date' },
      { name: 'cid', label: 'المجلس', type: 'select', options: [{ value: '', label: 'بلا مجلس' },
        ...(store.councils || []).filter(c => !c._virtual && (!ids.length || ids.includes(String(c.id)))).map(c => ({ value: c.id, label: nm(c.name_ar) }))] }],
    confirm: async d => {
      if (!d.title?.trim()) return false;
      try {
        await store.taskCreate({ title: d.title.trim(), assignee_individual_id: rec.id, due_date: d.due_date || null,
          ...(d.cid ? { link_level: 'council', link_id: d.cid } : {}) });
        toastSuccess('أُضيفت المهمة إلى قائمتك'); draw();
      } catch (e) { toastError(e.message); return false; }
    }
  }));
}
