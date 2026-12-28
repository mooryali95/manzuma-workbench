-- ═══════════════════════════════════════════════════════════════
-- v6_115_people_sharing.sql — P3ب: ملف المورد، والإسناد، ومتابعة المجلس
-- آمن للتكرار (idempotent) ومعاملة واحدة. يُشغَّل بعد v6_114 (سجل المنصة). التحقق: docs/sql/v6_115_verify.sql
--
-- القاعدة: لا تُشارَك مهمة إلا باختيار مخزَّن على صفها. كل مهمة قائمة تبقى خاصة بكاتبها، والنسخة القديمة من الواجهة لا تشارك شيئاً.
--  1) الحساب والفرد: wb_person_accounts يكتبه المالك وحده. لا بريد ولا اسم يربط حساباً بفرد تلقائياً.
--  2) بيانات التواصل: wb_person_contacts يقرؤها المالك وصاحبها، ويكتبها المالك، ويُسجَّل تغييرها بلا قيمها.
--  3) الانتماء لكل كيان: تثبيت المقعد يجعله داخلياً في كيان ذلك المجلس وحده، وانتهاء آخر مقعد مثبت هناك (أو «تراجع»، أو حذف
--     المجلس أو دمجه أو نقله) يعيد ما كان. seat_prev يحفظ ما كان ('none' بلا انتماء، 'external' خارجي)؛ فارغ = كتبه المالك بيده فلا يُمس.
--     من يُضاف داخل كيان: wb_add_person_in تنشئه وتربطه في معاملة واحدة، ولا يُكتب الكيان على صف الفرد (يقرؤه كل الحسابات).
--  4) العمل: responsible_id (مسؤول واحد)، team_ids (الفريق)، follow_council_id (المجلس المتابع). لا يمنح أي منها صلاحية على العمل.
--     follow_prev_id: آخر مجلس أُزيل؛ فلا تنكشف مهامه لمجلس آخر حين يُعيَّن بعده.
--  5) المهمة: phase_id، follow_council_id، follow_work (تتبع مجلس العمل)، share_person_id (تصل إلى المسؤول)، ومصدران mi وworkshop.
--     share_person_id يساوي assignee_individual_id أو يفرغ: من غيّر المسؤول وحده لا يكشفها للجديد ولا يبقيها للقديم.
--  6) المجلس: members_see_tasks («كل الأعضاء يرون مهام المجلس»)، يغيّره المالك وحده.
-- من يرى: الكاتب، والمسؤول إن شوركت معه وله حساب، ومحررو المجلس المتابع، وبقية من يرى المجلس إن فُتح الخيار.
-- من ينجز: الكاتب، والمسؤول، ومحررو المجلس المتابع. وغير الكاتب لا يغيّر إلا done (زناد wb_tasks_share_guard)، والحذف للكاتب وحده.
-- الزنادات الحارسة بصلاحية المستدعي عمداً (SECURITY INVOKER): current_user = 'authenticated' يميّز كتابة المتصفح
--   عن دوال الخادم وإجراءات المفاتيح (ON DELETE SET NULL)، ولا يستطيع المتصفح تزويره.
--
-- سجل المنصة (v6_114): نص مهمة الغير يُحفظ في السجل للنسخة المشاركة من صفها وحدها، القديمة والجديدة كلٌّ بحكمها، ويُقرأ ما دامت مشاركة.
--   يعيد هذا الملف تعريف الخطّافين wb_audit_shared_tasks وwb_audit_people، وwb_audit_fill. إن أُعيد تشغيل v6_114 بعده فأعد تشغيل هذا.
--
-- التراجع: docs/sql/v6_115_rollback.sql. يحذف الاختيارات المخزنة لا المهام ولا الأفراد.
-- ═══════════════════════════════════════════════════════════════
BEGIN;
SET LOCAL lock_timeout = '5s';

