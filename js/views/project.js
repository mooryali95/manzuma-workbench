/**
 * views/project.js
 * Project Detail view:
 *  - Breadcrumb (portfolios → portfolio → concept → project)
 *  - Header with toggle between Initiative ↔ Project
 *  - KPIs (phases counts)
 *  - Gantt chart
 *  - Phase CRUD (add/edit/delete)
 *  - Description + owner
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { kindOptions, isKind } from '../phase-kind.js';
import { renderGantt } from '../components/gantt.js';
import { openForm, confirm as confirmDialog } from '../components/modal.js';
import { toastSuccess, toastError } from '../components/toast.js';
import { offerUndoDelete, offerUndo } from '../components/undo.js';
import { PHASE_STATUSES, statusLabelAr, uid, projectProgress, projectStatus } from '../models.js';
import { escapeText, escapeAttr, addMonths } from '../utils.js';
import { riyadhToday, gregorian, addDays } from '../dates.js';
import { renderPlanView, openInPlanner } from '../components/planner-view.js';
import { itemNavBar } from './item.js'; /* v6.61: المسار الموحّد */
import { historyOf } from '../decisions-model.js';
import { decideFormHtml, bindDecideForm, historyHtml, bindDoneToggles } from '../components/decisions-ui.js';
import { isLeadView } from '../components/hub-tabs.js';   /* P1b */
import { renderPlanStatus, planSyncingBanner } from '../components/plan-status.js';
import {
  loadClickUpBridge, clickupLinkField, parseLinkChange,
  linkAuditEntry, clickupPanelHtml
} from '../components/clickup-link.js';

