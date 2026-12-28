/* v6_115 «ملف المورد والإسناد ومتابعة المجلس» فوق ترحيلات الريبو كلها وفوق v6_114، في PostgreSQL قابل للتخلص منه (PGlite).
   التشغيل: node tests/sql/people-sharing.mjs   (أو PGLITE_ROOT=<مجلد فيه @electric-sql/pglite>) */
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(process.env.PGLITE_ROOT ? process.env.PGLITE_ROOT + '/package.json' : import.meta.url);
const { PGlite } = require('@electric-sql/pglite');
const { btree_gist } = require('@electric-sql/pglite/contrib/btree_gist');
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');
const root = new URL('../../', import.meta.url);
const text = (p) => readFile(new URL(p, root), 'utf8');
const ok = (m) => console.log('✓ ' + m);
const uid = (n) => `00000000-0000-0000-0000-00000000000${n}`;
/* خطأ PGlite يحمل نص الملف كله؛ تكفي الرسالة وموضعها */
process.on('uncaughtException', (e) => { console.error(`✗ ${e.code || ''} ${String(e.message).slice(0, 1500)}${e.position ? `\n   عند: ${String(e.query || '').slice(e.position - 60, Number(e.position) + 120)}` : ''}${e.where ? `\n   ${String(e.where).slice(0, 400)}` : ''}\n${String(e.stack).split('\n').filter(l => l.includes('people-sharing.mjs')).join('\n')}`); process.exit(1); });
const VERIFY_OK = { columns_ok: true, tables_ok: true, task_policies_ok: true, triggers_ok: true, purge_ok: true, sources_ok: true, functions_ok: true,
  contacts_closed_to_anon: true, log_ok: true, extra_task_policies: 0, contacts_in_realtime: 0, log_tables_49: 49 };

const base = new PGlite({ extensions: { btree_gist, pgcrypto } });
await base.exec(await text('tests/sql/fixtures/activity-base.sql'));
await base.exec('alter database postgres set search_path=public,extensions; set search_path=public,extensions;');
/* جداول اللوحة قبل الترحيلات بسياساتها الأولى */
await base.exec('alter table wb_individuals add column sector text, add column notes text;');
await base.exec(`do $$ declare t text; begin foreach t in array array['wb_portfolios','wb_items','wb_project_phases','wb_formations','wb_formation_members','wb_formation_entities','wb_individuals','wb_entities'] loop
  execute format('alter table %I enable row level security',t);
  execute format('create policy %I on %I for select to authenticated using((select wb_can_read()))',t||'_read',t);
  execute format('create policy %I on %I for all to authenticated using((select wb_can_write())) with check((select wb_can_write()))',t||'_write',t); end loop; end $$;`);
const files = (await readdir(new URL('supabase/migrations', root))).filter(f => f.endsWith('.sql')).sort(new Intl.Collator('en', { numeric: true }).compare);
const MIG = 'v6_115_people_sharing.sql', sql = await text('supabase/migrations/' + MIG), failed = [];
for (const f of files.slice(0, files.indexOf(MIG))) {
  try { await base.exec(await text('supabase/migrations/' + f)); } catch { failed.push(f); try { await base.exec('ROLLBACK'); } catch { /* لا معاملة */ } }
}
/* هذه الأربعة تحتاج pg_cron (أو جدولاً يُنشئه أحدها)، ولا تمس ما هنا */
assert.deepEqual(failed, ['v6_27b_brief_cron.sql', 'v6_30_planner_sync.sql', 'v6_31_plan_baseline.sql', 'v6_43_plan_events.sql']);
await base.exec(await text('tests/sql/fixtures/people-seed.sql'));
const dump = await base.dumpDataDir('none');
await base.close();

/* قاعدة جديدة من النسخة نفسها، والترحيل مطبّق مرتين */
async function fresh() {
  const db = new PGlite({ loadDataDir: dump, extensions: { btree_gist, pgcrypto } });
  await db.exec('set search_path=public,extensions;');
  const val = async (s, p) => Object.values((await db.query(s, p)).rows[0] || {})[0];
  const x = (n, q, r = 'authenticated') => val('select t.x($1,$2,$3)', [n, q, r]);
  const q = (n, s) => val('select t.q($1,$2)', [n, s]);
  const verify = async () => (await db.exec(await text('docs/sql/v6_115_verify.sql')))[0].rows[0];
  return { db, val, x, q, verify };
}