-- ─── 0) المتطلبات: رسالة واضحة بدل فشل في المنتصف ───
DO $$ BEGIN
  IF to_regclass('public.wb_resource_orgs') IS NULL OR to_regclass('public.wb_council_seats') IS NULL OR to_regclass('public.wb_affiliation_log') IS NULL
     OR to_regprocedure('public.wb_can_task_org(text)') IS NULL OR to_regprocedure('public.wb_council_can_write(text)') IS NULL
     OR to_regprocedure('public.wb_audit_shared_tasks()') IS NULL OR to_regprocedure('public.wb_audit_fill()') IS NULL
     OR to_regprocedure('public.wb_touch_updated_at()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='wb_tasks' AND column_name='start_date')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='wb_tasks' AND column_name='recur') THEN
    RAISE EXCEPTION 'v6_115: طبّق أولاً v6_10 وv6_22 وv6_44 وv6_56b وv6_83 وv6_100 وv6_101 وv6_106 وv6_110 وv6_114';
  END IF;
END $$;

-- ─── 1) الحساب ↔ الفرد: المالك وحده يربط، وواحد لواحد ───
CREATE TABLE IF NOT EXISTS public.wb_person_accounts (
  individual_id text PRIMARY KEY REFERENCES public.wb_individuals(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  created_by    uuid DEFAULT auth.uid(),
  created_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.wb_person_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_person_accounts FROM public, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.wb_person_accounts TO authenticated;
DROP POLICY IF EXISTS wb_person_accounts_read ON public.wb_person_accounts;
DROP POLICY IF EXISTS wb_person_accounts_ins  ON public.wb_person_accounts;
DROP POLICY IF EXISTS wb_person_accounts_del  ON public.wb_person_accounts;
-- القراءة لكل حساب مفعّل: «هل لهذا الفرد حساب؟» واسم كاتب المهمة. لا بريد هنا
CREATE POLICY wb_person_accounts_read ON public.wb_person_accounts FOR SELECT TO authenticated USING ((select public.wb_can_read()));
CREATE POLICY wb_person_accounts_ins  ON public.wb_person_accounts FOR INSERT TO authenticated WITH CHECK ((select public.wb_current_role()) = 'owner');
CREATE POLICY wb_person_accounts_del  ON public.wb_person_accounts FOR DELETE TO authenticated USING ((select public.wb_current_role()) = 'owner');
DROP TRIGGER IF EXISTS wb_audit_trg ON public.wb_person_accounts;
CREATE TRIGGER wb_audit_trg AFTER INSERT OR UPDATE OR DELETE ON public.wb_person_accounts
  FOR EACH ROW EXECUTE FUNCTION public.wb_audit_row();

-- فرد المستخدم الحالي، أو NULL (بلا ربط، أو الحساب معلّق، أو الفرد في المحذوفات)
CREATE OR REPLACE FUNCTION public.wb_my_person()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT a.individual_id FROM wb_person_accounts a JOIN wb_individuals i ON i.id = a.individual_id AND i.deleted_at IS NULL
   WHERE a.user_id = auth.uid() AND public.wb_can_read();
$$;
REVOKE ALL ON FUNCTION public.wb_my_person() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_my_person() TO authenticated;

-- ─── 2) المسمى الوظيفي يراه من يفتح الموارد؛ وبيانات التواصل خارج wb_individuals لأن RLS تحجب الصفوف لا الأعمدة ───
ALTER TABLE public.wb_individuals ADD COLUMN IF NOT EXISTS job_title text;
ALTER TABLE public.wb_individuals DROP CONSTRAINT IF EXISTS wb_individuals_job_title_chk;
ALTER TABLE public.wb_individuals ADD CONSTRAINT wb_individuals_job_title_chk CHECK (length(job_title) <= 120);

CREATE TABLE IF NOT EXISTS public.wb_person_contacts (
  individual_id text PRIMARY KEY REFERENCES public.wb_individuals(id) ON DELETE CASCADE,
  phone         text CHECK (length(phone) <= 40),
  email         text CHECK (length(email) <= 200),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.wb_person_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_person_contacts FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_person_contacts TO authenticated;
DROP POLICY IF EXISTS wb_person_contacts_read ON public.wb_person_contacts;
DROP POLICY IF EXISTS wb_person_contacts_edit ON public.wb_person_contacts;
CREATE POLICY wb_person_contacts_read ON public.wb_person_contacts FOR SELECT TO authenticated
  USING (individual_id = (select public.wb_my_person()));
CREATE POLICY wb_person_contacts_edit ON public.wb_person_contacts FOR ALL TO authenticated
  USING ((select public.wb_current_role()) = 'owner') WITH CHECK ((select public.wb_current_role()) = 'owner');
DROP TRIGGER IF EXISTS wb_person_contacts_touch ON public.wb_person_contacts;
CREATE TRIGGER wb_person_contacts_touch BEFORE UPDATE ON public.wb_person_contacts
  FOR EACH ROW EXECUTE FUNCTION public.wb_touch_updated_at();

-- السجل يعرف أن البيانات تغيّرت وأي حقل، ولا يحفظ رقماً ولا بريداً. لا يُربط هذا الجدول بـwb_audit_row أبداً. قيمة الحقل المتغيّر هي عبارة v6_114 لما لا يُحفظ نصه
CREATE OR REPLACE FUNCTION public.wb_person_contacts_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o jsonb := '{}'; n jsonb := '{}'; f jsonb; rid text;
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
  SELECT jsonb_object_agg(k, '[لا يُسجَّل نصه]') INTO f FROM unnest(ARRAY['phone','email']) k WHERE (o ->> k) IS DISTINCT FROM (n ->> k);
  IF f IS NULL THEN RETURN NULL; END IF;
  rid := coalesce(n ->> 'individual_id', o ->> 'individual_id');
  INSERT INTO wb_audit (actor, table_name, row_id, action, old_row, new_row)
  VALUES (auth.uid(), TG_TABLE_NAME, public.wb_audit_rid(rid), TG_OP, CASE WHEN TG_OP = 'DELETE' THEN f END, CASE WHEN TG_OP <> 'DELETE' THEN f END);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN          -- كما في wb_audit_row: الحفظ لا يتوقف، والفقد معدود
  PERFORM nextval('public.wb_audit_lost');
  RAISE WARNING 'wb_audit_lost: % % (%)', TG_TABLE_NAME, TG_OP, SQLSTATE;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_person_contacts_audit() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_person_contacts_audit ON public.wb_person_contacts;
CREATE TRIGGER wb_person_contacts_audit AFTER INSERT OR UPDATE OR DELETE ON public.wb_person_contacts
  FOR EACH ROW EXECUTE FUNCTION public.wb_person_contacts_audit();

-- ─── 3) الانتماء لكل كيان ───
ALTER TABLE public.wb_resource_orgs ADD COLUMN IF NOT EXISTS seat_prev text;
ALTER TABLE public.wb_resource_orgs DROP CONSTRAINT IF EXISTS wb_resource_orgs_seat_prev_chk;
ALTER TABLE public.wb_resource_orgs ADD CONSTRAINT wb_resource_orgs_seat_prev_chk
  CHECK (seat_prev IS NULL OR (seat_prev IN ('none','external') AND affiliation = 'internal'));
-- كان صف انتماء واحد يوقف محو كل الأفراد أو كل الكيانات من المحذوفات (wb_purge_trash يتخطى الدفعة كلها)
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.conname, a.attname, c.confrelid::regclass AS ref FROM pg_constraint c
             JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
            WHERE c.conrelid = 'public.wb_resource_orgs'::regclass AND c.contype = 'f' AND c.confdeltype <> 'c' LOOP
    EXECUTE format('ALTER TABLE public.wb_resource_orgs DROP CONSTRAINT %I', r.conname);
    EXECUTE format('ALTER TABLE public.wb_resource_orgs ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s(id) ON DELETE CASCADE', r.conname, r.attname, r.ref);
  END LOOP;
END $$;

ALTER TABLE public.wb_affiliation_log ADD COLUMN IF NOT EXISTS org_id text REFERENCES public.wb_orgs(id) ON DELETE CASCADE;
ALTER TABLE public.wb_affiliation_log ALTER COLUMN to_aff DROP NOT NULL;   -- فارغ = لم يعد منتمياً إلى الكيان؛ وللسطر العام يبقى مطلوباً
ALTER TABLE public.wb_affiliation_log DROP CONSTRAINT IF EXISTS wb_affiliation_log_to_chk;
ALTER TABLE public.wb_affiliation_log ADD CONSTRAINT wb_affiliation_log_to_chk CHECK (to_aff IS NOT NULL OR org_id IS NOT NULL);
DROP POLICY IF EXISTS wb_affiliation_log_read ON public.wb_affiliation_log;
CREATE POLICY wb_affiliation_log_read ON public.wb_affiliation_log FOR SELECT TO authenticated
  USING ((select public.wb_can_read()) AND (org_id IS NULL OR public.wb_can_see_org(org_id)));
-- سطور الكيان يكتبها الزناد؛ والمالك في استعادة النسخة الاحتياطية
DROP POLICY IF EXISTS wb_affiliation_log_org_ins ON public.wb_affiliation_log;
DROP POLICY IF EXISTS wb_affiliation_log_org_del ON public.wb_affiliation_log;
CREATE POLICY wb_affiliation_log_org_ins ON public.wb_affiliation_log AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (org_id IS NULL OR (select public.wb_current_role()) = 'owner');
CREATE POLICY wb_affiliation_log_org_del ON public.wb_affiliation_log AS RESTRICTIVE FOR DELETE TO authenticated
  USING (org_id IS NULL OR (select public.wb_current_role()) = 'owner');

CREATE OR REPLACE FUNCTION public.wb_resource_orgs_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE a text; b text := CASE WHEN NEW.deleted_at IS NULL THEN NEW.affiliation END; why text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL THEN a := OLD.affiliation; END IF;
  IF a IS NOT DISTINCT FROM b THEN RETURN NULL; END IF;
  IF pg_trigger_depth() > 1 THEN why := CASE WHEN b = 'internal' THEN 'ثُبِّت في مقعد' ELSE 'انتهى مقعده المثبت' END;
  ELSIF TG_OP = 'INSERT' AND NEW.seat_prev IS NOT NULL THEN why := 'مثبت في مقعد من قبل';
  ELSIF TG_OP = 'INSERT' AND EXISTS (SELECT 1 FROM wb_individuals WHERE id = NEW.individual_id AND created_at = now()) THEN why := 'أُضيف داخل الكيان';
  END IF;
  INSERT INTO wb_affiliation_log (subject_kind, subject_id, from_aff, to_aff, org_id, reason)
  VALUES ('individual', NEW.individual_id, a, b, NEW.org_id, why);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_resource_orgs_log() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_resource_orgs_log ON public.wb_resource_orgs;
CREATE TRIGGER wb_resource_orgs_log AFTER INSERT OR UPDATE ON public.wb_resource_orgs
  FOR EACH ROW EXECUTE FUNCTION public.wb_resource_orgs_log();

-- ما غيّره المالك بيده لا يعيده انتهاء المقعد؛ وتعديل السعة وحدها لا يغيّر الأصل
CREATE OR REPLACE FUNCTION public.wb_resource_orgs_hand()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    NEW.seat_prev := CASE WHEN NEW.affiliation = OLD.affiliation AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN OLD.seat_prev END;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_resource_orgs_hand() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_wb_resource_orgs_hand ON public.wb_resource_orgs;
CREATE TRIGGER trg_wb_resource_orgs_hand BEFORE UPDATE ON public.wb_resource_orgs
  FOR EACH ROW EXECUTE FUNCTION public.wb_resource_orgs_hand();

-- صار له مقعد مثبت في الكيان ← داخلي، ويُحفظ ما كان
CREATE OR REPLACE FUNCTION public.wb_seat_in(p_person text, p_org text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_person IS NULL OR p_org IS NULL THEN RETURN; END IF;
  UPDATE wb_resource_orgs SET affiliation = 'internal', seat_prev = 'external'
   WHERE org_id = p_org AND individual_id = p_person AND deleted_at IS NULL AND affiliation = 'external';
  IF NOT EXISTS (SELECT 1 FROM wb_resource_orgs WHERE org_id = p_org AND individual_id = p_person AND deleted_at IS NULL) THEN
    INSERT INTO wb_resource_orgs (id, org_id, individual_id, affiliation, seat_prev)
    VALUES ('ro:' || p_org || ':' || p_person, p_org, p_person, 'internal', 'none')
    ON CONFLICT (id) DO UPDATE SET affiliation = 'internal', seat_prev = 'none', deleted_at = NULL;
  END IF;
END $$;
-- لم يبقَ له مقعد مثبت في الكيان ← ما كان قبل المقعد. p_skip: مجلس يُحذف الآن فلا يُعد
CREATE OR REPLACE FUNCTION public.wb_seat_out(p_person text, p_org text, p_skip text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_person IS NULL OR p_org IS NULL OR EXISTS (
       SELECT 1 FROM wb_council_seats s JOIN wb_councils c ON c.id = s.council_id AND c.org_id = p_org AND c.deleted_at IS NULL
        WHERE s.individual_id = p_person AND s.status = 'confirmed' AND s.deleted_at IS NULL AND c.id IS DISTINCT FROM p_skip) THEN RETURN; END IF;
  UPDATE wb_resource_orgs SET deleted_at = now()
   WHERE org_id = p_org AND individual_id = p_person AND deleted_at IS NULL AND seat_prev = 'none';
  UPDATE wb_resource_orgs SET affiliation = 'external', seat_prev = NULL
   WHERE org_id = p_org AND individual_id = p_person AND deleted_at IS NULL AND seat_prev = 'external';
END $$;
REVOKE ALL ON FUNCTION public.wb_seat_in(text, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.wb_seat_out(text, text, text) FROM public, anon, authenticated;

-- محرر المجلس يثبّت المقعد ولا يكتب الانتماء؛ فالزناد يكتبه في المعاملة نفسها، ولكيان ذلك المجلس وحده
CREATE OR REPLACE FUNCTION public.wb_seat_affiliation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE was boolean := false; now_on boolean := false;
BEGIN
  IF TG_OP <> 'INSERT' THEN was := OLD.status = 'confirmed' AND OLD.individual_id IS NOT NULL AND OLD.deleted_at IS NULL; END IF;
  IF TG_OP <> 'DELETE' THEN now_on := NEW.status = 'confirmed' AND NEW.individual_id IS NOT NULL AND NEW.deleted_at IS NULL; END IF;
  IF was AND now_on AND OLD.individual_id = NEW.individual_id AND OLD.council_id = NEW.council_id THEN RETURN NULL; END IF;
  IF was THEN PERFORM public.wb_seat_out(OLD.individual_id, (SELECT org_id FROM wb_councils WHERE id = OLD.council_id)); END IF;
  IF now_on THEN PERFORM public.wb_seat_in(NEW.individual_id, (SELECT org_id FROM wb_councils WHERE id = NEW.council_id AND deleted_at IS NULL)); END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_seat_affiliation() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_seat_affiliation ON public.wb_council_seats;
CREATE TRIGGER wb_seat_affiliation AFTER INSERT OR UPDATE OR DELETE ON public.wb_council_seats
  FOR EACH ROW EXECUTE FUNCTION public.wb_seat_affiliation();

-- حذف المجلس أو استعادته أو دمجه أو نقله إلى كيان آخر يغيّر انتماء من ثبّتته مقاعده. الأرشفة لا تغيّره
CREATE OR REPLACE FUNCTION public.wb_council_affiliation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  a text := CASE WHEN OLD.deleted_at IS NULL THEN OLD.org_id END;
  b text; p text;
BEGIN
  IF TG_OP = 'UPDATE' THEN b := CASE WHEN NEW.deleted_at IS NULL THEN NEW.org_id END; END IF;
  IF a IS DISTINCT FROM b THEN
    FOR p IN SELECT DISTINCT individual_id FROM wb_council_seats
              WHERE council_id = OLD.id AND status = 'confirmed' AND individual_id IS NOT NULL AND deleted_at IS NULL LOOP
      PERFORM public.wb_seat_out(p, a, CASE WHEN TG_OP = 'DELETE' THEN OLD.id END);
      PERFORM public.wb_seat_in(p, b);
    END LOOP;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD END;
END $$;
REVOKE ALL ON FUNCTION public.wb_council_affiliation() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_council_affiliation ON public.wb_councils;
CREATE TRIGGER wb_council_affiliation AFTER UPDATE OF deleted_at, org_id ON public.wb_councils
  FOR EACH ROW EXECUTE FUNCTION public.wb_council_affiliation();
DROP TRIGGER IF EXISTS wb_council_affiliation_del ON public.wb_councils;
CREATE TRIGGER wb_council_affiliation_del BEFORE DELETE ON public.wb_councils   -- قبل الحذف: المقاعد تُحذف معه ولا يبقى كيانها معروفاً
  FOR EACH ROW EXECUTE FUNCTION public.wb_council_affiliation();

-- المثبتون من قبل بلا أي انتماء في كيان مجلسهم («غير محدد»). من له صف في الكيان، قائماً أو أزاله المالك، لا يُمس ولو أُعيد التشغيل
INSERT INTO public.wb_resource_orgs (id, org_id, individual_id, affiliation, seat_prev)
SELECT DISTINCT 'ro:' || c.org_id || ':' || s.individual_id, c.org_id, s.individual_id, 'internal', 'none'
  FROM public.wb_council_seats s
  JOIN public.wb_councils c ON c.id = s.council_id AND c.deleted_at IS NULL AND c.org_id IS NOT NULL
  JOIN public.wb_individuals i ON i.id = s.individual_id AND i.deleted_at IS NULL
 WHERE s.status = 'confirmed' AND s.deleted_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.wb_resource_orgs r WHERE r.org_id = c.org_id AND r.individual_id = s.individual_id)
ON CONFLICT DO NOTHING;

-- إضافة فرد داخل كيان: الفرد وربطه في معاملة واحدة. للمالك ولمحرر مجلس من مجالس الكيان
CREATE OR REPLACE FUNCTION public.wb_add_person_in(p_org text, p_id text, p_name text, p_affiliation text DEFAULT 'external',
  p_job_title text DEFAULT NULL, p_sector text DEFAULT NULL, p_notes text DEFAULT NULL, p_entity text DEFAULT NULL)
RETURNS public.wb_individuals LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r public.wb_individuals;
BEGIN
  IF NOT coalesce(public.wb_can_write(), false)
     OR NOT EXISTS (SELECT 1 FROM wb_orgs WHERE id = p_org AND deleted_at IS NULL)
     OR (public.wb_current_role() IS DISTINCT FROM 'owner'
         AND NOT EXISTS (SELECT 1 FROM wb_councils c WHERE c.org_id = p_org AND c.deleted_at IS NULL AND public.wb_council_can_write(c.id))) THEN
    RAISE EXCEPTION 'لا صلاحية لإضافة فرد إلى هذا الكيان' USING ERRCODE = '42501';
  END IF;
  IF coalesce(btrim(p_id), '') = '' OR coalesce(btrim(p_name), '') = '' THEN RAISE EXCEPTION 'اكتب الاسم' USING ERRCODE = '23514'; END IF;
  INSERT INTO wb_individuals (id, name_ar, affiliation, affiliation_at, job_title, sector, notes, entity_id)
  VALUES (p_id, btrim(p_name), p_affiliation, now(), nullif(btrim(p_job_title), ''), nullif(p_sector, ''), nullif(p_notes, ''), nullif(p_entity, ''))
  RETURNING * INTO r;
  INSERT INTO wb_resource_orgs (id, org_id, individual_id, affiliation) VALUES ('ro:' || p_org || ':' || r.id, p_org, r.id, p_affiliation);
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.wb_add_person_in(text, text, text, text, text, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_add_person_in(text, text, text, text, text, text, text, text) TO authenticated;

-- ─── 4) العمل: مسؤول واحد، وفريق، ومجلس متابع ───
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS responsible_id    text REFERENCES public.wb_individuals(id) ON DELETE SET NULL;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS team_ids          text[] NOT NULL DEFAULT '{}';   -- معرّف فرد مُحي قد يبقى؛ الواجهة تتجاهل ما لا تعرفه
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS follow_council_id text REFERENCES public.wb_councils(id) ON DELETE SET NULL;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS follow_prev_id    text;   -- يكتبه الزناد وحده
ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_team_chk;
ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_team_chk CHECK (responsible_id IS NULL OR NOT (responsible_id = ANY (team_ids)));
CREATE INDEX IF NOT EXISTS idx_wb_items_responsible ON public.wb_items(responsible_id) WHERE responsible_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wb_items_follow      ON public.wb_items(follow_council_id) WHERE follow_council_id IS NOT NULL;

-- المجلس المتابع يغيّره من يكتب في العمل (RLS) وفي المجلسين: الحالي والجديد. فلا يفتح أحد مهام غيره على مجلس لا يكتب فيه
CREATE OR REPLACE FUNCTION public.wb_items_follow_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE was text; client boolean := current_user IN ('authenticated', 'anon');
BEGIN
  IF TG_OP = 'UPDATE' THEN was := OLD.follow_council_id; END IF;
  IF TG_OP = 'INSERT' THEN NEW.follow_prev_id := NULL;
  ELSIF NEW.follow_council_id IS DISTINCT FROM was THEN NEW.follow_prev_id := CASE WHEN NEW.follow_council_id IS NULL THEN was END;
  ELSIF client THEN NEW.follow_prev_id := OLD.follow_prev_id; END IF;
  IF NOT client OR NEW.follow_council_id IS NOT DISTINCT FROM was THEN RETURN NEW; END IF;
  IF (was IS NOT NULL AND NOT coalesce(public.wb_council_can_write(was), false))
     OR (NEW.follow_council_id IS NOT NULL AND (NOT coalesce(public.wb_council_can_write(NEW.follow_council_id), false)
         OR NOT EXISTS (SELECT 1 FROM public.wb_councils WHERE id = NEW.follow_council_id AND deleted_at IS NULL))) THEN
    RAISE EXCEPTION 'تغيير المجلس المتابع لمن يكتب فيه' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_items_follow_guard() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_wb_items_follow_guard ON public.wb_items;
CREATE TRIGGER trg_wb_items_follow_guard BEFORE INSERT OR UPDATE OF follow_council_id, follow_prev_id ON public.wb_items
  FOR EACH ROW EXECUTE FUNCTION public.wb_items_follow_guard();

-- ─── 5) المهمة ───
ALTER TABLE public.wb_tasks ADD COLUMN IF NOT EXISTS phase_id          text REFERENCES public.wb_project_phases(id) ON DELETE SET NULL;
ALTER TABLE public.wb_tasks ADD COLUMN IF NOT EXISTS follow_council_id text REFERENCES public.wb_councils(id) ON DELETE SET NULL;
ALTER TABLE public.wb_tasks ADD COLUMN IF NOT EXISTS follow_work       boolean NOT NULL DEFAULT false;
ALTER TABLE public.wb_tasks ADD COLUMN IF NOT EXISTS share_person_id   text;   -- بلا مفتاح: الحارس يفرغه حين يفرغ المسؤول
CREATE INDEX IF NOT EXISTS idx_wb_tasks_follow ON public.wb_tasks(follow_council_id) WHERE follow_council_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wb_tasks_share  ON public.wb_tasks(share_person_id) WHERE share_person_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wb_tasks_phase  ON public.wb_tasks(phase_id) WHERE phase_id IS NOT NULL;
-- قيد المصدر في v6_10 بلا اسم صريح
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.wb_tasks'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) LIKE '%siri%' AND pg_get_constraintdef(oid) LIKE '%source%' LOOP
    EXECUTE format('ALTER TABLE public.wb_tasks DROP CONSTRAINT %I', r.conname);
  END LOOP;
  ALTER TABLE public.wb_tasks ADD CONSTRAINT wb_tasks_source_chk CHECK (source IN ('manual','siri','photo','mi','workshop'));
END $$;

-- ─── 6) المجلس: «كل الأعضاء يرون مهام المجلس» ───
ALTER TABLE public.wb_councils ADD COLUMN IF NOT EXISTS members_see_tasks boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.wb_councils_share_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE was boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN was := OLD.members_see_tasks; END IF;
  IF NEW.members_see_tasks IS DISTINCT FROM was AND current_user IN ('authenticated', 'anon')
     AND public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'فتح مهام المجلس لأعضائه للمالك وحده' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_councils_share_guard() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_wb_councils_share_guard ON public.wb_councils;
CREATE TRIGGER trg_wb_councils_share_guard BEFORE INSERT OR UPDATE OF members_see_tasks ON public.wb_councils
  FOR EACH ROW EXECUTE FUNCTION public.wb_councils_share_guard();

-- المجالس التي يرى المستخدم مهامها (p_finish = false) أو ينجزها (true). تُحسب مرة لكل استعلام لا لكل صف
CREATE OR REPLACE FUNCTION public.wb_my_task_councils(p_finish boolean)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(array_agg(c.id), '{}') FROM wb_councils c
   WHERE c.deleted_at IS NULL AND public.wb_can_read() AND public.wb_can_see_council(c.id)
     AND (public.wb_council_can_write(c.id) OR (c.members_see_tasks AND NOT p_finish));
$$;
REVOKE ALL ON FUNCTION public.wb_my_task_councils(boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_my_task_councils(boolean) TO authenticated;

-- wb_tasks_own (v6_10) باقية كما هي: الإضافة والحذف والتعديل الكامل للكاتب. وهاتان تُضافان إليها
DROP POLICY IF EXISTS wb_tasks_shared_read ON public.wb_tasks;
CREATE POLICY wb_tasks_shared_read ON public.wb_tasks FOR SELECT TO authenticated
  USING ((select public.wb_can_read()) AND (
    share_person_id = (select public.wb_my_person())
    OR follow_council_id = ANY ((select public.wb_my_task_councils(false))::text[])));
DROP POLICY IF EXISTS wb_tasks_finish ON public.wb_tasks;
CREATE POLICY wb_tasks_finish ON public.wb_tasks FOR UPDATE TO authenticated
  USING ((select public.wb_can_read()) AND (
    share_person_id = (select public.wb_my_person())
    OR follow_council_id = ANY ((select public.wb_my_task_councils(true))::text[])))
  WITH CHECK ((select public.wb_can_read()) AND (
    share_person_id = (select public.wb_my_person())
    OR follow_council_id = ANY ((select public.wb_my_task_councils(true))::text[])));

-- الحارس: غير الكاتب يغيّر done وحده، والكاتب يشارك باختياره مع من يحق له
CREATE OR REPLACE FUNCTION public.wb_tasks_share_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  free text[] := ARRAY['done','done_at','is_new','updated_at'];
  moved boolean; who text;
BEGIN
  -- قبل الاستثناء: تغيير المسؤول وحده، أو محو الفرد نهائياً، يُنهي المشاركة معه
  IF NEW.share_person_id IS DISTINCT FROM NEW.assignee_individual_id THEN NEW.share_person_id := NULL; END IF;
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;   -- الخادم وإجراءات المفاتيح
  IF TG_OP = 'UPDATE' THEN
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
      RAISE EXCEPTION 'لا يتغيّر كاتب المهمة' USING ERRCODE = '42501';
    END IF;
    IF OLD.owner_id IS DISTINCT FROM auth.uid() THEN
      IF (to_jsonb(NEW) - free) IS DISTINCT FROM (to_jsonb(OLD) - free) THEN
        RAISE EXCEPTION 'هذه المهمة كتبها غيرك: لك أن تنجزها، ولا تعدّلها' USING ERRCODE = '42501';
      END IF;
      NEW.is_new := OLD.is_new;
      NEW.done_at := OLD.done_at;
      IF NEW.done IS DISTINCT FROM OLD.done THEN
        NEW.done_at := CASE WHEN NEW.done THEN now() END;   -- وقت الخادم لا وقت الجهاز
        IF NOT NEW.done THEN NEW.seat_gap_id := NULL; END IF;   -- مفتاح الإغلاق الآلي فريد لكل كاتب، وقد تكون له مهمة أحدث لا يراها من أعاد الفتح
        SELECT i.name_ar INTO who FROM public.wb_individuals i WHERE i.id = public.wb_my_person();
        NEW.history := coalesce(OLD.history, '[]'::jsonb) || jsonb_build_object('at', now(), 'by', auth.uid(),
          'text', CASE WHEN NEW.done THEN 'أنجزها ' ELSE 'أعاد فتحها ' END || coalesce('«' || who || '»', 'محرر المجلس المتابع'));
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  moved := TG_OP = 'UPDATE' AND (NEW.link_level, NEW.link_id) IS DISTINCT FROM (OLD.link_level, OLD.link_id);

  -- المجلس المتابع. follow_work: مجلس العمل كما هو (تكفي رؤية العمل)؛ وغيره: مجلس يراه الكاتب
  IF TG_OP = 'INSERT' OR (NEW.follow_work AND NOT OLD.follow_work) THEN
    IF NEW.follow_work THEN
      NEW.follow_council_id := NULL;
      IF NEW.link_level = 'item' THEN SELECT w.follow_council_id INTO NEW.follow_council_id FROM public.wb_items w WHERE w.id = NEW.link_id; END IF;
      NEW.follow_work := NEW.follow_council_id IS NOT NULL;
    END IF;
  ELSIF OLD.follow_work AND NEW.follow_work AND (moved OR NEW.follow_council_id IS DISTINCT FROM OLD.follow_council_id) THEN
    NEW.follow_work := false;   -- النقل لا يغيّر من يراها: يبقى مجلسها الحالي حتى يختار الكاتب غيره
  END IF;
  IF NOT NEW.follow_work AND NEW.follow_council_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.follow_council_id IS DISTINCT FROM OLD.follow_council_id)
     AND NOT (coalesce(public.wb_can_see_council(NEW.follow_council_id), false)
              AND EXISTS (SELECT 1 FROM public.wb_councils WHERE id = NEW.follow_council_id AND deleted_at IS NULL)) THEN
    RAISE EXCEPTION 'لا تشارك مهمة مع مجلس لا تراه' USING ERRCODE = '42501';
  END IF;

  -- المرحلة من مراحل العمل نفسه؛ وتسقط إذا نُقلت المهمة إلى عمل آخر
  IF NEW.phase_id IS NOT NULL AND (TG_OP = 'INSERT' OR moved OR NEW.phase_id IS DISTINCT FROM OLD.phase_id)
     AND NOT (NEW.link_level IS NOT DISTINCT FROM 'item'
              AND EXISTS (SELECT 1 FROM public.wb_project_phases p WHERE p.id = NEW.phase_id AND p.item_id = NEW.link_id)) THEN
    IF moved AND NEW.phase_id IS NOT DISTINCT FROM OLD.phase_id THEN NEW.phase_id := NULL;
    ELSE RAISE EXCEPTION 'المرحلة ليست من مراحل هذا العمل' USING ERRCODE = '23514'; END IF;
  END IF;

  -- لا يخرج مع المهمة المشاركة اسم اجتماع ولا ورشة ولا خطر ولا مكان سابق. المعرّفات تبقى، فتعيد الواجهة الاسم لمن يحق له قراءته؛
  -- ومعرّف الكيان والبراند قد يحمل اسمه فيُحذف. والبدائل المقترحة (alts) تُمحى
  IF NEW.share_person_id IS NOT NULL OR NEW.follow_council_id IS NOT NULL THEN
    NEW.alts := NULL;
    IF jsonb_typeof(NEW.history) = 'array' THEN
      SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(e) <> 'object' THEN jsonb_build_object('text', 'تعديل سابق')
          WHEN e ? 'by' OR e ? 'next_of' THEN e
          ELSE e - ARRAY(SELECT k FROM unnest(ARRAY['from','to']) k WHERE e ->> k ~ '^(org|brand):')
            || jsonb_build_object('text', CASE WHEN e ? 'mi_meeting' THEN 'من اجتماع' WHEN e ? 'workshop' THEN 'من ورشة'
                 WHEN e ? 'risk_id' THEN 'من سجل المخاطر' WHEN e ->> 'text' LIKE 'نُقلت%' THEN 'نُقلت' ELSE 'تعديل سابق' END) END ORDER BY n), '[]'::jsonb)
        INTO NEW.history FROM jsonb_array_elements(NEW.history) WITH ORDINALITY AS x(e, n);
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_tasks_share_guard() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_wb_tasks_share_guard ON public.wb_tasks;
CREATE TRIGGER trg_wb_tasks_share_guard BEFORE INSERT OR UPDATE ON public.wb_tasks
  FOR EACH ROW EXECUTE FUNCTION public.wb_tasks_share_guard();

