/**
 * app.js
 * Application entry point.
 *  - Boots data adapter (Supabase or local fallback)
 *  - Loads state into Store
 *  - Initializes hash-based router
 *  - Mounts the appropriate view based on the route
 *
 * Routes (hash-based):
 *   #admin?tab=structure|tags|works|workbench|archive|data|governance → مركز «الإدارة» (v6.65)
 *   #portfolios · #archive · #data-health → تُحوَّل إلى تبويبها في «الإدارة» (replace، فلا يدور زر الرجوع)
 *   #portfolio?pf=ID&focus=ID     → Portfolio detail
 *   #project?id=ID                → Project detail (with Gantt)
 *   #workbench[?concept=ID]       → Formations workbench
 *   #workshops · #workshop?id=    → ورش العمل (W1)
 *   #map?mt=rel&rl_*=…            → خريطة العلاقات (S-3؛ T5: وضع في الخريطة، و#relations يُحوَّل)
 *   #councils[?gv=councils|pf|brands|tree] → «الكيانات» كلها؛ و#org?o=ID[&tab=] → صفحة الكيان
 *   #reqs?tpl=1                   → قوالب متطلبات المجالس (U4)
 *   #resources[?rt=&rid=]         → الموارد: الأفراد والجهات (U2)
 *   #orbit[?c=ID[&pf=ID]]         → المدار
 *   #meeting[?c=ID[&pf=ID]]       → المدار مع فتح وضع الاجتماع (v6.8.3)
 */

import { BACKEND, APP } from '../config.js';
import { Store } from './store.js';
import { LocalAdapter } from './data/local-adapter.js';
import { SupabaseAdapter, FETCH_MAX } from './data/supabase-adapter.js';
import './data/clickup-adapter.js';
import { renderPortfolioDetail } from './views/portfolio.js';
import { renderItem, renderConcept } from './views/item.js';
import { openQuickCreate } from './components/quick-create.js';
import { bindWorkBadges } from './components/work-badges.js';   /* V3 */
import { canOpenView, canOpenHref } from './view-guard.js';
import { badgeFilterRoute } from './badges-model.js';   /* V3 */
import { syncEmptyGuide } from './components/empty-guide.js';   /* N5 */
import { renderWorkbench } from './views/workbench.js';
import { renderCouncils } from './views/councils.js';
import { renderOrbit } from './views/orbit.js';
import { renderTasks } from './views/tasks.js';
import { viewAccess } from './components/cockpit.js';   /* R1: صلاحية العدّ الواحدة */
import { renderMyWorks } from './views/my-works.js';   /* v6.74 */
import { renderDesk } from './views/desk.js';   /* R5 «مكتب التشغيل» */
import { renderRisks } from './views/risks.js';   /* v6.74 (WP12a) */
import { renderBrands } from './views/brands.js';
import { renderMatrix } from './views/matrix.js';
import { renderBoard } from './views/board.js';   /* v6.56: «كل المحافظ» */
import { redirectLegacy, hashOf, toolsMenu } from './admin-tabs-model.js';   /* v6.65 */
import { redirectRoute, routeHash } from './route-redirects.js';
import { syncLeadReadOnly } from './lead-readonly.js';   /* T2 */
/* T2: «القيادة» على صفحة تُقرأ ترفض الكتابة في طبقة البيانات؛ الرسالة هادئة بزر يبدّل الوضع في مكانه */
let lastRefuse = 0;
setWriteGate((act) => navMode() === 'lead' && leadReadOnly(location.hash.slice(1)) && !(act === 'decision' && leadDecides(location.hash.slice(1))), () => {
  if (Date.now() - lastRefuse < 1500) return;
  lastRefuse = Date.now();
  try { toastUndo(LEAD_RO_MSG, () => { const o = [...document.querySelectorAll('.mode-opt[data-mode="ops"], .mode-mi[data-mode="ops"]')].find(x => x.getClientRects().length) || document.querySelector('.mode-opt[data-mode="ops"]'); o?.click(); }, { label: 'انتقل إلى التشغيل' }); } catch { /* بلا رسائل */ }
});
import { syncDrawer } from './components/drill-drawer.js';   /* R4: درج التفصيل */   /* S5: دمج المكرر */
import { exportBackup, importBackup, pinBaseline, registerOpeners } from './components/data-tools.js';   /* v6.65 */
/* T2: البداية بالوضع (startRouteFor في nav-model.js): القيادة ← الملخص، التشغيل ← اليوم */
import { initCommandPalette, setPaletteAccess, rememberVisit, openManage } from './components/command-palette.js';
import { resolvePendingPlans, setPlannerSSO } from './components/planner-view.js';
import { AuthManager, ROLE_LABELS, readAuthLink } from './auth.js';
import { renderLogin, renderPending, renderSetPassword } from './views/login.js';
import { openAccessModal } from './components/access-modal.js';
import { openBriefMailer } from './components/brief-mailer.js';
import { openPasskeysModal, maybeNudgePasskey } from './components/passkeys.js';
import { openPushSettings } from './components/push-settings.js';   /* v6.68: إشعارات الدفع */
import { unsubscribe as pushUnsubscribe, reconcileOwner as pushReconcileOwner } from './push.js';
import { icon } from './icons.js';   /* v6.57 */
import { buildNav, navForMode, MODES, navKeyOf, shortcutAction, tabHref, leadReadOnly, leadDecides, pageName, orgTabs, shownOrgTab, documentTitle, startRouteFor, MODE_NOTE, MODE_PREF, showsTools, tabAllowed, opsToolGroups, PULSE_ROUTE_KEYS, ORG_TAB_OF_GV, GV_OF_ORG_TAB } from './nav-model.js';
import { setLiveCouncils, setOrgResolver, parseFilters, rememberScope, noteScope, setPassiveScope, bootTabScope, parseScopedContext, rememberContext, noteContext, peekContext, peekScope, dropScopeFilters, dropContextCouncil } from './filters.js';
import { currentPer } from './dates.js';
import { parseContext, hasContextParams, contextParams, normCtx, setActiveFilter, activeFilter, CTX_PARAMS, PER_KEY, migrateLegacyTags, migrateBoardCouncil } from './context-model.js';   /* R3 */
import { contextFilter } from './health-model.js';   /* R3 */
import { renderContextBar, bindContextTags } from './components/context-bar.js';   /* R3 */
import { visibleOrg } from './components/board-context.js';
import { resolveScope, setScope, hashRoute, effectiveParams } from './scope.js';
import { setDisplayScope, fixCouncilName } from './terms.js';   /* T3 «لغة واحدة» */
import { applyLevel, resolveLevel, urlLevel, levelRouteParams, orgsList, switchToast, sameLevel, levelName, brandScopeCouncilIds, OUTSIDE_VIEWS, WORK_VIEWS, workHome, workLevel, workRouteParams, openedPlace, awayNote, outsideNote, coherentPageFilters, listValue, asList, portfolioScopeParams, liveOrg } from './level-model.js';   /* V1 */
import { councilsWithoutOrg, bannerText } from './data-setup-model.js';   /* S4 */
import { renderLevelBar } from './components/level-bar.js';   /* V1 */   /* U1 */   /* v6.61، v6.64، v6.71 */
import { isTypingTarget, pinnedIndexOf, dropStaleCouncil, STALE_COUNCIL_MSG } from './scope-sync.js';   /* v6.60 */
import { openScopeSwitcher, closeScopeSwitcher } from './components/scope-switcher.js';   /* v6.60 */
import { pushRecent, getPinned } from './scope-model.js';   /* v6.60 */
import { openGuide } from './components/guide.js';
import { Outbox } from './outbox.js';
import { OutboxAdapter } from './data/outbox-adapter.js';
import { remoteSim } from './data/remote-sim.js';
import { mountOutboxUI } from './components/outbox-ui.js';
import { count as countAr } from './ar.js';
import { autoSnapshot, persistStorage, stampAr, loadSnapshot, snapshotUsable, OfflineAuth, SnapshotAdapter, ageAr, wipeDeviceData, reconcileSnapshot } from './offline.js';
import { installErrorMonitor, openFeedback, openReports, refreshReportsBadge } from './components/reports.js';
import { toast, dropToast, toastError, toastSuccess, toastInfo, toastUndo, friendlyError } from './components/toast.js';
import { setWriteGate, systemWrite, LEAD_RO_MSG } from './write-gate.js';   /* T2: بوابة الكتابة الواحدة */
import { openForm, confirm as confirmDialog } from './components/modal.js';
import { escapeText as escape } from './utils.js';
import { setHubAccess, renderSectionTabs, navMode, setNavMode } from './components/hub-tabs.js';
import { crumbsForPage } from './crumbs-model.js';
import { crumbsHtml, setCrumbGuard } from './components/crumbs.js';
import { syncEntityBar } from './components/entity-bar.js';   /* T4 */
import { settleEdits } from './components/edit-guard.js';   /* P1b */
import { unifiedRoute } from './components/work-merge-dialog.js';   /* v6_120 */
import { mark as perfMark, summary as perfSummary, progressText } from './perf.js';   /* v6.74 */
import { routeContext } from './route-context.js';
import { renderLazy, nextToken, currentToken } from './lazy-view.js';   /* v6.74 */
import { mountPlanBell } from './components/plan-bell.js';
import { resetAiProbe } from './workshop-ai-actions.js';
import { installAutoRefresh, isBusy } from './auto-refresh.js';   /* G */
import { connState } from './conn-state.js';
import { installCardsLive, onCardsPage } from './cards-live.js';
import { own } from './own-action.js';
import { setUndoRefresh } from './components/undo.js';   /* G */
import { isOpenTask, writtenTasks } from './task-core.js';
import { arrived } from './task-share.js';
import { noteSignIn } from './app-events.js';

let store = null;
let router = null;
let auth = null;
let outbox = null;   /* «الكتابة دون اتصال»: طابور التعديلات */

/* مسار البداية بالوضع، و APP.default_view احتياطاً */
function startRoute() {
  try {
    /* T2: «القيادة» تبدأ بالملخص (#home) إن سمحت الصلاحية به، و«التشغيل» باليوم (#today: المكتب) */
    return navMode() === 'lead' && tabAllowed('overview', navAccess()) ? startRouteFor('lead') : startRouteFor('ops');
  } catch { return APP.default_view; }
}

/* G: اشتراك عام واحد: إعادة رسم المسار الحالي (مجمّعة بإطار)، وتحديث شارة «المحذوفات»، وربط «تراجع» بإعادة الرسم */
let consistencyWired = null, liveCards = null;
function syncTrashBadge() {
  const el = document.getElementById('trash-badge');
  if (!el) return;
  const n = store?.trashEnabled ? (store.trash?.().length || 0) : 0;
  el.textContent = String(n);
  el.hidden = !n;
}
function wireConsistency() {
  consistencyWired?.stop();
  setUndoRefresh(() => router?.softRefresh());
  consistencyWired = installAutoRefresh({ store, refresh: () => { dropToast('news'); router?.softRefresh(); }, root: document.getElementById('app-root') });
  store.subscribe(() => syncTrashBadge());
  syncTrashBadge();
}

