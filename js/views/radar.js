/**
 * views/radar.js (v6.0)
 * المشهد التنفيذي — لوحة واحدة لكل المحافظ: أين يقف كل عنصر وأين الاختناقات.
 *
 *  - نبض المحافظ: شريط صحة مكدّس + مؤشرات (يحتاج انتباه · متوسط الإنجاز · تغطية الخطط)
 *  - مسارات المحافظ: بطاقة لكل عنصر (إنجاز فعلي مقابل المخطط، التأخر، المعلم القادم)
 *  - الاختناقات: ترتيب العناصر الأشد تعثراً مع أسوأ المهام المتأخرة من المخطط
 *
 * المصدر: خطط مُخطِّط بصيرة المربوطة (planner_project_id)، وإلا مراحل الورشة.
 * للقراءة فقط — الكتابة الوحيدة هي «ربط خطة» لمن يملك صلاحية التحرير.
 */

import { assessItem, summarize, todayIso, HEALTH, HEALTH_ORDER } from '../portfolio-health.js';
import { plannerUrl, PLANNER_URL, openLinkPlanModal } from '../components/planner-view.js';
import { escapeText, escapeAttr } from '../utils.js';

const UNCAT = 'uncat';
const KIND_ICON = { product: '📦', initiative: '🚀', project: '🏗' };
const KIND_LABEL = { product: 'منتج', initiative: 'مبادرة', project: 'مشروع' };
const PLAN_TTL = 60_000;

/* حالة الصفحة (تبقى بين إعادات الرسم في نفس الجلسة) */
const ui = { filter: 'all', pf: 'all' };
const planCache = { key: '', at: 0, plans: {}, loading: false, error: null };

export function renderRadar(root, store, router) {
  const items = store.allItems();
  const ids = [...new Set(items.map(i => i.planner_project_id).filter(Boolean))].sort();
  const key = ids.join('|');
  const stale = planCache.key !== key || Date.now() - planCache.at > PLAN_TTL;
  const needLoad = ids.length && stale && !planCache.loading;
  if (needLoad) { planCache.loading = true; planCache.error = null; }

  draw(root, store, router, items);
  if (needLoad) loadPlans(root, store, router, ids, key);
}

async function loadPlans(root, store, router, ids, key) {
  try {
    planCache.plans = await store.adapter.getPlans(ids);
    planCache.key = key;
    planCache.at = Date.now();
  } catch (e) {
    planCache.error = e.message || String(e);
  } finally {
    planCache.loading = false;
  }
  /* أعد الرسم فقط إن بقي المستخدم على الصفحة */
  if ((location.hash.slice(1).split('?')[0]) === 'radar' && root.isConnected) {
    draw(root, store, router, store.allItems());
  }
}

/* ─── بناء النموذج ───────────────────────────────────────────────── */
function buildRows(store, items, today) {
  return items.map(item => {
    const plan = item.planner_project_id ? planCache.plans[item.planner_project_id] : null;
    const h = assessItem(plan, store.phasesOfProject(item.id), today);
    const concept = store.conceptById(item.parent_id);
    return { item, h, concept, pfId: store.effectivePortfolioId(item) || UNCAT };
  });
}

function sortRows(rows) {
  return rows.sort((a, b) =>
    (HEALTH[a.h.health].rank - HEALTH[b.h.health].rank) ||
    (b.h.score - a.h.score) ||
    String(a.item.name).localeCompare(String(b.item.name), 'ar'));
}