-- تغيّر المجلس المتابع للعمل ينتقل إلى المهام التي اختار كتّابها أن تتبعه (follow_work)، ولا يمس غيرها.
-- وما صار خاصاً بإزالة المجلس لا يعود إلا للمجلس نفسه؛ وإن عُيّن غيره بقي خاصاً بكاتبه
CREATE OR REPLACE FUNCTION public.wb_items_follow_tasks()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.follow_council_id IS NULL AND NEW.follow_council_id IS DISTINCT FROM OLD.follow_prev_id THEN
    UPDATE wb_tasks SET follow_work = false WHERE link_level = 'item' AND link_id = NEW.id AND follow_work AND follow_council_id IS NULL;
  ELSE
    UPDATE wb_tasks SET follow_council_id = NEW.follow_council_id
     WHERE link_level = 'item' AND link_id = NEW.id AND follow_work AND follow_council_id IS DISTINCT FROM NEW.follow_council_id;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_items_follow_tasks() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_items_follow_tasks ON public.wb_items;
CREATE TRIGGER wb_items_follow_tasks AFTER UPDATE OF follow_council_id ON public.wb_items
  FOR EACH ROW WHEN (OLD.follow_council_id IS DISTINCT FROM NEW.follow_council_id) EXECUTE FUNCTION public.wb_items_follow_tasks();

