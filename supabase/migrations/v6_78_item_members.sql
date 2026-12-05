-- ═══════════════════════════════════════════════════════════════════
-- v6.78 (مسار PM): مدير المشروع على مستوى العمل (كان v6_74_pm_item_members ولم يُطبَّق)
--  • wb_item_members (item_id, user_id, role pm|member): من يدير عملاً بعينه.
--  • مدير المشروع يعدّل أعماله وحدها (تحديث العمل، ومراحله) ولو كان دوره العام «مساهم»؛
--    الإنشاء والحذف والأرشفة تبقى لدور المجلس (editor فأعلى). الفرض في القاعدة لا في الواجهة.
--  • المنح عبر wb_set_item_member (المالك وحده حالياً)، والمُسنَد إليه يجب أن يرى مجلس العمل.
--  • القراءة محصورة بأعمال مجالس يراها القارئ (wb_can_see_council).
--  • مدير المشروع لا ينقل العمل ولا يؤرشفه ولا يحذفه (حارس في القاعدة).
--  • الدور لا يمنح المالية: المبالغ تبقى خلف wb_has_finance() في جداولها.
--  • wb_assignable_users() يُتاح لمدير المشروع أيضاً (اختيار المسؤول من قائمة لا نص حر).
--  • wb_my_items(): أعمال المستخدم الحالي («مشاريعي»).
-- متكرر بأمان (idempotent). لا يمس ترحيلاً سابقاً؛ يستبدل سياستي التحديث المقيِّدتين على
-- wb_items و wb_project_phases بتعبير أوسع: (الكتابة في المجلس) أو (مدير هذا العمل).
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.wb_item_members (
  item_id    text NOT NULL REFERENCES public.wb_items(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role       text NOT NULL DEFAULT 'member',
  granted_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, user_id)
);
ALTER TABLE public.wb_item_members DROP CONSTRAINT IF EXISTS wb_item_members_role_chk;
ALTER TABLE public.wb_item_members ADD CONSTRAINT wb_item_members_role_chk CHECK (role IN ('pm', 'member'));
CREATE INDEX IF NOT EXISTS idx_wb_item_members_user ON public.wb_item_members(user_id, role);
ALTER TABLE public.wb_item_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_item_members FROM anon;
GRANT SELECT ON public.wb_item_members TO authenticated;   -- الكتابة عبر الدالة فقط

-- هل المستخدم الحالي مدير هذا العمل؟ (يتطلب حساباً مفعّلاً)
CREATE OR REPLACE FUNCTION public.wb_is_item_pm(p_item text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.wb_can_read(), false)
     AND coalesce(public.wb_can_see_council(public.wb_item_council(p_item)), false)
     AND EXISTS (SELECT 1 FROM wb_item_members m
                  WHERE m.item_id = p_item AND m.user_id = auth.uid() AND m.role = 'pm');