export function renderProjectDetail(root, store, router, params) {
  root.innerHTML = '';
  const projId = params.id;
  const project = findProject(store, projId);

  if (!project) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = `<div class="icon">⚠️</div><div class="title">المشروع غير موجود</div><div class="desc">قد يكون قد حُذف</div><div style="margin-top:14px"><a href="#board" class="btn">العودة للمحافظ</a></div>`;
    root.appendChild(empty);
    return;
  }

  /* ─── Locate parent concept + portfolio ─── */
  const concept = (store.state.concepts || []).find(c => String(c.id) === String(project.parent_id))
    || { id: null, name:'—', portfolio_id: null };
  const portfolio = (store.state.portfolios || []).find(p => p.id === concept.portfolio_id) || {
    id:'uncat', name_ar:'غير مصنف'
  };

  const isProject = project.entity_type === 'مشروع';
  const isInitiative = project.entity_type === 'مبادرة';

  /* v6.33: مضمَّنة داخل صفحة العنصر الموحّدة (تبويب «الخطة والجدول الزمني»)
     فلا مسار ولا ترويسة ولا قرارات هنا: الصفحة الأم تعرضها */
  const embedded = !!params.embedded;
  const isProduct = project.entity_type === 'منتج';
  const prog = isProject || isProduct ? projectProgress(store, project.id) : 0;
  const stat = isProject || isProduct ? projectStatus(store, project.id) : 'not_started';

  /* ─── Breadcrumb ─── v6.61: المسار الموحّد من item-model (لا تنفيذ مكرر هنا) */
  if (!embedded) {
  root.appendChild(itemNavBar(store, project.id, { mapKey: 'item:' + project.id, hrefOf: (id) => `#project?id=${encodeURIComponent(id)}` }));

  /* ─── Header ─── */
  const header = document.createElement('header');
  header.className = 'app-header';
  const kindLabel = isProject ? '🏗 مشروع' : isProduct ? '📦 منتج' : '🚀 مبادرة';

  header.innerHTML = `
    <div class="lhs">
      <h1 class="h1" style="display:flex;align-items:center;gap:10px;">
        ${escapeText(nm(project.name))}
        <span class="kind-badge" data-kind="${isProject ? 'project' : 'initiative'}">${kindLabel}</span>
      </h1>
      <p class="sub">${escapeText(nm(concept.name || '—'))} · ${escapeText(nm(portfolio.name_ar))}</p>
    </div>
    <div class="rhs">
      ${project.planner_project_id ? '<button class="btn primary" data-act="open-plan" title="يفتح خطته المربوطة في المخطِّط">فتح في المخطِّط ↗</button>' : ''}
      <button class="btn" data-act="toggle-kind">${isProject ? '↩ إرجاع كمبادرة' : '🚀 تحويل إلى مشروع'}</button>
      <button class="btn" data-act="edit">✎ تعديل</button>
      <button class="btn danger" data-act="delete">حذف</button>
    </div>
  `;
  root.appendChild(header);

  header.querySelector('[data-act="open-plan"]')?.addEventListener('click', () => openInPlanner(project.planner_project_id)); /* v6.61 */
  header.querySelector('[data-act="toggle-kind"]').addEventListener('click', () => toggleKind(store, router, project));
  header.querySelector('[data-act="edit"]').addEventListener('click', () => editProject(store, router, project, root));
  header.querySelector('[data-act="delete"]').addEventListener('click', () => deleteProject(store, router, project));
  }

  /* ─── ClickUp live panel (phase 2 — read-only) ─── */
  if (!embedded && project.linked_bot_entity_id) {
    const cuRoot = document.createElement('div');
    cuRoot.innerHTML = '<div class="cu-panel"><div class="cu-panel-note">جارٍ تحميل بيانات كليك أب…</div></div>';
    root.appendChild(cuRoot);
    loadClickUpBridge(store)
      .then(() => { cuRoot.innerHTML = clickupPanelHtml(store, project); })
      .catch(() => { cuRoot.innerHTML = '<div class="cu-panel"><div class="cu-panel-note">تعذّر تحميل بيانات كليك أب.</div></div>'; });
  }

  /* v6.7: القرارات والتكليفات (المدار يرفع السؤال، والمجلس يقرر ويكلّف) */
  if (!embedded && (project.orbit_decision || historyOf(store.decisions, project.id).length)) {
    const dec = document.createElement('section');
    dec.className = 'card dc-section';
    root.appendChild(dec);
    renderDecisionsSection(dec, store, router, project, isProject ? 'projects' : 'initiatives');
  }

  /* ─── v6.13: الخطة المربوطة هي مصدر الحالة والمراحل ─── */
  const planPhases = store.planPhasesOf(project);
  if (planPhases) {
    renderPlanStatus(root, store, project, planPhases);
    return;
  }
  if (project.planner_project_id && store.adapter.getPlans && !store.planData) {
    root.appendChild(planSyncingBanner());
  }

  if (isInitiative) {
    /* v6.33: المبادرة (عميل محتمل) يمكن ربطها بخطة أيضاً؛ وإلا فلا جدول زمني يدوي */
    const note = document.createElement('p');
    note.className = 'it-note';
    note.textContent = 'مبادرة: عميلها محتمل. اربطها بخطة من المخطِّط إن بدأ تخطيطها، وتصبح مشروعاً حين يتأكد التعاقد.';
    root.appendChild(note);
    if (store.adapter.getPlan) {
      const planSec = document.createElement('section');
      planSec.className = 'plan-section card';
      root.appendChild(planSec);
      renderPlanView(planSec, store, project);
    }
    return;
  }

  /* ─── KPIs for Project ─── */
  const phases = store.phasesOfProject(project.id);
  const stats = {
    total: phases.length,
    completed: phases.filter(p => p.status === 'completed').length,
    inProgress: phases.filter(p => p.status === 'in_progress').length,
    blocked: phases.filter(p => p.status === 'blocked').length,
    notStarted: phases.filter(p => p.status === 'not_started').length
  };

  const kpiStrip = document.createElement('section');
  kpiStrip.className = 'kpi-strip';
  kpiStrip.innerHTML = `
    ${kpiCard('الإنجاز الكلي', prog + '%', statusLabelAr(stat))}
    ${kpiCard('إجمالي المراحل', stats.total)}
    ${kpiCard('المكتملة', stats.completed, '', 'var(--good)')}
    ${kpiCard('الجارية', stats.inProgress, '', 'var(--warn)')}
    ${kpiCard('لم تبدأ', stats.notStarted, '', 'var(--idle)')}
    ${stats.blocked ? kpiCard('متعثرة', stats.blocked, '', 'var(--danger)') : ''}
  `;
  root.appendChild(kpiStrip);

  /* v6.2: الخطة التفصيلية من مُخطِّط بصيرة (WBS + Gantt).
     v6.33: قبل الجدول اليدوي: ربط الخطة هو الطريق الأساسي، والمراحل اليدوية بديل */
  if (store.adapter.getPlan) {
    const planSec = document.createElement('section');
    planSec.className = 'plan-section card';
    root.appendChild(planSec);
    renderPlanView(planSec, store, project);
  }

  /* ─── Gantt ─── */
  const ganttContainer = document.createElement('div');
  root.appendChild(ganttContainer);
  const lead = isLeadView();   /* P1b: المراحل للقراءة في «القيادة» */
  renderGantt(ganttContainer, phases, lead ? {} : {
    onAddPhase: () => addPhaseModal(store, router, project, root),
    onPhaseClick: (phase) => editPhaseModal(store, router, project, phase, root)
  });

  /* ─── Phase list ─── */
  if (phases.length) {
    const listCard = document.createElement('section');
    listCard.className = 'card';
    listCard.style.cssText = 'margin-top:18px';
    listCard.innerHTML = `
      <h3 class="h3" style="font-size:14px;margin:0 0 12px">قائمة المراحل</h3>
      <div id="phase-rows"></div>
    `;
    const rowsRoot = listCard.querySelector('#phase-rows');
    const phaseById = new Map(phases.map(x => [String(x.id), x]));
    phases.forEach(p => {
      const dep = p.depends_on_phase_id ? phaseById.get(String(p.depends_on_phase_id)) : null;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--line);font-size:13px;';
      row.innerHTML = `
        <div style="flex:1;min-width:0;">
          <div style="font-weight:500;color:var(--ink-1);">${escapeText(nm(p.name_ar))}</div>
          <div style="font-size:11px;color:var(--ink-3);margin-top:2px;">${escapeText(p.start_date || '?')} ← ${escapeText(p.end_date || '?')}${dep ? ` · <span class="dep-meta">⛓ بعد: ${escapeText(nm(dep.name_ar))}</span>` : ''}</div>
        </div>
        <span class="status-pill" data-s="${p.status}">${statusLabelAr(p.status)}</span>
        <span class="tnum" style="font-size:11px;color:var(--ink-2);min-width:35px;text-align:left;">${p.progress || 0}%</span>
        ${lead ? '' : `<button class="btn-icon sm" data-edit="${escapeAttr(p.id)}" aria-label="تعديل المرحلة: ${escapeAttr(p.name_ar || '')}">✎</button>
        <button class="btn-icon sm" data-del="${escapeAttr(p.id)}" aria-label="حذف المرحلة: ${escapeAttr(p.name_ar || '')}" style="color:var(--danger)">×</button>`}
      `;
      row.querySelector('[data-edit]')?.addEventListener('click', () => editPhaseModal(store, router, project, p, root));
      row.querySelector('[data-del]')?.addEventListener('click', () => deletePhase(store, router, project, p, root));
      rowsRoot.appendChild(row);
    });
    rowsRoot.firstChild.style.borderTop = 'none';
    root.appendChild(listCard);
  }
}

