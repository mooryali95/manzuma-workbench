/**
 * components/plan-status.js (v6.10)
 * حالة المشروع مستوردة تلقائياً من مُخطِّط بصيرة:
 *  - لوحة الحالة: الإنجاز الفعلي مقابل المخطط، الصحة، الانحراف، المتبقي
 *  - تنبيهات: المعلم القادم وأسوأ المهام المتأخرة
 *  - المراحل الأساسية: مهام المستوى الأعلى في الخطة
 *  - Gantt للمراحل + الخطة التفصيلية (WBS) عند الطلب
 * للقراءة فقط: التعديل يتم في المخطِّط، والورشة تعكسه عند العودة.
 */

import { planOverview, todayIso, daysBetween, HEALTH_AR } from '../plan-phases.js';
import { renderGantt } from './gantt.js';
import { renderPlanView, openInPlanner, openLinkPlanModal } from './planner-view.js';
import { statusLabelAr } from '../models.js';
import { escapeText, escapeAttr } from '../utils.js';

export function renderPlanStatus(root, store, project, phases) {
  const plan = store.planDataOf(project);
  const today = todayIso();
  const o = planOverview(plan, today);
  const h = HEALTH_AR[o.health];
  const pid = project.planner_project_id;
  const canLink = store.canWrite && !store.isProposer;

  /* ─── لوحة الحالة ─── */
  const hero = document.createElement('section');
  hero.className = 'ps-hero';
  hero.dataset.h = o.health;
  const varianceTxt = o.variance === 0 ? 'مطابق للخطة'
    : o.variance > 0 ? `متقدم ${o.variance} نقطة` : `متأخر ${Math.abs(o.variance)} نقطة`;
  const remaining = o.daysLeft === null ? '—'
    : o.health === 'done' ? 'أُنجز'
    : o.daysLeft >= 0 ? `${o.daysLeft} يوماً` : `تجاوز ${Math.abs(o.daysLeft)} يوماً`;

  hero.innerHTML = `
    <div class="ps-hero-main">
      <p class="ps-eyebrow"><span class="ps-live" aria-hidden="true"></span> مستوردة تلقائياً من المخطِّط</p>
      <h2 class="ps-title">حالة المشروع</h2>
      <p class="ps-plan">خطة «${escapeText(o.name || project.name)}» · <span class="tnum">${o.taskCount}</span> مهمة · <span class="tnum">${phases.length}</span> مراحل أساسية</p>
      <span class="ps-health" data-h="${o.health}"><span aria-hidden="true">${h.icon}</span> ${h.label}</span>
      <dl class="ps-stats">
        <div><dt>المخطط حتى اليوم</dt><dd class="tnum">${o.planned}%</dd></div>
        <div><dt>الانحراف</dt><dd class="${o.variance < -9 ? 'is-bad' : o.variance > 0 ? 'is-good' : ''}">${varianceTxt}</dd></div>
        <div><dt>المهام المنجزة</dt><dd><span class="tnum">${o.done}</span> من <span class="tnum">${o.taskCount - countMilestones(plan)}</span></dd></div>
        <div><dt>المتبقي حتى الختام</dt><dd>${remaining}${o.end ? ` <small class="tnum">${fmt(o.end)}</small>` : ''}</dd></div>
      </dl>
      <div class="ps-actions">
        <button class="btn" type="button" data-ps="open">↗ فتح في المخطِّط</button>
        <button class="btn" type="button" data-ps="sync">↻ تحديث من المخطِّط</button>
        ${canLink ? '<button class="btn" type="button" data-ps="relink">⚙ تغيير الخطة</button>' : ''}
      </div>
    </div>
    ${ringSvg(o.actual, o.planned)}
  `;
  root.appendChild(hero);

  hero.querySelector('[data-ps="open"]').addEventListener('click', () => openInPlanner(pid));
  hero.querySelector('[data-ps="sync"]').addEventListener('click', () =>
    window.dispatchEvent(new Event('manzuma:plans-changed')));
  hero.querySelector('[data-ps="relink"]')?.addEventListener('click', () => openLinkPlanModal(store, project));

  /* ─── تنبيهات: المعلم القادم + المتأخرات ─── */
  if (o.nextMilestone || o.late.length) {
    const alerts = document.createElement('section');
    alerts.className = 'ps-alerts';
    alerts.innerHTML = `
      ${o.nextMilestone ? `
        <div class="ps-mile">
          <span class="ps-mile-icon" aria-hidden="true">◆</span>
          <div>
            <div class="ps-k">المعلم القادم</div>
            <div class="ps-v">${escapeText(o.nextMilestone.name)}</div>
            <div class="ps-k tnum">${fmt(o.nextMilestone.date)} · بعد ${Math.max(0, daysBetween(today, o.nextMilestone.date))} يوماً</div>
          </div>
        </div>` : ''}
      ${o.late.length ? `
        <div class="ps-late">
          <div class="ps-k">مهام متأخرة <b class="tnum">${o.late.length}</b>${o.critLate ? ` · منها <b class="is-bad tnum">${o.critLate}</b> حرجة` : ''}</div>
          <ul>
            ${o.late.slice(0, 3).map(t => `
              <li>
                ${t.critical ? '<span class="ps-crit">حرجة</span>' : ''}
                ${t.wbs ? `<span class="ps-wbs tnum">${escapeText(t.wbs)}</span>` : ''}
                <span class="ps-task">${escapeText(t.name)}</span>
                <span class="ps-days tnum">+${t.daysLate} يوم</span>
              </li>`).join('')}
          </ul>
        </div>` : ''}
    `;
    root.appendChild(alerts);
  }

  /* ─── المراحل الأساسية ─── */
  const sec = document.createElement('section');
  sec.className = 'ps-phases';
  sec.innerHTML = `
    <header class="ps-sec-head">
      <h3>المراحل الأساسية</h3>
      <span class="ps-k">مهام المستوى الأعلى في الخطة · تتحدث تلقائياً</span>
    </header>
    <ol class="ps-steps">
      ${phases.map((p, i) => phaseCard(p, i, today)).join('')}
    </ol>
  `;
  root.appendChild(sec);

  /* ─── Gantt للمراحل ─── */
  const gantt = document.createElement('div');
  gantt.className = 'ps-gantt';
  root.appendChild(gantt);
  renderGantt(gantt, phases, { onPhaseClick: () => openInPlanner(pid) });

  /* ─── الخطة التفصيلية ─── */
  const det = document.createElement('details');
  det.className = 'ps-wbs card';
  det.innerHTML = `<summary>الخطة التفصيلية (WBS) <span class="ps-k tnum">${o.taskCount} مهمة</span></summary><div class="plan-section"></div>`;
  root.appendChild(det);
  let wbsLoaded = false;
  det.addEventListener('toggle', () => {
    if (det.open && !wbsLoaded) { wbsLoaded = true; renderPlanView(det.querySelector('.plan-section'), store, project); }
  });

  /* المراحل اليدوية السابقة تبقى محفوظة لكنها لم تعد المصدر */
  const manual = store.manualPhasesOf(project.id).length;
  if (manual) {
    const note = document.createElement('p');
    note.className = 'ps-note';
    note.textContent = `يوجد ${manual} مراحل يدوية مسجّلة قبل الربط؛ محفوظة كما هي، والمخطِّط الآن هو مصدر المراحل.`;
    root.appendChild(note);
  }
}

