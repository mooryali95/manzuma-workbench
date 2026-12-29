/* v6_116 «أسماء الاجتماعات والورش» فوق ترحيلات الريبو كلها وفوق v6_115، في PostgreSQL قابل للتخلص منه (PGlite).
   التشغيل: node tests/sql/person-names.mjs   (أو PGLITE_ROOT=<مجلد فيه @electric-sql/pglite>) */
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
process.on('uncaughtException', (e) => { console.error(`✗ ${e.code || ''} ${String(e.message).slice(0, 1500)}\n${String(e.stack).split('\n').filter(l => l.includes('person-names.mjs')).join('\n')}`); process.exit(1); });
const ACCOUNTS = [1, 2, 3, 4, 5, 6, 7, 8];   /* مالك، محرر، مساهم، مشاهد، محرر مجلس آخر، معلّق، مشاهد له فرد، محرر المجلسين */
const VERIFY_OK = { table_ok: true, owner_only: true, closed_to_anon: true, purge_ok: true, log_ok: true,
  names_in_realtime: 0, log_tables_49: 49 };

const base = new PGlite({ extensions: { btree_gist, pgcrypto } });
await base.exec(await text('tests/sql/fixtures/activity-base.sql'));
await base.exec('alter database postgres set search_path=public,extensions; set search_path=public,extensions;');
await base.exec('alter table wb_individuals add column sector text, add column notes text; alter table wb_entities add column if not exists notes text;');
await base.exec(`do $$ declare t text; begin foreach t in array array['wb_portfolios','wb_items','wb_project_phases','wb_formations','wb_formation_members','wb_formation_entities','wb_individuals','wb_entities'] loop
  execute format('alter table %I enable row level security',t);
  execute format('create policy %I on %I for select to authenticated using((select wb_can_read()))',t||'_read',t);
  execute format('create policy %I on %I for all to authenticated using((select wb_can_write())) with check((select wb_can_write()))',t||'_write',t); end loop; end $$;`);
const files = (await readdir(new URL('supabase/migrations', root))).filter(f => f.endsWith('.sql')).sort(new Intl.Collator('en', { numeric: true }).compare);
const PEOPLE = 'v6_115_people_sharing.sql', MIG = 'v6_116_person_names.sql';
const sql = await text('supabase/migrations/' + MIG), people = await text('supabase/migrations/' + PEOPLE), rollback = await text('docs/sql/v6_116_rollback.sql');
const mine = await text('supabase/migrations/v6_117_mi_workshops_owner.sql'), mineBack = await text('docs/sql/v6_117_rollback.sql');
assert.equal(files.indexOf(MIG), files.indexOf(PEOPLE) + 1, 'بعد v6_115 مباشرة');
for (const f of files.slice(0, files.indexOf(PEOPLE))) {
  try { await base.exec(await text('supabase/migrations/' + f)); } catch { try { await base.exec('ROLLBACK'); } catch { /* لا معاملة */ } }
}
await base.exec(await text('tests/sql/fixtures/people-seed.sql'));
const early = await base.dumpDataDir('none');   /* قبل v6_115 */
await base.exec(people);
const dump = await base.dumpDataDir('none');
await base.close();

/* قاعدة جديدة من النسخة نفسها؛ on: الترحيل مطبّق */
async function fresh({ from = dump, on = true } = {}) {
  const db = new PGlite({ loadDataDir: from, extensions: { btree_gist, pgcrypto } });
  await db.exec('set search_path=public,extensions;');
  const val = async (s, p) => Object.values((await db.query(s, p)).rows[0] || {})[0];
  const x = (n, q, r = 'authenticated') => val('select t.x($1,$2,$3)', [n, q, r]);
  const q = (n, s, r = 'authenticated') => val('select t.q($1,$2,$3)', [n, s, r]);
  const verify = async () => (await db.exec(await text('docs/sql/v6_116_verify.sql')))[0].rows[0];
  const verify115 = async () => (await db.exec(await text('docs/sql/v6_115_verify.sql')))[0].rows[0];
  if (on) await db.exec(sql);
  return { db, val, x, q, verify, verify115 };
}
const ins = (id, key, heard, person, ids = '{}') => `insert into wb_person_names(source,source_id,name_key,heard,individual_id,task_ids) values('mi','${id}','${key}','${heard}',${person ? `'${person}'` : 'null'},'${ids}')`;
const denied = (r) => assert.match(String(r), /^42501 /);

