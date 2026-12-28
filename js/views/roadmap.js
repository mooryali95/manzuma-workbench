/**
 * views/roadmap.js (v6.38، أُعيد تصميمها v6.40)
 * 🗓 «الخطة الشاملة»: جانت المحفظة كلها في صفحة واحدة.
 *   محفظة (شريط بلونها) ← مفهوم (قوس ذهبي) ← منتج (شريط مجمّع) ← مبادرة أو مشروع (شريط بصحته وإنجازه ومعالمه).
 *   التأخير والصحة للأعمال المربوطة بخطة فقط. العمل بجدول يدوي شريط محايد بلا حكم، وبلا جدول صف بلا شريط.
 *
 * #roadmap?f_pf=…&zoom=month|quarter&h=late|at_risk|on_track|done|noplan&br=1
 * v6.41: المنتج البراند بشارة ◆، وخطة البراند المستقلة صف تحته، وزر «◆ البراندات فقط».
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { bindFilterBar, filterBarHtml } from '../filters.js';
import { planningScope, planParams } from '../council-data.js';
import { buildRoadmap, visibleRows, timeline, filterTree, brandsOnly, healthKey, healthCounts } from '../roadmap-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { riyadhToday, MONTHS } from '../dates.js';
import { hubTabsHtml } from '../components/hub-tabs.js';
import { verdictFn, verdictOf, countedWork, outsidePeriod, HEALTH_LABEL } from '../health-model.js';   /* L1: الحكم الموحّد */
import { basisNote } from '../kpi-model.js';
import { basisChip } from '../components/kpi-glossary.js';
import { noteExport } from '../app-events.js';

