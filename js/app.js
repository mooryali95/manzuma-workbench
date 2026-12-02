/**
 * app.js
 * Application entry point.
 *  - Boots data adapter (Supabase or local fallback)
 *  - Loads state into Store
 *  - Initializes hash-based router
 *  - Mounts the appropriate view based on the route
 *
 * Routes (hash-based):
 *   #portfolios                    → Portfolios kanban
 *   #portfolio?pf=ID&focus=ID     → Portfolio detail
 *   #project?id=ID                → Project detail (with Gantt)
 *   #workbench[?concept=ID]       → Formations workbench
 *   #orbit[?c=ID[&pf=ID]]         → المدار
 *   #meeting[?c=ID[&pf=ID]]       → المدار مع فتح وضع الاجتماع (v6.8.3)
 */

import { BACKEND, APP } from '../config.js';
import { Store } from './store.js';
import { LocalAdapter } from './data/local-adapter.js';
import { SupabaseAdapter } from './data/supabase-adapter.js';
import { ClickUpAdapter } from './data/clickup-adapter.js';
import { renderPortfolios } from './views/portfolios.js';
import { renderPortfolioDetail } from './views/portfolio.js';
import { renderItem, renderConcept } from './views/item.js';
import { openQuickCreate } from './components/quick-create.js';
import { renderStructure } from './views/structure.js';
import { renderRoadmap } from './views/roadmap.js';
import { renderWorkbench } from './views/workbench.js';
import { renderTree } from './views/tree.js';
import { renderCouncils } from './views/councils.js';
import { renderOrbit } from './views/orbit.js';
import { renderTasks } from './views/tasks.js';
import { renderToday } from './views/today.js';
import { renderBrands } from './views/brands.js';
import { renderArchive } from './views/archive.js';
import { renderMap } from './views/map.js';
import { renderMatrix } from './views/matrix.js';
import { renderBoard } from './views/board.js';   /* v6.56: «كل المحافظ» */
import { renderDataHealth } from './views/data-health.js';   /* v6.61 */
/* v6.56: البداية بحسب الحساب (المالك ← اليوم، غيره ← كل المحافظ)؛ استيراد عام كي لا يتعطل التحميل إن غابت الدالة */
import * as todayModel from './today-model.js';
import { initCommandPalette, setPaletteAccess, rememberVisit, openManage } from './components/command-palette.js';
import { resolvePendingPlans, setPlannerSSO } from './components/planner-view.js';
import { renderAuditList } from './views/portfolios.js';
import { AuthManager, ROLE_LABELS, readAuthLink } from './auth.js';
import { renderLogin, renderPending, renderSetPassword } from './views/login.js';
import { openAccessModal } from './components/access-modal.js';
import { openBriefMailer } from './components/brief-mailer.js';
import { openPasskeysModal, maybeNudgePasskey } from './components/passkeys.js';
import { icon } from './icons.js';   /* v6.57 */
import { buildNav, navKeyOf, activeMore, shortcutTarget, hubHref, shortcutAction } from './nav-model.js';
import { peekScope, setLiveCouncils } from './filters.js';   /* v6.61، v6.64 */
import { deriveScope, isTypingTarget, pinnedIndexOf, dropStaleCouncil, STALE_COUNCIL_MSG } from './scope-sync.js';   /* v6.60 */
import { openScopeSwitcher, closeScopeSwitcher } from './components/scope-switcher.js';   /* v6.60 */
import { pushRecent, getPinned } from './scope-model.js';   /* v6.60 */
import { openGuide } from './components/guide.js';
import { openStructure } from './components/structure.js';
import { autoSnapshot, persistStorage, stampAr, loadSnapshot, clearSnapshot, snapshotUsable, OfflineAuth, SnapshotAdapter, ageAr } from './offline.js';
import { installErrorMonitor, openFeedback, openReports, refreshReportsBadge } from './components/reports.js';
import { toastError, toastSuccess, toastInfo, toastWarn, friendlyError } from './components/toast.js';
import { openForm, confirm as confirmDialog } from './components/modal.js';
import { escapeText as escape } from './utils.js';
import { setHubAccess } from './components/hub-tabs.js';
import { mountPlanBell } from './components/plan-bell.js';

let store = null;
let router = null;
let auth = null;

/* v6.56: مسار البداية: landingRoute(auth) من today-model، و APP.default_view احتياطاً */
function startRoute() {
  try { return todayModel.landingRoute?.(auth) || APP.default_view; } catch { return APP.default_view; }
}

