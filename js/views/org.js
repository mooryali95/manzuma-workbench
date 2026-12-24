/**
 * views/org.js — صفحة الكيان #org?o=<id>[&tab=councils|portfolios|brands|tree].
 * الاسم كبيراً وتحته الحكم، ومبدّل «كيان آخر…»، ثم خمسة تبويبات: نظرة · المجالس · المحافظ · البراندات · الشجرة.
 * القوائم الثلاث هي مكوّنات صفحة «الكيانات» نفسها على سياق رسمة واحد (board-context.js)، فعدد التبويب = صفوف قائمته.
 * المحتوى بالصلاحية: بلا «المحافظ» تبويبا المجالس والبراندات وحدهما، بلا أعمال ولا قرارات ولا مالية؛
 * والكيان المحجوب لا يُذكر اسمه. القيادة والتشغيل بالصفحة نفسها، والأفعال في التشغيل وحده. بلا مبالغ: المالية من «رؤية».
 */
import { nameText as nm } from '../terms.js';
import { ORG_KIND_LABEL } from '../org-model.js';
import { homeCards } from '../home-model.js';
import { orgLens } from '../lenses-model.js';
import { entityCardModel } from '../entity-grid-model.js';
import { portfolioGroups } from '../portfolio-list-model.js';
import { orgHref } from '../entities-board-model.js';
import { pulseHref } from '../cockpit-model.js';
import { creatorLine } from '../data-setup-model.js';
import { bornFrom } from '../graduation-model.js';
import { financeSource, FINANCE_PLACEHOLDER } from '../finance-model.js';
import { LINK_STATUS } from '../ruya-model.js';
import { statusBadgeText } from '../lifecycle-model.js';
import { liveOrg, liveBrand, brandInOrg } from '../level-model.js';
import { ctxHref, orgsInFilter } from '../context-model.js';
import { orgBrandGroups, PRIMARY } from '../brand-journey-model.js';
import { parseHash } from '../filter-model.js';
import { ORG_TAB_NAMES, orgTabs, shownOrgTab } from '../nav-model.js';
import { boardContext, visibleOrg } from '../components/board-context.js';
import { cockpitModel, viewAccess, unfilteredNote } from '../components/cockpit.js';
import { verdictLine } from '../components/scope-kpis.js';
import { decHref } from '../components/kpi-glossary.js';
import { isLeadView, editInOpsHtml } from '../components/hub-tabs.js';
import { councilListHtml, bindCouncilList } from '../components/council-list.js';
import { portfolioListHtml, bindPortfolioList, portfolioQuery } from '../components/portfolio-list.js';
import { brandPageHtml, bindBrandPage, galleryBrands } from '../components/brand-gallery.js';
import { entityGridHtml } from '../components/entity-grid.js';
import { associatedHtml, bindAssociated } from '../components/associated-councils.js';
import { orgTasksHtml, bindOrgTasks } from '../components/task-pf.js';
import { createdHtml } from '../components/created-by.js';
import { journeyStrip } from '../components/journey-strip.js';
import { mountStudio } from '../components/overview-studio.js';
import { refreshEntityBar } from '../components/entity-bar.js';
import { resolveHome } from '../hierarchy-model.js';
import { pageDate, dualDate } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const S = (v) => (v == null ? '' : String(v));
const enc = encodeURIComponent;
const NUM_LABEL = { late: 'متأخر', risk: 'معرّض', need: 'يحتاج انتباهك' };
const DEC_MAX = 8;
const ALL_LINK = '<a class="btn sm" href="#councils?f_o=">كل الكيانات ←</a>';

/* مجالس الفلتر الصريح في الرابط ومحافظه من هذا الكيان، أو null */
function picked(full, params, orgId) {
  const ids = (v) => S(v).split(',').filter(Boolean), own = new Map((full.councils || []).filter(c => S(c.org_id) === S(orgId)).map(c => [S(c.id), c]));
  const pfs = (full.portfolios || []).filter(p => ids(params.f_pf).includes(S(p.id)) && own.has(S(p.council_id)));
  const cs = pfs.length ? pfs.map(p => S(p.council_id)) : ids(params.f_c).filter(id => own.has(id));
  return cs.length ? { councils: new Set(cs), pfs: pfs.length ? new Set(pfs.map(p => S(p.id))) : null, params: pfs.length ? { f_pf: params.f_pf } : { f_c: params.f_c } } : null;
}

