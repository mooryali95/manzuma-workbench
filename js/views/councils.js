import { resolveHome } from '../hierarchy-model.js';
import { workBadgesHtml } from '../components/work-badges.js';
/**
 * views/councils.js  (v6.1)
 * صفحة المجالس: المستوى الأعلى فوق كل المجالس التنفيذية.
 *  - مؤشرات موحّدة عبر كل المجالس (محفظة المحافظ)
 *  - بطاقة لكل مجلس: الإنجاز، الحجم، الصحة، توزيع المحافظ
 *  - أبرز المخاطر عبر المجالس (العناصر ذات المراحل المتأخرة)
 * الدخول لمجلس يبدّل نطاق التطبيق كله إليه (الشجرة، المحافظ، الورشة).
 */

import { groupByEntity } from '../entity-group-model.js';   /* S3 */
import { entityGroupsHtml, isOwnerOf, atTopLevel } from '../components/entity-groups.js';
import { resolveKind, kindList } from '../kind-model.js';
import { ownStatus, STATUS_LABEL } from '../lifecycle-model.js';
import { openForm } from '../components/modal.js';
import { toastSuccess, toastError } from '../components/toast.js';
import { uid } from '../models.js';
import { escapeText, escapeAttr } from '../utils.js';
import { followUp } from '../decisions-model.js';
import { delayRollup, scopeHealth, latePhases } from '../metrics.js';
import { finalStage } from '../orbit-config.js';
import { buildOrbit, verdict, planSignals, daysAr, countAr, isLate } from '../orbit-model.js';
import { verdictFn } from '../health-model.js';
import { renderFilterPanel } from '../components/filter-panel.js';
import { getFilter, syncFilter, saveFilter, pageFilterParams, sortCouncils, textMatch } from '../filter-model.js';
import { todayISO } from '../tasks-model.js';
import { dualDate, riyadhToday } from '../dates.js';
import { rollupProgress, progressOf, storeCtx, coverageText, pctText } from '../progress-model.js';   /* v6.58 RC-01 */
import { count } from '../ar.js';
import { openObjectSheet } from '../components/object-sheet.js';
import { wireReorderList, reorderAuth } from '../components/reorder.js';   /* v6.65 */
import { nextOrder, canReorder } from '../order-model.js';   /* v6.62: ⚙ المجلس ← ورقة الإجراءات */
import { incomingCouncilCounts, linksOn } from '../links-model.js';   /* S-2 */
import { seatsOf, seatSummary, seatsOn } from '../seats-model.js';   /* U3 */
import { reqsOn, reqsOf, reqSummary, progressLine } from '../reqs-model.js';   /* U4 */
import { seatArcSvg } from '../components/seat-arc.js';
import { prefs } from '../prefs.js';
import { currentScope, scopeCouncilIds, councilInScope } from '../scope.js';   /* النطاق أعلى اليمين */

const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const today = () => riyadhToday();   /* v6.58: يوم الرياض لا يوم الجهاز */
const cnFilter = getFilter('councils');   /* v6.14 */
let cnSort = prefs.get('cn_sort') || 'risk';

const COLORS = [
  { value:'#8B6914', label:'ذهبي' },  { value:'#085041', label:'أخضر' },
  { value:'#3C3489', label:'بنفسجي' }, { value:'#8A2C2C', label:'عنابي' },
  { value:'#1F4E79', label:'أزرق' },  { value:'#4A4640', label:'رمادي' }
];
const ICONS = ['🏛','🎯','📣','💼','🧭','⚙','🌱','🛡','📈','🤝'];

