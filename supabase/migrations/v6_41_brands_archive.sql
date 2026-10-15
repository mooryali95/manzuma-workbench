-- ═══════════════════════════════════════════════════════════════
-- v6.41 · خطة مستقلة لكل براند، وأرشفة المفاهيم
-- آمن للتكرار. عمود جديد فقط. يُشغَّل بعد v6_10_brands_tasks.sql.
--
-- البراند هو المنتج الذي يختاره المستخدم من قائمة المنتجات، وله خطة احترافية
-- منفصلة عن خطة المنتج في مُخطِّط بصيرة. الربط بمعرّف الخطة كما في wb_items.
-- بلا هذا الترحيل تعمل صفحة البراندات كاملة، وتطلب بطاقة «خطة البراند» تطبيقه.
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE public.wb_brands ADD COLUMN IF NOT EXISTS planner_project_id text;
CREATE INDEX IF NOT EXISTS idx_wb_brands_plan ON public.wb_brands(planner_project_id);

-- ─── أرشفة المفاهيم ───
-- المفهوم المؤرشف وما تحته يغيب عن الصفحات والخطة الشاملة ويبقى في «🗄 الأرشيف» قابلاً للاستعادة.
ALTER TABLE public.wb_concepts ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.wb_concepts ADD COLUMN IF NOT EXISTS archived_by text;
CREATE INDEX IF NOT EXISTS idx_wb_concepts_archived ON public.wb_concepts(archived_at) WHERE archived_at IS NOT NULL;
