/* v6_118 «بطاقات الخطة» فوق ترحيلات الريبو كلها (PGlite). في الريبو: tests/sql/plan-cards.mjs. أسماء مخترعة وحدها.
   CARDS_119=1: الفحص نفسه على دوال v6_119 التي حلّت محل دوال v6_118. ولا يتفرّع إلا ما غيّرته v6_119 (مفاتيح الرد، وskipped بسببه، وحدّ الأيام لكل شخص) */
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
const ROOT = new URL('../../', import.meta.url);
const SQL = new URL('supabase/migrations/v6_118_plan_cards.sql', ROOT);
const require = createRequire(process.env.PGLITE_ROOT ? process.env.PGLITE_ROOT + '/package.json' : import.meta.url);
const { PGlite } = require('@electric-sql/pglite');
const { btree_gist } = require('@electric-sql/pglite/contrib/btree_gist');
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');
const text = (p) => readFile(new URL(p, ROOT), 'utf8');
const ok = (m) => console.log('✓ ' + m);
process.on('uncaughtException', (e) => { console.error('✗', e.code || '', String(e.message).slice(0, 900), e.where ? String(e.where).slice(0, 500) : '', String(e.stack).split('\n').filter(l => l.includes('plan-cards')).slice(0, 4).join('\n')); process.exit(1); });

const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
await db.exec(await text('tests/sql/fixtures/activity-base.sql'));
await db.exec('alter database postgres set search_path=public,extensions; set search_path=public,extensions;');
await db.exec('alter table wb_individuals add column sector text, add column notes text;');
await db.exec(`do $$ declare t text; begin foreach t in array array['wb_portfolios','wb_items','wb_project_phases','wb_formations','wb_formation_members','wb_formation_entities','wb_individuals','wb_entities'] loop
  execute format('alter table %I enable row level security',t);
  execute format('create policy %I on %I for select to authenticated using((select wb_can_read()))',t||'_read',t);
  execute format('create policy %I on %I for all to authenticated using((select wb_can_write())) with check((select wb_can_write()))',t||'_write',t); end loop; end $$;`);
for (const f of (await readdir(new URL('supabase/migrations', ROOT))).filter(f => f.endsWith('.sql') && f !== 'v6_118_plan_cards.sql').sort(new Intl.Collator('en', { numeric: true }).compare)) {
  if (f === 'v6_115_people_sharing.sql') await db.exec(await text('tests/sql/fixtures/people-seed.sql'));
  try { await db.exec(await text('supabase/migrations/' + f)); } catch { try { await db.exec('ROLLBACK'); } catch { /* */ } }
}
const CORE = Object.values((await db.query(`select prosrc from pg_proc where proname='wb_snap_capture_core'`)).rows[0])[0];
const sql = await readFile(SQL, 'utf8');
await db.exec(sql);
const verify = (await db.exec(sql)).at(-1).rows[0];
assert.deepEqual(Object.entries(verify).filter(([, v]) => v !== true), []); ok('الترحيل مرتين، وجدول التحقق كله true');
assert.deepEqual((await db.query(await text('docs/sql/v6_118_verify.sql'))).rows[0], verify);
const N119 = process.env.CARDS_119 === '1';
if (N119) { await db.exec(await text('supabase/migrations/v6_119_card_answers.sql')); assert.deepEqual((await db.query(await text('docs/sql/v6_118_verify.sql'))).rows[0], verify); ok('v6_119 فوقه، وتحقق v6_118 ما زال كله true'); }
/* سطر متروك: v6_119 يقول أي مطلوب ولماذا */
const skip = (entry, req, why) => N119 ? { entry, req, why } : { entry };
/* عينة card-open.json تشترك فيها الصفحتان، وقد تحمل مفاتيح v6_119: المقارنة على مفاتيح v6_118 */
const bare = (p) => ({ ...p, cards: p.cards.map(({ head: _h, ...c }) => ({ ...c, reqs: c.reqs.map(({ offer: _o, ...q }) => q), updates: [] })) });

const val = async (s, p) => Object.values((await db.query(s, p)).rows[0] || {})[0];
/* تنفيذ بهوية مستخدم n (0 = الخادم) */
async function as(n, s, p = []) {
  await db.query(`select set_config('request.jwt.claims',$1,false)`, [n ? JSON.stringify({ role: 'authenticated', sub: `00000000-0000-0000-0000-00000000000${n}` }) : '{"role":"service_role"}']);
  await db.exec(`set role ${n ? 'authenticated' : 'service_role'}`);
  try { return Object.values((await db.query(s, p)).rows[0] || {})[0]; } finally { await db.exec('reset role'); }
}
const no = (p, re) => assert.rejects(p, (e) => re.test(`${e.code} ${e.message}`));
const U = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const send = (t, body) => as(0, 'select wb_card_send($1,$2)', [t, body]);
const open = (t) => as(0, 'select wb_card_open($1)', [t]);
const calm = () => db.exec('update wb_card_links set min_n=0, day_n=0');
const today = String(await val(`select (now() at time zone 'Asia/Riyadh')::date::text`));

/* بذرة: بطاقتان لـp (أساس ومساهم مع q)، وبطاقة لـq في مجلس آخر */
await db.exec(`insert into wb_brands(id,name,org_id) values('br1','براند أ','oa');
 update wb_councils set seat_count=3 where id='a2';
 insert into wb_items(id,name,entity_type,parent_id,card_type,brand_id) values('k1','خطة أ','مشروع','ca','brand','br1'),('k2','خطة أ2','مشروع','ca','project',null),('k3','خطة ب','مشروع','cb','brand',null);
 insert into wb_project_phases(id,item_id,name_ar,start_date,end_date,sort_order,description_ar) values('g1','k1','تجهيز',date_trunc('month',now())::date,(date_trunc('month',now())+interval '1 month -1 day')::date,1,'هذا الشهر'),('g2','k1','تأسيسي','2030-02-01','2030-02-28',2,null),('g3','k3','تجهيز','2030-01-01','2030-01-31',1,null);
 insert into wb_item_finance(item_id,budget) values('k1',987654) on conflict do nothing;
 insert into wb_card_people(item_id,individual_id,role) values('k1','p','main'),('k1','q','contributor'),('k2','p','main'),('k3','q','main');
 insert into wb_card_reqs(id,item_id,phase_id,kind,title,council_id,sort_order) values('r1','k1','g1','members','قائمة الأعضاء','a2',1),('r2','k1','g2','date','موعد الانعقاد',null,2),('r3','k1',null,'text','وثيقة',null,3),('r4','k2',null,'members','أعضاء بلا مجلس',null,1);`);

/* ─── الروابط ─── */
await no(as(2, `select wb_card_link('new','p',current_date+30)`), /42501/);
await no(as(1, `select token from wb_card_links`), /42501/);
await no(as(0, `select token from wb_card_links`), /42501/);
const T = (await as(1, `select wb_card_link('new','p',current_date+30)`)).token, Q = (await as(1, `select wb_card_link('new','q',current_date+30)`)).token;
assert.match(T, /^[0-9a-f]{64}$/); assert.equal((await as(1, `select wb_card_link('copy','p')`)).token, T);
assert.equal((await db.query('select count(*) n from wb_audit where table_name=$1', ['wb_card_links'])).rows[0].n, 0);
assert.ok(!JSON.stringify((await db.query('select * from wb_audit')).rows).includes(T)); ok('الرابط للمالك وحده، ولا يُقرأ الرمز من الجدول ولا يدخل السجل');

