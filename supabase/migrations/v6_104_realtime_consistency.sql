-- v6_104: سدّ فجوات الاتساق (G).
-- 1) جداول v6_98..v6_103 في منشور التحديث الحي supabase_realtime (المقاعد، سجل الانتماء، المتطلبات وقوالبها،
--    رحلة البراند، الورش، روابط الأعمال)، فتتحدث الصفحات عند المستخدمين الآخرين بلا إعادة تحميل.
-- 2) شرط الإضافة/الحذف في wb_affiliation_log = شرط تحديث الفرد/الجهة نفسه (+ created_by = المستخدم)، فلا يُقبل
--    تغيير الانتماء ويُرفض سطر سجله (كان شرطه wb_can_write() العامة بينما تحديث wb_individuals بسياسته الخاصة).
--    يُنقل الشرط فقط إن كان تعبيراً من دوال بلا أعمدة (قابلاً للنقل)؛ وإلا يبقى كما هو مع NOTICE.
--    المالك (wb_current_role() = 'owner') مسموح دائماً وبلا شرط created_by: استعادة النسخة الاحتياطية تُدرج أسطر
--    السجل بمنشئيها الأصليين (insert … on conflict do nothing).
-- لا بيانات تتغير: الانتماء الفارغ يبقى NULL ويظهر في الواجهة «غير محدد».
-- متكرر بأمان. يُشغَّل مرة في محرر SQL للمنظومة.
BEGIN;

DO $$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE 'v6_104: لا منشور supabase_realtime؛ تخطّي التحديث الحي';
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['wb_workshops', 'wb_item_links', 'wb_council_seats', 'wb_affiliation_log', 'wb_council_reqs',
                           'wb_req_templates', 'wb_brand_orgs', 'wb_brand_stages', 'wb_brand_relation_kinds'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  ind text; ent text; chk text;
  portable text := '(public\.)?(wb_[a-z0-9_]+|auth\.uid|auth\.role)\(\)|\mAS\s+[a-z_]+|\m(SELECT|AND|OR|NOT|true)\M|[()\s]';
BEGIN
  IF to_regclass('public.wb_affiliation_log') IS NULL THEN RETURN; END IF;
  -- شرط التحديث الفعلي: (السياسات المسموحة بـOR) AND (المقيِّدة بـAND)
  SELECT '(' || string_agg('(' || coalesce(with_check, qual) || ')', ' OR ') FILTER (WHERE permissive = 'PERMISSIVE') || ')'
         || coalesce(' AND ' || string_agg('(' || coalesce(with_check, qual) || ')', ' AND ') FILTER (WHERE permissive <> 'PERMISSIVE'), '')
    INTO ind FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'wb_individuals' AND cmd IN ('UPDATE', 'ALL')
     AND roles && ARRAY['authenticated', 'public']::name[] AND coalesce(with_check, qual) IS NOT NULL;
  SELECT '(' || string_agg('(' || coalesce(with_check, qual) || ')', ' OR ') FILTER (WHERE permissive = 'PERMISSIVE') || ')'
         || coalesce(' AND ' || string_agg('(' || coalesce(with_check, qual) || ')', ' AND ') FILTER (WHERE permissive <> 'PERMISSIVE'), '')
    INTO ent FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'wb_entities' AND cmd IN ('UPDATE', 'ALL')
     AND roles && ARRAY['authenticated', 'public']::name[] AND coalesce(with_check, qual) IS NOT NULL;
  IF ind IS NULL OR ent IS NULL OR regexp_replace(ind, portable, '', 'gi') <> '' OR regexp_replace(ent, portable, '', 'gi') <> '' THEN
    -- لا شرط قابل للنقل: يبقى شرط v6_101 (wb_can_write) ويُضاف المالك فقط
    RAISE NOTICE 'v6_104: شرط التحديث غير قابل للنقل (% | %)؛ wb_can_write() مع إعفاء المالك', ind, ent;
    ind := '(select public.wb_can_write())'; ent := ind;
  END IF;
  chk := format('coalesce((select public.wb_current_role()) = %L, false) OR created_by = (select auth.uid()) AND CASE subject_kind WHEN %L THEN coalesce(%s, false) ELSE coalesce(%s, false) END', 'owner', 'individual', ind, ent);
  DROP POLICY IF EXISTS wb_affiliation_log_ins ON public.wb_affiliation_log;
  DROP POLICY IF EXISTS wb_affiliation_log_del ON public.wb_affiliation_log;
  EXECUTE format('CREATE POLICY wb_affiliation_log_ins ON public.wb_affiliation_log FOR INSERT TO authenticated WITH CHECK (%s)', chk);
  EXECUTE format('CREATE POLICY wb_affiliation_log_del ON public.wb_affiliation_log FOR DELETE TO authenticated USING (%s)', chk);
END $$;

COMMIT;

-- تحقق للقراءة فقط (المتوقع: 9 جداول في المنشور، وسياستا الإضافة/الحذف تطابقان شرط تحديث الفرد):
-- SELECT (SELECT count(*) FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename IN ('wb_workshops','wb_item_links','wb_council_seats','wb_affiliation_log','wb_council_reqs','wb_req_templates','wb_brand_orgs','wb_brand_stages','wb_brand_relation_kinds')) AS rt_tables,
--        (SELECT with_check FROM pg_policies WHERE tablename = 'wb_affiliation_log' AND policyname = 'wb_affiliation_log_ins') AS log_ins,
--        (SELECT string_agg(coalesce(with_check, qual), ' | ') FROM pg_policies WHERE tablename = 'wb_individuals' AND cmd IN ('UPDATE','ALL')) AS ind_upd,
--        (SELECT count(*) FROM wb_individuals WHERE affiliation IS NULL) AS aff_unset;
