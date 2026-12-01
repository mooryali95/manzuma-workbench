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
  /* v6.62: المُبطَل والمُصحَّح (له قرار لاحق يصحّحه) خارج المتابعة، فلا يُعدّ التكليف مرتين */
  const { supersededBy } = supersedeMap(decisions || []);
  return (decisions || [])
    .filter(d => d.action && !d.action_done_at && !d.voided_at && !supersededBy.has(String(d.id)))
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
  decisions = decisions.filter(d => !d.voided_at);   /* v6.62 */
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

/* ─── v6.62 (RC-04): ثبات القرار ───────────────────────────────── */

/* G-07: مجلس المبادرة كما يشتقه wb_decision_council في القاعدة:
   محفظة التجاوز، ثم المفهوم (مجلسه أو مجلس محفظته)، ثم العنصر الأب.
   يعيد null إن تعذّر، ولا يرجع إلى مجلس افتراضي أبداً. */
export function deriveCouncil(itemId, { items = [], portfolios = [], concepts = [] } = {}) {
  const byId = (arr) => new Map(arr.map(r => [String(r.id), r]));
  const I = byId(items), P = byId(portfolios), C = byId(concepts);
  let cur = itemId == null ? null : String(itemId);
  const seen = new Set();
  while (cur && !seen.has(cur) && seen.size < 12) {
    seen.add(cur);
    const it = I.get(cur);
    if (!it) return null;
    const pf = it.portfolio_override_id != null ? P.get(String(it.portfolio_override_id)) : null;
    if (pf?.council_id) return pf.council_id;
    const c = it.parent_id != null ? C.get(String(it.parent_id)) : null;
    if (c) {
      const cc = c.council_id || (c.portfolio_id != null ? P.get(String(c.portfolio_id))?.council_id : null);
      if (cc) return cc;
    }
    cur = it.parent_item_id != null ? String(it.parent_item_id) : null;
  }
  return null;
}

/* G-02: سلسلة التصحيح. لكل قرار: ما صحّحه (supersedes) وما صحّحه لاحقاً (supersededBy) */
export function supersedeMap(decisions) {
  const byId = new Map((decisions || []).map(d => [String(d.id), d]));
  const by = new Map();
  for (const d of decisions || []) {
    if (d.supersedes_id != null && !d.voided_at) by.set(String(d.supersedes_id), d);
  }
  return { byId, supersededBy: by };
}

/* حالة عرض القرار: voided · superseded · current، مع نص عربي قصير */
export function decisionStatus(d, decisions) {
  if (d?.voided_at) return { state: 'voided', label: d.void_reason ? `أُبطل: ${d.void_reason}` : 'أُبطل' };
  const { supersededBy } = supersedeMap(decisions);
  const nx = supersededBy.get(String(d?.id));
  if (nx) return { state: 'superseded', label: `صُحّح بقرار ${String(nx.decided_at || '').slice(0, 10)}`, by: nx };
  return { state: 'current', label: '' };
}

/* سلسلة القرار من الأقدم إلى الأحدث (للعرض)، آمنة من الحلقات */
export function supersedeChain(decisions, id) {
  const { byId, supersededBy } = supersedeMap(decisions);
  let head = byId.get(String(id));
  if (!head) return [];
  const seen = new Set();
  while (head.supersedes_id != null && byId.has(String(head.supersedes_id)) && !seen.has(String(head.id))) {
    seen.add(String(head.id));
    head = byId.get(String(head.supersedes_id));
  }
  const out = [];
  const seen2 = new Set();
  for (let d = head; d && !seen2.has(String(d.id)); d = supersededBy.get(String(d.id))) {
    seen2.add(String(d.id)); out.push(d);
  }
  return out;
}

/* G-01: هل يحاول نموذج التعديل تفريغ قرار منتظر؟ (الحسم يمر بنافذة القرار فقط) */
export function clearsPendingDecision(before, after) {
  return !!String(before || '').trim() && !String(after || '').trim();
}