/* ─── الحسابات ───────────────────────────────────────────────────── */
function councilStats(store, council, pfId) {
  const s = { ...store.scopeFor(council.id) };
  if (pfId) {
    s.portfolios = (s.portfolios || []).filter(p => String(p.id) === String(pfId));
    for (const tb of ITEM_TABLES) s[tb] = (s[tb] || []).filter(it => resolveHome(it, store.full).portfolioId === String(pfId));
    s.concepts = (s.concepts || []).filter(c => String(c.portfolio_id) === String(pfId));
  }
  const t = today();
  const phasesBy = new Map();
  for (const p of s.project_phases || []) {
    const k = String(p.item_id);
    (phasesBy.get(k) || phasesBy.set(k, []).get(k)).push(p);
  }
  const items = ITEM_TABLES.flatMap(tb =>
    (s[tb] || []).filter(i => i.is_active !== false).map(i => ({ ...i, _tb: tb })));
  /* v6.58 (L-02/L-13): الإنجاز من progressOf الموحّدة (الأعمال فقط، موزوناً بالمدة، وما بلا خطة خارج المقام) */
  const ctx = storeCtx(store, t);
  const roll = rollupProgress(items, ctx);
  let overdue = 0, blocked = 0, done = 0;
  const risks = [];
  for (const it of items) {
    const ph = phasesBy.get(String(it.id)) || [];
    /* v6.69 (PMO-3): الموقوف لا يُعدّ في التأخر والتعثّر والمخاطر (كالمدار) */
    if (!ph.length || store.life?.isPaused?.(it._tb, it)) continue;
    const prog = progressOf(it, ctx).pct;
    const late = latePhases(ph, t).length;   /* v6.75: من metrics.js */
    overdue += late;
    if (ph.some(p => p.status === 'blocked')) blocked++;
    if (ph.every(p => p.status === 'completed')) done++;
    if (late) risks.push({ item: it, late, prog, council });
  }
  /* v6.7: ما ينتظر المجلس في اجتماعه */
  const pending = items.filter(i => (i._tb === 'projects' || i._tb === 'initiatives') && String(i.orbit_decision || '').trim()).length;
  /* v6.69 (PMO-4): تكليفات الأعمال الحية فقط، كالمدار والموجز */
  const fu = followUp(s.decisions || [], items.map(i => i.id));
  const pfs = (s.portfolios || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const pfCount = (pf) => (s.concepts || []).filter(c => String(c.portfolio_id) === String(pf.id) && c.is_active !== false).length;
  return {
    portfolios: pfs.map(pf => ({ pf, n: pfCount(pf) })),
    concepts: (s.concepts || []).filter(c => c.is_active !== false).length,
    products: (s.products || []).filter(i => i.is_active !== false).length,
    initiatives: (s.initiatives || []).filter(i => i.is_active !== false).length,
    projects: (s.projects || []).filter(i => i.is_active !== false).length,
    items: items.length,
    avg: roll.pct ?? 0, pct: roll.pct, coverage: roll.coverage, all: items,
    tracked: roll.coverage.withPlan, overdue, blocked, done, risks,
    pending, actionsOpen: fu.open.length, actionsLate: fu.overdue
  };
}

/* v6.75 (DM-01/DM-02): صحة المجلس وعدّاد تأخره من metrics.js — العدّاد نفسه في المدار والموجز */
const health = (st) => scopeHealth({ late: st.late || 0, blocked: st.blocked, overWip: st.overWip, tracked: st.tracked });

/* ─── الرسم (v6.14: لوحة قيادة) ─────────────────────────────────
   الترتيب من السؤال إلى التفصيل: جملة الحكم ← ما يحتاج انتباهك الآن
   ← أربعة مؤشرات ← المجالس (فلترة وترتيب) ← أبرز المخاطر. */
export function renderCouncils(root, store, router) {
  syncFilter('councils');   /* الفلاتر من الرابط (fq/fs_/ff) */
  const scope = currentScope(store);
  const scopeIds = scopeCouncilIds(store, scope);
  const scoped = scopeIds.length > 0;
  const councils = scoped ? store.councils.filter(c => councilInScope(store, c.id, scopeIds)) : store.councils;
  const isOwner = !store.auth || store.auth.isOwner;
  const om = buildOrbit(store, { type: 'all', councilIds: councils.map(c => c.id), portfolioId: scope.pfId }, Date.now(), null, { verdictOf: verdictFn(store) });   /* L1: «متأخر» من الحكم الموحّد */
  const orbitBy = new Map(om.sectors.map(sc => [sc.id, sc]));
  const rows = councils.map(c => {
    const st = councilStats(store, c, scope.pfId);
    const sec = orbitBy.get(c.id);
    const its = om.items.filter(i => i.council?.id === c.id);
    st.open = sec?.open || 0; st.wip = sec?.wip || 0; st.overWip = !!sec && sec.open > sec.wip;
    st.decisions = its.filter(i => i.decision).length;
    st.critical = its.reduce((a, i) => a + (i.criticalLate || 0), 0);
    st.late = delayRollup(its, { finalStage: finalStage() }).late;
    return { c, st, h: health(st) };
  });
  const sum = (k) => rows.reduce((a, r) => a + r.st[k], 0);
  /* v6.58: إنجاز الكل من الدالة نفسها على كل الأعمال (لا متوسط المتوسطات) */
  const rollAll = rollupProgress(rows.flatMap(r => r.st.all), storeCtx(store, today()));
  const avgAll = pctText(rollAll);
  const canWrite = store.canWrite && store.councilsEnabled;

  /* ما يحتاج انتباهك: كل بطاقة تفتح مكانها بالفلتر المناسب */
  const t0 = todayISO();
  const myOpen = store.tasksEnabled ? store.tasks.filter(t => !t.done && t.link_level) : [];
  const myLate = myOpen.filter(t => t.due_date && t.due_date < t0).length;
  const myToday = myOpen.filter(t => t.due_date === t0).length;
  const critical = sum('critical');
  const attention = [
    { key: 'decision', n: om.decisions.length, label: isOwner ? 'قرارات تنتظرك' : 'قرارات تنتظر منظومة قيمة', tone: 'decision',
      sub: om.decisions.length ? `أقدمها منذ ${daysAr(om.decisions[0].decisionDays)}` : 'لا قرارات معلّقة', go: 'orbit' },
    { key: 'late', n: om.late, label: 'متأخرة عن خطتها', tone: 'danger',
      sub: om.late ? `منها «${trimText((om.items.find(isLate) || {}).name || '', 26)}»` : (om.noPlan ? `${count(om.noPlan, 'work')} بلا خطة: لا حكم بالتأخير` : 'كل الأعمال في مسار خططها'), go: 'roadmap' },
    { key: 'critical', n: critical, label: 'مهام حرجة متأخرة في الخطط', tone: 'danger',
      sub: critical ? 'على المسار الحرج في المخطِّط' : (store.planSignals || !store.adapter.getPlans ? 'المسار الحرج سليم' : 'جارٍ قراءة الخطط…'), go: 'orbit' },
    ...(store.tasksEnabled ? [{ key: 'tasks', n: myLate + myToday, label: 'مهامي اليوم والمتأخرة', tone: myLate ? 'danger' : 'warn',
      sub: myLate ? `${myLate} متأخرة · ${myToday} اليوم` : (myToday ? `${myToday} لليوم` : 'لا شيء لليوم'), go: 'tasks' }] : [])
  ];

  const fpred = (r) => textMatch(cnFilter.q, r.c.name_ar, r.c.description_ar)
    && (!cnFilter.sets.health?.length || cnFilter.sets.health.includes(r.h.key));
  const visible = sortCouncils(rows.filter(fpred), cnSort);
  /* v6.65: مقبض الترتيب للكاتب في فرز «الترتيب» وبلا تصفية (الترتيب يخص القائمة كاملة) */
  const orderable = canWrite && cnSort === 'order' && !scoped && visible.length === rows.length && visible.length > 1 && canReorder(reorderAuth(store), 'councils').ok;
  const visIds = new Set(visible.map(r => r.c.id));
  const risks = rows.filter(r => visIds.has(r.c.id)).flatMap(r => r.st.risks)
    .sort((a, b) => b.late - a.late || a.prog - b.prog).slice(0, 8);
  const dateStr = dualDate(new Date(), { weekday: true, year: false });

  root.innerHTML = `
    <section class="db-hero">
      <div class="db-hero-text">
        <p class="db-date">${escapeText(dateStr)}</p>
        <h2 class="cn-title">المجالس التنفيذية</h2>
        <p class="db-verdict" role="status">${escapeText(verdict(om, isOwner))}</p>
      </div>
      <div class="db-hero-actions">
        <a class="btn sm" href="#orbit">🪐 المدار</a>
        ${canWrite && isOwner ? '<button class="btn sm primary" id="cn-add">+ مجلس جديد</button>' : ''}
      </div>
    </section>

    <section class="db-attn" aria-label="يحتاج انتباهك الآن">
      ${attention.map(a => `
        <button class="db-tile ${a.n ? 't-' + a.tone : 'calm'}" data-go="${a.go}" data-flag="${a.key}">
          <span class="db-tile-n tnum">${a.n ? a.n : '✓'}</span>
          <span class="db-tile-l">${escapeText(a.label)}</span>
          <span class="db-tile-s">${escapeText(a.sub)}</span>
        </button>`).join('')}
    </section>

    <section class="kpi-strip cn-kpis db-kpis">
      ${kpi('مبادرات مفتوحة', sum('open'))}
      ${kpi(`متوسط الإنجاز (${coverageText(rollAll.coverage)})`, avgAll)}
      ${kpi('مراحل متأخرة', sum('overdue'), sum('overdue') ? 'danger' : '')}
      ${kpi('تجاوز حدّ العمل', rows.filter(r => r.st.overWip).length, rows.some(r => r.st.overWip) ? 'danger' : '')}
    </section>
    <p class="db-structure tnum">
      <span><b>${councils.length}</b> مجالس</span><span><b>${rows.reduce((a, r) => a + r.st.portfolios.length, 0)}</b> محافظ</span>
      <span><b>${sum('concepts')}</b> مفاهيم</span><span><b>${sum('products')}</b> منتجات</span>
      <span><b>${sum('initiatives')}</b> مبادرات</span><span><b>${sum('projects')}</b> مشاريع</span>
    </p>
    ${scoped && scope.label?.text ? `<p class="cn-note">ضمن النطاق: ${escapeText(String(scope.label.text).replace(/^●\s*/, ''))}</p>` : ''}

    <section class="db-section">
      <header class="db-sec-head">
        <h3 class="cn-h3">المجالس</h3>
        <div class="db-sort" role="group" aria-label="الترتيب">
          ${[['risk', 'الأشد أولاً'], ['progress', 'الإنجاز'], ['name', 'الاسم'], ['order', 'الترتيب']].map(([k, l]) =>
            `<button class="db-sort-btn${cnSort === k ? ' on' : ''}" data-sort="${k}" aria-pressed="${cnSort === k}">${l}</button>`).join('')}
        </div>
      </header>
      ${councils.length > 3 ? '<div id="cn-filters"></div>' : ''}
      <div class="cn-grid">
        ${groupedCards(store, visible, canWrite, orderable)
          || '<div class="cn-empty idle">لا مجالس تطابق الفلاتر.</div>'}
      </div>
    </section>

    ${archivedCouncilsHtml(store, canWrite)}
    ${!store.councilsEnabled ? `
      <p class="cn-note">لإضافة مجالس جديدة طبّق ترحيل قاعدة البيانات <code>supabase/migrations/v6_1_councils.sql</code> مرة واحدة.</p>` : ''}

    <section class="cn-risks">
      <h3 class="cn-h3">أبرز المخاطر${visible.length < rows.length ? ' في المجالس المعروضة' : ' عبر المجالس'}</h3>
      ${risks.length ? `<div class="cn-risk-list">${risks.map(r => riskHtml(r, store.full)).join('')}</div>`
        : '<div class="cn-empty">لا مراحل متأخرة ✓</div>'}
    </section>
  `;

  const host = root.querySelector('#cn-filters');
  if (host) {
    const cnt = (k) => rows.filter(r => r.h.key === k).length;
    renderFilterPanel(host, { id: 'councils', state: cnFilter,
      search: councils.length > 5 ? { placeholder: 'ابحث باسم المجلس…' } : null,
      flags: [],
      groups: [{ key: 'health', label: 'الحالة', options: [
        { value: 'danger', label: 'يحتاج تدخل', count: cnt('danger') },
        { value: 'warn', label: 'تحت المراقبة', count: cnt('warn') },
        { value: 'good', label: 'على المسار', count: cnt('good') },
        { value: 'idle', label: 'بلا خطة زمنية', count: cnt('idle') }].filter(o => o.count) }],
      onChange: (st) => { saveFilter('councils', st); renderCouncils(root, store, router); }
    }).setCount(visible.length, rows.length, 'مجلس');
  }
  if (orderable) wireReorderList(root.querySelector('.cn-grid'), { store, table: 'councils', rows: store.councils.filter(c => !c._virtual),
    onDone: () => renderCouncils(root, store, router) });
  root.querySelectorAll('[data-sort]').forEach(b => b.addEventListener('click', () => {
    cnSort = b.dataset.sort;
    prefs.set('cn_sort', cnSort);
    renderCouncils(root, store, router);
  }));
  root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.go === 'tasks') {
      return router.navigate('tasks', pageFilterParams({ sets: { due: ['overdue', 'today'] } }));
    }
    /* يفتح المدار مفلتراً على السؤال نفسه */
    router.navigate('orbit', pageFilterParams({ flags: { [b.dataset.flag]: true } }));
  }));

  /* إشارات الخطط (المهام الحرجة) تُجلب مرة في الخلفية ثم يُعاد الرسم */
  store.loadPlanSignals(planSignals).then(fresh => {
    if (fresh && root.isConnected && root.querySelector('.db-attn') && (location.hash || '#councils').startsWith('#councils')) {
      renderCouncils(root, store, router);
    }
  });

  /* فتح المجلس يبقي تبويب المجالس ومقاعده ومتطلباته. */
  const enter = (id, view = 'council') => {
    store.setCouncil(id);
    if (view === 'admin') return router.navigate('admin', { tab: 'structure', c: id });   /* v6.65 */
    if (view !== 'council') return router.navigate(view);
    router.navigate('councils', { f_c: id });
  };
  root.querySelectorAll('[data-enter]').forEach(el =>
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-enter]') !== el || e.target.closest('[data-edit],[data-sheet],a')) return;
      enter(el.dataset.enter, el.dataset.view || 'council');
    }));
  root.querySelectorAll('.cn-card').forEach(el =>
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target === el) enter(el.dataset.enter);
    }));
  root.querySelectorAll('[data-risk]').forEach(el =>
    el.addEventListener('click', () => {
      store.setCouncil(el.dataset.council);
      if (el.dataset.tb) router.navigate('item', { id: el.dataset.risk });
      else enter(el.dataset.council);
    }));
  root.querySelectorAll('[data-meeting]').forEach(el =>
    el.addEventListener('click', (e) => { e.stopPropagation(); router.navigate('meeting', { c: el.dataset.meeting }); }));
  root.querySelector('#cn-add')?.addEventListener('click', () => councilForm(store, router));
  root.querySelectorAll('[data-edit]').forEach(el =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const c = councils.find(x => x.id === el.dataset.edit);
      if (c) councilForm(store, router, c);
    }));
  /* v6.62: ⚙ المجلس يفتح ورقة الإجراءات (الحذف للمالك عبر أثر الإجراء) */
  root.querySelectorAll('[data-sheet]').forEach(el =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openObjectSheet({ store, router, kind: 'council', id: el.dataset.sheet, anchor: el, onDone: () => router.refresh() });
    }));
}

