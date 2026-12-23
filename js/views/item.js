/**
 * views/item.js (v6.33)
 * صفحة العنصر الموحّدة: منتج أو مبادرة أو مشروع، بالشكل نفسه.
 *
 *   المسار: المجلس ← المحفظة ← المفهوم ← المنتج
 *   الواجهة: النوع والاسم، العميل وحالته، المسؤول، الإنجاز، والأفعال
 *   المراحل: محطات المدار (تعريف ← تخطيط ← تنفيذ ← مراجعة ← تسليم)
 *   التبويبات: نظرة عامة · الأعمال (للمنتج) · الخطة والجدول الزمني · القرارات · المالية · السجل (v6.82)
 *
 * #item?id=…&tab=overview|works|plan|decisions|finance|history
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { crumbsEl } from '../components/crumbs.js';   /* S3 */
import { scopedState } from '../scope-sync.js';
import { parseFrom, resolveList, stepInList, itemHrefFrom, drillAttrs } from '../drill-model.js';   /* C2 */
import { riyadhToday } from '../dates.js';
import { beside } from '../ar.js';
import { itemContext, conceptContext, KIND, itemBreadcrumb, troubledSiblings } from '../item-model.js';
import { mapHref } from '../map-model.js';
import { CLIENT_STATUS } from '../hierarchy-model.js';
import { ORBIT } from '../orbit-config.js';
import { resolveStage } from '../orbit-model.js';
import { historyOf, actionState } from '../decisions-model.js';
import { projectProgress } from '../models.js';
import { workBadgesHtml, freeTagsHtml } from '../components/work-badges.js';   /* V3، C3 */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { ruyaBadgeHtml } from '../ruya-link.js';   /* المرحلة 2 */
import { renderProjectDetail, renderDecisionsSection } from './project.js';
import { openEditItemModal, deleteItem, openEditConceptModal } from './portfolio.js';
import { runConceptAction, conceptGearHtml } from '../components/concept-actions.js';
import { gearHtml, wireGears } from '../components/gear.js';
import { openObjectSheet } from '../components/object-sheet.js';   /* v6.62: ورقة الإجراءات */
import { openQuickCreate } from '../components/quick-create.js';
import { isLeadView, editInOpsHtml } from '../components/hub-tabs.js';   /* C3 */
import { mountTagInput } from '../components/tag-input.js';
import { tagsOf, tagStats, tagsOn } from '../tags-model.js';

import { openLinkPlanModal, openInPlanner, createPlanFor } from '../components/planner-view.js';
import { renderFinanceTab } from '../components/finance-tab.js';   /* v6.70 */
import { healthWarnings, contextFilter, isDone as isDoneWork } from '../health-model.js';
import { loadRowHistory, ROW_HISTORY_PAGE } from '../audit-model.js';
import { auditRowHtml } from '../components/audit-panel.js';
import { friendlyError, toastInfo, toastError } from '../components/toast.js';
import { offerUndo } from '../components/undo.js';   /* C3 */
import { errorArDetail } from '../error-ar.js';
import { linksOn } from '../links-model.js';   /* S-2 */
import { renderHomeLine } from '../components/home-line.js';   /* S-2 */
import { journeyStrip } from '../components/journey-strip.js';   /* N4 */
import { canGraduate, graduatedBadgeHtml, openGraduationWizard } from '../components/graduation-wizard.js';   /* N3 */
import { closeStateOf, splitClosed } from '../close-model.js';   /* C1 */
import { workVerdictHtml, lateNextHtml, findGone, goneHtml, doneState } from '../components/work-verdict.js';   /* P1a */
import { openCloseSheet, reopenWork, closeBadgeHtml, closedSectionHtml, canCloseWork, closeDenyReason } from '../components/close-work.js';   /* C1 */

const TABS = [
  { key: 'overview',  label: 'نظرة عامة' },
  { key: 'works',     label: 'الأعمال',              only: 'product' },
  { key: 'plan',      label: 'الخطة والجدول الزمني' },
  { key: 'decisions', label: 'القرارات' },
  { key: 'finance',   label: 'المالية والمخاطر' },  /* v6.70 */
  { key: 'history',   label: 'السجل' }             /* v6.82 (N3): سجل التدقيق الموثوق للعنصر */
];