/* ─── الفتح: القائمة الثابتة ─── */
let P = await open(T);
assert.deepEqual(P.cards.map(c => c.id).sort(), ['k1', 'k2']);
const CARD = ['carries', 'gates', 'id', 'mine_at', 'name', 'owner', 'portfolio', 'reqs', 'role', 'type', 'updates', ...(N119 ? ['head'] : [])].sort();
for (const c of P.cards) assert.deepEqual(Object.keys(c).sort(), CARD);
assert.deepEqual(Object.keys(P).sort(), ['cards', 'ok', 'person', 'today', 'until']);
assert.deepEqual(Object.keys(P.cards[0].gates[0]).sort(), ['done_on', 'end', 'id', 'name', 'reported_on', 'start', 'status', 'when']);
assert.ok(!/987654|phone|email|token|council_id/.test(JSON.stringify(P)));
assert.deepEqual((await open(Q)).cards.map(c => c.id).sort(), ['k1', 'k3']); ok('كل رابط يعيد بطاقات صاحبه وحدها، بحقول ثابتة');
for (const bad of ['x', 'f'.repeat(64), '', null]) assert.equal((await open(bad)).code, 'link');

/* ─── الإرسال مرة واحدة، و«لا جديد» ─── */
const E1 = U(1), E2 = U(2), E3 = U(3), E4 = U(4);
const body = { key: U(100), cards: [{ id: 'k2' }, { id: 'k1', done: 'أُرسلت الدعوة', next: 'الانعقاد', blocker: { text: 'لا مالك', with: 'manager' },
  gate: { id: 'g1', on: today, evidence: 'محضر' },
  entries: [{ id: E1, req: 'r1', name: 'عضو أول', title: 'عضو', stage: 'agreed' }, { id: E2, req: 'r1', name: 'سالم', stage: 'named' }, { id: E3, req: 'r1', name: 'عضو ثالث', stage: 'approached' }, { id: U(9), req: 'r2', on: today }, { id: U(10), req: 'r3', text: 'https://example.com/0512345678' }] }] };
let r = await send(T, body); assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.again, false);
r = await send(T, body); assert.equal(r.again, true);
assert.deepEqual((await db.query('select item_id, nothing from wb_card_updates order by item_id')).rows, [{ item_id: 'k1', nothing: false }, { item_id: 'k2', nothing: true }]);
assert.equal(Number(await val('select count(*) from wb_card_entries')), 5); ok('الإرسال مرتين يُحفظ مرة، وما لم يُلمس «لا جديد»');
const recs = await val(`select recs::text from wb_card_updates where item_id='k1'`); assert.ok(!recs.includes('عضو أول') && recs.includes('"n": 3')); ok('سطر التحديث يحمل عدد الأعضاء لا أسماءهم');
assert.equal(await val(`select status from wb_project_phases where id='g1'`), 'not_started'); assert.equal(await val(`select reported_on::text from wb_project_phases where id='g1'`), today); ok('الرابط لا يغيّر حالة البوابة');

/* ─── الرفض: بطاقة غيره، وجوال، وطول، ومستقبل، وبوابة غيره؛ ولا يُحفظ شيء ─── */
const n0 = await val('select count(*) from wb_card_updates');
const bads = [[{ id: 'k3', done: 'x' }, 'stale'], [{ id: 'k1', done: 'اتصل 05٠ 123 4567 8'.replace('05٠ 123 4567 8', '0501234567') }, 'contact'], [{ id: 'k1', next: 'a@b.co' }, 'contact'], [{ id: 'k1', done: 'ا'.repeat(301) }, 'long'],
  [{ id: 'k1', gate: { id: 'g1', on: '2099-01-01' } }, 'invalid'], [{ id: 'k1', gate: { id: 'g3', on: today } }, 'stale'], [{ id: 'k1', entries: [{ id: U(20), req: 'r4', name: 'اسم' }] }, 'stale'],
  [{ id: 'k1', entries: [{ id: 'nope', req: 'r1', name: 'اسم' }] }, 'invalid'], [{ id: 'k1', entries: [{ id: U(21), req: 'r2', on: '2030-02-10' }] }, 'invalid'], [{ id: 'k1', entries: [{ id: U(20), req: 'r1', name: 'محمد ٠٥٠١٢٣٤٥٦٧' }] }, 'contact']];
await calm(); let i = 200;
for (const [c, code] of bads) assert.equal((await send(T, { key: U(i++), cards: [{ id: 'k2', done: 'لا يُحفظ' }, c].filter((x, j) => j || c.id !== 'k2') })).code, code, JSON.stringify(c));
assert.equal(await val('select count(*) from wb_card_updates'), n0); ok('المرفوض يُرفض كله ولا يُحفظ منه شيء');
/* المساهم لا يمس سطر غيره */
r = await send(Q, { key: U(300), cards: [{ id: 'k1', entries: [{ id: E1, req: 'r1', name: 'تغيير' }] }] });
assert.deepEqual(r.skipped, [skip(E1, 'r1', 'taken')]); assert.equal(await val('select name from wb_card_entries where id=$1', [E1]), 'عضو أول'); ok('لا يعدّل أحد سطر غيره');

/* ─── من يقرأ ─── */
const rows = (n, t) => as(n, `select count(*)::int from ${t}`);
assert.deepEqual([await rows(2, 'wb_card_entries'), await rows(4, 'wb_card_entries'), await rows(5, 'wb_card_entries')], [5, 0, 0]);
assert.ok(await rows(4, 'wb_card_updates') > 0); assert.equal(await rows(5, 'wb_card_updates'), 0);
await no(as(2, `update wb_card_updates set done='x'`), /42501/); await no(as(2, `insert into wb_card_updates(item_id,channel,send_key) values('k1','link',gen_random_uuid())`), /42501/);
await no(as(4, `select wb_card_members('r1','[]')`), /42501/); await no(as(3, `select wb_card_members('r1','[]')`), /42501/); await no(as(5, `select wb_card_review((select id from wb_card_updates where gate_id='g1'),'confirm')`), /42501|غير موجود/);
assert.equal(await as(5, `select count(*)::int from wb_card_links_state() where person_id='p'`), 0); ok('الأسماء المقترحة لمن يكتب، والتحديث لمن يرى، ولا تعديل مباشر');

