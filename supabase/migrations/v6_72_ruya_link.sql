-- ═══════════════════════════════════════════════════════════════
-- v6_72_ruya_link.sql · المرحلة 2: الربط بـ«رؤية» (قراءة فقط، اتجاه واحد رؤية ← الحوكمة)
--
-- القاعدة: الحوكمة تملك هوية الكيانات والأعمال، و«رؤية» تملك الأرقام المالية فقط.
--  • wb_finance_links  ربط العمل بمشروع رؤية (اقتراح · مرتبط · بلا مالية). بلا مبالغ.
--  • wb_fin_snapshot   آخر لقطة أرقام لكل عمل مرتبط (تكتبها ruya-sync بمفتاح الخدمة وحدها).
--  • wb_fin_history    سجل اللقطات عند التغيّر فقط.
--  • wb_ruya_sync_log  سجل المزامنة (للمالك).
--  • wb_fin_parallel   تقرير الفروقات للتشغيل الموازي (المالك + «المالية»).
-- ربط الكيان بالشركة يعيد استعمال wb_orgs.ruya_company_id (v6.71) دون عمود جديد.
-- يُشغَّل بعد v6_70 و v6_71. متكرر بأمان (idempotent). السر والمؤقت في docs/RUYA_LINK_SETUP.md.
-- التراجع:
--   DROP VIEW IF EXISTS public.wb_fin_parallel;
--   DROP FUNCTION IF EXISTS public.wb_finance_link_set(text, uuid, text), public.wb_ruya_sync_secret();
--   DROP TABLE IF EXISTS public.wb_ruya_sync_log, public.wb_fin_history, public.wb_fin_snapshot, public.wb_finance_links;
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1) الجداول ───
CREATE TABLE IF NOT EXISTS public.wb_finance_links (
  item_id text PRIMARY KEY REFERENCES public.wb_items(id) ON DELETE CASCADE,
  ruya_project_id uuid UNIQUE,
  status text NOT NULL CHECK (status IN ('suggested','linked','no_finance')),
  score numeric(4,3),
  decided_by uuid, decided_at timestamptz, updated_at timestamptz DEFAULT now(),
  CHECK ((status = 'no_finance') = (ruya_project_id IS NULL)));

CREATE TABLE IF NOT EXISTS public.wb_fin_snapshot (
  item_id text PRIMARY KEY REFERENCES public.wb_items(id) ON DELETE CASCADE,
  ruya_project_id uuid NOT NULL,
  currency text NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  contract_value numeric(16,2), approved_change_orders numeric(16,2), effective_contract_value numeric(16,2),
  bac numeric(16,2), counted_expenses numeric(16,2), committed numeric(16,2),
  invoiced numeric(16,2), collected numeric(16,2), outstanding numeric(16,2),
  pv numeric(16,2), ev numeric(16,2), cpi numeric(14,4), eac numeric(16,2),
  data_quality_flags text[] NOT NULL DEFAULT '{}',
  computed_at timestamptz NOT NULL,
  as_of timestamptz NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS public.wb_fin_history (
  id bigserial PRIMARY KEY,
  item_id text REFERENCES public.wb_items(id) ON DELETE SET NULL,   /* السجل دليل تدقيق: يبقى بعد حذف العمل */
  ruya_project_id uuid,
  decided_by uuid, decided_at timestamptz,                           /* قرار الربط وقت اللقطة */
  as_of timestamptz NOT NULL,
  payload jsonb NOT NULL,
  UNIQUE (item_id, as_of));

CREATE TABLE IF NOT EXISTS public.wb_ruya_sync_log (
  id bigserial PRIMARY KEY, at timestamptz DEFAULT now(),
  mode text, ok boolean, error text, n_ok int, n_missing int,
  n_conflict int DEFAULT 0, n_unavailable int DEFAULT 0, n_err int DEFAULT 0);

-- تكرار آمن لقاعدة سبقت هذه الصيغة
ALTER TABLE public.wb_fin_snapshot ALTER COLUMN cpi TYPE numeric(14,4);
ALTER TABLE public.wb_fin_history ADD COLUMN IF NOT EXISTS ruya_project_id uuid;
ALTER TABLE public.wb_fin_history ADD COLUMN IF NOT EXISTS decided_by uuid;
ALTER TABLE public.wb_fin_history ADD COLUMN IF NOT EXISTS decided_at timestamptz;
ALTER TABLE public.wb_fin_history ALTER COLUMN item_id DROP NOT NULL;
ALTER TABLE public.wb_fin_history DROP CONSTRAINT IF EXISTS wb_fin_history_item_id_fkey;
ALTER TABLE public.wb_fin_history ADD CONSTRAINT wb_fin_history_item_id_fkey
  FOREIGN KEY (item_id) REFERENCES public.wb_items(id) ON DELETE SET NULL;
ALTER TABLE public.wb_ruya_sync_log ADD COLUMN IF NOT EXISTS n_conflict int DEFAULT 0;
ALTER TABLE public.wb_ruya_sync_log ADD COLUMN IF NOT EXISTS n_unavailable int DEFAULT 0;
ALTER TABLE public.wb_ruya_sync_log ADD COLUMN IF NOT EXISTS n_err int DEFAULT 0;

-- ─── 2) الصلاحيات: RLS على الكل، ولا شيء لـ anon ───
ALTER TABLE public.wb_finance_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_fin_snapshot  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_fin_history   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_ruya_sync_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_finance_links, public.wb_fin_snapshot, public.wb_fin_history, public.wb_ruya_sync_log FROM anon, public;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.wb_finance_links, public.wb_fin_snapshot, public.wb_fin_history, public.wb_ruya_sync_log FROM authenticated;
GRANT SELECT ON public.wb_finance_links, public.wb_fin_snapshot, public.wb_fin_history, public.wb_ruya_sync_log TO authenticated;

