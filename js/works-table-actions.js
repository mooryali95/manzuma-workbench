/**
 * works-table-actions.js (R5 «مكتب التشغيل»): تنفيذ خطة الجدول (works-table-model: editPlan) بأفعال المتجر القائمة وحدها
 * (setStatus · actUpdate · restoreArchived)، فتمر الكتابة بطابور «دون اتصال» نفسه (outbox-adapter) والمقترحات والصلاحيات.
 * كـexecPlan في queue-actions.js: خطوة خطوة، وكل خطوة ناجحة تُسجَّل مع عكسها؛ فشل خطوة ← عكس ما طُبّق (بما فيه دفعات الأرشفة
 * تُستعاد) ثم يُرمى الخطأ. إن فشل العكس نفسه يُرمى الخطأ ومعه e.undo («تراجع» قابل للاستئناف لما بقي مطبّقاً).
 * الأرشفة حساسة: تُرفض دون اتصال (SENSITIVE_REASON.archive). بلا DOM.
 */
import { groupStatus } from './works-table-model.js';

const FIELD_PATCH = {
  owner: (v) => ({ owner: v || null }),
  pf: (v) => ({ portfolio_override_id: v || null }),
  due: (v) => ({ end_date: v || null }),
  line: (v) => ({ parent_id: v || null })   /* T5: «تغيير الوسم…» (الخط) انتقل من «الإدارة» */
};
const LABEL = { owner: 'تعديل المسؤول من جدول الأعمال', pf: 'نقل محفظة من جدول الأعمال', due: 'تعديل الموعد من جدول الأعمال', line: 'تغيير الخط من جدول الأعمال' };

/* الوحدات الذرية للتنفيذ: مجموعة حالة (setStatus بدفعة) أو حقل لصف واحد؛ لكلٍّ run وundo */
export function units(store, plan) {
  const out = [];
  const archive = !!plan.sensitive;
  for (const g of groupStatus(plan.steps)) {
    const befores = plan.steps.filter(s => s.field === 'status' && s.table === g.table && s.after === g.status);
    const u = { kind: 'status', table: g.table, ids: g.ids, batch: null };
    u.run = async () => { const b = await store.setStatus(g.table, g.ids, g.status); if (archive) u.batch = b; };
    u.undo = async () => {
      if (archive && u.batch) return store.restoreArchived(u.batch);
      const by = new Map();
      for (const s of befores) { if (!by.has(s.before)) by.set(s.before, []); by.get(s.before).push(s.id); }
      for (const [st, ids] of by) await store.setStatus(g.table, ids, st);
    };
    out.push(u);
  }
  for (const s of plan.steps) {
    if (!FIELD_PATCH[s.field]) continue;
    const table = s.field === 'due' ? 'project_phases' : s.table, id = s.field === 'due' ? s.phaseId : s.id;
    out.push({ kind: s.field, table, ids: [id],
      run: () => store.actUpdate(table, id, FIELD_PATCH[s.field](s.after), LABEL[s.field]),
      undo: () => store.actUpdate(table, id, FIELD_PATCH[s.field](s.before), 'تراجع: ' + LABEL[s.field]) });
  }
  return out;
}

/* العكس قابل للاستئناف: ما عُكس يُعلَّم فلا يُعاد */
async function revert(done, reverted) {
  for (let i = done.length - 1; i >= 0; i--) {
    if (reverted.has(i)) continue;
    await done[i].undo();
    reverted.add(i);
  }
}

/* execEdit(store, plan) → undo() */
export async function execEdit(store, plan) {
  if (!plan || plan.empty) return null;
  if (plan.sensitive && !store.online) throw Object.assign(new Error(store.offlineReason('archive')), { code: 'OFFLINE_SENSITIVE' });
  return runUnits(units(store, plan));
}
/* تنفيذ وحدات { run, undo } بالترتيب: الكل أو لا شيء، ثم «تراجع» واحد. يستعمله النقل كذلك (move-dialog.js) */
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
