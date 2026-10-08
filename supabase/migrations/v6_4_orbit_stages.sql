-- ═══════════════════════════════════════════════════════════════
-- v6.4 · محطات المدار قابلة للإدارة (تسمية، ترتيب، إضافة، حذف آمن)
-- يُشغَّل بعد v6_3_orbit.sql. آمن للتكرار.
-- المفتاح ثابت لا يتغيّر بعد الإنشاء (هو ما يُخزَّن على المبادرات)،
-- والاسم والترتيب يتغيّران بحرية. الحذف تعطيل مع نقل مبادراته لمحطة أخرى.
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.wb_orbit_stages (
  key        text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  label      text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 30),
  sort_order int  NOT NULL DEFAULT 0,
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.wb_orbit_stages (key, label, sort_order) VALUES
  ('define','تعريف',1), ('plan','تخطيط',2), ('execute','تنفيذ',3),
  ('review','مراجعة',4), ('deliver','تسليم',5)
ON CONFLICT (key) DO NOTHING;

-- القيد الثابت من v6.3 يُستبدل بالجدول (المحطات صارت بيانات لا شيفرة)
ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_orbit_stage_check;
ALTER TABLE public.wb_items DROP CONSTRAINT IF EXISTS wb_items_orbit_stage_fk;
ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_orbit_stage_fk
  FOREIGN KEY (orbit_stage) REFERENCES public.wb_orbit_stages(key) ON UPDATE CASCADE;

ALTER TABLE public.wb_orbit_stages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_orbit_stages_read ON public.wb_orbit_stages;
CREATE POLICY wb_orbit_stages_read ON public.wb_orbit_stages FOR SELECT TO authenticated
  USING ((select public.wb_can_read()));
REVOKE ALL ON public.wb_orbit_stages FROM anon;
GRANT SELECT ON public.wb_orbit_stages TO authenticated;

-- حفظ ذرّي للمحطات (للمالك فقط):
--   stages: [{key,label}] بالترتيب المطلوب (الجديدة بمفاتيح جديدة)
--   moves : {"مفتاح_محذوف": "مفتاح_بديل"} لنقل مبادرات المحطات المحذوفة
CREATE OR REPLACE FUNCTION public.wb_orbit_save_stages(stages jsonb, moves jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n int := jsonb_array_length(stages);
  r record;
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only';
  END IF;
  IF n < 3 OR n > 8 THEN
    RAISE EXCEPTION 'عدد المحطات يجب أن يكون بين 3 و 8';
  END IF;

  INSERT INTO wb_orbit_stages (key, label, sort_order, is_active, updated_at)
  SELECT s->>'key', btrim(s->>'label'), ord::int, true, now()
  FROM jsonb_array_elements(stages) WITH ORDINALITY AS t(s, ord)
  ON CONFLICT (key) DO UPDATE
    SET label = EXCLUDED.label, sort_order = EXCLUDED.sort_order, is_active = true, updated_at = now();

  -- المحطات غير الواردة: انقل مبادراتها ثم عطّلها
  FOR r IN SELECT key FROM wb_orbit_stages
           WHERE is_active AND key NOT IN (SELECT s->>'key' FROM jsonb_array_elements(stages) s)
  LOOP
    UPDATE wb_items SET orbit_stage = nullif(moves->>r.key, '')
    WHERE orbit_stage = r.key;
    UPDATE wb_orbit_stages SET is_active = false, updated_at = now() WHERE key = r.key;
  END LOOP;

  -- التدقيق يُسجَّل من الواجهة بعد نجاح الحفظ
END $$;

REVOKE ALL ON FUNCTION public.wb_orbit_save_stages(jsonb, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_orbit_save_stages(jsonb, jsonb) TO authenticated;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.wb_orbit_stages;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