-- المتكررة: حين ينجزها غير كاتبها يولّد الخادم التالية لكاتبها (المتصفح لا يكتب باسم غيره). المعرّف مشتق من الأصل والموعد فلا تتكرر.
-- وإن أُعيد فتحها حُذفت التالية التي ولّدتها هي وحدها (next_of)، ما لم يمسّها كاتبها. التاريخ مرآة nextOccurrence في js/tasks-model.js
CREATE OR REPLACE FUNCTION public.wb_tasks_next_for_writer()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
  due date := CASE WHEN NEW.due_date BETWEEN '2000-01-01' AND '2200-01-01' THEN NEW.due_date END;
  d date := coalesce(due, today); nid text;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() = NEW.owner_id OR NEW.recur IS NULL THEN RETURN NULL; END IF;
  IF NOT NEW.done THEN
    DELETE FROM wb_tasks WHERE owner_id = NEW.owner_id AND NOT done AND updated_at = created_at
      AND history @> jsonb_build_array(jsonb_build_object('next_of', NEW.id));
    RETURN NULL;
  END IF;
  LOOP
    d := CASE NEW.recur WHEN 'daily' THEN d + 1 WHEN 'weekly' THEN d + 7 ELSE (d + interval '1 month')::date END;
    EXIT WHEN d > today;
  END LOOP;
  nid := split_part(NEW.id, '~', 1) || '~' || to_char(d, 'YYYYMMDD');
  IF EXISTS (SELECT 1 FROM wb_tasks WHERE id = nid AND owner_id <> NEW.owner_id) THEN nid := nid || '~' || left(md5(NEW.id || clock_timestamp()::text), 8); END IF;
  INSERT INTO wb_tasks (id, owner_id, title, link_level, link_id, due_date, start_date, confidence, source, assignee, assignee_individual_id,
                        share_person_id, follow_council_id, follow_work, phase_id, pf_kind, priority, recur, is_new, history)
  VALUES (nid, NEW.owner_id, NEW.title, NEW.link_level, NEW.link_id, d,
          CASE WHEN isfinite(NEW.start_date) AND NEW.start_date < due THEN d - (due - NEW.start_date) END, 'confirmed', NEW.source, NEW.assignee, NEW.assignee_individual_id,
          NEW.share_person_id, NEW.follow_council_id, NEW.follow_work, NEW.phase_id, NEW.pf_kind, NEW.priority, NEW.recur, false,
          jsonb_build_array(jsonb_build_object('at', now(), 'text', 'التالية لمهمة متكررة', 'next_of', NEW.id)))
  ON CONFLICT (id) DO NOTHING;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_tasks_next_for_writer() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS wb_tasks_next_for_writer ON public.wb_tasks;