$$;
REVOKE ALL ON FUNCTION public.wb_is_item_pm(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_is_item_pm(text) TO authenticated;

-- القراءة: أعضاء أعمال المجالس التي يراها القارئ فقط (لا تسريب عبر المجالس)
DROP POLICY IF EXISTS wb_item_members_read ON public.wb_item_members;
CREATE POLICY wb_item_members_read ON public.wb_item_members FOR SELECT TO authenticated
  USING ((select public.wb_can_read())
         AND public.wb_can_see_council(public.wb_item_council(item_id)));

-- المنح والسحب: role = 'pm' | 'member' | NULL (سحب)
CREATE OR REPLACE FUNCTION public.wb_set_item_member(p_item text, p_user uuid, p_role text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM wb_items WHERE id = p_item) THEN RAISE EXCEPTION 'item not found'; END IF;
  -- قرار المالك: المنح للمالك وحده حالياً
  IF auth.uid() IS NULL OR public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_role IS NULL OR p_role = '' THEN
    DELETE FROM wb_item_members WHERE item_id = p_item AND user_id = p_user;
    RETURN;
  END IF;
  IF p_role NOT IN ('pm', 'member') THEN RAISE EXCEPTION 'bad role'; END IF;
  IF NOT EXISTS (SELECT 1 FROM wb_user_roles WHERE user_id = p_user AND role <> 'pending') THEN
    RAISE EXCEPTION 'user not active';
  END IF;
  -- المُسنَد إليه يجب أن يرى مجلس العمل
  IF NOT coalesce(public.wb_can_see_council_for(p_user, public.wb_item_council(p_item)), false) THEN
    RAISE EXCEPTION 'user cannot see item council' USING ERRCODE = '42501';
  END IF;
  INSERT INTO wb_item_members (item_id, user_id, role) VALUES (p_item, p_user, p_role)
  ON CONFLICT (item_id, user_id) DO UPDATE SET role = EXCLUDED.role, granted_by = auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.wb_set_item_member(text, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_set_item_member(text, uuid, text) TO authenticated;

-- «مشاريعي»: أعمال المستخدم الحالي بدوره فيها
CREATE OR REPLACE FUNCTION public.wb_my_items()
RETURNS TABLE (item_id text, role text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.item_id, m.role FROM wb_item_members m
   WHERE m.user_id = auth.uid() AND public.wb_can_read()
     AND public.wb_can_see_council(public.wb_item_council(m.item_id)) ORDER BY m.created_at;
$$;
REVOKE ALL ON FUNCTION public.wb_my_items() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_my_items() TO authenticated;

-- اختيار المسؤول: للكتّاب ولمديري المشاريع
CREATE OR REPLACE FUNCTION public.wb_assignable_users()
RETURNS TABLE (user_id uuid, email text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.user_id, r.email FROM wb_user_roles r
   WHERE (public.wb_can_write() OR EXISTS (
            SELECT 1 FROM wb_item_members m WHERE m.user_id = auth.uid() AND m.role = 'pm'
                AND public.wb_is_item_pm(m.item_id)))
     AND r.role IN ('owner', 'editor', 'contributor', 'viewer')
   ORDER BY r.email;
$$;
REVOKE ALL ON FUNCTION public.wb_assignable_users() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_assignable_users() TO authenticated;

-- ─── الفرض: مدير العمل يحدّث عمله ومراحله ───
-- سياسة التحديث المقيِّدة (RESTRICTIVE) تتسع لمدير العمل؛ وسياسة مسموحة (PERMISSIVE) تضمن
-- مروره إن كانت سياسات الكتابة المسموحة القائمة تشترط wb_can_write(). الإنشاء والحذف دون تغيير.
DO $$
BEGIN
  IF to_regclass('public.wb_items') IS NOT NULL THEN
    DROP POLICY IF EXISTS wb_council_write_upd ON public.wb_items;
    CREATE POLICY wb_council_write_upd ON public.wb_items AS RESTRICTIVE FOR UPDATE TO authenticated
      USING (public.wb_council_can_write(public.wb_concept_council(parent_id::text)) OR public.wb_is_item_pm(id::text))
      WITH CHECK (public.wb_council_can_write(public.wb_concept_council(parent_id::text)) OR public.wb_is_item_pm(id::text));
    DROP POLICY IF EXISTS wb_items_pm_update ON public.wb_items;
    CREATE POLICY wb_items_pm_update ON public.wb_items FOR UPDATE TO authenticated
      USING (public.wb_is_item_pm(id::text)) WITH CHECK (public.wb_is_item_pm(id::text));
  END IF;
  IF to_regclass('public.wb_project_phases') IS NOT NULL THEN
    DROP POLICY IF EXISTS wb_council_write_ins ON public.wb_project_phases;
    DROP POLICY IF EXISTS wb_council_write_upd ON public.wb_project_phases;
    DROP POLICY IF EXISTS wb_council_write_del ON public.wb_project_phases;
    CREATE POLICY wb_council_write_ins ON public.wb_project_phases AS RESTRICTIVE FOR INSERT TO authenticated
      WITH CHECK (public.wb_council_can_write(public.wb_item_council(item_id::text)) OR public.wb_is_item_pm(item_id::text));
    CREATE POLICY wb_council_write_upd ON public.wb_project_phases AS RESTRICTIVE FOR UPDATE TO authenticated
      USING (public.wb_council_can_write(public.wb_item_council(item_id::text)) OR public.wb_is_item_pm(item_id::text))
      WITH CHECK (public.wb_council_can_write(public.wb_item_council(item_id::text)) OR public.wb_is_item_pm(item_id::text));
    CREATE POLICY wb_council_write_del ON public.wb_project_phases AS RESTRICTIVE FOR DELETE TO authenticated
      USING (public.wb_council_can_write(public.wb_item_council(item_id::text)) OR public.wb_is_item_pm(item_id::text));
    DROP POLICY IF EXISTS wb_phases_pm_write ON public.wb_project_phases;
    CREATE POLICY wb_phases_pm_write ON public.wb_project_phases FOR ALL TO authenticated
      USING (public.wb_is_item_pm(item_id::text)) WITH CHECK (public.wb_is_item_pm(item_id::text));
  END IF;
END $$;

-- الوقت الحقيقي: تغيّر المنح يصل للواجهة (إن وُجد المنشور)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
                     AND schemaname = 'public' AND tablename = 'wb_item_members') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.wb_item_members;
  END IF;
END $$;

-- ─── حارس: مدير العمل (بلا كتابة في المجلس) لا ينقل العمل ولا يؤرشفه ولا يحذفه ───
-- الحقول البنيوية تبقى لمن يكتب في المجلس؛ تُقارن عبر jsonb كي لا يفشل الحارس إن غاب عمود.
CREATE OR REPLACE FUNCTION public.wb_items_pm_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o jsonb := to_jsonb(OLD);
  n jsonb := to_jsonb(NEW);
  k text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;   -- خدمات الخادم
  -- النقل إلى مجلس آخر يتطلب الكتابة في المجلس الهدف (لا يكفي أن يكون مدير العمل في المصدر)
  IF NEW.parent_id IS DISTINCT FROM OLD.parent_id
     AND NOT public.wb_council_can_write(public.wb_concept_council(NEW.parent_id::text)) THEN
    RAISE EXCEPTION 'cannot move item to a council you cannot write' USING ERRCODE = '42501';
  END IF;
  IF public.wb_council_can_write(public.wb_concept_council(OLD.parent_id::text)) THEN RETURN NEW; END IF;
  FOREACH k IN ARRAY ARRAY['parent_id','parent_item_id','entity_type','is_active','deleted_at','status',
                           'archived_at','portfolio_override_id','org_id','trash_batch'] LOOP
    IF (o -> k) IS DISTINCT FROM (n -> k) THEN
      RAISE EXCEPTION 'pm cannot change %', k USING ERRCODE = '42501';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_items_pm_guard() FROM public, anon;
DROP TRIGGER IF EXISTS trg_wb_items_pm_guard ON public.wb_items;
CREATE TRIGGER trg_wb_items_pm_guard BEFORE UPDATE ON public.wb_items
  FOR EACH ROW EXECUTE FUNCTION public.wb_items_pm_guard();

-- ─── حارس الحذف: لا يحذف العمل إلا من يكتب في مجلسه (مدير العمل لا يحذف ولو اتسعت سياسة لاحقاً) ───
CREATE OR REPLACE FUNCTION public.wb_items_pm_delete_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN OLD; END IF;   -- خدمات الخادم
  -- حذف متتالٍ (CASCADE) من محو المفهوم: المفهوم زال قبل العمل؛ سياسة الحذف المقيِّدة تبقى للحذف المباشر
  IF NOT EXISTS (SELECT 1 FROM wb_concepts WHERE id::text = OLD.parent_id::text) THEN RETURN OLD; END IF;
  IF NOT public.wb_council_can_write(public.wb_concept_council(OLD.parent_id::text)) THEN
    RAISE EXCEPTION 'pm cannot delete item' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.wb_items_pm_delete_guard() FROM public, anon;
DROP TRIGGER IF EXISTS trg_wb_items_pm_delete_guard ON public.wb_items;
CREATE TRIGGER trg_wb_items_pm_delete_guard BEFORE DELETE ON public.wb_items
  FOR EACH ROW EXECUTE FUNCTION public.wb_items_pm_delete_guard();
