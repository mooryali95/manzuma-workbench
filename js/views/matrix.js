/**
 * views/matrix.js  (v6.11)
 * مصفوفة البراندات: أين يقف كل عنصر، وأين يختنق المجلس كله.
 *   #matrix            منظومة قيمة: المجالس صفوفاً بمؤشرات موحّدة + حكم عبر الكل
 *   #matrix?c=ID       المجلس: العناصر × مسارات العمل (من خطط المخطِّط)
 *   #matrix?b=ID       البراند: كل تطبيقاته عبر المجالس × مساراتها
 *   &cell=ROW|COL      تفاصيل خلية: مهام المسار، المتأخر أولاً
 * قراءة الصف: أين يقف هذا العنصر. قراءة العمود: أين يختنق المجلس.
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { groupByEntity } from '../entity-group-model.js';   /* S3 */
import { isOwnerOf, atTopLevel } from '../components/entity-groups.js';
import { buildMatrix, matrixVerdict, cellTasks, OTHER } from '../matrix-model.js';
import { pathOf, taskKey, countUnder, LEVEL } from '../tasks-model.js';
import { riyadhToday as todayISO } from '../dates.js';   /* v6.58: يوم الرياض لا يوم الجهاز */
import { progressOf, rollupProgress, storeCtx } from '../progress-model.js';   /* v6.58 RC-01 */
import { buildOrbit } from '../orbit-model.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { itemGearHtml, runItemAction } from '../components/item-gear.js';
import { wireGears } from '../components/gear.js';
import { parseFilters, parseScoped, serializeFilters, filterBarHtml, bindFilterBar, restoreSearchFocus } from '../filters.js';
import { shortDate, hijri } from '../dates.js';
import { verdictOf, verdictFn, countedWork, HEALTH_LABEL } from '../health-model.js';   /* v6.56: حكم الصف الموحّد */
import { tallyVerdict } from '../exec-summary-model.js';
import { verdictLine, scopeKpis, orbitKeep, filteredName } from '../components/scope-kpis.js';
import { viewAccess } from '../components/cockpit.js';
import { seesPortfolios } from '../visible-works.js';
import { activeFilter, taggedCouncils } from '../context-model.js';   /* P1a: الحكم الواحد */
import { itemsInScope } from '../dash-model.js';
import { resolveLevel, levelName } from '../level-model.js';   /* R1: رأس المصفوفة باسم المستوى */
import { effectiveParams } from '../scope.js';
import { parseHash } from '../filter-model.js';   /* X1: مسند صفوف المصفوفة وخانات «لوحة المؤشرات» */
let curF = parseFilters({});   /* v6.13: الفلتر الحالي يرافق التنقل داخل المصفوفة */

const plans = { cache: new Map(), busy: null };
const ST_LABEL = { red: 'متعثر', amber: 'تأخر بسيط', late_start: 'تأخر البدء', green: 'يسير', done: 'اكتمل', idle: 'لم يبدأ' };
/* v6.58 (D-10): «تأخر البدء» يُلوَّن كالتأخر البسيط (لا لون جديد) */
const stClass = (st) => st === 'late_start' ? 'amber' : st;

/* v6.58 (L-03): القطاعات المتجاوزة لحد العمل (WIP) من المدار، لحكم المصفوفة */
function overWip(store, councilId = null) {
  try {
    /* v6.58 (PMO-3): في نطاق المجلس تُضاف قطاعات المحافظ بحدّها الخاص (wip_limit) */
    const keep = orbitKeep();   /* P1a: بفترة الصفحة ووسومها كصفوفها */
    const all = buildOrbit(store, { type: 'all' }, Date.now(), keep, { verdictOf: verdictFn(store) }).sectors.filter(sc => sc.open > sc.wip && (!councilId || String(sc.id) === String(councilId)));
    if (!councilId) return all;
    return all.concat(buildOrbit(store, { type: 'council', councilId }, Date.now(), keep, { verdictOf: verdictFn(store) }).sectors.filter(sc => sc.open > sc.wip));
  } catch { return []; }
}