/* ─── Router (hash-based) ───────────────────────────────────────── */
class Router {
  constructor() {
    this.appRoot = null;
    this.currentRoute = null;
    window.addEventListener('hashchange', () => this.handle());
  }
  init(appRoot) {
    this.appRoot = appRoot;
    /* workbench.html sets data-initial-view on <html> (v6.7: بلا سكربت مضمّن لأجل CSP) — must be honored here,
       BEFORE the default is applied (was previously dead code) */
    if (!location.hash) location.hash = (document.documentElement.dataset.initialView || startRoute());
    this.handle();
  }
  /* Re-render the current route without changing the hash.
     Used after mutations when the route stays the same
     (hashchange wouldn't fire, so render must be explicit). */
  refresh() {
    this.render();
  }
  handle() {
    /* v6.59: «#tree» المجرّد (روابط قديمة) يصير «كل المحافظ» بنطاقه لمن يرى المحافظ،
       وإلا الشجرة الكبرى صراحة. قبل الحارس وتسجيل الزيارة، ثم يُحدَّث إبراز التنقل */
    const raw = location.hash.slice(1);
    if (raw === 'tree' || raw.startsWith('tree?')) {
      const q = new URLSearchParams(raw.split('?')[1] || '');
      /* v6.61: «بطاقات» الشجرة صارت «كل المحافظ»؛ تبقى مرشّحات f_* وحدها */
      if (q.get('mode') === 'cards') {
        const keep = new URLSearchParams();
        for (const [k, v] of q) if (k.startsWith('f_')) keep.set(k, v);
        const toBoard = !auth || auth.canSee('portfolios');
        if (!toBoard) keep.set('mode', 'big');
        const qs = keep.toString();
        history.replaceState(null, '', '#' + (toBoard ? 'board' : 'tree') + (qs ? '?' + qs : ''));
        window._markActiveNav?.();
      } else if (!q.get('mode')) {
        q.delete('mode');
        const toBoard = !auth || auth.canSee('portfolios');
        if (!toBoard) q.set('mode', 'big');
        const qs = q.toString();
        history.replaceState(null, '', '#' + (toBoard ? 'board' : 'tree') + (qs ? '?' + qs : ''));
        window._markActiveNav?.();
      }
    }
    const hash = location.hash.slice(1) || startRoute();
    const [view, queryStr] = hash.split('?');
    const params = {};
    if (queryStr) {
      queryStr.split('&').forEach(pair => {
        const [k, v] = pair.split('=');
        params[decodeURIComponent(k)] = v !== undefined ? decodeURIComponent(v) : '';
      });
    }
    this.currentRoute = { view, params };
    this.render();
  }
  navigate(view, params = {}) {
    const qs = Object.entries(params)
      .filter(([_,v]) => v !== undefined && v !== null && v !== '')
      .map(([k,v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    location.hash = view + (qs ? '?' + qs : '');
  }
  render() {
    if (!this.appRoot || !store?.state) return;
    let { view, params } = this.currentRoute;
    /* v6.64: رابط بمجلس حُذف أو دُمج أو أُرشف ← «كل المجالس»، ويُعاد كتابة الرابط بلا المجلس مع تنبيه مرة واحدة */
    store.includeArchived = false;   /* v6.64: «يشمل المؤرشف» يضبطه العرض نفسه من ?arch=1 */
    const stale = dropStaleCouncil(view, params, store);
    if (stale.changed) {
      params = stale.params;
      const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
      try { history.replaceState(history.state, '', location.pathname + location.search + '#' + view + (qs ? '?' + qs : '')); } catch {}
      if (!this._staleWarned) { this._staleWarned = true; try { toastInfo(STALE_COUNCIL_MSG); } catch {} }
    }

    /* v6.60: النطاق يُشتق في نقطة واحدة (?council= · orbit?c= · item/concept · portfolio?pf= · board?f_c=) */
    /* v6.61: اللوحة بلا نطاق في الرابط = «كل المحافظ» كما تقول الشارة؛ يُمسح المحفوظ كي لا يعود مجلس سابق */
    /* v6.61: لا مسح ضمني للنطاق؛ «كل المحافظ» و«الكل» يمسحانه صراحةً. النطاق المحفوظ يرافق التنقل */
    const scope = resolvedScope(view, params);
    if (scope.councilId && scope.councilId !== store.councilId) store.setCouncil(scope.councilId);
    if (scope.pfId && view === 'portfolio') { try { pushRecent(scope.pfId); } catch {} }
    syncCouncilTitle();
    syncRoleAttr();

    /* v5.2: انتقال صفحات ناعم (يحترم تقليل الحركة) */
    this.appRoot.classList.remove('view-enter');
    void this.appRoot.offsetWidth;
    this.appRoot.classList.add('view-enter');

    /* v4.8: حارس الصفحات المسموحة */
    const VIEW_KEY = { tree:'tree', portfolios:'portfolios', portfolio:'portfolios', board:'portfolios',
                       workbench:'workbench' };
    /* v6.33: صفحة العنصر والهيكل لمن يرى الشجرة أو المحافظ */
    const itemView = ['item', 'project', 'structure', 'concept', 'roadmap', 'archive', 'map'].includes(view);
    if (auth && ((VIEW_KEY[view] && !auth.canSee(VIEW_KEY[view]))
        || (view === 'data-health' && !auth.isOwner)   /* v6.61: للمالك وحده */
        || (itemView && !auth.canSee('tree') && !auth.canSee('portfolios')))) {
      const fallback = auth.firstAllowedView();
      toastInfo('هذه الصفحة غير متاحة لحسابك');
      this.navigate(fallback);
      return;
    }

    /* Save scroll position per view */
    this.appRoot.classList.remove('fade-up');
    void this.appRoot.offsetWidth;  /* re-trigger animation */
    this.appRoot.classList.add('fade-up');

    syncTasksBadge();
    setHubAccess(auth ? (k) => auth.canSee(k) : null);   /* v6.40 */
    setPaletteAccess(auth ? { canSee: (k) => auth.canSee(k), canWrite: auth.canWrite } : null);   /* v6.41 */
    rememberVisit(view, params);
    switch (view) {
      case 'today':                                   /* v6.17 */
        renderToday(this.appRoot, store, this);
        break;
      case 'councils':
        renderCouncils(this.appRoot, store, this);
        break;
      case 'orbit':
        renderOrbit(this.appRoot, store, this, params);
        break;
      case 'meeting':   /* v6.8.3: الروابط القديمة تفتح وضع الاجتماع في المدار */
        renderOrbit(this.appRoot, store, this, { ...params, meet: '1' });
        break;
      case 'tasks':                                   /* v6.10 */
        renderTasks(this.appRoot, store, this, params);
        break;
      case 'map':                                     /* v6.51: الخريطة */
        renderMap(this.appRoot, store, this, params);
        break;
      case 'archive':                                 /* v6.41 */
        renderArchive(this.appRoot, store, this, params);
        break;
      case 'brands':                                  /* v6.10 */
        renderBrands(this.appRoot, store, this, params);
        break;
      case 'data-health':                             /* v6.61: صحة البيانات (المالك) */
        renderDataHealth(this.appRoot, store, this, params);
        break;
      case 'board':                                   /* v6.56: كل المحافظ */
        renderBoard(this.appRoot, store, this, params);
        break;
      case 'matrix':                                  /* v6.11 */
        renderMatrix(this.appRoot, store, this, params);
        break;
      case 'tree':
        renderTree(this.appRoot, store, this, params);
        break;
      case 'portfolios':
        renderPortfolios(this.appRoot, store, this, params);
        break;
      case 'portfolio':
        renderPortfolioDetail(this.appRoot, store, this, params);
        break;
      case 'project':   /* v6.33: الروابط القديمة تفتح الصفحة الموحّدة على تبويب الخطة */
        renderItem(this.appRoot, store, this, { tab: 'plan', ...params });
        break;
      case 'item':
        renderItem(this.appRoot, store, this, params);
        break;
      case 'concept':   /* v6.34 */
        renderConcept(this.appRoot, store, this, params);
        break;
      case 'structure':
        renderStructure(this.appRoot, store, this, params);
        break;
      case 'roadmap':   /* v6.38: جانت المحفظة الشامل */
        renderRoadmap(this.appRoot, store, this, params);
        break;
      case 'workbench':
        renderWorkbench(this.appRoot, store, this, params);
        break;
      default:
        location.hash = startRoute();
    }
  }
}

/* v6.41: آخر تبويب في مساحة المحفظة (قد يُمنع التخزين في وضع التصفح الخاص) */
function lastHub() { try { return localStorage.getItem('wb_last_hub') || ''; } catch { return ''; } }

/* ─── Header (global app header outside the view) ───────────────── */
/* v6.57: تلميحات «المزيد» تتبع وضع التسطيح؛ تُحدَّث نصوصها في مكانها
   (إعادة رسم الترويسة كاملة تضاعف مستمعي المستند) */
function refreshNavHints() {
  const root = document.getElementById('shell-header');
  if (!root || !store) return;
  const nav = buildNav(auth ? { canSee: k => auth.canSee(k), canWrite: auth.canWrite, canPropose: auth.canPropose, restricted: !auth.isOwner && !!auth.allowedViews, isOwner: !!auth.isOwner } : null, { flat: !!store.flat });
  for (const i of nav.more) {
    const el = root.querySelector(`.nav-more-item[data-nav="${i.key}"] .nmi-main > span`);
    if (el) el.textContent = i.hint;
  }
}

function renderShellHeader(rootHeader) {
  /* v4.4.1: قبل اكتمال المصادقة تُعرض ترويسة مصغّرة بلا أدوات */
  const authed = BACKEND === 'local' || (auth && auth.canRead);
  if (!authed) {
    rootHeader.innerHTML = `
      <div class="lhs">
        <h1 class="h1 brand" dir="ltr">${escape(APP.brand)}</h1>
        <p class="sub">الإصدار ${APP.version}</p>
      </div>
      <div class="rhs">
        <div class="conn" id="conn" data-state="loading">
          <span class="conn-dot"></span>
          <span id="conn-text">جارٍ الاتصال…</span>
        </div>
      </div>
    `;
    return;
  }
  const canWrite = auth ? auth.canWrite : true;
  const userChip = auth?.user ? `
      <div class="user-chip" title="${escape(auth.user.email)}">
        <span class="user-role" data-role="${escape(auth.role)}">${escape(ROLE_LABELS[auth.role] || auth.role)}</span>
        <span class="user-email" dir="ltr">${escape(auth.user.email)}</span>
        <button class="btn-icon sm" id="btn-signout" title="تسجيل الخروج" aria-label="تسجيل الخروج">⎋</button>
      </div>` : '';

  const nav = buildNav(auth ? { canSee: k => auth.canSee(k), canWrite: auth.canWrite, canPropose: auth.canPropose, restricted: !auth.isOwner && !!auth.allowedViews, isOwner: !!auth.isOwner } : null, { flat: !!store?.flat });   /* v6.57 */

  rootHeader.innerHTML = `
    <div class="lhs">
      <h1 class="h1 brand"><a href="#councils" dir="ltr" title="كل المجالس">${escape(APP.brand)}</a></h1>
      <p class="sub brand-sub">
        <button type="button" class="council-chip scope-chip" id="app-title" aria-haspopup="dialog" aria-expanded="false"></button>
        <span class="ver">الإصدار ${APP.version}</span>
      </p>
    </div>
    <div class="rhs">
      <div class="conn" id="conn" data-state="loading">
        <span class="conn-dot"></span>
        <span id="conn-text">جارٍ الاتصال…</span>
      </div>
      ${userChip}
      <span id="plan-bell-slot"></span>
      <button class="btn btn-search" id="btn-search" aria-label="بحث سريع (Ctrl+K)" title="بحث سريع في كل المجالس">🔍 <span>بحث</span> <kbd>Ctrl K</kbd></button>
      <nav class="main-nav" aria-label="التنقل الرئيسي">
        ${nav.primary.map(i => `<a class="nav-link" data-nav="${i.key}" href="${i.key === 'hub' ? hubHref(lastHub(), auth) : (i.href || '#' + i.key)}">${icon(i.icon)} <span>${i.label}</span>${i.key === 'tasks' ? '<span class="nav-badge" id="nav-tasks-badge" hidden></span>' : ''}</a>`).join('')}
        ${nav.more.length ? `<div class="nav-more">
          <button class="nav-link nav-more-btn" id="btn-nav-more" aria-haspopup="true" aria-expanded="false" aria-controls="nav-more-pop">${icon('more')} <span id="nav-more-label">المزيد</span></button>
          <div class="nav-more-pop" id="nav-more-pop" hidden>
            ${nav.more.map(i => `<a class="nav-more-item" data-nav="${i.key}" href="${i.href || '#' + i.key}"><span class="nmi-ico" aria-hidden="true">${icon(i.icon)}</span><span class="nmi-main"><b>${i.label}</b><span>${i.hint}</span></span></a>`).join('')}
          </div>
        </div>` : ''}
      </nav>
      ${canWrite ? '<button class="btn primary qc-btn" id="btn-new" type="button" aria-label="إضافة جديد">＋ جديد</button>' : ''}
      <div class="tools-menu">
        <button class="btn" id="btn-tools" aria-haspopup="true" aria-expanded="false" aria-label="قائمة الأدوات">⚙ أدوات</button>
        <div class="tools-pop" id="tools-pop" hidden>
          ${canWrite ? `<button class="tools-item" data-manage="admin" title="ابحث عن مجلس أو محفظة أو خط أو عمل وأدِره من ورقة إجراءاته">⚙ الإدارة…</button>
          <a class="tools-item" href="#archive?tab=trash">↺ المحذوفات (استعادة)</a>
          <span class="tools-sep" role="separator"></span>` : ''}
          <button class="tools-item" id="btn-export">⇩ تصدير نسخة احتياطية</button>
          ${canWrite ? '<button class="tools-item" id="btn-import">⇪ استيراد نسخة احتياطية</button>' : ''}
          ${canWrite ? '<button class="tools-item" id="btn-baseline">🎯 تثبيت خط الأساس</button>' : ''}
          ${canWrite ? '<button class="tools-item" id="btn-structure">🧭 الهيكلة والعملاء</button>' : ''}
          ${auth?.isOwner ? '<button class="tools-item" id="btn-proposals">📥 المقترحات <span class="pending-badge" id="pending-badge" hidden></span></button>' : ''}
          ${auth?.isOwner ? '<button class="tools-item" id="btn-audit">📜 سجل التغييرات</button>' : ''}
          ${auth?.isOwner && store?.flatAvailable ? `<button class="tools-item" id="btn-flat">▤ المحفظة المسطّحة: ${store.flat ? 'مفعّلة' : 'معطّلة'}</button>` : ''}
          ${auth?.isOwner ? '<button class="tools-item" id="btn-users">👥 الصلاحيات</button>' : ''}
          ${auth?.isOwner ? '<button class="tools-item" id="btn-brief-mail">✉ الموجز بالبريد</button>' : ''}
          ${auth?.isOwner ? '<button class="tools-item" id="btn-reports">🩺 الأخطاء والملاحظات <span class="pending-badge" id="reports-badge" hidden></span></button>' : ''}
          ${auth?.user ? '<button class="tools-item" id="btn-passkeys">🔑 مفاتيح المرور</button>' : ''}
          <button class="tools-item" id="btn-guide">📘 دليل سريع</button>
          ${auth?.user ? '<button class="tools-item" id="btn-feedback">💬 أرسل ملاحظة</button>' : ''}
        </div>
      </div>
    </div>
  `;

  /* قائمة الأدوات: تفويض كامل عبر مستمع document واحد —
     يعمل مهما أُعيد رسم الترويسة، ويبحث عن العناصر بالـ id الحيّ.
     (الزر والقائمة قد يُستبدلان عند كل render؛ لذا لا نربط عليهما مباشرة) */
  if (!window._toolsPopGlobalBound) {
    window._toolsPopGlobalBound = true;
    const closePop = () => {
      const pop = document.getElementById('tools-pop');
      const btn = document.getElementById('btn-tools');
      if (pop) pop.hidden = true;
      if (btn) btn.setAttribute('aria-expanded', 'false');
    };
    document.addEventListener('click', (e) => {
      const btn = document.getElementById('btn-tools');
      const pop = document.getElementById('tools-pop');
      if (!pop) return;
      const onBtn  = btn && (e.target === btn || btn.contains(e.target));
      const onItem = pop.contains(e.target);
      const mg = onItem && e.target.closest('[data-manage]');
      if (mg) openManage();   /* v6.62: «الإدارة…» يفتح اللوحة بوضع الإدارة، والاختيار يفتح ورقة الإجراءات */
      if (onBtn) {                                   /* نقر الزر: قلب الحالة */
        pop.hidden = !pop.hidden;
        btn.setAttribute('aria-expanded', String(!pop.hidden));
      } else {                                        /* نقر عنصر بداخلها أو خارجها: أغلق */
        closePop();
      }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });
    window.addEventListener('hashchange', closePop);
  }

  /* الحالة النشطة لروابط التنقل (مبدأ Visibility of System Status).
     صفحة من «المزيد» تُبرز الزر نفسه ويحمل اسمها */
  const markActiveNav = () => {
    const route = location.hash.slice(1) || startRoute();
    const current = navKeyOf(route, nav.hub);
    const header = rootHeader;
    /* v6.41: «المحفظة» تعود إلى آخر تبويب زاره الحساب فيها */
    header.querySelectorAll('.nav-link[data-nav], .nav-more-item').forEach(a => {
      const active = a.dataset.nav === current;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const btn = header.querySelector('#btn-nav-more');
    if (btn) {
      const m = activeMore(nav, route);
      btn.classList.toggle('active', !!m);
      header.querySelector('#nav-more-label').textContent = m ? m.label : 'المزيد';
    }
  };
  markActiveNav();
  if (window._markActiveNav) window.removeEventListener('hashchange', window._markActiveNav);
  window._markActiveNav = markActiveNav;
  window.addEventListener('hashchange', markActiveNav);

  /* قائمة «المزيد»: تُفتح وتُغلق بالزر، وتُغلق بأي نقر خارجها أو Escape أو تنقل */
  if (!window._navMoreBound) {
    window._navMoreBound = true;
    const closeMore = () => {
      const pop = document.getElementById('nav-more-pop');
      const btn = document.getElementById('btn-nav-more');
      if (pop) pop.hidden = true;
      if (btn) btn.setAttribute('aria-expanded', 'false');
    };
    document.addEventListener('click', (e) => {
      const btn = document.getElementById('btn-nav-more');
      const pop = document.getElementById('nav-more-pop');
      if (!pop || !btn) return;
      if (btn.contains(e.target)) {
        pop.hidden = !pop.hidden;
        btn.setAttribute('aria-expanded', String(!pop.hidden));
        if (!pop.hidden) pop.querySelector('.nav-more-item')?.focus();
      } else closeMore();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const pop = document.getElementById('nav-more-pop');
      if (pop && !pop.hidden) { closeMore(); document.getElementById('btn-nav-more')?.focus(); }
    });
    window.addEventListener('hashchange', closeMore);
  }

  /* v6.60: الشارة تفتح مبدّل النطاق (الرأس يُعاد رسمه، فالمستمع على الزر الجديد وحده) */
  rootHeader.querySelector('#app-title')?.addEventListener('click', () => toggleScopeSwitcher());
  syncCouncilTitle();
  bindScopeKeys();

  /* دليل سريع */
  rootHeader.querySelector('#btn-guide')?.addEventListener('click', () => openGuide(auth));

  /* تسجيل الخروج */
  rootHeader.querySelector('#btn-signout')?.addEventListener('click', async () => {
    await clearSnapshot();   /* v6.32: لا تبقى بيانات على الجهاز بعد الخروج */
    await auth.signOut();
    location.reload();
  });

  /* المقترحات (owner) */
  rootHeader.querySelector('#btn-proposals')?.addEventListener('click', () => openProposalsModal());

  /* سجل التغييرات (owner) */
  rootHeader.querySelector('#btn-audit')?.addEventListener('click', () => openAuditModal());
  /* v6.56: مفتاح المحفظة المسطّحة (للمالك فقط، وبعد تطبيق الترحيل) */
  rootHeader.querySelector('#btn-flat')?.addEventListener('click', () => {
    const on = !store.flat;
    confirmDialog({
      title: on ? 'تفعيل المحفظة المسطّحة' : 'تعطيل المحفظة المسطّحة',
      message: on
        ? 'سيُخفى مستويا المفهوم والمنتج من الهيكل لدى الجميع، وتظهر الأعمال تحت المحفظة مباشرة مع الخط وسماً عليها.\nيمكن إعادة الوضع السابق في أي وقت من هذه القائمة.'
        : 'سيعود مستويا المفهوم والمنتج إلى الهيكل لدى الجميع.\nيمكن تفعيل المحفظة المسطّحة مجدداً في أي وقت.',
      confirmLabel: on ? 'تفعيل' : 'تعطيل',
      onConfirm: async () => {
        try {
          await store.setFlat(on);
          const b = rootHeader.querySelector('#btn-flat');   /* القائمة لا يُعاد رسمها مع emit */
          if (b) b.textContent = `▤ المحفظة المسطّحة: ${store.flat ? 'مفعّلة' : 'معطّلة'}`;
          refreshNavHints();
          toastSuccess(on ? 'فُعّلت المحفظة المسطّحة' : 'عُطّلت المحفظة المسطّحة');
        } catch (e) { toastError('تعذّر التبديل: ' + (e?.message || '')); }
      }
    });
  });
  if (store) mountPlanBell(store, rootHeader.querySelector('#plan-bell-slot'));

  /* إدارة المستخدمين (owner) */
  rootHeader.querySelector('#btn-users')?.addEventListener('click', () => openAccessModal({ store, auth }));
  rootHeader.querySelector('#btn-brief-mail')?.addEventListener('click', () => openBriefMailer(store));
  rootHeader.querySelector('#btn-new')?.addEventListener('click', () => openQuickCreate(store, router));   /* v6.34 */
  rootHeader.querySelector('#btn-structure')?.addEventListener('click', () => openStructure(store, { onChange: () => router?.refresh() }));
  rootHeader.querySelector('#btn-reports')?.addEventListener('click', () => openReports(store.adapter));
  rootHeader.querySelector('#btn-feedback')?.addEventListener('click', () => openFeedback(store.adapter));
  rootHeader.querySelector('#btn-passkeys')?.addEventListener('click', () => openPasskeysModal(auth));

  /* تصدير JSON (v4.3) */
  rootHeader.querySelector('#btn-export')?.addEventListener('click', () => {
    try {
      const snap = store.exportSnapshot();
      const blob = new Blob([JSON.stringify(snap, null, 2)], { type:'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `manzuma-workbench-${new Date().toISOString().slice(0,10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toastSuccess('تم تصدير النسخة الاحتياطية');
    } catch (e) { toastError('فشل التصدير: ' + e.message); }
  });

  /* استيراد JSON (v4.3) — معاينة الأعداد ثم تأكيد قبل الدمج */
  rootHeader.querySelector('#btn-import')?.addEventListener('click', () => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'application/json,.json';
    inp.addEventListener('change', () => {
      const file = inp.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        let parsed;
        try { parsed = JSON.parse(reader.result); }
        catch { toastError('ملف النسخة الاحتياطية غير صالح'); return; }
        if (parsed?.meta?.app !== 'manzuma-workbench' || !parsed.data) {
          toastError('الملف ليس نسخة احتياطية من الورشة');
          return;
        }
        const d = parsed.data;
        const n = (k) => (d[k] || []).length;
        const summary =
          `المصدر: ${parsed.meta.exported_at?.slice(0,16).replace('T',' ') || '—'}\n` +
          `${n('portfolios')} محفظة · ${n('concepts')} مفهوم · ` +
          `${n('products') + n('initiatives') + n('projects')} عنصر · ` +
          `${n('project_phases')} مرحلة · ${n('formations')} تشكيل · ` +
          `${n('individuals')} فرد · ${n('entities')} كيان.\n` +
          `سيتم الدمج بالمعرّف: السجلات المطابقة تُستبدل والجديدة تُضاف، ولا يُحذف شيء.`;
        confirmDialog({
          title: 'استيراد نسخة احتياطية',
          message: summary,
          confirmLabel: 'استيراد ودمج',
          onConfirm: async () => {
            try {
              await store.importSnapshot(parsed);
              await store.logAudit({ action:'import_json', entity_type:'system',
                summary_ar:'استيراد نسخة احتياطية ودمجها' });
              toastSuccess('تم الاستيراد والدمج');
              router.refresh();
            } catch (e) { toastError('فشل الاستيراد: ' + e.message); }
          }
        });
      };
      reader.readAsText(file);
    });
    inp.click();
  });

  rootHeader.querySelector('#btn-baseline')?.addEventListener('click', () => {
    openForm({
      title: 'تثبيت خط أساس جديد',
      fields: [
        { name:'name', label:'اسم خط الأساس', required:true, placeholder:'مثل: «الربع الأول 2026»', help:'لقطة للحالة الحالية تُقارن بها التغييرات لاحقاً' },
        { name:'description', label:'وصف (اختياري)', type:'textarea' }
      ],
      confirm: async (data) => {
        if (!data.name) return false;
        try {
          const bl = await store.setBaseline(data.name, data.description);
          toastSuccess(`ثُبّت خط الأساس: ${bl.name}`);
          router.refresh();
        } catch (e) { toastError('فشل: ' + e.message); }
      }
    });
  });
}

/* ─── نافذة إدارة المستخدمين (v4.4 — owner فقط) ─────────────────── */
/* ─── لوحة مراجعة المقترحات (v5.6 — للمالك) ─── */
async function openProposalsModal() {
  let props;
  try { props = await store.adapter.listProposals('pending'); }
  catch (e) { toastError('تعذّر جلب المقترحات: ' + e.message); return; }

  ensureProposalsModal();
  const m = document.getElementById('prop-modal');
  const list = m.querySelector('#prop-list');
  if (!props.length) {
    list.innerHTML = '<div class="prop-empty">لا مقترحات معلّقة 🎉</div>';
  } else {
    const OP = { create:'إضافة', update:'تعديل', delete:'حذف' };
    /* v6.7: أسماء الحقول بالعربية بدل أسماء الأعمدة */
    const FIELD = { name:'الاسم', name_ar:'الاسم', description:'الوصف', description_ar:'الوصف',
      status:'الحالة', progress:'نسبة الإنجاز', start_date:'تاريخ البدء', end_date:'تاريخ الانتهاء',
      owner:'المسؤول', notes:'ملاحظات', parent_id:'المفهوم', portfolio_id:'المحفظة',
      portfolio_override_id:'المحفظة الفعلية', formation_id:'التشكيل', entity_type:'النوع',
      orbit_stage:'المحطة', orbit_decision:'القرار المنتظر', orbit_importance:'الأهمية',
      planner_project_id:'الخطة', sort_order:'الترتيب', color:'اللون', icon:'الأيقونة',
      is_active:'نشط', wip_limit:'حدّ العمل الجاري' };
    list.innerHTML = props.map(p => {
      const fields = p.op === 'update'
        ? Object.keys(p.payload || {}).map(k =>
            `<div class="prop-diff"><span class="k">${escape(FIELD[k] || k)}</span>
             <span class="before">${escape(String(p.before_data?.[k] ?? '—'))}</span>
             <span class="arrow">←</span>
             <span class="after">${escape(String(p.payload[k]))}</span></div>`).join('')
        : `<div class="prop-payload">${escape(JSON.stringify(p.payload, null, 1).slice(0, 300))}</div>`;
      return `<div class="prop-card" data-pid="${escape(String(p.id))}">
        <div class="prop-head">
          <span class="prop-op prop-op-${escape(p.op)}">${escape(OP[p.op] || p.op)}</span>
          <span class="prop-summary">${escape(p.summary_ar || p.target_table)}</span>
        </div>
        <div class="prop-meta">من: ${escape(p.proposer_email || '—')} · ${timeAgoSafe(p.created_at)}</div>
        <div class="prop-body">${fields}</div>
        <div class="prop-actions">
          <button class="btn sm danger" data-prop-reject="${p.id}">رفض</button>
          <button class="btn sm primary" data-prop-approve="${p.id}">اعتماد</button>
        </div>
      </div>`;
    }).join('');

    list.querySelectorAll('[data-prop-approve]').forEach(b =>
      b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          await store.adapter.approveProposal(Number(b.dataset.propApprove));
          await store.reload();
          toastSuccess('تم الاعتماد والتطبيق');
          openProposalsModal();
          refreshPendingBadge();
          router.refresh();
        } catch (e) { toastError('فشل الاعتماد: ' + e.message); b.disabled = false; }
      }));
    list.querySelectorAll('[data-prop-reject]').forEach(b =>
      b.addEventListener('click', async () => {
        /* v6.7: نافذة الواجهة بدل prompt() الأصلية في المتصفح */
        openForm({
          title: 'رفض المقترح', confirmLabel: 'رفض',
          fields: [{ name:'note', label:'سبب الرفض (اختياري، يصل للمقترِح)', type:'textarea' }],
          confirm: async (d) => {
            b.disabled = true;
            try {
              await store.adapter.rejectProposal(Number(b.dataset.propReject), d.note || null);
              toastSuccess('تم الرفض');
              openProposalsModal();
              refreshPendingBadge();
            } catch (e) { toastError('فشل الرفض: ' + e.message); b.disabled = false; return false; }
          }
        });
      }));
  }
  m.dataset.open = 'true';
  document.getElementById('prop-backdrop').dataset.open = 'true';
}
function ensureProposalsModal() {
  if (document.getElementById('prop-modal')) return;
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = 'prop-backdrop';
  bd.addEventListener('click', () => closeModalById('prop'));
  document.body.appendChild(bd);
  const m = document.createElement('div');
  m.className = 'modal prop-modal'; m.id = 'prop-modal';
  m.innerHTML = `
    <div class="modal-head"><h3>📥 مراجعة المقترحات</h3></div>
    <div class="modal-body"><div id="prop-list"></div></div>
    <div class="modal-foot"><button class="btn" id="prop-close">إغلاق</button></div>`;
  document.body.appendChild(m);
  m.querySelector('#prop-close').addEventListener('click', () => closeModalById('prop'));
}
/* v6.18: إخفاء أزرار الكتابة يتبع دوره في المجلس الحالي لا دوره العام فقط */
function syncRoleAttr() {
  document.body.dataset.wbRole = auth
    ? (auth.roleIn ? auth.roleIn(store?.councilId) || 'viewer' : auth.role)
    : 'editor';
}
function closeModalById(prefix) {
  const m = document.getElementById(prefix + '-modal');
  const bd = document.getElementById(prefix + '-backdrop');
  if (m) m.dataset.open = 'false';
  if (bd) bd.dataset.open = 'false';
}
function timeAgoSafe(t) {
  try { const d = (Date.now() - new Date(t)) / 60000;
    return d < 60 ? `${Math.round(d)} د` : d < 1440 ? `${Math.round(d/60)} س` : `${Math.round(d/1440)} ي`;
  } catch { return ''; }
}
async function refreshPendingBadge() {
  if (!auth?.isOwner) return;
  try {
    const n = await store.adapter.pendingCount();
    const b = document.getElementById('pending-badge');
    const t = document.getElementById('btn-tools');
    if (b) { b.textContent = n; b.hidden = n === 0; }
    if (t) t.classList.toggle('has-pending', n > 0);
  } catch {}
}

/* ─── نافذة سجل التغييرات (v5.5 — للأدمن، عبر الأدوات) ─── */
function openAuditModal() {
  ensureAuditModal();
  const m = document.getElementById('audit-modal');
  const list = m.querySelector('#audit-modal-list');
  renderAuditList(list, store.state.audit_log || []);
  m.dataset.open = 'true';
  document.getElementById('audit-backdrop').dataset.open = 'true';
}
function ensureAuditModal() {
  if (document.getElementById('audit-modal')) return;
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = 'audit-backdrop';
  bd.addEventListener('click', closeAuditModal);
  document.body.appendChild(bd);
  const m = document.createElement('div');
  m.className = 'modal audit-modal'; m.id = 'audit-modal';
  m.innerHTML = `
    <div class="modal-head"><h3>📜 سجل التغييرات</h3></div>
    <div class="modal-body"><div class="changes-list" id="audit-modal-list"></div></div>
    <div class="modal-foot"><button class="btn" id="audit-close">إغلاق</button></div>`;
  document.body.appendChild(m);
  m.querySelector('#audit-close').addEventListener('click', closeAuditModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && m.dataset.open === 'true') closeAuditModal();
  });
}
function closeAuditModal() {
  const m = document.getElementById('audit-modal');
  if (m) m.dataset.open = 'false';
  const bd = document.getElementById('audit-backdrop');
  if (bd) bd.dataset.open = 'false';
}

