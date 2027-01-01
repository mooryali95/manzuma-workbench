/* v6_119 «بطاقة المالك»: الكتابة والعرض والتأكيد والرأس والملء مرة واحدة والتراجع، على القاعدة نفسها (PGlite) بقيود كالحية.
   قاعدة مواعيد البوابات في tests/sql/card-gates.mjs. أسماء مخترعة وحدها. */
import assert from 'node:assert/strict';
import { cardDb, text, ok, no, U, SQL119, ROLLBACK } from './fixtures/card-db.mjs';
const T = await cardDb();
const { db, q, val, as, verify, today, day, send, open, office, decide, edit, undo, dates, days, entry, seen, rowsOf, gate } = T;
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
await db.exec(SQL119); await verify('بعد الترحيل');
const made = async () => (await q(`select id, phase_id g, sort_order n from wb_card_reqs where import_batch='v6_119' and deleted_at is null order by id`)).map(r => `${r.id}:${r.g}:${r.n}`);
const MADE = ['c119-docs-f4:f4a:20', 'c119-docs-f5:f5a:20', 'c119-docs-f7:f7a:10', 'c119-docs-k1:k1b:30', 'c119-place-f4:f4a:10', 'c119-place-f5:f5a:10', 'c119-place-f7:f7a:10', 'c119-place-k1:k1b:20'];
assert.deepEqual(await made(), MADE);
assert.deepEqual(await q(`select id, offer_on::text o from wb_card_reqs where offer_on is not null`), [{ id: 'dt', o: '2030-02-20' }]);
assert.equal(JSON.stringify(await q('select id,start_date,end_date,updated_at from wb_project_phases order by id')), dates0);
ok('القائم: «الوقت والمكان» و«الوثائق» لكل بطاقة أعضاء لم ينعقد مجلسها، واليوم المقترح ليوم محدد لم يُقترح فيه شيء، ولا يتحرك موعد');
await db.exec(`update wb_card_reqs set deleted_at=now() where id='c119-docs-f5'; update wb_card_reqs set offer_on=null where id='dt'`);
await db.exec(SQL119); await verify('بعد الترحيل مرتين'); assert.equal(await val(`select offer_on from wb_card_reqs where id='dt'`), null); assert.equal((await made()).length, 7);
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
