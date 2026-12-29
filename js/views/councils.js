/**
 * views/councils.js — صفحة «الكيانات» (#councils) بأزرارها الخمسة:
 *   الكيانات (الافتراضي): كل كيان بمجالسه ومحافظه: المكتمل والناقص والمتأخر · gv=councils كل المجالس · gv=pf كل المحافظ · gv=brands كل البراندات · gv=tree الشجرة (components/governance-tree.js).
 * رأس واحد لها كلها: الاسم والتاريخ، وجملة الحكم، وسطر أرقام كل رقم فيه رابط إلى قائمته.
 * الأرقام من سياق رسمة واحد (components/board-context.js)، فمجموع الصفوف = رقم الرأس. القيادة والتشغيل بالصفحة نفسها، والأفعال في التشغيل وحده.
 * الأزرار الأربعة الأخيرة تُحمَّل عند الحاجة. وهنا نموذج المجلس (councilForm) لكل من ينشئ مجلساً أو يعدّله.
 */

import { nameText as nm, TOP_SAY } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { openForm } from '../components/modal.js';
import { toastSuccess, toastError } from '../components/toast.js';
import { offerUndo } from '../components/undo.js';
import { sharingOn } from '../task-core.js';
import { isOwner } from '../person-model.js';
import { unfollowedWorks } from '../council-follow-model.js';
import { uid } from '../models.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { nextOrder } from '../order-model.js';
import { completionNote } from '../completion-sync.js';
import { currentScope, resolveScope } from '../scope.js';   /* النطاق أعلى اليمين */
import { parseHash } from '../filter-model.js';
import { parseScoped, serializeFilters } from '../filters.js';
import { pageDate } from '../dates.js';
import { count } from '../ar.js';
import { healthListHref } from '../dash-model.js';
import { pulseHref, NEED_TYPES } from '../cockpit-model.js';
import { ctxHref, isTagged, orgsInFilter, taggedCouncils } from '../context-model.js';
import { verdictTally } from '../health-model.js';
import { resolveLevel, TOP, nameAtLevel, liveBrand, brandLiveOrgs } from '../level-model.js';
import { seatsOn } from '../seats-model.js';
import { reqsOn } from '../reqs-model.js';
import { homeCards } from '../home-model.js';
import { orgLens } from '../lenses-model.js';
import { entityCardModel, attentionBasis } from '../entity-grid-model.js';
import { entitiesBoard, orgHref } from '../entities-board-model.js';
import { isLeadView } from '../components/hub-tabs.js';   /* R2 */
import { cockpitModel, viewAccess, unfilteredNote } from '../components/cockpit.js';
import { scopeKpis, scopeVerdict, verdictLine } from '../components/scope-kpis.js';   /* T1 */
import { basisChip, glossaryHtml, decHref } from '../components/kpi-glossary.js';
import { createdHtml } from '../components/created-by.js';
import { boardContext, contextCards } from '../components/board-context.js';
import { NO_ORG_LABEL } from '../entity-group-model.js';

const S = (v) => (v == null ? '' : String(v));
const SCOPE_KEYS = ['f_o', 'f_c', 'f_pf', 'f_b', 'f_e'];
const TITLES = { entities: 'الكيانات', councils: 'كل المجالس', pf: 'كل المحافظ', brands: 'كل البراندات', tree: 'الشجرة' };
const COLORS = [
  { value:'#8B6914', label:'ذهبي' },  { value:'#085041', label:'أخضر' },
  { value:'#3C3489', label:'بنفسجي' }, { value:'#8A2C2C', label:'عنابي' },
  { value:'#1F4E79', label:'أزرق' },  { value:'#4A4640', label:'رمادي' }
];
const ICONS = ['🏛','🎯','📣','💼','🧭','⚙','🌱','🛡','📈','🤝'];

