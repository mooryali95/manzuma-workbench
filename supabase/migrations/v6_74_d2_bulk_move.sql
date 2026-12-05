-- v6.74 (D2 · WP10): النقل الذري في الهيكل مع معاينة الأثر والتراجع بدفعة
-- wb_bulk_move(kind, ids, target, dry_run, batch): للمالك وحده (SECURITY DEFINER + wb_is_admin()).
--   kind: works (أعمال → خط/محفظة) | lines (خطوط → محفظة) | portfolios (محافظ → مجلس) | councils (مجالس → كيان)
--   كل النقل في معاملة واحدة: إما كله أو لا شيء. dry_run = true يعيد الأثر دون كتابة (المعاينة).
-- wb_undo_move(batch): يعكس الدفعة إن لم يتغير شيء بعدها (وإلا يرفض بالتعارض).
-- السجل: wb_move_batches (التغييرات قبل/بعد) + مشغّلات wb_audit القائمة على كل صف.
-- القواعد كما في js/move-model.js: الهدف حي (غير محذوف ولا مؤرشف)، المنقول غير مؤرشف، المستوى صارم (لا دورات)،
-- الخط الافتراضي لا يُنقل، والقرارات السابقة لا تُنقل (council_id فيها ثابت منذ v6.62).
-- قابل للتشغيل أكثر من مرة (idempotent).

CREATE TABLE IF NOT EXISTS public.wb_move_batches (
  id         text PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('works', 'lines', 'portfolios', 'councils')),
  target_id  text NOT NULL,
  ids        text[] NOT NULL,
  changes    jsonb NOT NULL DEFAULT '[]'::jsonb,
  actor      uuid DEFAULT auth.uid(),
  at         timestamptz NOT NULL DEFAULT now(),
  undone_at  timestamptz,
  undone_by  uuid
);
CREATE INDEX IF NOT EXISTS wb_move_batches_at_idx ON public.wb_move_batches (at DESC);
ALTER TABLE public.wb_move_batches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wb_move_batches_read ON public.wb_move_batches;
CREATE POLICY wb_move_batches_read ON public.wb_move_batches FOR SELECT TO authenticated USING (public.wb_is_admin());
-- لا سياسة كتابة: الكتابة عبر الدالتين فقط
REVOKE INSERT, UPDATE, DELETE ON public.wb_move_batches FROM anon, authenticated;

-- مساعد: كتابة حقل واحد بنوع عموده، و updated_at إن وُجد (أنواع الأعمدة تختلف بين البيئات)
CREATE OR REPLACE FUNCTION public.wb_move_set(p_table text, p_field text, p_value text, p_id text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE typ text; has_upd boolean;
BEGIN
  IF p_table NOT IN ('wb_items', 'wb_concepts', 'wb_formations', 'wb_portfolios', 'wb_councils')
     OR p_field NOT IN ('parent_id', 'portfolio_override_id', 'portfolio_id', 'council_id', 'org_id') THEN
    RAISE EXCEPTION 'حقل غير مسموح: %.%', p_table, p_field;
  END IF;
  SELECT format_type(a.atttypid, a.atttypmod) INTO typ FROM pg_attribute a
   WHERE a.attrelid = ('public.' || p_table)::regclass AND a.attname = p_field AND NOT a.attisdropped;
  has_upd := EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = ('public.' || p_table)::regclass
                      AND a.attname = 'updated_at' AND NOT a.attisdropped);
  EXECUTE format('UPDATE public.%I SET %I = CAST($1 AS %s)%s WHERE id::text = $2', p_table, p_field, typ,
                 CASE WHEN has_upd THEN ', updated_at = now()' ELSE '' END)
    USING p_value, p_id;
