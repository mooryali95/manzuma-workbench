/*
 * sw.js (v6.32) · عامل الخدمة
 * يفتح المنصة دون اتصال ويتيح تثبيتها على الشاشة الرئيسية.
 *
 * • ملفات المنصة: الشبكة أولاً (التحديث يصل فوراً)، والنسخة المخزنة عند الانقطاع.
 * • المكتبات من esm.sh والخطوط: المخزن أولاً (روابطها مثبّتة الإصدار فلا تتغير).
 * • v6.43.1: مكتبة Supabase محلية ضمن ASSETS؛ التثبيت يتجاوز مخزن HTTP (cache: reload) فلا تُخزَّن نسخة قديمة
 *   باسم الإصدار الجديد، ولا يُخزَّن رد فاشل أو معاد توجيهه، والصفحة تُبلَّغ حين يتولى إصدار أحدث.
 * • طلبات Supabase لا تُعترض ولا تُخزَّن أبداً: البيانات دون اتصال تأتي من offline.js
 *   (نسخة المستخدم في IndexedDB تُمسح عند الخروج)، لا من هذا المخزن. ومع ذلك يُفرَّغ ما سوى الملفات الثابتة
 *   عند الخروج وعند سحب «المالية» (رسالة wipe-data، R9).
 * VERSION يساوي APP.version، وASSETS يطابق ملفات js وcss؛ يحرسهما tests/offline.test.mjs؛ يحدّثهما scripts/gen-sw.mjs.
 */
