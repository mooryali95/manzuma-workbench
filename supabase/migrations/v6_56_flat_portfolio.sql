-- ═══════════════════════════════════════════════════════════════
-- v6.56 «التسطيح»: المحفظة تحمل المبادرات والمشاريع مباشرة.
--   المفهوم يصير وسم «الخط»، والمنتج يصير وسم «البراند». لا يُحذف شيء: الواجهة تُخفي فقط.
--
-- ⚠ قبل التشغيل: نفّذ خطوات docs/BACKUP_BEFORE_FLATTEN.md (نسخة احتياطية كاملة).
--
-- الترحيل متكرر بأمان (idempotent) ولا يحذف بيانات ولا يُسقط جداول:
--   (أ) مفاتيح wb_items.parent_id و wb_formations.concept_id تصير ON DELETE SET NULL
--       (حذف مفهوم لم يعد يحذف ما تحته).
--   (ب) wb_concepts.is_default_line: «الخط الافتراضي» المخفي لكل محفظة (اسمه «عام»)،
--       يُنشئه التطبيق عند إضافة عمل بلا خط، فتبقى الصلاحيات (RLS) تمر بالمفهوم.
--   (ج) لا تعبئة لـ portfolio_override_id: تبقى null للسجلات القائمة كي لا يتغير السلوك والمفتاح مطفأ
--       (نقل مفهوم ينقل ما تحته). المحفظة الفعلية في التسطيح = التجاوز ?? محفظة المفهوم.
--   (د) أبناء المنتج يرثون brand_id حيث غاب.
--   (هـ) wb_settings.flat_portfolio = false افتراضياً؛ يفعّله المالك من التطبيق (store.setFlat).
-- ═══════════════════════════════════════════════════════════════

-- v6.56: شرط مسبق: wb_settings وسياساتها من v6_48_trash.sql (لا يُنشأ هنا جدول بلا سياسات)
DO $$
BEGIN
  IF to_regclass('public.wb_settings') IS NULL THEN
    RAISE EXCEPTION 'طبّق v6_48_trash.sql أولاً (جدول wb_settings غير موجود) / Apply v6_48_trash.sql first: table public.wb_settings is missing';
  END IF;
END $$;

-- (أ) المفاتيح الأجنبية: يُبحث عن القيد بالعمود لا بالاسم
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT con.conname, rel.relname AS tbl, att.attname AS col, frel.relname AS ftbl
    FROM pg_constraint con
    JOIN pg_class rel  ON rel.oid = con.conrelid
    JOIN pg_namespace ns ON ns.oid = rel.relnamespace AND ns.nspname = 'public'
    JOIN pg_class frel ON frel.oid = con.confrelid
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
    WHERE con.contype = 'f' AND array_length(con.conkey, 1) = 1
      AND ((rel.relname = 'wb_items' AND att.attname = 'parent_id')
        OR (rel.relname = 'wb_formations' AND att.attname = 'concept_id'))
      AND con.confdeltype <> 'n'   -- ليس SET NULL بعد
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', r.tbl, r.conname);
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.%I(id) ON DELETE SET NULL',
                   r.tbl, r.conname, r.col, r.ftbl);
  END LOOP;
END $$;

-- (ب) الخط الافتراضي
ALTER TABLE public.wb_concepts ADD COLUMN IF NOT EXISTS is_default_line boolean NOT NULL DEFAULT false;
-- v6.56: خط افتراضي واحد لكل محفظة (فهرس فريد؛ التطبيق يعيد القراءة عند تعارض الإنشاء)
-- إن وُجد أكثر من خط افتراضي لمحفظة يفشل الإنشاء: أبقِ واحداً (is_default_line = false للبقية) ثم أعد التشغيل
CREATE UNIQUE INDEX IF NOT EXISTS uq_wb_concepts_default_line ON public.wb_concepts(portfolio_id) WHERE is_default_line;

-- (ج) أُزيلت التعبئة عمداً (v6.56): لا تغيير على portfolio_override_id

-- (د) البراند الموروث من المنتج الأب
UPDATE public.wb_items i
   SET brand_id = p.brand_id
  FROM public.wb_items p
 WHERE i.parent_item_id = p.id
   AND p.entity_type = 'منتج'
   AND p.brand_id IS NOT NULL
   AND i.brand_id IS NULL;

-- (هـ) مفتاح التسطيح (جدول wb_settings وسياساته من v6_48_trash.sql؛ تُحقِّق منه أعلاه)
INSERT INTO public.wb_settings(key, value) VALUES ('flat_portfolio', 'false'::jsonb) ON CONFLICT (key) DO NOTHING;
