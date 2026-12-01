-- ═══════════════════════════════════════════════════════════════
-- v6.62 · ثبات سجل القرار (RC-04: G-01، G-02، G-06، G-07، NG-02)
--
-- ما يغيّره:
--   1) G-01: مُشغِّل على wb_items يرفض تفريغ orbit_decision (من قيمة إلى NULL)
--      إلا داخل wb_record_decision أو wb_withdraw_pending (إعداد معاملة محلي wb.decision_ctx)،
--      أو من المالك (اعتماد المقترحات والتحرير العام؛ يُسجَّل في wb_audit).
--      wb_withdraw_pending(item, reason): سحب سؤال منتظر خاطئ بسبب مكتوب، فعلٌ منفصل عن القرار.
--   2) G-02: outcome و question وبقية حقول القرار تُجمَّد بعد الإدراج؛ لا يتغيّر
--      في التعديل إلا حقول التكليف (action، action_owner، action_owner_id،
--      action_due، action_done_at) وحقول الإبطال عبر wb_void_decision.
--      التصحيح قرار جديد بـ supersedes_id يشير إلى الأصل.
--      wb_complete_action(id, done) لإنجاز التكليف أو إعادة فتحه.
--   3) NG-02: لا حذف نهائي. أعمدة voided_at و void_reason و voided_by،
--      وسياسة الحذف تُزال وصلاحية DELETE تُسحب، و wb_void_decision للمالك فقط.
--   4) G-07: لا رجوع إلى 'council_manzuma': المجلس من محفظة التجاوز، ثم المفهوم
--      (مجلسه أو مجلس محفظته)، ثم سلسلة العنصر الأب؛ وإلا استثناء بالعربية.
--   5) G-06: action_owner_id uuid (اختياري، مرجع auth.users) مع إبقاء action_owner نصاً للعرض،
--      و wb_assignable_users() (معرّف وبريد للحسابات المفعّلة، لمن يكتب) لاختيار المسؤول.
--   لا يحذف بيانات، ولا يغيّر وصول أحد للقراءة أو الإدراج أو تعديل التكليف.
--   الحذف كان للمالك وحده، فصار الإبطال للمالك وحده.
--
-- المتطلبات: v6_7_decisions.sql و v6_18_permissions.sql (wb_current_role)
--            و v6_56b_audit.sql (اختياري: يبقى يسجّل كل تغيير).
--
-- التحقق:
--   UPDATE wb_items SET orbit_decision = NULL WHERE orbit_decision IS NOT NULL;  -- يُرفض
--   UPDATE wb_decisions SET outcome = 'x' WHERE id = '<id>';  -- لا يتغيّر outcome
--   DELETE FROM wb_decisions WHERE id = '<id>';                -- يُرفض (لا صلاحية)
--   SELECT wb_void_decision('<id>', 'سبب');                   -- للمالك فقط
--
--   -- G-07 (v6.62): مبادرات لا يُشتق لها مجلس — لن يُسجَّل عليها قرار حتى تُربط بمحفظة أو مفهوم.
--   -- شغّله قبل الترحيل وبعده؛ الترحيل يطبع عددها أيضاً (NOTICE). يجب أن يعيد صفاً صفراً:
--   SELECT id FROM wb_items WHERE NOT public.wb_decision_council_ok(id::text);
--   (قبل الترحيل تُعرف بالمبادرات التي لا محفظة تجاوز لها ولا مفهوم ذا مجلس ولا أب.)
--
-- التراجع (عند الضرورة فقط، بهذا الترتيب):
--   DROP FUNCTION IF EXISTS wb_record_decision(text,text,text,text,date,uuid,text);  -- أولاً، وإلا تعارض التوقيعان
--   DROP TRIGGER IF EXISTS trg_wb_items_decision_guard ON wb_items;
--   أعد تشغيل v6_7_decisions.sql (يعيد المُشغِّل وسياسة الحذف والدالة ذات المعاملات الخمسة)، ثم:
--   GRANT DELETE ON wb_decisions TO authenticated;
--   ALTER TABLE wb_decisions ALTER COLUMN council_id SET DEFAULT 'council_manzuma';
--   DROP FUNCTION IF EXISTS wb_void_decision(text,text), wb_complete_action(text,boolean),
--     wb_withdraw_pending(text,text), wb_assignable_users(), wb_decision_council_ok(text), wb_decision_council(text);
--   الأعمدة الجديدة تبقى (لا ضرر منها).
-- ═══════════════════════════════════════════════════════════════