export function renderItem(root, store, router, params = {}) {
  const ctx = itemContext(store.state, params.id) || itemContext(scopedState(store), params.id);   /* P1b: من كل البيانات الظاهرة إن غاب عن مجلس الإسقاط */
  root.innerHTML = '';
  const gone = ctx ? null : findGone(store, params.id);
  if (gone && gone.state !== 'hidden') {   /* P1a: المؤرشف والمحذوف يُسمّيان بحالهما وطريقهما */
    root.innerHTML = goneHtml(gone, { canRestore: store.canWrite && !store.isProposer && !isLeadView(), canAdmin: store.canWrite });
    root.querySelector('[data-gone-restore]')?.addEventListener('click', (e) => openObjectSheet({ store, router, kind: 'work', id: gone.raw.id, anchor: e.currentTarget, onDone: () => router.refresh() }));
    return;
  }
  if (!ctx) {
    root.innerHTML = `<div class="empty-state"><div class="icon">⚠️</div><div class="title">العنصر غير موجود</div>
      <div class="desc">قد يكون حُذف أو يتبع مجلساً آخر.</div>
      <div style="margin-top:14px"><a href="#structure" class="btn">← الهيكل</a></div></div>`;
    return;
  }
  const { item, kind, table, concept, product, children } = ctx;
  const K = KIND[kind];
  const plan = store.planOf(item);
  const phases = store.planPhasesOf(item) || store.phasesOfProject?.(item.id) || [];
  /* الإنجاز: من خطة العنصر، وإلا من مراحله، وللمنتج متوسط أعماله التي لها خطة */
  const kidPcts = children.map(c => store.planOf(c)?.overall_pct).filter(v => Number.isFinite(Number(v)));
  const over = doneState(item), finished = !!over;   /* P1a: المنجز يُقرأ منجزاً: لا 0% ولا «اربط خطته»؛ والملغى «ملغى» بإنجازه الفعلي لا 100% */
  const pct = over?.key === 'done' ? 100 : plan ? Math.round(Number(plan.overall_pct) || 0)
    : phases.length ? projectProgress(store, item.id)
    : kidPcts.length ? Math.round(kidPcts.reduce((a, b) => a + Number(b), 0) / kidPcts.length) : null;
  const pctSrc = over?.key === 'done' ? 'منجز' : over && !plan && !phases.length && !kidPcts.length ? 'ملغى' : plan ? 'من الخطة' : phases.length ? 'من المراحل' : kidPcts.length ? `متوسط ${kidPcts.length} من أعماله` : 'لا خطة ولا مراحل';
  const ent = (store.state.entities || []).find(e => String(e.id) === String(item.entity_id));
  const decisions = historyOf(store.decisions, item.id);
  const openActions = decisions.filter(d => ['open', 'soon', 'overdue'].includes(actionState(d))).length;
  /* P1b (task-05): «القيادة» قراءة هنا: لا تحرير ولا مراحل ولا ربط خطة، وزرّ واحد «عدّل في التشغيل» */
  const lead = isLeadView();
  const mayWrite = store.canWrite && !store.isProposer, mayEdit = mayWrite || (store.canEditItem?.(item.id) ?? false);
  const canWrite = mayWrite && !lead;
  const canEdit = mayEdit && !lead;   /* v6.74: مدير العمل يعدّله */
  const isPm = !canWrite && canEdit;
  /* C1: الإغلاق للأعمال (مبادرة أو مشروع) لمن يعدّلها، وخارج «وضع القيادة» (قراءة فقط) */
  const closeSt = kind !== 'product' ? closeStateOf(store, item) : 'open';
  const isClosedNow = closeSt === 'closed' || closeSt === 'closed_pending';
  const canClose = kind !== 'product' && canCloseWork(store, item);
  const tabs = TABS.filter(t => !t.only || t.only === kind);
  const tab = tabs.some(t => t.key === params.tab) ? params.tab : 'overview';
  const { stage, estimated } = resolveStage(item, phases, !!item.planner_project_id);
  const stIdx = over?.key === 'done' ? ORBIT.stages.length : Math.max(0, ORBIT.stages.findIndex(s => s.key === stage));

  /* ─── المسار ─── */
  /* v6.61: المسار الموحّد (كل المحافظ › المجلس › المحفظة › العمل) مع التنقل بين المتعثرين */
  root.appendChild(itemNavBar(store, item.id, { mapKey: 'item:' + item.id, hrefOf: (id) => `#item?id=${encodeURIComponent(id)}`, from: params.from, router }));

  /* ─── الواجهة ─── */
  const hero = document.createElement('header');
  hero.className = 'it-hero';
  hero.dataset.kind = kind;
  hero.innerHTML = `
    <div class="it-hero-main">
      <span class="it-kind"><span aria-hidden="true">${K.icon}</span> ${K.ar}</span>
      <h1 class="it-title">${esc(ctx.title)}</h1>
      <p class="it-sub">${esc([concept?.name, product && kind !== 'product' ? ctx.path.find(p => p.level === 'product')?.label : null].filter(Boolean).join(' · ') || '—')}</p>
      ${workVerdictHtml(store, item)}
      ${kind !== 'product' && linksOn(store) ? '<div class="it-home" data-home></div>' : ''}
      <div class="it-chips">
        ${closeBadgeHtml(closeSt, item)}
        ${workBadgesHtml(store.full, item)}
        ${kind !== 'product' ? (ent
          ? `<span class="it-chip ${item.client_status === 'contracted' ? 'is-good' : ''}">🤝 ${esc(nm(ent.name_ar))}${item.client_status ? ' · ' + CLIENT_STATUS[item.client_status] : ''}</span>`
          : finished ? '' : '<span class="it-chip is-warn">بلا عميل بعد</span>') : ''}
        ${item.imported_from ? `<a class="it-chip" data-imported href="#admin?tab=archive&sub=library" title="الأصل في مكتبة الأرشيف">📚 مستورد من الأرشيف</a>` : ''}
        ${item.orbit_owner || item.owner ? `<span class="it-chip">👤 ${esc(item.orbit_owner || item.owner)}</span>` : ''}
        ${kind !== 'product' ? (item.planner_project_id
          ? `<span class="it-chip is-good" title="مربوط بخطة في المخطِّط">📋 خطته: ${esc(nm(plan?.name || 'خطة مربوطة'))}</span>`
          : finished ? '' : phases.length ? '<span class="it-chip" title="مراحله تُدار هنا، وليس مربوطاً بخطة في المخطِّط">📋 مراحل يدوية، بلا ربط بالمخطِّط</span>'
          : '<span class="it-chip is-warn" title="لا خطة مربوطة بعد، وزر الإنشاء يُنشئ خطة جديدة باسمه">📋 لا خطة مربوطة</span>') : ''}
        ${kind === 'product' ? graduatedBadgeHtml(store, item) : ''}
        ${kind === 'product' ? (() => { const n = resolveList(store.full || store.state, `product:${item.id}:works`)?.count ?? 0;   /* C2: الرقم من قائمته */
          return `<button type="button" class="it-chip is-drill" ${drillAttrs('product', item.id, 'works', n)}><b class="tnum">${n}</b> ${beside(n, 'work')} تحته</button>`; })() : ''}
        ${(() => { const rs = store.ruyaStatus?.(item); return rs ? `<a class="it-chip" data-ruya-chip href="#item?id=${attr(item.id)}&tab=finance">${ruyaBadgeHtml(rs)}</a>` : ''; })()}
        ${healthWarnings(store, item).map(w => `<a class="it-chip is-warn" data-warn="${attr(w.key)}" href="#item?id=${attr(item.id)}&tab=finance">⚠ ${esc(w.text)}</a>`).join('')}
      </div>
      <div class="it-actions">
        ${canEdit ? '<button class="btn primary" type="button" data-a="edit">✎ تعديل</button>' : ''}${editInOpsHtml(mayEdit)}
        ${canClose && !isClosedNow ? `<button class="btn${closeSt === 'ready' ? ' primary' : ''}" type="button" data-a="close-work">✅ ${kind === 'project' ? 'أغلق المشروع' : 'أغلق المبادرة'}</button>` : ''}
        ${canClose && isClosedNow ? '<button class="btn" type="button" data-a="reopen-work">↺ أعد فتح</button>' : ''}
        ${isPm ? '<span class="chip it-pm-chip" title="تعدّل هذا العمل بصفتك مديره">مدير المشروع (PM)</span>' : ''}
        ${item.planner_project_id
          ? `<button class="btn primary it-open-planner" type="button" data-a="open-plan" title="يفتح خطته المربوطة${plan?.name ? ' «' + attr(plan.name) + '»' : ''} في المخطِّط">فتح في المخطِّط ↗</button>`
          : canWrite && !finished ? '<button class="btn" type="button" data-a="link-plan">🔗 ربط خطة</button>' : ''}
        ${canWrite && kind === 'product' ? '<button class="btn" type="button" data-a="add-work" data-add-here>＋ مشروع / مبادرة</button>' : ''}
        ${kind === 'product' && !lead && canGraduate(store, item) ? '<button class="btn" type="button" data-a="graduate">🎓 تخرّج إلى كيان…</button>' : ''}
        <a class="btn ghost" href="#tasks?node=${attr('item:' + item.id)}">✓ المهام</a>
        ${canWrite ? gearHtml([
          { a: 'edit', icon: '✎', label: 'تعديل…' },
          item.planner_project_id ? { a: 'open-plan', icon: '↗', label: 'فتح خطته المربوطة' } : { a: 'link-plan', icon: '🔗', label: 'ربط خطة…' },
          kind === 'product' && { a: 'add-work', icon: '＋', label: 'مبادرة أو مشروع تحته' },
          { a: 'manage', icon: '⚙', label: 'إدارة…' },
          { sep: true },
          { a: 'delete', icon: '🗑', label: kind === 'product' && children.length ? 'حذف المنتج وأعماله…' : 'حذف…', danger: true }
        ], item.name) : ''}
      </div>
    </div>
    ${ringHtml(pct)}`;
  root.appendChild(hero);
  /* S-2: «📍 يعيش في … — 🔗 …» */
  const homeEl = hero.querySelector('[data-home]');
  if (homeEl) renderHomeLine(homeEl, store, item);
  /* C3: الوسوم الحرة للمحرر (خارج «القيادة»)، بالحفظ الفوري و«تراجع» (actUpdate يعمل دون اتصال عبر الطابور) */
  if (kind !== 'product' && tagsOn(store) && canEdit) {
    const box = document.createElement('div');
    box.className = 'it-tags'; box.dataset.itTags = '';
    box.innerHTML = '<span class="it-tags-l" id="it-tags-l">🏷 وسوم حرة</span><div data-tagin-host></div>';
    hero.querySelector('.it-chips')?.after(box);
    mountTagInput(box.querySelector('[data-tagin-host]'), { value: tagsOf(item), stats: tagStats(store.full || {}), label: 'وسوم حرة',
      onChange: async (next) => {
        const before = Array.isArray(item.tags) ? [...item.tags] : [];
        try {
          await store.actUpdate(table, item.id, { tags: next }, `وسوم «${item.name || ''}»`);
          item.tags = next;
          offerUndo('عُدّلت الوسوم', async () => { await store.actUpdate(table, item.id, { tags: before }); item.tags = before; }, () => router.refresh());
          const chips = hero.querySelector('.it-chips .wbg-tags');
          const html = freeTagsHtml(store.full, { ...item, tags: next });
          if (chips) chips.outerHTML = html || ''; else if (html) hero.querySelector('.it-chips')?.insertAdjacentHTML('afterbegin', html);
        } catch (e) { if (e?.code !== 'PROPOSAL_SUBMITTED') toastError(errorArDetail(e, 'تعذّر حفظ الوسوم', { owner: !store.auth || !!store.auth.isOwner })); }
      } });
  }
  /* N4: شريط الرحلة (ورشة ← قرار ← منتج ← مهام ← إنجاز/كيان) */
  const jr = journeyStrip(store, { kind: 'item', id: item.id }, { label: kind === 'product' ? 'رحلة المنتج' : 'رحلة العمل' });
  if (jr) hero.insertAdjacentHTML('afterend', jr);

  /* ─── المراحل ─── */
  const steps = document.createElement('ol');
  steps.className = 'it-steps';
  steps.setAttribute('aria-label', `المرحلة الحالية: ${over ? over.label.replace(' ✓', '') : ORBIT.stages[stIdx]?.label || ''}${estimated ? ' (مقدّرة)' : ''}`);
  steps.innerHTML = ORBIT.stages.map((s, i) => `
    <li class="${i < stIdx ? 'is-done' : i === stIdx ? 'is-now' : ''}">
      <span class="it-step-dot" aria-hidden="true">${i < stIdx ? '✓' : i + 1}</span>
      <span class="it-step-lbl">${esc(s.label)}${i === stIdx && estimated ? ' <small>مقدّرة</small>' : ''}</span>
    </li>`).join('');
  root.appendChild(steps);

  /* ─── التبويبات ─── */
  const tl = document.createElement('div');
  tl.className = 'it-tabs';
  tl.setAttribute('role', 'tablist');
  const redRisks = (store.risksOf?.(item.id) || []).filter(r => Number(r.score) >= 15 && r.status !== 'closed').length;
  const badge = (k) => k === 'works' ? children.length : k === 'decisions' ? (openActions || decisions.length || '') : k === 'finance' ? (redRisks || '') : '';
  tl.innerHTML = tabs.map(t => `<a role="tab" aria-selected="${t.key === tab}" class="it-tab${t.key === tab ? ' on' : ''}"
      href="#item?id=${attr(item.id)}&tab=${t.key}">${kind === 'product' && t.key === 'plan' ? 'خطة الجاهزية والجدول الزمني' : t.label}${badge(t.key) !== '' ? ` <small>${badge(t.key)}</small>` : ''}</a>`).join('');
  root.appendChild(tl);

  const panel = document.createElement('section');
  panel.className = 'it-panel';
  panel.setAttribute('role', 'tabpanel');
  root.appendChild(panel);

  if (tab === 'overview') renderOverview(panel, store, ctx, { pct, pctSrc, decisions, openActions, ent, lead });
  else if (tab === 'works') panel.innerHTML = worksHtml(store, children, canWrite);
  else if (tab === 'plan') renderProjectDetail(panel, store, router, { id: item.id, embedded: true });
  else if (tab === 'finance') renderFinanceTab(panel, store, item, { readOnly: store.statusOf?.(table, item.id)?.effective === 'archived', lead });
  else if (tab === 'history') renderHistoryTab(panel, store, 'wb_items', item.id);   /* المنتج والمبادرة والمشروع كلها في wb_items */
  else if (tab === 'decisions') {
    if (item.orbit_decision || decisions.length) {
      const sec = document.createElement('section');
      sec.className = 'card dc-section';
      panel.appendChild(sec);
      renderDecisionsSection(sec, store, router, item, table);
    } else panel.innerHTML = '<div class="it-empty">لا قرارات على هذا العنصر بعد. القرار المنتظر يُرفع من بطاقته في المدار.</div>';
  }

  /* ─── الأفعال ─── */
  const withKind = { ...item, _kind: kind };
  const liveItem = () => (store.full?.[table] || []).find(r => String(r.id) === String(item.id)) || item;
  const heroAct = (a, _d, g) => {
    if (a === 'edit') openEditItemModal(store, router, withKind);
    else if (a === 'manage') openObjectSheet({ store, router, kind: 'work', id: item.id, anchor: g || null, onDone: () => router.refresh() });
    else if (a === 'delete') deleteItem(store, { refresh: () => router.navigate('structure', {}) }, withKind);
    else if (a === 'open-plan') openInPlanner(item.planner_project_id);
    else if (a === 'link-plan') openLinkPlanModal(store, item, () => router.refresh());
    else if (a === 'add-work') openQuickCreate(store, router, { level: 'initiative', parentId: item.id });
    else if (a === 'close-work') openCloseSheet(store, liveItem(), () => router.refresh());
    else if (a === 'reopen-work') reopenWork(store, liveItem(), () => router.refresh());
    else if (a === 'graduate') openGraduationWizard(store, (store.full?.products || []).find(p => String(p.id) === String(item.id)) || item, () => router.refresh());
  };
  hero.addEventListener('click', (e) => { if (e.target.closest('.gear')) return; const a = e.target.closest('[data-a]')?.dataset.a; if (a) heroAct(a); });
  wireGears(hero, heroAct);
  /* C1: أفعال «يحتاج قرارك» (?act=close|reopen|open-plan) تُنفَّذ مرة ثم تُزال من الرابط */
  if (params.act) {
    const act = String(params.act);
    delete params.act;   /* refresh يعيد استعمال المعاملات نفسها */
    try { history.replaceState(history.state, '', location.hash.replace(/([?&])act=[^&]*&?/, '$1').replace(/[?&]$/, '')); } catch { /* بلا تاريخ */ }
    if (act === 'open-plan' && item.planner_project_id) openInPlanner(item.planner_project_id);
    else if (act === 'close' || act === 'reopen') {
      if (!canClose) toastInfo(closeDenyReason(store));
      else if (act === 'close' && isClosedNow) toastInfo('العمل مغلق بالفعل');
      else if (act === 'reopen' && !isClosedNow) toastInfo('العمل مفتوح بالفعل');
      else heroAct(act === 'close' ? 'close-work' : 'reopen-work');
    }
  }
  panel.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'add-work') openQuickCreate(store, router, { level: 'initiative', parentId: item.id });
    else if (a === 'link-plan') openLinkPlanModal(store, item, () => router.refresh());
    else if (a === 'create-plan') createPlanFor(store, item);
  });
}

