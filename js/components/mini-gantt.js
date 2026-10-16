/**
 * components/mini-gantt.js (v6.51)
 * جانت مختصر يملأ العرض بلا تمرير أفقي، لجزء من الخطة الشاملة (الخريطة).
 * الصفوف من roadmap-model (buildRoadmap) عبر timelineRows؛ الألوان والحكم كما في الخطة الشاملة:
 *   المبادرة والمشروع بصحة خطتهما، الجاهزية وخطة البراند والجدول اليدوي بلا حكم، والآباء مدى مجمّع.
 */

import { timeline } from '../roadmap-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const ICON = { portfolio: '▤', concept: '💡', product: '📦', initiative: '🚀', project: '🏗', loose: '▫️', brand: '◆', readiness: '🎯' };
const HEALTH = { late: 'متأخرة عن خطتها', at_risk: 'معرّضة للخطر', on_track: 'في المسار', done: 'مكتملة' };
const fmt = (d) => { const x = new Date(d + 'T00:00:00Z'); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
const isWork = (n) => n.level === 'initiative' || n.level === 'project';

/**
 * rows: [{ node, depth }]، today: 'YYYY-MM-DD'
 * hrefOf(node) ← رابط اسم الصف (مثلاً إلى الخريطة)، أو '' لاسم بلا رابط
 */
export function miniGanttHtml(rows, today, { hrefOf = (n) => n.href || '' } = {}) {
  const dated = rows.map(r => r.node).filter(n => n.start);
  if (!dated.length) return '';
  const tl = timeline(dated.map(n => n.start).sort()[0], dated.map(n => n.finish).sort().pop(), today,
    'month');
  const long = tl.ticks.length > 14;
  const pos = (d) => (tl.pos(d) * 100).toFixed(3) + '%';
  const wid = (a, b) => (Math.max(0.006, tl.pos(b) - tl.pos(a) + 1 / tl.span) * 100).toFixed(3) + '%';
  const grid = tl.ticks.map(k => `<i class="mg-gl${k.month === 0 ? ' y0' : ''}" style="inset-inline-start:${(k.pos * 100).toFixed(3)}%"></i>`).join('');
  /* علامات المحور: كل شهر، أو كل ربع إن طال المدى */
  const ticks = tl.ticks.filter(k => !long || k.month % 3 === 0).map(k =>
    `<span class="mg-tick${k.month % 3 ? ' mg-tick-m' : ''}" style="inset-inline-start:${(k.pos * 100).toFixed(3)}%">${long ? `${MONTHS[k.month]} ${String(k.year).slice(2)}` : MONTHS[k.month]}${k.month === 0 && !long ? ` <b>${k.year}</b>` : ''}</span>`).join('');

  const bar = (n) => {
    if (!n.start) return `<span class="mg-none">${isWork(n) ? (n.hasPlan ? 'الخطة بلا تواريخ بعد' : 'بلا خطة') : n.level === 'readiness' ? 'الخطة بلا تواريخ بعد' : ''}</span>`;
    const pct = n.actual ?? null;
    const kind = isWork(n) ? (n.health ? 'h-' + n.health : 'h-manual') : n.level === 'readiness' ? 'is-ready' : n.level === 'brand' ? 'is-brand' : 'is-sum';
    const tip = `${n.name} · ${fmt(n.start)} ← ${fmt(n.finish)}${pct !== null ? ` · ${pct}%` : ''}${n.health ? ` · ${HEALTH[n.health]}` : isWork(n) && n.manual ? ' · جدول يدوي بلا حكم' : ''}`;
    return `<span class="mg-bar ${kind}" style="inset-inline-start:${pos(n.start)};width:${wid(n.start, n.finish)}" title="${attr(tip)}">
        <i style="width:${pct ?? 0}%"></i>${pct !== null && !['is-sum'].includes(kind) ? `<b class="tnum">${pct}%</b>` : ''}</span>
      ${(n.milestones || []).map(m => `<span class="mg-ms${m.done ? ' done' : ''}" style="inset-inline-start:${pos(m.date)}" title="${attr(`◆ ${m.name} · ${fmt(m.date)}`)}"></span>`).join('')}`;
  };

  const row = ({ node: n, depth }) => {
    const href = hrefOf(n);
    const name = esc(n.name);
    return `<div class="mg-row lv-${attr(n.level)}">
      <div class="mg-name" style="--d:${depth}">
        <span class="mg-ic" aria-hidden="true">${ICON[n.level] || '•'}</span>
        ${href ? `<a href="${attr(href)}" title="${attr(n.name)}">${name}</a>` : `<span>${name}</span>`}
        ${n.health ? `<i class="mg-dot h-${attr(n.health)}" title="${attr(HEALTH[n.health])}"></i>` : ''}
      </div>
      <div class="mg-track">${grid}${bar(n)}</div>
    </div>`;
  };

  return `<div class="mg" role="group" aria-label="الجدول الزمني">
    <div class="mg-row mg-head"><div class="mg-name"></div><div class="mg-track mg-axis">${ticks}</div></div>
    ${rows.map(row).join('')}
    <i class="mg-today" style="--p:${tl.pos(today).toFixed(5)}" aria-hidden="true"><span>اليوم</span></i>
  </div>
  <div class="mg-legend"><span><i class="h-on_track"></i>في المسار</span><span><i class="h-at_risk"></i>معرّضة للخطر</span><span><i class="h-late"></i>متأخرة</span>
    <span><i class="h-done"></i>مكتملة</span><span><i class="is-ready"></i>جاهزية المنتج</span><span><i class="h-manual"></i>جدول يدوي</span><span><i class="is-sum"></i>مدى مجمّع</span><span><i class="mg-ms-k"></i>مَعلَم</span></div>`;
}