/* تحميل خطط العناصر المربوطة دفعة واحدة (مرة لكل جلسة، مع تحديث يدوي) */
async function ensurePlans(store, ids, force = false) {
  const need = ids.filter(id => force || !plans.cache.has(id));
  if (!need.length) return false;
  if (!store.adapter.getPlans) { need.forEach(id => plans.cache.set(id, null)); return true; }   /* الوضع المحلي: بلا خطط */
  if (plans.busy) { await plans.busy; return ensurePlans(store, ids, force); }
  plans.busy = store.adapter.getPlans([...new Set(need)]).then(got => {
    for (const id of need) plans.cache.set(id, got.get(id) || null);
  }).finally(() => { plans.busy = null; });
  await plans.busy;
  return true;
}

function councilOf(H, key) { return pathOf(H.nodes, key).find(n => n.level === 'council') || null; }

function itemRows(store, filter, today = todayISO()) {
  const H = store.hierarchy;
  const open = store.tasksEnabled ? store.tasks.filter(t => !t.done && t.link_level) : [];
  const ctx = storeCtx(store, today);
  const under = countUnder(H.nodes, open.map(taskKey));   /* v6.74: بدل isUnder لكل صف × كل مهمة */
  const cx = activeFilter();   /* P1a: فترة شريط السياق ووسومه، فأرقام الصفحة وحكمها = الملخص */
  return itemsInScope(store, curF, today, filter).filter(n => !cx || cx(n.raw)).map(n => {   /* المسند نفسه لخانات «لوحة المؤشرات» */
    const p = pathOf(H.nodes, n.key);
    const item = { ...n.raw, _tb: n.table || n.raw?._tb };
    const pr = progressOf(item, ctx);   /* v6.58 (L-02): نسبة الصف نفسها في كل الشاشات */
    const concept = p.find(x => x.kind === 'concept');
    return {
      key: n.key, label: n.name, ref: n,
      sub: `${LEVEL[n.kind].label}${concept ? ' · ' + concept.name : ''}`,
      plan: n.planId ? plans.cache.get(String(n.planId)) || null : null,
      adhoc: under.get(n.key) || 0,
      /* v6.56: الحكم من health-model (ملخص المخطِّط، إشارات الحرج، المراحل) — نفسه في الفلتر والخطة الشاملة */
      health: verdictOf(store, n.raw, today), counted: countedWork(n.raw) && !n.archived,
      item, pct: pr.covered ? pr.pct : undefined, covered: pr.covered
    };
  }).sort((a, b) => (b.plan ? 1 : 0) - (a.plan ? 1 : 0) || String(a.label).localeCompare(String(b.label), 'ar'));
}

/* ─── الرسم ───────────────────────────────────────────────────── */
export function renderMatrix(root, store, router, params = {}) {
  curF = parseScoped(params);
  store.includeArchived = !!curF.arch;   /* v6.64: «يشمل المؤرشف» */
  const H = store.hierarchy;
  const council = params.c ? H.nodes.get('council:' + params.c) : null;
  const brand = params.b ? H.nodes.get('brand:' + params.b) : null;
  /* المسار يحدد المجلس أو البراند؛ لا يُطبَّق عليه نطاق محفوظ من صفحة أخرى */
  if (council) {
    const pfs = new Set(store.scopeFor(council.id).portfolios.map(p => String(p.id)));
    curF = { ...curF, c: [], pf: curF.pf.filter(id => pfs.has(String(id))) };
  }
  if (brand) curF = { ...curF, b: [] };
  const planIds = H.list.filter(n => n.level === 'item' && n.planId &&
    (!council || councilOf(H, n.key)?.id === council.id) && (!brand || n.brandId === brand.id)).map(n => String(n.planId));

  const loaded = planIds.every(id => plans.cache.has(id));
  if (!loaded) {
    root.innerHTML = shell(store, council, brand) + `
      <div class="mx-loading" aria-busy="true"><div class="sk sk-block"></div><p>جارٍ قراءة ${planIds.length} خطة من المخطِّط…</p></div>`;
    ensurePlans(store, planIds).then(() => { if (location.hash.startsWith('#matrix')) router.refresh(); })
      .catch(e => { const el = root.querySelector('.mx-loading p'); if (el) el.textContent = 'تعذّرت قراءة الخطط: ' + e.message; });
    bindShell(root, store, router, planIds);
    return;
  }
  if (council || brand) renderGrid(root, store, router, params, council, brand);
  else renderTop(root, store, router);
  const fields = council ? ['pf', 'b', 'e', 'k', 's'] : brand ? ['c', 'pf', 'e', 'k', 's'] : ['c', 'pf', 'b', 'e', 'k', 's'];
  const anchor = root.querySelector('.mx-verdict');
  if (anchor) {
    anchor.insertAdjacentHTML('beforebegin', filterBarHtml(store, curF, { fields, archived: true }));
    bindFilterBar(root, curF, (nf) => router.navigate('matrix', {
      ...(council ? { c: council.id } : brand ? { b: brand.id } : {}), ...serializeFilters(nf) }));
    restoreSearchFocus(root);
  }
  bindShell(root, store, router, planIds);
}