/* الأزرار غير الافتراضية تُجلب مرة عند أول فتح، ثم تُرسم مباشرة */
const loaders = {
  councils: () => import('../components/council-list.js'),
  pf: () => Promise.all([import('../components/portfolio-list.js'), import('../portfolio-list-model.js')]).then(([a, b]) => ({ ...a, ...b })),
  brands: () => import('../components/brand-gallery.js'),
  tree: () => import('../components/governance-tree.js'),
  loose: () => import('../components/portfolio-list.js')
};
const loaded = {};
const loadPart = (k) => (loaded[k] ? Promise.resolve(loaded[k]) : loaders[k]().then(m => (loaded[k] = m)));

/* مستوى الصفحة: بلا نطاق في الرابط = كل الكيانات (لا المحفوظ). والمجالس المختارة في f_c تضيّق «كل المجالس» وحده */
function pageScope(store, params, gv) {
  const { f_c, f_pf, ...rest } = params, q = gv === 'councils' ? params : rest;
  const p = SCOPE_KEYS.some(k => k in q) ? q : { ...q, f_o: '' };
  let level = TOP;
  try { if (store.orgsEnabled) level = resolveLevel('councils', p, store.full); } catch { level = TOP; }
  const scope = resolveScope('councils', p, store);
  const picked = (scope.councilIds || []).map(S);
  return { p, level, councils: picked.length ? (store.councils || []).filter(c => picked.includes(S(c.id))) : null };
}

/* سطر الأرقام: كل رقم رابط إلى قائمته، والصفر نص خافت */
const numHtml = (key, label, n, href, tone = '') => `<li class="cn-num${n && tone ? ' ' + tone : ''}${n ? '' : ' zero'}" data-one="${key}" data-n="${n}">${n && href ? `<a href="${attr(href)}">${esc(label)} <b class="kpi-value tnum">${n}</b></a>` : `<span>${esc(label)} <b class="kpi-value tnum">${n}</b></span>`}</li>`;
const back = (href) => href + '&bk=councils';   /* إلى أين يعود «رجوع» من قائمة الرقم */