function renderOverview(panel, store, ctx, { pct, pctSrc, decisions, openActions, ent, lead = false }) {
  const { item, kind, children } = ctx;
  const done = children.filter(c => (store.planOf(c)?.overall_pct ?? 0) >= 100).length;
  const late = lateNextHtml(store, item);
  /* P1a: المنجز بلا خطوة تالية، والمتأخر يُعالَج تأخيره أولاً ثم يُقترح الربط */
  const nextStep = lead || isDoneWork(item) ? '' : !item.planner_project_id && kind !== 'product'
    ? `<div class="it-next"><b>الخطوة التالية</b><span>اربط هذا العمل بخطته في المخطِّط ليظهر جدوله الزمني وإنجازه هنا.</span>
        <span class="it-next-acts"><button class="btn sm primary" type="button" data-a="link-plan">🔗 ربط خطة</button>
        <button class="btn sm" type="button" data-a="create-plan">＋ أنشئ خطة</button></span></div>`
    : kind !== 'product' && !item.entity_id
      ? '<div class="it-next"><b>الخطوة التالية</b><span>حدّد العميل من «تعديل»: المحتمل يجعله مبادرة، والمتعاقد يجعله مشروعاً.</span></div>'
      : kind === 'product' && !children.length
        ? '<div class="it-next"><b>الخطوة التالية</b><span>أضف أول مبادرة أو مشروع تحت هذا المنتج.</span><span class="it-next-acts"><button class="btn sm primary" type="button" data-a="add-work">＋ مبادرة أو مشروع</button></span></div>'
        : '';
  panel.innerHTML = `
    ${late}${late ? nextStep.replace('<b>الخطوة التالية</b>', '<b>وبعدها</b>') : nextStep}
    <dl class="it-kpis">
      <div><dt>الإنجاز</dt><dd class="tnum">${pct === null ? '—' : pct + '%'}<small>${pctSrc}</small></dd></div>
      ${kind === 'product'
        ? `<div><dt>الأعمال</dt><dd class="tnum">${children.length}<small>${children.filter(c => c._kind === 'project').length} مشروع · ${children.filter(c => c._kind === 'initiative').length} مبادرة</small></dd></div>
           <div><dt>المكتمل</dt><dd class="tnum">${done}<small>من ${children.length}</small></dd></div>`
        : `<div><dt>العميل</dt><dd>${esc(nm(ent?.name_ar || '—'))}<small>${CLIENT_STATUS[item.client_status] || 'لم يُحدَّد'}</small></dd></div>`}
      <div><dt>القرارات</dt><dd class="tnum">${decisions.length}<small>${openActions ? `${openActions} تكليف مفتوح` : 'لا تكليفات مفتوحة'}</small></dd></div>
    </dl>
    ${item.orbit_decision ? `<div class="it-pending"><b>قرار منتظر</b> ${esc(item.orbit_decision)}</div>` : ''}
    <div class="it-desc card"><h3>الوصف</h3><p>${item.description ? esc(item.description) : '<span class="it-muted">لا وصف بعد.</span>'}</p></div>
    ${kind === 'product' && children.length ? `<h3 class="it-h3">الأعمال تحت المنتج</h3>${worksHtml(store, children.slice(0, 6), false)}
      ${children.length > 6 ? `<a class="it-more" href="#item?id=${attr(item.id)}&tab=works">كل الأعمال (${children.length}) ←</a>` : ''}` : ''}`;
}

