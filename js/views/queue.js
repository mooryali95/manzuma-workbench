/**
 * views/queue.js (L6 «الطابور»)
 * #queue?f_o=…[&f_b=…][&f_c=…][&qk=reqs,seats][&qq=نص]
 * «يحتاج قرارك» كاملاً بلا حد: الصفوف من buildCockpit(...).needs.all بالمستوى والصلاحية نفسها (cockpitModel)،
 * فعدد الطابور بلا فلاتر = «ينتظر قراري» في «نظرة». الفلاتر بمكوّن filter-panel عبر filters.js:
 * المجلس (f_c) ونوع الاحتياج (qk) والبحث (qq)؛ الكيان والبراند شريط المستوى (parseScoped).
 * التحديد المتعدد للأنواع ذات الفعل الجماعي الآمن وحدها (queue-model: BULK)، ومعاينة واحدة ثم «تراجع» واحد للدفعة.
 * دون اتصال: الفعل الجماعي يُرفض برسالة (كالأفعال الحساسة). بلا مبالغ مالية.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { cockpitModel, needSubHtml, contextNoteHtml } from '../components/cockpit.js';
import { parseQueue, serializeQueue, filterRows, kindCounts, isSelectable, bulkPlan, contextOf, QUEUE_KINDS, BULK } from '../queue-model.js';
import { NEED_TYPES } from '../cockpit-model.js';
import { parseScoped, serializeFilters, filterBarHtml, bindFilterBar } from '../filters.js';
import { bulkBarHtml, bindBulkBar, runBulk } from '../components/bulk-bar.js';
import { toastError, toastInfo } from '../components/toast.js';
import { miCached } from '../mi-actions.js';
import { canWriteCouncil, execPlan } from '../queue-actions.js';
import { dualDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { navMode } from '../components/hub-tabs.js';

const ui = { sel: new Set(), followOpen: false };

function miRowsOf(full) {
  const out = new Map();
  for (const r of [...(full.mi_meetings || []), ...miCached()]) if (r?.id != null) out.set(String(r.id), r);
  return [...out.values()];
}
const isOwner = (store) => (store.auth ? !!store.auth.isOwner : store.adapter?.localIsOwner?.() !== false);

/* C1: فعل ثانٍ اختياري (r.acts) بجانب الفعل الأساسي */
function actsHtml(r) {
  const main = `<a class="ck-act" href="${attr(r.href)}" data-q-act="${attr(r.type)}">${esc(r.action)}</a>`;
  if (!r.acts?.length) return main;
  return `<span class="q-acts">${main}${r.acts.map(a => `<a class="ck-act ghost" href="${attr(a.href)}" data-q-act2="${attr(r.type)}">${esc(a.label)}</a>`).join('')}</span>`;
}

/* الأسماء بتصحيحها (terms.js)؛ عنوان المهمة نص حر يبقى كما كُتب */
const titleOf = (r) => (r.type === 'task' ? r.title : nm(r.title));
const ctxOf = (full, cids) => contextOf(full, cids).split(' › ').map(nm).join(' › ');

function rowHtml(r, full, selectable) {
  const ctx = ctxOf(full, r.cids);
  const when = r.type === 'task' && r.due ? `مستحقة ${dualDate(r.due)}` : r.type === 'reqs' && r.overdue ? `⚠ ${r.overdue} متأخر` : '';
  return `<li class="ck-need q-row" data-queue-row="${attr(r.key)}" data-queue-type="${attr(r.type)}"${selectable ? ' data-queue-selectable' : ''}>
    <span class="q-sel">${selectable ? `<input type="checkbox" data-q-sel="${attr(r.key)}" ${ui.sel.has(r.key) ? 'checked' : ''} aria-label="${attr(`تحديد: ${r.title} (${BULK[r.type].verb})`)}">` : ''}</span>
    <span class="ck-need-icon ${attr(r.type)}" aria-hidden="true">${r.icon}</span>
    <span class="ck-need-body"><span class="ck-need-title">${esc(titleOf(r))}</span>
      <span class="ck-need-sub">${needSubHtml(r)}</span>
      ${ctx || when ? `<span class="q-ctx">${ctx ? `<span data-q-ctx>${esc(ctx)}</span>` : ''}${ctx && when ? ' · ' : ''}${when ? `<span data-q-when>${esc(when)}</span>` : ''}</span>` : ''}</span>
    ${actsHtml(r)}</li>`;
}

