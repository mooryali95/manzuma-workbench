/**
 * components/work-verdict.js (P1a «العمل المتأخر يشرح نفسه»)
 * شارة الحكم الواحدة وسببها بسطر لصفحة العمل (في الوضعين) ودرج «القيادة»، من verdictReason (health-model)
 * التي يأخذ منها الطابور سطره. ومعها «الخطوة التالية» للمتأخر، وحال المنجز، وصفحة العمل المؤرشف أو المحذوف.
 */
import { nameText as nm } from '../terms.js';
import { verdictReason, plannerDelay, isDone, HEALTH_LABEL } from '../health-model.js';
import { healthBucket } from '../lenses-model.js';
import { KIND } from '../item-model.js';
import { isCancelled } from '../close-model.js';
import { dualDate, riyadhDay, riyadhToday } from '../dates.js';
import { agoDays } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const S = (v) => (v == null ? '' : String(v));
/* الملغى خارج العدّ كالمنجز لكنه ليس إنجازاً: شارة محايدة بلا ✓ ولا 100% */
export const doneState = (raw) => !raw || !isDone(raw) ? null : isCancelled(raw) && !raw.closed_at
  ? { key: 'cancelled', label: 'ملغى', chip: 'other', line: 'أُلغي، فهو خارج العدّ والمتابعة' }
  : { key: 'done', label: 'منجز ✓', chip: 'on_track', line: closedLine(raw) };
export const closedLine = (raw) => (raw?.closed_at ? `أُغلق في ${dualDate(riyadhDay(raw.closed_at))}` : 'مكتمل، ولم يُغلق رسمياً بعد');

/* الشارة والسبب: «متأخر» · «متأخر 5 أيام: مرحلة «…» لم تكتمل»؛ والمنجز بلا حكم تأخر */
export function workVerdictHtml(store, raw, { today = riyadhToday(), tag = 'p', short = false } = {}) {
  if (!raw) return '';
  const d = doneState(raw);
  if (d) return `<${tag} class="wv" data-work-verdict="${d.key}"><span class="ln-h-chip" data-h="${d.chip}">${esc(d.label)}</span> <span class="wv-why">${esc(d.line)}</span></${tag}>`;
  const r = verdictReason(store, raw, today), why = short ? shortWhy(r) : r.text;
  return `<${tag} class="wv" data-work-verdict="${attr(r.verdict)}"><span class="ln-h-chip" data-h="${attr(healthBucket(r.verdict))}">${esc(HEALTH_LABEL[r.verdict] || r.label)}</span>${
    why ? ` <span class="wv-why" data-verdict-reason>${esc(why)}</span>` : ''}</${tag}>`;
}
/* P3: ترويسة المنتج والمبادرة: ما تسمّيه قائمة «المتأخر» تحتها لا يُعاد هنا */
const shortWhy = (r) => (r.ended != null ? `انتهى موعد خطته قبل ${agoDays(r.ended)}` : ['late', 'phase'].includes(r.kind) ? '' : r.body || r.text);
/* P3: تأخر المخطِّط لعمل تحكمه خطته العامة: سطر مستقل لا يدخل العدّ، أو ''. يقود إلى أسماء المتأخر في «نظرة»، وإلى الخطة إن لم يفت فيها موعد؛ go=planner يوصل إلى الموضع نفسه من أي صفحة */
export function plannerLineHtml(store, raw, { today = riyadhToday(), href = '' } = {}) {
  const d = plannerDelay(store, raw, today);
  if (!d?.text) return '';
  return `<a class="wv-plan" data-planner-line href="${attr(href || `#item?id=${encodeURIComponent(S(raw.id))}${d.late.length ? '' : '&tab=plan'}&go=planner`)}">${esc(d.text)}</a>`;
}

/* الخطوة التالية للمتأخر: تعالج التأخير قبل أي اقتراح آخر. '' لغير المتأخر */
export function lateNextHtml(store, raw, today = riyadhToday()) {
  if (!raw || isDone(raw)) return '';
  const r = verdictReason(store, raw, today);
  if (r.verdict !== 'late') return '';
  const x = r.worst;
  const todo = x ? `${x.milestone ? 'حقّق معلم' : 'أكمل مرحلة'}${x.name ? ` «${nm(x.name)}»` : ` فات ${x.milestone ? 'موعده' : 'موعدها'}`} أو حدّث ${x.milestone ? 'موعده' : 'موعدها'} إن تغيّر.` : 'راجع المهام المتأخرة في خطته أو حدّث مواعيدها.';
  return `<div class="it-next" data-next="late"><b>الخطوة التالية</b><span>${esc(todo)}</span>
    <span class="it-next-acts"><a class="btn sm primary" href="#item?id=${attr(encodeURIComponent(S(raw.id)))}&tab=plan">افتح الخطة</a></span></div>`;
}