function worksHtml(store, children, canWrite) {
  const ents = new Map((store.state.entities || []).map(e => [String(e.id), e]));
  const { open, closed } = splitClosed(children, isDoneWork);   /* C1: المكتملة مطوية بتاريخ إغلاقها */
  const rows = open.map(c => {
    const p = store.planOf(c);
    const pct = p ? Math.round(Number(p.overall_pct) || 0) : null;
    const e = ents.get(String(c.entity_id));
    return `<a class="it-work" href="#item?id=${attr(c.id)}" data-kind="${c._kind}">
      <span class="it-work-kind">${KIND[c._kind].icon} ${KIND[c._kind].ar}</span>
      <span class="it-work-name">${esc(nm(c.name))}</span>
      <span class="it-work-client">${e ? '🤝 ' + esc(nm(e.name_ar)) : '<span class="it-muted">بلا عميل</span>'}</span>
      <span class="it-work-pct tnum">${pct === null ? `<span class="it-muted">${c.planner_project_id ? '—' : 'بلا ربط بالمخطِّط'}</span>` : `<span class="bt-pbar"><i style="width:${pct}%"></i></span> ${pct}%`}</span>
    </a>`;
  }).join('');
  return `${canWrite ? '<div class="it-toolbar"><button class="btn primary sm" type="button" data-a="add-work">＋ مبادرة أو مشروع تحت هذا المنتج</button></div>' : ''}
    ${rows ? `<div class="it-works">${rows}</div>` : closed.length ? '' : '<div class="it-empty">لا أعمال تحت هذا المنتج بعد.</div>'}
    ${closedSectionHtml(store, closed)}`;
}

