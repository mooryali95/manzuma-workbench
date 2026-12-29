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
import { escapeText as esc } from './utils.js';
import { confirmDiff } from './components/impact-dialog.js';
import { openForm } from './components/modal.js';
import { offerUndo } from './components/undo.js';
import { toastError, toastSuccess } from './components/toast.js';
import { dualDate, riyadhToday, addDays } from './dates.js';
import { inOneOp } from './one-op.js';
import { writtenTasks, sharingOn, isWriter } from './task-core.js';
import { shareDefault, writerName, councilReach, reachOf, reachPatch, reachText, assigneeWas } from './task-share.js';
import { alive } from './task-actions.js';

/* v6_115: مهمة المجلس التي كتبها محرر آخر (اجتماع أو إكمال) تظهر، ويعدّلها كاتبها. اسمه، أو '' */
export const byOther = (store, t) => (t && sharingOn(store.full) && !isWriter(t, store.myUserId) ? writerName(store.full, t) : '');
const openCompletion = (store, card) => (sharingOn(store.full) ? store.full.tasks || [] : []).find(t => isCompletionTask(t, card) && !isWriter(t, store.myUserId)) || null;

/* { meeting, request }: اسم المحرر الآخر الذي جدول الاجتماع القادم أو طلب الإكمال */
export const writtenByOthers = (store, card) => ({
  meeting: byOther(store, card.meeting && (store.full.tasks || []).find(t => String(t.id) === card.meeting.taskId)), request: byOther(store, openCompletion(store, card)) });

export const canActOn = (store, council) => !!store?.tasksEnabled && canEditSeats(store, council);

/**
 * «اطلب الإكمال» الواحد (T4): بطاقة المجلس وصفحته والمقاعد والمتطلبات ومصفوفتها كلها من هنا.
 * معاينة بما ينقص كل مجلس مع المسؤول والموعد (اختياريان)، ثم مهمة واحدة لكل مجلس بـ«تراجع».
 * المفتوحة من قبل بأي صيغة (isCompletionTask) تُحدَّث بالنواقص الحالية ولا تتكرر؛ والمجلس الواحد يُحدَّث بلا معاينة.
 * والمسؤول والموعد المكتوبان في نافذة عدة مجالس يُطبَّقان على الجديدة والمفتوحة معاً؛ والمتروك فارغاً لا يغيّر المفتوحة.
 */
