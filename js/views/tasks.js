/**
 * views/tasks.js  (v6.10)
 * «مهامي»: المهام العارضة بجانب مهام الخطط، عبر كل المجالس.
 *  - موجز «منذ آخر زيارة»: كل ما التُقط ولم تؤكده بعد، والملتبس أولاً
 *  - التقاط سريع بالنص مع معاينة الربط قبل الحفظ
 *  - الربط بأي مستوى (Value · مجلس · محفظة · مفهوم · عنصر · براند)
 *  - نقل فردي وجماعي مع تراجع وسجل لكل نقل
 *  - نطاق جهة: #tasks?node=council:ID (هذا المستوى فقط / وكل ما تحته)
 *  - مهام الخطط القريبة من المخطِّط (قراءة فقط)
 *  - مفاتيح سيري والصورة
 *  - v6.24: تكليفات القرارات المفتوحة في النطاق نفسه، تُنجز من هنا
 *  - v6.44: عرض «خط زمني» بجانب القائمة، بالسحب والإفلات (views/tasks-timeline.js)
 */

import { nameText as nm, TOP_NAME } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import {
  LEVEL, taskKey, pathOf, nodeLabel, isUnder, matchNodes,
  briefOf, groupTasks, nearPlanTasks, todayISO, chain, parseCapture, postponeTo,
  PRIORITY, RECUR, decisionTasks, taskSource
} from '../tasks-model.js';
import { statePill, bindDoneToggles } from '../components/decisions-ui.js';
import { bulkBarHtml, bindBulkBar } from '../components/bulk-bar.js';
import { renderFilterPanel } from '../components/filter-panel.js';
import { taskPredicate, getFilter, syncFilter, saveFilter, activeCount } from '../filter-model.js';
import { cleanTitle } from '../tasks-match.js';
import { toastSuccess, toastFail, toastInfo, toastUndo } from '../components/toast.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { renderTaskTimeline, smoothly } from './tasks-timeline.js';
import { openLinkPicker } from '../components/link-picker.js';
import { linkIndex, searchLinks, recentLinks, rememberLink, openCounts } from '../link-picker-model.js';
import { duePatch } from '../task-timeline-model.js';
import { removeTaskWithUndo, assigneeOf } from '../task-actions.js';
import { myTasks, writtenTasks, mayEdit, mayFinish, worksUnder, sharingOn } from '../task-core.js';
import { reachText, fromText, historyText, isPrivate, arrived, markSeen, linkWas, linkBack } from '../task-share.js';
import { openTaskForm } from '../components/task-form.js';
import { shareField } from '../components/share-field.js';
import { finishWithToast, reopenWithToast, tooSoon, oneKey } from '../components/task-done.js';
import { dualDate, shortDate, hijri, weekdayName } from '../dates.js';
import { reviewQueue, reviewAlts } from '../review-model.js';   /* v6.56 */
import { prefs } from '../prefs.js';
import { unifiedKey } from '../components/work-merge-dialog.js';   /* v6_120 */
import { currentScope, scopeCouncilIds } from '../scope.js';   /* U1 */
import { taskPfKind, taskInOrgScope, orgTaskInCouncils, canTaskOrg, taskOrgCtx, pfOptions, orgTasksOn } from '../task-pf-model.js';   /* N1 */
import { pfBadge, pfCtl, bindPfCtl } from '../components/task-pf.js';
import { inOneOp, undoable } from '../one-op.js';

const SRC = { manual: 'يدوي', siri: 'سيري', photo: 'صورة', mi: 'اجتماع', workshop: 'ورشة' };
const SRC_F = { ...SRC, decision: 'قرار' };   /* v6.24: فلتر المصدر يشمل تكليفات القرارات */
const VKEY = 'tk_view';
const ui = { arrived: new Set(), bulk: false, sel: new Set(), showDone: false, planCache: null, planBusy: false,
  view: prefs.get(VKEY) === 'timeline' ? 'timeline' : 'list' };
const tkFilter = getFilter('tasks');   /* v6.14 */
let lastQ = tkFilter.q;

/* المجلس الذي تقع فيه المهمة (للفلترة)، والمسار نصاً (للبحث) */
function taskCtx(store) {
  const N = store.hierarchy.nodes;
  return {
    councilOf: (t) => { const k = taskKey(t); return k ? chain(N, k).find(n => n.level === 'council')?.id || null : null; },
    pathText: (t) => { const k = taskKey(t); return k ? pathOf(N, k).map(n => n.name).join(' ') : ''; },
    pfOf: (t) => taskPfKind(store.full, t)   /* N1: وسم المحفظة */
  };
}

/* ─── أدوات العرض ─────────────────────────────────────────────── */
function pathHtml(store, key, { link = true } = {}) {
  if (!key) return '<span class="tk-path tk-path-inbox">☐ صندوق الالتقاط</span>';
  const H = store.hierarchy;
  const p = pathOf(H.nodes, key);
  if (!p.length) return '<span class="tk-path tk-path-lost">⚠ الجهة المربوطة لم تعد موجودة</span>';
  const last = p[p.length - 1];
  const brand = last.brandId ? H.nodes.get('brand:' + last.brandId) : null;
  const inner = `<span class="tk-lv" aria-hidden="true">${LEVEL[last.kind]?.icon || '●'}</span>${p.map(n => esc(nm(nodeLabel(n)))).join('<i class="tk-sep">›</i>')}`;
  return `${link ? `<a class="tk-path" href="#tasks?node=${attr(encodeURIComponent(key))}">${inner}</a>` : `<span class="tk-path">${inner}</span>`}${
    brand ? ` <a class="tk-brand" href="#brands?b=${attr(brand.id)}">◆ ${esc(nm(brand.name))}</a>` : ''}`;
}

function dueLabel(d) {
  if (!d) return '';
  const t0 = todayISO();
  if (d === t0) return 'اليوم';
  const diff = Math.round((Date.parse(d) - Date.parse(t0)) / 86400000);
  if (diff === 1) return 'غداً';
  if (diff === -1) return 'أمس';
  if (diff < 0) return `متأخرة ${-diff} يوم`;
  if (diff < 7) return weekdayName(d);
  return shortDate(d);
}

/* v6_115: مهمة كتبها غيري وتصل إليّ: تُنجز ولا تُعدّل، بلا أزرار معطلة */
function othersRow(store, t, late) {
  const pr = Number(t.priority) || 2, hist = Array.isArray(t.history) && t.history.length ? historyText(store.full, t.history[t.history.length - 1]) : '';
  return `
  <li class="tk-row is-others${t.done ? ' is-done' : ''}${store.taskPriorityEnabled && pr === 3 && !t.done ? ' is-urgent' : ''}" data-id="${attr(t.id)}">
    ${!mayFinish(store, t) ? '<span class="tk-dec-dot" aria-hidden="true">•</span>' : ui.bulk ? `<input type="checkbox" class="tk-check" data-sel="${attr(t.id)}" ${ui.sel.has(String(t.id)) ? 'checked' : ''} aria-label="تحديد المهمة">`
      : `<input type="checkbox" class="tk-check" data-done="${attr(t.id)}" ${t.done ? 'checked' : ''} aria-label="تمّت: ${attr(t.title)}">`}
    <div class="tk-body">
      <div class="tk-title">${esc(t.title)}${ui.arrived.has(String(t.id)) ? ' <span class="tk-new">وصلتك الآن</span>' : ''}</div>
      <div class="tk-meta">${pathHtml(store, taskKey(t))} ${pfBadge(store, t)}</div>
      <p class="tk-reach">${esc([fromText(store.full, t, store.myUserId), late ? '' : t.due_date ? `الموعد: ${dueLabel(t.due_date)}` : 'بلا موعد', t.recur ? `↻ ${RECUR[t.recur]}` : ''].filter(Boolean).join(' · '))}${late ? ` · <b class="late">${esc(dueLabel(t.due_date))}</b>` : ''}</p>
      ${hist ? `<div class="tk-hist">↺ ${esc(hist)}</div>` : ''}
    </div>
  </li>`;
}
const srcLabel = (store, s) => (sharingOn(store.full) && { mi: 'من اجتماع', workshop: 'من ورشة' }[s]) || SRC[s] || 'يدوي';