/* v6.1: عنوان الترويسة = المجلس الحالي (يُحدَّث دون إعادة رسم الترويسة) */
/* v6.60: الشارة تتبع النطاق المشتق من الرابط (deriveScope): محفظة ← «● مجلس › محفظة»، مجلس واحد ← «● مجلس»، وإلا «◎ كل المحافظ» */
function currentScope() {
  const [view, qs = ''] = (location.hash.slice(1) || '').split('?');
  return resolvedScope(view, Object.fromEntries(new URLSearchParams(qs)));
}
/* v6.61: الشارة والصفحات من مصدر واحد: الرابط أولاً ثم النطاق المحفوظ (كما يفعل parseScoped) */
function resolvedScope(view, params = {}) {
  const s = deriveScope(view, params, store);
  if (s.label.kind !== 'all' || s.councilId) return s;
  if (['f_c', 'f_pf', 'f_b', 'f_e'].some(k => k in (params || {}))) return s;
  const mem = peekScope();
  /* v6.64: مجلس محفوظ لم يعد حياً لا يُستعاد */
  if (mem.c.length === 1 && !(store?.councils || []).some(c => String(c.id) === String(mem.c[0]))) return s;
  if (mem.c.length === 1) return deriveScope('board', { f_c: mem.c[0] }, store);
  return s;
}
function councilLabel() {
  return currentScope().label.text;
}
function syncCouncilTitle() {
  const el = document.getElementById('app-title');
  const { label } = currentScope();
  if (el) {
    const key = label.text + '|' + label.color;
    if (el.dataset.scope !== key) {
      el.dataset.scope = key;
      el.dataset.kind = label.kind;
      if (label.color) el.style.setProperty('--pf', label.color); else el.style.removeProperty('--pf');
      const full = label.dot ? label.text.replace(/^●\s*/, '') : label.text.replace(/^◎\s*/, '');
      el.title = full;
      el.setAttribute('aria-label', `النطاق: ${full} — تبديل`);
      el.innerHTML = `<span class="scope-dot" aria-hidden="true">${label.dot || '◎'}</span>`
        + (label.council && label.kind === 'portfolio' ? `<span class="scope-council">${escape(label.council)}</span><span class="scope-sep" aria-hidden="true">›</span>` : '')
        + `<span class="scope-name">${escape(label.short)}</span><span class="scope-caret" aria-hidden="true">⌄</span>`;
    }
  }
  document.title = `${APP.brand} · ${label.text.replace(/^\S+\s/, '')}`;
}

