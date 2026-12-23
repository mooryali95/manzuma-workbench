/**
 * views/map.js (v6.51)
 * 🗺 الخريطة: اختر أي عنصر فترى أين يقع وما يتفرع منه، وكل ما في الصفحة يُضغط.
 *
 *   ينتمي إلى ← سلسلة أصوله من منظومة قيمة حتى أبيه (كل حلقة تنقل إليها)
 *   العنصر    ← بطاقة بنوعه وأعداد ما تحته وإنجازه، و«فتح صفحته»
 *   يتفرع منه ← بطاقة لكل فرع مباشر، وفيها أحفاده
 *   في مستواه ← إخوته تحت الأب نفسه
 *   v6.51: الخطة والجدول الزمني ← تغطية الخطط (كل عمل بخطة، وكل منتج بخطة جاهزية)،
 *          وجانت مختصر لما تحت العنصر، وما ينقصه خطة مع إنشائها أو ربطها
 *
 * #map?key=concept:ID  (المفاتيح من store.hierarchy: cmo | council | portfolio | concept | item)
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { applyLevel, resolveLevel, levelName } from '../level-model.js';   /* S2 · R1 */
import { effectiveParams } from '../scope.js';
import { lensOf, searchMap, mapHref, defaultKey, planCoverage, timelineRows, councilOf, countsLabel } from '../map-model.js';
import { buildRoadmap } from '../roadmap-model.js';
import { chain } from '../tasks-model.js';
import { miniGanttHtml } from '../components/mini-gantt.js';
import { createPlanFor, openLinkPlanModal, openInPlanner } from '../components/planner-view.js';
import { itemStatus, statusView } from '../filters.js';
import { CLIENT_STATUS } from '../hierarchy-model.js';
import { hubTabsHtml } from '../components/hub-tabs.js';
import { workBadgesFor } from '../components/work-badges.js';   /* V3 */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { riyadhToday } from '../dates.js';
import { prefs } from '../prefs.js';
import { mapMode, mapTreeView, mapToggleHtml } from '../route-redirects.js';   /* S5 · T5: أوضاع الخريطة الثلاثة */
import { renderBigTree } from './bigtree.js';
import { currentToken } from '../lazy-view.js';
import { toastError } from '../components/toast.js';
import { verdictFn } from '../health-model.js';   /* L1: الحكم الموحّد */

const LAST = 'wb_map_key';
let q = '', upHref = '', keysBound = false;
const modeMods = {};   /* T5: وحدتا «خريطة العلاقات» و«شبكة الكيانات» بعد أول تحميل */

/* معاملات الرابط الحالي (وضع الخريطة عند الضغط لا عند الرسم) */
const hashParams = () => Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
const remember = (k) => { prefs.set(LAST, k); };
const recall = () => prefs.get(LAST) || '';

