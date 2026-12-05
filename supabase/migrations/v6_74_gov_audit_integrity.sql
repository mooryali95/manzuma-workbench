-- ═══════════════════════════════════════════════════════════════
-- v6_74_gov_audit_integrity.sql · سير الحوكمة: عارض السجل وسلامة سجل القرارات
--
--  1) فهارس لفلترة عارض «السجل» (#admin?tab=audit): الفعل والفاعل مع الوقت.
--  2) حارس: لا حذف مباشر لقرار من wb_decisions ولو بصلاحية الخدمة (REVOKE DELETE منذ v6_62
--     يحمي المستخدمين فقط). الحذف المتتالي من حذف العمل نهائياً (ON DELETE CASCADE) يبقى ممكناً
--     لأنه يجري داخل مشغّل القيد (pg_trigger_depth() > 0)، وأثره محفوظ في wb_audit.
--  3) حارس: صفوف wb_audit الخاصة بـ wb_decisions لا تُحذف أبداً (تكملة GW-09 في v6_73c).
--  4) wb_decisions_integrity(): فحص سلامة السجل للمالك (يطابق decisionsIntegrity في
--     js/governance-model.js): تصحيح يتيم، عابر للمبادرات، مزدوج، إبطال بلا سبب، قرار محذوف.
-- متكرر بأمان (idempotent). يُشغَّل بعد v6_56b و v6_62 و v6_73c.
-- التراجع: DROP TRIGGER wb_decisions_no_delete ON wb_decisions; DROP TRIGGER wb_audit_keep_decisions ON wb_audit;
--          DROP FUNCTION wb_decisions_integrity(); DROP FUNCTION wb_guard_decision_delete(); DROP FUNCTION wb_guard_audit_decisions();
-- ═══════════════════════════════════════════════════════════════

BEGIN;

CREATE INDEX IF NOT EXISTS wb_audit_action_at_idx ON public.wb_audit (action, at DESC);
CREATE INDEX IF NOT EXISTS wb_audit_actor_at_idx  ON public.wb_audit (actor, at DESC);

-- (2) لا حذف مباشر للقرارات
CREATE OR REPLACE FUNCTION public.wb_guard_decision_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'decisions are never deleted; void or supersede instead (id=%)', OLD.id
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.wb_guard_decision_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS wb_decisions_no_delete ON public.wb_decisions;
CREATE TRIGGER wb_decisions_no_delete BEFORE DELETE ON public.wb_decisions
  FOR EACH ROW EXECUTE FUNCTION public.wb_guard_decision_delete();

-- (3) أثر القرارات في السجل لا يُحذف
CREATE OR REPLACE FUNCTION public.wb_guard_audit_decisions()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.table_name = 'wb_decisions' THEN
    RAISE EXCEPTION 'audit trail of decisions is kept forever' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.wb_guard_audit_decisions() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS wb_audit_keep_decisions ON public.wb_audit;
CREATE TRIGGER wb_audit_keep_decisions BEFORE DELETE ON public.wb_audit
  FOR EACH ROW EXECUTE FUNCTION public.wb_guard_audit_decisions();

-- (4) فحص السلامة (للمالك)
CREATE OR REPLACE FUNCTION public.wb_decisions_integrity()
RETURNS TABLE (code text, decision_id text, detail text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF session_user NOT IN ('postgres', 'supabase_admin')
     AND coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role'
     AND public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only';
  END IF;
  RETURN QUERY
    SELECT 'missing_supersedes'::text, d.id, 'supersedes a missing decision'::text
      FROM wb_decisions d
     WHERE d.supersedes_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM wb_decisions p WHERE p.id = d.supersedes_id)
    UNION ALL
    SELECT 'cross_item', d.id, 'supersedes a decision of another item'
      FROM wb_decisions d JOIN wb_decisions p ON p.id = d.supersedes_id
     WHERE p.item_id IS DISTINCT FROM d.item_id
    UNION ALL
    SELECT 'double_superseded', d.supersedes_id, count(*)::text || ' live successors'
      FROM wb_decisions d
     WHERE d.supersedes_id IS NOT NULL AND d.voided_at IS NULL
     GROUP BY d.supersedes_id HAVING count(*) > 1
    UNION ALL
    SELECT 'void_no_reason', d.id, 'voided without reason'
      FROM wb_decisions d
     WHERE d.voided_at IS NOT NULL AND coalesce(btrim(d.void_reason), '') = ''
    UNION ALL
    SELECT 'purged', a.row_id, 'deleted at ' || a.at::text
      FROM wb_audit a
     WHERE a.table_name = 'wb_decisions' AND a.action = 'DELETE';
END $$;
REVOKE ALL ON FUNCTION public.wb_decisions_integrity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wb_decisions_integrity() TO authenticated, service_role;

COMMIT;
