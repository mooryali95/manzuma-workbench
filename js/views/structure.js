import { workBadgesFor } from '../components/work-badges.js';
/**
 * views/structure.js (v6.33)
 * «الهيكل»: كل المفاهيم والمنتجات والمبادرات والمشاريع في جداول واضحة،
 * تبويب لكل مستوى، مع بحث وتصفية بالمفهوم. كل صف يفتح صفحة العنصر الموحّدة.
 *
 * #structure?tab=concept|product|initiative|project&concept=…&q=…
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { ctxHref, isDefaultCtx, activeFilter } from '../context-model.js';
import { HIDDEN_WORKS } from '../exec-summary-model.js';   /* R3: تبويبات الأرقام بالسياق نفسه */
import { groupByEntity, homeAccessors, flattenGroups, entityLabeler } from '../entity-group-model.js';   /* S3 */
import { entityGroupsHtml, isOwnerOf, atTopLevel } from '../components/entity-groups.js';
import { structureRows, structureCounts, KIND } from '../item-model.js';
import { rollupProgress, resolveHome } from '../hierarchy-model.js';
import { buildHierarchy } from '../tasks-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { openQuickCreate } from '../components/quick-create.js';
import { hubTabsHtml } from '../components/hub-tabs.js';
import { openEditItemModal, deleteItem, openEditConceptModal } from './portfolio.js';
import { runConceptAction, conceptGearHtml } from '../components/concept-actions.js';
import { gearHtml, wireGears } from '../components/gear.js';
import { planningScope } from '../council-data.js';
import { cockpitModel, needSubHtml, contextNoteHtml } from '../components/cockpit.js';   /* L5 */
import { parseFilters } from '../filters.js';
import { PULSE, PULSE_KEYS, PULSE_LIST_KEYS, isPulseKey, pulseRows } from '../cockpit-model.js';
import { narrowMatcher } from '../dash-model.js';

const ADD_LABEL = { concept: 'مفهوم جديد', product: 'منتج جديد', initiative: 'مبادرة جديدة', project: 'مشروع جديد' };
const TABS = [
  { key: 'concept',    label: 'المفاهيم',  icon: '💡' },
  { key: 'product',    label: 'المنتجات',  icon: KIND.product.icon },
  { key: 'initiative', label: 'المبادرات', icon: KIND.initiative.icon },
  { key: 'project',    label: 'المشاريع',  icon: KIND.project.icon }
];

/* L5 «قمرة القيادة»: #structure?fh=late|risk|need&f_o=…[&f_b=…] — قائمة الرقم نفسها من cockpit-model
   (pulseRows على نموذج buildCockpit بالمستوى والصلاحيات نفسها)، فعدد الصفوف = الرقم أعلى «نظرة» */
