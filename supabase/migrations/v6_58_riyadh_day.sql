-- v6.58 (D-16): «متأخر» بيوم الرياض لا بيوم الخادم (UTC).
-- يعيد تعريف wb_clickup_list_stats كما في آخر ترحيل عرّفها (v6_9_security.sql) حرفياً،
-- والتغيير الوحيد: CURRENT_DATE ← (now() AT TIME ZONE 'Asia/Riyadh')::date
-- الصلاحيات والـ search_path وSECURITY DEFINER كما هي.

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
      AND due IS NOT NULL AND due < (now() AT TIME ZONE 'Asia/Riyadh')::date)::int,
    max(saved_at)
  FROM tasks WHERE list_id IS NOT NULL GROUP BY list_id;
$$;

REVOKE ALL ON FUNCTION public.wb_clickup_list_stats() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_clickup_list_stats() TO authenticated;
