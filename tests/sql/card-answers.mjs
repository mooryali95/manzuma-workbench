/* v6_119 «بطاقة المالك»: الكتابة والعرض والتأكيد والرأس والملء مرة واحدة والتراجع، على القاعدة نفسها (PGlite) بقيود كالحية.
   قاعدة مواعيد البوابات في tests/sql/card-gates.mjs. أسماء مخترعة وحدها. */
import assert from 'node:assert/strict';
import { cardDb, text, ok, no, U, broken, ROLLBACK } from './fixtures/card-db.mjs';
const T = await cardDb();
const { db, q, val, as, verify, today, day, send, open, office, decide, edit, undo, dates, days, entry, seen, rowsOf, gate } = T;
const SQL = broken({
  'seats-partial': ['n < full_n AND n0 >= full_n AND NOT p_back AND EXISTS', 'n < full_n AND NOT p_back AND EXISTS'],
  'seats-undo': ['n < full_n AND n0 >= full_n AND NOT p_back AND EXISTS', 'n < full_n AND n0 >= full_n AND EXISTS'],
  'seats-same': ['IF coalesce(n, full_n, 6) = n0 THEN n := q.needed;', 'IF false THEN NULL;'],
  'members-org': ["(z.x ? 'org' AND nullif(z.x ->> 'org', '') IS DISTINCT FROM e.org) OR ", ''],
  'members-stage': [" OR (z.x ? 'stage' AND nullif(z.x ->> 'stage', '') IS DISTINCT FROM e.stage);", ';'],
  'return-org': ["(p_seen_more ? 'org' AND nullif(p_seen_more ->> 'org', '') IS DISTINCT FROM e.org) OR ", ''],
  'return-stage': [" OR (p_seen_more ? 'stage' AND nullif(p_seen_more ->> 'stage', '') IS DISTINCT FROM e.stage)", ''],
  'two-return': ['  DROP FUNCTION IF EXISTS public.wb_card_return(text, text, text);', ''],
  'inherit': ["IF cur.id IS NULL AND q.kind IN ('place', 'docs') THEN", 'IF false THEN'],
  'inherit-self': ["AND state IN ('recorded', 'returned') ORDER BY updated_at", "AND state IN ('recorded', 'returned') AND person_id IS DISTINCT FROM p_person ORDER BY updated_at"],
  'inherit-text': ["CASE WHEN cur.id IS NULL AND NOT e ? 'text' THEN old.value_text ELSE e ->> 'text' END", "e ->> 'text'"],
  'docs-past': [' AND v_on IS DISTINCT FROM old.value_on THEN', ' THEN'],
});
const STALE = /stale تغيّر المطلوب\. حدّث الصفحة$/;
const snap = async () => JSON.stringify([await q('select * from wb_card_entries order by id'), await q('select * from wb_card_reqs order by id'), await q('select id, card_partner, card_return_on from wb_items order by id'), await q('select id from wb_card_updates order by id')]);
const refused = async (f, re) => { const a = await snap(); await no(f(), re); assert.equal(await snap(), a, 'والمرفوض لا يُحفظ منه شيء'); };

/* ═══ 1) بذرة على v6_118، ثم الترحيل: رأس البطاقات القائمة وقسماها ═══ */
await db.exec(`insert into wb_individuals(id,name_ar) values('mgr','مسؤول أ'),('help','شريك أ'),('own','مالك البراند');
  insert into wb_brands(id,name,org_id,owner_individual_id) values('b1','براند أ','oa','own');
  insert into wb_councils(id,name_ar,org_id,seat_count) values('c6','مجلس ستة','oa',6),('c5','مجلس خمسة','oa',5),('c12','مجلس كبير','oa',12);
  insert into wb_council_access(user_id,council_id,role) values('00000000-0000-0000-0000-000000000002','a2',null),('00000000-0000-0000-0000-000000000002','c6',null),('00000000-0000-0000-0000-000000000002','c12',null);`);
const card = async (id, gates, reqs, extra = '') => {
  await db.query(`insert into wb_items(id,name,entity_type,parent_id,card_type,brand_id) values($1,$2,'مشروع','ca',$3,$4)`, [id, 'بطاقة ' + id, id === 'k1' ? 'brand' : 'project', id === 'k1' ? 'b1' : null]);
  for (const [g, s, e, st] of gates) await db.query(`insert into wb_project_phases(id,item_id,name_ar,start_date,end_date,status,sort_order) values($1,$2,$3,$4,$5,$6,$7)`, [g, id, 'بوابة ' + g, s, e, st || 'not_started', gates.findIndex(x => x[0] === g)]);
  let n = 0; for (const [r, kind, g, c] of reqs) await db.query(`insert into wb_card_reqs(id,item_id,kind,title,phase_id,council_id,sort_order) values($1,$2,$3,$4,$5,$6,$7)`, [r, id, kind, 'مطلوب ' + r, g, c || null, ++n * 10]);
  if (extra) await db.exec(extra);
};
await card('k1', [['k1a', day(-60), day(-30)], ['k1b', '2030-02-10', '2030-02-20']], [['tx', 'text', null], ['dt', 'dates', 'k1b'], ['mb', 'members', 'k1a', 'c6'], ['dc', 'decision', null], ['ls', 'list', null], ['da', 'date', null], ['tk', 'tick', null]]);
await db.exec(`insert into wb_card_people(item_id,individual_id,role) values('k1','mgr','main'),('k1','help','contributor')`);
await card('f2', [['f2a', '2030-02-10', '2030-02-20', 'completed']], [['f2d', 'dates', 'f2a'], ['f2m', 'members', 'f2a']]);
await card('f3', [['f3a', '2030-02-10', '2030-02-20']], [['f3d', 'dates', 'f3a'], ['f3m', 'members', 'f3a']], `insert into wb_card_entries(id,req_id,item_id,channel,state,value_on,decided_at) values('f3e','f3d','f3','office','confirmed','2026-01-05',now())`);
await card('f4', [['f4a', '2030-02-10', '2030-02-20']], [['f4d', 'dates', 'f4a'], ['f4m', 'members', 'f4a']], `insert into wb_card_entries(id,req_id,item_id,channel,state,value_on) values('f4e','f4d','f4','office','proposed','2030-02-12')`);
await card('f5', [['f5a', '2030-02-01', '2030-02-28']], [['f5d', 'dates', 'f5a'], ['f5m', 'members', 'f5a']]);
await card('f6', [['f6a', '2030-02-10', '2030-02-20']], [['f6d', 'dates', 'f6a'], ['f6m', 'members', 'f6a']], `update wb_items set archived_at=now() where id='f6'`);
await card('f7', [['f7a', null, '2030-02-28']], [['f7m', 'members', 'f7a'], ['f7n', 'members', null]]);
await card('f8', [['f8a', null, '2030-02-28'], ['f8b', day(-40), day(-20)]], [['f8d', 'dates', 'f8a'], ['f8e', 'dates', 'f8b']]);
const dates0 = JSON.stringify(await q('select id,start_date,end_date,updated_at from wb_project_phases order by id'));
await db.exec(SQL); await verify('بعد الترحيل');
const made = async () => (await q(`select id, phase_id g, sort_order n from wb_card_reqs where import_batch='v6_119' and deleted_at is null order by id`)).map(r => `${r.id}:${r.g}:${r.n}`);
const MADE = ['c119-docs-f4:f4a:20', 'c119-docs-f5:f5a:20', 'c119-docs-f7:f7a:10', 'c119-docs-k1:k1b:30', 'c119-place-f4:f4a:10', 'c119-place-f5:f5a:10', 'c119-place-f7:f7a:10', 'c119-place-k1:k1b:20'];
assert.deepEqual(await made(), MADE);
assert.deepEqual(await q(`select id, offer_on::text o from wb_card_reqs where offer_on is not null`), [{ id: 'dt', o: '2030-02-20' }]);
assert.equal(JSON.stringify(await q('select id,start_date,end_date,updated_at from wb_project_phases order by id')), dates0);
ok('القائم: «الوقت والمكان» و«الوثائق» لكل بطاقة أعضاء لم ينعقد مجلسها، واليوم المقترح ليوم محدد لم يُقترح فيه شيء، ولا يتحرك موعد');
await db.exec(`update wb_card_reqs set deleted_at=now() where id='c119-docs-f5'; update wb_card_reqs set offer_on=null where id='dt'`);
await db.exec(SQL); await verify('بعد الترحيل مرتين'); assert.equal(await val(`select offer_on from wb_card_reqs where id='dt'`), null); assert.equal((await made()).length, 7);
await db.exec(`update wb_items set archived_at=null where id='f6'`); await verify('بعد استعادة بطاقة'); ok('الإعادة لا تمحو عمل المكتب، والتحقق يبقى true بعد استعادة بطاقة');