const VERSION = '6.179.0';
const CACHE = 'mi-' + VERSION;
const LIBS = 'mi-libs-v1';
const ASSETS = [
  '/',
  '/workbench.html',
  '/config.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/mark-gold.svg',
  '/css/activity-log.css',
  '/css/admin.css',
  '/css/base.css',
  '/css/board.css',
  '/css/card.css',
  '/css/cockpit.css',
  '/css/components.css',
  '/css/council-board.css',
  '/css/council-card.css',
  '/css/entities.css',
  '/css/explore.css',
  '/css/filters.css',
  '/css/finance.css',
  '/css/gantt.css',
  '/css/governance.css',
  '/css/identity.css',
  '/css/item.css',
  '/css/lenses.css',
  '/css/library.css',
  '/css/map.css',
  '/css/matrix.css',
  '/css/netmap.css',
  '/css/phone.css',
  '/css/plan-cards.css',
  '/css/portfolio-home.css',
  '/css/relations.css',
  '/css/reqs.css',
  '/css/resources.css',
  '/css/seats.css',
  '/css/switcher.css',
  '/css/tasks.css',
  '/css/tokens.css',
  '/css/views.css',
  '/css/workshops.css',
  '/js/access-model.js',
  '/js/activity-log-model.js',
  '/js/admin-model.js',
  '/js/admin-tabs-model.js',
  '/js/annual-model.js',
  '/js/app-events.js',
  '/js/app.js',
  '/js/ar.js',
  '/js/audit-model.js',
  '/js/audit-summary.js',
  '/js/auth.js',
  '/js/auto-refresh.js',
  '/js/badges-model.js',
  '/js/baseline-model.js',
  '/js/board-export-model.js',
  '/js/board-model.js',
  '/js/brand-journey-actions.js',
  '/js/brand-journey-model.js',
  '/js/brief-email.js',
  '/js/brief-model.js',
  '/js/brief-schedule.js',
  '/js/brief-source.js',
  '/js/caps-model.js',
  '/js/card-draw.js',
  '/js/card-print.js',
  '/js/card-rules.js',
  '/js/card-store.js',
  '/js/card.js',
  '/js/cards-actions.js',
  '/js/cards-live.js',
  '/js/cards-local.js',
  '/js/cards-model.js',
  '/js/close-model.js',
  '/js/cockpit-model.js',
  '/js/completion-sync.js',
  '/js/components/access-modal.js',
  '/js/components/activity-log.js',
  '/js/components/assessment.js',
  '/js/components/associated-councils.js',
  '/js/components/audit-panel.js',
  '/js/components/board-context.js',
  '/js/components/brand-gallery.js',
  '/js/components/brief-mailer.js',
  '/js/components/brief.js',
  '/js/components/bulk-bar.js',
  '/js/components/card-head-dialog.js',
  '/js/components/card-links.js',
  '/js/components/card-people.js',
  '/js/components/change-orders.js',
  '/js/components/clickup-link.js',
  '/js/components/close-work.js',
  '/js/components/cockpit.js',
  '/js/components/command-palette.js',
  '/js/components/concept-actions.js',
  '/js/components/context-bar.js',
  '/js/components/council-card.js',
  '/js/components/council-follow.js',
  '/js/components/council-list.js',
  '/js/components/council-more.js',
  '/js/components/created-by.js',
  '/js/components/crumbs.js',
  '/js/components/data-setup.js',
  '/js/components/data-tools.js',
  '/js/components/decisions-ui.js',
  '/js/components/deck-move.js',
  '/js/components/drag-drop.js',
  '/js/components/drill-drawer.js',
  '/js/components/edit-guard.js',
  '/js/components/empty-guide.js',
  '/js/components/entity-bar.js',
  '/js/components/entity-grid.js',
  '/js/components/entity-groups.js',
  '/js/components/exec-summary.js',
  '/js/components/filter-panel.js',
  '/js/components/finance-tab.js',
  '/js/components/free-tags.js',
  '/js/components/fresh-start.js',
  '/js/components/gantt.js',
  '/js/components/gear.js',
  '/js/components/governance-branch.js',
  '/js/components/governance-tree.js',
  '/js/components/graduation-wizard.js',
  '/js/components/guide.js',
  '/js/components/home-line.js',
  '/js/components/home-review.js',
  '/js/components/hub-tabs.js',
  '/js/components/impact-dialog.js',
  '/js/components/item-gear.js',
  '/js/components/journey-strip.js',
  '/js/components/kpi-glossary.js',
  '/js/components/lead-page.js',
  '/js/components/level-bar.js',
  '/js/components/library-panel.js',
  '/js/components/link-picker.js',
  '/js/components/link-search.js',
  '/js/components/meeting-mode.js',
  '/js/components/mi-inbox.js',
  '/js/components/mini-gantt.js',
  '/js/components/modal.js',
  '/js/components/move-dialog.js',
  '/js/components/new-entity.js',
  '/js/components/object-sheet.js',
  '/js/components/org-admin.js',
  '/js/components/outbox-ui.js',
  '/js/components/overview-journey.js',
  '/js/components/overview-studio.js',
  '/js/components/passkeys.js',
  '/js/components/perm-center.js',
  '/js/components/person-cards.js',
  '/js/components/person-form.js',
  '/js/components/person-give.js',
  '/js/components/person-names.js',
  '/js/components/person-picker.js',
  '/js/components/plan-bell.js',
  '/js/components/plan-editor.js',
  '/js/components/plan-head.js',
  '/js/components/plan-import.js',
  '/js/components/plan-seed.js',
  '/js/components/plan-status.js',
  '/js/components/planner-view.js',
  '/js/components/portfolio-list.js',
  '/js/components/push-settings.js',
  '/js/components/quick-create.js',
  '/js/components/reorder.js',
  '/js/components/reports.js',
  '/js/components/resource-memberships.js',
  '/js/components/scope-kpis.js',
  '/js/components/scope-switcher.js',
  '/js/components/seat-arc.js',
  '/js/components/share-field.js',
  '/js/components/structure-builder.js',
  '/js/components/structure.js',
  '/js/components/tag-input.js',
  '/js/components/task-arrived.js',
  '/js/components/task-done.js',
  '/js/components/task-form.js',
  '/js/components/task-pf.js',
  '/js/components/term-panel.js',
  '/js/components/timeline-drag.js',
  '/js/components/toast.js',
  '/js/components/tree-actions.js',
  '/js/components/tree-context.js',
  '/js/components/undo.js',
  '/js/components/work-badges.js',
  '/js/components/work-fields.js',
  '/js/components/work-merge-dialog.js',
  '/js/components/work-people.js',
  '/js/components/work-plan.js',
  '/js/components/work-rows.js',
  '/js/components/work-verdict.js',
  '/js/components/works-table.js',
  '/js/concept-model.js',
  '/js/conn-state.js',
  '/js/context-model.js',
  '/js/council-board-model.js',
  '/js/council-card-actions.js',
  '/js/council-card-model.js',
  '/js/council-data.js',
  '/js/council-follow-model.js',
  '/js/council-gate.js',
  '/js/council-page-model.js',
  '/js/created-by-model.js',
  '/js/crumbs-model.js',
  '/js/dash-model.js',
  '/js/data-health-model.js',
  '/js/data-setup-model.js',
  '/js/data/adapter.js',
  '/js/data/clickup-adapter.js',
  '/js/data/local-adapter.js',
  '/js/data/local-sharing.js',
  '/js/data/outbox-adapter.js',
  '/js/data/realtime-tables.js',
  '/js/data/remote-sim.js',
  '/js/data/supabase-adapter.js',
  '/js/dates.js',
  '/js/decisions-model.js',
  '/js/deck-move-model.js',
  '/js/desk-model.js',
  '/js/download.js',
  '/js/drill-model.js',
  '/js/empty-guide-model.js',
  '/js/entities-board-model.js',
  '/js/entity-grid-model.js',
  '/js/entity-group-model.js',
  '/js/error-ar.js',
  '/js/exec-model.js',
  '/js/exec-summary-model.js',
  '/js/executive-file-model.js',
  '/js/filter-model.js',
  '/js/filters.js',
  '/js/finance-model.js',
  '/js/follow-actions.js',
  '/js/foundation-model.js',
  '/js/fresh-actions.js',
  '/js/fresh-start-model.js',
  '/js/gates-model.js',
  '/js/governance-forest-model.js',
  '/js/governance-model.js',
  '/js/governance-tree-model.js',
  '/js/graduation-model.js',
  '/js/guide-model.js',
  '/js/health-model.js',
  '/js/health-seal.js',
  '/js/hierarchy-model.js',
  '/js/home-choices.js',
  '/js/home-model.js',
  '/js/icons.js',
  '/js/item-model.js',
  '/js/journey-model.js',
  '/js/kind-model.js',
  '/js/kpi-model.js',
  '/js/labels.js',
  '/js/lazy-view.js',
  '/js/lead-readonly.js',
  '/js/lenses-model.js',
  '/js/level-model.js',
  '/js/library-model.js',
  '/js/lifecycle-model.js',
  '/js/link-picker-model.js',
  '/js/links-actions.js',
  '/js/links-model.js',
  '/js/map-model.js',
  '/js/matrix-model.js',
  '/js/metrics.js',
  '/js/mi-actions.js',
  '/js/mi-model.js',
  '/js/models.js',
  '/js/move-model.js',
  '/js/nav-model.js',
  '/js/network-model.js',
  '/js/offline.js',
  '/js/one-op.js',
  '/js/orbit-config.js',
  '/js/orbit-model.js',
  '/js/order-model.js',
  '/js/org-model.js',
  '/js/outbox-model.js',
  '/js/outbox.js',
  '/js/own-action.js',
  '/js/palette-admin-model.js',
  '/js/perf.js',
  '/js/person-actions.js',
  '/js/person-add.js',
  '/js/person-model.js',
  '/js/person-names-actions.js',
  '/js/person-names-model.js',
  '/js/phase-kind.js',
  '/js/plan-2027-data.js',
  '/js/plan-2027-seed.js',
  '/js/plan-deck-model.js',
  '/js/plan-events.js',
  '/js/plan-import-model.js',
  '/js/plan-naming.js',
  '/js/plan-normalize.js',
  '/js/plan-ops.js',
  '/js/plan-phases.js',
  '/js/plan-pick.js',
  '/js/plan-seed-model.js',
  '/js/plan-unify-model.js',
  '/js/plan-waiting-model.js',
  '/js/planner-engine/activity.js',
  '/js/planner-engine/ids.js',
  '/js/planner-engine/links.js',
  '/js/planner-engine/planSummary.js',
  '/js/planner-engine/progress.js',
  '/js/planner-engine/scheduler.js',
  '/js/planner-link.js',
  '/js/pm-model.js',
  '/js/portfolio-home-model.js',
  '/js/portfolio-list-model.js',
  '/js/portfolio-model.js',
  '/js/prefs.js',
  '/js/progress-model.js',
  '/js/push-model.js',
  '/js/push.js',
  '/js/queue-actions.js',
  '/js/queue-model.js',
  '/js/quick-create-model.js',
  '/js/readiness-model.js',
  '/js/relations-model.js',
  '/js/report-model.js',
  '/js/reqs-actions.js',
  '/js/reqs-model.js',
  '/js/resources-actions.js',
  '/js/resources-model.js',
  '/js/responsible.js',
  '/js/review-model.js',
  '/js/roadmap-model.js',
  '/js/route-context.js',
  '/js/route-redirects.js',
  '/js/ruya-link.js',
  '/js/ruya-model.js',
  '/js/saved-views-model.js',
  '/js/schema.js',
  '/js/scope-model.js',
  '/js/scope-sync.js',
  '/js/scope.js',
  '/js/seat-affiliation.js',
  '/js/seats-actions.js',
  '/js/seats-model.js',
  '/js/snap-export-model.js',
  '/js/soft-fail.js',
  '/js/store.js',
  '/js/structure-plan.js',
  '/js/structure-wizard-model.js',
  '/js/tags-model.js',
  '/js/task-actions.js',
  '/js/task-core.js',
  '/js/task-lines.js',
  '/js/task-pf-model.js',
  '/js/task-share.js',
  '/js/task-timeline-model.js',
  '/js/tasks-match.js',
  '/js/tasks-model.js',
  '/js/terms.js',
  '/js/today-model.js',
  '/js/trash-model.js',
  '/js/trend-model.js',
  '/js/utils.js',
  '/js/variance-model.js',
  '/js/vendor/supabase-js-2.117.2.js',
  '/js/view-guard.js',
  '/js/views/admin.js',
  '/js/views/annual.js',
  '/js/views/archive.js',
  '/js/views/bigtree.js',
  '/js/views/board.js',
  '/js/views/brand-journey-ui.js',
  '/js/views/brands.js',
  '/js/views/compare.js',
  '/js/views/council-board.js',
  '/js/views/council-exc.js',
  '/js/views/council.js',
  '/js/views/councils.js',
  '/js/views/data-health.js',
  '/js/views/desk.js',
  '/js/views/executive-file.js',
  '/js/views/foundation.js',
  '/js/views/home.js',
  '/js/views/item.js',
  '/js/views/login.js',
  '/js/views/map.js',
  '/js/views/matrix.js',
  '/js/views/my-works.js',
  '/js/views/network-map.js',
  '/js/views/orbit.js',
  '/js/views/org.js',
  '/js/views/overview-2027.js',
  '/js/views/person.js',
  '/js/views/plan-cards.js',
  '/js/views/plan-deck.js',
  '/js/views/plan-page.js',
  '/js/views/portfolio.js',
  '/js/views/portfolios.js',
  '/js/views/project.js',
  '/js/views/queue.js',
  '/js/views/relations.js',
  '/js/views/reqs.js',
  '/js/views/resources.js',
  '/js/views/risks.js',
  '/js/views/roadmap.js',
  '/js/views/seats.js',
  '/js/views/snapshots.js',
  '/js/views/structure.js',
  '/js/views/tasks-timeline.js',
  '/js/views/tasks.js',
  '/js/views/today.js',
  '/js/views/tree.js',
  '/js/views/variance.js',
  '/js/views/workbench-pool.js',
  '/js/views/workbench.js',
  '/js/views/workshops.js',
  '/js/visible-works.js',
  '/js/work-merge-actions.js',
  '/js/work-merge-local.js',
  '/js/work-merge-model.js',
  '/js/work-page-model.js',
  '/js/works-table-actions.js',
  '/js/works-table-model.js',
  '/js/workshop-actions.js',
  '/js/workshop-ai-actions.js',
  '/js/workshop-match-model.js',
  '/js/workshop-model.js',
  '/js/write-gate.js'
];