/* ─── Router (hash-based) ───────────────────────────────────────── */
class Router {
  constructor() {
    this.appRoot = null;
    this.currentRoute = null;
    window.addEventListener('hashchange', () => this.handle());
    /* v6.105 (م7): خط الأساس الساري والحكم المختوم يُحمَّلان بعد الإقلاع؛ «اليوم» يُعاد رسمه بهما (لوحته تقرؤهما) */
    window.addEventListener('manzuma:baseline-data', () => {
      if (this.appRoot && location.hash.slice(1).split('?')[0] === 'today') this.refresh();
    });
  }
  init(appRoot) {
    this.appRoot = appRoot;
    this.context = routeContext(appRoot, APP.pilot);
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
  /* G: إعادة رسم تلقائية بعد تغيّر البيانات (auto-refresh.js) — المسار من الرابط الحالي (قد كُتب بـreplaceState)، بلا حركة دخول */
  softRefresh() {
    const raw = location.hash.slice(1);
    if (raw) {
      const [view, qs] = raw.split('?');
      const params = {};
      if (qs) qs.split('&').forEach(pair => { const [k, v] = pair.split('='); params[decodeURIComponent(k)] = v !== undefined ? decodeURIComponent(v) : ''; });
      this.currentRoute = { view, params };
    }
    this.render();
  }
  handle() {
    restoreLeadOnBack();   /* P1b (task-09) */
    /* S5: تحويل #tree صار في redirectRoute (route-redirects.js) داخل render */
    const hash = location.hash.slice(1) || startRoute();
    const [view, queryStr] = hash.split('?');
    const params = {};
    if (queryStr) {
      queryStr.split('&').forEach(pair => {
        const [k, v] = pair.split('=');
        params[decodeURIComponent(k)] = v !== undefined ? decodeURIComponent(v) : '';
      });
    }
    /* R4: تغيّر الدرج وحده (dr) لا يعيد رسم الصفحة: يفتح الدرج أو يغلقه فوقها */
    const prev = this.currentRoute;
    const strip = (p) => { const o = { ...(p || {}) }; delete o.dr; return JSON.stringify(Object.keys(o).sort().map(k => [k, String(o[k])])); };
    if (prev && this._drawn && prev.view === view && (prev.params?.dr || params.dr) && strip(prev.params) === strip(params)) {
      this.currentRoute = { view, params };
      syncDrawer({ store, router: this, view, params, mode: navMode() });
      return;
    }
    this.currentRoute = { view, params };
    this._drawn = true;
    this.render(this.context?.begin([view, view === 'councils' ? params.gv : view === 'org' || view === 'admin' ? params.tab : ''].filter(Boolean).join('/')));
  }
  /* N5: يُستدعى عند الرسم وعند كل تغيّر في البيانات (أول عمل يُضاف يُخفي الدليل) */
  syncGuide(view = this.currentRoute?.view) {
    try { syncEmptyGuide(this.appRoot, (location.hash.slice(1).split('?')[0] === view ? location.hash.slice(1) : view), store.full || store.state,   /* S1: كل البيانات لا المجلس الحالي وحده */
       { canWrite: auth ? !!auth.canWrite : true, onNew: () => openQuickCreate(store, this) }); }
    catch (e) { console.warn('empty guide:', e); }
  }
  navigate(view, params = {}) {
    if (view === 'councils' && params?.f_c) params = { ...params, f_c: asList(view, params.f_c) };   /* T4: تصفية «المجالس» بمجلس واحد من الأزرار فلتر لا رابط؛ وفتح المجلس navigate('council') */
    const qs = Object.entries(params)
      .filter(([_,v]) => v !== undefined && v !== null && v !== '')
      .map(([k,v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    location.hash = view + (qs ? '?' + qs : '');
  }
  render(arrive) {
    if (!this.appRoot || !store?.state) return;
    /* حتى المسار المحجوب يلغي الرسم المؤجّل للمسار السابق. */
    const viewToken = nextToken();
    let { view, params } = this.currentRoute;
    /* v6.65: الروابط القديمة ← تبويبها في «الإدارة» مع كل معاملات النطاق (replace فلا يدور زر الرجوع) */
    const adm = redirectLegacy(view, params);
    const legacy = adm || redirectRoute(view, params, (() => { const g = guardAuth(); return { canSeePortfolios: !g || g.canSee('portfolios'), canSeeTree: !g || g.canSee('tree'), orgsEnabled: !!store.orgsEnabled, brandsEnabled: !!store.brandsEnabled, levelOrg: routeLevel(view, params).orgId || '', levelBrand: routeLevel(view, params).brandId || '' }; })());   /* S5: دمج المكرر؛ T4: بالكيان الساري */
    if (legacy) {
      try { history.replaceState(history.state, '', location.pathname + location.search + (adm ? hashOf(legacy) : routeHash(legacy))); } catch {}
      this.currentRoute = legacy;
      window._markActiveNav?.();
      return this.render(arrive);
    }
    /* v6_120: رابط سجل وُحّد ← السجل الباقي، بتبويبه ومستواه كما هما (قبل قراءة المستوى، فلا يُؤخذ من مكان القديم) */
    const uni = unifiedRoute(store.full, view, params);
    if (uni) {
      const qs = Object.entries(uni.params).filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
      try { history.replaceState(history.state, '', location.pathname + location.search + '#' + view + '?' + qs); } catch {}
      this.currentRoute = { view, params: uni.params };
      if (uni.name) toastInfo(`وُحّد «${uni.name}» في هذا السجل`);
      return this.render(arrive);
    }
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
    /* وحّد مستوى الرابط والصفحة قبل حساب النطاق والرسم. */
    const boot = !booted; booted = true;
    const newTab = boot && bootTabScope(navReloaded());
    setPassiveScope(WORK_VIEWS.has(view) ? 'off' : 'tab');   /* الرسم لا يحفظ: المحفوظ للاختيار الصريح وحده */
    const fresh = !history.state?.mwLv;   /* مدخل تاريخ لم يُرسم من قبل (لا رجوع ولا إعادة رسم) */
    setDisplayScope('');   /* T3: القمة وما خارج المستويات تُبقي لاحقة الكيان */
    if (!OUTSIDE_VIEWS.has(view) && store.orgsEnabled) {
      /* روابط خريطة العلاقات القديمة تختار المستوى نفسه. الاختيار الصريح يسبق الرابط القديم والذاكرة. */
      const legacyOrg = view === 'map' && params.mt === 'rel' && params.rl_o && params.rl_o !== '__none';   /* T5: #relations ← #map?mt=rel */
      if (legacyOrg) {
        params = { ...params, f_o: params.f_o ?? params.rl_o };
        delete params.rl_o;
      }
      /* P1b: مستوى التبويب مصدر واحد: صفحة العمل تقرؤه ولا تكتبه، ورابطها يتبعه (ومنه الرجوع إليها بعد تغيير المستوى).
         يغيّره رابط مشارَك في تبويب جديد أو رابط لُصق بمستوى صريح، وللتبويب وحده لا للمحفوظ */
      const work = WORK_VIEWS.has(view), lvBefore = peekScope();
      if (work) {
        const at = workLevel(view, params, store.full, { boot: newTab, fresh });
        if (at) noteScope({ o: [at.orgId].filter(Boolean), b: [at.brandId].filter(Boolean) }, 'tab');
        const cur = tabLevel();
        /* رجوع إلى عمل بعد تغيير المستوى: الدرج والأصل يخصان المستوى السابق فيسقطان (كما في navLevel) */
        if (('f_o' in params || 'f_b' in params) && !sameLevel(cur, urlLevel(view, params, store.full))) { params = { ...params }; delete params.dr; delete params.from; }
        params = workRouteParams(params, cur, { keepCtx: view === 'portfolio' }).params;
      }
      const eff = effectiveParams(params);
      const lvl = resolveLevel(view, eff, store.full);
      { const oid = (WORK_VIEWS.has(view) ? workHome(view, params, store.full)?.orgId : lvl?.orgId) || (view === 'org' ? params.o : null); setDisplayScope(oid ? (store.orgById(oid)?.name_ar || '') : ''); }   /* T3: لا لاحقة كيان داخل نطاقه */
      const ap = work ? { params, changed: params !== this.currentRoute.params } : levelRouteParams(view, params, eff, lvl, store.full);
      if (ap.changed || legacyOrg) {
        params = ap.params;
        this.currentRoute = { view, params };
        const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
        try { history.replaceState(history.state, '', location.pathname + location.search + '#' + view + (qs ? '?' + qs : '')); } catch {}
        /* R6: على «كل المحافظ» لا يُكتب مجلس النطاق في الرابط؛ المحفوظ يبقى للصفحات الأخرى */
        try { const pf0 = parseFilters(params); if (view === 'board' && !('f_c' in params)) pf0.c = peekScope().c; noteScope(pf0); } catch {}
      }
      if (fresh) { try { history.replaceState({ ...history.state, mwLv: 1 }, ''); } catch { /* بلا تاريخ */ } }
      /* R4: درج من مستوى سابق لا يبقى مفتوحاً على مستوى جديد (أي مسار غيّر المستوى) */
      /* C2: والأصل (from) كذلك: قائمة من مستوى سابق لا تُخطى في مستوى جديد */
      /* P1b: فتح عمل لا يغيّر المستوى، فالأصل يبقى معه من أي كيان (تغيير الشريط يمر بـnavLevel الذي يسقطهما صراحةً) */
      if ((params.dr || params.from) && lastLevel && !sameLevel(lastLevel, lvl)) {
        params = { ...params }; delete params.dr; delete params.from;
        this.currentRoute = { view, params };
        const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
        try { history.replaceState(history.state, '', location.pathname + location.search + '#' + view + (qs ? '?' + qs : '')); } catch {}
      }
      /* فتح كيان أو مجلس اختيارٌ صريح للمستوى فيُحفظ: بمدخل جديد وحده، لا أول رسم من رابط مشارَك ولا رجوع إلى صفحة رُسمت،
         ولا تبويب رئيسي يفتح كيان التبويب نفسه */
      const place = !boot && fresh ? openedPlace(view, params, lvl) : null;
      if (place) {
        const at = lvBefore, same = (k) => String(at[k] || []) === String(place[k]);
        if (!same('o') || !same('b') || (place.c.length && !same('c'))) { try { rememberScope(place); } catch { /* تفضيل */ } }
      }
      /* وغيره ينقل مستوى التبويب وحده (ولو لم يقرأ العرض النطاق بنفسه) */
      if (!work && !sameLevel(lvl, tabLevel())) { try { noteScope({ ...parseFilters(params), o: [lvl.orgId].filter(Boolean), b: [lvl.brandId].filter(Boolean) }); } catch { /* تفضيل */ } }
      const msg = work ? null : switchToast(store.full, lastLevel, lvl, { byBar: levelByBar });
      if (msg && !hiddenOrg(view, params) && seenLevel(lvl) === lvl) { try { toastInfo(msg); } catch {} }
      lastLevel = lvl;
    } else if (store.orgsEnabled) lastLevel = resolveLevel(view, effectiveParams(params), store.full);   /* P1b: ما خارج المستويات يعرف مستوى التبويب أيضاً */
    levelByBar = false;
    if (view === 'org' && params.o) setDisplayScope(hiddenOrg(view, params) ? '' : store.orgById(params.o)?.name_ar || '');   /* T3: صفحة الكيان نطاقه */
    const scope = resolvedScope(view, params);
    if (scope.councilId && scope.councilId !== store.councilId) store.setCouncil(scope.councilId);
    if (scope.pfId && view === 'portfolio') { try { pushRecent(scope.pfId); } catch {} }
    syncCouncilTitle();
    syncRoleAttr();

    /* v4.8: حارس الصفحات المسموحة */
    /* v6.65: «الإدارة» للكاتب والمالك والمقترح، وللمشاهد الذي يرى الهيكل (تبويبات للقراءة)؛
       حصر التبويبات (الحوكمة للمالك، وإصلاحات البيانات له) داخل renderAdmin */
    const ga = guardAuth();   /* V2: الوضع المحلي بحصر mw-local-access */
    if (!canOpenView(view, params, ga, store)) {
      const fallback = ga.firstAllowedView();
      toastInfo('هذه الصفحة غير متاحة لحسابك');
      this.navigate(fallback);
      return;
    }

    syncTasksBadge();
    { const na = navAccess(); setHubAccess(na ? (k) => na.canSee(k) : null, na); }   /* v6.40 */
    renderSectionTabs(document.getElementById('section-tabs'), store);   /* S-1: تبويبات القسم */
    setPaletteAccess(auth ? { canSee: (k) => auth.canSee(k), canWrite: auth.canWrite } : null);   /* v6.41 */
    rememberVisit(view, params);
    /* N5: الحالة الفارغة المرشدة (مكوّن واحد لكل صفحات التنقل؛ زر الكتابة للكاتب وحده) */
    this.syncGuide(view);
    const root = this.appRoot;
    /* R2: الوضع يصل إلى الصفحة: الصفحات المشتركة (نظرة، المحافظ، المجالس، الخطة، اليوم) ترسم بحسبه */
    const mode = navMode();
    document.body.dataset.mode = mode;
    /* R3 «شريط السياق»: الصفحات المشتركة في الوضعين تحمل الفترة والوسوم (الرابط أولاً ثم آخر سياق)،
       وغيرها يطبّقها فقط إن حملها الرابط صراحة (قائمة رقم «نظرة» من رابطه) */
    {
      /* الربع الحالي المكتوب برقمه (رابط أو علامة قديمة) يُكتب «per=»: افتراضي، فلا يُشارَك ولا يُستعاد ربعاً بعينه */
      if (params[PER_KEY] && params[PER_KEY] === currentPer()) {
        params = { ...params, [PER_KEY]: '' };
        this.currentRoute = { view, params };
        try { history.replaceState(history.state, '', '#' + view + '?' + new URLSearchParams(params).toString()); } catch { /* بلا تاريخ */ }
      }
      /* T2: أقسام المكتب (مهامي · مشاريعي · الطابور) قوائم كصفحاتها القديمة: السياق من الرابط وحده (فعدد الطابور = رقم «ينتظر قراري») */
      const shared = CTX_VIEWS.has(view) && !(view === 'today' && params.dk && params.dk !== 'today');
      /* P1a: صفحات الحكم بلا شريط (المجلس، المصفوفة، المدار، المحفظة، قائمة الرقم، أقسام المكتب) بالسياق المشترك نفسه
         (الرابط ثم المحفوظ ثم الربع الحالي)، فحكم النطاق واحد في كل صفحة، وفترتها تُكتب بشارة صغيرة مكان الشريط */
      const quiet = !shared && (view === 'today' || (view === 'portfolio' && !params.manage) || ['matrix', 'orbit', 'council'].includes(view)
        || (view === 'structure' && PULSE_ROUTE_KEYS.includes(parseFilters(params).fh)));
      let cx = null;
      if (shared) {
        /* R3: الروابط القديمة بفلتر النوع/الحالة (f_k/f_s) في الصفحات المشتركة تُنقل إلى الوسوم (xt/xs)، فلا فلتر خفي */
        const mig = migrateLegacyTags(params);
        if (mig) {
          params = mig;
          try { history.replaceState(history.state, '', '#' + view + '?' + new URLSearchParams(params).toString()); } catch { /* بلا تاريخ */ }
        }
        /* R6: f_c على «كل المحافظ» ← وسم المجلس xc (لا رقائق مجالس ولا فلتر خفي) */
        const bc = view === 'board' ? migrateBoardCouncil(params, peekContext()) : null;
        if (bc) {
          /* النطاق الصريح في الرابط لمستوى التبويب كما يفعل parseScoped (فيبقى مجلس النطاق للصفحات الأخرى وللشارة)،
             وحقول النطاق الفارغة (f_o= …) تُسقط كي لا تعني «الكل» صراحة فتحجب المحفوظ؛ غير الفارغة تبقى */
          noteScope(parseFilters(params));
          params = Object.fromEntries(Object.entries(bc.params).filter(([k, v]) => !(['f_o', 'f_pf', 'f_b', 'f_e'].includes(k) && !v)));
          noteContext(bc.ctx);
          try { history.replaceState(history.state, '', '#' + view + '?' + new URLSearchParams(params).toString()); } catch { /* بلا تاريخ */ }
        }
        const r = parseScopedContext(params);
        cx = r.ctx;
        /* R6 (كـL6 coherentPageFilters): وسم المجلس على «الأعمال» وصفحة الكيان لا يبقى لمجلس خارج المستوى (لا نتيجة فارغة صامتة بعد تبديل الكيان) */
        if ((view === 'board' || view === 'org') && store.orgsEnabled && cx.tags.c?.length) {
          const inLv = applyLevel(store.full, resolveLevel(view, effectiveParams(params), store.full));
          const keepC = cx.tags.c.filter(id => inLv.has(id));
          if (keepC.length !== cx.tags.c.length) {
            cx = { ...cx, tags: { ...cx.tags, c: keepC } };
            noteContext(cx);
            params = { ...Object.fromEntries(Object.entries(params).filter(([k]) => !CTX_PARAMS.includes(k))), ...contextParams(cx) };
            try { history.replaceState(history.state, '', '#' + view + '?' + new URLSearchParams(params).toString()); } catch { /* بلا تاريخ */ }
          }
        }
        if (r.restored) {
          params = { ...params, ...contextParams(cx) };
          try { history.replaceState(history.state, '', '#' + view + '?' + new URLSearchParams(params).toString()); } catch { /* بلا تاريخ */ }
        }
      } else if (quiet) {
        /* P1b: الرجوع إلى بيت محفظة رُسم من قبل يُبقي آخر سياق اختاره المستخدم كما يُبقي مستواه، لا سياق المدخل القديم */
        const own = hasContextParams(params) && (view !== 'portfolio' || fresh);
        cx = normCtx(own ? parseContext(params) : peekContext());
        noteContext(cx);
        if (!own && (hasContextParams(params) || Object.keys(contextParams(cx)).length)) {   /* المحفوظ يُكتب في الرابط كالصفحات المشتركة: يُشارَك، و✕ يغيّره */
          params = { ...Object.fromEntries(Object.entries(params).filter(([k]) => !CTX_PARAMS.includes(k))), ...contextParams(cx) };
          this.currentRoute = { view, params };
          try { history.replaceState(history.state, '', '#' + view + '?' + new URLSearchParams(params).toString()); } catch { /* بلا تاريخ */ }
        }
      } else if (hasContextParams(params) && !['item', 'project', 'concept'].includes(view)) cx = parseContext(params);   /* غيرها (الخريطة، الإدارة…): بالسياق الصريح في الرابط وحده؛ وصفحة العمل والمفهوم بلا سياق: لا فلتر خفي عليها */
      setActiveFilter(cx ? contextFilter(store, cx) : null);
      renderContextBar(document.getElementById('ctx-bar'), { show: shared, chip: quiet && !['tasks', 'projects'].includes(params.dk), full: store.full || {}, ctx: cx || { per: '', tags: {} }, onChange: goContext, pageCouncils: pageCouncilsOf(view, params) });
    }
    let pending;
    const lazy = (key, loader, pick, args = [root, store, this, params]) => {
      if (arrive) {
        const wait = document.createElement('p');
        wait.className = 'it-muted';
        wait.setAttribute('role', 'status');
        wait.textContent = 'جارٍ تحميل الصفحة…';
        root.replaceChildren(wait);
      }
      const onError = (e) => {
        console.error('lazy view:', e);
        if (arrive) {
          const retry = document.createElement('button');
          retry.className = 'btn sm';
          retry.textContent = 'إعادة تحميل الصفحة';
          retry.onclick = () => this.render(arrive);
          root.replaceChildren(retry);
        }
        toastError('تعذّر تحميل الصفحة، تحقّق من الاتصال وأعد المحاولة');
      };
      pending = renderLazy(key, loader, pick, args, { token: viewToken, onError });
    };
    switch (view) {
      case 'today':                                   /* v6.17 */
        /* R5/T2: «اليوم» مكتب بأقسام (dk) في الوضعين؛ «القيادة» تقرؤه بكثافتها (renderToday بالوضع) */
        renderDesk(this.appRoot, store, this, params, viewAccess(store), { mode });
        break;
      case 'queue':                                   /* L6: «الطابور» */
        lazy('queue', () => import('./views/queue.js'), 'renderQueue');
        break;
      case 'mine':                                    /* v6.74: «مشاريعي» */
        renderMyWorks(this.appRoot, store, this);
        break;
      case 'councils':
        renderCouncils(this.appRoot, store, this, viewAccess(store), { mode });
        break;
      case 'council':   /* T4: صفحة المجلس الواحد */
        lazy('council', () => import('./views/council.js'), 'renderCouncil', [root, store, this, params, viewAccess(store), { mode, canOpen: (href) => canOpenHref(href, ga, store) }]);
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
        lazy('map', () => import('./views/map.js'), 'renderMap', [root, store, this, params, { canSeeTree: !ga || ga.canSee('tree'), ga }]);
        break;
      case 'admin':                                   /* v6.65: مركز «الإدارة» */
        lazy('admin', () => import('./views/admin.js'), 'renderAdmin');
        if (params.modal === 'proposals' && auth?.isOwner) openProposalsModal();   /* v6.68: رابط إشعار المقترحات */
        break;
      case 'build':                                   /* R5: «الهيكل» (تحرير) أداة تشغيل خارج «الإدارة» */
      case 'tags':                                    /* R5: «الوسوم» أداة تشغيل */
        lazy('admin', () => import('./views/admin.js'), 'renderAdmin', [root, store, this, { ...params, tab: view === 'build' ? 'structure' : 'tags' }, undefined, { tool: view }]);
        break;
      case 'brands':                                  /* v6.10 */
        renderBrands(this.appRoot, store, this, params);
        break;
      case 'board':                                   /* v6.56: كل المحافظ */
        renderBoard(this.appRoot, store, this, params, { mode });
        break;
      case 'risks':                                   /* v6.74: سجل المخاطر */
        renderRisks(this.appRoot, store, this, params);
        break;
      case 'snapshots':                               /* v6.85: مكتبة اللقطات (م1) */
        lazy('snapshots', () => import('./views/snapshots.js'), 'renderSnapshots');
        break;
      case 'snapshot':                                /* v6.86: القراءة التاريخية (م2) */
        lazy('compare', () => import('./views/compare.js'), 'renderSnapshotView');
        break;
      case 'compare':                                 /* v6.86: المقارنة (م2) */
        lazy('compare', () => import('./views/compare.js'), 'renderCompare');
        break;
      case 'home':                                    /* «الملخص» في كل مستوى */
        lazy('home', () => import('./views/home.js'), 'renderHome', [root, store, this, params, { canSeeTree: !ga || ga.canSee('tree') }, { mode }]);
        break;
      case 'org':                                     /* صفحة الكيان */
        lazy('org', () => import('./views/org.js'), 'renderOrg', [root, store, this, params, null, { mode }]);
        break;
      case 'matrix':                                  /* v6.11 */
        renderMatrix(this.appRoot, store, this, params);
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
        lazy('structure', () => import('./views/structure.js'), 'renderStructure');
        break;
      case 'reqs':   /* U4: قوالب المتطلبات (tpl=1)؛ وغيرها يحوّله route-redirects */
        lazy('reqs', () => import('./views/reqs.js'), 'renderReqTemplates');
        break;
      case 'resources':   /* U2: الموارد */
        lazy('resources', () => import('./views/resources.js'), 'renderResources');
        break;
      case 'relations':   /* S-3: خريطة العلاقات */
        lazy('relations', () => import('./views/relations.js'), 'renderRelations');
        break;
      case 'roadmap':   /* v6.38: جانت المحفظة الشامل */
        /* Q3: صفحة «الخطة» واحدة بمبدّل عرض (pv)؛ الملف التنفيذي ونظرة 2027 صفحتان وثيقتان */
        if (params.view === 'executive') lazy('executive-file', () => import('./views/executive-file.js'), 'renderExecutiveFile');
        else if (params.view === 'overview') lazy('overview-2027', () => import('./views/overview-2027.js'), 'renderOverview');
        else lazy('plan-page', () => import('./views/plan-page.js'), 'renderPlanPage', [root, store, this, params, { mode }]);
        break;
      case 'workshops':
      case 'workshop':
        lazy('workshops', () => import('./views/workshops.js'), 'renderWorkshops', [this.appRoot, store, this, view === 'workshop' ? { ...params, id: params.id || '__none' } : params]);
        break;
      case 'workbench':
        renderWorkbench(this.appRoot, store, this, params);
        break;
      default:
        location.hash = startRoute();
        return;
    }
    if (WORK_VIEWS.has(view)) syncAwayNote(this.appRoot, view, params);
    syncPlace(view, params);
    if (arrive) {
      const done = () => { arrive(); if (focusTitleNext) { focusTitleNext = false; focusPageTitle(this.appRoot); } };
      if (pending) pending.then(ok => { if (ok && currentToken() === viewToken) done(); });
      else done();
    }
    /* R4: درج التفصيل في «القيادة» (dr في الرابط) بعد رسم الصفحة */
    /* T2: صفحة تشغيل في «القيادة» تُقرأ بلا أفعال تعديل (لا شريط ولا تحويل) */
    syncLeadReadOnly(this.appRoot, mode === 'lead' && leadReadOnly(location.hash.slice(1)));
    const dd = () => syncDrawer({ store, router: this, view, params, mode });
    if (pending) pending.then(ok => { if (ok && currentToken() === viewToken) { syncPlace(view, params); dd(); } });
    else dd();
  }
}

/* T4: الكيان الساري قبل التحويل: المكتوب في الرابط، وإلا المستوى المحفوظ ('' في القمة، ومع عدة كيانات) */
function routeLevel(view, params) {
  if (!store?.orgsEnabled || !store.full) return {};
  try { return resolveLevel(view, 'f_o' in params ? params : effectiveParams(params), store.full) || {}; } catch { return {}; }
}
/* كيان في الرابط لا يراه هذا الحساب: لا يُذكر اسمه في المسار ولا العنوان ولا شريط المستوى ولا الإشعار */
const seenLevel = (lv) => (lv?.orgId && store.orgById(lv.orgId) && !visibleOrg(store, lv.orgId) ? { orgId: null, brandId: null } : lv);
const hiddenOrg = (view, params) => view === 'org' && !!params.o && !!store?.full && store.orgsEnabled && !visibleOrg(store, params.o);
/* T4: أين أنا: مسار صفحات القوائم (#page-crumbs)، واسم الكيان الملتصق على الهاتف (كيان السجل في صفحة العمل، وإلا المستوى) */
function syncPlace(view, params) {
  const hidden = hiddenOrg(view, params);
  if (hidden) params = {};
  else if (view === 'org') params = { ...params, tab: shownOrgTab(params.tab, orgTabs(navAccess(), { brands: !!store.brandsEnabled })) };   /* المسار باسم القسم المعروض لا المطلوب */
  const ga = guardAuth(), full = store.full, level = store.orgsEnabled && !hidden ? seenLevel(lastLevel) : null;
  const can = (href) => canOpenHref(href, ga, store);
  setCrumbGuard(can);
  const host = document.getElementById('page-crumbs');
  if (host) { host.dataset.view = view; host.innerHTML = crumbsHtml(crumbsForPage(full, { view, params, level })); }
  const at = !store.orgsEnabled || OUTSIDE_VIEWS.has(view) ? null : WORK_VIEWS.has(view) ? workHome(view, params, full) : level;
  const o = liveOrg(full, at?.orgId);
  syncEntityBar({ org: o && { id: String(o.id), name: o.name_ar || '' }, own: view === 'org', open: !!o && can('#org?o=' + encodeURIComponent(o.id)) });
}


/* P1b: سطر «📍» فوق صفحة العمل حين يعيش خارج المستوى المختار: الشريط لا يتغيّر، والصفحة تقول أين هو */
function syncAwayNote(root, view, params) {
  if (!store.orgsEnabled) return;
  const n = awayNote(store.full, view, lastLevel, workHome(view, params, store.full));
  if (!n || !root) return;
  const p = document.createElement('p');
  p.className = 'away-note';
  p.dataset.awayNote = '';
  p.innerHTML = `<span aria-hidden="true">📍</span> ${escape(n.text)}.${n.href ? ` <a href="${escape(n.href)}">انتقل إلى مستوى «${escape(n.name)}»</a>` : ''}`;
  const nav = root.querySelector('.it-navbar, .breadcrumb, [data-crumbs]');
  if (nav) nav.after(p); else root.prepend(p);
}
/* التذييل: الاسم والإصدار هنا، ورابط «Powered by Milestone Impact» ثابت في index.html (يظهر حتى في شاشة الدخول) */
function stampFooter() {
  const el = document.querySelector('.shell-footer .pb-app');
  if (el) el.innerHTML = `${escape(APP.brand)} <b>الإصدار ${escape(APP.version)}</b>`;
}

/* P1b (mob-08): بعد النقر على الشريط الفرعي ينتقل التركيز إلى عنوان الصفحة الجديدة (كان يضيع على body) */
let focusTitleNext = false;
function focusPageTitle(root) {
  const h = [...(root?.querySelectorAll('h1, h2') || [])].find(x => x.getClientRects().length);
  if (!h) return;
  if (!h.hasAttribute('tabindex')) h.tabIndex = -1;
  h.focus({ preventScroll: true });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('#section-tabs a[href^="#"], [data-og-tabs] a[href^="#"]');
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && a.getAttribute('href') !== location.hash) focusTitleNext = true;
}, true);

/* ─── P1b: تبديل الوضع بإعلان ───
   «عدّل في التشغيل» ([data-to-ops]) يبقى في الصفحة نفسها. و«افتح في التشغيل» (درج القيادة) انتقالٌ تبعه تبديل الوضع:
   يُعلَن، والرجوع إلى الصفحة التي بدأ منها يعيد «القيادة» بإعلان ما لم يبدّل المستخدم الوضع بنفسه بعدها. */
let opsByLink = false;
function restoreLeadOnBack() {
  if (!opsByLink || !history.state?.mwLead) return;
  opsByLink = false;
  if (navMode() !== 'ops') return;
  setNavMode('lead');
  window._markActiveNav?.();
  toastInfo('عدت إلى «القيادة»: الصفحات للقراءة واعتماد القرار');
}
window.addEventListener('manzuma:open-in-ops', (e) => {
  const href = String(e.detail?.href || '');
  if (!href.startsWith('#')) return;
  if (navMode() === 'lead') {
    try { history.replaceState({ ...history.state, mwLead: 1 }, ''); opsByLink = true; } catch { /* بلا تاريخ */ }
    setNavMode('ops');
    toast('انتقلت إلى «التشغيل» للتعديل. زر الرجوع يعيدك إلى «القيادة»', 'info', 5000);
  }
  location.hash = href;
  window._markActiveNav?.();
});
document.addEventListener('click', (e) => {
  const toOps = e.target.closest?.('[data-to-ops]');
  if (!toOps || navMode() !== 'lead') return;
  const inDialog = !!toOps.closest('.mode-lock-note');
  opsByLink = false;
  setNavMode('ops');
  router?.render?.();
  if (!inDialog) focusPageTitle(document.getElementById('app-root'));
  toast('أنت الآن في «التشغيل»: يمكنك التعديل هنا. للعودة اختر «القيادة» من مفتاح الوضع أو قائمة الحساب', 'info', 5000);
});

/* P1b: الوضع محفوظ على الجهاز، فتبديله في تبويب آخر يسري هنا: النوافذ المفتوحة أولاً ثم الصفحة */
window.addEventListener('storage', (e) => {
  if (e.key !== MODE_PREF) return;
  settleEdits(navMode());
  window._markActiveNav?.();
  if (!isTypingTarget(document.activeElement)) router?.softRefresh?.();   /* لا يُرسم فوق حقل يُكتب فيه؛ البوابة تحمي الكتابة */
});

/* T2: روابط التنقل الرئيسي واحدة في الوضعين (buildNav بالصلاحيات): «اليوم» أولاً باسمه ثم الستة */
function navLinksHtml() {
  return buildNav(navAccess()).tabs.map(i => `<a class="nav-link" data-nav="${i.key}" href="${tabHref(i.key, null, navAccess())}">${icon(i.icon)} <span>${i.label}</span>${i.key === 'today' ? '<span class="nav-badge" id="nav-tasks-badge" hidden></span>' : ''}</a>`).join('');
}

/* ─── Header (global app header outside the view) ───────────────── */
/* V2: صلاحيات التنقل والمستوى الحالي (للتبويبات الستة) */
function navAccess() {
  const a = guardAuth();
  return a ? { canSee: k => a.canSee(k), canWrite: a.canWrite, canPropose: a.canPropose, canFinance: a === auth ? !!a.canFinance : !!store?.canFinance, restricted: !a.isOwner && !!a.allowedViews, isOwner: !!a.isOwner } : null;
}
/* الوضع المحلي بلا مصادقة: مرآة allowed_views من mw-local-access إن ذُكرت views (كما في reqs-actions).
   تحصر فقط (لا مالك)، وتغذّي التنقل والأشرطة الفرعية وحارس الصفحات وتحويل الإقلاع معاً */
function guardAuth() {
  if (auth || BACKEND !== 'local') return auth;
  let la = null;
  try { la = JSON.parse(localStorage.getItem('mw-local-access') || 'null'); } catch { la = null; }
  if (!la || !Array.isArray(la.views)) return null;
  const views = la.views.map(String);
  const canSee = (k) => views.includes(k);
  return { canSee, allowedViews: views, isOwner: false, canWrite: la.role === 'owner' || la.role === 'editor', canPropose: false,
    firstAllowedView: () => ['tree', 'portfolios', 'workbench'].find(canSee) || 'today' };
}
function currentLevel() {
  if (!store?.full || !store.orgsEnabled) return null;
  const { view, params } = hashRoute();
  try { return resolveLevel(view, effectiveParams(params), store.full); } catch { return null; }
}

function renderShellHeader(rootHeader) {
  /* v4.4.1: قبل اكتمال المصادقة تُعرض ترويسة مصغّرة بلا أدوات */
  const authed = BACKEND === 'local' || (auth && auth.canRead);
  if (!authed) {
    rootHeader.innerHTML = `
      <div class="lhs">
        <h1 class="h1 brand" dir="ltr"><svg class="brand-mark" viewBox="0 0 74 16" aria-hidden="true" focusable="false"><circle class="bm-1" cx="8" cy="8" r="8"/><circle class="bm-2" cx="27.3" cy="8" r="8"/><circle class="bm-3" cx="46.6" cy="8" r="8"/><circle class="bm-4" cx="66" cy="8" r="8"/></svg><span class="sr-only">${escape(APP.brand)}</span></h1>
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
  /* v6.65: قائمة الحساب: مفاتيح المرور والملاحظات والدليل والخروج (المعرّفات كما كانت) */
  const userChip = `
      <div class="acct-menu">
        <button type="button" class="user-chip acct-btn" id="btn-account" aria-haspopup="menu" aria-expanded="false" aria-controls="acct-pop"
          aria-label="الحساب" title="${escape(auth?.user?.email || 'الحساب')}"><span class="acct-ic" aria-hidden="true">👤</span>
          ${auth?.user ? `<span class="user-role" data-role="${escape(auth.role)}">${escape(ROLE_LABELS[auth.role] || auth.role)}</span>
          <span class="user-email" dir="ltr">${escape(auth.user.email)}</span>` : ''}
          <span class="acct-caret" aria-hidden="true">▾</span>
        </button>
        <div class="tools-pop acct-pop" id="acct-pop" role="menu" hidden>
          <div class="tools-head mode-mi-head" role="presentation">وضع العرض</div>
          <div class="tools-head mode-mi-head mode-mi-note" role="presentation">${escape(MODE_NOTE)}</div>
          ${MODES.map(m => `<button class="tools-item mode-mi" role="menuitemradio" data-mode="${m.key}" aria-checked="${navMode() === m.key}" title="${escape(m.hint)}">${escape(m.label)}</button>`).join('')}
          <span class="tools-sep mode-mi-head" role="separator"></span>
          <div class="acct-tools" role="presentation" data-acct-tools></div>
          ${auth?.user ? '<button class="tools-item" role="menuitem" id="btn-passkeys">🔑 مفاتيح المرور</button>' : ''}
          ${auth?.user || BACKEND === 'local' ? '<button class="tools-item" role="menuitem" id="btn-push">🔔 الإشعارات</button>' : ''}
          ${auth?.user ? '<button class="tools-item" role="menuitem" id="btn-feedback">💬 أرسل ملاحظة</button>' : ''}
          <button class="tools-item" role="menuitem" id="btn-guide">📘 دليل سريع</button>
          ${auth?.user ? '<span class="tools-sep" role="separator"></span><button class="tools-item" role="menuitem" id="btn-signout">⎋ تسجيل الخروج</button>' : ''}
        </div>
      </div>`;
  /* v6.65: قائمة ⚙ مجمّعة بعناوين، 8 بنود على الأكثر (toolsMenu في admin-tabs-model) */
  const toolGroups = toolsMenu(auth, { trash: store?.trashEnabled ? (store.trash?.().length || 0) : 0 });
  const toolsHtml = toolGroups.map((g, gi) => `${gi ? '<span class="tools-sep" role="separator"></span>' : ''}
          <div class="tools-head" role="presentation">${escape(g.head)}</div>
          ${g.items.map(i => {
            const inner = `<span aria-hidden="true">${i.icon}</span> ${escape(i.label)}${i.badgeId ? ` <span class="pending-badge${i.badge != null ? ' tnum' : ''}" id="${i.badgeId}"${i.badge ? '' : ' hidden'}>${i.badge || ''}</span>` : i.badge ? ` <span class="pending-badge tnum">${i.badge}</span>` : ''}`;
            if (i.href) return `<a class="tools-item" role="menuitem" id="${i.id}" href="${escape(i.href)}">${inner}</a>`;
            return `<button class="tools-item" role="menuitem" id="${i.id}"${i.manage ? ' data-manage="admin" title="ابحث عن مجلس أو محفظة أو خط أو عمل وأدِره من ورقة إجراءاته"' : ''}>${inner}</button>`;
          }).join('')}`).join('');

  const nav = buildNav(navAccess());   /* v6.57، V2 */

  rootHeader.innerHTML = `
    <div class="lhs">
      <h1 class="h1 brand"><a href="#councils?f_o=" dir="ltr" title="الكيانات" aria-label="${escape(APP.brand)} — الكيانات"><svg class="brand-mark" viewBox="0 0 74 16" aria-hidden="true" focusable="false"><circle class="bm-1" cx="8" cy="8" r="8"/><circle class="bm-2" cx="27.3" cy="8" r="8"/><circle class="bm-3" cx="46.6" cy="8" r="8"/><circle class="bm-4" cx="66" cy="8" r="8"/></svg><span class="sr-only">${escape(APP.brand)}</span></a></h1>
      <div class="lv-row" id="level-row" hidden><nav class="lv-bar" id="level-bar" aria-label="المستوى"></nav></div>
      <div class="sub brand-sub">
        <span class="ver">الإصدار ${APP.version}</span>
      </div>
    </div>
    <div class="rhs">
      <div class="conn" id="conn" data-state="loading">
        <span class="conn-dot"></span>
        <span id="conn-text">جارٍ الاتصال…</span>
      </div>
      ${userChip}
      <span id="plan-bell-slot"></span>
      <button class="btn btn-search" id="btn-search" aria-label="بحث سريع (Ctrl+K)" title="بحث سريع في كل المجالس">🔍 <span>بحث</span> <kbd>Ctrl K</kbd></button>
      <div class="mode-box">
      <div class="mode-sw" role="radiogroup" aria-label="وضع العرض" aria-describedby="mode-note">
        ${MODES.map(m => `<button type="button" class="mode-opt" role="radio" data-mode="${m.key}" aria-checked="${navMode() === m.key}" tabindex="${navMode() === m.key ? 0 : -1}" title="${escape(m.hint)}">${escape(m.label)}</button>`).join('')}
      </div>
      <span class="sr-only" id="mode-note" data-mode-note>${escape(MODE_NOTE)}</span>
      </div>
      <nav class="main-nav" aria-label="التنقل الرئيسي">
        ${navLinksHtml()}
      </nav>
      ${canWrite ? '<button class="btn primary qc-btn" id="btn-new" type="button" aria-label="إضافة">＋ إضافة</button>' : ''}
      <div class="tools-menu">
        <button class="btn btn-tools" id="btn-tools" aria-haspopup="menu" aria-expanded="false" aria-controls="tools-pop" aria-label="الأدوات" title="الأدوات">${icon('apps')} <span class="btn-tools-tx">الأدوات</span></button>
        <div class="tools-pop" id="tools-pop" role="menu" hidden>
          <div class="optools" id="optools-pop" role="presentation" data-optools></div>
          <div class="optools" role="presentation" data-ops-tools>${toolsHtml}</div>
        </div>
      </div>
      <nav class="util-nav" aria-label="خارج المستوى">
        ${nav.util.map(i => `<a class="util-link" data-nav="${i.key}" href="${i.href}" aria-label="${escape(i.label)}" title="${escape(i.label + ' — ' + i.hint)}">${icon(i.icon)}<span class="util-tx">${escape(i.label)}</span></a>`).join('')}
      </nav>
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
        if (!pop.hidden) [...pop.querySelectorAll('.tools-item')].find(x => x.offsetParent !== null)?.focus();   /* P1b (mob-09): كقائمة الحساب */
      } else {                                        /* نقر عنصر بداخلها أو خارجها: أغلق */
        closePop();
      }
    });
    document.addEventListener('keydown', (e) => {
      const pop = document.getElementById('tools-pop');
      if (e.key === 'Escape' && pop && !pop.hidden) { closePop(); document.getElementById('btn-tools')?.focus(); }
    });
    window.addEventListener('hashchange', closePop);
    /* v6.65: قائمة الحساب بالآلية نفسها */
    const closeAcct = () => {
      const pop = document.getElementById('acct-pop'), btn = document.getElementById('btn-account');
      if (pop) pop.hidden = true;
      if (btn) btn.setAttribute('aria-expanded', 'false');
    };
    document.addEventListener('click', (e) => {
      const btn = document.getElementById('btn-account'), pop = document.getElementById('acct-pop');
      if (!pop || !btn) return;
      if (btn.contains(e.target)) {
        pop.hidden = !pop.hidden;
        btn.setAttribute('aria-expanded', String(!pop.hidden));
        if (!pop.hidden) [...pop.querySelectorAll('.tools-item')].find(x => x.offsetParent !== null)?.focus();
      } else closeAcct();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const open = document.getElementById('acct-pop');
        if (open && !open.hidden) { closeAcct(); document.getElementById('btn-account')?.focus(); }
        return;
      }
      /* الأسهم داخل القائمتين المفتوحتين */
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
      const pop = ['tools-pop', 'acct-pop'].map(id => document.getElementById(id)).find(p => p && !p.hidden && p.contains(document.activeElement));
      if (!pop) return;
      const items = [...pop.querySelectorAll('.tools-item')].filter(x => x.offsetParent !== null);
      const i = items.indexOf(document.activeElement);
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      e.preventDefault();
      items[n]?.focus();
    });
    window.addEventListener('hashchange', closeAcct);
  }

  /* الحالة النشطة لروابط التنقل (مبدأ Visibility of System Status).
     */
  const markActiveNav = () => {
    const route = location.hash.slice(1) || startRoute();
    const current = navKeyOf(route);   /* T2: مفتاح واحد في الوضعين */
    const header = rootHeader;
    /* V2: وجهة كل تبويب تتبع المستوى الحالي (f_o/f_b)، فتبديل التبويب يبقي المستوى */
    const lvl = currentLevel();
    header.querySelectorAll('.main-nav .nav-link[data-nav]').forEach(a => { a.setAttribute('href', tabHref(a.dataset.nav, lvl, navAccess(), route)); });
    /* T2: التبويبات واحدة في الوضعين؛ الصلاحيات وحدها تخفي */
    const mode = navMode();
    const shown = new Set(navForMode(mode, navAccess()).tabs.map(t => t.key));
    header.querySelectorAll('.main-nav .nav-link[data-nav]').forEach(a => { a.hidden = !shown.has(a.dataset.nav); });
    header.querySelectorAll('.mode-opt').forEach(b => { const on = b.dataset.mode === mode; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    header.querySelectorAll('.mode-mi').forEach(b => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
    document.body.dataset.navMode = mode;
    document.body.dataset.mode = mode;   /* R2: كثافة الوضع وألوانه (tokens.css) */
    /* L4/T2: «＋ إضافة» وصيانة ⚙ في «التشغيل» وحده. وقائمة ⚙ الأدوات بالصلاحيات والمستوى ونطاق العمل:
       في «التشغيل» مجمّعة بالفعل (متابعة · بناء · صيانة)، وفي «القيادة» صفحات القراءة وحدها (وعلى الهاتف الضيق في قائمة الحساب) */
    const tools = showsTools(mode), [view, qs = ''] = route.split('?'), pf = view === 'portfolio' && new URLSearchParams(qs).get('pf');
    const groups = opsToolGroups(navAccess(), lvl, route, { mode, pfScope: pf && lvl ? portfolioScopeParams(store.full, pf, lvl) : null });
    const itemHtml = (i, key) => `<a class="tools-item" role="menuitem" ${key}="${i.key}" href="${escape(i.href)}"${i.active ? ' aria-current="page"' : ''}><span aria-hidden="true">${i.icon}</span> ${escape(i.label)}</a>`;
    const sep = '<span class="tools-sep" role="separator"></span>';
    header.querySelectorAll('#btn-new').forEach(el => { el.hidden = !tools; });
    header.querySelectorAll('.tools-menu').forEach(el => { el.hidden = !tools && !groups.length; });
    const opsPop = header.querySelector('#optools-pop');
    if (opsPop) {
      opsPop.innerHTML = groups.map((g, gi) => `${gi ? sep : ''}
          <div class="tools-head" role="presentation" data-optools-group="${g.key}">${escape(g.label)}</div>
          ${g.items.map(i => itemHtml(i, 'data-optool')).join('')}`).join('') + (tools ? sep : '');
    }
    const acct = header.querySelector('[data-acct-tools]');
    if (acct) acct.innerHTML = tools || !groups.length ? '' : `<div class="tools-head" role="presentation">الأدوات</div>${groups[0].items.map(i => itemHtml(i, 'data-acct-tool')).join('')}${sep}`;
    header.querySelectorAll('.nav-link[data-nav], .util-link[data-nav]').forEach(a => {
      const active = a.dataset.nav === current;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  };
  markActiveNav();
  /* Q2: مفتاح الوضع (radiogroup: النقر والأسهم وHome/End) */
  const sw = rootHeader.querySelector('.mode-sw');
  const pickMode = (m, focus = false) => {
    if (m === navMode()) return;
    opsByLink = false;
    setNavMode(m);
    markActiveNav();
    renderSectionTabs(document.getElementById('section-tabs'), store);
    router?.render?.();   /* R2: الصفحة نفسها تُرسم بالوضع الجديد */
    if (focus) {   /* L4: على الهاتف في «التشغيل» يعود المفتاح إلى قائمة الحساب، فالتركيز إلى زر الحساب */
      const opt = sw?.querySelector(`.mode-opt[data-mode="${m}"]`);
      (opt?.getClientRects().length ? opt : rootHeader.querySelector('#btn-account'))?.focus();
    }
    const lab = MODES.find(x => x.key === m);
    try { toastInfo(`وضع ${lab.label}: ${lab.hint}`); } catch {}
  };
  sw?.addEventListener('click', (e) => { const b = e.target.closest('.mode-opt'); if (b) pickMode(b.dataset.mode); });
  /* على الهاتف الضيق يُطوى المفتاح في قائمة الحساب */
  rootHeader.querySelectorAll('.mode-mi').forEach(b => b.addEventListener('click', () => pickMode(b.dataset.mode)));
  sw?.addEventListener('keydown', (e) => {
    const keys = MODES.map(m => m.key), i = keys.indexOf(navMode());
    /* RTL: السهم الأيسر يتقدم */
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? keys.length - 1
      : ['ArrowLeft', 'ArrowDown'].includes(e.key) ? (i + 1) % keys.length
      : ['ArrowRight', 'ArrowUp'].includes(e.key) ? (i - 1 + keys.length) % keys.length : -1;
    if (n < 0) return;
    e.preventDefault();
    pickMode(keys[n], true);
  });
  if (window._markActiveNav) window.removeEventListener('hashchange', window._markActiveNav);
  window._markActiveNav = markActiveNav;
  window.addEventListener('hashchange', markActiveNav);

  syncCouncilTitle();
  bindScopeKeys();
  bindContextTags((k, v) => {   /* R3: شارة بطاقة ← رقاقة السياق المطابقة */
    const { params } = hashRoute();
    const cur = activeFilter()?.ctx || parseContext(params);
    const tags = { ...(cur.tags || {}) };
    tags[k] = [...new Set([...(tags[k] || []), String(v)])];
    goContext({ ...cur, tags });
  });
  bindWorkBadges({ onFilter: badgeFilter, onLevel: (orgId) => orgId && pickLevel({ orgId, brandId: null }, { byBar: false }) });   /* V3 */

  /* دليل سريع */
  rootHeader.querySelector('#btn-guide')?.addEventListener('click', () => openGuide(auth));

  /* تسجيل الخروج */
  rootHeader.querySelector('#btn-signout')?.addEventListener('click', async () => {
    /* تعديلات لم تُرسل تُفقد بالخروج: تأكيد صريح */
    const n = outbox?.count() || 0;
    const out = async () => {
      await pushUnsubscribe(auth.client).catch(() => {});   /* v6.68: قبل الخروج (الدالة تحتاج رمز الدخول) */
      await wipeLocalData();
      await auth.signOut();
      location.reload();
    };
    /* v6.69 (UX3): حوار التطبيق لا confirm المتصفح */
    if (n) confirmDialog({ title: 'الخروج', message: `لديك ${countAr(n, 'edit')} لم تُرسل وستُفقد بالخروج.`,
      confirmLabel: 'اخرج وتجاهلها', danger: true, onConfirm: out });
    else await out();
  });

  /* المقترحات (owner) */
  rootHeader.querySelector('#btn-proposals')?.addEventListener('click', () => openProposalsModal());

  /* v6.65: مفتاح المحفظة المسطّحة انتقل إلى «الإدارة ← الحوكمة» (data-tools.toggleFlat) */
  if (store) mountPlanBell(store, rootHeader.querySelector('#plan-bell-slot'));

  /* إدارة المستخدمين (owner) */
  rootHeader.querySelector('#btn-users')?.addEventListener('click', () => openAccessModal({ store, auth }));
  rootHeader.querySelector('#btn-new')?.addEventListener('click', quickCreateHere);   /* v6.34، V3 */
  rootHeader.querySelector('#btn-reports')?.addEventListener('click', () => openReports(store.adapter));
  rootHeader.querySelector('#btn-feedback')?.addEventListener('click', () => openFeedback(store.adapter));
  rootHeader.querySelector('#btn-passkeys')?.addEventListener('click', () => openPasskeysModal(auth));
  rootHeader.querySelector('#btn-push')?.addEventListener('click', () => openPushSettings(auth));

  /* v6.65: أدوات البيانات في data-tools.js (تُستدعى من هنا ومن تبويب «البيانات») */
  rootHeader.querySelector('#btn-export')?.addEventListener('click', () => exportBackup(store));
  rootHeader.querySelector('#btn-import')?.addEventListener('click', () => importBackup(store, router));
  rootHeader.querySelector('#btn-baseline')?.addEventListener('click', () => pinBaseline(store, router));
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

/* v6.1: عنوان الترويسة = المجلس الحالي (يُحدَّث دون إعادة رسم الترويسة) */
/* v6.60: الشارة تتبع النطاق المشتق من الرابط (deriveScope): محفظة ← «● مجلس › محفظة»، مجلس واحد ← «● مجلس»، وإلا «◎ كل المحافظ» */
function currentScope() {
  const [view, qs = ''] = (location.hash.slice(1) || '').split('?');
  return resolvedScope(view, Object.fromEntries(new URLSearchParams(qs)));
}
/* U1: الشارة والصفحات من مصدر واحد (js/scope.js): الرابط أولاً ثم النطاق المحفوظ */
function resolvedScope(view, params = {}) { return resolveScope(view, params, store); }
/* V1: شريط المستوى بجوار الشعار يحل محل الشارة: Value ← الكيان ← البراند، وفلتر الصفحة رقاقة بعده */
let lastLevel = null, levelByBar = false;
/* مستوى التبويب (الاختيار الصريح أو آخر كيان فُتح): مصدر واحد تقرؤه صفحات العمل */
const tabLevel = () => urlLevel('', effectiveParams({}), store?.full);
let booted = false;   /* P1b: أول رسم في هذا التحميل (رابط مشارَك) غير التنقل بعده، أياً كانت صفحته */
const navReloaded = () => { try { return performance.getEntriesByType('navigation')[0]?.type === 'reload'; } catch { return false; } };
function syncCouncilTitle() {
  const el = document.getElementById('level-bar');
  const { view, params } = hashRoute();
  const sc = currentScope();
  const label = sc.label;
  const full = store?.full || null;
  const outside = OUTSIDE_VIEWS.has(view);
  const hidden = hiddenOrg(view, params);
  const level = full && store.orgsEnabled && !hidden ? seenLevel(resolveLevel(view, effectiveParams(params), full)) : { orgId: null, brandId: null };
  /* فلتر الصفحة (مجلس/محفظة من الرابط أو المحفوظ)؛ صفحة التفاصيل نفسها ليست فلتراً */
  const detail = ['portfolio', 'item', 'project', 'concept', 'council'].includes(view);
  const filter = !detail && ['portfolio', 'council', 'councils'].includes(label.kind)
    ? { kind: label.kind, text: label.kind === 'portfolio' && label.council ? `${label.council} › ${label.portfolio}` : label.short } : null;
  if (el) {
    const setup = full && store.orgsEnabled && !orgsList(full).length && canSetupOrgs()
      ? { text: (store.councils || []).length ? 'رتّب المجالس في كيانات' : 'أنشئ أول كيان', href: '#build' } : null;
    renderLevelBar(el, { full, level, view, outside: outside ? outsideNote(view) : '', filter, setup, canOrg: (id) => visibleOrg(store, id),
      onPick: (lv) => pickLevel(lv), onClearFilter: () => clearPageFilter(sc) });
  }
  const rowEl = document.getElementById('level-row');
  if (rowEl) rowEl.hidden = !(full && store.orgsEnabled);
  syncSetupBanner(view, full, outside || detail);
  document.title = documentTitle([fixCouncilName(pageName(hidden ? 'org' : location.hash.slice(1), full, { access: navAccess(), orgs: !!store?.orgsEnabled, brands: !!store?.brandsEnabled })), detail ? '' : filter ? filter.text : levelName(full, level)], APP.brand);
  window._markActiveNav?.();   /* V2: روابط التبويبات بالمستوى */
}
/* V1: اختيار مستوى من الشريط: يبقى في التبويب نفسه، وصفحات التفاصيل تعود إلى ما يناسب المستوى */
/* S4: لافتة المالك «لديك N مجالس بلا كيان — رتّبها» على صفحات المستوى الأعلى؛ تُخفى بـ✕ حتى يتغيّر العدد، وتختفي عند 0 */
const DS_OFF = 'wb_setup_banner_off';
function syncSetupBanner(view, full, skip) {
  const el = document.getElementById('setup-banner');
  if (!el) return;
  const unplaced = !skip && !['admin', 'build'].includes(view) && full && store?.orgsEnabled && canSetupOrgs() ? councilsWithoutOrg(full) : [];
  const k = unplaced.length;
  let off = '';
  try { off = localStorage.getItem(DS_OFF) || ''; } catch {}
  const show = k > 0 && off !== String(k);
  const key = show ? String(k) : '';
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.hidden = !show;
  el.innerHTML = show ? `<a href="#build?at=setup" data-ds-banner>${escape(bannerText(k))}</a><button type="button" class="ds-x" data-ds-x aria-label="إخفاء اللافتة">✕</button>` : '';
  el.querySelector('[data-ds-x]')?.addEventListener('click', () => {
    try { localStorage.setItem(DS_OFF, String(k)); } catch {}
    el.hidden = true; el.dataset.key = '';
  });
}
function canSetupOrgs() {
  /* المالك وحده (كمعالج الهيكل في admin.js)، أو الوضع المحلي بلا مصادقة ولا حصر */
  if (BACKEND === 'local' && !auth) return !guardAuth();
  return !!auth?.isOwner;
}
function pickLevel(lv, { byBar = true } = {}) {
  if (!store) return;
  levelByBar = byBar;   /* V3: شارة 🔗 تنتقل بالمساعد نفسه لكن بتنبيه «انتقلت إلى…» */
  const { view, params } = hashRoute();
  if (OUTSIDE_VIEWS.has(view)) lastLevel = { orgId: lv.orgId || null, brandId: lv.brandId || null };   /* الصفحة لا تُرسم، والمستوى تغيّر */
  const sc = setScope(store, lv.brandId ? { o: [lv.orgId], b: [lv.brandId] } : lv.orgId ? { o: [lv.orgId] } : {});
  const keep = Object.fromEntries(Object.entries(params).filter(([k]) => !/^f_(o|c|pf|b|e)$/.test(k) && k !== 'council' && k !== 'dr' && k !== 'from'
    && !((view === 'relations' || (view === 'map' && params.mt === 'rel')) && ['rl_o', 'rl_c', 'rl_p', 'rl_work', 'rl_place'].includes(k))
    && !(['orbit', 'meeting'].includes(view) && k === 'c')));
  let toView = view || 'board', next = { ...keep, ...sc };
  if ((view === 'home' || view === 'org') && params.look) {
    navLevel(lv.orgId ? 'org' : 'home', { ...sc, ...(lv.orgId ? {o: lv.orgId} : {}), look: params.look });
    return;
  }
  if (view === 'structure') { delete next.pf; delete next.concept; }
  if (OUTSIDE_VIEWS.has(view)) next = { ...params };   /* الصفحات الشخصية لا تتغيّر؛ المستوى يُحفظ فقط */
  /* T4: الكيان صفحته بالتبويب المقابل، والقمة «الكيانات» بالزر المقابل */
  else if (['councils', 'org', 'council', 'portfolio', 'item', 'project', 'concept', 'brands'].includes(view)) {
    const gv = view === 'councils' ? (ORG_TAB_OF_GV[params.gv] ? params.gv : '') : view === 'org' ? GV_OF_ORG_TAB[params.tab] || ''
      : view === 'brands' ? 'brands' : view === 'council' || !canOpenHref('#board', guardAuth(), store) ? 'councils' : 'pf';
    if (view === 'brands' && lv.brandId) next = { b: lv.brandId, ...sc };
    else if (view === 'councils' && !lv.orgId) next = { ...keep, ...sc };
    else if (lv.orgId) { toView = 'org'; next = { o: lv.orgId, ...(ORG_TAB_OF_GV[gv] ? { tab: ORG_TAB_OF_GV[gv] } : {}), ...sc }; }
    else { toView = 'councils'; next = { ...(gv ? { gv } : {}), ...sc }; }
  }
  /* L6: فلتر الصفحة (f_c/f_pf) يبقى إن انتمى إلى المستوى الجديد، ويسقط ما لا ينتمي (coherentPageFilters) */
  if (!OUTSIDE_VIEWS.has(view) && toView === view && (params.f_c || params.f_pf)) {
    const coh = coherentPageFilters(store.full, lv, params);
    if (coh.f_c) next.f_c = listValue(view, params.f_c, String(coh.f_c).split(','));   /* T4: قائمة تبقى قائمة */
    if (coh.f_pf) next.f_pf = coh.f_pf;
  }
  if (toView === view && JSON.stringify(next) === JSON.stringify(params)) { levelByBar = false; syncCouncilTitle(); return; }
  navLevel(toView, next);
  if (OUTSIDE_VIEWS.has(view)) { levelByBar = false; syncCouncilTitle(); }
}
/* R3: تغيير السياق: يُحفظ ثم يُكتب في الرابط (بقية المعاملات كما هي، ولو فارغة كـf_o=) */
/* مجالس تحصر الصفحة فعلاً (لتنبيه تعارضها مع وسم المجلس): مجلس الصفحة نفسه، أو f_c حيث يُقرأ. صفحة الكيان والملخص و«الكيانات» وأزرارها لا تحصر به وإن حمله الرابط، إلا «كل المجالس» (gv=councils) */
const NO_FC = new Set(['org', 'portfolio', 'home', 'board']);
const pageCouncilsOf = (view, params) => (view === 'council' ? [String(params.id || '')] : NO_FC.has(view) && !(view === 'org' && ['councils', 'portfolios', 'tree'].includes(params.tab)) || (view === 'councils' && !['councils', 'tree'].includes(params.gv)) ? [] : String(params.f_c || '').split(',')).filter(Boolean);
const CTX_VIEWS = new Set(['home', 'board', 'councils', 'org', 'roadmap', 'today']);   /* T4: وصفحة الكيان */
function goContext(next) {
  const [v, qs = ''] = location.hash.slice(1).split('?');
  /* R6: على «كل المحافظ» وسم المجلس هو فلتر المجلس الوحيد: تغييره يُسقط مجلس النطاق المحفوظ (يبقى الكيان/البراند) */
  if (v === 'board' && String(next?.tags?.c || []) !== String(peekContext().tags.c || [])) dropScopeFilters();
  rememberContext(next);
  const q = new URLSearchParams(qs);
  for (const k of CTX_PARAMS) q.delete(k);
  if (q.get('at') && history.state?.mwAt === q.get('at')) q.delete('at');   /* وصل إليه من قبل: تغيير السياق لا يقفز إليه */
  for (const [k, val] of Object.entries(contextParams(next))) q.set(k, val);
  const str = q.toString();
  location.hash = (v || 'home') + (str ? '?' + str : '');
}
/* انتقال من الشريط: العلم levelByBar يُصفَّر في كل مسار (لم يتغيّر الرابط، أو خطأ) */
function navLevel(view, next) {
  /* R4: تغيير المستوى يغلق درج التفصيل (dr يخص المستوى السابق) */
  if (next && ('dr' in next || 'from' in next)) { next = { ...next }; delete next.dr; delete next.from; }
  const before = location.hash;
  try { router?.navigate ? router.navigate(view, next) : (location.hash = view + '?' + new URLSearchParams(next)); }
  finally { if (location.hash === before) levelByBar = false; }
}
/* V1: ✕ على رقاقة فلتر الصفحة: محفظة ← مجلسها، ومجلس ← المستوى وحده (يبقى في الصفحة) */
function clearPageFilter(sc) {
  const { view, params } = hashRoute();
  const lv = store?.orgsEnabled ? resolveLevel(view, effectiveParams(params), store.full) : { orgId: null, brandId: null };
  levelByBar = true;
  const toCouncil = params.f_pf && sc.councilId && !['councils', 'org'].includes(view);   /* T4: على «المجالس» ✕ يعيد القائمة كاملة */
  const up = toCouncil ? setScope(store, { c: [String(sc.councilId)] })
    : setScope(store, lv.brandId ? { o: [lv.orgId], b: [lv.brandId] } : lv.orgId ? { o: [lv.orgId] } : {});
  if (toCouncil && lv.orgId) { up.f_o = lv.orgId; if (lv.brandId) up.f_b = lv.brandId; }
  const keep = Object.fromEntries(Object.entries(params).filter(([k]) => !/^f_(o|c|pf|b|e)$/.test(k) && k !== 'council' && k !== 'dr' && k !== 'from'
    && !(['orbit', 'meeting'].includes(view) && k === 'c')));
  /* R6: على «كل المحافظ» مجلس الصفحة هو وسم xc؛ الصعود من المجلس يسقطه أيضاً */
  if ((view || 'board') === 'board' && !(params.f_pf && sc.councilId)) { delete keep.xc; dropContextCouncil(); }
  navLevel(view || 'board', { ...keep, ...up });
}

/* V3: شارة المحفظة/المجلس ← فلتر الصفحة (المستوى كما هو، والتبويب نفسه متى فهمت الصفحة الفلتر) */
function badgeFilter(which, id) {
  if (!store || !id) return;
  const { view, params } = hashRoute();
  const r = badgeFilterRoute(view, params, which, id, store.full);   /* كيان الهدف يغلب: الشريط والفلتر متفقان */
  router?.navigate ? router.navigate(r.view, r.params) : (location.hash = r.view + '?' + new URLSearchParams(r.params));
}
/* v6.60: فتح/إغلاق مبدّل النطاق مع مزامنة aria-expanded */
let switcherOpen = false;
function toggleScopeSwitcher(force) {
  const anchor = document.querySelector('#level-bar .lv-crumb[aria-current]') || document.getElementById('level-bar');
  const open = force ?? !switcherOpen;
  if (!open) { closeScopeSwitcher(); switcherOpen = false; return; }
  if (!store || !anchor) return;
  if (auth && !auth.canSee('portfolios')) return;
  switcherOpen = true;
  openScopeSwitcher({ store, router, anchor, access: auth, onClose: () => {
    switcherOpen = false;
  } });
}
/* v6.60: g p للمبدّل (X1: «/» صار للوحة الأوامر)، c للإنشاء، وCtrl/⌘+1..9 للمثبّتات. يُسجَّل مرة واحدة؛ في طور الالتقاط ليسبق «/» لوحة الأوامر */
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
    if (gAt && Date.now() - gAt < 1500) {
      gAt = 0;
      if ((e.code === 'KeyP' || e.key === 'p' || e.key === 'P') && shortcutAction('g p', auth)) {
        e.preventDefault(); e.stopPropagation(); toggleScopeSwitcher(true);
      }
      return;
    }
    /* X1: «c» إنشاء سريع للمحررين، والأب من النطاق الحالي */
    if ((e.key === 'c' || e.key === 'C' || e.code === 'KeyC') && !e.shiftKey && !switcherOpen && navMode() !== 'lead' && shortcutAction('c', auth)) {
      e.preventDefault(); e.stopPropagation(); quickCreateHere(); return;
    }
    if (e.key === 'g' || e.key === 'G' || e.code === 'KeyG') gAt = Date.now();
  }, true);
}

/* X1: إنشاء سريع والأب من النطاق: عنصر مفتوح ← هو، وإلا المحفظة في النطاق */
function quickCreateHere() {
  if (!store || (auth && !auth.canWrite)) return;
  if (navMode() === 'lead') return;   /* T2: الإنشاء (＋ والاختصار c) من «التشغيل» وحده */
  const [view, qs = ''] = (location.hash.slice(1) || '').split('?');
  const q = new URLSearchParams(qs);
  const itemId = view === 'item' ? q.get('id') : '';
  const parentId = itemId || currentScope().pfId || '';
  openQuickCreate(store, router, parentId ? { parentId } : {});
}
window.addEventListener('manzuma:quick-create', () => quickCreateHere());

/* v6.7: شاشة خطأ إقلاع واضحة مع إعادة المحاولة */
function showFatal(appRoot, title, desc) {
  appRoot.innerHTML = `<div class="empty-state" role="alert"><div class="icon">⚠️</div>
    <div class="title">${escape(title)}</div><div class="desc">${escape(desc)}</div>
    <div style="margin-top:14px"><button class="btn primary" id="btn-retry">⟳ إعادة المحاولة</button></div></div>`;
  appRoot.querySelector('#btn-retry').addEventListener('click', () => location.reload());
}

/* v6.7: انقطاع الشبكة يظهر فوراً، والعودة تُحدّث البيانات.
   «الكتابة دون اتصال»: التعديلات تُحفظ في الطابور، وعند العودة يُعاد الطابور أولاً ثم تُقرأ البيانات */
function watchNetwork(adapter, { chip = true } = {}) {
  let wasOffline = !navigator.onLine;
  window.addEventListener('offline', () => {
    wasOffline = true;
    if (chip) { conn.trouble = ['error', 'غير متصل بالإنترنت']; showConn(); }
    toast('انقطع الاتصال. تعديلاتك تُحفظ على هذا الجهاز وتُرسل عند عودته', 'warning', 2800, { key: 'conn' });
  });
  window.addEventListener('online', async () => {
    const queued = adapter?.pendingCount || 0;
    if (!wasOffline && !queued) return;
    wasOffline = false;
    if (chip) { conn.trouble = ['loading', 'إعادة الاتصال…']; showConn(); }
    try {
      if (queued) await adapter.replay({ force: true }).catch(e => console.warn('outbox replay:', e?.message || e));
      await store?.reload(); router?.refresh();
      if (chip) { conn.trouble = null; showConn(); }
      toast(queued ? 'عاد الاتصال وأُرسلت تعديلاتك المحفوظة' : 'عاد الاتصال وحُدّثت البيانات', 'success', 2800, { key: 'conn' });
    } catch { if (chip && navigator.onLine) { conn.trouble = ['error', 'تعذّر التحديث']; showConn(); } }
  });
  /* العودة للتبويب: محاولة إرسال ما بقي */
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && navigator.onLine && adapter?.pendingCount) adapter.replay({ force: true }).catch(() => {});
  });
}

