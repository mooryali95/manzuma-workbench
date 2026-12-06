-- v6.82 (K): سجل عنصر واحد بمرشّح في الخادم بدل مسح الجدول في الواجهة.
-- wb_audit_for_row: للمالك فقط، صفحات بالمفتاح (keyset) على (at, id) تنازلياً، حجب الأسرار عبر wb_audit_redact.
-- يستعمل الفهرس القائم wb_audit_row_idx (table_name, row_id, at DESC) من v6_56b — لا فهرس جديد.
-- wb_audit_list يبقى كما هو (توافق خلفي).

CREATE OR REPLACE FUNCTION public.wb_audit_for_row(
  p_table     text,
  p_row_id    text,
  p_before    timestamptz DEFAULT NULL,
  p_limit     int         DEFAULT 20,
  p_before_id bigint      DEFAULT NULL)
RETURNS TABLE (id bigint, at timestamptz, actor uuid, actor_email text, table_name text,
               row_id text, action text, old_row jsonb, new_row jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  lim int := least(greatest(coalesce(p_limit, 20), 1), 200);
BEGIN
  IF auth.uid() IS NULL OR public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  IF p_table IS NULL OR p_row_id IS NULL OR length(p_row_id) = 0 OR length(p_row_id) > 200 THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT a.id, a.at, a.actor, ur.email, a.table_name, a.row_id, a.action,
         public.wb_audit_redact(a.old_row), public.wb_audit_redact(a.new_row)
  FROM public.wb_audit a
  LEFT JOIN public.wb_user_roles ur ON ur.user_id = a.actor
  WHERE a.table_name = p_table
    AND a.row_id = p_row_id
    AND (p_before IS NULL
         OR a.at < p_before
         OR (p_before_id IS NOT NULL AND a.at = p_before AND a.id < p_before_id))
  ORDER BY a.at DESC, a.id DESC
  LIMIT lim;
END $$;
REVOKE ALL ON FUNCTION public.wb_audit_for_row(text, text, timestamptz, int, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wb_audit_for_row(text, text, timestamptz, int, bigint) TO authenticated;

-- تحقق:
-- SELECT * FROM public.wb_audit_for_row('wb_items', '<id>', NULL, 5);