const M = await T.link('mgr'), H = await T.link('help');
const K = async (t = M) => (await open(t)).cards.find(c => c.id === 'k1'), R = async (id, t = M) => (await K(t)).reqs.find(r => r.id === id);
const go = (entries, t = M, more = {}) => send(t, { id: 'k1', ...more, entries });
const fine = async (p, skipped = []) => { const r = await p; assert.equal(r.ok ?? true, true, r.error); assert.deepEqual(r.skipped, skipped); return r; };
const bad = async (f, code, re) => { const a = await snap(), r = await f(); assert.equal(r.code, code, r.error); assert.match(r.error, re); assert.equal(await snap(), a); };
const PL = 'c119-place-k1', DO = 'c119-docs-k1';

/* ═══ 2) الرأس وedit ═══ */
{
  assert.deepEqual((await K()).head, { who: 'مسؤول أ', partner: null, return_on: null });
  let u = await edit('k1', { partner: ' جهة شريكة ', return_on: day(9), offers: { dt: '2030-02-14' }, seats: { mb: 4 } }, { partner: null, return_on: null, offers: { dt: null }, seats: { mb: 6 } });
  assert.deepEqual(u, { kind: 'head', item: 'k1', set: { partner: 'جهة شريكة', return_on: day(9), offers: { dt: '2030-02-14' }, seats: { mb: 4 } }, was: { partner: null, return_on: null, offers: { dt: null }, seats: { mb: null } } });
  assert.deepEqual((await K()).head, { who: 'مسؤول أ', partner: 'جهة شريكة', return_on: day(9) }); assert.equal((await R('dt')).offer, '2030-02-14'); assert.equal((await R('mb')).needed, 4);
  await refused(() => edit('k1', { partner: 'أخرى' }, { partner: null }), STALE); await refused(() => edit('k1', { partner: 'أخرى', return_on: null }, { partner: 'جهة شريكة' }), STALE); await refused(() => edit('k1', { seats: { mb: 5 } }, { seats: { mb: 6 } }), STALE);
  await undo(u); await db.exec(`update wb_card_reqs set offer_on='2030-02-20' where id='dt'`); assert.deepEqual((await K()).head, { who: 'مسؤول أ', partner: null, return_on: null }); assert.equal(await val(`select needed from wb_card_reqs where id='mb'`), null); await refused(() => undo(u), STALE);
  await db.exec(`update wb_card_reqs set offer_on=null where id='dt'`);
}

/* ═══ 3) الكتابة بكل نوع، وما يخرج في الرابط ═══ */
{
  const r = await fine(send(M, { id: 'k1', done: 'تم', blocker: { text: 'خطاب رسمي', from: 'إدارة الجهة' }, entries: [
    { id: U(1), req: 'dt', on: '2030-02-14', offer: '2030-02-14' }, { id: U(2), req: PL, time: '7:00 مساءً', text: 'القاعة الكبرى' }, { id: U(3), req: 'mb', name: 'عضو أول', title: 'الرئيس', org: 'جهة أولى', stage: 'approached' },
    { id: U(4), req: 'mb', name: 'عضو ثانٍ', stage: 'declined', org: '' }, { id: U(5), req: DO, text: 'مكتب المشروع', on: '' }, { id: U(6), req: 'dc', choice: 'accepted', on: day(-1), text: 'بالإجماع' },
    { id: U(7), req: 'da', on: today }, { id: U(8), req: 'tx', text: 'https://example.org/plan' }, { id: U(9), req: 'tk' }, { id: U(10), req: 'ls', name: 'جهة أولى', text: 'ملاحظة' }, { id: U(11), req: 'ls', name: 'جهة ثانية' }] }));
  const c = r.cards.find(x => x.id === 'k1'), e = (id) => c.reqs.find(x => x.id === id).entries[0];
  assert.deepEqual(Object.keys(c).sort(), ['carries', 'gates', 'head', 'id', 'mine_at', 'name', 'owner', 'portfolio', 'reqs', 'role', 'type', 'updates']);
  for (const x of c.reqs) assert.deepEqual(Object.keys(x).sort(), ['closed', 'entries', 'filled', 'fixed', 'gate', 'id', 'kind', 'needed', 'offer', 'title']);
  assert.deepEqual(e('dt'), { id: U(1), mine: true, state: 'proposed', on: '2030-02-14', offer: '2030-02-14' }); assert.deepEqual(e(PL), { id: U(2), mine: true, state: 'recorded', time: '7:00 مساءً', text: 'القاعة الكبرى' });
  assert.deepEqual(e('mb'), { id: U(3), mine: true, state: 'proposed', name: 'عضو أول', title: 'الرئيس', org: 'جهة أولى', stage: 'approached' }); assert.deepEqual(e(DO), { id: U(5), mine: true, state: 'recorded', text: 'مكتب المشروع' });
  assert.deepEqual(e('dc'), { id: U(6), mine: true, state: 'recorded', choice: 'accepted', on: day(-1), text: 'بالإجماع' });
  const up = c.updates[0]; assert.deepEqual([up.from, up.key, up.mine, up.blocker, up.with], ['إدارة الجهة', await val(`select send_key::text from wb_card_updates where item_id='k1'`), true, 'خطاب رسمي', undefined]);
  assert.equal((await K(H)).updates[0].key, undefined, 'مفتاح إرساله له وحده');
  const rec = Object.fromEntries(up.recs.map(x => [x.req, x])); assert.deepEqual([rec[PL], rec[DO], rec.dc], [{ req: PL, title: 'الوقت والمكان', kind: 'place' }, { req: DO, title: 'الوثائق', kind: 'docs' }, { req: 'dc', title: 'مطلوب dc', kind: 'decision' }]); assert.equal(rec.da.on, today);
  ok('كل نوع يُكتب ويُقرأ بحقوله، والسجل بلا قرار ولا وقت ولا نص');

  let u = await decide(await rowsOf(U(2))); assert.deepEqual(u, { kind: 'decide', rows: [U(2)] }); assert.equal((await R(PL)).entries[0].ok, true); await undo(u); assert.equal((await R(PL)).entries[0].ok, undefined);
}

