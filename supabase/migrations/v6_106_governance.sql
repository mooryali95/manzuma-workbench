-- علاقات التنظيم والدورات. لا تمنح أي علاقة وصولاً جديداً.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE IF NOT EXISTS public.wb_resource_orgs (
 id text PRIMARY KEY, org_id text NOT NULL REFERENCES public.wb_orgs(id),
 individual_id text NOT NULL REFERENCES public.wb_individuals(id),
 affiliation text NOT NULL CHECK(affiliation IN ('internal','external')),
 capacity smallint CHECK(capacity BETWEEN 0 AND 999),
 deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_resource_org_pair ON public.wb_resource_orgs(org_id, individual_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.wb_council_orgs (
 id text PRIMARY KEY, org_id text NOT NULL REFERENCES public.wb_orgs(id),
 council_id text NOT NULL REFERENCES public.wb_councils(id),
 role text NOT NULL CHECK(role IN ('oversight','advisory','founding','trustees')),
 valid_from date NOT NULL DEFAULT CURRENT_DATE, valid_until date, CHECK(valid_until > valid_from),
 source text NOT NULL DEFAULT 'manual', deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='wb_council_org_period' AND conrelid='public.wb_council_orgs'::regclass) THEN
  ALTER TABLE public.wb_council_orgs ADD CONSTRAINT wb_council_org_period EXCLUDE USING gist
   (org_id WITH =,council_id WITH =,role WITH =,daterange(valid_from,valid_until,'[)') WITH &&) WHERE (deleted_at IS NULL);
 END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.wb_council_terms (
 id text PRIMARY KEY, council_id text NOT NULL REFERENCES public.wb_councils(id),
 state text NOT NULL DEFAULT 'planned' CHECK(state IN ('planned','active','closed')),
 starts_on date, ends_on date, seat_count smallint NOT NULL DEFAULT 6 CHECK(seat_count BETWEEN 1 AND 30),
 delegation text CHECK(length(delegation)<=500), roster jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 CHECK((state='closed' AND ends_on IS NOT NULL AND roster IS NOT NULL AND jsonb_typeof(roster)='array' AND (starts_on IS NULL OR starts_on < ends_on))
    OR (state<>'closed' AND starts_on IS NOT NULL AND ends_on IS NULL AND roster IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_term_unique ON public.wb_council_terms(council_id,state)
 WHERE state IN ('planned','active') AND deleted_at IS NULL;

ALTER TABLE public.wb_tasks ADD COLUMN IF NOT EXISTS assignee_individual_id text REFERENCES public.wb_individuals(id) ON DELETE SET NULL;
ALTER TABLE public.wb_tasks ADD COLUMN IF NOT EXISTS seat_gap_id text REFERENCES public.wb_councils(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS wb_seat_gap_open ON public.wb_tasks(owner_id, seat_gap_id) WHERE seat_gap_id IS NOT NULL AND NOT done;
ALTER TABLE public.wb_item_links ADD COLUMN IF NOT EXISTS valid_from date;
ALTER TABLE public.wb_item_links ADD COLUMN IF NOT EXISTS valid_until date;
ALTER TABLE public.wb_item_links ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'legacy';
ALTER TABLE public.wb_item_links DROP CONSTRAINT IF EXISTS wb_item_link_window;
ALTER TABLE public.wb_item_links ADD CONSTRAINT wb_item_link_window CHECK(valid_until > valid_from);
UPDATE public.wb_item_links SET valid_from = (created_at AT TIME ZONE 'Asia/Riyadh')::date WHERE valid_from IS NULL;
ALTER TABLE public.wb_item_links ALTER COLUMN valid_from SET DEFAULT ((now() AT TIME ZONE 'Asia/Riyadh')::date);
ALTER TABLE public.wb_item_links ALTER COLUMN source SET DEFAULT 'manual';
-- السماح بتجدد علاقة انتهت من دون الكتابة فوق سجلها.
DROP INDEX IF EXISTS public.wb_item_links_uniq;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='wb_link_period' AND conrelid='public.wb_item_links'::regclass) THEN
  ALTER TABLE public.wb_item_links ADD CONSTRAINT wb_link_period EXCLUDE USING gist
   (item_id WITH =,target_kind WITH =,target_id WITH =,role WITH =,daterange(valid_from,valid_until,'[)') WITH &&) WHERE (deleted_at IS NULL);
 END IF;
END $$;

ALTER TABLE public.wb_resource_orgs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_council_orgs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wb_council_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wb_resource_orgs,public.wb_council_orgs,public.wb_council_terms FROM public,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.wb_resource_orgs,public.wb_council_orgs,public.wb_council_terms TO authenticated;
DROP POLICY IF EXISTS wb_resource_org_read ON public.wb_resource_orgs;
CREATE POLICY wb_resource_org_read ON public.wb_resource_orgs FOR SELECT TO authenticated
 USING (public.wb_can_read() AND public.wb_can_see_org(org_id) AND EXISTS (SELECT 1 FROM public.wb_individuals i WHERE i.id=individual_id));
DROP POLICY IF EXISTS wb_resource_org_edit ON public.wb_resource_orgs;
CREATE POLICY wb_resource_org_edit ON public.wb_resource_orgs FOR ALL TO authenticated
 USING (public.wb_current_role()='owner') WITH CHECK (public.wb_current_role()='owner');
DROP POLICY IF EXISTS wb_council_org_read ON public.wb_council_orgs;
CREATE POLICY wb_council_org_read ON public.wb_council_orgs FOR SELECT TO authenticated
 USING (public.wb_can_read() AND public.wb_can_see_org(org_id) AND public.wb_can_see_council(council_id));
DROP POLICY IF EXISTS wb_council_org_edit ON public.wb_council_orgs;
CREATE POLICY wb_council_org_edit ON public.wb_council_orgs FOR ALL TO authenticated
 USING (public.wb_current_role()='owner') WITH CHECK (public.wb_current_role()='owner');
DROP POLICY IF EXISTS wb_term_read ON public.wb_council_terms;
CREATE POLICY wb_term_read ON public.wb_council_terms FOR SELECT TO authenticated
 USING (public.wb_can_read() AND public.wb_can_see_council(council_id));
DROP POLICY IF EXISTS wb_term_edit ON public.wb_council_terms;
CREATE POLICY wb_term_edit ON public.wb_council_terms FOR ALL TO authenticated
 USING (public.wb_current_role()='owner' AND state='planned')
 WITH CHECK (public.wb_current_role()='owner' AND state='planned' AND starts_on >= (now() AT TIME ZONE 'Asia/Riyadh')::date);

-- حجز المجلس أولاً. لا تغيير على صلاحياته أو على وضع أي فرد.
CREATE OR REPLACE FUNCTION public.wb_start_term(p_term text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE t wb_council_terms; c wb_councils; d date := (now() AT TIME ZONE 'Asia/Riyadh')::date; snapshot jsonb;
BEGIN
 IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'البدء للمالك وحده' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM wb_councils WHERE id=(SELECT council_id FROM wb_council_terms WHERE id=p_term) AND deleted_at IS NULL FOR UPDATE;
 SELECT * INTO t FROM wb_council_terms WHERE id=p_term AND council_id=c.id AND deleted_at IS NULL AND state='planned' FOR UPDATE;
 IF t.id IS NULL OR t.starts_on>d OR EXISTS (SELECT 1 FROM wb_council_terms WHERE council_id=c.id AND state='active' AND starts_on>=d)
 THEN RAISE EXCEPTION 'تعذّر بدء الدورة في هذا التاريخ'; END IF;
 PERFORM 1 FROM wb_council_seats WHERE council_id=c.id AND deleted_at IS NULL FOR UPDATE;
 SELECT coalesce(jsonb_agg(jsonb_build_object('seat_no',seat_no,'title',title,'status',status,'individual_id',individual_id) ORDER BY seat_no),'[]')
 INTO snapshot FROM wb_council_seats WHERE council_id=c.id AND deleted_at IS NULL;
 UPDATE wb_council_terms SET state='closed', ends_on=d, seat_count=c.seat_count, roster=snapshot WHERE council_id=c.id AND state='active' AND deleted_at IS NULL;
 IF NOT FOUND THEN
   INSERT INTO wb_council_terms(id,council_id,state,ends_on,seat_count,roster) VALUES(gen_random_uuid()::text,c.id,'closed',d,c.seat_count,snapshot);
 END IF;
 UPDATE wb_council_seats SET deleted_at=now() WHERE council_id=c.id AND deleted_at IS NULL;
 UPDATE wb_councils SET seat_count=t.seat_count WHERE id=c.id;
 UPDATE wb_council_terms SET state='active',starts_on=d WHERE id=p_term;
END $$;
REVOKE ALL ON FUNCTION public.wb_start_term(text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.wb_start_term(text) TO authenticated;

-- مهام المتابعة شخصية. يُغلق كل طلب مفتوح لنفس المجلس عند سد آخر فجوة.
CREATE OR REPLACE FUNCTION public.wb_finish_seat_gap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cid text;
BEGIN
 IF TG_TABLE_NAME='wb_councils' THEN cid:=NEW.id; ELSE cid:=NEW.council_id; END IF;
 IF EXISTS(SELECT 1 FROM wb_tasks WHERE seat_gap_id=cid AND NOT done) AND EXISTS(
   SELECT 1 FROM wb_councils c WHERE c.id=cid AND c.seat_count=(SELECT count(*) FROM wb_council_seats s
    JOIN wb_individuals i ON i.id=s.individual_id AND i.deleted_at IS NULL
    WHERE s.council_id=cid AND s.deleted_at IS NULL AND s.seat_no<=c.seat_count AND s.status='confirmed'))
 THEN UPDATE wb_tasks SET done=true,done_at=now(),updated_at=now() WHERE seat_gap_id=cid AND NOT done; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wb_finish_seat_gap() FROM public,anon,authenticated;
DROP TRIGGER IF EXISTS wb_finish_seat_gap ON public.wb_council_seats;
CREATE TRIGGER wb_finish_seat_gap AFTER INSERT OR UPDATE ON public.wb_council_seats FOR EACH ROW EXECUTE FUNCTION public.wb_finish_seat_gap();
DROP TRIGGER IF EXISTS wb_finish_count_gap ON public.wb_councils;
CREATE TRIGGER wb_finish_count_gap AFTER UPDATE OF seat_count ON public.wb_councils FOR EACH ROW EXECUTE FUNCTION public.wb_finish_seat_gap();

DO $$
DECLARE tbl text;
BEGIN
 IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime' AND NOT puballtables) THEN
  FOREACH tbl IN ARRAY ARRAY['wb_council_terms','wb_council_orgs','wb_resource_orgs'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=tbl)
   THEN EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',tbl); END IF;
  END LOOP;
 END IF;
END $$;
COMMIT;
