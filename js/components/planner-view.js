/**
 * components/planner-view.js (v5.9)
 * عرض خطة من مُخطِّط بصيرة — للقراءة فقط
 * يستورد بيانات المخطط ويعرضها كجدول WBS + Gantt مصغّر
 */

import { escapeText } from '../utils.js';
import { openForm } from './modal.js';
import { toastSuccess, toastError, toastInfo } from './toast.js';

const PLANNER_URL = 'https://planner.sunkvalue.com';
const PENDING_KEY = 'manzuma.pendingPlans';
const PENDING_TTL = 7 * 86400000;

/* ─── إنشاء خطة لمشروع مع ربط تلقائي (v6.6) ───────────────────────
   المخطِّط مصدر حقيقة الخطط ولا نكتب في جدوله. لذلك:
   1) نفتح المخطِّط ونمرّر اسم المشروع ومعرّفه في الرابط
   2) نحفظ «ربطاً معلّقاً» محلياً
   3) عند العودة للتبويب نبحث عن خطة جديدة بنفس الاسم غير مربوطة
      فنربطها تلقائياً. التطابق يجب أن يكون وحيداً، وإلا نترك الاختيار للمستخدم. */
const normName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652]/g, '');

function readPending() {
  try {
    const list = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
    return list.filter(p => p && p.itemId && Date.now() - p.at < PENDING_TTL);
  } catch { return []; }
}
function writePending(list) {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(list)); } catch {}
}
function findItem(store, id) {
  for (const tb of ['projects', 'initiatives', 'products']) {
    const item = (store.full?.[tb] || []).find(r => String(r.id) === String(id));
    if (item) return { tb, item };
  }
  return null;
}

export function createPlanFor(store, item) {
  const name = String(item.name || '').trim();
  const list = readPending().filter(p => String(p.itemId) !== String(item.id));
  list.push({ itemId: String(item.id), name, at: Date.now() });
  writePending(list);
  const qs = `new=1&name=${encodeURIComponent(name)}&ref=manzuma&item=${encodeURIComponent(item.id)}`;
  window.open(`${PLANNER_URL}#${qs}`, '_blank', 'noopener');
  toastInfo(`أنشئ الخطة في المخطِّط باسم «${name}»، وستُربط بالمشروع تلقائياً عند عودتك`, 6000);
}

export function pendingPlanFor(item) {
  return readPending().find(p => String(p.itemId) === String(item.id)) || null;
}

/* يُستدعى عند الإقلاع وعند العودة للتبويب. يعيد عدد ما رُبط. */
let resolving = false;
export async function resolvePendingPlans(store) {
  const pending = readPending();
  if (!pending.length || resolving || !store.canWrite || !store.adapter.listPlans) { writePending(pending); return 0; }
  resolving = true;
  let linked = 0;
  try {
    await syncPlansNow(store, { quiet: true });   /* v6.30: الخطة الجديدة في المخطِّط تصل أولاً */
    const plans = await store.adapter.listPlans();
    const taken = new Set();
    for (const tb of ['projects', 'initiatives', 'products']) {
      for (const r of store.full?.[tb] || []) if (r.planner_project_id) taken.add(String(r.planner_project_id));
    }
    const keep = [];
    for (const p of pending) {
      const found = findItem(store, p.itemId);
      if (!found || found.item.is_active === false || found.item.planner_project_id) continue;   /* انتهى أمره */
      const matches = plans.filter(pl => !taken.has(String(pl.id)) && normName(pl.name) === normName(p.name));
      if (matches.length === 1) {
        await store.actUpdate(found.tb, found.item.id, { planner_project_id: matches[0].id },
          `ربط خطة «${matches[0].name}» تلقائياً`);
        taken.add(String(matches[0].id));
        linked++;
        toastSuccess(`رُبطت خطة «${matches[0].name}» بالمشروع تلقائياً`);
      } else {
        if (matches.length > 1) toastInfo(`وُجدت ${matches.length} خطط بالاسم «${p.name}»، اختر الصحيحة من «ربط خطة»`, 6000);
        keep.push(p);
      }
    }
    writePending(keep);
    if (linked) { await store.loadPlans(); window.dispatchEvent(new Event('manzuma:plans-changed')); }
  } catch (e) {
    console.warn('pending plans:', e.message);
  } finally { resolving = false; }
  return linked;
}

