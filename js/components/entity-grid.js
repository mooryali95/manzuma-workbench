/**
 * components/entity-grid.js (T4)
 * محافظ الكيان «بالمجلس»: الصفوف تأسيس/نمو/رؤية والأعمدة مجالس الكيان، والخلية عدد الأعمال ولون الحكم الأسوأ.
 * الخلية رابط إلى محافظها في #board (العدد = عدد أعمالها)، وفي «القيادة» يفتح الدرج (dr=cell:…) بالقائمة نفسها.
 * النموذج: entity-grid-model.js.
 */
import { nameText as nm } from '../terms.js';
import { entityGrid, GRID_ROWS, cellKey } from '../entity-grid-model.js';
import { verdictOf, HEALTH_LABEL } from '../health-model.js';
import { ctxHref } from '../context-model.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

/* works: أعمال المستوى المعدودة (worksAtLevel)، وlevel { orgId, brandId } */
export function entityGridHtml(store, { level, works, today, councils = null }) {
  const G = entityGrid(store.full || {}, { orgId: level.orgId, councils, works, healthOf: (r) => verdictOf(store, r, today), portfolioKinds: store.portfolioKinds || [] });
  if (!G.cols.length) return '<p class="it-muted" data-grid-empty>لا مجالس لهذا الكيان بعد.</p>';
  const cell = (r, c) => {
    const key = cellKey(r.id, c.id), x = G.cells[key];
    const label = `${r.label} · ${nm(c.name)}: ${count(x.n, 'work')}${x.tone ? '، ' + HEALTH_LABEL[x.tone] : ''}`;
    if (!x.n) return `<td class="en-cell empty" data-cell="${attr(key)}" data-n="0"><span class="it-muted" aria-label="${attr(label)}">—</span></td>`;
    const href = ctxHref('#board?' + new URLSearchParams({ f_o: level.orgId, ...(level.brandId ? { f_b: level.brandId } : {}), f_pf: x.pfIds.join(',') }));
    return `<td class="en-cell" data-cell="${attr(key)}" data-n="${x.n}" data-tone="${attr(x.tone)}">
      <a class="en-cbtn" href="${attr(href)}" data-dr="${attr('cell:' + key)}" aria-label="${attr(label + ' — افتح القائمة')}">
        <b class="tnum">${x.n}</b><span class="en-tone">${esc(HEALTH_LABEL[x.tone] || '')}</span>
        <small class="tnum">${x.late ? `⏰ ${x.late}` : ''}${x.at_risk ? ` ⚠ ${x.at_risk}` : ''}</small>
      </a></td>`;
  };
  return `<div class="ln-scroll en-scroll" role="region" aria-label="محافظ الكيان بالنوع والمجلس" tabindex="0">
      <table class="ln-table en-grid" data-grid data-grid-total="${G.total}">
        <thead><tr><th scope="col">النوع</th>${G.cols.map(c => `<th scope="col" data-council="${attr(c.id)}">${esc(nm(c.name))}</th>`).join('')}</tr></thead>
        <tbody>${GRID_ROWS.map(r => `<tr data-kind="${attr(r.id)}"><th scope="row"><span aria-hidden="true">${r.icon}</span> ${esc(r.label)}</th>${G.cols.map(c => cell(r, c)).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>
    ${G.outside ? `<p class="it-muted" data-grid-outside="${G.outside}">${esc(count(G.outside, 'work'))} خارج الشبكة (بلا محفظة من الأنواع الثلاثة أو مجلسها من كيان آخر).</p>` : ''}`;
}