function taskRow(store, t, { brief = false } = {}) {
  const key = taskKey(t);
  const late = t.due_date && !t.done && t.due_date < todayISO();
  if (!mayEdit(store, t)) return othersRow(store, t, late);
  const share = sharingOn(store.full), mine = share && isPrivate(store.full, t);
  const alts = t.confidence === 'low' && Array.isArray(t.alts) && t.alts.length > 1
    ? `<div class="tk-suggest">⚠ الربط غير مؤكد. هل تقصد:
        ${t.alts.map(a => {
          const k = a.level === 'cmo' ? 'cmo:cmo' : `${a.level}:${a.id}`;
          const n = store.hierarchy.nodes.get(k);
          return n ? `<button class="tk-alt" data-quick="${attr(t.id)}" data-key="${attr(k)}">${LEVEL[n.kind]?.icon || ''} ${esc(nm(nodeLabel(n)))}</button>` : '';
        }).join('<span class="tk-or">أو</span>')}</div>` : '';
  const hist = Array.isArray(t.history) && t.history.length ? `<div class="tk-hist">↺ ${esc(historyText(store.full, t.history[t.history.length - 1]))}</div>` : '';
  const P = store.taskPriorityEnabled;
  const pr = Number(t.priority) || 2;
  const prioCtl = P && !t.done ? `<label class="tk-act tk-prio p${pr}" title="الأولوية">${pr === 3 ? '▲ ' : ''}${PRIORITY[pr]}
      <select data-prio="${attr(t.id)}" aria-label="أولوية المهمة">${[3, 2, 1].map(v => `<option value="${v}"${v === pr ? ' selected' : ''}>${PRIORITY[v]}</option>`).join('')}</select></label>` : '';
  const recurCtl = P && !t.done ? `<label class="tk-act tk-recur${t.recur ? ' on' : ''}" title="التكرار">↻ ${t.recur ? RECUR[t.recur] : 'تكرار'}
      <select data-recur="${attr(t.id)}" aria-label="تكرار المهمة"><option value="">بلا تكرار</option>${Object.entries(RECUR).map(([k, l]) => `<option value="${k}"${k === t.recur ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : '';
  return `
  <li class="tk-row${t.done ? ' is-done' : ''}${t.confidence === 'low' ? ' is-low' : ''}${P && pr === 3 && !t.done ? ' is-urgent' : ''}" data-id="${attr(t.id)}">
    ${ui.bulk && !brief
      ? `<input type="checkbox" class="tk-check" data-sel="${attr(t.id)}" ${ui.sel.has(String(t.id)) ? 'checked' : ''} aria-label="تحديد المهمة">`
      : `<input type="checkbox" class="tk-check" data-done="${attr(t.id)}" ${t.done ? 'checked' : ''} aria-label="تمّت">`}
    <div class="tk-body">
      <div class="tk-title">${esc(t.title)}${mine ? ' <span class="wp-lock" role="img" aria-label="تراها أنت وحدك" title="تراها أنت وحدك">🔒</span>' : ''}${t.assignee ? `<span class="tk-assignee">← ${esc(t.assignee)}</span>` : ''}</div>
      <div class="tk-meta">${pathHtml(store, key)} ${pfBadge(store, t)}</div>
      ${share && !mine ? `<p class="tk-reach" data-reach>${esc(reachText(store.full, t, store.myUserId))}</p>` : ''}
      ${alts}
      <div class="tk-tags">
        ${prioCtl}
        <span class="tk-tag tk-src-${attr(taskSource(t))}">${srcLabel(store, taskSource(t))}</span>
        <label class="tk-due${late ? ' late' : ''}" title="الموعد">
          <span>${t.start_date && t.due_date && t.start_date < t.due_date ? `من <span title="${attr(hijri(t.start_date))}">${esc(shortDate(t.start_date))}</span> حتى ` : ''}${t.due_date ? esc(dueLabel(t.due_date)) : '＋ موعد'}</span>
          <input type="date" data-due="${attr(t.id)}" value="${attr(t.due_date || '')}" aria-label="تغيير الموعد">
        </label>
        ${recurCtl}
        ${pfCtl(store, t)}
        <button class="tk-act tk-link-btn" data-move="${attr(t.id)}"${key ? ` data-cur="${attr(key)}"` : ''}>📍 ${key ? 'انقل' : 'اربط'}</button>
        ${!t.done ? `<label class="tk-act tk-snooze" title="تأجيل">⏭ أجّل<select data-snooze="${attr(t.id)}" aria-label="تأجيل المهمة">
          <option value="">أجّل إلى…</option><option value="tomorrow">غداً</option><option value="2d">بعد يومين</option>
          <option value="sunday">الأحد القادم</option><option value="week">بعد أسبوع</option></select></label>` : ''}
        ${t.promoted ? '<span class="tk-tag">أُرسلت للخطة</span>'
          : key && t.link_level === 'item' ? `<button class="tk-act" data-promote="${attr(t.id)}" title="إرسالها للمخطِّط كطلب إضافة">↑ للخطة</button>` : ''}
        ${share ? `<button class="tk-act" data-te="${attr(t.id)}" aria-label="تعديل: ${attr(t.title)}">✎ تعديل</button>` : ''}
        <button class="tk-act tk-del" data-del="${attr(t.id)}" aria-label="حذف المهمة">حذف</button>
      </div>
      ${hist}
    </div>
  </li>`;
}

/* ─── الرسم ───────────────────────────────────────────────────── */
/* v6.24: صف تكليف ناتج عن قرار؛ يُنجز من هنا ويفتح مبادرته */
/* v6.56: بطاقة «تحتاج مراجعة»: المسار الحالي + حتى ٣ بدائل بنقرة، وتأكيد ونقل */
function reviewCard(store, t) {
  const key = taskKey(t);
  const N = store.hierarchy.nodes;
  const alts = reviewAlts(t, k => N.has(k));
  return `
  <li class="tk-rv-card" data-id="${attr(t.id)}">
    <div class="tk-title">${esc(t.title)}${taskSource(t) !== 'manual' && SRC[taskSource(t)] ? `<span class="tk-rv-src">${srcLabel(store, taskSource(t))}</span>` : ''}</div>
    <div class="tk-meta">${pathHtml(store, key)}</div>
    ${alts.length ? `<div class="tk-rv-alts"><span class="tk-rv-lbl">أو:</span>${alts.map(a => {
      const n = N.get(a.key);
      return `<button type="button" class="tk-alt" data-rv-alt="${attr(t.id)}" data-key="${attr(a.key)}">${LEVEL[n.kind]?.icon || ''} ${esc(nm(nodeLabel(n)))}</button>`;
    }).join('')}</div>` : ''}
    <div class="tk-rv-acts">
      ${key && N.has(key) ? `<button type="button" class="btn sm primary" data-rv-ok="${attr(t.id)}">✓ تأكيد الربط الحالي</button>` : ''}
      <button type="button" class="btn sm" data-move="${attr(t.id)}"${key ? ` data-cur="${attr(key)}"` : ''}>📍 نقل…</button>
    </div>
  </li>`;
}

function actionRow(store, a) {
  const d = { action: a.title, action_due: a.due_date, action_done_at: null };
  const late = a.due_date && a.due_date < todayISO();
  const n = store.hierarchy.nodes.get('item:' + a.link_id);
  return `
  <li class="tk-row tk-dec${late ? ' is-late' : ''}" data-id="${attr(a.id)}">
    ${store.canWrite ? `<input type="checkbox" class="tk-check" data-dec="${attr(a.decisionId)}" aria-label="أُنجز التكليف: ${attr(a.title)}">` : '<span class="tk-dec-dot" aria-hidden="true">◆</span>'}
    <div class="tk-body">
      <div class="tk-title">${esc(a.title)}${a.assignee ? `<span class="tk-assignee">← ${esc(a.assignee)}</span>` : ''}</div>
      <div class="tk-meta">${pathHtml(store, 'item:' + a.link_id)}</div>
      ${a.outcome ? `<p class="tk-dec-why"><b>القرار:</b> ${esc(a.outcome)}</p>` : ''}
      <div class="tk-tags">
        ${statePill(d)}
        ${n?.table === 'projects' ? `<a class="tk-act" href="#project?id=${attr(n.id)}">صفحة المشروع ←</a>` : ''}
      </div>
    </div>
  </li>`;
}

/* R5: قوائم «مهامي» بنطاقها (العقدة node/scope ونطاق الشارة) وتكليفات القرارات — المصدر الواحد للصفحة ولعدّاد قسمها في المكتب */
export function taskLists(store, params = {}) {
  const H = store.hierarchy;
  const node = unifiedKey(store.full, params.node), scopeKey = node && H.nodes.has(node) ? node : null;
  const scopeSelf = params.scope === 'self';
  const scopeOrg = scopeKey && H.nodes.get(scopeKey)?.level === 'org' ? H.nodes.get(scopeKey).id : null;
  /* تحت عمل: بأبيه الفعلي (task-core)، فسلسلة الهيكل يقطعها وضع التسطيح عن المنتج */
  const under = scopeKey?.startsWith('item:') && !scopeSelf ? worksUnder(store.full, scopeKey.slice(5), { isLive: store.life.isLive }) : null;
  const inScope = (t) => !scopeKey || (under ? t.link_level === 'item' && under.has(String(t.link_id)) : scopeSelf ? taskKey(t) === scopeKey
    : scopeOrg != null ? taskInOrgScope(store.full, t, { orgId: scopeOrg })   /* N1: شجرة الكيان كلها */
    : isUnder(H.nodes, taskKey(t), scopeKey));
  /* U1: نطاق الشارة؛ المربوطة بمجلس/محفظة خارجه تُخفى، وغير المربوطة (الشخصية) تبقى */
  const gScope = currentScope(store);
  const gIds = scopeCouncilIds(store, gScope);
  const inGlobal = (t) => {
    const k = taskKey(t);
    if (!k || !H.nodes.has(k)) return true;
    /* N1: شريط المستوى بالكيان أو البراند يضيّق إلى شجرته (مهام الكيان نفسه ومجالسه ومحافظه وأعماله) */
    if ((gScope.orgId || gScope.brandId) && !taskInOrgScope(store.full, t, { orgId: gScope.orgId || null, brandId: gScope.brandId || null })) return false;
    /* مهمة الكيان تحت نطاق مجالس: تظهر إن كان كيانها كيانَ أحد المجالس المحصورة */
    if (t.link_level === 'org') return orgTaskInCouncils(store.full, t, gIds);
    const ch = chain(H.nodes, k);
    const c = ch.find(n => n.level === 'council')?.id;
    if (gIds.length && c != null && !gIds.includes(String(c))) return false;
    const pf = ch.find(n => n.level === 'portfolio')?.id;
    return !gScope.pfId || pf == null || String(pf) === String(gScope.pfId);
  };
  const scoped = myTasks(store).filter(t => inScope(t) && inGlobal(t));
  /* v6.24: تكليفات القرارات المفتوحة في النطاق نفسه وبالفلاتر نفسها */
  const scopedActs = store.decisionsEnabled ? decisionTasks(store.decisions).filter(a => H.nodes.has('item:' + a.link_id) && inScope(a) && inGlobal(a)) : [];
  return { H, scopeKey, scopeSelf, scoped, scopedActs };
}
/* عدد المفتوح في «مهامي» (المهام والتكليفات غير المنجزة) بلا فلاتر الصفحة */
export const openTaskCount = (store, params = {}) => {
  if (!store.tasksEnabled) return null;
  const { scoped, scopedActs } = taskLists(store, params);
  return scoped.filter(t => !t.done).length + scopedActs.filter(a => !a.done).length;
};

export function renderTasks(root, store, router, params = {}) {
  syncFilter('tasks'); lastQ = tkFilter.q;   /* الفلاتر من الرابط */
  if (!store.tasksEnabled) {
    root.innerHTML = `
      <section class="tk-hero"><div><h2 class="tk-h">مهامي</h2>
      <p class="tk-sub">المهام العارضة والتقاطها بسيري والصورة.</p></div></section>
      <div class="tk-setup">لتفعيل المهام والبراندات طبّق ترحيل قاعدة البيانات
        <code>supabase/migrations/v6_10_brands_tasks.sql</code> مرة واحدة، ثم أعد تحميل الصفحة.</div>`;
    return;
  }
  const { H, scopeKey, scopeSelf, scoped, scopedActs } = taskLists(store, params);
  const ctx = taskCtx(store);
  const fpred = taskPredicate(tkFilter, ctx);
  const all = fpred ? scoped.filter(fpred) : scoped;
  const acts = fpred ? scopedActs.filter(fpred) : scopedActs;
  /* v6_115: ما وصلني يُعرض هنا، فلا تعدّه الشارة ولا «وصلتك» بعد الآن. ومراجعة الجديد لكاتبه وحده */
  const came = arrived(store).filter(t => all.includes(t));
  for (const t of came) ui.arrived.add(String(t.id));
  markSeen(store, came);
  const own = (t) => mayEdit(store, t);
  const brief = scopeKey ? { fresh: [] } : briefOf(all.filter(own));
  const freshIds = new Set(brief.fresh.map(t => String(t.id)));
  const g = groupTasks(all.filter(t => !freshIds.has(String(t.id))));
  const scopeNode = scopeKey ? H.nodes.get(scopeKey) : null;
  const isTl = ui.view === 'timeline';   /* v6.44 */
  /* v6.56: «تحتاج مراجعة»، بلا ما يظهر في «منذ آخر زيارة» */
  const review = reviewQueue(all.filter(t => own(t) && !freshIds.has(String(t.id))));

  const section = (title, list, cls = '') => list.length ? `
    <section class="tk-group ${cls}"><h3 class="tk-gh">${title}<span class="tk-count">${list.length}</span></h3>
      <ul class="tk-list">${list.map(t => taskRow(store, t)).join('')}</ul></section>` : '';

  root.innerHTML = `
    <span hidden data-tk-open="${scoped.filter(t => !t.done).length + scopedActs.filter(a => !a.done).length}"></span>
    <section class="tk-hero">
      <div>
        <h2 class="tk-h">${scopeNode ? `${LEVEL[scopeNode.kind]?.icon || ''} ${esc(nm(nodeLabel(scopeNode)))}` : 'مهامي'}</h2>
        ${scopeNode ? `<p class="tk-sub">${pathHtml(store, scopeKey, { link: false })}</p>`
          : '<p class="tk-sub">ما التقطته اليوم، مربوطاً بجهته، بجانب ما تقترب مواعيده في الخطط.</p>'}
      </div>
      <div class="tk-hero-actions">
        <div class="tk-seg" role="group" aria-label="طريقة العرض">
          <button type="button" class="tk-seg-btn${!isTl ? ' on' : ''}" data-view="list" aria-pressed="${!isTl}">☰ قائمة</button>
          <button type="button" class="tk-seg-btn${isTl ? ' on' : ''}" data-view="timeline" aria-pressed="${isTl}">▤ خط زمني</button>
        </div>
        ${scopeNode ? `
          <div class="tk-seg" role="group" aria-label="النطاق">
            <a class="tk-seg-btn${!scopeSelf ? ' on' : ''}" href="#tasks?node=${attr(encodeURIComponent(scopeKey))}">وكل ما تحته</a>
            <a class="tk-seg-btn${scopeSelf ? ' on' : ''}" href="#tasks?node=${attr(encodeURIComponent(scopeKey))}&scope=self">هذا المستوى فقط</a>
          </div>
          <a class="btn sm" href="#tasks">← كل مهامي</a>` : ''}
        ${!isTl ? `<button class="btn sm" id="tk-bulk" aria-pressed="${ui.bulk}">${ui.bulk ? 'إنهاء التحديد' : 'تحديد عدة مهام'}</button>` : ''}
      </div>
    </section>

    <form class="tk-capture" id="tk-capture" autocomplete="off">
      <span class="tk-capture-icon" aria-hidden="true">＋</span>
      <input id="tk-cap-in" type="text" maxlength="300" placeholder="التقط مهمة… مثل: «مجلس مهر: جدولة الاجتماع غداً @سارة عاجل»، أو # لاختيار الجهة" aria-label="مهمة جديدة"
        role="combobox" aria-expanded="false" aria-controls="tk-ac" aria-autocomplete="list">
      ${capPinHtml(store, scopeKey)}
      <button class="btn primary sm" type="submit">التقط</button>
      <ul class="tk-ac" id="tk-ac" role="listbox" aria-label="الجهات" hidden></ul>
      <div class="tk-cap-preview" id="tk-cap-preview" aria-live="polite"></div>${sharingOn(store.full) ? '\n      <div class="tk-cap-share" id="tk-cap-share" hidden></div>' : ''}
    </form>

    <div id="tk-filters"></div>

    ${isTl ? '<section class="tl" id="tk-tl"></section>' : `
    ${brief.fresh.length ? `
    <section class="tk-brief">
      <header class="tk-brief-head">
        <div>
          <h3 class="tk-gh">منذ آخر زيارة<span class="tk-count">${brief.fresh.length}</span></h3>
          <p class="tk-brief-stats">
            <span class="ok">✓ ${brief.sure.length} مربوطة بثقة</span>
            <span class="warn">⚠ ${brief.low.length} تحتاج تأكيد</span>
            <span class="idle">☐ ${brief.inbox.length} بلا ربط</span>
          </p>
        </div>
        ${brief.sure.length ? `<button class="btn sm primary" id="tk-confirm-all">${brief.low.length || brief.inbox.length ? 'أكّد المربوط بثقة' : 'كله صحيح ✓'}</button>` : ''}
      </header>
      <ul class="tk-list">${[...brief.low, ...brief.inbox, ...brief.sure].map(t => taskRow(store, t, { brief: true })).join('')}</ul>
    </section>` : (!scopeKey && !all.some(t => ui.arrived.has(String(t.id))) ? '<p class="tk-allclear">✓ لا جديد منذ آخر زيارة، وكل الروابط مؤكدة.</p>' : '')}

    ${review.length ? `
    <section class="tk-group tk-review" id="tk-review"><h3 class="tk-gh">تحتاج مراجعة<span class="tk-count">${review.length}</span>
      <span class="tk-sub-inline">ربط غير مؤكد أو ملتقطة بلا جهة · نقرة واحدة تصحّحه</span></h3>
      <ul class="tk-rv-list">${review.map(t => reviewCard(store, t)).join('')}</ul></section>` : ''}

    ${acts.length ? `
    <section class="tk-group tk-acts" id="tk-acts"><h3 class="tk-gh">تكليفات القرارات<span class="tk-count">${acts.length}</span>
      <span class="tk-sub-inline">ما قرّره المجلس ويُتابَع حتى يُنجز</span></h3>
      <ul class="tk-list">${acts.map(a => actionRow(store, a)).join('')}</ul></section>` : ''}
    ${section('متأخرة', g.overdue, 'is-overdue')}
    ${section('اليوم', g.today)}
    ${section('قادمة', g.upcoming)}
    ${section('بلا موعد', g.undated)}
    ${!g.overdue.length && !g.today.length && !g.upcoming.length && !g.undated.length && !brief.fresh.length && !acts.length
      ? (fpred ? '<div class="tk-empty">لا مهام تطابق الفلاتر. <button class="fp-link" data-fclear>مسح الفلاتر</button></div>'
        : `<div class="tk-empty">لا مهام عارضة ${scopeNode ? 'في هذا النطاق' : 'مفتوحة'}. التقط أول مهمة من الحقل أعلاه.</div>`) : ''}
    ${g.done.length ? `<details class="tk-done-wrap"${ui.showDone ? ' open' : ''}><summary>منجزة هذا الأسبوع (${g.done.length})</summary>
      <ul class="tk-list">${g.done.map(t => taskRow(store, t)).join('')}</ul></details>` : ''}

    <section class="tk-plans" id="tk-plans">
      <h3 class="tk-gh">من الخطط <span class="tk-sub-inline">مهام تنتهي خلال ٧ أيام أو متأخرة · من المخطِّط</span></h3>
      <div id="tk-plans-body"><div class="tk-plans-loading">جارٍ قراءة الخطط…</div></div>
    </section>

    ${!scopeKey ? captureSettingsHtml(store) : ''}

    `}
    ${ui.bulk && !isTl ? bulkBarHtml({ prefix: 'tk', count: ui.sel.size, total: all.filter(t => !t.done).length, label: 'تحديد المهام',
      actions: [{ key: 'move', label: '📍 اربط المحدد بـ…' }, { key: 'done', label: 'تمّت' }] }) : ''}
  `;

  bind(root, store, router, params);
  const actsHost = root.querySelector('#tk-acts');
  if (actsHost) bindDoneToggles(actsHost, store, () => router.refresh(), 'data-dec', { bulk: true });
  mountTaskFilters(root, store, router, [...scoped, ...scopedActs], all.filter(t => !t.done).length + acts.length, ctx);
  if (isTl) renderTaskTimeline(root.querySelector('#tk-tl'), store, scoped, {
    ctx, match: fpred, refresh: () => router.refresh(), undoBar, complete: (ids) => finishWithToast(store, ids, () => router.refresh()),
    relink: (ids, key) => moveTasks(store, router, ids, key),
    clearFilters: () => { tkFilter.q = ''; tkFilter.sets = {}; tkFilter.flags = {}; saveFilter('tasks', tkFilter); } });
  else renderPlans(root, store, scopeKey, scopeSelf);
}

/* ─── فلاتر مهامي (v6.14) ─── */
function mountTaskFilters(root, store, router, scoped, shownOpen, ctx) {
  const host = root.querySelector('#tk-filters');
  const open = scoped.filter(t => !t.done);
  if (!host || (!open.length && !activeCount(tkFilter))) return;
  const cnt = (fn) => open.filter(fn).length;
  const councils = store.councils.map(c => ({ value: c.id, label: `${c.icon || '🏛'} ${nm(c.name_ar)}`, count: cnt(t => ctx.councilOf(t) === c.id) }))
    .filter(o => o.count);
  const people = [...new Set(open.map(t => t.assignee).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const groups = [
    { key: 'due', label: 'الموعد', options: [
      { value: 'overdue', label: 'متأخرة', count: cnt(t => t.due_date && t.due_date < todayISO()) },
      { value: 'today', label: 'اليوم', count: cnt(t => t.due_date === todayISO()) },
      { value: 'week', label: 'خلال أسبوع' },
      { value: 'undated', label: 'بلا موعد', count: cnt(t => !t.due_date) }] },
    ...(councils.length > 1 ? [{ key: 'council', label: 'المجلس', options: [...councils,
      { value: '_none', label: `${TOP_NAME} وبلا ربط`, count: cnt(t => !ctx.councilOf(t)) }] }] : []),
    { key: 'pf', label: 'المحفظة', options: pfOptions().map(o => ({ value: o.value, label: `${o.icon} ${o.label}`, count: cnt(t => ctx.pfOf(t) === o.value) }))
      .filter(o => o.count || tkFilter.sets.pf?.includes(o.value)) },   /* N1 */
    ...(people.length ? [{ key: 'assignee', label: 'المسؤول', options: [
      ...people.map(p => ({ value: p, label: p, count: cnt(t => t.assignee === p) })),
      { value: '_none', label: sharingOn(store.full) ? 'بلا مسؤول' : 'أنا', count: cnt(t => !t.assignee) }] }] : []),
    ...(store.taskPriorityEnabled ? [{ key: 'priority', label: 'الأولوية', options: [3, 2, 1].map(v =>
      ({ value: String(v), label: PRIORITY[v], count: cnt(t => (Number(t.priority) || 2) === v) })).filter(o => o.count) }] : []),
    { key: 'source', label: 'المصدر', options: Object.entries(SRC_F).map(([v, l]) => ({ value: v, label: v === 'decision' ? l : srcLabel(store, v), count: cnt(t => taskSource(t) === v) }))
      .filter(o => o.count) }
  ];
  const flags = [
    { key: 'unsure', label: 'تحتاج تأكيد الربط', tone: 'decision', count: cnt(t => t.confidence === 'low' || !t.link_level) },
    ...(store.taskPriorityEnabled ? [{ key: 'recur', label: 'متكررة', count: cnt(t => !!t.recur) }] : [])
  ].filter(f => f.count || tkFilter.flags[f.key]);
  const fp = renderFilterPanel(host, { id: 'tasks', state: tkFilter, groups, flags,
    search: { placeholder: 'ابحث في العناوين والجهات والمسؤولين…' },
    /* v6.47: في الخط الزمني تتحرك الأشرطة بانتقال سلس (عدا الكتابة في البحث كي لا يتقطع) */
    onChange: (st) => {
      const typing = st.q !== lastQ; lastQ = st.q;
      saveFilter('tasks', st);
      ui.view === 'timeline' && !typing ? smoothly(() => router.refresh()) : router.refresh();
    } });
  fp.setCount(shownOpen, open.length, 'مفتوحة');
}

/* ─── الربط والتفاعل ───────────────────────────────────────────── */
function bind(root, store, router, params) {
  const H = store.hierarchy;
  const refresh = () => router.refresh();

  /* معاينة الربط أثناء الكتابة؛ v6.52: الجهة المثبّتة تغلب، و«غيّر» يفتح المنتقي */
  const inp = root.querySelector('#tk-cap-in');
  const prev = root.querySelector('#tk-cap-preview');
  const pinned = () => ui.capKey && H.nodes.has(ui.capKey) ? ui.capKey : null;
  const node = unifiedKey(store.full, params.node), scopeKey = node && H.nodes.has(node) ? node : null;
  const capLink = (text) => {
    const p = pinned();
    if (p) { const n = H.nodes.get(p); return { level: n.level, id: n.id, said: null, confidence: 'confirmed', alts: null, pinned: true }; }
    const m = matchNodes(text, H);
    if (m) return m;
    /* داخل نطاق جهة: ما لم يُذكر اسم آخر يُربط بها */
    if (scopeKey) { const n = H.nodes.get(scopeKey); return { level: n.level, id: n.id, said: null, confidence: 'confirmed', alts: null }; }
    return null;
  };
  /* v6_115: «من يراها؟» قبل الحفظ. «@سارة» تُربط بالفرد إن طابق الاسم فرداً واحداً */
  const capShare = root.querySelector('#tk-cap-share'), capMem = {};
  const capDraft = () => { const pc = parseCapture(inp.value.replace(/#\S*$/, '').trim()), m = capLink(pc.text); return { link_level: m?.level || null, link_id: m ? m.id : null, ...(pc.assignee ? assigneeOf(store, pc.assignee) : {}) }; };
  const sf = shareField(capShare, store, capDraft, { mem: capMem });
  const showPreview = () => {
    const v = inp.value.replace(/#\S*$/, '').trim();
    if (capShare) { capShare.hidden = !v; if (v) sf.sync(); }
    if (!v) { prev.innerHTML = ''; return; }
    const pc = parseCapture(v);
    const m = capLink(pc.text);
    const extra = (pc.due ? `<span class="tk-cap-chip">📅 ${esc(dueLabel(pc.due))}</span>` : '')
      + (pc.assignee ? `<span class="tk-cap-chip">← ${esc(pc.assignee)}</span>` : '')
      + (store.taskPriorityEnabled && pc.priority ? `<span class="tk-cap-chip urgent">▲ ${PRIORITY[pc.priority]}</span>` : '')
      + (store.taskPriorityEnabled && pc.recur ? `<span class="tk-cap-chip">↻ ${RECUR[pc.recur]}</span>` : '');
    prev.innerHTML = (m
      ? `سيُربط بـ ${pathHtml(store, m.level === 'cmo' ? 'cmo:cmo' : `${m.level}:${m.id}`, { link: false })}${m.pinned ? ' <span class="ok">· مثبّتة</span>' : m.confidence === 'low' ? ' <span class="warn">· غير مؤكد</span>' : ''}`
      : '<span class="idle">لم يُذكر اسم جهة معروف: ستذهب لصندوق الالتقاط</span>')
      + ` <button type="button" class="fp-link" data-cap-pick>${m ? 'غيّر' : 'اختر جهة'}</button>` + extra;
  };
  /* التثبيت يُحدَّث في مكانه فلا يضيع ما كُتب */
  const setPin = (key) => {
    ui.capKey = key || null;
    const el = root.querySelector('#tk-cap-pin');
    if (el) el.outerHTML = capPinHtml(store, scopeKey);
    showPreview();
    inp?.focus();
  };
  const pickFor = () => openLinkPicker(store, { title: 'اربط المهمة الجديدة بـ', current: pinned() || scopeKey, onPick: setPin });
  root.querySelector('#tk-capture')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-cap-unpin]')) { e.preventDefault(); setPin(null); return; }
    if (e.target.closest('[data-cap-pick]')) { e.preventDefault(); pickFor(); }
  });
  if (inp) bindHashLinks(store, inp, root.querySelector('#tk-ac'), (key) => { rememberLink(key); setPin(key); });
  inp?.addEventListener('input', showPreview);
  root.querySelector('#tk-capture')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (root.querySelector('#tk-ac:not([hidden])')) return;   /* Enter في قائمة # يختار الجهة */
    const raw = inp.value.trim();
    if (!raw) return;
    const pc = parseCapture(raw);   /* v6.14: «غداً»، «الأحد»، «@سارة» */
    const v = pc.text || raw;
    const m = capLink(v);
    if (m?.level === 'org' && !orgTasksOn(store)) { toastFail('حفظ المهمة', new Error('مهام الكيان تحتاج الترحيل v6_110')); return; }
    if (m?.level === 'org' && !canTaskOrg(taskOrgCtx(store), m.id)) { toastFail('حفظ المهمة', new Error('لا صلاحية لإضافة مهمة على هذا الكيان')); return; }
    try {
      await store.taskCreate({
        title: cleanTitle(v, m?.said),
        link_level: m?.level || null, link_id: m ? m.id : null,
        confidence: m?.confidence || 'confirmed', alts: m?.alts || null,
        due_date: pc.due || (m ? todayISO() : null), ...(capShare && pc.assignee ? assigneeOf(store, pc.assignee) : { assignee: pc.assignee || null }), source: 'manual', ...sf.patch(),
        ...(store.taskPriorityEnabled ? { priority: pc.priority || 2, recur: pc.recur || null } : {})
      });
      if (m) rememberLink(m.level === 'cmo' ? 'cmo:cmo' : `${m.level}:${m.id}`);
      inp.value = ''; prev.innerHTML = '';
      refresh();
      setTimeout(() => root.querySelector('#tk-cap-in')?.focus(), 0);
    } catch (err) { toastFail('حفظ المهمة', err); }
  });

  oneKey(store, root.querySelectorAll('[data-done]'));
  root.querySelectorAll('[data-done]').forEach(c => c.addEventListener('change', async () => {
    if (!tooSoon(store, c)) await (c.checked ? finishWithToast(store, c.dataset.done, refresh) : reopenWithToast(store, c.dataset.done, refresh, { before: { is_new: false } }));
  }));
  root.querySelectorAll('[data-te]').forEach(b => b.addEventListener('click', () => {
    const t = store.tasks.find(x => String(x.id) === b.dataset.te);
    if (t) openTaskForm(store, { title: 'تعديل المهمة', task: t, after: refresh });
  }));
  root.querySelectorAll('[data-prio]').forEach(sel => sel.addEventListener('change', async () => {
    try { await store.taskUpdate(sel.dataset.prio, { priority: Number(sel.value) }); refresh(); }
    catch (err) { toastFail('تغيير الأولوية', err); refresh(); }
  }));
  root.querySelectorAll('[data-recur]').forEach(sel => sel.addEventListener('change', async () => {
    const t = store.tasks.find(x => String(x.id) === sel.dataset.recur);
    const patch = { recur: sel.value || null };
    if (sel.value && !t?.due_date) patch.due_date = todayISO();   /* المتكررة تحتاج موعداً تبدأ منه */
    try { await store.taskUpdate(sel.dataset.recur, patch); refresh(); }
    catch (err) { toastFail('تغيير التكرار', err); refresh(); }
  }));
  root.querySelectorAll('[data-due]').forEach(d => d.addEventListener('change', async () => {
    const t = store.tasks.find(x => String(x.id) === d.dataset.due);
    try { await store.taskUpdate(d.dataset.due, duePatch(t, d.value || null)); refresh(); }
    catch (err) { toastFail('تغيير الموعد', err); }
  }));
  bindPfCtl(root, store, refresh);
  root.querySelectorAll('[data-snooze]').forEach(sel => sel.addEventListener('change', async () => {
    const to = postponeTo(sel.value);
    if (!to) return;
    try {
      const t = store.tasks.find(x => String(x.id) === sel.dataset.snooze);
      await store.taskUpdate(sel.dataset.snooze, { ...duePatch(t, to, { keepSpan: true }), is_new: false });
      toastInfo(`أُجّلت إلى ${dueLabel(to)}`);
      refresh();
    } catch (err) { toastFail('التأجيل', err); }
  }));
  root.querySelector('[data-fclear]')?.addEventListener('click', () => {
    tkFilter.q = ''; tkFilter.sets = {}; tkFilter.flags = {}; saveFilter('tasks', tkFilter); refresh();
  });
  root.querySelectorAll('[data-quick]').forEach(b => b.addEventListener('click', () =>
    moveTasks(store, router, [b.dataset.quick], b.dataset.key)));
  /* v6.56: «تحتاج مراجعة» — البديل ينقل عبر moveTasks (سجل وتراجع)، والتأكيد بتراجع */
  root.querySelectorAll('[data-rv-alt]').forEach(b => b.addEventListener('click', () =>
    moveTasks(store, router, [b.dataset.rvAlt], b.dataset.key)));
  root.querySelectorAll('[data-rv-ok]').forEach(b => b.addEventListener('click', async () => {
    const t = store.tasks.find(x => String(x.id) === b.dataset.rvOk);
    if (!t) return;
    const before = { confidence: t.confidence, alts: t.alts, is_new: t.is_new };
    try {
      await store.taskUpdate(t.id, { confidence: 'confirmed', alts: null, is_new: false });
      refresh();
      undoBar('أُكّد الربط', async () => { await store.taskUpdate(t.id, before); refresh(); });
    } catch (err) { toastFail('التأكيد', err); }
  }));
  root.querySelectorAll('[data-move]').forEach(b => b.addEventListener('click', () =>
    openLinkPicker(store, { title: b.dataset.cur ? 'انقل المهمة إلى' : 'اربط المهمة بـ', current: b.dataset.cur || null,
      onPick: (key) => moveTasks(store, router, [b.dataset.move], key) })));
  root.querySelectorAll('[data-promote]').forEach(b => b.addEventListener('click', async () => {
    try {
      await store.taskUpdate(b.dataset.promote, { promoted: true });
      toastSuccess('عُلّمت كطلب إضافة للخطة. أضفها في المخطِّط حين تعتمدها');
      refresh();
    } catch (err) { toastFail('الإرسال للخطة', err); }
  }));
  root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    const t = store.tasks.find(x => String(x.id) === b.dataset.del);
    if (!t) return;
    try {
      const undo = await removeTaskWithUndo(store, t);
      refresh();
      undoBar('حُذفت المهمة', async () => { await undo(); refresh(); });
    } catch (err) { toastFail('الحذف', err); }
  }));
  root.querySelector('#tk-confirm-all')?.addEventListener('click', async () => {
    const sure = briefOf(writtenTasks(store)).sure;
    try {
      await inOneOp(store, (s) => Promise.all(sure.map(t => s.taskUpdate(t.id, { is_new: false, confidence: 'confirmed' }))));
      toastSuccess(`أُكّدت ${sure.length} مهام`);
      refresh();
    } catch (err) { toastFail('التأكيد', err); }
  });

  root.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
    ui.view = b.dataset.view; ui.bulk = false; ui.sel.clear();
    prefs.set(VKEY, ui.view);   /* محجوب: يبقى للجلسة */
    refresh();
  }));
  root.querySelector('#tk-bulk')?.addEventListener('click', () => { ui.bulk = !ui.bulk; ui.sel.clear(); refresh(); });
  bindBulkBar(root, { prefix: 'tk', sel: ui.sel, boxAttr: 'data-sel', onAll: refresh, actions: {
    move: () => openLinkPicker(store, { title: 'اربط المحدد بـ', count: ui.sel.size,
      onPick: (key) => { const ids = [...ui.sel]; ui.bulk = false; ui.sel.clear(); moveTasks(store, router, ids, key); } }),
    done: async () => {
      const ids = [...ui.sel].filter(id => mayFinish(store, store.tasks.find(x => String(x.id) === id))); ui.bulk = false; ui.sel.clear();
      await finishWithToast(store, ids, refresh);
    }
  } });
  root.querySelector('.tk-done-wrap')?.addEventListener('toggle', (e) => { ui.showDone = e.target.open; });

  bindCaptureSettings(root, store, router);
}