DO $$
BEGIN
  IF to_regclass('public.wb_decisions') IS NULL THEN
    RAISE EXCEPTION 'طبّق v6_7_decisions.sql أولاً (جدول wb_decisions غير موجود)';
  END IF;
END $$;

-- ─── الأعمدة الجديدة ───────────────────────────────────────────
ALTER TABLE public.wb_decisions ADD COLUMN IF NOT EXISTS supersedes_id   text REFERENCES public.wb_decisions(id) ON DELETE RESTRICT;
ALTER TABLE public.wb_decisions ADD COLUMN IF NOT EXISTS action_owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.wb_decisions ADD COLUMN IF NOT EXISTS voided_at   timestamptz;
ALTER TABLE public.wb_decisions ADD COLUMN IF NOT EXISTS void_reason text;
ALTER TABLE public.wb_decisions ADD COLUMN IF NOT EXISTS voided_by   text;
CREATE INDEX IF NOT EXISTS idx_wb_decisions_supersedes ON public.wb_decisions(supersedes_id) WHERE supersedes_id IS NOT NULL;
-- G-07: لا قيمة افتراضية؛ المجلس يُشتق دائماً في المُشغِّل
ALTER TABLE public.wb_decisions ALTER COLUMN council_id DROP DEFAULT;

