import { personOptions } from '../governance-model.js';
/**
 * views/reqs.js (U4 «متطلبات المجلس ومهامه»)
 *   مصفوفة المجالس × المتطلبات (renderMatrix)، بفلاتر في رابط الصفحة المضيفة
 *   قسم المتطلبات في صفحة المجلس (#council?id=ID&sec=reqs): renderReqsOf:
 *                                        الحالة، الموعد، المسؤول، الملاحظة، «أسند…»، «＋ متطلب»، الترتيب، والمتأخر أولاً والمنجز مطوي
 *   #reqs?tpl=1 «القوالب…» للمالك: مجمّعة بالكيان ثم النوع.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { groupByEntity } from '../entity-group-model.js';   /* S3 */
import { isOwnerOf, atTopLevel } from '../components/entity-groups.js';
import { beside } from '../ar.js';
import { resolveKind, kindLabel, councilTypes } from '../kind-model.js';
import { REQ_STATES, REQ_KEYS, LENSES, reqsOn, reqsOf, reqSummary, reqMatrix, groupAggregate, seedRows, templateGroups } from '../reqs-model.js';
import { canEditReqs, canEditTemplates, seedCouncil, setReqStatus, nextStatus, editReq, addReq, moveReq, removeReq, assignReq,
  addTemplate, updateTemplate, moveTemplate, removeTemplate } from '../reqs-actions.js';
import { requestCompletionFor } from '../council-card-actions.js';   /* T4: «اطلب الإكمال» الواحد */
import { seatsOf } from '../seats-model.js';
import { openForm, confirm as confirmDlg } from '../components/modal.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { councilReach } from '../task-share.js';
import { riyadhToday, addDays, dualDate } from '../dates.js';
import { currentScope, scopeCouncilIds, councilInScope, hashRoute } from '../scope.js';

function replaceRoute(router, patch) {
  const { view, params } = hashRoute();   /* الصفحة المضيفة للمصفوفة: #councils أو #org */
  const next = { ...params, ...patch };
  for (const k of Object.keys(patch)) if (next[k] == null || next[k] === '') delete next[k];   /* f_o الفارغ «الكل» الصريح يبقى */
  const qs = new URLSearchParams(next).toString();
  history.replaceState(history.state, '', `#${view}${qs ? '?' + qs : ''}`);
  if (router) router.currentRoute = { view, params: next };
  return next;
}
const cell = (r) => r
  ? `<span class="rq-cell" data-st="${r.status}"${r.overdue ? ' data-overdue="1"' : ''} title="${attr(`${r.title}: ${r.state_ar}${r.overdue ? ' · متأخر' : ''}`)}"><span aria-hidden="true">${r.icon}</span><span class="sr-only">${esc(r.state_ar)}${r.overdue ? '، متأخر' : ''}</span></span>`
  : '<span class="rq-cell" data-st="none" aria-label="غير مطلوب">·</span>';

/**
 * مصفوفة المجالس × المتطلبات: في «كل المجالس» وصفحة الكيان (cv=reqs).
 * opts: writeParams(patch) يكتب ql/qk/qs/qo في رابط الصفحة المضيفة، again() يعيد رسمها، lensDefault التجميع بلا ql،
 *       embedded بلا عنوان (للصفحة عنوانها)، oneOrg داخل كيان: بلا رأس كيان، lead للقراءة بلا أفعال جماعية.
 */