/* ═══ 4) الدمج: الغائب لا يتغير، والفارغ يُمحى، والصفحة القديمة تعمل ═══ */
{
  await fine(go([{ id: U(2), req: PL, text: 'قاعة أخرى' }])); assert.deepEqual(await seen(U(2)), { time: '7:00 مساءً', text: 'قاعة أخرى' }, 'صفحة قديمة على سطر فيه وقت');
  await fine(go([{ id: U(5), req: DO, text: 'مكتب المشروع', on: day(5) }])); await fine(go([{ id: U(5), req: DO, text: 'مكتب آخر' }])); assert.deepEqual(await seen(U(5)), { text: 'مكتب آخر', on: day(5) }, 'وعلى وثائق فيها يوم');
  await fine(go([{ id: U(6), req: 'dc', text: 'ملاحظة جديدة' }])); assert.deepEqual(await seen(U(6)), { choice: 'accepted', on: day(-1), text: 'ملاحظة جديدة' }, 'وعلى قرار فيه اختيار');
  await fine(go([{ id: U(3), req: 'mb', name: 'عضو أول', title: 'الرئيس', stage: 'agreed' }])); assert.equal((await entry(U(3))).org, 'جهة أولى');
  await fine(go([{ id: U(3), req: 'mb', name: 'عضو أول', title: 'الرئيس', stage: '', org: '' }])); assert.deepEqual([(await entry(U(3))).org, (await entry(U(3))).stage], [null, 'named']);
  await fine(go([{ id: U(2), req: PL, time: '', text: 'قاعة أخرى' }])); assert.deepEqual(await seen(U(2)), { text: 'قاعة أخرى' }); await fine(go([{ id: U(5), req: DO, text: 'مكتب آخر', on: '' }])); assert.deepEqual(await seen(U(5)), { text: 'مكتب آخر' });
  await fine(go([{ id: U(5), req: DO, text: '', on: day(3) }])); assert.deepEqual(await seen(U(5)), { on: day(3) }); await fine(go([{ id: U(2), req: PL, time: '8:00', text: '' }])); assert.deepEqual(await seen(U(2)), { time: '8:00' });
  await db.query(`update wb_card_entries set value_on='2026-02-01' where id=$1`, [U(5)]); await fine(go([{ id: U(5), req: DO, text: 'بعد مضي اليوم' }])); assert.equal((await entry(U(5))).on, '2026-02-01', 'اليوم المحفوظ الذي لم تذكره الصفحة لا يُفحص');
  for (const [x, code, re] of [[{ id: U(2), req: PL, time: '', text: '' }, 'invalid', /^اكتب الوقت أو المكان$/], [{ id: U(5), req: DO, text: '', on: '' }, 'invalid', /^اكتب من يجهّز الوثائق أو متى تكون جاهزة$/],
    [{ id: U(5), req: DO, on: day(-1) }, 'invalid', /^اليوم الذي تكون فيه الوثائق جاهزة مضى/], [{ id: U(5), req: DO, on: '2036-01-01' }, 'invalid', /^راجع سنة جاهزية الوثائق$/], [{ id: U(2), req: PL, time: 'ا'.repeat(61) }, 'long', /«الوقت»/],
    [{ id: U(2), req: PL, text: '0501234567' }, 'contact', /«المكان»/], [{ id: U(5), req: DO, text: 'a@b.co' }, 'contact', /«من يجهّزها»/], [{ id: U(3), req: 'mb', name: 'عضو أول', org: 'ا'.repeat(81) }, 'long', /«الجهة»/], [{ id: U(3), req: 'mb', stage: 'maybe' }, 'invalid', /حالة العضو/], [{ id: U(8), req: 'tx', text: '' }, 'invalid', /اكتب/]]) await bad(() => go([x]), code, re);
  await bad(() => send(M, { id: 'k1', blocker: { text: 'عائق', from: 'ا'.repeat(81) } }), 'long', /«ممن»/); await bad(() => send(M, { id: 'k1', blocker: { text: 'عائق', from: '0501234567' } }), 'contact', /«ممن»/);
  ok('المفتاح الغائب لا يغيّر، والفارغ يمحو، وأجسام الصفحة القديمة مقبولة، والرفض بنصه ولا يُحفظ معه شيء');
}

/* ═══ 5) القرار ═══ */
{
  const D = (x) => go([{ id: U(6), req: 'dc', ...x }]), is = async (c, on, t) => assert.deepEqual(await seen(U(6)), Object.fromEntries(Object.entries({ choice: c, on, text: t }).filter(x => x[1])));
  await bad(() => D({ choice: 'declined' }), 'invalid', /^اختر يوم القرار$/); await bad(() => D({ choice: 'accepted', on: '' }), 'invalid', /^اختر يوم القرار$/); await bad(() => D({ choice: 'perhaps', on: today }), 'invalid', /^اختر القرار$/);
  await bad(() => D({ choice: 'accepted', on: day(1) }), 'invalid', /^يوم القرار لم يأتِ بعد$/); await bad(() => D({ choice: 'declined', on: '2025-12-31' }), 'invalid', /^راجع سنة القرار$/);
  await fine(D({ choice: 'accepted', text: 'أ' })); await is('accepted', day(-1), 'أ'); await fine(D({ choice: 'declined', on: day(-2) })); await is('declined', day(-2));
  await fine(D({ choice: 'waiting', on: day(-2), text: 'ننتظر' })); await is('waiting', null, 'ننتظر'); await bad(() => D({ choice: 'accepted', text: 'ننتظر' }), 'invalid', /^اختر يوم القرار$/);
  await no(decide([{ entry: U(6), seen: { choice: 'waiting', text: 'ننتظر' } }]), /invalid لم يُقرَّر بعد، فلا يؤكد$/);
  await fine(D({ choice: '', text: 'جواب نصّي قديم', on: today })); await is(null, null, 'جواب نصّي قديم'); await bad(() => D({ text: '' }), 'invalid', /^اكتب «/); await fine(D({ choice: 'accepted', on: today })); await is('accepted', today); ok('القرار: اختيار جديد بيومه في الإرسال نفسه، والانتظار بلا يوم، والنص القديم باقٍ');
}

