-- ═══════════════════════════════════════════════════════════════
-- v6.1 · المجالس التنفيذية المتعددة
-- كل مجلس عالم مستقل: محافظه ومفاهيمه (ومن خلالها العناصر والمراحل
-- والتشكيلات). الأفراد والكيانات مشتركون بين المجالس.
-- آمن للتكرار. البيانات الحالية تُنسب تلقائياً لمجلس منظومة.
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.wb_councils (
  id             text PRIMARY KEY,
  name_ar        text NOT NULL,
  description_ar text,
  icon           text DEFAULT '🏛',
  color          text DEFAULT '#8B6914',
  sort_order     int  DEFAULT 0,
  is_active      boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.wb_councils (id, name_ar, icon, color, sort_order)
VALUES ('council_manzuma', 'المجلس التنفيذي لمنظومة', '🏛', '#8B6914', 1)
ON CONFLICT (id) DO NOTHING;

-- ربط الجذور بالمجلس (العناصر والمراحل والتشكيلات ترث عبر المفهوم)
ALTER TABLE public.wb_portfolios ADD COLUMN IF NOT EXISTS council_id text
  NOT NULL DEFAULT 'council_manzuma' REFERENCES public.wb_councils(id) ON DELETE RESTRICT;
ALTER TABLE public.wb_concepts ADD COLUMN IF NOT EXISTS council_id text
  NOT NULL DEFAULT 'council_manzuma' REFERENCES public.wb_councils(id) ON DELETE RESTRICT;
ALTER TABLE public.wb_formations ADD COLUMN IF NOT EXISTS council_id text
  NOT NULL DEFAULT 'council_manzuma' REFERENCES public.wb_councils(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_wb_portfolios_council ON public.wb_portfolios(council_id);
CREATE INDEX IF NOT EXISTS idx_wb_concepts_council   ON public.wb_concepts(council_id);
CREATE INDEX IF NOT EXISTS idx_wb_formations_council ON public.wb_formations(council_id);

-- RLS: نفس نموذج الأدوار القائم (v4.4)
ALTER TABLE public.wb_councils ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_councils_read  ON public.wb_councils;
DROP POLICY IF EXISTS wb_councils_write ON public.wb_councils;
CREATE POLICY wb_councils_read  ON public.wb_councils FOR SELECT TO authenticated
  USING ((select public.wb_can_read()));
CREATE POLICY wb_councils_write ON public.wb_councils FOR ALL TO authenticated
  USING ((select public.wb_can_write())) WITH CHECK ((select public.wb_can_write()));
REVOKE ALL ON public.wb_councils FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_councils TO authenticated;

-- المزامنة الحية
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.wb_councils;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