/* ─── الرسم ─────────────────────────────────────────────────────── */
function draw(root, store, router, items) {
  const today = todayIso();
  const allRows = buildRows(store, items, today);

  const portfolios = [...(store.state.portfolios || [])]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const lanesAll = [...portfolios, { id: UNCAT, name_ar: 'غير مصنف', color: '#888780' }]
    .map(pf => ({ pf, rows: allRows.filter(r => String(r.pfId) === String(pf.id)) }))
    .filter(l => l.rows.length);

  const pfRows = ui.pf === 'all' ? allRows : allRows.filter(r => String(r.pfId) === ui.pf);
  const total = summarize(pfRows);
  const passes = (r) =>
    ui.filter === 'attention' ? (r.h.health === 'blocked' || r.h.health === 'risk') :
    ui.filter === 'none' ? r.h.source === 'none' : true;

  const lanes = lanesAll
    .filter(l => ui.pf === 'all' || String(l.pf.id) === ui.pf)
    .map(l => ({ ...l, sum: summarize(l.rows), shown: sortRows(l.rows.filter(passes)) }));

  const bottlenecks = pfRows
    .filter(r => r.h.health === 'blocked' || r.h.health === 'risk')
    .sort((a, b) => b.h.score - a.h.score)
    .slice(0, 8);

  const syncNote = planCache.loading ? '<span class="rd-sync is-live">جارٍ مزامنة الخطط…</span>'
    : planCache.error ? `<span class="rd-sync is-err" title="${escapeAttr(planCache.error)}">تعذّرت مزامنة الخطط · تُعرض المراحل</span>`
    : total.linked ? '<span class="rd-sync">متزامن مع المخطط</span>' : '';

  root.innerHTML = `
    <section class="rd" aria-labelledby="rd-title">
      <header class="rd-hero">
        <div class="rd-hero-text">
          <p class="rd-eyebrow">المشهد التنفيذي</p>
          <h1 class="rd-title" id="rd-title">أين تقف المحافظ اليوم</h1>
          <p class="rd-sub">${total.total} عنصر عبر ${lanesAll.length} محفظة · كما في <span class="tnum">${formatDate(today)}</span> ${syncNote}</p>
        </div>
        <div class="rd-hero-actions">
          <a class="btn" href="${PLANNER_URL}" target="_blank" rel="noopener">📋 فتح المخطط</a>
          <button class="btn" id="rd-refresh" type="button">↻ تحديث</button>
        </div>
      </header>

      ${pulseHtml(total)}

      <div class="rd-filters" role="toolbar" aria-label="تصفية العرض">
        <div class="rd-seg" role="group" aria-label="الحالة">
          ${segBtn('filter', 'all', 'الكل', total.total)}
          ${segBtn('filter', 'attention', 'يحتاج انتباه', total.attention)}
          ${segBtn('filter', 'none', 'بلا خطة', total.counts.none)}
        </div>
        <div class="rd-chips" role="group" aria-label="المحفظة">
          ${chipBtn('all', 'كل المحافظ', null)}
          ${lanesAll.map(l => chipBtn(String(l.pf.id), l.pf.name_ar, l.pf.color)).join('')}
        </div>
      </div>

      <div class="rd-grid">
        <div class="rd-lanes">
          ${lanes.length ? lanes.map(l => laneHtml(l, store)).join('') : emptyHtml('لا عناصر بعد', 'أضف منتجات ومشاريع من صفحة المحافظ لتظهر هنا.')}
        </div>
        <aside class="rd-side" aria-labelledby="rd-bn-title">
          <h2 class="rd-side-title" id="rd-bn-title">الاختناقات</h2>
          <p class="rd-side-sub">الأشد تعثراً أولاً · من مهام المخطط ومراحل الورشة</p>
          ${bottlenecks.length
            ? `<ol class="rd-bn">${bottlenecks.map((r, i) => bottleneckHtml(r, i, lanesAll)).join('')}</ol>`
            : `<div class="rd-bn-clear"><span aria-hidden="true">✓</span> لا اختناقات — كل العناصر في المسار</div>`}
        </aside>
      </div>
    </section>
  `;

  wire(root, store, router, items);
}

/* نبض المحافظ: شريط مكدّس + مؤشرات */
function pulseHtml(t) {
  const segs = HEALTH_ORDER.filter(k => t.counts[k] > 0).map(k => {
    const pct = (t.counts[k] / Math.max(1, t.total)) * 100;
    return `<span class="rd-stack-seg" data-h="${k}" style="flex-basis:${pct}%"
      title="${HEALTH[k].label}: ${t.counts[k]}"></span>`;
  }).join('');
  const legend = HEALTH_ORDER.map(k => `
    <li data-h="${k}"><span class="rd-key" data-h="${k}" aria-hidden="true"></span>
      ${HEALTH[k].label} <b class="tnum">${t.counts[k]}</b></li>`).join('');
  const coverage = t.total ? Math.round((t.linked / t.total) * 100) : 0;

  return `
    <section class="rd-pulse" aria-label="نبض المحافظ">
      <div class="rd-health">
        <div class="rd-stack" role="img" aria-label="${HEALTH_ORDER.map(k => `${HEALTH[k].label} ${t.counts[k]}`).join('، ')}">${segs || '<span class="rd-stack-seg" data-h="none" style="flex-basis:100%"></span>'}</div>
        <ul class="rd-legend">${legend}</ul>
      </div>
      <div class="rd-tiles">
        <div class="rd-tile ${t.attention ? 'is-alert' : ''}">
          <span class="rd-tile-label">يحتاج انتباه</span>
          <span class="rd-tile-value tnum">${t.attention}</span>
          <span class="rd-tile-foot">${t.counts.blocked} متعثر · ${t.counts.risk} معرّض</span>
        </div>
        <div class="rd-tile">
          <span class="rd-tile-label">متوسط الإنجاز</span>
          <span class="rd-tile-value tnum">${t.avg}<small>%</small></span>
          <span class="rd-tile-foot">للعناصر ذات الخطة أو المراحل</span>
        </div>
        <div class="rd-tile">
          <span class="rd-tile-label">تغطية المخطط</span>
          <span class="rd-tile-value tnum">${coverage}<small>%</small></span>
          <span class="rd-tile-foot">${t.linked} من ${t.total} مربوطة بخطة</span>
        </div>
      </div>
    </section>`;
}