/* v6.60: فتح/إغلاق مبدّل النطاق مع مزامنة aria-expanded */
let switcherOpen = false;
function toggleScopeSwitcher(force) {
  const anchor = document.getElementById('app-title');
  const open = force ?? !switcherOpen;
  if (!open) { closeScopeSwitcher(); switcherOpen = false; anchor?.setAttribute('aria-expanded', 'false'); return; }
  if (!store || !anchor) return;
  if (auth && !auth.canSee('portfolios')) return;
  switcherOpen = true;
  anchor.setAttribute('aria-expanded', 'true');
  openScopeSwitcher({ store, router, anchor, access: auth, onClose: () => {
    switcherOpen = false;
    document.getElementById('app-title')?.setAttribute('aria-expanded', 'false');
  } });
}
/* v6.60: g p و/ للمبدّل، وCtrl/⌘+1..9 للمثبّتات. يُسجَّل مرة واحدة؛ في طور الالتقاط ليسبق «/» لوحة الأوامر */
function bindScopeKeys() {
  if (window._scopeKeysBound) return;
  window._scopeKeysBound = true;
  let gAt = 0;
  window.addEventListener('keydown', (e) => {
    if (isTypingTarget(e.target) || document.querySelector('.modal[data-open="true"]')) { gAt = 0; return; }
    const pin = pinnedIndexOf(e);
    if (pin >= 0) {
      if (!shortcutAction('Ctrl/⌘ 1..9', auth)) return;
      let ids = [];
      try { ids = getPinned() || []; } catch {}
      const id = ids[pin];
      if (!id) return;
      /* v6.60: أثناء فتح المبدّل نتجاهل الاختصار؛ إغلاقه يستدعي history.back() غير المتزامن فقد يُلغي التنقل */
      if (switcherOpen) return;
      e.preventDefault(); e.stopPropagation();
      location.hash = `portfolio?pf=${encodeURIComponent(id)}`;
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/' && !switcherOpen && shortcutAction('/', auth)) {
      e.preventDefault(); e.stopPropagation(); gAt = 0; toggleScopeSwitcher(true); return;
    }
    if (gAt && Date.now() - gAt < 1500) {
      gAt = 0;
      if ((e.code === 'KeyP' || e.key === 'p' || e.key === 'P') && shortcutAction('g p', auth)) {
        e.preventDefault(); e.stopPropagation(); toggleScopeSwitcher(true);
      }
      return;
    }
    if (e.key === 'g' || e.key === 'G' || e.code === 'KeyG') gAt = Date.now();
  }, true);
}

