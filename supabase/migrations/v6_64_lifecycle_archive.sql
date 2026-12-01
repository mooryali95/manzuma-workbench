-- ═══════════════════════════════════════════════════════════════
-- v6.64 · الإدارة (المرحلة 2): الأرشفة الموحّدة ودورة الحياة
-- آمن للتكرار (idempotent). يتطلب v6_18 (wb_current_role، wb_role_rank) وv6_48 (المحذوفات) وv6_56b (wb_audit).
--
--  • status (active | paused | archived) وarchived_at/by/batch على كل الكائنات الإدارية.
--    الحالة المخزّنة لا تتغير بأرشفة الأب؛ الحالة الفعلية تُحسب في الواجهة (lifecycle-model.js).
--  • المجلس يدخل المحذوفات (deleted_at/by/batch) ويُمحى آخراً.
--  • المحو (DELETE) للمالك وحده: سياسة مقيِّدة (RESTRICTIVE) ومشغّل حارس. wb_purge_trash (cron) يبقى يعمل.
--  • حذف المحفظة والمجلس إلى المحذوفات (UPDATE deleted_at) واستعادتهما للمالك وحده: مشغّل حارس على التحديث.
--  • مدة الاحتفاظ: 90 يوماً للمحافظ والمجالس، و30 للباقي (wb_settings.trash_retention_days يغيّر الثانية فقط).
--  • wb_merge_councils(src, dst): دمج مجلس مكرر في آخر (للمالك).
-- ═══════════════════════════════════════════════════════════════