export function renderCouncils(root, store, router, access = null, opts = {}) {
  const lead = isLeadView(opts), acc = access || viewAccess(store);
  const { params } = parseHash(location.hash);
  const seePf = acc.canSee('portfolios') !== false;
  let gv = TITLES[params.gv] && params.gv !== 'entities' ? params.gv : 'entities';
  if ((gv === 'pf' && !seePf) || (gv === 'brands' && !store.brandsEnabled) || (gv === 'tree' && acc.canSee('tree') === false)) gv = 'entities';
  if (gv === 'entities' && !store.orgsEnabled) gv = 'councils';
  const { p, level, councils } = pageScope(store, params, gv);
  const brand = level.brandId ? liveBrand(store.full, level.brandId) : null;
  const B = boardContext(store, { level, councils, access: acc, whole: ['entities', 'tree'].includes(gv) && !councils });
  const neither = !seePf && acc.canSee('tree') === false;
  const cards = contextCards(store, B);

  /* الحكم والأرقام: المحدِّد الواحد (كالملخص)، ومجالس مختارة بأعمالها وحدها */
  const tally = verdictTally(store, B.works, B.today);
  const K = councils ? null : scopeKpis(store, p);
  const V = K ? K.verdict : scopeVerdict(store, B.councils.map(c => c.id), { access: acc, today: B.today, level,
    name: nameAtLevel(store.full, level, B.councils.length === 1 ? nm(B.councils[0].name_ar) : councils ? 'المجالس المختارة' : TOP_SAY) });
  const decN = K ? K.pendingDecisions : V.decisions || 0;
  const f = parseScoped(p), q = new URLSearchParams({ f_o: '', ...serializeFilters(f) });
  const numbers = [
    seePf && numHtml('works', 'أعمال', tally.n, ctxHref('#board?' + q)),
    seePf && numHtml('late', 'متأخر', tally.late, back(healthListHref('late', f)), 'danger'),
    seePf && numHtml('at_risk', 'معرّض', tally.at_risk, back(healthListHref('at_risk', f)), 'warn'),
    seePf && numHtml('decisions', 'قرارات', decN, K ? decHref(level) : ctxHref('#orbit?' + q), 'decision')
  ].filter(Boolean);

  if (!root.querySelector('.cn-page')) drawEntities.at = '';   /* وصول من صفحة أخرى: at=none ينزل من جديد */
  root.innerHTML = `<section class="cn-page" data-cn-view="${gv}"${lead ? ' data-lead-page="councils"' : ''}>
    <section class="db-hero cn-head"><div class="db-hero-text">
      <p class="db-date">${esc(pageDate())}</p>
      <h2 class="cn-title">${TITLES[gv]}${brand ? ` <span class="cn-brand">◆ ${esc(nm(brand.name_ar || brand.name))} <a href="${attr(ctxHref('#councils?' + new URLSearchParams({ ...(gv === 'entities' ? {} : { gv }), f_o: level.orgId || '' })))}" aria-label="ألغِ حصر البراند">✕</a></span>` : ''}</h2>
      ${neither ? '' : `<p class="db-verdict" role="status">${verdictLine(V)}</p>`}
      ${numbers.length ? `<ul class="cn-nums" role="list">${numbers.join('')}</ul>` : ''}
      ${brand && gv !== 'brands' ? '<p class="it-muted cn-hint" data-whole-council>المقاعد والمتطلبات للمجلس كله.</p>' : ''}
      ${unfilteredNote('الفلتر يصفّي الأعمال وأرقامها؛ والمقاعد والمتطلبات والبراندات للكيان كله.')}
    </div></section>
    <div class="cn-body" data-cn-body></div>
    ${seePf ? glossaryHtml() : ''}
  </section>`;

  const host = root.querySelector('[data-cn-body]');
  const again = () => { if (root.isConnected && parseHash(location.hash).view === 'councils') renderCouncils(root, store, router, access, opts); };
  if (gv === 'entities') return drawEntities(host, store, router, { B, cards, level, brand, params, p, lead, neither, seePf });
  const draw = (m) => ({ councils: drawCouncils, pf: drawPortfolios, brands: drawBrands, tree: drawTree })[gv](host, store, router, m, { B, access: acc, level, brand, params, lead, seePf, again, works: tally.n, picked: !!councils, ...(gv === 'tree' ? { orgVerdicts: orgVerdicts(store, { B, level, brand, p, seePf }) } : {}) });
  if (loaded[gv]) return void draw(loaded[gv]);
  host.innerHTML = '<p class="it-muted" role="status">جارٍ التحميل…</p>';
  loadPart(gv).then(m => { if (host.isConnected) draw(m); }, () => {
    if (!host.isConnected) return;
    host.innerHTML = '<p class="cn-empty idle" role="alert">تعذّر تحميل القائمة. <button type="button" class="btn sm" data-retry>أعد المحاولة</button></p>';
    host.querySelector('[data-retry]').addEventListener('click', again);
  });
}

/* ─── الكيانات: صف لكل كيان بمجالسه ومحافظه ─── */
const NUM = { late: 'متأخر', risk: 'معرّض', need: 'يحتاج انتباهك' };
function entityCards(store, { B, level, brand, p, seePf }) {
  const lens = orgLens(store.full, { ctx: B.ctx }), inBrand = brand ? new Set(brandLiveOrgs(store.full, brand).map(S)) : null, inOrgs = orgsInFilter(store.full);
  const queues = [];
  const cards = homeCards(store.full, { ctx: B.ctx }).filter(c => !c.noOrg && (!inBrand || inBrand.has(S(c.id)))).map(card => {
    const o = { card, lens: lens.find(x => x.id === card.id) };
    if (inOrgs && !inOrgs.has(S(card.id))) return entityCardModel({ ...o, outside: true });
    const m = cockpitModel(store, p, { orgId: card.id, brandId: brand ? S(brand.id) : null }, { pulseOnly: true });
    queues.push(m.needs.all);
    return entityCardModel({ ...o, m });
  }).sort((a, b) => a.outside - b.outside);
  return { cards, basis: () => (seePf && cards.length > 1 && !brand && !level.orgId
    ? attentionBasis(queues, cockpitModel(store, p, { orgId: null, brandId: null }, { pulseOnly: true }).needs.all, t => NEED_TYPES[t]?.label || t) : null) };
}
/* حكم كل كيان للشجرة: بطاقته نفسها، تُحسب عند أول رسمة وتبقى ما لم تتغير البيانات */
const orgVerdicts = (store, o) => { let v = null; return () => (v ||= new Map(entityCards(store, o).cards.map(c => [S(c.id), c.verdict]))); };