export function renderMatrix(root, store, router, params, all, { writeParams = (p) => replaceRoute(router, p), again = null, lensDefault = 'org', embedded = false, oneOrg = false, lead = false } = {}) {
  const ids = scopeCouncilIds(store, currentScope(store));
  const councils = all.filter(c => councilInScope(store, c.id, ids));
  const today = riyadhToday();
  const lens = LENSES[params.ql] ? params.ql : lensDefault;
  const f = { kind: params.qk || '', status: REQ_STATES[params.qs] ? params.qs : '', overdue: params.qo === '1' };
  const M = reqMatrix(store.full, councils, { orgs: store.full?.orgs || [], kinds: councilTypes(store.councilKinds), lens, today, ...f });
  const kinds = councilTypes(store.councilKinds);
  const kindOf = (c) => kindLabel('council', resolveKind('council', c, { kinds }), kinds);   /* S1 */
  const unseeded = lead ? [] : councils.filter(c => canEditReqs(store, c) && seedRows(store.full, c).length);
  const incomplete = lead ? [] : councils.filter(c => canEditReqs(store, c) && reqsOf(store.full, c, today).some(r => r.status !== 'done' && r.status !== 'na'));
  const draw = again || (() => renderMatrix(root, store, router, hashRoute().params, all, { writeParams, lensDefault, embedded, oneOrg, lead }));
  /* S3 (R2): عدسة الكيان في «منظومة قيمة»: الكيان بترتيبه ثم نوع المجلس، و«بلا كيان» آخراً؛ داخل كيان بلا رأس كيان */
  const top = lens === 'org' && (embedded || atTopLevel(store));
  const groupsView = lens !== 'org' ? M.groups
    : top ? groupByEntity(M.groups.flatMap(g => g.rows), r => r.council.id, store.full, { kindType: 'council' }).map(eg => {
      const rows = eg.kindGroups.flatMap(k => k.items);
      return { key: eg.key, name_ar: eg.name, eg, rows, ...(oneOrg ? { head: false } : {}), kinds: eg.kindGroups, agg: groupAggregate(rows) };
    })
    : M.groups.map(g => ({ ...g, head: M.groups.length > 1 ? undefined : false }));
  root.innerHTML = `
    <section class="rq-hero">
      <div>${embedded ? '' : '<h2 class="rq-h">متطلبات المجالس</h2>'}
        <p class="rq-sub">${M.count} ${beside(M.count, 'council')} · ${LENSES[lens]}</p></div>
      <div class="rq-acts">
        ${unseeded.length ? `<button type="button" class="btn sm primary" data-seed-all>＋ أضف المتطلبات من القوالب (${unseeded.length})</button>` : ''}
        ${incomplete.length && store.tasksEnabled ? `<button type="button" class="btn sm ghost" data-request-all>📨 اطلب الإكمال (${incomplete.length})</button>` : ''}
        <a class="btn sm ghost" href="#reqs?tpl=1" data-tpl>القوالب…</a>
      </div>
    </section>
    <div class="rq-filters" role="group" aria-label="العرض والفلاتر">
      <div class="rq-lens" role="radiogroup" aria-label="التجميع">
        ${Object.entries(LENSES).map(([k, l]) => `<button type="button" role="radio" class="rq-chip" data-lens="${k}" aria-checked="${k === lens}">${l}</button>`).join('')}
      </div>
      <label class="rq-f">النوع <select data-f="qk"><option value="">الكل</option>${kinds.map(k => `<option value="${attr(k.id)}"${String(k.id) === f.kind ? ' selected' : ''}>${esc(k.label_ar)}</option>`).join('')}</select></label>
      <label class="rq-f">الحالة <select data-f="qs"><option value="">الكل</option>${REQ_KEYS.map(k => `<option value="${k}"${k === f.status ? ' selected' : ''}>${REQ_STATES[k].icon} ${REQ_STATES[k].ar}</option>`).join('')}</select></label>
      <label class="rq-f rq-check"><input type="checkbox" data-f="qo"${f.overdue ? ' checked' : ''}> المتأخر فقط</label>
    </div>
    <div class="rq-legend" aria-label="مفتاح الحالات">${REQ_KEYS.map(k => `<span class="rq-lg"><span class="rq-cell" data-st="${k}" aria-hidden="true">${REQ_STATES[k].icon}</span>${REQ_STATES[k].ar}</span>`).join('')}
      <span class="rq-lg"><span class="rq-cell" data-st="pending" data-overdue="1" aria-hidden="true">○</span>متأخر</span></div>
    ${M.count ? `<div class="rq-scroll" tabindex="0" role="region" aria-label="مصفوفة المتطلبات">
      <table class="rq-table">
        <thead><tr><th scope="col" class="rq-cn">المجلس</th><th scope="col">الإنجاز</th>${M.columns.map(c => `<th scope="col" class="rq-col"><span>${esc(c.title)}</span></th>`).join('')}</tr></thead>
        ${groupsView.map(g => `<tbody data-group="${attr(g.key)}"${g.eg ? ` data-eg-org="${attr(g.eg.key)}"` : ''}>
          ${g.head === false ? '' : `<tr class="rq-grp"><th scope="rowgroup" colspan="${M.columns.length + 2}">
            <span class="rq-grp-n eg-org-h">${esc(nm(g.name_ar))}${g.eg && !g.eg.org && isOwnerOf(store) ? ' <a class="eg-move" href="#build?at=setup" data-eg-move>انقل إلى كيان…</a>' : ''}</span>
            <span class="rq-agg tnum" data-agg>${g.agg.councils} ${beside(g.agg.councils, 'council')} · متوسط ${g.agg.avg}%${g.agg.overdue ? ` · ⚠ ${g.agg.overdue} متأخر` : ''}${g.agg.mostMissing ? ` · الأكثر نقصاً: «${esc(g.agg.mostMissing.title)}» (${g.agg.mostMissing.count})` : ''}</span>
          </th></tr>`}
          ${(g.kinds || [{ kind: null, items: g.rows }]).map(k => `${k.kind ? `<tr class="rq-kind" data-eg-kind="${attr(k.kind.id)}"><th scope="rowgroup" colspan="${M.columns.length + 2}" class="eg-kind-h">${esc(k.kind.label)}</th></tr>` : ''}
          ${k.items.map(r => `<tr class="rq-row" data-council="${attr(r.council.id)}">
            <th scope="row" class="rq-cn"><a href="#council?id=${encodeURIComponent(r.council.id)}&sec=reqs">${esc(nm(r.council.name_ar || ''))}</a>
              <small>${esc(lens === 'kind' ? r.org_name : kindOf(r.council))}</small></th>
            <td class="tnum rq-pct">${r.sum.seeded ? `${r.sum.done}/${r.sum.total}` : '—'}${r.sum.overdue ? ` <span class="rq-od">⚠ ${r.sum.overdue}</span>` : ''}</td>
            ${M.columns.map(c => `<td>${cell(r.cells.get(c.key))}</td>`).join('')}
          </tr>`).join('')}`).join('')}
        </tbody>`).join('')}
      </table></div>` : '<p class="rq-empty">لا مجالس تطابق الفلاتر.</p>'}`;

  root.querySelectorAll('[data-lens]').forEach(b => b.addEventListener('click', () => { writeParams({ ql: b.dataset.lens === lensDefault ? '' : b.dataset.lens }); draw(); }));
  root.querySelectorAll('[data-f]').forEach(el => el.addEventListener('change', () => {
    writeParams({ [el.dataset.f]: el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value }); draw();
  }));
  root.querySelector('[data-seed-all]')?.addEventListener('click', () => confirmDlg({ title: 'أضف المتطلبات من القوالب',
    message: `تُضاف متطلبات القوالب الناقصة إلى ${unseeded.length} ${unseeded.length === 1 ? 'مجلس' : 'مجالس'}: ${unseeded.map(c => `«${nm(c.name_ar)}» (${seedRows(store.full, c).length})`).join('، ')}.`,
    confirmLabel: 'أضفها', onConfirm: async () => { for (const c of unseeded) await seedCouncil(store, c); draw(); } }));
  root.querySelector('[data-request-all]')?.addEventListener('click', () => requestCompletionFor(store, incomplete, { after: draw }));
}