/* ─── 1) مرتين، والتحقق، والتراجع، وتكرار v6_115، والمتطلبات ─── */
{
  const { db, val, verify, verify115 } = await fresh({ on: false });
  const before = await verify115();
  await db.exec(sql); await db.exec(sql);
  assert.deepEqual(await verify(), VERIFY_OK);
  assert.deepEqual(await verify115(), before, 'صف تحقق v6_115 كما كان');
  await db.exec(people);
  assert.deepEqual(await verify(), VERIFY_OK, 'تشغيل v6_115 بعده لا يلغيه');
  await db.exec(rollback);
  assert.equal(await val(`select to_regclass('public.wb_person_names')`), null);
  assert.equal(await val(`select to_regprocedure('public.wb_person_names_audit()')`), null);
  assert.deepEqual(await verify115(), before);
  await db.exec(rollback);   /* التراجع متكرر بأمان */
  await db.exec(sql);
  assert.deepEqual(await verify(), VERIFY_OK);
  await db.close();
  const old = await fresh({ from: early, on: false });
  await assert.rejects(() => old.db.exec(sql), /v6_116: طبّق أولاً/);
  await old.db.exec('ROLLBACK');
  assert.equal(await old.val(`select to_regclass('public.wb_person_names')`), null);
  await old.db.close();
  ok('مرتين وصف التحقق كامل، والتراجع ثم الإعادة، وبلا v6_115 يتوقف ولا ينشئ شيئاً');
}

/* ─── 2) المالك وحده ─── */
{
  const { db, x, q } = await fresh();
  for (const n of ACCOUNTS) { const r = await x(n, ins('m' + n, 'ابواحمد', 'أبو أحمد', 'p')); if (n === 1) assert.equal(r, '1 rows'); else denied(r); }
  for (const n of ACCOUNTS) {
    const r = await q(n, 'select heard from wb_person_names');
    assert.equal(r, n === 1 ? '("أبو أحمد")' : '-', `الحساب ${n}`);
    if (n > 1) { assert.equal(await x(n, `update wb_person_names set individual_id='q'`), '0 rows'); assert.equal(await x(n, 'delete from wb_person_names'), '0 rows'); }
  }
  denied(await x(0, 'select 1 from wb_person_names', 'anon'));
  /* الجواب الثاني: لا صفان لاسم واحد في حدث واحد */
  assert.match(await x(1, ins('m1', 'ابواحمد', 'أبو أحمد', 'q')), /^23505 /);
  assert.equal(await x(1, ins('m1', 'ابواحمد', 'أبو أحمد', 'q') + ' on conflict(source,source_id,name_key) do update set individual_id=excluded.individual_id'), '1 rows');
  assert.equal(await x(1, ins('m1', 'مفتاح قديم', 'سالم العتيبي', 'p')), '1 rows');
  assert.equal(await x(1, `update wb_person_names set individual_id='q' where name_key='مفتاح قديم'`), '1 rows');
  assert.equal(await q(1, `select count(*) from wb_person_names where individual_id='q'`), '(2)', 'التعديل بالمعرّف لا يضيف صفاً');
  for (const bad of [`insert into wb_person_names(source,source_id,name_key,heard) values('x','m','ا','ا')`, ins('m', 'ا', '', 'p')]) assert.match(await x(1, bad), /^23514 /);
  assert.match(await x(1, ins('m', 'ا', 'ا', 'لا أحد')), /^23503 /);
  ok('ثمانية حسابات: المالك وحده يقرأ ويكتب، وصف واحد لكل اسم في حدث');
  await db.close();
}