/* ─── الأعضاء ─── */
/* الشاشة ترسل الاسم والصفة كما رأتهما */
const mem = async (req, x, n = 2) => { for (const e of x) if (!('name' in e)) Object.assign(e, (await db.query('select name, title from wb_card_entries where id=$1', [e.entry])).rows[0]); return as(n, 'select wb_card_members($1,$2)', [req, JSON.stringify(x)]); };
const seen = async (id) => val(`select coalesce(name, value_text, value_on::text, '') from wb_card_entries where id=$1`, [id]);
await no(mem('r1', [{ entry: E1 }]), /42501/);   /* يكتب في مجلس العمل لا في مجلس المقاعد */
await db.exec(`insert into wb_council_access(user_id,council_id,role) values('00000000-0000-0000-0000-000000000002','a2',null)`);
let m = await mem('r1', [{ entry: E1 }, { entry: E2 }, { entry: E3 }]);
assert.deepEqual(m.rows.map(x => x.code || x.status), ['invited', 'same_name', 'invited']); ok('الاسم الموجود يُسأل عنه ولا يُربط، ومن وافق «مدعو» لا «مثبت»');
assert.deepEqual((await db.query(`select name,title from wb_card_entries where id=$1`, [E1])).rows[0], { name: null, title: null });
const undo1 = m.undo;
P = await open(T); let R = P.cards.find(c => c.id === 'k1').reqs[0]; assert.deepEqual([R.needed, R.filled, R.entries.length], [3, 2, 3]); assert.equal(R.entries.find(e => e.id === E1).name, 'عضو أول'); assert.equal(R.entries.find(e => e.id === E1).seat, 'invited');
m = await mem('r1', [{ entry: E2, person: 'p' }]); assert.equal(m.rows[0].seat, 3); const undo2 = m.undo;
await calm(); await send(T, { key: U(301), cards: [{ id: 'k1', entries: [{ id: E4, req: 'r1', name: 'رابع' }, { id: U(5), req: 'r1', name: 'سالم آخر' }] }] });
m = await mem('r1', [{ entry: E4 }, { entry: U(5), person: 'p' }]); assert.deepEqual(m.rows.map(x => x.code || x.already), ['full', true]); assert.equal((await open(T)).cards.find(c => c.id === 'k1').reqs[0].entries.length, 4); ok('الامتلاء يقف ويسأل، ومن له مقعد يُربط به بلا تكرار');
r = await send(T, { key: U(302), cards: [{ id: 'k1', entries: [{ id: E1, req: 'r1', name: 'بعد التأكيد' }] }] }); assert.deepEqual(r.skipped, [skip(E1, 'r1', 'confirmed')]);
/* العينة التي تعمل عليها صفحة الجوال وصفحة المكتب بشكل ما تعيده القاعدة نفسه */
await calm();
const shape = (v) => Array.isArray(v) ? '[]' : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(x => [x, shape(v[x])])) : 0;
const fixture = bare(JSON.parse(await text('tests/fixtures/card-open.json'))), real = bare(await open(T));
assert.deepEqual(shape(fixture), shape(real));
for (const part of ['gates', 'reqs']) for (const x of fixture.cards[0][part]) assert.deepEqual(shape(x), shape(real.cards.find(c => c.id === 'k1')[part][0]));
ok('عينة الاختبار بحقول القاعدة نفسها');
await as(2, 'select wb_card_undo($1)', [m.undo]); await as(2, 'select wb_card_undo($1)', [undo2]);
assert.equal(await val('select name from wb_card_entries where id=$1', [E2]), 'سالم'); assert.equal(Number(await val(`select count(*) from wb_council_seats where council_id='a2' and seat_no<=3 and status<>'vacant'`)), 2);
/* مقعد بصفة لا يُعطى بلا اختيار */
await db.exec(`update wb_council_seats set title='الرئيس' where council_id='a2' and seat_no=3`);
m = await mem('r1', [{ entry: E4 }]); assert.equal(m.rows[0].code, 'choose_seat'); assert.deepEqual(m.rows[0].free, [{ no: 3, title: 'الرئيس' }]);
m = await mem('r1', [{ entry: E4, seat: 1 }]); assert.equal(m.rows[0].code, 'taken');
m = await mem('r1', [{ entry: E4, seat: 3 }]); assert.equal(m.rows[0].status, 'proposed');
assert.equal(await val(`select affiliation from wb_resource_orgs where org_id='oa' and individual_id=(select individual_id from wb_card_entries where id=$1) and deleted_at is null`, [E4]), 'external');
await as(2, 'select wb_card_undo($1)', [m.undo]); assert.equal(await val(`select title||status from wb_council_seats where council_id='a2' and seat_no=3 and deleted_at is null`), 'الرئيسvacant');
const made = await val(`select count(*) from wb_individuals where id like 'ind\\_%' and deleted_at is null`);
await as(2, 'select wb_card_undo($1)', [undo1]); assert.equal(Number(await val(`select count(*) from wb_individuals where id like 'ind\\_%' and deleted_at is null`)), Number(made) - 2); ok('التراجع يعيد المقعد وصفته والاسم، ويحذف الفرد المنشأ وحده');
await no(as(2, 'select wb_card_undo($1)', [undo1]), /تغيّر/);
await send(T, { key: U(303), cards: [{ id: 'k2', entries: [{ id: U(30), req: 'r4', name: 'بلا مجلس' }] }] }); m = await mem('r4', [{ entry: U(30) }]); assert.equal(m.code, 'no_council'); ok('بلا مجلس: يُحفظ الاسم ولا يُؤكد');
await no(as(2, `select wb_card_return($1,'سبب','اسم قديم')`, [U(30)]), /تغيّر/); await as(2, `select wb_card_return($1,'اكتب الاسم الثلاثي',$2)`, [U(30), await seen(U(30))]); await calm(); P = await open(T); assert.equal(P.cards.find(c => c.id === 'k2').reqs[0].entries[0].reason, 'اكتب الاسم الثلاثي');
await send(T, { key: U(304), cards: [{ id: 'k2', entries: [{ id: U(30), req: 'r4', name: 'الاسم الثلاثي' }] }] }); assert.equal(await val('select state from wb_card_entries where id=$1', [U(30)]), 'proposed');
await send(T, { key: U(305), cards: [{ id: 'k2', entries: [{ id: U(30), req: 'r4', remove: true }] }] }); assert.equal(await val(`select state||coalesce(name,'-') from wb_card_entries where id=$1`, [U(30)]), 'withdrawn-'); ok('المُعاد يُعدَّل ويعود، والمحذوف يُمحى اسمه');

/* مجلس بلا كيان: الفرد يُنشأ بلا انتماء */
await db.exec(`insert into wb_councils(id,name_ar,seat_count) values('cx','مجلس بلا كيان',2); insert into wb_council_access(user_id,council_id,role) values('00000000-0000-0000-0000-000000000002','cx',null); update wb_card_reqs set council_id='cx' where id='r4'`);
await send(T, { key: U(306), cards: [{ id: 'k2', entries: [{ id: U(31), req: 'r4', name: 'فرد بلا كيان' }] }] }); m = await mem('r4', [{ entry: U(31) }]); assert.equal(m.rows[0].made, true, JSON.stringify(m)); await as(2, 'select wb_card_undo($1)', [m.undo]);

