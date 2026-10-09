-- ═══════════════════════════════════════════════════════════════
-- v6.7 · سجل القرارات والتكليفات (اجتماع المجلس)
-- يُشغَّل بعد v6_4_orbit_stages.sql. آمن للتكرار. جدول جديد فقط،
-- لا تعديل على أي جدول قائم.
--
-- القرار المنتظر على المبادرة (orbit_decision) سؤال مفتوح. حين يُتخذ
-- القرار يُحفظ هنا بنصه وصاحبه وتاريخه، ومعه تكليف اختياري (ماذا،
-- من، متى) يُتابَع حتى يُنجز، ثم يُمسح السؤال من المبادرة.
-- المجلس يُشتق من المبادرة في القاعدة، فلا يُوثق بما ترسله الواجهة.
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.wb_decisions (
  id             text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id        text NOT NULL REFERENCES public.wb_items(id) ON DELETE CASCADE,
  council_id     text NOT NULL DEFAULT 'council_manzuma' REFERENCES public.wb_councils(id) ON DELETE RESTRICT,
  question       text,
  outcome        text NOT NULL CHECK (length(btrim(outcome)) BETWEEN 1 AND 500),
  action         text CHECK (action IS NULL OR length(action) <= 280),
  action_owner   text CHECK (action_owner IS NULL OR length(action_owner) <= 80),
  action_due     date,
  action_done_at timestamptz,
  decided_by     text,
  decided_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wb_decisions_item    ON public.wb_decisions(item_id);
CREATE INDEX IF NOT EXISTS idx_wb_decisions_council ON public.wb_decisions(council_id, decided_at DESC);
CREATE INDEX IF NOT EXISTS idx_wb_decisions_open    ON public.wb_decisions(action_due)
  WHERE action IS NOT NULL AND action_done_at IS NULL;

-- المجلس وصاحب القرار يُختمان في القاعدة
CREATE OR REPLACE FUNCTION public.wb_decisions_stamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT coalesce(
             (SELECT p.council_id FROM wb_portfolios p WHERE p.id::text = i.portfolio_override_id::text),
             (SELECT c.council_id FROM wb_concepts c WHERE c.id::text = i.parent_id::text),
             'council_manzuma')
      INTO NEW.council_id
      FROM wb_items i WHERE i.id = NEW.item_id;
    NEW.decided_by := coalesce(auth.jwt() ->> 'email', NEW.decided_by);
    NEW.decided_at := now();
  ELSE
    NEW.item_id    := OLD.item_id;      -- القرار لا ينتقل بين المبادرات
    NEW.council_id := OLD.council_id;
    NEW.decided_by := OLD.decided_by;
    NEW.decided_at := OLD.decided_at;
  END IF;
  NEW.outcome      := btrim(NEW.outcome);
  NEW.action       := nullif(btrim(NEW.action), '');
  NEW.action_owner := nullif(btrim(NEW.action_owner), '');
  NEW.updated_at   := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_wb_decisions_stamp ON public.wb_decisions;
CREATE TRIGGER trg_wb_decisions_stamp BEFORE INSERT OR UPDATE ON public.wb_decisions
  FOR EACH ROW EXECUTE FUNCTION public.wb_decisions_stamp();

-- RLS: نموذج الأدوار القائم + حصر المجلس (v6.2)
ALTER TABLE public.wb_decisions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_decisions_read   ON public.wb_decisions;
DROP POLICY IF EXISTS wb_decisions_write  ON public.wb_decisions;
DROP POLICY IF EXISTS wb_decisions_update ON public.wb_decisions;
DROP POLICY IF EXISTS wb_decisions_delete ON public.wb_decisions;
DROP POLICY IF EXISTS wb_council_scope    ON public.wb_decisions;
CREATE POLICY wb_decisions_read ON public.wb_decisions FOR SELECT TO authenticated
  USING ((select public.wb_can_read()));
CREATE POLICY wb_decisions_write ON public.wb_decisions FOR INSERT TO authenticated
  WITH CHECK ((select public.wb_can_write()));
CREATE POLICY wb_decisions_update ON public.wb_decisions FOR UPDATE TO authenticated
  USING ((select public.wb_can_write())) WITH CHECK ((select public.wb_can_write()));
CREATE POLICY wb_decisions_delete ON public.wb_decisions FOR DELETE TO authenticated
  USING ((select public.wb_current_role()) = 'owner');
CREATE POLICY wb_council_scope ON public.wb_decisions AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.wb_can_see_council(council_id));
REVOKE ALL ON public.wb_decisions FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wb_decisions TO authenticated;

-- اتخاذ القرار ذرّياً: يحفظ القرار والتكليف ويمسح السؤال من المبادرة
-- في معاملة واحدة. SECURITY INVOKER فتسري سياسات الجدولين كما هي.
CREATE OR REPLACE FUNCTION public.wb_record_decision(
  p_item text, p_outcome text,
  p_action text DEFAULT NULL, p_owner text DEFAULT NULL, p_due date DEFAULT NULL)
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
  INSERT INTO wb_decisions (item_id, question, outcome, action, action_owner, action_due)
  VALUES (p_item, q, p_outcome, p_action, p_owner, p_due)
  RETURNING * INTO row;
  UPDATE wb_items SET orbit_decision = NULL WHERE id = p_item;
  RETURN row;
END $$;

REVOKE ALL ON FUNCTION public.wb_record_decision(text, text, text, text, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_record_decision(text, text, text, text, date) TO authenticated;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.wb_decisions;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