const worksText = (x) => `<span${x.late ? ' class="eb-wn"' : ''}>أعمال ${x.works}${x.late ? ' · ' : ''}</span>${x.late ? `<b class="eb-late">متأخر ${x.late}</b>` : ''}${x.linked ? `<span class="eb-link"> · 🔗 ${x.linked}<span class="sr-only"> مرتبطة من خارجه</span></span>` : ''}`;
function councilHtml(c, inTag) {
  if (c.missing) return `<div class="eb-c none" data-missing-council="${attr(c.slot)}"><span class="eb-ct">${esc(c.label)}</span><span class="eb-no">لا مجلس</span>${c.add ? `<button type="button" class="btn-icon sm" data-add-council="${attr(c.slot + '|' + c.add)}" aria-label="أنشئ مجلساً ${attr(c.label)}" title="أنشئ مجلساً">＋</button>` : ''}</div>`;
  const s = c.seats, r = c.reqs, w = c.works !== null;
  const miss = !r ? '' : !r.seeded ? 'لم تُنشأ متطلبات' : r.first ? `ينقص: ${nm(r.first)}` : '';
  return `<a class="eb-c${c.complete ? ' done' : ''}" href="${attr(c.href)}" data-council="${attr(c.id)}"${c.complete ? ' data-complete' : ''}>
      <span class="eb-ct">${esc(c.label)}${c.showName ? ` <small>${esc(nm(c.name))}</small>` : ''}</span>
      ${c.complete ? '<span class="eb-ok">مكتمل ✓</span>' : `${s ? `<span class="eb-seats tnum">${s.dots.length ? `<span class="eb-dots" aria-hidden="true">${s.dots.map(d => `<i class="st-dot-i" data-state="${attr(d)}"></i>`).join('')}</span>` : ''}<span class="eb-wide">مثبت ${s.confirmed} من ${s.total}</span><span class="eb-nar"><span class="sr-only">مقاعد </span>${s.confirmed}/${s.total}</span></span>` : ''}
      ${r ? `<span class="eb-reqs tnum">${r.seeded ? `<span class="eb-rn${r.overdue ? ' over' : ''}">متطلبات ${r.done}/${r.total}${r.overdue ? '<span class="sr-only"> متأخرة</span>' : ''}</span>` : ''}${miss ? `<span class="eb-miss${r.firstLate ? ' late' : ''}">${esc(miss)}${r.firstLate ? ' (متأخر)' : ''}</span>` : ''}</span>` : ''}`}
      ${!w ? '' : inTag && !inTag.has(c.id) ? '<span class="eb-w">خارج الفلتر</span>' : `<span class="eb-w tnum${c.late ? ' has' : ''}">${worksText(c)}</span>`}
    </a>`;
}
const portfolioHtml = (x) => x.n ? `<a class="eb-p" href="${attr(x.href)}" data-pkind="${attr(x.kind)}" data-works="${x.works}"><span class="eb-pt">${esc(x.label)}</span><span class="eb-pw tnum">${worksText(x)}</span></a>`
  : `<span class="eb-p none" data-pkind="${attr(x.kind)}"><span class="eb-pt">${esc(x.label)}</span><span role="img" aria-label="لا محفظة ${attr(x.label)}">—</span></span>`;

