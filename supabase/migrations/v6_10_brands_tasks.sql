-- ═══════════════════════════════════════════════════════════════
-- v6.10 · البراندات والمهام العارضة والالتقاط
-- يُشغَّل بعد v6_4_orbit_stages.sql. آمن للتكرار. إضافات فقط، لا حذف.
--
-- 1) wb_brands: البراند وسم عابر للسلسلة (مثل «بناء الأهلية»).
--    براند + جهة = مبادرة «البراند – الجهة» (التحويل يتم في التطبيق).
-- 2) wb_items.brand_id / entity_id: البراند الذي يحمله العنصر، والجهة المطبَّق لها.
-- 3) wb_tasks: المهام العارضة، شخصية لكل مستخدم، مربوطة بأي مستوى:
--    cmo · council · portfolio · concept · item · brand
-- 4) wb_capture_tokens: مفاتيح شخصية لاختصار سيري (تُخزَّن مجزّأة SHA-256 فقط).
-- ═══════════════════════════════════════════════════════════════

-- ─── 1) البراندات ───
CREATE TABLE IF NOT EXISTS public.wb_brands (
  id          text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  description text,
  color       text,
  sort_order  int  NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.wb_brands ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_brands_read ON public.wb_brands;
CREATE POLICY wb_brands_read ON public.wb_brands FOR SELECT TO authenticated
  USING ((select public.wb_can_read()));
DROP POLICY IF EXISTS wb_brands_write ON public.wb_brands;
CREATE POLICY wb_brands_write ON public.wb_brands FOR ALL TO authenticated
  USING ((select public.wb_can_write())) WITH CHECK ((select public.wb_can_write()));
REVOKE ALL ON public.wb_brands FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_brands TO authenticated;

-- ─── 2) البراند والجهة على العناصر ───
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS brand_id  text
  REFERENCES public.wb_brands(id) ON DELETE SET NULL;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS entity_id text
  REFERENCES public.wb_entities(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_wb_items_brand  ON public.wb_items(brand_id);
CREATE INDEX IF NOT EXISTS idx_wb_items_entity ON public.wb_items(entity_id);
-- جهة واحدة لكل براند: لا مبادرتان لنفس البراند والجهة
CREATE UNIQUE INDEX IF NOT EXISTS uq_wb_items_brand_entity
  ON public.wb_items(brand_id, entity_id)
  WHERE brand_id IS NOT NULL AND entity_id IS NOT NULL AND is_active;

-- ─── 3) المهام العارضة ───
CREATE TABLE IF NOT EXISTS public.wb_tasks (
  id          text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  owner_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title       text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 300),
  link_level  text CHECK (link_level IN ('cmo','council','portfolio','concept','item','brand')),
  link_id     text,
  due_date    date,
  done        boolean NOT NULL DEFAULT false,
  done_at     timestamptz,
  confidence  text NOT NULL DEFAULT 'confirmed' CHECK (confidence IN ('confirmed','high','low')),
  alts        jsonb,                     -- [{level,id}] بدائل الربط عند الالتباس
  source      text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','siri','photo')),
  assignee    text,                      -- المسؤول كما ورد (من المحضر مثلاً)
  is_new      boolean NOT NULL DEFAULT true,   -- يظهر في موجز «منذ آخر زيارة»
  promoted    boolean NOT NULL DEFAULT false,  -- أُرسل للمخطِّط كطلب إضافة
  history     jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((link_level IS NULL) = (link_id IS NULL) OR link_level = 'cmo')
);
CREATE INDEX IF NOT EXISTS idx_wb_tasks_owner ON public.wb_tasks(owner_id, done, due_date);
CREATE INDEX IF NOT EXISTS idx_wb_tasks_link  ON public.wb_tasks(link_level, link_id);

ALTER TABLE public.wb_tasks ENABLE ROW LEVEL SECURITY;
-- المهام شخصية: كل مستخدم يرى ويعدّل مهامه فقط (بشرط صلاحية القراءة العامة)
DROP POLICY IF EXISTS wb_tasks_own ON public.wb_tasks;
CREATE POLICY wb_tasks_own ON public.wb_tasks FOR ALL TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.wb_can_read()))
  WITH CHECK (owner_id = (select auth.uid()) AND (select public.wb_can_read()));
REVOKE ALL ON public.wb_tasks FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_tasks TO authenticated;

CREATE OR REPLACE FUNCTION public.wb_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_wb_tasks_touch ON public.wb_tasks;
CREATE TRIGGER trg_wb_tasks_touch BEFORE UPDATE ON public.wb_tasks
  FOR EACH ROW EXECUTE FUNCTION public.wb_touch_updated_at();
DROP TRIGGER IF EXISTS trg_wb_brands_touch ON public.wb_brands;
CREATE TRIGGER trg_wb_brands_touch BEFORE UPDATE ON public.wb_brands
  FOR EACH ROW EXECUTE FUNCTION public.wb_touch_updated_at();

-- ─── 4) مفاتيح الالتقاط (سيري / الصورة) ───
CREATE TABLE IF NOT EXISTS public.wb_capture_tokens (
  token_hash   text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  user_id      uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  label        text NOT NULL DEFAULT 'سيري',
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
ALTER TABLE public.wb_capture_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_capture_tokens_own ON public.wb_capture_tokens;
CREATE POLICY wb_capture_tokens_own ON public.wb_capture_tokens FOR ALL TO authenticated
  USING (user_id = (select auth.uid()) AND (select public.wb_can_read()))
  WITH CHECK (user_id = (select auth.uid()) AND (select public.wb_can_read()));
REVOKE ALL ON public.wb_capture_tokens FROM anon;
GRANT SELECT, INSERT, DELETE ON public.wb_capture_tokens TO authenticated;

-- ─── التحديث الحي ───
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.wb_tasks;
EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.wb_brands;
EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
