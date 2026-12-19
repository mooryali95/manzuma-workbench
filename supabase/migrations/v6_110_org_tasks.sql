-- ═══════════════════════════════════════════════════════════════
-- v6_110_org_tasks.sql — N1: مهام الكيان ووسم المحفظة
-- آمن للتكرار (idempotent): DROP/ADD CONSTRAINT داخل DO بفحص pg_constraint، ADD COLUMN IF NOT EXISTS، DROP POLICY IF EXISTS.
--
-- 1) wb_tasks.link_level يقبل 'org' (الكيان، wb_orgs.id في link_id). قيد الزوج (link_level/link_id) باقٍ كما هو.
-- 2) wb_tasks.pf_kind: وسم المحفظة لمهام الكيان والمجلس (founding تأسيس · growth نمو · vision رؤية)،
--    المفاتيح القياسية نفسها في wb_portfolio_kinds و js/kind-model.js. فارغ = تأسيس في الواجهة (الافتراضي المعتمد).
--    مهام المحفظة والعمل والمفهوم والبراند ترث نوع محفظتها في الواجهة ولا تحتاج العمود.
-- 3) الصلاحيات (الاختيار الموثّق): المهام شخصية منذ v6_10 (wb_tasks_own: يراها ويعدّلها مالكها فقط) ونبقي ذلك
--    للقراءة — أبسط قاعدة متسقة ولا تُدخل مهام الآخرين في «مهامي». ونضيف زناداً (trigger) حارساً للكتابة:
--    ربط مهمة بكيان يتطلب أن يرى المستخدم الكيان (wb_can_see_org) وأن يكون محرراً فأعلى في مجلس واحد على الأقل
--    من مجالسه (wb_council_role ≥ editor)، أو مالكاً. المهام غير المربوطة بكيان لا تتأثر.
-- التراجع: DROP TRIGGER trg_wb_tasks_org_guard؛ DROP FUNCTION wb_tasks_org_guard, wb_can_task_org؛ ALTER TABLE wb_tasks DROP COLUMN pf_kind؛ وأعد القيد بلا 'org'.
-- ═══════════════════════════════════════════════════════════════
BEGIN;

-- ─── 1) قيد link_level: اسمه مولَّد في v6_10 (wb_tasks_link_level_check عادةً)؛ نحذف أي قيد CHECK يذكر link_level IN بلا link_id ───
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'public.wb_tasks'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) ILIKE '%link_level%'
             AND pg_get_constraintdef(oid) NOT ILIKE '%link_id%'
             AND conname <> 'wb_tasks_link_level_chk' LOOP
    EXECUTE format('ALTER TABLE public.wb_tasks DROP CONSTRAINT %I', r.conname);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.wb_tasks'::regclass
                 AND conname = 'wb_tasks_link_level_chk') THEN
    ALTER TABLE public.wb_tasks ADD CONSTRAINT wb_tasks_link_level_chk
      CHECK (link_level IN ('cmo','council','portfolio','concept','item','brand','org'));
  END IF;
END $$;

-- ─── 2) وسم المحفظة ───
ALTER TABLE public.wb_tasks ADD COLUMN IF NOT EXISTS pf_kind text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.wb_tasks'::regclass
                 AND conname = 'wb_tasks_pf_kind_chk') THEN
    ALTER TABLE public.wb_tasks ADD CONSTRAINT wb_tasks_pf_kind_chk
      CHECK (pf_kind IS NULL OR pf_kind IN ('founding','growth','vision'));
  END IF;
END $$;

-- ─── 3) حارس الكتابة على مهام الكيان ───
CREATE OR REPLACE FUNCTION public.wb_can_task_org(oid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.wb_current_role() = 'owner', false)
      OR (public.wb_can_see_org(oid) AND EXISTS (
            SELECT 1 FROM wb_councils c
            WHERE c.org_id = oid AND c.deleted_at IS NULL
              AND public.wb_role_rank(public.wb_council_role(c.id)) >= public.wb_role_rank('editor')));
$$;
REVOKE ALL ON FUNCTION public.wb_can_task_org(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_can_task_org(text) TO authenticated;

-- الحارس زناد (trigger) لا سياسة: السياسة لا ترى OLD، فكانت تجمّد مهمة قائمة بعد خفض الدور أو حذف المجلس.
-- يُفحص فقط عند ربط مهمة بكيان لأول مرة أو بكيان آخر؛ إنجاز المهمة أو تعديلها لا يتأثر.
DROP POLICY IF EXISTS wb_tasks_org_write_ins ON public.wb_tasks;
DROP POLICY IF EXISTS wb_tasks_org_write_upd ON public.wb_tasks;
CREATE OR REPLACE FUNCTION public.wb_tasks_org_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.link_level = 'org'
     AND (TG_OP = 'INSERT' OR OLD.link_level IS DISTINCT FROM 'org' OR OLD.link_id IS DISTINCT FROM NEW.link_id)
     AND NOT coalesce(public.wb_can_task_org(NEW.link_id), false) THEN
    RAISE EXCEPTION 'لا صلاحية لإضافة مهمة على هذا الكيان' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_tasks_org_guard() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_wb_tasks_org_guard ON public.wb_tasks;
CREATE TRIGGER trg_wb_tasks_org_guard BEFORE INSERT OR UPDATE ON public.wb_tasks
  FOR EACH ROW EXECUTE FUNCTION public.wb_tasks_org_guard();

COMMIT;

-- تحقق للقراءة فقط بعد التطبيق (ثلاثة صفوف: link_level_org | t، pf_kind_col | t، org_guard_trigger | t):
-- SELECT 'link_level_org' AS chk, pg_get_constraintdef(oid) ILIKE '%''org''%' AS ok
--   FROM pg_constraint WHERE conrelid = 'public.wb_tasks'::regclass AND conname = 'wb_tasks_link_level_chk'
-- UNION ALL
-- SELECT 'pf_kind_col', EXISTS (SELECT 1 FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'wb_tasks' AND column_name = 'pf_kind')
-- UNION ALL
-- SELECT 'org_guard_trigger', EXISTS (SELECT 1 FROM pg_trigger
--   WHERE tgrelid = 'public.wb_tasks'::regclass AND tgname = 'trg_wb_tasks_org_guard' AND NOT tgisinternal)
--   AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
--   AND tablename = 'wb_tasks' AND policyname LIKE 'wb_tasks_org_write_%');
