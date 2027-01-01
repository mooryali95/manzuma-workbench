/**
 * components/works-table.js (R5 «مكتب التشغيل»)
 * جدول الأعمال القابل للتحرير في «كل المحافظ» (التشغيل وحده):
 *   العنوان · النوع · المحفظة · المجلس · المسؤول · الحالة/الحكم · المعلم التالي · الموعد.
 *  • تحرير في السطر للحالة والمسؤول والموعد، ثم «تراجع» (offerUndo).
 *  • خانات وشريط جماعي (bulk-bar): نقل محفظة · تغيير الحالة · أسند · أرشفة — معاينة واحدة (confirmDiff، والمُسنَد إليه يُطلب فيها)
 *    ثم التطبيق ثم «تراجع» واحد للدفعة. الأرشفة حساسة: تُرفض دون اتصال.
 *  • الصفوف من worksAtLevel (المصدر الواحد) فتتبع المستوى وشريط السياق، ثم فلتر المجلس/المحفظة في الرابط.
 *  • لا أدوات تحرير لمن لا يكتب في مجلس الصف (canWriteCouncil).
 *  • 390px: الجدول بطاقات (CSS) بلا تمرير أفقي.
 *  • T5 «بيت واحد لكل وظيفة»: هنا وحده التعديل الجماعي للأعمال (الصفحات الأخرى ترسل «تعديل جماعي في اللوحة»)،
 *    و«يشمل المؤرشف» (?arch=1، مفتاح في شريط الفلاتر الموحّد) يضيف المؤرشفة للقراءة ويشرح فرق العدد بحاشية الأساس.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { trackCouncil } from '../terms.js';   /* T3 */
