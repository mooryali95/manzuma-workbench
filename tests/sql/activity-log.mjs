/* v6_114 «سجل المنصة» في PostgreSQL قابل للتخلص منه (PGlite) فوق ترحيلات الريبو كلها، بلا اتصال بالمنصة.
   التشغيل: node tests/sql/activity-log.mjs   (أو PGLITE_ROOT=<مجلد فيه @electric-sql/pglite>) */
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(process.env.PGLITE_ROOT ? process.env.PGLITE_ROOT + '/package.json' : import.meta.url);
const { PGlite } = require('@electric-sql/pglite');
const { btree_gist } = require('@electric-sql/pglite/contrib/btree_gist');
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');
const root = new URL('../../', import.meta.url);
const text = (p) => readFile(new URL(p, root), 'utf8');
const db = new PGlite({ extensions: { btree_gist, pgcrypto } });

const rows = async (s, p) => (await db.query(s, p)).rows;
const one = async (s, p) => (await rows(s, p))[0];
const val = async (s, p) => Object.values((await one(s, p)) || {})[0];
const run = (s) => db.exec(s);
const uid = (n) => `00000000-0000-0000-0000-00000000000${n}`;
/* 1 و6 مالكان · 2 محرر · 3 مشاهد · 4 مشاهد · 5 معلّق · 0 الخدمة · -1 بلا جلسة */
const claims = (n) => n === 0 ? '{"role":"service_role"}' : n < 0 ? '' : `{"role":"authenticated","sub":"${uid(n)}"}`;
const as = (n, op = '') => run(`reset role; select set_config('request.jwt.claims','${claims(n)}',false), set_config('request.headers','${op ? `{"x-client-info":"supabase-js; wb-op=${op}"}` : '{}'}',false);
  set role ${n === 0 ? 'service_role' : n < 0 ? 'postgres' : 'authenticated'};`);