CREATE TRIGGER wb_tasks_next_for_writer AFTER UPDATE OF done ON public.wb_tasks
  FOR EACH ROW WHEN (OLD.done IS DISTINCT FROM NEW.done) EXECUTE FUNCTION public.wb_tasks_next_for_writer();

-- حارس مهام الكيان (v6_110) يفحص من يكتب مهمته هو؛ والتالية التي يولّدها الخادم لكاتبها لا تُفحص بصلاحية من أنجز
CREATE OR REPLACE FUNCTION public.wb_tasks_org_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.link_level = 'org' AND (auth.uid() IS NULL OR NEW.owner_id = auth.uid())
     AND (TG_OP = 'INSERT' OR OLD.link_level IS DISTINCT FROM 'org' OR OLD.link_id IS DISTINCT FROM NEW.link_id)
     AND NOT coalesce(public.wb_can_task_org(NEW.link_id), false) THEN
    RAISE EXCEPTION 'لا صلاحية لإضافة مهمة على هذا الكيان' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_tasks_org_guard() FROM public, anon, authenticated;

-- لسجل المنصة: هل كانت المهمة مشاركة في هذه النسخة من صفها؟ (لقطة wb_audit كما كُتبت). نص المهمة يظهر للمالك في السجل حين تعيد true
CREATE OR REPLACE FUNCTION public.wb_task_shared(p_row jsonb)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(p_row ->> 'follow_council_id' IS NOT NULL
    OR EXISTS (SELECT 1 FROM wb_person_accounts a WHERE a.individual_id = p_row ->> 'share_person_id'), false);