-- ─── 1) أعمدة الحالة والأرشفة ───
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['wb_portfolios','wb_councils','wb_items','wb_brands','wb_formations','wb_individuals','wb_entities','wb_concepts'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT %L', t, 'active');
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS archived_at timestamptz', t);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS archived_by text', t);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS archived_batch text', t);
    -- الحالة قبل الأرشفة (paused أو NULL = active): الاستعادة تعيد الموقوف موقوفاً
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS archived_prev_status text', t);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conname = t || '_status_chk' AND conrelid = ('public.' || t)::regclass) THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (status IN (''active'',''paused'',''archived''))', t, t || '_status_chk');
    END IF;
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(id) WHERE status <> ''archived''', t || '_live_idx', t);
  END LOOP;
END $$;

-- المفاهيم المؤرشفة قبل v6.64 (archived_at فقط)
UPDATE public.wb_concepts SET status = 'archived' WHERE archived_at IS NOT NULL AND status = 'active';

-- ─── 2) المجلس في المحذوفات ───
ALTER TABLE public.wb_councils ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.wb_councils ADD COLUMN IF NOT EXISTS deleted_by text;
ALTER TABLE public.wb_councils ADD COLUMN IF NOT EXISTS deleted_batch text;
CREATE INDEX IF NOT EXISTS idx_wb_councils_deleted ON public.wb_councils(deleted_at) WHERE deleted_at IS NOT NULL;

-- ─── 3) المحو للمالك وحده ───
-- المشغّل يرفض DELETE من جلسة مستخدم (authenticated) ليس مالكاً، ولو جاء من دالة SECURITY DEFINER.
-- مهمة cron (wb_purge_trash) وservice_role بلا مطالبة authenticated فتمرّ.
-- كشف الجلسة في دالة واحدة يشترك فيها حارسا المحو والحذف إلى المحذوفات.
CREATE OR REPLACE FUNCTION public.wb_is_non_owner_session()
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  claims text := nullif(current_setting('request.jwt.claims', true), '');
  r text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
                     CASE WHEN claims IS NOT NULL THEN claims::jsonb ->> 'role' END);
BEGIN
  RETURN r = 'authenticated' AND public.wb_current_role() IS DISTINCT FROM 'owner';
END $$;

CREATE OR REPLACE FUNCTION public.wb_purge_owner_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF public.wb_is_non_owner_session() THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END $$;

-- قرار المالك: حذف المحفظة والمجلس (وهو تحديث deleted_at في التطبيق) واستعادتهما للمالك وحده،
-- فلا يتجاوز كاتبٌ الواجهةَ بطلب REST مباشر.
CREATE OR REPLACE FUNCTION public.wb_soft_delete_owner_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at AND public.wb_is_non_owner_session() THEN
    RAISE EXCEPTION 'حذف المحفظة أو المجلس واستعادتهما للمالك وحده' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['wb_portfolios','wb_councils','wb_items','wb_brands','wb_formations','wb_individuals','wb_entities','wb_concepts'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'trg_' || t || '_purge_guard', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.wb_purge_owner_guard()',
                   'trg_' || t || '_purge_guard', t);
    -- سياسات الحذف القائمة (بأي اسم، ومنها FOR ALL) تبقى كما هي: سياسة مقيِّدة تُضاف إليها (AND) فتحصره بالمالك
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_delete_owner', t);
    EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING ((select public.wb_current_role()) = ''owner'')',
                   t || '_delete_owner', t);
  END LOOP;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['wb_portfolios','wb_councils'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'trg_' || t || '_soft_delete_guard', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OF deleted_at ON public.%I FOR EACH ROW EXECUTE FUNCTION public.wb_soft_delete_owner_guard()',
                   'trg_' || t || '_soft_delete_guard', t);
  END LOOP;
END $$;

-- ─── 4) الحذف النهائي: 90 يوماً للمحافظ والمجالس، و30 (أو الإعداد) للباقي ───
CREATE OR REPLACE FUNCTION public.wb_purge_trash()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  days int := coalesce((SELECT (value #>> '{}')::int FROM public.wb_settings WHERE key = 'trash_retention_days'), 30);
  n int := 0; k int;
  t text;
  d int;
BEGIN
  IF days NOT IN (30, 90) THEN days := 30; END IF;
  FOREACH t IN ARRAY ARRAY['wb_items','wb_formations','wb_brands','wb_concepts','wb_individuals','wb_entities','wb_portfolios','wb_councils'] LOOP
    d := CASE WHEN t IN ('wb_portfolios','wb_councils') THEN 90 ELSE days END;
    BEGIN
      EXECUTE format('DELETE FROM public.%I WHERE deleted_at IS NOT NULL AND deleted_at < $1', t)
        USING now() - make_interval(days => d);
      GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE NOTICE 'wb_purge_trash: % skipped (still referenced)', t;
    END;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wb_purge_trash() FROM PUBLIC, anon, authenticated;

-- ─── 5) دمج مجلسين (للمالك) ───
-- ينقل المحافظ والمفاهيم والتشكيلات والقرارات من src إلى dst، ويدمج صلاحيات الوصول،
-- ثم ينقل src إلى المحذوفات (دفعة 'merge-<src>'). العناصر (wb_items) بلا council_id: تتبع مفاهيمها ومحافظها.
-- ملاحظة: مجلس القرار مجمّد بمشغّل wb_decisions_stamp؛ يُعطَّل داخل هذه المعاملة وحدها.
CREATE OR REPLACE FUNCTION public.wb_merge_councils(src text, dst text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n int := 0; k int;
  who text := coalesce(auth.jwt() ->> 'email', 'system');
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  IF src IS NULL OR dst IS NULL OR src = dst THEN
    RAISE EXCEPTION 'اختر مجلساً مختلفاً للدمج';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM wb_councils WHERE id = src AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'المجلس المصدر غير موجود أو محذوف';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM wb_councils WHERE id = dst AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'المجلس الهدف غير موجود أو محذوف';
  END IF;
  IF EXISTS (SELECT 1 FROM wb_councils WHERE id = dst AND status = 'archived') THEN
    RAISE EXCEPTION 'المجلس الهدف مؤرشف؛ استعده أولاً';
  END IF;

  UPDATE wb_portfolios SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE wb_concepts   SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE wb_formations SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  IF to_regclass('public.wb_decisions') IS NOT NULL THEN
    ALTER TABLE public.wb_decisions DISABLE TRIGGER trg_wb_decisions_stamp;
    UPDATE wb_decisions SET council_id = dst WHERE council_id = src; GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
    ALTER TABLE public.wb_decisions ENABLE TRIGGER trg_wb_decisions_stamp;
  END IF;

  IF to_regclass('public.wb_council_access') IS NOT NULL THEN
    -- من له وصول إلى المجلسين يأخذ الأعلى من دوريه (NULL = يرث دوره العام، وهو أعلى ما يُمنح هنا)
    -- فلا يُخفَّض أحد صامتاً؛ ومن له وصول إلى المصدر وحده يُنقل كما هو.
    UPDATE wb_council_access d SET role = CASE
        WHEN d.role IS NULL OR s.role IS NULL THEN NULL
        WHEN public.wb_role_rank(s.role) > public.wb_role_rank(d.role) THEN s.role ELSE d.role END
      FROM wb_council_access s
     WHERE s.council_id = src AND d.council_id = dst AND d.user_id = s.user_id;
    INSERT INTO wb_council_access SELECT * FROM (
      SELECT (jsonb_populate_record(NULL::wb_council_access, to_jsonb(a) || jsonb_build_object('council_id', dst))).*
        FROM wb_council_access a WHERE a.council_id = src
         AND NOT EXISTS (SELECT 1 FROM wb_council_access b WHERE b.council_id = dst AND b.user_id = a.user_id)) x
    ON CONFLICT DO NOTHING;
    DELETE FROM wb_council_access WHERE council_id = src;
  END IF;

  UPDATE wb_councils SET deleted_at = now(), deleted_by = who, deleted_batch = 'merge-' || src, is_active = false
   WHERE id = src;

  INSERT INTO wb_audit(table_name, row_id, action, old_row, new_row)
  VALUES ('wb_councils', src, 'UPDATE', jsonb_build_object('merge_src', src),
          jsonb_build_object('merged_into', dst, 'moved', n, 'by', who));
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wb_merge_councils(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wb_merge_councils(text, text) TO authenticated;