/* نقل مهمة أو أكثر إلى عقدة، مع سجل وتراجع */
async function moveTasks(store, router, ids, key) {
  const H = store.hierarchy;
  const n = H.nodes.get(key);
  if (!n) return;
  if (n.level === 'org' && !orgTasksOn(store)) { toastFail('النقل', new Error('مهام الكيان تحتاج الترحيل v6_110')); return; }
  if (n.level === 'org' && !canTaskOrg(taskOrgCtx(store), n.id)) { toastFail('النقل', new Error('لا صلاحية لربط مهمة بهذا الكيان')); return; }
  const before = [];
  try {
    const undo = await undoable(store, async (s) => {
    for (const id of ids) {
      const t = store.tasks.find(x => String(x.id) === String(id));
      if (!t || !mayEdit(store, t)) continue;   /* مهمة كتبها غيري لا تُنقل */
      before.push({ id, link_level: t.link_level, link_id: t.link_id, confidence: t.confidence, alts: t.alts, history: t.history || [], due_date: t.due_date, is_new: t.is_new, ...linkWas(store.full, t) });
      const fromKey = taskKey(t);
      const from = fromKey ? pathOf(H.nodes, fromKey).map(nodeLabel).join(' › ') : 'الصندوق';
      const to = pathOf(H.nodes, key).map(nodeLabel).join(' › ');
      const entry = { at: new Date().toISOString(), from: fromKey, to: key, text: `نُقلت من «${from}» إلى «${to}»` };
      await s.taskUpdate(id, {
        link_level: n.level, link_id: n.id, confidence: 'confirmed', alts: null, is_new: false,
        due_date: t.due_date || todayISO(),
        history: fromKey === key ? (t.history || []) : [...(t.history || []), entry]
      });
    }
    return async () => { for (const b of before) { const { id, ...patch } = b; await s.taskUpdate(id, linkBack(store.full, patch)); } };
    });
    router.refresh();
    if (!before.length) return void toastInfo('لا تُنقل مهمة كتبها غيرك.');
    undoBar(`نُقلت ${before.length > 1 ? before.length + ' مهام' : 'المهمة'} إلى ${nodeLabel(n)}`, async () => {
      await undo();
      router.refresh();
    });
  } catch (err) { toastFail('النقل', err); router.refresh(); }
}

