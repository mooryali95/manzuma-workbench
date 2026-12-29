/**
 * seats-actions.js (U3 «مقاعد المجلس»، v6.119)
 * إشغال مقعد بفرد، وتغيير حالته، والتفريغ، وعدد المقاعد — كلها بـ«تراجع».
 * بلا v6_115 حالة المقعد مستقلة عن انتماء الفرد. ومعه: التثبيت يجعل الفرد داخلياً في كيان المجلس وحده (تكتبه القاعدة)،
 * وينتهي بانتهاء آخر مقعد مثبت ما لم يحدده المالك بيده. الانتماء العام لا يتغير. هنا نعيد القراءة ونقول ما حدث.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { SEAT_STATES, AFFILIATION, personSeatIn, MAX_SEATS } from './seats-model.js';
import { offerUndo } from './components/undo.js';
import { toastError } from './components/toast.js';
import { uid } from './models.js';
import { logAffiliationSafe } from './resources-actions.js';
import { completionNote, syncCompletion } from './completion-sync.js';
import { writeIn } from './queue-actions.js';
import { sharingOn } from './task-core.js';
import { affiliationIn } from './governance-model.js';
import { addInsideOrNull } from './person-add.js';
import { keepAffiliation } from './seat-affiliation.js';

const nowIso = () => new Date().toISOString();
export const canEditSeats = (store, council) => !!(council && store.canWrite && !store.isProposer && !council._virtual
  && (!store.auth ? store.adapter?.localCanWriteCouncil?.(council.id) !== false : store.auth.canWriteIn ? !!store.auth.canWriteIn(council.id) : !!store.auth.canWrite));

const seatRow = (store, councilId, no) => (store.full?.council_seats || [])
  .find(s => !s.deleted_at && String(s.council_id) === String(councilId) && Number(s.seat_no) === Number(no)) || null;

/* يكتب المقعد (إنشاءً أو تعديلاً) ويعيد دالة التراجع */
async function writeSeat(store, council, no, patch, summary) {
  if (!canEditSeats(store, council)) throw new Error('لا تملك صلاحية الكتابة في هذا المجلس');
  if (!Number.isInteger(Number(no)) || Number(no) < 1 || Number(no) > MAX_SEATS) throw new Error('رقم المقعد غير صالح');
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

/* v6_115: القاعدة تكتب انتماء الكيان مع المقعد، فنقرؤه بعد كل كتابة وتراجع */
const readBack = async (store) => { if (sharingOn(store.full)) await store.reload().catch(() => {}); };
const insideNow = (store, council, id) => sharingOn(store.full) && affiliationIn(store.full, { id }, council.org_id) === 'internal';
/* «ثُبِّت مقعد «فلان»، والانتماء إلى «الكيان»: داخلي» حين يغيّره هذا الفعل وحده */
function becameInside(store, council, id, was, name) {
  if (was || !insideNow(store, council, id)) return '';
  const org = (store.full.orgs || []).find(o => String(o.id) === String(council.org_id));
  return `ثُبِّت مقعد «${name}»، والانتماء إلى «${org?.name_ar || 'الكيان'}»: داخلي`;
}

const personOf = (store, id) => (store.full?.individuals || []).find(p => String(p.id) === String(id)) || null;

export async function assignSeat(store, council, no, individualId, { status = 'proposed', title, after } = {}) {
  const person = personOf(store, individualId);
  if (!person || person.deleted_at) { toastError('اختر فرداً'); return false; }
  const dup = personSeatIn(store.full, council.id, individualId, no);
  if (dup) { toastError(`«${person.name_ar}» يشغل المقعد ${dup.seat_no} في هذا المجلس`); return false; }
  try {
    store.assertOnline?.('مقعد المجلس');
    const was = insideNow(store, council, individualId), affBack = keepAffiliation(store, [seatRow(store, council.id, no)?.individual_id, individualId].map(id => ({ council, id })));
    const undoSeat = await writeSeat(store, council, no, { individual_id: String(individualId), status, ...(title !== undefined ? { title: title || null } : {}) },
      `المقعد ${no} في «${fixCouncilName(council.name_ar)}»: ${SEAT_STATES[status].ar} «${person.name_ar}»`);
    await store.logAudit?.({ action: 'seat_assign', entity_type: 'council', entity_id: String(council.id),
      summary_ar: `المقعد ${no} في «${fixCouncilName(council.name_ar)}»: ${SEAT_STATES[status].ar} «${person.name_ar}»` });
    const note = await completionNote(store, council);
    await readBack(store);
    offerUndo((becameInside(store, council, individualId, was, person.name_ar) || `المقعد ${no}: ${SEAT_STATES[status].ar} «${person.name_ar}»`) + note, async () => { writeIn(store, council.id); await undoSeat(); await syncCompletion(store, council); await readBack(store); await affBack(); }, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر حفظ المقعد: ' + (e?.message || e)); return false; }
}

export async function setSeatStatus(store, council, seat, status, { after } = {}) {
  if (!seat?.person) { toastError('المقعد شاغر: اختر فرداً أولاً'); return false; }
  try {
    store.assertOnline?.('مقعد المجلس');
    const was = insideNow(store, council, seat.person.id), affBack = keepAffiliation(store, [{ council, id: seat.person.id }]);
    const undoSeat = await writeSeat(store, council, seat.no, { status }, `المقعد ${seat.no} في «${fixCouncilName(council.name_ar)}»: ${SEAT_STATES[status].ar}`);
    await store.logAudit?.({ action: 'seat_status', entity_type: 'council', entity_id: String(council.id),
      summary_ar: `المقعد ${seat.no} في «${fixCouncilName(council.name_ar)}»: «${seat.person.name_ar}» ${SEAT_STATES[status].ar}` });
    const note = await completionNote(store, council);
    await readBack(store);
    offerUndo((becameInside(store, council, seat.person.id, was, seat.person.name_ar) || `«${seat.person.name_ar}»: ${SEAT_STATES[status].ar}`) + note, async () => { writeIn(store, council.id); await undoSeat(); await syncCompletion(store, council); await readBack(store); await affBack(); }, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر تغيير الحالة: ' + (e?.message || e)); return false; }
}

export async function vacateSeat(store, council, seat, { after } = {}) {
  if (!seat?.row) return false;
  try {
    store.assertOnline?.('مقعد المجلس');
    const name = seat.person?.name_ar || '', affBack = keepAffiliation(store, [{ council, id: seat.row.individual_id }]);
    const undoSeat = await writeSeat(store, council, seat.no, { status: 'vacant', individual_id: null }, `تفريغ المقعد ${seat.no} في «${fixCouncilName(council.name_ar)}»`);
    await store.logAudit?.({ action: 'seat_vacate', entity_type: 'council', entity_id: String(council.id), summary_ar: `تفريغ المقعد ${seat.no} في «${fixCouncilName(council.name_ar)}» (${name})` });
    const note = await completionNote(store, council);
    await readBack(store);
    offerUndo(`فُرّغ المقعد ${seat.no}` + note, async () => { writeIn(store, council.id); await undoSeat(); await syncCompletion(store, council); await readBack(store); await affBack(); }, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر التفريغ: ' + (e?.message || e)); return false; }
}

export async function setSeatTitle(store, council, seat, title, { after } = {}) {
  try {
    store.assertOnline?.('مقعد المجلس');
    const undoSeat = await writeSeat(store, council, seat.no, { title: String(title || '').trim().slice(0, 60) || null }, `صفة المقعد ${seat.no} في «${fixCouncilName(council.name_ar)}»`);
    const note = await completionNote(store, council);
    offerUndo(`صفة المقعد ${seat.no}` + note, async () => { writeIn(store, council.id); await undoSeat(); await syncCompletion(store, council); }, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر الحفظ: ' + (e?.message || e)); return false; }
}

export async function setSeatCount(store, council, n, { after } = {}) {
  const v = Math.max(1, Math.min(MAX_SEATS, Math.round(Number(n) || 0)));
  if (!v) return false;
  const before = council.seat_count ?? null;
  try {
    if (!canEditSeats(store, council)) throw new Error('لا تملك صلاحية الكتابة في هذا المجلس');
    store.assertOnline?.('عدد المقاعد');
    await store.actUpdate('councils', council.id, { seat_count: v }, `عدد مقاعد «${fixCouncilName(council.name_ar)}»: ${v}`);
    const note = await completionNote(store, council);
    offerUndo(`عدد المقاعد: ${v}${note}`, async () => { writeIn(store, council.id); await store.actUpdate('councils', council.id, { seat_count: before ?? 6 }); await syncCompletion(store, council); }, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر تعديل العدد: ' + (e?.message || e)); return false; }
}

/* فرد جديد (مورد) من نافذة المقعد؛ خارجي افتراضياً. orgId: كيان المجلس، فيُضاف إليه مباشرة (v6_115) */
export async function createPerson(store, { name_ar, affiliation = 'external', notes = '', orgId = null }) {
  const name = String(name_ar || '').trim();
  if (!name) return null;
  const rec = { id: uid('ind'), name_ar: name, notes: notes || null, affiliation: AFFILIATION[affiliation] ? affiliation : 'external', affiliation_at: nowIso() };
  const row = await addInsideOrNull(store, orgId, rec) || await store.actCreate('individuals', rec, `إضافة فرد: «${name}»`);
  if (row && row.affiliation === 'internal') await logAffiliationSafe(store, 'ind', row.id, null, 'internal', 'إنشاء', name);   /* G */
  await store.logAudit?.({ action: 'individual_create', entity_type: 'individual', summary_ar: `إضافة فرد: «${name}»` });
  return row;
}