/* المرشحون للمسؤولية: أعضاء مقاعد المجلس أولاً ثم بقية الأفراد */
function ownerOptions(store, council) {
  const seatIds = new Set(seatsOf(store.full, council).filter(s => s.person).map(s => String(s.person.id)));
  const people = (store.full?.individuals || []).filter(p => !p.deleted_at)
    .sort((a, b) => Number(seatIds.has(String(b.id))) - Number(seatIds.has(String(a.id))) || String(a.name_ar || '').localeCompare(String(b.name_ar || ''), 'ar'));
  return [{ value: '', label: '— بلا مسؤول —' }, ...people.map(p => ({ value: String(p.id), label: `${p.name_ar}${seatIds.has(String(p.id)) ? ' · عضو' : ''}` }))];
}

/* T4: ترتيب القراءة في صفحة المجلس: المتأخر ثم الناقص، والمنجز وما لا ينطبق مطويان (الترتيب المحفوظ باقٍ داخل كل قسم) */
export function reqSections(list = []) {
  const open = list.filter(r => r.status !== 'done' && r.status !== 'na');
  return { late: open.filter(r => r.overdue), missing: open.filter(r => !r.overdue), done: list.filter(r => r.status === 'done' || r.status === 'na') };
}

/**
 * T4: متطلبات مجلس واحد داخل صفحته (#council?id=ID، views/council.js). host حاوية القسم، وafter يعيد رسم الصفحة كلها
 * بعد كل حفظ و«تراجع»، وcan=false (القيادة أو بلا كتابة) قراءة بلا أزرار. openDone: حال طيّ «المنجز» بين رسمين.
 */
