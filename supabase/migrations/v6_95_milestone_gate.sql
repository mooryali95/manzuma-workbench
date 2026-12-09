-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية»
-- ═══════════════════════════════════════════════════════════════
-- v6_95 — S6 (E5): المعالم كبوابات
--  wb_snap_on_phase_gate يفرّق المعلم (is_milestone) عن المرحلة:
--    • المعلم: لقطة «بوابة معلم: <الاسم>» ومرجعها event='milestone_gate' مع التاريخ المخطط (planned)
--      والفعلي (actual = يوم الرياض عند الاكتمال، وإلا null).
--    • المرحلة: كما في v6_89 «بوابة مرحلة: <الاسم> (من ← إلى)» event='phase_gate'.
--  ويتضمن إصلاح v6_92 (الاسم من name_ar لا name)، فيكفي تطبيق v6_95 وحده ولو لم يُطبَّق v6_92.
--  مرآته المحلية: gateSnapName/gateSnapRef في js/gates-model.js.
--  لا تغيير في الجداول ولا في الصلاحيات؛ المشغّل نفسه (AFTER UPDATE OF status) باقٍ كما هو.
-- التراجع: أعد تشغيل نص الدالة في v6_92_fix_phase_gate.sql.
-- ═══════════════════════════════════════════════════════════════
BEGIN;

CREATE OR REPLACE FUNCTION public.wb_snap_on_phase_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text := left(coalesce(NEW.name_ar, ''), 80);
  v_planned date := coalesce(NEW.end_date, NEW.start_date);
BEGIN
  IF coalesce(NEW.is_milestone, false) THEN
    PERFORM public.wb_snap_enqueue('project', NEW.item_id::text, 'event',
      'بوابة معلم: ' || v_name,
      jsonb_build_object('event', 'milestone_gate', 'phase_id', NEW.id::text, 'from', OLD.status, 'to', NEW.status,
        'planned', v_planned,
        'actual', CASE WHEN NEW.status = 'completed' THEN (now() AT TIME ZONE 'Asia/Riyadh')::date END));
  ELSE
    PERFORM public.wb_snap_enqueue('project', NEW.item_id::text, 'event',
      'بوابة مرحلة: ' || v_name || ' (' || coalesce(OLD.status, '—') || ' ← ' || coalesce(NEW.status, '—') || ')',
      jsonb_build_object('event', 'phase_gate', 'phase_id', NEW.id::text, 'from', OLD.status, 'to', NEW.status));
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_on_phase_gate() FROM public, anon, authenticated;

COMMIT;
