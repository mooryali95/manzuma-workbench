/**
 * dates.js  (v6.54)
 * التاريخ المزدوج: ميلادي أولاً ثم هجري (أم القرى)، بأرقام لاتينية.
 *   dualDate('2026-10-09')            → «9 أكتوبر 2026 · 28 ربيع الآخر 1448هـ»
 *   dualDate(d, { weekday: true })    → «الجمعة 9 أكتوبر 2026 · 28 ربيع الآخر 1448هـ»
 *   shortDate(d)                      → «9 أكتوبر» (والهجري في hijri(d) للتلميح)
 */
/* أسماء الأشهر الميلادية لمحاور الجانت (المصدر الوحيد؛ S0) */
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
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
/* R1: تاريخ رأس الصفحة الواحد (نظرة، كل المحافظ، المجالس، اليوم، الخطة، المنظورات): يوم الرياض بالميلادي والهجري وبالسنة */
export const pageDate = (day = riyadhToday()) => dualDate(day);
export const shortDate = (d) => gregorian(d, { year: false, month: 'short' });
export const weekdayName = (d) => ok(d) ? toDate(d).toLocaleDateString(G, { weekday: 'long' }) : '';
/* تاريخ ووقت (ميلادي، بتوقيت الرياض) للسجلات والتقارير */
export const dateTime = (d) => ok(d) ? toDate(d).toLocaleString(G, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : '';
/* الوقت وحده بتوقيت الرياض: للعرض «8:42 م»، وللملفات «20:42» */
export const clockTime = (d) => ok(d) ? toDate(d).toLocaleTimeString(G, { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : '';
export const clock24 = (d) => ok(d) ? new Date(toDate(d).getTime() + RIYADH_MS).toISOString().slice(11, 16) : '';
/* v6.57: تاريخ ISO محلي (YYYY-MM-DD) للعرض المضغوط والمفاتيح، بلا انزياح المنطقة الزمنية */
export const isoDate = (d) => { if (!ok(d)) return ''; const x = toDate(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

/* ─── v6.58: «اليوم» بتوقيت الرياض — مصدر واحد لكل النماذج (D-01، D-02، D-03) ───
   الرياض UTC+3 بلا توقيت صيفي، فالحساب ثابت ومستقل عن منطقة الجهاز والخادم. */
const RIYADH_MS = 3 * 3600_000;
const pad = (n) => String(n).padStart(2, '0');
/* 'YYYY-MM-DD' لليوم التقويمي في الرياض عند اللحظة now (رقم أو Date) */
export function riyadhToday(now = Date.now()) {
  const t = (now instanceof Date ? now.getTime() : Number(now)) + RIYADH_MS;
  const x = new Date(t);
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}
/* يوم الرياض لطابع زمني (ISO بوقت) أو تاريخ مجرد 'YYYY-MM-DD' كما هو */
export function riyadhDay(d) {
  if (d == null || d === '') return '';
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const t = d instanceof Date ? d.getTime() : Date.parse(d);
  return isNaN(t) ? '' : riyadhToday(t);
}
/* فرق الأيام التقويمية بين تاريخين 'YYYY-MM-DD' (b − a)، بلا أثر للمنطقة الزمنية */
export function dayDiff(a, b) {
  const pa = Date.parse(a + 'T00:00:00Z'), pb = Date.parse(b + 'T00:00:00Z');
  return isNaN(pa) || isNaN(pb) ? NaN : Math.round((pb - pa) / 86_400_000);
}
/* إزاحة يوم 'YYYY-MM-DD' بعدد أيام */
export function addDays(iso, n) {
  const t = Date.parse(iso + 'T00:00:00Z');
  if (isNaN(t)) return '';
  const x = new Date(t + n * 86_400_000);
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}
/* الطابع الزمني (UF-1): نفس يوم الرياض → «اليوم 3:12 م»،
   وإلا الميلادي ثم الهجري (أم القرى) ثم الساعة: «9 أكتوبر 2026 · 28 ربيع الآخر 1448هـ · 3:12 م» */
export function stampTime(at, now = Date.now()) {
  if (!ok(at)) return '';
  const d = toDate(at);
  const time = d.toLocaleTimeString(G, { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
  const day = riyadhDay(d);
  if (day === riyadhToday(now)) return `اليوم ${time}`;
  return `${dualDate(day)} · ${time}`;
}

/* ─── R3 «شريط السياق»: الفترة الواحدة (per=) لكل الصفحات المشتركة ───
   per: 'y2027' | 'q1'..'q4' (أرباع سنة الرياض الحالية) | 'm' (الشهر الحالي) | 'cycle:<id>' (دورة مجلس من cycles).
   الافتراضي (فارغ أو غير معروف، أو دورة غير موجودة) = الربع الحالي بتوقيت الرياض.
   يعيد { key, from, to, label } بتواريخ 'YYYY-MM-DD' شاملة الطرفين. */
export const QUARTER_NAMES = ['الربع الأول', 'الربع الثاني', 'الربع الثالث', 'الربع الرابع'];
export const currentPer = (now = Date.now()) => 'q' + (Math.floor((Number(riyadhToday(now).slice(5, 7)) - 1) / 3) + 1);
const monthEnd = (y, m) => `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
export function periodRange(per, now = Date.now(), { cycles = [] } = {}) {
  const today = riyadhToday(now);
  const y = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7));
  const p = String(per || '');
  if (/^y\d{4}$/.test(p)) { const yy = p.slice(1); return { key: p, from: `${yy}-01-01`, to: `${yy}-12-31`, label: yy }; }
  if (p === 'm') return { key: 'm', from: `${y}-${pad(mo)}-01`, to: monthEnd(y, mo), label: `${MONTHS[mo - 1]} ${y}` };
  if (p.startsWith('cycle:')) {
    const id = p.slice(6);
    const c = (cycles || []).find(x => String(x.id) === id);
    if (c && c.from) return { key: p, from: c.from, to: c.to || '9999-12-31', label: c.label || 'دورة المجلس' };
  }
  const q = /^q[1-4]$/.test(p) ? Number(p[1]) : Number(currentPer(now)[1]);
  return { key: 'q' + q, from: `${y}-${pad(q * 3 - 2)}-01`, to: monthEnd(y, q * 3), label: `${QUARTER_NAMES[q - 1]} ${y}` };
}
/* هل يقع تاريخ (أو مدى [a,b]) داخل الفترة؟ بلا تاريخ ← null (غير معروف) */
export function inPeriod(range, a, b = a) {
  const s = String(a || b || '').slice(0, 10), e = String(b || a || '').slice(0, 10);
  if (!s && !e) return null;
  return s <= range.to && e >= range.from;
}