DROP POLICY IF EXISTS wb_finance_links_read ON public.wb_finance_links;
CREATE POLICY wb_finance_links_read ON public.wb_finance_links FOR SELECT TO authenticated
  USING (public.wb_can_see_council(public.wb_item_council(item_id)));
DROP POLICY IF EXISTS wb_fin_snapshot_read ON public.wb_fin_snapshot;
CREATE POLICY wb_fin_snapshot_read ON public.wb_fin_snapshot FOR SELECT TO authenticated
  USING (public.wb_has_finance() AND public.wb_can_see_council(public.wb_item_council(item_id)));
DROP POLICY IF EXISTS wb_fin_history_read ON public.wb_fin_history;
CREATE POLICY wb_fin_history_read ON public.wb_fin_history FOR SELECT TO authenticated
  USING (public.wb_has_finance() AND public.wb_can_see_council(public.wb_item_council(item_id)));
DROP POLICY IF EXISTS wb_ruya_sync_log_read ON public.wb_ruya_sync_log;
CREATE POLICY wb_ruya_sync_log_read ON public.wb_ruya_sync_log FOR SELECT TO authenticated
  USING (public.wb_is_admin());

-- ─── 3) قرار المالك: اعتماد · اختيار يدوي · بلا مالية · إلغاء (status = 'none' يحذف الصف) ───
CREATE OR REPLACE FUNCTION public.wb_finance_link_set(p_item_id text, p_ruya_project_id uuid, p_status text)
RETURNS public.wb_finance_links LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.wb_finance_links;
BEGIN
  IF NOT public.wb_is_admin() THEN RAISE EXCEPTION 'الربط بـ«رؤية» للمالك وحده' USING ERRCODE = '42501'; END IF;
  IF p_status = 'none' THEN
    DELETE FROM public.wb_finance_links WHERE item_id = p_item_id RETURNING * INTO r;
    DELETE FROM public.wb_fin_snapshot WHERE item_id = p_item_id;   /* لا أرقام من «رؤية» بعد فك الربط */
    RETURN r;
  END IF;
  IF p_status NOT IN ('linked','no_finance') THEN RAISE EXCEPTION 'حالة غير صالحة: %', p_status USING ERRCODE = '22023'; END IF;
  IF p_status = 'linked' AND p_ruya_project_id IS NULL THEN RAISE EXCEPTION 'اختر مشروعاً من رؤية' USING ERRCODE = '22023'; END IF;
  IF p_status = 'linked' AND EXISTS (SELECT 1 FROM public.wb_finance_links
       WHERE ruya_project_id = p_ruya_project_id AND item_id <> p_item_id AND status = 'linked') THEN
    RAISE EXCEPTION 'مشروع رؤية مربوط بعمل آخر' USING ERRCODE = '23505';
  END IF;
  /* اقتراح قديم لعمل آخر بالمشروع نفسه يُزال (قرار المالك يغلب الاقتراح) */
  IF p_status = 'linked' THEN
    DELETE FROM public.wb_finance_links WHERE ruya_project_id = p_ruya_project_id AND item_id <> p_item_id AND status = 'suggested';
  END IF;
  INSERT INTO public.wb_finance_links AS l (item_id, ruya_project_id, status, score, decided_by, decided_at, updated_at)
  VALUES (p_item_id, CASE WHEN p_status = 'linked' THEN p_ruya_project_id END, p_status, NULL, auth.uid(), now(), now())
  ON CONFLICT (item_id) DO UPDATE SET ruya_project_id = EXCLUDED.ruya_project_id, status = EXCLUDED.status,
    score = NULL, decided_by = EXCLUDED.decided_by, decided_at = EXCLUDED.decided_at, updated_at = now()
  RETURNING * INTO r;
  /* لقطة مشروع آخر لم تعد صالحة لهذا العمل */
  DELETE FROM public.wb_fin_snapshot WHERE item_id = p_item_id AND ruya_project_id IS DISTINCT FROM r.ruya_project_id;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.wb_finance_link_set(text, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_finance_link_set(text, uuid, text) TO authenticated;

-- ─── 4) سر المؤقت (نمط wb_planner_sync_secret؛ القيمة في Vault باسم ruya_sync_secret) ───
CREATE OR REPLACE FUNCTION public.wb_ruya_sync_secret()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'ruya_sync_secret';
$$;
REVOKE EXECUTE ON FUNCTION public.wb_ruya_sync_secret() FROM anon, authenticated, public;
GRANT EXECUTE ON FUNCTION public.wb_ruya_sync_secret() TO service_role;