const STATIC_PATHS = new Set(ASSETS);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('mi-') && k !== CACHE && k !== LIBS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    /* مسارات الملفات المعروفة فقط. لا نُرجع ردّ مسار خاص من أي مخزن قديم. */
    const path = url.pathname === '/index.html' ? '/' : url.pathname;
    if (!STATIC_PATHS.has(path) || req.headers.has('Authorization') || req.headers.has('Range')) return;
    const navigation = req.mode === 'navigate';
    if (url.search && !navigation) return;
    const response = fetch(req);
    /* الاحتفاظ بالنسخة السابقة عند تعذّر الكتابة، دون إبطاء الرد أو تخزين معاملات الرابط. */
    e.waitUntil(response.then(async res => {
      if (url.search || url.pathname !== path || req.cache === 'no-store' || res.status !== 200
        || res.redirected || res.type !== 'basic' || /(?:no-store|private)/i.test(res.headers.get('Cache-Control') || '')) return;
      const copy = res.clone();
      const cache = await caches.open(CACHE);
      await cache.put(req, copy);
    }).catch(() => {}));
    e.respondWith(response.catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(path)) || (navigation && await cache.match('/')) || Response.error();
    }));
    return;
  }

  if (/^(esm\.sh|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(url.hostname)) {
    e.respondWith(caches.open(LIBS).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || (res.type === 'opaque' && /fonts\./.test(url.hostname))) c.put(req, res.clone());
      return res;
    }));
  }
  /* غير ذلك (Supabase وغيره): الشبكة كما هي */
});

