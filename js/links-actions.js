/**
 * links-actions.js (S-2، v6.117): إضافة رابط وفكّه، كلٌّ بـ«تراجع».
 * الكتابة لمن يكتب على العمل (canWriteItem)؛ المقترِح لا يربط (الرابط ليس محتوى يُعتمد).
 * الفكّ حذف ناعم (deleted_at) فيعيده التراجع كما كان.
 */
import { riyadhToday } from './dates.js';
import { activeOn } from './governance-model.js';
import { findWorkRow, linkProblem, linkRecord, targetName, LINK_ROLES, linksOn } from './links-model.js';
import { offerUndo } from './components/undo.js';
import { toastError } from './components/toast.js';
import { writeRow } from './queue-actions.js';

/* بمجلس العمل نفسه لا بالمجلس الحالي: canWriteItem يقرؤه حين يعرف auth المجالس */
export const canLink = (store, item) => !!(linksOn(store) && item && !(store.isProposer && !store.auth?.canWriteIn) && store.canWriteItem?.(item) !== false
  && (store.auth ? store.auth.canWrite !== false : true));
/* بوابة المتجر بالمجلس الحالي: كل كتابة للرابط، و«تراجعها»، تدخل مجلس العمل قبلها */
const enter = (store, item) => { const w = findWorkRow(store.full, item?.id); return w && writeRow(store, w.table, w.row.id); };

export async function addLink(store, item, kind, id, role, { after, valid_until = null } = {}) {
  if (!canLink(store, item)) { toastError('لا تملك حق ربط العمل'); return null; }
  if (valid_until && valid_until <= riyadhToday()) { toastError('اختر تاريخ انتهاء بعد اليوم'); return null; }
  const why = linkProblem(store.full, item, kind, id, role);
  if (why) { toastError(why); return null; }
  try {
    store.assertOnline?.('رابط');
    enter(store, item);
    const record = linkRecord(store.full, item, kind, id, role);
    if (store.full.features?.governance) Object.assign(record, { valid_from: riyadhToday(), valid_until: valid_until || null, source: 'manual' });
    const row = await store.actCreate('item_links', record,
      `رابط: «${item.name || ''}» ${LINK_ROLES[role].ar} «${targetName(store.full, kind, id)}»`);
    if (!row) return null;
    await store.logAudit?.({ action: 'link_add', entity_type: 'item', entity_id: String(item.id),
      summary_ar: `ربط «${item.name || ''}»: ${LINK_ROLES[role].ar} «${targetName(store.full, kind, id)}»` });
    offerUndo(`رُبط: ${LINK_ROLES[role].ar} «${targetName(store.full, kind, id)}»`,
      () => { enter(store, item); return store.actUpdate('item_links', row.id, { deleted_at: new Date().toISOString() }); }, after);
    after?.();
    return row;
  } catch (e) {
    toastError('تعذّر الربط: ' + (e?.message || e));
    return null;
  }
}

export async function removeLink(store, link, { after } = {}) {
  const source = findWorkRow(store.full, link.item_id);
  if (!canLink(store, source?.row)) { toastError('لا تملك حق فك الرابط'); return false; }
  try {
    store.assertOnline?.('فكّ رابط');
    enter(store, source.row);
    await store.actUpdate('item_links', link.id, { deleted_at: new Date().toISOString() });
    const name = targetName(store.full, link.target_kind, link.target_id);
    await store.logAudit?.({ action: 'link_remove', entity_type: 'item', entity_id: String(link.item_id),
      summary_ar: `فكّ رابط: ${LINK_ROLES[link.role]?.ar || ''} «${name}»` });
    /* التراجع لا يعيد رابطاً أُعيد إنشاؤه في الأثناء (الفهرس الفريد للحي) */
    offerUndo(`فُكّ الرابط مع «${name}»`, async () => {
      const dup = (store.full.item_links || []).some(l => activeOn(l) && String(l.id) !== String(link.id) && String(l.item_id) === String(link.item_id)
        && l.target_kind === link.target_kind && String(l.target_id) === String(link.target_id) && l.role === link.role);
      if (dup) return;
      enter(store, source.row);
      await store.actUpdate('item_links', link.id, { deleted_at: null });
    }, after);
    after?.();
    return true;
  } catch (e) {
    toastError('تعذّر فكّ الرابط: ' + (e?.message || e));
    return false;
  }
}

/* اختيار الدور ثم الإضافة (يُستدعى بعد اختيار الهدف من منتقي الروابط) */
export async function pickRoleAndLink(store, item, kind, id, { openForm, after } = {}) {
  const fields = [{ name: 'role', label: `دور الرابط مع «${targetName(store.full, kind, id)}»`, type: 'select', value: 'serves', required: true,
    options: Object.entries(LINK_ROLES).map(([k, r]) => ({ value: k, label: `${r.icon} ${r.ar}` })) }];
  if (store.full.features?.governance) fields.push({ name: 'valid_until', type: 'date', label: 'ينتهي الارتباط مع بداية هذا اليوم (اختياري)' });
  openForm({ title: '＋ ربط', confirmLabel: 'اربط', fields,
    intro: 'الموطن لا يتغير؛ يظهر العمل في المكان المرتبط بشارة 🔗، والمالية تبقى في موطنه.',
    confirm: async (d) => { const r = await addLink(store, item, kind, id, d.role, { after, valid_until: d.valid_until }); return r ? undefined : false; } });
}
