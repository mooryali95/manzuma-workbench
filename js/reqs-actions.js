/**
 * reqs-actions.js (U4 «متطلبات المجلس ومهامه»)
 * بذر المجلس من القوالب، والحالة، والتعديل، والإضافة، والترتيب، والحذف (ناعم)، والإسناد بمهمة،
 * والمزامنة مع المهام، ومحرر القوالب للمالك — كلها بـ«تراجع».
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { REQ_STATES, MAX_TITLE, MAX_NOTE, seedRows, reqRowsOf, syncPatches, reqTaskTitle, swapOrder, liveTemplates } from './reqs-model.js';
import { offerUndo } from './components/undo.js';
import { toastError, toastSuccess } from './components/toast.js';
import { uid } from './models.js';
import { completionNote, syncCompletion } from './completion-sync.js';
import { writeIn } from './queue-actions.js';
import { inOneOp } from './one-op.js';
import { isWriter } from './task-core.js';
import { shareDefault } from './task-share.js';

const nowIso = () => new Date().toISOString();
const T = 'council_reqs';
const clip = (s, n) => String(s ?? '').trim().replace(/\s+/g, ' ').slice(0, n);

export const canEditReqs = (store, council) => !!(council && store.canWrite && !store.isProposer && !council._virtual
  && (!store.auth ? localWrite(store, council.id) : store.auth.canWriteIn ? !!store.auth.canWriteIn(council.id) : !!store.auth.canWrite));
/* الوضع المحلي: مرآة wb_council_can_write (mw-local-access)؛ بلا مستخدم محلي = مالك */
function localWrite(store, cid) { return store.adapter?.localCanWriteCouncil ? !!store.adapter.localCanWriteCouncil(cid) : true; }
/* المالك وحده؛ في الوضع المحلي: بلا مستخدم محلي أو دوره «owner» */
function localOwner() { try { const acc = JSON.parse(localStorage.getItem('mw-local-access') || 'null'); return !acc || acc.role === 'owner'; } catch { return true; } }
export const canEditTemplates = (store) => !!(store.canWrite && !store.isProposer && (store.auth ? store.auth.isOwner : localOwner()));

const rowOf = (store, id) => (store.full?.council_reqs || []).find(r => String(r.id) === String(id)) || null;
const pick = (row, keys) => Object.fromEntries(keys.map(k => [k, row?.[k] ?? null]));

function guard(store, council, what) {
  if (!canEditReqs(store, council)) throw new Error('لا تملك صلاحية الكتابة في هذا المجلس');
  store.assertOnline?.(what);
}
const audit = (store, action, council, summary_ar) => store.logAudit?.({ action, entity_type: 'council', entity_id: String(council.id), summary_ar });

/* بذر المجلس من قوالبه: يعيد عدد المضاف */
export const seedCouncil = (store, ...a) => inOneOp(store, (s) => seedCouncilIn(s, ...a));   /* عملية واحدة في «سجل المنصة» */
async function seedCouncilIn(store, council, { after } = {}) {
  const rows = seedRows(store.full, council);
  if (!rows.length) { toastSuccess('المتطلبات مكتملة من القوالب'); return 0; }
  const made = [];
  try {
    guard(store, council, 'متطلبات المجلس');
    for (const r of rows) {
      const row = await store.actCreate(T, { id: uid('req'), ...r, created_at: nowIso(), updated_at: nowIso() }, `متطلب «${r.title}» في «${fixCouncilName(council.name_ar)}»`);
      if (row) made.push(row);
    }
    await audit(store, 'reqs_seed', council, `بذر ${made.length} متطلبات في «${fixCouncilName(council.name_ar)}» من القوالب`);
    const said = await completionNote(store, council);
    offerUndo(`أُضيفت ${made.length} متطلبات${said}`, () => inOneOp(store, async () => { for (const r of made) { writeIn(store, council.id); await store.actRemove(T, r.id); } await syncCompletion(store, council, { was: made.map(r => r.title) }); }), after);   /* حذف فعلي: يعود البذر متاحاً */
    after?.();
    return made.length;
  } catch (e) {
    for (const r of made) await store.actRemove(T, r.id).catch(() => {});
    toastError('تعذّر البذر: ' + (e?.message || e)); return 0;
  }
}

