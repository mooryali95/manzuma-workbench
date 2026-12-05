-- v6.77: سد فجوة التدقيق G1 — تغييرات الصلاحيات في wb_audit، وقراءة مصفّاة للمالك
-- 1) المشغّل wb_audit_row يحجب الأعمدة السرية (الرموز والأسرار والبصمات) قبل الكتابة، لأي جدول.
-- 2) ربط المشغّل بـ wb_user_roles و wb_org_access و wb_invites.
-- 3) wb_audit_list: قراءة بالصفحات والمرشّحات (الجدول، الفاعل، المدى الزمني) للمالك فقط.
-- لا يوسّع أي سياسة RLS. قابل للتشغيل أكثر من مرة (idempotent). الشرح في docs/AUDIT.md

-- ─── 1) الحجب: أي مفتاح اسمه token/secret/hash/password/code_hash أو ينتهي بها ───
CREATE OR REPLACE FUNCTION public.wb_audit_redact(j jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN j IS NULL OR jsonb_typeof(j) <> 'object' THEN j ELSE (
    SELECT coalesce(jsonb_object_agg(k,
             CASE WHEN k ~* '(^|_)(token|secret|password|hash|otp|api_key)s?($|_)'
                  THEN to_jsonb('[محجوب]'::text) ELSE v END), '{}'::jsonb)
    FROM jsonb_each(j) AS e(k, v)) END;
$$;
REVOKE ALL ON FUNCTION public.wb_audit_redact(jsonb) FROM PUBLIC, anon, authenticated;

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
  -- المعرّف: id، ثم user_id:council_id (صلاحيات المجالس)، ثم user_id:org_id، ثم user_id، ثم email (الدعوات)
  rid := coalesce(r->>'id',
                  CASE WHEN r ? 'council_id' THEN concat_ws(':', r->>'user_id', r->>'council_id') END,
                  CASE WHEN r ? 'org_id' AND r ? 'user_id' THEN concat_ws(':', r->>'user_id', r->>'org_id') END,
                  r->>'user_id', r->>'email');
  -- v6.77: لا يُكتب رمز أو سر في السجل أبداً
  o := public.wb_audit_redact(o);
  n := public.wb_audit_redact(n);
  INSERT INTO public.wb_audit (actor, table_name, row_id, action, old_row, new_row)
  VALUES (auth.uid(), TG_TABLE_NAME, rid, TG_OP, o, n);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_audit_row() FROM PUBLIC, anon, authenticated;

-- ─── 2) ربط المشغّل بجداول الصلاحيات (الموجودة فقط) ───
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['wb_user_roles', 'wb_org_access', 'wb_invites'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS wb_audit_trg ON public.%I', t);
      EXECUTE format('CREATE TRIGGER wb_audit_trg AFTER INSERT OR UPDATE OR DELETE ON public.%I '
                     'FOR EACH ROW EXECUTE FUNCTION public.wb_audit_row()', t);
    END IF;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS wb_audit_actor_idx ON public.wb_audit (actor, at DESC);

-- ─── 3) القراءة: للمالك فقط، بالصفحات والمرشّحات ───
DROP FUNCTION IF EXISTS public.wb_audit_list(text, uuid, timestamptz, timestamptz, int, int);
CREATE FUNCTION public.wb_audit_list(
  p_table  text        DEFAULT NULL,
  p_actor  uuid        DEFAULT NULL,
  p_from   timestamptz DEFAULT NULL,
  p_to     timestamptz DEFAULT NULL,
  p_limit  int         DEFAULT 50,
  p_offset int         DEFAULT 0)
RETURNS TABLE (id bigint, at timestamptz, actor uuid, actor_email text, table_name text,
               row_id text, action text, old_row jsonb, new_row jsonb, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  lim int := least(greatest(coalesce(p_limit, 50), 1), 200);
  off int := least(greatest(coalesce(p_offset, 0), 0), 100000);
BEGIN
  IF auth.uid() IS NULL OR public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH f AS (
    SELECT a.* FROM public.wb_audit a
    WHERE (p_table IS NULL OR a.table_name = p_table)
      AND (p_actor IS NULL OR a.actor = p_actor)
      AND (p_from  IS NULL OR a.at >= p_from)
      AND (p_to    IS NULL OR a.at <  p_to)
  )
  SELECT f.id, f.at, f.actor, ur.email, f.table_name, f.row_id, f.action,
         public.wb_audit_redact(f.old_row), public.wb_audit_redact(f.new_row),
         count(*) OVER ()
  FROM f LEFT JOIN public.wb_user_roles ur ON ur.user_id = f.actor
  ORDER BY f.at DESC, f.id DESC
  LIMIT lim OFFSET off;
END $$;
REVOKE ALL ON FUNCTION public.wb_audit_list(text, uuid, timestamptz, timestamptz, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wb_audit_list(text, uuid, timestamptz, timestamptz, int, int) TO authenticated;

-- تحقق:
-- SELECT table_name, count(*) FROM public.wb_audit WHERE table_name IN ('wb_user_roles','wb_org_access','wb_invites') GROUP BY 1;
-- SELECT * FROM public.wb_audit_list(p_table => 'wb_invites', p_limit => 5);