function renderPulseList(root, store, params) {
  const key = String(params.fh);
  const one = (v) => (v && !String(v).includes(',') ? v : null);
  const m = cockpitModel(store, params, { orgId: one(params.f_o), brandId: one(params.f_b) }, { pulseOnly: true });
  /* P1a: رقم بنطاق أضيق من المستوى (مجلس، محفظة، جهة) يفتح قائمته بالنطاق نفسه؛ الطابور بالمستوى دائماً */
  const narrow = narrowMatcher(store, parseFilters(params));
  const rowsOf = (k) => pulseRows(m, k).filter(r => k === 'need' || !narrow || narrow({ id: r.ref }));
  const rows = rowsOf(key);
  const hidden = !m.portfolios;   /* P1a: بلا «المحافظ» القائمة محجوبة لا فارغة */
  const tabs = PULSE_LIST_KEYS.filter(k => hidden ? k === 'need' : PULSE_KEYS.includes(k) || k === key || rowsOf(k).length);
  const scope = Object.fromEntries(['f_o', 'f_c', 'f_pf', 'f_b', 'f_e'].filter(k => params[k]).map(k => [k, params[k]]));
  const tabHref = (k) => ctxHref('#structure?' + new URLSearchParams({ fh: k, f_o: '', ...scope }).toString());
  /* العودة بالسياق الافتراضي رابط الصفحة نفسه؛ وبغيره تحمله */
  const back = (isDefaultCtx(activeFilter()?.ctx) ? String : ctxHref)(m.orgId ? '#org?' + new URLSearchParams({ o: m.orgId, ...(m.brandId ? { f_b: m.brandId } : {}) }).toString() : m.brandId ? '#home?' + new URLSearchParams({ f_o: '', f_b: m.brandId }).toString() : '#home');
  root.innerHTML = `<section class="px-page" data-pulse-list="${attr(key)}" data-n="${rows.length}">
    <header class="px-head"><h2>${esc(PULSE[key].icon)} ${esc(PULSE[key].title)} <span class="px-n tnum" data-pulse-count>${rows.length}</span></h2>
      <span class="it-muted">${esc(nm(m.name))}</span>
      <a class="btn sm ghost" href="${attr(back)}">العودة إلى الملخص</a></header>
    <nav class="px-tabs" aria-label="أرقام الملخص">${tabs.map(k => `<a class="btn sm${k === key ? ' primary' : ''}" href="${attr(tabHref(k))}"${k === key ? ' aria-current="page"' : ''}>${esc(PULSE[k].label)} <b class="tnum">${rowsOf(k).length}</b></a>`).join('')}</nav>${key === 'need' ? contextNoteHtml(m) : ''}
    ${rows.length ? `<ol class="px-rows" role="list">${rows.map(r => `<li class="px-row" data-pulse-row="${attr(r.key)}" data-pulse-type="${attr(r.type)}">
      <a href="${attr(r.href)}">${esc(r.type === 'task' ? r.title : nm(r.title))}</a><span class="px-sub">${needSubHtml(r)}</span>
      <span class="px-badge${r.follow ? ' follow' : ''}">${r.follow ? 'للمتابعة' : esc(r.action || 'افتح')}</span></li>`).join('')}</ol>`
      : hidden && key !== 'need' ? `<p class="px-rows px-empty" data-pulse-hidden>${esc(HIDDEN_WORKS)}.</p>` : '<p class="px-rows px-empty" data-pulse-empty>🟢 لا شيء هنا الآن.</p>'}
  </section>`;
}

