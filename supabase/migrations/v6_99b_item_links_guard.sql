-- للمنظومة (urdgaplsjirwqovpncbn) — ليس لـ«رؤية»
-- v6_99b: حارس روابط الأعمال (مراجعة S-2)
-- v6_99 كان يثق بـ target_council_id كما يرسله المتصفح، فيمكن تزويره (NULL أو مجلس ظاهر) لربط هدف في مجلس محجوب.
-- هنا يُحسب مجلس الهدف في الخادم من (target_kind, target_id) ويُكتب فوق ما أُرسل، ويُرفض الهدف غير الموجود؛
-- فتتحقق سياسات v6_99 (wb_can_see_council(target_council_id)) من قيمة موثوقة. آمن للتكرار.
BEGIN;

CREATE OR REPLACE FUNCTION public.wb_item_link_target_council(p_kind text, p_id text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v text; ok boolean := false;
BEGIN
  IF p_kind = 'council' THEN
    SELECT true, id::text INTO ok, v FROM wb_councils WHERE id::text = p_id;
  ELSIF p_kind = 'portfolio' THEN
    SELECT true, council_id::text INTO ok, v FROM wb_portfolios WHERE id::text = p_id;
  ELSIF p_kind = 'concept' THEN
    SELECT true, coalesce(c.council_id::text, p.council_id::text) INTO ok, v
      FROM wb_concepts c LEFT JOIN wb_portfolios p ON p.id::text = c.portfolio_id::text WHERE c.id::text = p_id;
  ELSIF p_kind = 'item' THEN
    SELECT true, coalesce(p.council_id::text, c.council_id::text) INTO ok, v
      FROM wb_items i
      LEFT JOIN wb_concepts c ON c.id::text = i.parent_id::text
      LEFT JOIN wb_portfolios p ON p.id::text = coalesce(i.portfolio_override_id::text, c.portfolio_id::text)
      WHERE i.id::text = p_id;
  END IF;
  IF NOT coalesce(ok, false) THEN
    RAISE EXCEPTION 'هدف الرابط غير موجود' USING ERRCODE = '23503';
  END IF;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.wb_item_link_target_council(text, text) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.wb_item_links_stamp()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  NEW.target_council_id := public.wb_item_link_target_council(NEW.target_kind, NEW.target_id);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_item_links_stamp() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS wb_item_links_stamp ON public.wb_item_links;
CREATE TRIGGER wb_item_links_stamp BEFORE INSERT OR UPDATE OF target_kind, target_id, target_council_id ON public.wb_item_links
  FOR EACH ROW EXECUTE FUNCTION public.wb_item_links_stamp();

-- تصحيح ما سبق (إن وُجد) بالقيمة المحسوبة؛ الأهداف المحذوفة نهائياً تُفكّ
UPDATE public.wb_item_links l SET deleted_at = now()
  WHERE deleted_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.wb_councils WHERE l.target_kind = 'council' AND id::text = l.target_id
    UNION ALL SELECT 1 FROM public.wb_portfolios WHERE l.target_kind = 'portfolio' AND id::text = l.target_id
    UNION ALL SELECT 1 FROM public.wb_concepts WHERE l.target_kind = 'concept' AND id::text = l.target_id
    UNION ALL SELECT 1 FROM public.wb_items WHERE l.target_kind = 'item' AND id::text = l.target_id);
UPDATE public.wb_item_links SET target_council_id = target_council_id WHERE deleted_at IS NULL;

COMMIT;
