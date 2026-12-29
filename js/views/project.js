/**
 * views/project.js
 * خطة المشروع داخل صفحة العمل (تبويب «الخطة والجدول الزمني»): مراحله من خطته في المخطِّط، وإلا يدوية بجدولها الزمني.
 * ومنه نماذج المراحل والمعالم التي تستعملها الخطة العامة للمنتج والمبادرة أيضاً (P3)، وقسم القرارات.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { reportedOpen, waitPill } from '../cards-model.js';   /* v6_118 */
import { kindOptions, isKind } from '../phase-kind.js';
import { renderGantt } from '../components/gantt.js';
import { openForm, fieldError, confirm as confirmDialog } from '../components/modal.js';
import { toastSuccess, toastInfo, toastError } from '../components/toast.js';
import { offerUndo } from '../components/undo.js';
import { PHASE_STATUSES, statusLabelAr, uid, projectProgress, projectStatus } from '../models.js';
import { escapeText, escapeAttr } from '../utils.js';
import { riyadhToday, dualDate, dayDiff } from '../dates.js';
import { overduePhase, judgeOf, plannerDelay, isDone, workTable } from '../health-model.js';   /* P1a: المرحلة المتأخرة بالتعريف الواحد */
import { generalPhases } from '../work-page-model.js';
import { planAccess, enterPlan } from '../queue-actions.js';
import { forDays } from '../ar.js';
import { softFail } from '../soft-fail.js';
import { renderPlanView } from '../components/planner-view.js';
import { historyOf } from '../decisions-model.js';
import { decideFormHtml, bindDecideForm, historyHtml, bindDoneToggles } from '../components/decisions-ui.js';
import { isLeadView } from '../components/hub-tabs.js';   /* P1b */
import { renderPlanStatus, planSyncingBanner } from '../components/plan-status.js';
import { scopedState } from '../scope-sync.js';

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

  const isInitiative = workTable(store, project) === 'initiatives';
  const prog = projectProgress(store, project.id), stat = projectStatus(store, project.id);
  const redraw = () => (router?.refresh ? router.refresh() : renderProjectDetail(root, store, router, params));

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
  /* P1b: المراحل للقراءة في «القيادة»؛ P3: وفي التشغيل بصلاحية مجلس العمل (المقترِح يضيف ويعدّل، ولا يحذف) */
  const acc = planAccess(store, project), lead = isLeadView();
  const mayEdit = !lead && (acc.write || acc.propose), mayDel = !lead && acc.write;
  renderGantt(ganttContainer, phases, !mayEdit ? {} : {
    onAddPhase: () => addPhaseModal(store, project, { onDone: redraw }),
    onPhaseClick: (phase) => editPhaseModal(store, project, phase, { onDone: redraw })
  });

  /* ─── Phase list ─── */
  if (phases.length) {
    const listCard = document.createElement('section');
    listCard.className = 'card';
    listCard.style.cssText = 'margin-top:18px';
    listCard.innerHTML = `
      <h3 class="h3" style="font-size:var(--m-md, 14px);margin:0 0 12px">قائمة المراحل</h3>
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
          <div style="font-size:var(--m-sm, 11px);color:var(--ink-3);margin-top:2px;">${escapeText(p.start_date ? dualDate(p.start_date) : '—')} ← ${escapeText(p.end_date ? dualDate(p.end_date) : '—')}${dep ? ` · <span class="dep-meta">⛓ بعد: ${escapeText(nm(dep.name_ar))}</span>` : ''}</div>
        </div>
        ${overduePhase(p, riyadhToday()) ? `<span class="status-pill" data-s="blocked" data-phase-late>متأخرة ${forDays(dayDiff(String(p.end_date || p.start_date).slice(0, 10), riyadhToday()))}</span>` : ''}
        ${reportedOpen(p) ? waitPill : `<span class="status-pill" data-s="${p.status}">${statusLabelAr(p.status)}</span>`}
        <span class="tnum" style="font-size:var(--m-sm, 11px);color:var(--ink-2);min-width:35px;text-align:left;">${p.progress || 0}%</span>
        ${mayEdit ? `<button class="btn-icon sm" data-edit="${escapeAttr(p.id)}" aria-label="تعديل المرحلة: ${escapeAttr(p.name_ar || '')}">✎</button>` : ''}
        ${mayDel ? `<button class="btn-icon sm" data-del="${escapeAttr(p.id)}" aria-label="حذف المرحلة: ${escapeAttr(p.name_ar || '')}" style="color:var(--danger)">×</button>` : ''}
      `;
      row.querySelector('[data-edit]')?.addEventListener('click', () => editPhaseModal(store, project, p, { onDone: redraw }));
      row.querySelector('[data-del]')?.addEventListener('click', () => deletePhase(store, project, p, { onDone: redraw }));
      rowsRoot.appendChild(row);
    });
    rowsRoot.firstChild.style.borderTop = 'none';
    root.appendChild(listCard);
  }
}