$$;
REVOKE ALL ON FUNCTION public.wb_task_shared(jsonb) FROM public, anon, authenticated, service_role;

-- الخطّاف الأول: المهام المشاركة الآن، ومعها ما حُذف وهو مشارك. ومن أُوقفت مشاركتها تعود مخفية بكل أحداثها
CREATE OR REPLACE FUNCTION public.wb_audit_shared_tasks()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id FROM wb_tasks t
   WHERE t.follow_council_id IS NOT NULL OR EXISTS (SELECT 1 FROM wb_person_accounts p WHERE p.individual_id = t.share_person_id)
  UNION ALL
  SELECT a.row_id FROM wb_audit a
   WHERE a.table_name = 'wb_tasks' AND a.action = 'DELETE' AND a.old_row ? 'title' AND public.wb_task_shared(a.old_row)
     AND NOT EXISTS (SELECT 1 FROM wb_tasks t WHERE t.id = a.row_id);
$$;
-- الخطّاف الثاني: اسم صاحب الحساب من الربط الذي كتبه المالك وحده، لا من بريد مكتوب على فرد
CREATE OR REPLACE FUNCTION public.wb_audit_people()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_object_agg(lower(btrim(r.email)), i.name_ar), '{}')
    FROM wb_person_accounts p JOIN wb_individuals i ON i.id = p.individual_id AND i.deleted_at IS NULL
    JOIN wb_user_roles r ON r.user_id = p.user_id AND btrim(coalesce(r.email, '')) <> ''
   WHERE i.name_ar IS NOT NULL;
