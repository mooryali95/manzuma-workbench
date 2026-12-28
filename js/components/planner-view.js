/**
 * components/planner-view.js (v5.9)
 * عرض خطة من مُخطِّط بصيرة — للقراءة فقط
 * يستورد بيانات المخطط ويعرضها كجدول WBS + Gantt مصغّر
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { escapeText } from '../utils.js';
import { rankPlans, HEALTH } from '../plan-pick.js';
import { toastSuccess, toastError, toastInfo } from './toast.js';
import { openPlanEditor } from './plan-editor.js';
import { openPlannerTab } from '../planner-link.js';
import { planNameFor } from '../plan-naming.js';
import { prefs, isArray } from '../prefs.js';
import { systemWrite } from '../write-gate.js';   /* P1b */
import { isLeadView } from './hub-tabs.js';   /* P1b */
import { guardEdit } from './edit-guard.js';

const PLANNER_URL = 'https://planner.sunkvalue.com';
const PENDING_KEY = 'manzuma.pendingPlans';
const PENDING_TTL = 7 * 86400000;

/* v6.49: الدخول الموحّد. يُضبط عند الإقلاع بمحوّل يملك plannerTicket() */
let ssoAdapter = null;
export function setPlannerSSO(adapter) { ssoAdapter = adapter?.plannerTicket ? adapter : null; }
function openPlanner(url) {
  return openPlannerTab(url, ssoAdapter ? () => ssoAdapter.plannerTicket() : null);
}

/* ─── إنشاء خطة لمشروع مع ربط تلقائي (v6.6) ───────────────────────
   المخطِّط مصدر حقيقة الخطط ولا نكتب في جدوله. لذلك:
   1) نفتح المخطِّط ونمرّر اسم المشروع ومعرّفه في الرابط
   2) نحفظ «ربطاً معلّقاً» محلياً
   3) عند العودة للتبويب نبحث عن خطة جديدة بنفس الاسم غير مربوطة
      فنربطها تلقائياً. التطابق يجب أن يكون وحيداً، وإلا نترك الاختيار للمستخدم. */
const normName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652]/g, '');

function readPending() {
  return prefs.getJSON(PENDING_KEY, [], isArray).filter(p => p && p.itemId && Date.now() - p.at < PENDING_TTL);
}
function writePending(list) {
  prefs.setJSON(PENDING_KEY, list);
}
function findItem(store, id) {
  for (const tb of ['projects', 'initiatives', 'products', 'brands']) {   /* v6.41: البراند له خطته */
    const item = (store.full?.[tb] || []).find(r => String(r.id) === String(id));
    if (item) return { tb, item };
  }
  return null;
}

