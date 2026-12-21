/**
 * components/work-rows.js (R4)
 * صف العمل الواحد في القوائم (تفصيل خلية «المنظورات» ودرج التفصيل في «القيادة»): الاسم والنوع والحالة
 * وشارة الحكم والتأخر والموطن والتاريخان والشارات. الصف من lenses-model (workOf) أو drill-model (workRow) بالشكل نفسه.
 * opts.go (C2): رابط العمل بمعامل from، فينتقل الصف إلى صفحة العمل ويعود بالرجوع.
 * opts.drill: في الدرج يصير الاسم زراً يفتح العمل في الدرج نفسه (dr=w:…) بدل الانتقال.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { workBadgesFor } from './work-badges.js';
import { HEALTH_LABEL } from '../health-model.js';
import { STATUS_LABEL } from '../lifecycle-model.js';
import { dualDate } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const OTHER_LABEL = 'بلا خطة أو موقوف';
const enc = encodeURIComponent;

export const workRange = (w) => w.start || w.end
  ? `<span class="ln-dates">${w.start ? esc(dualDate(w.start)) : '—'} <span aria-hidden="true">←</span> ${w.end ? esc(dualDate(w.end)) : '—'}</span>`
  : '<span class="ln-dates it-muted">بلا تواريخ</span>';

export function workRowHtml(w, full, { drill = false, go = '' } = {}) {
  const st = STATUS_LABEL[w.status] || '';
  /* C2: go = رابط العمل بمعامل from (قائمة عدّاد في الدرج): الصف ينقل إلى العمل ويُعاد إليه بالرجوع */
  const name = go
    ? `<a href="${attr(go)}" class="ln-wn" data-dd-go>${esc(nm(w.name))}</a>`
    : drill
    ? `<button type="button" class="ln-wn dd-open" data-dr="${attr('w:' + w.id)}">${esc(nm(w.name))}</button>`
    : `<a href="#item?id=${attr(enc(w.id))}" class="ln-wn">${esc(nm(w.name))}</a>`;
  return `<li class="ln-work" data-work="${attr(w.id)}"${w.linked ? ' data-linked="1"' : ''}>
    ${name}
    <span class="ln-wk">${esc(w.kindLabel)}</span>
    ${st ? `<span class="ln-st">${esc(st)}</span>` : ''}
    <span class="ln-h-chip" data-h="${attr(w.bucket)}">${esc(HEALTH_LABEL[w.health] || OTHER_LABEL)}</span>
    ${w.overdue ? '<span class="ln-late">⚠ متأخر</span>' : ''}
    ${drill ? '' : w.linked ? `<span class="ln-badge" data-badge="linked" title="${attr('موطنه: ' + w.home)}">🔗 مرتبط · ${esc(w.home)}</span>` : '<span class="ln-badge" data-badge="home">📍 موطن</span>'}
    ${workRange(w)}${workBadgesFor(full, w.id)}
  </li>`;
}