$$;

-- ما يخص هذا الترحيل فوق ما يشتقه v6_114 (o وn صورتا الصف قبل الاشتقاق): أعمدة المشاركة، ونص النسخة المشاركة، ومكان الجدولين
CREATE OR REPLACE FUNCTION public.wb_audit_people_sharing(a public.wb_audit, o jsonb, n jsonb)
RETURNS public.wb_audit LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  mask CONSTANT jsonb := to_jsonb('[لا يُسجَّل نصه]'::text);
  k text; so boolean; sn boolean; mine boolean; r jsonb := coalesce(n, o);
BEGIN
  IF a.table_name = 'wb_person_accounts' THEN   -- الربط يفتح مهام وبيانات تواصل: صلاحية، فتبقى في السجل دائماً
    a.branch := 'access'; a.ev := 'perm'; a.subject := (r ->> 'user_id')::uuid; a.name := wb_audit_name('wb_individuals', r ->> 'individual_id');
  ELSIF a.table_name = 'wb_person_contacts' THEN
    a.branch := 'people'; a.name := wb_audit_name('wb_individuals', a.row_id);
  ELSIF a.table_name = 'wb_tasks' AND a.err IS NULL THEN
    so := wb_task_shared(o); sn := wb_task_shared(n);
    mine := EXISTS (SELECT 1 FROM wb_user_roles u WHERE u.user_id = a.subject AND u.role = 'owner');   -- مهمة المالك يحفظ v6_114 نصها
    FOREACH k IN ARRAY ARRAY['phase_id','follow_council_id','follow_work','share_person_id','title','assignee'] LOOP
      CONTINUE WHEN mine AND k IN ('title','assignee');
      IF a.action = 'UPDATE' THEN
        CONTINUE WHEN o -> k IS NOT DISTINCT FROM n -> k OR (k IN ('title','assignee') AND NOT so AND NOT sn);
        a.old_row := a.old_row || jsonb_build_object(k, CASE WHEN so OR k NOT IN ('title','assignee') THEN o -> k ELSE mask END);
        a.new_row := a.new_row || jsonb_build_object(k, CASE WHEN sn OR k NOT IN ('title','assignee') THEN n -> k ELSE mask END);
      ELSIF coalesce(r -> k, 'null') <> 'null' AND (k NOT IN ('title','assignee') OR so OR sn) THEN
        IF a.action = 'DELETE' THEN a.old_row := a.old_row || jsonb_build_object(k, r -> k);
        ELSE a.new_row := a.new_row || jsonb_build_object(k, r -> k); END IF;
      END IF;
    END LOOP;
    IF NOT mine AND (sn OR (so AND n IS NULL)) THEN a.name := left(r ->> 'title', 160); END IF;
  END IF;
  RETURN a;
