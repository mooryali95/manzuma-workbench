BEGIN;
CREATE TABLE IF NOT EXISTS public.wb_annual_plans (
 id text PRIMARY KEY, year integer NOT NULL CHECK(year BETWEEN 2000 AND 2100),
 org_id text REFERENCES public.wb_orgs(id), council_id text REFERENCES public.wb_councils(id),
 portfolio_id text REFERENCES public.wb_portfolios(id),
 purpose text NOT NULL CHECK(length(trim(purpose)) BETWEEN 1 AND 2000),
 CHECK(num_nonnulls(org_id,council_id,portfolio_id)<=1),
 UNIQUE(id,year)
);
CREATE UNIQUE INDEX IF NOT EXISTS wb_annual_scope ON public.wb_annual_plans
 (year, (CASE WHEN org_id IS NOT NULL THEN 'o:'||org_id WHEN council_id IS NOT NULL THEN 'c:'||council_id
 WHEN portfolio_id IS NOT NULL THEN 'p:'||portfolio_id ELSE 'all' END));
CREATE TABLE IF NOT EXISTS public.wb_annual_targets (
 id text PRIMARY KEY, year integer NOT NULL, plan_id text NOT NULL,
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 250),
 unit text NOT NULL CHECK(length(trim(unit)) BETWEEN 1 AND 60),
 goal numeric NOT NULL CHECK(goal>0 AND goal<'Infinity'::numeric),
 q1 numeric, q2 numeric, q3 numeric, q4 numeric,
 item_id text REFERENCES public.wb_items(id) ON DELETE SET NULL,
 FOREIGN KEY(plan_id,year) REFERENCES public.wb_annual_plans(id,year),
 UNIQUE(id,year)
);
CREATE TABLE IF NOT EXISTS public.wb_annual_links (
 id text PRIMARY KEY, year integer NOT NULL, plan_id text NOT NULL, target_id text NOT NULL,
 enabled boolean NOT NULL DEFAULT true,
 FOREIGN KEY(plan_id,year) REFERENCES public.wb_annual_plans(id,year),
 FOREIGN KEY(target_id,year) REFERENCES public.wb_annual_targets(id,year),
 UNIQUE(plan_id,target_id)
);
DO $$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['wb_annual_plans','wb_annual_targets','wb_annual_links'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('REVOKE ALL ON public.%I FROM public,anon,authenticated',tbl);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO authenticated',tbl);
  EXECUTE format('DROP POLICY IF EXISTS annual_owner ON public.%I',tbl);
  EXECUTE format('CREATE POLICY annual_owner ON public.%I FOR ALL TO authenticated USING (public.wb_current_role()=''owner'') WITH CHECK (public.wb_current_role()=''owner'')',tbl);
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime' AND NOT puballtables)
   AND NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=tbl)
  THEN EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',tbl); END IF;
 END LOOP;
END $$;
DROP POLICY IF EXISTS annual_read ON public.wb_annual_plans;
CREATE POLICY annual_read ON public.wb_annual_plans FOR SELECT TO authenticated USING (
 public.wb_can_read() AND (
 (org_id IS NOT NULL AND public.wb_can_see_org(org_id)) OR
 (council_id IS NOT NULL AND public.wb_can_see_council(council_id)) OR
 EXISTS(SELECT 1 FROM public.wb_portfolios p WHERE p.id=portfolio_id AND public.wb_can_see_council(p.council_id))
 ));
DROP POLICY IF EXISTS annual_read ON public.wb_annual_targets;
CREATE POLICY annual_read ON public.wb_annual_targets FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.wb_annual_plans p WHERE p.id=plan_id)
 AND (item_id IS NULL OR EXISTS(SELECT 1 FROM public.wb_items i WHERE i.id=item_id)));
DROP POLICY IF EXISTS annual_read ON public.wb_annual_links;
CREATE POLICY annual_read ON public.wb_annual_links FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.wb_annual_plans p WHERE p.id=plan_id)
 AND EXISTS(SELECT 1 FROM public.wb_annual_targets t WHERE t.id=target_id));
COMMIT;
