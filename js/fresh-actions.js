/**
 * fresh-actions.js (H0)
 * أفعال «البداية الجديدة» و«مكتبة الأرشيف» خارج Store (واجهته العامة ثابتة: tests/store-split.test.mjs).
 */
import { freshPlan, freshOps, freshSummary, freshBatchId } from './fresh-start-model.js';
import { importPlan, importSummary } from './library-model.js';
import { myTasks, writtenTasks } from './task-core.js';
import { flatWorkPlan } from './portfolio-model.js';
import { uid } from './models.js';
import { inOneOp } from './one-op.js';
import { softFail } from './soft-fail.js';

/* H0: «البداية الجديدة» — أرشفة كل المحتوى في دفعة fresh-<اليوم> (لا حذف)، ويبقى الهيكل. التراجع: restoreArchived(batch) */
export async function freshStart(store, today) {
  if (store.auth && !store.auth.isOwner) throw new Error('البداية الجديدة للمالك وحده');
  if (!store.lifecycleEnabled) throw new Error('يحتاج ترحيل دورة الحياة (v6.64)');
  store.assertOnline('fresh');
  if (store.pendingWrites > 0) throw Object.assign(new Error('لديك تعديلات بانتظار الإرسال؛ أرسلها أو احسمها قبل البداية الجديدة'), { code: 'OUTBOX_PENDING' });
  const plan = freshPlan(store.full, { tasks: myTasks(store) });
  if (plan.empty) return null;
  const batch = freshBatchId(store.full, today);
  await inOneOp(store, async (s) => {
    for (const op of freshOps(plan)) await s.setStatus(op.table, op.ids, 'archived', { batch, audit: false });
  });
  await store.logAudit({ action: 'fresh_start', entity_type: 'workspace', entity_id: batch, summary_ar: 'البداية الجديدة: ' + freshSummary(plan) }).catch(softFail('store:fresh'));
  return { batch, plan };
}
/* H0: الاستيراد من «مكتبة الأرشيف» نسخاً إلى محفظة (وخط اختياري). يعيد ما أُنشئ للتراجع */
export const importFromLibrary = (store, entry, opts) => inOneOp(store, (s) => copyFromLibrary(s, entry, opts));
async function copyFromLibrary(store, entry, { portfolioId, lineId = null, take = {} } = {}) {
  store.assertWrite();
  const pf = (store.full?.portfolios || []).find(p => String(p.id) === String(portfolioId) && !p.deleted_at);
  if (!pf) throw new Error('اختر المحفظة');
  const plan = importPlan(store.full, entry, { take, tasks: writtenTasks(store), makeId: (t) => uid(t === 'concepts' ? 'cn' : t === 'project_phases' ? 'ph' : 'itm') });
  const lib = !!store.full?.features?.library;   /* قبل ترحيل v6_96 لا عمود imported_from */
  const strip = (f) => { if (lib) return f; const { imported_from, ...r } = f; return r; };
  const created = [];
  try {
    let line = lineId;
    if (plan.concept) {
      await store.actCreate('concepts', { ...strip(plan.concept.fields), id: plan.concept.id, portfolio_id: pf.id, is_active: true,
        ...(pf.council_id ? { council_id: pf.council_id } : {}) }, 'استيراد من الأرشيف');
      created.push({ table: 'concepts', id: plan.concept.id });
      line = plan.concept.id;
    }
    for (const it of plan.items) {
      const fp = flatWorkPlan(store.full, { portfolioId: pf.id, lineId: line, councilId: pf.council_id || null }, () => uid('cn'));
      if (fp.createLine) { await store.actCreate('concepts', fp.createLine, 'خط افتراضي للمحفظة'); created.push({ table: 'concepts', id: fp.createLine.id }); }
      await store.actCreate(it.table, { ...strip(it.fields), id: it.id, is_active: true, ...fp.patch,
        ...(it.parentItemId ? { parent_item_id: it.parentItemId } : {}) }, 'استيراد من الأرشيف');
      created.push({ table: it.table, id: it.id });
    }
    for (const p of plan.phases) { await store.actCreate('project_phases', { ...p.fields, id: p.id }, 'استيراد من الأرشيف'); created.push({ table: 'project_phases', id: p.id }); }
    if (store.tasksEnabled) for (const t of plan.tasks) { const r = await store.taskCreate(t); if (r) created.push({ table: 'tasks', id: r.id }); }
  } catch (e) {
    /* لا نصف استيراد: ما أُنشئ يُزال ثم يُبلَّغ الخطأ */
    await undoLibraryImport(store, created).catch(softFail('import:rollback'));
    throw e;
  }
  await store.logAudit({ action: 'library_import', entity_type: entry.tb, entity_id: String(entry.id),
    summary_ar: `استيراد «${entry.name}» من الأرشيف إلى «${pf.name || pf.name_ar || pf.id}»: ${importSummary(plan)}` }).catch(softFail('store:import'));
  return { created, plan };
}
/* تراجع الاستيراد: ما أُنشئ يُحذف بعكس الترتيب (الأعمال والمفاهيم إلى المحذوفات) */
export const undoLibraryImport = (store, created = []) => inOneOp(store, async (s) => {
  for (const c of created.slice().reverse()) {
    if (c.table === 'tasks') await s.taskRemove(c.id);
    else await s.actRemove(c.table, c.id);
  }
});

