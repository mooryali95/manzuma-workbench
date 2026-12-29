/**
 * works-table-actions.js (R5 «مكتب التشغيل»): تنفيذ خطة الجدول (works-table-model: editPlan) بأفعال المتجر القائمة وحدها
 * (setStatus · actUpdate · restoreArchived)، فتمر الكتابة بطابور «دون اتصال» نفسه (outbox-adapter) والمقترحات والصلاحيات.
 * كـexecPlan في queue-actions.js: خطوة خطوة، وكل خطوة ناجحة تُسجَّل مع عكسها؛ فشل خطوة ← عكس ما طُبّق (بما فيه دفعات الأرشفة
 * تُستعاد) ثم يُرمى الخطأ. إن فشل العكس نفسه يُرمى الخطأ ومعه e.undo («تراجع» قابل للاستئناف لما بقي مطبّقاً).
 * الأرشفة حساسة: تُرفض دون اتصال (SENSITIVE_REASON.archive). بلا DOM.
 */
import { groupStatus } from './works-table-model.js';
import { writeRow } from './queue-actions.js';
import { undoable } from './one-op.js';
import { sharingOn } from './task-core.js';
import { ownerPatch } from './responsible.js';

const FIELD_PATCH = {
  owner: (v) => ({ owner: v || null }),
  pf: (v) => ({ portfolio_override_id: v || null }),
  due: (v) => ({ end_date: v || null }),
  line: (v) => ({ parent_id: v || null })   /* T5: «تغيير الوسم…» (الخط) انتقل من «الإدارة» */
};
const LABEL = { owner: 'تعديل المسؤول من جدول الأعمال', pf: 'نقل محفظة من جدول الأعمال', due: 'تعديل الموعد من جدول الأعمال', line: 'تغيير الخط من جدول الأعمال' };

/* الوحدات الذرية للتنفيذ: مجموعة حالة (setStatus بدفعة) أو حقل لصف واحد؛ لكلٍّ run وundo، وكلاهما يدخل مجلس الصف الآن قبل أن يكتب */
export function units(store, plan) {
  const out = [];
  const archive = !!plan.sensitive;
  for (const g of groupStatus(plan.steps)) {
    const befores = plan.steps.filter(s => s.field === 'status' && s.table === g.table && s.after === g.status);
    const u = { kind: 'status', table: g.table, ids: g.ids, batch: null };
    u.run = async () => { writeRow(store, g.table, g.ids[0]); const b = await store.setStatus(g.table, g.ids, g.status); if (archive) u.batch = b; };
    u.undo = async () => {
      writeRow(store, g.table, g.ids[0]);
      if (archive && u.batch) return store.restoreArchived(u.batch);
      const by = new Map();
      for (const s of befores) { if (!by.has(s.before)) by.set(s.before, []); by.get(s.before).push(s.id); }
      for (const [st, ids] of by) { writeRow(store, g.table, ids[0]); await store.setStatus(g.table, ids, st); }
    };
    out.push(u);
  }
  for (const s of plan.steps) {
    if (!FIELD_PATCH[s.field]) continue;
    const table = s.field === 'due' ? 'project_phases' : s.table, id = s.field === 'due' ? s.phaseId : s.id;
    const own = s.field === 'owner' && sharingOn(store.full) && ownerPatch(store.full, s.after, s.was);
    const to = own || (s.was ? { owner: s.after || null, orbit_owner: s.after || null } : FIELD_PATCH[s.field](s.after)), back = own ? Object.fromEntries(Object.keys(own).map(k => [k, s.was[k]])) : s.was || FIELD_PATCH[s.field](s.before);
    out.push({ kind: s.field, table, ids: [id],
      ...(s.field === 'pf' || s.field === 'line' ? { check: (seen) => unmoved(store, { table, id, patch: to }, seen) } : {}),
      run: () => { writeRow(store, table, id); return store.actUpdate(table, id, to, LABEL[s.field]); },
      undo: () => { writeRow(store, table, id); return store.actUpdate(table, id, back, 'تراجع: ' + LABEL[s.field]); } });
  }
  return out;
}

/* تراجع الموضع لا يعيد ما نُقل بعده: ما كتبه الفعل ({ table, id, patch }) يجب أن يبقى كما كتبه، وإلا صار السجل في مكان ثالث.
   seen: حقول كتبتها خطوة لاحقة من الدفعة نفسها، فهي المرجع لا الأقدم */
export const MOVED_SINCE = 'تغيّر الموضع بعد النقل. راجع الموضع الحالي قبل التراجع';
export const unmoved = (store, { table, id, patch }, seen = new Set()) => {
  const row = (store.full?.[table] || []).find(r => String(r.id) === String(id));
  if (!row) throw new Error(MOVED_SINCE);
  for (const [k, v] of Object.entries(patch)) {
    const f = [table, id, k].join('|');
    if (!seen.has(f) && String(row[k] ?? '') !== String(v ?? '')) throw new Error(MOVED_SINCE);
    seen.add(f);
  }
};

/* العكس قابل للاستئناف: ما عُكس يُعلَّم فلا يُعاد. وu.check (إن وُجد) لكل ما لم يُعكس قبل أي كتابة: إما الكل أو لا شيء */
async function revert(done, reverted) {
  const seen = new Set();
  for (let i = done.length - 1; i >= 0; i--) if (!reverted.has(i)) done[i].check?.(seen);
  for (let i = done.length - 1; i >= 0; i--) {
    if (reverted.has(i)) continue;
    await done[i].undo();
    reverted.add(i);
  }
}

/* execEdit(store, plan) → undo(). الفعل عملية واحدة في «سجل المنصة»، و«تراجعه» عملية */
export async function execEdit(store, plan) {
  if (!plan || plan.empty) return null;
  if (plan.sensitive && !store.online) throw Object.assign(new Error(store.offlineReason('archive')), { code: 'OFFLINE_SENSITIVE' });
  return undoable(store, (s) => runUnits(units(s, plan)));
}
/* تنفيذ وحدات { run, undo } بالترتيب: الكل أو لا شيء، ثم «تراجع» واحد. يستعمله النقل كذلك (move-dialog.js)، ودفعته تُولَّد خطوة خطوة */
export async function runUnits(list) {
  const done = [];
  try {
    for (const u of list) { await u.run(); done.push(u); }
  } catch (e) {
    const reverted = new Set();
    try { await revert(done, reverted); e.reverted = done.length; }
    catch { e.undo = () => revert(done, reverted); e.partial = done.length - reverted.size; }
    throw e;
  }
  const reverted = new Set();
  return () => revert(done, reverted);
}
