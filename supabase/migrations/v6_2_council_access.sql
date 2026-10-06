-- ═══════════════════════════════════════════════════════════════
-- v6.2 · صلاحيات المجالس
-- مستخدم بلا صفوف في wb_council_access = يرى كل المجالس (التوافق مع الحالي).
-- مستخدم له صفوف = يرى تلك المجالس فقط. المالك يرى الكل دائماً.
-- الحماية في قاعدة البيانات نفسها عبر سياسات RESTRICTIVE تُضاف (AND)
-- فوق سياسات الأدوار القائمة دون المساس بها. آمن للتكرار.
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.wb_council_access (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  council_id text NOT NULL REFERENCES public.wb_councils(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, council_id)
);
ALTER TABLE public.wb_council_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_council_access_read ON public.wb_council_access;
CREATE POLICY wb_council_access_read ON public.wb_council_access FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.wb_current_role()) = 'owner');
REVOKE ALL ON public.wb_council_access FROM anon;
GRANT SELECT ON public.wb_council_access TO authenticated;

CREATE OR REPLACE FUNCTION public.wb_can_see_council(cid text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.wb_current_role() = 'owner'
      OR NOT EXISTS (SELECT 1 FROM wb_council_access a WHERE a.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM wb_council_access a WHERE a.user_id = auth.uid() AND a.council_id = cid);
$$;

CREATE OR REPLACE FUNCTION public.wb_set_user_councils(target uuid, councils text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only';
  END IF;
  DELETE FROM wb_council_access WHERE user_id = target;
  IF councils IS NOT NULL AND array_length(councils, 1) > 0 THEN
    INSERT INTO wb_council_access (user_id, council_id)
    SELECT target, c FROM unnest(councils) AS c
    WHERE EXISTS (SELECT 1 FROM wb_councils w WHERE w.id = c);
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.wb_can_see_council(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_set_user_councils(uuid, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_can_see_council(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_set_user_councils(uuid, text[]) TO authenticated;

-- ─── سياسات الحصر (RESTRICTIVE) ───
DROP POLICY IF EXISTS wb_council_scope ON public.wb_councils;
CREATE POLICY wb_council_scope ON public.wb_councils AS RESTRICTIVE FOR ALL TO authenticated
  USING ((select public.wb_can_see_council(id)));

DROP POLICY IF EXISTS wb_council_scope ON public.wb_portfolios;
CREATE POLICY wb_council_scope ON public.wb_portfolios AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.wb_can_see_council(council_id));

DROP POLICY IF EXISTS wb_council_scope ON public.wb_concepts;
CREATE POLICY wb_council_scope ON public.wb_concepts AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.wb_can_see_council(council_id));

DROP POLICY IF EXISTS wb_council_scope ON public.wb_formations;
CREATE POLICY wb_council_scope ON public.wb_formations AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.wb_can_see_council(council_id));

-- العناصر ترث من المفهوم (سياسة المفاهيم تُطبَّق داخل الاستعلام الفرعي)
DROP POLICY IF EXISTS wb_council_scope ON public.wb_items;
CREATE POLICY wb_council_scope ON public.wb_items AS RESTRICTIVE FOR ALL TO authenticated
  USING (parent_id IS NULL OR EXISTS (
    SELECT 1 FROM public.wb_concepts c WHERE c.id::text = wb_items.parent_id::text));

DROP POLICY IF EXISTS wb_council_scope ON public.wb_project_phases;
CREATE POLICY wb_council_scope ON public.wb_project_phases AS RESTRICTIVE FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.wb_items i WHERE i.id::text = wb_project_phases.item_id::text));

DROP POLICY IF EXISTS wb_council_scope ON public.wb_formation_members;
CREATE POLICY wb_council_scope ON public.wb_formation_members AS RESTRICTIVE FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.wb_formations f WHERE f.id::text = wb_formation_members.formation_id::text));

DROP POLICY IF EXISTS wb_council_scope ON public.wb_formation_entities;
CREATE POLICY wb_council_scope ON public.wb_formation_entities AS RESTRICTIVE FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.wb_formations f WHERE f.id::text = wb_formation_entities.formation_id::text));