function entityHtml(store, r, { level, lead, canAdd, isOwner, seePf, neither, inTag, loose }) {
  const e = r.card, cs = e?.councils, org = (extra) => ctxHref(orgHref(r.id, { ...(level.brandId ? { f_b: level.brandId } : {}), ...extra }));
  const sums = cs ? [seatsOn(store) && cs.seats.total ? `مقاعد ${cs.seats.confirmed}/${cs.seats.total}` : '', reqsOn(store) && cs.reqs.total ? `متطلبات ${cs.reqs.done}/${cs.reqs.total}` : ''].filter(Boolean).join(' · ') : '';
  const links = [(r.brands || r.linkedBrands) && !neither ? `<a href="${attr(org({ tab: 'brands' }))}" data-brands="${r.brands}"${r.linkedBrands ? ` data-linked-brands="${r.linkedBrands}"` : ''}>${esc(r.brands ? count(r.brands, 'brand') : 'براندات')}${r.linkedBrands ? ` 🔗 ${r.linkedBrands}<span class="sr-only"> مرتبطة</span>` : ''}</a>` : '',
    r.shared ? `<a href="${attr(org({ look: 'network' }))}" data-shared="${r.shared}">🔗 أعمال مشتركة ${r.shared}</a>` : '',
    r.associated ? `<a href="${attr(org({ tab: 'councils' }))}" data-associated="${r.associated}">🔗 مجالس مرتبطة ${r.associated}</a>` : ''].filter(Boolean);
  const type = !seePf && !neither && !r.noOrg ? createdHtml(store.full, r.id, { compact: true }) : '';
  const slots = [...new Set(r.councils.map(c => c.slot))];
  const head = r.noOrg ? `<h3 class="eb-name">بلا كيان</h3>${isOwner && !lead ? '<a class="eg-move" href="#build?at=setup" data-eg-move>انقل إلى كيان…</a>' : ''}`
    : `<h3 class="eb-name"><a href="${attr(org())}">${esc(nm(r.name))}</a></h3>
      ${neither || !e.verdict.head ? '' : `<p class="eb-verdict" data-entity-verdict="${attr(e.verdict.tone)}" title="${attr(e.verdict.text)}"><span aria-hidden="true">${e.verdict.icon}</span> <span class="eb-vt">${esc(e.verdict.head)}${isTagged() ? ' <small>(ضمن الفلتر)</small>' : ''}</span></p>`}
      ${neither || !e.numbers.length ? '' : `<ul class="eb-nums" role="list">${e.numbers.map(x => `<li><a class="eb-num ${attr(x.key)}${x.n ? '' : ' zero'}" href="${attr(back(pulseHref(x.key, { orgId: r.id, brandId: level.brandId })))}" data-dr="${attr(`n:${x.key}|${r.id}`)}" data-entity-num="${attr(x.key)}" data-n="${x.n}">${esc(NUM[x.key])} <b class="tnum">${x.n}</b></a></li>`).join('')}</ul>`}
      ${sums ? `<p class="eb-sums tnum">${esc(sums)}</p>` : ''}${links.length ? `<p class="eb-links tnum">${links.join('')}</p>` : ''}${type}`;
  return `<article class="eb-row${e?.outside ? ' out' : ''}${seePf ? '' : ' nopf'}" data-entity="${attr(r.id)}"${r.noOrg ? ' id="no-org" tabindex="-1"' : ''}${e?.outside ? ' data-outside' : ''} aria-label="${attr(nm(r.name))}">
    <header class="eb-id">${head}</header>
    <div class="eb-area">${r.councils.length ? `<p class="eb-h" aria-hidden="true">المجالس</p><ul class="eb-councils" role="list" aria-label="المجالس">${slots.map(k => `<li data-slot="${attr(k)}">${r.councils.filter(c => c.slot === k).map(c => councilHtml(c.missing && canAdd ? { ...c, add: r.id } : c, inTag)).join('')}</li>`).join('')}</ul>` : '<p class="eb-empty">لا مجالس بعد.</p>'}</div>
    ${r.portfolios.length ? `<div class="eb-area pf"><p class="eb-h" aria-hidden="true">المحافظ</p><ul class="eb-pfs" role="list" aria-label="المحافظ">${r.portfolios.map(x => `<li>${portfolioHtml(x)}</li>`).join('')}</ul></div>` : ''}
    ${r.outside ? `<div class="eb-loose" data-loose-host="${attr(r.id)}">${loose(r.outsideList, 'بلا محفظة ظاهرة')}</div>` : ''}
  </article>`;
}

