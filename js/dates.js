/**
 * dates.js  (v6.54)
 * التاريخ المزدوج: ميلادي أولاً ثم هجري (أم القرى)، بأرقام لاتينية.
 *   dualDate('2026-10-09')            → «9 أكتوبر 2026 · 28 ربيع الآخر 1448هـ»
 *   dualDate(d, { weekday: true })    → «الجمعة 9 أكتوبر 2026 · 28 ربيع الآخر 1448هـ»
 *   shortDate(d)                      → «9 أكتوبر» (والهجري في hijri(d) للتلميح)
 */
const G = 'ar-SA-u-ca-gregory-nu-latn';
const H = 'ar-SA-u-ca-islamic-umalqura-nu-latn';
const toDate = (d) => d instanceof Date ? d : new Date(typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d + 'T00:00:00' : d);
const ok = (d) => d != null && d !== '' && !isNaN(toDate(d));

export function gregorian(d, { weekday = false, year = true, month = 'long' } = {}) {
  if (!ok(d)) return '';
  return toDate(d).toLocaleDateString(G, { ...(weekday ? { weekday: 'long' } : {}), day: 'numeric', month, ...(year ? { year: 'numeric' } : {}) });
}
export function hijri(d, { year = true, month = 'long' } = {}) {
  if (!ok(d)) return '';
  return toDate(d).toLocaleDateString(H, { day: 'numeric', month, ...(year ? { year: 'numeric' } : {}) }).replace(/\s*هـ$/, '') + (year ? 'هـ' : '');
}
export function dualDate(d, { weekday = false, year = true } = {}) {
  if (!ok(d)) return '';
  return `${gregorian(d, { weekday, year })} · ${hijri(d, { year })}`;
}
export const shortDate = (d) => gregorian(d, { year: false, month: 'short' });
export const weekdayName = (d) => ok(d) ? toDate(d).toLocaleDateString(G, { weekday: 'long' }) : '';
/* تاريخ ووقت (ميلادي، بتوقيت الرياض) للسجلات والتقارير */
export const dateTime = (d) => ok(d) ? toDate(d).toLocaleString(G, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : '';
/* v6.57: تاريخ ISO محلي (YYYY-MM-DD) للعرض المضغوط والمفاتيح، بلا انزياح المنطقة الزمنية */
export const isoDate = (d) => { if (!ok(d)) return ''; const x = toDate(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
