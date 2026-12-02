-- v6.65: ترتيب الأعضاء والكيانات داخل التشكيل («الإدارة» — المرحلة 3: المركز والترتيب)
-- قابل للتكرار (idempotent): كل خطوة محروسة بـ IF NOT EXISTS أو بشرط على البيانات.
-- لا تغيير في RLS: سياسات الكتابة (v6_18) والحصر بالنطاق (v6_2) تغطي UPDATE؛ الترتيب تحديث فقط (لا upsert).

-- 1) العمود على جدولي الربط
ALTER TABLE public.wb_formation_members  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE public.wb_formation_entities ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

-- حارس: العمود موجود أصلاً على جداول الهيكل، ويُضاف إن غاب في قاعدة قديمة
ALTER TABLE public.wb_formations ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE public.wb_councils   ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE public.wb_portfolios ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE public.wb_concepts   ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE public.wb_brands     ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

-- 2) مفتاح فريد مركّب على (formation_id، العضو) لإضافة العضو بـ upsert (المفتاح الأساسي يكفي إن كان على العمودين نفسيهما)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
    WHERE c.relname = 'wb_formation_members' AND c.relnamespace = 'public'::regnamespace
      AND (i.indisprimary OR i.indisunique) AND i.indnatts = 2
      AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text COLLATE "C") FROM pg_attribute a
           WHERE a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)) = ARRAY['formation_id', 'individual_id']
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS wb_fm_pair_uidx ON public.wb_formation_members(formation_id, individual_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
    WHERE c.relname = 'wb_formation_entities' AND c.relnamespace = 'public'::regnamespace
      AND (i.indisprimary OR i.indisunique) AND i.indnatts = 2
      AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text COLLATE "C") FROM pg_attribute a
           WHERE a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)) = ARRAY['entity_id', 'formation_id']
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS wb_fe_pair_uidx ON public.wb_formation_entities(formation_id, entity_id);
  END IF;
END $$;

-- 3) تعبئة أولية بفجوات (10، 20، 30…) للمجموعات التي كل صفوفها 0 فقط
DO $$
DECLARE has_created boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'wb_formation_members' AND column_name = 'created_at') INTO has_created;
  IF has_created THEN
    UPDATE public.wb_formation_members t SET sort_order = s.rn * 10
    FROM (SELECT formation_id, individual_id,
                 row_number() OVER (PARTITION BY formation_id ORDER BY created_at NULLS LAST, individual_id) AS rn
          FROM public.wb_formation_members) s
    WHERE t.formation_id = s.formation_id AND t.individual_id = s.individual_id AND t.sort_order = 0
      AND NOT EXISTS (SELECT 1 FROM public.wb_formation_members x WHERE x.formation_id = t.formation_id AND x.sort_order <> 0);
  ELSE
    UPDATE public.wb_formation_members t SET sort_order = s.rn * 10
    FROM (SELECT formation_id, individual_id,
                 row_number() OVER (PARTITION BY formation_id ORDER BY individual_id) AS rn
          FROM public.wb_formation_members) s
    WHERE t.formation_id = s.formation_id AND t.individual_id = s.individual_id AND t.sort_order = 0
      AND NOT EXISTS (SELECT 1 FROM public.wb_formation_members x WHERE x.formation_id = t.formation_id AND x.sort_order <> 0);
  END IF;

  SELECT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'wb_formation_entities' AND column_name = 'created_at') INTO has_created;
  IF has_created THEN
    UPDATE public.wb_formation_entities t SET sort_order = s.rn * 10
    FROM (SELECT formation_id, entity_id,
                 row_number() OVER (PARTITION BY formation_id ORDER BY created_at NULLS LAST, entity_id) AS rn
          FROM public.wb_formation_entities) s
    WHERE t.formation_id = s.formation_id AND t.entity_id = s.entity_id AND t.sort_order = 0
      AND NOT EXISTS (SELECT 1 FROM public.wb_formation_entities x WHERE x.formation_id = t.formation_id AND x.sort_order <> 0);
  ELSE
    UPDATE public.wb_formation_entities t SET sort_order = s.rn * 10
    FROM (SELECT formation_id, entity_id,
                 row_number() OVER (PARTITION BY formation_id ORDER BY entity_id) AS rn
          FROM public.wb_formation_entities) s
    WHERE t.formation_id = s.formation_id AND t.entity_id = s.entity_id AND t.sort_order = 0
      AND NOT EXISTS (SELECT 1 FROM public.wb_formation_entities x WHERE x.formation_id = t.formation_id AND x.sort_order <> 0);
  END IF;
END $$;

-- 4) فهارس القراءة المرتّبة
CREATE INDEX IF NOT EXISTS wb_fm_order_idx ON public.wb_formation_members(formation_id, sort_order);
CREATE INDEX IF NOT EXISTS wb_fe_order_idx ON public.wb_formation_entities(formation_id, sort_order);