function shell(store, council, brand) {
  const brands = store.brandsEnabled ? store.brands : [];
  const title = council ? `المصفوفة · ${esc(nm(council.name))}` : brand ? `المصفوفة · ◆ ${esc(nm(brand.name))}` : 'المصفوفة';   /* P1b (nav-11): العنوان يبدأ باسم التبويب */
  let lvName = 'منظومة قيمة';
  try { if (store.orgsEnabled) lvName = levelName(store.full, resolveLevel('matrix', effectiveParams(parseHash(location.hash).params), store.full)); } catch { /* القمة */ }
  return `
    <section class="tk-hero">
      <div>
        <nav class="mx-crumbs" aria-label="المسار">
          <a href="#matrix">${esc(lvName)}</a>${council ? ` <i>›</i> <span>${esc(nm(council.name))}</span>` : ''}${brand ? ` <i>›</i> <span>براند</span>` : ''}
        </nav>
        <h2 class="tk-h">${title}</h2>
        <p class="tk-sub">${council || brand
          ? 'قراءة الصف: أين يقف العنصر. قراءة العمود: أين يختنق المسار عبر الكل.'
          : 'أين يقف كل مجلس، وأين يختنق العمل، من خطط المخطِّط مباشرة.'}</p>
      </div>
      <div class="tk-hero-actions">
        ${brands.length && !council ? `<select class="mx-brand" id="mx-brand" aria-label="عرض حسب البراند">
          <option value="">كل البراندات</option>${brands.map(b => `<option value="${attr(b.id)}" ${brand?.id === b.id ? 'selected' : ''}>◆ ${esc(nm(b.name))}</option>`).join('')}</select>` : ''}
        <button class="btn sm" id="mx-reload" title="إعادة قراءة الخطط من المخطِّط">⟳ تحديث الخطط</button>
      </div>
    </section>`;
}

function bindShell(root, store, router, planIds) {
  root.querySelector('#mx-brand')?.addEventListener('change', (e) =>
    router.navigate('matrix', e.target.value ? { b: e.target.value } : {}));
  root.querySelector('#mx-reload')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'جارٍ القراءة…';
    try { await ensurePlans(store, planIds, true); } finally { router.refresh(); }
  });
}

/* P1a: الحكم من execVerdict على صفوف الصفحة المعدودة (بلا المنجز)، ثم قراءة المسارات من خطط المخطِّط */
const tallyRows = (rows) => rows.filter(r => r.counted).reduce((t, r) => { t.n++; t[r.health] = (t[r.health] || 0) + 1; return t; }, { n: 0, late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0 });
/* given: حكم المستوى كاملاً (scopeKpis) حيث لا فلتر أضيق، فالجملة نفسها في الملخص والمصفوفة. وبلا «المحافظ» لا جملة حكم: الأرقام هنا كما كانت */
function verdictHtml(store, v, tally, name, given = null) {
  const one = seesPortfolios(viewAccess(store)) ? `<p class="mx-one" role="status">${verdictLine(given || tallyVerdict(tally, filteredName(name)))}</p>` : '';
  return `${one}<section class="mx-verdict tone-${v.tone}"><b>${esc(v.text)}</b>${v.sub ? `<span>${esc(v.sub)}</span>` : ''}</section>`;
}