export function renderReqsOf(host, store, council, { can = false, after = () => {}, openDone = false, onToggle = null } = {}) {
  const today = riyadhToday();
  const list = reqsOf(store.full, council, today);
  const sum = reqSummary(list);
  const toSeed = can ? seedRows(store.full, council) : [];
  const sec = reqSections(list);
  const items = (rows) => rows.map((r, i) => reqItem(r, can, i, rows.length)).join('');
  host.innerHTML = `
    <div class="gv-sec-line"><span class="tnum" data-req-line>${esc(list.length ? sum.line : 'لم تُنشأ متطلبات')}</span>
      ${list.length ? `<span class="rq-bar" aria-hidden="true"><i style="width:${sum.pct}%"></i></span>` : ''}
      ${toSeed.length ? `<button type="button" class="btn sm${list.length ? ' ghost' : ' primary'}" data-seed data-mut>＋ من القوالب (${toSeed.length})</button>` : ''}
      ${can ? '<button type="button" class="btn sm ghost" data-add>＋ متطلب</button>' : ''}</div>
    ${sec.late.length + sec.missing.length ? `<ol class="rq-list" aria-label="المتطلبات الناقصة">${items(sec.late)}${items(sec.missing)}</ol>`
      : list.length ? '<p class="gv-ok">✓ كل المتطلبات منجزة</p>' : `<p class="rq-empty">${can ? 'أضفها من القوالب أو أضف متطلباً.' : 'لا متطلبات مسجّلة لهذا المجلس.'}</p>`}
    ${sec.done.length ? `<details class="gv-done" data-req-done${openDone ? ' open' : ''}><summary>المنجز وما لا ينطبق (${sec.done.length})</summary><ol class="rq-list" aria-label="المتطلبات المنجزة">${items(sec.done)}</ol></details>` : ''}`;
  host.querySelector('[data-req-done]')?.addEventListener('toggle', (e) => onToggle?.(e.target.open));
  const root = host;

  const byId = (id) => list.find(r => String(r.id) === String(id));
  const opts = { after };
  root.querySelector('[data-seed]')?.addEventListener('click', () => confirmDlg({ title: 'أضف المتطلبات من القوالب',
    message: `يُضاف: ${toSeed.map(r => `«${r.title}»`).join('، ')}.`, confirmLabel: 'أضفها', onConfirm: () => seedCouncil(store, council, opts) }));
  root.querySelector('[data-add]')?.addEventListener('click', () => openForm({ title: 'متطلب جديد',
    fields: [{ name: 'title', label: 'العنوان' }, { name: 'due_on', label: 'الموعد', type: 'date' },
      { name: 'owner', label: 'المسؤول', type: 'select', value: '', options: ownerOptions(store, council) }, { name: 'note', label: 'ملاحظة', type: 'textarea' }],
    confirm: async (d) => (await addReq(store, council, { title: d.title, due_on: d.due_on || null, owner_individual_id: d.owner || null, note: d.note }, opts)) ? undefined : false }));
  root.querySelectorAll('[data-status]').forEach(b => b.addEventListener('click', () => { const r = byId(b.dataset.status); setReqStatus(store, council, r, nextStatus(r.status), opts); }));
  root.querySelectorAll('[data-na]').forEach(b => b.addEventListener('click', () => { const r = byId(b.dataset.na); setReqStatus(store, council, r, r.row.status === 'na' ? 'pending' : 'na', opts); }));
  root.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => {
    const r = byId(b.dataset.edit);
    openForm({ title: `تعديل «${r.title}»`, fields: [
      { name: 'title', label: 'العنوان', value: r.title }, { name: 'due_on', label: 'الموعد', type: 'date', value: r.row.due_on || '' },
      { name: 'owner', label: 'المسؤول', type: 'select', value: r.row.owner_individual_id || '', options: ownerOptions(store, council) },
      { name: 'note', label: 'ملاحظة', type: 'textarea', value: r.row.note || '' }],
    confirm: async (d) => (await editReq(store, council, r, { title: d.title, due_on: d.due_on, owner_individual_id: d.owner, note: d.note }, opts)) ? undefined : false });
  }));
  root.querySelectorAll('[data-assign]').forEach(b => b.addEventListener('click', () => {
    const r = byId(b.dataset.assign);
    openForm({ title: `أسند «${r.title}»`, intro: `تُنشأ مهمة على المجلس؛ اكتمالها يجعل المتطلب «منجزاً».${councilReach(store, council) ? '<br><span data-reach aria-live="polite"></span>' : ''}`,
      fields: [...(store.full.features?.governance ? [{ name: 'assignee_individual_id', label: 'الفرد من الدليل', type: 'select', value: r.owner?.id || '', options: [{ value:'', label: 'بلا ربط بفرد' }, ...personOptions(store.full)] }] : []), { name: 'assignee', label: 'المكلَّف', value: r.owner?.name_ar || '' }, { name: 'due_date', label: 'الموعد', type: 'date', value: r.row.due_on || addDays(today, 14) }],
      confirmLabel: 'أسند', confirm: async (d) => (await assignReq(store, council, r, { assignee: d.assignee, assignee_individual_id: d.assignee_individual_id, due_date: d.due_date || null }, opts)) ? undefined : false });
    /* الجملة تتبع من اختير الآن */
    const body = document.querySelector('#modal-body'), el = (k) => body?.querySelector(`[data-name="${k}"]`), line = body?.querySelector('[data-reach]');
    const say = () => { line.textContent = councilReach(store, council, { assignee: el('assignee')?.value || '', assignee_individual_id: el('assignee_individual_id')?.value || null }); };
    if (line) { say(); for (const k of ['assignee', 'assignee_individual_id']) el(k)?.addEventListener('change', say); }
  }));
  root.querySelectorAll('[data-move]').forEach(b => b.addEventListener('click', () => moveReq(store, council, b.dataset.id, Number(b.dataset.move),
    { ...opts, within: Object.values(sec).find(rows => rows.some(r => String(r.id) === b.dataset.id)).map(r => String(r.id)) })));
  root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
    const r = byId(b.dataset.del);
    confirmDlg({ title: 'حذف المتطلب', message: `يُحذف «${r.title}» من المجلس (يمكن التراجع).`, confirmLabel: 'احذف', danger: true, onConfirm: () => removeReq(store, council, r, opts) });
  }));
}

