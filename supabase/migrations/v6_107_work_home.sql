-- يُشتق الموطن من مفاتيح العمل فقط. سجل الفترات للتدقيق ولا يُكتب من المتصفح.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE IF NOT EXISTS public.wb_work_homes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), item_id text NOT NULL, council_id text,
 portfolio_id text, source text NOT NULL, valid_from timestamptz NOT NULL, valid_until timestamptz,
 CHECK(valid_until > valid_from),
 EXCLUDE USING gist (item_id WITH =, tstzrange(valid_from,valid_until,'[)') WITH &&)
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_home_current ON public.wb_work_homes(item_id) WHERE valid_until IS NULL;
ALTER TABLE public.wb_work_homes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_work_homes FROM public,anon,authenticated;
GRANT SELECT ON public.wb_work_homes TO authenticated;
DROP POLICY IF EXISTS wb_home_review ON public.wb_work_homes;
CREATE POLICY wb_home_review ON public.wb_work_homes FOR SELECT TO authenticated USING (public.wb_current_role()='owner');

-- ترتيب resolveHome في hierarchy-model. لا مطابقة بالاسم ولا تبعية من رابط.
CREATE OR REPLACE FUNCTION public.wb_resolve_home(i public.wb_items, seen text[] DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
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
   inherited := wb_resolve_home(parent,array_append(seen,i.id));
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
REVOKE ALL ON FUNCTION public.wb_resolve_home(public.wb_items,text[]) FROM public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.wb_item_council(item_id text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT wb_resolve_home(i)->>'council' FROM wb_items i WHERE i.id=$1;
$$;
REVOKE ALL ON FUNCTION public.wb_item_council(text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.wb_item_council(text) TO authenticated;
CREATE OR REPLACE FUNCTION public.wb_decision_council(p_item text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cid text := wb_item_council(p_item);
BEGIN
 IF cid IS NULL THEN RAISE EXCEPTION 'تعذّر تحديد المجلس. راجع موطن العمل'; END IF;
 RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.wb_decision_council(text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.wb_decision_council(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.wb_record_home(p_item text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE i wb_items; prev wb_work_homes; h jsonb; stamp timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_item,107));
 SELECT * INTO i FROM wb_items WHERE id=p_item AND deleted_at IS NULL;
 IF i.id IS NOT NULL THEN h:=wb_resolve_home(i); END IF;
 SELECT * INTO prev FROM wb_work_homes WHERE item_id=p_item AND valid_until IS NULL FOR UPDATE;
 IF prev.id IS NOT NULL AND (prev.council_id,prev.portfolio_id,prev.source) IS NOT DISTINCT FROM
    (h->>'council',h->>'portfolio',h->>'source') THEN RETURN; END IF;
 stamp:=greatest(clock_timestamp(),prev.valid_from+interval '1 microsecond');
 IF prev.id IS NOT NULL THEN UPDATE wb_work_homes SET valid_until=stamp WHERE id=prev.id; END IF;
 IF h IS NOT NULL THEN
   INSERT INTO wb_work_homes(item_id,council_id,portfolio_id,source,valid_from)
   VALUES(p_item,h->>'council',h->>'portfolio',h->>'source',stamp);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.wb_record_home(text) FROM public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.wb_home_changed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE k text; changed text := CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
BEGIN
 FOR k IN WITH RECURSIVE affected(id) AS (
   SELECT changed WHERE TG_TABLE_NAME='wb_items'
   UNION SELECT i.id FROM wb_items i WHERE
     (TG_TABLE_NAME='wb_concepts' AND i.parent_id=changed) OR
     (TG_TABLE_NAME='wb_portfolios' AND (i.portfolio_override_id=changed OR i.parent_id IN (SELECT id FROM wb_concepts WHERE portfolio_id=changed)))
   UNION SELECT i.id FROM wb_items i JOIN affected a ON i.parent_item_id=a.id OR i.parent_id=a.id
 ) SELECT id FROM affected ORDER BY id LOOP
   PERFORM wb_record_home(k);
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.wb_home_changed() FROM public,anon,authenticated;
DROP TRIGGER IF EXISTS wb_home_changed ON public.wb_items;
CREATE TRIGGER wb_home_changed AFTER INSERT OR DELETE OR UPDATE OF parent_id,parent_item_id,portfolio_override_id,entity_type,status,deleted_at,is_active
 ON public.wb_items FOR EACH ROW EXECUTE FUNCTION public.wb_home_changed();
DROP TRIGGER IF EXISTS wb_home_changed ON public.wb_concepts;
CREATE TRIGGER wb_home_changed AFTER INSERT OR DELETE OR UPDATE OF council_id,portfolio_id,status,deleted_at,is_active
 ON public.wb_concepts FOR EACH ROW EXECUTE FUNCTION public.wb_home_changed();
DROP TRIGGER IF EXISTS wb_home_changed ON public.wb_portfolios;
CREATE TRIGGER wb_home_changed AFTER INSERT OR DELETE OR UPDATE OF council_id,status,deleted_at,is_active
 ON public.wb_portfolios FOR EACH ROW EXECUTE FUNCTION public.wb_home_changed();
DO $$ DECLARE k text; BEGIN
 FOR k IN SELECT id FROM public.wb_items ORDER BY id LOOP PERFORM public.wb_record_home(k); END LOOP;
END $$;

-- قيود إضافية تحفظ القيود السابقة، ومنها حق مدير المشروع وحدود الحقول.
CREATE OR REPLACE FUNCTION public.wb_home_allowed(i public.wb_items, writing boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cid text;
BEGIN
 IF wb_current_role()='owner' THEN RETURN true; END IF;
 cid:=wb_resolve_home(i)->>'council';
 RETURN cid IS NOT NULL AND wb_can_see_council(cid) AND (NOT writing OR wb_council_can_write(cid) OR wb_is_item_pm(i.id));
END $$;
REVOKE ALL ON FUNCTION public.wb_home_allowed(public.wb_items,boolean) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.wb_home_allowed(public.wb_items,boolean) TO authenticated;
DROP POLICY IF EXISTS wb_home_scope ON public.wb_items;
CREATE POLICY wb_home_scope ON public.wb_items AS RESTRICTIVE FOR ALL TO authenticated
 USING (public.wb_home_allowed(wb_items,false)) WITH CHECK (public.wb_home_allowed(wb_items,true));
DROP POLICY IF EXISTS wb_home_update ON public.wb_items;
CREATE POLICY wb_home_update ON public.wb_items AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.wb_home_allowed(wb_items,true));
DROP POLICY IF EXISTS wb_home_delete ON public.wb_items;
CREATE POLICY wb_home_delete ON public.wb_items AS RESTRICTIVE FOR DELETE TO authenticated
 USING (public.wb_current_role()='owner' OR (public.wb_item_council(id) IS NOT NULL AND public.wb_council_can_write(public.wb_item_council(id))));

-- إعادة تقييم طرفي الرابط حتى بعد نقل الهدف. لا تعتمد على الختم القديم أو على معرّف من المتصفح.
CREATE OR REPLACE FUNCTION public.wb_link_allowed(src text, kind text, target text, writing boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cid text := wb_item_council(src); dest text;
BEGIN
 IF cid IS NULL OR NOT coalesce(wb_can_see_council(cid),false) OR (writing AND NOT coalesce(wb_council_can_write(cid),false)) THEN RETURN false; END IF;
 IF kind='item' THEN dest:=wb_item_council(target);
 ELSIF kind='concept' THEN
  SELECT coalesce(p.council_id,c.council_id) INTO dest FROM wb_concepts c LEFT JOIN wb_portfolios p ON p.id=c.portfolio_id WHERE c.id=target;
 ELSE dest:=wb_item_link_target_council(kind,target); END IF;
 RETURN dest IS NOT NULL AND wb_can_see_council(dest);
EXCEPTION WHEN foreign_key_violation THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.wb_link_allowed(text,text,text,boolean) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.wb_link_allowed(text,text,text,boolean) TO authenticated;
DROP POLICY IF EXISTS wb_link_scope ON public.wb_item_links;
CREATE POLICY wb_link_scope ON public.wb_item_links AS RESTRICTIVE FOR ALL TO authenticated
 USING (public.wb_link_allowed(item_id,target_kind,target_id,false))
 WITH CHECK (public.wb_link_allowed(item_id,target_kind,target_id,true));
DROP POLICY IF EXISTS wb_link_update ON public.wb_item_links;
CREATE POLICY wb_link_update ON public.wb_item_links AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.wb_link_allowed(item_id,target_kind,target_id,true));

CREATE OR REPLACE FUNCTION public.wb_home_finance_allowed(p_item text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cid text := wb_item_council(p_item);
BEGIN
 IF wb_current_role()='owner' THEN RETURN true; END IF;
 IF cid IS NULL OR NOT coalesce(wb_can_see_council(cid),false) THEN RETURN false; END IF;
 IF wb_caps_enforced() THEN RETURN wb_has_cap_for(auth.uid(),'council',cid,'finance.read'); END IF;
 RETURN wb_has_finance();
END $$;
REVOKE ALL ON FUNCTION public.wb_home_finance_allowed(text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.wb_home_finance_allowed(text) TO authenticated;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['wb_item_finance','wb_fin_snapshot','wb_fin_history'] LOOP
   IF to_regclass('public.'||t) IS NOT NULL THEN
    EXECUTE format('DROP POLICY IF EXISTS wb_home_finance ON public.%I',t);
    EXECUTE format('CREATE POLICY wb_home_finance ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.wb_home_finance_allowed(item_id)) WITH CHECK (public.wb_home_finance_allowed(item_id))',t);
   END IF;
 END LOOP;
END $$;
COMMIT;
