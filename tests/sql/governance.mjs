/* تشغيل اختبارات القيود في PostgreSQL قابل للتخلص منه، بلا أي اتصال بالمنصة. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { governanceSql } from '../../scripts/governance-bundle.mjs';
import { resolveHome } from '../../js/hierarchy-model.js';
const require = createRequire(process.env.PGLITE_ROOT ? process.env.PGLITE_ROOT + '/package.json' : import.meta.url);
const { PGlite } = require('@electric-sql/pglite');
const { btree_gist } = require('@electric-sql/pglite/contrib/btree_gist');
const db = new PGlite({ extensions: { btree_gist } });
const sql = name => readFile(new URL('../../supabase/migrations/v6_' + name + '.sql', import.meta.url), 'utf8');
const rows = async s => (await db.query(s)).rows;
const one = async s => (await rows(s))[0];
const count = async t => Number((await one('select count(*) n from ' + t)).n);
const role = r => db.exec("reset role;set test.actor='" + r + "'; set role authenticated;");
const denied = async (s, code = '42501') => assert.rejects(db.exec(s), e => e.code === code);
try {
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
    create function wb_current_role() returns text language sql as $$ select current_setting('test.actor',true) $$;
    create function wb_can_read() returns boolean language sql as $$ select wb_current_role() in ('owner','editor','viewer','outside') $$;
    create function wb_can_write() returns boolean language sql as $$ select wb_current_role() in ('owner','editor') $$;
    create function wb_can_see_council(cid text) returns boolean language sql as $$ select wb_current_role()='owner' or
       (wb_current_role() in ('editor','viewer') and cid='a') or (wb_current_role()='outside' and cid='b') $$;
    create function wb_can_see_org(oid text) returns boolean language sql as $$ select wb_can_see_council(oid) $$;
    create function wb_council_can_write(cid text) returns boolean language sql as $$ select wb_can_see_council(cid) and wb_can_write() $$;
    create function wb_caps_enforced() returns boolean language sql as $$ select true $$;
    create function wb_has_finance() returns boolean language sql as $$ select wb_current_role() in ('owner','editor') $$;
    create function wb_has_cap_for(uuid,text,text,text) returns boolean language sql as $$ select wb_current_role()='owner' $$;
    create function wb_is_item_pm(text) returns boolean language sql as $$ select false $$;
    create table wb_orgs(id text primary key);
    create table wb_councils(id text primary key,org_id text,deleted_at timestamptz);
    create table wb_portfolios(id text primary key,council_id text,status text default 'active',is_active boolean default true,deleted_at timestamptz);
    create table wb_concepts(id text primary key,portfolio_id text,council_id text,status text default 'active',is_active boolean default true,deleted_at timestamptz);
    create table wb_items(id text primary key,parent_id text,parent_item_id text,portfolio_override_id text,entity_type text,status text default 'active',is_active boolean default true,deleted_at timestamptz);
    create table wb_item_finance(item_id text primary key,budget numeric);
    create table wb_individuals(id text primary key, deleted_at timestamptz);
    create table wb_tasks(id text primary key,owner_id uuid default auth.uid(),done boolean default false,done_at timestamptz,updated_at timestamptz);
    create function wb_item_council(item_id text) returns text language sql as $$ select c.council_id from wb_items i join wb_concepts c on c.id=i.parent_id where i.id=$1 $$;
    alter table wb_items enable row level security;
    create policy base_read on wb_items for select to authenticated using(wb_can_read());
    create policy base_write on wb_items for all to authenticated using(wb_can_write()) with check(wb_can_write());
    alter table wb_item_finance enable row level security;
    create policy base_fin on wb_item_finance for select to authenticated using(wb_has_finance());
    grant select on all tables in schema public to authenticated;
    grant update,insert,delete on wb_items to authenticated;
    insert into wb_orgs values ('a'),('b');
    insert into wb_councils values ('a','a'),('b','b');
    insert into wb_individuals(id) values ('p'),('q');
    insert into wb_portfolios(id,council_id) values ('pa','a'),('pb','b');
    insert into wb_concepts(id,portfolio_id,council_id) values ('ca','pa','a'),('cb','pb','b');
    insert into wb_items(id,parent_id,parent_item_id,portfolio_override_id,entity_type) values
      ('w','ca',null,null,'مشروع'),('p','ca',null,'pb','منتج'),('child',null,'p',null,'مشروع'),
      ('orphan',null,null,null,'مشروع'),('nested',null,'child',null,'مشروع');
    insert into wb_item_finance values('w',20),('p',40);
  `);
  for (const m of ['99_item_links','99b_item_links_guard','100_council_seats']) await db.exec(await sql(m));
  // نفس حدود معاملة نشر التأسيس والخطط. لا كتابة دائمة هنا.
  const activation = await Promise.all(['106_governance','108_annual_plans'].map(async key =>
    (await sql(key)).split('BEGIN;')[1].split('COMMIT;')[0]));
  await db.exec("BEGIN; SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='30s'; "+activation.join('\n')+"\nNOTIFY pgrst, 'reload schema'; ROLLBACK;");
  assert.equal((await one("select to_regclass('public.wb_annual_plans') plans")).plans,null);
  await db.exec(governanceSql());
  assert.equal((await one("select to_regclass('public.wb_work_homes') homes")).homes, null);
  console.log('Dry run rolled back. No remaining schema changes.');
  const migrate = async () => { for (const m of ['106_governance','107_work_home']) await db.exec(await sql(m)); };
  const snapshot = () => rows('select * from wb_work_homes order by item_id');
  const legacy = await rows('select id, wb_item_council(id) council from wb_items');
  await db.exec(governanceSql({ apply:true }));
  const first = await snapshot();
  await migrate();
  assert.deepEqual(await snapshot(), first);
  assert.deepEqual(first.filter(r => !r.council_id).map(r => r.item_id), ['orphan']);
  const full = { products: await rows("select * from wb_items where entity_type='منتج'"), projects: await rows("select * from wb_items where entity_type='مشروع'"),
    concepts: await rows('select * from wb_concepts'), portfolios: await rows('select * from wb_portfolios') };
  for (const work of [...full.products,...full.projects]) {
    const h = resolveHome(work, full), recorded = first.find(r => r.item_id === work.id);
    assert.deepEqual([recorded.portfolio_id, recorded.council_id], [h.portfolioId, h.councilId]);
  }
  assert.deepEqual(first.filter(r => r.council_id !== legacy.find(l => l.id === r.item_id).council).map(r => r.item_id), ['child','nested','p']);
  console.log('Two migrations stable. Five homes match JS. Three legacy differences and one unresolved row.');
  await denied("insert into wb_work_homes(item_id,council_id,source,valid_from) values ('w','b','manual',now())",'23P01');
  await db.exec(await sql('108_annual_plans'));
  await db.exec(await sql('108_annual_plans'));
  await role('owner');
  await db.exec(`
    insert into wb_annual_plans(id,year,org_id,purpose) values ('o',2031,'a','A');
    insert into wb_annual_plans(id,year,portfolio_id,purpose) values ('p',2031,'pa','P'),('other',2032,'pa','P');
    insert into wb_annual_plans(id,year,council_id,purpose) values ('c',2031,'b','C');
    insert into wb_annual_targets(id,year,plan_id,title,unit,goal) values ('t',2031,'o','Test','unit',5);
    insert into wb_annual_links values ('link',2031,'p','t',true),('foreign',2031,'c','t',true);
    update wb_annual_targets set q1=0 where id='t';
  `);
  await denied("insert into wb_annual_links values ('bad',2032,'other','t',true)", '23503');
  await denied("insert into wb_annual_plans(id,year,org_id,purpose) values ('dup',2031,'a','test')",'23505');
  await role('outside');
  assert.equal(await count('wb_annual_plans'),1);
  assert.equal(await count('wb_annual_targets'),0);
  assert.equal(await count('wb_annual_links'),0);
  await role('viewer');
  assert.equal(await count('wb_annual_plans'),3);
  assert.equal(await count('wb_annual_links'),1);
  await denied("insert into wb_annual_plans(id,year,purpose) values ('bad',2031,'test')");
  await role('owner');
  console.log('Annual scopes, years, permissions and shared indicators passed.');
  await db.exec(`
    insert into wb_council_orgs(id,org_id,council_id,role) values ('relation','a','b','trustees');
    insert into wb_resource_orgs(id,individual_id,org_id,affiliation) values ('ra','p','a','internal'),('rb','p','b','external');
    insert into wb_item_links(id,item_id,target_kind,target_id,target_council_id,role) values ('link','w','council','b','a','shares');
    insert into wb_council_terms(id,council_id,starts_on,seat_count) values ('t','a',(now() at time zone 'Asia/Riyadh')::date,8);
  `);
  assert.equal(await count('wb_item_finance'), 2);
  assert.equal(await count('wb_item_links'), 1);
  assert.equal(await count('wb_council_orgs'), 1);
  await role('editor');
  assert.equal(await count('wb_items'), 1);
  assert.equal(await count('wb_item_links'), 0);
  assert.equal(await count('wb_item_finance'), 0);
  await denied("update wb_items set portfolio_override_id='pb' where id='w'");
  await denied("insert into wb_council_seats(id,council_id,seat_no) values ('x','b',1)");
  await denied("select wb_start_term('t')");
  await db.exec("insert into wb_council_seats(id,council_id,seat_no,individual_id,status) values ('s','a',1,'p','confirmed')");
  await role('viewer');
  assert.equal(await count('wb_item_finance'), 0);
  assert.equal(await count('wb_council_seats'), 1);
  assert.equal(await count('wb_council_orgs'), 0);
  assert.equal(await count('wb_resource_orgs'), 1);
  assert.equal(await count('wb_work_homes'), 0);
  await denied("insert into wb_resource_orgs(id,org_id,individual_id,affiliation) values ('bad','a','q','internal')");
  await denied("insert into wb_council_seats(id,council_id,seat_no) values ('x','a',2)");
  await role('outside');
  assert.equal(await count('wb_council_seats'), 0);
  assert.equal(await count('wb_council_terms'), 0);
  assert.equal(await count('wb_item_links'), 0);
  assert.equal(await count('wb_council_orgs'), 0);
  assert.equal((await one('select affiliation from wb_resource_orgs')).affiliation, 'external');
  assert.equal(await count('wb_items'), 3);
  console.log('Four roles passed. No implicit grants via governance or finance.');
  await db.exec("reset role;update wb_councils set seat_count=2 where id='a';insert into wb_tasks(id,seat_gap_id) values ('task','a');");
  await denied("insert into wb_tasks(id,seat_gap_id) values ('duplicate','a')",'23505');
  await db.exec("insert into wb_council_seats(id,council_id,seat_no,individual_id,status) values ('s2','a',2,'q','confirmed')");
  assert.equal((await one('select done from wb_tasks')).done,true);
  await role('owner');
  await db.exec("select wb_start_term('t')");
  const closed = await one("select * from wb_council_terms where state='closed'");
  assert.equal(closed.roster.length,2);
  assert.equal(closed.seat_count,2);
  assert.equal((await one("select seat_count from wb_councils where id='a'")).seat_count,8);
  await db.exec("update wb_council_terms set seat_count=3 where state='closed'");
  assert.deepEqual(await one("select * from wb_council_terms where state='closed'"),closed);
  await db.exec("update wb_items set portfolio_override_id=null where id='p'");
  assert.equal(await count("wb_work_homes where valid_until is not null"),3);
  assert.equal(await count("wb_work_homes where council_id='a' and valid_until is null"),4);
  await db.exec("reset role;update wb_portfolios set council_id='b' where id='pa'");
  assert.equal(await count("wb_work_homes where council_id='b' and valid_until is null"),4);
  console.log('Immutable terms, deduplicated gap, home transfers and non-overlap passed.');
} catch (e) { console.error(e.message,e.code,e.detail,e.where,e.position); process.exitCode=1; }
finally { await db.close(); }