/* v6.7: شاشة خطأ إقلاع واضحة مع إعادة المحاولة */
function showFatal(appRoot, title, desc) {
  appRoot.innerHTML = `<div class="empty-state" role="alert"><div class="icon">⚠️</div>
    <div class="title">${escape(title)}</div><div class="desc">${escape(desc)}</div>
    <div style="margin-top:14px"><button class="btn primary" id="btn-retry">⟳ إعادة المحاولة</button></div></div>`;
  appRoot.querySelector('#btn-retry').addEventListener('click', () => location.reload());
}

/* v6.7: انقطاع الشبكة يظهر فوراً، والعودة تُحدّث البيانات */
function watchNetwork() {
  let wasOffline = false;
  window.addEventListener('offline', () => {
    wasOffline = true;
    setConn('error', 'غير متصل بالإنترنت');
    toastWarn('انقطع الاتصال. التعديلات لن تُحفظ حتى يعود');
  });
  window.addEventListener('online', async () => {
    if (!wasOffline) return;
    wasOffline = false;
    setConn('loading', 'إعادة الاتصال…');
    try { await store?.reload(); router?.refresh(); setConn('ok', 'متصل'); toastSuccess('عاد الاتصال وحُدّثت البيانات'); }
    catch { setConn('error', 'تعذّر التحديث'); }
  });
}