function drawEntities(host, store, router, o) {
  const { B, cards, level, brand, params, lead, neither, seePf } = o;
  const E = entityCards(store, o), basis = E.basis();
  const M = entitiesBoard({ ctx: B.ctx, cards: cards.all, entityCards: E.cards, linkedByCouncil: B.linkedBy, seePf, seeTree: B.seeTree, isOwner: B.isOwner, level });
  const canMake = !lead && B.isOwner && store.canWrite, canAdd = canMake && store.councilsEnabled;
  const loose = (list, text) => (loaded.loose ? loaded.loose.looseHtml(list, text) : `<p class="it-muted">${esc(count(list.length, 'work'))} ${esc(text)}</p>`);
  if (!loaded.loose && (M.elsewhere || M.rows.some(r => r.outside))) loadPart('loose').then(() => { if (!host.isConnected) return; drawEntities.at = ''; drawEntities(host, store, router, o); }, () => {});
  const html = { level, lead, canAdd, isOwner: B.isOwner, seePf, neither, inTag: taggedCouncils(), loose };
  /* مجموع البطاقات قد يخالف رقم القمة (بند في كيانين، أو بلا كيان): يُشرح في «ما معنى هذا الرقم؟» لمن يسأل */
  if (basis) host.closest('.cn-page')?.querySelector('.kpi-gl-list:not(:has([data-kpi-basis]))')?.insertAdjacentHTML('beforeend', `<div class="kpi-gl-row"><dt>${esc(NUM.need)} في الكيانات</dt><dd>${basisChip(basis)}</dd></div>`);
  host.innerHTML = `${canMake ? '<div class="cc-bar-tools"><span></span><button type="button" class="btn sm" data-new-entity>＋ كيان</button></div>' : ''}
    ${M.rows.length ? `<div class="eb${seePf ? '' : ' nopf'}" data-entities="top">${M.rows.map(r => entityHtml(store, r, html)).join('')}</div>`
      : `<p class="cn-empty idle" data-eb-empty>لا كيانات بعد.${canMake ? ' <a href="#build?at=setup">أنشئ أول كيان</a>' : ''}</p>`}
    ${M.elsewhere ? loose(M.elsewhereList, brand ? 'للبراند في كيانات أخرى' : 'خارج الكيانات المعروضة') : ''}`;
  host.querySelector('[data-new-entity]')?.addEventListener('click', () => import('../components/new-entity.js').then(m => m.openNewEntity(store, router), () => toastError('تعذّر الفتح. حاول مجدداً')));
  host.querySelectorAll('[data-add-council]').forEach(b => b.addEventListener('click', () => { const [kind, orgId] = b.dataset.addCouncil.split('|'); councilForm(store, router, null, orgId, undefined, { kind }); }));
  /* at=none (روابط «بلا كيان» القديمة): ينزل إليها مرة عند الفتح */
  const none = params.at === 'none' ? host.querySelector('#no-org') : null;
  if (none && drawEntities.at !== location.hash) requestAnimationFrame(() => { const n = document.getElementById('no-org'); n?.scrollIntoView({ block: 'start' }); n?.focus({ preventScroll: true }); });   /* بالمعرّف: قد تُعاد الرسمة قبل الإطار */
  drawEntities.at = none ? location.hash : '';
}

/* ─── الشجرة ─── */
const drawTree = (host, store, router, m, o) => m.renderTree(host, store, router, o);

/* ─── كل المجالس ─── */
function drawCouncils(host, store, router, m, { B, level, params, lead, seePf, again, works, picked }) {
  host.innerHTML = m.councilListHtml(store, { orgId: level.orgId, params, lead, board: B })
    + (!lead && seePf && params.cv !== 'reqs' && B.councils.length ? '<details class="cn-more" data-cn-more><summary>مزيد من الأرقام</summary><div data-cn-more-body></div></details>' : '');
  m.bindCouncilList(host, store, router, { again });
  const more = host.querySelector('[data-cn-more]');
  const fill = () => import('../components/council-more.js').then(x => { const b = more.querySelector('[data-cn-more-body]'); if (more.open && b.isConnected && !b.childElementCount) x.mountCouncilMore(b, store, router, { councils: B.councils, picked, level, works }); }, () => toastError('تعذّر تحميل الأرقام. حاول مجدداً'));
  more?.addEventListener('toggle', () => { drawCouncils.open = more.open; if (more.open) fill(); });
  if (more && drawCouncils.open) more.open = true;   /* إعادة الرسم لا تطوي ما فتحه المستخدم */
}