export function renderOrg(root, store, router, params = {}, access = null, opts = {}) {
  const full = store.full || {}, acc = access || viewAccess(store), lead = isLeadView(opts);
  const o = visibleOrg(store, params.o, acc) ? store.orgById(params.o) : null;
  if (!o) {
    root.innerHTML = `<section class="og-page" data-org-missing><h1>هذا الكيان غير متاح لك</h1><p>${ALL_LINK}</p></section>`;
    return;
  }
  const stKey = store.life?.status?.('orgs', o) || 'active', stText = statusBadgeText(stKey);
  const chips = `<p class="og-meta">${acc.canSee('portfolios') !== false || acc.canSee('tree') !== false ? `<span class="kind-chip">${esc(ORG_KIND_LABEL[o.kind] || o.kind || '')}</span>` : ''}
      ${stText ? `<span class="badge-${attr(stKey)}">${esc(stText)}</span>` : ''}<span class="db-date">${esc(pageDate())}</span></p>`;
  const nameHtml = `<h1 class="og-name" data-org-name>${esc(nm(o.name_ar))}</h1>`;
  if (!liveOrg(full, o.id)) {
    root.innerHTML = `<section class="og-page" data-org="${attr(o.id)}" data-org-archived><header class="og-top">${nameHtml}${chips}
      <p class="it-muted">للقراءة: مجالسه ومحافظه مخفية حتى يُستعاد.</p></header><p>${ALL_LINK}</p></section>`;
    return;
  }

  const brand = brandInOrg(full, params.f_b, o.id) ? liveBrand(full, params.f_b) : null;
  const level = { orgId: S(o.id), brandId: brand ? S(brand.id) : null };
  const tabs = orgTabs(acc, { brands: !!store.brandsEnabled }), tab = shownOrgTab(params.tab, tabs);
  /* فلتر الصفحة الصريح (f_c، f_pf) يضيّق «المجالس» و«المحافظ» بأعدادهما؛ وشارته وزر ✕ في شريط المستوى */
  const F = ['councils', 'portfolios'].includes(tab) ? picked(full, params, o.id) : null;
  const B = boardContext(store, { level, access: acc, councils: F && store.councils.filter(c => F.councils.has(S(c.id))) }), seePf = B.seePf;
  const ofBrands = (own) => orgBrandGroups(full, o.id).filter(g => (g.id === PRIMARY) === own).flatMap(g => g.brands).filter(b => !brand || b.id === brand.id);
  const own = ofBrands(true), linkedB = ofBrands(false).length;
  const count = { councils: B.councils.length, portfolios: B.ctx.portfolios.filter(p => p.org === S(o.id) && (!F?.pfs || F.pfs.has(p.id))).length, brands: own.length };
  const href = (extra = {}, id = o.id) => ctxHref(orgHref(id, { ...(brand && S(id) === S(o.id) ? { f_b: brand.id } : {}), ...extra }));

  /* الحكم والأرقام: نموذج بطاقة الكيان في «الكيانات» نفسه */
  const m = seePf ? cockpitModel(store, params, level, { pulseOnly: true }) : null;
  const inOrgs = orgsInFilter(full);
  const E = m && entityCardModel({ card: homeCards(full, { ctx: B.ctx }).find(c => c.id === S(o.id)), lens: orgLens(full, { ctx: B.ctx }).find(x => x.id === S(o.id)), m, outside: !!inOrgs && !inOrgs.has(S(o.id)) });
  /* الاسم فوق الحكم، فلا تعيده الجملة */
  const V = E && { ...E.verdict, text: E.verdict.text.slice(Math.max(0, E.verdict.head ? E.verdict.text.indexOf(E.verdict.head) : 0)) + (m.filtered ? ' (ضمن الفلتر)' : '') };
  const others = store.orgs.filter(x => S(x.id) !== S(o.id) && visibleOrg(store, x.id, acc));

  root.innerHTML = `<section class="og-page" data-org="${attr(o.id)}" data-og-tab="${attr(tab || 'overview')}"${lead ? ' data-lead-page="org"' : ''}>
    <header class="og-top">
      <div class="og-id">${nameHtml}
        ${others.length ? `<select class="og-switch" data-org-switch aria-label="كيان آخر"><option value="" selected>كيان آخر…</option>${others.map(x => `<option value="${attr(x.id)}">${esc(nm(x.name_ar))}</option>`).join('')}</select>` : ''}
        ${editInOpsHtml(store.canWrite, 'btn sm')}</div>
      ${brand ? `<p class="og-brand">◆ ${esc(nm(brand.name_ar || brand.name))} <a href="${attr(ctxHref(orgHref(o.id, tab ? { tab } : {})))}" aria-label="ألغِ حصر البراند">✕</a></p>` : ''}
      ${V ? `<p class="og-verdict" role="status" data-entity-verdict="${attr(V.tone)}">${verdictLine(V)}</p>` : ''}
      ${chips}
    </header>
    <nav class="og-tabs" data-og-tabs aria-label="أقسام الكيان">${tabs.map(t => `<a href="${attr(href({ ...(t ? { tab: t } : {}), ...(t === 'councils' || t === 'portfolios' ? F?.params : {}) }))}" data-tab="${t || 'overview'}"${t === tab ? ' aria-current="page"' : ''}>${esc(t ? ORG_TAB_NAMES[t] : 'نظرة')}${t in count ? ` <b class="tnum" data-n="${count[t]}">${count[t]}</b>${t === 'brands' && linkedB ? ` <small class="tnum" data-linked-brands="${linkedB}">🔗 ${linkedB}<span class="sr-only"> مرتبطة</span></small>` : ''}` : ''}</a>`).join('')}</nav>
    <div data-og-body></div>
  </section>`;
  root.querySelector('[data-org-switch]')?.addEventListener('change', (e) => {
    const id = e.target.value;
    e.target.value = '';
    if (id) location.hash = href({ ...(tab ? { tab } : {}), ...(params.by ? { by: params.by } : {}), ...(params.look ? { look: params.look } : {}) }, id);
  });

  const again = () => { const h = parseHash(location.hash); if (root.isConnected && h.view === 'org') { renderOrg(root, store, router, h.params, access, opts); refreshEntityBar(); } };
  const host = root.querySelector('[data-og-body]');
  const draw = { '': drawOverview, councils: drawCouncils, portfolios: drawPortfolios, brands: drawBrands, tree: drawTree }[tab];
  draw(host, store, router, { o, B, access: acc, E, m, level, brand, params, lead, seePf, count, href, again, F });
}