/* v6.10: شارة «مهامي» = ما التُقط ولم يُؤكَّد بعد (الموجز) */
function syncTasksBadge() {
  const b = document.getElementById('nav-tasks-badge');
  if (!b || !store?.tasksEnabled) return;
  const n = store.tasks.filter(t => t.is_new && !t.done).length;
  b.textContent = n; b.hidden = n === 0;
}

function setConn(state, text) {
  const conn = document.getElementById('conn');
  if (!conn) return;
  conn.dataset.state = state;
  document.getElementById('conn-text').textContent = text;
}

/* ─── Bootstrap ─────────────────────────────────────────────────── */
/* ─── v6.32: الإقلاع من النسخة المحفوظة (قراءة فقط) ─── */
/* v6.42.1: reason = سبب تعذّر التحميل من الخادم. كان يُخفى خلف «دون اتصال» حتى والشبكة سليمة،
   فصار يُعرض في الشريط وتُعاد المحاولة تلقائياً حتى يعود الخادم */
async function tryOffline(appRoot, userId, reason = '') {
  if (BACKEND !== 'supabase') return false;
  const snap = await loadSnapshot();
  if (!snapshotUsable(snap, userId)) return false;
  try { await offlineBoot(appRoot, snap, reason); return true; }
  catch (e) { console.error('offline boot failed:', e); return false; }
}