/* العمل خارج القوائم الحية: مؤرشف (بنفسه أو بأبيه) أو في المحذوفات ← { raw, kind, state } أو null إن لم يوجد أصلاً */
export function findGone(store, id) {
  const full = store?.full || {};
  for (const [kind, K] of Object.entries(KIND)) {
    const raw = (full[K.table] || []).find(r => S(r.id) === S(id));
    if (!raw) continue;
    if (raw.deleted_at) return trashed(raw, kind);
    const st = store.life?.status?.(K.table, raw);
    if (st === 'archived') return { raw, kind, state: 'archived', own: raw.status === 'archived' || !!raw.archived_at };
    return { raw, kind, state: 'hidden' };
  }
  /* المحذوف يُنقل من جدوله إلى full.trash (sweepTrash والمحوّل السحابي) بوسم _tb */
  for (const t of full.trash || []) {
    const kind = Object.keys(KIND).find(k => KIND[k].table === t?._tb);
    if (kind && S(t.id) === S(id)) return trashed(t, kind);
  }
  return null;

  /* اسم المحذوف لمن يكتب في مجلسه وحده؛ وغيره يبقى له «غير موجود» كما كان، فلا يُكشف له ما لم يكن يراه */
  function trashed(raw, k) {
    return !store.canWriteItem || store.canWriteItem(raw) ? { raw, kind: k, state: 'deleted' } : null;
  }
}
/* صفحة «هذا العمل مؤرشف» بطريق إليه، بدل «غير موجود». canRestore: زر ورقة الإجراءات (الاسترجاع بمعاينته) */
export function goneHtml(g, { canRestore = false, canAdmin = true } = {}) {
  const K = KIND[g.kind], name = nm(g.raw.name || g.raw.name_ar || '');
  const del = g.state === 'deleted';
  /* v6_120: موحّد والسجل الباقي لا يُفتح لهذا المستخدم (وإلا حوّله الموجّه): لا اسم ولا استرجاع */
  if (!del && g.raw.unified_into) return `<div class="empty-state" data-work-gone="unified"><div class="icon" aria-hidden="true">📦</div>
    <div class="title">وُحّد هذا العمل في عمل آخر لا تصل إليه</div>
    <div class="desc">ما فيه من مهام وقرارات انتقل إليه.</div>
    <div class="wv-acts"><a class="btn ghost" href="#structure">← الأعمال</a></div></div>`;
  const why = del ? 'في المحذوفات، ويُستعاد خلال مدة الاحتفاظ.'
    : g.own ? `أُرشف${g.raw.archived_at ? ' في ' + dualDate(S(g.raw.archived_at).slice(0, 10)) : ''}، فهو خارج القوائم والأرقام ولم يُحذف.` : 'أحد آبائه (المجلس أو المحفظة أو المفهوم) مؤرشف، فهو خارج القوائم والأرقام ولم يُحذف.';
  return `<div class="empty-state" data-work-gone="${attr(g.state)}"><div class="icon" aria-hidden="true">${del ? '🗑' : '📦'}</div>
    <div class="title">${K.ar} «${esc(name)}» ${g.kind === 'initiative' ? (del ? 'محذوفة' : 'مؤرشفة') : (del ? 'محذوف' : 'مؤرشف')}</div>
    <div class="desc">${esc(why)}</div>
    <div class="wv-acts">
      ${canAdmin ? `<a class="btn primary" href="#admin?tab=archive&sub=${del ? 'trash' : 'archived'}" data-gone-open>${del ? 'افتح المحذوفات' : 'افتحه في الأرشيف'}</a>` : ''}
      ${canRestore && !del ? '<button type="button" class="btn" data-gone-restore>استرجعه…</button>' : ''}
      <a class="btn ghost" href="#structure">← الأعمال</a></div></div>`;
}