/* ─── المزامنة مع المخطِّط (v6.30) ─────────────────────────────
   المخطِّط على قاعدة أخرى؛ دالة planner-sync تنسخ خططه إلى wb_plans كل 15 دقيقة،
   وهنا زر «حدّث الآن» وسطر يقول متى كانت آخر مزامنة. */
export function agoAr(iso, now = Date.now()) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (!Number.isFinite(m)) return '';
  if (m < 1) return 'الآن';
  if (m === 1) return 'قبل دقيقة';
  if (m === 2) return 'قبل دقيقتين';
  if (m < 60) return `قبل ${m} ${m <= 10 ? 'دقائق' : 'دقيقة'}`;
  const h = Math.round(m / 60);
  if (h === 1) return 'قبل ساعة';
  if (h === 2) return 'قبل ساعتين';
  if (h < 24) return `قبل ${h} ${h <= 10 ? 'ساعات' : 'ساعة'}`;
  const d = Math.round(h / 24);
  return d === 1 ? 'قبل يوم' : d === 2 ? 'قبل يومين' : `قبل ${d} ${d <= 10 ? 'أيام' : 'يوماً'}`;
}

let syncing = null;
/* مزامنة الآن (تُدمج الطلبات المتزامنة في طلب واحد). تعيد true إن تغيّر شيء */
export async function syncPlansNow(store, { quiet = false } = {}) {
  if (!store.adapter.syncPlans) return false;
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      const r = await store.adapter.syncPlans('now');
      if (!quiet) toastSuccess(r.throttled ? 'حُدِّثت للتو' : `حُدِّثت ${r.plans} خطة${r.changed ? `، تغيّر منها ${r.changed}` : ''}`);
      if (r.changed) { await store.loadPlans(); window.dispatchEvent(new Event('manzuma:plans-changed')); }
      return !!r.changed;
    } catch (e) {
      if (!quiet) toastError(e.message || 'تعذّرت المزامنة');
      return false;
    } finally { syncing = null; }
  })();
  return syncing;
}

/* سطر الحال وزر التحديث؛ يُحقن أعلى قسم الخطة */
export async function renderSyncBar(el, store, onSynced) {
  if (!store.adapter.getPlanSync) { el.remove(); return; }
  const st = await store.adapter.getPlanSync();
  if (!st) { el.innerHTML = '<span class="ps-note">المزامنة مع المخطِّط لم تُفعَّل بعد (v6_30_planner_sync.sql)</span>'; return; }
  const stale = !st.last_ok || Date.now() - Date.parse(st.last_ok) > 86400000;
  const bad = st.ok === false;
  el.className = 'plan-sync' + (bad ? ' bad' : stale ? ' stale' : '');
  el.innerHTML = `
    <span class="ps-note" role="status">${bad ? '⚠ ' + escapeText(st.detail || 'فشلت آخر مزامنة')
      : st.last_ok ? `حُدِّث من المخطِّط ${agoAr(st.last_ok)}${stale ? ' · قديم' : ''}` : 'لم تتم أي مزامنة بعد'}</span>
    <button class="btn sm ghost" data-sync aria-label="حدّث الخطط من المخطِّط الآن">⟳ حدّث الآن</button>`;
  el.querySelector('[data-sync]').addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = '⟳ جارٍ التحديث…';
    const changed = await syncPlansNow(store);
    await renderSyncBar(el, store, onSynced);
    if (onSynced) onSynced(changed);
  });
}

/* ── فتح المخطط في تبويب جديد ── */
export function openInPlanner(planId) {
  const url = planId ? `${PLANNER_URL}#project=${encodeURIComponent(planId)}` : PLANNER_URL;
  window.open(url, '_blank', 'noopener');
}

/* ── نافذة ربط خطة بعنصر ── */
export async function openLinkPlanModal(store, item, onDone) {
  let plans = [];
  /* v6.30: نسخة الخطط قد تكون أقدم من خطة أُنشئت للتو؛ نحدّثها أولاً بهدوء */
  const st = await store.adapter.getPlanSync?.().catch(() => null);
  if (st && (!st.last_ok || Date.now() - Date.parse(st.last_ok) > 60000)) await syncPlansNow(store, { quiet: true });
  try { plans = await store.adapter.listPlans(); }
  catch (e) { toastError('تعذّر جلب الخطط: ' + e.message); return; }

  if (!plans.length) {
    /* لا خطط بعد: أنشئ واحدة لهذا المشروع مع ربط تلقائي عند العودة */
    createPlanFor(store, item);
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
        help: 'الخطط تُنسخ من مُخطِّط بصيرة كل 15 دقيقة، وحُدِّثت قبل فتح هذه النافذة.' }
    ],
    confirmLabel: '🔗 ربط',
    confirm: async (data) => {
      const planId = data.plan_id || null;
      try {
        store.assertWrite();
        await store.adapter.linkPlan(item.id, planId);
        item.planner_project_id = planId;
        store.loadPlans();
        window.dispatchEvent(new Event('manzuma:plans-changed'));
        toastSuccess(planId ? 'تم ربط الخطة' : 'أُزيل الربط');
        if (onDone) onDone();
      } catch (e) { toastError('فشل الربط: ' + e.message); return false; }
    }
  });
}

