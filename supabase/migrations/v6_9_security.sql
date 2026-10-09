-- ═══════════════════════════════════════════════════════════════
-- v6.9 — إغلاق ثغرات الوصول قبل الإطلاق
-- آمن للتشغيل أكثر من مرة. لا يغيّر أي بيانات.
--
-- 1) دالتا ClickUp تعملان بصلاحية المالك (SECURITY DEFINER)، وكانتا
--    متاحتين لأي حساب مسجّل حتى لو كان «بانتظار التفعيل». أي شخص ينشئ
--    حساباً من شاشة الدخول كان يستطيع قراءة أسماء الكيانات وإحصاءات المهام.
--    الآن تشترطان دوراً فعّالاً.
-- 2) سحب صلاحية التنفيذ من anon و PUBLIC عن كل دوال wb_* التي تعمل
--    بصلاحية المالك، احتياطاً لأي دالة أُضيفت من لوحة Supabase مباشرة.
-- ═══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.wb_list_clickup_entities()
RETURNS TABLE (id bigint, name text, entity_type text, source_list_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT be.id, be.name, be.entity_type, be.source_list_id
  FROM bot_entities be
  WHERE be.is_active = true
    AND public.wb_current_role() IN ('owner','editor','contributor','viewer')
  ORDER BY be.entity_type, be.name;
$$;

CREATE OR REPLACE FUNCTION public.wb_clickup_list_stats()
RETURNS TABLE (list_id text, total int, open_n int, inprogress_n int,
               pending_n int, closed_n int, overdue_n int, snapshot_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH latest AS (
    SELECT data, saved_at FROM pm_snapshots
    WHERE public.wb_current_role() IN ('owner','editor','contributor','viewer')
    ORDER BY saved_at DESC LIMIT 1
  ), tasks AS (
    SELECT t.task->>'listId' AS list_id, t.task->>'status' AS status,
           NULLIF(t.task->>'due','')::date AS due, l.saved_at
    FROM latest l, jsonb_each(l.data->'taskMap') AS t(task_id, task)
  )
  SELECT list_id, count(*)::int,
    count(*) FILTER (WHERE status = 'open')::int,
    count(*) FILTER (WHERE status = 'inprogress')::int,
    count(*) FILTER (WHERE status = 'pending')::int,
    count(*) FILTER (WHERE status = 'closed')::int,
    count(*) FILTER (WHERE status NOT IN ('closed','pending')
      AND due IS NOT NULL AND due < CURRENT_DATE)::int,
    max(saved_at)
  FROM tasks WHERE list_id IS NOT NULL GROUP BY list_id;
$$;

REVOKE ALL ON FUNCTION public.wb_list_clickup_entities() FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_clickup_list_stats() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_list_clickup_entities() TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_clickup_list_stats() TO authenticated;

-- ─── 2) لا دالة wb_* بصلاحية المالك تُنفَّذ دون تسجيل دخول ───
DO $$
DECLARE f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'wb\_%' AND p.prosecdef
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM public, anon', f.sig);
  END LOOP;
END $$;
