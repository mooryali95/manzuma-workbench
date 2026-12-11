/**
 * links-actions.js (S-2، v6.117): إضافة رابط وفكّه، كلٌّ بـ«تراجع».
 * الكتابة لمن يكتب على العمل (canWriteItem)؛ المقترِح لا يربط (الرابط ليس محتوى يُعتمد).
 * الفكّ حذف ناعم (deleted_at) فيعيده التراجع كما كان.
 */
import { linkProblem, linkRecord, targetName, LINK_ROLES, linksOn } from './links-model.js';
import { offerUndo } from './components/undo.js';
import { toastError } from './components/toast.js';

export const canLink = (store, item) => !!(linksOn(store) && item && !store.isProposer && store.canWriteItem?.(item) !== false
  && (store.auth ? store.auth.canWrite !== false : true));

export async function addLink(store, item, kind, id, role, { after } = {}) {
  const why = linkProblem(store.full, item, kind, id, role);
  if (why) { toastError(why); return null; }
  try {
    store.assertOnline?.('رابط');
    const row = await store.actCreate('item_links', linkRecord(store.full, item, kind, id, role),
      `رابط: «${item.name || ''}» ${LINK_ROLES[role].ar} «${targetName(store.full, kind, id)}»`);
    if (!row) return null;
    await store.logAudit?.({ action: 'link_add', entity_type: 'item', entity_id: String(item.id),
      summary_ar: `ربط «${item.name || ''}»: ${LINK_ROLES[role].ar} «${targetName(store.full, kind, id)}»` });
    offerUndo(`رُبط: ${LINK_ROLES[role].ar} «${targetName(store.full, kind, id)}»`,
      () => store.actUpdate('item_links', row.id, { deleted_at: new Date().toISOString() }), after);
    after?.();
    return row;
  } catch (e) {
    toastError('تعذّر الربط: ' + (e?.message || e));
    return null;
  }
}

export async function removeLink(store, link, { after } = {}) {
  try {
    store.assertOnline?.('فكّ رابط');
    await store.actUpdate('item_links', link.id, { deleted_at: new Date().toISOString() });
    const name = targetName(store.full, link.target_kind, link.target_id);
    await store.logAudit?.({ action: 'link_remove', entity_type: 'item', entity_id: String(link.item_id),
      summary_ar: `فكّ رابط: ${LINK_ROLES[link.role]?.ar || ''} «${name}»` });
    /* التراجع لا يعيد رابطاً أُعيد إنشاؤه في الأثناء (الفهرس الفريد للحي) */
    offerUndo(`فُكّ الرابط مع «${name}»`, async () => {
      const dup = (store.full.item_links || []).some(l => !l.deleted_at && String(l.id) !== String(link.id) && String(l.item_id) === String(link.item_id)
        && l.target_kind === link.target_kind && String(l.target_id) === String(link.target_id) && l.role === link.role);
      if (!dup) await store.actUpdate('item_links', link.id, { deleted_at: null });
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
  openForm({ title: '＋ ربط', confirmLabel: 'اربط', fields,
    intro: 'الموطن لا يتغير؛ يظهر العمل في المكان المرتبط بشارة 🔗، والمالية تبقى في موطنه.',
    confirm: async (d) => { const r = await addLink(store, item, kind, id, d.role, { after }); return r ? undefined : false; } });
}