/* ─── v6.52: الجهة المثبّتة في حقل الالتقاط ─── */
function capPinHtml(store, scopeKey) {
  const H = store.hierarchy;
  const k = ui.capKey && H.nodes.has(ui.capKey) ? ui.capKey : null;
  const n = k ? H.nodes.get(k) : null;
  if (!n) return `<button type="button" class="tk-cap-pin" id="tk-cap-pin" data-cap-pick title="اختر الجهة التي تُربط بها المهام (أو اكتب #)">
    📍 <span>${scopeKey ? esc(nodeLabel(H.nodes.get(scopeKey))) : 'الجهة'}</span></button>`;
  return `<span class="tk-cap-pin on" id="tk-cap-pin">
    <button type="button" data-cap-pick title="${attr(pathOf(H.nodes, k).map(n => nm(nodeLabel(n))).join(' › '))}">${LEVEL[n.kind]?.icon || '📍'} <span>${esc(nm(nodeLabel(n)))}</span></button>
    <button type="button" class="x" data-cap-unpin aria-label="إلغاء التثبيت">✕</button></span>`;
}

/* «#» في حقل الالتقاط: اقتراحات الجهات أثناء الكتابة، وEnter أو Tab يثبّت المختار ويحذف #النص */
function bindHashLinks(store, inp, box, onPick) {
  if (!box) return;
  const H = store.hierarchy;
  let index = null, res = [], act = 0, frag = null;
  const hide = () => { box.hidden = true; box.innerHTML = ''; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); frag = null; };
  const fragAt = () => {
    const pos = inp.selectionStart ?? inp.value.length;
    const before = inp.value.slice(0, pos);
    const m = /(^|\s)#([^#]*)$/.exec(before);
    return m && !/\s{2}/.test(m[2]) ? { from: pos - m[2].length - 1, to: pos, q: m[2] } : null;
  };
  const paint = () => {
    box.innerHTML = res.length ? res.map((e, i) => `
      <li role="option" id="tk-ac-${i}" class="${i === act ? 'on' : ''}" aria-selected="${i === act}" data-i="${i}">
        <span class="lp-ic" aria-hidden="true">${LEVEL[e.node.kind]?.icon || '●'}</span>
        <span class="lp-tx"><b>${esc(nm(e.node.name))}</b>${e.trail.length ? `<small>${e.trail.map(esc).join(' › ')}</small>` : ''}</span>
        <span class="lp-lvl">${esc(LEVEL[e.node.kind]?.label || '')}</span></li>`).join('')
      + '<li class="tk-ac-more" data-more>⌕ كل الجهات…</li>'
      : `<li class="tk-ac-none">لا جهة بهذا الاسم · <span data-more class="fp-link">تصفّح الهيكل</span></li>`;
    box.hidden = false;
    inp.setAttribute('aria-expanded', 'true');
    if (res.length) inp.setAttribute('aria-activedescendant', 'tk-ac-' + act);
  };
  const choose = (key) => {
    if (!frag) return hide();
    const f = frag;
    inp.value = (inp.value.slice(0, f.from) + inp.value.slice(f.to)).replace(/\s{2,}/g, ' ').trimStart();
    hide();
    onPick(key);
  };
  const more = () => {
    const f = frag; hide();
    openLinkPicker(store, { title: 'اربط المهمة الجديدة بـ', onPick: (key) => {
      if (f) inp.value = (inp.value.slice(0, f.from) + inp.value.slice(f.to)).replace(/\s{2,}/g, ' ').trimStart();
      onPick(key);
    } });
  };
  inp.addEventListener('input', () => {
    frag = fragAt();
    if (!frag) return hide();
    index ??= linkIndex(H);
    res = searchLinks(index, frag.q, { recent: recentLinks(), counts: openCounts(myTasks(store), taskKey), limit: 7 });
    act = 0;
    paint();
  });
  inp.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      act = (act + (e.key === 'ArrowDown' ? 1 : -1) + res.length) % Math.max(1, res.length);
      paint();
    } else if ((e.key === 'Enter' || e.key === 'Tab') && res[act]) { e.preventDefault(); choose(res[act].key); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); }
  });
  inp.addEventListener('blur', () => setTimeout(() => { if (!box.matches(':hover')) hide(); }, 120));
  box.addEventListener('pointerdown', (e) => e.preventDefault());   /* لا يفقد الحقل تركيزه */
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-more]')) return more();
    const li = e.target.closest('[data-i]');
    if (li) choose(res[Number(li.dataset.i)].key);
  });
}