/* ─── 3) السجل: قرار ولمن، بلا الاسم المسموع ولا الاجتماع ─── */
{
  const { db, val, x } = await fresh();
  await db.exec(`insert into wb_mi_meetings(id,title) values('m1','اجتماع سري')`);
  const log = async () => (await db.query(`select action,ev,branch,name,src,actor,old_row,new_row from wb_audit where table_name='wb_person_names' order by id`)).rows;
  await x(1, ins('m1', 'ابواحمد', 'أبو أحمد', 'p'));
  await x(1, ins('m1', 'ساره', 'سارة', null));
  await x(1, 'update wb_person_names set individual_id=individual_id');
  await x(1, `update wb_person_names set task_ids=task_ids||'{z}'`);
  assert.equal((await log()).length, 2, 'ما لا يغيّر الفرد لا يُسجَّل');
  await x(1, `update wb_person_names set individual_id='q' where name_key='ساره'`);
  await x(1, `delete from wb_person_names where name_key='ساره'`);
  const rows = await log();
  assert.deepEqual(rows.map(r => [r.ev, r.branch, r.name, r.src, r.actor]), [['add', 'people', 'سالم', 'user', uid(1)], ['add', 'people', null, 'user', uid(1)], ['edit', 'people', 'سارة', 'user', uid(1)], ['delete', 'people', 'سارة', 'user', uid(1)]]);
  assert.ok(!/أبو|اجتماع سري|m1|ابواحمد|ساره/.test(JSON.stringify(rows)), 'لا اسم مسموعاً ولا اجتماعاً ولا مفتاحاً');
  assert.equal(await val('select case when is_called then last_value else 0 end from wb_audit_lost'), 0);
  /* اسم ومهمة في عملية واحدة: سطر واحد في السجل */
  await db.query(`select set_config('request.headers','{"x-client-info":"wb-op=abcdef123"}',false)`);
  await x(1, ins('m9', 'ا', 'ا', 'p')); await x(1, `insert into wb_tasks(id,title,assignee) values('tt','x','ا')`);
  assert.equal(await val('select count(distinct op) from (select op from wb_audit order by id desc limit 2) z'), 1);
  await db.query(`select set_config('request.headers','',false)`);
  /* الدمج: الصفوف إلى فرد آخر، تعديل */
  await x(1, `update wb_person_names set individual_id='x' where individual_id='p'`);
  assert.deepEqual((await log()).slice(-2).map(r => [r.ev, r.name]), [['edit', 'خارجي'], ['edit', 'خارجي']]);
  /* الحذف النهائي للفرد يزيل صفوفه بلا سطر لكل واحد */
  const n = (await log()).length;
  await db.query('select t.as(0)');
  await db.exec(`insert into wb_individuals(id,name_ar,deleted_at) values('z1','محذوف',now()-interval '100 days'); insert into wb_person_names(source,source_id,name_key,heard,individual_id) values('mi','m1','محذوف','محذوف','z1')`);
  await val('select wb_purge_trash()');
  assert.equal(await val(`select count(*) from wb_individuals where id='z1'`), 0); assert.equal(await val(`select count(*) from wb_person_names where individual_id='z1'`), 0);
  assert.equal((await log()).length, n + 1, 'سطر الإضافة وحده');
  ok('السجل: من ومتى ولأي فرد، بلا اسم مسموع ولا اجتماع، وعملية واحدة مع مهامها');
  await db.close();
}

