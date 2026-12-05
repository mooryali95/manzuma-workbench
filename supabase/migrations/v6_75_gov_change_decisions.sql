-- ═══════════════════════════════════════════════════════════════
-- v6_75_gov_change_decisions.sql · الحوكمة كاتبة gov_decision_id لأوامر التغيير (RD-2، R6)
--
-- في «رؤية» (ترحيل 20261205110000) لا يُعتمد أمر تغيير على مشروع مربوط إلا إن حمل
-- change_orders.gov_decision_id، ولا يكتبه إلا finance-feed (op "record_decision") بطلب موقَّع من الحوكمة.
-- هذا الترحيل يوفّر طرف الحوكمة:
--  • wb_decisions.ruya_change_order_id + change_verdict: قرار المجلس على أمر تغيير محدد في «رؤية».
--    يُجمَّدان بعد الإدراج (التصحيح قرار جديد بـ supersedes_id كما في v6_62).
--  • wb_record_change_decision(): تسجيل القرار ذرّياً لعمل مربوط فقط (SECURITY INVOKER: سياسات المجلس تسري).
--  • wb_ruya_decision_push: نتيجة الإرسال لكل قرار؛ يكتبها ruya-sync وحده (مفتاح الخدمة).
--  • wb_gov_change_decisions_due: القرارات المعتمدة غير المُبطَلة لعمل مربوط ولم تُسجَّل بعد في «رؤية».
-- المسار الوحيد للكتابة (R6): wb_finance_links (الربط) ← هذا العرض ← ruya-sync ← finance-feed record_decision.
-- قرار الرفض لا يُرسَل: تسجيل معرّفه في «رؤية» يفتح الاعتماد.
-- العقد v1 لا يتغيّر: record_decision عملية إضافية بالتوقيع نفسه؛ قاعدة لم يُطبَّق عليها هذا الترحيل
-- تُتجاوز فيها الخطوة بلا خطأ (ruya-sync يتحقق من وجود العرض).
-- متكرر بأمان (idempotent). يُشغَّل بعد v6_62 وv6_72 وv6_73.
-- التراجع:
--   DROP VIEW IF EXISTS public.wb_gov_change_decisions_due;
--   DROP FUNCTION IF EXISTS public.wb_record_change_decision(text, uuid, text, text, text);
--   DROP TRIGGER IF EXISTS trg_wb_decisions_change_freeze ON public.wb_decisions;
--   DROP FUNCTION IF EXISTS public.wb_decisions_change_freeze();
--   DROP TABLE IF EXISTS public.wb_ruya_decision_push;
--   ALTER TABLE public.wb_decisions DROP COLUMN IF EXISTS change_verdict, DROP COLUMN IF EXISTS ruya_change_order_id;
-- ═══════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.wb_decisions ADD COLUMN IF NOT EXISTS ruya_change_order_id uuid;
ALTER TABLE public.wb_decisions ADD COLUMN IF NOT EXISTS change_verdict text;
DO $$ BEGIN
  ALTER TABLE public.wb_decisions ADD CONSTRAINT wb_decisions_change_verdict_chk
    CHECK (change_verdict IS NULL OR change_verdict IN ('approved', 'rejected'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.wb_decisions ADD CONSTRAINT wb_decisions_change_pair_chk
    CHECK ((ruya_change_order_id IS NULL) = (change_verdict IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_wb_decisions_change_order
  ON public.wb_decisions(ruya_change_order_id) WHERE ruya_change_order_id IS NOT NULL;

-- ─── التجميد: أمر التغيير والحكم لا يتغيّران بعد الإدراج ───
CREATE OR REPLACE FUNCTION public.wb_decisions_change_freeze()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.ruya_change_order_id := OLD.ruya_change_order_id;
  NEW.change_verdict       := OLD.change_verdict;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_wb_decisions_change_freeze ON public.wb_decisions;
CREATE TRIGGER trg_wb_decisions_change_freeze BEFORE UPDATE ON public.wb_decisions
  FOR EACH ROW EXECUTE FUNCTION public.wb_decisions_change_freeze();

-- ─── نتيجة الإرسال إلى «رؤية» (كاتب واحد: ruya-sync) ───
CREATE TABLE IF NOT EXISTS public.wb_ruya_decision_push (
  decision_id     text PRIMARY KEY REFERENCES public.wb_decisions(id) ON DELETE CASCADE,
  change_order_id uuid NOT NULL,
  result          text NOT NULL CHECK (length(result) BETWEEN 1 AND 40),
  pushed_at       timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.wb_ruya_decision_push ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_ruya_decision_push FROM anon, public, authenticated;
DROP POLICY IF EXISTS wb_ruya_decision_push_read ON public.wb_ruya_decision_push;
CREATE POLICY wb_ruya_decision_push_read ON public.wb_ruya_decision_push FOR SELECT TO authenticated
  USING (public.wb_is_admin());
GRANT SELECT ON public.wb_ruya_decision_push TO authenticated;

-- ─── التسجيل ذرّياً: لعمل مربوط فقط ───
CREATE OR REPLACE FUNCTION public.wb_record_change_decision(
  p_item text, p_change_order uuid, p_verdict text, p_outcome text, p_supersedes text DEFAULT NULL)
RETURNS public.wb_decisions LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  row wb_decisions;
BEGIN
  IF NOT public.wb_can_write() THEN
    RAISE EXCEPTION 'write access required' USING ERRCODE = '42501';
  END IF;
  IF p_verdict IS NULL OR p_verdict NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'verdict must be approved or rejected' USING ERRCODE = '22023';
  END IF;
  IF p_change_order IS NULL THEN
    RAISE EXCEPTION 'change order required' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM wb_finance_links WHERE item_id = p_item AND status = 'linked') THEN
    RAISE EXCEPTION 'item is not linked to Ruya' USING ERRCODE = '22023';
  END IF;
  IF p_supersedes IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM wb_decisions d WHERE d.id = p_supersedes AND d.item_id = p_item
          AND d.ruya_change_order_id = p_change_order) THEN
    RAISE EXCEPTION 'superseded decision must be on the same change order' USING ERRCODE = '22023';
  END IF;
  INSERT INTO wb_decisions (item_id, outcome, supersedes_id, ruya_change_order_id, change_verdict)
  VALUES (p_item, p_outcome, p_supersedes, p_change_order, p_verdict)
  RETURNING * INTO row;
  RETURN row;
END $$;
REVOKE ALL ON FUNCTION public.wb_record_change_decision(text, uuid, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_record_change_decision(text, uuid, text, text, text) TO authenticated;

-- ─── ما ينتظر الإرسال (يقرؤه ruya-sync بمفتاح الخدمة) ───
CREATE OR REPLACE VIEW public.wb_gov_change_decisions_due WITH (security_invoker = true) AS
SELECT d.id AS gov_decision_id, d.item_id AS gov_item_id, d.ruya_change_order_id AS change_order_id,
       l.ruya_project_id, d.decided_at
  FROM public.wb_decisions d
  JOIN public.wb_finance_links l ON l.item_id = d.item_id AND l.status = 'linked'
 WHERE d.change_verdict = 'approved'
   AND d.ruya_change_order_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.wb_decisions s WHERE s.supersedes_id = d.id)
   AND NOT EXISTS (SELECT 1 FROM public.wb_ruya_decision_push p
                    WHERE p.decision_id = d.id AND p.result IN ('recorded', 'unchanged'));
REVOKE ALL ON public.wb_gov_change_decisions_due FROM anon, public, authenticated;
GRANT SELECT ON public.wb_gov_change_decisions_due TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.wb_ruya_decision_push TO service_role;

COMMIT;