function followHtml(r, full) {
  const ctx = ctxOf(full, r.cids);
  return `<li class="ck-need follow q-row" data-queue-follow-row="${attr(r.key)}" data-queue-type="${attr(r.type)}">
    <span class="q-sel"></span>
    <span class="ck-need-icon ${attr(r.type)}" aria-hidden="true">${r.icon}</span>
    <span class="ck-need-body"><a class="ck-need-title" href="${attr(r.href)}">${esc(titleOf(r))}</a>
      <span class="ck-need-sub">${needSubHtml(r)}${ctx ? ' · ' + esc(ctx) : ''}</span></span>
    <span class="ck-pill">للمتابعة</span></li>`;
}

/* R5: صفوف الطابور بنطاقها وفلاترها — المصدر الواحد للصفحة ولعدّاد قسمها في مكتب التشغيل */
export function queueRows(store, params = {}) {
  const full = store.full || {};
  const f = parseScoped(params);
  const orgId = f.o.length === 1 ? f.o[0] : null;
  const level = { orgId, brandId: f.o.length < 2 && f.b.length === 1 ? f.b[0] : null };
  const m = cockpitModel(store, params, level, { pulseOnly: true });
  const qf = parseQueue(params);
  const councils = f._cFromO ? [] : f.c;
  const all = m.needs.all;
  return { f, m, qf, councils, all, rows: filterRows(all, { k: qf.k, c: councils, q: qf.q }, full) };
}

