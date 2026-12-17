/* v6_109 في PostgreSQL قابل للتخلص منه (PGlite)، بلا اتصال بالمنصة:
   التكرار الآمن، فرادة الرمز بين الأعمال الحية، مستهدف بلا رقم لا يكون إلا «يُحدَّد»،
   وحذف المزروع وحده للمالك. التشغيل: node tests/sql/plan-deck.mjs */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(process.env.PGLITE_ROOT ? process.env.PGLITE_ROOT + '/package.json' : import.meta.url);
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite();
const sql = name => readFile(new URL('../../supabase/migrations/v6_' + name + '.sql', import.meta.url), 'utf8');
const one = async s => (await db.query(s)).rows[0];
const count = async t => Number((await one('select count(*) n from ' + t)).n);
const role = r => db.exec("reset role;set test.actor='" + r + "'; set role authenticated;");
const denied = async (s, code) => assert.rejects(db.exec(s), e => e.code === code);
try {
  await db.exec(`
    create role anon; create role authenticated;
    create function wb_current_role() returns text language sql as $$ select current_setting('test.actor',true) $$;
    create function wb_can_read() returns boolean language sql as $$ select wb_current_role() in ('owner','viewer') $$;
    create function wb_can_see_council(cid text) returns boolean language sql as $$ select true $$;
    create function wb_can_see_org(oid text) returns boolean language sql as $$ select true $$;
    create table wb_orgs(id text primary key);
    create table wb_councils(id text primary key);
    create table wb_portfolios(id text primary key, council_id text);
    create table wb_individuals(id text primary key);
    create table wb_items(id text primary key, is_active boolean default true, deleted_at timestamptz);
    create table wb_brands(id text primary key, name text);
    grant select on wb_orgs, wb_councils, wb_portfolios, wb_items to authenticated;
    insert into wb_orgs values ('o'); insert into wb_individuals values ('ind');
    insert into wb_items(id) values ('a'),('b'),('c'); insert into wb_brands values ('br','علامة');`);
  await db.exec(await sql('108_annual_plans'));
  await db.exec("insert into wb_annual_plans(id,year,org_id,purpose) values ('old',2027,'o','قائمة'); insert into wb_annual_targets(id,year,plan_id,title,unit,goal) values ('t_old',2027,'old','قديم','و',3);");
  await db.exec(await sql('109_plan_deck'));
  await db.exec(await sql('109_plan_deck'));   /* آمن للتكرار */
  assert.equal((await one("select state, sort_order from wb_annual_targets where id='t_old'")).sort_order, 0);

  /* الرمز: الصيغة والفرادة بلا اعتبار الحالة، والمحذوف والمعطّل لا يحجزان الرمز */
  await db.exec("update wb_items set ref_code='P1' where id='a'");
  await denied("update wb_items set ref_code='p1' where id='b'", '23505');
  await denied("update wb_items set ref_code='bad code' where id='b'", '23514');
  await db.exec("update wb_items set deleted_at=now() where id='a'; update wb_items set ref_code='P1' where id='b';");
  await db.exec("update wb_items set is_active=false where id='b'; update wb_items set ref_code='P1' where id='c';");

  /* المستهدف: بلا رقم فقط مع «يُحدَّد»، والحالة من القائمة */
  await db.exec("insert into wb_annual_targets(id,year,plan_id,title,unit,goal,state,import_batch) values ('t1',2027,'old','الأيتام','يتيم',null,'tbd','seed_x'),('t2',2027,'old','التوسع','دولة',5,'approved','seed_x')");
  await denied("insert into wb_annual_targets(id,year,plan_id,title,unit,goal,state) values ('t3',2027,'old','س','و',null,'proposed')", '23514');
  await denied("insert into wb_annual_targets(id,year,plan_id,title,unit,goal) values ('t4',2027,'old','س','و',null)", '23514');
  await denied("insert into wb_annual_targets(id,year,plan_id,title,unit,goal,state) values ('t5',2027,'old','س','و',1,'x')", '23514');

  /* بطاقة العلامة: المالك بمعرّف الفرد، وحذف الفرد يفرّغه */
  await db.exec("update wb_brands set vision='رؤية', owner_individual_id='ind' where id='br'");
  await denied("update wb_brands set owner_individual_id='none' where id='br'", '23503');
  await denied("update wb_brands set vision=repeat('x',601) where id='br'", '23514');

  /* الحذف: للمالك، وللمزروع وحده */
  await role('viewer');
  await db.exec("delete from wb_annual_targets where id='t1'");
  await db.exec('reset role');
  assert.equal(await count('wb_annual_targets'), 3);
  await role('owner');
  await db.exec("delete from wb_annual_targets where id in ('t1','t_old')");
  await db.exec("delete from wb_annual_plans where id='old'").catch(() => {});
  await db.exec('reset role');
  assert.equal(await count('wb_annual_targets'), 2);   /* t_old (غير مزروع) وt2 باقيان */
  assert.equal(await count('wb_annual_plans'), 1);     /* الخطة غير المزروعة لا تُحذف */
  console.log('v6_109: التكرار، الرمز، حالة المستهدف، بطاقة العلامة، وحذف المزروع وحده — سليم.');
} finally { await db.close(); }