const wholeNote = '<p class="it-muted" data-whole-council>المقاعد والمتطلبات للمجلس كله.</p>';

/* ─── نظرة ─── */
function drawOverview(host, store, router, { o, E, m, level, brand, params, lead, href, again }) {
  const look = !!(params.look || params.f_c || params.f_pf || params.f_e);
  const nums = E.numbers.map(x => `<li><a class="og-num ${attr(x.key)}${x.n ? '' : ' zero'}" href="${attr(pulseHref(x.key, level) + '&bk=org')}" data-dr="${attr(`n:${x.key}|${o.id}`)}" data-entity-num="${attr(x.key)}" data-n="${x.n}"><b class="tnum">${x.n}</b> ${esc(NUM_LABEL[x.key])}</a></li>`).join('');
  host.innerHTML = `<div class="og-overview" data-og-overview>
    <section class="og-now" aria-label="الأرقام">${nums ? `<ul class="og-nums" role="list">${nums}</ul>` : ''}
      <a class="btn sm" href="${attr(ctxHref('#home?' + new URLSearchParams({ f_o: o.id, ...(brand ? { f_b: brand.id } : {}) })))}" data-og-full>الملخص الكامل ←</a>
      ${unfilteredNote('الفلتر يصفّي الأعمال وأرقامها؛ والمقاعد والمتطلبات والبراندات للكيان كله.')}</section>
    ${decisionsHtml(m, level)}
    ${brand ? '' : orgTasksHtml(store, o, { readOnly: lead })}
    <details class="cn-more" data-og-about><summary>عن الكيان</summary><div class="og-about">${aboutHtml(store, o, { brand, lead })}</div></details>
    <details class="cn-more" data-og-look${look ? ' open' : ''}><summary>منظور</summary><div data-studio-host></div></details>
  </div>`;
  if (!brand && !lead) bindOrgTasks(host, store, o, again);
  const d = host.querySelector('[data-og-look]');
  const mount = () => { if (d.open && !d.querySelector('.vs')) mountStudio(host, store, router, params, o, { canSeeTree: viewAccess(store).canSee('tree') !== false, readOnly: lead }); };
  mount();
  d.addEventListener('toggle', mount);
}

