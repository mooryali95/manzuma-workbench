/**
 * brief-schedule.js  (v6.27)
 * قواعد إرسال الموجز بالبريد: متى يُرسل، وما الحدود، وتحقق الإعدادات.
 * دوال نقية تعمل في التطبيق وفي دالة الإرسال على الخادم (نسخة مطابقة في
 * supabase/functions/_shared/). التوقيت بتوقيت الرياض (UTC+3 بلا توقيت صيفي).
 *
 * settings: { enabled, send_days:[0..6] (الأحد=0), send_hour:0..23, recipients:[],
 *             max_recipients, max_per_week, manual_daily_cap, scope:[] , skip_if_empty }
 * log:      [{ sent_at, kind:'scheduled'|'manual'|'test', status:'sent'|'skipped'|'failed' }]
 */

const HOUR = 3600000, DAY = 24 * HOUR;
const TZ = 3 * HOUR;
export const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const LIMITS = { recipients: 50, perWeek: 7, manualDaily: 10 };
export const DEFAULTS = {
  enabled: false, send_days: [0], send_hour: 7, recipients: [],
  max_recipients: 15, max_per_week: 1, manual_daily_cap: 3, scope: [], skip_if_empty: true
};

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/;

/* اليوم والساعة بتوقيت الرياض */
export function riyadh(now = Date.now()) {
  const d = new Date(now + TZ);
  return { dow: d.getUTCDay(), hour: d.getUTCHours(), date: d.toISOString().slice(0, 10) };
}

/* قائمة المستلمين من نص حر (سطر أو فاصلة لكل بريد): مرتبة بلا تكرار */
export function parseRecipients(text) {
  const seen = new Set(), ok = [], bad = [];
  for (const raw of String(text || '').split(/[\s,;،؛]+/)) {
    const e = raw.trim().toLowerCase();
    if (!e || seen.has(e)) continue;
    seen.add(e);
    (EMAIL.test(e) ? ok : bad).push(e);
  }
  return { ok, bad };
}

const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

/* تحقق الإعدادات قبل الحفظ؛ يعيد رسالة عربية أو null */
export function validateSettings(s) {
  if (!Array.isArray(s.send_days) || !s.send_days.length) return 'اختر يوماً واحداً على الأقل للإرسال';
  if (!s.send_days.every(d => int(d, 0, 6))) return 'أيام الإرسال غير صالحة';
  if (!int(s.send_hour, 0, 23)) return 'ساعة الإرسال بين 0 و23';
  if (!int(s.max_recipients, 1, LIMITS.recipients)) return `الحد الأعلى للمستلمين بين 1 و${LIMITS.recipients}`;
  if (!int(s.max_per_week, 1, LIMITS.perWeek)) return `عدد الرسائل في الأسبوع بين 1 و${LIMITS.perWeek}`;
  if (!int(s.manual_daily_cap, 0, LIMITS.manualDaily)) return `الإرسال اليدوي في اليوم بين 0 و${LIMITS.manualDaily}`;
  const r = s.recipients || [];
  if (r.some(e => !EMAIL.test(e))) return 'في قائمة المستلمين بريد غير صالح';
  if (r.length > s.max_recipients) return `المستلمون ${r.length} والحد المسموح ${s.max_recipients}`;
  if (s.enabled && !r.length) return 'أضف مستلماً واحداً على الأقل قبل التشغيل';
  if (s.enabled && s.send_days.length > s.max_per_week) return `اخترت ${s.send_days.length === 2 ? 'يومين' : s.send_days.length + ' أيام'} والحد ${s.max_per_week === 1 ? 'رسالة واحدة' : s.max_per_week === 2 ? 'رسالتان' : s.max_per_week + ' رسائل'} في الأسبوع. ارفع الحد أو قلّل الأيام`;
  return null;
}

const sentSince = (log, kinds, since) => (log || []).filter(l =>
  l.status === 'sent' && kinds.includes(l.kind) && Date.parse(l.sent_at) >= since).length;

/* قرار الإرسال المجدول عند تشغيل المؤقت (كل ساعة) */
export function shouldSend(s, log, now = Date.now()) {
  if (!s?.enabled) return { send: false, reason: 'متوقف' };
  if (!(s.recipients || []).length) return { send: false, reason: 'لا مستلمين' };
  const r = riyadh(now);
  if (!(s.send_days || []).includes(r.dow) || r.hour !== s.send_hour) return { send: false, reason: 'ليس موعد الإرسال' };
  if (sentSince(log, ['scheduled'], now - 20 * HOUR) > 0) return { send: false, reason: 'أُرسل اليوم' };
  if (sentSince(log, ['scheduled'], now - 7 * DAY + HOUR) >= s.max_per_week) return { send: false, reason: 'بلغ حد الأسبوع' };
  return { send: true, reason: '' };
}

/* الإرسال اليدوي (تجريبي أو الآن) ضمن الحد اليومي */
export function manualAllowed(s, log, now = Date.now()) {
  const used = sentSince(log, ['manual', 'test'], now - DAY);
  const cap = s?.manual_daily_cap ?? DEFAULTS.manual_daily_cap;
  return { ok: used < cap, used, cap };
}

/* موعد الإرسال القادم (طابع زمني) أو null إن كان متوقفاً */
export function nextSend(s, now = Date.now()) {
  if (!s?.enabled || !(s.send_days || []).length) return null;
  const base = new Date(now + TZ);
  for (let i = 0; i < 8; i++) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + i, s.send_hour));
    if (s.send_days.includes(d.getUTCDay()) && d.getTime() - TZ > now) return d.getTime() - TZ;
  }
  return null;
}

/* وصف الحالة بجملة واحدة للواجهة */
export function statusLine(s, now = Date.now()) {
  if (!s?.enabled) return 'متوقف. لن يُرسل شيء حتى تشغّله.';
  const t = nextSend(s, now);
  if (!t) return 'مفعّل بلا موعد صالح.';
  const r = riyadh(t);
  const h = s.send_hour;
  const hh = `${h % 12 || 12}:00 ${h < 12 ? 'صباحاً' : 'مساءً'}`;
  const n = (s.recipients || []).length;
  return `مفعّل. الإرسال القادم ${DAY_NAMES[r.dow]} ${hh} إلى ${n === 1 ? 'مستلم واحد' : n === 2 ? 'مستلمَين' : n + (n <= 10 ? ' مستلمين' : ' مستلماً')}.`;
}