export function renderStructure(root, store, router, params = {}) {
  { const fh = parseFilters(params).fh; if (isPulseKey(fh)) return renderPulseList(root, store, { ...params, fh }); }
  const { f, state: st } = planningScope(store, { ...params, q: '' }, { includeOtherPortfolios: true });
  const tab = TABS.some(t => t.key === params.tab) ? params.tab : (params.concept ? 'product' : 'product');
  const conceptId = params.concept || '';
  const portfolioId = f.pf.join(',');
  const selectedPfs = new Set(f.pf);
  const q = params.q || '';
  const counts = structureCounts(st);
  const workCounts = new Map();
  for (const kind of ['product', 'initiative', 'project']) {
    let selected = 0;
    for (const row of st[KIND[kind].table] || []) {
      if (row.is_active === false || row.deleted_at) continue;
      const id = resolveHome(row, store.full).portfolioId;
      workCounts.set(id, (workCounts.get(id) || 0) + 1);
      if (selectedPfs.has(id)) selected++;
    }
    if (portfolioId) counts[kind] = selected;
  }
  if (portfolioId) counts.concept = (st.concepts || []).filter(c => c.is_active !== false && selectedPfs.has(String(c.portfolio_id))).length;
  const canWrite = store.canWrite && !store.isProposer;
  const pctOf = (r) => { const p = store.planOf(r); return p ? Number(p.overall_pct) || 0 : null; };
  const concept = conceptId ? (st.concepts || []).find(c => String(c.id) === String(conceptId)) : null;
  const scopeParams = Object.fromEntries(Object.entries(params).filter(([k]) => /^f_/.test(k)));
  if (portfolioId) scopeParams.f_pf = portfolioId;
  const go = (patch) => router.navigate('structure', { ...(tab ? { tab } : {}), ...scopeParams, ...(conceptId ? { concept: conceptId } : {}), ...(q ? { q } : {}), ...patch });
  const pfs0 = (st.portfolios || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  /* S3 (R2/R3): في «منظومة قيمة» المحافظ بترتيب الكيان ثم النوع، و«نمو · منظومة» عند الالتباس */
  const pfTop = atTopLevel(store);
  const pfs = pfTop ? flattenGroups(groupByEntity(pfs0, p => p.council_id, store.full)) : pfs0;
  const pfLabel = pfTop ? entityLabeler(pfs, p => p.name_ar, p => p.council_id, store.full) : (p) => nm(p.name_ar);

  root.innerHTML = `${hubTabsHtml(store)}
    <section class="sx-hero">
      <div>
        <h2 class="sx-h">الهيكل</h2>
        <p class="sx-sub">مفهوم ← منتج ← مبادرة (عميل محتمل) أو مشروع (عميل متعاقد). اضغط اسم العمل لفتح صفحته، أو شارة المحفظة والمجلس لتصفية الأعمال. تحرير الكيانات والمجالس والمحافظ والوسوم وضبط الهيكلة في «إعداد الهيكل».</p>
      </div>
      <div class="sx-actions">
        <a class="btn" href="#build" data-structure-home>🧭 إعداد الهيكل</a>
        <a class="btn" href="#map">🗺 الخريطة</a>
      </div>
    </section>
    ${!pfTop && pfs.length ? `<div class="sx-portfolios" role="group" aria-label="محافظ الكيان">
      <button type="button" class="btn sm" data-sx-pf="" aria-pressed="${!portfolioId}">كل المحافظ</button>
      ${pfs.map(p => `<button type="button" class="btn sm" data-sx-pf="${attr(p.id)}" aria-pressed="${selectedPfs.has(String(p.id))}">${esc(pfLabel(p))} <b class="tnum">${workCounts.get(String(p.id)) || 0}</b></button>`).join('')}
    </div>` : ''}
    <nav class="sx-tabs" role="tablist" aria-label="مستويات الهيكل">
      ${TABS.map(t => `<button role="tab" type="button" class="sx-tab${t.key === tab ? ' on' : ''}" aria-selected="${t.key === tab}" data-tab="${t.key}">
        <span aria-hidden="true">${t.icon}</span> ${t.label} <small class="tnum">${counts[t.key]}</small></button>`).join('')}
    </nav>
    <div class="sx-bar">
      <label class="sx-search"><span aria-hidden="true">🔍</span><input type="search" placeholder="ابحث بالاسم أو العميل أو المسؤول" value="${attr(q)}" aria-label="بحث"></label>
      ${pfTop && pfs.length ? `<select class="sx-concept sx-pf" aria-label="المحفظة">
        <option value="">كل المحافظ</option>
        ${selectedPfs.size > 1 ? `<option value="${attr(portfolioId)}" selected>المحافظ المحددة · ${selectedPfs.size}</option>` : ''}
        ${pfs.map(p => `<option value="${attr(p.id)}"${String(p.id) === String(portfolioId) ? ' selected' : ''}>${esc(pfLabel(p))}</option>`).join('')}
      </select>` : ''}
      ${tab !== 'concept' ? `<select class="sx-concept" aria-label="المفهوم">
        <option value="">كل المفاهيم</option>
        ${(st.concepts || []).filter(c => c.is_active !== false && (!portfolioId || selectedPfs.has(String(c.portfolio_id)))).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'))
          .map(c => `<option value="${attr(c.id)}"${String(c.id) === String(conceptId) ? ' selected' : ''}>${esc(nm(c.name))}</option>`).join('')}
      </select>` : ''}
      ${concept ? `<span class="sx-filter">المفهوم: <b>${esc(nm(concept.name))}</b> <button type="button" data-a="clear" aria-label="إزالة التصفية">✕</button></span>` : ''}
    </div>
    <div class="sx-body"></div>`;

  const body = root.querySelector('.sx-body');
  body.innerHTML = (canWrite ? `<div class="it-toolbar"><button class="btn primary sm" type="button" data-a="add">＋ ${ADD_LABEL[tab]}</button></div>` : '')
    + (tab === 'concept' ? conceptsHtml(store, st, q, selectedPfs, canWrite) : groupedRows(store, st, structureRows(st, { homeData: store.full, kind: tab, conceptId, portfolioId, q, pctOf }), tab, canWrite));

  root.querySelector('.sx-tabs').addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]'); if (t) go({ tab: t.dataset.tab });
  });
  const inp = root.querySelector('.sx-search input');
  let timer;
  inp.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (inp.isConnected) go({ q: inp.value.trim() || undefined }); }, 250);
  });
  if (q) { inp.focus(); inp.setSelectionRange(q.length, q.length); }
  root.querySelector('.sx-concept:not(.sx-pf)')?.addEventListener('change', (e) => go({ concept: e.target.value || undefined }));
  root.querySelectorAll('[data-sx-pf]').forEach(btn => btn.addEventListener('click', () =>
    go({ f_pf: btn.dataset.sxPf || undefined, concept: undefined })));
  root.querySelector('.sx-pf')?.addEventListener('change', (e) => go({ f_pf: e.target.value || undefined, concept: undefined }));
  /* على عناصر الصفحة لا على الحاوية المشتركة (مستمعها يبقى بعد مغادرة الصفحة) */
  const onAct = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'clear') go({ concept: undefined });
    else if (a === 'add') openQuickCreate(store, router, { level: tab, ...(tab === 'product' && conceptId ? { parentId: conceptId } : conceptId ? { conceptId } : {}) });
  };
  for (const el of root.querySelectorAll('.sx-hero, .sx-bar, .sx-body')) el.addEventListener('click', onAct);
  wireGears(body, (act, { id, k }) => {
    if (k === 'concept') {
      const c = (st.concepts || []).find(x => String(x.id) === id);
      if (!c) return;
      if (act === 'edit') openEditConceptModal(store, router, c);
      else runConceptAction(act, store, router, c, () => router.refresh());
      return;
    }
    const row = (st[KIND[k]?.table] || []).find(x => String(x.id) === id);
    if (!row) return;
    const item = { ...row, _kind: k };
    if (act === 'open') router.navigate('item', { id });
    else if (act === 'edit') openEditItemModal(store, router, item);
    else if (act === 'delete') deleteItem(store, router, item);
  });
}

