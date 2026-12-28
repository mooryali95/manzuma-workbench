-- ═══════════════════════════════════════════════════════════════
-- v6.23 — فحص جاهزية الإطلاق (شامل لكل الترحيلات؛ وُسّع لـv6.70–v6.73 والجدولة والـvault)
-- لا يعرض قيمة أي سر: يفحص وجوده وطوله فقط.
-- قراءة فقط: لا يغيّر شيئاً. شغّله في Supabase SQL Editor.
-- كل سطر ✓ أو ✗ ومعه ما يلزم إن كان ✗.
-- القسم «أساس» ترحيلات قديمة طُبّقت من لوحة Supabase وليس لها ملف هنا؛
-- إن ظهر فيها ✗ فالخلل في قاعدة البيانات لا في ملف ناقص.
-- ترتيب التشغيل عند الحاجة: حسب رقم الإصدار من الأصغر إلى الأكبر.
-- ═══════════════════════════════════════════════════════════════
-- أدوات مساعدة مؤقتة (تُحذف تلقائياً بنهاية الجلسة)
CREATE OR REPLACE FUNCTION pg_temp.n(q text) RETURNS bigint LANGUAGE plpgsql AS
$$ DECLARE r bigint; BEGIN EXECUTE q INTO r; RETURN r; END $$;
CREATE OR REPLACE FUNCTION pg_temp.t(tbl text) RETURNS boolean LANGUAGE sql AS
$$ SELECT to_regclass('public.' || tbl) IS NOT NULL $$;
CREATE OR REPLACE FUNCTION pg_temp.c(tbl text, col text) RETURNS boolean LANGUAGE sql AS
$$ SELECT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema='public' AND table_name=tbl AND column_name=col) $$;
CREATE OR REPLACE FUNCTION pg_temp.f(fn text) RETURNS boolean LANGUAGE sql AS
$$ SELECT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace
                  WHERE s.nspname='public' AND p.proname=fn) $$;
CREATE OR REPLACE FUNCTION pg_temp.fsrc(fn text, needle text) RETURNS boolean LANGUAGE sql AS
$$ SELECT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace
                  WHERE s.nspname='public' AND p.proname=fn AND p.prosrc LIKE '%' || needle || '%') $$;
CREATE OR REPLACE FUNCTION pg_temp.tg(tbl text, trg text) RETURNS boolean LANGUAGE sql AS
$$ SELECT EXISTS (SELECT 1 FROM pg_trigger g JOIN pg_class r ON r.oid=g.tgrelid
                  JOIN pg_namespace s ON s.oid=r.relnamespace
                  WHERE s.nspname='public' AND r.relname=tbl AND g.tgname=trg AND NOT g.tgisinternal) $$;
CREATE OR REPLACE FUNCTION pg_temp.p(tbl text, pol text) RETURNS boolean LANGUAGE sql AS
$$ SELECT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=tbl AND policyname=pol) $$;
CREATE OR REPLACE FUNCTION pg_temp.k(tbl text, con text) RETURNS boolean LANGUAGE sql AS
$$ SELECT EXISTS (SELECT 1 FROM pg_constraint x JOIN pg_class r ON r.oid=x.conrelid
                  JOIN pg_namespace s ON s.oid=r.relnamespace
                  WHERE s.nspname='public' AND r.relname=tbl AND x.conname=con) $$;