function ringHtml(pct) {
  const r = 34, c = 2 * Math.PI * r, v = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  return `<figure class="it-ring" aria-label="${pct === null ? 'لا إنجاز محسوب' : `الإنجاز ${v}%`}">
    <svg viewBox="0 0 84 84" width="96" height="96" aria-hidden="true">
      <circle cx="42" cy="42" r="${r}" class="it-ring-track"/>
      ${v > 0 ? `<circle cx="42" cy="42" r="${r}" class="it-ring-val" stroke-dasharray="${(v / 100) * c} ${c}" transform="rotate(-90 42 42)"/>` : ''}
    </svg>
    <figcaption><b class="tnum">${pct === null ? '—' : v + '%'}</b><span>الإنجاز</span></figcaption></figure>`;
}

/* ═══ v6.34: صفحة المفهوم #concept?id=…&tab=overview|products|works ═══ */
const CTABS = [
  { key: 'overview', label: 'نظرة عامة' },
  { key: 'products', label: 'المنتجات' },
  { key: 'works',    label: 'المبادرات والمشاريع' }
];

export function renderConcept(root, store, router, params = {}) {
  const ctx = conceptContext(store.state, params.id) || conceptContext(scopedState(store), params.id);
  root.innerHTML = '';
  if (!ctx) {
    root.innerHTML = `<div class="empty-state"><div class="icon">⚠️</div><div class="title">المفهوم غير موجود</div>
      <div class="desc">قد يكون حُذف أو يتبع مجلساً آخر.</div>
      <div style="margin-top:14px"><a href="#structure?tab=concept" class="btn">← المفاهيم</a></div></div>`;
    return;
  }
  const { concept, products, works, orphans } = ctx;
  /* C2: الأعداد من قوائمها (resolveList)، فكل رقم يفتح ما وراءه بالعدد نفسه (المغلق خارج العدّ كما في C1) */
  const L = (list) => resolveList(store.full || store.state, `concept:${concept.id}:${list}`)?.count ?? 0;
  const counts = { products: L('products'), projects: L('projects'), initiatives: L('initiatives'), works: L('works') };
  const drill = (list, n, inner, cls = 'it-chip is-drill') => `<button type="button" class="${cls}" ${drillAttrs('concept', concept.id, list, n)}>${inner}</button>`;
  const mayWrite = store.canWrite && !store.isProposer;
  const canWrite = mayWrite && !isLeadView();   /* P1b: «القيادة» قراءة */
  const tab = CTABS.some(t => t.key === params.tab) ? params.tab : 'overview';
  const pcts = works.map(w => store.planOf(w)?.overall_pct).filter(v => Number.isFinite(Number(v)));
  const pct = pcts.length ? Math.round(pcts.reduce((a, b) => a + Number(b), 0) / pcts.length) : null;

  {
    const map = `<li class="it-path-map"><a href="${attr(mapHref('concept:' + concept.id))}" title="أين يقع وما يتفرع منه"><span aria-hidden="true">🗺</span> في الخريطة</a></li>`;
    root.appendChild(crumbsEl(store, { kind: 'concept', id: concept.id }, { variant: 'bar', extraClass: 'it-path', tail: map }));   /* S3 */
  }

  const hero = document.createElement('header');
  hero.className = 'it-hero';
  hero.dataset.kind = 'concept';
  hero.innerHTML = `
    <div class="it-hero-main">
      <span class="it-kind"><span aria-hidden="true">💡</span> مفهوم</span>
      <h1 class="it-title">${esc(nm(concept.name))}</h1>
      <p class="it-sub">${esc(nm(ctx.portfolio?.name_ar || 'غير مصنف'))}${ctx.council ? ' · ' + esc(nm(ctx.council.name_ar)) : ''}</p>
      <div class="it-chips">
        ${concept.imported_from ? `<a class="it-chip" data-imported href="#admin?tab=archive&sub=library" title="الأصل في مكتبة الأرشيف">📚 مستورد من الأرشيف</a>` : ''}
        ${drill('products', counts.products, `<span aria-hidden="true">📦</span> <b class="tnum">${counts.products}</b> منتج`)}
        ${drill('projects', counts.projects, `<span aria-hidden="true">🏗</span> <b class="tnum">${counts.projects}</b> مشروع`)}
        ${drill('initiatives', counts.initiatives, `<span aria-hidden="true">🚀</span> <b class="tnum">${counts.initiatives}</b> مبادرة`)}
        ${orphans.length ? `<span class="it-chip is-warn">${orphans.length} بلا منتج</span>` : ''}
      </div>
      <div class="it-actions">
        ${canWrite ? '<button class="btn primary" type="button" data-a="add-product">＋ منتج</button>' : ''}${editInOpsHtml(mayWrite)}
        ${canWrite && (products.length || store.flatAvailable) ? '<button class="btn" type="button" data-a="add-work" data-add-here>＋ مشروع / مبادرة</button>' : ''}
        ${canWrite ? '<button class="btn" type="button" data-a="edit">✎ تعديل</button>' : ''}
        <a class="btn ghost" href="#workbench?concept=${attr(concept.id)}">🛠 التشكيلات</a>
        ${canWrite ? conceptGearHtml(concept, store, { open: false }) : ''}
      </div>
    </div>
    ${ringHtml(pct)}`;
  root.appendChild(hero);

  const tl = document.createElement('div');
  tl.className = 'it-tabs';
  tl.setAttribute('role', 'tablist');
  const badge = { products: counts.products, works: works.length };   /* شارة التبويب: كل ما في التبويب (والمغلق في قسمه) */
  tl.innerHTML = CTABS.map(t => `<a role="tab" aria-selected="${t.key === tab}" class="it-tab${t.key === tab ? ' on' : ''}"
      href="#concept?id=${attr(concept.id)}&tab=${t.key}">${t.label}${badge[t.key] !== undefined ? ` <small>${badge[t.key]}</small>` : ''}</a>`).join('');
  root.appendChild(tl);

  const panel = document.createElement('section');
  panel.className = 'it-panel';
  panel.setAttribute('role', 'tabpanel');
  root.appendChild(panel);

  if (tab === 'products') panel.innerHTML = productsHtml(store, products, canWrite);
  else if (tab === 'works') panel.innerHTML = `${works.length ? worksHtml(store, works, false).replace('<div class="it-toolbar">', '<div class="it-toolbar" hidden>') : '<div class="it-empty">لا مبادرات ولا مشاريع بعد.</div>'}`;
  else {
    const next = !products.length
      ? `<div class="it-next"><b>الخطوة التالية</b><span>أضف أول منتج: نسخة من المفهوم لفئة محددة، مثل «الأيتام» أو «الموهوبون».</span>${canWrite ? '<span class="it-next-acts"><button class="btn sm primary" type="button" data-a="add-product">＋ منتج</button></span>' : ''}</div>`
      : orphans.length
        ? `<div class="it-next"><b>يحتاج ضبطاً</b><span>${orphans.length} من الأعمال بلا منتج. افتحها واختر منتجها من «تعديل»، أو من «🧭 إعداد الهيكل ← الهيكلة والعملاء».</span></div>`
        : '';
    panel.innerHTML = `${next}
      <dl class="it-kpis">
        <div><dt>الإنجاز</dt><dd class="tnum">${pct === null ? '—' : pct + '%'}<small>${pcts.length ? `متوسط ${pcts.length} عمل بخطة` : 'لا خطط مربوطة بعد'}</small></dd></div>
        <div><dt>المنتجات</dt><dd class="tnum">${drill('products', counts.products, String(counts.products), 'it-kpi-n is-drill')}<small>نسخ المفهوم لفئاته</small></dd></div>
        <div><dt>الأعمال</dt><dd class="tnum">${drill('works', counts.works, String(counts.works), 'it-kpi-n is-drill')}<small>${drill('projects', counts.projects, `${counts.projects} مشروع`, 'it-sub-n is-drill')} · ${drill('initiatives', counts.initiatives, `${counts.initiatives} مبادرة`, 'it-sub-n is-drill')}</small></dd></div>
      </dl>
      <div class="it-desc card"><h3>الوصف</h3><p>${concept.description ? esc(concept.description) : '<span class="it-muted">لا وصف بعد.</span>'}</p></div>
      ${products.length ? `<h3 class="it-h3">المنتجات</h3>${productsHtml(store, products, false)}` : ''}
      ${orphans.length ? `<h3 class="it-h3">أعمال بلا منتج</h3>${worksHtml(store, orphans, false)}` : ''}`;
  }

  const act = (a, _d, g) => {
    if (a === 'manage') runConceptAction(a, store, router, concept, () => router.refresh(), g);
    else if (a === 'add-product') openQuickCreate(store, router, { level: 'product', parentId: concept.id });
    else if (a === 'add-work') openQuickCreate(store, router, { level: 'initiative', conceptId: concept.id });
    else if (a === 'edit') openEditConceptModal(store, router, concept);
    else if (['move', 'reshape', 'archive', 'delete'].includes(a)) {
      runConceptAction(a, store, router, concept, (gone) => gone === 'gone' ? router.navigate('structure', { tab: 'concept' }) : router.refresh());
    }
  };
  /* على عناصر الصفحة لا على الحاوية المشتركة: مستمع الحاوية يبقى بعد مغادرة الصفحة */
  for (const el of [hero, panel]) el.addEventListener('click', (e) => { if (e.target.closest('.gear')) return; const a = e.target.closest('[data-a]')?.dataset.a; if (a) act(a); });
  wireGears(hero, act);
}

