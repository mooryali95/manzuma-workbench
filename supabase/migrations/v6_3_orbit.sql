-- ═══════════════════════════════════════════════════════════════
-- v6.3 · المدار (Orbit) — أصغر إضافة ممكنة
-- إضافة أعمدة فقط على wb_items و wb_councils. لا تعديل ولا حذف لأي عمود.
-- المسار = مجلس المبادرة (موجود). المخطِّط يبقى للقراءة فقط.
-- آمن للتكرار.
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS orbit_stage text
  CHECK (orbit_stage IS NULL OR orbit_stage IN ('define','plan','execute','review','deliver'));
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS orbit_stage_at timestamptz;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS orbit_decision text;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS orbit_decision_at timestamptz;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS orbit_importance smallint DEFAULT 2
  CHECK (orbit_importance BETWEEN 1 AND 3);

ALTER TABLE public.wb_councils ADD COLUMN IF NOT EXISTS wip_limit int DEFAULT 5
  CHECK (wip_limit > 0);

-- تواريخ التغيّر تُختم في القاعدة (مصدر واحد للحقيقة لا يعتمد على ساعة الجهاز)
CREATE OR REPLACE FUNCTION public.wb_orbit_stamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.orbit_stage IS NOT NULL THEN NEW.orbit_stage_at := coalesce(NEW.orbit_stage_at, now()); END IF;
    IF NEW.orbit_decision IS NOT NULL THEN NEW.orbit_decision_at := coalesce(NEW.orbit_decision_at, now()); END IF;
    RETURN NEW;
  END IF;
  IF NEW.orbit_stage IS DISTINCT FROM OLD.orbit_stage THEN
    NEW.orbit_stage_at := now();
  END IF;
  IF NEW.orbit_decision IS DISTINCT FROM OLD.orbit_decision THEN
    NEW.orbit_decision_at := CASE WHEN nullif(btrim(NEW.orbit_decision), '') IS NULL THEN NULL ELSE now() END;
    NEW.orbit_decision := nullif(btrim(NEW.orbit_decision), '');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_wb_orbit_stamp ON public.wb_items;
CREATE TRIGGER trg_wb_orbit_stamp BEFORE INSERT OR UPDATE ON public.wb_items
  FOR EACH ROW EXECUTE FUNCTION public.wb_orbit_stamp();