function findProject(store, id) {
  /* Look in both projects and initiatives */
  return (store.state.projects || []).find(p => String(p.id) === String(id))
      || (store.state.initiatives || []).find(p => String(p.id) === String(id))
      || (store.state.products || []).find(p => String(p.id) === String(id));   /* v6.33 */
}

/* ─── Phase dependency helpers (v4.3) ─── */
/* Phases that would create a cycle if chosen as predecessor of `phase`:
   phase itself + everything that (transitively) depends on it. */
function dependencyOptions(phases, phase) {
  const blocked = new Set(phase ? [String(phase.id)] : []);
  if (phase) {
    let grew = true;
    while (grew) {
      grew = false;
      for (const p of phases) {
        if (blocked.has(String(p.id))) continue;
        if (p.depends_on_phase_id && blocked.has(String(p.depends_on_phase_id))) {
          blocked.add(String(p.id));
          grew = true;
        }
      }
    }
  }
  const options = [{ value:'', label:'— بدون تبعية —' }];
  phases.filter(p => !blocked.has(String(p.id)))
        .forEach(p => options.push({ value:String(p.id), label:p.name_ar }));
  return options;
}

/* Non-blocking warning when the phase starts before its predecessor ends */
function warnDependencyDates(phases, depId, startDate) {
  if (!depId || !startDate) return;
  const dep = phases.find(p => String(p.id) === String(depId));
  if (dep?.end_date && startDate < dep.end_date) {
    toastError(`تنبيه: البداية (${startDate}) قبل نهاية المرحلة السابقة «${dep.name_ar}» (${dep.end_date})`);
  }
}

