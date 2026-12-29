-- v6_116: أسماء الاجتماعات والورش ← الموارد. إضافي ومتكرر بأمان، بعد v6_115
-- صف لكل قرار من المالك: هذا الاسم في هذا الاجتماع أو الورشة هو هذا الفرد (individual_id)، أو «تجاهل» (NULL).
-- «الاسم المحفوظ» ليس جدولاً: هو قرار سابق للاسم نفسه، ويُقترح ولا يُربط وحده.
-- للمالك وحده، خارج البث اللحظي وخارج النسخة الاحتياطية. السجل يحفظ أن قراراً حدث ولمن، ولا يحفظ الاسم المسموع ولا الاجتماع.
-- التحقق: docs/sql/v6_116_verify.sql · التراجع: docs/sql/v6_116_rollback.sql
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
  IF to_regclass('public.wb_mi_meetings') IS NULL OR to_regclass('public.wb_workshops') IS NULL OR to_regclass('public.wb_person_contacts') IS NULL
     OR to_regclass('public.wb_audit_lost') IS NULL OR to_regprocedure('public.wb_audit_name(text,text)') IS NULL THEN
    RAISE EXCEPTION 'v6_116: طبّق أولاً v6_97 وv6_98 وv6_114 وv6_115';
  END IF;
END $$;

-- ─── 1) القرارات ───
CREATE TABLE IF NOT EXISTS public.wb_person_names (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source        text NOT NULL CHECK (source IN ('mi','workshop')),
  source_id     text NOT NULL CHECK (length(source_id) BETWEEN 1 AND 200),
  name_key      text NOT NULL CHECK (length(name_key) BETWEEN 1 AND 200),
  heard         text NOT NULL CHECK (length(heard) BETWEEN 1 AND 200),
  individual_id text REFERENCES public.wb_individuals(id) ON DELETE CASCADE,
  task_ids      text[] NOT NULL DEFAULT '{}',   -- مهام هذا الاسم التي وضعها الربط على الفرد: يعيدها «ليس هو» وحدها، وينقلها الدمج
  created_by    uuid DEFAULT auth.uid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, source_id, name_key)
);
CREATE INDEX IF NOT EXISTS wb_person_names_person_idx ON public.wb_person_names (individual_id);
ALTER TABLE public.wb_person_names ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_person_names FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_person_names TO authenticated;
DROP POLICY IF EXISTS wb_person_names_owner ON public.wb_person_names;
CREATE POLICY wb_person_names_owner ON public.wb_person_names FOR ALL TO authenticated
  USING ((select public.wb_current_role()) = 'owner') WITH CHECK ((select public.wb_current_role()) = 'owner');

-- ─── 2) السجل: من ومتى ولأي فرد. لا يُربط هذا الجدول بـwb_audit_row أبداً ───
CREATE OR REPLACE FUNCTION public.wb_person_names_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o jsonb; n jsonb; hdr text; me uuid := auth.uid(); ts timestamptz := now();
BEGIN
  -- حُذف الفرد نفسه نهائياً، وحذفه مسجَّل (pg_trigger_depth لا يكشف الحذف المتتابع: 1 فيه أيضاً)
  IF TG_OP = 'DELETE' AND OLD.individual_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_individuals WHERE id = OLD.individual_id) THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' AND OLD.individual_id IS NOT DISTINCT FROM NEW.individual_id THEN RETURN NULL; END IF;
  IF TG_OP <> 'INSERT' THEN o := jsonb_strip_nulls(jsonb_build_object('individual_id', OLD.individual_id)); END IF;
  IF TG_OP <> 'DELETE' THEN n := jsonb_strip_nulls(jsonb_build_object('individual_id', NEW.individual_id)); END IF;
  IF TG_OP = 'INSERT' THEN n := n || '{"heard":"[لا يُسجَّل نصه]"}'; ELSIF TG_OP = 'DELETE' THEN o := o || '{"heard":"[لا يُسجَّل نصه]"}'; END IF;
  hdr := substring(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-client-info' FROM 'wb-op=([A-Za-z0-9_-]{6,64})');
  INSERT INTO wb_audit (at, actor, table_name, row_id, action, ev, branch, name, op, src, old_row, new_row)
  VALUES (ts, me, TG_TABLE_NAME, coalesce(NEW.id, OLD.id)::text, TG_OP,
          CASE TG_OP WHEN 'INSERT' THEN 'add' WHEN 'UPDATE' THEN 'edit' ELSE 'delete' END, 'people',
          left(public.wb_audit_name('wb_individuals', coalesce(NEW.individual_id, OLD.individual_id)), 160),
          CASE WHEN hdr IS NOT NULL THEN 'h:' || md5(concat_ws('|', me, hdr, to_char(ts, 'YYYYMMDDHH24')))
               ELSE 'x:' || txid_current() || '-' || extract(epoch FROM ts)::bigint END,
          CASE WHEN me IS NULL THEN 'system' ELSE 'user' END, o, n);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN          -- كما في wb_audit_row: الحفظ لا يتوقف، والفقد معدود
  PERFORM nextval('public.wb_audit_lost');
  RAISE WARNING 'wb_audit_lost: % % (%)', TG_TABLE_NAME, TG_OP, SQLSTATE;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_person_names_audit() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_person_names_audit ON public.wb_person_names;
CREATE TRIGGER wb_person_names_audit AFTER INSERT OR UPDATE OR DELETE ON public.wb_person_names
  FOR EACH ROW EXECUTE FUNCTION public.wb_person_names_audit();

-- ─── 3) الورشة المفتوحة من اجتماع MI فيها نصه كاملاً: للمالك وحده، ومعها ملفاتها. الورش الأخرى كما هي ───
DROP POLICY IF EXISTS wb_workshops_mi_owner ON public.wb_workshops;
CREATE POLICY wb_workshops_mi_owner ON public.wb_workshops AS RESTRICTIVE FOR ALL TO authenticated
  USING (mi_meeting_id IS NULL OR (select public.wb_current_role()) = 'owner')
  WITH CHECK (mi_meeting_id IS NULL OR (select public.wb_current_role()) = 'owner');

NOTIFY pgrst, 'reload schema';
COMMIT;
