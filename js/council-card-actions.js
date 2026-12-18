/**
 * council-card-actions.js (Q4 «بطاقة المجلس الموحدة»)
 * أفعال البطاقة: «اطلب الإكمال» (مهمة واحدة بالمقاعد والمتطلبات الناقصة، بمعاينة و«تراجع») و«جدولة» الاجتماع القادم.
 * الصلاحية من canEditSeats (الكتابة في المجلس)، ودون اتصال تُرفض (assertOnline) كالمقاعد والمتطلبات.
 */
import { canEditSeats } from './seats-actions.js';
import { completionItems, completionTaskTitle, meetingTitle, isMeetingTask, isCompletionTask } from './council-card-model.js';
import { confirmDiff } from './components/impact-dialog.js';
import { openForm } from './components/modal.js';
import { offerUndo } from './components/undo.js';
import { toastError, toastSuccess } from './components/toast.js';
import { dualDate, riyadhToday } from './dates.js';

export const canActOn = (store, council) => !!store?.tasksEnabled && canEditSeats(store, council);

/* «اطلب الإكمال»: معاينة ثم مهمة واحدة على المجلس؛ المفتوحة من قبل لا تتكرر */
export async function requestCardCompletion(store, card, { after } = {}) {
  const council = card?.council;
  if (!store.tasksEnabled) { toastError('المهام غير مفعّلة'); return null; }
  if (!canEditSeats(store, council)) { toastError('لا تملك صلاحية الكتابة في هذا المجلس'); return null; }
  const items = completionItems(card);
  if (items.empty) { toastSuccess('المجلس مكتمل'); return null; }
  if (store.online === false) { toastError('دون اتصال: «اطلب الإكمال» يحتاج الاتصال'); return null; }
  const title = completionTaskTitle(card);
  /* المفتوحة من قبل (بالمفتاح الثابت): يُحدَّث عنوانها بالنواقص الحالية بـ«تراجع»، ولا تُنشأ ثانية */
  const open = (store.full.tasks || []).find(t => isCompletionTask(t, card));
  if (open) {
    if (open.title === title) { toastSuccess('توجد مهمة إكمال مفتوحة بالفعل'); return open; }
    try {
      store.assertOnline?.('مهمة إكمال المجلس');
      const before = open.title;
      await store.taskUpdate(open.id, { title });
      offerUndo('حُدّثت مهمة «أكمل المجلس» بالنواقص الحالية', () => store.taskUpdate(open.id, { title: before }), after);
      after?.();
      return open;
    } catch (e) { toastError('تعذّر تحديث المهمة: ' + (e?.message || e)); return null; }
  }
  const ok = await confirmDiff({
    title: `اطلب إكمال «${card.name}»`, confirmLabel: 'أنشئ المهمة',
    summary: 'ستُنشأ مهمة واحدة على المجلس بما ينقصه:',
    items: [
      ...(items.seats.length ? [{ head: `المقاعد (${items.seats.length})`, plus: items.seats }] : []),
      ...(items.reqs.length ? [{ head: `المتطلبات (${items.reqs.length})`, plus: items.reqs }] : [])
    ],
    note: 'تُلغى بـ«تراجع» بعد الإنشاء.'
  });
  if (!ok) return null;
  try {
    store.assertOnline?.('مهمة إكمال المجلس');
    const tracked = store.full.features?.governance && card.seats && !card.seats.complete
      && !(store.full.tasks || []).some(t => !t.done && !t.deleted_at && t.seat_gap_id === String(council.id));
    const row = await store.taskCreate({ ...(tracked ? { seat_gap_id: String(council.id) } : {}),
      title, link_level: 'council', link_id: String(council.id), assignee: null, due_date: null });
    if (!row) return null;
    offerUndo('أُنشئت مهمة «أكمل المجلس»', () => store.taskRemove(row.id), after);
    after?.();
    return row;
  } catch (e) { toastError('تعذّر إنشاء المهمة: ' + (e?.message || e)); return null; }
}

/* «جدولة»: تاريخ الاجتماع القادم مهمةً على المجلس (يُستبدل الموعد المفتوح السابق) */
export function scheduleMeeting(store, card, { after } = {}) {
  const council = card?.council;
  if (!canActOn(store, council)) { toastError('لا تملك صلاحية الجدولة في هذا المجلس'); return; }
  if (store.online === false) { toastError('دون اتصال: الجدولة تحتاج الاتصال'); return; }
  openForm({
    title: `جدولة اجتماع «${card.name}»`, confirmLabel: 'اعتمد الموعد',
    fields: [{ name: 'date', label: 'تاريخ الاجتماع', type: 'date', required: true, value: card.meeting?.date || '' }],
    confirm: async (d) => {
      const date = String(d.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
      if (date < riyadhToday()) { toastError('اختر اليوم أو تاريخاً بعده'); return false; }
      try {
        store.assertOnline?.('جدولة الاجتماع');
        const prev = (store.full.tasks || []).find(t => isMeetingTask(t, council.id) && !t.done);
        let undo;
        if (prev) {
          const before = prev.due_date ?? null;
          await store.taskUpdate(prev.id, { due_date: date });
          undo = () => store.taskUpdate(prev.id, { due_date: before });
        } else {
          const row = await store.taskCreate({ title: meetingTitle(council), link_level: 'council', link_id: String(council.id), due_date: date });
          if (!row) return false;
          undo = () => store.taskRemove(row.id);
        }
        await store.logAudit?.({ action: 'council_meeting', entity_type: 'council', entity_id: String(council.id),
          summary_ar: `جدولة اجتماع «${card.name}»: ${date}` });
        offerUndo(`اجتماع «${card.name}»: ${dualDate(date)}`, undo, after);
        after?.();
      } catch (e) { toastError('تعذّرت الجدولة: ' + (e?.message || e)); return false; }
    }
  });
}