function productsHtml(store, products, canWrite) {
  if (!products.length) return '<div class="it-empty">لا منتجات بعد.</div>';
  return `${canWrite ? '<div class="it-toolbar"><button class="btn primary sm" type="button" data-a="add-product">＋ منتج</button></div>' : ''}
  <div class="sx-cards">${products.map(p => {
    const ps = p._works.map(w => store.planOf(w)?.overall_pct).filter(v => Number.isFinite(Number(v)));
    const v = ps.length ? Math.round(ps.reduce((a, b) => a + Number(b), 0) / ps.length) : null;
    /* C2: البطاقة لم تعد رابطاً واحداً: الاسم يفتح المنتج، والعددان يفتحان قائمتيهما (لا عنصر تفاعلي داخل رابط) */
    const n = (list) => resolveList(store.full || store.state, `product:${p.id}:${list}`)?.count ?? 0;
    const np = n('projects'), ni = n('initiatives');
    return `<div class="sx-card" data-product-card="${attr(p.id)}">
      <a class="sx-card-h" href="#item?id=${attr(p.id)}">📦 ${esc(p._label)}</a>
      <span class="sx-card-m"><button type="button" class="sx-n is-drill" ${drillAttrs('product', p.id, 'projects', np)}><b class="tnum">${np}</b> مشروع</button><button type="button" class="sx-n is-drill" ${drillAttrs('product', p.id, 'initiatives', ni)}><b class="tnum">${ni}</b> مبادرة</button></span>
      <span class="sx-card-p">${v === null ? '<span class="it-muted">لا خطط بعد</span>' : `<span class="bt-pbar"><i style="width:${v}%"></i></span> <span class="tnum">${v}%</span>`}</span>
    </div>`;
  }).join('')}</div>`;
}