export const requestCompletionFor = (store, ...a) => inOneOp(store, (s) => requestCompletionForIn(s, ...a));   /* عملية واحدة في «سجل المنصة» */
async function requestCompletionForIn(store, councils, { after } = {}) {
  if (!store.tasksEnabled) { toastError('المهام غير مفعّلة'); return null; }
  const mine = (councils || []).filter(c => canEditSeats(store, c));
  if (!mine.length) { toastError('لا تملك صلاحية الكتابة في هذا المجلس'); return null; }
  const today = riyadhToday(), gov = !!store.full.features?.governance;
  const plan = mine.map(c => councilCard(store.full, c, { today, seatsOn: seatsOn(store), reqsOn: reqsOn(store) }))
    .map(card => ({ card, items: completionItems(card), title: completionTaskTitle(card), open: writtenTasks(store).find(t => isCompletionTask(t, card)) || null }))
    .filter(p => !p.items.empty);
  /* طلبه محرر آخر: مهمته ظاهرة، فلا تُكرَّر */
  const asked = plan.filter(p => !p.open && openCompletion(store, p.card));
  if (asked.length) {
    if (asked.length === plan.length) { toastSuccess(asked.length === 1 ? `الطلب من ${byOther(store, openCompletion(store, asked[0].card))}` : 'طُلب إكمالها كلها من قبل'); return null; }
    for (const p of asked) plan.splice(plan.indexOf(p), 1);
  }
  if (!plan.length) { toastSuccess(mine.length === 1 ? 'المجلس مكتمل' : 'كل المجالس مكتملة'); return null; }
  if (store.online === false) { toastError('دون اتصال: «اطلب الإكمال» يحتاج الاتصال'); return null; }
  const one = plan.length === 1 ? plan[0] : null;
  if (one?.open?.title === one?.title && one?.open) { toastSuccess('توجد مهمة إكمال مفتوحة بالفعل'); return one.open; }
  let who = {}, onOpen = {};
  if (!one?.open) {
    const upd = plan.filter(p => p.open).length, fresh = plan.length - upd;
    const ok = await confirmDiff({
      title: one ? `اطلب إكمال «${nm(one.card.name)}»` : `اطلب الإكمال (${plan.length})`, confirmLabel: one ? 'أنشئ المهمة' : !fresh ? 'حدّث المهام' : upd ? 'أنشئ وحدّث' : 'أنشئ المهام',
      summary: one ? 'ستُنشأ مهمة واحدة على المجلس بما ينقصه:' : `مهمة واحدة لكل مجلس بما ينقصه${upd ? `؛ ${fresh ? `${count(fresh, 'task')} جديدة، و` : ''}${count(upd, 'task')} مفتوحة من قبل تُحدَّث` : ''}:`,
      items: one ? [
        ...(one.items.seats.length ? [{ head: `المقاعد (${one.items.seats.length})`, plus: one.items.seats }] : []),
        ...(one.items.reqs.length ? [{ head: `المتطلبات (${one.items.reqs.length})`, plus: one.items.reqs }] : [])
      ] : plan.map(p => ({ head: nm(p.card.name) + (p.open ? ' (مهمة مفتوحة)' : ''), plus: [...(p.items.seats.length ? [`المقاعد (${p.items.seats.length})`] : []), ...p.items.reqs] })),
      fields: [...(gov ? [{ name: 'person', label: 'المسؤول من الدليل (اختياري)', type: 'select', options: [{ value: '', label: 'دون ربط بفرد' }, ...personOptions(store.full)] }] : []),
        { name: 'assignee', label: 'المسؤول (اختياري)', placeholder: 'اسم أو جهة' },
        { name: 'due_date', label: 'الموعد', type: 'date', value: upd ? '' : addDays(today, 14) }],
      note: upd ? `المسؤول والموعد اللذان تكتبهما يُطبَّقان على كل المهام، ومنها المفتوحة. وما تتركه فارغاً يُبقي المفتوحة كما هي${fresh ? '، ويجعل موعد الجديدة بعد 14 يوماً' : ''}. وتُلغى كلها بـ«تراجع».${fresh && sharingOn(store.full) && gov ? ' والجديدة تظهر أيضاً في «مهامي» عند الفرد الذي تختاره من الدليل إن كان حسابه مرتبطاً.' : ''}` : `تُلغى بـ«تراجع» بعد الإنشاء.${!sharingOn(store.full) ? '' : one ? ` ${councilReach(store, one.card.council)}` : ' ويرى كل مهمة محررو مجلسها.'}${sharingOn(store.full) && gov ? ' وتظهر أيضاً في «مهامي» عند الفرد الذي تختاره من الدليل إن كان حسابه مرتبطاً.' : ''}`
    });
    if (!ok) return null;
    const name = String(ok.assignee || '').trim() || null, person = gov && ok.person ? { assignee_individual_id: ok.person } : {};
    who = { ...person, assignee: name, due_date: ok.due_date || (upd ? addDays(today, 14) : null) };
    onOpen = { ...(name || person.assignee_individual_id ? { ...person, assignee: name } : {}), ...(ok.due_date ? { due_date: ok.due_date } : {}) };
  }
  const undo = [];
  let made = 0, last = null;
  const settle = () => {
    if (!undo.length) return;
    offerUndo(made ? (made === 1 && undo.length === 1 ? 'أُنشئت مهمة «أكمل المجلس»' : `أُنشئت ${count(made, 'task')} إكمال${undo.length > made ? ` وحُدّثت ${undo.length - made}` : ''}`)
      : undo.length === 1 ? 'حُدّثت مهمة «أكمل المجلس» بالنواقص الحالية' : `حُدّثت ${count(undo.length, 'task')} إكمال`,
    () => inOneOp(store, async () => { for (const f of [...undo].reverse()) await f(); }), after);
    after?.();
  };
  try {
    store.assertOnline?.('مهمة إكمال المجلس');
    for (const { card, items, title, open } of plan) {
      const cid = String(card.id);
      /* الإغلاق التلقائي باكتمال المقاعد (seat_gap_id) لمهمة المقاعد وحدها: ما فيه متطلبات لا يُغلق وهي ناقصة */
      const seatOnly = gov && items.seats.length > 0 && !items.reqs.length;
      if (open) {
        const patch = Object.fromEntries(Object.entries({ title, ...(open.seat_gap_id && !seatOnly ? { seat_gap_id: null } : {}), ...onOpen }).filter(([k, v]) => String(open[k] ?? '') !== String(v ?? '')));
        last = open;
        if (!Object.keys(patch).length) continue;
        if ('assignee' in patch || 'assignee_individual_id' in patch) { patch.assignee = onOpen.assignee ?? null; if (gov) patch.assignee_individual_id = onOpen.assignee_individual_id || null; }
        const before = { ...Object.fromEntries(Object.keys(patch).map(k => [k, open[k] ?? null])), ...('assignee' in patch ? assigneeWas(store.full, open) : {}) };
        await store.taskUpdate(open.id, patch);
        undo.push(() => store.taskUpdate(open.id, sharingOn(store.full) ? alive(store, before) : before));
      } else {
        const row = await store.taskCreate({ ...(seatOnly ? { seat_gap_id: cid } : {}), title, link_level: 'council', link_id: cid, ...who,
          ...shareDefault(store.full, store.myUserId, { link_level: 'council', link_id: cid, ...who }) });
        if (!row) continue;
        made++; last = row;
        undo.push(() => store.taskRemove(row.id));
      }
      await store.logAudit?.({ action: 'council_request', entity_type: 'council', entity_id: cid, summary_ar: `طلب إكمال «${card.name}»` });
    }
    if (!undo.length) toastSuccess('مهام الإكمال المفتوحة محدَّثة بالفعل');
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
  const by = byOther(store, (store.full.tasks || []).find(t => String(t.id) === card.meeting?.taskId));
  if (by) { toastError(`الموعد من ${by}، ولا يعدّله غير كاتبه.`); return; }
  /* الجملة تصف ما يُحفظ: موعد كتبتُه وهو خاص يُشارك مع المجلس الآن، وما شُورك من قبل يبقى كما هو */
  const mineOpen = () => writtenTasks(store).find(t => isMeetingTask(t, council.id) && !t.done) || null;
  const shareOf = (t) => (sharingOn(store.full) && reachOf(t) === 'me' ? reachPatch(council.id, { existing: true }) : {});
  const was = mineOpen();
  openForm({
    title: `جدولة اجتماع «${card.name}»`, confirmLabel: 'اعتمد الموعد', intro: esc(was ? reachText(store.full, { ...was, ...shareOf(was) }, store.myUserId) : councilReach(store, council)),
    fields: [{ name: 'date', label: 'تاريخ الاجتماع', type: 'date', required: true, value: card.meeting?.date || '' }],
    confirm: async (d) => {
      const date = String(d.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
      if (date < riyadhToday()) { toastError('اختر اليوم أو تاريخاً بعده'); return false; }
      try {
        store.assertOnline?.('جدولة الاجتماع');
        const prev = mineOpen();
        let undo;
        if (prev) {
          const share = shareOf(prev), before = { due_date: prev.due_date ?? null, ...(share.follow_council_id ? reachPatch('me', { existing: true }) : {}) };
          await store.taskUpdate(prev.id, { due_date: date, ...share });
          undo = () => store.taskUpdate(prev.id, before);
        } else {
          const row = await store.taskCreate({ title: meetingTitle(council), link_level: 'council', link_id: String(council.id), due_date: date,
            ...shareDefault(store.full, store.myUserId, { link_level: 'council', link_id: council.id }) });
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