/* v6.64: المجالس المؤرشفة خارج اللوحة؛ تظهر هنا بشارتها وتُستعاد أو تُحذف من ورقة إجراءاتها */
function archivedCouncilsHtml(store, canWrite) {
  const list = (store.allCouncils || []).filter(c => ownStatus(c) === 'archived');
  if (!list.length) return '';
  return `<section class="cn-archived">
      <h3 class="cn-h3">المجالس المؤرشفة <i class="hub-n tnum">${list.length}</i></h3>
      <ul class="cn-arch-list">${list.map(c => `<li class="cn-arch-row">
        <span>${escapeText(c.icon || '🏛')} ${escapeText(c.name_ar || c.id)} <span class="badge-archived">مؤرشف</span></span>
        ${canWrite ? `<button class="btn-icon sm" type="button" data-sheet="${escapeAttr(c.id)}" aria-haspopup="menu" aria-label="إدارة «${escapeAttr(c.name_ar)}»" title="إدارة…">⚙</button>` : ''}
      </li>`).join('')}</ul>
    </section>`;
}

const trimText = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

function kpi(label, value, tone = '') {
  return `<div class="kpi ${tone}"><div class="kpi-label">${escapeText(label)}</div><div class="kpi-value tnum">${escapeText(String(value))}</div></div>`;
}