export function renderQueue(root, store, router, params = {}) {
  const full = store.full || {};
  const { f, m, qf, councils, all, rows } = queueRows(store, params);
  const follow = filterRows(m.follow.all, { k: qf.k, c: councils, q: qf.q }, full);
  const owner = isOwner(store);
  /* D1: «أغلق» للمالك والمحرر (الصف نفسه مرّ بـcanCloseWork وإلا صار «للمتابعة»)؛ لا للمقترِح ولا في «القيادة» */
  const can = { tasks: !!store.tasksEnabled, writeIn: (cid) => canWriteCouncil(store, cid), mi: owner && !!store.adapter?.miCall,
    close: !store.isProposer && navMode() !== 'lead' };
  const selectable = rows.filter(r => isSelectable(r, can));
  const selKeys = new Set(selectable.map(r => r.key));
  for (const k of [...ui.sel]) if (!selKeys.has(k)) ui.sel.delete(k);
  const counts = kindCounts(all);
  let page = { q: qf.q, sets: qf.k.length ? { qk: [...qf.k] } : {}, flags: {} };
  const nav = (nf) => router.navigate('queue', { ...serializeFilters(nf), ...serializeQueue({ k: page.sets.qk || [], q: page.q }) });
  const refresh = () => renderQueue(root, store, router, params);
  const back = m.orgId ? '#org?' + new URLSearchParams({ o: m.orgId, ...(m.brandId ? { f_b: m.brandId } : {}) }).toString() : m.brandId ? '#home?' + new URLSearchParams({ f_o: '', f_b: m.brandId }).toString() : '#home';
  const filtered = rows.length !== all.length;
  const closeAll = selectable.filter(r => r.type === 'close_formal');   /* D1: «أغلق الكل» = كل «أغلقه رسمياً» القابل للتحديد */

  root.innerHTML = `<section class="q-page" data-queue data-n="${rows.length}" data-total="${all.length}" aria-labelledby="q-h">
    <header class="q-head">
      <div><h2 id="q-h">⚖ الطابور <span class="px-n tnum" data-queue-count>${rows.length}</span></h2>
        <p class="it-muted">كل ما يحتاج انتباهك في ${esc(nm(m.name))}${filtered ? ` · <span data-queue-filtered>${rows.length} من ${all.length} بالفلتر</span>` : ''}</p></div>
      <span class="q-head-acts">${closeAll.length ? `<button class="btn sm" type="button" data-q-close-all>📁 أغلق الكل <span class="tnum">(${closeAll.length})</span></button>` : ''}
      <a class="btn sm ghost" href="${attr(back)}">العودة إلى الملخص</a></span>
    </header>
    ${filterBarHtml(store, f, { fields: ['c'], count: rows.length, total: all.length, search: false })}
    ${contextNoteHtml(m)}
    ${selectable.length ? bulkBarHtml({ prefix: 'q', count: ui.sel.size, total: selectable.length, label: 'تحديد عناصر الطابور',
      actions: [{ key: 'apply', label: 'طبّق على المحدد…' }] }) + `<details class="q-note it-muted" data-q-bulk-note><summary>ما الذي يقبل التحديد؟</summary>${QUEUE_KINDS.filter(k => BULK[k]).map(k => `${NEED_TYPES[k].label} ← «${BULK[k].verb}»`).join('، ')}.</details>` : ''}
    ${rows.length ? `<ol class="ck-need-list q-list" role="list">${rows.map(r => rowHtml(r, full, selKeys.has(r.key))).join('')}</ol>`
      : `<p class="ck-clear" data-queue-empty>${all.length ? 'لا شيء يطابق الفلتر.' : '🟢 لا شيء يحتاج انتباهك الآن'}</p>`}
    ${follow.length ? `<details class="ck-follow q-follow" data-queue-follow${ui.followOpen ? ' open' : ''}>
      <summary class="ck-h ck-follow-h">للمتابعة <small class="tnum" data-queue-follow-count>${follow.length}</small></summary>
      <p class="ck-follow-note">تراه ولا تملك الكتابة فيه؛ الفعل لمحرري مجلسه.</p>
      <ol class="ck-need-list" role="list">${follow.map(r => followHtml(r, full)).join('')}</ol></details>` : ''}
  </section>`;

  bindFilterBar(root, f, (nf) => nav(nf), {
    id: 'queue', state: page, noun: 'عنصراً', count: rows.length, total: all.length,
    search: { placeholder: 'بحث في الطابور…' },
    groups: [{ key: 'qk', label: 'النوع', options: QUEUE_KINDS.filter(k => counts[k] || qf.k.includes(k)).map(k => ({ value: k, label: `${NEED_TYPES[k].icon} ${NEED_TYPES[k].label} (${counts[k]})` })) }],
    onChange: (st) => { page = st; }
  });
  root.querySelector('[data-queue-follow]')?.addEventListener('toggle', (e) => { ui.followOpen = e.target.open; });

  const apply = (keys) => {
    if (!store.online) { toastError(store.offlineReason('bulk')); return; }
    const picked = selectable.filter(r => keys.includes(r.key));
    const plan = bulkPlan(full, picked, { today: riyadhToday(), miRows: can.mi ? miRowsOf(full) : [], closeBy: store.auth?.user?.email || store.auth?.profile?.name || '' });
    if (plan.empty) { toastInfo(plan.summary); return; }
    runBulk({ title: 'معاينة الفعل الجماعي', confirmLabel: 'طبّق', summary: plan.summary, items: plan.items,
      note: '«تراجع» واحد يعيد الدفعة كلها.',
      undoLabel: `طُبّق على ${picked.length} من الطابور`,
      apply: async () => {
        if (!store.online) throw new Error(store.offlineReason('bulk'));
        const undo = await execPlan(store, plan);
        ui.sel.clear();
        return undo;
      },
      after: refresh });
  };
  bindBulkBar(root, { prefix: 'q', sel: ui.sel, boxAttr: 'data-q-sel', actions: { apply } });
  root.querySelector('[data-q-close-all]')?.addEventListener('click', () => apply(closeAll.map(r => r.key)));
}