/* ═══ 6) الأيام: لكل شخص حدّه، واليوم المقترح الذي أجاب عنه ═══ */
{
  const dt = (id, on, x = {}, t = M) => go([{ id, req: 'dt', on, ...x }], t);
  await fine(dt(U(1), '2030-02-14', { text: 'صباحاً' })); assert.equal((await entry(U(1))).offer, '2030-02-14', 'الوقت وحده لا يمحو العرض'); await fine(dt(U(1), '2030-02-15')); assert.equal((await entry(U(1))).offer, null, 'يوم آخر من صفحة قديمة');
  await fine(dt(U(1), '2030-02-15', { offer: '2030-02-14' })); await fine(dt(U(1), '2030-02-15', { offer: '' })); assert.equal((await entry(U(1))).offer, null); await fine(dt(U(1), '2030-02-14', { offer: '2029-01-01' })); assert.equal((await entry(U(1))).offer, '2029-01-01', 'يُحفظ كما أُرسل');
  await fine(dt(U(21), '2030-02-14', { offer: '2030-02-14' }, H)); await fine(go([{ id: U(22), req: 'dt', on: '2030-02-16' }, { id: U(23), req: 'dt', on: '2030-02-17' }])); await bad(() => dt(U(24), '2030-02-18'), 'long', /3 أيام/); await bad(() => dt(U(22), '2030-02-14'), 'invalid', /مرتين/);
  await bad(() => dt(U(1), ''), 'invalid', /اختر اليوم/); await bad(() => dt(U(1), day(-1)), 'invalid', /مضى/);
  await fine(office('k1', null, { entries: [{ id: U(25), req: 'dt', on: '2030-02-14' }] })); await fine(office('k1', 'mgr', { entries: [{ id: U(1), req: 'dt', on: '2030-02-14', text: 'مساءً' }] })); assert.deepEqual([(await entry(U(1))).offer, (await entry(U(1))).text], ['2029-01-01', 'مساءً']); ok('المدير وشريكه والمكتب يقبلون اليوم نفسه، والحد لكل واحد، وتعديل المكتب للوقت لا يمحو العرض');
  const u = await dates('dt', await days('dt'), U(21)); assert.equal(u.why, 'fixed'); assert.equal(u.gate_on, '2030-02-14'); assert.deepEqual(Object.keys(u.undo).sort(), ['end', 'entry', 'gate', 'kind', 'req', 'start']);
  const why = [{ entry: U(1), req: 'dt', why: 'closed' }, { entry: U(26), req: 'dt', why: 'chosen' }, { entry: U(21), req: 'dt', why: 'taken' }]; await fine(go([{ id: U(1), req: 'dt', on: '2030-02-11' }, { id: U(26), req: 'dt', on: '2030-02-11' }, { id: U(21), req: 'dt', on: '2030-02-11' }]), why);
  await fine(go([{ id: U(21), req: 'dt', on: '2030-02-11' }], H), [{ entry: U(21), req: 'dt', why: 'confirmed' }]); await no(edit('k1', { offers: { dt: '2030-02-12' } }, { offers: { dt: null } }), /stale اختير يوم من قبل\. حدّث الصفحة$/);
  await undo(u.undo); assert.deepEqual((await q(`select distinct state from wb_card_entries where req_id='dt'`)).map(x => x.state), ['proposed']);
}

/* ═══ 7) الأعضاء: الاعتذار قبل التأكيد وبعده ═══ */
{
  const row = (id, x = {}) => entry(id).then(e => ({ entry: id, name: e.name, title: e.title, ...x })), members = (rows, n = 2) => T.call('wb_card_members', n, 'mb', rows);
  await refused(async () => members([await row(U(3)), await row(U(4))]), /invalid اعتذر عضو ثانٍ، فلا يؤكد\. حدّث الصفحة$/); assert.equal(await val(`select count(*)::int from wb_council_seats where council_id='c6' and status<>'vacant'`), 0);
  const m = await members([await row(U(3))]); assert.equal(m.rows[0].ok, true); await fine(go([{ id: U(3), req: 'mb', stage: 'declined', org: 'جهة ثانية' }])); let e = (await R('mb')).entries.find(x => x.id === U(3));
  assert.deepEqual([e.state, e.stage, e.org, e.name, e.seat], ['confirmed', 'declined', 'جهة ثانية', 'عضو أول', 'proposed']); await fine(go([{ id: U(3), req: 'mb', stage: 'agreed' }])); assert.equal((await entry(U(3))).org, 'جهة ثانية', 'الجواب وحده لا يمحو الجهة');
  await fine(go([{ id: U(3), req: 'mb', name: 'عضو أول', title: '', org: '', stage: 'declined' }]), [{ entry: U(3), req: 'mb', why: 'confirmed' }]); await fine(go([{ id: U(4), req: 'mb', stage: 'agreed' }], H), [{ entry: U(4), req: 'mb', why: 'taken' }]);
  await fine(go([{ id: U(4), req: 'mb', remove: true }])); await fine(go([{ id: U(4), req: 'mb', name: 'بعد السحب' }]), [{ entry: U(4), req: 'mb', why: 'closed' }]); await fine(go([{ id: U(4), req: 'mb', remove: true }])); await fine(go([{ id: U(8), req: 'mb', name: 'سطر مطلوب آخر' }]), [{ entry: U(8), req: 'mb', why: 'taken' }]);
  assert.deepEqual(await q(`select org, time_text, choice, offer_seen, ok_at, name from wb_card_entries where id=$1`, [U(4)]), [{ org: null, time_text: null, choice: null, offer_seen: null, ok_at: null, name: null }]);
  /* أقل من مقاعد المجلس ومقاعده كلها من هذه القائمة: مسموح؛ ومقعد من خارجها: لا */
  let s = await edit('k1', { seats: { mb: 5 } }, { seats: { mb: 6 } }); assert.deepEqual([(await R('mb')).needed, (await R('mb')).filled], [5, 1]); await undo(s);
  await db.exec(`insert into wb_council_seats(council_id,seat_no,individual_id,status) values('c6',4,'x','confirmed') on conflict (council_id,seat_no) where deleted_at is null do update set individual_id='x', status='confirmed'`); await refused(() => edit('k1', { seats: { mb: 5 } }, { seats: { mb: 6 } }), /invalid في المجلس مقاعد من خارج هذه القائمة\. غيّر عددها من صفحة المجلس$/);
  await db.exec(`update wb_council_seats set status='vacant', individual_id=null where council_id='c6' and seat_no=4`); await undo(m.undo); assert.equal((await entry(U(3))).state, 'proposed'); ok('من اعتذر لا يؤكد ويُذكر اسمه، واعتذاره بعد التأكيد يصل، والمتروك بسببه');
}