/* ─── البوابة ─── */
const up = await val(`select id from wb_card_updates where gate_id='g1' and gate_state='pending'`), q0 = Number(await val(`select count(*) from wb_snap_queue`));
const back = await as(2, `select wb_card_review($1,'confirm')`, [up]);
assert.equal(await val(`select status||progress||done_on||coalesce(reported_on::text,'-') from wb_project_phases where id='g1'`), `completed100${today}-`);
assert.equal(await val('select gate_state from wb_card_updates where id=$1', [up]), 'confirmed'); assert.equal(Number(await val(`select count(*) from wb_snap_queue`)) - q0, 1);
await no(as(2, `select wb_card_review($1,'confirm')`, [up]), /لم يعد/);
await as(2, 'select wb_card_undo($1)', [back]); assert.equal(await val(`select status||reported_on||coalesce(done_on::text,'-') from wb_project_phases where id='g1'`), `not_started${today}-`);
const ret = await as(2, `select wb_card_review($1,'return','ينقص الدليل')`, [up]); assert.equal(await val(`select reported_on from wb_project_phases where id='g1'`), null); await as(2, 'select wb_card_undo($1)', [ret]);
await as(2, `update wb_project_phases set status='completed' where id='g1'`); assert.equal(await val('select gate_state from wb_card_updates where id=$1', [up]), 'confirmed'); assert.equal(await val(`select done_on::text from wb_project_phases where id='g1'`), today); ok('التأكيد مرة واحدة ولقطة واحدة، والتراجع والإعادة، والإغلاق من صفحة العمل يختم البلاغ');
await as(2, `select wb_card_review($1,'reply','وصل')`, [up]); assert.equal(await val('select reply from wb_card_updates where id=$1', [up]), 'وصل');

/* ─── المكتب، والإيقاف، والحد ─── */
r = await as(2, `select wb_card_office_send('k1','p',$1,'{"done":"نيابة"}')`, [U(400)]); assert.equal(r.again, false); assert.equal((await as(2, `select wb_card_office_send('k1','p',$1,'{"done":"نيابة"}')`, [U(400)])).again, true);
await no(as(5, `select wb_card_office_send('k1','p',$1,'{"done":"x"}')`, [U(401)]), /42501/);
await calm(); let last; for (let j = 0; j < 21; j++) last = await open(T); assert.equal(last.code, 'rate'); ok('حد الطلبات');
const N = (await as(1, `select wb_card_link('new','p',current_date+30)`)).token; assert.notEqual(N, T); assert.deepEqual(await open(T), await open('f'.repeat(64)));
await as(1, `select wb_card_link('stop','p')`); assert.equal((await open(N)).code, 'link');
await db.exec(`update wb_card_links set expires_at=now()-interval '1 second' where person_id='q'`); assert.equal((await open(Q)).code, 'link'); ok('الموقوف والمنتهي والمجهول جواب واحد');
await no(db.exec(`insert into wb_items(id,name,entity_type,parent_id,card_type,brand_id) values('k9','x','مشروع','ca','brand','br1')`), /23505/);
assert.equal(Number(await val(`select count(*) from wb_audit where err is not null`)), 0); assert.equal(Number(await val('select case when is_called then last_value else 0 end from wb_audit_lost')), 0);
ok('بطاقة براند حية واحدة، ولا حدث مفقود من السجل');

/* ═══ ما كشفه النقد: حالة لكل خلل ═══ */
await db.exec(`update wb_councils set seat_count=8 where id='a2'; insert into wb_items(id,name,entity_type,parent_id,card_type) values('z1','بطاقة ز','مشروع','ca','project');
 insert into wb_card_people(item_id,individual_id) values('z1','p'); insert into wb_card_reqs(id,item_id,kind,title,council_id,needed) values('zr','z1','members','أعضاء','a2',null),('z3','z1','members','الأسماء الثلاثة','a2',3),('zt','z1','text','تسمية مدير',null,null);
 insert into wb_project_phases(id,item_id,name_ar,start_date,end_date,sort_order,description_ar,import_batch) values('zg','z1','متأخرة',current_date-60,current_date-10,1,'ميزانية المرحلة 250 ألف',null),('zh','z1','لاحقة','2030-01-01','2030-01-31',2,'فبراير، قبل رمضان','p27-cards-1');`);
