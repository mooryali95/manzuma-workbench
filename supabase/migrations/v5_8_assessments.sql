-- ═══════════════════════════════════════════════════════════════
-- v5.8 — التقييمات (استكمال)
-- طُبّق v5.8 سابقاً من لوحة Supabase دون ملف، وأظهر launch_check نقصه.
-- آمن للتشغيل أكثر من مرة. لا يحذف ولا يعدّل أي بيانات.
-- 1) جدول wb_assessments إن لم يكن موجوداً (مع RLS). إن كان موجوداً
--    لا يُمس، ولا تُغيَّر سياساته.
-- 2) دالة wb_latest_assessments: أحدث تقييم لكل كيان أو فرد.
--    تعمل بصلاحية المستدعي، فتسري عليها سياسات الجدول نفسها.
-- ═══════════════════════════════════════════════════════════════

-- ─── 1) الجدول ───
DO $$
BEGIN
  IF to_regclass('public.wb_assessments') IS NULL THEN
    CREATE TABLE public.wb_assessments (
      id              text PRIMARY KEY DEFAULT gen_random_uuid()::text,
      target_type     text NOT NULL CHECK (target_type IN ('entity','individual')),
      target_id       text NOT NULL,
      dimensions      jsonb NOT NULL DEFAULT '{}'::jsonb,
      competencies    jsonb NOT NULL DEFAULT '{}'::jsonb,
      overall_score   numeric(3,1),
      comp_score      numeric(3,1),
      maturity_label  text,
      notes           text,
      assessor_email  text,
      created_at      timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_wb_assessments_target
      ON public.wb_assessments(target_type, target_id, created_at DESC);
    ALTER TABLE public.wb_assessments ENABLE ROW LEVEL SECURITY;
    CREATE POLICY wb_assessments_read ON public.wb_assessments FOR SELECT TO authenticated
      USING (public.wb_current_role() IN ('owner','editor','contributor','viewer'));
    CREATE POLICY wb_assessments_write ON public.wb_assessments FOR INSERT TO authenticated
      WITH CHECK (public.wb_current_role() IN ('owner','editor'));
    REVOKE ALL ON public.wb_assessments FROM anon;
    GRANT SELECT, INSERT ON public.wb_assessments TO authenticated;
  END IF;
END $$;

-- ─── 2) أحدث تقييم لكل هدف ───
CREATE OR REPLACE FUNCTION public.wb_latest_assessments()
RETURNS SETOF public.wb_assessments
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT DISTINCT ON (target_type, target_id) *
  FROM wb_assessments
  ORDER BY target_type, target_id, created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.wb_latest_assessments() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_latest_assessments() TO authenticated;

-- تحقق سريع: يجب أن يعيد صفاً واحداً بقيمتين true
-- SELECT to_regclass('public.wb_assessments') IS NOT NULL AS table_ok,
--        EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'wb_latest_assessments') AS fn_ok;