/* v6.48: ⚙ في آخر الصف أو البطاقة يجمع أفعال العنصر (داخل رابط: النقر يُعترض في wireGears) */
const actsHtml = (k, id, name, store) => `<span class="sx-acts" role="cell">${k === 'concept'
  ? conceptGearHtml({ id, name }, store, { open: false })
  : gearHtml([
      { a: 'open', icon: '↗', label: 'فتح الصفحة' },
      { a: 'edit', icon: '✎', label: 'تعديل…' },
      { sep: true },
      { a: 'delete', icon: '🗑', label: 'حذف…', danger: true }
    ], name, { id, k })}</span>`;

/* S3 (R2): في «منظومة قيمة» الصفوف تحت الكيان ثم نوع المحفظة، و«بلا كيان» آخراً */
function groupedRows(store, st, rows, kind, canWrite) {
  if (!rows.length || !atTopLevel(store)) return rowsHtml(rows, kind, false, canWrite, store);
  const raws = new Map((st[KIND[kind]?.table] || []).map(r => [String(r.id), r]));
  const A = homeAccessors(store.full);
  const raw = (r) => raws.get(String(r.id)) || { id: r.id };
  const g = groupByEntity(rows, r => A.councilOf(raw(r)), store.full, { getPortfolio: r => A.portfolioOf(raw(r)) });
  return entityGroupsHtml(g, (items) => rowsHtml(items, kind, false, canWrite, store), { isOwner: isOwnerOf(store), orgTag: 'h3', kindTag: 'h4' });
}

