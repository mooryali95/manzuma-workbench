-- v6.81: توافق حارس مدير المشروع (v6_78) مع ON DELETE SET NULL من v6_56
-- محو مفهوم صار UPDATE parent_id → NULL على أعماله؛ الحارس يسمح بذلك فقط حين يكون المفهوم القديم محذوفاً
-- ولا يتغير أي عمود آخر. بقية منطق v6_78 كما هو. آمن للتكرار (CREATE OR REPLACE).
-- طُبِّق في الإنتاج ضمن MANZUMA_drift_repair_v1.sql؛ هذا الملف يُبقي الريبو والتثبيت الجديد متطابقين.
-- المشكلة: بعد SET NULL يصير محو مفهوم = UPDATE parent_id → NULL على أعماله، فيطلق trg_wb_items_pm_guard
-- وفيه wb_council_can_write(wb_concept_council(NULL)) = false لغير المالك ⇒ «cannot move item…» ويُلغى المحو كله.
-- الإصلاح: استثناء ضيق — parent_id صار NULL، والمفهوم القديم لم يعد موجوداً (إجراء المفتاح يعمل بعد حذف الصف)،
-- ولم يتغير أي حقل آخر. بقية الحارس مطابق حرفياً لـ v6_78.
CREATE OR REPLACE FUNCTION public.wb_items_pm_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o jsonb := to_jsonb(OLD);
  n jsonb := to_jsonb(NEW);
  k text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;   -- خدمات الخادم
  -- إجراء ON DELETE SET NULL من محو المفهوم (v6_56): المفهوم زال، ولا تغيير غير parent_id
  IF NEW.parent_id IS NULL AND OLD.parent_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM wb_concepts WHERE id::text = OLD.parent_id::text)
     AND (o - 'parent_id' - 'updated_at') = (n - 'parent_id' - 'updated_at') THEN
    RETURN NEW;
  END IF;
  -- النقل إلى مجلس آخر يتطلب الكتابة في المجلس الهدف (لا يكفي أن يكون مدير العمل في المصدر)
  IF NEW.parent_id IS DISTINCT FROM OLD.parent_id
     AND NOT public.wb_council_can_write(public.wb_concept_council(NEW.parent_id::text)) THEN
    RAISE EXCEPTION 'cannot move item to a council you cannot write' USING ERRCODE = '42501';
  END IF;
  IF public.wb_council_can_write(public.wb_concept_council(OLD.parent_id::text)) THEN RETURN NEW; END IF;
  FOREACH k IN ARRAY ARRAY['parent_id','parent_item_id','entity_type','is_active','deleted_at','status',
                           'archived_at','portfolio_override_id','org_id','trash_batch'] LOOP
    IF (o -> k) IS DISTINCT FROM (n -> k) THEN
      RAISE EXCEPTION 'pm cannot change %', k USING ERRCODE = '42501';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_items_pm_guard() FROM public, anon;
