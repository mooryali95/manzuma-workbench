/* رأس البطاقة وطلب التعديل في القاعدة (v6_120، PGlite): أضف وأزل وأعد، وغيّر الموعد وتراجعه، و«اطلب تعديلاً» من الرابط. أسماء مخترعة وحدها.
   والمرآة المحلية تُقارن بالقاعدة في card-contract.mjs. UNIFY_BREAK=<اسم> يفسد سطراً ولا بد أن يفشل الفحص */
import { no, U } from './fixtures/card-db.mjs';
import { assert, broken120, build, fresh, ME, ok } from './fixtures/unify-db.mjs';

const SQL = broken120({
  twice: ["IF here = cardinality(ids) AND mine = here THEN RETURN jsonb_build_object('kind', 'req_add', 'item', p_item, 'ids', to_jsonb(ids)); END IF;", ''],
  hidden: ['IF NOT coalesce(wb_can_see_council(c.id), false) THEN', 'IF false THEN'],
  foreign_gate: ['IF g IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_project_phases WHERE id = g AND item_id = p_item) THEN', 'IF false THEN'],
  chosen: ["IF q.kind = 'dates' AND EXISTS (SELECT 1 FROM wb_card_entries e WHERE e.req_id = q.id AND e.state = 'confirmed') THEN", 'IF false THEN'],
  seen: ["nullif(p_seen ->> 'phase_id', ''), was) THEN", "nullif(p_seen ->> 'phase_id', ''), ids) THEN"],
  ours: ["OR (g.start_date, g.end_date) IS DISTINCT FROM (m.set_start, m.set_end) THEN RETURN false;", 'THEN RETURN false;'],
  closed: ["IF m.phase_id IS NULL OR g.status = 'completed' OR", 'IF m.phase_id IS NULL OR'],
  written: ["IF EXISTS (SELECT 1 FROM wb_card_entries x WHERE x.req_id = ANY (ids)) THEN", 'IF false THEN'],
  later: ["OR EXISTS (SELECT 1 FROM wb_card_entries x WHERE x.req_id = q.id AND x.id <> e.id AND (x.state IN ('proposed', 'confirmed') OR x.created_at > e.decided_at)) THEN", 'THEN'],
  office_ask: ["CASE WHEN p_channel = 'link' THEN wb_card_text(p_card ->> 'ask', 300, 'الطلب') END", "wb_card_text(p_card ->> 'ask', 300, 'الطلب')"],
  mine_at: [' AND NOT (m.nothing AND m.ask IS NOT NULL)', ''],
  others: ['y.person_id = p_person AND ', ''],
});
await build(SQL, false);
const seed = `insert into wb_individuals(id,name_ar) values('mgr','مسؤول أ'),('help','شريك أ');
  insert into wb_councils(id,name_ar,org_id,seat_count) values('c3','مجلس ثلاثة','oa',3),('cx','مجلس مؤرشف','oa',3); update wb_councils set status='archived' where id='cx'; insert into wb_council_access(user_id,council_id,role) values('${ME(2)}','c3',null);
  insert into wb_items(id,name,entity_type,parent_id,card_type,sort_order) values('k1','بطاقة أ','مشروع','ca','project',1),('k2','بطاقة ب','مشروع','ca','project',2);
  insert into wb_project_phases(id,item_id,name_ar,start_date,end_date,status,progress,sort_order) values('g1','k1','الانعقاد','2030-02-01','2030-02-28','not_started',0,1),('g2','k2','غيرها','2030-02-01','2030-02-28','not_started',0,1);
  insert into wb_card_people(item_id,individual_id,role) values('k1','mgr','main'),('k1','help','contributor'),('k2','mgr','main');
  insert into wb_card_reqs(id,item_id,kind,title,phase_id,offer_on,sort_order) values('d1','k1','dates','موعد الأول','g1',null,1),('d2','k1','dates','موعد الثاني','g1',null,2),('x1','k1','text','نص',null,null,3);`;