function reqItem(r, can, i, n) {
  const meta = [
    r.row.due_on ? `<span class="rq-due${r.overdue ? ' is-late' : ''}">${r.overdue ? '⚠ متأخر · ' : ''}${esc(dualDate(r.row.due_on))}</span>` : '',
    r.owner ? `<span>👤 ${esc(nm(r.owner.name_ar || ''))}</span>` : '',
    r.task ? `<a class="rq-task" data-task-link href="#tasks">📋 ${r.task.done ? 'مهمة منجزة' : 'مرتبط بمهمة مفتوحة'}${r.task.assignee ? ` · ${esc(r.task.assignee)}` : ''}</a>` : '',
    r.auto === 'seats' ? '<span>يُحسب من المقاعد</span>' : ''
  ].filter(Boolean).join('');
  const statusBtn = r.taskOpen
    ? `<span class="rq-st" data-st="${r.status}" data-linked aria-hidden="true">${r.icon}</span>`
    : can && r.auto !== 'seats' && r.status !== 'na'
    ? `<button type="button" class="rq-st" data-status="${attr(r.id)}" data-mut data-st="${r.status}" aria-label="${attr(`الحالة: ${r.state_ar} — انقر للتالية`)}">${r.icon}</button>`
    : `<span class="rq-st" data-st="${r.status}" aria-hidden="true">${r.icon}</span>`;
  const assign = can && !r.task && r.auto !== 'seats' && r.status !== 'done' && r.status !== 'na';
  return `<li class="rq-item" data-req="${attr(r.id)}" data-st="${r.status}"${r.overdue ? ' data-overdue="1"' : ''}>
    ${statusBtn}
    <div class="rq-body"><b class="rq-t">${esc(r.title)}</b> <span class="rq-pill" data-st="${r.status}">${esc(r.state_ar)}</span>
      ${meta ? `<div class="rq-meta">${meta}</div>` : ''}${r.row.note ? `<p class="rq-note">${esc(r.row.note)}</p>` : ''}</div>
    ${assign ? `<button type="button" class="btn sm ghost" data-assign="${attr(r.id)}">أسند…</button>` : ''}
    ${can ? `<details class="gv-more"><summary aria-label="${attr(`أفعال «${r.title}»`)}" title="أفعال أخرى">⋯</summary><div class="gv-more-a">
      <button type="button" class="btn sm ghost" data-edit="${attr(r.id)}" aria-label="${attr(`تعديل ${r.title}`)}">✎ تعديل</button>
      <button type="button" class="btn sm ghost" data-na="${attr(r.id)}" data-mut>${r.row.status === 'na' ? 'ينطبق' : 'لا ينطبق'}</button>
      <button type="button" class="btn sm ghost" data-move="-1" data-id="${attr(r.id)}" aria-label="${attr(`أعلى: ${r.title}`)}"${i === 0 ? ' disabled' : ''}>↑</button>
      <button type="button" class="btn sm ghost" data-move="1" data-id="${attr(r.id)}" aria-label="${attr(`أسفل: ${r.title}`)}"${i === n - 1 ? ' disabled' : ''}>↓</button>
      <button type="button" class="btn sm ghost" data-del="${attr(r.id)}" aria-label="${attr(`حذف ${r.title}`)}">🗑</button>
    </div></details>` : ''}
  </li>`;
}

