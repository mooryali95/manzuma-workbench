/**
 * views/resources.js (U2 «الموارد»)
 *   #resources?rt=ind|ent&ra=&rr=&rs=&rq=  ← الأفراد أو الجهات، بفلاتر في الرابط (الانتماء، الدور، القطاع، البحث)
 *   #resources?rt=ind|ent&rid=ID           ← مورد واحد: شارته، وسجل انتمائه، و«أين يعمل»، والأفعال (تعديل، تغيير الانتماء بسبب، الدمج،
 *                                             أدوار الجهة وممثلوها، والفرد يمثل جهة)
 * مع v6_115 صفحة الفرد في views/person.js (تبويباتها tab=works|data).
 * كل فعل بـ«تراجع». النطاق: غير «الكل» ⇒ من يعمل في مجالسه فقط.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { resourceRows, resourceFilters, scopedWhere, membershipPanel, bindMemberships, facetLine, wholeOrg } from '../components/resource-memberships.js';
import { AFFILIATION, AFF_FILTER, affKey, affLabel, affNext, ENTITY_ROLES, ROLE_KEYS, KIND, kindKey, resourcesOn, listOf, resourceTaskIndex, whereLine, filterResources,
  affHistory, representatives, sectorsOf, dupCandidates, dupsOf, mergePlan } from '../resources-model.js';
import { canEditResources, createResource, updateResource, setAffiliation, confirmedSeatsOf, toggleRole, mergeResource, mergeTies } from '../resources-actions.js';
import { SEAT_STATES } from '../seats-model.js';
import { openForm, fieldError, confirm as confirmDlg } from '../components/modal.js';
import { toastError } from '../components/toast.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { dualDate } from '../dates.js';
import { SECTORS } from '../models.js';
import { currentScope, scopeCouncilIds, hashRoute } from '../scope.js';
import { sharingOn } from '../task-core.js';
import { canAddInside } from '../person-add.js';
import { isOwner } from '../person-model.js';
import { renderPerson } from './person.js';
import { openPersonForm } from '../components/person-form.js';
import { personCards } from '../cards-model.js';
import { resolveHome } from '../hierarchy-model.js';
import { riyadhToday } from '../dates.js';
import { count } from '../ar.js';
import { isLeadView } from '../components/hub-tabs.js';
import { ensureNames, openNames, openCount, heldFor, linkedTaskIds, mergeNamesLine } from '../person-names-actions.js';   /* v6_116 */

const NOTES_HELP = 'لا تكتب هنا هاتفاً ولا بريداً؛ مكانهما «بيانات التواصل».';

const FILTER_KEYS = ['ra', 'rr', 'rs', 'rq', 'rc', 'rst', 'rcap', 'rtitle'];
const affBadge = (a) => `<span class="rs-aff" data-aff="${affKey(a)}">${affLabel(a)}</span>`;

/* يكتب معاملات الموارد في الرابط بلا hashchange، ويحفظ معاملات النطاق الأخرى */
function replaceRoute(router, patch) {
  const { params } = hashRoute();
  const next = { ...params, ...patch };
  for (const k of Object.keys(next)) if (next[k] == null || next[k] === '') delete next[k];
  const qs = new URLSearchParams(next).toString();
  history.replaceState(history.state, '', `#resources${qs ? '?' + qs : ''}`);
  if (router) router.currentRoute = { view: 'resources', params: next };
  return next;
}
const hrefOf = (patch) => {
  const { params } = hashRoute();
  const keep = Object.fromEntries(Object.entries(params).filter(([k]) => !['rid', 'tab', ...FILTER_KEYS].includes(k)));
  const qs = new URLSearchParams({ ...keep, ...patch }).toString();
  return `#resources${qs ? '?' + qs : ''}`;
};

export function renderResources(root, store, router, params = {}) {
  if (!resourcesOn(store)) {
    root.innerHTML = `<section class="rs-hero"><h2 class="rs-h">الموارد</h2></section>
      <div class="tk-setup">لتفعيل الموارد طبّق ترحيل <code>v6_101_resources.sql</code> ثم أعد التحميل.</div>`;
    return;
  }
  const k = kindKey(params.rt);
  const full = store.full || {};
  if (k === 'ind') openNames(store, () => router?.softRefresh?.());
  if (params.rid) {
    const rec = listOf(full, k).find(r => String(r.id) === String(params.rid));
    if (rec) return k === 'ind' && sharingOn(full) ? renderInd(root, store, router, rec, params) : renderOne(root, store, router, k, rec);
  }
  renderList(root, store, router, k, params);
}

