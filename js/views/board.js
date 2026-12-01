/**
 * views/board.js  (v6.56)
 * «كل المحافظ»: نظرة واحدة على كل المحافظ الظاهرة.
 *   رأس بمؤشرات (المبادرات والمشاريع النشطة · المتأخر · المعرّض للخطر · التغطية بخطط)
 *   ثم مصفوفة: الصفوف محافظ تحت مجالسها، والأعمدة الخطوط (lineId) أو البراندات (brandOf)
 *   كل خلية: العدد + حلقة صحة من healthOfItem. النقر على خلية يعرض بطاقاتها أسفل المصفوفة.
 *   #board?g=line|brand&cell=PF|COL  + فلاتر الشريط الموحّد (f_c, f_pf, f_b, f_e, f_k, f_s, q)
 * يعمل في الوضعين: المسطّح وغيره (المحفظة تُقرأ من السلسلة الظاهرة pathOf في الحالتين).
 */

import { pathOf, brandOf, todayISO, LEVEL } from '../tasks-model.js';
import { healthOfItem, HEALTH_LABEL } from '../health-model.js';
import { parseScoped, serializeFilters, activeCount, matchItem, filterBarHtml, bindFilterBar } from '../filters.js';
import { prependHubTabs } from '../components/hub-tabs.js';
import { dualDate } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const NONE = '_';                 /* عمود «بلا خط» أو «بلا براند» */
const KINDS = new Set(['initiative', 'project']);
const ORDER = ['late', 'at_risk', 'on_track', 'noplan'];

/* ─── النموذج (بلا DOM) ───────────────────────────────────────── */
/* group: 'line' | 'brand'. يعيد { kpi, councils:[{id,name,rows:[{pf,cells:Map}]}], cols, items } */
export function boardModel(store, f, group = 'line', today = todayISO()) {
  const H = store.hierarchy;
  const fOn = activeCount(f) > 0;
  const brandName = new Map((store.brands || []).map(b => [String(b.id), b]));
  const items = [];
  for (const n of H.list) {
    if (n.level !== 'item' || n.hidden || !KINDS.has(n.kind)) continue;
    if (fOn && !matchItem(store, H, n, f, today)) continue;
    const p = pathOf(H.nodes, n.key);
    const pf = p.find(x => x.level === 'portfolio');
    if (!pf) continue;            /* بلا محفظة: خارج هذه الصفحة */
    const council = p.find(x => x.level === 'council') || null;
    const bid = brandOf(n);
    const col = group === 'brand' ? (bid != null ? String(bid) : NONE) : (n.lineId != null ? String(n.lineId) : NONE);
    items.push({ node: n, pf, council, col, brandId: bid, health: healthOfItem(store, n.raw, today), hasPlan: !!n.planId });
  }
  /* الأعمدة: بحسب العدد تنازلياً، و«بلا…» آخراً */
  const colMap = new Map();
  for (const it of items) {
    if (!colMap.has(it.col)) {
      const b = brandName.get(it.col);
      const name = it.col === NONE ? (group === 'brand' ? 'بلا براند' : 'بلا خط')
        : group === 'brand' ? (b?.name || H.nodes.get('brand:' + it.col)?.name || '—') : (it.node.lineName || '—');
      colMap.set(it.col, { key: it.col, name, color: group === 'brand' ? (b?.color || null) : null, n: 0, isDefault: group === 'line' && it.node.lineDefault });
    }
    colMap.get(it.col).n++;
  }
  const cols = [...colMap.values()].sort((a, b) => (a.key === NONE) - (b.key === NONE) || b.n - a.n || a.name.localeCompare(b.name, 'ar'));
  /* الصفوف: كل محفظة في النطاق (ولو فارغة)، تحت مجلسها */
  const pfNodes = H.list.filter(n => n.level === 'portfolio' && !n.hidden).filter(n => {
    const cid = pathOf(H.nodes, n.key).find(x => x.level === 'council')?.id;
    return (!f.c.length || f.c.includes(String(cid))) && (!f.pf.length || f.pf.includes(String(n.id)));
  });
  const byCouncil = new Map();
  for (const pf of pfNodes) {
    const c = pathOf(H.nodes, pf.key).find(x => x.level === 'council') || { id: '', name: 'بلا مجلس' };
    if (!byCouncil.has(c.id)) byCouncil.set(c.id, { id: c.id, name: c.name, color: c.color || null, rows: [] });
    const cells = new Map();
    for (const it of items.filter(x => x.pf.key === pf.key)) {
      const cell = cells.get(it.col) || { n: 0, late: 0, at_risk: 0, on_track: 0, noplan: 0 };
      cell.n++; cell[it.health]++;
      cells.set(it.col, cell);
    }
    byCouncil.get(c.id).rows.push({ pf, cells, total: [...cells.values()].reduce((a, x) => a + x.n, 0) });
  }
  const count = (h) => items.filter(x => x.health === h).length;
  const kpi = {
    active: items.length,
    initiatives: items.filter(x => x.node.kind === 'initiative').length,
    projects: items.filter(x => x.node.kind === 'project').length,
    late: count('late'), at_risk: count('at_risk'),
    coverage: items.length ? Math.round(100 * items.filter(x => x.hasPlan).length / items.length) : 0
  };
  return { kpi, councils: [...byCouncil.values()], cols, items };
}