EXCEPTION WHEN OTHERS THEN
  a.err := coalesce(a.err, SQLSTATE); RETURN a;   -- الحدث كما اشتقه v6_114
END $$;

CREATE OR REPLACE FUNCTION public.wb_audit_fill()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o jsonb := NEW.old_row; n jsonb := NEW.new_row;
BEGIN
  NEW := public.wb_audit_enrich(NEW, true);   -- لا ترفع خطأ: تعيد الحدث وفيه err
  IF NEW.ev = 'skip' THEN RETURN NULL; END IF;
  RETURN public.wb_audit_people_sharing(NEW, o, n);
END $$;
REVOKE ALL ON FUNCTION public.wb_audit_shared_tasks(), public.wb_audit_people(), public.wb_audit_fill(),
  public.wb_audit_people_sharing(public.wb_audit, jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- ─── 7) دمج المجالس (v6_64 حرفياً) ومعه المجلس المتابع ───
CREATE OR REPLACE FUNCTION public.wb_merge_councils(src text, dst text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n int := 0; k int;
  who text := coalesce(auth.jwt() ->> 'email', 'system');
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  IF src IS NULL OR dst IS NULL OR src = dst THEN
    RAISE EXCEPTION 'اختر مجلساً مختلفاً للدمج';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM wb_councils WHERE id = src AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'المجلس المصدر غير موجود أو محذوف';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM wb_councils WHERE id = dst AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'المجلس الهدف غير موجود أو محذوف';
  END IF;
  IF EXISTS (SELECT 1 FROM wb_councils WHERE id = dst AND status = 'archived') THEN
    RAISE EXCEPTION 'المجلس الهدف مؤرشف؛ استعده أولاً';
  END IF;

  UPDATE wb_portfolios SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE wb_concepts   SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE wb_formations SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE wb_items SET follow_council_id = dst WHERE follow_council_id = src;   -- v6_115: ومهام follow_work تتبعه بزناده
  UPDATE wb_items SET follow_prev_id = dst WHERE follow_prev_id = src;
  UPDATE wb_tasks SET follow_council_id = dst WHERE follow_council_id = src;
  IF to_regclass('public.wb_decisions') IS NOT NULL THEN
    ALTER TABLE public.wb_decisions DISABLE TRIGGER trg_wb_decisions_stamp;
    UPDATE wb_decisions SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
    ALTER TABLE public.wb_decisions ENABLE TRIGGER trg_wb_decisions_stamp;
  END IF;

  IF to_regclass('public.wb_council_access') IS NOT NULL THEN
    -- من له وصول إلى المجلسين يأخذ الأعلى من دوريه (NULL = يرث دوره العام، وهو أعلى ما يُمنح هنا)
    -- فلا يُخفَّض أحد صامتاً؛ ومن له وصول إلى المصدر وحده يُنقل كما هو.
    UPDATE wb_council_access d SET role = CASE
        WHEN d.role IS NULL OR s.role IS NULL THEN NULL
        WHEN public.wb_role_rank(s.role) > public.wb_role_rank(d.role) THEN s.role ELSE d.role END
      FROM wb_council_access s
     WHERE s.council_id = src AND d.council_id = dst AND d.user_id = s.user_id;
    INSERT INTO wb_council_access SELECT * FROM (
      SELECT (jsonb_populate_record(NULL::wb_council_access, to_jsonb(a) || jsonb_build_object('council_id', dst))).*
        FROM wb_council_access a WHERE a.council_id = src
         AND NOT EXISTS (SELECT 1 FROM wb_council_access b WHERE b.council_id = dst AND b.user_id = a.user_id)) x
    ON CONFLICT DO NOTHING;
    DELETE FROM wb_council_access WHERE council_id = src;
  END IF;

  UPDATE wb_councils SET deleted_at = now(), deleted_by = who, deleted_batch = 'merge-' || src, is_active = false
   WHERE id = src;

  INSERT INTO wb_audit(table_name, row_id, action, old_row, new_row)
  VALUES ('wb_councils', src, 'UPDATE', jsonb_build_object('merge_src', src),
          jsonb_build_object('merged_into', dst, 'moved', n, 'by', who));
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wb_merge_councils(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wb_merge_councils(text, text) TO authenticated;

-- ─── 8) التحديث الحي: ربط الحسابات (بلا بيانات التواصل) ───
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables)
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'wb_person_accounts') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.wb_person_accounts;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
