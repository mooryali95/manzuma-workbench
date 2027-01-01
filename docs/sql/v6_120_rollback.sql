-- تراجع v6_120 (قبل تراجع v6_119 إن أُريد). يعيد دوال v6_119 وختم القرار كما كانت، ويحذف دوال التوحيد وحراسته.
-- يرفض ما دام توحيد قائماً: تراجع عنه من المنصة أولاً، وإلا بقي عمل مؤرشف لا يعرف أحد أين ذهب ما تحته.
-- ما أُضيف أو أُزيل من البطاقات يبقى كما هو. و«طلب تعديل» يبقى جدوله (wb_asks) إن كُتب فيه شيء. وإعادة v6_120 بعده تعمل.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = public, extensions;
DO $$ DECLARE n int; BEGIN
  IF to_regclass('public.wb_unify') IS NULL OR to_regprocedure('public.wb_card_write_119(text,text,text,jsonb,uuid)') IS NULL THEN RAISE EXCEPTION 'v6_120 غير مطبّق، فلا شيء للتراجع عنه'; END IF;
  LOCK TABLE public.wb_unify IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO n FROM public.wb_unify WHERE state = 'done';
  IF n > 0 THEN RAISE EXCEPTION 'عدد التوحيدات القائمة: %. تراجع عنها من المنصة أولاً', n; END IF;
END $$;
DO $$ DECLARE t record; f regprocedure; BEGIN
  FOR t IN SELECT tgname, tgrelid::regclass AS r FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('aa_wb_unify_guard', 'aa_wb_unify_ref') LOOP EXECUTE format('DROP TRIGGER %I ON %s', t.tgname, t.r); END LOOP;
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'wb\_unify\_%' OR p.proname IN ('wb_card_req_add', 'wb_card_req_remove', 'wb_card_removed', 'wb_card_reopen', 'wb_card_gate_again', 'wb_card_ask_reply', 'wb_card_write', 'wb_card_view', 'wb_card_undo')) LOOP
    EXECUTE format('DROP FUNCTION %s', f); END LOOP;
END $$;
DROP TABLE public.wb_unify;      -- لم يبقَ فيه إلا ما تُراجع عنه و«ليسا واحداً»
ALTER FUNCTION public.wb_card_write_119(text, text, text, jsonb, uuid) RENAME TO wb_card_write;
ALTER FUNCTION public.wb_card_view_119(text) RENAME TO wb_card_view;
ALTER FUNCTION public.wb_card_undo_119(jsonb) RENAME TO wb_card_undo;
REVOKE ALL ON FUNCTION public.wb_card_write(text, text, text, jsonb, uuid), public.wb_card_view(text), public.wb_card_undo(jsonb) FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.wb_card_undo(jsonb) TO authenticated;
DROP INDEX IF EXISTS public.wb_items_unified, public.wb_brands_unified;
ALTER TABLE public.wb_items DROP COLUMN IF EXISTS unified_into;
ALTER TABLE public.wb_brands DROP COLUMN IF EXISTS unified_into;
DO $$ BEGIN      -- كلام الناس لا يُمحى
  LOCK TABLE public.wb_asks IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.wb_asks) THEN RAISE NOTICE 'بقي جدول wb_asks: فيه طلبات تعديل';      -- وسياسته من v6_118، فتبقى صحيحة
  ELSE DROP TABLE public.wb_asks; END IF;
END $$;

-- ختم القرار كما في v6_62
CREATE OR REPLACE FUNCTION public.wb_decisions_stamp()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.council_id := public.wb_decision_council(NEW.item_id);
    NEW.decided_by := coalesce(auth.jwt() ->> 'email', NEW.decided_by);
    NEW.decided_at := now();
    NEW.voided_at := NULL; NEW.void_reason := NULL; NEW.voided_by := NULL;
    IF NEW.supersedes_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM wb_decisions d WHERE d.id = NEW.supersedes_id AND d.item_id = NEW.item_id) THEN
      RAISE EXCEPTION 'القرار المصحَّح يجب أن يكون على المبادرة نفسها';
    END IF;
    NEW.outcome := btrim(NEW.outcome);
  ELSE
    -- v6.62: جوهر القرار ثابت بعد الإدراج
    NEW.item_id       := OLD.item_id;
    NEW.council_id    := OLD.council_id;
    NEW.decided_by    := OLD.decided_by;
    NEW.decided_at    := OLD.decided_at;
    NEW.outcome       := OLD.outcome;
    NEW.question      := OLD.question;
    NEW.supersedes_id := OLD.supersedes_id;
    -- الإبطال لا يكون إلا عبر wb_void_decision، ولا يُرجَع عنه
    IF coalesce(current_setting('wb.void_ctx', true), '') <> '1' OR OLD.voided_at IS NOT NULL
       OR public.wb_current_role() IS DISTINCT FROM 'owner' THEN
      NEW.voided_at   := OLD.voided_at;
      NEW.void_reason := OLD.void_reason;
      NEW.voided_by   := OLD.voided_by;
    END IF;
  END IF;
  NEW.action       := nullif(btrim(NEW.action), '');
  NEW.action_owner := nullif(btrim(NEW.action_owner), '');
  NEW.updated_at   := now();
  RETURN NEW;
END $function$;
NOTIFY pgrst, 'reload schema';
COMMIT;