/* ─── 1) الترحيل مرتين، ثم كل الفحوص ─── */
{
  const { db, val, verify } = await fresh();
  await db.exec(sql);
  await db.exec(sql);
  assert.deepEqual(await verify(), VERIFY_OK);
  ok('الترحيل مرتين، وصف التحقق كامل');
  await db.exec(await text('tests/sql/fixtures/people-checks.sql'));
  const bad = (await db.query('select k, detail from t.r where not ok')).rows;
  assert.deepEqual(bad, []);
  const n = Number(await val('select count(*) from t.r'));
  assert.ok(n >= 161, `عدد الفحوص ${n}`);
  assert.equal(Number(await val('select case when is_called then last_value else 0 end from wb_audit_lost')), 0, 'لا حدث مفقود من السجل');
  assert.equal(Number(await val('select count(*) from wb_audit where err is not null')), 0, 'لا حدث بلا تفاصيل');
  ok(`${n} فحصاً للصلاحيات والسلوك`);
  await db.close();
}

/* ─── 2) «سجل المنصة»: نص مهمة الغير بحكم كل نسخة ─── */
{
  const { db, val, x, q } = await fresh();
  await db.exec(sql);
  const asOwner = (s, p) => db.query(`select set_config('request.jwt.claims','{"role":"authenticated","sub":"${uid(1)}"}',false)`).then(() => db.exec('set role authenticated'))
    .then(() => db.query(s, p)).then(async r => { await db.exec('reset role'); return r.rows.map(z => z.x); });
  const events = async (row) => (await asOwner(`select x from wb_audit_events('{}'::jsonb,null,null,null,200) x`)).filter(c => c.table === 'wb_tasks' && (!row || c.row === row));
  const raw = async (id) => (await db.query(`select action, name, old_row, new_row from wb_audit where table_name='wb_tasks' and row_id=$1 order by id`, [id])).rows;
  const MASK = '[لا يُسجَّل نصه]';
  assert.equal(await x(1, `insert into wb_person_accounts(individual_id,user_id) values('p','${uid(7)}')`), '1 rows');
  await x(3, `insert into wb_tasks(id,title,link_level,link_id,assignee) values('lt','سر أول','item','wa','نص خاص')`);
  await x(3, `update wb_tasks set title='سر ثانٍ' where id='lt'`);
  let r = await raw('lt');
  assert.ok(!JSON.stringify(r).includes('سر') && !JSON.stringify(r).includes('نص خاص'), 'الخاصة لا يُحفظ نصها');
  let e = await events();
  assert.ok(e.length && e.every(c => c.hidden && !c.name && !c.d && !c.place), 'والخاصة مخفية بمكانها ونصها');
  /* المشاركة مع تغيير العنوان في التعديل نفسه: القديم محجوب والجديد ظاهر */
  await x(3, `update wb_tasks set title='عنوان مشترك', follow_council_id='a' where id='lt'`);
  await x(3, `update wb_tasks set title='عنوان مشترك ٢' where id='lt'`);
  r = await raw('lt');
  assert.deepEqual([r[2].old_row.title, r[2].new_row.title], [MASK, 'عنوان مشترك']);
  assert.deepEqual([r[2].old_row.follow_council_id, r[2].new_row.follow_council_id], [null, 'a']);
  assert.deepEqual([r[3].old_row.title, r[3].new_row.title], ['عنوان مشترك', 'عنوان مشترك ٢']);
  e = await events('lt');
  assert.equal(e.length, 4);
  assert.ok(e.every(c => !c.hidden && c.name === 'عنوان مشترك ٢'));
  assert.ok(!JSON.stringify(e).includes('سر') && !JSON.stringify(e).includes('نص خاص'), 'وما كُتب قبل المشاركة لا يظهر بعدها');
  /* إيقاف المشاركة يعيدها مخفية بكل أحداثها، وعنوانها الجديد لا يُحفظ */
  await x(3, `update wb_tasks set title='سر ثالث', follow_council_id=null where id='lt'`);
  r = await raw('lt');
  assert.deepEqual([r[4].old_row.title, r[4].new_row.title], ['عنوان مشترك ٢', MASK]);
  e = await events();
  assert.ok(e.every(c => c.hidden) && !JSON.stringify(e).includes('مشترك'));
  await x(3, `delete from wb_tasks where id='lt'`);
  assert.ok((await events()).every(c => c.hidden), 'حذفت وهي خاصة ← مخفية');
  ok('نص مهمة الغير: كل نسخة بحكمها، والإيقاف يعيدها مخفية');

  /* من شوركت معه بلا حساب ليس مشاركة؛ والمحذوفة وهي مشاركة يبقى اسمها، ومعرّفها المعاد خاصاً لا يكشفه */
  await x(3, `insert into wb_tasks(id,title,assignee_individual_id,share_person_id) values('nq','بلا حساب','q','q'),('yp','بحساب','p','p')`);
  assert.equal((await raw('nq'))[0].name, null); assert.equal((await raw('yp'))[0].name, 'بحساب');
  assert.equal((await events('yp')).length, 1); assert.equal((await events('nq')).length, 0);
  await x(3, `delete from wb_tasks where id='yp'`);
  e = await events('yp');
  assert.deepEqual(e.map(c => [c.ev, c.name]), [['delete', 'بحساب'], ['add', 'بحساب']]);
  await x(3, `insert into wb_tasks(id,title) values('yp','خاصة بالمعرّف نفسه')`);
  assert.equal((await events('yp')).length, 0);
  /* الإنجاز بيد غيره: الفاعل من أنجز، والمهمة لكاتبها */
  await x(3, `insert into wb_tasks(id,title,follow_council_id) values('fin','ينجزها محرر','a')`);
  await x(2, `update wb_tasks set done=true where id='fin'`);
  e = (await events('fin'))[0];
  assert.deepEqual([e.ev, e.actor, e.name, e.hidden], ['complete', uid(2), 'ينجزها محرر', false]);
  /* مهام المالك كما كانت، بأعمدة المشاركة */
  await x(1, `insert into wb_tasks(id,title,link_level,link_id,phase_id) values('mine','مهمتي','item','wa','pha')`);
  await x(1, `update wb_tasks set title='مهمتي ٢', follow_council_id='a' where id='mine'`);
  r = await raw('mine');
  assert.deepEqual([r[0].new_row.title, r[0].new_row.phase_id, r[1].old_row.title, r[1].new_row.title, r[1].new_row.follow_council_id], ['مهمتي', 'pha', 'مهمتي', 'مهمتي ٢', 'a']);
  ok('المشاركة تحتاج حساباً، والمحذوفة المشاركة باسمها، والإنجاز لمن أنجز، ومهام المالك كاملة');

  /* الحسابات وبيانات التواصل */
  await x(1, `insert into wb_person_contacts(individual_id,phone,email) values('p','0555123','salem@mail.x')`);
  await x(1, `update wb_person_contacts set phone='0666' where individual_id='p'`);
  await x(1, `delete from wb_person_contacts where individual_id='p'`);
  const all = JSON.stringify((await db.query(`select * from wb_audit`)).rows);
  assert.ok(!/0555123|0666|salem@mail/.test(all), 'لا قيمة تواصل في السجل');
  const people = await asOwner(`select x from wb_audit_events('{}'::jsonb,null,null,null,200) x`);
  assert.deepEqual(people.filter(c => c.table === 'wb_person_contacts').map(c => [c.ev, c.branch, c.name, Object.keys(c.d).sort().join()]),
    [['delete', 'people', 'سالم', 'email,phone'], ['edit', 'people', 'سالم', 'phone'], ['add', 'people', 'سالم', 'email,phone']]);
  const link = people.find(c => c.table === 'wb_person_accounts');
  assert.deepEqual([link.ev, link.branch, link.name, link.subject, link.subject_person], ['perm', 'access', 'سالم', 'u7@x', 'سالم']);
  await x(7, `insert into wb_tasks(id,title) values('own7','خاصة')`);
  e = (await events()).find(c => c.actor === uid(7));
  assert.deepEqual([e.person, e.hidden], ['سالم', true], 'اسم الفاعل من ربط الحساب');
  /* بريد مكتوب على فرد لا ينسب إليه حساباً */
  await db.exec(`update wb_individuals set email='u4@x' where id='q'`);
  assert.deepEqual(await val('select wb_audit_people()'), { 'u7@x': 'سالم' });
  /* لا دور يستدعي الخطّافين */
  for (const f of ['wb_audit_shared_tasks()', 'wb_audit_people()', "wb_task_shared('{}')"]) for (const role of ['authenticated', 'anon', 'service_role']) assert.match(await x(1, `select ${f}`, role), /^42501/);
  /* v6_114 بعد v6_115: الخطّافان يعودان فتخفى، ولا يفشل شيء؛ ثم v6_115 يعيدهما */
  await db.exec(await text('supabase/migrations/v6_114_activity_log.sql'));
  assert.equal((await events('fin')).length, 0);
  await db.exec(sql);
  assert.equal((await events('fin')).length, 2);
  assert.equal(await q(1, `select 1 from wb_person_contacts`), '-');
  assert.equal(Number(await val('select count(*) from wb_audit where err is not null')), 0);
  ok('الربط صلاحية باقية، والتواصل بلا قيمة، والاسم من الربط وحده، وإعادة v6_114 تخفي ولا تكسر');
  await db.close();
}