/* v6.57: شريط التراجع المكرر أُزيل؛ toastUndo (components/toast.js) هو المكوّن الوحيد */
const undoBar = (text, onUndo) => toastUndo(text, onUndo);

/* ─── مهام الخطط القريبة (من المخطِّط، قراءة فقط) ──────────────── */
async function renderPlans(root, store, scopeKey, scopeSelf) {
  const body = root.querySelector('#tk-plans-body');
  if (!body) return;
  const H = store.hierarchy;
  const items = H.list.filter(n => n.level === 'item' && n.planId &&
    (!scopeKey || (scopeSelf ? n.key === scopeKey : isUnder(H.nodes, n.key, scopeKey))));
  if (!items.length) { body.innerHTML = '<div class="tk-empty sm">لا خطط مربوطة في هذا النطاق.</div>'; return; }
  if (!store.adapter.getPlans) { body.innerHTML = '<div class="tk-empty sm">الخطط تتطلب الاتصال بالقاعدة.</div>'; return; }
  try {
    const need = items.map(n => String(n.planId)).filter(id => !ui.planCache?.has(id));
    if (need.length && !ui.planBusy) {
      ui.planBusy = true;
      const got = await store.adapter.getPlans([...new Set(need)]);
      ui.planCache ??= new Map();
      for (const id of need) ui.planCache.set(id, got.get(id) || null);
      ui.planBusy = false;
    }
  } catch (e) { ui.planBusy = false; body.innerHTML = `<div class="tk-empty sm">تعذّرت قراءة الخطط: ${esc(e.message)}</div>`; return; }
  if (!root.isConnected || !root.querySelector('#tk-plans-body')) return;
  const blocks = items.map(n => ({ n, rows: nearPlanTasks(ui.planCache?.get(String(n.planId))) }))
    .filter(b => b.rows.length)
    .sort((a, b) => b.rows.filter(r => r.late).length - a.rows.filter(r => r.late).length);
  root.querySelector('#tk-plans-body').innerHTML = blocks.length ? blocks.map(({ n, rows }) => `
    <div class="tk-plan">
      <div class="tk-plan-head">${pathHtml(store, n.key)}
        ${n.table === 'projects' ? `<a class="tk-act" href="#project?id=${attr(n.id)}">الخطة ←</a>` : ''}</div>
      <ul class="tk-plan-list">${rows.slice(0, 6).map(r => `
        <li class="${r.late ? 'late' : ''}">
          <span class="tk-plan-name">${r.critical ? '<b class="tk-crit" title="مسار حرج">◆</b>' : ''}${esc(nm(r.name))}${r.resource ? ` <small>· ${esc(r.resource)}</small>` : ''}</span>
          <span class="tk-plan-due">${esc(dueLabel(r.finish))} · ${r.percent}%</span>
        </li>`).join('')}${rows.length > 6 ? `<li class="more">و${rows.length - 6} أخرى</li>` : ''}</ul>
    </div>`).join('') : '<div class="tk-empty sm">لا مهام خطة قريبة أو متأخرة ✓</div>';
}

