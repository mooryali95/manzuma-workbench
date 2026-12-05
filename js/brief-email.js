/**
 * brief-email.js  (v6.27)
 * الموجز رسالة بريد: HTML بأنماط مضمّنة (تعمل في Gmail وOutlook والجوال)
 * ونص عادي بديل. دوال نقية؛ نسخة مطابقة في supabase/functions/_shared/.
 */

import { briefText, orgFacts } from './brief-model.js';
import { daysAr } from './orbit-model.js';
import { dueAr } from './decisions-model.js';
import { eventLine } from './plan-events.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const C = { ink: '#1F1B16', ink2: '#4A453D', ink3: '#6F695F', line: '#E7E1D6', paper: '#FFFFFF', bg: '#F6F2EA',
  green: '#163A2C', good: '#4A7A12', late: '#A32D2D', decision: '#5B4BB8', gold: '#8B6914' };

export function briefSubject(b, prefix = 'الموجز الأسبوعي') {
  const c = b.counts;
  const tail = c.overdue ? ` · ${c.overdue} متأخر` : c.waiting ? ` · ${c.waiting} ينتظر قراراً` : '';
  return `${prefix}: ${b.title}${tail}`;
}

export function briefEmail(b, { appUrl = '', prefix = 'الموجز الأسبوعي' } = {}) {
  const c = b.counts;
  const at = (r) => [r.name, r.council].filter(Boolean).map(esc).join(' · ');
  const kpi = (n, label, color) => `
    <td width="25%" style="padding:4px;">
      <div style="border:1px solid ${C.line};border-radius:10px;padding:10px 4px;text-align:center;background:${C.paper};">
        <div style="font-size:22px;font-weight:800;color:${n ? color : C.ink};line-height:1.2;">${n}</div>
        <div style="font-size:11px;color:${C.ink3};">${esc(label)}</div>
      </div></td>`;
  const sec = (head, n, color, rows, more = 0) => rows.length ? `
    <tr><td style="padding:14px 0 0;">
      <div style="border-right:3px solid ${color};padding-right:12px;">
        <div style="font-size:14px;font-weight:700;color:${C.ink};margin:0 0 4px;">${esc(head)} <span style="font-weight:400;color:${C.ink3};font-size:12px;">${n}</span></div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${rows.join('')}</table>
        ${more ? `<div style="font-size:12px;color:${C.ink3};padding-top:4px;">و${more} أخرى في التطبيق.</div>` : ''}
      </div></td></tr>` : '';
  const row = (main, sub, end = '') => `
    <tr><td style="padding:6px 0;border-bottom:1px solid ${C.line};">
      <div style="font-size:13px;font-weight:600;color:${C.ink};">${main}</div>
      ${sub ? `<div style="font-size:12px;color:${C.ink3};">${sub}</div>` : ''}</td>
      <td style="padding:6px 8px 6px 0;border-bottom:1px solid ${C.line};font-size:12px;color:${C.ink2};white-space:nowrap;text-align:left;vertical-align:top;">${end}</td></tr>`;
  const who = (r) => [r.action_owner && esc(r.action_owner), at(r)].filter(Boolean).join(' · ');

  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(briefSubject(b, prefix))}</title></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:Tahoma,'Segoe UI',Arial,sans-serif;direction:rtl;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:20px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:${C.paper};border-radius:14px;border:1px solid ${C.line};">
<tr><td style="padding:22px 22px 6px;text-align:right;">
  <div style="font-size:12px;color:${C.gold};font-weight:700;letter-spacing:.3px;">${esc(prefix)}</div>
  <div style="font-size:20px;font-weight:800;color:${C.ink};margin:4px 0 2px;">${esc(b.title)}</div>
  <div style="font-size:12px;color:${C.ink3};">من ${esc(b.from)} إلى ${esc(b.to)}</div>
  <p style="font-size:14px;line-height:1.9;color:${C.ink};margin:12px 0 6px;">${esc(b.headline)}</p>
</td></tr>
<tr><td style="padding:0 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
  ${kpi(c.decided, 'قرارات الأسبوع', C.good)}${kpi(c.done, 'تكليفات أُنجزت', C.good)}${kpi(c.overdue, 'تكليفات متأخرة', C.late)}${kpi(c.waiting, 'ينتظر قراراً', C.decision)}
</tr></table></td></tr>
<tr><td style="padding:0 22px 8px;text-align:right;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
  ${sec('تكليفات متأخرة', c.overdue, C.late, b.overdue.map(r => row(esc(r.action), who(r), esc(dueAr(r)))), b.overdueMore)}
  ${sec('قرارات تنتظر المجلس', c.waiting, C.decision, b.waiting.map(r => row(esc(r.name), esc(r.decision), r.decisionDays ? 'منذ ' + esc(daysAr(r.decisionDays)) : 'اليوم')))}
  ${sec('متأخرة عن خطتها', c.stalled, C.late, b.stalled.map(r => row(esc(r.name), esc(r.council?.name_ar || ''), r.criticalLate ? `${r.criticalLate} حرجة` : '')))}
  ${sec('المخاطر الحمراء (Red risks)', c.redRisks || 0, C.late, (b.redRisks || []).map(r => row(esc(r.title), [esc(r.item), esc(r.council), r.mitigation ? '' : 'بلا معالجة'].filter(Boolean).join(' · '), `الدرجة ${r.score}`)), b.redRisksMore)}
  ${sec('حسب الكيان (By entity)', (b.byOrg || []).length, C.gold, (b.byOrg || []).map(r => row(esc(r.name), esc(orgFacts(r.counts)), r.counts?.waiting ? `${r.counts.waiting} ينتظر` : '')))}
  ${sec('قرارات الأسبوع', c.decided, C.good, b.decided.map(r => row(esc(r.outcome), at(r) + (r.action ? ` · تكليف: ${esc(r.action)}` : ''))), b.decidedMore)}
  ${sec('تستحق خلال أيام', c.soon, C.ink3, b.soon.map(r => row(esc(r.action), who(r), esc(dueAr(r)))))}
  ${sec('تكليفات أُنجزت', c.done, C.good, b.done.map(r => row(esc(r.action), who(r))))}
  ${sec('ما تغيّر في الخطط', c.planChanged || 0, C.gold, (b.planned || []).map(r => row(esc(r.name) + (r.council ? ` <span style="font-weight:400;color:${C.ink3};">· ${esc(r.council)}</span>` : ''),
      r.last.map(e => esc(eventLine(e))).join('<br>'), `${r.count} تغيير`)), b.plannedMore)}
</table></td></tr>
${appUrl ? `<tr><td style="padding:10px 22px 22px;text-align:right;">
  <a href="${esc(appUrl)}" style="display:inline-block;background:${C.green};color:#fff;text-decoration:none;font-size:13px;font-weight:700;padding:10px 18px;border-radius:999px;">افتح المنصة</a>
</td></tr>` : ''}
</table>
<div style="font-size:11px;color:${C.ink3};padding:12px;">رسالة آلية من منصة المجالس. يوقفها مالك المنصة من «أدوات» › «الموجز بالبريد».</div>
</td></tr></table></body></html>`;

  return { subject: briefSubject(b, prefix), html, text: briefText(b) + (appUrl ? `\n\nافتح المنصة: ${appUrl}` : '') };
}
