/**
 * snap-export-model.js  (v6.90، م6 — docs/BASELINE_CONCEPT.md §13)
 * تصدير المقارنة: CSV وطباعة (PDF من المتصفح)، وكلاهما يحمل «ختم التصدير»: بصمة كل طرف (SHA-256)
 * ووقت التقاطه ووقت التصدير بالتاريخين (ميلادي ثم هجري، من dates.js).
 *  - بلا مبالغ مالية أبداً: يُصدَّر هيكل الفروق والجدول وحدهما (القناع المالي لا يُعاد تطبيقه في ملف يُتداول).
 *  - الحالي (live) بلا بصمة: يُكتب «الحالي — بلا بصمة (تتغير)» لا قيمة مختلقة (مبدأ الأمانة).
 *  - خلايا CSV آمنة من حقن الصيغ (csvCell)، وBOM لفتحه بالعربية في Excel.
 * دوال نقية بلا DOM: مختبرة في tests/snap-export-model.test.mjs.
 */

import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { csvCell } from './exec-model.js';
import { stampTime, riyadhDay } from './dates.js';
import { DIFF_LABEL, ENTITY_LABEL } from './baseline-model.js';

export const LIVE_NO_HASH = 'الحالي — بلا بصمة (تتغير)';
const nameOf = (r) => fixCouncilName(r?.data?.name_ar ?? r?.data?.name ?? r?.row_id);
const show = (v) => (v == null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
/* التاريخان والوقت بتوقيت الرياض دائماً (now=0 يمنع اختصار «اليوم» في ملف يُقرأ لاحقاً) */
export const stampDay = (at) => (at ? stampTime(at, 0) || '—' : '—');

/**
 * ختم التصدير: [[التسمية، القيمة]…] مشترك بين CSV والطباعة.
 * a/b رأسا اللقطتين ({ name, taken_at, content_hash, kind })؛ bIsLive: «ب» الحالي.
 */
export function exportStamp({ a, b = null, bIsLive = false, now = new Date() } = {}) {
  const side = (s) => (s ? `${s.name} · ${stampDay(s.taken_at)}` : '—');
  return [
    ['«أ»', side(a)],
    ['بصمة «أ» (SHA-256)', String(a?.content_hash || '—')],
    ['«ب»', bIsLive ? `الحالي · ${stampDay(now)}` : side(b)],
    ['بصمة «ب» (SHA-256)', bIsLive ? LIVE_NO_HASH : String(b?.content_hash || '—')],
    ['صُدّر في', stampDay(now)],
    ['المالية', 'لا مبالغ في هذا الملف']
  ];
}

export const DIFF_CSV_COLS = ['الفرق', 'النوع', 'الاسم', 'المسار', 'الحقل', 'قبل («أ»)', 'بعد («ب»)'];
export const SCHED_CSV_COLS = ['الاسم', 'بداية «أ»', 'نهاية «أ»', 'بداية «ب»', 'نهاية «ب»', 'انحراف النهاية (أيام)'];

/** صفوف الفروق: صف لكل حقل متغيّر، وصف واحد لما بلا حقول (مضاف/محذوف) */
export function diffCsvRows(rows = []) {
  const out = [];
  for (const r of rows) {
    const base = [DIFF_LABEL[r.kind] || r.kind, ENTITY_LABEL[r.entity] || r.entity, nameOf(r.b || r.a) || r.row_id, r.path || ''];
    if (r.fields?.length) for (const f of r.fields) out.push([...base, f.field, show(f.old), show(f.new)]);
    else out.push([...base, '', '', '']);
  }
  return out;
}

/** CSV المقارنة: الختم أولاً، ثم الفروق، ثم الجدول، ثم الختم مكرراً في الذيل (يبقى ظاهراً مهما قُصّ الملف) */
export function compareCsv({ a, b = null, bIsLive = false, rows = [], sv = [], now = new Date() } = {}) {
  const line = (arr) => arr.map(csvCell).join(',');
  const stamp = exportStamp({ a, b, bIsLive, now }).map(line);
  const sched = (sv || []).map(r => [r.name || r.row_id, show(r.base?.start), show(r.base?.end), show(r.cur?.start), show(r.cur?.end),
    r.finish_var == null ? '—' : String(r.finish_var)]);
  return '﻿' + [
    line(['تقرير المقارنة (Compare)']), ...stamp, '',
    line(DIFF_CSV_COLS), ...diffCsvRows(rows).map(line), '',
    line(SCHED_CSV_COLS), ...sched.map(line), '',
    ...stamp
  ].join('\r\n');
}

export function compareCsvName(a, b = null, bIsLive = false, now = new Date()) {
  const s = (x) => String(x?.content_hash || x?.id || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'x';
  return `compare-${s(a)}-${bIsLive ? 'live' : s(b)}-${riyadhDay(now)}.csv`;
}