/* ═══ 8) «تأكيد» و«إعادة» ═══ */
{
  const lst = async () => rowsOf(U(10), U(11)), ids = (u) => [...u.rows].sort();
  /* ما تغيّر وحده (الوقت، اليوم، الاختيار، الجهة) يكفي للرفض، في التأكيد والإعادة معاً */
  await fine(go([{ id: U(2), req: PL, time: '8:00', text: 'القاعة' }, { id: U(5), req: DO, text: 'المكتب', on: day(4) }, { id: U(6), req: 'dc', choice: 'accepted', on: day(-1), text: 'م' }]));
  for (const [id, next] of [[U(2), { req: PL, time: '9:00' , text: 'القاعة' }], [U(5), { req: DO, text: 'المكتب', on: day(6) }], [U(6), { req: 'dc', choice: 'accepted', on: day(-3), text: 'م' }], [U(6), { req: 'dc', choice: 'declined', on: day(-3), text: 'م' }]]) {
    const was = await rowsOf(id); await fine(go([{ id, ...next }])); await refused(() => decide(was), STALE); await refused(() => decide(was, 'راجعها'), STALE);
  }
  await fine(go([{ id: U(6), req: 'dc', choice: 'waiting' }])); const w = await rowsOf(U(6)); await refused(() => decide(w), /invalid لم يُقرَّر بعد، فلا يؤكد$/);
  let u = await decide(w, 'ننتظر المعتمد'); assert.deepEqual(u, { kind: 'entry_return', entry: U(6), state: 'recorded' }); assert.deepEqual([(await R('dc')).entries[0].state, (await R('dc')).entries[0].reason], ['returned', 'ننتظر المعتمد']); await undo(u); assert.equal((await entry(U(6))).state, 'recorded');
  /* مكتبان على قائمة واحدة: لكلٍّ ما أكّده هو، وكلٌّ يتراجع عن فعله */
  const all = await lst(), a = await decide([all[0]]), b = await decide(all, null, 8); assert.deepEqual([a.rows, b.rows], [[U(10)], [U(11)]]); assert.deepEqual((await decide(all)).rows, []);
  await refused(() => undo(a, 8), /تغيّر السطر بعد فعلك$/); await undo(a); assert.deepEqual([(await entry(U(10))).ok, (await entry(U(11))).ok], [false, true]); await undo(b, 8); assert.equal((await entry(U(11))).ok, false); await refused(() => undo(b, 8), /تغيّر السطر بعد فعلك$/);
  /* كلها أو لا شيء */
  u = await decide(all); assert.deepEqual(ids(u), [U(10), U(11)]); await fine(go([{ id: U(10), req: 'ls', name: 'جهة أولى', text: 'عُدّلت' }])); assert.equal((await entry(U(10))).ok, false, 'كل كتابة تزيل التأكيد'); await refused(() => undo(u), /تغيّر السطر بعد فعلك$/); assert.equal((await entry(U(11))).ok, true);
  /* إعادة المؤكد ثم التراجع عنها: «أكّده المكتب» يعود */
  u = await decide(await rowsOf(U(11)), 'اكتب الاسم كاملاً'); assert.equal((await R('ls')).entries.find(x => x.id === U(11)).ok, undefined); await undo(u); assert.equal((await entry(U(11))).ok, true);
  u = await decide(await rowsOf(U(11)), 'اكتب الاسم كاملاً'); await fine(go([{ id: U(11), req: 'ls', name: 'الاسم كاملاً' }])); assert.deepEqual([(await entry(U(11))).state, (await entry(U(11))).ok], ['recorded', false]);
  await db.query(`update wb_card_entries set ok_at=now(), decided_at=now()-interval '2 hours', decided_by='00000000-0000-0000-0000-000000000002' where id=$1`, [U(11)]); await refused(() => undo({ kind: 'decide', rows: [U(11)] }), /تغيّر السطر بعد فعلك$/);
  const one = await rowsOf(U(8)), l2 = await lst();
  for (const bad of [[], null, {}, [...one, ...l2], [...one, ...one], await rowsOf(U(1)), await rowsOf(U(3)), [{ entry: 'none', seen: {} }], [{ entry: U(8) }]]) await refused(() => decide(bad), STALE);
  await refused(() => decide(l2, 'سبب'), /invalid أعد إجابة واحدة في المرة$/); await refused(() => decide(one, '  '), /اكتب سبب الإعادة$/); await refused(() => decide(one, 'اتصل 0501234567'), /contact /); for (const n of [4, 5, 6]) await refused(() => decide(one, null, n), /42501/);
  await db.exec(`update wb_card_reqs set deleted_at=now() where id='tx'`); await refused(() => decide(one), STALE); await db.exec(`update wb_card_reqs set deleted_at=null where id='tx'`);
  const d1 = (await entry(U(7))).on; await decide(await rowsOf(U(7))); await decide(await rowsOf(U(9))); assert.deepEqual([(await entry(U(7))).on, (await R('tk')).entries[0].ok], [d1, true]); ok('التأكيد والإعادة على ما ظهر على الشاشة كله، ومكتبان معاً، والتراجع كله أو لا شيء');
}

