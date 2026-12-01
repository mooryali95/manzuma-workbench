-- v6.56: سجل تدقيق البيانات (wb_audit)
-- كل إضافة/تعديل/حذف على الجداول الأساسية يُسجَّل بصورة الصف قبل وبعد (jsonb).
-- القراءة للمالك فقط (wb_current_role() = 'owner')، والكتابة عبر دالة المشغّل فقط.
-- قابل للتشغيل أكثر من مرة (idempotent). الشرح في docs/AUDIT.md

CREATE TABLE IF NOT EXISTS public.wb_audit (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  actor      uuid DEFAULT auth.uid(),
  table_name text NOT NULL,
  row_id     text,
  action     text NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
  old_row    jsonb,
  new_row    jsonb
);

CREATE INDEX IF NOT EXISTS wb_audit_row_idx ON public.wb_audit (table_name, row_id, at DESC);
CREATE INDEX IF NOT EXISTS wb_audit_at_idx  ON public.wb_audit (at DESC);

ALTER TABLE public.wb_audit ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_audit_owner_read ON public.wb_audit;
CREATE POLICY wb_audit_owner_read ON public.wb_audit FOR SELECT TO authenticated
  USING ((select public.wb_current_role()) = 'owner');
-- لا سياسات إضافة/تعديل/حذف: الكتابة عبر wb_audit_row() (SECURITY DEFINER) فقط
REVOKE ALL ON public.wb_audit FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.wb_audit FROM authenticated;
GRANT SELECT ON public.wb_audit TO authenticated;

-- دالة المشغّل: صف لكل تغيير؛ التعديل يُسجَّل فقط إن تغيّر الصف فعلاً
CREATE OR REPLACE FUNCTION public.wb_audit_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o jsonb;
  n jsonb;
  r jsonb;
  rid text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN o := to_jsonb(OLD); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN n := to_jsonb(NEW); END IF;
  IF TG_OP = 'UPDATE' AND o IS NOT DISTINCT FROM n THEN RETURN NULL; END IF;
  r := coalesce(n, o);
  -- المعرّف: id إن وُجد، وإلا (صلاحيات المجالس) user_id:council_id
  rid := coalesce(r->>'id',
                  nullif(concat_ws(':', r->>'user_id', r->>'council_id'), ''));
  INSERT INTO public.wb_audit (actor, table_name, row_id, action, old_row, new_row)
  VALUES (auth.uid(), TG_TABLE_NAME, rid, TG_OP, o, n);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_audit_row() FROM PUBLIC, anon, authenticated;

-- ربط المشغّل بالجداول الموجودة فقط
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['wb_items', 'wb_concepts', 'wb_portfolios', 'wb_brands',
                           'wb_councils', 'wb_decisions', 'wb_council_access'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS wb_audit_trg ON public.%I', t);
      EXECUTE format('CREATE TRIGGER wb_audit_trg AFTER INSERT OR UPDATE OR DELETE ON public.%I '
                     'FOR EACH ROW EXECUTE FUNCTION public.wb_audit_row()', t);
    END IF;
  END LOOP;
END $$;

-- الاحتفاظ: حذف ما هو أقدم من N يوماً — الطريق الوحيد لحذف صفوف التدقيق
-- v6.56: يُسمح للمالك، ولأدوار القاعدة المميّزة (pg_cron ومحرر SQL) حيث auth.uid() فارغ.
-- نفحص session_user لا current_user: داخل SECURITY DEFINER يصير current_user مالك الدالة.
CREATE OR REPLACE FUNCTION public.wb_audit_prune(days int DEFAULT 365)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n bigint;
BEGIN
  -- عبر REST يتصل PostgREST بـ authenticator ثم SET ROLE، فيُقرأ الدور من مطالبات الطلب أيضاً
  IF session_user NOT IN ('postgres', 'supabase_admin')
     AND coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role'
     AND public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only';
  END IF;
  IF days IS NULL OR days < 30 THEN RAISE EXCEPTION 'days must be >= 30'; END IF;
  DELETE FROM public.wb_audit WHERE at < now() - make_interval(days => days);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wb_audit_prune(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wb_audit_prune(int) TO authenticated, service_role;

-- تحقق:
-- SELECT table_name, action, count(*) FROM public.wb_audit GROUP BY 1, 2;