async function offlineBoot(appRoot, snap, reason = '') {
  auth = new OfflineAuth(snap);
  store = new Store(new SnapshotAdapter(snap));
  setLiveCouncils(() => (store?.full?.councils ? store.councils.map(c => c.id) : []));
  store.attachAuth(auth);
  syncRoleAttr();
  router = new Router();
  renderShellHeader(document.getElementById('shell-header'));
  await store.boot();
  refreshNavHints();
  store.plans = new Map(snap.plans || []);
  store.planData = new Map(snap.planData || []);
  router.init(appRoot);
  initCommandPalette(store, router);
  setConn('error', 'دون اتصال · للقراءة');
  const foot = document.querySelector('.shell-footer');
  if (foot) foot.innerHTML = `<span class="pb-label">${escape(APP.name_ar)}</span><span class="pb-name">الإصدار ${escape(APP.version)}</span>`;
  const bar = document.createElement('div');
  bar.className = 'offline-bar';
  bar.setAttribute('role', 'status');
  const serverDown = navigator.onLine;   /* الشبكة سليمة: العطل في التحميل من الخادم لا في الاتصال */
  if (serverDown) setConn('error', 'تعذّر التحميل · للقراءة');
  bar.innerHTML = serverDown
    ? `<b>تعذّر التحميل من الخادم</b> تعرض نسخة محفوظة على هذا الجهاز من ${escape(ageAr(snap.at))}${stampAr(snap.at) ? ` (${escape(stampAr(snap.at))})` : ''}. التعديل متوقف، ونعيد المحاولة تلقائياً.
       ${reason ? `<code class="offline-reason" dir="ltr">${escape(String(reason).slice(0, 240))}</code>` : ''}
       <button class="btn sm" type="button">⟳ أعد المحاولة</button>`
    : `<b>دون اتصال</b> تعرض نسخة محفوظة على هذا الجهاز من ${escape(ageAr(snap.at))}${stampAr(snap.at) ? ` (${escape(stampAr(snap.at))})` : ''}. التعديل متوقف حتى يعود الاتصال.
       <button class="btn sm" type="button">⟳ أعد المحاولة</button>`;
  bar.querySelector('button').addEventListener('click', () => location.reload());
  document.querySelector('.shell')?.prepend(bar);
  window.addEventListener('online', () => location.reload(), { once: true });
  /* عودة تلقائية للبيانات الحية: فحص خفيف كل دقيقة، ثم إعادة التحميل حين ينجح */
  const probe = async () => {
    if (document.hidden || !navigator.onLine) return;
    try { if (await liveReachable(snap.user?.id)) location.reload(); } catch {}
  };
  setInterval(probe, 60000);
}

/* هل يستطيع هذا المستخدم القراءة من الخادم الآن؟ (الجلسة، الدور، جدول المحافظ) */
async function liveReachable(userId) {
  const a = new SupabaseAdapter();
  await a.init();
  const { data } = await a.client.auth.getSession();
  if (!data?.session?.user || (userId && data.session.user.id !== userId)) return false;
  const role = await a.client.from('wb_user_roles').select('role').eq('user_id', data.session.user.id).maybeSingle();
  if (role.error) return false;
  const pf = await a.client.from('wb_portfolios').select('id').limit(1);
  return !pf.error;
}

/* إعادة محاولة واحدة قصيرة قبل اللجوء للنسخة المحفوظة (عطل عابر في الخادم أو الشبكة) */
const pause = (ms) => new Promise(r => setTimeout(r, ms));

