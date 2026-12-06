/**
 * trend-model.js  (Lane M، بند X3 في خارطة الطريق)
 * اتجاه أسبوعي لكل خانة في «لوحة المؤشرات»: القيمة الآن مقابل قيمتها قبل سبعة أيام.
 * دوال نقية بلا DOM ولا شبكة (tests/trend-model.test.mjs): تعمل على الصفوف الموجودة في المخزن فقط.
 *
 * مبدأ الأمانة: لكل صف نسأل «هل كان داخل المؤشر قبل أسبوع؟» والجواب true | false | null (لا نعرف).
 * يكفي null واحد ليصبح الرقم السابق null فلا يُرسم سهم؛ لا تخمين.
 *  • الصف الذي لم يتغيّر منذ أسبوع (updated_at ≤ قبل أسبوع) حالته يومها هي حالته الآن.
 *  • الصف المُنشأ بعد بداية الأسبوع لم يكن موجوداً ← false.
 *  • بداية «الأحمر» تُقرأ من red_since (يختمه مشغّل v6_70)، وبداية القرار من orbit_decision_at
 *    (يختمه مشغّل v6_3، وهو المرجع نفسه لعمر القرار في المدار).
 *  • صف تغيّر خلال الأسبوع وليس في المؤشر الآن ← null (ربما كان فيه ثم خرج، ولا سجل لذلك هنا).
 *  • «متأخر» و«معرّض للخطر» حكمان مركّبان من الخطة والمراحل بلا تاريخ محفوظ ← لا سهم دائماً.
 */

import { isRedOpen } from './finance-model.js';

export const WEEK_MS = 7 * 864e5;

/* دلالة الاتجاه لكل مؤشر: 'down' يعني أن النقص تحسّن. مؤشر غير مذكور لا يُشتق له سابق */
export const TREND_GOOD = { late: 'down', at_risk: 'down', decisions: 'down', red: 'down', nomit: 'down' };

const ms = (v) => { if (!v) return null; const t = Date.parse(v); return Number.isFinite(t) ? t : null; };
const createdAfter = (r, w) => { const c = ms(r?.created_at); return c !== null && c > w; };
const unchangedSince = (r, w) => { const u = ms(r?.updated_at); return u !== null && u <= w; };

/* هل كان الخطر أحمر مفتوحاً قبل أسبوع؟ */
export function wasRed(r, weekAgo) {
  if (!r) return false;
  if (createdAfter(r, weekAgo)) return false;
  if (r.deleted_at) { const d = ms(r.deleted_at); if (d !== null && d <= weekAgo) return false; return null; }
  if (isRedOpen(r)) {
    const since = ms(r.red_since);
    if (since === null) return unchangedSince(r, weekAgo) ? true : null;
    return since <= weekAgo;
  }
  return unchangedSince(r, weekAgo) ? false : null;
}

/* هل كان أحمر بلا معالجة قبل أسبوع؟ نص المعالجة لا تاريخ له: يُعرف فقط إن لم يتغيّر الصف */
export function wasNomit(r, weekAgo) {
  const red = wasRed(r, weekAgo);
  if (red !== true) return red;
  if (!unchangedSince(r, weekAgo)) return null;
  return !String(r.mitigation || '').trim();
}

/* هل كان قرار العمل منتظراً قبل أسبوع؟ raw صفّ العمل */
export function wasDecisionPending(raw, weekAgo) {
  if (!raw) return false;
  if (createdAfter(raw, weekAgo)) return false;
  const pending = !!String(raw.orbit_decision || '').trim();
  if (pending) {
    const at = ms(raw.orbit_decision_at);
    if (at !== null) return at <= weekAgo;
    return unchangedSince(raw, weekAgo) ? true : null;
  }
  return unchangedSince(raw, weekAgo) ? false : null;
}

/* عدد سابق من صفوف وسؤال لكل صف؛ null إن تعذّر أي صف */
export function countWas(rows, was, weekAgo) {
  let n = 0;
  for (const r of rows || []) {
    const v = was(r, weekAgo);
    if (v === null || v === undefined) return null;
    if (v) n++;
  }
  return n;
}

/* { dir: 'up'|'down'|'flat', delta, prev, tone: 'better'|'worse'|'same', text } أو null بلا بيانات */
export function dashTrend(key, cur, prev) {
  const good = TREND_GOOD[key];
  if (!good || prev === null || prev === undefined || !Number.isFinite(prev) || !Number.isFinite(cur)) return null;
  const delta = cur - prev;
  const dir = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const tone = dir === 'flat' ? 'same' : dir === good ? 'better' : 'worse';
  return { dir, delta, prev, tone, text: trendText(delta) };
}

export function trendText(delta) {
  if (!delta) return '= كما الأسبوع الماضي';
  return (delta > 0 ? '↑ ' : '↓ ') + Math.abs(delta) + ' عن الأسبوع الماضي';
}

/* نص مقروء لقارئ الشاشة يحمل الحكم أيضاً */
export function trendA11y(t) {
  if (!t) return '';
  const verdict = t.tone === 'better' ? 'تحسّن' : t.tone === 'worse' ? 'تراجع' : 'بلا تغيّر';
  if (!t.delta) return 'بلا تغيّر عن الأسبوع الماضي';
  return `${t.delta > 0 ? 'زيادة' : 'نقص'} ${Math.abs(t.delta)} عن الأسبوع الماضي (${verdict})`;
}
