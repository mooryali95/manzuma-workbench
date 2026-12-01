/**
 * decisions-model.js (v6.7)
 * طبقة حساب سجل القرارات والتكليفات — دوال نقية قابلة للاختبار
 * (tests/decisions-model.test.mjs).
 *
 * القرار: ما انتهى إليه المجلس في سؤال كان منتظراً على مبادرة.
 * التكليف: ما يترتب على القرار (ماذا، من، متى)، ويُتابَع حتى يُنجز.
 */

const DAY = 86400000;
export const DUE_SOON_DAYS = 3;

/* v6.58 (D-01): بداية يوم الرياض (UTC+3 بلا توقيت صيفي) لا يوم UTC؛ فعند 01:00 بالرياض
   يكون «اليوم» هو اليوم الجديد. مضمَّنة هنا لأن النسخة في _shared لا تصل إلى js/dates.js،
   وهي مطابقة لـ riyadhToday هناك (tests/riyadh-day.test.mjs). */
const RIYADH_MS = 3 * 3600000;
const dayStart = (now) => {
  const d = new Date((now instanceof Date ? now.getTime() : Number(now)) + RIYADH_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

/* حالة التكليف: none (بلا تكليف) · done · overdue · soon · open */
export function actionState(d, now = Date.now()) {
  if (!d?.action) return 'none';
  if (d.action_done_at) return 'done';
  if (!d.action_due) return 'open';
  const left = Math.round((Date.parse(d.action_due) - dayStart(now)) / DAY);
  if (left < 0) return 'overdue';
  if (left <= DUE_SOON_DAYS) return 'soon';
  return 'open';
}

/* الأيام المتبقية حتى الاستحقاق (سالبة إن تأخر)، أو null بلا تاريخ */
export function daysLeft(d, now = Date.now()) {
  if (!d?.action_due) return null;
  return Math.round((Date.parse(d.action_due) - dayStart(now)) / DAY);
}

/* صياغة الاستحقاق بالعربية */
export function dueAr(d, now = Date.now()) {
  const n = daysLeft(d, now);
  if (n === null) return 'بلا موعد';
  if (n === 0) return 'يستحق اليوم';
  if (n === 1) return 'يستحق غداً';
  if (n === -1) return 'متأخر يوماً واحداً';
  if (n < 0) return `متأخر ${-n} ${-n <= 10 ? 'أيام' : 'يوماً'}`;
  return `بعد ${n} ${n <= 10 ? 'أيام' : 'يوماً'}`;
}

/* التكليفات المفتوحة: المتأخرة أولاً، ثم الأقرب استحقاقاً، وما بلا موعد آخراً */
export function openActions(decisions, now = Date.now()) {
  return (decisions || [])
    .filter(d => d.action && !d.action_done_at)
    .map(d => ({ ...d, state: actionState(d, now), left: daysLeft(d, now) }))
    .sort((a, b) => (a.left ?? Infinity) - (b.left ?? Infinity)
      || String(a.decided_at || '').localeCompare(String(b.decided_at || '')));
}

/* سجل مبادرة واحدة: الأحدث أولاً */
export function historyOf(decisions, itemId) {
  return (decisions || []).filter(d => String(d.item_id) === String(itemId))
    .sort((a, b) => String(b.decided_at || '').localeCompare(String(a.decided_at || '')));
}

/* ملخص المتابعة لمستوى في المدار */
export function followUp(decisions, itemIds, now = Date.now()) {
  const ids = itemIds ? new Set([...itemIds].map(String)) : null;
  const scoped = ids ? (decisions || []).filter(d => ids.has(String(d.item_id))) : (decisions || []);
  const open = openActions(scoped, now);
  return {
    open,
    overdue: open.filter(a => a.state === 'overdue').length,
    soon: open.filter(a => a.state === 'soon').length
  };
}

/* تحقق مدخلات اتخاذ القرار؛ يعيد رسالة الخطأ أو null */
export function validateDecision({ outcome, action, owner, due } = {}) {
  if (!String(outcome || '').trim()) return 'اكتب ما انتهى إليه القرار';
  if (String(outcome).trim().length > 500) return 'نص القرار أطول من 500 حرف';
  const hasAction = !!String(action || '').trim();
  if (!hasAction && (String(owner || '').trim() || due)) return 'حدّد التكليف قبل المسؤول والموعد';
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return 'تاريخ الاستحقاق غير صالح';
  return null;
}

/* محضر الاجتماع نصاً عادياً (للنسخ أو الإرسال) */
export function minutesText({ title, date, decisions = [], names = new Map(), followed = [] }) {
  const lines = [`محضر ${title}`, `التاريخ: ${date}`, ''];
  if (decisions.length) {
    lines.push(`القرارات (${decisions.length})`);
    decisions.forEach((d, i) => {
      const nm = names.get(String(d.item_id)) || '';
      lines.push(`${i + 1}. ${nm ? nm + ': ' : ''}${d.outcome}`);
      if (d.question) lines.push(`   السؤال: ${d.question}`);
      if (d.action) {
        const who = d.action_owner ? ` · المسؤول: ${d.action_owner}` : '';
        const when = d.action_due ? ` · الموعد: ${d.action_due}` : '';
        lines.push(`   التكليف: ${d.action}${who}${when}`);
      }
    });
  } else {
    lines.push('لم تُتخذ قرارات في هذا الاجتماع.');
  }
  if (followed.length) {
    lines.push('', `تكليفات أُنجزت في الاجتماع (${followed.length})`);
    followed.forEach((d, i) => lines.push(`${i + 1}. ${d.action}${d.action_owner ? ` (${d.action_owner})` : ''}`));
  }
  return lines.join('\n');
}
