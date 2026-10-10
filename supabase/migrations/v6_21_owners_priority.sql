-- ═══════════════════════════════════════════════════════════════
-- v6.21 · مسؤول المبادرة + أولوية المهام وتكرارها
-- إضافات فقط، آمنة للتشغيل أكثر من مرة. التطبيق يعمل قبلها وبعدها:
-- الحقول الجديدة تظهر في الواجهة تلقائياً بعد تطبيقها.
-- 1) wb_items.orbit_owner: اسم المسؤول عن المبادرة/المشروع (نص حر كما يُقال في الاجتماع)
-- 2) wb_tasks.priority: 1 عادية · 2 مهمة (الافتراضي) · 3 عاجلة
-- 3) wb_tasks.recur: تكرار المهمة (يومي · أسبوعي · شهري)؛ إنجازها يولّد التالية
-- الصلاحيات: لا تغيير. الأعمدة ترث سياسات الجدولين القائمة
-- (العناصر بصلاحية الكتابة في المجلس، والمهام لمالكها فقط).
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS orbit_owner text;
DO $$ BEGIN
  ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_orbit_owner_len
    CHECK (orbit_owner IS NULL OR length(btrim(orbit_owner)) BETWEEN 1 AND 80);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.wb_tasks ADD COLUMN IF NOT EXISTS priority smallint NOT NULL DEFAULT 2;
DO $$ BEGIN
  ALTER TABLE public.wb_tasks ADD CONSTRAINT wb_tasks_priority_range CHECK (priority BETWEEN 1 AND 3);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.wb_tasks ADD COLUMN IF NOT EXISTS recur text;
DO $$ BEGIN
  ALTER TABLE public.wb_tasks ADD CONSTRAINT wb_tasks_recur_kind CHECK (recur IS NULL OR recur IN ('daily','weekly','monthly'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- تحقق سريع بعد التطبيق (يجب أن يعيد ثلاثة صفوف):
-- SELECT table_name, column_name FROM information_schema.columns
--  WHERE table_schema = 'public' AND column_name IN ('orbit_owner','priority','recur');