import { worksAtLevel, verdictOf, verdictLabel, isDone as isDoneWork } from '../health-model.js';
import { resolveHome } from '../hierarchy-model.js';
import { resolveLevel, applyLevel, TOP } from '../level-model.js';
import { effectiveParams } from '../scope.js';
import { parseBoardScoped } from '../filters.js';   /* R6: جدول «كل المحافظ»: المجلس وسم xc وحده */
import { viewAccess } from './cockpit.js';
import { canWriteCouncil } from '../queue-actions.js';
import { workRows, editPlan, BULK_ACTIONS, bulkActionsFor, actionFits, STATUS_AR, EDIT_STATUSES } from '../works-table-model.js';
import { finishedFilter } from '../context-model.js';   /* T5: مرشّح السياق (xc/xk/xt/xs والفترة) للمؤرشفة والمنجزة */
import { isOwnerOf } from './entity-groups.js';
import { execEdit } from '../works-table-actions.js';
import { bulkBarHtml, bindBulkBar } from './bulk-bar.js';
import { confirmDiff, confirmImpact } from './impact-dialog.js';
import { offerUndo } from './undo.js';
import { splitUnified } from './work-merge-dialog.js';   /* v6_120 */
import { toastError, friendlyError, toastInfo } from './toast.js';
import { closedSectionHtml } from './close-work.js';   /* C1 */
import { visibleWorks, liveWork, archivedIn, unarchivedScope, seesPortfolios } from '../visible-works.js';
import { lifeOf } from '../lifecycle-model.js';
import { basisChip } from './kpi-glossary.js';   /* T1: حاشية الأساس */
import { dualDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { sharingOn } from '../task-core.js';
import { peopleOptions, oldOption, OLD } from '../responsible.js';
import { matchesTags } from '../tags-model.js';   /* C3: فلتر الوسوم الحرة (tg) */
import { freeTagsHtml } from './work-badges.js';
import { findWorkRow } from '../links-model.js';

const sel = new Set();
const S = (x) => String(x ?? '');
const VERDICT_CLASS = { late: 'bad', at_risk: 'warn', on_track: 'good', noplan: 'muted', paused: 'muted' };

export function worksTableRows(store, params = {}) {
  const full = store.full || {};
  let level = null;
  try { if (store.orgsEnabled) level = resolveLevel('board', effectiveParams(params), full); } catch { level = null; }
  const f = parseBoardScoped(params);
  const cs = f._cFromO ? [] : f.c.map(String), pfs = f.pf.map(String);
  const today = riyadhToday();
  const access = viewAccess(store);
  const works = worksAtLevel(store, level, access).filter(w => {
    if (f.tg?.length && !matchesTags(w, f.tg)) return false;
    if (!cs.length && !pfs.length) return true;
    const h = resolveHome(w, full);
    if (cs.length && !cs.includes(S(h.councilId))) return false;
    return !pfs.length || pfs.includes(S(h.portfolioId));
  });
  return workRows(full, works, {
    home: (w) => resolveHome(w, full), today,
    verdict: (w) => verdictOf(store, w, today), verdictLabel: (w) => verdictLabel(store, w, today),
    /* المراحل اليدوية من البيانات كلها (store.full) لا من حالة المجلس الحالي */
    phasesOf: (id) => (full.project_phases || []).filter(p => String(p.item_id) === id),
    canWrite: (_w, cid) => canWriteCouncil(store, cid)
  });
}

/* C1/D1: الأعمال المنجزة (المغلقة والمكتملة بالحالة) في النطاق نفسه (خارج العدّ؛ تُعرض مطوية «المكتملة (n)») */
export function closedWorksAt(store, params = {}) {
  const full = store.full || {};
  let level = null;
  try { if (store.orgsEnabled) level = resolveLevel('board', effectiveParams(params), full); } catch { level = null; }
  const f = parseBoardScoped(params);
  const cs = f._cFromO ? [] : f.c.map(String), pfs = f.pf.map(String);
  return visibleWorks(full, viewAccess(store), { level: level || undefined, filter: finishedFilter() || undefined }).filter(w => {
    if (!isDoneWork(w)) return false;   /* D1: المغلق والمكتمل معاً */
    if (f.tg?.length && !matchesTags(w, f.tg)) return false;
    if (!cs.length && !pfs.length) return true;
    const h = resolveHome(w, full);
    if (cs.length && !cs.includes(S(h.councilId))) return false;
    return !pfs.length || pfs.includes(S(h.portfolioId));
  });
}

/* T5: المؤرشفة (لا المحذوفة) في النطاق نفسه، بعلمها أو بأبيها (archivedIn: عكس visibleWorks)، فلا عمل يغيب عن القائمتين ولا يظهر فيهما.
   مجلس مؤرشف يبقى من كيانه هنا (unarchivedScope) كي تُسرد أعماله في مستوى الكيان */
export function archivedWorksAt(store, params = {}) {
  const full = store.full || {};
  const access = viewAccess(store);
  if (!seesPortfolios(access)) return [];
  let level = null;
  try { if (store.orgsEnabled) level = resolveLevel('board', effectiveParams(params), full); } catch { level = null; }
  const f = parseBoardScoped(params);
  const cs = f._cFromO ? [] : f.c.map(String), pfs = f.pf.map(String);
  const seeC = typeof access?.canSeeCouncil === 'function' ? access.canSeeCouncil : null;
  const ctx = finishedFilter();   /* سياق «المكتملة» نفسه: السياق الذي يحصر الحية ومعه يوم الإغلاق */
  const archived = archivedIn(full);
  return applyLevel(unarchivedScope(full), level || TOP).works.filter(w => {
    if (!w || w.deleted_at || !archived(w)) return false;
    if (ctx && !ctx(w)) return false;
    if (f.tg?.length && !matchesTags(w, f.tg)) return false;
    const h = resolveHome(w, full);
    if (seeC && h.councilId != null && !seeC(S(h.councilId))) return false;
    if (cs.length && !cs.includes(S(h.councilId))) return false;
    return !pfs.length || pfs.includes(S(h.portfolioId));
  });
}
/* T5: حاشية فرق العدد: الحية وحدها افتراضاً، و«يشمل المؤرشف» يضيف المؤرشفة (والمنجزة في «المكتملة» دائماً خارج العدّ) */
export function archBasisHtml({ live = 0, archived = 0, done = 0, on = false, href = '', offHref = '' } = {}) {
  if (!archived && !on) return '';
  const doneTail = done ? ` · المنجزة (${done}) في «المكتملة» أسفل الجدول` : '';
  if (on) return `<p class="wt-basis" data-wt-basis data-arch="1">${basisChip({ text: `${live + archived} = ${live} حية + ${archived} مؤرشفة`,
    title: `«يشمل المؤرشف» يضيف المؤرشفة إلى الجدول للقراءة؛ بدونه يعدّ الجدول الحية وحدها كما في «الملخص». قائمة «الإدارة ← الأعمال» تعدّ كل الحالات (والمنجزة منها).` })}
    <small class="muted">${esc(doneTail.replace(/^ · /, ''))}</small>${offHref ? ` <a class="btn sm ghost" href="${attr(offHref)}" data-wt-arch="0">الحية وحدها</a>` : ''}</p>`;
  return `<p class="wt-basis muted" data-wt-basis data-arch="0">يعدّ الجدول الأعمال الحية وحدها (${live})؛ المؤرشفة (${archived}) خارج العدّ${doneTail}.
    <a class="btn sm ghost" href="${attr(href)}" data-wt-arch="1">يشمل المؤرشف</a></p>`;
}

/* R5: وجهات النقل: محافظ حية يكتب المستخدم في مجلسها (canWriteCouncil)، داخل المستوى الحالي */
export function pfOptions(store, params = {}) {
  const full = store.full || {};
  let lv = null;
  try { if (store.orgsEnabled) lv = applyLevel(full, resolveLevel('board', effectiveParams(params), full)); } catch { lv = null; }
  return (full.portfolios || []).filter(p => !p.deleted_at && p.is_active !== false && p.status !== 'archived')
    .filter(p => canWriteCouncil(store, p.council_id) && (!lv || lv.has(p.council_id)))
    .map(p => ({ value: S(p.id), label: p.name_ar || p.name || S(p.id) }));
}

/* «تغيير الوسم…»: الخطوط الحية في المستوى نفسه ومجلس يكتب فيه المستخدم */
export function lineOptions(store, params = {}) {
  const full = store.full || {};
  let lv = null;
  try { if (store.orgsEnabled) lv = applyLevel(full, resolveLevel('board', effectiveParams(params), full)); } catch { lv = null; }
  const pfById = new Map((full.portfolios || []).map(p => [S(p.id), p]));
  return (full.concepts || []).filter(c => !c.deleted_at && c.is_active !== false && c.status !== 'archived')
    .filter(c => { const cid = pfById.get(S(c.portfolio_id))?.council_id ?? c.council_id ?? null; return canWriteCouncil(store, cid) && (!lv || cid == null || lv.has(cid)); })
    .map(c => ({ value: S(c.id), label: nm(c.name_ar || c.name || S(c.id)) }));
}

function rowHtml(r, anyW, full = {}, people = []) {
  const w = r.writable && !r.archived;   /* T5: المؤرشف يُحدَّد (استعادة/حذف) ولا يُحرَّر في السطر */
  const status = w
    ? `<select class="wt-in" data-wt-edit="status" aria-label="${attr(`حالة «${r.title}»`)}">${EDIT_STATUSES.map(s => `<option value="${s}"${r.status === s ? ' selected' : ''}>${esc(STATUS_AR[s])}</option>`).join('')}</select>`
    : r.archived ? `<span class="badge-archived" data-wt-status>${esc(STATUS_AR.archived)}</span>${r.archivedWith ? ` <small class="muted" data-wt-arch-with>مع «${esc(nm(r.archivedWith))}»</small>` : ''}` : `<span data-wt-status>${esc(STATUS_AR[r.status] || '')}</span>`;
  const owner = w && sharingOn(full)
    ? `<select class="wt-in" data-wt-edit="owner" aria-label="${attr(`مسؤول «${r.title}»`)}">${[...(r.ownerField === OLD ? [oldOption(r.owner)] : []), ...people].map(o => `<option value="${attr(o.value)}"${o.value === r.ownerField ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`
    : w ? `<input class="wt-in" type="text" data-wt-edit="owner" value="${attr(r.ownerField)}" placeholder="${attr(r.owner || 'بلا مسؤول')}" maxlength="80" aria-label="${attr(`مسؤول «${r.title}»`)}">`
    : `<span data-wt-owner>${esc(r.owner || '—')}</span>`;
  const due = w && r.dueId
    ? `<input class="wt-in" type="date" data-wt-edit="due" value="${attr(r.due)}" aria-label="${attr(`موعد «${r.title}»`)}"><small class="wt-dual">${esc(dualDate(r.due))}</small>`
    : `<span data-wt-due>${r.due ? esc(dualDate(r.due)) : '—'}</span>`;
  return `<tr class="wt-row${sel.has(r.id) ? ' is-sel' : ''}${r.archived ? ' is-archived-row' : ''}" data-wt-row="${attr(r.id)}" data-council="${attr(r.councilId)}"${r.archived ? ' data-wt-archived' : ''}>
    ${anyW ? `<td class="wt-ck" data-label="تحديد">${r.writable ? `<input type="checkbox" data-wt-sel="${attr(r.id)}"${sel.has(r.id) ? ' checked' : ''} aria-label="${attr(`تحديد «${r.title}»`)}">` : ''}</td>` : ''}
    <th scope="row" class="wt-title" data-label="العنوان"><a href="#item?id=${attr(encodeURIComponent(r.id))}">${esc(r.title)}</a>${freeTagsHtml(full, findWorkRow(full, r.id)?.row)}</th>
    <td data-label="النوع">${esc(r.kind)}</td>
    <td data-label="المحفظة" data-wt-pf>${esc(nm(r.portfolio || '—'))}</td>
    <td data-label="المسار · المجلس" data-track-council>${esc(trackCouncil(r.track, r.council) || '—')}</td>
    <td data-label="المسؤول">${owner}</td>
    <td data-label="الحالة/الحكم">${status}${r.archived ? '' : ` <span class="wt-v wt-v-${VERDICT_CLASS[r.verdict] || 'muted'}" data-wt-verdict="${attr(r.verdict)}">${esc(r.verdictText)}</span>`}</td>
    <td data-label="المعلم التالي">${r.next ? `${r.nextMilestone ? '◆ ' : ''}${esc(r.next)}` : '—'}</td>
    <td data-label="الموعد" class="${r.late ? 'wt-late' : ''}">${due}</td>
  </tr>`;
}

/* انتظار إغلاق نافذة المعاينة (تأكيد أو إلغاء) */
const waitModal = () => new Promise((resolve) => {
  const tick = () => document.querySelector('.modal[data-open="true"]') ? setTimeout(tick, 150) : resolve();
  setTimeout(tick, 150);
});

export function renderWorksTable(host, store, router, params = {}) {
  if (!host) return;
  const live = worksTableRows(store, params);
  /* T5: «يشمل المؤرشف»: المؤرشفة للقراءة (بلا تحرير ولا تحديد) بعد الحية */
  const arch = parseBoardScoped(params).arch;
  const archRaw = archivedWorksAt(store, params);
  const life = lifeOf(store.full || {});
  /* مؤرشف بأبيه وحده: يعود باستعادة الأب، فلا يُحدَّد هنا */
  const withParent = new Map(archRaw.filter(liveWork).map(w => [S(w.id), life.info('projects', w).inheritedFrom?.name || '']));
  const archRows = arch ? workRows(store.full || {}, archRaw, {
    home: (w) => resolveHome(w, store.full || {}), today: riyadhToday(), verdict: () => 'paused', verdictLabel: () => STATUS_AR.archived,
    phasesOf: () => [], canWrite: (_w, cid) => canWriteCouncil(store, cid)
  }).map(r => ({ ...r, status: 'archived', archived: true, ...(withParent.has(r.id) ? { writable: false, archivedWith: withParent.get(r.id) } : {}) })) : [];
  const rows = [...live, ...archRows];
  const closed = closedWorksAt(store, params);
  const people = sharingOn(store.full) ? peopleOptions(store.full) : [];
  const keepQ = Object.fromEntries(Object.entries(params).filter(([k, v]) => v != null && k !== 'arch' && (v !== '' || k.startsWith('f_'))));
  const archHref = '#board?' + new URLSearchParams({ ...keepQ, arch: '1' }).toString();
  const offHref = '#board' + (Object.keys(keepQ).length ? '?' + new URLSearchParams(keepQ).toString() : '');
  const ids = new Set(rows.filter(r => r.writable).map(r => r.id));
  for (const k of [...sel]) if (!ids.has(k)) sel.delete(k);
  const anyW = ids.size > 0;
  const acts = bulkActionsFor({ owner: isOwnerOf(store), archived: !!arch });
  const redraw = () => renderWorksTable(host, store, router, params);
  const after = () => { redraw(); };
  host.innerHTML = `<section class="wt" data-works-table data-n="${rows.length}" data-live="${live.length}" data-arch="${arch ? '1' : '0'}" data-editable="${anyW ? '1' : '0'}" aria-labelledby="wt-h">
    <h2 class="wt-h" id="wt-h">جدول الأعمال <small class="tnum" data-wt-count>${rows.length}</small></h2>
    ${archBasisHtml({ live: live.length, archived: archRaw.length, done: closed.length, on: arch, href: archHref, offHref })}
    ${anyW ? bulkBarHtml({ prefix: 'wt', count: sel.size, total: ids.size, label: 'تحديد الأعمال', actions: acts.map(a => ({ key: a.key, label: a.label })) }) : ''}
    ${rows.length ? `<table class="wt-table">
      <thead><tr>${anyW ? '<th scope="col" class="wt-ck"><span class="sr-only">تحديد</span></th>' : ''}<th scope="col">العنوان</th><th scope="col">النوع</th><th scope="col">المحفظة</th><th scope="col">المسار · المجلس</th><th scope="col">المسؤول</th><th scope="col">الحالة/الحكم</th><th scope="col">المعلم التالي</th><th scope="col">الموعد</th></tr></thead>
      <tbody>${rows.map(r => rowHtml(r, anyW, store.full || {}, people)).join('')}</tbody></table>`
      : '<p class="wt-empty muted" data-wt-empty>لا أعمال في هذا النطاق.</p>'}
    ${closedSectionHtml(store, closed)}
  </section>`;

  const byId = new Map(rows.map(r => [r.id, r]));
  /* فشل جزئي: ما طُبّق عُكس (execEdit)؛ وإن تعذّر العكس يُعرض «تراجع» لما بقي مطبّقاً */
  const failed = (e, what) => {
    if (e?.code === 'PROPOSAL_SUBMITTED') return;
    const done = e?.reverted ? ` — أُعيد ما طُبّق (${e.reverted})` : '';
    toastError(`${what}: ${friendlyError(e?.message || e)}${done}`);
    if (typeof e?.undo === 'function') offerUndo(`طُبّق جزء (${e.partial}) ولم يُعكس · تراجع`, e.undo, after, { stay: true });
  };
  const pfo = pfOptions(store, params);
  const names = { pf: Object.fromEntries((store.full?.portfolios || []).map(p => [S(p.id), p.name_ar || p.name || S(p.id)])),
    line: Object.fromEntries((store.full?.concepts || []).map(c => [S(c.id), nm(c.name_ar || c.name || S(c.id))])),
    ...(sharingOn(store.full) ? { owner: Object.fromEntries((store.full.individuals || []).map(p => [S(p.id), p.name_ar || ''])) } : {}) };
  const pfAllowed = new Set(pfo.map(o => o.value));

  /* التحرير في السطر: تنفيذ ثم «تراجع» */
  host.querySelectorAll('[data-wt-edit]').forEach(el => el.addEventListener('change', async () => {
    const r = byId.get(el.closest('[data-wt-row]')?.dataset.wtRow);
    if (!r) return;
    const field = el.dataset.wtEdit;
    const plan = editPlan([r], field, el.value.trim(), { names });
    if (plan.empty) return;
    try {
      const undo = await execEdit(store, plan);
      if (undo) offerUndo(`عُدّل ${plan.items[0]?.plus?.[0] || ''} في «${r.title}»`, undo, after);
    } catch (e) { failed(e, 'تعذّر الحفظ'); }
    after();
  }));

  const picked = () => [...sel].map(id => byId.get(id)).filter(Boolean);
  const bulk = async (key) => {
    const A = BULK_ACTIONS.find(a => a.key === key);
    const all = picked();
    const list = all.filter(r => actionFits(A, r));
    /* T5: المؤرشف يُستعاد أو يُحذف وحده؛ والحي لا «يُستعاد» */
    const off = all.length - list.length;
    if (off) toastInfo(A.on === 'archived' ? `تُخطّى ${off} غير مؤرشف: «${A.label}» للمؤرشفة وحدها` : `تُخطّى ${off} مؤرشف: المؤرشفة تُستعاد أو تُحذف فقط`);
    if (!list.length) return;
    if (A.impact) return impactBulk(A, list);
    if (A.sensitive && !store.online) { toastError(store.offlineReason('archive')); return; }
    let fields = [];
    if (key === 'move') { const o = pfo; if (!o.length) { toastInfo('لا محافظ للنقل إليها'); return; } fields = [{ name: 'value', label: 'المحفظة', type: 'select', required: true, value: o[0].value, options: o }]; }
    if (key === 'status') fields = [{ name: 'value', label: 'الحالة', type: 'select', required: true, value: 'paused', options: EDIT_STATUSES.map(s => ({ value: s, label: STATUS_AR[s] })) }];
    if (key === 'assign') fields = [sharingOn(store.full) ? { name: 'value', label: 'المسؤول', type: 'select', required: true, value: '', options: peopleOptions(store.full, 'اختر من الموارد') } : { name: 'value', label: 'المُسنَد إليه', required: true, value: '', placeholder: 'اسم المسؤول' }];
    if (key === 'retag') { const o = lineOptions(store, params); if (!o.length) { toastInfo('لا خطوط لنقل الأعمال إليها'); return; } fields = [{ name: 'value', label: 'الخط', type: 'select', required: true, value: o[0].value, options: o }]; }
    /* المعاينة: الصفوف المحددة بقيمتها الحالية؛ القيمة الجديدة تُختار فيها (والأرشفة بلا حقول) */
    const pre = editPlan(list, A.field, key === 'archive' ? '' : '\u0000', { names, archive: key === 'archive' });
    const items = key === 'archive' ? pre.items : pre.items.map(it => ({ head: it.head, minus: it.minus }));
    const res = await confirmDiff({ title: `معاينة: ${A.label}`, summary: key === 'archive' ? pre.summary : `${A.label}: ${list.length} ${list.length === 1 ? 'عمل' : 'أعمال'}`,
      items, note: '«تراجع» واحد يعيد الدفعة كلها.', confirmLabel: 'طبّق', danger: key === 'archive', fields });
    if (!res) return;
    const value = key === 'archive' ? '' : S(res.value).trim();
    if (key === 'assign' && !value) { toastError(sharingOn(store.full) ? 'اختر المسؤول' : 'اكتب اسم المُسنَد إليه'); return; }
    const plan = editPlan(list, A.field, value, { names, archive: key === 'archive', pfAllowed });
    if (plan.denied) { toastError(plan.denied); return; }
    if (plan.empty) { toastInfo(plan.summary); return; }
    try {
      const undo = await execEdit(store, plan);
      sel.clear();
      if (undo) offerUndo(`${plan.summary} · تراجع`, undo, after);
    } catch (e) { failed(e, 'تعذّر التطبيق'); }
    after();
  };
  /* «استعادة» و«حذف…»: معاينة الأثر نفسها (confirmImpact) لكل جدول بالتتابع، وفيها «تراجع» كما كانت في «الإدارة» */
  const impactBulk = async (A, list) => {
    if (A.owner && !isOwnerOf(store)) { toastError('الحذف للمالك وحده'); return; }
    /* v6_120: مرة واحدة للدفعة كلها لا لكل جدول */
    const { keep, left } = splitUnified(store.full, 'work', list.map(r => r.id), A.key);
    if (left) toastInfo(left);
    list = list.filter(r => keep.includes(r.id));
    if (!list.length) return;
    const byTable = new Map();
    for (const r of list) { if (!byTable.has(r.table)) byTable.set(r.table, []); byTable.get(r.table).push(r.id); }
    for (const ids of byTable.values()) {
      await new Promise((resolve) => {
        Promise.resolve(confirmImpact({ store, router, kind: 'work', ids, action: A.key, onDone: resolve }))
          .then(shown => { if (shown === false || !document.querySelector('.modal[data-open="true"]')) resolve(); else waitModal().then(resolve); })
          .catch(e => { toastError('تعذّر التنفيذ: ' + (e?.message || e)); resolve(); });
      });
    }
    sel.clear();
    after();
  };
  if (anyW) bindBulkBar(host, { prefix: 'wt', sel, boxAttr: 'data-wt-sel',
    actions: Object.fromEntries(acts.map(a => [a.key, () => bulk(a.key)])) });
}