/* R9/SEC-2: عند الخروج أو سحب «المالية» تطلب الصفحة {type:'wipe-data'}: يُحذف من المخزن كل ما ليس ملفاً
   ثابتاً من ASSETS (أي رد خُزّن عرضاً من أصل المنصة)، وكل مخزن بيانات (mi-data*). الملفات الثابتة والمكتبات تبقى. */
self.addEventListener('message', (e) => {
  if (!e.data || e.data.type !== 'wipe-data') return;
  const keep = new Set(ASSETS);
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('mi-data')) await caches.delete(k);
    const c = await caches.open(CACHE);
    for (const req of await c.keys()) {
      const u = new URL(req.url);
      if (!keep.has(u.pathname) || u.search) await c.delete(req);
    }
    if (e.source && e.source.postMessage) e.source.postMessage({ type: 'wipe-data-done' });
  })());
});

/* ─── v6.68: إشعارات الدفع ───
   swClickTarget وpickClient منسوختان نصاً من js/push-model.js (العامل لا يستورد وحدات)؛
   يحرس التطابق tests/push-model.test.mjs. الرابط من أصل المنصة وحده، وغيره يفتح الرئيسية. */
function swClickTarget(data, origin) {
  try {
    const u = new URL(String((data && data.url) || '/'), origin);
    return u.origin === origin ? u.href : origin + '/';
  } catch (e) { return origin + '/'; }
}

function pickClient(clients, targetUrl) {
  let origin = '';
  try { origin = new URL(targetUrl).origin; } catch (e) { return null; }
  const same = (clients || []).filter(function (c) { try { return new URL(c.url).origin === origin; } catch (e) { return false; } });
  return same.find(function (c) { return c.focused; }) || same.find(function (c) { return c.visibilityState === 'visible'; }) || same[0] || null;
}

self.addEventListener('push', (e) => {
  let d = {};
  try { d = (e.data && e.data.json()) || {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'المنظومة', {
    body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag, dir: 'rtl', lang: 'ar',
    icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: d.url || '/' }
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = swClickTarget(e.notification.data, self.location.origin);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = pickClient(cs, target);
    if (c) return c.navigate ? c.navigate(target).then((x) => (x || c).focus()).catch(() => c.focus()) : c.focus();
    return self.clients.openWindow(target);
  }));
});