export function renderMap(root, store, router, params = {}, access = {}) {
  /* S5: الشجرة الكبرى مفتاح داخل الخريطة (#map?mt=tree)؛ لوحة مفاتيحها وإتاحتها كما هي */
  upHref = '';   /* T5: Alt+↑ لعرض «حول عنصر» وحده؛ يُعاد ضبطه هناك، فلا هدف قديم في الأوضاع الأخرى */
  if (mapMode(params) === 'tree' && mapTreeView(params) === 'all') return renderBigTree(root, store, router, { ...params, mode: 'big' });
  /* N2: «شبكة الكيانات» (#map?mt=graph)؛ T5: «خريطة العلاقات» (#map?mt=rel، كانت #relations) — وضعان في الصفحة نفسها */
  const mode = mapMode(params);
  if (mode === 'graph' || mode === 'rel') {
    const tok = currentToken();
    const live = () => currentToken() === tok && root.isConnected;
    const draw = (m) => { if (mode === 'graph') m.renderNetworkMap(root, store, router, params, access); else m.renderRelations(root, store, router, params, access); };
    /* الوحدة المحمّلة تُرسم في الحال، فيستعيد الرجوع التركيز قبل أي إعادة رسم تلقائية */
    if (modeMods[mode]) { draw(modeMods[mode]); return true; }
    const load = (mode === 'graph' ? import('./network-map.js') : import('./relations.js'))
      .then(m => { modeMods[mode] = m; if (live()) draw(m); return live(); });
    return load.catch(e => {
        console.error('lazy view:', e);
        if (!live()) return false;
        const retry = document.createElement('button');
        retry.className = 'btn sm';
        retry.textContent = 'إعادة تحميل الصفحة';
        retry.onclick = () => renderMap(root, store, router, params, access);
        root.replaceChildren(retry);
        toastError('تعذّر تحميل الصفحة، تحقّق من الاتصال وأعد المحاولة');
        return false;
      });
  }
  const H = store.hierarchy;
  const full = store.full || store.state || {};
  /* S2: تحت الجذر مجالس المستوى وحده (applyLevel) */
  const lvData = store.orgsEnabled ? applyLevel(full, resolveLevel('map', effectiveParams(params), full)) : null;
  /* R1: العقدة المحفوظة أو مجلس النطاق خارج المستوى المختار ← جذر المستوى، فيتبدّل نص الخريطة مع f_o */
  const inLevel = (k) => { if (!lvData || lvData.top || !k || !H.nodes.has(k)) return true;
    const c = H.nodes.get(k)?.level === 'council' ? H.nodes.get(k) : councilOf(H, k);
    return !c || lvData.has(c.id); };
  const want0 = params.key || recall();
  const want = inLevel(want0) ? want0 : null;
  const def = defaultKey(H, store.councilId);
  const key = want && H.nodes.has(want) ? want : (inLevel(def) ? def : 'cmo:cmo');
  remember(key);
  const pctOf = (n) => { const p = store.planOf(n.raw); return p ? Number(p.overall_pct) || 0 : null; };
  const L0 = lensOf(H, key, { pctOf, statusOf: (n) => itemStatus(store, n.raw) });
  let L = L0;
  if (lvData && !lvData.top && L0.node.level === 'cmo') {
    /* R1: جذر المستوى: اسم الكيان وأعداد ما تحت مجالسه وحدها (لا الهيكل كله) */
    const children = L0.children.filter(c => c.level !== 'council' || lvData.has(c.id));
    const counts = { portfolio: 0, concept: 0, product: 0, initiative: 0, project: 0, total: 0 };
    for (const c of children) {
      for (const k of Object.keys(counts)) counts[k] += c.counts?.[k] || 0;
      if (counts[c.kind] !== undefined) { counts[c.kind]++; counts.total++; }
    }
    L = { ...L0, children, groups: L0.groups.map(g => ({ ...g, items: g.items.filter(i => children.includes(i)) })).filter(g => g.items.length),
      node: { ...L0.node, name: levelName(full, resolveLevel('map', effectiveParams(params), full)), counts, countsText: countsLabel(counts) } };
  }
  const ent = L.node.entityId ? (full.entities || []).find(e => String(e.id) === String(L.node.entityId)) : null;
  const brand = L.node.brandId ? (full.brands || []).find(b => String(b.id) === String(L.node.brandId)) : null;
  const N = L.node;
  /* S1: الجذر لا يظهر في السلسلة (لا أب فوق المجلس) */
  const trail = L.ancestors.filter(a => a.level !== 'cmo');
  const P = L.parent && L.parent.level !== 'cmo' ? L.parent : null;
  const canWrite = store.canWrite && !store.isProposer;
  const node = H.nodes.get(key);
  const isItem = N.level === 'item', isProduct = N.kind === 'product';
  const planWord = isProduct ? 'خطة الجاهزية' : 'الخطة';
  const plan = planSection(store, H, node, canWrite, lvData);

  root.innerHTML = `${hubTabsHtml(store)}
    <section class="mp-hero">
      <div>
        <h2 class="mp-h">الخريطة</h2>
        <p class="mp-sub">«شجرة» حول عنصر: اختر أي عنصر لترى أين يقع وما يتفرع منه. اضغط أي بطاقة لتنتقل إليها، و<b>↗</b> لفتح صفحته.</p>
      </div>
      ${mapToggleHtml(params, access)}
      <div class="mp-find" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-owns="mp-results">
        <span aria-hidden="true">🔍</span>
        <input id="mp-q" type="search" autocomplete="off" placeholder="ابحث عن مجلس أو محفظة أو مفهوم أو منتج أو مشروع…"
          value="${attr(q)}" aria-label="ابحث في الهيكل" aria-controls="mp-results" aria-autocomplete="list">
        <ul id="mp-results" class="mp-results" role="listbox" hidden></ul>
      </div>
    </section>

    <div class="mp" data-kind="${attr(N.kind)}">
      ${trail.length ? `
      <nav class="mp-trail" aria-label="ينتمي إلى">
        <p class="mp-cap">ينتمي إلى</p>
        <ol>${trail.map((a, i) => `
          <li style="--i:${i}">
            <a class="mp-anc" data-kind="${attr(a.kind)}" href="${attr(a.mapHref)}" title="انتقل إلى ${attr(a.name)}">
              <span class="mp-ic" aria-hidden="true">${esc(a.icon)}</span>
              <span class="mp-anc-tx"><small>${esc(a.levelLabel)}</small><b>${esc(nm(a.name))}</b></span>
            </a>
            <a class="mp-go" href="${attr(a.href)}" aria-label="فتح صفحة ${attr(a.name)}" title="فتح صفحته">↗</a>
          </li>`).join('')}
        </ol>
      </nav>` : ''}

      <article class="mp-focus" data-kind="${attr(N.kind)}" aria-labelledby="mp-title">
        <div class="mp-focus-main">
          <span class="mp-badge"><span aria-hidden="true">${esc(N.icon)}</span> ${esc(N.levelLabel)}</span>
          <h1 class="mp-title" id="mp-title">${esc(nm(N.name))}</h1>
          ${P ? `<p class="mp-under">يتبع <a href="${attr(P.mapHref)}">${esc(nm(P.name))}</a></p>` : '<p class="mp-under">أعلى الهيكل</p>'}
          <div class="mp-chips">
            ${isItem ? workBadgesFor(full, N.id) : ''}
            ${N.countsText ? `<span class="mp-chip">${esc(N.countsText)}</span>` : '<span class="mp-chip is-dim">لا فروع تحته</span>'}
            ${isProduct ? `<span class="mp-chip${N.planId ? '' : ' is-dim'}">🎯 ${N.planId ? 'جاهزيته بخطة' : 'بلا خطة جاهزية'}</span>` : ''}
            ${N.status ? `<span class="mp-chip"><i class="mp-dot mp-dot-${attr(N.status)}" aria-hidden="true"></i>${statusView(N.status).t}</span>` : ''}
            ${ent ? `<span class="mp-chip">🤝 ${esc(nm(ent.name_ar))}${N.clientStatus && CLIENT_STATUS[N.clientStatus] ? ' · ' + CLIENT_STATUS[N.clientStatus] : ''}</span>` : ''}
            ${N.owner ? `<span class="mp-chip">👤 ${esc(N.owner)}</span>` : ''}
            ${brand ? `<a class="mp-chip" href="#brands?b=${attr(encodeURIComponent(brand.id))}">◆ ${esc(nm(brand.name))}</a>` : ''}
            ${N.line ? `<span class="mp-chip mp-line" title="الخط (المفهوم)">〰 ${esc(nm(N.line.name))}</span>` : ''}
          </div>
          <div class="mp-actions">
            ${N.level !== 'cmo' ? `<a class="btn primary" href="${attr(N.href)}">↗ فتح صفحته</a>` : `<a class="btn primary" href="#councils?f_o=">↗ الكيانات</a>`}
            ${isItem && N.planId ? `<button class="btn" type="button" data-plan="open" data-id="${attr(N.id)}">↗ فتح ${planWord}</button>` : ''}
            ${isItem && !N.planId && canWrite ? `<button class="btn" type="button" data-plan="create" data-id="${attr(N.id)}">＋ إنشاء ${planWord}</button>
              <button class="btn" type="button" data-plan="link" data-id="${attr(N.id)}">🔗 ربط ${planWord}</button>` : ''}
            ${N.level !== 'cmo' ? `<a class="btn" href="#tasks?node=${attr(N.key)}">✓ المهام</a>` : ''}
            ${P ? `<a class="btn ghost" href="${attr(P.mapHref)}" data-up>↑ إلى ${esc(nm(P.name))}</a>` : ''}
          </div>
        </div>
        ${N.progress || L.children.length ? ringHtml(N.progress) : ''}
      </article>

      ${L.siblings.length ? `
      <section class="mp-sibs" aria-label="في المستوى نفسه">
        <p class="mp-cap">في المستوى نفسه <small class="tnum">${L.siblings.length}</small></p>
        <div class="mp-rail">${L.siblings.map(s => chip(s)).join('')}</div>
      </section>` : ''}

      ${plan}

      <section class="mp-branches" aria-label="يتفرع منه">
        ${L.children.length ? `<p class="mp-cap mp-cap-c">يتفرع منه <small class="tnum">${L.children.length}</small></p>
          ${L.groups.map(g => `
          <div class="mp-group">
            ${L.groups.length > 1 ? `<h3 class="mp-gh">${esc(g.title)} <small class="tnum">${g.items.length}</small></h3>` : ''}
            <div class="mp-grid">${g.items.map(branchHtml).join('')}</div>
          </div>`).join('')}`
        : `<div class="mp-leaf">🌿 هذا ${esc(N.levelLabel || 'العنصر')} طرف في الشجرة: لا فروع تحته بعد.</div>`}
      </section>
    </div>`;

  wireSearch(root, H, router);
  /* الخطط: فتح في المخطِّط، أو إنشاء أو ربط للعنصر الذي بلا خطة */
  root.querySelector('.mp')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-plan]');
    if (!b) return;
    const n = H.nodes.get('item:' + b.dataset.id);
    if (!n) return;
    if (b.dataset.plan === 'open') openInPlanner(n.planId);
    else if (b.dataset.plan === 'create') createPlanFor(store, n.raw);
    else if (b.dataset.plan === 'link') openLinkPlanModal(store, n.raw, () => router.refresh());
  });
  upHref = P?.mapHref || '';
  if (!keysBound) {
    keysBound = true;
    /* Alt+↑ للأب، كما في مستكشف الملفات */
    document.addEventListener('keydown', (e) => {
      if (e.altKey && e.key === 'ArrowUp' && upHref && location.hash.startsWith('#map') && mapMode(hashParams()) === 'tree' && mapTreeView(hashParams()) === 'focus') { e.preventDefault(); location.hash = upHref; }
    });
  }
}