/* ═══ 9) رأس البطاقة ═══ */
{
  const S = (v, was) => edit('k1', { seats: { mb: v } }, { seats: { mb: was } }), need = () => val(`select needed from wb_card_reqs where id='mb'`);
  await refused(() => S(7, 6), /invalid للمجلس 6 مقاعد\. غيّر عددها من صفحة المجلس$/); await refused(() => S(0, 6), /invalid عدد المقاعد بين 1 و30$/); await refused(() => S(31, 6), /بين 1 و30/);
  await db.exec(`update wb_councils set seat_count=12 where id='c6'`); await refused(() => S(13, 12), /للمجلس 12 مقعداً/); await db.exec(`update wb_councils set seat_count=5 where id='c6'`);
  await S(4, 5); assert.equal(await need(), 4); await S(5, 4); assert.equal(await need(), null, 'عدد المجلس نفسه يُحفظ فارغاً'); await db.exec(`update wb_councils set seat_count=6 where id='c6'; update wb_card_reqs set needed=5 where id='mb'`);
  let u = await S(6, 5); assert.deepEqual([await need(), u.was.seats.mb, u.set.seats.mb], [null, 5, null]); await undo(u); assert.equal(await need(), 5); await db.exec(`update wb_card_reqs set needed=null, council_id=null where id='mb'`);
  u = await S(4, null); assert.equal(await need(), 4); await undo(u); assert.equal(await need(), null); u = await S(9, 6); assert.equal(await need(), 9); await undo(u); u = await S(6, 6); assert.equal(await need(), null);
  await db.exec(`update wb_card_reqs set council_id='b' where id='mb'`); await refused(() => S(4, 6), /42501 .*المجلس الحالي لهذه القائمة خارج صلاحيتك/); await db.exec(`update wb_card_reqs set council_id='c6' where id='mb'`);
  /* قائمة جزئية في مجلس فيه مقعد من خارجها (A3): تتغير، ولا يضيع ما حُفظ معها، ويعمل تراجعها */
  const other = (x) => db.exec(`update wb_council_seats set status=${x ? `'confirmed', individual_id='x'` : `'vacant', individual_id=null`} where council_id='c6' and seat_no=4`);
  await other(true); await db.exec(`update wb_card_reqs set needed=3 where id='mb'`);
  u = await S(4, 3); assert.equal(await need(), 4); await undo(u); assert.equal(await need(), 3); u = await S(2, 3); await undo(u); u = await S(6, 3); assert.equal(await need(), null); await refused(() => S(3, 6), /invalid في المجلس مقاعد من خارج/); await undo(u); assert.equal(await need(), 3, 'والتراجع لا يُرفض');
  u = await edit('k1', { partner: 'شريك', seats: { mb: 3 } }, { partner: null, seats: { mb: 3 } }); assert.deepEqual([await need(), await val(`select card_partner from wb_items where id='k1'`)], [3, 'شريك']); await undo(u);
  /* غير المتغيّر لا يُرفض، ولو زاد على المجلس أو كان خارج صلاحيته */
  await db.exec(`update wb_card_reqs set needed=9 where id='mb'`); u = await S(9, 9); assert.equal(await need(), 9); u = await S(5, 9).catch(() => null); assert.equal(u, null, 'كانت تعدّ المجلس كله'); await other(false); u = await S(5, 9); await undo(u); assert.equal(await need(), 9, 'والتراجع يعيد ما كان');
  await db.exec(`update wb_card_reqs set needed=3, council_id='b' where id='mb'`); await S(3, 3); await refused(() => S(4, 3), /42501/); await db.exec(`update wb_card_reqs set needed=null, council_id='c6' where id='mb'`);
  const O = (v, was, x = {}) => edit('k1', { offers: { dt: v }, ...x }, { offers: { dt: was }, ...(x.partner !== undefined ? { partner: null } : {}) });
  await refused(() => edit('k1', { partner: 'لا يُحفظ', offers: { f5d: '2030-02-14' } }, { partner: null, offers: { f5d: null } }), STALE); await refused(() => edit('k1', { offers: { mb: '2030-02-14' } }, { offers: { mb: null } }), STALE); await refused(() => edit('k1', { seats: { f5m: 4 } }, { seats: { f5m: 6 } }), STALE);
  await refused(() => O(day(-1), null), /invalid اليوم المقترح مضى/); await refused(() => O('2036-01-01', null), /invalid راجع سنة اليوم المقترح$/); await refused(() => edit('k1', { return_on: day(-1) }, { return_on: null }), /invalid يوم الإعادة مضى/); await refused(() => edit('k1', { return_on: '2036-01-01' }, { return_on: null }), /راجع سنة يوم الإعادة$/);
  await refused(() => edit('k1', { partner: 'a@b.co' }, { partner: null }), /contact .*«الشريك أو الجهة»/); await refused(() => edit('k1', { partner: 'ا'.repeat(81) }, { partner: null }), /long .*«الشريك أو الجهة»/); await refused(() => edit('k1', { other: 1 }, { other: 1 }), STALE);
  for (const n of [4, 5, 6]) await refused(() => edit('k1', { partner: 'س' }, { partner: null }, n), /42501/); await refused(() => edit('wa', { partner: 'س' }, { partner: null }), /البطاقة غير موجودة$/);
  /* التراجع يعيد يوماً مضى، والمعروض في الرابط ما لم يمضِ وحده */
  await db.query(`update wb_card_reqs set offer_on=$1 where id='dt'`, [day(-2)]); assert.equal((await R('dt')).offer, null, 'اليوم الذي مضى لا يُعرض'); u = await O(today, day(-2)); assert.equal((await R('dt')).offer, today); await undo(u); assert.equal(await val(`select offer_on::text from wb_card_reqs where id='dt'`), day(-2));
  u = await O('2030-02-14', day(-2)); await dates('dt', await days('dt'), U(1)); await refused(() => undo(u), /stale اختير يوم من قبل\. حدّث الصفحة$/); await undo({ kind: 'dates', req: 'dt', entry: U(1), gate: 'k1b', start: '2030-02-10', end: '2030-02-20' }); await undo(u); await db.exec(`update wb_card_reqs set offer_on=null where id='dt'`);
  await db.exec(`delete from wb_card_people where item_id='k1' and role='main'`); assert.equal((await K(H)).head.who, (await K(H)).owner); await db.exec(`insert into wb_card_people(item_id,individual_id,role) values('k1','mgr','main') on conflict do nothing`); ok('الرأس: اليوم المقترح والمقاعد والشريك والإعادة بحدودها، ولا يُحفظ شيء من طلب فيه مطلوب بطاقة أخرى');
}

/* ═══ 9ب) ما ظهر على شاشة المكتب من العضو كله: الجهة والجواب أيضاً (تعديل العقد A4) ═══ */
{
  const ids = [U(41), U(42), U(43)], count = () => q(`select (select count(*)::int from wb_individuals) p, (select count(*)::int from wb_council_seats where status<>'vacant') s`);
  const scr = async (id, x = {}) => { const e = await entry(id); return { entry: id, name: e.name, title: e.title, org: e.org, stage: e.stage, ...x }; }, members = (rows, n = 2) => T.call('wb_card_members', n, 'mb', rows);
  const ret = (id, name, more, n = 2) => more === undefined ? T.call('wb_card_return', n, id, 'اكتب الجهة', name) : T.call('wb_card_return', n, id, 'اكتب الجهة', name, more);
  const put = (id, name, org, stage) => go([{ id, req: 'mb', name, org, stage }]);
  await fine(put(ids[0], 'سامي أول', 'جهة أولى', 'agreed')); await fine(put(ids[1], 'سامي ثان', 'جهة أولى', 'agreed')); await fine(put(ids[2], 'سامي ثالث', '', 'named'));
  const was = await Promise.all(ids.map(id => scr(id))); await fine(put(ids[0], 'سامي أول', 'جهة ثانية', 'agreed')); await fine(put(ids[2], 'سامي ثالث', '', 'declined')); const c0 = await count();
  const r = await members(was); assert.deepEqual(r.rows.map(x => [x.entry, x.ok, x.code]), [[ids[0], false, 'gone'], [ids[1], true, undefined], [ids[2], false, 'gone']], 'بالترتيب الذي أُرسل، والمتغيّر وحده يقف'); assert.equal(r.undo.rows.length, 1);
  const c1 = await count(); assert.deepEqual([c1[0].p - c0[0].p, c1[0].s - c0[0].s], [1, 1], 'لا مورد ولا مقعد لمن تغيّر'); await undo(r.undo);
  /* كل مفتاح وحده، والفارغ يُقارن، والغائب كما في v6_118 */
  for (const x of [{ org: null }, { org: 'جهة أولى' }, { stage: 'named' }, { stage: null }]) { const { org: _o, stage: _s, ...b } = await scr(ids[0]); assert.equal((await members([{ ...b, ...x }])).rows[0].code, 'gone', JSON.stringify(x)); await refused(() => ret(ids[0], 'سامي أول', x), STALE); }
  { const { org: _o, stage: _s, ...b } = was[0]; const k = await members([b]); assert.equal(k.rows[0].ok, true, 'الشاشة القديمة كما كانت'); await undo(k.undo); }
  { const k = await members([await scr(ids[0])]); assert.equal(k.rows[0].ok, true); await undo(k.undo); } { await fine(put(ids[2], 'سامي ثالث', '', 'named')); const k = await members([await scr(ids[2], { org: null }), await scr(ids[1], { org: '' })]); assert.deepEqual(k.rows.map(x => x.code || x.ok), [true, 'gone']); await undo(k.undo); }
  await refused(async () => members([{ ...(await scr(ids[1])), org: 'أخرى' }], 4), /42501/); await refused(() => ret(ids[0], 'سامي أول', { org: 'أخرى' }, 4), /42501/); await refused(() => ret(ids[0], 'اسم آخر', { org: 'جهة ثانية', stage: 'agreed' }), /تغيّر هذا السطر/);
  let u = await ret(ids[0], 'سامي أول', { org: 'جهة ثانية', stage: 'agreed' }); assert.deepEqual(u, { kind: 'entry_return', entry: ids[0], state: 'proposed' }); await undo(u); u = await ret(ids[0], 'سامي أول', null); await undo(u); u = await ret(ids[0], 'سامي أول'); await undo(u);
  /* بأسماء الوسائط كما تستدعيها الواجهة: توقيع واحد لكل دالة */
  u = await as(2, `select wb_card_return(p_entry => $1, p_reason => 'سبب', p_seen => 'سامي أول')`, [ids[0]]); await undo(u); u = await as(2, `select wb_card_return(p_entry => $1, p_reason => 'سبب', p_seen => 'سامي أول', p_seen_more => '{"org":"جهة ثانية"}')`, [ids[0]]); await undo(u);
  await fine(go(ids.map(id => ({ id, req: 'mb', remove: true })))); ok('العضو الذي تغيّرت جهته أو جوابه بعد عرضه لا يُؤكد ولا يُعاد، وشاشة لا ترسلهما كما كانت');
}

