-- ═══════════════════════════════════════════════════════════════
-- v6.31 · خط الأساس وسجل الإنجاز اليومي للخطط
-- آمن للتكرار. أعمدة وجدول جدد فقط. يُشغَّل بعد v6_30_planner_sync.sql.
--
-- wb_plans.baseline       لقطة تواريخ المهام: تُثبَّت تلقائياً عند أول مزامنة
--                         للخطة، ويعيد المحرر تثبيتها بـ wb_plan_set_baseline.
-- wb_plan_history         نقطة لكل خطة في كل يوم (المخطط والفعلي) تكتبها دالة
--                         planner-sync؛ منها يُرسم منحنى «المخطط مقابل الفعلي».
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE public.wb_plans ADD COLUMN IF NOT EXISTS baseline    jsonb;
ALTER TABLE public.wb_plans ADD COLUMN IF NOT EXISTS baseline_at timestamptz;
ALTER TABLE public.wb_plans ADD COLUMN IF NOT EXISTS baseline_by text;

CREATE TABLE IF NOT EXISTS public.wb_plan_history (
  plan_id  text NOT NULL REFERENCES public.wb_plans(id) ON DELETE CASCADE,
  day      date NOT NULL,
  planned  smallint NOT NULL CHECK (planned BETWEEN 0 AND 100),
  actual   smallint NOT NULL CHECK (actual  BETWEEN 0 AND 100),
  PRIMARY KEY (plan_id, day)
);

ALTER TABLE public.wb_plan_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_plan_history_read ON public.wb_plan_history;
CREATE POLICY wb_plan_history_read ON public.wb_plan_history FOR SELECT TO authenticated
  USING ((select public.wb_can_read()));
REVOKE ALL ON public.wb_plan_history FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.wb_plan_history FROM authenticated;
GRANT SELECT ON public.wb_plan_history TO authenticated;

-- ─── إعادة تثبيت خط الأساس (المحررون): تواريخ الخطة الحالية تصبح المرجع ───
CREATE OR REPLACE FUNCTION public.wb_plan_set_baseline(p_plan text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d jsonb; t timestamptz := now();
BEGIN
  IF NOT public.wb_can_write() THEN RAISE EXCEPTION 'تثبيت خط الأساس للمحررين فقط'; END IF;
  SELECT data INTO d FROM public.wb_plans WHERE id = p_plan;
  IF d IS NULL THEN RAISE EXCEPTION 'الخطة غير موجودة في النسخة المزامَنة'; END IF;
  UPDATE public.wb_plans SET
    baseline = jsonb_build_object(
      'at', to_char(t AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD'),
      'end', (SELECT max(x->>'finish') FROM jsonb_array_elements(d->'tasks') x),
      'tasks', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x->>'id', 'start', x->>'start', 'finish', x->>'finish'))
                         FROM jsonb_array_elements(d->'tasks') x WHERE x ? 'id' AND x->>'id' IS NOT NULL), '[]'::jsonb)),
    baseline_at = t,
    baseline_by = coalesce((SELECT email FROM public.wb_user_roles WHERE user_id = auth.uid()), 'unknown')
  WHERE id = p_plan;
  RETURN t;
END $$;
REVOKE EXECUTE ON FUNCTION public.wb_plan_set_baseline(text) FROM public, anon;
GRANT  EXECUTE ON FUNCTION public.wb_plan_set_baseline(text) TO authenticated;
