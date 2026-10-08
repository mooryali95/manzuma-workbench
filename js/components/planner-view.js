/**
 * components/planner-view.js (v5.9)
 * عرض خطة من مُخطِّط بصيرة — للقراءة فقط
 * يستورد بيانات المخطط ويعرضها كجدول WBS + Gantt مصغّر
 */

import { escapeText } from '../utils.js';
import { openForm } from './modal.js';
import { toastSuccess, toastError } from './toast.js';

export const PLANNER_URL = 'https://planner.sunkvalue.com';

export function plannerUrl(planId) {
  return planId ? `${PLANNER_URL}#project=${encodeURIComponent(planId)}` : PLANNER_URL;
}

/* ── فتح المخطط في تبويب جديد ── */
export function openInPlanner(planId) {
  window.open(plannerUrl(planId), '_blank', 'noopener');
}

/* ── نافذة ربط خطة بعنصر ── */
export async function openLinkPlanModal(store, item, onDone) {
  let plans = [];
  try { plans = await store.adapter.listPlans(); }
  catch (e) { toastError('تعذّر جلب الخطط: ' + e.message); return; }

  if (!plans.length) {
    openForm({
      title: '📋 ربط خطة',
      fields: [],
      html: `<div style="text-align:center;padding:20px;color:var(--ink-3)">
        <div style="font-size:32px;margin-bottom:12px">📋</div>
        <div style="font-weight:700;margin-bottom:8px">لا توجد خطط في المخطط بعد</div>
        <div style="font-size:var(--fs-xs)">أنشئ خطة في مُخطِّط بصيرة أولاً، وستظهر هنا تلقائياً.</div>
        <button class="btn sm" style="margin-top:14px" onclick="window.open('${PLANNER_URL}','_blank')">🔗 فتح المخطط</button>
      </div>`,
      confirmLabel: 'إغلاق',
      confirm: () => {}
    });
    return;
  }

  const opts = [
    { value: '', label: '— بلا خطة —' },
    ...plans.map(p => ({
      value: p.id,
      label: `${p.name || 'بلا اسم'} · ${p.task_count} مهمة · ${p.overall_pct}%`
    }))
  ];

  openForm({
    title: `📋 ربط خطة بـ «${item.name}»`,
    fields: [
      { name: 'plan_id', label: 'اختر الخطة', type: 'select',
        value: item.planner_project_id || '',
        options: opts,
        help: 'الخطط تُجلب تلقائياً من مُخطِّط بصيرة المتصل بنفس القاعدة.' }
    ],
    confirmLabel: '🔗 ربط',
    confirm: async (data) => {
      const planId = data.plan_id || null;
      try {
        await store.adapter.linkPlan(item.id, planId);
        item.planner_project_id = planId;
        toastSuccess(planId ? 'تم ربط الخطة' : 'أُزيل الربط');
        if (onDone) onDone();
      } catch (e) { toastError('فشل الربط: ' + e.message); return false; }
    }
  });
}