function laneHtml(lane, store) {
  const { pf, sum, shown } = lane;
  const segs = HEALTH_ORDER.filter(k => sum.counts[k] > 0).map(k =>
    `<span class="rd-stack-seg" data-h="${k}" style="flex-basis:${(sum.counts[k] / sum.total) * 100}%"></span>`).join('');
  return `
    <section class="rd-lane" style="--pf:${escapeAttr(pf.color || '#888780')}" aria-label="${escapeAttr(pf.name_ar)}">
      <header class="rd-lane-head">
        <span class="rd-lane-dot" aria-hidden="true"></span>
        <h2 class="rd-lane-name">${escapeText(pf.name_ar)}</h2>
        <span class="rd-lane-meta tnum">${sum.total} عنصر · ${sum.avg}% إنجاز</span>
        ${sum.attention ? `<span class="rd-lane-alert tnum">${sum.attention} يحتاج انتباه</span>` : ''}
        <span class="rd-stack rd-stack-sm" aria-hidden="true">${segs}</span>
      </header>
      ${shown.length
        ? `<div class="rd-cards">${shown.map(r => cardHtml(r, store)).join('')}</div>`
        : '<div class="rd-lane-empty">لا عناصر تطابق التصفية في هذه المحفظة</div>'}
    </section>`;
}

function cardHtml(r, store) {
  const { item, h, concept } = r;
  const canLink = store.canWrite && !store.isProposer;
  const href = detailHref(item, r);
  const slip = h.source === 'none' ? ''
    : h.maxLate ? `<span class="rd-slip is-late">متأخر ${h.maxLate} يوماً</span>`
    : h.variance <= -10 ? `<span class="rd-slip is-late">خلف الخطة ${Math.abs(h.variance)} نقطة</span>`
    : h.health === 'done' ? '<span class="rd-slip">أُنجز</span>'
    : '<span class="rd-slip is-ok">في الموعد</span>';

  const progress = h.source === 'none' ? `
      <div class="rd-nodata">
        ${item.planner_project_id
          ? (planCache.loading ? 'جارٍ تحميل الخطة المربوطة…' : 'الخطة المربوطة فارغة أو غير متاحة')
          : 'لا خطة ولا مراحل بعد'}
        ${canLink && !item.planner_project_id ? `<button class="rd-link-btn" type="button" data-link="${escapeAttr(item.id)}">🔗 ربط خطة</button>` : ''}
      </div>` : `
      <div class="rd-bar" role="img" aria-label="الإنجاز الفعلي ${h.actual}% مقابل المخطط ${h.planned}%">
        <span class="rd-bar-fill" style="width:${h.actual}%"></span>
        <span class="rd-bar-plan" style="inset-inline-start:${h.planned}%" title="المخطط حتى اليوم: ${h.planned}%"></span>
      </div>
      <div class="rd-card-stats">
        <span><b class="tnum">${h.actual}%</b> فعلي</span>
        <span class="rd-muted tnum">${h.planned}% مخطط</span>
        ${slip}
      </div>`;

  const source = h.source === 'plan'
    ? `<a class="rd-src is-plan" href="${plannerUrl(item.planner_project_id)}" target="_blank" rel="noopener" title="فتح الخطة في المخطط">📋 ${h.taskCount} مهمة</a>`
    : h.source === 'phases' ? `<span class="rd-src">${h.taskCount} مراحل</span>` : '';

  return `
    <article class="rd-card" data-h="${h.health}">
      <a class="rd-card-hit" href="${href}" aria-label="${escapeAttr(item.name)}: ${HEALTH[h.health].label}"></a>
      <div class="rd-card-top">
        <span class="rd-kind" title="${KIND_LABEL[item._kind]}" aria-hidden="true">${KIND_ICON[item._kind] || '•'}</span>
        <h3 class="rd-card-name">${escapeText(item.name)}</h3>
        ${pillHtml(h.health)}
      </div>
      ${concept ? `<div class="rd-card-concept">${escapeText(concept.name)}</div>` : ''}
      ${progress}
      ${(h.nextMilestone || source) ? `
      <div class="rd-card-foot">
        ${h.nextMilestone ? `<span class="rd-mile" title="المعلم القادم">◆ ${escapeText(h.nextMilestone.name)} · <span class="tnum">${formatDate(h.nextMilestone.date)}</span></span>` : '<span></span>'}
        ${source}
      </div>` : ''}
    </article>`;
}