/* v6.71: شارة نوع المجلس (من القائمة المُدارة) */
function kindChip(store, c) {
  const kid = resolveKind('council', c, { kinds: store.councilKinds || [] });
  const k = kid ? kindList('council', store.councilKinds).find(x => String(x.id) === kid) : null;
  return k ? ` <span class="kind-chip" data-kind="${escapeAttr(k.id)}">${k.color ? `<i class="kind-${escapeAttr(k.color)}" aria-hidden="true"></i>` : ''}${escapeText(k.label_ar)}</span>` : '';
}
/* v6.71: المجالس تحت رؤوس كياناتها (رابط «بيت الكيان») */
function groupedCards(store, visible, canWrite, orderable) {
  const linked = linksOn(store) ? incomingCouncilCounts(store.full) : new Map();
  const card = ({ c, st, h }) => cardHtml(c, st, store, canWrite, h, orderable, linked.get(String(c.id)));
  /* S3 (R2): في «منظومة قيمة» الكيان ثم نوع المجلس (تأسيسي ← تنفيذي ← أمناء ← المخصص)، و«بلا كيان» آخراً؛ داخل كيان بلا تجميع */
  if (!store.orgsEnabled || !store.orgs.length || orderable || !atTopLevel(store)) return visible.map(card).join('');
  const groups = groupByEntity(visible, r => r.c.id, store.full, { kindType: 'council' });
  return entityGroupsHtml(groups, (rows) => rows.map(card).join(''), { isOwner: isOwnerOf(store), orgTag: 'h4', kindTag: 'h5', cls: 'cn-eg' });
}
function cardHtml(c, st, store, canWrite, h = health(st), orderable = false, linked = 0) {
  const color = c.color || '#8B6914';
  const R = 22, C = 2 * Math.PI * R;
  const current = c.id === store.councilId;
  const totalPf = st.portfolios.reduce((a, p) => a + p.n, 0) || 1;
  return `
    <article class="cn-card${current ? ' current' : ''}"
      data-enter="${escapeAttr(c.id)}"${orderable ? ` data-order-key="${escapeAttr(c.id)}"` : ''} style="--cn:${escapeAttr(color)}">
      <header class="cn-card-head">${orderable ? '<span class="order-slot"></span>' : ''}
        <span class="cn-icon">${escapeText(c.icon || '🏛')}</span>
        <div class="cn-name-wrap">
          <h3 class="cn-name">${escapeText(c.name_ar)}${ownStatus(c) === 'paused' ? ` <span class="badge-paused">${STATUS_LABEL.paused}</span>` : ''}${kindChip(store, c)}</h3>
          ${c.description_ar ? `<p class="cn-desc">${escapeText(c.description_ar)}</p>` : ''}
          ${(() => { const n = linked;
            return n ? `<p class="cn-desc" data-linked-n="${n}" title="أعمال موطنها في مكان آخر وتعمل لهذا المجلس">🔗 ${n} ${n === 1 ? 'عمل مرتبط' : 'أعمال مرتبطة'} من خارجه</p>` : ''; })()}
        </div>
        <div class="cn-ring" title="متوسط الإنجاز · ${coverageText(st.coverage)}">
          <svg viewBox="0 0 56 56" width="56" height="56">
            <circle cx="28" cy="28" r="${R}" class="cn-ring-bg"/>
            <circle cx="28" cy="28" r="${R}" class="cn-ring-fg"
              stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - st.avg / 100)).toFixed(1)}"/>
          </svg>
          <span class="tnum">${pctText(st)}</span>
        </div>
      </header>

      ${seatsOn(store) && !c._virtual ? (() => { const seats = seatsOf(store.full, c), S = seatSummary(seats);
        return `<a class="cn-seats" data-seats href="#seats?council=${escapeAttr(encodeURIComponent(c.id))}" data-v="${S.verdict.key}" title="مقاعد المجلس">
          ${seatArcSvg(seats, { label: c.name_ar })}<span class="cn-seats-t"><b>${escapeText(S.verdict.ar)}</b><span class="tnum">${escapeText(S.line)}</span></span></a>`; })() : ''}
      ${reqsOn(store) && !c._virtual ? (() => { const R = reqSummary(reqsOf(store.full, c, riyadhToday()));
        const line = progressLine(seatsOn(store) ? seatSummary(seatsOf(store.full, c)) : null, R);
        return line ? `<a class="cn-reqs tnum" data-reqs href="#reqs?council=${escapeAttr(encodeURIComponent(c.id))}"${R.overdue ? ' data-late="1"' : ''}>${escapeText(line)}</a>` : ''; })() : ''}

      <div class="cn-stats">
        <span class="tnum">${count(st.portfolios.length, 'portfolio')}</span>
        <span class="tnum">${count(st.concepts, 'concept')}</span>
        <span class="tnum">${count(st.projects, 'project')}</span>
        <span class="tnum">${count(st.initiatives, 'initiative')}</span>
        <span class="tnum">${count(st.products, 'product')}</span>
        <span class="tnum" title="ما بلا خطة ولا مراحل خارج متوسط الإنجاز">${coverageText(st.coverage)}</span>
      </div>

      <div class="cn-flow">
        <span class="cn-wip${st.overWip ? ' over' : ''}" title="المبادرات المفتوحة مقابل حدّ العمل الجاري">
          <i style="width:${st.wip ? Math.min(100, Math.round(st.open / st.wip * 100)) : 0}%"></i></span>
        <span class="tnum"><b>${st.open}</b>/${st.wip || '—'} مفتوحة</span>
        ${st.decisions ? `<span class="cn-dec tnum">${count(st.decisions, 'decision')}</span>` : ''}
        ${st.critical ? `<span class="cn-crit tnum">${st.critical} حرجة متأخرة</span>` : ''}
      </div>

      ${st.portfolios.length ? `
        <div class="cn-pfbar" aria-label="توزيع المفاهيم على المحافظ">
          ${st.portfolios.map(({ pf, n }) => n ? `<i style="flex:${n / totalPf};background:${escapeAttr(pf.color || color)}" title="${escapeAttr(pf.name_ar)}: ${n}"></i>` : '').join('')}
        </div>` : '<div class="cn-pfbar empty"></div>'}

      ${st.pending || st.actionsOpen ? `
        <div class="cn-agenda">
          ${st.pending ? `<span class="cn-ag decision">${countAr(st.pending, ['قرار ينتظر', 'قراران ينتظران', 'قرارات تنتظر', 'قراراً ينتظر'])}</span>` : ''}
          ${st.actionsOpen ? `<span class="cn-ag${st.actionsLate ? ' late' : ''}">${countAr(st.actionsOpen, ['تكليف مفتوح', 'تكليفان مفتوحان', 'تكليفات مفتوحة', 'تكليفاً مفتوحاً'])}${st.actionsLate ? ` · ${st.actionsOpen === 1 ? 'متأخر' : countAr(st.actionsLate, ['واحد متأخر', 'اثنان متأخران', 'متأخرة', 'متأخراً'])}` : ''}</span>` : ''}
          <button class="btn sm" data-meeting="${escapeAttr(c.id)}">▶ اجتماع</button>
        </div>` : ''}

      <footer class="cn-foot">
        <span class="cn-health ${h.key}">${h.label}${st.late ? ` · ${st.late} متأخرة` : ''}</span>
        <span class="cn-actions">
          ${current ? '<span class="cn-current">المجلس الحالي</span>' : ''}
          ${canWrite && !c._virtual ? `<button class="btn-icon sm" data-edit="${escapeAttr(c.id)}" aria-label="تعديل المجلس" title="تعديل">✎</button>` : ''}
          ${canWrite && !c._virtual ? `<button class="btn-icon sm" type="button" data-sheet="${escapeAttr(c.id)}" aria-haspopup="menu" aria-label="إدارة «${escapeAttr(c.name_ar)}»" title="إدارة…">⚙</button>` : ''}
          <button class="btn sm" data-enter="${escapeAttr(c.id)}" data-view="admin">المحافظ</button>
          <button class="btn sm primary" data-enter="${escapeAttr(c.id)}">دخول ←</button>
        </span>
      </footer>
    </article>`;
}