/* القرارات المعلّقة: القائمة التي عُدّت في الملخص نفسها؛ وصفحة العمل تعتمد القرار في الوضعين (leadDecides) */
function decisionsHtml(m, level) {
  const D = m.decisions, n = D.rows.length + (D.planHref ? 1 : 0);
  return `<section class="card og-card" data-sec="decisions" data-n="${n}">
    <h2>قرارات معلّقة <small class="tnum">${n}</small></h2>
    ${n ? `<ul>${D.planHref ? `<li><span>خطة ${m.year} المقترحة</span><a class="ck-act" href="${attr(D.planHref)}" data-ck-act="approval" data-exec-approve>اعتمد</a></li>` : ''}${D.rows.slice(0, DEC_MAX).map(d =>
      `<li><a href="${attr(`#item?id=${enc(d.id)}&tab=decisions`)}" data-decision="${attr(d.id)}">${esc(nm(d.title))}</a><small class="it-muted">${esc(d.sub)}</small></li>`).join('')}</ul>
      ${D.rows.length > DEC_MAX ? `<p><a href="${attr(decHref(level))}">كل القرارات (${n}) ←</a></p>` : ''}` : '<p class="it-muted">لا قرارات معلّقة.</p>'}
  </section>`;
}

/* «عن الكيان»: النشأة والعلاقات، والمالية وربط «رؤية» لمن يرى «المحافظ» */
function aboutHtml(store, o, { brand = null, lead = false, seePf = true } = {}) {
  const fin = financeSource(o), creator = creatorLine(store.full, o);
  return `${seePf ? bornHtml(store, o) : ''}${createdHtml(store.full || {}, o.id)}
    ${creator ? `<p class="og-creator" data-creator>${esc(creator)}</p>` : ''}
    ${!lead && o.name_en ? `<p class="it-muted" dir="ltr">${esc(o.name_en)}</p>` : ''}
    ${seePf ? `<p><span class="og-fin" data-fin-status="${attr(fin.status)}"><b aria-hidden="true">${esc(fin.badge)}</b> ${esc(fin.label)}</span></p>
    ${brand ? '' : ruyaOrgLine(store, o)}
    <p><a class="btn sm" href="${attr('#roadmap?' + new URLSearchParams({ view: 'overview', year: '2027', f_o: o.id, ...(brand ? { f_b: brand.id } : {}) }))}">نظرة 2027</a></p>` : ''}`;
}
/* «🌱 نشأ من <منتج> في <الكيان الأم> · التاريخين» وخط الرحلة */
function bornHtml(store, o) {
  const b = bornFrom(store.full, o);
  if (!b?.product) return '';
  return `<div class="og-born" data-born>
    <p>🌱 ${esc(b.label)} <a href="#item?id=${attr(enc(b.product.id))}">${esc(nm(b.product.name || ''))}</a>${b.parent ? ` في <a href="${attr(orgHref(b.parent.id))}">${esc(nm(b.parent.name_ar))}</a>` : ''}${b.at ? ` · <span class="tnum">${esc(dualDate(b.at))}</span>` : ''}</p>
    ${journeyStrip(store, { kind: 'org', id: o.id }, { label: 'رحلة الكيان' })}
  </div>`;
}
/* حالة ربط أعمال الكيان بـ«رؤية»: 🔗 · ⏳ · — · ⚠ */
function ruyaOrgLine(store, o) {
  const none = `<p class="fin-note" data-fin-placeholder>${esc(FINANCE_PLACEHOLDER)}</p>`;
  if (!store.ruyaEnabled || !o.has_finance) return none;
  const n = { linked: 0, suggested: 0, no_finance: 0, unlinked: 0, gone: 0 };
  for (const t of ['products', 'initiatives', 'projects']) for (const it of store.full?.[t] || []) {
    if (it.is_active === false || it.deleted_at || it.archived_at || S(store.orgOfItem(it)?.id) !== S(o.id)) continue;
    const st = store.ruyaStatus(it);
    if (st) n[st.status]++;
  }
  return `${n.linked || n.gone ? '' : none}<p class="og-ruya" data-ruya-org>${Object.entries(n).filter(([, v]) => v).map(([k, v]) =>
    `<span class="ruya-badge" data-ruya-status="${k}" title="${esc(LINK_STATUS[k].label)}"><b aria-hidden="true">${esc(LINK_STATUS[k].badge)}</b> ${esc(LINK_STATUS[k].label)} <span class="tnum">${v}</span></span>`).join(' ') || '<span class="it-muted">لا أعمال بعد.</span>'}</p>`;
}

/* ─── المجالس ─── */
function drawCouncils(host, store, router, { o, B, level, brand, params, lead, seePf, again, F }) {
  const about = !seePf && B.seeTree ? aboutHtml(store, o, { lead, seePf }).trim() : '';
  host.innerHTML = `${brand ? wholeNote : ''}${councilListHtml(store, { orgId: level.orgId, params, lead, by: 'flat', board: B })}
    ${brand || F ? '' : associatedHtml(store, o, { lead })}
    ${about ? `<section class="card og-card" data-og-about><h2>عن الكيان</h2>${about}</section>` : ''}`;
  bindCouncilList(host, store, router, { again });
  if (!brand && !F && !lead) bindAssociated(host, store, o, again);
}

/* ─── المحافظ: بالنوع، أو شبكة النوع × المجلس (by=council) ─── */
function drawPortfolios(host, store, router, { B, level, params, lead, href, again, F }) {
  const grid = params.by === 'council', inPf = (w) => !F?.pfs || F.pfs.has(S(resolveHome(w, store.full).portfolioId));
  const sw = (on, extra, label) => `<a class="db-sort-btn${on ? ' on' : ''}" href="${attr(href({ tab: 'portfolios', ...F?.params, ...extra }))}"${on ? ' aria-current="true"' : ''}>${label}</a>`;
  host.innerHTML = `<div class="cc-bar-tools"><div class="db-sort" role="group" aria-label="ترتيب المحافظ">${sw(!grid, {}, 'بالنوع')}${sw(grid, { by: 'council' }, 'بالمجلس')}</div></div>
    ${grid ? entityGridHtml(store, { level, works: B.works.filter(inPf), today: B.today, councils: F?.councils })
    : portfolioListHtml(store, portfolioGroups(B.ctx, { orgId: level.orgId, q: portfolioQuery(), level, pfs: F?.pfs, cs: F?.councils }), { orgId: level.orgId, lead, canFinance: !!store.canFinance })}`;
  if (!grid) bindPortfolioList(host, store, router, { again, kind: S(params.k) });
}

/* ─── الشجرة: تُجلب عند أول فتح ─── */
let treeMod = null;
function drawTree(host, store, router, o) {
  if (treeMod) return treeMod.renderTree(host, store, router, o);
  host.innerHTML = '<p class="it-muted" role="status">جارٍ التحميل…</p>';
  import('../components/governance-tree.js').then(m => { treeMod = m; if (host.isConnected) m.renderTree(host, store, router, o); }, () => {
    if (!host.isConnected) return;
    host.innerHTML = '<p class="cn-empty idle" role="alert">تعذّر تحميل الشجرة. <button type="button" class="btn sm" data-retry>أعد المحاولة</button></p>';
    host.querySelector('[data-retry]').addEventListener('click', o.again);
  });
}

/* ─── البراندات بنوع العلاقة ─── */
function drawBrands(host, store, router, { o, level, lead, again }) {
  const ids = new Set(orgBrandGroups(store.full, o.id).flatMap(g => g.brands.map(b => S(b.id))));
  host.innerHTML = brandPageHtml(store, { orgId: level.orgId, brandId: level.brandId, lead });
  bindBrandPage(host, { total: galleryBrands(store, { brandId: level.brandId }).filter(b => ids.has(S(b.id))).length, again });
}