/* ── عرض الخطة للقراءة (يُحقن في صفحة المشروع/العنصر) ── */
export async function renderPlanView(container, store, item) {
  const withBar = () => {
    const bar = document.createElement('div');
    bar.className = 'plan-sync';
    container.prepend(bar);
    renderSyncBar(bar, store, (changed) => { if (changed) renderPlanView(container, store, item); });
  };
  if (!item.planner_project_id) {
    container.innerHTML = `
      <div class="plan-empty">
        <span>📋</span> لا توجد خطة مربوطة
        ${store.canWrite ? '<button class="btn sm plan-link-btn" id="plan-link-btn">🔗 ربط خطة</button>' : ''}
        ${store.canWrite ? `<button class="btn sm primary" id="plan-create-btn">➕ ${pendingPlanFor(item) ? 'متابعة إنشاء الخطة' : 'أنشئ خطة لهذا المشروع'}</button>` : ''}
        ${pendingPlanFor(item) ? '<span class="plan-pending">بانتظار إنشاء الخطة في المخطِّط، ستُربط تلقائياً</span>' : ''}
      </div>`;
    container.querySelector('#plan-create-btn')?.addEventListener('click', () => {
      createPlanFor(store, item);
      renderPlanView(container, store, item);
    });
    container.querySelector('#plan-link-btn')?.addEventListener('click', () =>
      openLinkPlanModal(store, item, () => renderPlanView(container, store, item)));
    withBar();
    return;
  }

  container.innerHTML = '<div class="plan-loading">جارٍ تحميل الخطة…</div>';

  let plan;
  try { plan = await store.adapter.getPlan(item.planner_project_id); }
  catch { container.innerHTML = '<div class="plan-error">تعذّر تحميل الخطة</div>'; withBar(); return; }

  if (!plan || !plan.tasks?.length) {
    container.innerHTML = plan
      ? '<div class="plan-empty"><span>📋</span> الخطة فارغة — أضف مهاماً في المخطط</div>'
      : '<div class="plan-empty"><span>📋</span> الخطة المربوطة لم تصل بعد من المخطِّط. اضغط «حدّث الآن»</div>';
    withBar();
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

  const summaryPct = Number.isFinite(Number(plan.overall_pct)) ? Math.round(plan.overall_pct) : Math.round(
    tasks.filter(t => !t.milestone && t.level === 0)
         .reduce((s,t) => s + (t.percent||0), 0) /
    Math.max(1, tasks.filter(t => !t.milestone && t.level === 0).length)
  );

  container.innerHTML = `
    <div class="plan-header">
      <span class="plan-title">📋 ${escapeText(plan.name || 'الخطة')}</span>
      <span class="plan-meta tnum">${plan.task_count || tasks.length} مهمة · ${summaryPct}% إنجاز${plan.dates === 'summary' ? ' · المراحل من ملخص المخطِّط' : plan.dates === 'computed' ? ' · تواريخ تقديرية' : ''}</span>
      <span class="plan-actions">
        <button class="btn sm" id="plan-open">🔗 فتح في المخطط</button>
        ${store.canWrite ? '<button class="btn sm" id="plan-relink">⚙ تغيير الخطة</button>' : ''}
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
              <td class="tnum">${escapeText(t.wbs || '')}</td>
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

  withBar();
  container.querySelector('#plan-open')?.addEventListener('click', () =>
    openInPlanner(item.planner_project_id));
  container.querySelector('#plan-relink')?.addEventListener('click', () =>
    openLinkPlanModal(store, item, () => renderPlanView(container, store, item)));
}

function daysBetween(a, b) {
  return Math.round((new Date(b) - new Date(a)) / 86400000);
}
