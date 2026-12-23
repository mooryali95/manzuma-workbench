/**
 * completion-sync.js (T4 «اطلب الإكمال»)
 * مهمة الإكمال تتبع المجلس: كل حفظ لمقعد أو متطلب يحدّث نصها بما بقي، ويغلقها حين يكتمل كل ما تذكره (المقاعد والمتطلبات معاً).
 *  • النص الذي عدّله شخص لا يُمس (isMachineCompletion): لا تحديث ولا إغلاق، ولو أغلقه مشغّل المقاعد أُعيد مفتوحاً.
 *  • مشغّل قاعدة البيانات يغلق مهمة المقاعد وحدها (seat_gap_id)، فيبقى المفتاح عليها فقط ما دامت بلا متطلبات.
 *  • «تراجع» الحفظ يعيد المهمة معه، ما لم تتغير بعده.
 */
import { councilCard, completionItems, completionTaskTitle, isCompletionTask, isMachineCompletion } from './council-card-model.js';
import { seatsOn } from './seats-model.js';
import { reqsOn } from './reqs-model.js';
import { riyadhToday } from './dates.js';

const S = (v) => (v == null ? '' : String(v));
const NONE = { note: '', undo: async () => {} };
const find = (store, id) => (store.full?.tasks || []).find(t => S(t.id) === S(id) && !t.deleted_at) || null;

/* تُستدعى قبل الحفظ، والدالة التي تعيدها بعده: { note, undo } */
export function trackCompletion(store, council) {
  const id = S(council?.id);
  if (!id || !store?.tasksEnabled) return async () => NONE;
  const mine = (store.full?.tasks || []).filter(t => /^أكمل مجلس «/.test(S(t.title)) && isCompletionTask(t, { id })).map(t => ({ ...t, machine: isMachineCompletion(t.title, store.full, council) }));
  const open = mine.filter(t => t.machine), byHand = mine.filter(t => !t.machine && t.seat_gap_id);
  if (!open.length && !byHand.length) return async () => NONE;
  return async () => {
    /* نص عدّله شخص وأغلقه مشغّل المقاعد: يُفتح ويُفصل عن المشغّل */
    for (const was of byHand) if (find(store, was.id)?.done) await store.taskUpdate(was.id, { done: false, done_at: null, seat_gap_id: null }).catch(e => console.warn('completion task', e));
    if (!open.length) return NONE;
    const now = (store.full.councils || []).find(c => S(c.id) === id) || council;
    const card = councilCard(store.full, now, { today: riyadhToday(), seatsOn: seatsOn(store), reqsOn: reqsOn(store) });
    const items = completionItems(card), title = completionTaskTitle(card), back = [];
    let closed = false;
    const seatOnly = !!store.full.features?.governance && items.seats.length > 0 && !items.reqs.length;
    for (const was of open) {
      const cur = find(store, was.id);
      if (!cur) continue;
      const restore = (patch) => async () => {
        const t = find(store, was.id);
        if (t && Object.keys(patch).every(k => k === 'done_at' || S(t[k]) === S(patch[k]))) await store.taskUpdate(was.id, Object.fromEntries(Object.keys(patch).map(k => [k, was[k] ?? (k === 'done' ? false : null)])));
      };
      if (cur.done) { closed = true; back.push(restore({ done: true, done_at: null })); continue; }   /* أغلقها مشغّل المقاعد */
      const patch = items.empty ? { done: true, done_at: new Date().toISOString() } : { title };
      if (!items.empty) {
        const taken = (store.full.tasks || []).some(t => !t.done && S(t.id) !== S(was.id) && S(t.seat_gap_id) === id);
        const key = seatOnly && !taken ? id : null;
        if (S(cur.seat_gap_id) !== S(key)) patch.seat_gap_id = key;
        if (cur.title === title && !('seat_gap_id' in patch)) continue;
      }
      try { await store.taskUpdate(was.id, patch); if (items.empty) closed = true; back.push(restore(patch)); }
      catch (e) { console.warn('completion task', e); }   /* حُفظ المقعد أو المتطلب؛ والمهمة تُحدَّث في الحفظ التالي أو بزر «حدّث مهمة الإكمال» */
    }
    return { note: closed ? ' · أُغلقت مهمة الإكمال' : '', undo: async () => { for (const f of back.reverse()) await f(); } };
  };
}
