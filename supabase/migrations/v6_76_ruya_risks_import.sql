-- ═══════════════════════════════════════════════════════════════
-- v6_76_ruya_risks_import.sql · استيراد مخاطر «رؤية» (RD-1) وشاشة قرار أوامر التغيير (RD-2)
--
-- 1) wb_risks: source ('gov' | 'ruya') و ruya_risk_id (فريد؛ NULL متعدد مسموح فيعمل كفهرس جزئي
--    ويصلح هدفاً لـ ON CONFLICT في PostgREST) و imported_at.
--    ruya-sync يقرأ op "risks" (ext_linked_risks في «رؤية») ويُدرج الجديد فقط (ON CONFLICT DO NOTHING):
--    بعد الاستيراد تملك الحوكمة الخطر و«رؤية» تجمّده، فلا يُكتب فوق ما حرّرته الحوكمة أو حذفته.
--    حارس: المصدر ومعرّف «رؤية» لا يتغيّران بعد الإدراج.
-- 2) wb_ruya_change_orders: ذاكرة مؤقتة لأوامر تغيير المشاريع المربوطة (op "change_orders")؛
--    يكتبها ruya-sync وحده (مفتاح الخدمة)، ويقرؤها من يرى مجلس العمل. amount_impact محجوب بصلاحية الأعمدة
--    ولا يُقرأ إلا عبر wb_ruya_change_order_amounts() لمن يملك «المالية».
-- 3) wb_ruya_decision_push: يقرأ النتيجةَ من يرى القرار نفسه (لا المالك وحده) لتظهر في صفحة العمل.
-- 4) wb_gov_change_decisions_due: يستبعد النتائج النهائية (already_decided · item_mismatch · not_linked ·
--    bad_decision · not_found) فلا يُعاد إرسالها في كل دورة (ضجيج).
-- متكرر بأمان (idempotent). يُشغَّل بعد v6_70 وv6_72 وv6_75. لا يعدّل ترحيلاً سابقاً.
-- التراجع:
--   DROP FUNCTION IF EXISTS public.wb_ruya_change_order_amounts(text);
--   DROP TABLE IF EXISTS public.wb_ruya_change_orders;
--   DROP POLICY IF EXISTS wb_ruya_decision_push_read_council ON public.wb_ruya_decision_push;
--   DROP TRIGGER IF EXISTS wb_risks_source_freeze ON public.wb_risks;
--   DROP FUNCTION IF EXISTS public.wb_risks_source_freeze();
--   DROP TRIGGER IF EXISTS wb_risks_source_insert_guard ON public.wb_risks;
--   DROP FUNCTION IF EXISTS public.wb_risks_source_insert_guard();
--   ALTER TABLE public.wb_risks DROP COLUMN IF EXISTS imported_at, DROP COLUMN IF EXISTS ruya_risk_id, DROP COLUMN IF EXISTS source;
--   (والعرض: أعد تشغيل جزئه من v6_75)
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1) مصدر الخطر ───
ALTER TABLE public.wb_risks ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'gov';
ALTER TABLE public.wb_risks ADD COLUMN IF NOT EXISTS ruya_risk_id uuid;
ALTER TABLE public.wb_risks ADD COLUMN IF NOT EXISTS imported_at timestamptz;
DO $$ BEGIN
  ALTER TABLE public.wb_risks ADD CONSTRAINT wb_risks_source_chk CHECK (source IN ('gov', 'ruya'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.wb_risks ADD CONSTRAINT wb_risks_ruya_pair_chk
    CHECK ((source = 'ruya') = (ruya_risk_id IS NOT NULL));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.wb_risks ADD CONSTRAINT wb_risks_ruya_risk_id_key UNIQUE (ruya_risk_id);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.wb_risks_source_freeze()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.source       := OLD.source;
  NEW.ruya_risk_id := OLD.ruya_risk_id;
  NEW.imported_at  := OLD.imported_at;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wb_risks_source_freeze ON public.wb_risks;
CREATE TRIGGER wb_risks_source_freeze BEFORE UPDATE ON public.wb_risks
  FOR EACH ROW EXECUTE FUNCTION public.wb_risks_source_freeze();
REVOKE ALL ON FUNCTION public.wb_risks_source_freeze() FROM public, anon, authenticated;

-- لا يُنشئ صفاً «من رؤية» إلا المزامنة (service_role): يمنع حجز ruya_risk_id بصف مزيّف يعطّل الاستيراد.
CREATE OR REPLACE FUNCTION public.wb_risks_source_insert_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.source = 'ruya' AND current_user NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'wb_risks: source=ruya rows are created by ruya-sync only' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS wb_risks_source_insert_guard ON public.wb_risks;
CREATE TRIGGER wb_risks_source_insert_guard BEFORE INSERT ON public.wb_risks
  FOR EACH ROW EXECUTE FUNCTION public.wb_risks_source_insert_guard();
REVOKE ALL ON FUNCTION public.wb_risks_source_insert_guard() FROM public, anon, authenticated;
GRANT SELECT, INSERT ON public.wb_risks TO service_role;

-- ─── 2) أوامر التغيير من «رؤية» (ذاكرة مؤقتة) ───
CREATE TABLE IF NOT EXISTS public.wb_ruya_change_orders (
  id              uuid PRIMARY KEY,
  item_id         text NOT NULL REFERENCES public.wb_items(id) ON DELETE CASCADE,
  ruya_project_id uuid,
  description     text NOT NULL DEFAULT '',
  change_type     text,
  duration_impact integer,
  amount_impact   numeric,
  status          text,
  gov_decision_id text,
  created_at      timestamptz,
  as_of           timestamptz NOT NULL,
  synced_at       timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS wb_ruya_change_orders_item_idx ON public.wb_ruya_change_orders (item_id);
ALTER TABLE public.wb_ruya_change_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_ruya_change_orders FROM anon, public, authenticated;
-- المبلغ خارج القراءة المباشرة (صلاحية أعمدة)
GRANT SELECT (id, item_id, ruya_project_id, description, change_type, duration_impact, status,
              gov_decision_id, created_at, as_of, synced_at) ON public.wb_ruya_change_orders TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_ruya_change_orders TO service_role;
DROP POLICY IF EXISTS wb_ruya_change_orders_read ON public.wb_ruya_change_orders;
CREATE POLICY wb_ruya_change_orders_read ON public.wb_ruya_change_orders FOR SELECT TO authenticated
  USING (public.wb_can_read() AND public.wb_can_see_council(public.wb_item_council(item_id)));

CREATE OR REPLACE FUNCTION public.wb_ruya_change_order_amounts(p_item text DEFAULT NULL)
RETURNS TABLE (id uuid, amount_impact numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, c.amount_impact FROM wb_ruya_change_orders c
   WHERE public.wb_has_finance()
     AND public.wb_can_read() AND public.wb_can_see_council(public.wb_item_council(c.item_id))
     AND (p_item IS NULL OR c.item_id = p_item);
$$;
REVOKE ALL ON FUNCTION public.wb_ruya_change_order_amounts(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_ruya_change_order_amounts(text) TO authenticated;

-- ─── 3) نتيجة الإرسال لمن يرى القرار (سياسة wb_decisions تسري داخل EXISTS) ───
DROP POLICY IF EXISTS wb_ruya_decision_push_read_council ON public.wb_ruya_decision_push;
CREATE POLICY wb_ruya_decision_push_read_council ON public.wb_ruya_decision_push FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.wb_decisions d WHERE d.id = decision_id));

-- ─── 4) ما ينتظر الإرسال: بلا النتائج النهائية ───
CREATE OR REPLACE VIEW public.wb_gov_change_decisions_due WITH (security_invoker = true) AS
SELECT d.id AS gov_decision_id, d.item_id AS gov_item_id, d.ruya_change_order_id AS change_order_id,
       l.ruya_project_id, d.decided_at
  FROM public.wb_decisions d
  JOIN public.wb_finance_links l ON l.item_id = d.item_id AND l.status = 'linked'
 WHERE d.change_verdict = 'approved'
   AND d.ruya_change_order_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.wb_decisions s WHERE s.supersedes_id = d.id)
   AND NOT EXISTS (SELECT 1 FROM public.wb_ruya_decision_push p
                    WHERE p.decision_id = d.id
                      AND p.result IN ('recorded', 'unchanged',
                                       'already_decided', 'item_mismatch', 'not_linked', 'bad_decision', 'not_found'));
REVOKE ALL ON public.wb_gov_change_decisions_due FROM anon, public, authenticated;
GRANT SELECT ON public.wb_gov_change_decisions_due TO service_role;

COMMIT;