/* أضيق من المستوى: مجلس صريح أو محفظة أو جهة أو نوع أو حالة أو بحث أو أكثر من كيان؛ ومجالس الكيان المشتقة (_cFromO) هي المستوى نفسه */
const narrower = () => (curF.c.length > 0 && !curF._cFromO) || curF.pf.length > 0 || curF.e.length > 0 || curF.k.length > 0 || curF.s.length > 0 || !!curF.q || !!curF.tg?.length || curF.o.length > 1 || (curF.b.length > 0 && !(curF.b.length === 1 && curF.o.length === 1));
/* اسم نطاق الصفحة: المستوى، أو «النطاق المختار» مع فلتر أضيق */
function topName(store, councils) {
  if (narrower()) {
    const only = curF.c.length === 1 && !curF._cFromO && !(curF.pf.length || curF.e.length || curF.k.length || curF.s.length || curF.q || curF.tg?.length || curF.b.length);
    return only && councils[0] ? councils[0].name : 'النطاق المختار';
  }
  let name = '';
  try { if (store.orgsEnabled) { const lv = resolveLevel('matrix', effectiveParams(parseHash(location.hash).params), store.full); name = lv?.orgId || lv?.brandId ? levelName(store.full, lv) : ''; } } catch { name = ''; }
  return name || 'المنظومة';
}
/* ─── المستوى الأعلى: المجالس ─────────────────────────────────── */
function renderTop(root, store, router) {
  const H = store.hierarchy;
  const today = todayISO();
  const inTag = taggedCouncils();   /* P1a: مجلس خارج وسم الشريط لا يُعرض صفاً بأصفار */
  const councils = H.list.filter(n => n.level === 'council' && (!curF.c.length || curF.c.includes(String(n.id))) && (!inTag || inTag.has(String(n.id))));
  const allRows = itemRows(store, () => true, today);
  const all = buildMatrix(allRows, { today });
  const T = tallyRows(allRows);
  const per = councils.map(c => {
    const rows = itemRows(store, n => councilOf(H, n.key)?.id === c.id, today);
    const m = buildMatrix(rows, { today });
    const withPlan = m.rows.filter(r => r.hasPlan);
    const red = withPlan.filter(r => Object.values(r.cells).some(x => x?.status === 'red')).length;
    const worstCol = m.columns.filter(x => x.key !== OTHER && x.present).sort((a, b) => b.red - a.red || b.late - a.late)[0];
    /* v6.58 (L-02/L-13): rollupProgress — الرقم نفسه في المجالس والمحافظ والشجرة، والتغطية بجانبه */
    const roll = rollupProgress(rows.map(r => r.item), storeCtx(store, today));
    const pct = roll.pct;
    const t = tallyRows(rows);
    return { c, items: t.n, done: rows.length - t.n, lateWorks: t.late, covered: t.n - t.noplan, withPlan: withPlan.length, red, late: withPlan.reduce((a, r) => a + r.late, 0),
             adhoc: rows.reduce((a, r) => a + r.adhoc, 0), worstCol: worstCol && (worstCol.red || worstCol.amber) ? worstCol : null, pct };
  });
  const tone = (p) => p.red || p.lateWorks ? 'red' : p.late ? 'amber' : p.covered ? 'green' : 'idle';

  root.innerHTML = shell(store, null, null) + verdictHtml(store, matrixVerdict(all, 'work', { wip: overWip(store), lateWorks: T.late }), T, topName(store, councils), narrower() ? null : scopeKpis(store, parseHash(location.hash).params || {})?.verdict) + `
    <div class="mx-scroll"><table class="mx-table mx-top">
      <thead><tr>
        <th scope="col" class="mx-rowh">المجلس</th>
        <th scope="col">أعمال متأخرة</th><th scope="col">مربوطة بالمخطِّط</th><th scope="col">مساراتها متعثرة</th><th scope="col">مهام خططها المتأخرة</th>
        <th scope="col">الإنجاز</th><th scope="col">مهام مفتوحة</th><th scope="col" class="mx-wide">أشد مسار</th>
      </tr></thead>
      ${(() => {
        const rowOf = (p) => `
        <tr class="mx-click" data-go="${attr(p.c.id)}" tabindex="0" aria-label="فتح مصفوفة ${attr(p.c.name)}">
          <th scope="row" class="mx-rowh"><span class="mx-dot tone-${tone(p)}"></span>${esc(nm(p.c.name))}<small>${count(p.items, 'work')}${p.done ? ` · ${p.done} منجز` : ''}</small></th>
          <td class="tnum ${p.lateWorks ? 'is-red' : ''}" data-mx-late="${p.lateWorks}">${p.lateWorks}</td>
          <td class="tnum">${p.withPlan}</td>
          <td class="tnum ${p.red ? 'is-red' : ''}">${p.red}</td>
          <td class="tnum ${p.late ? 'is-amber' : ''}">${p.late}</td>
          <td>${p.pct == null ? '<span class="mx-na">—</span>' : `<div class="mx-bar"><i style="width:${p.pct}%"></i></div><span class="tnum">${p.pct}%</span>`} <small class="tnum mx-cov">بخطة أو مراحل ${p.covered} من ${p.items}</small></td>
          <td class="tnum">${p.adhoc || '<span class="mx-na">0</span>'}</td>
          <td class="mx-wide">${p.worstCol ? `<span class="mx-chip tone-${p.worstCol.red ? 'red' : 'amber'}">${esc(nm(p.worstCol.name))} · ${p.worstCol.red || p.worstCol.amber}/${p.worstCol.present}</span>` : `<span class="mx-na">${p.withPlan ? 'لا تعثر' : '—'}</span>`}</td>
        </tr>`;
        /* S3 (R2): في «منظومة قيمة» صفوف المجالس تحت الكيان ثم نوع المجلس، و«بلا كيان» آخراً */
        if (!atTopLevel(store)) return `<tbody>${per.map(rowOf).join('')}</tbody>`;
        const owner = isOwnerOf(store);
        return groupByEntity(per, p => p.c.id, store.full, { kindType: 'council' }).map(g => `<tbody data-eg-org="${attr(g.key)}">
          <tr class="mx-grp"><th scope="rowgroup" colspan="8" class="eg-org-h">${esc(nm(g.name))}${!g.org && owner ? ' <a class="eg-move" href="#build?at=setup" data-eg-move>انقل إلى كيان…</a>' : ''}</th></tr>
          ${g.kindGroups.map(k => `<tr class="mx-kind" data-eg-kind="${attr(k.kind?.id ?? '')}"><th scope="rowgroup" colspan="8" class="eg-kind-h">${esc(k.kind?.label || '')}</th></tr>${k.items.map(rowOf).join('')}`).join('')}</tbody>`).join('');
      })()}
    </table></div>
    ${legend()}
    <p class="tk-sub sm">العنصر «متعثر» إن كان فيه مسار أحمر واحد على الأقل. اضغط أي مجلس لرؤية عناصره ومساراته.</p>`;

  root.querySelectorAll('[data-go]').forEach(tr => {
    const go = () => router.navigate('matrix', { c: tr.dataset.go, ...serializeFilters({ ...curF, c: [] }) });
    tr.addEventListener('click', go);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  });
}