/* ═══ 9ج) الثاني لا يمحو ما كتبه الأول (A5)، ويوم وثائق محفوظ مضى (A6) ═══ */
{
  const f = async (id) => { const e = await entry(id); return [e.time, e.text, e.on]; }, by = (t) => (id, x) => fine(go([{ id, ...x }], t)), m = by(M), h = by(H);
  await m(U(51), { req: PL, text: 'القاعة الكبرى' }); await decide(await rowsOf(U(51))); await h(U(52), { req: PL, time: '7:00' });
  assert.deepEqual([await f(U(52)), (await entry(U(51))).state, (await entry(U(52))).ok], [['7:00', 'القاعة الكبرى', null], 'withdrawn', false]);
  await m(U(53), { req: PL, time: '8:00', text: '' }); assert.deepEqual(await f(U(53)), ['8:00', null, null], 'المذكور الفارغ يمحو'); await h(U(54), { req: PL, time: '', text: 'قاعة' }); assert.deepEqual(await f(U(54)), [null, 'قاعة', null]);
  await bad(() => go([{ id: U(55), req: PL, time: '', text: '' }]), 'invalid', /^اكتب الوقت أو المكان$/); await h(U(54), { req: PL, time: '5:00' }); assert.deepEqual(await f(U(54)), ['5:00', null, null], 'وسطره هو: النص الغائب كما في v6_118');
  await fine(office('k1', null, { entries: [{ id: U(56), req: PL, text: 'من المكتب' }] })); assert.deepEqual(await f(U(56)), ['5:00', 'من المكتب', null], 'والمكتب كذلك'); await m(U(57), { req: PL, time: '6:00' }); assert.deepEqual(await f(U(57)), ['6:00', 'من المكتب', null]);
  await decide(await rowsOf(U(57)), 'حدّد القاعة'); await h(U(58), { req: PL, text: 'قاعة ب' }); assert.deepEqual([await f(U(58)), (await entry(U(57))).state], [['6:00', 'قاعة ب', null], 'withdrawn'], 'والمُعاد كذلك');
  await m(U(61), { req: DO, text: 'المكتب', on: day(4) }); await h(U(62), { req: DO, text: 'شريك أ' }); assert.deepEqual(await f(U(62)), [null, 'شريك أ', day(4)]); await m(U(63), { req: DO, on: day(5) }); assert.deepEqual(await f(U(63)), [null, 'شريك أ', day(5)]);
  await h(U(64), { req: DO, text: 'شريك ب', on: '' }); assert.deepEqual(await f(U(64)), [null, 'شريك ب', null]);
  /* والجواب القائم له هو: المكتب يسجّل الوقت وحده نيابةً عنه من شاشة قديمة، أو هو من جهاز آخر */
  await m(U(81), { req: PL, time: '', text: 'القاعة المؤكدة' }); await decide(await rowsOf(U(81))); await fine(office('k1', 'mgr', { entries: [{ id: U(82), req: PL, time: '9:30' }] })); assert.deepEqual([await f(U(82)), (await entry(U(81))).state, (await entry(U(82))).ok], [['9:30', 'القاعة المؤكدة', null], 'withdrawn', false]);
  await m(U(83), { req: PL, text: 'قاعة أخرى' }); assert.deepEqual(await f(U(83)), ['9:30', 'قاعة أخرى', null]); await m(U(84), { req: PL, time: '', text: 'قاعة أخرى' }); assert.deepEqual(await f(U(84)), [null, 'قاعة أخرى', null]);
  await m(U(85), { req: DO, text: 'المكتب', on: day(4) }); await fine(office('k1', 'mgr', { entries: [{ id: U(86), req: DO, text: 'مكتب آخر' }] })); assert.deepEqual(await f(U(86)), [null, 'مكتب آخر', day(4)]);
  await h(U(87), { req: DO, text: 'شريك ب', on: '' });
  /* القرار والنص قيمة واحدة: لا يُورثان */
  await m(U(65), { req: 'dc', choice: 'accepted', on: day(-1), text: 'م' }); await h(U(66), { req: 'dc', choice: 'waiting' }); assert.deepEqual(await seen(U(66)), { choice: 'waiting' });
  ok('سطر جديد على جواب قائم، له أو لغيره: ما لم يذكره يبقى، والفارغ يمحو');
  await h(U(87), { req: DO, text: 'شريك ب', on: day(5) }); await db.query(`update wb_card_entries set value_on=$2 where id=$1`, [U(87), day(-3)]);
  await fine(go([{ id: U(87), req: DO, text: 'شريك ج', on: day(-3) }, { id: U(66), req: 'dc', choice: 'waiting', text: 'معه' }], H)); assert.deepEqual([await f(U(87)), (await entry(U(66))).text], [[null, 'شريك ج', day(-3)], 'معه'], 'اليوم نفسه ولو مضى، ولا يقف ما أُرسل معه');
  await bad(() => go([{ id: U(87), req: DO, text: 'شريك ج', on: day(-2) }], H), 'invalid', /^اليوم الذي تكون فيه الوثائق جاهزة مضى/); await bad(() => go([{ id: U(67), req: DO, text: 'نسخة', on: day(-2) }]), 'invalid', /جاهزة مضى/); await m(U(67), { req: DO, text: 'نسخة', on: day(-3) }); assert.deepEqual(await f(U(67)), [null, 'نسخة', day(-3)], 'ونسخة «عدّله» كالسطر المحفوظ');
  await bad(() => go([{ id: U(68), req: 'dt', on: day(-3) }]), 'invalid', /مضى/); await fine(go([{ id: U(67), req: DO, remove: true }, { id: U(66), req: 'dc', remove: true }], M), [{ entry: U(66), req: 'dc', why: 'taken' }]); await bad(() => go([{ id: U(69), req: DO, on: day(-3) }]), 'invalid', /جاهزة مضى/);
  ok('يوم الوثائق المحفوظ يُرفض حين يتغيّر إلى يوم مضى وحده');
}