const only = (process.env.UNIFY_ONLY || '').split(',').filter(Boolean); let bad = 0;
const part = async (name, f) => { if (only.length && !only.includes(name)) return; const T = await fresh(); await T.db.exec(seed);
  T.add = (rows, n = 2, item = 'k1') => T.call('wb_card_req_add', n, item, [].concat(rows)); T.seenReq = async (id) => { const r = await T.row('wb_card_reqs', id); return { title: r.title, offer_on: r.offer_on, needed: r.needed, council_id: r.council_id, phase_id: r.phase_id, entries: (await T.q(`select id from wb_card_entries where req_id=$1 and state<>'withdrawn'`, [id])).map(e => e.id) }; };
  T.count = () => T.val(`select count(*)::int from wb_card_reqs where deleted_at is null`);
  try { await f(T); ok(name); } catch (e) { bad++; console.error('✗', name, e.code || '', e.hint || '', String(e.message).slice(0, 900), String(e.where || '').slice(0, 300), String(e.stack).split('\n').filter(l => /tests\/sql\//.test(l)).slice(0, 3).join('\n')); } await T.db.close().catch(() => {}); };
const two = [{ id: 'new-req-1', kind: 'members', title: 'أعضاء الثلاثة', council: 'c3', needed: 2, gate: 'g1' }, { id: 'new-req-2', kind: 'dates', title: 'موعد الثلاثة', offer: '2030-05-20' }];

await part('S20 أضف', async (T) => {
  const n = await T.count(), undo = { kind: 'req_add', item: 'k1', ids: ['new-req-1', 'new-req-2'] }; assert.deepEqual(await T.add(two), undo); assert.deepEqual(await T.add(two), undo); assert.equal(await T.count(), n + 2, 'النداء المكرر لا يضيف');
  const r = await T.row('wb_card_reqs', 'new-req-2'); assert.deepEqual([r.sort_order, r.offer_on, r.created_by], [5, '2030-05-20', ME(2)]);
  const X = (over) => ({ id: 'new-req-9', kind: 'docs', title: 'وثائق', ...over }), c = (over) => X({ kind: 'members', ...over });
  for (const [rows, re] of [[[X(), X({ id: 'new-req-8', gate: 'g2' })], /stale هذه البوابة لم تعد في البطاقة/], [X({ id: 'short' }), /stale/], [[X(), X()], /stale/], [[], /stale/], [[two[0], X()], /stale/], [c({ council: 'b' }), /42501 .*هذا المجلس خارج صلاحيتك/], [c({ council: 'nope' }), /stale المجلس غير موجود/], [c({ council: 'cx' }), /stale المجلس غير موجود/], [c({ council: 'c3' }), /لهذا المجلس قائمة في البطاقة/],
    [X({ kind: 'dates', offer: T.day(-1) }), /اليوم المقترح مضى/], [X({ kind: 'dates', offer: '2036-01-01' }), /راجع سنة اليوم المقترح/], [X({ title: 'وثائق 0501234567' }), /بيانات تواصل|أرقام|بريد|تواصل/], [X({ title: 'و' }), /اكتب العنوان/], [X({ title: 'موعد الأول' }), /في البطاقة «موعد الأول» من قبل/], [X({ kind: 'tick' }), /نوع المطلوب غير معروف/], [c({ needed: 31 }), /بين 1 و30/]]) await no(T.add(rows), re);
  assert.equal(await T.count(), n + 2, 'كلها أو لا شيء'); await no(T.add(X(), 4), /42501|صلاحية/); await no(T.add(X(), 2, 'zz'), /42501|غير موجود|صلاحية/);
  assert.deepEqual(await T.add([c({ title: 'بلا مجلس', needed: 6 }), X({ id: 'new-req-8', title: 'وثائق ثانية' })]), { kind: 'req_add', item: 'k1', ids: ['new-req-9', 'new-req-8'] }); assert.equal((await T.row('wb_card_reqs', 'new-req-9')).needed, null);
  await T.undo(undo); assert.equal(await T.count(), n + 2); await no(T.undo(undo), /لا شيء للتراجع عنه/);
});
await part('S20 تراجع بعد كتابة', async (T) => { const u = await T.add(two); await T.office('k1', 'mgr', { id: 'k1', entries: [{ req: 'new-req-1', id: U(1), name: 'عضو مقترح' }] }); await no(T.undo(u), /كُتب فيه بعد إضافته/); });
await part('S20 أزل وأعد', async (T) => {
  await T.add(two); const token = await T.link('mgr'), e = U(1); await T.send(token, { id: 'k1', entries: [{ req: 'new-req-1', id: e, name: 'عضو مقترح', title: 'عضو' }] }); const seen = await T.seenReq('new-req-1'), rm = (id, s, n) => T.call('wb_card_req_remove', n || 2, id, s);
  for (const s of [{ ...seen, entries: [] }, { ...seen, title: 'غيره' }, { ...seen, needed: null }, { ...seen, council_id: null }, { ...seen, phase_id: null }]) await no(rm('new-req-1', s), /stale/); await no(rm('new-req-1', seen, 4), /42501|صلاحية/);
  const u = await rm('new-req-1', seen); assert.deepEqual(u, { kind: 'req_remove', req: 'new-req-1' }); assert.equal((await T.entry(e)).state, 'proposed', 'ما كُتب باقٍ'); await no(rm('new-req-1', seen), /المطلوب غير موجود/);
  const gone = await T.call('wb_card_removed', 2, 'k1'); assert.deepEqual(gone.map(({ at, ...x }) => x), [{ id: 'new-req-1', kind: 'members', title: 'أعضاء الثلاثة', council: 'c3', offer_on: null, n: 1 }]); await no(T.call('wb_card_removed', 4, 'k1'), /42501|صلاحية/);
  const before = await T.val('select count(*)::int from wb_card_updates'), sent = await T.send(token, { id: 'k1', done: 'شيء', entries: [{ req: 'new-req-1', id: U(2), name: 'عضو ثان' }] }).catch(x => ({ error: x.message, hint: x.hint })); assert.match(JSON.stringify(sent), /stale/); assert.equal(await T.val('select count(*)::int from wb_card_updates'), before, 'الإرسال يُرفض كله');
  const two2 = await T.add([{ id: 'new-req-3', kind: 'members', title: 'قائمة بديلة', council: 'c3' }]); await no(T.undo(u), /لهذا المجلس قائمة في البطاقة/); await T.undo(two2); await T.undo(u); await T.undo(u); assert.deepEqual(await T.seenReq('new-req-1'), seen); assert.equal((await T.call('wb_card_removed', 2, 'k1')).length, 1);
});

/* يومان مؤكدان لمجلسين في بوابة واحدة وفي شهرها: الثاني أبعد */
const days = async (T, one = '2030-02-10', other = '2030-02-15') => { await T.office('k1', 'mgr', { id: 'k1', entries: [{ req: 'd1', id: U(1), on: one }, ...(other ? [{ req: 'd2', id: U(2), on: other }] : [])] });
  for (const [q, e] of [['d1', U(1)], ...(other ? [['d2', U(2)]] : [])]) await T.dates(q, (await T.days(q)).map(x => ({ id: x.id, on: x.on, text: x.text })), e); return T.gate('g1'); };
const reopen = (T, q, e, offer = null, n = 2) => T.call('wb_card_reopen', n, q, e, offer);
await part('S21 مجلس وحده', async (T) => {
  const was = await T.gate('g1'), set = await days(T, '2030-02-10', null); assert.equal(set.e, '2030-02-10'); await no(T.call('wb_card_req_remove', 2, 'd1', await T.seenReq('d1')), /غيّر الموعد أولاً، ثم أزله/);
  await no(reopen(T, 'd1', U(1), T.day(-1)), /اليوم المقترح مضى/); await no(reopen(T, 'd1', U(9)), /stale/); await no(reopen(T, 'd1', U(1), null, 4), /42501|صلاحية/); await no(reopen(T, 'x1', U(1)), /المطلوب غير موجود/);
  const r = await reopen(T, 'd1', U(1), '2030-06-01'); assert.deepEqual([r.gate, r.gate_on, await T.gate('g1')], ['moved', '2030-02-28', was]); const e = await T.entry(U(1)); assert.deepEqual([e.state, e.reason, (await T.row('wb_card_reqs', 'd1')).offer_on], ['returned', 'تغيّر الموعد. اختر من جديد', '2030-06-01']);
  await no(reopen(T, 'd1', U(1)), /stale/); await no(T.undo(r.undo, 1), /تغيّر الموعد بعد فعلك/); await T.undo(r.undo); assert.deepEqual([await T.gate('g1'), (await T.entry(U(1))).state, (await T.row('wb_card_reqs', 'd1')).offer_on], [set, 'confirmed', null]);
  const by = await reopen(T, 'd1', U(1)); await T.db.exec(`insert into wb_card_entries(id,item_id,req_id,person_id,channel,state,value_on) values('${U(7)}','k1','d1','help','link','proposed','2030-02-12')`); await no(T.undo(by.undo), /تغيّر الموعد بعد فعلك/); await T.db.exec(`delete from wb_card_entries where id='${U(7)}'`); await T.undo(by.undo);      // ولو بقي السطر «معاداً»
  const again = await reopen(T, 'd1', U(1)); await T.office('k1', 'help', { id: 'k1', entries: [{ req: 'd1', id: U(3), on: '2030-02-11' }] }); await no(T.undo(again.undo), /تغيّر الموعد بعد فعلك/);
});
await part('S21 مجلسان في بوابة', async (T) => {
  const set = await days(T); assert.equal(set.e, '2030-02-15'); const a = await reopen(T, 'd2', U(2)); assert.deepEqual([a.gate, a.gate_on], ['moved', '2030-02-10']); await T.undo(a.undo); assert.deepEqual(await T.gate('g1'), set);
  const b = await reopen(T, 'd1', U(1)); assert.equal(b.gate, 'kept'); assert.deepEqual(await T.gate('g1'), set); const c = await reopen(T, 'd2', U(2)); assert.equal((await T.gate('g1')).e, '2030-02-28'); await T.undo(b.undo); await T.undo(c.undo); assert.deepEqual(await T.gate('g1'), set);
});
await part('S21 بوابة مغلقة', async (T) => { const set = await days(T); await T.db.exec(`update wb_project_phases set status='completed',progress=100 where id='g1'`); const r = await reopen(T, 'd2', U(2)); assert.deepEqual([r.gate, (await T.gate('g1')).e], ['kept', set.e]); await T.undo(r.undo); assert.deepEqual([(await T.gate('g1')).e, (await T.entry(U(2))).state], [set.e, 'confirmed']); });
await part('S21 موعد غيّره أحد قبلُ', async (T) => { await days(T); await T.db.exec(`update wb_project_phases set end_date='2030-07-01' where id='g1'`); const r = await reopen(T, 'd2', U(2)); assert.equal(r.gate, 'kept'); await T.undo(r.undo); assert.equal((await T.gate('g1')).e, '2030-07-01'); });
await part('S21 موعد غيّره أحد بعدُ', async (T) => { await days(T); const r = await reopen(T, 'd2', U(2)); await T.db.exec(`update wb_project_phases set end_date='2030-07-02' where id='g1'`); await T.undo(r.undo); assert.deepEqual([(await T.gate('g1')).e, (await T.entry(U(2))).state], ['2030-07-02', 'confirmed']); });
await part('S21 يوم مؤكد مضى', async (T) => { const set = await days(T); await T.db.exec(`update wb_card_entries set value_on='${T.day(-3)}' where id='${U(2)}'`); const r = await reopen(T, 'd2', U(2)); await T.undo(r.undo); assert.equal((await T.entry(U(2))).state, 'confirmed'); assert.ok(set); });

await part('S22 اطلب تعديلاً', async (T) => {
  const t = await T.link('mgr'), h = await T.link('help'), mine = async (tok = t) => (await T.open(tok)).cards.find(c => c.id === 'k1'), ups = () => T.val('select count(*)::int from wb_card_updates'), send = (card, k, tok = t) => T.send(tok, { id: 'k1', ...card }, k);
  assert.deepEqual((await mine()).asks, []); await send({ ask: '  غيّروا   اسم المجلس ' }, U(801)); let c = await mine(); assert.deepEqual(c.asks.map(a => [a.text, a.key, 'reply' in a]), [['غيّروا اسم المجلس', U(801), false]]); assert.equal(c.mine_at, null, 'الطلب ليس تحديث الأسبوع');
  await send({ ask: 'غيّروا اسم المجلس' }, U(801)); assert.equal(await ups(), 1, 'المفتاح المكرر'); await send({ done: 'عمل', ask: 'طلب ثان' }, U(802)); assert.equal(await ups(), 2, 'مع التحديث سطر واحد'); c = await mine(); assert.ok(c.mine_at); assert.equal(c.asks[0].text, 'طلب ثان');
  const bad = await send({ ask: 'اتصلوا على 0501234567' }).catch(x => ({ error: x.message })); assert.ok(bad.error, 'بيانات التواصل'); const long = await send({ ask: 'ا'.repeat(301) }).catch(x => ({ error: x.message })); assert.ok(long.error); assert.equal(await ups(), 2);
  await send({ ask: 'طلب الشريك' }, U(803), h); assert.deepEqual([(await mine()).asks.length, (await mine(h)).asks.map(a => a.text)], [2, ['طلب الشريك']]); await T.office('k1', 'mgr', { id: 'k1', done: 'من المكتب', ask: 'طلب من المكتب' }); assert.equal(await T.val(`select count(*)::int from wb_card_updates where channel='office' and ask is not null`), 0);
  const id = await T.val(`select id from wb_card_updates where send_key='${U(801)}'`), u = await T.call('wb_card_review', 2, id, 'reply', 'غيّرناه'); c = await mine(); assert.equal(c.asks.find(a => a.key === U(801)).reply, 'غيّرناه'); if (u) { await T.undo(u); assert.ok(!('reply' in (await mine()).asks.find(a => a.key === U(801)))); }
  for (let i = 0; i < 6; i++) await send({ ask: 'طلب رقم ' + i }, U(810 + i)); assert.equal((await mine()).asks.length, 5); await no(T.q(`insert into wb_card_updates(item_id,channel,nothing,send_key,ask) values('k1','link',true,'${U(899)}','${'ا'.repeat(301)}')`), /wb_card_updates_ask_chk/);
});
console.log(bad ? `card-head: فشل ${bad}` : 'card-head: تم'); process.exit(bad ? 1 : 0);