const collapsed = new Set();
const ICON = { portfolio: '🗂', concept: '💡', product: '📦', initiative: '🚀', project: '🏗', loose: '▫️', brand: '◆', readiness: '🎯' };
const LEVEL = { portfolio: 'محفظة', concept: 'مفهوم', product: 'منتج', initiative: 'مبادرة', project: 'مشروع', loose: '', brand: 'خطة البراند', readiness: 'جاهزية المنتج' };
/* P1a: مسميات الحكم الواحد (health-model)، والمنجز معها */
const HEALTH = { ...HEALTH_LABEL, done: 'منجز' };
const fmt = (d) => { const x = new Date(d + 'T00:00:00Z'); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`; };
const fmtY = (d) => `${fmt(d)} ${d.slice(0, 4)}`;
const isWork = (n) => n.level === 'initiative' || n.level === 'project';
/* v6.51: خطة البراند وخطة جاهزية المنتج صفان مستقلان بلا حكم بالتأخير */
const isSide = (n) => n.level === 'brand' || n.level === 'readiness';
const FILTERS = [
  { key: '',         label: 'كل الأعمال',     count: (c) => c.works },
  ...['late', 'at_risk', 'on_track', 'done', 'noplan', 'paused'].map(key => ({ key, label: HEALTH[key], count: (c) => c.tally[key] }))
];

export function renderRoadmap(root, store, router, params = {}) {
  const today = riyadhToday();   /* v6.58 (D-03): يوم الرياض من dates.js */
  const { f, state, breakdown } = planningScope(store, params);
  const year = /^\d{4}$/.test(String(params.year)) ? Number(params.year) : 2027;
  let query = params.rq || '';
  const zoom = params.zoom === 'quarter' ? 'quarter' : 'month';
  const health = FILTERS.some(f => f.key && f.key === params.h) ? params.h : '';
  const onlyBrands = !!params.br;
  const r = buildRoadmap(state, { planOf: (i) => store.planOf(i), planDataOf: (i) => store.planDataOf(i),
    brandOf: (p) => store.productBrand(p), homeData: store.full, portfolioIds: f.pf, today, groupByPortfolio: true, healthOf: verdictFn(store, today),
    hideEmpty: !!(f.b.length || f.e.length || f.k.length || f.s.length || f.q) });
  const tree = filterTree(onlyBrands ? brandsOnly(r.tree) : r.tree, { health, q: query });
  const filtering = !!(health || query.trim() || onlyBrands);
  const tl = timeline(r.start, r.finish, today, zoom);
  const rows = visibleRows(tree, filtering ? new Set() : collapsed);
  const go = (patch, scope = f) => router.navigate('roadmap', { pv: 'gantt', ...planParams(scope), year, rq: query,
    ...(zoom !== 'month' ? { zoom } : {}), ...(health ? { h: health } : {}), ...(onlyBrands ? { br: 1 } : {}), ...patch });
  const unit = zoom === 'quarter' ? 156 : 104;   /* عرض الشهر أو الربع بالبكسل */
  let width = tl ? Math.max(760, tl.ticks.length * unit) : 760;
  const rerender = () => {
    const next = { pv: 'gantt', ...params };
    /* Q3: tx حيّ في الرابط (يبدّله نقر الترويسة بلا إعادة رسم) */
    if (new URLSearchParams(location.hash.split('?')[1] || '').get('tx') === '1') next.tx = '1'; else delete next.tx;
    if (query) next.rq = query;
    else delete next.rq;
    if (query !== (params.rq || '') || (next.tx || '') !== (params.tx || '')) {
      const qs = new URLSearchParams(next).toString();
      history.replaceState(history.state, '', '#roadmap' + (qs ? '?' + qs : ''));
      router.currentRoute = { view: 'roadmap', params: next };
    }
    renderRoadmap(root, store, router, next);
  };

  const pos = (d) => (tl.pos(d) * 100).toFixed(3) + '%';
  const wid = (a, b) => (Math.max(0.004, tl.pos(b) - tl.pos(a) + 1 / tl.span) * 100).toFixed(3) + '%';

  /* سطر الحالة تحت اسم العمل: الصحة من الخطة فقط */
  const status = (n) => {
    if (n.level === 'readiness') return n.start ? `<span class="rm-st rm-st-ready"><i></i>خطة الجاهزية</span><span class="rm-dates tnum">${fmt(n.start)} ← ${fmtY(n.finish)}</span>`
      : '<span class="rm-st rm-st-none"><i></i>الخطة بلا تواريخ بعد</span>';
    if (n.level === 'brand') return n.start ? `<span class="rm-st rm-st-brand"><i></i>خطة مستقلة</span><span class="rm-dates tnum">${fmt(n.start)} ← ${fmtY(n.finish)}</span>`
      : '<span class="rm-st rm-st-none"><i></i>الخطة بلا تواريخ بعد</span>';
    if (!isWork(n)) return '';
    const dates = n.start ? `<span class="rm-dates tnum">${fmt(n.start)} ← ${fmtY(n.finish)}</span>` : '';
    const hk = healthKey(n);
    if (n.cancelled) return `<span class="rm-st rm-st-manual"><i></i>ملغى</span>${dates}`;   /* P1a: الملغى ليس «منجزاً» */
    if (hk === 'paused') return `<span class="rm-st rm-st-manual"><i></i>${HEALTH.paused}</span>${dates}`;
    if (hk !== 'noplan' && n.start) return `<span class="rm-st h-${hk}"${n.manual ? ' title="الحكم من مراحله اليدوية"' : ''}><i></i>${HEALTH[hk]}</span>${dates}`;
    if (n.manual) return `<span class="rm-st rm-st-manual" title="جدول مُدخل يدوياً بلا خطة مربوطة"><i></i>جدول يدوي</span>${dates}`;
    if (n.hasPlan) return '<span class="rm-st rm-st-none"><i></i>الخطة بلا تواريخ بعد</span>';
    return '<span class="rm-st rm-st-none"><i></i>بلا خطة</span>';
  };
  const meta = (n) => {
    if (isWork(n) || isSide(n)) return '';
    const works = (function count(x) { return isWork(x) ? 1 : x.children.reduce((s, c) => s + count(c), 0); })(n);
    const parts = [];
    if (n.level === 'portfolio') parts.push(`${n.children.filter(x => x.level === 'concept').length} مفهوم`);
    if (n.level === 'concept') parts.push(`${n.children.filter(c => c.level === 'product').length} منتج`);
    if (n.level === 'product' && !n.hasReadiness) parts.push('بلا خطة جاهزية');
    parts.push(works ? `${works} ${works === 1 ? 'عمل' : 'أعمال'}` : 'لا أعمال بعد');
    if (n.start) parts.push(`${fmt(n.start)} ← ${fmtY(n.finish)}`);
    return `<span class="rm-meta tnum">${parts.join(' · ')}</span>`;
  };

  const bar = (n) => {
    if (!tl) return '';
    if (!n.start) {
      if (isWork(n)) return `<span class="rm-noplan">${n.hasPlan ? 'الخطة بلا تواريخ بعد' : 'بلا خطة · لا حكم بالتأخير'}</span>`;
      return n.level === 'product' && !n.children.length ? '<span class="rm-noplan">لا أعمال بعد</span>' : '';
    }
    const pct = n.actual ?? null;
    const tip = `${LEVEL[n.level] ? LEVEL[n.level] + ': ' : ''}${n.name} · ${fmtY(n.start)} ← ${fmtY(n.finish)}${pct !== null ? ` · الفعلي ${pct}%` : ''}${n.planned !== null && n.planned !== undefined && isWork(n) && !n.manual ? ` · المخطط حتى اليوم ${n.planned}%` : ''}${n.health ? ` · ${HEALTH[n.health]}` : n.manual ? ' · جدول يدوي بلا حكم' : ''}`;
    const geo = `inset-inline-start:${pos(n.start)};width:${wid(n.start, n.finish)}`;
    if (n.level === 'portfolio') return `<span class="rm-bar rm-f" style="${geo};--pc:${attr(n.color || 'var(--rm-pf)')}" title="${attr(tip)}"></span>`;
    if (n.level === 'concept') return `<span class="rm-bar rm-c" style="${geo}" title="${attr(tip)}"></span>`;
    if (isSide(n)) return `<span class="rm-bar rm-w rm-b${n.level === 'readiness' ? ' rm-r' : ''}" style="${geo};--br:${attr(n.color || (n.level === 'readiness' ? 'var(--rm-ready)' : 'var(--rm-brand)'))}" title="${attr(tip)}">
        <i class="rm-fill" style="width:${pct ?? 0}%"></i><b class="rm-lbl tnum">${pct ?? 0}%</b></span>
      ${(n.milestones || []).map(m => `<span class="rm-ms${m.done ? ' done' : ''}" style="inset-inline-start:${pos(m.date)}" title="${attr(`◆ ${m.name} · ${fmtY(m.date)}`)}"></span>`).join('')}`;
    if (!isWork(n)) return `<span class="rm-bar rm-p" style="${geo}" title="${attr(tip)}"><i class="rm-fill" style="width:${pct ?? 0}%"></i></span>`;
    const hk = healthKey(n), cls = ['late', 'at_risk', 'on_track', 'done'].includes(hk) ? `h-${hk}` : 'h-manual';
    return `<span class="rm-bar rm-w ${cls}" style="${geo}" title="${attr(tip)}">
        <i class="rm-fill" style="width:${pct ?? 0}%"></i>
        ${n.health && n.planned !== null && pct < 100 ? `<i class="rm-plan" style="inset-inline-start:${n.planned}%" aria-hidden="true"></i>` : ''}
        <b class="rm-lbl tnum">${pct ?? 0}%</b>
      </span>
      ${(n.milestones || []).map(m => `<span class="rm-ms${m.done ? ' done' : ''}" style="inset-inline-start:${pos(m.date)}" title="${attr(`◆ ${m.name} · ${fmtY(m.date)}`)}"></span>`).join('')}`;
  };

  /* المحور: سطر السنوات فوق سطر الأشهر أو الأرباع */
  const axis = () => {
    const years = [];
    tl.ticks.forEach((k, i) => { if (!years.length || years[years.length - 1].year !== k.year) years.push({ year: k.year, from: k.pos, i }); });
    years.forEach((y, i) => { y.to = years[i + 1] ? years[i + 1].from : 1; });
    const nextPos = (i) => tl.ticks[i + 1]?.pos ?? 1;
    return `<div class="rm-years">${years.map(y => `<span class="rm-year" style="inset-inline-start:${(y.from * 100).toFixed(3)}%;width:${((y.to - y.from) * 100).toFixed(3)}%"><em>${y.year}</em></span>`).join('')}</div>
      <div class="rm-months">${tl.ticks.map((k, i) => `<span class="rm-tick${k.month === 0 ? ' y0' : ''}${today >= k.date && today < (tl.ticks[i + 1]?.date || tl.to) ? ' now' : ''}" style="inset-inline-start:${(k.pos * 100).toFixed(3)}%;width:${((nextPos(i) - k.pos) * 100).toFixed(3)}%">${zoom === 'quarter' ? `الربع ${Math.floor(k.month / 3) + 1}` : MONTHS[k.month]}</span>`).join('')}</div>`;
  };
  const grid = tl ? tl.ticks.map(k => `<i class="rm-gl${k.month === 0 ? ' y0' : ''}" style="inset-inline-start:${(k.pos * 100).toFixed(3)}%"></i>`).join('') : '';

  const row = ({ node: n, depth }) => `
        <div data-rm-key="${attr(n.key)}" class="rm-row lv-${n.level}${isWork(n) && !n.start ? ' is-empty' : ''}" style="${n.level === 'portfolio' ? `--pc:${attr(n.color || 'var(--rm-pf)')}` : ''}">
          <div class="rm-name" style="--d:${depth}">
            ${n.children.length ? `<button type="button" class="rm-tog" data-tog="${attr(n.key)}" aria-expanded="${filtering || !collapsed.has(n.key)}" aria-label="${!filtering && collapsed.has(n.key) ? 'فتح' : 'طيّ'} ${attr(n.name)}"${filtering ? ' disabled' : ''}><span class="rm-chev" aria-hidden="true"></span></button>` : '<span class="rm-tog" aria-hidden="true"></span>'}
            <span class="rm-ic" aria-hidden="true">${ICON[n.level]}</span>
            <span class="rm-txt">
              <span class="rm-l1">
                ${n.href ? `<a href="${attr(n.href)}" class="rm-nm" title="${attr(nm(n.name))}">${esc(nm(n.name))}</a>` : `<span class="rm-nm">${esc(nm(n.name))}</span>`}
                ${n.brand ? `<a class="rm-brand" href="#brands?b=${attr(n.brand.id)}" style="--br:${attr(n.brand.color || 'var(--rm-brand)')}" title="براند: ${attr(n.brand.name)}">◆ براند</a>` : ''}
                ${!isWork(n) && !isSide(n) && n.actual !== null && n.actual !== undefined ? `<span class="rm-pct tnum">${n.actual}%</span>` : ''}
              </span>
              <span class="rm-l2">${isWork(n) || isSide(n) ? status(n) : meta(n)}</span>
            </span>
          </div>
          <div class="rm-track">${grid}${bar(n)}</div>
        </div>`;

  const c = { ...r.counts, tally: healthCounts(r.tree) };
  /* P1a: الخطة الشاملة تعدّ المبادرات والمشاريع ومعها المنجز، والمحدِّد يعدّ المنتجات ولا يعدّ المنجز: الفرق في الحاشية */
  const prods = (state.products || []).filter(p => countedWork(p) && store.life?.isLive?.('products', p) !== false);
  const lateP = prods.filter(p => verdictOf(store, p, today) === 'late').length, live = c.works - c.tally.done + prods.length;
  const out = outsidePeriod(store, [...prods, ...[['initiatives', state.initiatives], ['projects', state.projects]].flatMap(([t, xs]) => (xs || []).filter(w => store.life?.isLive?.(t, w) !== false))]);
  const basis = basisChip(basisNote(c.works, live - out, [{ n: -prods.length, label: 'منتجات خارج العدّ' }, { n: out, label: 'خارج الربع الحالي' }, { n: c.tally.done, label: 'منجزة أو مغلقة' }]))
    + basisChip(basisNote(c.tally.late, c.tally.late + lateP, [{ n: -lateP, label: 'منتجات متأخرة خارج العدّ' }], 'المتأخر'));
  root.innerHTML = `${hubTabsHtml(store)}
    <section class="sx-hero rm-hero">
      <div><h2 class="sx-h">🗓 الخطة الشاملة</h2>
        <p class="sx-sub">كل محفظة ومفهوم ومنتج وعمل على خط زمني واحد. المدد والإنجاز من خطط المخطِّط، والحكم على المبادرات والمشاريع هو الحكم الواحد في كل الصفحات.</p></div>
      <div class="sx-actions">
        <button class="btn ghost" type="button" data-a="print">🖨 طباعة</button>
      </div>
    </section>
    <div class="rm-sum" role="group" aria-label="تصفية بالصحة">
      ${FILTERS.filter(x => x.key !== 'paused' || c.tally.paused || health === 'paused').map(f => `<button type="button" class="rm-chip${f.key ? ` f-${f.key}` : ''}${f.key === health ? ' on' : ''}" data-h="${f.key}" aria-pressed="${f.key === health}">
        <b class="tnum">${f.count(c)}</b><span>${f.key ? '<i aria-hidden="true"></i>' : ''}${f.label}</span></button>`).join('')}
      ${c.brands ? `<button type="button" class="rm-chip f-brand${onlyBrands ? ' on' : ''}" data-br="1" aria-pressed="${onlyBrands}">
        <b class="tnum">${c.brands}</b><span>◆ البراندات فقط</span></button>` : ''}
    </div>
    ${basis ? `<p class="rm-basis">${basis}</p>` : ''}
    <p class="rm-scope">في النطاق · <span data-plan-counts>${breakdown}</span> · ${c.concepts} مفهوم${c.readiness ? ` (${c.readiness} بخطة جاهزية)` : ''}${c.brands ? ` (${c.brands} براند${c.brandPlans ? `، ${c.brandPlans} بخطة مستقلة` : ''})` : ''} · ${c.planned} بخطة${c.manual ? ` · ${c.manual} بجدول يدوي` : ''}</p>
    ${filterBarHtml(store, f, { fields: ['c', 'pf', 'e'], search: false, count: c.products + c.works })}
    <div class="sx-bar rm-bar-ctl">
      <label class="sx-search rm-search"><span aria-hidden="true">🔍</span><input type="search" placeholder="ابحث باسم مفهوم أو منتج أو عمل" value="${attr(query)}" aria-label="بحث في الخطة الشاملة"></label>
      <div class="sx-tabs rm-zoom" role="group" aria-label="المقياس">
        <button type="button" class="sx-tab${zoom === 'month' ? ' on' : ''}" data-zoom="month" aria-pressed="${zoom === 'month'}">شهري</button>
        <button type="button" class="sx-tab${zoom === 'quarter' ? ' on' : ''}" data-zoom="quarter" aria-pressed="${zoom === 'quarter'}">ربع سنوي</button>
      </div>
      <span class="rm-ctl-end">
        <button class="btn ghost sm" type="button" data-a="today">◉ اليوم</button>
        <button class="btn ghost sm" type="button" data-a="expand"${filtering ? ' disabled' : ''}>⊞ فتح الكل</button>
        <button class="btn ghost sm" type="button" data-a="collapse"${filtering ? ' disabled' : ''}>⊟ المفاهيم فقط</button>
      </span>
    </div>
    ${!r.tree.length ? '<div class="it-empty">لا توجد أعمال أو مفاهيم في هذا النطاق.</div>'
    : !tl ? '<div class="it-empty">لا خطط زمنية مربوطة بعد. اربط خطط المبادرات والمشاريع من صفحاتها لتظهر هنا.</div>'
    : !tree.length ? `<div class="it-empty">لا شيء يطابق ${health ? `«${esc(FILTERS.find(f => f.key === health).label)}»` : ''}${health && query.trim() ? ' و' : ''}${query.trim() ? `«${esc(query.trim())}»` : ''}. <button class="btn ghost sm" type="button" data-a="reset">إظهار الكل</button></div>`
    : `<div class="rm-wrap" role="region" aria-label="الخطة الشاملة" tabindex="0">
      <div class="rm-grid" style="--tw:${width}px">
        <div class="rm-head">
          <div class="rm-name rm-corner">الهيكل<small>محفظة ← مفهوم ← منتج ← عمل</small></div>
          <div class="rm-track rm-axis">${axis()}
            <span class="rm-today-lbl" style="inset-inline-start:${pos(today)}">اليوم · ${fmt(today)}</span>
          </div>
        </div>
        ${rows.map(row).join('')}
        <i class="rm-today" style="inset-inline-start:calc(var(--nw) + (var(--tw) * ${tl.pos(today).toFixed(5)}))" aria-hidden="true"></i>
      </div>
    </div>
    <div class="rm-legend" aria-label="مفتاح القراءة">
      <span><i class="lg h-on_track"></i>${HEALTH.on_track}</span><span><i class="lg h-at_risk"></i>${HEALTH.at_risk}</span>
      <span><i class="lg h-late"></i>${HEALTH.late}</span><span><i class="lg h-done"></i>${HEALTH.done}</span>
      <span><i class="lg h-manual"></i>موقوف أو بلا حكم</span>${c.readiness ? '<span><i class="lg lg-ready"></i>جاهزية المنتج</span>' : ''}${c.brandPlans ? '<span><i class="lg lg-brand"></i>خطة براند</span>' : ''}
      <span><i class="lg-plan"></i>المخطط حتى اليوم</span><span><i class="lg-ms"></i>مَعلَم</span>
      <span><i class="lg-c"></i>مدى المفهوم</span><span><i class="lg-today"></i>اليوم</span>
    </div>`}`;

  const wrap = root.querySelector('.rm-wrap');
  const scrollToday = (smooth = false) => {
    if (!wrap || !tl) return;
    const nw = parseFloat(getComputedStyle(wrap).getPropertyValue('--nw')) || 300;
    /* من بداية المحور إن اتسع لليوم، وإلا اليوم في منتصف المنطقة الظاهرة */
    const vis = wrap.clientWidth - nw, at = tl.pos(today) * width;
    const x = smooth || at > vis * 0.75 ? Math.max(0, at - vis / 2) : 0;
    wrap.scrollTo({ left: getComputedStyle(wrap).direction === 'rtl' ? -x : x, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' });
  };

  root.querySelector('.rm-sum').addEventListener('click', (e) => {
    if (e.target.closest('[data-br]')) return go({ br: onlyBrands ? undefined : 1 });
    const b = e.target.closest('[data-h]'); if (b) go({ h: b.dataset.h || undefined });
  });
  bindFilterBar(root, f, nf => go({}, nf));
  root.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => go({ zoom: b.dataset.zoom === 'month' ? undefined : b.dataset.zoom })));
  root.querySelector('.rm-hero').addEventListener('click', (e) => { if (e.target.closest('[data-a="print"]')) { noteExport(store.adapter, 'roadmap', 'print'); window.print(); } });
  const inp = root.querySelector('.rm-search input');
  let timer;
  inp.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!inp.isConnected) return;
      query = inp.value; const at = inp.selectionStart;
      rerender();
      const n = root.querySelector('.rm-search input'); n.focus(); n.setSelectionRange(at, at);
    }, 220);
  });
  /* المستمعات على عناصر الصفحة لا على الحاوية المشتركة (لا تبقى بعد مغادرتها) */
  const onAct = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a || e.target.closest('[data-a]').disabled) return;
    if (a === 'today') return scrollToday(true);
    if (a === 'expand') collapsed.clear();
    if (a === 'collapse') { collapsed.clear(); tree.forEach(n => n.level === 'portfolio' ? n.children.forEach(c => collapsed.add(c.key)) : collapsed.add(n.key)); }
    if (a === 'reset') { query = ''; if (health || onlyBrands) return go({ h: undefined, br: undefined }); }
    rerender();
  };
  root.querySelector('.rm-bar-ctl').addEventListener('click', onAct);
  root.querySelector('.it-empty')?.addEventListener('click', onAct);
  root.querySelector('.rm-grid')?.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tog]');
    if (!t || t.disabled) return;
    collapsed.has(t.dataset.tog) ? collapsed.delete(t.dataset.tog) : collapsed.add(t.dataset.tog);
    const keep = wrap.scrollLeft, top = wrap.scrollTop;
    rerender();
    const w = root.querySelector('.rm-wrap'); if (w) { w.scrollLeft = keep; w.scrollTop = top; }
    root.querySelector(`[data-tog="${CSS.escape(t.dataset.tog)}"]`)?.focus();
  });
  /* المحور يملأ العرض المتاح إن كان أقصر منه، ثم ابدأ العرض قرب «اليوم» */
  if (wrap && tl) {
    const nw = parseFloat(getComputedStyle(wrap).getPropertyValue('--nw')) || 300;
    const fill = Math.floor(wrap.clientWidth - nw - 2);
    if (fill > width) { width = fill; root.querySelector('.rm-grid').style.setProperty('--tw', fill + 'px'); }
  }
  scrollToday();
}