function bottleneckHtml(r, i, lanes) {
  const { item, h } = r;
  const pf = lanes.find(l => String(l.pf.id) === String(r.pfId))?.pf;
  const worst = h.late.slice(0, 2).map(t => `
    <li class="${t.critical ? 'is-crit' : ''}">
      ${t.critical ? '<span class="rd-crit">حرجة</span>' : ''}
      ${t.wbs ? `<span class="rd-wbs tnum">${escapeText(t.wbs)}</span>` : ''}
      <span class="rd-task">${escapeText(t.name)}</span>
      <span class="rd-late tnum">+${t.daysLate} يوم</span>
    </li>`).join('');
  return `
    <li class="rd-bn-item" data-h="${h.health}">
      <div class="rd-bn-head">
        <span class="rd-bn-rank tnum">${i + 1}</span>
        <a class="rd-bn-name" href="${detailHref(item, r)}">${escapeText(item.name)}</a>
        ${pillHtml(h.health)}
      </div>
      <div class="rd-bn-pf" style="--pf:${escapeAttr(pf?.color || '#888780')}">${escapeText(pf?.name_ar || 'غير مصنف')}</div>
      ${h.reasons.length ? `<p class="rd-bn-why">${h.reasons.map(escapeText).join(' · ')}</p>` : ''}
      ${worst ? `<ul class="rd-bn-tasks">${worst}</ul>` : ''}
      ${h.source === 'plan' ? `<a class="rd-bn-open" href="${plannerUrl(item.planner_project_id)}" target="_blank" rel="noopener">فتح الخطة في المخطط ↗</a>` : ''}
    </li>`;
}

function pillHtml(k) {
  return `<span class="rd-pill" data-h="${k}"><span aria-hidden="true">${HEALTH[k].icon}</span> ${HEALTH[k].label}</span>`;
}

function segBtn(group, value, label, count) {
  const on = ui[group] === value;
  return `<button type="button" class="rd-seg-btn" data-${group}="${value}" aria-pressed="${on}">${label} <span class="tnum">${count}</span></button>`;
}

function chipBtn(value, label, color) {
  const on = ui.pf === value;
  return `<button type="button" class="rd-chip" data-pf="${escapeAttr(value)}" aria-pressed="${on}"
    ${color ? `style="--pf:${escapeAttr(color)}"` : ''}>${color ? '<span class="rd-chip-dot" aria-hidden="true"></span>' : ''}${escapeText(label)}</button>`;
}

function emptyHtml(title, desc) {
  return `<div class="empty-state"><div class="icon">🧭</div><div class="title">${title}</div><div class="desc">${desc}</div></div>`;
}

/* المشاريع والمبادرات لها صفحة تفاصيل؛ المنتج يفتح محفظته مركّزة على مفهومه */
function detailHref(item, r) {
  if (item._kind === 'project' || item._kind === 'initiative') return `#project?id=${encodeURIComponent(item.id)}`;
  const pf = r.pfId === UNCAT ? UNCAT : r.pfId;
  return `#portfolio?pf=${encodeURIComponent(pf)}${item.parent_id ? `&focus=${encodeURIComponent(item.parent_id)}` : ''}`;
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso + 'T00:00:00').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short' });
  } catch { return iso; }
}

/* ─── التفاعل ───────────────────────────────────────────────────── */
function wire(root, store, router, items) {
  const redraw = () => draw(root, store, router, items);
  root.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => {
    ui.filter = b.dataset.filter; redraw();
  }));
  root.querySelectorAll('[data-pf]').forEach(b => b.addEventListener('click', () => {
    ui.pf = b.dataset.pf; redraw();
  }));
  root.querySelector('#rd-refresh')?.addEventListener('click', () => {
    planCache.key = '';
    renderRadar(root, store, router);
  });
  root.querySelectorAll('[data-link]').forEach(b => b.addEventListener('click', (e) => {
    e.preventDefault();
    const item = items.find(i => String(i.id) === b.dataset.link);
    if (!item) return;
    openLinkPlanModal(store, item, () => {
      /* حدّث نسخة الحالة الأصلية كي تبقى الصفحة متسقة */
      const arr = store.state[{ product: 'products', initiative: 'initiatives', project: 'projects' }[item._kind]] || [];
      const src = arr.find(x => String(x.id) === String(item.id));
      if (src) src.planner_project_id = item.planner_project_id;
      planCache.key = '';
      renderRadar(root, store, router);
    });
  }));
}