function findProject(store, id) {
  /* Look in both projects and initiatives */
  const at = (st) => { for (const t of ['projects', 'initiatives', 'products']) { const r = (st?.[t] || []).find(p => String(p.id) === String(id)); if (r) return r; } return null; };   /* v6.33 */
  return at(store.state) || at(scopedState(store));   /* P1b: كصفحة العمل الأم */
}

/* ─── Phase dependency helpers (v4.3) ─── */
/* Phases that would create a cycle if chosen as predecessor of `phase`:
   phase itself + everything that (transitively) depends on it. */
export function dependencyOptions(phases, phase) {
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

/* ═══ P3: كتابة المراحل والمعالم (للمشروع وللخطة العامة) ═══
   قائمة المراحل من generalPhases دائماً: phasesOfProject تعيد مراحل المخطِّط متى وصلت خطته، فتُعرض معرّفات لا وجود لها في الجدول.
   كل كتابة، و«تراجع» منها، تدخل مجلس العمل قبلها مباشرة (enterPlan). onDone: ما يُعاد رسمه بعدها. */
const phaseName = (p) => (p.is_milestone ? 'معلم' : 'مرحلة') + ` «${p.name_ar || ''}»`;
/* خبر تبدّل الحاكم على عمل مربوط بالمخطِّط، أو '' */
function judgeNews(store, item, was) {
  const now = judgeOf(store, item);
  if (!item.planner_project_id || was === now) return '';
  if (now === 'general') return /late|at_risk/.test(plannerDelay(store, item)?.state) ? 'صار الحكم من الخطة العامة، وتأخر المخطِّط باقٍ في سطره.' : 'صار الحكم من الخطة العامة.';
  if (was !== 'general') return '';
  return generalPhases(store, item.id).some(p => !isDone(p)) ? 'عاد الحكم إلى خطة المخطِّط، فلا مرحلة مفتوحة بموعد معتمد في الخطة العامة.' : 'عاد الحكم إلى خطة المخطِّط، فلا مرحلة مفتوحة في الخطة العامة.';
}
/* السجل بعد نجاح الكتابة: تعذّره لا يُظهر الحفظ فاشلاً */
const note = (store, rec) => Promise.resolve(store.logAudit({ entity_type: 'phase', ...rec })).catch(softFail('phase-audit'));
/* كتابة واحدة ثم تنبيهها: run، وundo إن أمكن العكس. المقترِح: المتجر أرسل المقترح وأعلنه، فيُعاد رمي رمزه لتُغلق النافذة بلا «فشل» */
async function writePhase(store, item, { run, undo = null, audit, message, onDone, propose = false }) {
  const was = judgeOf(store, item), say = (m, w) => [m, judgeNews(store, item, w)].filter(Boolean).join(' · ');
  try {
    enterPlan(store, item, { propose });
    await run();
    await note(store, audit);
  } catch (e) {
    if (e?.code === 'PROPOSAL_SUBMITTED') throw e;
    toastError('فشل: ' + (e?.message || e));
    return false;
  }
  if (undo) offerUndo(say(message, was), async () => {
    const w = judgeOf(store, item);
    enterPlan(store, item);
    await undo();
    await note(store, { action: 'phase_undo', summary_ar: `تراجع: ${audit.summary_ar}` });
    const news = judgeNews(store, item, w);
    if (news) toastInfo(news);
  }, onDone);
  else toastSuccess(say(message, was));
  onDone?.();
  return true;
}
const nextOrder = (phases) => phases.reduce((m, p) => Math.max(m, Number(p.sort_order) || 0), -1) + 1;
/* البداية الفارغة: اليوم، أو النهاية إن سبقته */
export const startOr = (start, end, today = riyadhToday()) => start || (end < today ? end : today);

export function addPhaseModal(store, project, { onDone } = {}) {
  const phases = generalPhases(store, project.id);
  const linked = project.planner_project_id && judgeOf(store, project) === 'planner' && workTable(store, project) !== 'projects';
  openForm({
    title: `إضافة مرحلة جديدة لـ «${project.name}»`,
    intro: linked ? '<p data-judge-help>بعد الحفظ يُحكم على هذا العمل من خطته العامة، ويبقى تأخر المخطِّط ظاهراً في سطر مستقل.</p>' : '',
    /* النهاية فارغة عمداً: تاريخ مقترح يصير موعداً مخترعاً يُحكم به على العمل */
    fields: [
      { name:'name_ar', label:'اسم المرحلة', required:true, placeholder:'مثل: التخطيط' },
      { name:'end_date',   label:'تاريخ النهاية', type:'date', value:'', required:true },
      { name:'start_date', label:'تاريخ البداية', type:'date', value:'', more:true, help:'إن تُركت فارغة تبدأ اليوم' },
      { name:'kind', label:'النوع', type:'select', value:'', more:true, options: kindOptions(), help:'تصميم، بناء، تشغيل، مستمر، CMO، EMO. «تلقائي» يستنتجه من الاسم.' },
      { name:'status', label:'الحالة', type:'select', value:'not_started', more:true,
        options: Object.entries(PHASE_STATUSES).map(([k,v]) => ({ value:k, label:v.label_ar }))
      },
      { name:'progress', label:'نسبة الإنجاز (%)', type:'number', value:0, min:0, max:100, more:true },
      { name:'depends_on_phase_id', label:'تعتمد على (مرحلة سابقة)', type:'select', more:true,
        value:'', options: dependencyOptions(phases, null),
        help:'لا تبدأ هذه المرحلة منطقياً قبل اكتمال المرحلة المختارة — يظهر الربط كسهم في المخطط الزمني.' },
      { name:'description_ar', label:'وصف (اختياري)', type:'textarea', more:true }
    ],
    confirm: (data) => {
      const start = startOr(data.start_date, data.end_date);
      if (data.end_date < start) { fieldError('end_date', 'تاريخ النهاية قبل البداية'); return false; }
      return createPhase(store, project, {
        name_ar: data.name_ar,
        ...(isKind(data.kind) ? { kind: data.kind } : {}),   /* يُرسل فقط إن حُدِّد (يعمل قبل تطبيق v6_93) */
        description_ar: data.description_ar || null,
        start_date: start, end_date: data.end_date,
        status: data.status || 'not_started', progress: Number(data.progress) || 0,
        depends_on_phase_id: data.depends_on_phase_id || null
      }, 'تمت إضافة المرحلة', () => { warnDependencyDates(phases, data.depends_on_phase_id, start); onDone?.(); });
    }
  });
}
export function addMilestoneModal(store, project, { onDone } = {}) {
  openForm({
    title: `إضافة معلم لـ «${project.name}»`,
    fields: [
      { name:'name_ar', label:'اسم المعلم', required:true, placeholder:'مثل: إطلاق الخدمة' },
      { name:'end_date', label:'الموعد', type:'date', value:'', required:true },
      { name:'description_ar', label:'وصف (اختياري)', type:'textarea' }
    ],
    /* المعلم تاريخ واحد: قيد القاعدة (v6_94) يرفض بداية تخالف نهايته */
    confirm: (data) => createPhase(store, project, { name_ar: data.name_ar, description_ar: data.description_ar || null, is_milestone: true,
      start_date: data.end_date, end_date: data.end_date, status: 'not_started', progress: 0 }, 'أُضيف المعلم', onDone)
  });
}
function createPhase(store, project, fields, message, onDone) {
  const row = { id: uid('ph'), item_id: project.id, ...fields, sort_order: nextOrder(generalPhases(store, project.id)) };
  const summary = `إضافة ${phaseName(row)} إلى «${project.name}»`;
  return writePhase(store, project, { propose: true, message, onDone, audit: { action: 'phase_create', summary_ar: summary },
    run: () => store.actCreate('project_phases', row, summary), undo: () => store.actRemove('project_phases', row.id) });
}

export function editPhaseModal(store, project, phase, { onDone } = {}) {
  const phases = generalPhases(store, project.id);
  openForm({
    title: `تعديل ${phaseName(phase)}`,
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
      { name:'description_ar', label:'وصف', type:'textarea', value: phase.description_ar || '', ...(project.card_type ? { help: 'يظهر لصاحب البطاقة' } : {}) }
    ],
    confirm: (data) => {
      if (phase.is_milestone) data.end_date = data.start_date;   /* S2: المعلم تاريخ واحد */
      if (data.end_date < data.start_date) { fieldError('end_date', 'تاريخ النهاية قبل البداية'); return false; }
      const patch = {
        name_ar: data.name_ar,
        ...((isKind(data.kind) ? data.kind : null) !== (phase.kind || null) ? { kind: isKind(data.kind) ? data.kind : null } : {}),
        description_ar: data.description_ar || null,
        start_date: data.start_date, end_date: data.end_date,
        status: data.status, progress: Number(data.progress) || 0,
        depends_on_phase_id: data.depends_on_phase_id || null
      };
      return updatePhase(store, project, phase, patch, { propose: true, message: 'تم التحديث', summary: `تعديل ${phaseName(phase)}`,
        onDone: () => { warnDependencyDates(phases, data.depends_on_phase_id, data.start_date); onDone?.(); } });
    }
  });
}
/* تعديل وعكسه بالقيم السابقة للحقول المكتوبة نفسها */
function updatePhase(store, project, phase, patch, { propose = false, message, summary, onDone }) {
  const back = Object.fromEntries(Object.keys(patch).map(k => [k, phase[k] ?? null]));
  return writePhase(store, project, { propose, message, onDone, audit: { action: 'phase_update', summary_ar: summary },
    run: () => store.actUpdate('project_phases', phase.id, patch, summary), undo: () => store.actUpdate('project_phases', phase.id, back) });
}

