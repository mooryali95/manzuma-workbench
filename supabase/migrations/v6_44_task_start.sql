-- ═══════════════════════════════════════════════════════════════
-- v6.44 · بداية المهمة: مدة على «الخط الزمني» في مهامي
-- إضافة فقط، آمنة للتشغيل أكثر من مرة. التطبيق يعمل قبلها وبعدها:
-- قبلها يُسحب الموعد وحده، وبعدها تُسحب طرفا الشريط لتغيير البداية والموعد.
-- wb_tasks.start_date: اختيارية؛ فارغة = المهمة يوم واحد (يوم موعدها).
-- الصلاحيات: لا تغيير. العمود يرث سياسة المهام القائمة (لمالكها فقط).
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE public.wb_tasks ADD COLUMN IF NOT EXISTS start_date date;
DO $$ BEGIN
  ALTER TABLE public.wb_tasks ADD CONSTRAINT wb_tasks_start_before_due
    CHECK (start_date IS NULL OR due_date IS NULL OR start_date <= due_date);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- تحقق سريع بعد التطبيق (يجب أن يعيد صفاً واحداً):
-- SELECT column_name FROM information_schema.columns
--  WHERE table_schema = 'public' AND table_name = 'wb_tasks' AND column_name = 'start_date';