END $$;
REVOKE ALL ON FUNCTION public.wb_move_set(text, text, text, text) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.wb_bulk_move(p_kind text, p_ids text[], p_target text,
                                               p_dry_run boolean DEFAULT false, p_batch text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ch jsonb := '[]'::jsonb;
  skipped jsonb := '[]'::jsonb;
  moved int := 0;
  id_ text;
  r record; f record; w record;
  t_line record; t_pf record; t_cn record; t_org record;
  batch text := coalesce(nullif(p_batch, ''), 'mv-' || replace(gen_random_uuid()::text, '-', ''));
  c jsonb;
BEGIN
  IF NOT coalesce(public.wb_is_admin(), false) THEN
    RAISE EXCEPTION 'النقل في الهيكل للمالك وحده' USING ERRCODE = '42501';
  END IF;
  IF p_kind NOT IN ('works', 'lines', 'portfolios', 'councils') THEN RAISE EXCEPTION 'نوع نقل غير معروف: %', p_kind; END IF;
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN RAISE EXCEPTION 'اختر عنصراً واحداً على الأقل'; END IF;
  IF cardinality(p_ids) > 500 THEN RAISE EXCEPTION 'الحد 500 عنصر في الدفعة الواحدة'; END IF;
  IF NOT p_dry_run AND EXISTS (SELECT 1 FROM wb_move_batches WHERE id = batch) THEN
    RAISE EXCEPTION 'الدفعة % مسجّلة سابقاً', batch USING ERRCODE = '23505';
  END IF;

  -- ─── الهدف: موجود، غير محذوف، غير مؤرشف ذاتاً، وأصوله غير مؤرشفة ───
  IF p_kind = 'works' THEN
    SELECT * INTO t_line FROM wb_concepts WHERE id::text = p_target FOR SHARE;
    IF NOT FOUND THEN
      SELECT * INTO t_pf FROM wb_portfolios WHERE id::text = p_target FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'الخط أو المحفظة الهدف غير موجود'; END IF;
      SELECT * INTO t_line FROM wb_concepts
       WHERE portfolio_id::text = t_pf.id::text AND is_default_line AND deleted_at IS NULL AND coalesce(status, 'active') <> 'archived' LIMIT 1;
      IF NOT FOUND THEN RAISE EXCEPTION 'لا خط افتراضياً لهذه المحفظة؛ اختر خطاً منها'; END IF;
    ELSE
      SELECT * INTO t_pf FROM wb_portfolios WHERE id::text = t_line.portfolio_id::text;
    END IF;
    IF t_line.deleted_at IS NOT NULL OR coalesce(t_line.status, 'active') = 'archived'
       OR (t_pf.id IS NOT NULL AND (t_pf.deleted_at IS NOT NULL OR coalesce(t_pf.status, 'active') = 'archived')) THEN
      RAISE EXCEPTION 'الهدف محذوف أو مؤرشف؛ استعده أولاً';
    END IF;
    SELECT * INTO t_cn FROM wb_councils WHERE id::text = t_line.council_id::text;
  ELSIF p_kind = 'lines' THEN
    SELECT * INTO t_pf FROM wb_portfolios WHERE id::text = p_target FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'المحفظة الهدف غير موجودة'; END IF;
    IF t_pf.deleted_at IS NOT NULL OR coalesce(t_pf.status, 'active') = 'archived' THEN RAISE EXCEPTION 'الهدف محذوف أو مؤرشف؛ استعده أولاً'; END IF;
    SELECT * INTO t_cn FROM wb_councils WHERE id::text = t_pf.council_id::text;
  ELSIF p_kind = 'portfolios' THEN
    SELECT * INTO t_cn FROM wb_councils WHERE id::text = p_target FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'المجلس الهدف غير موجود'; END IF;
  ELSE
    SELECT * INTO t_org FROM wb_orgs WHERE id::text = p_target FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'الكيان الهدف غير موجود'; END IF;
    IF t_org.deleted_at IS NOT NULL OR coalesce(t_org.status, 'active') = 'archived' THEN RAISE EXCEPTION 'الهدف محذوف أو مؤرشف؛ استعده أولاً'; END IF;
  END IF;
  IF p_kind <> 'councils' THEN
  IF t_cn.id IS NOT NULL AND (t_cn.deleted_at IS NOT NULL OR coalesce(t_cn.status, 'active') = 'archived') THEN
    RAISE EXCEPTION 'مجلس الهدف محذوف أو مؤرشف؛ استعده أولاً';
  END IF;
  IF t_cn.id IS NOT NULL AND t_cn.org_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM wb_orgs o WHERE o.id = t_cn.org_id AND (o.deleted_at IS NOT NULL OR coalesce(o.status, 'active') = 'archived')) THEN
    RAISE EXCEPTION 'كيان الهدف مؤرشف؛ استعده أولاً';
  END IF;
  END IF;

  -- ─── المنقولات ───
  FOREACH id_ IN ARRAY (SELECT array_agg(DISTINCT x) FROM unnest(p_ids) x) LOOP
    IF p_kind = 'works' THEN
      SELECT * INTO r FROM wb_items WHERE id::text = id_ FOR UPDATE;
      IF NOT FOUND OR r.deleted_at IS NOT NULL OR coalesce(r.status, 'active') = 'archived' THEN
        skipped := skipped || jsonb_build_object('id', id_, 'reason', 'غير موجود أو محذوف أو مؤرشف'); CONTINUE; END IF;
      IF r.parent_id::text IS NOT DISTINCT FROM t_line.id::text AND r.portfolio_override_id::text IS NOT DISTINCT FROM t_line.portfolio_id::text THEN
        skipped := skipped || jsonb_build_object('id', id_, 'reason', 'في الهدف أصلاً'); CONTINUE; END IF;
      ch := ch || jsonb_build_array(
        jsonb_build_object('table', 'wb_items', 'id', id_, 'field', 'parent_id', 'from', r.parent_id::text, 'to', t_line.id::text),
        jsonb_build_object('table', 'wb_items', 'id', id_, 'field', 'portfolio_override_id', 'from', r.portfolio_override_id::text, 'to', t_line.portfolio_id::text));
    ELSIF p_kind = 'lines' THEN
      SELECT * INTO r FROM wb_concepts WHERE id::text = id_ FOR UPDATE;
      IF NOT FOUND OR r.deleted_at IS NOT NULL OR coalesce(r.status, 'active') = 'archived' THEN
        skipped := skipped || jsonb_build_object('id', id_, 'reason', 'غير موجود أو محذوف أو مؤرشف'); CONTINUE; END IF;
      IF r.is_default_line THEN skipped := skipped || jsonb_build_object('id', id_, 'reason', 'الخط الافتراضي لا يُنقل'); CONTINUE; END IF;
      IF r.portfolio_id::text IS NOT DISTINCT FROM t_pf.id::text THEN
        skipped := skipped || jsonb_build_object('id', id_, 'reason', 'في الهدف أصلاً'); CONTINUE; END IF;
      ch := ch || jsonb_build_array(
        jsonb_build_object('table', 'wb_concepts', 'id', id_, 'field', 'portfolio_id', 'from', r.portfolio_id::text, 'to', t_pf.id::text),
        jsonb_build_object('table', 'wb_concepts', 'id', id_, 'field', 'council_id', 'from', r.council_id::text, 'to', t_pf.council_id::text));
      FOR f IN SELECT id, council_id FROM wb_formations WHERE concept_id::text = id_ AND deleted_at IS NULL
               AND council_id::text IS DISTINCT FROM t_pf.council_id::text FOR UPDATE LOOP
        ch := ch || jsonb_build_object('table', 'wb_formations', 'id', f.id::text, 'field', 'council_id', 'from', f.council_id::text, 'to', t_pf.council_id::text);
      END LOOP;
      FOR w IN SELECT id, portfolio_override_id FROM wb_items WHERE parent_id::text = id_ AND deleted_at IS NULL
               AND portfolio_override_id IS NOT NULL AND portfolio_override_id::text <> t_pf.id::text FOR UPDATE LOOP
        ch := ch || jsonb_build_object('table', 'wb_items', 'id', w.id::text, 'field', 'portfolio_override_id', 'from', w.portfolio_override_id::text, 'to', t_pf.id::text);
      END LOOP;
    ELSIF p_kind = 'portfolios' THEN
      SELECT * INTO r FROM wb_portfolios WHERE id::text = id_ FOR UPDATE;
      IF NOT FOUND OR r.deleted_at IS NOT NULL OR coalesce(r.status, 'active') = 'archived' THEN
        skipped := skipped || jsonb_build_object('id', id_, 'reason', 'غير موجود أو محذوف أو مؤرشف'); CONTINUE; END IF;
      IF r.council_id::text IS NOT DISTINCT FROM t_cn.id::text THEN
        skipped := skipped || jsonb_build_object('id', id_, 'reason', 'في الهدف أصلاً'); CONTINUE; END IF;
      ch := ch || jsonb_build_object('table', 'wb_portfolios', 'id', id_, 'field', 'council_id', 'from', r.council_id::text, 'to', t_cn.id::text);
      FOR f IN SELECT id, council_id FROM wb_concepts WHERE portfolio_id::text = id_ AND deleted_at IS NULL
               AND council_id::text IS DISTINCT FROM t_cn.id::text FOR UPDATE LOOP
        ch := ch || jsonb_build_object('table', 'wb_concepts', 'id', f.id::text, 'field', 'council_id', 'from', f.council_id::text, 'to', t_cn.id::text);
      END LOOP;
      FOR f IN SELECT fm.id, fm.council_id FROM wb_formations fm JOIN wb_concepts cc ON cc.id::text = fm.concept_id::text
               WHERE cc.portfolio_id::text = id_ AND fm.deleted_at IS NULL AND fm.council_id::text IS DISTINCT FROM t_cn.id::text FOR UPDATE OF fm LOOP
        ch := ch || jsonb_build_object('table', 'wb_formations', 'id', f.id::text, 'field', 'council_id', 'from', f.council_id::text, 'to', t_cn.id::text);
      END LOOP;
    ELSE
      SELECT * INTO r FROM wb_councils WHERE id::text = id_ FOR UPDATE;
      IF NOT FOUND OR r.deleted_at IS NOT NULL OR coalesce(r.status, 'active') = 'archived' THEN
        skipped := skipped || jsonb_build_object('id', id_, 'reason', 'غير موجود أو محذوف أو مؤرشف'); CONTINUE; END IF;
      IF r.org_id IS NOT DISTINCT FROM t_org.id THEN
        skipped := skipped || jsonb_build_object('id', id_, 'reason', 'في الهدف أصلاً'); CONTINUE; END IF;
      ch := ch || jsonb_build_object('table', 'wb_councils', 'id', id_, 'field', 'org_id', 'from', r.org_id, 'to', t_org.id);
    END IF;
    moved := moved + 1;
  END LOOP;

  IF moved = 0 THEN RAISE EXCEPTION 'لا شيء يُنقل'; END IF;
  IF p_dry_run THEN
    RETURN jsonb_build_object('dry_run', true, 'moved', moved, 'changes', ch, 'skipped', skipped);
  END IF;

  -- ─── التطبيق (مشغّلات wb_audit تسجّل كل صف) ───
  FOR c IN SELECT * FROM jsonb_array_elements(ch) LOOP
    PERFORM public.wb_move_set(c->>'table', c->>'field', c->>'to', c->>'id');
  END LOOP;
  INSERT INTO wb_move_batches (id, kind, target_id, ids, changes) VALUES (batch, p_kind, p_target, p_ids, ch);
  RETURN jsonb_build_object('batch', batch, 'moved', moved, 'changes', ch, 'skipped', skipped);
