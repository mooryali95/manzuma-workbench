-- ═══════════════════════════════════════════════════════════════
-- v6_92 — S0: إصلاح مشغّل «بوابة المرحلة» (v6_89، م5)
--  wb_snap_on_phase_gate كان يقرأ NEW.name، وwb_project_phases لا يملك إلا name_ar،
--  فيفشل كل تحديث لحالة مرحلة يدوية (column "name" does not exist) ولا تُلتقط لقطة البوابة.
--  الإصلاح: name_ar. لا تغيير على المشغّل نفسه ولا على الطابور.
-- التراجع: لا يُستعاد السلوك المعطوب؛ لإيقاف لقطة البوابة:
--   DROP TRIGGER IF EXISTS wb_snap_on_phase_gate ON public.wb_project_phases;
-- ═══════════════════════════════════════════════════════════════
BEGIN;

CREATE OR REPLACE FUNCTION public.wb_snap_on_phase_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.wb_snap_enqueue('project', NEW.item_id::text, 'event',
    'بوابة مرحلة: ' || left(coalesce(NEW.name_ar, ''), 80) || ' (' || coalesce(OLD.status, '—') || ' ← ' || coalesce(NEW.status, '—') || ')',
    jsonb_build_object('event', 'phase_gate', 'phase_id', NEW.id::text, 'from', OLD.status, 'to', NEW.status));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_snap_on_phase_gate() FROM public, anon, authenticated;

COMMIT;
