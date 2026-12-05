-- ═══════════════════════════════════════════════════════════════
-- v6_73_a_ruya_live.sql · سلامة كتابة «رؤية» (WP2: R4، DI-4، DI-5، DI-6)
--
--  • DI-4  لقطة wb_fin_snapshot لا تُكتب إلا لعمل ربطه «مرتبط» بالمشروع نفسه: المحفّز يُسقط الصف بصمت
--          (ruya-sync يرى صفر صفوف فلا يكتب سجلاً)، فلا تعود أرقام لعمل فُكّ ربطه أثناء دورة المزامنة.
--  • DI-5  سجل اللقطات للمالك أيضاً (wb_is_admin)، ومنه صفوف عمل حُذف (item_id = NULL) التي لا مجلس لها.
--  • DI-6  wb_ruya_preflight(): ما ينقص بالاسم، فتردّ الدالة برسالة واضحة بدل خطأ عام.
-- يُشغَّل بعد v6_72_ruya_link.sql. متكرر بأمان (idempotent).
-- التراجع:
--   DROP TRIGGER IF EXISTS wb_fin_snapshot_linked ON public.wb_fin_snapshot;
--   DROP FUNCTION IF EXISTS public.wb_fin_snapshot_linked(), public.wb_ruya_preflight();
--   ثم أعد سياسة wb_fin_history_read كما في v6_72.
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- ─── DI-4: الكتابة مشروطة بالربط ───
CREATE OR REPLACE FUNCTION public.wb_fin_snapshot_linked()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.wb_finance_links l
                  WHERE l.item_id = NEW.item_id AND l.status = 'linked' AND l.ruya_project_id = NEW.ruya_project_id) THEN
    RETURN NULL;   /* لا ربط (أو ربط بمشروع آخر): لا لقطة */
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_fin_snapshot_linked() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS wb_fin_snapshot_linked ON public.wb_fin_snapshot;
CREATE TRIGGER wb_fin_snapshot_linked BEFORE INSERT OR UPDATE ON public.wb_fin_snapshot
  FOR EACH ROW EXECUTE FUNCTION public.wb_fin_snapshot_linked();

-- ─── DI-5: السجل للمالك ولمن يملك «المالية» في مجلس العمل ───
DROP POLICY IF EXISTS wb_fin_history_read ON public.wb_fin_history;
CREATE POLICY wb_fin_history_read ON public.wb_fin_history FOR SELECT TO authenticated
  USING (public.wb_is_admin()
         OR (item_id IS NOT NULL AND public.wb_has_finance() AND public.wb_can_see_council(public.wb_item_council(item_id))));

-- ─── DI-6: الفحص المسبق (يستدعيه ruya-sync بمفتاح الخدمة) ───
CREATE OR REPLACE FUNCTION public.wb_ruya_preflight()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(n ORDER BY n), '{}') FROM (
    SELECT 'الجدول ' || t || ' (v6_72_ruya_link.sql)' AS n
      FROM unnest(ARRAY['wb_finance_links','wb_fin_snapshot','wb_fin_history','wb_ruya_sync_log','wb_orgs']) AS t
     WHERE to_regclass('public.' || t) IS NULL
    UNION ALL
    SELECT 'الدالة wb_ruya_sync_secret() (v6_72_ruya_link.sql)' WHERE to_regprocedure('public.wb_ruya_sync_secret()') IS NULL
    UNION ALL
    SELECT 'المحفّز wb_fin_snapshot_linked (v6_73_a_ruya_live.sql)'
     WHERE NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'wb_fin_snapshot_linked' AND NOT tgisinternal)
  ) x;
$$;
REVOKE ALL ON FUNCTION public.wb_ruya_preflight() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wb_ruya_preflight() TO service_role;

COMMIT;

-- فحص: صف واحد true
SELECT to_regprocedure('public.wb_ruya_preflight()') IS NOT NULL
   AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'wb_fin_snapshot_linked')
   AND cardinality(public.wb_ruya_preflight()) = 0 AS ruya_live_ok;