/* ─── 3) إعادة التشغيل بعد إزالة يدوية، ثم التراجع بصفوف صعبة، ثم التطبيق من جديد ─── */
{
  const { db, val, x, verify } = await fresh();
  await db.exec(sql);
  await x(1, `update wb_resource_orgs set deleted_at=now() where id='ro:oa:old'`);
  await x(3, `insert into wb_tasks(id,title,follow_council_id) values('k','x','a')`);
  await db.exec(sql);
  assert.equal(await val(`select string_agg(id,' ' order by id) from wb_resource_orgs where deleted_at is null`), 'rx');
  assert.equal(await val(`select follow_council_id from wb_tasks where id='k'`), 'a');
  ok('إعادة التشغيل لا تعيد ما أزاله المالك ولا تمس المشارك');

  await x(2, `insert into wb_council_seats(id,council_id,seat_no,individual_id,status) values('sq','a',1,'q','confirmed')`);
  await x(1, `insert into wb_tasks(id,title,source,share_person_id,assignee_individual_id) values('m','x','mi','p','p')`);
  await db.exec(await text('docs/sql/v6_115_rollback.sql'));
  assert.equal(await x(1, `select wb_merge_councils('a','a2')`), '1 rows');
  assert.equal(Number(await val(`select count(*) from information_schema.columns where table_schema='public' and column_name in('phase_id','follow_council_id','follow_work','share_person_id','responsible_id','team_ids','follow_prev_id','members_see_tasks','job_title','seat_prev')
    and table_name in ('wb_tasks','wb_items','wb_councils','wb_individuals','wb_resource_orgs')`)), 0);
  assert.equal(await val(`select string_agg(policyname,',') from pg_policies where tablename='wb_tasks'`), 'wb_tasks_own');
  assert.match(await x(2, `insert into wb_tasks(id,title,link_level,link_id) values('zo','x','org','ob')`), /^42501/);
  assert.equal(Number(await val(`select count(*) from pg_proc where proname in ('wb_audit_people_sharing','wb_task_shared')`)), 0);
  const v114 = (await db.exec(await text('docs/sql/v6_114_verify.sql')))[0].rows[0];
  assert.equal(v114.tables_48, 48); assert.equal(Number(v114.lost), 0);
  await db.exec(`select t.as(1)`); await db.exec('set role authenticated');
  await db.query(`select wb_audit_summary('{}'::jsonb)`); await db.query(`select * from wb_audit_events('{}'::jsonb,null,null,null,200)`);
  await db.exec('reset role');
  await db.exec(sql);
  assert.deepEqual(await verify(), VERIFY_OK);
  ok('التراجع يعمل بصفوف صعبة ويعيد سجل v6_114 كما كان، ثم يُعاد الترحيل');
  await db.close();
}
