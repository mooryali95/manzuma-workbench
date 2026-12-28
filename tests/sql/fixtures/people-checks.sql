-- فحوص v6_115: t.ok(الاسم، الناتج، المتوقع كنمط LIKE). ينفّذها tests/sql/people-sharing.mjs
create or replace function t.ok(n text, got text, want text) returns void language plpgsql as $$ begin
  insert into t.r values(n, coalesce(got,'∅') like want, got||'  want '||want); end $$;
create or replace function t.v(q text) returns text language plpgsql as $$ declare c text; begin execute q into c; return coalesce(c,'∅'); end $$;
-- accounts and contacts
select t.ok('owner links 7=p', t.x(1,$$insert into wb_person_accounts(individual_id,user_id) values('p','00000000-0000-0000-0000-000000000007')$$),'1 rows');
select t.ok('self-claim '||n, t.x(n,format($$insert into wb_person_accounts(individual_id,user_id) values('q','00000000-0000-0000-0000-00000000000%s')$$,n)),'42501%') from generate_series(2,8) n;
select t.ok('anon claim', t.x(0,$$insert into wb_person_accounts(individual_id,user_id) values('q','00000000-0000-0000-0000-000000000004')$$,'anon'),'42501%');
select t.ok('one account two people', t.x(1,$$insert into wb_person_accounts(individual_id,user_id) values('q','00000000-0000-0000-0000-000000000007')$$),'23505%');
select t.ok('contacts insert', t.x(1,$$insert into wb_person_contacts(individual_id,phone,email) values('p','0500','p@x'),('q','0501','q@x')$$),'2 rows');
select t.ok('contacts read '||n, t.q(n,$$select individual_id from wb_person_contacts order by 1$$), w) from (values(1,'(p) ; (q)'),(2,'-'),(3,'-'),(4,'-'),(5,'-'),(6,'-'),(7,'(p)'),(8,'-')) a(n,w);
select t.ok('contacts anon', t.q(0,$$select 1 from wb_person_contacts$$,'anon'),'42501%');
select t.ok('person edits own contact', t.x(7,$$update wb_person_contacts set phone='1'$$),'0 rows');
update wb_person_contacts set updated_at='2020-01-01' where individual_id='q';
select t.ok('owner edits contact', t.x(1,$$update wb_person_contacts set phone='0777' where individual_id='q'$$),'1 rows');
select t.ok('contact updated_at touched', t.v($$select (updated_at>now()-interval '1 hour')::text from wb_person_contacts where individual_id='q'$$),'true');
select t.ok('contact audit has no values', t.v($$select count(*)||' '||bool_or(coalesce(old_row::text,'')||new_row::text||coalesce(name,'') ~ '0777|050|@x') from wb_audit where table_name='wb_person_contacts'$$),'% false');
-- follow and tasks (writer = contributor 3)
select t.ok('editor follows wa->a', t.x(2,$$update wb_items set follow_council_id='a' where id='wa'$$),'1 rows');
select t.ok('legacy private', t.v($$select string_agg(t.q(n,'select id from wb_tasks where id=''legacy'''),'|' order by n) from generate_series(1,8) n$$),'-|-|(legacy)|-|-|-|-|-');
select t.ok('ins s1', t.x(3,$$insert into wb_tasks(id,title,link_level,link_id,follow_work,assignee_individual_id,share_person_id) values('s1','متابعة','item','wa',true,'p','p')$$),'1 rows');
select t.ok('ins s2', t.x(3,$$insert into wb_tasks(id,title,link_level,link_id,follow_council_id) values('s2','مجلس','item','wa','a')$$),'1 rows');
select t.ok('ins priv', t.x(3,$$insert into wb_tasks(id,title,link_level,link_id) values('priv','خاصة','item','wa')$$),'1 rows');
select t.ok('visible '||n, t.q(n,$$select id from wb_tasks order by id$$), w) from (values(1,'(s1) ; (s2)'),(2,'(s1) ; (s2)'),(3,'(legacy) ; (priv) ; (s1) ; (s2)'),(4,'-'),(5,'-'),(6,'-'),(7,'(s1)'),(8,'(s1) ; (s2)')) a(n,w);
select t.ok('share with unseen council', t.x(3,$$insert into wb_tasks(id,title,follow_council_id) values('z1','x','b')$$),'42501%');
select t.ok('share upd unseen council', t.x(3,$$update wb_tasks set follow_council_id='b' where id='s2'$$),'42501%');
select t.ok('phase of another work', t.x(3,$$insert into wb_tasks(id,title,link_level,link_id,phase_id) values('z3','x','item','wa','phb')$$),'23514%');
select t.ok('forged writer', t.x(2,$$insert into wb_tasks(id,title,owner_id) values('n1','h','00000000-0000-0000-0000-000000000003')$$),'42501%');
select t.ok('finisher '||n||' '||c, t.x(n,'update wb_tasks set '||c||$$ where id='s1'$$),'42501%') from (values(2),(7)) a(n),(values($$title='h'$$),($$owner_id=auth.uid()$$),($$assignee_individual_id='q'$$),($$share_person_id=null$$),($$share_person_id='q'$$),($$follow_council_id=null,follow_work=false$$),($$link_id='wa2'$$),($$history='[{"text":"h"}]',done=true$$),($$due_date=current_date$$),($$priority=1$$),($$alts='[]'$$)) b(c);
select t.ok('viewer4/other5 finish '||n, t.x(n,$$update wb_tasks set done=true where id='s1'$$),'0 rows') from (values(4),(5),(6)) a(n);
select t.ok('delete by '||n, t.x(n,$$delete from wb_tasks where id='s1'$$),'0 rows') from (values(1),(2),(7)) a(n);
select t.ok('assignee finishes', t.x(7,$$update wb_tasks set done=true,done_at='2000-01-01',is_new=true where id='s1'$$),'1 rows');
select t.ok('server time and line', t.v($$select done||' '||(done_at>now()-interval '1 hour')||' '||(history->-1->>'text') from wb_tasks where id='s1'$$),'true true الإنجاز: «سالم»');
select t.ok('editor reopens', t.x(2,$$update wb_tasks set done=false where id='s1'$$),'1 rows');
select t.ok('reopen line', t.v($$select done||' '||coalesce(done_at::text,'null')||' '||(history->-1->>'text') from wb_tasks where id='s1'$$),'false null إعادة الفتح: محرر المجلس المتابع');
-- members option
select t.ok('members opt by '||n, t.x(n,$$update wb_councils set members_see_tasks=true where id='a'$$),w) from (values(2,'42501%'),(4,'0 rows'),(1,'1 rows')) a(n,w);
select t.ok('viewer sees', t.q(4,$$select id from wb_tasks order by id$$),'(s1) ; (s2)');
select t.ok('viewer cannot finish', t.x(4,$$update wb_tasks set done=true where id='s2'$$),'0 rows');
select t.x(1,$$update wb_councils set members_see_tasks=false where id='a'$$);
-- share_person_id tied to the assignee
select t.ok('old client reassigns only the person', t.x(3,$$update wb_tasks set assignee_individual_id='q' where id='s1'$$),'1 rows');
select t.ok('share cleared', t.v($$select coalesce(share_person_id,'null') from wb_tasks where id='s1'$$),'null');
select t.ok('old person lost it', t.q(7,$$select id from wb_tasks$$),'-');
select t.ok('mismatched share is private', t.x(3,$$insert into wb_tasks(id,title,assignee_individual_id,share_person_id) values('mm','x','q','p')$$)||t.q(7,$$select id from wb_tasks$$),'1 rows-');
select t.ok('reassign and share', t.x(3,$$update wb_tasks set assignee_individual_id='p',share_person_id='p' where id='s1'$$)||t.q(7,$$select id from wb_tasks$$),'1 rows(s1)');
-- items follow guard
select t.ok('ed2 cannot use council b', t.x(2,$$update wb_items set follow_council_id='b' where id='wa'$$),'42501%');
select t.ok('ed2 cannot insert with b', t.x(2,$$insert into wb_items(id,name,entity_type,parent_id,follow_council_id) values('wz','x','منتج','ca','b')$$),'42501%');
select t.ok('client cannot write follow_prev_id', t.x(2,$$update wb_items set follow_prev_id='b' where id='wa'$$)||t.v($$select coalesce(follow_prev_id,'null') from wb_items where id='wa'$$),'1 rowsnull');
-- clear, undo, another council (finding 3)
select t.ok('clear', t.x(2,$$update wb_items set follow_council_id=null where id='wa'$$),'1 rows');
select t.ok('s1 private and waiting', t.v($$select coalesce(follow_council_id,'null')||' '||follow_work from wb_tasks where id='s1'$$),'null true');
select t.ok('editor lost s1, keeps s2', t.q(2,$$select id from wb_tasks order by id$$),'(s2)');
select t.ok('undo returns it', t.x(2,$$update wb_items set follow_council_id='a' where id='wa'$$)||t.v($$select follow_council_id||' '||follow_work from wb_tasks where id='s1'$$),'1 rowsa true');
select t.x(2,$$update wb_items set follow_council_id=null where id='wa'$$), t.x(3,$$update wb_tasks set title='راتب فلان سري' where id='s1'$$);
select t.ok('ed8 follows with b', t.x(8,$$update wb_items set follow_council_id='b' where id='wa'$$),'1 rows');
select t.ok('s1 stays private from b', t.q(5,$$select id from wb_tasks$$)||t.v($$select coalesce(follow_council_id,'null')||' '||follow_work from wb_tasks where id='s1'$$),'-null false');
select t.ok('back to a does not reshare', t.x(8,$$update wb_items set follow_council_id='a' where id='wa'$$)||t.v($$select coalesce(follow_council_id,'null') from wb_tasks where id='s1'$$),'1 rowsnull');
select t.ok('writer follows again', t.x(3,$$update wb_tasks set follow_work=true where id='s1'$$)||t.v($$select follow_council_id from wb_tasks where id='s1'$$),'1 rowsa');
select t.ok('direct a->b moves follow_work only', t.x(8,$$update wb_items set follow_council_id='b' where id='wa'$$)||t.v($$select string_agg(id||':'||coalesce(follow_council_id,'-'),' ' order by id) from wb_tasks where id in('s1','s2','priv','legacy')$$),'1 rowslegacy:- priv:- s1:b s2:a');
select t.x(8,$$update wb_items set follow_council_id='a' where id='wa'$$);
-- مهمة تنتظر عودة مجلسها: حذفها أو جعلها خاصة ثم «تراجع» لا يضيع انتظارها، ولا يفتحها لغيره
select t.x(3,$$insert into wb_tasks(id,title,link_level,link_id,follow_work) values('w1','x','item','wa',true),('w2','x','item','wa',true)$$), t.x(8,$$update wb_items set follow_council_id=null where id='wa'$$);
select t.x(3,$$delete from wb_tasks where id='w1'$$), t.x(3,$$insert into wb_tasks(id,title,link_level,link_id,follow_work) values('w1','x','item','wa',true)$$), t.x(3,$$update wb_tasks set follow_work=false where id='w2'$$), t.x(3,$$update wb_tasks set follow_work=true where id='w2'$$);
select t.ok('waiting survives undo, private meanwhile', t.v($$select string_agg(follow_work||':'||coalesce(follow_council_id,'-'),' ' order by id) from wb_tasks where id in('w1','w2')$$),'true:- true:-');
select t.x(8,$$update wb_items set follow_council_id='a' where id='wa'$$); select t.ok('its council returns', t.v($$select string_agg(follow_council_id,' ' order by id) from wb_tasks where id in('w1','w2')$$),'a a');
select t.x(8,$$update wb_items set follow_council_id=null where id='wa'$$), t.x(3,$$delete from wb_tasks where id='w1'$$), t.x(3,$$insert into wb_tasks(id,title,link_level,link_id,follow_work) values('w1','x','item','wa',true)$$), t.x(8,$$update wb_items set follow_council_id='b' where id='wa'$$);
select t.ok('another council does not get them', t.v($$select string_agg(follow_work||':'||coalesce(follow_council_id,'-'),' ' order by id) from wb_tasks where id in('w1','w2')$$),'false:- false:-');
select t.ok('no council ever: nothing to wait for', t.x(3,$$insert into wb_tasks(id,title,link_level,link_id,follow_work) values('w3','x','item','wa2',true)$$)||t.v($$select follow_work::text from wb_tasks where id='w3'$$),'1 rowsfalse');
delete from wb_tasks where id in('w1','w2','w3'); select t.x(8,$$update wb_items set follow_council_id='a' where id='wa'$$); select t.x(3,$$update wb_tasks set follow_work=true where id='s1'$$);
select t.ok('moving keeps council, drops phase', t.x(3,$$update wb_tasks set phase_id='pha' where id='s1'$$)||t.x(3,$$update wb_tasks set link_id='wa2' where id='s1'$$)||t.v($$select follow_council_id||' '||follow_work||' '||coalesce(phase_id,'null') from wb_tasks where id='s1'$$),'1 rows1 rowsa false null');
-- history/alts cleaning
select t.ok('ins with names', t.x(1,$$insert into wb_tasks(id,title,link_level,link_id,assignee_individual_id,history,alts) values('o1','x','item','wa','p','[{"text":"من اجتماع MI: سر","mi_meeting":"m1"},{"text":"من ورشة: خطة الاستحواذ","workshop":"w1"},{"text":"من سجل المخاطر: خطر","risk_id":"r1"},{"text":"نُقلت من «كيان سري» إلى «ب»","from":"org:org_سري","to":"item:wa","at":"x"},{"text":"أي شيء"}]','[{"level":"council","id":"b"}]')$$),'1 rows');
select t.ok('private keeps text', t.v($$select history::text||alts::text from wb_tasks where id='o1'$$),'%سر%خطة الاستحواذ%"b"%');
select t.x(1,$$update wb_tasks set share_person_id='p' where id='o1'$$);
select t.ok('shared is neutral, ids kept', t.q(7,$$select history,alts from wb_tasks where id='o1'$$),'%m1%w1%r1%');
select t.ok('no names left', t.v($$select (history::text like '%سر%' or history::text like '%الاستحواذ%' or history::text like '%خطر"%' or alts is not null)::text from wb_tasks where id='o1'$$),'false');
-- recurring
select t.ok('w1', t.x(3,$$insert into wb_tasks(id,title,recur,due_date,start_date,follow_council_id) values('w1','x','weekly',current_date-3,current_date-5,'a')$$)||t.x(2,$$update wb_tasks set done=true where id='w1'$$),'1 rows1 rows');
select t.ok('next made for the writer', t.v($$select owner_id||' '||due_date-(current_date-3)||' '||(due_date-start_date)||' '||follow_council_id from wb_tasks where id like 'w1~%'$$),'%03 7 2 a');
select t.ok('writer duplicate id', t.v($$select t.x(3,format('insert into wb_tasks(id,title) values(%L,''x'')',id)) from wb_tasks where id like 'w1~%'$$),'23505%');
select t.ok('reopen removes its own next', t.x(2,$$update wb_tasks set done=false where id='w1'$$)||t.v($$select count(*) from wb_tasks where id like 'w1~%'$$),'1 rows0');
select t.x(2,$$update wb_tasks set done=true where id='w1'$$);
update wb_tasks set created_at=created_at-interval '1 minute' where id like 'w1~%';  -- الزمن يمضي بين المعاملتين
select t.ok('writer makes next private', t.x(3,$$update wb_tasks set title='سرية',follow_council_id=null where id like 'w1~%'$$)||t.x(2,$$update wb_tasks set done=false where id='w1'$$)||t.v($$select count(*) from wb_tasks where id like 'w1~%'$$),'1 rows1 rows1');
select t.x(3,$$insert into wb_tasks(id,title,recur,due_date,follow_council_id,done,done_at,history) values('r2','x','weekly',current_date-20,'a',true,now()-interval '9 days','[]'),('r2~A','x','weekly',current_date-9,'a',true,now(),'[]'),('r2~B','x','weekly',current_date+5,'a',false,null,'[]')$$);
select t.ok('reopening an old one keeps the current', t.x(2,$$update wb_tasks set done=false where id='r2'$$)||t.v($$select count(*) from wb_tasks where id='r2~B'$$),'1 rows1');
select t.x(4,format($$insert into wb_tasks(id,title) values('r3~%s','محجوز')$$,to_char(current_date+1,'YYYYMMDD'))), t.x(3,$$insert into wb_tasks(id,title,recur,due_date,follow_council_id) values('r3','x','daily',current_date,'a')$$);
select t.ok('id taken by another account', t.x(2,$$update wb_tasks set done=true where id='r3'$$)||t.v($$select count(*) from wb_tasks where id like 'r3~%' and owner_id::text like '%03'$$),'1 rows1');
select t.ok('infinite due', t.x(3,$$insert into wb_tasks(id,title,recur,due_date,start_date,follow_council_id) values('r4','x','daily','-infinity','-infinity','a')$$)||t.x(2,$$update wb_tasks set done=true where id='r4'$$)||t.v($$select (due_date-current_date)::text from wb_tasks where id like 'r4~%'$$),'1 rows1 rows%');
select t.ok('writer finish makes none', t.x(3,$$insert into wb_tasks(id,title,recur,due_date) values('r5','x','daily',current_date)$$)||t.x(3,$$update wb_tasks set done=true where id='r5'$$)||t.v($$select count(*) from wb_tasks where id like 'r5~%'$$),'1 rows1 rows0');
select t.x(3,$$insert into wb_tasks(id,title,seat_gap_id,follow_council_id,done) values('g1','أكمل','a2','a',true)$$), t.x(3,$$insert into wb_tasks(id,title,seat_gap_id) values('g2','أكمل','a2')$$);
select t.ok('reopen with a second open gap task', t.x(2,$$update wb_tasks set done=false where id='g1'$$),'1 rows');
select t.ok('org next not judged by the finisher', t.x(8,$$insert into wb_tasks(id,title,link_level,link_id,recur,due_date,assignee_individual_id,share_person_id) values('ot','x','org','ob','daily',current_date,'p','p')$$)||t.x(7,$$update wb_tasks set done=true where id='ot'$$)||t.v($$select count(*) from wb_tasks where id like 'ot~%'$$),'1 rows1 rows1');
-- seats and affiliation
select t.ok('backfill', t.v($$select string_agg(individual_id||':'||org_id||':'||affiliation||':'||coalesce(m.prev,'-'),' ' order by individual_id) from wb_resource_orgs r left join wb_resource_orgs_prev m on m.id=r.id where deleted_at is null$$),'old:oa:internal:none x:ob:external:-');
select t.ok('q confirmed by editor', t.x(2,$$insert into wb_council_seats(id,council_id,seat_no,individual_id,status) values('sq','a',1,'q','confirmed')$$),'1 rows');
create function t.m(p text,o text) returns text language sql as $$ select coalesce((select affiliation||':'||coalesce(m.prev,'-') from wb_resource_orgs r left join wb_resource_orgs_prev m on m.id=r.id where individual_id=p and org_id=o and deleted_at is null),'none') $$;
select t.ok('q internal', t.m('q','oa'),'internal:none');
select t.x(1,$$insert into wb_council_seats(id,council_id,seat_no,individual_id,status) values('sq2','a2',1,'q','confirmed')$$), t.x(2,$$update wb_council_seats set status='proposed' where id='sq'$$);
select t.ok('second seat keeps it', t.m('q','oa'),'internal:none');
select t.x(1,$$update wb_council_seats set status='proposed' where id='sq2'$$); select t.ok('last seat ends it', t.m('q','oa'),'none');
select t.x(5,$$update wb_council_seats set status='proposed' where id='s8'$$),t.x(5,$$update wb_council_seats set status='confirmed' where id='s8'$$); select t.ok('external to internal', t.m('x','ob'),'internal:external');
select t.x(5,$$update wb_council_seats set status='proposed' where id='s8'$$); select t.ok('back to external', t.m('x','ob'),'external:-');
select t.x(1,$$update wb_council_seats set status='confirmed' where id='s8'$$),t.x(1,$$update wb_resource_orgs set affiliation='external' where individual_id='x'$$),t.x(1,$$update wb_resource_orgs set affiliation='internal' where individual_id='x'$$),t.x(1,$$update wb_council_seats set status='proposed' where id='s8'$$); select t.ok('hand choice sticks', t.m('x','ob'),'internal:-');
-- council delete / restore / move / hard delete / merge
select t.x(2,$$update wb_council_seats set status='confirmed' where id='sq'$$), t.x(1,$$update wb_councils set deleted_at=now() where id='a'$$); select t.ok('council soft delete ends it', t.m('q','oa'),'none');
select t.x(1,$$update wb_councils set deleted_at=null where id='a'$$); select t.ok('restore returns it', t.m('q','oa'),'internal:none');
select t.x(1,$$update wb_councils set org_id='ob' where id='a'$$); select t.ok('council moved', t.m('q','oa')||' '||t.m('q','ob'),'none internal:none');
select t.x(1,$$update wb_councils set org_id='oa' where id='a'$$);
insert into wb_orgs(id,name_ar) values('oc','ج'),('od','د'); insert into wb_councils(id,name_ar,org_id) values('cc','ج','oc');
insert into wb_council_seats(id,council_id,seat_no,individual_id,status) values('scc','cc',1,'p','confirmed'); select t.ok('p in oc', t.m('p','oc'),'internal:none');
delete from wb_councils where id='cc'; select t.ok('council hard delete ends it', t.m('p','oc'),'none');
update wb_orgs set deleted_at=now()-interval '200 days' where id in('oc','od'); select t.as(1); select wb_purge_trash(); select t.ok('entities purged', t.v($$select count(*) from wb_orgs where id in('oc','od')$$),'0');
select t.ok('org log', t.v($$select string_agg(coalesce(from_aff,'-')||'>'||coalesce(to_aff,'-')||':'||coalesce(reason,'-'),' ' order by ctid) from (select ctid,* from wb_affiliation_log where subject_id='q' and org_id='oa' order by ctid limit 2) z$$),'->internal:- internal>-:-');
-- السجل والانتماء لا يقولان إن السبب مقعد، ولا من كتبه؛ والذاكرة لا يقرؤها أحد
select t.ok('org log never names a seat or its writer', t.v($$select count(*) from wb_affiliation_log where org_id is not null and (reason like '%مقعد%' or created_by is not null)$$),'0');
select t.ok('seat memory closed '||n, t.x(n,$$select * from wb_resource_orgs_prev$$),'42501%') from (values(1),(2),(4)) a(n);
select t.ok('membership row says nothing of a seat', t.v($$select count(*) from information_schema.columns where table_schema='public' and table_name='wb_resource_orgs' and column_name like '%seat%'$$),'0');
select t.ok('viewer4 no log of ob', t.q(4,$$select 1 from wb_affiliation_log where org_id='ob'$$),'-');
select t.ok('editor forges org log', t.x(2,$$insert into wb_affiliation_log(subject_kind,subject_id,to_aff,org_id) values('individual','p','internal','oa')$$),'42501%');
select t.ok('general line needs to_aff', t.x(2,$$insert into wb_affiliation_log(subject_kind,subject_id,to_aff) values('individual','p',null)$$),'23514%');
select t.ok('editor writes membership', t.x(2,$$update wb_resource_orgs set affiliation='external'$$)||t.x(2,$$insert into wb_resource_orgs(id,org_id,individual_id,affiliation) values('h','oa','x','internal')$$),'0 rows42501%');
-- «تراجع» عن فعل على مقعد يعيد ما كان بالضبط (wb_seat_undo)
insert into wb_individuals(id,name_ar) values('u1','ر١'),('u2','ر٢'),('u3','ر٣');
insert into wb_council_seats(id,council_id,seat_no,individual_id,status) values('u1a','a',2,'u1','confirmed'),('u2a','a2',2,'u2','confirmed'),('u3a','a',3,'u3','confirmed');
select t.x(1,$$update wb_resource_orgs set affiliation='external' where individual_id in('u1','u2')$$);
select t.ok('hand external with a seat', t.m('u1','oa')||' '||t.m('u2','oa'),'external:- external:-');
-- (أ) خارجي بيد المالك ومقعده مثبت: إنزال ثم تراجع
select t.x(2,$$update wb_council_seats set status='proposed' where id='u1a'$$), t.x(2,$$update wb_council_seats set status='confirmed' where id='u1a'$$);
select t.ok('confirming makes it internal', t.m('u1','oa'),'internal:external');
select t.ok('undo refused '||n, t.x(n,$$select wb_seat_undo('a','u1')$$),'42501%') from (values(3),(4),(5),(7)) a(n);
select t.ok('undo anon', t.x(0,$$select wb_seat_undo('a','u1')$$,'anon'),'42501%');
select t.ok('undo by another writer does nothing', t.q(8,$$select wb_seat_undo('a','u1')$$)||t.m('u1','oa'),'(f)internal:external');
select t.ok('undo restores the hand choice', t.q(2,$$select wb_seat_undo('a','u1')$$)||t.m('u1','oa'),'(t)external:-');
select t.ok('undo twice does nothing', t.q(2,$$select wb_seat_undo('a','u1')$$)||t.m('u1','oa'),'(f)external:-');
-- (ب) مقعد ثانٍ يثبّته المحرر ثم يتراجع
select t.x(2,$$insert into wb_council_seats(id,council_id,seat_no,individual_id,status) values('u2b','a',4,'u2','confirmed')$$), t.x(2,$$update wb_council_seats set status='vacant',individual_id=null where id='u2b'$$);
select t.ok('first seat still holds it', t.m('u2','oa'),'internal:external');
select t.ok('second seat undone, first as it was', t.q(2,$$select wb_seat_undo('a','u2')$$)||t.m('u2','oa'),'(t)external:-');
-- (ج) إزالة الانتماء الآلي ثم تراجع: يبقى آلياً، فينتهي بانتهاء المقعد
select t.x(1,$$update wb_resource_orgs set deleted_at=now() where individual_id='u3'$$), t.x(1,$$update wb_resource_orgs set deleted_at=null where individual_id='u3'$$);
select t.ok('removal undone keeps the memory', t.m('u3','oa'),'internal:none');
select t.x(2,$$update wb_council_seats set status='proposed' where id='u3a'$$); select t.ok('and ends with the seat', t.m('u3','oa'),'none');
delete from wb_council_seats where id in('u1a','u2a','u2b','u3a');
-- add person in
select t.ok('editor adds in his entity', t.q(2,$$select name_ar,affiliation,job_title from wb_add_person_in('oa','np1',' نورة ','external','مستشارة')$$),'(نورة,external,مستشارة)');
select t.ok('linked and logged', t.m('np1','oa')||' '||t.v($$select reason from wb_affiliation_log where subject_id='np1'$$),'external:- أُضيف داخل الكيان');
select t.ok('add refused '||n, t.x(n,$$select wb_add_person_in('ob','np2','x')$$),'42501%') from (values(2),(3),(4),(6),(7)) a(n);
select t.ok('contributor in own entity refused', t.x(3,$$select wb_add_person_in('oa','np2','x')$$),'42501%');
select t.ok('add anon', t.x(0,$$select wb_add_person_in('oa','np2','x')$$,'anon'),'42501%');
select t.ok('add bad affiliation', t.x(1,$$select wb_add_person_in('oa','np2','x','y')$$),'23514%');
select t.ok('nothing half saved', t.v($$select count(*) from wb_individuals where id='np2'$$),'0');
select t.ok('no entity on the person row', t.v($$select count(*) from information_schema.columns where table_name='wb_individuals' and column_name like '%org%'$$),'0');
select t.ok('internal helpers closed', t.x(1,$$select wb_seat_restore('p','oa')$$)||t.x(1,$$select wb_seat_in('p','oa')$$)||t.x(1,$$select wb_seat_out('p','oa')$$)||t.x(1,$$select wb_task_shared('{}')$$),'42501%42501%42501%42501%');
-- log helper
select t.ok('task_shared', wb_task_shared('{"title":"x"}')||' '||wb_task_shared('{"follow_council_id":"a"}')||' '||wb_task_shared('{"share_person_id":"p"}')||' '||wb_task_shared('{"share_person_id":"q"}')||' '||wb_task_shared(null),'false true true false false');
-- PM guard, capability switch
insert into wb_item_members(item_id,user_id,role) values('wa2','00000000-0000-0000-0000-000000000004','pm') on conflict do nothing;
select t.ok('pm sets responsible', t.x(4,$$update wb_items set responsible_id='p' where id='wa2'$$),'1 rows');
select t.ok('pm cannot follow', t.x(4,$$update wb_items set follow_council_id='a' where id='wa2'$$),'42501%');
select t.ok('team excludes responsible', t.x(2,$$update wb_items set team_ids='{p}' where id='wa2'$$),'23514%');
select t.ok('caps on', t.x(1,$$select wb_caps_backfill(true)$$)||t.x(1,$$select wb_caps_set_enforce(true,'test')$$),'%1 rows');
select t.ok('caps enforced', wb_caps_enforced()::text,'true');
select t.ok('caps: visible '||n, t.q(n,$$select id from wb_tasks where id in('s2','priv') order by id$$), w) from (values(1,'(s2)'),(2,'(s2)'),(3,'(priv) ; (s2)'),(4,'-'),(5,'-'),(7,'-')) a(n,w);
select t.ok('caps: editor adds a person', t.x(2,$$select wb_add_person_in('oa','np3','x')$$)||t.x(2,$$select wb_add_person_in('ob','np4','x')$$),'1 rows42501%');
select t.ok('caps: finish', t.x(2,$$update wb_tasks set done=true where id='s2'$$)||t.x(4,$$update wb_tasks set done=false where id='s2'$$),'1 rows0 rows');
select t.x(1,$$select wb_caps_set_enforce(false,'test')$$);
-- merge, purge, unlink
select t.x(2,$$update wb_items set follow_council_id=null where id='wa2'$$), t.x(1,$$update wb_items set follow_council_id='a' where id='wa2'$$), t.x(1,$$update wb_items set follow_council_id=null where id='wa2'$$);
select t.ok('merge', t.x(1,$$select wb_merge_councils('a','b')$$)||t.v($$select string_agg(id||':'||coalesce(follow_council_id,'-')||':'||coalesce(follow_prev_id,'-'),' ' order by id) from wb_items where id in('wa','wa2')$$)||t.v($$select count(*) from wb_tasks where follow_council_id='a'$$),'1 rowswa:b:- wa2:-:b0');
select t.ok('merged council ends its seats', t.m('q','oa'),'none');
select t.ok('unlink ends access', t.q(7,$$select count(*)>0 from wb_tasks$$)||t.x(1,$$delete from wb_person_accounts$$)||t.q(7,$$select count(*) from wb_tasks$$),'(t)1 rows(0)');
update wb_individuals set deleted_at=now()-interval '99 days' where id='p'; select t.as(1); select wb_purge_trash();
select t.ok('person purge clears sharing', t.v($$select (select count(*) from wb_individuals where id='p')||' '||count(*) from wb_tasks where share_person_id is not null$$),'0 0');
-- owner removal survives a rerun is checked in run.sh
