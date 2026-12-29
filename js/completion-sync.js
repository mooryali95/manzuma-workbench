/**
 * completion-sync.js (T4 «اطلب الإكمال»)
 * مهمة الإكمال تُشتق من حال المجلس الآن، لا من نسخة محفوظة. القاعدة واحدة بعد كل حفظ و«تراجع» وعند فتح صفحة المجلس:
 *  • لا ينقصه شيء ← تُغلق. ينقصه شيء ← نصها ما ينقصه، وما أغلقته المنصة (هنا أو بمشغّل المقاعد) في هذه الجلسة يُفتح من جديد.
 *  • ما أنجزه شخص بيده لا يُفتح. والنص الذي قد يكون عدّله شخص لا يُستبدل ولا يُغلق هنا (isMachineCompletion)، ولا يُنقض إغلاق صحيح له.
 *  • مفتاح المشغّل (seat_gap_id) يبقى على مهمة المقاعد وحدها، فلا يغلقها والمتطلبات ناقصة.
 * لا تُعدَّل هنا إلا مهمة كتبتُها أنا. إن أكمل المجلسَ غيرُ كاتبها بقيت كما هي حتى يفتح كاتبها صفحة المجلس؛
 *  وما أغلقه المشغّل بحفظ من جلسة أخرى لا يُعرف عن إنجاز اليد، فيبقى مغلقاً وإن أُضيف متطلب بعد إنشاء المهمة.
 */
import { councilCard, completionItems, completionTaskTitle, isMachineCompletion } from './council-card-model.js';
import { seatsOn, autoClosed } from './seats-model.js';
import { reqsOn } from './reqs-model.js';
import { toastSuccess } from './components/toast.js';
import { riyadhToday } from './dates.js';
import { writtenTasks } from './task-core.js';

const S = (v) => (v == null ? '' : String(v));
const RETRY = 60000, CLOSED = 'أُغلقت مهمة الإكمال';
const failed = new Map();   /* المهمة ← وقت آخر فشل: إعادة الرسم بعد الفشل لا تعيد المحاولة في حلقة */

/* تعيد ما يُضاف إلى الرسالة: '' أو «أُغلقت…» أو «أُعيد فتح…». was: عناوين متطلبات تغيّرت في هذا الحفظ (نص المهمة ما زال يذكرها) */
export async function reconcileCompletion(store, council, { was = [] } = {}) {
  const id = S(council?.id), full = store?.full;
  if (!id || !store.tasksEnabled || store.online === false) return '';
  const mine = writtenTasks(store).filter(t => t.link_level === 'council' && S(t.link_id) === id && /^أكمل مجلس «/.test(S(t.title)));
  const open = mine.filter(t => !t.done);
  for (const t of open) autoClosed.delete(S(t.id));
  /* واحدة تكفي: آخر ما أغلقته المنصة، وإن لم تبقَ مفتوحة غيرها */
  const back = open.length ? null : [...autoClosed.keys()].reverse().map(x => mine.find(t => S(t.id) === x)).find(Boolean);
  if (!open.length && !back) return '';
  const now = (full.councils || []).find(c => S(c.id) === id) || council;
  const card = councilCard(full, now, { today: riyadhToday(), seatsOn: seatsOn(store), reqsOn: reqsOn(store) });
  const items = completionItems(card), title = completionTaskTitle(card);
  let note = '';
  if (back && items.empty && !autoClosed.get(S(back.id))) { autoClosed.set(S(back.id), true); return CLOSED; }   /* أغلقها المشغّل بحق: تُقال مرة */
  for (const t of back ? (items.empty ? [] : [back]) : open) {
    const machine = isMachineCompletion(t.title, full, now, was);
    if ((!machine && !t.done) || Date.now() - (failed.get(S(t.id)) || 0) < RETRY) continue;
    const patch = {};
    if (items.empty) Object.assign(patch, { done: true, done_at: new Date().toISOString() });
    else {
      const key = full.features?.governance && machine && items.seats.length && !items.reqs.length
        && !(full.tasks || []).some(x => !x.done && S(x.id) !== S(t.id) && S(x.seat_gap_id) === id) ? id : null;
      if (machine && t.title !== title) patch.title = title;
      if (S(t.seat_gap_id) !== S(key)) patch.seat_gap_id = key;
      if (t.done) Object.assign(patch, { done: false, done_at: null });
    }
    if (!Object.keys(patch).length) continue;
    try {
      await store.taskUpdate(t.id, patch);
      failed.delete(S(t.id));
      if (patch.done) { autoClosed.set(S(t.id), true); note = CLOSED; }
      else if (patch.done === false) { autoClosed.delete(S(t.id)); note = 'أُعيد فتح مهمة الإكمال بما بقي'; }
    } catch (e) { failed.set(S(t.id), Date.now()); console.warn('completion task', e); }   /* الحفظ نفسه تم؛ والمهمة تُضبط لاحقاً */
  }
  return note;
}
/* لاحقة رسالة الحفظ */
export const completionNote = async (store, council, opts) => { const n = await reconcileCompletion(store, council, opts); return n && ` · ${n}`; };
/* بعد «تراجع» وعند فتح الصفحة: رسالة مستقلة إن أُغلقت أو فُتحت */
export const syncCompletion = async (store, council, opts) => { const n = await reconcileCompletion(store, council, opts); if (n) toastSuccess(n); return n; };