/* شارة انتظار أثناء الاستيراد الأول */
export function planSyncingBanner() {
  const el = document.createElement('div');
  el.className = 'ps-syncing';
  el.innerHTML = '<span class="ps-live" aria-hidden="true"></span> جارٍ استيراد حالة المشروع من المخطِّط…';
  return el;
}

function phaseCard(p, i, today) {
  const late = p._overdue ? `<span class="ps-flag is-bad">تجاوز موعده ${daysBetween(p.end_date, today)} يوماً</span>`
    : p._late ? `<span class="ps-flag is-warn">${p._late} مهمة متأخرة</span>` : '';
  const miles = p._milestones.slice(0, 2).map(m =>
    `<span class="ps-chip ${m.done ? 'is-done' : ''}">◆ ${escapeText(m.name)}${m.date ? ` · <span class="tnum">${fmt(m.date)}</span>` : ''}</span>`).join('');
  return `
    <li class="ps-step" data-s="${escapeAttr(p.status)}">
      <span class="ps-step-n tnum" aria-hidden="true">${p.status === 'completed' ? '✓' : i + 1}</span>
      <div class="ps-step-body">
        <div class="ps-step-top">
          <h4>${escapeText(p.name_ar)}</h4>
          <span class="status-pill" data-s="${escapeAttr(p.status)}">${statusLabelAr(p.status)}</span>
        </div>
        <div class="ps-k tnum">${fmt(p.start_date)} ← ${fmt(p.end_date)} · ${p._taskCount} مهمة</div>
        <div class="ps-bar" role="img" aria-label="الإنجاز ${p.progress}% مقابل المخطط ${p._planned}%">
          <span class="ps-bar-fill" style="width:${p.progress}%"></span>
          ${p.status !== 'completed' ? `<span class="ps-bar-plan" style="inset-inline-start:${p._planned}%"></span>` : ''}
        </div>
        <div class="ps-step-foot">
          <b class="tnum">${p.progress}%</b>
          ${late}
          ${miles}
        </div>
      </div>
    </li>`;
}

/* حلقة الإنجاز: القوس الذهبي = الفعلي، العلامة = المخطط حتى اليوم */
function ringSvg(actual, planned) {
  const r = 54, c = 2 * Math.PI * r;
  const a = Math.max(0, Math.min(100, actual));
  const ang = (Math.max(0, Math.min(100, planned)) / 100) * 2 * Math.PI - Math.PI / 2;
  const tx = 70 + Math.cos(ang) * r, ty = 70 + Math.sin(ang) * r;
  return `
    <figure class="ps-ring" aria-label="الإنجاز الفعلي ${a}% مقابل المخطط ${planned}%">
      <svg viewBox="0 0 140 140" width="168" height="168" aria-hidden="true">
        <circle cx="70" cy="70" r="${r}" class="ps-ring-track"/>
        <circle cx="70" cy="70" r="${r}" class="ps-ring-val"
          stroke-dasharray="${(a / 100) * c} ${c}" transform="rotate(-90 70 70)"/>
        <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="5" class="ps-ring-plan"/>
      </svg>
      <figcaption>
        <span class="ps-ring-num tnum">${a}<small>%</small></span>
        <span class="ps-ring-lbl">إنجاز فعلي</span>
      </figcaption>
    </figure>`;
}

function countMilestones(plan) {
  const t = plan?.tasks || [];
  return t.filter((x, i) => x.milestone && !(t[i + 1] && (t[i + 1].level || 0) > (x.level || 0))).length;
}

function fmt(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso + 'T00:00:00').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short' });
  } catch { return iso; }
}
