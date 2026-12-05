-- v6.74 (SSOT · FIN-1 / SYNC-1 / RD-4): «رؤية» تملك المبالغ.
-- لبند مربوط (wb_finance_links.status = 'linked') تُرفض كتابة budget · spent · value_amount يدوياً
-- في wb_item_finance؛ الحقول النوعية (value_kind · value_level · kpi_*) تبقى للحوكمة.
-- البنود غير المربوطة تبقى يدوية حتى انتهاء التشغيل المتوازي (يُحذف المسار في ترحيل لاحق).
-- idempotent: CREATE OR REPLACE + DROP TRIGGER IF EXISTS.

CREATE OR REPLACE FUNCTION public.wb_item_finance_amount_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.wb_finance_links
                 WHERE item_id = NEW.item_id AND status = 'linked') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.budget IS NOT NULL OR NEW.spent IS NOT NULL OR NEW.value_amount IS NOT NULL THEN
      RAISE EXCEPTION 'البند مربوط بـ«رؤية»: المبالغ لا تُعدَّل يدوياً' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.budget IS DISTINCT FROM OLD.budget
     OR NEW.spent IS DISTINCT FROM OLD.spent
     OR NEW.value_amount IS DISTINCT FROM OLD.value_amount THEN
    RAISE EXCEPTION 'البند مربوط بـ«رؤية»: المبالغ لا تُعدَّل يدوياً' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_item_finance_amount_guard() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS wb_item_finance_amount_guard ON public.wb_item_finance;
CREATE TRIGGER wb_item_finance_amount_guard
  BEFORE INSERT OR UPDATE ON public.wb_item_finance
  FOR EACH ROW EXECUTE FUNCTION public.wb_item_finance_amount_guard();

-- FIN-5: نافذة المقارنة اليدوي/رؤية مؤقتة للتشغيل المتوازي — تُحذف بعد اعتماده.
DO $$ BEGIN
  IF to_regclass('public.wb_fin_parallel') IS NOT NULL THEN
    COMMENT ON VIEW public.wb_fin_parallel IS
      'مؤقت (SSOT): مقارنة التشغيل المتوازي فقط؛ ليس مصدراً للأرقام. يُحذف بترحيل لاحق بعد اعتماد التشغيل المتوازي.';
  END IF;
END $$;