/* صفحة الفرد (v6_115). خارج النطاق تُفتح كاملة وتقول ذلك، بدل العودة إلى القائمة بصمت */
function renderInd(root, store, router, rec, params) {
  const scope = currentScope(store), ids = scopeCouncilIds(store, scope), index = resourceTaskIndex(store.full, heldFor(store));
  const outside = ids.length && !resourceRows(store, [rec], 'ind', scope, ids, {}, index).length ? String(scope.label?.text || 'النطاق الحالي').replace(/^●\s*/, '') : '';
  renderPerson(root, store, router, rec, { hrefOf, tab: params.tab, outside, index, ids: outside ? [] : ids, orgId: outside ? null : wholeOrg(scope),
    redraw: () => renderResources(root, store, router, hashRoute().params), bindActions: (draw) => bindActions(root, store, router, 'ind', rec, draw) });
}

function renderList(root, store, router, k, params) {
  const full = store.full || {};
  const f = { aff: params.ra || '', role: k === 'ent' ? (params.rr || '') : '', sector: params.rs || '', q: params.rq || '' };
  const scope = currentScope(store);
  const ids = scopeCouncilIds(store, scope);
  const scoped = scope.label?.kind && scope.label.kind !== 'all';
  const all = listOf(full, k);
  const duplicateIds = new Set(dupCandidates(all).flat().map(r => r.id));
  const taskIndex = resourceTaskIndex(full, heldFor(store));
  const base = resourceRows(store, all, k, scope, ids, params, taskIndex);
  const can = canEditResources(store);
  const asks = k === 'ind' ? openCount(store) : 0;   /* v6_116: للمالك وحده */
  const sectors = sectorsOf(scoped ? base : all);
  const draw = (p = hashRoute().params) => renderList(root, store, router, k, p);

  root.innerHTML = `
    <section class="rs-hero">
      <div>
        <h2 class="rs-h">الموارد</h2>
        <p class="rs-sub">الأفراد والجهات وأين يعمل كل منهم.</p>
        ${scoped ? `<p class="rs-sub rs-scope" data-scope-note>ضمن النطاق: ${esc(String(scope.label.text || '').replace(/^●\s*/, ''))} — يظهر الأعضاء والموارد المرتبطة بالنطاق.</p>` : ''}
      </div>
      ${can || asks ? `<div class="rs-hero-acts">${asks ? `<a class="rs-names" href="#workshops?sub=names" data-names-link>أسماء بلا مورد <span class="rs-n tnum">${asks}</span></a>` : ''}${can ? '<button type="button" class="btn primary" data-add>＋ مورد</button>' : ''}</div>` : ''}
    </section>
    <div class="rs-tabs" role="tablist" aria-label="نوع المورد">
      ${['ind', 'ent'].map(x => `<a role="tab" class="rs-tab" href="${attr(hrefOf({ rt: x }))}" data-rt="${x}" aria-selected="${x === k}">${KIND[x].icon} ${KIND[x].plural}
        <span class="rs-n tnum">${scoped ? resourceRows(store, listOf(full, x), x, scope, ids, {}, taskIndex).length : listOf(full, x).length}</span></a>`).join('')}
    </div>
    <div class="rs-filters" role="search">
      ${k === 'ind' ? resourceFilters(store, ids, params) : ''}
      <label class="rs-f"><span>الانتماء</span><select data-f="ra">
        <option value="">الكل</option>${AFF_FILTER.map(o => `<option value="${o.value}"${f.aff === o.value ? ' selected' : ''}>${o.label}</option>`).join('')}</select></label>
      ${k === 'ent' ? `<label class="rs-f"><span>الدور</span><select data-f="rr">
        <option value="">كل الأدوار</option>${ROLE_KEYS.map(v => `<option value="${v}"${f.role === v ? ' selected' : ''}>${ENTITY_ROLES[v].ar}</option>`).join('')}</select></label>` : ''}
      <label class="rs-f"><span>القطاع</span><select data-f="rs">
        <option value="">كل القطاعات</option>${[...new Set([...sectors, ...(f.sector ? [f.sector] : [])])].map(v => `<option value="${attr(v)}"${f.sector === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label class="rs-f rs-q"><span>بحث</span><input type="search" data-f="rq" value="${attr(f.q)}" placeholder="${k === 'ind' ? 'اسم أو مسمى أو قطاع…' : 'اسم أو قطاع…'}"></label>
    </div>
    <div class="rs-list" data-list></div>`;

  const list = root.querySelector('[data-list]');
  const paint = (ff) => {
    const rows = filterResources(base, k === 'ind' ? { ...ff, aff: '' } : ff, { notes: !sharingOn(full) || can });
    list.innerHTML = rows.length ? `<p class="rs-count tnum">${rows.length} ${KIND[k].ar === 'فرد' ? (rows.length === 1 ? 'فرد' : 'أفراد') : (rows.length === 1 ? 'جهة' : 'جهات')}</p>
      <div class="rs-grid">${rows.map(r => k === 'ind' && sharingOn(full) ? personCard(store, r, taskIndex, duplicateIds.has(r.id), params.rc ? [params.rc] : ids, params.rc ? null : wholeOrg(scope), can && !isLeadView()) : card(full, k, r, taskIndex, duplicateIds.has(r.id), params.rc && k === 'ind' ? [params.rc] : ids, params.rc ? null : wholeOrg(scope))).join('')}</div>`
      : `<p class="rs-empty">${base.length ? 'لا نتائج بهذه الفلاتر.' : scoped ? 'لا أحد يعمل في مجالس هذا النطاق.' : 'لا موارد بعد.'}</p>`;
  };
  paint(f);
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-card-edit]'); if (b) openPersonForm(store, listOf(store.full, 'ind').find(r => String(r.id) === b.dataset.cardEdit), { after: () => draw() }); });

  root.querySelectorAll('select[data-f]').forEach(sel => sel.addEventListener('change', () => draw(replaceRoute(router, { rt: k, ...(sel.dataset.f === 'rc' ? { rtitle: null } : {}), [sel.dataset.f]: sel.value }))));
  let t = null;
  root.querySelector('input[data-f="rq"]').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => { if (!e.target.isConnected) return; const p = replaceRoute(router, { rt: k, rq: e.target.value.trim() }); paint({ ...f, q: p.rq || '' }); }, 200);
  });
  root.querySelector('[data-add]')?.addEventListener('click', () => addForm(store, k, sectors, () => draw(), hereOf(store, scope, ids)));
}

/* v6_115: الكيان الذي يعمل فيه المستخدم الآن، ومجلسه إن كان النطاق مجلساً واحداً */
function hereOf(store, scope, ids) {
  if (!sharingOn(store.full) || !ids.length) return null;
  const one = ids.length === 1 && scope.councilIds?.length ? store.full.councils?.find(c => String(c.id) === ids[0]) : null;
  const orgId = scope.orgId || one?.org_id, org = orgId && (store.full.orgs || []).find(o => String(o.id) === String(orgId) && !o.deleted_at);
  return org ? { id: String(org.id), name: nm(org.name_ar || ''), council: !!one } : null;
}

function card(full, k, r, taskIndex, duplicate, ids, orgId) {
  const w = scopedWhere(full, k, r.id, taskIndex, ids, orgId);
  const ent = k === 'ind' && r.entity_id ? (full.entities || []).find(e => String(e.id) === String(r.entity_id) && !e.deleted_at) : null;
  return `<a class="rs-card" href="${attr(hrefOf({ rt: k, rid: r.id }))}" data-rid="${attr(r.id)}" data-aff="${attr(affKey(r.affiliation))}">
    <span class="rs-card-h"><b class="rs-name">${esc(nm(r.name_ar || ''))}</b>${r.facets?.length > 1 ? '' : affBadge(r.affiliation)}</span>
    ${duplicate ? `<span class="rs-id">معرّف ${KIND[k].ar} · <bdi dir="ltr">${esc(r.id)}</bdi></span>` : ''}
    <span class="rs-chips">
      ${(r.facets || []).map(facetLine).join('')}
      ${r.sector ? `<span class="rs-chip">${esc(r.sector)}</span>` : ''}
      ${k === 'ent' ? (r.roles || []).filter(x => ENTITY_ROLES[x]).map(x => `<span class="rs-chip rs-role" data-role="${x}">${ENTITY_ROLES[x].ar}</span>`).join('') : ''}
      ${ent ? `<span class="rs-chip">يمثل ${esc(nm(ent.name_ar || ''))}</span>` : ''}
    </span>
    <span class="rs-where" data-where>أين يعمل: <span class="tnum">${esc(whereLine(w))}</span></span>
  </a>`;
}

/* أين يعمل الفرد حقاً: بطاقاته بأسمائها، ثم مقاعده وتشكيلاته ومهامه المفتوحة وما هو مسؤول عنه.
   ids: مجالس النطاق. w ما داخله وall كل ما له؛ وما خارجه أعداد في outside بلا أسماء */
const SEATS = ['مقعد', 'مقعدان', 'مقاعد', 'مقعداً'], CARDS = ['بطاقة', 'بطاقتان', 'بطاقات', 'بطاقة'];
export function workLine(full, id, w, ids = [], all = w) {
  const own = personCards(full, id, { today: riyadhToday(), ids, canWrite: () => false }), open = (x) => x.tasks.filter(t => !t.done).length;
  const works = ['products', 'initiatives', 'projects'].flatMap(t => full[t] || []).filter(x => String(x.responsible_id) === String(id) && !x.deleted_at && !x.archived_at && x.is_active !== false);
  const mine = works.filter(x => !ids.length || ids.includes(String(resolveHome(x, full).councilId))).length;
  const line = (seats, forms, tasks, n) => [seats && count(seats, SEATS), forms && count(forms, 'formation'), tasks && `${count(tasks, 'task')} مفتوحة`.replace('مهمتان مفتوحة', 'مهمتان مفتوحتان'), n && `مسؤول عن ${count(n, 'work').replace('عملان', 'عملين')}`].filter(Boolean);
  return { cards: own.cards.map(c => c.name), rest: line(w.seats.length, w.formations.length, open(w), mine), ambiguous: w.ambiguous,
    outside: [own.outside && count(own.outside, CARDS), ...line(all.seats.length - w.seats.length, all.formations.length - w.formations.length, open(all) - open(w), works.length - mine)].filter(Boolean) };
}
function personCard(store, r, taskIndex, duplicate, ids, orgId, can) {
  const full = store.full, x = workLine(full, r.id, scopedWhere(full, 'ind', r.id, taskIndex, ids, orgId), ids, scopedWhere(full, 'ind', r.id, taskIndex, [])), facets = r.facets || [], name = nm(r.name_ar || '');
  const ent = r.entity_id ? (full.entities || []).find(e => String(e.id) === String(r.entity_id) && !e.deleted_at) : null, sub = [r.job_title, r.sector, ent && `يمثل ${nm(ent.name_ar)}`].filter(Boolean).join(' · ');
  const orgs = facets.length ? facets.map(f => `<span class="rs-org"><b>${esc(nm(f.name))}</b> ${affBadge(f.aff)}${f.capacity == null ? '' : ` <small>${esc(f.used ? count(f.used, SEATS) : 'لا مقعد')} من ${f.capacity}</small>`}</span>`).join('')
    : `<span class="rs-org">${affBadge(r.affiliation)}${r.affiliation === 'internal' && full.features?.governance ? ' <span class="psn-warn">لم يُحدَّد كيانه</span>' : ''}</span>`;
  const nothing = isOwner(store) ? (ids.length ? 'لا شيء له في هذا النطاق.' : 'بلا بطاقة ولا مقعد ولا مهمة بعد.') : `لا أعمال ظاهرة لك${ids.length ? ' في هذا النطاق' : ''}.`;
  const shown = x.cards.slice(0, 2), more = x.cards.length - shown.length;
  return `<article class="rs-card rs-person" data-rid="${attr(r.id)}" data-aff="${attr(affKey(r.affiliation))}">
    <div class="rs-card-h"><a class="rs-name" href="${attr(hrefOf({ rt: 'ind', rid: r.id }))}">${esc(name)}</a>${can ? `<button type="button" class="rs-pen" data-card-edit="${attr(r.id)}" data-mut aria-label="${attr(`عدّل بيانات ${name}`)}"><span aria-hidden="true">✎</span> عدّل</button>` : ''}</div>
    ${sub ? `<p class="rs-role-l">${esc(sub)}</p>` : ''}${duplicate ? `<span class="rs-id">معرّف فرد · <bdi dir="ltr">${esc(r.id)}</bdi></span>` : ''}
    <div class="rs-chips">${orgs}</div>
    <div class="rs-where" data-where>${x.cards.length ? `<p><b>${esc(count(x.cards.length, CARDS))}</b>: ${esc(shown.join('، '))}${more ? `، و${more === 1 ? 'واحدة أخرى' : `${more} غيرها`}` : ''}</p>` : ''}${x.rest.length ? `<p>${esc(x.rest.join(' · '))}</p>` : ''}${x.ambiguous ? '<p>تشابه أسماء يحتاج مراجعة</p>' : ''}${!x.cards.length && !x.rest.length && !x.ambiguous ? `<p>${nothing}</p>` : ''}${x.outside.length ? `<p data-outside>خارج هذا النطاق: ${esc(x.outside.join(' · '))}</p>` : ''}</div>
  </article>`;
}

function sectorOptions(sectors, cur) {
  return ['', ...new Set([...SECTORS, ...sectors, ...(cur ? [cur] : [])])].map(s => ({ value: s, label: s || '— اختياري —' }));
}

function addForm(store, k, sectors, after, here = null) {
  const ents = listOf(store.full, 'ent').sort((a, b) => String(a.name_ar).localeCompare(String(b.name_ar), 'ar'));
  /* الكيان الحالي معروف فلا يُسأل عنه؛ وبلا كيان حالي يُسأل، فلا يبقى الفرد خارج كيانه */
  const titled = sharingOn(store.full), orgs = titled && !here ? (store.orgs || []).filter(o => canAddInside(store, o.id)) : [];
  openForm({
    title: `＋ مورد`,
    ...(here && canAddInside(store, here.id) ? { intro: `<span data-here>الفرد يُضاف إلى «${esc(here.name)}» مباشرة.${here.council ? ' يظهر في الكيان؛ وليظهر في المجلس أعطه مقعداً.' : ''}</span>` } : {}),
    fields: [
      { name: 'kind', label: 'النوع', type: 'select', value: k, options: [{ value: 'ind', label: 'فرد' }, { value: 'ent', label: 'جهة' }] },
      { name: 'name_ar', label: 'الاسم', required: true },
      ...(titled ? [{ name: 'job_title', label: 'المسمى', placeholder: 'مثال: مدير برامج' }] : []),
      { name: 'affiliation', label: 'الانتماء', type: 'select', value: titled ? '' : 'external', required: titled, options: [...(titled ? [{ value: '', label: 'اختر…' }] : []), { value: 'internal', label: 'داخلي' }, { value: 'external', label: 'خارجي' }] },
      ...(orgs.length ? [{ name: 'org', label: 'الكيان الذي ينتمي إليه', type: 'select', value: '', options: [{ value: '', label: 'يُحدَّد لاحقاً' }, ...orgs.map(o => ({ value: String(o.id), label: nm(o.name_ar) }))] }] : []),
      { name: 'sector', label: 'القطاع', type: 'select', value: '', options: sectorOptions(sectors) },
      { name: 'roles', label: 'أدوار الجهة', type: 'checks', value: [], options: ROLE_KEYS.map(v => ({ value: v, label: ENTITY_ROLES[v].ar })) },
      { name: 'entity_id', label: 'الجهة التي يمثلها', type: 'select', value: '', options: [{ value: '', label: '— لا —' }, ...ents.map(e => ({ value: String(e.id), label: e.name_ar }))] },
      { name: 'notes', label: 'ملاحظات', type: 'textarea', ...(sharingOn(store.full) ? { help: NOTES_HELP } : {}) }
    ],
    confirmLabel: 'أضف',
    confirm: async (d) => {
      if (!String(d.name_ar || '').trim()) { toastError('اكتب الاسم'); return false; }
      const kk = kindKey(d.kind);
      const dup = dupsOf(listOf(store.full, kk), { name_ar: d.name_ar });
      if (dup.length) toastError(`تنبيه: يوجد «${dup[0].name_ar}» باسم مشابه؛ ادمجهما إن كانا واحداً`);
      if (String(d.job_title || '').length > 120) { fieldError('job_title', 'المسمى طويل. الحد 120 حرفاً'); return false; }
      const picked = kk === 'ind' && orgs.find(o => String(o.id) === d.org);
      const row = await createResource(store, kk, { ...d, roles: kk === 'ent' ? d.roles : [], entity_id: kk === 'ind' ? d.entity_id : null }, { after, org: here || (picked ? { id: String(picked.id), name: nm(picked.name_ar) } : null) });
      return row ? undefined : false;
    }
  });
  /* حقول النوع المختار وحده */
  const at = (sel) => document.querySelector(`#modal-body ${sel}`)?.closest('.field'), kind = at('[data-name="kind"]').querySelector('select');
  const only = () => { for (const [x, sel] of [['ind', '[data-name="job_title"]'], ['ind', '[data-name="org"]'], ['ind', '[data-name="entity_id"]'], ['ent', '[data-checks="roles"]']]) { const f = at(sel); if (f) f.hidden = kindKey(kind.value) !== x; } };
  kind.addEventListener('change', only); only();
}

function renderOne(root, store, router, k, rec0) {
  const full = store.full || {};
  const rec = listOf(full, k).find(r => String(r.id) === String(rec0.id));
  if (!rec) { replaceRoute(router, { rt: k, rid: null }); return renderList(root, store, router, k, hashRoute().params); }
  const draw = () => renderOne(root, store, router, k, rec);
  const can = canEditResources(store);
  const scope = currentScope(store), ids = scopeCouncilIds(store, scope);
  const index = resourceTaskIndex(full, heldFor(store));
  if (ids.length && !resourceRows(store, [rec], k, scope, ids, {}, index).length) {
    replaceRoute(router, { rt: k, rid: null }); return renderList(root, store, router, k, hashRoute().params);
  }
  const w = scopedWhere(full, k, rec.id, index, ids, wholeOrg(scope));
  const hist = affHistory(full, k, rec.id);
  const reps = k === 'ent' ? representatives(full, rec.id) : [];
  const ent = k === 'ind' && rec.entity_id ? (full.entities || []).find(e => String(e.id) === String(rec.entity_id) && !e.deleted_at) : null;
  const dups = dupsOf(listOf(full, k), rec);
  const roles = Array.isArray(rec.roles) ? rec.roles : [];

  root.innerHTML = `
    <nav class="rs-crumbs" aria-label="المسار"><a href="${attr(hrefOf({ rt: k }))}">الموارد · ${KIND[k].plural}</a> <span aria-hidden="true">›</span> <span>${esc(nm(rec.name_ar || ''))}</span></nav>
    <section class="rs-hero rs-hero-one" data-rid="${attr(rec.id)}">
      <div class="rs-hero-t">
        <h2 class="rs-h">${KIND[k].icon} ${esc(nm(rec.name_ar || ''))} <span data-badge>${affBadge(rec.affiliation)}${k === 'ind' && full.features?.governance ? ' <small>عام</small>' : ''}</span></h2>
        <p class="rs-sub">${rec.sector ? `<span class="rs-chip">${esc(rec.sector)}</span>` : ''}${ent ? `<a class="rs-chip" href="${attr(hrefOf({ rt: 'ent', rid: ent.id }))}">يمثل ${esc(nm(ent.name_ar || ''))}</a>` : ''}
          ${rec.affiliation_at && AFFILIATION[rec.affiliation] ? `<span>${affLabel(rec.affiliation)} منذ ${esc(dualDate(rec.affiliation_at))}</span>` : ''}</p>
        ${rec.notes ? `<p class="rs-notes">${esc(rec.notes)}</p>` : ''}
        ${dups.length ? `<p class="rs-id">المعرّف · <bdi dir="ltr">${esc(rec.id)}</bdi></p><p class="rs-dup" data-dup>⚠ اسم مشابه · ${dups.map(d => `<a href="${attr(hrefOf({ rt: k, rid: d.id }))}">${esc(nm(d.name_ar))} · <bdi dir="ltr">${esc(d.id)}</bdi></a>`).join('، ')}</p>` : ''}
        ${can ? `<div class="rs-acts">
          <button type="button" class="btn sm primary" data-aff-change>⇄ غيّر الانتماء العام</button>
          <button type="button" class="btn sm ghost" data-edit>✎ تعديل</button>
          ${k === 'ind' ? '<button type="button" class="btn sm ghost" data-rep>🏢 يمثل جهة</button>' : ''}
          <button type="button" class="btn sm ghost" data-merge>⤵ ادمج في…</button>
        </div>` : ''}
      </div>
    </section>
    ${k === 'ent' ? `<section class="rs-sec"><h3 class="rs-h3">الأدوار</h3>
      <div class="rs-roles" role="group" aria-label="أدوار الجهة">${ROLE_KEYS.map(v => `<button type="button" class="rs-role-t" data-role-t="${v}" aria-pressed="${roles.includes(v)}"${can ? '' : ' disabled'}>${roles.includes(v) ? '✓ ' : ''}${ENTITY_ROLES[v].ar}</button>`).join('')}</div>
    </section>
    <section class="rs-sec"><h3 class="rs-h3">الممثلون <span class="rs-n tnum">${reps.length}</span></h3>
      ${reps.length ? `<ul class="rs-ul">${reps.map(p => `<li><a href="${attr(hrefOf({ rt: 'ind', rid: p.id }))}">${esc(nm(p.name_ar))}</a> ${affBadge(p.affiliation)}</li>`).join('')}</ul>` : `<p class="rs-empty">لا ممثلين بعد. ${sharingOn(full) ? 'اختر الجهة من «عدّل بياناته» في ملف الفرد.' : 'اختر الجهة من صفحة الفرد («يمثل جهة»).'}</p>`}
    </section>` : ''}
    ${k === 'ind' ? membershipPanel(store, rec, scope.orgId) : ''}
    <section class="rs-sec" data-where-sec><h3 class="rs-h3">أين يعمل</h3>
      ${w.ambiguous ? '<p class="rs-empty" data-ambiguous>يوجد أكثر من مورد بهذا الاسم. استُبعدت المهام المرتبطة من الإجمالي حتى التحقق من صاحبها.</p>' : ''}
      ${w.count ? `
        ${w.seats.length ? `<h4 class="rs-h4">المقاعد</h4><ul class="rs-ul">${w.seats.map(s => `<li data-seat><a href="#council?id=${encodeURIComponent(s.council_id)}&sec=seats">${esc(nm(s.council.name_ar || ''))}</a> · المقعد <span class="tnum">${esc(s.seat_no)}</span>${s.title ? ` (${esc(s.title)})` : ''} · <b>${esc(SEAT_STATES[s.status]?.ar || s.status)}</b></li>`).join('')}</ul>` : ''}
        ${w.formations.length ? `<h4 class="rs-h4">التشكيلات</h4><ul class="rs-ul">${w.formations.map(x => `<li>${esc(nm(x.formation.name_ar || x.formation.name || ''))}${x.council ? ` · ${esc(nm(x.council.name_ar || ''))}` : ''}</li>`).join('')}</ul>` : ''}
        ${w.tasks.length ? `<h4 class="rs-h4">المهام المطابقة بالاسم</h4><ul class="rs-ul">${w.tasks.slice(0, 20).map(t => `<li>${esc(t.title || '')} · ${t.assignee_individual_id ? 'بمعرّف الفرد' : 'تطابق اسم قديم'}${t.done ? ' <span data-done aria-label="منجزة">✓</span>' : ''}</li>`).join('')}</ul>` : ''}`
      : w.ambiguous ? '' : '<p class="rs-empty">لا يعمل في شيء بعد.</p>'}
    </section>
    <section class="rs-sec"><h3 class="rs-h3">سجل الانتماء</h3>
      ${hist.length ? `<ol class="rs-hist" data-hist>${hist.map(h => `<li><span class="rs-hist-d">${esc(dualDate(h.created_at))}</span>
        <span>${esc(affLabel(h.from_aff))} ← <b>${esc(AFFILIATION[h.to_aff]?.ar || h.to_aff)}</b></span>${h.reason ? `<span class="rs-hist-r">${esc(h.reason)}</span>` : ''}</li>`).join('')}</ol>`
      : '<p class="rs-empty">لا تحولات مسجلة.</p>'}
    </section>`;

  if (k === 'ind') bindMemberships(root, store, rec, scope.orgId, ids, draw);
  bindActions(root, store, router, k, rec, draw);
}

/* أفعال المورد: الانتماء العام والدمج في كل الصفحات؛ والتعديل والتمثيل هنا للجهة، وللفرد ما لم تُفعَّل المشاركة (وبعدها components/person-form.js) */
function bindActions(root, store, router, k, rec, draw) {
  const full = store.full, dups = dupsOf(listOf(full, k), rec), titled = k === 'ind' && sharingOn(full);
  root.querySelector('[data-aff-change]')?.addEventListener('click', () => {
    const to = affNext(rec.affiliation);
    const confirmedSeats = k === 'ind' ? confirmedSeatsOf(full, rec.id) : [];
    openForm({ title: `انتماء «${rec.name_ar}»`, intro: `الآن: <b data-aff-now>${esc(affLabel(rec.affiliation))}</b>. يُسجَّل التحول بسببه وتاريخه.`,
      fields: [{ name: 'to', label: 'الانتماء الجديد', type: 'select', value: to, options: Object.entries(AFFILIATION).map(([v, a]) => ({ value: v, label: a.ar })) },
        { name: 'reason', label: 'السبب', required: true, placeholder: 'مثل: انضم إلى الفريق، انتهى التعاقد…' },
        /* G: مثبت في مقعد والتحويل إلى خارجي ⇒ تنبيه وخيار إعادة المقعد إلى «مقترح» */
        ...(k === 'ind' && confirmedSeats.length ? [{ name: 'seats', label: `⚠ مثبت في ${confirmedSeats.length === 1 ? 'مقعد' : confirmedSeats.length + ' مقاعد'} (${confirmedSeats.map(s => `${nm((full.councils || []).find(c => String(c.id) === String(s.council_id))?.name_ar || '')} · ${s.seat_no}`).join('، ')}). عند التحويل إلى خارجي:`,
          type: 'select', value: 'proposed', options: [{ value: 'proposed', label: 'أعِد المقعد إلى «مقترح»' }, { value: 'keep', label: 'يبقى مثبتاً' }] }] : [])],
      confirmLabel: 'غيّر',
      confirm: async (d) => (await setAffiliation(store, k, rec, d.to, d.reason, { after: draw, seatsToProposed: d.to === 'external' && d.seats === 'proposed' })) ? undefined : false });
  });
  root.querySelector('[data-edit]')?.addEventListener('click', () => openForm({ title: `تعديل «${rec.name_ar}»`, edit: true,
    fields: [{ name: 'name_ar', label: 'الاسم', value: rec.name_ar || '', required: true },
      { name: 'sector', label: 'القطاع', type: 'select', value: rec.sector || '', options: sectorOptions(sectorsOf(listOf(full, k)), rec.sector) },
      { name: 'notes', label: 'ملاحظات', type: 'textarea', value: rec.notes || '' }],
    confirm: async (d) => {
      if (!String(d.name_ar || '').trim()) { toastError('اكتب الاسم'); return false; }
      return (await updateResource(store, k, rec, { name_ar: d.name_ar.trim(), sector: d.sector || null, notes: d.notes || null }, { after: draw })) ? undefined : false;
    } }));
  root.querySelector('[data-rep]')?.addEventListener('click', () => {
    const ents = listOf(full, 'ent').sort((a, b) => String(a.name_ar).localeCompare(String(b.name_ar), 'ar'));
    openForm({ title: `«${rec.name_ar}» يمثل جهة`,
      fields: [{ name: 'entity_id', label: 'الجهة', type: 'select', value: String(rec.entity_id || ''), options: [{ value: '', label: '— لا يمثل جهة —' }, ...ents.map(e => ({ value: String(e.id), label: e.name_ar }))] }],
      confirm: async (d) => (await updateResource(store, 'ind', rec, { entity_id: d.entity_id || null }, { after: draw, label: d.entity_id ? `«${rec.name_ar}» يمثل «${ents.find(e => String(e.id) === d.entity_id)?.name_ar || ''}»` : `«${rec.name_ar}» لا يمثل جهة` })) ? undefined : false });
  });
  root.querySelectorAll('[data-role-t]').forEach(b => b.addEventListener('click', () => toggleRole(store, rec, b.dataset.roleT, { after: draw })));
  root.querySelector('[data-merge]')?.addEventListener('click', () => {
    const others = listOf(full, k).filter(r => String(r.id) !== String(rec.id));
    const dupIds = new Set(dups.map(d => String(d.id)));
    others.sort((a, b) => Number(dupIds.has(String(b.id))) - Number(dupIds.has(String(a.id))) || String(a.name_ar).localeCompare(String(b.name_ar), 'ar'));
    if (!others.length) { toastError('لا مورد آخر للدمج فيه'); return; }
    openForm({ title: `ادمج «${rec.name_ar}» في…`, intro: titled ? 'تُنقل المقاعد والتشكيلات إلى المورد المختار، ثم يذهب هذا الملف إلى المحذوفات.' : 'يُنقل كل ما يخصه (المقاعد والتشكيلات والممثلون والأعمال التي هو عميلها) إلى المورد المختار، ثم يذهب هو إلى المحذوفات.',
      fields: [{ name: 'into', label: 'المورد الباقي', type: 'select', value: String(others[0].id),
        options: others.map(r => ({ value: String(r.id), label: `${r.name_ar}${dupIds.has(String(r.id)) ? ' · اسم مشابه · ' + r.id : ''}` })) }],
      confirmLabel: 'معاينة',
      confirm: async (d) => {
        const into = others.find(r => String(r.id) === String(d.into));
        const plan = into && mergePlan(full, k, rec, into);
        if (!plan) return false;
        /* ما يمنع الدمج يُقال قبل زر «ادمج»، لا بعده */
        if (titled) await ensureNames(store);
        const ties = titled ? await mergeTies(store, rec, linkedTaskIds(store, rec.id)) : [], names = titled ? mergeNamesLine(store, rec.id) : '';
        if (ties.length) { setTimeout(() => confirmDlg({ title: 'لا يُدمج بعد', message: `انقل هذه أولاً أو أزلها:\n${ties.map(t => '• ' + t).join('\n')}`, confirmLabel: 'افتح الملف',
          onConfirm: () => { location.hash = hrefOf({ rt: 'ind', rid: rec.id, tab: 'works' }); } }), 50); return; }
        setTimeout(() => confirmDlg({ title: 'معاينة الدمج',
          message: `«${rec.name_ar}» ← «${into.name_ar}»: يُنقل ${plan.line}${plan.clash.length ? ' — تعارض: الاثنان في مقعدين بالمجلس نفسه' : ''}، ثم يُحذف «${rec.name_ar}» (قابل للتراجع).${names ? `\n${names}.` : ''}${titled ? '\nالمهام المنجزة ومهام كتبها غيرك تبقى على الاسم القديم.' + (isOwner(store) ? '' : '\nوبيانات التواصل إن وُجدت لا تنتقل؛ يراها المالك.') : ''}`,
          confirmLabel: 'ادمج', danger: true,
          onConfirm: () => mergeResource(store, k, rec, into, { after: () => { replaceRoute(router, { rt: k, rid: into.id }); renderResources(root, store, router, hashRoute().params); } }) }), 50);
      } });
  });
}