/* #reqs?tpl=1 */
export function renderReqTemplates(root, store, router) {
  if (!reqsOn(store)) {
    root.innerHTML = `<section class="rq-hero"><h2 class="rq-h">قوالب المتطلبات</h2></section>
      <div class="tk-setup">لتفعيل المتطلبات طبّق ترحيل <code>v6_102_council_reqs.sql</code> ثم أعد التحميل.</div>`;
    return;
  }
  const draw = () => renderReqTemplates(root, store, router);
  const can = canEditTemplates(store);
  const orgs = (store.full?.orgs || []).filter(o => !o.deleted_at);
  const kinds = store.councilKinds || [];
  const G = templateGroups(store.full, { orgs, kinds });
  const orgOpts = [{ value: '', label: 'كل الكيانات (افتراضي)' }, ...orgs.map(o => ({ value: String(o.id), label: o.name_ar }))];
  const kindOpts = [{ value: '', label: 'كل الأنواع' }, ...kinds.map(k => ({ value: String(k.id), label: k.label_ar }))];
  root.innerHTML = `
    <section class="rq-hero"><div><h2 class="rq-h">قوالب المتطلبات</h2>
      <p class="rq-sub">مبنية للكيان: الأخص يغلب (كيان ونوع ← كيان ← نوع ← الافتراضي) عند تطابق العنوان.</p></div>
      <div class="rq-acts">${can ? '<button type="button" class="btn sm primary" data-tadd>＋ قالب</button>' : ''}</div></section>
    ${can ? '' : '<p class="rq-empty">القوالب يعدّلها المالك وحده.</p>'}
    ${G.map(og => `<section class="rq-tg" data-org="${attr(og.org_id || '')}"><h3 class="rq-tg-h">${esc(nm(og.name_ar))}</h3>
      ${og.kinds.map(kg => `<div class="rq-tk"><h4>${esc(kg.label_ar)}</h4><ol class="rq-tl">
        ${kg.items.map((t, i) => `<li data-tpl-id="${attr(t.id)}"><span>${esc(t.title)}${t.auto_kind === 'seats' ? ' <small>(محسوب)</small>' : ''}</span>
          ${can ? `<span class="rq-item-a">
            <button type="button" class="btn sm ghost" data-tedit="${attr(t.id)}" aria-label="${attr(`تعديل ${t.title}`)}">✎</button>
            <button type="button" class="btn sm ghost" data-tmove="-1" data-id="${attr(t.id)}" aria-label="${attr(`أعلى: ${t.title}`)}"${i === 0 ? ' disabled' : ''}>↑</button>
            <button type="button" class="btn sm ghost" data-tmove="1" data-id="${attr(t.id)}" aria-label="${attr(`أسفل: ${t.title}`)}"${i === kg.items.length - 1 ? ' disabled' : ''}>↓</button>
            <button type="button" class="btn sm ghost" data-tdel="${attr(t.id)}" aria-label="${attr(`حذف ${t.title}`)}">🗑</button></span>` : ''}</li>`).join('')}
      </ol></div>`).join('')}</section>`).join('')}`;
  const all = G.flatMap(og => og.kinds.flatMap(kg => kg.items.map(t => ({ t, items: kg.items }))));
  const find = (id) => all.find(x => String(x.t.id) === String(id));
  root.querySelector('[data-tadd]')?.addEventListener('click', () => openForm({ title: 'قالب متطلب', fields: [
    { name: 'title', label: 'العنوان' }, { name: 'org_id', label: 'الكيان', type: 'select', value: '', options: orgOpts },
    { name: 'council_kind', label: 'نوع المجلس', type: 'select', value: '', options: kindOpts }],
  confirm: async (d) => (await addTemplate(store, d, { after: draw })) ? undefined : false }));
  root.querySelectorAll('[data-tedit]').forEach(b => b.addEventListener('click', () => { const { t } = find(b.dataset.tedit);
    openForm({ title: `تعديل «${t.title}»`, fields: [{ name: 'title', label: 'العنوان', value: t.title },
      { name: 'org_id', label: 'الكيان', type: 'select', value: t.org_id || '', options: orgOpts },
      { name: 'council_kind', label: 'نوع المجلس', type: 'select', value: t.council_kind || '', options: kindOpts }],
    confirm: async (d) => (await updateTemplate(store, t, d, { after: draw })) ? undefined : false }); }));
  root.querySelectorAll('[data-tmove]').forEach(b => b.addEventListener('click', () => { const x = find(b.dataset.id); moveTemplate(store, x.items, x.t.id, Number(b.dataset.tmove), { after: draw }); }));
  root.querySelectorAll('[data-tdel]').forEach(b => b.addEventListener('click', () => { const { t } = find(b.dataset.tdel);
    confirmDlg({ title: 'حذف القالب', message: `يُحذف «${t.title}» من القوالب؛ المتطلبات المبذورة منه باقية.`, confirmLabel: 'احذف', danger: true,
      onConfirm: () => removeTemplate(store, t, { after: draw }) }); }));
}