function riskHtml(r, full) {
  return `
    <div class="cn-risk-entry"><button class="cn-risk" data-risk="${escapeAttr(r.item.id)}" data-tb="${r.item._tb}" data-council="${escapeAttr(r.council.id)}">
      <span class="cn-risk-council" style="--cn:${escapeAttr(r.council.color || '#8B6914')}">${escapeText(r.council.icon || '🏛')} ${escapeText(r.council.name_ar)}</span>
      <span class="cn-risk-name">${escapeText(r.item.name || r.item.name_ar || '')}</span>
      <span class="cn-risk-meta tnum">${r.prog}% · <b>${r.late} متأخرة</b></span>
    </button>${workBadgesHtml(full, r.item)}</div>`;
}

export function councilForm(store, router, c = null, orgId = currentScope(store).orgId, onCreated) {
  const place = c ? c.org_id || '__general' : orgId || '';
  openForm({
    title: c ? `تعديل «${c.name_ar}»` : 'مجلس تنفيذي جديد',
    confirmLabel: c ? 'حفظ' : 'إنشاء',
    fields: [
      { name:'name_ar', label:'اسم المجلس', required:true, value:c?.name_ar || '', placeholder:'مثل: المجلس التنفيذي لمهر' },
      { name:'description_ar', label:'الوصف', type:'textarea', value:c?.description_ar || '' },
      { name:'icon', label:'الأيقونة', type:'select', value:c?.icon || '🏛', options:ICONS },
      { name:'color', label:'اللون', type:'select', value:c?.color || COLORS[0].value, options:COLORS },
      { name:'wip_limit', label:'حدّ العمل الجاري (أقصى عدد مبادرات مفتوحة)', type:'number', min:1, max:30,
        value:c?.wip_limit ?? 5, help:'تجاوزه يحمّر طرف المجلس في طوق المدار' },
      /* v6.71: الكيان ونوع المجلس (للمالك؛ القوائم من الإدارة) */
      ...(store.orgsEnabled && (!store.auth || store.auth.isOwner) ? [
        ...(store.full.features?.councilSeats ? [{ name:'seat_count', label:'عدد المقاعد', type:'number', min:1, max:30, value:c?.seat_count ?? 6 }] : []),
        ...(store.full.features?.brandJourney ? [{ name:'brand_id', label:'البراند المرتبط', type:'select', value:c?.brand_id || '',
          options:[{ value:'', label:'بلا براند' }, ...(store.brands || []).map(b => ({ value:b.id, label:b.name }))] }] : []),
        { name:'org_id', label:'الكيان المالك', type:'select', required:true, value:place, options:[{ value:'', label:'اختر الكيان أو النطاق العام' }, { value:'__general', label:'عام · منظومة قيمة' }, ...store.orgs.map(o => ({ value:o.id, label:o.name_ar }))] },
        { name:'kind', label:'نوع المجلس', type:'select', value:c?.kind || '', options:[{ value:'', label:'—' }, ...store.councilKinds.map(k => ({ value:k.id, label:k.label_ar }))] }
      ] : [])
    ],
    confirm: async (d) => {
      if (!d.name_ar?.trim()) return false;
      if ('seat_count' in d && (!Number.isInteger(+d.seat_count) || +d.seat_count < 1 || +d.seat_count > 30)) { toastError('عدد المقاعد بين ١ و٣٠'); return false; }
      const rec = {
        ...('seat_count' in d ? { seat_count: +d.seat_count } : {}),
        ...('brand_id' in d ? { brand_id: d.brand_id || null } : {}),
        name_ar: d.name_ar.trim(), description_ar: d.description_ar || null,
        icon: d.icon, color: d.color,
        /* v6.65: الترتيب بالسحب أو «أعلى/أسفل»؛ الجديد في الآخر */
        ...(c ? {} : { sort_order: nextOrder(store.allCouncils || store.councils) }),
        wip_limit: Math.min(30, Math.max(1, Number(d.wip_limit) || 5)),
        ...('org_id' in d ? { org_id: d.org_id === '__general' ? null : d.org_id, kind: d.kind || null } : {})
      };
      if ('org_id' in d && d.org_id !== '__general' && !store.orgs.some(o=>o.id===d.org_id)) return false;
      let created;
      try {
        if (c) {
          await store.actUpdate('councils', c.id, rec, `تعديل المجلس «${rec.name_ar}»`);
        } else {
          created = await store.actCreate('councils', { id: uid('council'), ...rec }, `إنشاء المجلس «${rec.name_ar}»`);
        }
        await store.logAudit({ action: c ? 'council_update' : 'council_create', entity_type:'council',
          summary_ar: `${c ? 'تعديل' : 'إنشاء'} المجلس «${rec.name_ar}»` });
        toastSuccess(c ? 'تم الحفظ' : 'أُنشئ المجلس');
        if (created && onCreated) onCreated(created); else router.refresh();
      } catch (e) {
        if (e.code === 'PROPOSAL_SUBMITTED') return;
        toastError('فشل: ' + e.message);
        return false;
      }
    }
  });
}
