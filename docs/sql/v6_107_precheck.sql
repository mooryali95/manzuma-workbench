-- فحص ما قبل v6_107: قراءة فقط. الدالة مؤقتة في pg_temp وتزول بانتهاء الجلسة.
CREATE OR REPLACE FUNCTION pg_temp.mw_probe_home(i public.wb_items, seen text[] DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=public,pg_temp AS $$
DECLARE
 concept wb_concepts; parent wb_items; pf wb_portfolios; inherited jsonb; candidate text; reason text;
BEGIN
 IF i.id IS NULL OR i.id=ANY(seen) THEN RETURN jsonb_build_object('source','review_cycle'); END IF;
 SELECT * INTO concept FROM wb_concepts WHERE id=i.parent_id AND is_active IS NOT FALSE AND deleted_at IS NULL AND status IS DISTINCT FROM 'archived';
 SELECT * INTO parent FROM wb_items WHERE id=i.parent_item_id AND is_active IS NOT FALSE AND deleted_at IS NULL AND status IS DISTINCT FROM 'archived';
 IF concept.id IS NULL AND parent.id IS NULL THEN
   SELECT * INTO parent FROM wb_items WHERE id=i.parent_id AND is_active IS NOT FALSE AND deleted_at IS NULL AND status IS DISTINCT FROM 'archived';
 END IF;
 IF parent.entity_type='منتج' THEN
   IF concept.id IS NULL THEN SELECT * INTO concept FROM wb_concepts WHERE id=parent.parent_id AND is_active IS NOT FALSE AND deleted_at IS NULL AND status IS DISTINCT FROM 'archived'; END IF;
 ELSIF parent.id IS NOT NULL THEN
   inherited := pg_temp.mw_probe_home(parent,array_append(seen,i.id));
   parent := NULL;
 END IF;
 FOR candidate,reason IN SELECT * FROM (VALUES
   (i.portfolio_override_id,'override'), (parent.portfolio_override_id,'product_override'),
   (concept.portfolio_id,'concept'), (to_jsonb(i)->>'portfolio_id','direct'),
   (to_jsonb(parent)->>'portfolio_id','product'),(inherited->>'portfolio','inherited')) choices LOOP
   CONTINUE WHEN candidate IS NULL;
   SELECT * INTO pf FROM wb_portfolios WHERE id=candidate AND is_active IS NOT FALSE AND deleted_at IS NULL AND status IS DISTINCT FROM 'archived';
   IF pf.id IS NOT NULL THEN
     RETURN jsonb_build_object('portfolio',pf.id,'council',coalesce(pf.council_id,concept.council_id,inherited->>'council'),
       'source',CASE WHEN coalesce(pf.council_id,concept.council_id,inherited->>'council') IS NULL THEN 'review_missing_council' ELSE reason END);
   END IF;
 END LOOP;
 IF concept.council_id IS NOT NULL THEN RETURN jsonb_build_object('council',concept.council_id,'source','concept_council'); END IF;
 RETURN coalesce(inherited,jsonb_build_object('source','review_unresolved'));
END $$;
WITH h AS (
  SELECT i.id, pg_temp.mw_probe_home(i) AS home FROM public.wb_items i WHERE i.deleted_at IS NULL
), need(fn) AS (VALUES ('wb_caps_enforced'),('wb_council_can_write'),('wb_has_cap_for'),('wb_has_finance'),
  ('wb_is_item_pm'),('wb_item_link_target_council'),('wb_can_see_council'),('wb_current_role'))
SELECT
  (SELECT string_agg(fn, ', ') FROM need WHERE NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=need.fn)) AS missing_functions,
  EXISTS (SELECT 1 FROM pg_available_extensions WHERE name='btree_gist') AS btree_gist_available,
  (SELECT count(*) FROM h) AS items_total,
  (SELECT count(*) FROM h WHERE home->>'council' IS NULL) AS items_without_council,
  (SELECT jsonb_object_agg(src, n) FROM (SELECT home->>'source' AS src, count(*) AS n FROM h GROUP BY 1) s) AS by_source,
  (SELECT count(*) FROM public.wb_item_links l JOIN h ON h.id=l.item_id WHERE h.home->>'council' IS NULL) AS links_on_homeless_items,
  (SELECT count(*) FROM public.wb_item_links) AS links_total,
  (SELECT jsonb_object_agg(tablename, n) FROM (SELECT tablename, count(*) AS n FROM pg_policies WHERE schemaname='public' AND tablename IN ('wb_items','wb_item_links','wb_item_finance','wb_fin_snapshot','wb_fin_history') GROUP BY 1) p) AS current_policies,
  (SELECT string_agg(tgrelid::regclass::text, ', ') FROM pg_trigger WHERE tgname='wb_home_changed') AS existing_home_triggers;
