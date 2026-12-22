/**
 * council-card-actions.js (Q4 «بطاقة المجلس الموحدة»)
 * أفعال البطاقة: «اطلب الإكمال» (مهمة واحدة بالمقاعد والمتطلبات الناقصة، بمعاينة و«تراجع») و«جدولة» الاجتماع القادم.
 * الصلاحية من canEditSeats (الكتابة في المجلس)، ودون اتصال تُرفض (assertOnline) كالمقاعد والمتطلبات.
 */
import { canEditSeats } from './seats-actions.js';
import { councilCard, completionItems, completionTaskTitle, meetingTitle, isMeetingTask, isCompletionTask } from './council-card-model.js';
import { seatsOn } from './seats-model.js';
import { reqsOn } from './reqs-model.js';
import { personOptions } from './governance-model.js';
import { nameText as nm } from './terms.js';
import { count } from './ar.js';
import { confirmDiff } from './components/impact-dialog.js';
import { openForm } from './components/modal.js';
import { offerUndo } from './components/undo.js';
import { toastError, toastSuccess } from './components/toast.js';
import { dualDate, riyadhToday, addDays } from './dates.js';

export const canActOn = (store, council) => !!store?.tasksEnabled && canEditSeats(store, council);

/**
 * «اطلب الإكمال» الواحد (T4): بطاقة المجلس وصفحته والمقاعد والمتطلبات ومصفوفتها كلها من هنا.
 * معاينة بما ينقص كل مجلس مع المسؤول والموعد (اختياريان)، ثم مهمة واحدة لكل مجلس بـ«تراجع».
 * المفتوحة من قبل بأي صيغة (isCompletionTask) تُحدَّث بالنواقص الحالية ولا تتكرر؛ والمجلس الواحد يُحدَّث بلا معاينة.
 */
export async function requestCompletionFor(store, councils, { after } = {}) {
  if (!store.tasksEnabled) { toastError('المهام غير مفعّلة'); return null; }
  const mine = (councils || []).filter(c => canEditSeats(store, c));
  if (!mine.length) { toastError('لا تملك صلاحية الكتابة في هذا المجلس'); return null; }
  const today = riyadhToday();
  const plan = mine.map(c => councilCard(store.full, c, { today, seatsOn: seatsOn(store), reqsOn: reqsOn(store) }))
    .map(card => ({ card, items: completionItems(card), title: completionTaskTitle(card), open: (store.full.tasks || []).find(t => isCompletionTask(t, card)) || null }))
    .filter(p => !p.items.empty);
  if (!plan.length) { toastSuccess(mine.length === 1 ? 'المجلس مكتمل' : 'كل المجالس مكتملة'); return null; }
  if (store.online === false) { toastError('دون اتصال: «اطلب الإكمال» يحتاج الاتصال'); return null; }
  const todo = plan.filter(p => p.open?.title !== p.title);
  if (!todo.length) { toastSuccess('توجد مهمة إكمال مفتوحة بالفعل'); return plan[0].open; }
  const one = plan.length === 1 ? plan[0] : null;
  let who = {};
  if (!one?.open) {
    const fresh = todo.filter(p => !p.open), upd = todo.length - fresh.length;
    const gov = !!store.full.features?.governance;
    const ok = await confirmDiff({
      title: one ? `اطلب إكمال «${nm(one.card.name)}»` : `اطلب الإكمال (${todo.length})`, confirmLabel: one || todo.length === 1 ? 'أنشئ المهمة' : 'أنشئ المهام',
      summary: one ? 'ستُنشأ مهمة واحدة على المجلس بما ينقصه:' : `مهمة واحدة لكل مجلس بما ينقصه${upd ? `؛ و${upd} مفتوحة من قبل تُحدَّث` : ''}:`,
      items: one ? [
        ...(one.items.seats.length ? [{ head: `المقاعد (${one.items.seats.length})`, plus: one.items.seats }] : []),
        ...(one.items.reqs.length ? [{ head: `المتطلبات (${one.items.reqs.length})`, plus: one.items.reqs }] : [])
      ] : todo.map(p => ({ head: nm(p.card.name), plus: [...(p.items.seats.length ? [`المقاعد (${p.items.seats.length})`] : []), ...p.items.reqs] })),
      fields: [...(gov ? [{ name: 'person', label: 'المسؤول من الدليل (اختياري)', type: 'select', options: [{ value: '', label: 'دون ربط بفرد' }, ...personOptions(store.full)] }] : []),
        { name: 'assignee', label: 'المسؤول (اختياري)', placeholder: 'اسم أو جهة' },
        { name: 'due_date', label: 'الموعد', type: 'date', value: addDays(today, 14) }],
      note: 'تُلغى بـ«تراجع» بعد الإنشاء.'
    });
    if (!ok) return null;
    who = { ...(gov && ok.person ? { assignee_individual_id: ok.person } : {}), assignee: String(ok.assignee || '').trim() || null, due_date: ok.due_date || null };
  }
  const undo = [];
  let made = 0, last = null;
  const settle = () => {
    if (!undo.length) return;
    offerUndo(made ? (made === 1 && undo.length === 1 ? 'أُنشئت مهمة «أكمل المجلس»' : `أُنشئت ${count(made, 'task')} إكمال${undo.length > made ? ` وحُدّثت ${undo.length - made}` : ''}`)
      : undo.length === 1 ? 'حُدّثت مهمة «أكمل المجلس» بالنواقص الحالية' : `حُدّثت ${count(undo.length, 'task')} إكمال`,
    async () => { for (const f of [...undo].reverse()) await f(); }, after);
    after?.();
  };
  try {
    store.assertOnline?.('مهمة إكمال المجلس');
    for (const { card, items, title, open } of todo) {
      const cid = String(card.id);
      /* الإغلاق التلقائي باكتمال المقاعد (seat_gap_id) لمهمة المقاعد وحدها: ما فيه متطلبات لا يُغلق وهي ناقصة */
      const seatOnly = !!store.full.features?.governance && items.seats.length > 0 && !items.reqs.length;
      if (open) {
        const patch = { title, ...(open.seat_gap_id && !seatOnly ? { seat_gap_id: null } : {}) };
        const before = Object.fromEntries(Object.keys(patch).map(k => [k, open[k] ?? null]));
        await store.taskUpdate(open.id, patch);
        undo.push(() => store.taskUpdate(open.id, before));
        last = open;
      } else {
        const row = await store.taskCreate({ ...(seatOnly ? { seat_gap_id: cid } : {}), title, link_level: 'council', link_id: cid, ...who });
        if (!row) continue;
        made++; last = row;
        undo.push(() => store.taskRemove(row.id));
      }
      await store.logAudit?.({ action: 'council_request', entity_type: 'council', entity_id: cid, summary_ar: `طلب إكمال «${card.name}»` });
    }
    settle();
    return last;
  } catch (e) {
    settle();   /* ما تم قبل الفشل يبقى قابلاً للتراجع */
    toastError('تعذّر إنشاء المهمة: ' + (e?.message || e));
    return null;
  }
}
export const requestCardCompletion = (store, card, opts) => requestCompletionFor(store, [card?.council].filter(Boolean), opts);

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
