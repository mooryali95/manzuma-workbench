// معالج فشل «ناعم»: بدل الابتلاع الصامت (.catch(() => {})) نُسجّل تحذيراً موسوماً
// في الطرفية دون أن نرمي، فيبقى السلوك كما هو ويصير الخطأ مرئياً عند التشخيص.
export function softFail(tag) {
  return (err) => {
    try { console.warn(`[soft-fail] ${tag}:`, err?.message || err); } catch { /* لا شيء */ }
  };
}