/* ─── 4) المهام: ما يراه المجلس والفرد ─── */
{
  const { db, x, q } = await fresh();
  await db.exec(`insert into wb_mi_meetings(id,title,state) values('m1','اجتماع سري','imported'); update wb_councils set members_see_tasks=true`);
  const H = `'[{"text":"من اجتماع MI: اجتماع سري","mi_meeting":"m1"}]'`;
  const seen = () => q(4, `select title,assignee,assignee_individual_id from wb_tasks where id='mt'`);
  await x(1, `insert into wb_tasks(id,title,source,assignee,follow_council_id,history) values('mt','إعداد العرض','mi',null,'a',${H})`);
  assert.equal(await seen(), '("إعداد العرض",,)'); assert.ok(!(await q(4, `select history from wb_tasks where id='mt'`)).includes('سري'), 'عنوان الاجتماع يُنزع من تاريخ المشتركة');
  await x(1, `update wb_tasks set assignee='سالم',assignee_individual_id='p' where id='mt'`);
  assert.equal(await seen(), '("إعداد العرض",سالم,p)');
  await x(1, `update wb_tasks set assignee=null,assignee_individual_id=null,share_person_id=null where id='mt'`);
  assert.equal(await seen(), '("إعداد العرض",,)');
  /* المربوطة بلا إرسال لا تصل إلى حساب الفرد، والمُرسلة تُسحب بـ«ليس هو» */
  await x(1, `insert into wb_person_accounts(individual_id,user_id) values('p','${uid(7)}')`);
  await x(1, `insert into wb_tasks(id,title,source,assignee_individual_id,assignee,history) values('pr','خاص بي','mi','p','سالم',${H})`);
  assert.equal(await q(7, `select id from wb_tasks where id='pr'`), '-');
  await x(1, `insert into wb_tasks(id,title,source,assignee_individual_id,assignee,share_person_id,history) values('ps','مُرسلة','mi','p','سالم','p',${H})`);
  assert.equal(await q(7, `select assignee from wb_tasks where id='ps'`), '(سالم)');
  await x(1, `update wb_tasks set assignee='أبو أحمد',assignee_individual_id=null,share_person_id=null where id='ps'`);
  assert.equal(await q(7, `select id from wb_tasks where id='ps'`), '-');
  ok('المجلس لا يقرأ اسماً مسموعاً، والفرد لا يصله إلا ما أُرسل إليه');
  await db.close();
}