/* ─── مصفوفة المجلس أو البراند ─────────────────────────────────── */
function renderGrid(root, store, router, params, council, brand) {
  const H = store.hierarchy;
  const today = todayISO();
  const rows = itemRows(store, n => (council ? councilOf(H, n.key)?.id === council.id : true) && (brand ? n.brandId === brand.id : true), today);
  const m = buildMatrix(rows, { today }), G = tallyRows(rows);
  const withPlan = m.rows.filter(r => r.hasPlan);
  const noPlan = m.rows.filter(r => !r.hasPlan);
  const [selRow, selCol] = (params.cell || '').split('|');
  const base = { ...(council ? { c: council.id } : { b: brand.id }), ...serializeFilters(curF) };

  const cellBtn = (r, col) => {
    const c = r.cells[col.key];
    if (!c) return `<td class="mx-cell"><span class="mx-none" title="لا يوجد هذا المسار في خطته">·</span></td>`;
    const on = selRow === r.key && selCol === col.key;
    const txt = c.status === 'done' ? '✓' : c.late ? c.late : c.status === 'idle' ? '—' : c.status === 'late_start' ? '⏱ لم يبدأ' : `${c.pct}%`;   /* v6.58: علامة مرئية لا لون فقط */
    return `<td class="mx-cell"><button class="mx-c st-${stClass(c.status)}${on ? ' on' : ''}" data-cell="${attr(r.key)}|${attr(col.key)}"
      aria-label="${attr(r.label)} · ${attr(col.name)}: ${ST_LABEL[c.status]}${c.late ? `، ${c.late} متأخرة` : ''}"
      title="${attr(nm(col.name))}: ${ST_LABEL[c.status]} · إنجاز ${c.pct}%${c.late ? ` · ${c.late} متأخرة` : ''}">${txt}</button></td>`;
  };

  let detail = '';
  if (selRow && selCol) {
    const r = m.rows.find(x => x.key === selRow);
    const col = m.columns.find(x => x.key === selCol);
    const cell = r?.cells[selCol];
    if (r && col && cell) {
      const list = cellTasks(cell, today);
      const n = r.ref;
      detail = `
      <section class="mx-detail" id="mx-detail" tabindex="-1">
        <header>
          <div><h3>${esc(r.label)} <i>›</i> ${esc(col.key === OTHER ? cell.names.join('، ') : col.name)}</h3>
            <p class="tk-sub">${ST_LABEL[cell.status]} · إنجاز ${cell.pct}% · ${cell.done}/${cell.total} مكتملة${cell.late ? ` · <b class="is-red">${cell.late} متأخرة</b>` : ''}</p></div>
          <a class="btn-icon sm" href="#matrix?${new URLSearchParams(base)}" aria-label="إغلاق">✕</a>
        </header>
        <ul class="tk-plan-list">${list.map(t => `
          <li class="${t.late ? 'late' : ''}${t.done ? ' done' : ''}">
            <span class="tk-plan-name">${t.critical ? '<b class="tk-crit" title="مسار حرج">◆</b>' : ''}${esc(nm(t.name))}${t.resource ? ` <small>· ${esc(t.resource)}</small>` : ''}</span>
            <span class="tk-plan-due">${t.done ? 'تمت' : t.finish ? `<span title="${attr(hijri(t.finish))}">${esc(shortDate(t.finish))}</span>` : '—'} · ${t.percent}%</span>
          </li>`).join('') || '<li>لا مهام في هذا المسار.</li>'}</ul>
        <div class="mx-detail-actions">
          ${n.table === 'projects' ? `<a class="btn sm primary" href="#project?id=${attr(n.id)}">الخطة كاملة ←</a>` : ''}
          <a class="btn sm" href="#tasks?node=${attr(encodeURIComponent(n.key))}">مهام العنصر${r.adhoc ? ` (${r.adhoc} عارضة)` : ''}</a>
        </div>
      </section>`;
    }
  }

  root.innerHTML = shell(store, council, brand) + verdictHtml(store, matrixVerdict(m, brand ? ['تطبيق', 'تطبيقان', 'تطبيقات', 'تطبيقاً'] : 'work', { wip: brand ? [] : overWip(store, council?.id), lateWorks: G.late }), G, narrower() || curF.b.length ? 'النطاق المختار' : council ? council.name : 'البراند ' + brand.name) + `
    ${withPlan.length ? `
    <div class="mx-scroll"><table class="mx-table">
      <thead><tr>
        <th scope="col" class="mx-rowh">${brand ? 'التطبيق' : 'العنصر'}</th>
        ${m.columns.map(c => `<th scope="col" class="mx-colh${c.jam ? ' jam' : ''}" title="${attr(nm(c.name))}"><span>${esc(nm(c.name))}</span></th>`).join('')}
        <th scope="col" class="mx-colh mx-meta"><span>الإنجاز</span></th>
        <th scope="col" class="mx-colh mx-meta"><span>مهام مفتوحة</span></th>
      </tr></thead>
      <tbody>
        ${withPlan.map(r => `
        <tr${r.ref?.archived ? ' class="is-archived-row"' : ''}>
          <th scope="row" class="mx-rowh"><span class="mx-rowline"><a href="#tasks?node=${attr(encodeURIComponent(r.key))}">${esc(r.label)}</a>${r.ref?.archived ? '<span class="badge-archived">مؤرشف</span>' : ''}${r.paused ? '<span class="badge-paused" title="موقوف: خارج مؤشرات التأخر">موقوف</span>' : r.health && HEALTH_LABEL[r.health] ? `<span class="bd-badge mx-health ${attr(r.health)}" title="حكم العنصر">${esc(HEALTH_LABEL[r.health])}</span>` : ''}${itemGearHtml(store, r.ref.table, r.ref.id, r.label)}</span>
            <small>${esc(brand ? (councilOf(H, r.key)?.name || '') : r.sub)}</small></th>
          ${m.columns.map(c => cellBtn(r, c)).join('')}
          <td class="mx-meta"><div class="mx-bar"><i style="width:${r.pct}%"></i></div><span class="tnum">${r.pct}%</span></td>
          <td class="mx-meta tnum">${r.adhoc ? `<a href="#tasks?node=${attr(encodeURIComponent(r.key))}" class="mx-adhoc${r.adhoc >= 5 ? ' hot' : ''}" title="مهام عارضة مفتوحة">${r.adhoc}</a>` : '<span class="mx-na">0</span>'}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <th scope="row" class="mx-rowh">متعثر</th>
        ${m.columns.map(c => `<td class="mx-foot${c.jam ? ' jam' : ''}">${c.present ? `${c.red}/${c.present}${c.jam ? ' ▲' : ''}` : '—'}</td>`).join('')}
        <td></td><td></td>
      </tr></tfoot>
    </table></div>
    ${legend(true)}` : ''}
    ${detail}
    ${noPlan.length ? `
    <details class="mx-noplan"${withPlan.length ? '' : ' open'}>
      <summary>${count(noPlan.length, 'work')}${withPlan.length ? ' بلا خطة مربوطة' : '، ولا خطة مربوطة بعد'}</summary>
      <ul>${noPlan.map(r => `<li><span>${esc(r.label)} <small>${esc(r.sub)}</small></span>
        <span class="mx-li-acts">${r.ref.table === 'projects' ? `<a class="tk-act" href="#project?id=${attr(r.ref.id)}">اربط خطة ←</a>` : ''}${itemGearHtml(store, r.ref.table, r.ref.id, r.label)}</span></li>`).join('')}</ul>
    </details>` : ''}
    ${!m.rows.length ? '<div class="tk-empty">لا عناصر هنا بعد.</div>' : ''}`;

  wireGears(root, (a, d) => runItemAction(a, store, router, d.tb, d.id));
  root.querySelectorAll('[data-cell]').forEach(b => b.addEventListener('click', () => {
    const v = b.dataset.cell === `${selRow}|${selCol}` ? null : b.dataset.cell;
    router.navigate('matrix', { ...base, ...(v ? { cell: v } : {}) });
  }));
  if (detail) setTimeout(() => {
    const d = root.querySelector('#mx-detail');
    if (d && d.getBoundingClientRect().top > innerHeight * 0.6) d.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }, 0);
}

function legend(grid = false) {
  return `<div class="mx-legend">
    <span><i class="st-red"></i>متعثر</span><span><i class="st-amber"></i>تأخر بسيط</span>
    <span><i class="st-amber">⏱</i>تأخر البدء</span><span><i class="st-green"></i>يسير</span><span><i class="st-done"></i>اكتمل</span><span><i class="st-idle"></i>لم يبدأ</span>
    ${grid ? '<span>الرقم = مهام متأخرة · ▲ مسار متعثر في ٤٠٪ من العناصر أو أكثر · «·» لا يوجد المسار في الخطة</span>' : ''}
  </div>`;
}
