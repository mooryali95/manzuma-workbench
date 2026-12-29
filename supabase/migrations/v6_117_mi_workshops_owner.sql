-- v6_117 (اختياري، بقرار المالك): الورشة المفتوحة من اجتماع MI فيها نصه كاملاً، فتصير للمالك وحده ومعها ملفاتها. الورش الأخرى كما هي.
-- مستقل عن v6_116 ومتكرر بأمان. المنصة تعمل به وبدونه. ما اعتُمد من هذه الورش من أعمال ومهام يبقى في مكانه.
-- التحقق: docs/sql/v6_117_verify.sql · التراجع: docs/sql/v6_117_rollback.sql
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
  IF to_regclass('public.wb_workshops') IS NULL OR to_regprocedure('public.wb_current_role()') IS NULL THEN
    RAISE EXCEPTION 'v6_117: طبّق أولاً v6_98';
  END IF;
END $$;

DROP POLICY IF EXISTS wb_workshops_mi_owner ON public.wb_workshops;
CREATE POLICY wb_workshops_mi_owner ON public.wb_workshops AS RESTRICTIVE FOR ALL TO authenticated
  USING (mi_meeting_id IS NULL OR (select public.wb_current_role()) = 'owner')
  WITH CHECK (mi_meeting_id IS NULL OR (select public.wb_current_role()) = 'owner');

COMMIT;