/* الخطة والجدول الزمني لما تحت العقدة */
function planSection(store, H, node, canWrite, lvData = null) {
  if (!node) return '';
  /* R1: جذر المستوى (كيان أو براند): التغطية والجدول لمجالس المستوى وحدها */
  const lvRoot = node.level === 'cmo' && lvData && !lvData.top;
  const cov = lvRoot ? lvData.councils.map(c => planCoverage(H, 'council:' + c.id)).reduce((a, x) => ({
    works: a.works + x.works, worksPlanned: a.worksPlanned + x.worksPlanned, products: a.products + x.products,
    productsPlanned: a.productsPlanned + x.productsPlanned, missing: a.missing.concat(x.missing) }), { works: 0, worksPlanned: 0, products: 0, productsPlanned: 0, missing: [] })
    : planCoverage(H, node.key);
  if (!cov.works && !cov.products) return '';
  const today = riyadhToday();   /* v6.58 (D-03): يوم الرياض من dates.js */
  const council = node.level === 'council' ? node : councilOf(H, node.key);
  const full0 = store.full || store.state;
  const lvIds = lvRoot ? new Set(lvData.works.map(w => String(w.id))) : null;
  const state = council && store.scopeFor ? store.scopeFor(council.id)
    : lvRoot ? { ...full0, councils: lvData.councils, portfolios: lvData.portfolios,
      concepts: (full0.concepts || []).filter(k => lvData.has(k.council_id) || lvData.portfolios.some(p => String(p.id) === String(k.portfolio_id))),
      ...Object.fromEntries(['products', 'initiatives', 'projects'].map(t => [t, (full0[t] || []).filter(r => lvIds.has(String(r.id)))])) }
    : full0;
  const rm = buildRoadmap(state, { planOf: (i) => store.planOf(i), planDataOf: (i) => store.planDataOf(i),
    brandOf: (p) => store.productBrand?.(p) || null, today, groupByPortfolio: true, healthOf: verdictFn(store, today) });
  const depth = { cmo: 1, council: 1, portfolio: 2, concept: 3 }[node.level] ?? (node.kind === 'product' ? 2 : 0);
  const rows = timelineRows(rm.tree, node, depth);
  const keyHref = (n) => {
    const [t, id] = [n.key.slice(0, 1), n.key.slice(2)];
    const k = { f: 'portfolio:', c: 'concept:', p: 'item:', w: 'item:' }[t];
    return k ? mapHref(k + id) : n.href || '';
  };
  const gantt = miniGanttHtml(rows, today, { hrefOf: keyHref });
  const meter = (done, all, label, hint) => all ? `<div class="mp-cov${done === all ? ' is-full' : ''}" title="${attr(hint)}">
      <b class="tnum">${done}<small>/${all}</small></b><span>${label}</span><i><em style="width:${Math.round(done / all * 100)}%"></em></i></div>` : '';
  const pf = chain(H.nodes, node.key).find(x => x.level === 'portfolio')?.id;
  const rmHref = `#roadmap${pf ? `?pf=${encodeURIComponent(pf)}` : ''}${council ? `${pf ? '&' : '?'}council=${encodeURIComponent(council.id)}` : ''}`;
  const miss = cov.missing;
  const isSelf = (m) => m.key === node.key;
  const others = miss.filter(m => !isSelf(m));
  return `<section class="mp-plan" aria-label="الخطة والجدول الزمني">
    <header class="mp-plan-hd">
      <div><h3 class="mp-gh">🗓 الخطة والجدول الزمني</h3>
        <p class="mp-plan-sub">لكل مبادرة ومشروع خطته، ولكل منتج خطة جاهزيته. يُحكم بالتأخير على كل عمل فات موعد مرحلته أو معلمه، وما لا خط أساس له يُوسم «متأخر (بلا خط أساس)».</p></div>
      <a class="btn ghost sm" href="${attr(rmHref)}">🗓 في الخطة الشاملة</a>
    </header>
    <div class="mp-covs">
      ${meter(cov.worksPlanned, cov.works, 'مبادرات ومشاريع بخطة', 'كل مبادرة ومشروع له خطة وجدول زمني في المخطِّط')}
      ${meter(cov.productsPlanned, cov.products, 'منتجات بخطة جاهزية', 'خطة جاهزية المنتج: متى يصبح جاهزاً للطرح')}
    </div>
    ${gantt || `<div class="mp-leaf">لا تواريخ بعد: ${cov.worksPlanned + cov.productsPlanned ? 'الخطط المربوطة بلا مهام مؤرخة.' : 'اربط خطة أو أنشئها ليظهر الجدول الزمني هنا.'}</div>`}
    ${others.length ? `<div class="mp-miss">
      <p class="mp-cap">تحتاج خطة <small class="tnum">${others.length}</small></p>
      <ul>${others.slice(0, 12).map(m => `<li data-kind="${attr(m.kind)}">
        <a class="mp-pill" data-kind="${attr(m.kind)}" href="${attr(m.mapHref)}"><span aria-hidden="true">${esc(m.icon)}</span>${esc(nm(m.name))}</a>
        <small>${m.kind === 'product' ? 'خطة جاهزية' : 'خطة ' + esc(m.levelLabel)}</small>
        ${canWrite ? `<span class="mp-miss-act"><button class="btn sm" type="button" data-plan="create" data-id="${attr(m.id)}">＋ إنشاء</button><button class="btn ghost sm" type="button" data-plan="link" data-id="${attr(m.id)}">🔗 ربط</button></span>` : ''}
      </li>`).join('')}</ul>
      ${others.length > 12 ? `<p class="mp-more-n">و${others.length - 12} أخرى، تظهر حين تنتقل إلى فروعها.</p>` : ''}
    </div>` : ''}
  </section>`;
}