/* الخروج (من الزر أو من تبويب آخر أو بانتهاء الجلسة): لا يبقى على الجهاز طابور ولا لقطة */
async function wipeLocalData() {
  try { await outbox?.clearAll(); } catch (e) { console.warn('outbox clear:', e?.message || e); }
  try { await wipeDeviceData(); } catch (e) { console.warn('snapshot clear:', e?.message || e); }   /* v6.32؛ R9: ومخزن عامل الخدمة */
}
/* R9 (SEC-3): كل خروج يمر بـ AuthManager (الزر، تبويب آخر، انتهاء الجلسة) يمسح بيانات الجهاز */
AuthManager.wipeDevice = wipeLocalData;

/* «الكتابة دون اتصال»: يغلّف المحوّل بالطابور (المحلي عبر خادم محاكى قابل للانقطاع للاختبار) */
async function wrapOutbox(remote, userId, refreshAuth = null) {
  outbox = new Outbox();
  /* بلا مستخدم معروف (Supabase): لا طابور — الكتابة مباشرة فقط */
  if (userId) await outbox.open(userId);
  return new OutboxAdapter(remote, outbox, { userId: userId || null, refreshAuth });
}

/* v6.10: شارة «مهامي» = ما التُقط ولم يُؤكَّد بعد (الموجز) */
function syncTasksBadge() {
  const b = document.getElementById('nav-tasks-badge');
  if (!b || !store?.tasksEnabled) return;
  /* v6_115: الجديد مما كتبتُه، وما وصلني ولم يُعرض في «مهامي» على هذا الجهاز */
  const n = writtenTasks(store).filter(t => t.is_new && isOpenTask(t)).length + arrived(store).length;
  b.textContent = n; b.hidden = n === 0;
}