function rowsHtml(rows, kind, canAdd, canWrite = false, store = null) {
  const K = KIND[kind];
  if (!rows.length) return `<div class="it-empty">لا ${K.none || K.plural} هنا بعد.</div>`;   /* S1: «لا منتجات هنا بعد.» */
  const isProduct = kind === 'product';
  return `${canAdd ? '<div class="it-toolbar"><button class="btn primary sm" type="button" data-a="add">＋ إضافة في هذا المفهوم</button></div>' : ''}
  <div class="sx-table${canWrite ? ' with-acts' : ''}" role="table" aria-label="${K.plural}">
    <div class="sx-row sx-head" role="row">
      <span role="columnheader">${K.ar}</span>
      <span role="columnheader">${isProduct ? 'المفهوم' : 'المنتج · المفهوم'}</span>
      <span role="columnheader">${isProduct ? 'الأعمال' : 'العميل'}</span>
      <span role="columnheader">المسؤول</span>
      <span role="columnheader">الإنجاز</span>
      ${canWrite ? '<span role="columnheader"><span class="sr-only">إدارة</span></span>' : ''}
    </div>
    ${rows.map(r => `
    <div class="sx-row" role="row">
      <span role="cell" class="sx-name"><a href="${attr(r.href)}">${esc(nm(r.name))}</a>${workBadgesFor(store.full, r.id)}${r.hasPlan ? ' <span class="sx-plan" title="مربوط بخطة">📋</span>' : ''}</span>
      <span role="cell" class="sx-path">${isProduct ? esc(nm(r.concept)) : `${r.product ? esc(nm(r.product)) : '<span class="it-muted">بلا منتج</span>'} <small>· ${esc(nm(r.concept))}</small>`}</span>
      <span role="cell">${isProduct ? `<span class="tnum">${r.children}</span>` : r.client ? `${esc(r.client)} <small>${esc(r.clientStatus)}</small>` : '<span class="it-muted">—</span>'}</span>
      <span role="cell">${r.owner ? esc(r.owner) : '<span class="it-muted">—</span>'}</span>
      <span role="cell" class="sx-pct tnum">${r.pct === null ? '<span class="it-muted">—</span>' : `<span class="bt-pbar"><i style="width:${r.pct}%"></i></span> ${r.pct}%`}</span>
      ${canWrite ? actsHtml(kind, r.id, r.name, store) : ''}
    </div>`).join('')}
  </div>`;
}

function conceptsHtml(store, st, q, selectedPfs, canWrite = false) {
  const H = buildHierarchy(st, st.councils || []);
  const roll = rollupProgress(H.list.filter(n => n.level !== 'brand'),
    (n) => n.level === 'item' && n.planId ? store.planOf(n.raw)?.overall_pct ?? null : null);
  const norm = (s) => String(s ?? '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
  const live = (a) => (a || []).filter(r => r.is_active !== false);
  const list = live(st.concepts).filter(c => (!q || norm(c.name).includes(norm(q))) && (!selectedPfs.size || selectedPfs.has(String(c.portfolio_id))))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
  if (!list.length) return '<div class="it-empty">لا مفاهيم هنا.</div>';
  const cards = (arr) => `<div class="sx-cards">${arr.map(c => {
    const belongs = row => {
      const h = resolveHome(row, store.full);
      return h.conceptId === String(c.id) && h.portfolioId === (c.portfolio_id == null ? null : String(c.portfolio_id));
    };
    const prods = live(st.products).filter(belongs);
    const works = [...live(st.initiatives), ...live(st.projects)].filter(belongs);
    const r = roll.get('concept:' + c.id);
    return `<a class="sx-card" href="#concept?id=${attr(c.id)}">
      <span class="sx-card-h">💡 ${esc(nm(c.name))}${canWrite ? actsHtml('concept', String(c.id), c.name, store) : ''}</span>
      <span class="sx-card-m"><span><b class="tnum">${prods.length}</b> منتج</span><span><b class="tnum">${works.filter(w => w.entity_type === 'مشروع').length}</b> مشروع</span><span><b class="tnum">${works.filter(w => w.entity_type === 'مبادرة').length}</b> مبادرة</span></span>
      <span class="sx-card-p">${r ? `<span class="bt-pbar"><i style="width:${r.pct}%"></i></span> <span class="tnum">${r.pct}%</span>` : '<span class="it-muted">لا خطط بعد</span>'}</span>
    </a>`;
  }).join('')}</div>`;
  /* S3 (R2): المفاهيم تحت الكيان ثم نوع المحفظة في «منظومة قيمة» */
  if (!atTopLevel(store)) return cards(list);
  const A = homeAccessors(store.full);
  return entityGroupsHtml(groupByEntity(list, c => A.councilOf(c), store.full, { getPortfolio: c => A.portfolioOf(c) }), cards, { isOwner: isOwnerOf(store), orgTag: 'h3', kindTag: 'h4' });
}