/* ─── كل المحافظ ─── */
function drawPortfolios(host, store, router, m, { B, level, params, lead, again }) {
  const model = m.portfolioGroups(B.ctx, { orgId: level.orgId, q: m.portfolioQuery(), level });
  host.innerHTML = m.portfolioListHtml(store, model, { orgId: level.orgId, lead, canFinance: !!store.canFinance });
  m.bindPortfolioList(host, store, router, { again, kind: S(params.k) });
}

/* ─── كل البراندات ─── */
function drawBrands(host, store, router, m, { level, lead, again }) {
  host.innerHTML = m.brandPageHtml(store, { orgId: level.orgId, brandId: level.brandId, lead });
  m.bindBrandPage(host, { total: m.galleryBrands(store, { brandId: level.brandId }).length, again });
}

/* نموذج المجلس. kind: نوع مقترح عند الإنشاء من خلية نوعه الغائب */
export function councilForm(store, router, c = null, orgId = currentScope(store).orgId, onCreated, { kind = '' } = {}) {
  const place = c ? c.org_id || '__general' : orgId || '';
  const openable = sharingOn(store.full) && isOwner(store), seen = !!c?.members_see_tasks, loose = openable && c ? unfollowedWorks(store.full, c.id).length : 0;
  openForm({
    title: c ? `تعديل «${nm(c.name_ar)}»` : 'مجلس تنفيذي جديد',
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
        { name:'org_id', label:'الكيان المالك', type:'select', required:true, value:place, options:[{ value:'', label:'اختر الكيان' }, { value:'__general', label:NO_ORG_LABEL }, ...store.orgs.map(o => ({ value:o.id, label:o.name_ar }))] },
        { name:'kind', label:'نوع المجلس', type:'select', value:c?.kind || kind, options:[{ value:'', label:'—' }, ...store.councilKinds.map(k => ({ value:k.id, label:k.label_ar }))] }
      ] : []),
      /* v6_115: للمالك وحده، والقاعدة ترفضه من غيره */
      ...(openable ? [{ name:'members', label:'مهام المجلس', type:'checks', rows:true, value: seen ? ['on'] : [], options:[{ value:'on', label:'كل الأعضاء يرون مهام المجلس' }],
        help:`الأعضاء هم أصحاب الحسابات المسموح لهم بالمجلس. من له مقعد بلا حساب لا يرى شيئاً. المهام الخاصة تبقى خاصة، وتظهر مهام الأعمال التي يتابعها المجلس.${loose ? ` ${loose === 1 ? 'واحد' : loose} من منتجات المجلس ومبادراته لا ${loose === 1 ? 'يتابعه' : 'يتابعها'} مجلس، والاختيار من ${loose === 1 ? 'صفحته' : 'صفحة كل منها'}.` : ''}` }] : [])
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
        ...('org_id' in d ? { org_id: d.org_id === '__general' ? null : d.org_id, kind: d.kind || null } : {}),
        ...(openable && (d.members || []).includes('on') !== seen ? { members_see_tasks: !seen } : {})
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
        const said = c ? 'تم الحفظ' + await completionNote(store, c) : 'أُنشئ المجلس';   /* عدد المقاعد يغيّر مهمة الإكمال */
        if (c && 'members_see_tasks' in rec) {
          offerUndo(rec.members_see_tasks ? `يرى أعضاء «${nm(rec.name_ar)}» مهامه الآن` : `مهام «${nm(rec.name_ar)}» لمحرريه وحدهم`, () => store.actUpdate('councils', c.id, { members_see_tasks: seen }, 'تراجع: من يرى مهام المجلس'), () => router.refresh());
          router.refresh();
        } else if (!(created && onCreated)) { toastSuccess(said); router.refresh(); }
        else if (onCreated(created) !== true) toastSuccess(said);   /* true: قالها المستدعي ومعها «تراجع» */
      } catch (e) {
        if (e.code === 'PROPOSAL_SUBMITTED') return;
        toastError('فشل: ' + e.message);
        return false;
      }
    }
  });
}