-- ─── G-07: اشتقاق المجلس ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.wb_decision_council(p_item text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cur   text := p_item;
  cid   text;
  depth int := 0;
  r     record;
BEGIN
  WHILE cur IS NOT NULL AND depth < 12 LOOP
    SELECT i.id, i.portfolio_override_id::text AS pf, i.parent_id::text AS concept, i.parent_item_id::text AS parent
      INTO r FROM wb_items i WHERE i.id = cur;
    EXIT WHEN NOT FOUND;
    -- (1) محفظة التجاوز
    SELECT p.council_id INTO cid FROM wb_portfolios p WHERE p.id::text = r.pf;
    IF cid IS NOT NULL THEN RETURN cid; END IF;
    -- (2) المفهوم: مجلسه، وإلا مجلس محفظته
    SELECT coalesce(c.council_id, p.council_id) INTO cid
      FROM wb_concepts c LEFT JOIN wb_portfolios p ON p.id::text = c.portfolio_id::text
     WHERE c.id::text = r.concept;
    IF cid IS NOT NULL THEN RETURN cid; END IF;
    -- (3) العنصر الأب
    cur := r.parent;
    depth := depth + 1;
  END LOOP;
  RAISE EXCEPTION 'تعذّر تحديد مجلس المبادرة (%): اربطها بمحفظة أو مفهوم قبل تسجيل القرار', p_item;
END $$;
REVOKE ALL ON FUNCTION public.wb_decision_council(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_decision_council(text) TO authenticated;

-- v6.62: فحص بلا استثناء (للتحقق ولرسالة الواجهة)
CREATE OR REPLACE FUNCTION public.wb_decision_council_ok(p_item text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.wb_decision_council(p_item);
  RETURN true;
EXCEPTION WHEN raise_exception THEN
  RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.wb_decision_council_ok(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_decision_council_ok(text) TO authenticated;

-- v6.62: تنبيه المالك بالمبادرات التي لن يُسجَّل عليها قرار حتى تُربط (لا يوقف الترحيل)
DO $$
DECLARE n int; ids text;
BEGIN
  SELECT count(*), string_agg(id::text, ', ' ORDER BY id::text) FILTER (WHERE rn <= 20)
    INTO n, ids
    FROM (SELECT id, row_number() OVER (ORDER BY id::text) rn FROM wb_items
           WHERE NOT public.wb_decision_council_ok(id::text)) x;
  IF n > 0 THEN
    RAISE NOTICE 'v6.62 G-07: % مبادرة بلا مجلس قابل للاشتقاق (أول 20: %). اربطها بمحفظة أو مفهوم.', n, ids;
  END IF;
END $$;

-- ─── G-02: الختم والتجميد ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.wb_decisions_stamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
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
END $$;

DROP TRIGGER IF EXISTS trg_wb_decisions_stamp ON public.wb_decisions;
CREATE TRIGGER trg_wb_decisions_stamp BEFORE INSERT OR UPDATE ON public.wb_decisions
  FOR EACH ROW EXECUTE FUNCTION public.wb_decisions_stamp();

-- ─── NG-02: لا حذف نهائي ───────────────────────────────────────
DROP POLICY IF EXISTS wb_decisions_delete ON public.wb_decisions;
REVOKE DELETE ON public.wb_decisions FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON public.wb_decisions TO authenticated;

-- ─── G-01: لا تفريغ للسؤال المنتظر خارج wb_record_decision ────
CREATE OR REPLACE FUNCTION public.wb_items_decision_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.orbit_decision IS NOT NULL AND btrim(OLD.orbit_decision) <> ''
     AND (NEW.orbit_decision IS NULL OR btrim(NEW.orbit_decision) = '')
     AND coalesce(current_setting('wb.decision_ctx', true), '') <> '1'
     AND public.wb_current_role() IS DISTINCT FROM 'owner' THEN  -- v6.62: المالك (اعتماد المقترحات) مستثنى
    RAISE EXCEPTION 'لا يُمسح القرار المنتظر مباشرة: سجّل القرار من «اتخاذ القرار» أو اسحبه بسبب';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_wb_items_decision_guard ON public.wb_items;
CREATE TRIGGER trg_wb_items_decision_guard BEFORE UPDATE OF orbit_decision ON public.wb_items
  FOR EACH ROW EXECUTE FUNCTION public.wb_items_decision_guard();

-- ─── wb_record_decision: يضيف مسؤولاً مستخدماً والتصحيح ───────
-- يبقى SECURITY INVOKER كما في v6.7 فتسري سياسات الجدولين. التوقيع القديم يُستبدل
-- بتوقيع بمعاملين اختياريين إضافيين، فالنداءات القائمة بالأسماء الخمسة تعمل كما هي.
DROP FUNCTION IF EXISTS public.wb_record_decision(text, text, text, text, date);
CREATE OR REPLACE FUNCTION public.wb_record_decision(
  p_item text, p_outcome text,
  p_action text DEFAULT NULL, p_owner text DEFAULT NULL, p_due date DEFAULT NULL,
  p_owner_id uuid DEFAULT NULL, p_supersedes text DEFAULT NULL)
RETURNS public.wb_decisions LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  q   text;
  row wb_decisions;
BEGIN
  IF NOT public.wb_can_write() THEN
    RAISE EXCEPTION 'write access required';
  END IF;
  SELECT orbit_decision INTO q FROM wb_items WHERE id = p_item FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'item not found';
  END IF;
  -- v6.62: التصحيح يحمل سؤال القرار الأصلي ولا يمسّ السؤال المنتظر الحالي
  IF p_supersedes IS NOT NULL THEN
    SELECT d.question INTO q FROM wb_decisions d WHERE d.id = p_supersedes AND d.item_id = p_item;
    IF NOT FOUND THEN RAISE EXCEPTION 'القرار المصحَّح يجب أن يكون على المبادرة نفسها'; END IF;
  END IF;
  INSERT INTO wb_decisions (item_id, question, outcome, action, action_owner, action_owner_id, action_due, supersedes_id)
  VALUES (p_item, q, p_outcome, p_action, p_owner, p_owner_id, p_due, p_supersedes)
  RETURNING * INTO row;
  IF p_supersedes IS NULL THEN
    PERFORM set_config('wb.decision_ctx', '1', true);
    UPDATE wb_items SET orbit_decision = NULL WHERE id = p_item AND orbit_decision IS NOT NULL;
    PERFORM set_config('wb.decision_ctx', '', true);
  END IF;
  RETURN row;
END $$;
REVOKE ALL ON FUNCTION public.wb_record_decision(text, text, text, text, date, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_record_decision(text, text, text, text, date, uuid, text) TO authenticated;

-- ─── إنجاز التكليف ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.wb_complete_action(p_id text, p_done boolean DEFAULT true)
RETURNS public.wb_decisions LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE row wb_decisions;
BEGIN
  IF NOT public.wb_can_write() THEN RAISE EXCEPTION 'write access required'; END IF;
  UPDATE wb_decisions SET action_done_at = CASE WHEN p_done THEN now() ELSE NULL END
   WHERE id = p_id AND voided_at IS NULL RETURNING * INTO row;
  IF NOT FOUND THEN RAISE EXCEPTION 'القرار غير موجود أو مُبطَل'; END IF;
  RETURN row;
END $$;
REVOKE ALL ON FUNCTION public.wb_complete_action(text, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_complete_action(text, boolean) TO authenticated;

-- ─── NG-02: الإبطال (للمالك فقط) ───────────────────────────────
CREATE OR REPLACE FUNCTION public.wb_void_decision(p_id text, p_reason text)
RETURNS public.wb_decisions LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE row wb_decisions;
BEGIN
  IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'owner only'; END IF;
  IF length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 3 AND 300 THEN
    RAISE EXCEPTION 'اكتب سبب الإبطال (3 إلى 300 حرف)';
  END IF;
  PERFORM set_config('wb.void_ctx', '1', true);
  UPDATE wb_decisions
     SET voided_at = now(), void_reason = btrim(p_reason),
         voided_by = coalesce(auth.jwt() ->> 'email', auth.uid()::text)
   WHERE id = p_id AND voided_at IS NULL AND public.wb_can_see_council(council_id)
   RETURNING * INTO row;
  PERFORM set_config('wb.void_ctx', '', true);
  IF NOT FOUND THEN RAISE EXCEPTION 'القرار غير موجود أو مُبطَل مسبقاً'; END IF;
  RETURN row;
END $$;
REVOKE ALL ON FUNCTION public.wb_void_decision(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_void_decision(text, text) TO authenticated;

-- ─── G-01: سحب سؤال منتظر خاطئ (v6.62) ─────────────────────────
-- SECURITY DEFINER لكتابة صف التدقيق بالسبب؛ الصلاحية تُفحص بالتعبير نفسه لسياسة wb_items.
CREATE OR REPLACE FUNCTION public.wb_withdraw_pending(p_item text, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q text; pid text;
BEGIN
  IF length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 3 AND 300 THEN
    RAISE EXCEPTION 'اكتب سبب السحب (3 إلى 300 حرف)';
  END IF;
  SELECT orbit_decision, parent_id::text INTO q, pid FROM wb_items WHERE id::text = p_item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'item not found'; END IF;
  IF NOT (public.wb_current_role() = 'owner'
          OR public.wb_council_can_write(public.wb_concept_council(pid))) THEN
    RAISE EXCEPTION 'write access required';
  END IF;
  IF q IS NULL OR btrim(q) = '' THEN RETURN; END IF;
  PERFORM set_config('wb.decision_ctx', '1', true);
  UPDATE wb_items SET orbit_decision = NULL WHERE id::text = p_item;
  PERFORM set_config('wb.decision_ctx', '', true);
  IF to_regclass('public.wb_audit') IS NOT NULL THEN
    INSERT INTO public.wb_audit (actor, table_name, row_id, action, old_row, new_row)
    VALUES (auth.uid(), 'wb_items', p_item, 'UPDATE',
            jsonb_build_object('orbit_decision', q),
            jsonb_build_object('orbit_decision', NULL, 'withdrawn_reason', btrim(p_reason)));
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.wb_withdraw_pending(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_withdraw_pending(text, text) TO authenticated;

-- ─── G-06: قائمة المستخدمين لاختيار مسؤول التكليف (v6.62) ──────
-- لكل من يكتب (لا للمالك وحده): المعرّف والبريد فقط للحسابات المفعّلة.
CREATE OR REPLACE FUNCTION public.wb_assignable_users()
RETURNS TABLE (user_id uuid, email text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.user_id, r.email FROM wb_user_roles r
   WHERE public.wb_can_write() AND r.role IN ('owner', 'editor', 'contributor', 'viewer')
   ORDER BY r.email;
$$;
REVOKE ALL ON FUNCTION public.wb_assignable_users() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_assignable_users() TO authenticated;