/* «✓» على مرحلة: تكتمل بـ100% و«تراجع» يعيد حالتها ونسبتها. والمعلم يسأل أولاً: تحقّقه يُسجَّل لقطةً لا تُمحى */
export function donePhase(store, project, phase, { onDone } = {}) {
  if (isDone(phase)) return;
  const run = (verb) => updatePhase(store, project, phase, { status: 'completed', progress: 100 }, { message: `${verb} ${phaseName(phase)}`, summary: `اكتمال ${phaseName(phase)}`, onDone });
  if (!phase.is_milestone) return run('اكتملت');
  confirmDialog({ title: 'تأكيد المعلم', message: `هل تحقّق معلم «${phase.name_ar}»؟ يُسجَّل ذلك في السجل المشترك ولا يُمحى منه.`, confirmLabel: 'نعم، تحقّق', onConfirm: () => run('تحقّق') });
}

export function deletePhase(store, project, phase, { onDone } = {}) {
  const ms = !!phase.is_milestone;
  confirmDialog({
    title: ms ? 'حذف المعلم' : 'حذف المرحلة',
    message: ms ? `حذف المعلم «${phase.name_ar}» يزيله من الجدول الزمني. المعالم لا تنتقل إلى 🗑 المحذوفات، فلا تُستعاد بعد الحذف.`
      : `حذف المرحلة «${phase.name_ar}» يزيلها من الجدول الزمني ومن تقدّم «${project.name}». المراحل لا تنتقل إلى 🗑 المحذوفات، فلا تُستعاد بعد الحذف.`,
    danger: true,
    confirmLabel: ms ? 'حذف المعلم' : 'حذف المرحلة',
    onConfirm: () => writePhase(store, project, { message: 'تم الحذف', onDone, audit: { action: 'phase_remove', summary_ar: `حذف ${phaseName(phase)}` },
      run: () => store.actRemove('project_phases', phase.id) })
  });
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
