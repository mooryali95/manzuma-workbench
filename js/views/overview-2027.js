import { UNASSIGNED } from '../council-board-model.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { workBadgesHtml } from '../components/work-badges.js';
import { filterBarHtml, bindFilterBar } from '../filters.js';
import { councilData, overviewOf, planParams, planningScope } from '../council-data.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { dualDate, riyadhToday } from '../dates.js';
import { phaseKind, PHASE_KINDS } from '../phase-kind.js';
import { statusLabelAr } from '../models.js';

const empty = '<span class="ov-empty">غير محدد</span>';
const types = { product: 'منتج', initiative: 'مبادرة', project: 'مشروع' };
const labels = ['العمل', 'مرحلة اليوم', 'نهاية 2027', 'مستهدف الأثر', 'القرار'];
const link = (r, tab) => '#item?id=' + encodeURIComponent(r.id) + '&tab=' + tab;

function stages(r, now) {
  return (now ? r.now : r.end).map(p => {
    const name = now ? p.name_ar || PHASE_KINDS[phaseKind(p)]?.label : p.name || PHASE_KINDS[p.kind]?.label;
    const detail = now ? (p.status === 'not_started' || !p.status ? 'مجدولة' : statusLabelAr(p.status))
      : p.end < '2027-12-31' ? 'آخر مرحلة حتى ' + dualDate(p.end) : 'في نهاية السنة';
    return `<span class="ov-stage">${esc(name || 'بلا اسم')}<small>${esc(detail)}${(now ? p.plan_state : p.state) === 'proposed' ? ' · مقترحة' : ''}</small></span>`;
  }).join('') || empty;
}

function work(r, full) {
  const k = r.kpi;
  const cells = [
    `<a href="${attr(r.href)}">${esc(nm(r.name))}</a><small>${types[r.kind]}${r.state === 'proposed' ? ' · مقترح' : ''}${r.classified ? '' : ' · بلا مسار'}</small>${workBadgesHtml(full, r.raw)}`,
    stages(r, true), stages(r, false),
    `<a href="${link(r, 'finance')}">${esc(nm(k?.name || 'مؤشر الأثر'))}</a>
      <small>المستهدف ${esc(k?.target ?? 'غير محدد')} · الفعلي ${esc(k?.actual ?? '—')} ${esc(k?.unit)}</small>`,
    `<a href="${link(r, 'decisions')}">${r.pending ? '<strong>بانتظار قرار</strong>' : r.outcome ? 'آخر قرار سارٍ' : 'سجل القرارات'}</a>
      <small>${esc(r.pending || r.outcome || 'لا قرار مسجّل')}</small>`
  ];
  return `<tr data-work="${attr(r.id)}">${cells.map((c, i) => i === 0 ? `<th scope="row">${c}</th>` : `<td data-label="${labels[i]}">${c}</td>`).join('')}</tr>`;
}

function matrix(g, full) {
  const pf = g.portfolio;
  return `<section class="ov-group">
    <header><h3>${pf ? `<a href="#portfolio?pf=${encodeURIComponent(pf.id)}">${esc(nm(pf.name_ar || pf.name))}</a>` : 'بلا محفظة محددة'}</h3>
      <span>${esc(nm(g.council))} · عدد الأعمال ${g.rows.length}</span></header>
    <table aria-label="${attr(nm(pf?.name_ar || 'أعمال المحفظة'))}">
      <thead><tr>${labels.map(l => `<th scope="col">${l}</th>`).join('')}</tr></thead>
      <tbody>${g.rows.map(r => work(r, full)).join('')}</tbody>
    </table></section>`;
}

export function renderOverview(root, store, router, params) {
  const { f, state, breakdown } = planningScope(store, params);
  const today = riyadhToday();
  const data = councilData(store, state);
  const { rows, groups } = overviewOf(store, data, null, today);
  const products = rows.filter(r => r.kind === 'product');
  const metrics = [
    ['المحافظ الممثّلة', groups.filter(g => g.portfolio).length],
    ['المنتجات', products.length],
    ['منتجات بلا مرحلة في 2027', products.filter(r => !r.end.length).length],
    ['أعمال لها مستهدف', rows.filter(r => r.kpi?.target != null).length],
    ['قرارات منتظرة', rows.filter(r => r.pending).length]
  ];
  const board = new URLSearchParams({ view: 'board', year: '2027', ...planParams(f) });
  const missing = rows.filter(r => !r.classified).length;
  root.innerHTML = `<section class="ov-year">
    <header class="ov-banner"><div><h2>نظرة 2027</h2><span>${esc(dualDate(today))}</span></div>
      <a class="btn sm" href="#roadmap?${attr(board.toString())}">لوحة المجلس · ${rows.length}</a></header>
    <a class="btn" href="#roadmap?view=annual&amp;year=2027&amp;${attr(new URLSearchParams(planParams(f)).toString())}">الخطط السنوية والمستهدفات ←</a>
    <dl>${metrics.map(([label, value]) => `<div><dt>${label}</dt><dd class="tnum">${value}</dd></div>`).join('')}</dl>
    <div class="ov-head"><h2>مصفوفة المحافظ</h2><p class="tnum" data-plan-counts>${breakdown}</p>
      ${missing ? `<a class="btn sm" data-missing href="#roadmap?${attr(board.toString())}&amp;bl=${UNASSIGNED}">بلا مسار · ${missing} من ${rows.length} ←</a>` : ''}</div>
    <p>تعرض المصفوفة المنتجات والمبادرات والمشاريع، وتشمل جميع مسارات المجلس. نهاية السنة تعرض آخر مرحلة مجدولة في 2027. مستهدف الأثر يخص العمل دون تخصيص سنة.</p>
    ${filterBarHtml(store, f, { fields: ['o', 'c', 'pf', 'b', 'e'], count: rows.length, search: false })}
    ${groups.map(g => matrix(g, store.full)).join('') || '<p>لا توجد أعمال في النطاق المحدد.</p>'}
  </section>`;
  bindFilterBar(root, f, nf => router.navigate('roadmap', { view: 'overview', year: '2027', ...planParams(nf) }));
}
