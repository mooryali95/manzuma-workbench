/**
 * components/seat-arc.js (U3، v6.119)
 * قوس المقاعد: دائرة لكل مقعد بلون حالته (شاغر متقطع · مقترح · مدعو · مثبت ممتلئ).
 */
import { arcPoints, SEAT_STATES } from '../seats-model.js';
import { escapeAttr as attr } from '../utils.js';

export function seatArcSvg(seats, { size = 'sm', label = '' } = {}) {
  const base = seats.filter(s => !s.over);
  const big = size === 'lg';
  const w = big ? 320 : 132, h = big ? 176 : 74, r = big ? 18 : 8;
  const pts = arcPoints(base.length, w, h, big ? 26 : 12);
  const desc = base.map(s => `${s.no}: ${SEAT_STATES[s.status].ar}${s.person ? ' ' + (s.person.name_ar || '') : ''}`).join('، ');
  return `<svg class="st-arc st-arc-${size}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${attr((label ? label + ' — ' : '') + desc)}">
    ${base.map((s, i) => `<g class="st-dot" data-state="${s.status}"${big ? ` data-arc-seat="${s.no}"` : ''}>
      <circle cx="${pts[i].x}" cy="${pts[i].y}" r="${r}"/>${big ? `<text x="${pts[i].x}" y="${pts[i].y}" dy="0.35em" text-anchor="middle">${s.no}</text>` : ''}</g>`).join('')}
  </svg>`;
}