const root_ = () => run('reset role');
const denied = async (s, code = '42501') => assert.rejects(run(s), e => { assert.equal(e.code, code, `${s} ← ${e.message}`); return true; });
const J = (o) => JSON.stringify(o).replace(/'/g, "''");
const lines = async (f = {}, before = null, id = null, lim = 100) => (await rows(`select x from wb_audit_lines($1::jsonb,$2,$3,$4) x`, [JSON.stringify(f), before, id, lim])).map(r => r.x);
const events = async (f = {}, op = null, before = null, id = null, lim = 200) => (await rows(`select x from wb_audit_events($1::jsonb,$2,$3,$4,$5) x`, [JSON.stringify(f), op, before, id, lim])).map(r => r.x);
const summary = (f = {}) => val(`select wb_audit_summary($1::jsonb)`, [JSON.stringify(f)]);
const maxId = async () => { const r = await val('select current_setting(\'role\') r'); await root_(); const n = Number(await val('select coalesce(max(id),0) n from wb_audit')); if (r !== 'none') await run(`set role ${r}`); return n; };
/* صفوف السجل الخام بعد رقم */
const raw = async (after) => { await root_(); return rows(`select id, table_name t, action a, ev, branch b, name, org_id o, council_id c, portfolio_id p, item_id w, err, src, actor, op, old_row, new_row from wb_audit where id > $1 order by id`, [after]); };
const sum = (a) => a.reduce((x, y) => x + Number(y), 0);
const ok = (m) => console.log('✓ ' + m);

try {
  await run(await text('tests/sql/fixtures/activity-base.sql'));
  await run('alter database postgres set search_path=public,extensions; set search_path=public,extensions;');
  const files = (await readdir(new URL('supabase/migrations', root))).filter(f => f.endsWith('.sql')).sort(new Intl.Collator('en', { numeric: true }).compare);
  const LOG = 'v6_114_activity_log.sql', failed = [];
  const logSql = await text('supabase/migrations/' + LOG);
  const before = files.slice(0, files.indexOf(LOG)), after = files.slice(files.indexOf(LOG) + 1);
  for (const f of before) { try { await run(await text('supabase/migrations/' + f)); } catch (e) { failed.push(f); try { await run('ROLLBACK'); } catch { /* لا معاملة */ } } }
  /* هذه الأربعة تحتاج pg_cron (أو جدولاً يُنشئه أحدها)، ولا تمس السجل */
  assert.deepEqual(failed, ['v6_27b_brief_cron.sql', 'v6_30_planner_sync.sql', 'v6_31_plan_baseline.sql', 'v6_43_plan_events.sql']);

  /* ─── بذرة: صفوف قديمة قبل الترحيل، منها صفّان لا يُفهمان ─── */
  await run(`
    insert into auth.users(id,email) select ('00000000-0000-0000-0000-00000000000'||g)::uuid, 'u'||g||'@x' from generate_series(1,6) g;
    insert into wb_user_roles(user_id,email,role) select id,email,'viewer' from auth.users on conflict do nothing;
    update wb_user_roles set role = case email when 'u1@x' then 'owner' when 'u6@x' then 'owner' when 'u2@x' then 'editor' when 'u5@x' then 'pending' else 'viewer' end;
    select set_config('request.jwt.claims','${claims(1)}',false);
    insert into wb_orgs(id,name_ar,kind) values('o1','منظومة','company'),('o2','كيان ب','company');
    insert into wb_councils(id,name_ar,org_id) values('c1','المجلس التنفيذي','o1'),('c2','المجلس التأسيسي','o1'),('c3','مجلس يحذف','o2');
    insert into wb_portfolios(id,name,name_ar,council_id) values('p1','x','محفظة التأسيس','c1'),('p2','x','محفظة النمو','c2');
    insert into wb_concepts(id,name,portfolio_id,council_id) values('k1','مف','p1','c1'),('k2','مف2','p2','c2'),('k3','مفهوم يحذف','p1','c1');
    insert into wb_items(id,name,parent_id,entity_type) values('i1','إدارة المشاريع','k1','مشروع'),('i2','شركاء','k1','مبادرة'),('i3','تابع لمفهوم يحذف','k3','منتج');
    insert into wb_project_phases(id,item_id,name_ar) values('h1','i1','مرحلة');
    insert into wb_council_access(user_id,council_id,role) values('${uid(2)}','c1','editor'),('${uid(3)}','c1','viewer');
    update wb_user_roles set all_councils=false where email in ('u2@x','u3@x','u4@x');
    insert into wb_audit(actor,table_name,row_id,action,old_row,new_row) values
      ('${uid(1)}','wb_items','bad1','UPDATE','{"id":"bad1","tags":"نص لا مصفوفة","entity_type":"مشروع"}','{"id":"bad1","name":"قديم","tags":"نص","entity_type":"مشروع"}'),
      ('${uid(1)}','wb_council_access','bad2','INSERT',null,'{"user_id":"not-a-uuid","council_id":"c1","role":"editor"}');`);
  const oldImages = await rows("select old_row,new_row from wb_audit where row_id in ('bad1','bad2') order by id");
  await run(logSql);
  const verify = async () => { const r = (await db.exec(await text('docs/sql/v6_114_verify.sql')))[0].rows[0]; return JSON.stringify(r); };
  const v1 = await verify();
  assert.deepEqual(JSON.parse(v1), { cols_11: 11, tables_48: 48, fill_1: 1, rpc_4: 4, table_closed: true, prune_closed: true, cron_1: '0', old_left_0: 0, partial: 2, lost: 0 });
  assert.deepEqual(await rows("select old_row,new_row from wb_audit where row_id in ('bad1','bad2') order by id"), oldImages);
  await run(logSql);
  assert.equal(await verify(), v1);
  ok('الترحيل مرتين بالنتيجة نفسها، والصفوف القديمة غير المقروءة باقية بصورها وفيها err');

  /* ─── التراجع من تعليق الملف نفسه، ثم التطبيق من جديد ─── */
  const rb = logSql.split('\n').filter(l => l.startsWith('--   ')).map(l => l.slice(5)).join('\n');
  const rollback = rb.slice(rb.indexOf('BEGIN;'), rb.indexOf('COMMIT;') + 7).replace(/^(?:ثم نفّذ|\(قبل).*$/gm, '');
  await run(rollback);
  for (const [f, fn] of [['v6_77_audit_grants.sql', ['wb_audit_row', 'wb_audit_list']], ['v6_73c_prune_keep_decisions.sql', ['wb_audit_prune']], ['v6_82_audit_row_filter.sql', ['wb_audit_for_row']]]) {
    const s = await text('supabase/migrations/' + f);
    for (const n of fn) await run(s.match(new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${n}\\([\\s\\S]*?AS \\$\\$[\\s\\S]*?\\$\\$;`))[0].replace('CREATE FUNCTION', 'CREATE OR REPLACE FUNCTION'));
  }
  let m = await maxId();
  await run("update wb_items set description='بعد التراجع' where id='i1'; update wb_project_phases set progress=5 where id='h1';");
  let r = await raw(m);
  assert.equal(r.length, 1); assert.equal(r[0].ev, null); assert.ok(r[0].new_row.name, 'السلوك القديم يحفظ الصف كاملاً');
  assert.equal(await val("select has_table_privilege('authenticated','public.wb_audit','SELECT') p"), true);
  await run(logSql);
  assert.equal((JSON.parse(await verify())).old_left_0, 0);
  ok('التراجع يعمل ثم يُعاد الترحيل');

  /* ─── المكان ─── */
  await as(1);
  m = await maxId();
  await run("update wb_concepts set archived_at=now(), status='archived' where id='k1'; update wb_project_phases set progress=20 where id='h1'; update wb_items set portfolio_override_id='p2' where id='i1';");
  r = await raw(m);
  const place = (x) => [x.b, x.o, x.c, x.p, x.w];
  assert.deepEqual(r.map(x => [x.t, x.ev]), [['wb_concepts', 'archive'], ['wb_project_phases', 'edit'], ['wb_items', 'move']]);
  assert.deepEqual(place(r[1]), ['place', 'o1', 'c1', 'p1', 'i1'], 'مرحلة تحت مفهوم مؤرشف تبقى في مكانها');
  assert.deepEqual(place(r[2]), ['place', 'o1', 'c2', 'p2', 'i1'], 'المنقول يُعدّ في مكانه الجديد');
  await as(1);
  await run("update wb_items set portfolio_override_id=null where id='i1'; update wb_concepts set archived_at=null, status='active' where id='k1';");
  await run("insert into wb_items(id,name,parent_id,entity_type) values('d1','يُحذف نهائياً','k1','مشروع'); insert into wb_project_phases(id,item_id,name_ar) values('d1a','d1','أ'),('d1b','d1','ب'); insert into wb_risks(id,item_id,title,likelihood,impact) values('d1r','d1','خطر',2,2);");
  m = await maxId();
  await as(1); await run("delete from wb_items where id='d1'");
  r = await raw(m);
  assert.equal(r.length, 4);
  for (const x of r) assert.deepEqual(place(x), ['place', 'o1', 'c1', 'p1', 'd1'], x.t);
  assert.equal(new Set(r.map(x => x.op)).size, 1);
  await as(1);
  let L = await lines({ ev: ['delete'] });
  assert.equal(L[0].table, 'wb_items'); assert.equal(L[0].n, 4);
  assert.deepEqual(L[0].kinds, { wb_items: 1, wb_project_phases: 2, wb_risks: 1 });
  await run("insert into wb_concepts(id,name,portfolio_id,council_id) values('kx','مجلس قديم','p2','c1'); insert into wb_formations(id,concept_id,council_id,name_ar) values('fx','kx','c1','تشكيل'); insert into wb_individuals(id,name_ar,phone,email) values('n1','سالم الأحمد','0551234567','U2@x '); insert into wb_formation_members(formation_id,individual_id) values('fx','n1');");
  m = await maxId();
  await run("delete from wb_formations where id='fx'; update wb_concepts set name='مجلس قديم معدّل' where id='kx';");
  r = await raw(m);
  assert.ok(r.length >= 3); for (const x of r) assert.deepEqual([x.c, x.p], ['c2', 'p2'], x.t + ': مجلس المحفظة يغلب المكتوب');
  await as(1); m = await maxId();
  await run("select wb_merge_councils('c3','c2')");
  r = await raw(m);
  assert.ok(r.some(x => x.new_row?.merged_into === 'c2' && x.ev === 'move'));
  ok('المكان يبقى بعد الأرشفة والنقل والحذف والدمج، والمجلس الفعلي يغلب المكتوب');

  /* ─── ربط مجلس بكيان آخر، وأسماء ما يشير إليه السجل ─── */
  m = await maxId(); await as(1);
  await run("insert into wb_council_orgs(id,org_id,council_id,role,valid_from,source) values('co1','o2','c1','founding','2026-12-01','manual')"); await run("update wb_council_orgs set deleted_at=now() where id='co1'");
  r = await raw(m);
  assert.deepEqual(r.map(x => [x.ev, x.name, x.o, x.c]), [['add', 'كيان ب', 'o1', 'c1'], ['delete', 'كيان ب', 'o1', 'c1']], 'الربط تحت كيان المجلس نفسه، وباسم الكيان المربوط');
  await as(1);
  assert.ok((await lines({ node: { b: 'place', o: 'o1', c: 'c1' } })).some(x => x.table === 'wb_council_orgs'));
  assert.ok(!(await summary()).tree.some(t => t[1] === 'o2' && t[2] === 'c1'), 'ولا عقدة لمجلس تحت كيان ليس كيانه');
  await root_();   /* الجداول تُكتب بدوالها؛ والمطلوب هنا اسم المشار إليه */
  await run(`insert into wb_annual_plans(id,year,org_id,purpose) values('ap1',2027,'o1','خطة'),('ap2',2027,null,'خطة أخرى'); insert into wb_annual_targets(id,year,plan_id,title,unit,goal) values('at0',2027,'ap1','إيرادات الكيان','ر.س',10);
    insert into wb_annual_links(id,year,plan_id,target_id) values('al1',2027,'ap2','at0'); insert into wb_entities(id,name) values('en1','وزارة'); insert into wb_assessments(id,target_type,target_id) values('as1','entity','en1');`);
  await as(1);
  const refs = Object.fromEntries((await events()).filter(x => ['wb_annual_links', 'wb_assessments'].includes(x.table)).map(x => [x.table, x.refs.target_id]));
  assert.deepEqual(refs, { wb_annual_links: [null, 'إيرادات الكيان'], wb_assessments: [null, 'وزارة'] });
  ok('ربط المجلس في مكانه وباسم الكيان، والهدف والجهة بأسمائهما');

  /* ─── الخصوصية ─── */
  await as(4);
  await run(`insert into wb_tasks(id,owner_id,title,link_level,link_id,assignee) values('t-priv','${uid(4)}','MARKERX اتصل','item','i1','MARKERX');
    update wb_tasks set title='MARKERX معدل', history='[{"t":"MARKERX"}]' where id='t-priv';
    update wb_tasks set done=true, done_at=now() where id='t-priv'; update wb_tasks set link_id='i2' where id='t-priv';`);
  await as(6); await run(`insert into wb_tasks(id,owner_id,title) values('t-6','${uid(6)}','MARKER6 مالك ثان')`);
  await as(1); await run(`insert into wb_tasks(id,owner_id,title,link_level,link_id) values('t-1','${uid(1)}','مهمتي أنا','item','i1')`);
  const dump = async () => JSON.stringify([await lines(), await events(), await summary(), await rows('select * from wb_audit_list(null,null,null,null,200,0)'), await rows("select * from wb_audit_for_row('wb_tasks','t-priv')")]);
  assert.ok(!(await dump()).includes('MARKER'), 'نص مهمة الغير لا يخرج من أي دالة');
  assert.deepEqual(await lines({ q: 'MARKERX' }), []);
  assert.deepEqual(await lines({ who: [uid(4)], node: { w: 'i1' } }), [], 'التصفية بالمكان لا تكشفه');
  const hid = await events({ who: [uid(4)] });
  assert.deepEqual(hid.map(x => x.ev), ['move', 'complete', 'edit', 'add']);
  for (const x of hid) assert.deepEqual(Object.keys(x).sort(), ['actor', 'at', 'err', 'ev', 'hidden', 'id', 'owner', 'person', 'src', 'table', 'who']);
  assert.ok((await lines({ q: 'مهمتي' })).length === 1);
  await root_();
  assert.equal(Number(await val("select count(*) from wb_audit a where a::text like '%MARKERX%'")), 0, 'ولا في الجدول الخام');
  assert.ok(Number(await val("select count(*) from wb_audit a where a::text like '%MARKER6%'")) > 0);
  assert.equal(Number(await val("select count(*) from wb_audit a where a::text like '%0551234567%'")), 0, 'الهاتف لا يُخزَّن');
  ok('مهمة الغير: من ومتى ونوع الفعل فقط، ولا نصها في الجدول');

  /* ─── الخطّافان ─── */
  await run("begin; create or replace function wb_audit_shared_tasks() returns setof text language sql stable security definer set search_path=public as $$ values('t-priv'),('t-priv') $$;");
  await run(`select set_config('request.jwt.claims','${claims(1)}',true)`);
  const sh = await events({ who: [uid(4)] });
  assert.equal(sh.length, 4); assert.equal(sh[0].name, 'MARKERX معدل');
  assert.equal((await summary({ who: [uid(4)] })).total, 4);
  await run('rollback'); await as(1);
  assert.equal((await events({ who: [uid(4)] }))[0].hidden, true);
  await as(2); await run("update wb_items set description='بقلم سالم' where id='i2'"); await as(1);
  assert.equal((await lines({ who: [uid(2)] }))[0].person, 'سالم الأحمد');
  assert.ok((await lines({ q: 'سالم' })).some(x => x.actor === uid(2)));
  assert.equal((await summary()).people.find(p => p.actor === uid(2)).person, 'سالم الأحمد');
  await root_();
  await run("begin; insert into wb_individuals(id,name_ar,email) values('n2','آخر','u2@x')");
  assert.deepEqual(await val('select wb_audit_people()'), {}); await run('rollback');
  await run('begin; alter table wb_individuals drop column email');
  assert.deepEqual(await val('select wb_audit_people()'), {}); await run('rollback');
  ok('المهمة المشتركة تظهر ما دامت مشتركة، واسم الشخص من بريد فريد');

  /* ─── الوصول ─── */
  for (const n of [1, 2, 3, 5, 0]) {
    await as(n);
    for (const s of ['select * from wb_audit limit 1', "insert into wb_audit(table_name,action) values('x','INSERT')", "update wb_audit set name='x'", 'delete from wb_audit', "select wb_audit_name('wb_items','i1')", 'select * from wb_audit_rows(\'{}\')']) await denied(s);
    if (n) await denied('select wb_audit_prune(400)');
    if (n > 1) for (const s of ['select wb_audit_summary()', 'select * from wb_audit_lines()', 'select * from wb_audit_events()', 'select * from wb_audit_list()', "select * from wb_audit_for_row('wb_items','i1')"]) await denied(s);
  }
  await run('reset role; set role anon');
  for (const s of ['select wb_audit_summary()', 'select * from wb_audit_lines()', 'select * from wb_audit_events()', 'select * from wb_audit_list()', "select wb_audit_app_event('signin')"]) await denied(s);
  ok('لا قراءة ولا كتابة مباشرة لأي دور، والقراءة للمالك وحده');

  /* ─── الفشل لا يوقف المستخدم ─── */
  await root_(); m = await maxId();
  await run('alter function wb_council_org(text) rename to wb_council_org_x'); await as(1); await root_();   /* صلاحيات المجالس تُكتب بدوالها، فهنا بدور القاعدة وجلسة المالك */
  await run(`update wb_council_access set role='editor' where user_id='${uid(3)}' and council_id='c1'; update wb_items set deleted_at=now() where id='i2';`);
  await root_(); await run('alter function wb_council_org_x(text) rename to wb_council_org');
  r = await raw(m);
  assert.deepEqual(r.map(x => [x.ev, x.err]), [['perm', '42883'], ['delete', '42883']]);
  assert.ok(await val("select deleted_at from wb_items where id='i2'"));
  await as(1); assert.ok((await summary()).partial >= 2);
  await root_(); await run('alter table wb_audit rename to wb_audit_away'); await as(1);
  await run("update wb_items set description='والسجل غائب' where id='i1'");
  await root_(); await run('alter table wb_audit_away rename to wb_audit'); await as(1);
  assert.equal((await summary()).lost, 1);
  assert.equal(await val("select description from wb_items where id='i1'"), 'والسجل غائب');
  await run("update wb_items set deleted_at=null where id='i2'");
  ok('تعذّر التفاصيل أو السجل كله لا يوقف الحفظ، والفقد معدود');

  /* ─── المعرّف الطويل، والقيمة الطويلة، والضجيج ─── */
  const long = Array.from({ length: 90 }, (_, i) => (i * 7919 + 104729).toString(36).padStart(4, 'z')).join('').repeat(8).slice(0, 2680);
  m = await maxId(); await as(1);
  await run(`insert into wb_items(id,name,parent_id,entity_type) values('${long}','عمل بمعرّف طويل','k1','مشروع'); update wb_items set name='غُيّر' where id='${long}';`);
  r = await raw(m); assert.deepEqual(r.map(x => [x.ev, x.err]), [['add', null], ['edit', null]]);
  await as(1); assert.equal((await summary()).lost, 1);
  await run("update wb_items set description=repeat('و',300000) where id='i1'");
  const big = (await lines({}, null, null, 1))[0];
  assert.deepEqual(big.cut, ['description']); assert.ok(big.d.description[1].length < 300);
  await root_(); assert.ok(Number(await val("select max(length(new_row->>'description')) from wb_audit where table_name='wb_items' and row_id='i1'")) <= 100001);
  m = await maxId(); await as(1);
  await run("update wb_items set updated_at=now()+interval '1 minute' where id='i1'");
  await run(`select wb_set_user_council_roles('${uid(2)}','[{"council_id":"c1","role":"editor"},{"council_id":"c2","role":"viewer"}]')`);
  r = await raw(m);
  const perms = r.filter(x => x.t === 'wb_council_access');
  assert.equal(r.filter(x => x.t === 'wb_items').length, 0); assert.equal(perms.length, 1); assert.equal(perms[0].c, 'c2');
  await as(0); m = await maxId();
  await run("insert into wb_mi_meetings(id,title) values('mi1','اجتماع من MI')").catch(e => { throw new Error('wb_mi_meetings: ' + e.message); });
  assert.equal((await raw(m)).length, 0, 'وصول اجتماع MI ليس فعلاً');
  ok('المعرّف الطويل مسجَّل، والقيمة مقصوصة ومعلَّمة، والكتابة الآلية لا تُسجَّل');

  /* ─── العملية الواحدة: n وn_all ─── */
  await as(1);
  await run("insert into wb_items(id,name,parent_id,entity_type) values('j1','أ','k1','مشروع'),('j2','ب','k2','مشروع'),('j3','ج','k2','مشروع')");
  await as(1, 'struct_abc123');
  await run("update wb_items set status='paused' where id='j1'"); await run("update wb_items set status='paused' where id='j2'"); await run("update wb_items set status='archived' where id='j3'"); await run("update wb_items set deleted_at=now() where id='j2'");
  await as(6, 'struct_abc123'); await run("update wb_items set description='شخص آخر بالمعرّف نفسه' where id='j1'");
  await as(1);
  L = await lines({ who: [uid(1)] }, null, null, 1);
  assert.deepEqual([L[0].ev, L[0].n, L[0].n_all, L[0].evs], ['delete', 4, 4, { edit: 2, archive: 1, delete: 1 }], 'لا يختفي الحذف خلف التعديل');
  L = await lines({ who: [uid(1)], node: { b: 'place', o: 'o1', c: 'c1' } }, null, null, 1);
  assert.deepEqual([L[0].n, L[0].n_all], [1, 4]);
  assert.equal((await events({}, L[0].op)).length, 4);
  await run("update wb_items set sort_order=5 where id='j1'"); await run("update wb_items set sort_order=6 where id='j3'");
  L = await lines({}, null, null, 1); assert.equal(L[0].n, 2);
  await root_(); const op0 = await val("select op from wb_audit where op like 'h:%' and actor = $1 limit 1", [uid(1)]);
  assert.equal(Number(await val('select count(distinct actor) from wb_audit where op = $1', [op0])), 1);
  ok('العملية الواحدة سطر واحد لشخص واحد، و«n من n_all» يصح');

  /* ─── الصلاحيات بالمجلس، والمحذوفات، والدعوات ─── */
  await as(1);
  assert.ok((await lines({ node: { b: 'access', c: 'c2' } })).some(x => x.subject === 'u2@x'));
  assert.ok((await lines({ ev: ['perm'], q: 'التأسيسي' })).length >= 1);
  assert.ok((await lines({ ev: ['perm'], q: 'سالم' })).length >= 1);
  await run("insert into wb_items(id,name,parent_id,entity_type) values('e1','انتهت مدته','k1','مشروع'),('e2','حذف يدوي','k1','مشروع'); insert into wb_project_phases(id,item_id,name_ar) values('e1h','e1','م');");
  await as(2); await run("update wb_items set deleted_at=now()-interval '40 days' where id='e1'");
  await as(1); await run("update wb_items set deleted_at=now() where id='e2'; ");
  for (const s of ["delete from wb_items where id='e1'", "delete from wb_items where id='e2'"]) await run(s);   /* كل طلب معاملته: exec بجملتين معاملة واحدة */
  L = await lines({ ev: ['delete'], q: 'انتهت' });
  assert.deepEqual([L[0].src, L[0].actor, L[0].action, L[0].trashed.who], ['auto', null, 'DELETE', 'u2@x']);
  assert.equal((await events({}, L[0].op)).every(x => x.src === 'auto'), true, 'وما تبعه');
  L = await lines({ ev: ['delete'], q: 'يدوي' }); assert.deepEqual([L[0].src, L[0].actor], ['user', uid(1)]);
  await root_(); await run(`insert into wb_invites(email,role,invited_by,expires_at,grants) values('new@x','editor','${uid(1)}',now()+interval '3 days','[{"council_id":"c2","role":"editor"}]'),('late@x','editor','${uid(1)}',now()-interval '300 days','[]')`);
  m = await maxId(); await as(-1);
  await run(`insert into auth.users(id,email) values('${uid(7)}','late@x'),('${uid(8)}','new@x'); insert into wb_user_roles(user_id,email,role) values('${uid(8)}','new@x','pending'),('${uid(7)}','late@x','pending') on conflict do nothing;`);
  r = await raw(m);
  const by = (id) => r.filter(x => ['wb_user_roles', 'wb_council_access'].includes(x.t) && (x.new_row.user_id === id || x.new_row.email === (id === uid(8) ? 'new@x' : 'late@x')));
  assert.ok(by(uid(8)).some(x => x.src === 'invite' && x.actor === uid(1)));
  assert.ok(by(uid(7)).every(x => x.actor === null), 'دعوة منتهية لا تُنسب إلى الداعي');
  ok('الصلاحيات تُجد بالمجلس والاسم، والتفريغ الآلي «النظام»، والدعوة السارية وحدها تُنسب');

  /* ─── أحداث التطبيق ─── */
  await as(3);
  assert.equal(await val("select wb_audit_app_event('signin')"), true);
  assert.equal(await val("select wb_audit_app_event('signin')"), false);
  for (let i = 0; i < 59; i++) assert.equal(await val("select wb_audit_app_event('export','risks','csv',12)"), true, String(i));
  assert.equal(await val("select wb_audit_app_event('export','risks','csv',12)"), false, 'الحد 60 في الساعة');
  await as(2); for (const s of ["select wb_audit_app_event('export','نص حر')", "select wb_audit_app_event('delete')", "select wb_audit_app_event('export','risks','xlsx')"]) await denied(s, '22023');
  await as(1);
  const ex = (await lines({ ev: ['export'] }))[0];
  assert.deepEqual([ex.src, ex.table, ex.who, ex.d.what[1], ex.d.rows[1]], ['app', 'app', 'u3@x', 'risks', 12]);
  ok('الدخول والتصدير بحدّهما وبرموز قصيرة');

  /* ─── صفوف قديمة تُستعاد كما في docs/AUDIT.md ─── */
  await run("update wb_items set name='اسم خاطئ' where id='i1'");
  await root_();
  const bad = await val("select max(id) from wb_audit where row_id='i1' and table_name='wb_items'");
  await run(`UPDATE public.wb_items t SET (name, status) = (r.name, r.status) FROM public.wb_audit a JOIN public.wb_items live ON live.id = a.row_id
    CROSS JOIN LATERAL jsonb_populate_record(live, a.old_row) r WHERE a.id = ${bad} AND t.id = live.id;`);
  assert.deepEqual(await one("select name, status from wb_items where id='i1'"), { name: 'إدارة المشاريع', status: 'active' });
  await run("delete from wb_items where id='j1'");
  await run(`INSERT INTO public.wb_items SELECT * FROM jsonb_populate_record(NULL::public.wb_items, (SELECT old_row FROM public.wb_audit WHERE table_name='wb_items' and row_id='j1' and action='DELETE' order by id desc limit 1));`);
  assert.equal(await val("select name from wb_items where id='j1'"), 'أ');
  ok('وصفتا الاستعادة في docs/AUDIT.md');

  /* ─── الأعداد والصفحات: 6000 حدث في 300 يوم ─── */
  await run(`insert into wb_audit(at,actor,table_name,row_id,action,ev,name,branch,org_id,council_id,portfolio_id,item_id,op,src,new_row)
    select date_trunc('hour', now()) - make_interval(days => 1 + (g/5) % 299, mins => 7) + (g % 5) * interval '1 millisecond', '${uid(2)}','wb_items','g'||g,'UPDATE',
      case when g % 5 = 0 then 'complete' else 'edit' end,'حدث '||g,'place','o1',case when g % 2 = 0 then 'c1' end,null,null,'t:'||(g/5),'user','{"description":"x"}' from generate_series(0,5999) g`);
  await as(1);
  for (const f of [{ from: '2020-01-01' }, { from: '2020-01-01', ev: ['complete'], who: [uid(2)] }, { q: 'حدث 1' }, { from: new Date(Date.now() - 90 * 864e5).toISOString(), to: new Date(Date.now() - 30 * 864e5).toISOString(), who: [uid(2)] }]) {
    const s = await summary(f);
    assert.equal(sum(s.tree.map(t => t[5])), s.total); assert.equal(sum(Object.values(s.days)), s.total);
    if (f.q) continue;
    const seenOp = new Set(), seenId = new Set(); let b = null, id = null, last = null, n = 0;
    for (;;) { const pg = await lines(f, b, id, 47); for (const x of pg) { assert.ok(!seenOp.has(x.op)); seenOp.add(x.op); n += x.n; assert.ok(last == null || x.at <= last); last = x.at; } if (pg.length < 47) break; b = pg.at(-1).at; id = pg.at(-1).cur_id; }
    assert.equal(n, s.total);
    b = id = null;
    for (;;) { const pg = await events(f, null, b, id, 200); for (const x of pg) { assert.ok(!seenId.has(x.id)); seenId.add(x.id); } if (pg.length < 200) break; b = pg.at(-1).at; id = pg.at(-1).id; }
    assert.equal(seenId.size, s.total);
  }
  ok('مجموع الشجرة = مجموع الأيام = الإجمالي، والصفحات بلا تكرار ولا فجوة');

  /* ─── الاحتفاظ ─── */
  await as(1);
  await run("insert into wb_items(id,name,parent_id,entity_type,orbit_decision) values('q1','عمل بسؤال','k1','مشروع','هل نعتمد؟'); select wb_withdraw_pending('q1','سبب السحب المهم');");
  await root_();
  await run("update wb_audit set at = now() - interval '400 days' where table_name <> 'app'");
  await assert.rejects(run('select wb_audit_prune(364)'));
  await run('select wb_audit_prune(365)');
  const left = await rows("select table_name t, action a, ev, err, old_row o, new_row n from wb_audit where at < now() - interval '365 days'");
  assert.ok(left.length > 10);
  const keep = (x) => x.t === 'wb_decisions' || x.a === 'DELETE' || ['perm', 'delete'].includes(x.ev) || x.err || (x.n && ('withdrawn_reason' in x.n || 'merged_into' in x.n)) || (x.t === 'wb_items' && x.o?.orbit_decision !== x.n?.orbit_decision);
  assert.deepEqual(left.filter(x => !keep(x)), []);
  for (const [k, f] of [['سبب السحب', x => x.n && 'withdrawn_reason' in x.n], ['الدمج', x => x.n && 'merged_into' in x.n], ['الصلاحيات', x => x.ev === 'perm'], ['الحذف', x => x.ev === 'delete'], ['err', x => x.err]]) assert.ok(left.some(f), k);
  ok('الاحتفاظ: الدائم باقٍ والباقي سنة، و364 يوماً مرفوضة');

  /* الترحيلات اللاحقة تُطبَّق فوقه بلا خطأ */
  for (const f of after) await run(await text('supabase/migrations/' + f));
} catch (e) { console.error(e.stack || e.message, e.code || '', e.detail || '', e.where || ''); process.exitCode = 1; }
finally { await db.close(); }
