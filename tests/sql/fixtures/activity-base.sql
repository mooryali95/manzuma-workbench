-- قاعدة فحص «سجل المنصة» (tests/sql/activity-log.mjs): بدائل Supabase والجداول السابقة للترحيلات. لا تُشغَّل على المنصة.
DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticator LOGIN NOINHERIT; GRANT anon,authenticated,service_role TO authenticator; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon,authenticated,service_role;
GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role; CREATE SCHEMA extensions; CREATE SCHEMA cron; CREATE SCHEMA net; CREATE SCHEMA vault;
CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub'))::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role')) $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ select '{}'::jsonb $$;
CREATE TABLE cron.job(jobid bigserial, jobname text, schedule text, command text);
CREATE FUNCTION cron.schedule(a text,b text,c text) RETURNS bigint LANGUAGE sql AS $$ insert into cron.job(jobname,schedule,command) values(a,b,c) returning jobid $$;
CREATE FUNCTION cron.unschedule(a text) RETURNS boolean LANGUAGE sql AS $$ delete from cron.job where jobname=a; select true $$;
CREATE FUNCTION net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', timeout_milliseconds int default 1) RETURNS bigint LANGUAGE sql AS $$ select 1::bigint $$;
CREATE TABLE vault.decrypted_secrets(name text, decrypted_secret text);
CREATE TABLE vault.secrets(name text, id uuid default gen_random_uuid());
CREATE FUNCTION vault.create_secret(a text,b text) RETURNS uuid LANGUAGE sql AS $$ insert into vault.secrets(name) values(b) returning id $$;
CREATE PUBLICATION supabase_realtime;
CREATE TABLE bot_entities(id bigserial primary key, name text, entity_type text, source_list_id text, is_active boolean default true);
CREATE TABLE pm_snapshots(id bigserial primary key, data jsonb, saved_at timestamptz);
CREATE TABLE wb_user_roles(user_id uuid primary key references auth.users(id) on delete cascade, email text, role text not null default 'pending', allowed_views jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
CREATE FUNCTION wb_current_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ select role from wb_user_roles where user_id=auth.uid() $$;
CREATE FUNCTION wb_can_read() RETURNS boolean LANGUAGE sql STABLE AS $$ select coalesce(wb_current_role() in ('owner','editor','viewer','contributor'),false) $$;
CREATE FUNCTION wb_can_write() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT wb_current_role() IN ('owner','editor'); $$;
CREATE FUNCTION wb_is_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ select coalesce(wb_current_role() = 'owner',false) $$;
CREATE TABLE wb_portfolios(id text primary key default gen_random_uuid()::text, is_active boolean default true, name text, name_ar text, description text, color text, created_at timestamptz default now(), updated_at timestamptz default now());
CREATE TABLE wb_individuals(id text primary key default gen_random_uuid()::text, name text, name_ar text, title text, email text, phone text, sort_order int, is_active boolean default true, created_at timestamptz default now(), updated_at timestamptz default now());
CREATE TABLE wb_entities(id text primary key default gen_random_uuid()::text, name text, name_ar text, sort_order int, is_active boolean default true, created_at timestamptz default now(), updated_at timestamptz default now());
CREATE TABLE wb_audit_log(id bigserial primary key, action text, entity_type text, entity_id text, before_data jsonb, after_data jsonb, summary_ar text, actor text, created_at timestamptz default now());
CREATE TABLE wb_baselines(id text primary key, name text, description text, snapshot_data jsonb, created_at timestamptz default now());
CREATE TABLE wb_proposals(id text primary key default gen_random_uuid()::text, proposer_id uuid, op text, table_name text, payload jsonb, status text default 'pending', created_at timestamptz default now());
CREATE TABLE maturity_history(id bigserial primary key, parent_type text, parent_id text);
CREATE SCHEMA storage; CREATE TABLE storage.buckets(id text primary key,name text,public boolean); CREATE TABLE storage.objects(id uuid,bucket_id text,name text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

CREATE TABLE wb_concepts (
  id            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name          TEXT NOT NULL,
  description   TEXT,
  portfolio_id  TEXT REFERENCES wb_portfolios(id) ON DELETE SET NULL,
  linked_bot_entity_id BIGINT REFERENCES bot_entities(id) ON DELETE SET NULL,
  sort_order    INT DEFAULT 0,
  is_active     BOOLEAN DEFAULT true NOT NULL,   -- soft delete
  created_at    TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at    TIMESTAMPTZ DEFAULT now() NOT NULL
);
CREATE INDEX idx_wb_concepts_portfolio ON wb_concepts(portfolio_id);

-- ─── Formations (التشكيلات) ──────────────────────────────────────
CREATE TABLE wb_formations (
  id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  concept_id  TEXT REFERENCES wb_concepts(id) ON DELETE CASCADE,
  name_ar     TEXT NOT NULL,
  sort_order  INT DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at  TIMESTAMPTZ DEFAULT now() NOT NULL
);
CREATE INDEX idx_wb_formations_concept ON wb_formations(concept_id);

CREATE TABLE wb_formation_members (
  formation_id   TEXT REFERENCES wb_formations(id) ON DELETE CASCADE,
  individual_id  TEXT REFERENCES wb_individuals(id) ON DELETE CASCADE,
  created_at     TIMESTAMPTZ DEFAULT now() NOT NULL,
  PRIMARY KEY (formation_id, individual_id)
);
CREATE TABLE wb_formation_entities (
  formation_id  TEXT REFERENCES wb_formations(id) ON DELETE CASCADE,
  entity_id     TEXT REFERENCES wb_entities(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ DEFAULT now() NOT NULL,
  PRIMARY KEY (formation_id, entity_id)
);

-- ─── Items (منتج · مبادرة · مشروع) — one table, typed ────────────
CREATE TABLE wb_items (
  id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  parent_id       TEXT REFERENCES wb_concepts(id) ON DELETE CASCADE,    -- المفهوم
  parent_item_id  TEXT REFERENCES wb_items(id) ON DELETE SET NULL,      -- المنتج الأم (للمشاريع)
  formation_id    TEXT REFERENCES wb_formations(id) ON DELETE SET NULL, -- التشكيل المنتِج
  entity_type     TEXT NOT NULL CHECK (entity_type IN ('منتج','مبادرة','مشروع')),
  name            TEXT NOT NULL,
  description     TEXT,
  owner           TEXT,
  linked_bot_entity_id BIGINT REFERENCES bot_entities(id) ON DELETE SET NULL,
  sort_order      INT DEFAULT 0,
  is_active       BOOLEAN DEFAULT true NOT NULL,   -- soft delete
  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at      TIMESTAMPTZ DEFAULT now() NOT NULL
);
CREATE INDEX idx_wb_items_parent    ON wb_items(parent_id);
CREATE INDEX idx_wb_items_formation ON wb_items(formation_id);
CREATE INDEX idx_wb_items_type      ON wb_items(entity_type);

-- ─── Phases (المراحل) — Gantt data ───────────────────────────────
CREATE TABLE wb_project_phases (
  id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id         TEXT REFERENCES wb_items(id) ON DELETE CASCADE,
  name_ar         TEXT NOT NULL,
  description_ar  TEXT,
  start_date      DATE,
  end_date        DATE,
  status          TEXT NOT NULL DEFAULT 'not_started'
                    CHECK (status IN ('not_started','in_progress','completed','blocked')),
  progress        INT DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  sort_order      INT DEFAULT 0,
  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at      TIMESTAMPTZ DEFAULT now() NOT NULL
);
CREATE INDEX idx_wb_phases_item ON wb_project_phases(item_id);

-- ─── Shared layer tables (created in v1, unchanged) ──────────────
ALTER TABLE wb_project_phases ADD COLUMN IF NOT EXISTS depends_on_phase_id text REFERENCES wb_project_phases(id) ON DELETE SET NULL; ALTER TABLE wb_items ADD COLUMN portfolio_override_id text REFERENCES wb_portfolios(id) ON DELETE SET NULL; ALTER TABLE wb_concepts ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_all ON wb_concepts FOR ALL TO authenticated USING (wb_can_read()) WITH CHECK (wb_can_write());