/* أسوأ حالة في الخلية تحدد لونها */
export const cellTone = (c) => !c?.n ? '' : ORDER.find(h => c[h] > 0) || 'noplan';

/* ─── الرسم ───────────────────────────────────────────────────── */
export function renderBoard(root, store, router, params = {}) {
  const f = parseScoped(params);
  const group = params.g === 'brand' ? 'brand' : 'line';
  const today = todayISO();
  const M = boardModel(store, f, group, today);
  const [selPf, selCol] = String(params.cell || '').split('|');
  const go = (extra) => router.navigate('board', { ...serializeFilters(f), g: group === 'brand' ? 'brand' : '', ...extra });

  const k = M.kpi;
  const kpiHtml = `<div class="bd-kpis">
    <div class="bd-kpi"><b class="tnum">${k.active}</b><span>نشطة</span><small>${k.initiatives} مبادرة · ${k.projects} مشروع</small></div>
    <div class="bd-kpi late"><b class="tnum">${k.late}</b><span>${HEALTH_LABEL.late}</span></div>
    <div class="bd-kpi at_risk"><b class="tnum">${k.at_risk}</b><span>${HEALTH_LABEL.at_risk}</span></div>
    <div class="bd-kpi"><b class="tnum">${k.coverage}٪</b><span>التغطية</span><small>بخطة في المخطِّط</small></div>
  </div>`;

  const toggle = `<div class="bd-group" role="group" aria-label="تجميع حسب">
    <span>تجميع حسب:</span>
    <button type="button" class="bd-g${group === 'line' ? ' on' : ''}" data-g="line" aria-pressed="${group === 'line'}">الخط</button>
    <button type="button" class="bd-g${group === 'brand' ? ' on' : ''}" data-g="brand" aria-pressed="${group === 'brand'}">البراند</button>
  </div>`;

  let body;
  if (!M.councils.length) {
    body = `<div class="bd-empty"><p>لا محافظ ظاهرة في هذا النطاق.</p><small>غيّر المجلس أو المحفظة من شريط الفلترة.</small></div>`;
  } else {
    const ring = (c) => {
      const deg = (h) => Math.round(360 * c[h] / c.n);
      let acc = 0;
      const stops = ORDER.map(h => { const a = acc; acc += deg(h); return `var(--bd-${h}) ${a}deg ${acc}deg`; }).join(',');
      return `<span class="bd-ring" style="background:conic-gradient(${stops})" aria-hidden="true"></span>`;
    };
    const head = `<tr><th scope="col" class="bd-corner">المحفظة</th>${M.cols.map(c =>
      `<th scope="col"${c.key === NONE ? ' class="bd-none"' : ''}>${c.color ? `<i class="bd-dot" style="background:${attr(c.color)}"></i>` : ''}${esc(c.name)}${c.isDefault ? ' <small>(افتراضي)</small>' : ''}</th>`).join('')}<th scope="col">المجموع</th></tr>`;
    const rows = M.councils.map(cg => `
      <tr class="bd-council"><th colspan="${M.cols.length + 2}" scope="rowgroup">${esc(cg.name)}</th></tr>
      ${cg.rows.map(r => `<tr>
        <th scope="row"><a href="#portfolio?pf=${attr(encodeURIComponent(r.pf.id))}">${esc(r.pf.name)}</a></th>
        ${M.cols.map(c => {
          const cell = r.cells.get(c.key);
          if (!cell) return '<td class="bd-cell empty">·</td>';
          const on = String(r.pf.id) === selPf && c.key === selCol;
          const lab = `${r.pf.name} · ${c.name}: ${cell.n}، ${ORDER.filter(h => cell[h]).map(h => `${HEALTH_LABEL[h]} ${cell[h]}`).join('، ')}`;
          return `<td class="bd-cell ${cellTone(cell)}${on ? ' on' : ''}"><button type="button" data-cell="${attr(r.pf.id + '|' + c.key)}" aria-pressed="${on}" title="${attr(lab)}" aria-label="${attr(lab)}">${ring(cell)}<b class="tnum">${cell.n}</b></button></td>`;
        }).join('')}
        <td class="bd-total tnum">${r.total || '—'}</td>
      </tr>`).join('')}`).join('');
    const matrix = !M.items.length
      ? `<div class="bd-empty"><p>لا مبادرات ولا مشاريع ${activeCount(f) ? 'تطابق الفلاتر' : 'في هذه المحافظ بعد'}.</p></div>`
      : `<div class="bd-scroll" tabindex="0" role="region" aria-label="مصفوفة المحافظ"><table class="bd-matrix">${head}${rows}</table></div>
         <div class="bd-legend">${ORDER.map(h => `<span><i class="bd-dot ${h}"></i>${HEALTH_LABEL[h]}</span>`).join('')}</div>`;
    body = matrix + cardsHtml(store, M, selPf, selCol, group);
  }

  root.innerHTML = `<section class="bd-page">
    <header class="bd-head">
      <div><h1>كل المحافظ</h1><p class="bd-date">${esc(dualDate(today))}</p></div>
      ${toggle}
    </header>
    ${kpiHtml}
    ${filterBarHtml(store, f, { fields: ['c', 'pf', 'b', 'e', 'k', 's'], count: M.items.length, total: null })}
    ${body}
  </section>`;
  prependHubTabs(root, store);

  bindFilterBar(root, f, (nf) => router.navigate('board', { ...serializeFilters(nf), g: group === 'brand' ? 'brand' : '' }));
  root.querySelectorAll('.bd-g').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.g !== group) router.navigate('board', { ...serializeFilters(f), g: b.dataset.g === 'brand' ? 'brand' : '' });
  }));
  root.querySelectorAll('.bd-cell button').forEach(b => b.addEventListener('click', () => {
    const same = b.dataset.cell === params.cell;
    go({ cell: same ? '' : b.dataset.cell });
    if (!same) requestAnimationFrame(() => root.querySelector('.bd-cards')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }));
  root.querySelector('.bd-clear')?.addEventListener('click', () => go({ cell: '' }));
}

