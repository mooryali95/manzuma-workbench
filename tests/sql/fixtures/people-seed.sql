-- بذرة فحص v6_115 (tests/sql/people-sharing.mjs). 1 مالك · 2 محرر · 3 مساهم · 4 مشاهد · 5 محرر مجلس آخر · 6 معلّق · 7 مشاهد له فرد مرتبط · 8 محرر المجلسين. لا تُشغَّل على المنصة.
insert into auth.users(id,email) select ('00000000-0000-0000-0000-00000000000'||n)::uuid, 'u'||n||'@x' from generate_series(1,9) n;
alter table wb_user_roles disable trigger user;
delete from wb_user_roles;
insert into wb_user_roles(user_id,email,role,all_councils) select ('00000000-0000-0000-0000-00000000000'||n)::uuid,'u'||n||'@x',r,n=1 from (values (1,'owner'),(2,'editor'),(3,'contributor'),(4,'viewer'),(5,'editor'),(6,'pending'),(7,'viewer'),(8,'editor')) v(n,r);
alter table wb_user_roles enable trigger user;
insert into wb_orgs(id,name_ar) values('oa','كيان أ'),('ob','كيان سري ب');
insert into wb_councils(id,name_ar,org_id) values('a','مجلس أ','oa'),('a2','مجلس أ2','oa'),('b','مجلس سري ب','ob');
insert into wb_council_access(user_id,council_id,role) values
 ('00000000-0000-0000-0000-000000000002','a',null),('00000000-0000-0000-0000-000000000003','a',null),('00000000-0000-0000-0000-000000000004','a',null),
 ('00000000-0000-0000-0000-000000000005','b',null),('00000000-0000-0000-0000-000000000006','a',null),
 ('00000000-0000-0000-0000-000000000008','a',null),('00000000-0000-0000-0000-000000000008','b',null);
insert into wb_portfolios(id,name_ar,council_id) values('pa','محفظة أ','a'),('pb','محفظة ب','b');
insert into wb_concepts(id,name,portfolio_id,council_id) values('ca','مفهوم أ','pa','a'),('cb','مفهوم ب','pb','b');
insert into wb_items(id,name,entity_type,parent_id) values('wa','منتج أ','منتج','ca'),('wa2','منتج أ2','منتج','ca'),('wb','منتج سري ب','منتج','cb');
insert into wb_project_phases(id,item_id,name_ar) values('pha','wa','م1'),('phb','wb','م');
insert into wb_individuals(id,name_ar) values('p','سالم'),('q','سارة'),('x','خارجي'),('old','قديم'),('gone','أزيل');
insert into wb_council_seats(id,council_id,seat_no,individual_id,status) values('s9','a',5,'old','confirmed'),('s8','b',5,'x','confirmed'),('s7','a2',5,'gone','confirmed');
insert into wb_resource_orgs(id,org_id,individual_id,affiliation) values('rx','ob','x','external');
insert into wb_resource_orgs(id,org_id,individual_id,affiliation,deleted_at) values('rg','oa','gone','external',now()-interval '3 days');
insert into wb_tasks(id,owner_id,title,link_level,link_id,assignee_individual_id) values('legacy','00000000-0000-0000-0000-000000000003','قديمة خاصة','item','wa','p');
create schema t; grant usage on schema t to public;
create function t.as(n int) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims',case when n>0 then '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000'||n||'"}' else '' end,false); end $$;
create table t.r(k text,ok boolean,detail text); grant all on t.r to public;
-- run stmt as user n / role; returns rows or error
create function t.x(n int, q text, r text default 'authenticated') returns text language plpgsql as $$ declare c bigint; begin
 perform t.as(n); execute 'set local role '||r;
 begin execute q; get diagnostics c=row_count; exception when others then reset role; return sqlstate||' '||sqlerrm; end; reset role; return c||' rows'; end $$;
create function t.q(n int, q text, r text default 'authenticated') returns text language plpgsql as $$ declare c text; begin
 perform t.as(n); execute 'set local role '||r;
 begin execute 'select string_agg(z::text,'' ; '') from ('||q||') z' into c; exception when others then reset role; return sqlstate||' '||sqlerrm; end; reset role; return coalesce(c,'-'); end $$;