/* ─── Add phase modal ─── */
function addPhaseModal(store, router, project, root) {
  const phases = store.phasesOfProject(project.id);
  const today = riyadhToday();   /* v6.58 (D-03): يوم الرياض من dates.js */
  const lastEnd = phases.length ? phases[phases.length-1].end_date : null;
  const defaultStart = lastEnd || today;
  const defaultEnd = addMonths(defaultStart, 1);

  openForm({
    title: `إضافة مرحلة جديدة لـ «${project.name}»`,
    fields: [
      { name:'name_ar', label:'اسم المرحلة', required:true, placeholder:'مثل: التخطيط' },
      { name:'kind', label:'النوع', type:'select', value:'', options: kindOptions(), help:'تصميم، بناء، تشغيل، مستمر، CMO، EMO. «تلقائي» يستنتجه من الاسم.' },
      { name:'start_date', label:'تاريخ البداية', type:'date', value: defaultStart, required:true },
      { name:'end_date',   label:'تاريخ النهاية', type:'date', value: defaultEnd, required:true },
      { name:'status', label:'الحالة', type:'select', value:'not_started',
        options: Object.entries(PHASE_STATUSES).map(([k,v]) => ({ value:k, label:v.label_ar }))
      },
      { name:'progress', label:'نسبة الإنجاز (%)', type:'number', value:0, min:0, max:100 },
      { name:'depends_on_phase_id', label:'تعتمد على (مرحلة سابقة)', type:'select',
        value:'', options: dependencyOptions(phases, null),
        help:'لا تبدأ هذه المرحلة منطقياً قبل اكتمال المرحلة المختارة — يظهر الربط كسهم في المخطط الزمني.' },
      { name:'description_ar', label:'وصف (اختياري)', type:'textarea' }
    ],
    confirm: async (data) => {
      if (!data.name_ar) return false;
      if (data.end_date < data.start_date) {
        toastError('تاريخ النهاية يجب أن يكون بعد البداية');
        return false;
      }
      try {
        await store.actCreate('project_phases', {
          id: uid('ph'),
          item_id: project.id,
          name_ar: data.name_ar,
          ...(isKind(data.kind) ? { kind: data.kind } : {}),   /* يُرسل فقط إن حُدِّد (يعمل قبل تطبيق v6_93) */
          description_ar: data.description_ar || null,
          start_date: data.start_date,
          end_date: data.end_date,
          status: data.status || 'not_started',
          progress: Number(data.progress) || 0,
          depends_on_phase_id: data.depends_on_phase_id || null,
          sort_order: phases.length
        });
        warnDependencyDates(phases, data.depends_on_phase_id, data.start_date);
        await store.logAudit({
          action:'phase_create', entity_type:'phase',
          summary_ar:`إضافة مرحلة «${data.name_ar}» للمشروع «${project.name}»`
        });
        toastSuccess('تمت إضافة المرحلة');
        renderProjectDetail(root, store, router, { id: project.id });
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

function editPhaseModal(store, router, project, phase, root) {
  const phases = store.phasesOfProject(project.id);
  openForm({
    title: `تعديل مرحلة «${phase.name_ar}»`,
    fields: [
      { name:'name_ar', label:'الاسم', required:true, value: phase.name_ar },
      { name:'kind', label:'النوع', type:'select', value: phase.kind || '', options: kindOptions() },
      /* S2: المعلم تاريخ واحد (قيد wb_project_phases_milestone_chk: البداية = النهاية) */
      { name:'start_date', label: phase.is_milestone ? 'التاريخ' : 'البداية', type:'date', value: phase.start_date || '', required:true },
      ...(phase.is_milestone ? [] : [{ name:'end_date', label:'النهاية', type:'date', value: phase.end_date || '', required:true }]),
      { name:'status', label:'الحالة', type:'select', value: phase.status,
        options: Object.entries(PHASE_STATUSES).map(([k,v]) => ({ value:k, label:v.label_ar }))
      },
      { name:'progress', label:'نسبة الإنجاز (%)', type:'number', value: phase.progress || 0, min:0, max:100 },
      { name:'depends_on_phase_id', label:'تعتمد على (مرحلة سابقة)', type:'select',
        value: phase.depends_on_phase_id ? String(phase.depends_on_phase_id) : '',
        options: dependencyOptions(phases, phase),
        help:'المراحل التي تعتمد على هذه المرحلة مستبعدة من القائمة لمنع الحلقات.' },
      { name:'description_ar', label:'وصف', type:'textarea', value: phase.description_ar || '' }
    ],
    confirm: async (data) => {
      if (!data.name_ar) return false;
      if (phase.is_milestone) data.end_date = data.start_date;   /* S2: المعلم تاريخ واحد */
      if (data.end_date < data.start_date) { toastError('تاريخ النهاية يجب أن يكون بعد البداية'); return false; }
      try {
        await store.actUpdate('project_phases', phase.id, {
          name_ar: data.name_ar,
          ...((isKind(data.kind) ? data.kind : null) !== (phase.kind || null) ? { kind: isKind(data.kind) ? data.kind : null } : {}),
          description_ar: data.description_ar || null,
          start_date: data.start_date,
          end_date: data.end_date,
          status: data.status,
          progress: Number(data.progress) || 0,
          depends_on_phase_id: data.depends_on_phase_id || null
        });
        warnDependencyDates(phases, data.depends_on_phase_id, data.start_date);
        await store.logAudit({ action:'phase_update', entity_type:'phase', summary_ar:`تعديل «${data.name_ar}»` });
        toastSuccess('تم التحديث');
        renderProjectDetail(root, store, router, { id: project.id });
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

function deletePhase(store, router, project, phase, root) {
  confirmDialog({
    title: 'حذف المرحلة',
    message: `حذف المرحلة «${phase.name_ar}» يزيلها من الجدول الزمني ومن تقدّم «${project.name}». المراحل لا تنتقل إلى 🗑 المحذوفات، فلا تُستعاد بعد الحذف.`,
    danger: true,
    confirmLabel: 'حذف المرحلة',
    onConfirm: async () => {
      try {
        await store.actRemove('project_phases', phase.id);
        await store.logAudit({ action:'phase_remove', entity_type:'phase', summary_ar:`حذف «${phase.name_ar}»` });
        toastSuccess('تم الحذف');
        renderProjectDetail(root, store, router, { id: project.id });
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

/* ─── Toggle kind: initiative ↔ project ─── */
function toggleKind(store, router, project) {
  const isProject = project.entity_type === 'مشروع';
  const newKind = isProject ? 'مبادرة' : 'مشروع';
  const msg = isProject
    ? `تحويل «${project.name}» إلى مبادرة سيخفي مراحلها (تبقى محفوظة في قاعدة البيانات). متابعة؟`
    : `تحويل «${project.name}» إلى مشروع — يفعّل المراحل والجدول الزمني. متابعة؟`;

  confirmDialog({
    title: isProject ? 'إرجاع كمبادرة' : 'تحويل إلى مشروع',
    message: msg,
    confirmLabel: 'تأكيد',
    onConfirm: async () => {
      try {
        const tblOld = isProject ? 'projects' : 'initiatives';
        const tblNew = isProject ? 'initiatives' : 'projects';
        await store.actUpdate(tblOld, project.id, { entity_type: newKind });
        /* move row between in-memory categories */
        const arrOld = store.state[tblOld] || [];
        const arrNew = store.state[tblNew] || [];
        const idx = arrOld.findIndex(p => String(p.id) === String(project.id));
        if (idx > -1) {
          const moved = arrOld.splice(idx, 1)[0];
          moved.entity_type = newKind;
          arrNew.push(moved);
        }
        await store.logAudit({
          action: isProject ? 'project_to_initiative' : 'initiative_to_project',
          entity_type:'project', entity_id:String(project.id),
          summary_ar:`«${project.name}» ${isProject ? '→ مبادرة' : '→ مشروع'}`
        });
        /* P1b (nav-10): التحويل قابل للعكس كغيره */
        const [was, now] = isProject ? ['project', 'initiative'] : ['initiative', 'project'];
        offerUndo(`حُوّل «${project.name}» إلى ${newKind}`, () => store.convertItemKind({ id: project.id, name: project.name }, now, was), () => router.refresh());
        router.refresh();
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

async function editProject(store, router, project, root) {
  await loadClickUpBridge(store).catch(() => {});
  openForm({
    title: `تعديل «${project.name}»`,
    fields: [
      { name:'name', label:'الاسم', required:true, value: project.name },
      { name:'portfolio_override_id', label:'المحفظة الفعلية (اختياري)', type:'select',
        value: project.portfolio_override_id ? String(project.portfolio_override_id) : '',
        options: [{ value:'', label:'— حسب المفهوم الأم (افتراضي) —' },
                  ...store.state.portfolios.map(p => ({ value:String(p.id), label:p.name_ar }))],
        help:'انقل هذا العنصر وحده لمرحلة نضج مختلفة — يبقى ابن مفهومه ويُحتسب في المحفظة المختارة.' },
      clickupLinkField(store, project.linked_bot_entity_id)
    ],
    confirm: async (data) => {
      if (!data.name) return false;
      const tbl = project.entity_type === 'مشروع' ? 'projects' : 'initiatives';
      try {
        const link = parseLinkChange(project, data.linked_bot_entity_id);
        const newPf = data.portfolio_override_id || null;
        const pfChanged = String(newPf || '') !== String(project.portfolio_override_id || '');
        await store.actUpdate(tbl, project.id, { name: data.name, portfolio_override_id: newPf, linked_bot_entity_id: link.next });
        if (pfChanged) {
          const pfName = newPf ? (store.portfolioById(newPf)?.name_ar || newPf) : 'حسب المفهوم الأم';
          await store.logAudit({ action:'item_portfolio_move', entity_type:tbl.replace(/s$/,''), entity_id:String(project.id),
            summary_ar:`نقل «${data.name}» إلى المحفظة الفعلية: ${pfName}` });
        }
        if (data.name !== project.name) {
          await store.logAudit({ action:'project_rename', entity_type:tbl.replace(/s$/,''), summary_ar:`إعادة تسمية «${project.name}» → «${data.name}»` });
        }
        if (link.changed) {
          await store.logAudit(linkAuditEntry(tbl.replace(/s$/,''), { ...project, name: data.name }, store, link.next));
        }
        toastSuccess('تم التحديث');
        renderProjectDetail(root, store, router, { id: project.id });
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

function deleteProject(store, router, project) {
  confirmDialog({
    title: 'حذف المشروع',
    message: deleteProjectMessage(store, project),
    danger: true,
    confirmLabel: project.entity_type === 'مشروع' ? 'حذف المشروع' : 'حذف المبادرة',
    onConfirm: async () => {
      const tbl = project.entity_type === 'مشروع' ? 'projects' : 'initiatives';
      try {
        await store.actRemove(tbl, project.id);
        await store.logAudit({ action:'project_remove', entity_type:tbl.replace(/s$/,''), summary_ar:`حذف «${project.name}»` });
        offerUndoDelete(store, tbl, project.id, project.name, () => router.navigate('project', { id: project.id }));
        router.navigate('board');
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

/* UF-5: العاقبة ومدة الاحتفاظ الحقيقية. المشاريع والمبادرات صفوف في wb_items، وwb_purge_trash
   (supabase/migrations/v6_71_orgs.sql) يمحوها بعد trash_retention_days (30 أو 90، الافتراضي 30)؛
   الـ90 الثابتة للمحافظ والمجالس والكيانات فقط. store.retentionOf يطبّق القاعدة نفسها (trash-model.retentionFor). */
function deleteProjectMessage(store, project) {
  const tbl = project.entity_type === 'مشروع' ? 'projects' : 'initiatives';
  const kind = tbl === 'projects' ? 'المشروع' : 'المبادرة';
  const lead = `حذف ${kind} «${project.name}» يخفيه من المحفظة وكل صفحاتها.`;
  if (!store.trashEnabled) return `${lead}\nلا يمكن التراجع عن الحذف.`;
  const days = store.retentionOf(tbl);
  return `${lead}\nينتقل إلى 🗑 المحذوفات وتستطيع استعادته خلال ${days} يوماً (حتى ${gregorian(addDays(riyadhToday(), days))})، ثم يُمحى نهائياً ولا يُستعاد.`;
}

/* ─── Helpers ─── */
function kpiCard(label, value, meta='', color='') {
  return `<div class="kpi">
    <div class="kpi-label">${escapeText(label)}</div>
    <div class="kpi-value" ${color ? `style="color:${color}"`:''}>${escapeText(value)}</div>
    ${meta ? `<div class="kpi-meta">${escapeText(meta)}</div>` : ''}
  </div>`;
}

/* ─── v6.7: قسم القرارات في صفحة المشروع ─── */
export function renderDecisionsSection(sec, store, router, project, tb) {
  const hist = historyOf(store.decisions, project.id);
  const canDecide = store.canWrite && store.decisionsEnabled;   /* باقٍ في «القيادة» (بوابة الكتابة تستثنيه) */
  const q = project.orbit_decision;
  sec.innerHTML = `
    <div class="dc-section-head">
      <h3 class="h3">القرارات والتكليفات</h3>
      <a class="btn sm" href="#orbit?c=${encodeURIComponent(store.councilId)}">🪐 في المدار</a>
    </div>
    ${q ? `<div class="ob-card-decision" data-box><span>قرار منتظر</span><p>${escapeText(q)}</p>
      ${canDecide ? '<button class="btn sm primary" data-decide-open>✓ اتخذ القرار</button>' : ''}</div>` : ''}
    ${store.decisionsEnabled ? `<div data-hist>${historyHtml(hist, store.canWrite && !isLeadView(), 10)}</div>` : ''}`;
  const rerender = () => renderDecisionsSection(sec, store, router, project, tb);
  sec.querySelector('[data-decide-open]')?.addEventListener('click', () => {
    const box = sec.querySelector('[data-box]');
    box.innerHTML = '<span>قرار منتظر</span>' + decideFormHtml(q);
    bindDecideForm(box.querySelector('[data-decide]'), store, { tb, id: project.id, raw: project, name: project.name }, {
      onDone: () => { project.orbit_decision = null; rerender(); },
      onCancel: rerender
    });
  });
  const h = sec.querySelector('[data-hist]');
  if (h) bindDoneToggles(h, store, rerender);
}