/* بطاقة فرع: رأسه (يُضغط فينتقل إليه)، أعداده وإنجازه، وأحفاده */
function branchHtml(c) {
  const p = c.progress;
  return `<article class="mp-card" data-kind="${attr(c.kind)}">
    <a class="mp-card-hd" href="${attr(c.mapHref)}" title="انتقل إلى ${attr(c.name)}">
      <span class="mp-ic" aria-hidden="true">${esc(c.icon)}</span>
      <span class="mp-card-tx"><small>${esc(c.levelLabel)}${c.status ? ` · <i class="mp-dot mp-dot-${attr(c.status)}" aria-hidden="true"></i>${statusView(c.status).t}` : ''}${c.kind === 'product' ? ` · <span class="${c.planId ? 'mp-ready' : 'mp-unready'}">${c.planId ? '🎯 جاهزيته بخطة' : 'بلا خطة جاهزية'}</span>` : ''}</small><b>${esc(nm(c.name))}</b>${c.line ? `<span class="mp-line" title="الخط (المفهوم)">〰 ${esc(nm(c.line.name))}</span>` : ''}</span>
    </a>
    <a class="mp-go" href="${attr(c.href)}" aria-label="فتح صفحة ${attr(c.name)}" title="فتح صفحته">↗</a>
    ${c.countsText || p ? `<div class="mp-card-meta">
      ${c.countsText ? `<span>${esc(c.countsText)}</span>` : ''}
      ${p ? `<span class="mp-bar" title="متوسط ${p.n} ${p.n === 1 ? 'خطة' : 'خطط'}"><i style="width:${p.pct}%"></i><b class="tnum">${p.pct}%</b></span>` : ''}
    </div>` : ''}
    ${c.grand.length ? `<div class="mp-grand">${c.grand.map(g => chip(g)).join('')}${c.grandMore ? `<a class="mp-more" href="${attr(c.mapHref)}">+${c.grandMore}</a>` : ''}</div>` : ''}
  </article>`;
}