/* v6.32: عامل الخدمة: فتح المنصة دون اتصال وتثبيتها على الشاشة الرئيسية */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || BACKEND !== 'supabase') return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  /* v6.43.1: إصدار جديد يتولى والتبويب مفتوح → شريط هادئ «تحديث جاهز» بدل خليط من ملفات إصدارين */
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) showUpdateBar(); });
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
    /* التبويب المفتوح طويلاً يكتشف النشر الجديد عند العودة إليه، وكل ساعة */
    const check = () => { if (!document.hidden && navigator.onLine) reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', check);
    setInterval(check, 3600000);
  }).catch(e => console.warn('sw:', e.message));
}
function showUpdateBar() {
  if (document.querySelector('.update-bar')) return;
  const bar = document.createElement('div');
  bar.className = 'offline-bar update-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `<b>تحديث جديد للمنصة جاهز</b> حدّث الصفحة لتعمل بالإصدار الأحدث. ما حفظته لن يضيع.
    <button class="btn sm" type="button">⟳ حدّث الآن</button>`;
  bar.querySelector('button').addEventListener('click', () => location.reload());
  document.querySelector('.shell')?.prepend(bar);
}

async function boot() {
  registerServiceWorker();
  document.documentElement.dir = 'rtl';
  document.documentElement.lang = 'ar';

  /* Shell layout */
  const shell = document.querySelector('.shell');
  if (!shell) {
    console.error('No .shell element found');
    return;
  }
  shell.innerHTML = `
    <header class="app-header" id="shell-header"></header>
    <div id="app-root"></div>
  `;
  const appRoot = document.getElementById('app-root');
  renderShellHeader(document.getElementById('shell-header'));

  /* Pick adapter */
  let adapter;
  if (BACKEND === 'local') {
    adapter = new LocalAdapter();
    setConn('local', 'وضع محلي على هذا الجهاز');
  } else {
    adapter = new SupabaseAdapter();
  }

  /* v6.9: نتيجة رابط البريد تُقرأ قبل إنشاء العميل لأنه يمسح العنوان بعد قراءته */
  const authLink = readAuthLink(location.hash, location.search);

  /* Init adapter (creates the Supabase client; no data reads yet) */
  try {
    await adapter.init();
  } catch (e) {
    /* v6.7: لا تحوّل صامت للوضع المحلي: كان يُظهر بيانات قديمة ويحفظ
       التعديلات في المتصفح وحده فتضيع. نعرض الخطأ مع إعادة المحاولة. */
    console.error('Adapter init failed:', e);
    if (await tryOffline(appRoot, null, 'init: ' + (e?.message || e))) return;   /* v6.32: نسخة محفوظة للقراءة */
    setConn('error', 'غير متصل');
    showFatal(appRoot, 'تعذّر الاتصال بالخادم', 'تحقق من اتصال الإنترنت ثم أعد المحاولة. لم يُحفظ أي تعديل خارج الخادم.');
    return;
  }

  /* ─── بوابة المصادقة (v4.4) — قبل أي تحميل للبيانات ─── */
  if (BACKEND === 'supabase' && adapter.client) {
    auth = new AuthManager(adapter.client);
    setConn('loading', 'التحقق من الجلسة…');
    try { await auth.restore(); } catch (e) { console.warn('session restore failed:', e.message); }
    if (authLink) history.replaceState(null, '', location.pathname);
    /* v6.32: دون اتصال تتعذّر استعادة الجلسة أو قراءة الدور؛ النسخة المحفوظة تُفتح للقراءة */
    if (!navigator.onLine && await tryOffline(appRoot, auth.user?.id || null)) return;
    if (auth.user && auth.role === null) {   /* v6.42.1: محاولة ثانية قبل النسخة المحفوظة */
      await pause(1500);
      try { await auth.fetchRole(); } catch (e) { auth.roleError = e?.message || String(e); }
    }
    if (auth.user && auth.role === null && await tryOffline(appRoot, auth.user.id, 'role: ' + (auth.roleError || 'تعذّرت قراءة الدور'))) return;

    /* v6.9: رابط استعادة صالح → كلمة مرور جديدة قبل أي شيء آخر */
    if (authLink?.kind === 'recovery' && auth.user) {
      setConn('local', 'تعيين كلمة المرور');
      await new Promise((resolve) => renderSetPassword(appRoot, auth, resolve));
      toastSuccess('تم تحديث كلمة المرور');
    }

    if (!auth.user) {
      setConn('local', 'غير مسجّل');
      await new Promise((resolve) => {
        renderLogin(appRoot, auth, () => resolve(),
          { notice: authLink?.kind === 'error' ? authLink.message : '' });
      });
    }

    /* مسجّل لكن بانتظار التفعيل */
    if (auth.user && !auth.canRead) {
      setConn('local', 'بانتظار التفعيل');
      renderPending(appRoot, auth, () => location.reload());
      return;
    }

    setConn('ok', 'متصل');
    /* v6.28: أخطاء المتصفح تصل للمالك (بعد الدخول فقط: الإرسال يتطلب جلسة) */
    installErrorMonitor(adapter);
    /* v6.18: تذكير بمفتاح المرور (بعد رابط الدعوة يظهر ولو أُجّل سابقاً) */
    setTimeout(() => maybeNudgePasskey(auth, { force: authLink?.kind === 'link' }), 1500);
    /* خروج من تبويب آخر → عودة لشاشة الدخول */
    auth.onChange((event) => { if (event === 'SIGNED_OUT') location.reload(); });
  }

  /* v6.7: التذييل كان «Powered by» بلا اسم؛ صار يعرض الإصدار */
  const foot = document.querySelector('.shell-footer');
  if (foot) foot.innerHTML = `<span class="pb-label">${escape(APP.name_ar)}</span><span class="pb-name">الإصدار ${escape(APP.version)}</span>`;
  if (BACKEND === 'supabase') watchNetwork();
  store = new Store(adapter);
  setLiveCouncils(() => (store?.full?.councils ? store.councils.map(c => c.id) : []));
  if (auth) store.attachAuth(auth);
  syncRoleAttr();
  router = new Router();

  /* أعد رسم الترويسة الآن بعد توفر المستخدم والدور */
  renderShellHeader(document.getElementById('shell-header'));
  if (BACKEND === 'supabase' && auth) setConn('ok', 'متصل');

  /* v5.2: هيكل انتظار (Skeleton) — إدراك أداء أفضل من الفراغ */
  appRoot.innerHTML = `
    <div class="skeleton-page" aria-busy="true" aria-label="جارٍ التحميل">
      <div class="sk sk-title"></div>
      <div class="sk-row">
        <div class="sk sk-card"></div><div class="sk sk-card"></div>
        <div class="sk sk-card"></div><div class="sk sk-card"></div>
      </div>
      <div class="sk sk-block"></div>
    </div>`;

  try {
    try { await store.boot(); }
    catch (e) { console.warn('store boot retry:', e?.message || e); await pause(1500); await store.boot(); }
    refreshNavHints();
  } catch (e) {
    console.error('Store boot failed:', e);
    if (await tryOffline(appRoot, auth?.user?.id || null, 'load: ' + (e?.message || e))) return;
    showFatal(appRoot, 'تعذّر تحميل البيانات', friendlyError('تفاصيل: ' + (e.message || e)));
    setConn('error', 'خطأ في التحميل');
    return;
  }

  /* v4.8: ابدأ من أول صفحة مسموحة إن كان الافتراضي محجوباً */
  if (auth && !auth.isOwner && auth.allowedViews) {
    const current = (location.hash.slice(1) || startRoute()).split('?')[0];
    const KEY = { tree:'tree', board:'portfolios', portfolios:'portfolios', portfolio:'portfolios',
                  project:'portfolios', workbench:'workbench' };
    if (KEY[current] && !auth.canSee(KEY[current])) {
      location.hash = auth.firstAllowedView();
    }
  }


  /* Initial route */
  router.init(appRoot);
  initCommandPalette(store, router);

  /* v6.32: نسخة للقراءة دون اتصال. v6.43.1: تُحفظ بعد كل تغيير، وعند مغادرة التبويب، وكل 5 دقائق */
  if (BACKEND === 'supabase' && auth?.user) {
    autoSnapshot(store, auth);
    persistStorage();
  }

  /* v6.48: ما تجاوز مدة الاحتفاظ في المحذوفات يُحذف نهائياً (المالك وحده) */
  store.purgeExpired().then(n => { if (n) router.refresh(); }).catch(e => console.warn('trash purge skipped:', e?.message || e));

  /* v6.49: فتح المخطِّط بالجلسة نفسها (تذكرة لمرة واحدة) */
  if (auth?.user) setPlannerSSO(store.adapter);

  /* v6.6: ربط الخطط المنشأة في المخطِّط تلقائياً عند الإقلاع وعند العودة للتبويب */
  const linkPending = () => resolvePendingPlans(store).then(n => { if (n) router.refresh(); });
  linkPending();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) linkPending(); });

  /* v6.13: استيراد الخطط المربوطة كمراحل أساسية، وتحديثها عند العودة من المخطِّط */
  const syncPlans = (force) => store.loadPlanData(force).then(changed => { if (changed) router.refresh(); });
  syncPlans(true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncPlans(false); });
  window.addEventListener('manzuma:plans-changed', () => syncPlans(true));

  /* v5.6: شارة المقترحات المعلّقة (للمالك) + تحديث دوري خفيف */
  if (auth?.isOwner) {
    refreshPendingBadge();
    refreshReportsBadge(adapter);
    /* v6.0: لا استطلاع أثناء إخفاء التبويب؛ تحديث فوري عند العودة */
    setInterval(() => { if (!document.hidden) { refreshPendingBadge(); refreshReportsBadge(adapter); } }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshPendingBadge(); });
  }

  /* Realtime (v4.3) — تحديث حي بين الأجهزة */
  if (BACKEND === 'supabase' && adapter.subscribe) {
    store.startRealtime(() => {
      toastSuccess('تم تحديث البيانات من جهاز آخر ⟳');
      router.refresh();
    }).then(ok => {
      if (ok) setConn('ok', 'متصل · مزامنة حية');
    }).catch(() => {});
  }
}

/* Run boot when DOM ready */
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

/* Expose for debugging */
window.__manzuma = { get store(){ return store; }, get router(){ return router; } };