/* v6.37: شريط الهيكل: كل حلقة باسم مستواها وأيقونته، فيُقرأ المسار هيكلاً لا روابط متتابعة */
/**
 * v6.61: شريط المسار الموحّد لصفحة العمل (#item و#project القديمة):
 * الحلقات من itemBreadcrumb، وشارات الخط والبراند في الوضع المسطّح،
 * وزرّا «‹ السابق | التالي ›» بين الأعمال المتعثرة في المحفظة نفسها (يختفيان إن لم يوجد غيره).
 */
export function itemNavBar(store, id, { mapKey = '', hrefOf = (x) => `#item?id=${encodeURIComponent(x)}`, from = '', router = null } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'it-navbar';
  const bc = itemBreadcrumb(store, id);
  if (!bc) return wrap;
  /* S3 (R1): المسار الموحّد منظومة قيمة › الكيان › المحفظة › المفهوم › المنتج › العمل */
  const map = mapKey ? `<li class="it-path-map"><a href="${attr(mapHref(mapKey))}" title="أين يقع وما يتفرع منه"><span aria-hidden="true">🗺</span> في الخريطة</a></li>` : '';
  const cr = crumbsEl(store, { kind: 'item', id }, { variant: 'bar', extraClass: 'it-path', tail: map });
  wrap.appendChild(cr);
  requestAnimationFrame(() => cr.querySelector?.('.is-here')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));
  /* C2: جاء من قائمة عدّاد (from=…&dr=c:…): رقاقة العودة باسم الأصل والقائمة، والسابق/التالي فيها */
  let step = null, fromInfo = null;
  try {
    fromInfo = parseFrom(from);
    if (fromInfo?.key) step = stepInList(resolveList(store.full || store.state || {}, fromInfo.key, { today: riyadhToday(), filter: contextFilter(store, fromInfo.ctx) || null }), id);   /* بسياق القائمة لا بسياق هذه الصفحة (بلا سياق) */
  } catch { step = null; }
  const back = step ? `<a class="it-chip it-from" data-from-back href="${attr(fromInfo.origin)}" aria-label="${attr('عُد إلى ' + step.label)}"><span aria-hidden="true">›</span> ${esc(step.label)}</a>` : '';
  const chips = back + bc.chips.map(c => `<span class="it-chip">${c.kind === 'brand' ? '🏷' : '〰'} ${esc(c.label)}</span>`).join('');
  let sib = null;
  if (!step) { try { sib = troubledSiblings(store, id); } catch { sib = null; } }
  const hrefFor = (s) => (step ? itemHrefFrom(s.id, from) : hrefOf(s.id));
  const btn = (s, txt) => s
    ? `<a class="btn ghost sm" href="${attr(hrefFor(s))}" title="${attr(nm(s.name || s.raw?.name || ''))}"${step ? ' data-step' : ''}>${txt}</a>`
    : `<span class="btn ghost sm" aria-disabled="true" style="opacity:.45;pointer-events:none">${txt}</span>`;
  const nav = step ? `<span class="it-sibnav" role="group" aria-label="${attr('التنقل في ' + step.label)}" data-step-nav>
      ${btn(step.prev, '‹ السابق')}<span class="muted" aria-hidden="true">|</span>${btn(step.next, 'التالي ›')}
      <small class="muted" data-step-pos>${esc(step.label.split(' › ').pop().replace(/ \(\d+\)$/, ''))} ${step.index + 1} من ${step.total}</small></span>`
    : sib ? `<span class="it-sibnav" role="group" aria-label="التنقل بين الأعمال المتعثرة في المحفظة">
      ${btn(sib.prev, '‹ السابق')}<span class="muted" aria-hidden="true">|</span>${btn(sib.next, 'التالي ›')}
      ${sib.index >= 0 ? `<small class="muted">المتعثر ${sib.index + 1} من ${sib.total}</small>` : ''}</span>` : '';
  if (chips || nav) {
    const row = document.createElement('div');
    row.className = 'it-navrow';
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin:6px 0';
    row.innerHTML = `<span class="it-chips">${chips}</span>${nav}`;
    wrap.appendChild(row);
    if (step) {
      /* العودة: إن كان المدخل السابق هو الأصل (جئنا من الدرج) فالرجوع نفسه، وإلا انتقال إلى الأصل بدرجه */
      row.querySelector('[data-from-back]')?.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
        if (history.state?.ddFrom === from) { e.preventDefault(); history.back(); }
      });
      /* السابق/التالي يستبدل المدخل: الرجوع من أي خطوة يعيد إلى الدرج مباشرة */
      row.querySelectorAll('[data-step]').forEach(a => a.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
        e.preventDefault();
        try { history.replaceState(history.state, '', location.pathname + location.search + a.getAttribute('href')); } catch { location.hash = a.getAttribute('href'); return; }
        router?.handle ? router.handle() : window.dispatchEvent(new HashChangeEvent('hashchange'));
      }));
    }
  }
  return wrap;
}

