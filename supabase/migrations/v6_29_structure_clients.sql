-- ═══════════════════════════════════════════════════════════════
-- v6.29 · الهيكلة والعملاء
-- آمن للتكرار. أعمدة جديدة فقط، ولا حذف لأي بيانات.
--
-- العميل = «الجهة» الموجودة أصلاً (wb_entities عبر wb_items.entity_id)،
-- فلا قائمة ثانية تتكرر فيها الأسماء. يُضاف:
--   wb_items.client_status   محتمل (prospect) أو متعاقد (contracted)
--   wb_items.contracted_at / contracted_by   ختم تأكيد التعاقد
--   wb_entities.sector / contact   للقائمة
-- والقاعدة في القاعدة نفسها (لا في الواجهة وحدها):
--   محتمل ← مبادرة، متعاقد ← مشروع، والمتعاقد يلزمه عميل، والمنتج بلا عميل.
-- قيد «لكل مبادرة ومشروع منتج» يُفعَّل لاحقاً بعد تنظيف البيانات (آخر الملف).
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS client_status text;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS contracted_at timestamptz;
ALTER TABLE public.wb_items ADD COLUMN IF NOT EXISTS contracted_by text;
DO $$ BEGIN
  ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_client_status_kind
    CHECK (client_status IS NULL OR client_status IN ('prospect','contracted'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.wb_entities ADD COLUMN IF NOT EXISTS contact text;
DO $$ BEGIN
  ALTER TABLE public.wb_entities ADD CONSTRAINT wb_entities_contact_len
    CHECK (contact IS NULL OR length(contact) <= 200);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── تعبئة أولية: ما له جهة يأخذ حالة توافق نوعه الحالي ───
UPDATE public.wb_items SET client_status = 'contracted'
 WHERE client_status IS NULL AND entity_type = 'مشروع' AND entity_id IS NOT NULL;
UPDATE public.wb_items SET client_status = 'prospect'
 WHERE client_status IS NULL AND entity_type = 'مبادرة' AND entity_id IS NOT NULL;

-- ─── القاعدة: النوع يتبع حالة العميل، وختم التعاقد ───
CREATE OR REPLACE FUNCTION public.wb_items_client_rule()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.entity_type = 'منتج' THEN
    NEW.client_status := NULL;           -- المنتج لا يحمل عميلاً
    RETURN NEW;
  END IF;
  IF NEW.client_status = 'contracted' AND NEW.entity_id IS NULL THEN
    RAISE EXCEPTION 'المشروع يحتاج عميلاً متعاقداً: اختر الجهة أولاً';
  END IF;
  IF NEW.client_status = 'contracted' THEN NEW.entity_type := 'مشروع';
  ELSIF NEW.client_status = 'prospect' THEN NEW.entity_type := 'مبادرة';
  END IF;
  IF NEW.client_status = 'contracted'
     AND (TG_OP = 'INSERT' OR OLD.client_status IS DISTINCT FROM 'contracted') THEN
    NEW.contracted_at := now();
    NEW.contracted_by := coalesce((SELECT email FROM public.wb_user_roles WHERE user_id = auth.uid()), NEW.contracted_by);
  ELSIF NEW.client_status IS DISTINCT FROM 'contracted' THEN
    NEW.contracted_at := NULL; NEW.contracted_by := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_wb_items_client_rule ON public.wb_items;
CREATE TRIGGER trg_wb_items_client_rule BEFORE INSERT OR UPDATE OF client_status, entity_id, entity_type
  ON public.wb_items FOR EACH ROW EXECUTE FUNCTION public.wb_items_client_rule();
REVOKE EXECUTE ON FUNCTION public.wb_items_client_rule() FROM anon, authenticated, public;

CREATE INDEX IF NOT EXISTS idx_wb_items_parent_item ON public.wb_items(parent_item_id);

-- ═══════════════════════════════════════════════════════════════
-- المرحلة الثانية (لا تشغّلها الآن): بعد أن يصبح تقرير «ضبط الهيكلة»
-- في التطبيق فارغاً، شغّل هذا وحده لفرض المنتج على كل مبادرة ومشروع:
--
-- ALTER TABLE public.wb_items ADD CONSTRAINT wb_items_work_needs_product
--   CHECK (entity_type = 'منتج' OR parent_item_id IS NOT NULL) NOT VALID;
-- ALTER TABLE public.wb_items VALIDATE CONSTRAINT wb_items_work_needs_product;
-- ═══════════════════════════════════════════════════════════════
