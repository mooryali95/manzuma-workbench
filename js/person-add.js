/**
 * person-add.js (v6_115): فرد يُضاف من داخل كيان يُحفظ هو وانتماؤه إليه معاً أو لا يُحفظ شيء.
 * يقرؤها نموذج «الموارد»، ومقعد المجلس، وبطاقة الورشة، ومساحة العمل. بلا الترحيل: لا شيء يتغير.
 */
import { sharingOn } from './task-core.js';
import { canTaskOrg, taskOrgCtx } from './task-pf-model.js';

/* المالك، أو من يحرر مجلساً في الكيان (مرآة wb_add_person_in) */
export const canAddInside = (store, orgId) => orgId != null && orgId !== '' && sharingOn(store?.full)
  && !!store.adapter?.addPersonIn && canTaskOrg(taskOrgCtx(store), orgId);

export async function addPersonInside(store, orgId, rec) {
  store.markLocalWrite();
  store.assertOnline('person');
  const row = await store.adapter.addPersonIn(String(orgId), rec);
  await store.reload().catch(() => {});   /* حُفظ في الخادم؛ وفشل القراءة لا يعني فشل الإضافة */
  return row;
}
/* داخل الكيان إن جاز وكان متصلاً، وإلا null: فيضيف المستدعي كما كان يفعل */
export const addInsideOrNull = (store, orgId, rec) => (canAddInside(store, orgId) && store.online !== false ? addPersonInside(store, orgId, rec) : null);
/* الكيان الذي يعمل فيه المستخدم الآن */
export const councilOrg = (full, cid) => (full?.councils || []).find(c => String(c.id) === String(cid))?.org_id ?? null;