/* ═══ 10) العائق القديم، والرفض الذي لا يُحفظ منه شيء ═══ */
{
  for (let n = 0; n < 7; n++) await send(M, { id: 'k1', done: 'عمل ' + n }); const ups = (await K()).updates; assert.equal(ups.length, 7); assert.deepEqual([ups[6].blocker, ups[6].from], ['خطاب رسمي', 'إدارة الجهة']);
  await send(M, { id: 'k1', no_blocker: true }); const u2 = (await K()).updates; assert.equal(u2.length, 6); assert.equal(u2[0].no_blocker, true); ok('آخر جواب عن العائق يبقى ظاهراً ولو سبقته ستة أحدث');
  await db.exec(`update wb_card_reqs set deleted_at=now() where id='ls'`); await bad(() => go([{ id: U(2), req: PL, text: 'لا يُحفظ' }, { id: U(10), req: 'ls', name: 'أ' }]), 'stale', /./); await db.exec(`update wb_card_reqs set deleted_at=null where id='ls'`);
}

/* ═══ 11) الذاكرة والرابط لا يصلان إلى شيء ═══ */
{
  const print = async () => { await as(1, `select wb_snap_capture('project','k1','بصمة')`); return val(`select encode(content_hash,'hex') from wb_snap where scope_id='k1' order by taken_at desc limit 1`); };
  const core = () => val(`select count(*)::int from wb_audit where table_name='wb_card_gate_memo'`), c0 = await K(), hash = async () => JSON.stringify(await q(`select * from wb_items where id='k1'`));
  const h0 = await hash(); await dates('dt', await days('dt'), U(1)); assert.equal(await val('select count(*)::int from wb_card_gate_memo'), 1); assert.equal(await core(), 0); assert.equal(await hash(), h0);
  const p1 = await print(); await db.exec('begin; delete from wb_card_gate_memo'); const p2 = await print(); await db.exec('rollback'); assert.equal(p1, p2, 'بصمة اللقطة لا تتغير بالذاكرة');
  for (const r of ['anon', 'authenticated', 'service_role']) { await db.exec(`set role ${r}`); await no(db.query('select * from wb_card_gate_memo'), /42501/); await no(db.query('delete from wb_card_gate_memo'), /42501/); await db.exec('reset role'); }
  const c1 = JSON.stringify(await open(M)); for (const w of ['orig_', 'set_end', 'since', 'decided_by', 'phone', 'email', M]) assert.ok(!c1.includes(w), w);
  assert.ok(!(await val(`select coalesce(string_agg(new_row::text||old_row::text,''),'') from wb_audit where table_name like 'wb_card_%'`)).includes(M)); assert.deepEqual(Object.keys(c0).sort(), Object.keys(await K()).sort());
  await undo({ kind: 'dates', req: 'dt', entry: U(1), gate: 'k1b' }); assert.equal(await val('select count(*)::int from wb_card_gate_memo'), 0); ok('ذاكرة البوابة لا تظهر في الرابط ولا السجل ولا لأي دور');
}

/* ═══ 12) التراجع ثم v6_118 ثم الإعادة ═══ */
{
  const sigs = async () => (await q(`select oid::regprocedure::text s from pg_proc where pronamespace='public'::regnamespace and proname in ('wb_card_return','wb_card_members') order by 1`)).map(x => x.s);
  assert.deepEqual(await sigs(), ['wb_card_members(text,jsonb)', 'wb_card_return(text,text,text,jsonb)']);
  /* v6_118 أُعيد سهواً فوقه: التحقق يكشفه، وإعادة v6_119 تصلحه */
  await db.exec('begin'); await db.exec((await text('supabase/migrations/v6_118_plan_cards.sql')).replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, '')); assert.equal((await sigs()).length, 3); await db.exec('commit'); await assert.rejects(verify()); await db.exec(SQL); await verify('بعد إعادة v6_118 سهواً'); assert.equal((await sigs()).length, 2);
  await fine(go([{ id: U(72), req: PL, time: '9:00', text: 'القاعة' }, { id: U(75), req: DO, text: 'المكتب', on: day(6) }, { id: U(76), req: 'dc', choice: 'accepted', on: day(-3), text: 'م' }, { id: U(3), req: 'mb', stage: 'declined' }])); await send(M, { id: 'k1', blocker: { text: 'عائق', from: 'جهة ج' } });
  await db.exec(ROLLBACK); await no(db.exec(ROLLBACK), /غير مطبّق/); await db.exec('rollback');
  assert.deepEqual(Object.values((await q(await text('docs/sql/v6_118_verify.sql')))[0]).filter(v => v !== true), []); assert.equal(await val(`select count(*)::int from pg_proc where proname like 'wb\\_card\\_%\\_118' or proname in ('wb_card_decide','wb_card_edit','wb_card_head','wb_card_gate_calc','wb_card_declined') or (proname='wb_card_return' and pronargs=4)`), 0);
  const c = await K(), t = (id) => c.reqs.find(r => r.id === id).entries[0]; assert.equal(c.head, undefined); assert.deepEqual([await sigs(), await val(`select bool_and(has_function_privilege('authenticated', s, 'EXECUTE') and not has_function_privilege('anon', s, 'EXECUTE')) from unnest(array['wb_card_members(text,jsonb)','wb_card_return(text,text,text)']) s`)], [['wb_card_members(text,jsonb)', 'wb_card_return(text,text,text)'], true]); assert.deepEqual([t(PL).text, t(DO).text, t('dc').text, t('mb').stage], ['9:00 · القاعة', 'المكتب · ' + day(6), `اعتُمد · ${day(-3)} · م`, 'named']); assert.equal(c.updates[0].blocker, 'عائق · جهة ج');
  assert.deepEqual(await q(`select id from wb_card_reqs where id like 'c119-%' and deleted_at is null and item_id<>'k1'`), []); assert.ok(await val(`select 1 from wb_card_reqs where id='c119-docs-f5'`), 'ما حذفه المكتب يبقى محذوفاً');
  await fine(go([{ id: U(30), req: 'tx', text: 'على ١١٨' }])); await as(2, 'select wb_card_return($1,$2,$3)', [U(72), 'راجعها', '9:00 · القاعة']); await fine(go([{ id: U(72), req: PL, text: 'قاعة ١١٨' }]));
  await db.exec(SQL); await verify('بعد الإعادة'); assert.deepEqual([(await R(PL)).kind, (await R(DO)).kind, (await seen(U(72))).text], ['place', 'docs', 'قاعة ١١٨']);
  assert.equal(await val(`select count(*)::int from wb_card_reqs where id='c119-docs-f5' and deleted_at is not null`), 1); assert.equal(await val(`select count(*)::int from wb_card_reqs where item_id='f5' and kind='docs' and deleted_at is null`), 0, 'ما حذفه المكتب لا يعود');
  await fine(go([{ id: U(72), req: PL, time: '6:00' }])); assert.equal((await entry(U(4))).state, 'withdrawn'); ok('التراجع يبقي ما كُتب نصاً، و١١٨ يعمل بعده، والإعادة تعيد النوع ولا تعيد ما حُذف');
}
await db.close(); console.log('تم');