const chip = (n) => `<a class="mp-pill" data-kind="${attr(n.kind)}" href="${attr(n.mapHref)}" title="${attr(n.levelLabel + ': ' + n.name)}">
  <span aria-hidden="true">${esc(n.icon)}</span>${n.status ? `<i class="mp-dot mp-dot-${attr(n.status)}" aria-hidden="true"></i>` : ''}${esc(nm(n.name))}</a>`;

function ringHtml(p) {
  const r = 34, c = 2 * Math.PI * r, v = p ? Math.max(0, Math.min(100, p.pct)) : 0;
  return `<figure class="mp-ring" aria-label="${p ? `الإنجاز ${v}% من ${p.n} ${p.n === 1 ? 'خطة' : 'خطط'}` : 'لا خطط تحته'}">
    <svg viewBox="0 0 80 80" aria-hidden="true"><circle class="mp-ring-track" cx="40" cy="40" r="${r}"/>
      <circle class="mp-ring-val" cx="40" cy="40" r="${r}" stroke-dasharray="${(c * v / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 40 40)"/></svg>
    <figcaption>${p ? `<b class="tnum">${v}%</b><span>${p.n} ${p.n === 1 ? 'خطة' : 'خطط'}</span>` : '<b>—</b><span>لا خطط</span>'}</figcaption>
  </figure>`;
}