-- ─── 5) التشغيل الموازي (أسبوعان): اليدوي مقابل رؤية — للمالك ومعه «المالية» ───
CREATE OR REPLACE VIEW public.wb_fin_parallel WITH (security_invoker = true) AS
  SELECT s.item_id, s.as_of,
         f.budget AS budget_manual, s.bac AS bac_ruya, s.bac - f.budget AS budget_diff,
         CASE WHEN f.budget > 0 THEN round((s.bac - f.budget) / f.budget * 100, 1) END AS budget_diff_pct,
         f.spent AS spent_manual, s.counted_expenses AS spent_ruya, s.counted_expenses - f.spent AS spent_diff,
         CASE WHEN f.spent > 0 THEN round((s.counted_expenses - f.spent) / f.spent * 100, 1) END AS spent_diff_pct
    FROM public.wb_fin_snapshot s
    LEFT JOIN public.wb_item_finance f ON f.item_id = s.item_id
   WHERE public.wb_is_admin() AND public.wb_has_finance();
REVOKE ALL ON public.wb_fin_parallel FROM anon, public;
GRANT SELECT ON public.wb_fin_parallel TO authenticated;

COMMIT;

-- فحص: صف واحد true
SELECT to_regclass('public.wb_finance_links') IS NOT NULL
   AND to_regclass('public.wb_fin_snapshot') IS NOT NULL
   AND to_regclass('public.wb_fin_history') IS NOT NULL
   AND to_regclass('public.wb_ruya_sync_log') IS NOT NULL
   AND to_regclass('public.wb_fin_parallel') IS NOT NULL
   AND to_regprocedure('public.wb_finance_link_set(text,uuid,text)') IS NOT NULL
   AND to_regprocedure('public.wb_ruya_sync_secret()') IS NOT NULL AS ruya_link_ok;
