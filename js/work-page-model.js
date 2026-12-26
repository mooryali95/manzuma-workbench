/**
 * work-page-model.js (P3): نموذج صفحة المنتج والمبادرة، نقي بلا DOM.
 */
const S = (v) => (v == null ? '' : String(v));

/* الخطة العامة: مراحل العمل ومعالمه المسجّلة هنا، من كل البيانات (لا المجلس الحالي وحده) وبترتيبها.
   لا phasesOfProject: تلك تعيد مراحل المخطِّط متى وصلت خطته */
export const generalPhases = (store, itemId) => (store?.full?.project_phases || store?.state?.project_phases || [])
  .filter(p => p && !p.deleted_at && S(p.item_id) === S(itemId))
  .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