/* ─── 5) v6_117 (اختياري): ورش اجتماعات MI للمالك، بلا v6_116 وبه ─── */
for (const on of [false, true]) {
  const { db, x, q } = await fresh({ on });
  const verify = async () => (await db.exec(await text('docs/sql/v6_117_verify.sql')))[0].rows[0].mi_workshops_owner_only;
  assert.equal(await verify(), false, 'قبله'); await db.exec(mine); await db.exec(mine); assert.equal(await verify(), true);
  await db.exec(`insert into wb_mi_meetings(id,title) values('m1','اجتماع سري')`);
  await x(1, `insert into wb_workshops(id,title,source,mi_meeting_id,body) values('w1','و','mi','m1','نص')`); await x(1, `insert into wb_workshops(id,title,body) values('w2','ع','نص')`);
  await db.exec(`insert into storage.buckets(id,name) values('workshops','workshops') on conflict do nothing; grant usage on schema storage to authenticated; grant all on storage.objects to authenticated;
    insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'workshops','w1/a.pdf'),(gen_random_uuid(),'workshops','w2/a.pdf')`);
  for (const n of ACCOUNTS) {
    const list = await q(n, 'select id from wb_workshops order by id'), docs = await q(n, 'select name from storage.objects order by name');
    if (n === 1) { assert.equal(list, '(w1) ; (w2)'); assert.equal(docs, '(w1/a.pdf) ; (w2/a.pdf)'); assert.equal(await x(1, `update wb_workshops set title='x' where id='w1'`), '1 rows'); continue; }
    assert.ok(!list.includes('w1') && !docs.includes('w1/'), `الحساب ${n}`);
    if (n !== 6) { assert.equal(list, '(w2)', `الحساب ${n}`); assert.equal(docs, '(w2/a.pdf)'); }
    assert.equal(await x(n, `update wb_workshops set title='x' where id='w1'`), '0 rows');
    assert.match(String(await x(n, `insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'workshops','w1/b.pdf')`)), /^42501 /);
  }
  assert.equal(await x(2, `update wb_workshops set title='x' where id='w2'`), '1 rows', 'والورش الأخرى كما كانت');
  assert.equal(await x(2, `insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'workshops','w2/b.pdf')`), '1 rows');
  denied(await x(2, `insert into wb_workshops(id,title,mi_meeting_id) values('w3','و','m1')`));
  denied(await x(2, `update wb_workshops set mi_meeting_id='m1' where id='w2'`));
  /* صف التحقق: لا يقول «محمية» والحماية بلا أثر، ولا يتغير غير عموده */
  const broken = false, pol = (cmd, using, check) => `drop policy wb_workshops_mi_owner on wb_workshops; create policy wb_workshops_mi_owner on wb_workshops as restrictive for ${cmd} to authenticated using (${using})${check ? ` with check (${check})` : ''}`;
  const own = `mi_meeting_id is null or (select wb_current_role()) = 'owner'`;
  await db.exec('alter table wb_workshops disable row level security'); assert.deepEqual(await verify(), broken, 'RLS مغلقة'); await db.exec('alter table wb_workshops enable row level security');
  for (const [what, p] of [['للقراءة وحدها', pol('select', own)], ['قراءة مفتوحة', pol('all', 'true', own)], ['كتابة مفتوحة', pol('all', own, 'true')]]) { await db.exec(p); assert.deepEqual(await verify(), broken, what); }
  await db.exec(mine); assert.equal(await verify(), true, 'وإعادة الترحيل تصلحها');
  await db.exec(mineBack); await db.exec(mineBack); assert.equal(await verify(), false);
  assert.equal(await q(2, 'select id from wb_workshops order by id'), '(w1) ; (w2)', 'والتراجع يعيدها كما كانت');
  ok(`v6_117 ${on ? 'بعد' : 'بلا'} v6_116: ورشة اجتماع MI وملفاتها للمالك وحده، والورش الأخرى كما هي`);
  await db.close();
}

/* ─── 6) القائمة الاختيارية لما نُسخ قبل الإصدار (docs/sql/v6_116_old_text.sql) ─── */
{
  const { db } = await fresh();
  await db.exec(`insert into wb_mi_meetings(id,title) values('m1','اجتماع سري');
    alter table wb_items add column if not exists description text;
    insert into wb_entities(id,name_ar,notes) values('e9','شركة س','قال أبو أحمد'),('e8','مرتبطة','ملاحظة قديمة'); update wb_items set description='📍 وُلد في ورشة' where id='wa'; insert into wb_individuals(id,name_ar,notes) values('i9','نظيف',null),('i8','بملاحظة','اقتباس');
    insert into wb_workshops(id,title,mi_meeting_id,cards) values('w1','اجتماع سري','m1','[{"state":"approved","result":{"table":"entities","id":"e9"}},{"state":"approved","result":{"table":"entities","id":"e8","linked":true}},{"state":"approved","result":{"table":"initiatives","id":"wa"}},{"state":"approved","result":{"table":"individuals","id":"i9"}},{"state":"approved","result":{"table":"individuals","id":"i8"}},{"state":"proposed","result":null}]');
    insert into wb_workshops(id,title,cards) values('w2','عادية','[{"state":"approved","result":{"table":"entities","id":"e8"}}]')`);
  const rows = (await db.exec(await text('docs/sql/v6_116_old_text.sql')))[0].rows;
  assert.deepEqual(rows.map(r => [r.kind, r.id]), [['جهة', 'e9'], ['عمل', 'wa'], ['فرد', 'i8']]);
  ok('قائمة النص القديم: ما أُنشئ من ورش MI وفيه نص، بلا المرتبط ولا الورش العادية');
  await db.close();
}
console.log('فحص v6_116 سليم.');