END $$;

CREATE OR REPLACE FUNCTION public.wb_undo_move(p_batch text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b record; c jsonb; cur text; n int := 0;
BEGIN
  IF NOT coalesce(public.wb_is_admin(), false) THEN
    RAISE EXCEPTION 'التراجع عن النقل للمالك وحده' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO b FROM wb_move_batches WHERE id = p_batch FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الدفعة غير موجودة'; END IF;
  IF b.undone_at IS NOT NULL THEN RAISE EXCEPTION 'تُراجع عن هذه الدفعة سابقاً'; END IF;
  -- تعارض: صف تغيّر بعد النقل فلا يُكتب فوقه
  FOR c IN SELECT * FROM jsonb_array_elements(b.changes) LOOP
    IF (c->>'table') NOT IN ('wb_items', 'wb_concepts', 'wb_formations', 'wb_portfolios', 'wb_councils') THEN RAISE EXCEPTION 'جدول غير مسموح'; END IF;
    EXECUTE format('SELECT %I::text FROM public.%I WHERE id::text = $1 FOR UPDATE', c->>'field', c->>'table') INTO cur USING c->>'id';
    IF cur IS DISTINCT FROM (c->>'to') THEN
      RAISE EXCEPTION 'تعذّر التراجع: تغيّر % بعد النقل', c->>'id' USING ERRCODE = '40001';
    END IF;
  END LOOP;
  FOR c IN SELECT value FROM jsonb_array_elements(b.changes) WITH ORDINALITY e(value, ord) ORDER BY ord DESC LOOP
    PERFORM public.wb_move_set(c->>'table', c->>'field', c->>'from', c->>'id');
    n := n + 1;
  END LOOP;
  UPDATE wb_move_batches SET undone_at = now(), undone_by = auth.uid() WHERE id = p_batch;
  RETURN jsonb_build_object('batch', p_batch, 'reverted', n);
END $$;

REVOKE ALL ON FUNCTION public.wb_bulk_move(text, text[], text, boolean, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.wb_undo_move(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wb_bulk_move(text, text[], text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.wb_undo_move(text) TO authenticated;