/* ═══ v6.82 (N3): تبويب «السجل» — wb_audit لهذا العنصر (المالك فقط؛ القاعدة تفرض ذلك أيضاً) ═══ */
function renderHistoryTab(panel, store, table, id) {
  const isOwner = !store.auth || !!store.auth.isOwner;
  const list = store.adapter?.listServerAudit;
  panel.innerHTML = '<div class="it-hist"></div>';
  const host = panel.firstElementChild;
  if (!isOwner) { host.innerHTML = '<p class="aud-note">سجل التغييرات الموثوق متاح للمالك فقط.</p>'; return; }
  if (typeof list !== 'function') { host.innerHTML = '<p class="aud-note">السجل الموثوق متاح مع الخادم فقط.</p>'; return; }
  host.innerHTML = `<p class="aud-note">آخر التغييرات على هذا العنصر من السجل الموثوق (يكتبه مشغّل القاعدة، لا الواجهة). الرموز والأسرار محجوبة.</p>
    <div class="aud-list" aria-live="polite"><div class="aud-empty">جارٍ التحميل…</div></div>
    <div class="it-hist-more" hidden><button type="button" class="btn" data-hist-more>المزيد</button></div>`;
  const box = host.querySelector('.aud-list');
  const more = host.querySelector('.it-hist-more');
  const btn = more.querySelector('button');
  const forRow = store.adapter?.listAuditForRow;
  const src = {
    forRow: typeof forRow === 'function' ? (q) => forRow.call(store.adapter, q) : null,
    list: (q) => list.call(store.adapter, q),
  };
  const st = { page: {}, shown: 0 };
  async function load() {
    btn.disabled = true;
    host.querySelector('.it-hist-err')?.remove();
    let res;
    try { res = await loadRowHistory(src, st.page, { table, rowId: id, want: ROW_HISTORY_PAGE }); }
    catch (e) {
      if (!panel.isConnected) return;
      if (!st.shown) box.innerHTML = '';
      /* الحالة لم تتقدّم: «المزيد» (أو «إعادة المحاولة» للصفحة الأولى) يعيد الطلب نفسه */
      box.insertAdjacentHTML('afterend', `<div class="aud-empty it-hist-err" role="alert">تعذّر تحميل السجل: ${esc(friendlyError(e?.message || e))}</div>`);
      btn.textContent = st.shown ? 'المزيد' : 'إعادة المحاولة';
      more.hidden = false;
      btn.disabled = false;
      return;
    }
    if (!panel.isConnected) return;
    if (!st.shown) box.innerHTML = '';
    st.page = res.state;
    st.shown += res.rows.length;
    box.insertAdjacentHTML('beforeend', res.rows.map(r => auditRowHtml(r, { showTable: false })).join(''));
    if (!st.shown) box.innerHTML = '<div class="aud-empty">لا تغييرات مسجّلة على هذا العنصر بعد.</div>';
    btn.textContent = 'المزيد';
    more.hidden = res.done;
    btn.disabled = false;
  }
  btn.addEventListener('click', load);
  load();
}