/* بطاقات الخلية المختارة: المبادرة ومشاريعها شريطاً مضغوطاً، ووسوم الخط والبراند */
function cardsHtml(store, M, selPf, selCol, group) {
  if (!selPf) return `<p class="bd-hint">اختر خلية لعرض مبادراتها ومشاريعها.</p>`;
  const list = M.items.filter(x => String(x.pf.id) === selPf && x.col === selCol);
  const col = M.cols.find(c => c.key === selCol);
  const pfName = list[0]?.pf.name || store.hierarchy.nodes.get('portfolio:' + selPf)?.name || '';
  const head = `<div class="bd-cards-head"><h2>${esc(pfName)} · ${esc(col?.name || '')} <small class="tnum">(${list.length})</small></h2>
    <button type="button" class="btn btn-ghost btn-sm bd-clear">إغلاق</button></div>`;
  if (!list.length) return `<section class="bd-cards">${head}<div class="bd-empty"><p>لا عناصر في هذه الخلية.</p></div></section>`;
  const brands = new Map((store.brands || []).map(b => [String(b.id), b]));
  const inCell = new Set(list.map(x => x.node.key));
  const chips = (it) => {
    const n = it.node, b = it.brandId != null ? brands.get(String(it.brandId)) : null;
    return `${n.lineName ? `<span class="bd-chip line">الخط: ${esc(n.lineName)}</span>` : ''}${b ? `<span class="bd-chip brand" style="--chip:${attr(b.color || 'var(--ink-3)')}"><i class="bd-dot" style="background:var(--chip)"></i>${esc(b.name)}</span>` : ''}`;
  };
  const badge = (h) => `<span class="bd-badge ${h}">${HEALTH_LABEL[h]}</span>`;
  /* المشاريع التي أبوها مبادرة في الخلية نفسها تُعرض داخلها */
  const children = new Map();
  for (const it of list) {
    if (it.node.kind === 'project' && inCell.has(it.node.parentKey)) {
      if (!children.has(it.node.parentKey)) children.set(it.node.parentKey, []);
      children.get(it.node.parentKey).push(it);
    }
  }
  const tops = list.filter(it => !(it.node.kind === 'project' && inCell.has(it.node.parentKey)))
    .sort((a, b) => ORDER.indexOf(a.health) - ORDER.indexOf(b.health) || String(a.node.name).localeCompare(String(b.node.name), 'ar'));
  const cards = tops.map(it => {
    const kids = children.get(it.node.key) || [];
    return `<article class="bd-card ${it.health}">
      <div class="bd-card-top"><span class="bd-kind">${esc(LEVEL[it.node.kind]?.label || '')}</span>${badge(it.health)}</div>
      <a class="bd-card-title" href="#item?id=${attr(encodeURIComponent(it.node.id))}">${esc(it.node.name)}</a>
      <div class="bd-chips">${chips(it)}</div>
      ${kids.length ? `<div class="bd-strip" aria-label="المشاريع">${kids.map(k =>
        `<a class="bd-proj ${k.health}" href="#item?id=${attr(encodeURIComponent(k.node.id))}" title="${attr(HEALTH_LABEL[k.health])}"><i class="bd-dot ${k.health}"></i>${esc(k.node.name)}</a>`).join('')}</div>` : ''}
    </article>`;
  }).join('');
  return `<section class="bd-cards" aria-live="polite">${head}<div class="bd-grid">${cards}</div></section>`;
}