export function createPlanFor(store, item, { kind = 'item' } = {}) {
  /* v6.50: اسم عربي ثابت بنوع العنصر («خطة مشروع …»)، فيُعرف في المخطِّط لمن هي */
  const name = planNameFor(findItem(store, item.id)?.tb || (kind === 'brand' ? 'brands' : ''), item.name);
  const list = readPending().filter(p => String(p.itemId) !== String(item.id));
  list.push({ itemId: String(item.id), name, at: Date.now() });
  writePending(list);
  const qs = `new=1&name=${encodeURIComponent(name)}&ref=manzuma&item=${encodeURIComponent(item.id)}`;
  openPlanner(`${PLANNER_URL}#${qs}`);
  toastInfo(`تُنشأ الآن في المخطِّط خطة «${name}»، وتُربط ${kind === 'brand' ? 'بالبراند' : 'بالعنصر'} تلقائياً عند عودتك إلى هنا`, 6000);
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
    for (const tb of ['projects', 'initiatives', 'products', 'brands']) {
      for (const r of store.full?.[tb] || []) if (r.planner_project_id) taken.add(String(r.planner_project_id));
    }
    const keep = [];
    for (const p of pending) {
      const found = findItem(store, p.itemId);
      if (!found || found.item.is_active === false || found.item.planner_project_id) continue;   /* انتهى أمره */
      const matches = plans.filter(pl => !taken.has(String(pl.id)) && normName(pl.name) === normName(p.name));
      if (matches.length === 1) {
        /* كتابة تلقائية لخطة أنشأها المستخدم من «التشغيل»: لا توقفها بوابة «القيادة» (الصلاحية تُفحص كما هي) */
        await systemWrite(() => store.actUpdate(found.tb, found.item.id, { planner_project_id: matches[0].id },
          `ربط خطة «${matches[0].name}» تلقائياً`));
        taken.add(String(matches[0].id));
        linked++;
        toastSuccess(`رُبطت خطة «${matches[0].name}» ${found.tb === 'brands' ? 'بالبراند' : 'بالمشروع'} تلقائياً`);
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
  openPlanner(url);
}

/* ── نافذة ربط خطة بعنصر ── */
export async function openLinkPlanModal(store, item, onDone, { kind = 'item' } = {}) {
  const isBrand = kind === 'brand';
  /* v6.36: منتقي خطط فاخر: بحث، ومقترحة أولاً، وبطاقة لكل خطة بإنجازها وصحتها،
     وتنبيه إن كانت مربوطة بعنصر آخر. يحل محل القائمة المنسدلة الطويلة. */
  const m = pickerShell(item, isBrand);
  const body = m.querySelector('.pp-body');
  body.innerHTML = '<div class="pp-loading"><span class="ps-live" aria-hidden="true"></span> جارٍ جلب الخطط من المخطِّط…</div>';

  /* نسخة الخطط قد تكون أقدم من خطة أُنشئت للتو؛ نحدّثها أولاً بهدوء */
  const st0 = await store.adapter.getPlanSync?.().catch(() => null);
  if (st0 && (!st0.last_ok || Date.now() - Date.parse(st0.last_ok) > 60000)) await syncPlansNow(store, { quiet: true });
  let plans = [];
  try { plans = await store.adapter.listPlans(); }
  catch (e) { body.innerHTML = `<div class="it-empty">تعذّر جلب الخطط: ${escapeText(e.message)}</div>`; return; }
  const st = await store.adapter.getPlanSync?.().catch(() => null);
  if (st?.last_ok) m.querySelector('.pp-sub').textContent = `خطط مُخطِّط بصيرة · ${plans.length} خطة · حُدِّثت ${agoAr(st.last_ok)}`;

  /* من يملك كل خطة الآن، وسياق العنصر للاقتراح */
  const linkedBy = new Map();
  for (const tb of ['products', 'initiatives', 'projects', 'brands']) {
    for (const r of store.full?.[tb] || []) {
      const self = tb === 'brands' ? isBrand && String(r.id) === String(item.id) : !isBrand && String(r.id) === String(item.id);
      if (r.planner_project_id && r.is_active !== false && !self) linkedBy.set(String(r.planner_project_id), tb === 'brands' ? `◆ ${r.name}` : r.name);
    }
  }
  /* سياق الاقتراح: البراند ← منتجه الأصل ومفهومه */
  const host = isBrand ? store.brandOrigin(item.id) : item;
  const concept = (store.full?.concepts || []).find(c => String(c.id) === String(host?.parent_id));
  const product = isBrand ? host : (store.full?.products || []).find(p => String(p.id) === String(item.parent_item_id));
  const context = [product?.name, concept?.name];

  let q = '', selected = item.planner_project_id ? String(item.planner_project_id) : '';
  const confirmBtn = m.querySelector('[data-pp="link"]');
  const unlinkBtn = m.querySelector('[data-pp="unlink"]');
  unlinkBtn.hidden = !item.planner_project_id;

  const card = (r, sug) => {
    const p = r.plan, pct = Math.max(0, Math.min(100, Math.round(Number(p.overall_pct) || 0)));
    const h = HEALTH[p.health];
    return `<button type="button" role="option" class="pp-card${String(p.id) === selected ? ' on' : ''}${r.linkedTo ? ' is-taken' : ''}"
        aria-selected="${String(p.id) === selected}" data-id="${escapeText(p.id)}">
      <span class="pp-radio" aria-hidden="true"></span>
      <span class="pp-main">
        <span class="pp-name">${sug ? '<span class="pp-sug">✨ مقترحة</span>' : ''}${r.current ? '<span class="pp-cur">الحالية</span>' : ''}${escapeText(nm(p.name || 'بلا اسم'))}</span>
        <span class="pp-meta"><span class="tnum">${Number(p.task_count) || 0}</span> مهمة${h ? ` · <span class="pp-h ${h.cls}">${h.label}</span>` : ''}${r.linkedTo ? ` · <span class="pp-taken">مربوطة بـ «${escapeText(r.linkedTo)}»</span>` : ''}</span>
      </span>
      <span class="pp-pct"><span class="pp-bar"><i style="width:${pct}%"></i></span><b class="tnum">${pct}%</b></span>
    </button>`;
  };

  const render = () => {
    const { suggested, others } = rankPlans(plans, { item, context, linkedBy, q });
    body.innerHTML = `
      ${suggested.length ? `<h4 class="pp-h4">مقترحة لهذا العمل</h4><div class="pp-list" role="listbox" aria-label="خطط مقترحة">${suggested.map(r => card(r, true)).join('')}</div>` : ''}
      <h4 class="pp-h4">${q ? `نتائج «${escapeText(q)}»` : 'كل الخطط'} <small class="tnum">${others.length}</small></h4>
      ${others.length ? `<div class="pp-list" role="listbox" aria-label="كل الخطط">${others.map(r => card(r, false)).join('')}</div>`
        : `<div class="it-empty">لا خطة بهذا الاسم. أنشئها في المخطِّط من الزر أدناه.</div>`}`;
    const taken = selected && linkedBy.get(selected);
    confirmBtn.disabled = !selected || selected === String(item.planner_project_id || '');
    confirmBtn.textContent = taken ? '🔗 ربط على أي حال' : '🔗 ربط الخطة';
    m.querySelector('.pp-warn').hidden = !taken;
    if (taken) m.querySelector('.pp-warn').textContent = `هذه الخطة مربوطة بـ «${taken}». ربطها هنا يجعل العنصرين يعرضان الخطة نفسها.`;
  };
  render();

  const search = m.querySelector('.pp-search input');
  search.addEventListener('input', () => { q = search.value.trim(); render(); });
  search.focus();
  body.addEventListener('click', (e) => {
    const c = e.target.closest('[data-id]');
    if (!c) return;
    selected = c.dataset.id;
    render();
    body.querySelector(`[data-id="${CSS.escape(selected)}"]`)?.focus();
  });
  body.addEventListener('dblclick', (e) => { if (e.target.closest('[data-id]') && !confirmBtn.disabled) confirmBtn.click(); });
  body.addEventListener('keydown', (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const all = [...body.querySelectorAll('[data-id]')];
    const i = all.indexOf(document.activeElement);
    const next = all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (next) { e.preventDefault(); next.focus(); }
  });

  const save = async (planId) => {
    try {
      store.assertWrite();
      if (isBrand) await store.actUpdate('brands', item.id, { planner_project_id: planId });
      else await store.adapter.linkPlan(item.id, planId);
      item.planner_project_id = planId;
      for (const tb of ['products', 'initiatives', 'projects']) {
        const r = (store.full?.[tb] || []).find(x => String(x.id) === String(item.id));
        if (r) r.planner_project_id = planId;
      }
      const name = planId ? plans.find(p => String(p.id) === String(planId))?.name : null;
      try {
        await store.logAudit({ action: planId ? 'plan_link' : 'plan_unlink', entity_type: isBrand ? 'brand' : 'item', entity_id: String(item.id),
          summary_ar: planId ? `ربط «${item.name}» بخطة «${name || planId}»` : `إزالة ربط خطة «${item.name}»` });
      } catch { /* السجل لا يوقف الربط */ }
      store.loadPlans();
      window.dispatchEvent(new Event('manzuma:plans-changed'));
      toastSuccess(planId ? `رُبطت خطة «${name || ''}»` : 'أُزيل ربط الخطة');
      closePicker();
      if (onDone) onDone();
    } catch (e) { toastError('فشل الربط: ' + (e.message || e)); }
  };
  confirmBtn.onclick = () => selected && save(selected);
  unlinkBtn.onclick = () => save(null);
  m.querySelector('[data-pp="create"]').onclick = () => { closePicker(); createPlanFor(store, item, { kind }); if (onDone) onDone(); };
}

function pickerShell(item, isBrand = false) {
  closePicker();
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = 'pp-backdrop'; bd.dataset.open = 'true';
  const m = document.createElement('div');
  m.className = 'modal pp-modal'; m.id = 'pp-modal'; m.dataset.open = 'true';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'pp-t');
  m.innerHTML = `
    <div class="pp-head">
      <div><h3 id="pp-t">📋 ${isBrand ? 'خطة البراند' : 'ربط خطة'}</h3><p class="pp-for">بـ ${isBrand ? '◆ ' : ''}«${escapeText(nm(item.name))}»</p><p class="pp-sub">خطط مُخطِّط بصيرة</p></div>
      <button class="btn ghost" type="button" data-pp="x" aria-label="إغلاق">✕</button>
    </div>
    <label class="pp-search"><span aria-hidden="true">🔍</span><input type="search" placeholder="ابحث باسم الخطة" aria-label="ابحث باسم الخطة"></label>
    <div class="pp-body"></div>
    <p class="pp-warn" role="status" hidden></p>
    <div class="pp-foot">
      <button class="btn ghost" type="button" data-pp="create">＋ أنشئ خطة جديدة في المخطِّط</button>
      <span class="pp-spacer"></span>
      <button class="btn ghost danger" type="button" data-pp="unlink" hidden>إزالة الربط</button>
      <button class="btn" type="button" data-pp="x">إلغاء</button>
      <button class="btn primary" type="button" data-pp="link" disabled>🔗 ربط الخطة</button>
    </div>`;
  document.body.append(bd, m);
  bd.addEventListener('click', closePicker);
  m.querySelectorAll('[data-pp="x"]').forEach(b => b.addEventListener('click', closePicker));
  document.addEventListener('keydown', escClose);
  guardEdit(m, { close: closePicker, dirty: () => false });   /* اختيار فقط: لا كتابة تضيع */
  return m;
}
function escClose(e) { if (e.key === 'Escape') closePicker(); }
function closePicker() {
  document.getElementById('pp-modal')?.remove();
  document.getElementById('pp-backdrop')?.remove();
  document.removeEventListener('keydown', escClose);
}

/* ── عرض الخطة للقراءة (يُحقن في صفحة المشروع/العنصر) ── */
export async function renderPlanView(container, store, item, opts = {}) {
  const kind = opts.kind || 'item';
  const canEdit = store.canWrite && !isLeadView();   /* P1b: «القيادة» قراءة: لا ربط ولا إنشاء ولا تعديل خطة */
  const again = () => renderPlanView(container, store, item, opts);
  const withBar = () => {
    const bar = document.createElement('div');
    bar.className = 'plan-sync';
    container.prepend(bar);
    renderSyncBar(bar, store, (changed) => { if (changed) again(); });
  };
  if (!item.planner_project_id) {
    container.innerHTML = `
      <div class="plan-empty">
        <span>📋</span> لا توجد خطة مربوطة
        ${canEdit ? '<button class="btn sm plan-link-btn" id="plan-link-btn">🔗 ربط خطة</button>' : ''}
        ${canEdit ? `<button class="btn sm primary" id="plan-create-btn">➕ ${pendingPlanFor(item) ? 'متابعة إنشاء الخطة' : `أنشئ خطة ${{ brands: 'لهذا البراند', products: 'لهذا المنتج', initiatives: 'لهذه المبادرة' }[findItem(store, item.id)?.tb] || 'لهذا المشروع'}`}</button>` : ''}
        ${pendingPlanFor(item) ? '<span class="plan-pending">بانتظار إنشاء الخطة في المخطِّط، ستُربط تلقائياً</span>' : ''}
      </div>`;
    container.querySelector('#plan-create-btn')?.addEventListener('click', () => {
      createPlanFor(store, item, { kind });
      again();
    });
    container.querySelector('#plan-link-btn')?.addEventListener('click', () =>
      openLinkPlanModal(store, item, opts.onChange || again, { kind }));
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
      <span class="plan-title">📋 ${escapeText(nm(plan.name || 'الخطة'))}</span>
      <span class="plan-meta tnum">${plan.task_count || tasks.length} مهمة · ${summaryPct}% إنجاز${plan.dates === 'summary' ? ' · المراحل من ملخص المخطِّط' : plan.dates === 'computed' ? ' · تواريخ تقديرية' : ''}</span>
      <span class="plan-actions">
        ${canEdit && store.adapter.loadPlanForEdit ? '<button class="btn sm primary" id="plan-edit">✏️ تعديل الخطة</button>' : ''}
        <button class="btn sm" id="plan-open">🔗 فتح في المخطط</button>
        ${canEdit ? '<button class="btn sm" id="plan-relink">⚙ تغيير الخطة</button>' : ''}
      </span>
    </div>
    <div class="plan-edits" hidden></div>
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
              <td style="padding-right:${indent + 8}px">${t.milestone ? '◆ ' : ''}${escapeText(nm(t.name || ''))}</td>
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
  container.querySelector('#plan-edit')?.addEventListener('click', () =>
    openPlanEditor(store, item, () => renderPlanView(container, store, item)));
  renderPlanEdits(container.querySelector('.plan-edits'), store, item.planner_project_id);
  watchPlan(container, store, item);
  container.querySelector('#plan-relink')?.addEventListener('click', () =>
    openLinkPlanModal(store, item, opts.onChange || again, { kind }));
}

/* v6.43: الخطة المعروضة تُعاد رسمها حين تتغيّر في المخطِّط (إلا والمحرر مفتوح) */
function watchPlan(container, store, item) {
  if (container._planWatch) window.removeEventListener('plan:changed', container._planWatch);
  let t = null;
  container._planWatch = (e) => {
    if (!container.isConnected) { window.removeEventListener('plan:changed', container._planWatch); return; }
    if (String(e.detail?.planId) !== String(item.planner_project_id) || document.getElementById('pe-modal')) return;
    clearTimeout(t); t = setTimeout(() => renderPlanView(container, store, item), 1500);
  };
  window.addEventListener('plan:changed', container._planWatch);
}

/* v6.41: آخر ما عُدِّل في الخطة من اللوحة، ومن عدّله */
async function renderPlanEdits(el, store, planId) {
  if (!el || !store.adapter.listPlanEdits) return;
  const list = await store.adapter.listPlanEdits(planId, 5).catch(() => []);
  if (!list.length) return;
  const [last, ...rest] = list;
  const line = (e) => `<b>${escapeText(String(e.actor || '').split('@')[0])}</b> ${escapeText(String(e.summary_ar || '').replace(/^تعديل خطة «[^»]*» من اللوحة: /, ''))} <span class="pe-ago">${agoAr(e.created_at)}</span>`;
  el.innerHTML = `<span aria-hidden="true">✏️</span> <span>آخر تعديل من اللوحة: ${line(last)}</span>
    ${rest.length ? `<details><summary>السابقة (${rest.length})</summary>${rest.map(e => `<div>${line(e)}</div>`).join('')}</details>` : ''}`;
  el.hidden = false;
}

function daysBetween(a, b) {
  return Math.round((new Date(b) - new Date(a)) / 86400000);
}
