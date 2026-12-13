/**
 * seats-actions.js (U3 «مقاعد المجلس»، v6.119)
 * إشغال مقعد بفرد، وتغيير حالته، والتفريغ، وعدد المقاعد، و«اطلب إكمال المجلس» — كلها بـ«تراجع».
 * التثبيت يجعل الفرد «داخلياً» بتاريخه (ويعود كما كان بالتراجع).
 */
import { SEAT_STATES, AFFILIATION, seatsOf, completionTask, personSeatIn, MAX_SEATS } from './seats-model.js';
import { offerUndo } from './components/undo.js';
import { toastError, toastSuccess } from './components/toast.js';
import { uid } from './models.js';
import { logAffiliationSafe, restoreAffIfUnchanged } from './resources-actions.js';

const nowIso = () => new Date().toISOString();
export const canEditSeats = (store, council) => !!(council && store.canWrite && !store.isProposer && !council._virtual
  && (!store.auth ? true : store.auth.canWriteIn ? !!store.auth.canWriteIn(council.id) : !!store.auth.canWrite));

const seatRow = (store, councilId, no) => (store.full?.council_seats || [])
  .find(s => !s.deleted_at && String(s.council_id) === String(councilId) && Number(s.seat_no) === Number(no)) || null;

/* يكتب المقعد (إنشاءً أو تعديلاً) ويعيد دالة التراجع */
async function writeSeat(store, council, no, patch, summary) {
  const prev = seatRow(store, council.id, no);
  if (prev) {
    const before = { status: prev.status, individual_id: prev.individual_id ?? null, title: prev.title ?? null, note: prev.note ?? null, status_at: prev.status_at };
    await store.actUpdate('council_seats', prev.id, { ...patch, status_at: nowIso(), updated_at: nowIso() }, summary);
    return () => store.actUpdate('council_seats', prev.id, before);
  }
  const row = await store.actCreate('council_seats', { id: uid('seat'), council_id: String(council.id), seat_no: Number(no), status: 'vacant',
    individual_id: null, title: null, note: null, ...patch, status_at: nowIso() }, summary);
  return () => store.actUpdate('council_seats', row.id, { status: 'vacant', individual_id: null, title: null, note: null, deleted_at: nowIso() });
}

/* انتماء الفرد: التثبيت ← داخلي (يعيد دالة إرجاعه). فشل سطر السجل لا يُلغي التغيير (خطأ دائم ظاهر بدله) */
async function makeInternal(store, person) {
  if (!person || person.affiliation === 'internal') return null;
  const before = { affiliation: person.affiliation ?? null, affiliation_at: person.affiliation_at ?? null };
  const at = nowIso();
  await store.actUpdate('individuals', person.id, { affiliation: 'internal', affiliation_at: at }, `«${person.name_ar}» أصبح داخلياً بتثبيته في مقعد`);
  const undoLog = await logAffiliationSafe(store, 'ind', person.id, before.affiliation, 'internal', 'تثبيت في مقعد مجلس', person.name_ar);
  /* G: التراجع لا يكتب فوق تغيير يدوي لاحق */
  return async () => { await undoLog?.(); await restoreAffIfUnchanged(store, 'ind', person.id, 'internal', at, before); };
}

/* G: إلغاء التثبيت أو التفريغ ← «إرجاعه خارجياً؟» (بموافقة المستخدم)؛ يعيد دالة الإرجاع */
async function makeExternal(store, person) {
  const live = personOf(store, person?.id);
  if (!live || live.affiliation !== 'internal') return null;
  const before = { affiliation: live.affiliation, affiliation_at: live.affiliation_at ?? null };
  const at = nowIso();
  await store.actUpdate('individuals', live.id, { affiliation: 'external', affiliation_at: at }, `«${live.name_ar}» أصبح خارجياً بعد خروجه من المقعد`);
  const undoLog = await logAffiliationSafe(store, 'ind', live.id, 'internal', 'external', 'خروج من مقعد مجلس', live.name_ar);
  return async () => { await undoLog?.(); await restoreAffIfUnchanged(store, 'ind', live.id, 'external', at, before); };
}