/* ─── مفاتيح سيري والصورة ──────────────────────────────────────── */
function captureSettingsHtml(store) {
  if (!store.adapter.listCaptureTokens) return '';
  return `
    <details class="tk-keys" id="tk-keys">
      <summary>🎙 الالتقاط بسيري والصورة</summary>
      <div class="tk-keys-body">
        <p>أنشئ مفتاحاً شخصياً وضعه في اختصار «سجّل مهمة» على الآيفون. المفتاح يكتب مهامك فقط، ويمكنك إلغاؤه في أي وقت.
          خطوات الاختصار في <code>docs/tasks/CAPTURE_SETUP.md</code>.</p>
        <div id="tk-keys-list" class="tk-keys-list"></div>
        <button class="btn sm primary" id="tk-key-new">إنشاء مفتاح جديد</button>
        <div id="tk-key-once"></div>
      </div>
    </details>`;
}
function bindCaptureSettings(root, store, router) {
  const det = root.querySelector('#tk-keys');
  if (!det) return;
  const load = async () => {
    const box = root.querySelector('#tk-keys-list');
    try {
      const rows = await store.adapter.listCaptureTokens();
      box.innerHTML = rows.length ? rows.map(r => `
        <div class="tk-key"><span>🔑 ${esc(r.label)} · أُنشئ ${esc(dualDate(r.created_at))}
          ${r.last_used_at ? ` · آخر استخدام ${esc(dualDate(r.last_used_at))}` : ' · لم يُستخدم بعد'}</span>
          <button class="tk-act tk-del" data-revoke="${attr(r.token_hash)}">إلغاء</button></div>`).join('')
        : '<p class="tk-sub">لا مفاتيح بعد.</p>';
      box.querySelectorAll('[data-revoke]').forEach(b => b.addEventListener('click', async () => {
        try { await store.adapter.deleteCaptureToken(b.dataset.revoke); toastSuccess('أُلغي المفتاح'); load(); }
        catch (err) { toastFail('إلغاء المفتاح', err); }
      }));
    } catch (err) { box.innerHTML = `<p class="tk-sub">تعذّر جلب المفاتيح: ${esc(err.message)}</p>`; }
  };
  det.addEventListener('toggle', () => { if (det.open) load(); });
  root.querySelector('#tk-key-new')?.addEventListener('click', async () => {
    try {
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      const token = 'mi_' + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))]
        .map(b => b.toString(16).padStart(2, '0')).join('');
      await store.adapter.createCaptureToken(hash, 'سيري');
      const once = root.querySelector('#tk-key-once');
      once.innerHTML = `
        <div class="tk-once">
          <b>انسخ المفتاح الآن، فلن يظهر مرة أخرى:</b>
          <code dir="ltr" id="tk-tok">${esc(token)}</code>
          <b>عنوان الالتقاط:</b>
          <code dir="ltr">${esc(store.adapter.captureUrl)}</code>
          <button class="btn sm" id="tk-copy">نسخ المفتاح</button>
        </div>`;
      once.querySelector('#tk-copy').addEventListener('click', () =>
        navigator.clipboard.writeText(token).then(() => toastSuccess('نُسخ'), () => toastInfo('انسخه يدوياً من المربع')));
      load();
    } catch (err) { toastFail('إنشاء المفتاح', err); }
  });
}