WITH checks(ord, grp, item, ok, fix) AS (VALUES
  -- ─── أساس (v4 إلى v5.9، طُبّقت من لوحة Supabase) ───
  (1, 'أساس', 'جداول الورشة الأساسية',
      pg_temp.t('wb_portfolios') AND pg_temp.t('wb_concepts') AND pg_temp.t('wb_items')
      AND pg_temp.t('wb_formations') AND pg_temp.t('wb_formation_members') AND pg_temp.t('wb_formation_entities')
      AND pg_temp.t('wb_individuals') AND pg_temp.t('wb_entities') AND pg_temp.t('wb_project_phases')
      AND pg_temp.t('wb_audit_log') AND pg_temp.t('wb_baselines'),
      'قاعدة البيانات ليست قاعدة الورشة؛ راجع supabase/schema.sql'),
  (2, 'أساس', 'الأدوار والمستخدمون (v4.4 / v4.8)',
      pg_temp.t('wb_user_roles') AND pg_temp.c('wb_user_roles','allowed_views')
      AND pg_temp.f('wb_current_role') AND pg_temp.f('wb_list_users')
      AND pg_temp.f('wb_set_user_role') AND pg_temp.f('wb_set_user_views'),
      'ترحيلات v4.4/v4.8 ناقصة؛ راجع supabase/schema.sql'),
  (3, 'أساس', 'تبعية المراحل وتجاوز المحفظة (v4.3 / v4.5)',
      pg_temp.c('wb_project_phases','depends_on_phase_id') AND pg_temp.c('wb_items','portfolio_override_id'),
      'ترحيلات v4.3/v4.5 ناقصة'),
  (4, 'أساس', 'المقترحات (v5.6)',
      pg_temp.t('wb_proposals') AND pg_temp.f('wb_approve_proposal')
      AND pg_temp.f('wb_reject_proposal') AND pg_temp.f('wb_pending_count'),
      'ترحيل v5.6 ناقص'),
  (5, 'أساس', 'التقييمات (v5.8)',
      pg_temp.t('wb_assessments') AND pg_temp.f('wb_latest_assessments'),
      'شغّل migrations/v5_8_assessments.sql'),
  (6, 'أساس', 'عمود ربط الخطة على العناصر (v5.9)',
      pg_temp.c('wb_items','planner_project_id'),
      'ترحيل v5.9 ناقص: ALTER TABLE wb_items ADD COLUMN planner_project_id text'),

  -- ─── ملفات supabase/migrations ───
  (10, 'v6.1', 'جدول المجالس',
      pg_temp.t('wb_councils'),
      'شغّل migrations/v6_1_councils.sql'),
  (11, 'v6.1', 'عمود المجلس على المحافظ والمفاهيم والتشكيلات',
      pg_temp.c('wb_portfolios','council_id') AND pg_temp.c('wb_concepts','council_id')
      AND pg_temp.c('wb_formations','council_id'),
      'شغّل migrations/v6_1_councils.sql'),
  (12, 'v6.2', 'وصول المجالس ودوالّه',
      pg_temp.t('wb_council_access') AND pg_temp.f('wb_can_see_council') AND pg_temp.f('wb_set_user_councils'),
      'شغّل migrations/v6_2_council_access.sql'),
  (13, 'v6.2', 'حصر المجلس على الجداول الثمانية',
      pg_temp.p('wb_councils','wb_council_scope') AND pg_temp.p('wb_portfolios','wb_council_scope')
      AND pg_temp.p('wb_concepts','wb_council_scope') AND pg_temp.p('wb_formations','wb_council_scope')
      AND pg_temp.p('wb_items','wb_council_scope') AND pg_temp.p('wb_project_phases','wb_council_scope')
      AND pg_temp.p('wb_formation_members','wb_council_scope') AND pg_temp.p('wb_formation_entities','wb_council_scope'),
      'شغّل migrations/v6_2_council_access.sql'),
  (14, 'v6.3', 'أعمدة المدار وحد العمل الجاري',
      pg_temp.c('wb_items','orbit_stage') AND pg_temp.c('wb_items','orbit_stage_at')
      AND pg_temp.c('wb_items','orbit_decision') AND pg_temp.c('wb_items','orbit_decision_at')
      AND pg_temp.c('wb_items','orbit_importance') AND pg_temp.c('wb_councils','wip_limit'),
      'شغّل migrations/v6_3_orbit.sql'),
  (15, 'v6.3', 'ختم أوقات المدار تلقائياً',
      pg_temp.tg('wb_items','trg_wb_orbit_stamp'),
      'شغّل migrations/v6_3_orbit.sql'),
  (16, 'v6.4', 'محطات المدار القابلة للتعديل',
      pg_temp.t('wb_orbit_stages') AND pg_temp.f('wb_orbit_save_stages')
      AND pg_temp.k('wb_items','wb_items_orbit_stage_fk'),
      'شغّل migrations/v6_4_orbit_stages.sql'),
  (17, 'v6.7', 'سجل القرارات',
      pg_temp.t('wb_decisions') AND pg_temp.f('wb_record_decision')
      AND pg_temp.tg('wb_decisions','trg_wb_decisions_stamp') AND pg_temp.p('wb_decisions','wb_council_scope'),
      'شغّل migrations/v6_7_decisions.sql'),
  (18, 'v6.9', 'دالتا ClickUp تشترطان دوراً فعّالاً',
      pg_temp.fsrc('wb_list_clickup_entities','wb_current_role')
      AND pg_temp.fsrc('wb_clickup_list_stats','wb_current_role'),
      'شغّل migrations/v6_9_security.sql'),
  (19, 'v6.9', 'لا دالة wb_* بصلاحية المالك متاحة للزوار',
      NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace
                  WHERE s.nspname='public' AND p.proname LIKE 'wb\_%' AND p.prosecdef
                    AND has_function_privilege('anon', p.oid, 'EXECUTE')),
      'شغّل migrations/v6_30b_lock_functions.sql (وأعده بعد أي ترحيل يضيف دوال)'),
  (20, 'v6.10', 'العلامات والمهام ومفاتيح الالتقاط',
      pg_temp.t('wb_brands') AND pg_temp.t('wb_tasks') AND pg_temp.t('wb_capture_tokens'),
      'شغّل migrations/v6_10_brands_tasks.sql'),
  (21, 'v6.10', 'ربط العنصر بالعلامة والكيان',
      pg_temp.c('wb_items','brand_id') AND pg_temp.c('wb_items','entity_id')
      AND pg_temp.tg('wb_tasks','trg_wb_tasks_touch') AND pg_temp.tg('wb_brands','trg_wb_brands_touch'),
      'شغّل migrations/v6_10_brands_tasks.sql'),
  (22, 'v6.15ب', 'إغلاق الزوار عن جداول الورشة',
      NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace s ON s.oid=c.relnamespace
                  WHERE s.nspname='public' AND c.relkind='r' AND c.relname LIKE 'wb\_%'
                    AND has_table_privilege('anon', c.oid, 'SELECT')),
      'شغّل migrations/v6_9b_lock_anon.sql'),
  (23, 'v6.15ب', 'سجل النضج للمسجّلين فقط',
      CASE WHEN NOT pg_temp.t('maturity_history') THEN true
           ELSE NOT has_table_privilege('anon', 'public.maturity_history', 'SELECT')
                AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
                                AND tablename='maturity_history' AND 'public' = ANY(roles)) END,
      'شغّل migrations/v6_9b_lock_anon.sql'),
  (24, 'v6.18', 'الدور داخل كل مجلس',
      pg_temp.c('wb_council_access','role') AND pg_temp.f('wb_council_role')
      AND pg_temp.f('wb_set_user_council_roles'),
      'شغّل migrations/v6_18_permissions.sql'),
  (25, 'v6.18', 'حماية الكتابة حسب المجلس',
      pg_temp.f('wb_council_can_write') AND pg_temp.p('wb_items','wb_council_write_upd')
      AND pg_temp.p('wb_councils','wb_council_write_upd') AND pg_temp.p('wb_concepts','wb_council_write_ins'),
      'شغّل migrations/v6_18_permissions.sql'),
  (26, 'v6.18', 'حماية كتابة القرارات حسب المجلس',
      NOT pg_temp.t('wb_decisions') OR pg_temp.p('wb_decisions','wb_council_write_ins'),
      'أعد تشغيل migrations/v6_18_permissions.sql بعد v6_7'),
  (27, 'v6.18', 'الدعوات وتطبيقها عند التسجيل',
      pg_temp.t('wb_invites') AND pg_temp.f('wb_invite_save') AND pg_temp.f('wb_invite_revoke')
      AND pg_temp.tg('wb_user_roles','wb_apply_invite'),
      'شغّل migrations/v6_18_permissions.sql'),
  (28, 'v6.22', 'مسؤول المشروع في المدار',
      pg_temp.c('wb_items','orbit_owner') AND pg_temp.k('wb_items','wb_items_orbit_owner_len'),
      'شغّل migrations/v6_22_owners_priority.sql'),
  (29, 'v6.22', 'أولوية المهام وتكرارها',
      pg_temp.c('wb_tasks','priority') AND pg_temp.c('wb_tasks','recur')
      AND pg_temp.k('wb_tasks','wb_tasks_priority_range') AND pg_temp.k('wb_tasks','wb_tasks_recur_kind'),
      'شغّل migrations/v6_22_owners_priority.sql'),
  (30, 'v6.27', 'إعدادات الموجز بالبريد وسجله',
      pg_temp.t('wb_brief_settings') AND pg_temp.t('wb_brief_log'),
      'شغّل migrations/v6_27_brief_mailer.sql ثم v6_27b_brief_cron.sql'),
  (31, 'v6.28', 'مراقبة الأخطاء وملاحظات الأعضاء',
      pg_temp.t('wb_reports') AND pg_temp.f('wb_report') AND pg_temp.f('wb_reports_open_count'),
      'شغّل migrations/v6_28_reports.sql'),
  (32, 'v6.29', 'الهيكلة والعملاء (حالة العميل وقاعدة النوع)',
      pg_temp.c('wb_items','client_status') AND pg_temp.c('wb_items','contracted_at')
      AND pg_temp.c('wb_entities','contact') AND pg_temp.k('wb_items','wb_items_client_status_kind')
      AND pg_temp.f('wb_items_client_rule'),
      'شغّل migrations/v6_29_structure_clients.sql'),
  (33, 'v6.30', 'مزامنة المخطِّط (نسخة الخطط والمؤقت)',
      pg_temp.t('wb_plans') AND pg_temp.t('wb_plan_sync') AND pg_temp.f('wb_list_plans')
      AND pg_temp.f('wb_planner_sync_secret')
      AND to_regclass('cron.job') IS NOT NULL
      AND coalesce((xpath('/row/ok/text()', query_to_xml(
        'SELECT count(*) > 0 AS ok FROM cron.job WHERE jobname = ''wb-planner-sync''', false, true, '')))[1]::text = 'true', false),
      'انشر دالة planner-sync ثم شغّل migrations/v6_30_planner_sync.sql (docs/PLANNER_SYNC.md)'),
  (35, 'v6.31', 'خط الأساس وسجل الإنجاز اليومي',
      pg_temp.c('wb_plans','baseline') AND pg_temp.t('wb_plan_history') AND pg_temp.f('wb_plan_set_baseline'),
      'شغّل migrations/v6_31_plan_baseline.sql'),
  (34, 'v6.30', 'آخر مزامنة ناجحة خلال يوم',
      to_regclass('public.wb_plan_sync') IS NOT NULL
      AND coalesce((xpath('/row/ok/text()', query_to_xml(
        'SELECT coalesce(last_ok > now() - interval ''1 day'', false) AS ok FROM public.wb_plan_sync WHERE id = 1', false, true, '')))[1]::text = 'true', false),
      'افتح «⟳ حدّث الآن» في صفحة أي مشروع، أو راجع SELECT * FROM wb_plan_sync'),
  (36, 'v6.41', 'خطة مستقلة لكل براند، وأرشفة المفاهيم',
      pg_temp.c('wb_brands','planner_project_id') AND pg_temp.c('wb_concepts','archived_at'),
      'شغّل migrations/v6_41_brands_archive.sql'),
  (37, 'v6.48', 'المحذوفات: الاستعادة خلال 30 أو 90 يوماً',
      pg_temp.c('wb_portfolios','deleted_at') AND pg_temp.c('wb_items','deleted_batch') AND pg_temp.t('wb_settings') AND pg_temp.f('wb_purge_trash'),
      'شغّل migrations/v6_48_trash.sql'),

  (38, 'v6.70', 'المالية والمخاطر (صلاحية «المالية»)',
      pg_temp.t('wb_item_finance') AND pg_temp.t('wb_risks') AND pg_temp.f('wb_has_finance')
      AND pg_temp.f('wb_set_user_finance') AND pg_temp.p('wb_item_finance','wb_fin_sel'),
      'شغّل migrations/v6_70_finance_risk.sql'),
  (39, 'v6.71', 'الكيانات (wb_orgs) ووصولها وربطها بالمجالس والبراندات',
      pg_temp.t('wb_orgs') AND pg_temp.t('wb_org_access') AND pg_temp.t('wb_council_kinds') AND pg_temp.t('wb_portfolio_kinds')
      AND pg_temp.c('wb_orgs','ruya_company_id') AND pg_temp.c('wb_councils','org_id') AND pg_temp.c('wb_brands','org_id')
      AND pg_temp.f('wb_can_see_org') AND pg_temp.f('wb_council_org') AND pg_temp.p('wb_orgs','wb_orgs_sel'),
      'شغّل migrations/v6_71_orgs.sql (بعد v6_70)'),
  (50, 'v6.72', 'جداول الربط بـ«رؤية» وعرض التشغيل الموازي',
      pg_temp.t('wb_finance_links') AND pg_temp.t('wb_fin_snapshot') AND pg_temp.t('wb_fin_history')
      AND pg_temp.t('wb_ruya_sync_log') AND pg_temp.t('wb_fin_parallel')
      AND pg_temp.f('wb_finance_link_set') AND pg_temp.f('wb_ruya_sync_secret'),
      'شغّل migrations/v6_72_ruya_link.sql (بعد v6_70 وv6_71)'),
  (51, 'v6.72', 'أرقام «رؤية» لمن يملك «المالية» فقط (RLS)',
      pg_temp.p('wb_fin_snapshot','wb_fin_snapshot_read') AND pg_temp.p('wb_fin_history','wb_fin_history_read')
      AND pg_temp.p('wb_ruya_sync_log','wb_ruya_sync_log_read')
      AND coalesce((SELECT pg_get_expr(polqual, polrelid) LIKE '%wb_has_finance%' FROM pg_policy
                    WHERE polname = 'wb_fin_snapshot_read' AND polrelid = to_regclass('public.wb_fin_snapshot')), false)
      AND (to_regprocedure('public.wb_ruya_sync_secret()') IS NULL
           OR NOT has_function_privilege('authenticated', 'public.wb_ruya_sync_secret()', 'EXECUTE')),
      'أعد تشغيل migrations/v6_72_ruya_link.sql'),
  (52, 'رؤية', 'الإضافتان pg_cron وpg_net مفعّلتان',
      EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
      AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net'),
      'Database › Extensions: فعّل pg_cron وpg_net (docs/RUYA_LINK_SETUP.md §3)'),
  (53, 'رؤية', 'سر المؤقت ruya_sync_secret في الـvault (32 حرفاً على الأقل)',
      to_regclass('vault.decrypted_secrets') IS NOT NULL
      AND coalesce((xpath('/row/ok/text()', query_to_xml(
        'SELECT count(*) = 1 AND min(length(decrypted_secret)) >= 32 AS ok FROM vault.decrypted_secrets WHERE name = ''ruya_sync_secret''', false, true, '')))[1]::text = 'true', false),
      'SELECT vault.create_secret(<سر عشوائي>, ''ruya_sync_secret'') — القيمة لا تُكتب في المستودع (docs/RUYA_LINK_SETUP.md §2)'),
  (54, 'رؤية', 'جدولة wb-ruya-sync مفعّلة وتستدعي ruya-sync بسر الـvault',
      to_regclass('cron.job') IS NOT NULL
      AND coalesce((xpath('/row/ok/text()', query_to_xml(
        'SELECT count(*) = 1 AS ok FROM cron.job WHERE jobname = ''wb-ruya-sync'' AND active AND command LIKE ''%ruya-sync%'' AND command LIKE ''%wb_ruya_sync_secret%''', false, true, '')))[1]::text = 'true', false),
      'شغّل كتلة cron.schedule في docs/RUYA_LINK_SETUP.md §3'),
  (55, 'رؤية', 'آخر مزامنة ناجحة خلال ساعة',
      to_regclass('public.wb_ruya_sync_log') IS NOT NULL
      AND coalesce((xpath('/row/ok/text()', query_to_xml(
        'SELECT coalesce(max(at) > now() - interval ''1 hour'', false) AS ok FROM public.wb_ruya_sync_log WHERE ok', false, true, '')))[1]::text = 'true', false),
      'راجع «حال المزامنة» وSELECT * FROM wb_ruya_sync_log ORDER BY id DESC LIMIT 5 (سر RUYA_FEED_SECRET في المشروعين؟)'),

  -- ─── v6.73 (أسماء الملفات تُثبَّت عند الدمج) ───
  (56, 'v6.73', 'روابط «رؤية» لمن يملك «المالية» فقط، والحالة وحدها عبر wb_finance_link_status',
      coalesce((SELECT pg_get_expr(polqual, polrelid) LIKE '%wb_has_finance%' FROM pg_policy
                WHERE polname = 'wb_finance_links_read' AND polrelid = to_regclass('public.wb_finance_links')), false)
      AND CASE WHEN to_regprocedure('public.wb_finance_link_status()') IS NULL THEN false
               ELSE NOT has_function_privilege('anon', 'public.wb_finance_link_status()', 'EXECUTE') END,
      'شغّل migrations/v6_73b_finance_links_policy.sql (بعد v6_72)'),
  (57, 'v6.73', 'محفّز الحالة المرتبطة wb_fin_snapshot_linked، وسجل «رؤية» للمالك ومن يملك «المالية»',
      pg_temp.tg('wb_fin_snapshot','wb_fin_snapshot_linked')
      AND coalesce((SELECT pg_get_expr(polqual, polrelid) LIKE '%wb_is_admin%' FROM pg_policy
                    WHERE polname = 'wb_fin_history_read' AND polrelid = to_regclass('public.wb_fin_history')), false),
      'شغّل migrations/v6_73_ruya_live.sql (بعد v6_72)'),
  (58, 'v6.73', 'الفحص المسبق wb_ruya_preflight لمفتاح الخدمة وحده',
      CASE WHEN to_regprocedure('public.wb_ruya_preflight()') IS NULL THEN false
           ELSE has_function_privilege('service_role', 'public.wb_ruya_preflight()', 'EXECUTE')
                AND NOT has_function_privilege('anon', 'public.wb_ruya_preflight()', 'EXECUTE')
                AND NOT has_function_privilege('authenticated', 'public.wb_ruya_preflight()', 'EXECUTE') END,
      'شغّل migrations/v6_73_ruya_live.sql'),
  (59, 'v6.73', 'تقليم التدقيق wb_audit_prune يُبقي أثر القرارات',
      CASE WHEN to_regprocedure('public.wb_audit_prune(int)') IS NULL THEN false
           ELSE pg_temp.fsrc('wb_audit_prune', 'wb_decisions')
                AND NOT has_function_privilege('anon', 'public.wb_audit_prune(int)', 'EXECUTE') END,
      'شغّل migrations/v6_114_activity_log.sql (آخر تعريف له، بعد v6_73c)'),
  (60, 'v6.114', '«سجل المنصة»: wb_audit_fill_trg يكتب من وماذا وأين، والجدول لا يُقرأ مباشرة',
      pg_temp.tg('wb_audit','wb_audit_fill_trg')
      AND CASE WHEN pg_temp.t('wb_audit') THEN NOT has_table_privilege('authenticated', 'public.wb_audit', 'SELECT') ELSE false END,
      'شغّل migrations/v6_114_activity_log.sql ثم docs/sql/v6_114_verify.sql'),

  -- ─── إعدادات الإطلاق ───
  (40, 'إطلاق', 'RLS مفعّل على كل جداول الورشة',
      NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace s ON s.oid=c.relnamespace
                  WHERE s.nspname='public' AND c.relkind='r' AND c.relname LIKE 'wb\_%'
                    AND NOT c.relrowsecurity),
      'فعّل RLS على الجدول الناقص (Table Editor › RLS)'),
  (41, 'إطلاق', 'مالك واحد على الأقل',
      CASE WHEN NOT pg_temp.t('wb_user_roles') THEN false
           ELSE pg_temp.n('select count(*) from public.wb_user_roles where role = ''owner''') > 0 END,
      'ارفع حسابك إلى owner في wb_user_roles'),
  (42, 'إطلاق', 'المجالس الخمسة مسجّلة',
      CASE WHEN NOT pg_temp.t('wb_councils') THEN false
           ELSE pg_temp.n('select count(*) from public.wb_councils') >= 5 END,
      'أضف المجالس الناقصة من صفحة «المجالس» في التطبيق')
)
SELECT ord AS "#", grp AS "الإصدار", CASE WHEN ok THEN '✓' ELSE '✗' END AS "الحال",
       item AS "البند", CASE WHEN ok THEN '' ELSE fix END AS "المطلوب"
FROM checks ORDER BY ord;
