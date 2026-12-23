/**
 * components/kpi-glossary.js (T1 «مصدر واحد لكل رقم، ومعه مسرد»)
 *  • glossaryHtml: «ⓘ ما معنى هذا الرقم؟» بجوار أرقام القمرة؛ التعريفات من kpi-model.KPI_DEFS وحده.
 *  • basisChip: حاشية «46 = 43 + 3 مشتركة» حيث تعدّ الصفحة بأساس مختلف (تلميح وaria).
 *  • decisionsChip: «قرارات معلّقة» للقرارات الرسمية وحدها، بجوار «يحتاج انتباهك».
 * <details> عنصر أصلي: يُفتح بلوحة المفاتيح ويُغلق بلا سكربت.
 */
import { KPI_DEFS } from '../kpi-model.js';
import { ctxHref } from '../context-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

export const GLOSSARY_KEYS = ['works', 'late', 'risk', 'needsAttention', 'pendingDecisions', 'noPlan', 'coverage', 'verdict'];

export function glossaryHtml(keys = GLOSSARY_KEYS) {
  const rows = keys.filter(k => KPI_DEFS[k]).map(k =>
    `<div class="kpi-gl-row" data-kpi-def="${attr(k)}"><dt>${esc(KPI_DEFS[k].label)}</dt><dd>${esc(KPI_DEFS[k].def)}</dd></div>`).join('');
  return `<details class="kpi-gl" data-kpi-glossary>
    <summary class="kpi-gl-btn"><span aria-hidden="true">ⓘ</span> ما معنى هذا الرقم؟</summary>
    <dl class="kpi-gl-list">${rows}</dl>
  </details>`;
}

export function basisChip(note) {
  if (!note) return '';
  return `<span class="kpi-basis tnum" role="note" data-kpi-basis title="${attr(note.title)}" aria-label="${attr(note.text + ' — ' + note.title)}" tabindex="0">${esc(note.text)}</span>`;
}

/* «قرارات معلّقة» تفتح قسمها في «اليوم»: القائمة نفسها التي عُدّت (cockpit decisions.rows) */
export const decHref = (m = {}) => ctxHref('#today?' + new URLSearchParams({ f_o: m.orgId || '', ...(m.brandId ? { f_b: m.brandId } : {}) }).toString());

export function decisionsChip(k, href = '#orbit') {
  const n = Number(k?.pendingDecisions) || 0;
  if (k?.hidden && !n) return '';   /* P1a: قرارات الأعمال محجوبة عنه: لا «0» */
  const p = k?.decisionParts || {};
  const why = [p.works ? `${p.works} على الأعمال` : '', p.plans ? `${p.plans} خطة بانتظار الاعتماد` : ''].filter(Boolean).join(' · ');
  return `<a class="kpi-dec${n ? ' on' : ''}" href="${attr(href)}" data-kpi-decisions data-n="${n}"
      aria-label="${attr(`${KPI_DEFS.pendingDecisions.label}: ${n}${why ? ' (' + why + ')' : ''}`)}">
    <span aria-hidden="true">⚖</span> ${esc(KPI_DEFS.pendingDecisions.label)} <b class="tnum">${n}</b>${why ? `<small>${esc(why)}</small>` : ''}</a>`;
}
