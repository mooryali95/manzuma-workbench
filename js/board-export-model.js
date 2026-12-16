/**
 * board-export-model.js  (S4 · docs/ROADMAP_2027.md، E4)
 * «نسخة مجلس الإدارة»: تصدير CSV لمراحل لوحة المجلس ومعالمها، وختم النطاق للطباعة. نقي بلا DOM.
 *   boardCsv(view, { hijriOf, stamp })  ← نص CSV (BOM + CRLF) لما يظهر بعد الفلترة، بلا مبالغ
 *   boardCsvName(year, today)          ← council-board-2027-2026-12-09.csv
 *   scopeStamp({ ... })                ← أسطر الختم: النطاق والفلاتر بأسمائها
 * الخلايا عبر csvCell (حماية من حقن الصيغ). يحتفظ العمل بلا مراحل أو معالم بسطر مستقل.
 */

import { csvCell } from './exec-model.js';
import { PHASE_KINDS } from './phase-kind.js';
import { PHASE_STATUSES } from './models.js';
import { BOARD_LANES, BOARD_STATES, BOARD_HEALTH } from './council-board-model.js';

export const BOARD_CSV_COLS = ['المسار', 'العمل', 'السطر', 'نوع المرحلة', 'الاسم', 'البداية (ميلادي)', 'النهاية (ميلادي)',
  'البداية (هجري)', 'الإنجاز %', 'الحالة', 'الاعتماد', 'معرّف العمل'];
const stateLabel = key => BOARD_STATES.find(s => s.key === key)?.label ?? 'غير محدد';

/* صفوف التصدير بالترتيب: المسار ← العمل ← المراحل بتاريخ البداية ثم المعالم بتاريخها */
export function boardCsvRows(view, { hijriOf = () => '' } = {}) {
  const out = [];
  for (const l of view.lanes || []) for (const r of l.rows || []) {
    const ph = [...(r.phases || [])].sort((a, b) => String(a.start).localeCompare(String(b.start)));
    for (const p of ph) out.push([l.name, r.name, 'مرحلة', p.kindLabel || (PHASE_KINDS[p.kind]?.label ?? 'بلا نوع'), p.name || '',
      p.start, p.end, hijriOf(p.start), String(p.progress ?? 0), PHASE_STATUSES[p.status]?.label_ar || p.status || '',
      stateLabel(p.state || r.state), r.id]);
    const ms = [...(r.milestones || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (!ph.length && !ms.length) out.push([l.name, r.name, 'عمل بلا مراحل في السنة', '', '', '', '', '', '', '', stateLabel(r.state), r.id]);
    for (const m of ms) out.push([l.name, r.name, 'معلم ◆', '', m.label || '', m.date, m.date, hijriOf(m.date),
      m.done ? '100' : '0', m.done ? 'متحقق' : 'لم يتحقق', stateLabel(m.state || r.state), r.id]);
  }
  return out;
}

export function boardCsv(view, { hijriOf, stamp = [] } = {}) {
  const line = (a) => a.map(csvCell).join(',');
  const rows = boardCsvRows(view, { hijriOf });
  return '﻿' + [
    ...(stamp.length ? [...stamp.map(([k, v]) => line([k, v])), ''] : []),
    line(BOARD_CSV_COLS), ...rows.map(line)
  ].join('\r\n');
}

export const boardCsvName = (year, today) => `council-board-${year}-${String(today || '').slice(0, 10) || 'export'}.csv`;

/* الختم: ما الذي في هذه النسخة؟ يُطبع في رأس الصفحة ويُكتب أعلى CSV.
   scope: { councils:[name], portfolios:[name], orgs:[name], brands:[name], entities:[name] } بأسمائها */
export function scopeStamp({ year, zoom = 'year', q = 1, scope = {}, lanes = [], kinds = [], states = [], health = [], search = '',
  shown = 0, total = 0, printedOn = '' } = {}) {
  const names = (keys, list, key = 'key', label = 'name') => keys.map(k => list.find(x => x[key] === k)?.[label] || k);
  const kindName = (k) => PHASE_KINDS[k]?.label || (k === 'none' ? 'بلا نوع' : k);
  const parts = [];
  if (scope.orgs?.length) parts.push(['الكيان', scope.orgs.join('، ')]);
  parts.push(['المجلس', scope.councils?.length ? scope.councils.join('، ') : 'كل المجالس']);
  if (scope.portfolios?.length) parts.push(['المحفظة', scope.portfolios.join('، ')]);
  if (scope.brands?.length) parts.push(['البراند', scope.brands.join('، ')]);
  if (scope.entities?.length) parts.push(['الجهة', scope.entities.join('، ')]);
  const filters = [
    lanes.length && `المسار: ${names(lanes, BOARD_LANES).join('، ')}`,
    kinds.length && `النوع: ${kinds.map(kindName).join('، ')}`,
    states.length && `الاعتماد: ${names(states, BOARD_STATES, 'key', 'label').join('، ')}`,
    health.length && `الصحة: ${names(health, BOARD_HEALTH, 'key', 'label').join('، ')}`,
    String(search || '').trim() && `بحث: «${String(search).trim()}»`
  ].filter(Boolean);
  return [
    ['لوحة المجلس', `${year}${zoom === 'quarter' ? ` · الربع ${q}` : ''}`],
    ...parts,
    ['الفلاتر', filters.length ? filters.join(' · ') : 'بلا فلاتر'],
    ['الأعمال', `${shown} من ${total}`],
    ...(printedOn ? [['التاريخ', printedOn]] : [])
  ];
}

/* الطباعة على صفحة 16:9: يُصغَّر المحتوى ليتسع؛ تحت 60% يبقى 60% وتنقسم الصفحات بالمسارات */
export const PRINT_PAGE = { w: 1227, h: 667 };   /* 338.67×190.5 مم ناقص هوامش 7 مم، بـ96 نقطة/بوصة */
export function printScale(contentH, pageH = PRINT_PAGE.h) {
  if (!(contentH > 0)) return { scale: 1, multi: false };
  const k = Math.min(1, pageH / contentH);
  return k >= 0.6 ? { scale: Math.floor(k * 1000) / 1000, multi: false } : { scale: 0.6, multi: true };
}