/* الحال الحقيقية بعد الإقلاع (conn-state.js): تقدّم القراءة لا يغيّرها، والانقطاع يبقى حتى تنجح قراءة */
const conn = { local: BACKEND === 'local', booting: true, trouble: null, rt: {} };
const showConn = () => setConn(...connState(conn));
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
  const oa = await wrapOutbox(new SnapshotAdapter(snap), snap.user?.id);
  store = new Store(oa);
  setLiveCouncils(() => (store?.full?.councils ? store.councils.map(c => c.id) : []));
  setOrgResolver({ live: () => (store?.orgsEnabled ? store.orgs.map(o => o.id) : []), councils: (oid) => (store?.councilsOfOrg?.(oid) || []).map(c => c.id), brandCouncils: (bid, oid) => brandScopeCouncilIds(store?.full, bid, oid) });   /* v6.71 */
  store.attachAuth(auth);
  syncRoleAttr();
  router = new Router();
  renderShellHeader(document.getElementById('shell-header'));
  await store.boot();
  store.plans = new Map(snap.plans || []);
  store.planData = new Map(snap.planData || []);
  router.init(appRoot);
  store.subscribe(() => router.syncGuide());   /* N5 */
  wireConsistency();   /* G: إعادة رسم عامة، وشارة المحذوفات، وتراجع بعد التنقل */
  initCommandPalette(store, router);
  mountOutboxUI({ store, adapter: oa, onSynced: () => router?.refresh() });
  watchNetwork(oa, { chip: false });
  const canEdit = auth.canWrite;
  setConn('error', canEdit ? 'دون اتصال · تعديلاتك تُحفظ محلياً' : 'دون اتصال · للقراءة');
  stampFooter();
  const bar = document.createElement('div');
  bar.className = 'offline-bar';
  bar.setAttribute('role', 'status');
  const serverDown = navigator.onLine;   /* الشبكة سليمة: العطل في التحميل من الخادم لا في الاتصال */
  if (serverDown) setConn('error', canEdit ? 'تعذّر التحميل · تعديلاتك تُحفظ محلياً' : 'تعذّر التحميل · للقراءة');
  const editNote = canEdit ? 'تعديلاتك تُحفظ محلياً وتُرسل عند عودة الاتصال' : 'التعديل متوقف حتى يعود الاتصال';
  bar.innerHTML = serverDown
    ? `<b>تعذّر التحميل من الخادم</b> تعرض نسخة محفوظة على هذا الجهاز من ${escape(ageAr(snap.at))}${stampAr(snap.at) ? ` (${escape(stampAr(snap.at))})` : ''}. ${escape(editNote)}، ونعيد المحاولة تلقائياً.
       ${reason ? `<code class="offline-reason" dir="ltr">${escape(String(reason).slice(0, 240))}</code>` : ''}
       <button class="btn sm" type="button">⟳ أعد المحاولة</button>`
    : `<b>دون اتصال — ${canEdit ? 'تعديلاتك تُحفظ محلياً' : 'للقراءة'}</b> تعرض نسخة محفوظة على هذا الجهاز من ${escape(ageAr(snap.at))}${stampAr(snap.at) ? ` (${escape(stampAr(snap.at))})` : ''}. ${escape(editNote)}.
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
    <div class="cx-host" id="ctx-bar" hidden></div>
    <div class="ds-banner" id="setup-banner" role="status" hidden></div>
    <div id="entity-bar" hidden></div>
    <div id="section-tabs"></div>
    <div id="page-crumbs"></div>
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
    /* v6.74: تقدّم الجلب بصفحات في شريط الاتصال */
    adapter.onLoadProgress = (n) => { if (conn.booting) setConn('loading', progressText(n)); };   /* بعد الإقلاع: الشارة تقول الحال لا القراءة */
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
    if (authLink && authLink.kind !== 'error' && auth.user) noteSignIn(adapter);   /* فتح رابط الدخول أو الدعوة أو الاستعادة دخولٌ صريح */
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
        renderLogin(appRoot, auth, () => { noteSignIn(adapter); resolve(); },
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
    /* v6.69 (SEC-1/T3): كل خروج (تبويب آخر، انتهاء الجلسة) يلغي اشتراك الإشعارات على هذا المتصفح أيضاً */
    auth.onChange(async (event) => { if (event === 'SIGNED_OUT') liveCards?.stop(); resetAiProbe();   /* W2: فحص «حلّل» يتبع المستخدم */ if (event === 'SIGNED_OUT') { await pushUnsubscribe(auth.client).catch(() => {}); await wipeLocalData(); location.reload(); } });
    /* اشتراك متصفح بقي من مستخدم سابق لا يرثه هذا المستخدم */
    if (auth.user?.id) pushReconcileOwner(auth.user.id).catch(() => {});
  }

  stampFooter();
  /* «الكتابة دون اتصال»: الطابور حول المحوّل في الوضعين */
  const userId = auth?.user?.id || (BACKEND === 'local' ? 'local' : null);
  const tellRead = () => { if (conn.trouble?.[0] === 'error' && navigator.onLine) { conn.trouble = null; showConn(); } };   /* نجحت قراءة بعد «تعذّر التحديث» */
  adapter = await wrapOutbox(BACKEND === 'local' ? remoteSim(adapter) : adapter, userId,
    auth ? async () => { const { data, error } = await auth.client.auth.refreshSession(); return !error && data?.session?.user?.id === userId; } : null);
  adapter.addEventListener('read', tellRead);
  watchNetwork(adapter, { chip: BACKEND === 'supabase' });
  store = new Store(adapter);
  if (BACKEND === 'local') window.__mw = { store, outbox, adapter,
    get replayLog() { try { return JSON.parse(localStorage.getItem('mw-remote-log') || '[]'); } catch { return []; } } };
  setLiveCouncils(() => (store?.full?.councils ? store.councils.map(c => c.id) : []));
  setOrgResolver({ live: () => (store?.orgsEnabled ? store.orgs.map(o => o.id) : []), councils: (oid) => (store?.councilsOfOrg?.(oid) || []).map(c => c.id), brandCouncils: (bid, oid) => brandScopeCouncilIds(store?.full, bid, oid) });   /* v6.71 */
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

  /* ما بقي في الطابور يُرسل قبل التحميل (الترتيب محفوظ)، وما لم يُرسل يُسقط على البيانات */
  if (outbox.count() && navigator.onLine) { try { await adapter.replay({ force: true }); } catch (e) { console.warn('outbox replay:', e?.message || e); } }

  perfMark('boot-start');
  try {
    try { await store.boot(); }
    catch (e) { console.warn('store boot retry:', e?.message || e); await pause(1500); await store.boot(); }
    perfMark('boot-data');
  } catch (e) {
    console.error('Store boot failed:', e);
    if (await tryOffline(appRoot, auth?.user?.id || null, 'load: ' + (e?.message || e))) return;
    showFatal(appRoot, 'تعذّر تحميل البيانات', friendlyError('تفاصيل: ' + (e.message || e)));
    setConn('error', 'خطأ في التحميل');
    return;
  }

  conn.booting = false; showConn();

  /* v4.8: ابدأ من أول صفحة مسموحة إن كان الافتراضي محجوباً */
  const ga = guardAuth();   /* V2 */
  if (ga && !ga.isOwner && ga.allowedViews) {
    const current = (location.hash.slice(1) || startRoute()).split('?')[0];
    const KEY = { tree:'tree', board:'portfolios', portfolios:'portfolios', portfolio:'portfolios',
                  project:'portfolios', workbench:'workbench', workshops:'workbench', workshop:'workbench' };
    if (KEY[current] && !ga.canSee(KEY[current])) {
      location.hash = ga.firstAllowedView();
    }
  }


  /* v6.65: فاتحات الحوكمة لتبويب «الإدارة ← الحوكمة» */
  registerOpeners({
    proposals: () => openProposalsModal(),
    users: () => openAccessModal({ store, auth }), briefMail: () => openBriefMailer(store),
    reports: () => openReports(store.adapter)
  });

  /* Initial route */
  router.init(appRoot);
  store.subscribe(() => router.syncGuide());   /* N5 */
  wireConsistency();   /* G: إعادة رسم عامة، وشارة المحذوفات، وتراجع بعد التنقل */
  perfMark('first-render');
  { const p = perfSummary({ rows: store.full?.features?.loadedRows ?? null });
    if (p.first_render_ms > 4000) console.warn('slow boot (ms):', p); }
  /* R14/v6.74: جدول بلغ سقف الجلب (FETCH_MAX صف) — تحذير ظاهر لأن المجاميع قد تنقص */
  const TRUNC_AR = { decisions: 'القرارات', tasks: 'المهام', items: 'العناصر', concepts: 'المفاهيم', risks: 'المخاطر',
    finance: 'المالية', fin_links: 'روابط «رؤية»', individuals: 'الأفراد', entities: 'الجهات',
    formation_members: 'أعضاء التشكيلات', formation_entities: 'جهات التشكيلات', project_phases: 'المراحل' };
  { const cut = store.full?.features?.truncated || [];
    if (cut.length) toast(`تنبيه: بلغت ${cut.map(t => TRUNC_AR[t] || t).join(' و')} حد الجلب (${FETCH_MAX} سجل لكل جدول)، فقد تنقص المجاميع والقوائم. أبلغ مالك النظام`, 'warning', 9000, { key: 'row-limit' }); }
  initCommandPalette(store, router);
  mountOutboxUI({ store, adapter, onSynced: () => router?.refresh() });

  /* v6.32: نسخة للقراءة دون اتصال. v6.43.1: تُحفظ بعد كل تغيير، وعند مغادرة التبويب، وكل 5 دقائق */
  if (BACKEND === 'supabase' && auth?.user) {
    /* R9 (SEC-2): لقطة سابقة لمستخدم آخر أو بأرقام لمن سُحبت منه «المالية» تُمسح قبل أي حفظ */
    reconcileSnapshot(auth).catch(() => {}).finally(() => autoSnapshot(store, auth));
    persistStorage();
  }

  /* v6.48: ما تجاوز مدة الاحتفاظ في المحذوفات يُحذف نهائياً (المالك وحده) */
  systemWrite(() => store.purgeExpired()).then(n => { if (n) router.refresh(); }).catch(e => console.warn('trash purge skipped:', e?.message || e));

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

  /* البطاقات تُقرأ وحدها حين يلزم (cards-live.js). وما وصل والمستخدم يكتب ينتظر حتى يفرغ، ويُقال له إن الجديد وصل */
  const waits = () => { if (!own.recent && onCardsPage() && isBusy()) toast('وصل تحديث جديد', 'info', 15000, { key: 'news' }); };
  const cards = liveCards = installCardsLive(store, { onNews: waits });

  /* Realtime (v4.3) — تحديث حي بين الأجهزة. emit() في المتجر يعيد الرسم ويؤجله أثناء الكتابة، فلا يُرسم من هنا */
  if (BACKEND === 'supabase' && adapter.subscribe) {
    store.startRealtime(() => {
      if (onCardsPage()) waits(); else if (!own.recent) toastSuccess('تم تحديث البيانات من جهاز آخر ⟳');
    }, {
      onCards: cards.cardEvent,
      onState: (name, st) => { conn.rt[name] = st; showConn(); if (name === 'cards') cards.channel(st); }
    }).catch((e) => console.warn('realtime:', e?.message || e));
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