const Z = (await as(1, `select wb_card_link('new','p',current_date+30)`)).token; let zk = 600;
const zs = async (c, key = U(zk++)) => { await calm(); return send(Z, { key, cards: [{ id: 'z1', ...c }] }); };
const zc = async () => { await calm(); return (await open(Z)).cards.find(c => c.id === 'z1'); }, zreq = async (id) => (await zc()).reqs.find(x => x.id === id);
const zm = (id, name, x = {}) => ({ id, req: 'zr', name, ...x });
/* 1 اسم تغيّر قبل التأكيد */
await zs({ entries: [zm(U(601), 'محمد الأول')] }); await zs({ entries: [zm(U(601), 'خالد الثاني')] });
m = await mem('zr', [{ entry: U(601), name: 'محمد الأول', title: null, person: 'q' }]); assert.equal(m.rows[0].code, 'gone'); assert.equal(await val('select name from wb_card_entries where id=$1', [U(601)]), 'خالد الثاني'); ok('لا يؤكد المكتب اسماً غير الذي رآه');
/* 2 مقعد امتلأ بين القراءة والكتابة (يُحاكى بزناد عند قفل المقعد) */
m = await mem('zr', [{ entry: U(601) }]); assert.equal(m.rows[0].ok, true); const zu = m.undo, who = m.rows[0].person, seatNo = m.rows[0].seat;
await db.exec(`update wb_council_seats set status='vacant', individual_id=null where council_id='a2' and seat_no=8`);
await zs({ entries: [zm(U(602), 'مرشح السباق')] });
const people0 = await val(`select count(*) from wb_individuals`);
await db.exec(`create function zz_race() returns trigger language plpgsql as $$ begin if new.seat_no=7 then new.status:='confirmed'; new.individual_id:='q'; end if; return new; end $$; create trigger zz_race before insert on wb_council_seats for each row execute function zz_race()`);
m = await mem('zr', [{ entry: U(602), seat: 7 }]); await db.exec('drop trigger zz_race on wb_council_seats; drop function zz_race()');
assert.equal(m.rows[0].code, 'taken'); assert.equal(await val(`select individual_id from wb_council_seats where council_id='a2' and seat_no=7`), 'q'); assert.equal(await val(`select count(*) from wb_individuals`), people0); ok('مقعد شُغل قبل لحظة لا يُستبدل، ولا يُنشأ فرد بلا مقعد');
/* 3 «وافق» بعد التأكيد: على سطره وحده، والمقعد لا يتغير؛ والاسم لا يُقبل */
r = await zs({ entries: [{ id: U(601), req: 'zr', stage: 'agreed' }] }); assert.deepEqual(r.skipped, []);
let zq = await zreq('zr'); assert.deepEqual([zq.entries[0].stage, zq.entries[0].seat], ['agreed', 'proposed']); assert.deepEqual((await zc()).updates[0].recs, [{ req: 'zr', title: 'أعضاء', kind: 'members', stages: 1 }]);
r = await zs({ entries: [{ ...zm(U(601), 'تغيير'), stage: 'named' }] }); assert.deepEqual(r.skipped, [skip(U(601), 'zr', 'confirmed')]); ok('بعد التأكيد يُبلّغ أنه وافق، ولا يغيّر الاسم ولا المقعد');
/* 4 دمج المورد: العضو يبقى على البطاقة */
await db.exec(`insert into wb_individuals(id,name_ar) values('mg','المدموج فيه')`); await db.query(`update wb_council_seats set individual_id='mg' where council_id='a2' and individual_id=$1`, [who]); await db.query('update wb_individuals set deleted_at=now() where id=$1', [who]);
assert.equal((await zreq('zr')).entries[0].name, 'المدموج فيه'); await db.query('update wb_individuals set deleted_at=null where id=$1', [who]); await db.query(`update wb_council_seats set individual_id=$1 where council_id='a2' and individual_id='mg'`, [who]); ok('دمج المورد لا يُخفي العضو');
/* 5 التراجع: سطران لمقعد واحد، وفرد استُعمل */
await zs({ entries: [zm(U(603), 'خالد مكرر')] }); m = await mem('zr', [{ entry: U(603), person: who }]); assert.equal(m.rows[0].already, true);
await db.query(`update wb_card_entries set decided_at=now()+interval '1 minute' where id=$1`, [U(601)]);
await no(as(2, 'select wb_card_undo($1)', [zu]), /تغيّر المقعد/); await as(2, 'select wb_card_undo($1)', [m.undo]);
await db.query(`update wb_brands set owner_individual_id=$1 where id='br1'`, [who]); await as(2, 'select wb_card_undo($1)', [zu]);
assert.equal(await val('select deleted_at from wb_individuals where id=$1', [who]), null); assert.equal(await val('select individual_id from wb_council_seats where council_id=$1 and seat_no=$2 and deleted_at is null', ['a2', seatNo]), null); ok('التراجع لا يحذف فرداً صار مالك براند، ولا يفرّغ مقعداً لسطر آخر');
/* 6 نص المطلوب لا يصل إلى من يرى فقط، ويُمحى */
await zs({ entries: [{ id: U(604), req: 'zt', text: 'اسم شخص مقترح' }] }); await zs({ entries: [{ id: U(605), req: 'zt', text: 'اسم ثانٍ' }] }); await zs({ entries: [{ id: U(605), req: 'zt', remove: true }] });
assert.ok(!/اسم شخص مقترح|اسم ثانٍ/.test(JSON.stringify([(await db.query('select * from wb_card_updates')).rows, (await db.query('select * from wb_card_entries')).rows]))); ok('ما كُتب ثم حُذف لا يبقى في سجل التحديث ولا في السطور');
/* 7 بلاغ بتاريخ قديم لا يُخفي التأخر؛ وتعديل بلاغ في موعده لا يؤخره */
const old = await val(`select (current_date-20)::text`); await zs({ gate: { id: 'zg', on: old } });
let g7 = (await db.query(`select reported_on::text r, reported_on <= end_date hides from wb_project_phases where id='zg'`)).rows[0]; assert.deepEqual(g7, { r: today, hides: false });
await db.exec(`update wb_project_phases set reported_on=end_date where id='zg'; update wb_card_updates set gate_since=current_date-10 where gate_id='zg' and gate_state='pending'`); await zs({ gate: { id: 'zg', on: old, evidence: 'محضر' } });
assert.equal(await val(`select reported_on = end_date from wb_project_phases where id='zg'`), true); ok('التأخر يُحكم بيوم وصول البلاغ الأول');
/* 8 الإغلاق ثم إعادة الفتح من صفحة العمل يعيد البلاغ؛ وتراجع «أعِدها» بعد الإغلاق مرفوض */
const pend = () => val(`select id from wb_card_updates where gate_id='zg' and gate_state='pending'`);
await as(2, `update wb_project_phases set status='completed' where id='zg'`); assert.equal(await val(`select done_on::text from wb_project_phases where id='zg'`), old); assert.equal(await pend(), undefined);
await as(2, `update wb_project_phases set status='in_progress' where id='zg'`); assert.ok(await pend()); assert.equal(await val(`select reported_on = end_date and done_on is null from wb_project_phases where id='zg'`), true);
const zr = await as(2, `select wb_card_review($1,'return','سبب')`, [await pend()]); await as(2, `update wb_project_phases set status='completed' where id='zg'`); await no(as(2, 'select wb_card_undo($1)', [zr]), /تغيّرت/); ok('لا بلاغ مؤكد على بوابة مفتوحة، ولا منتظر على مغلقة');
/* 9 وصف المرحلة، والعدد، والنقل، والاستعادة */
P = await zc(); assert.equal(P.gates.find(x => x.id === 'zg').when, null); assert.equal(P.gates.find(x => x.id === 'zh').when, 'فبراير، قبل رمضان');
assert.deepEqual([(await zreq('zr')).needed, (await zreq('z3')).needed, (await zreq('z3')).filled], [8, 3, 0]); ok('وصف المرحلة العام لا يخرج، و«الأسماء الثلاثة» تبقى ثلاثة');
await no(as(2, `update wb_card_reqs set item_id='k2' where id='zr'`), /سُجّل/); await no(as(2, `update wb_card_reqs set kind='text' where id='zr'`), /سُجّل/); await as(2, `update wb_card_reqs set title='أعضاء التأسيسي' where id='zr'`);
await db.exec(`update wb_project_phases set reported_on='2027-01-01' where id='zh'`); await no(as(2, 'select wb_card_heal()'), /42501/); await as(1, 'select wb_card_heal()'); assert.equal(await val(`select reported_on from wb_project_phases where id='zh'`), null); ok('المطلوب لا ينتقل بعد التسجيل، والاستعادة تصلح علامة البوابة');
await zs({ gate: { id: 'zh', on: today } }); await db.exec(`delete from wb_project_phases where id='zh'`); assert.equal((await zc()).updates[0].gate_state, 'gone');
/* 10 «لا جديد» لا يغطي ما قبله */
const before10 = (await zc()).updates[0]; await zs({}); P = await zc(); assert.deepEqual(P.updates[0], before10); assert.ok(P.mine_at > before10.at); ok('«لا جديد» يحدّث الوقت وحده');
/* 11 الجوال والبريد */
const cases = JSON.parse(await readFile(new URL('tests/fixtures/contact-cases.json', ROOT), 'utf8'));
for (const t of cases.refused) await no(db.query(`select wb_card_text($1,300,'x')`, [t]), /جوال/); for (const t of cases.allowed) assert.equal(await val(`select wb_card_text($1,300,'x')`, [t]), t); ok('الجوال والبريد مرفوضان مع رابط أو فواصل، والتواريخ مقبولة');
/* ─── المواعيد المقترحة والقوائم (D5) ─── */
{
  await calm();
  await db.exec(`insert into wb_brands(id,name,org_id) values('brd','براند المواعيد','oa');
   insert into wb_items(id,name,entity_type,parent_id,card_type,brand_id) values('kd','خطة المواعيد','مشروع','ca','brand','brd');
   insert into wb_project_phases(id,item_id,name_ar,start_date,end_date,sort_order) values('dg','kd','تأسيسي','2030-02-01','2030-02-28',1),('dh','kd','تنفيذي','2030-03-01','2030-03-31',2);
   insert into wb_card_people(item_id,individual_id,role) values('kd','p','main'),('kd','q','contributor');
   insert into wb_card_reqs(id,item_id,phase_id,kind,title,needed,sort_order) values('dd','kd','dg','dates','موعد التأسيسي',null,1),('dn','kd',null,'dates','موعد بلا بوابة',null,2),('dl','kd',null,'list','قائمة الجهات',null,3),('d2','kd',null,'list','تسمية الدولتين',2,4);`);
  await no(db.exec(`insert into wb_card_reqs(item_id,kind,title,needed) values('kd','dates','x',2)`), /check/); await no(db.exec(`insert into wb_card_reqs(item_id,kind,title,closed_at) values('kd','text','x',now())`), /check/);
  let u = 8000; const go = async (entries, tok = Z) => { await calm(); return send(tok, { key: U(u++), cards: [{ id: 'kd', entries }] }); };
  const card = async () => { await calm(); return (await open(Z)).cards.find(c => c.id === 'kd'); }, rq = async (id) => (await card()).reqs.find(x => x.id === id);
  const D = (n, on, text, req = 'dd') => ({ id: U(n), req, on, ...(text ? { text } : {}) }), gate = async (id = 'dg') => (await db.query(`select start_date::text s, end_date::text e, status from wb_project_phases where id=$1`, [id])).rows[0];
  const states = async (req = 'dd') => (await db.query(`select state from wb_card_entries where req_id=$1 and state<>'withdrawn' order by value_on`, [req])).rows.map(x => x.state).join();
  const seen = async (req = 'dd') => (await db.query(`select id, value_on::text "on", value_text "text" from wb_card_entries where req_id=$1 and state='proposed'`, [req])).rows;
  const pick = (req, s, id, why = null, n = 2) => as(n, 'select wb_card_dates($1,$2,$3,$4)', [req, JSON.stringify(s), id, why]);
  /* الأيام: واحد إلى ثلاثة مختلفة وقادمة */
  assert.equal((await go([D(801, '2030-02-10', 'بعد العصر'), D(802, '2030-02-12'), D(803, '2030-04-05')])).ok, true); assert.equal((await rq('dd')).entries.map(x => x.on).join(), '2030-02-10,2030-02-12,2030-04-05');
  for (const [e, code, re] of [[[D(804, '2030-02-20')], 'long', /3 أيام/], [[D(802, '2030-02-10')], 'invalid', /مرتين/], [[D(802, '2020-01-01')], 'invalid', /مضى/], [[D(802, null)], 'invalid', /اختر/], [[D(802, '2030-02-12', '0501234567')], 'contact', /جوال/]]) { const x = await go(e); assert.equal(x.code, code, x.error); assert.match(x.error, re); }
  assert.equal((await go([D(801, '2030-02-12'), D(802, '2030-02-10')])).ok, true, 'تبديل يومين في إرسال واحد'); await go([D(801, '2030-02-10', 'بعد العصر'), D(802, '2030-02-12')]);
  const line = await val(`select recs::text from wb_card_updates where item_id='kd' order by at desc, id limit 1`); assert.ok(line.includes('موعد التأسيسي') && !/العصر|2030/.test(line)); ok('المواعيد: يوم إلى ثلاثة مختلفة وقادمة، والسجل بالعدد وحده');
  /* ما رآه المكتب */
  let s0 = await seen(); await go([D(802, '2030-02-14')]); assert.equal((await pick('dd', s0, U(801))).code, 'gone', 'يوم آخر في الشاشة تغيّر'); s0 = await seen(); await go([D(801, '2030-02-10', 'صباحاً')]); assert.equal((await pick('dd', s0, U(801))).code, 'gone', 'الوقت تغيّر');
  assert.equal((await pick('dd', [], U(801))).code, 'gone'); await no(pick('dd', await seen(), U(801), null, 4), /42501/); await no(pick('dd', await seen(), U(801), null, 5), /42501|غير موجود/); await no(as(2, `select wb_card_return($1,'سبب','2030-02-10')`, [U(801)]), /كلها/);
  assert.equal(await states(), 'proposed,proposed,proposed'); assert.deepEqual(await gate(), { s: '2030-02-01', e: '2030-02-28', status: 'not_started' });
  /* الاختيار داخل الشهر يثبّت البوابة، ومكتبي ثانٍ لا يختار غيره، والتراجع يعيد كل شيء */
  s0 = await seen(); let c = await pick('dd', s0, U(801)); assert.deepEqual([c.ok, c.why, c.on, c.gate], [true, 'fixed', '2030-02-10', 'dg']); assert.deepEqual(await gate(), { s: '2030-02-01', e: '2030-02-10', status: 'not_started' }); assert.equal(await states(), 'confirmed,unchosen,unchosen');
  assert.equal((await pick('dd', s0, U(802), null, 1)).code, 'chosen'); assert.deepEqual((await go([D(802, '2030-02-20'), D(809, '2030-02-21')])).skipped, [skip(U(802), 'dd', 'closed'), skip(U(809), 'dd', 'chosen')]); assert.equal(await states(), 'confirmed,unchosen,unchosen');
  await no(as(1, 'select wb_card_undo($1)', [c.undo]), /بعد فعلك/); await as(2, 'select wb_card_undo($1)', [c.undo]); assert.equal(await states(), 'proposed,proposed,proposed'); assert.equal((await gate()).e, '2030-02-28'); await no(as(2, 'select wb_card_undo($1)', [c.undo]), /بعد فعلك/); ok('المكتب يختار ما رآه، والثاني يُخبَر، واليوم يثبت على البوابة والتراجع يعيده');
  /* حُرّكت البوابة بعد الاختيار: لا تراجع */
  c = await pick('dd', await seen(), U(801)); await as(2, `update wb_project_phases set end_date='2030-02-20' where id='dg'`); await no(as(2, 'select wb_card_undo($1)', [c.undo]), /تغيّرت البوابة/); await as(2, `update wb_project_phases set end_date='2030-02-10' where id='dg'`); await as(2, 'select wb_card_undo($1)', [c.undo]);
  c = await pick('dd', await seen(), U(801)); await as(2, `update wb_project_phases set start_date='2030-01-15' where id='dg'`); await no(as(2, 'select wb_card_undo($1)', [c.undo]), /تغيّرت البوابة/); assert.equal((await gate()).s, '2030-01-15', 'بداية غيّرها زميل لا تُمحى'); await as(2, `update wb_project_phases set start_date='2030-02-01' where id='dg'`); await as(2, 'select wb_card_undo($1)', [c.undo]);
  /* بوابة هي معلم: يومها واحد، فتنتقل بدايتها معها، والتراجع يعيدهما */
  await db.exec(`update wb_project_phases set is_milestone=true, start_date='2030-02-06', end_date='2030-02-06' where id='dg'`);
  for (const id of [U(801), U(802)]) { c = await pick('dd', await seen(), id); assert.equal(c.why, 'fixed'); assert.deepEqual(await gate(), { s: c.on, e: c.on, status: 'not_started' }); await as(2, 'select wb_card_undo($1)', [c.undo]); assert.equal((await gate()).s, '2030-02-06'); }
  await db.exec(`update wb_project_phases set is_milestone=false, start_date='2030-02-01', end_date='2030-02-28' where id='dg'`); ok('التراجع يقف إن غيّر زميل بداية البوابة، والمعلم يُثبَّت ليومه');
  /* خارج الشهر: يُحفظ ولا يتحرك شيء */
  const all0 = (await db.query(`select to_jsonb(g) from wb_project_phases g where item_id='kd' order by id`)).rows; c = await pick('dd', await seen(), U(803)); assert.deepEqual([c.ok, c.why, c.undo.gate], [true, 'outside', undefined]); assert.deepEqual((await db.query(`select to_jsonb(g) from wb_project_phases g where item_id='kd' order by id`)).rows, all0); assert.equal((await rq('dd')).entries.find(x => x.state === 'confirmed').on, '2030-04-05'); await as(2, 'select wb_card_undo($1)', [c.undo]);
  /* الإعادة بسبب، والتراجع عنها، ثم التعديل بعدها */
  await no(pick('dd', await seen(), null, ' '), /سبب/); c = await pick('dd', await seen(), null, 'كلها في رمضان'); assert.equal(await states(), 'returned,returned,returned'); assert.equal((await rq('dd')).entries[0].reason, 'كلها في رمضان'); await as(2, 'select wb_card_undo($1)', [c.undo]); assert.equal(await states(), 'proposed,proposed,proposed');
  /* أُعيدت الثلاثة: يومان عُدّلا في إرسال واحد يبقيان ويسقط الثالث، ثم شريكه يقترح يوماً ولا تحبسه أيام غيره المُعادة */
  c = await pick('dd', await seen(), null, 'x'); let z3 = await go([D(801, '2030-02-05'), D(802, '2030-02-07')]); assert.deepEqual([z3.ok, z3.skipped], [true, []]); assert.equal(await states(), 'proposed,proposed');
  c = await pick('dd', await seen(), null, 'x'); const Q2 = (await as(1, `select wb_card_link('new','q',current_date+30)`)).token; z3 = await go([D(805, '2030-02-05')], Q2); assert.deepEqual([z3.ok, z3.skipped], [true, []], z3.error); assert.equal(await states(), 'proposed'); await no(as(2, 'select wb_card_undo($1)', [c.undo]), /بعد فعلك/); ok('اليوم الجديد يحل محل كل ما أُعيد، من صاحبه أو من شريكه');
  await db.exec(`delete from wb_card_entries where req_id='dd'`); await go([D(801, '2030-02-10'), D(802, '2030-02-14'), D(803, '2030-04-05')]);
  c = await pick('dd', await seen(), null, 'كلها في رمضان'); await go([D(801, '2030-02-05'), { id: U(802), req: 'dd', remove: true }, { id: U(803), req: 'dd', remove: true }]); assert.equal(await states(), 'proposed'); await no(as(2, 'select wb_card_undo($1)', [c.undo]), /بعد فعلك/); ok('خارج الشهر يُحفظ ولا تتحرك الخطة، والإعادة بسبب ثم التعديل');
  /* بلا بوابة، ويوم مضى قبل الاختيار */
  await go([D(811, '2030-02-10', '', 'dn')]); assert.equal((await pick('dn', await seen('dn'), U(811))).why, 'no_gate'); await db.exec(`update wb_card_entries set value_on='2020-01-01' where id='${U(801)}'`); assert.equal((await pick('dd', await seen(), U(801))).code, 'past');
  /* القائمة */
  const inds = await val('select count(*) from wb_individuals'), ents = await val('select count(*) from wb_entities');
  assert.equal((await go([{ id: U(820), req: 'dl', closed: true }])).code, 'invalid'); assert.equal((await go([{ id: U(821), req: 'dl', name: 'جهة أولى', text: 'خاصة' }, { id: U(822), req: 'dl', name: 'جهة ثانية' }, { id: U(820), req: 'dl', closed: true }])).ok, true);
  let L = await rq('dl'); assert.deepEqual([L.filled, L.needed, L.closed, L.entries[0].name, L.entries[0].text, L.entries[0].state], [2, null, true, 'جهة أولى', 'خاصة', 'recorded']);
  await go([{ id: U(820), req: 'dl', closed: false }]); assert.equal((await rq('dl')).closed, false); await go([{ id: U(820), req: 'dl', closed: true }]);
  const lr = await as(2, `select wb_card_return($1,'ليست جهة','جهة أولى')`, [U(821)]); assert.equal((await rq('dl')).entries.find(x => x.id === U(821)).reason, 'ليست جهة'); await as(2, 'select wb_card_undo($1)', [lr]); assert.equal((await rq('dl')).entries.find(x => x.id === U(821)).state, 'recorded');
  await go([{ id: U(821), req: 'dl', remove: true }, { id: U(822), req: 'dl', remove: true }]); L = await rq('dl'); assert.deepEqual([L.filled, L.closed], [0, false]);
  await go([{ id: U(823), req: 'd2', name: 'دولة أ' }]); L = await rq('d2'); assert.deepEqual([L.filled, L.needed], [1, 2]);
  assert.deepEqual([await val('select count(*) from wb_individuals'), await val('select count(*) from wb_entities')], [inds, ents]); assert.ok(!/جهة أولى|دولة أ|خاصة/.test(JSON.stringify((await db.query(`select recs from wb_card_updates where item_id='kd'`)).rows))); await no(as(2, `select wb_card_members('dl','[]')`), /غير موجودة/); ok('القائمة تُعرض فوراً بلا مورد ولا جهة، وتكتمل بالعدد أو بقول صاحبها');
}
{
  /* قبل الدمج والحذف: جوابان بلا أسماء، ولو كانت البطاقة خارج ما يراه السائل */
  await db.exec(`insert into wb_individuals(id,name_ar) values('tie1','مربوط'),('tie2','حر'); insert into wb_items(id,name,entity_type,parent_id,card_type) values('kt','خطة ب2','مشروع','cb','project'); insert into wb_card_people(item_id,individual_id,role) values('kt','tie1','contributor');`);
  await as(1, `select wb_card_link('new','tie1',current_date+30)`);
  assert.equal(await as(2, `select count(*)::int from wb_card_people where individual_id='tie1'`), 0, 'المحرر لا يرى بطاقته'); assert.equal(await as(2, `select count(*)::int from wb_card_links_state() where person_id='tie1'`), 0);
  assert.deepEqual(await as(2, `select wb_card_ties('tie1')`), { cards: true, link: true }); assert.deepEqual(await as(2, `select wb_card_ties('tie2')`), { cards: false, link: false });
  await no(as(4, `select wb_card_ties('tie1')`), /42501/); assert.equal(await val(`select has_function_privilege('anon','public.wb_card_ties(text)','execute')`), false);
  await as(1, `update wb_items set archived_at=now() where id='kt'`); await as(1, `select wb_card_link('stop','tie1')`); assert.deepEqual(await as(2, `select wb_card_ties('tie1')`), { cards: false, link: false }); ok('«يحدّث بطاقات» و«له رابط»: جوابان لمن يكتب، ولو كانت خارج صلاحيته');

  /* «رابط لشخص» بتراجع واحد: الرابط الذي أنشأه الفعل يقف، ومن أضافه يُحذف إن لم يُستعمل */
  await db.exec(`insert into wb_individuals(id,name_ar) values('ind_new1','مضاف أ'),('ind_new2','مضاف ب')`);
  const flow = async (id) => { await db.query(`insert into wb_card_people(item_id,individual_id,role) values('k2',$1,'contributor')`, [id]); return as(1, `select wb_card_link('new',$1,current_date+30)`, [id]); };
  const l1 = await flow('ind_new1'), l2 = await flow('ind_new2'), un = (id, l, made = true, n = 1) => as(n, 'select wb_card_undo($1)', [{ kind: 'person_link', person: id, link: l.id, made }]);
  const gone = (id) => val('select deleted_at is not null from wb_individuals where id=$1', [id]), live = (id) => val(`select count(*)::int from wb_card_links where person_id=$1 and stopped_at is null`, [id]);
  await no(un('ind_new1', l1, true, 2), /42501/); await un('ind_new1', l1); assert.equal(await gone('ind_new1'), false, 'بقيت له بطاقة'); assert.equal(await live('ind_new1'), 0);
  await db.exec(`update wb_card_people set deleted_at=now() where individual_id in ('ind_new1','ind_new2')`);
  await un('ind_new1', l1); await un('ind_new1', l1); assert.equal(await gone('ind_new1'), true, 'والإعادة آمنة');
  const later = await as(1, `select wb_card_link('new','ind_new2',current_date+40)`); await un('ind_new2', l2); assert.equal(await live('ind_new2'), 1, 'رابط أحدث لا يقف'); assert.equal(await gone('ind_new2'), false);
  await db.exec(`update wb_brands set owner_individual_id='ind_new2' where id='br1'`); await un('ind_new2', later); assert.equal(await gone('ind_new2'), false, 'مستعمل في مكان آخر'); await db.exec(`update wb_brands set owner_individual_id=null where id='br1'`);
  await un('ind_new2', later, false); assert.equal(await gone('ind_new2'), false, 'لم يضفه الفعل'); ok('تراجع «رابط لشخص»: يوقف رابطه وحده، ويحذف من أضافه إن لم يُستعمل');

  /* مجلس القائمة: حُذف أو دُمج ← يُختار غيره ولو أُكد فيه اسم، والتراجع يمر. والقائم المؤكد فيه يثبت، ومن لا يراه لا يغيّره */
  await db.exec(`insert into wb_councils(id,name_ar,org_id) values('m1','مجلس مدموج','oa'),('m2','مجلس باقٍ','oa'); insert into wb_card_reqs(id,item_id,kind,title,council_id) values('rm1','k2','members','قائمة','m1'),('rb','k2','members','قائمة سرية','b');
    insert into wb_card_entries(id,req_id,item_id,channel,state,name) values('${U(901)}','rm1','k2','office','proposed','عضو مدموج');`);
  assert.equal((await as(1, `select wb_card_members('rm1',$1)`, [JSON.stringify([{ entry: U(901), name: 'عضو مدموج', title: null }])])).rows[0].ok, true);
  const to = (n, id, c) => as(n, 'update wb_card_reqs set council_id=$2 where id=$1', [id, c]), at = (id) => val('select council_id from wb_card_reqs where id=$1', [id]);
  await no(to(1, 'rm1', 'm2'), /أُكد أعضاء/);
  await as(1, `select wb_merge_councils('m1','m2')`); await to(1, 'rm1', 'm2'); assert.equal(await at('rm1'), 'm2'); await to(1, 'rm1', 'm1'); assert.equal(await at('rm1'), 'm1', 'والتراجع يمر');
  await no(to(2, 'rb', 'a'), /42501.*خارج صلاحيتك/); assert.equal(await at('rb'), 'b'); await to(1, 'rb', 'a'); assert.equal(await at('rb'), 'a'); ok('مجلس القائمة: المدموج يُستبدل ولو أُكد فيه، والقائم يثبت، والمخفي لا يُستبدل');

  /* مقعد أُكد منها ثم فُرّغ أو أُعطي لغيره لا يقفلها، والقائم يقفلها */
  await db.exec(`insert into wb_councils(id,name_ar,org_id) values('n1','مجلس يؤرشف','oa'),('n2','مجلس بديل','oa'); insert into wb_card_reqs(id,item_id,kind,title,council_id) values('rv','k2','members','قائمة فُرّغت','n1');
    insert into wb_card_entries(id,req_id,item_id,channel,state,name) values('${U(902)}','rv','k2','office','proposed','عضو مفرَّغ');`);
  await as(1, `select wb_card_members('rv',$1)`, [JSON.stringify([{ entry: U(902), name: 'عضو مفرَّغ', title: null }])]);
  const held = await val(`select individual_id from wb_council_seats where council_id='n1' and individual_id is not null and deleted_at is null`); assert.ok(held); await no(to(1, 'rv', 'n2'), /أُكد أعضاء/);
  await db.exec(`update wb_council_seats set status='vacant', individual_id=null where council_id='n1'; update wb_councils set status='archived' where id='n1'`); await to(1, 'rv', 'n2'); assert.equal(await at('rv'), 'n2'); await to(1, 'rv', 'n1');
  await db.exec(`update wb_council_seats set status='proposed', individual_id='tie2' where council_id='n1' and seat_no=1`); await to(1, 'rv', 'n2'); await to(1, 'rv', 'n1'); await db.query(`update wb_council_seats set individual_id=$1 where council_id='n1' and seat_no=1`, [held]); await no(to(1, 'rv', 'n2'), /أُكد أعضاء/); ok('مجلس القائمة: مقعد فُرّغ أو أُعطي لغيره لا يقفله');

  /* اللقطة: البلاغ في موعده ليس تأخراً */
  await db.exec(`insert into wb_items(id,name,entity_type,parent_id) values('ks','عمل اللقطة','مشروع','ca'); insert into wb_project_phases(id,item_id,name_ar,start_date,end_date,status,reported_on) values
    ('s1','ks','في موعدها',current_date-9,current_date-2,'in_progress',current_date-3),('s2','ks','بعد موعدها',current_date-9,current_date-4,'in_progress',current_date-3),('s3','ks','بلا بلاغ',current_date-9,current_date-2,'in_progress',null)`);
  assert.equal((await as(1, `select wb_snap_capture('project','ks','لقطة')`)).rollup.phases_late, 2); ok('اللقطة: بلاغ في موعده لا يُعدّ متأخراً');
}
assert.equal(Number(await val(`select count(*) from wb_audit where err is not null`)), 0);
if (N119) await db.exec(await text('docs/sql/v6_119_rollback.sql'));
const back2 = await readFile(new URL('docs/sql/v6_118_rollback.sql', ROOT), 'utf8');
await db.exec(back2); assert.equal(Number(await val(`select count(*) from pg_proc where proname like 'wb\\_card\\_%'`)), 0);
assert.equal(await val(`select prosrc from pg_proc where proname='wb_snap_capture_core'`), CORE, 'ودالة اللقطة كما كانت'); await db.exec(sql); ok('التراجع نظيف، والترحيل يعود بعده');
console.log('تم'); process.exit(0);