/* البحث: نتائج فورية بمسار كل نتيجة؛ ↑↓ للتنقل وEnter للانتقال وEsc للمسح */
function wireSearch(root, H, router) {
  const input = root.querySelector('#mp-q'), list = root.querySelector('#mp-results'), box = root.querySelector('.mp-find');
  let hits = [], at = 0;
  const draw = () => {
    hits = searchMap(H, q);
    at = Math.min(at, Math.max(0, hits.length - 1));
    list.hidden = !q.trim();
    box.setAttribute('aria-expanded', String(!list.hidden));
    list.innerHTML = hits.length ? hits.map((h, i) => `
      <li role="option" id="mp-r${i}" aria-selected="${i === at}" class="${i === at ? 'on' : ''}" data-kind="${attr(h.kind)}">
        <a href="${attr(mapHref(h.key))}" data-key="${attr(h.key)}">
          <span class="mp-ic" aria-hidden="true">${esc(h.icon)}</span>
          <span class="mp-r-tx"><b>${esc(nm(h.name))}</b><small>${esc(h.levelLabel)}${h.path ? ' · ' + esc(h.path) : ''}</small></span>
        </a></li>`).join('')
      : '<li class="mp-r-none">لا عنصر بهذا الاسم</li>';
    input.setAttribute('aria-activedescendant', hits.length ? 'mp-r' + at : '');
  };
  const go = (k) => { q = ''; router.navigate('map', { key: k }); };
  input.addEventListener('input', () => { q = input.value; at = 0; draw(); });
  input.addEventListener('focus', () => { if (q.trim()) draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); at = (at + 1) % hits.length; draw(); }
    else if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); at = (at - 1 + hits.length) % hits.length; draw(); }
    else if (e.key === 'Enter' && hits[at]) { e.preventDefault(); go(hits[at].key); }
    else if (e.key === 'Escape') { q = ''; input.value = ''; draw(); }
  });
  list.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-key]');
    if (a) { e.preventDefault(); go(a.dataset.key); }
  });
  document.addEventListener('click', function off(e) {
    if (!root.isConnected || !root.contains(box)) { document.removeEventListener('click', off); return; }
    if (!box.contains(e.target)) { list.hidden = true; box.setAttribute('aria-expanded', 'false'); }
  });
  if (q.trim()) draw();
}