async function patchReq(store, council, req, patch, label, action, { after } = {}) {
  const row = rowOf(store, req.id);
  if (!row) return false;
  try {
    guard(store, council, 'متطلبات المجلس');
    const before = pick(row, Object.keys(patch)), was = [row.title, patch.title];
    await store.actUpdate(T, row.id, { ...patch, updated_at: nowIso() }, label);
    await audit(store, action, council, label);
    const said = await completionNote(store, council, { was });
    offerUndo(label + said, async () => { writeIn(store, council.id); await store.actUpdate(T, row.id, before); await syncCompletion(store, council, { was }); }, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر الحفظ: ' + (e?.message || e)); return false; }
}

export function setReqStatus(store, council, req, status, opts) {
  if (!REQ_STATES[status]) return Promise.resolve(false);
  if (req.taskOpen && status !== 'na') { toastError('المتطلب مرتبط بمهمة مفتوحة: يتبع اكتمالها'); return Promise.resolve(false); }
  if (req.auto === 'seats' && status !== 'na' && req.row?.status !== 'na') { toastError('«المقاعد» يُحسب من مقاعد المجلس'); return Promise.resolve(false); }
  return patchReq(store, council, req, { status }, `«${req.title}» في «${fixCouncilName(council.name_ar)}»: ${REQ_STATES[status].ar}`, 'req_status', opts);
}

/* الحالة التالية بنقرة: لم يبدأ ← جارٍ ← منجز ← لم يبدأ */
export const nextStatus = (s) => ({ pending: 'doing', doing: 'done', done: 'pending', na: 'pending' }[s] || 'doing');

export function editReq(store, council, req, d, opts) {
  const patch = {};
  if (d.title !== undefined) { const t = clip(d.title, MAX_TITLE); if (!t) { toastError('اكتب عنوان المتطلب'); return Promise.resolve(false); } patch.title = t; }
  if (d.due_on !== undefined) patch.due_on = d.due_on || null;
  if (d.owner_individual_id !== undefined) patch.owner_individual_id = d.owner_individual_id || null;
  if (d.note !== undefined) patch.note = clip(d.note, MAX_NOTE) || null;
  return patchReq(store, council, req, patch, `تعديل «${patch.title || req.title}» في «${fixCouncilName(council.name_ar)}»`, 'req_edit', opts);
}

export async function addReq(store, council, { title, due_on = null, owner_individual_id = null, note = '' } = {}, { after } = {}) {
  const t = clip(title, MAX_TITLE);
  if (!t) { toastError('اكتب عنوان المتطلب'); return null; }
  try {
    guard(store, council, 'متطلبات المجلس');
    const top = reqRowsOf(store.full, council.id).reduce((m, r) => Math.max(m, Number(r.sort_order) || 0), 0);
    const row = await store.actCreate(T, { id: uid('req'), council_id: String(council.id), template_id: null, title: t, status: 'pending',
      due_on: due_on || null, owner_individual_id: owner_individual_id || null, note: clip(note, MAX_NOTE) || null, sort_order: top + 10,
      auto_kind: null, created_at: nowIso(), updated_at: nowIso() }, `متطلب «${t}» في «${fixCouncilName(council.name_ar)}»`);
    if (!row) return null;
    await audit(store, 'req_add', council, `متطلب جديد «${t}» في «${fixCouncilName(council.name_ar)}»`);
    const said = await completionNote(store, council);
    offerUndo(`أُضيف «${t}»${said}`, async () => { writeIn(store, council.id); await store.actUpdate(T, row.id, { deleted_at: nowIso() }); await syncCompletion(store, council); }, after);
    after?.();
    return row;
  } catch (e) { toastError('تعذّر الإضافة: ' + (e?.message || e)); return null; }
}

/* within: معرّفات القسم المعروض (المتأخر/الناقص/المنجز) فيتبادل المتطلب ترتيبه مع جاره الظاهر لا مع صف مطوي */
export async function moveReq(store, council, id, dir, { after, within = null } = {}) {
  const rows = reqRowsOf(store.full, council.id);
  const sw = swapOrder(within ? rows.filter(r => within.includes(String(r.id))) : rows, id, dir);
  if (!sw) return false;
  try {
    guard(store, council, 'ترتيب المتطلبات');
    for (const s of sw) await store.actUpdate(T, s.id, { sort_order: s.to });
    after?.();
    return true;
  } catch (e) { toastError('تعذّر الترتيب: ' + (e?.message || e)); return false; }
}

export async function removeReq(store, council, req, { after } = {}) {
  try {
    guard(store, council, 'متطلبات المجلس');
    /* المهمة المفتوحة المرتبطة تُحذف معه، وتعود بالتراجع */
    const task = req.task_id || req.row?.task_id ? (store.full?.tasks || []).find(t => String(t.id) === String(req.row?.task_id ?? req.task_id)) : null;
    const openTask = task && !task.done && isWriter(task, store.myUserId) ? { ...task } : null;   /* مهمة كتبها غيري تبقى */
    await store.actUpdate(T, req.id, { deleted_at: nowIso() }, `حذف «${req.title}» من «${fixCouncilName(council.name_ar)}»`);
    if (openTask) await store.taskRemove(openTask.id);
    await audit(store, 'req_remove', council, `حذف المتطلب «${req.title}» من «${fixCouncilName(council.name_ar)}»${openTask ? ' ومهمته المفتوحة' : ''}`);
    const said = await completionNote(store, council);
    offerUndo(`حُذف «${req.title}»${openTask ? ' ومهمته' : ''}${said}`, async () => {
      if (openTask) await store.taskCreate(openTask);
      writeIn(store, council.id);
      await store.actUpdate(T, req.id, { deleted_at: null });
      await syncCompletion(store, council);
    }, after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر الحذف: ' + (e?.message || e)); return false; }
}

/* «أسند…»: مهمة على المجلس، ويحفظ المتطلب task_id ويصير «جارٍ» */
export async function assignReq(store, council, req, { assignee = '', assignee_individual_id = null, due_date = null } = {}, { after } = {}) {
  if (!store.tasksEnabled) { toastError('المهام غير مفعّلة'); return null; }
  let task = null;
  try {
    guard(store, council, 'إسناد المتطلب');
    const row = rowOf(store, req.id);
    task = await store.taskCreate({ ...(store.full.features?.governance && assignee_individual_id ? { assignee_individual_id } : {}), title: reqTaskTitle(council, req), link_level: 'council', link_id: String(council.id),
      ...shareDefault(store.full, store.myUserId, { link_level: 'council', link_id: council.id, assignee_individual_id }),   /* النافذة تقول من يراها */
      assignee: String(assignee || '').trim() || null, due_date: due_date || row?.due_on || null });
    if (!task) return null;
    const before = pick(row, ['task_id', 'status', 'due_on']);
    await store.actUpdate(T, req.id, { task_id: String(task.id), status: req.status === 'done' ? 'doing' : (req.status === 'na' ? 'doing' : (req.status === 'pending' ? 'doing' : req.status)),
      due_on: row?.due_on || due_date || null, updated_at: nowIso() }, `إسناد «${req.title}»`);
    await audit(store, 'req_assign', council, `إسناد «${req.title}» في «${fixCouncilName(council.name_ar)}»${assignee ? ` إلى ${assignee}` : ''}`);
    const t = task;
    offerUndo(`أُسند «${req.title}» بمهمة`, async () => { writeIn(store, council.id); await store.actUpdate(T, req.id, before); await store.taskRemove(t.id); }, after);
    after?.();
    return task;
  } catch (e) {
    if (task) await store.taskRemove(task.id).catch(() => {});
    toastError('تعذّر الإسناد: ' + (e?.message || e)); return null;
  }
}

/* مزامنة المخزَّن مع الحالة الفعلية (اكتمال المهمة، والمقاعد). هادئة: لا تراجع، ولا رسالة إلا إن أُغلقت مهمة الإكمال أو فُتحت */
let syncing = false;
export async function syncReqs(store, councils) {
  if (syncing || store.online === false || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
  const patches = syncPatches(store.full, (councils || []).filter(c => canEditReqs(store, c)));
  if (!patches.length) return 0;
  syncing = true;
  let n = 0;
  try {
    for (const p of patches) { try { await store.actUpdate(T, p.id, { status: p.status, updated_at: nowIso() }); n++; } catch { /* تبقى مشتقّة حتى المحاولة التالية */ } }
    /* متطلب تغيّر بمهمته: مهمة الإكمال تتبعه كما لو تغيّر باليد */
    const hit = new Set(patches.map(p => String(rowOf(store, p.id)?.council_id)));
    if (n) for (const c of councils) if (hit.has(String(c.id))) await syncCompletion(store, c);
  } finally { syncing = false; }
  return n;
}

/* ─── محرر القوالب (المالك) ─── */
const TT = 'req_templates';
function tGuard(store) {
  if (!canEditTemplates(store)) throw new Error('القوالب للمالك وحده');
  store.assertOnline?.('قوالب المتطلبات');
}
export async function addTemplate(store, { title, org_id = null, council_kind = null } = {}, { after } = {}) {
  const t = clip(title, MAX_TITLE);
  if (!t) { toastError('اكتب عنوان القالب'); return null; }
  try {
    tGuard(store);
    const top = liveTemplates(store.full).filter(x => String(x.org_id ?? '') === String(org_id ?? '') && String(x.council_kind ?? '') === String(council_kind ?? ''))
      .reduce((m, x) => Math.max(m, Number(x.sort_order) || 0), 0);
    const row = await store.actCreate(TT, { id: uid('rqt'), org_id: org_id || null, council_kind: council_kind || null, title: t, auto_kind: null,
      sort_order: top + 10, created_at: nowIso() }, `قالب متطلب «${t}»`);
    if (!row) return null;
    await store.logAudit?.({ action: 'req_template_add', entity_type: 'req_template', entity_id: String(row.id), summary_ar: `قالب متطلب «${t}»` });
    offerUndo(`أُضيف القالب «${t}»`, () => store.actUpdate(TT, row.id, { deleted_at: nowIso() }), after);
    after?.();
    return row;
  } catch (e) { toastError('تعذّر الإضافة: ' + (e?.message || e)); return null; }
}
export async function updateTemplate(store, tpl, patch, { after } = {}) {
  const p = {};
  if (patch.title !== undefined) { p.title = clip(patch.title, MAX_TITLE); if (!p.title) { toastError('اكتب عنوان القالب'); return false; } }
  if (patch.org_id !== undefined) p.org_id = patch.org_id || null;
  if (patch.council_kind !== undefined) p.council_kind = patch.council_kind || null;
  try {
    tGuard(store);
    const before = pick(tpl, Object.keys(p));
    await store.actUpdate(TT, tpl.id, p, `تعديل قالب «${p.title || tpl.title}»`);
    offerUndo(`عُدّل القالب «${p.title || tpl.title}»`, () => store.actUpdate(TT, tpl.id, before), after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر الحفظ: ' + (e?.message || e)); return false; }
}
export async function moveTemplate(store, items, id, dir, { after } = {}) {
  const sw = swapOrder(items, id, dir);
  if (!sw) return false;
  try { tGuard(store); for (const s of sw) await store.actUpdate(TT, s.id, { sort_order: s.to }); after?.(); return true; }
  catch (e) { toastError('تعذّر الترتيب: ' + (e?.message || e)); return false; }
}
export async function removeTemplate(store, tpl, { after } = {}) {
  try {
    tGuard(store);
    await store.actUpdate(TT, tpl.id, { deleted_at: nowIso() }, `حذف قالب «${tpl.title}»`);
    offerUndo(`حُذف القالب «${tpl.title}» (المتطلبات المبذورة باقية)`, () => store.actUpdate(TT, tpl.id, { deleted_at: null }), after);
    after?.();
    return true;
  } catch (e) { toastError('تعذّر الحذف: ' + (e?.message || e)); return false; }
}