/* ── عرض الخطة للقراءة (يُحقن في صفحة المشروع/العنصر) ── */
export async function renderPlanView(container, store, item) {
  /* الربط تعديل مباشر على wb_items — للمحررين فقط (لا يمر عبر المقترحات) */
  const canLink = store.canWrite && !store.isProposer;
  if (!item.planner_project_id) {
    container.innerHTML = `
      <div class="plan-empty">
        <span>📋</span> لا توجد خطة مربوطة
        ${canLink ? `<button class="btn sm plan-link-btn" id="plan-link-btn">🔗 ربط خطة</button>
        <button class="btn sm" onclick="window.open('${PLANNER_URL}','_blank')">➕ أنشئ خطة جديدة</button>` : ''}
      </div>`;
    container.querySelector('#plan-link-btn')?.addEventListener('click', () =>
      openLinkPlanModal(store, item, () => renderPlanView(container, store, item)));
    return;
  }

  container.innerHTML = '<div class="plan-loading">جارٍ تحميل الخطة…</div>';

  let plan;
  try { plan = await store.adapter.getPlan(item.planner_project_id); }
  catch { container.innerHTML = '<div class="plan-error">تعذّر تحميل الخطة</div>'; return; }

  if (!plan || !plan.tasks?.length) {
    container.innerHTML = '<div class="plan-empty"><span>📋</span> الخطة فارغة — أضف مهاماً في المخطط</div>';
    return;
  }

  const tasks = plan.tasks;
  const projStart = plan.projectStart;

  /* حساب Gantt مصغّر */
  const allDates = tasks.flatMap(t => [t.start, t.finish].filter(Boolean));
  const minD = allDates.length ? allDates.reduce((a,b) => a < b ? a : b) : projStart;
  const maxD = allDates.length ? allDates.reduce((a,b) => a > b ? a : b) : projStart;
  const range = Math.max(1, daysBetween(minD, maxD));

  const ganttBar = (t) => {
    if (!t.start || !t.finish) return '';
    const left = (daysBetween(minD, t.start) / range * 100).toFixed(1);
    const width = Math.max(1, (daysBetween(t.start, t.finish) / range * 100)).toFixed(1);
    const isCrit = t.critical;
    const pct = t.percent || 0;
    if (t.milestone) return `<div class="plan-gantt-cell"><div class="plan-milestone" style="right:${left}%">◆</div></div>`;
    return `<div class="plan-gantt-cell">
      <div class="plan-bar ${isCrit ? 'crit' : ''}" style="right:${left}%;width:${width}%">
        <div class="plan-bar-fill" style="width:${pct}%"></div>
      </div>
    </div>`;
  };

  const summaryPct = Math.round(
    tasks.filter(t => !t.milestone && t.level === 0)
         .reduce((s,t) => s + (t.percent||0), 0) /
    Math.max(1, tasks.filter(t => !t.milestone && t.level === 0).length)
  );

  container.innerHTML = `
    <div class="plan-header">
      <span class="plan-title">📋 ${escapeText(plan.name || 'الخطة')}</span>
      <span class="plan-meta tnum">${tasks.length} مهمة · ${summaryPct}% إنجاز</span>
      <span class="plan-actions">
        <button class="btn sm" id="plan-open">🔗 فتح في المخطط</button>
        ${canLink ? '<button class="btn sm" id="plan-relink">⚙ تغيير الخطة</button>' : ''}
      </span>
    </div>
    <div class="plan-table-wrap">
      <table class="plan-table">
        <thead>
          <tr>
            <th style="width:30px">WBS</th>
            <th>المهمة</th>
            <th style="width:50px">المدة</th>
            <th style="width:80px">البداية</th>
            <th style="width:80px">النهاية</th>
            <th style="width:40px">%</th>
            <th style="min-width:160px">Gantt</th>
          </tr>
        </thead>
        <tbody>
          ${tasks.map((t, i) => {
            const indent = (t.level || 0) * 16;
            const isSummary = tasks[i+1] && (tasks[i+1].level||0) > (t.level||0);
            return `<tr class="${t.milestone ? 'row-mile' : ''} ${isSummary ? 'row-summary' : ''} ${t.critical ? 'row-crit' : ''}">
              <td class="tnum">${t.wbs || ''}</td>
              <td style="padding-right:${indent + 8}px">${t.milestone ? '◆ ' : ''}${escapeText(t.name || '')}</td>
              <td class="tnum">${t.milestone ? '0' : (t.duration || '')}</td>
              <td class="tnum">${t.start ? t.start.slice(5) : ''}</td>
              <td class="tnum">${t.finish ? t.finish.slice(5) : ''}</td>
              <td class="tnum">${t.percent || 0}</td>
              <td>${ganttBar(t)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;

  container.querySelector('#plan-open')?.addEventListener('click', () =>
    openInPlanner(item.planner_project_id));
  container.querySelector('#plan-relink')?.addEventListener('click', () =>
    openLinkPlanModal(store, item, () => renderPlanView(container, store, item)));
}

function daysBetween(a, b) {
  return Math.round((new Date(b) - new Date(a)) / 86400000);
}