/* هل يُسأل «إرجاعه خارجياً؟»: كان مثبتاً، والفرد داخلي، ولا مقعد مثبت آخر له */
export function shouldOfferExternal(store, seat) {
  if (!seat?.person || seat.status !== 'confirmed') return false;
  const live = personOf(store, seat.person.id);
  if (!live || live.affiliation !== 'internal') return false;
  return !(store.full?.council_seats || []).some(s => !s.deleted_at && s.status === 'confirmed'
    && String(s.individual_id) === String(live.id) && s.id !== seat.row?.id);
}

/* إن فشل جعل الفرد داخلياً بعد حفظ المقعد، يُرجَع المقعد فلا يبقى «مثبت» بفرد «خارجي» */
async function internalOrRollback(store, person, undoSeat) {
  try { return await makeInternal(store, person); }
  catch (e) { await undoSeat().catch(() => {}); throw e; }
}

const personOf = (store, id) => (store.full?.individuals || []).find(p => String(p.id) === String(id)) || null;

export async function assignSeat(store, council, no, individualId, { status = 'proposed', title, after } = {}) {
  const person = personOf(store, individualId);
  if (!person) { toastError('اختر فرداً'); return false; }
  const dup = personSeatIn(store.full, council.id, individualId, no);
  if (dup) { toastError(`«${person.name_ar}» يشغل المقعد ${dup.seat_no} في هذا المجلس`); return false; }
  try {
    store.assertOnline?.('مقعد المجلس');
    const undoSeat = await writeSeat(store, council, no, { individual_id: String(individualId), status, ...(title !== undefined ? { title: title || null } : {}) },
      `المقعد ${no} في «${council.name_ar}»: ${SEAT_STATES[status].ar} «${person.name_ar}»`);
    const undoAff = status === 'confirmed' ? await internalOrRollback(store, person, undoSeat) : null;
    await store.logAudit?.({ action: 'seat_assign', entity_type: 'council', entity_id: String(council.id),
      summary_ar: `المقعد ${no} في «${council.name_ar}»: ${SEAT_STATES[status].ar} «${person.name_ar}»` });
    offerUndo(`المقعد ${no}: ${SEAT_STATES[status].ar} «${person.name_ar}»`, async () => { await undoAff?.(); await undoSeat(); }, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر حفظ المقعد: ' + (e?.message || e)); return false; }
}

export async function setSeatStatus(store, council, seat, status, { after, toExternal = false } = {}) {
  if (!seat?.person) { toastError('المقعد شاغر: اختر فرداً أولاً'); return false; }
  try {
    store.assertOnline?.('مقعد المجلس');
    const undoSeat = await writeSeat(store, council, seat.no, { status }, `المقعد ${seat.no} في «${council.name_ar}»: ${SEAT_STATES[status].ar}`);
    const undoAff = status === 'confirmed' ? await internalOrRollback(store, seat.person, undoSeat)
      : (toExternal && seat.status === 'confirmed') ? await makeExternal(store, seat.person) : null;
    await store.logAudit?.({ action: 'seat_status', entity_type: 'council', entity_id: String(council.id),
      summary_ar: `المقعد ${seat.no} في «${council.name_ar}»: «${seat.person.name_ar}» ${SEAT_STATES[status].ar}${undoAff ? (status === 'confirmed' ? ' وأصبح داخلياً' : ' وعاد خارجياً') : ''}` });
    offerUndo(`«${seat.person.name_ar}»: ${SEAT_STATES[status].ar}${undoAff ? (status === 'confirmed' ? ' · أصبح داخلياً' : ' · عاد خارجياً') : ''}`, async () => { await undoAff?.(); await undoSeat(); }, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر تغيير الحالة: ' + (e?.message || e)); return false; }
}

export async function vacateSeat(store, council, seat, { after, toExternal = false } = {}) {
  if (!seat?.row) return false;
  try {
    store.assertOnline?.('مقعد المجلس');
    const name = seat.person?.name_ar || '';
    const undoSeat = await writeSeat(store, council, seat.no, { status: 'vacant', individual_id: null }, `تفريغ المقعد ${seat.no} في «${council.name_ar}»`);
    const undoAff = toExternal && seat.status === 'confirmed' ? await makeExternal(store, seat.person) : null;
    await store.logAudit?.({ action: 'seat_vacate', entity_type: 'council', entity_id: String(council.id), summary_ar: `تفريغ المقعد ${seat.no} في «${council.name_ar}» (${name})${undoAff ? ' وعاد خارجياً' : ''}` });
    offerUndo(`فُرّغ المقعد ${seat.no}${undoAff ? ' · عاد خارجياً' : ''}`, async () => { await undoAff?.(); await undoSeat(); }, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر التفريغ: ' + (e?.message || e)); return false; }
}

export async function setSeatTitle(store, council, seat, title, { after } = {}) {
  try {
    store.assertOnline?.('مقعد المجلس');
    const undoSeat = await writeSeat(store, council, seat.no, { title: String(title || '').trim().slice(0, 60) || null }, `صفة المقعد ${seat.no} في «${council.name_ar}»`);
    offerUndo(`صفة المقعد ${seat.no}`, undoSeat, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر الحفظ: ' + (e?.message || e)); return false; }
}

export async function setSeatCount(store, council, n, { after } = {}) {
  const v = Math.max(1, Math.min(MAX_SEATS, Math.round(Number(n) || 0)));
  if (!v) return false;
  const before = council.seat_count ?? null;
  try {
    store.assertOnline?.('عدد المقاعد');
    await store.actUpdate('councils', council.id, { seat_count: v }, `عدد مقاعد «${council.name_ar}»: ${v}`);
    offerUndo(`عدد المقاعد: ${v}`, () => store.actUpdate('councils', council.id, { seat_count: before ?? 6 }), after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر تعديل العدد: ' + (e?.message || e)); return false; }
}

/* فرد جديد (مورد) من نافذة المقعد؛ خارجي افتراضياً */
export async function createPerson(store, { name_ar, affiliation = 'external', notes = '' }) {
  const name = String(name_ar || '').trim();
  if (!name) return null;
  const row = await store.actCreate('individuals', { id: uid('ind'), name_ar: name, notes: notes || null,
    affiliation: AFFILIATION[affiliation] ? affiliation : 'external', affiliation_at: nowIso() }, `إضافة فرد: «${name}»`);
  if (row && row.affiliation === 'internal') await logAffiliationSafe(store, 'ind', row.id, null, 'internal', 'إنشاء', name);   /* G */
  await store.logAudit?.({ action: 'individual_create', entity_type: 'individual', summary_ar: `إضافة فرد: «${name}»` });
  return row;
}

/* «اطلب إكمال المجلس»: مهمة على المجلس بقائمة المقاعد غير المثبتة */
export async function requestCompletion(store, council, { assignee = '', due_date = null, after } = {}) {
  if (!store.tasksEnabled) { toastError('المهام غير مفعّلة'); return null; }
  if (!canEditSeats(store, council)) { toastError('لا تملك صلاحية الكتابة في هذا المجلس'); return null; }
  const seats = seatsOf(store.full, council);
  if (seats.every(s => s.over || s.status === 'confirmed')) { toastSuccess('المجلس مكتمل'); return null; }
  try {
    store.assertOnline?.('مهمة إكمال المجلس');
    const row = await store.taskCreate({ title: completionTask(council, seats), link_level: 'council', link_id: String(council.id),
      assignee: String(assignee || '').trim() || null, due_date: due_date || null });
    if (!row) return null;
    offerUndo('أُنشئت مهمة «أكمل المجلس»', () => store.taskRemove(row.id), after);
    after?.();
    return row;
  } catch (e) { toastError('تعذّر إنشاء المهمة: ' + (e?.message || e)); return null; }
}
