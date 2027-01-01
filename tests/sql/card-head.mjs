/* رأس البطاقة وطلب التعديل في القاعدة (v6_120، PGlite): أضف وأزل وأعد، وغيّر الموعد وتراجعه، و«اطلب تعديلاً» من الرابط. أسماء مخترعة وحدها.
   والمرآة المحلية تُقارن بالقاعدة في card-contract.mjs. UNIFY_BREAK=<اسم> يفسد سطراً ولا بد أن يفشل الفحص */
import { no, U } from './fixtures/card-db.mjs';
import { assert, broken120, build, fresh, ME, ok } from './fixtures/unify-db.mjs';

const SQL = broken120({
  twice: ['IF here = cardinality(ids) AND mine = here AND NOT EXISTS (', 'IF false AND NOT EXISTS ('],
  swallowed: ["WHERE r.deleted_at IS NOT NULL OR (r.kind, r.title,", "WHERE false AND (r.kind, r.title,"], swallowed_n: ["          OR r.needed::int IS DISTINCT FROM", "          OR NULL::int IS DISTINCT FROM NULL AND r.needed::int IS DISTINCT FROM"],
  memo: ["IF jsonb_typeof(p -> 'memo') = 'object' THEN", 'IF false THEN'], memo_moved: ["AND (x.start_date, x.end_date) IS NOT DISTINCT FROM ((p -> 'memo'", "AND (x.start_date, x.end_date) IS DISTINCT FROM ((p -> 'memo'"],
  hidden: ['IF NOT coalesce(wb_can_see_council(c.id), false) THEN', 'IF false THEN'],
  foreign_gate: ['IF g IS NOT NULL AND NOT EXISTS (SELECT 1 FROM wb_project_phases WHERE id = g AND item_id = p_item) THEN', 'IF false THEN'],
  chosen: ["IF q.kind = 'dates' AND EXISTS (SELECT 1 FROM wb_card_entries e WHERE e.req_id = q.id AND e.state = 'confirmed') THEN", 'IF false THEN'],
  seen: ["nullif(p_seen ->> 'phase_id', ''), was) THEN", "nullif(p_seen ->> 'phase_id', ''), ids) THEN"],
  ours: ["OR (g.start_date, g.end_date) IS DISTINCT FROM (m.set_start, m.set_end) THEN RETURN false;", 'THEN RETURN false;'],
  closed: ["IF m.phase_id IS NULL OR g.status = 'completed' OR", 'IF m.phase_id IS NULL OR'],
  written: ["IF EXISTS (SELECT 1 FROM wb_card_entries x WHERE x.req_id = ANY (ids)) THEN", 'IF false THEN'],
  later: ["OR EXISTS (SELECT 1 FROM wb_card_entries x WHERE x.req_id = q.id AND x.id <> e.id AND (x.state IN ('proposed', 'confirmed') OR x.created_at > e.decided_at)) THEN", 'THEN'],
  office_ask: ["CASE WHEN p_channel = 'link' THEN wb_card_text(p_card ->> 'ask', 300, 'الطلب') END", "wb_card_text(p_card ->> 'ask', 300, 'الطلب')"],
  alone: ["IF v_ask IS NULL OR p_card - 'ask' - 'id' <> '{}' THEN r :=", 'IF true THEN r :='], repeat: ["AND NOT EXISTS (SELECT 1 FROM wb_asks q WHERE q.item_id = p_item AND q.person_id = p_person AND q.text = v_ask AND q.reply IS NULL) THEN", 'THEN'], once: [" ON CONFLICT (send_key, item_id) DO NOTHING;\n  END IF;\n  RETURN r;", ';\n  END IF;\n  RETURN r;'],
  reply_gate: ["  PERFORM wb_card_gate(k.item_id);\n  IF said IS NULL", '  IF said IS NULL'], colleague: ['IF k.reply IS NOT NULL AND k.reply_by IS DISTINCT FROM auth.uid() THEN', 'IF false THEN'], changed_reply: [" AND reply_by = auth.uid() AND reply = p ->> 'said';", ';'],
  ask_read: ['FOR SELECT TO authenticated USING (public.wb_card_can(item_id, true));      -- لمن يرد عليه', 'FOR SELECT TO authenticated USING (public.wb_card_can(item_id, false));'],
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
  await T.undo(undo); assert.equal(await T.count(), n + 2); await no(T.undo(undo), /لا شيء للتراجع عنه/); await no(T.add(two), /stale تغيّر المطلوب/);      // أُزيل بعد إضافته: لا يُقال «أُضيف»
});
await part('S20 تعديل بعد رد ضائع', async (T) => { await T.add(two); const n = await T.count(), same = { kind: 'req_add', item: 'k1', ids: ['new-req-1', 'new-req-2'] };
  for (const over of [[{ title: 'عنوان جديد' }, {}], [{ needed: 1 }, {}], [{ needed: '' }, {}], [{ gate: '' }, {}], [{ council: '' }, {}], [{}, { offer: '2030-05-21' }], [{}, { kind: 'docs', offer: '' }]]) await no(T.add(two.map((r, i) => ({ ...r, ...over[i] }))), /stale تغيّر المطلوب/);
  assert.deepEqual(await T.add([{ ...two[0], title: '  أعضاء   الثلاثة ' }, { ...two[1], needed: '' }]), same); assert.equal(await T.count(), n); const six = { id: 'new-req-6', kind: 'members', title: 'ستة', needed: 6 }; await T.add(six); await T.add(six); await no(T.add({ ...six, needed: 5 }), /stale/); });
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
/* تراجعان معاً على الشاشة، والأقدم أولاً: تراجع اختيار اليوم يمحو ذاكرة البوابة قبل تراجع «غيّر الموعد» */
await part('S21 الأقدم أولاً', async (T) => {
  for (const [first, e1, later, e2, back, on] of [['d1', U(1), 'd2', U(2), '2030-02-15', 'moved'], ['d2', U(2), 'd1', U(1), '2030-02-10', 'kept']]) {
    await days(T); const r = await reopen(T, later, e2); assert.equal(r.gate, on); await T.undo({ kind: 'dates', req: first, entry: e1, gate: 'g1', start: '2030-02-01', end: '2030-02-28' }); assert.equal((await T.gate('g1')).e, '2030-02-28');
    await T.undo(r.undo); assert.deepEqual([(await T.gate('g1')).e, (await T.entry(e2)).state], [back, 'confirmed']); await T.undo({ kind: 'dates', req: later, entry: e2, gate: 'g1' }); assert.equal((await T.gate('g1')).e, '2030-02-28', 'الأصل باقٍ'); await T.db.exec('delete from wb_card_entries; delete from wb_card_updates'); }
  await days(T); const r = await reopen(T, 'd2', U(2)); await T.undo({ kind: 'dates', req: 'd1', entry: U(1), gate: 'g1' }); await T.db.exec(`update wb_project_phases set end_date='2030-07-02' where id='g1'`); await T.undo(r.undo); assert.equal((await T.gate('g1')).e, '2030-07-02', 'موعد غيّره أحد يبقى');
});
await part('S21 بوابة مغلقة', async (T) => { const set = await days(T); await T.db.exec(`update wb_project_phases set status='completed',progress=100 where id='g1'`); const r = await reopen(T, 'd2', U(2)); assert.deepEqual([r.gate, (await T.gate('g1')).e], ['kept', set.e]); await T.undo(r.undo); assert.deepEqual([(await T.gate('g1')).e, (await T.entry(U(2))).state], [set.e, 'confirmed']); });
await part('S21 موعد غيّره أحد قبلُ', async (T) => { await days(T); await T.db.exec(`update wb_project_phases set end_date='2030-07-01' where id='g1'`); const r = await reopen(T, 'd2', U(2)); assert.equal(r.gate, 'kept'); await T.undo(r.undo); assert.equal((await T.gate('g1')).e, '2030-07-01'); });
await part('S21 موعد غيّره أحد بعدُ', async (T) => { await days(T); const r = await reopen(T, 'd2', U(2)); await T.db.exec(`update wb_project_phases set end_date='2030-07-02' where id='g1'`); await T.undo(r.undo); assert.deepEqual([(await T.gate('g1')).e, (await T.entry(U(2))).state], ['2030-07-02', 'confirmed']); });
await part('S21 يوم مؤكد مضى', async (T) => { const set = await days(T); await T.db.exec(`update wb_card_entries set value_on='${T.day(-3)}' where id='${U(2)}'`); const r = await reopen(T, 'd2', U(2)); await T.undo(r.undo); assert.equal((await T.entry(U(2))).state, 'confirmed'); assert.ok(set); });

await part('S22 اطلب تعديلاً', async (T) => {
  const t = await T.link('mgr'), h = await T.link('help'), mine = async (tok = t) => (await T.open(tok)).cards.find(c => c.id === 'k1'), ups = () => T.val('select count(*)::int from wb_card_updates'), asks = () => T.val('select count(*)::int from wb_asks'), send = (card, k, tok = t) => T.send(tok, { id: 'k1', ...card }, k);
  assert.deepEqual((await mine()).asks, []); await send({ ask: '  غيّروا   اسم المجلس ' }, U(801)); let c = await mine(); assert.deepEqual(c.asks.map(a => [a.text, a.key, 'reply' in a]), [['غيّروا اسم المجلس', U(801), false]]); assert.deepEqual([c.mine_at, await ups()], [null, 0], 'الطلب ليس تحديث الأسبوع');
  await send({ ask: 'غيّروا اسم المجلس' }, U(801)); assert.equal(await asks(), 1, 'المفتاح المكرر'); await send({ done: 'عمل', ask: 'غيّروا اسم المجلس' }, U(802)); assert.deepEqual([await asks(), await ups()], [1, 1], 'ضاع الرد وأُرسل بمفتاح جديد: الطلب واحد'); await send({ done: 'عمل', ask: 'طلب ثان' }, U(804)); assert.deepEqual([await asks(), await ups()], [2, 2]); c = await mine(); assert.ok(c.mine_at); assert.equal(c.asks[0].text, 'طلب ثان');
  const bad = await send({ ask: 'اتصلوا على 0501234567' }).catch(x => ({ error: x.message })); assert.ok(bad.error, 'بيانات التواصل'); const long = await send({ ask: 'ا'.repeat(301) }).catch(x => ({ error: x.message })); assert.ok(long.error); assert.equal(await asks(), 2);
  await T.db.exec(`update wb_asks set reply='تم' where send_key='${U(801)}'`); assert.equal((await send({ ask: 'غيّروا اسم المجلس' }, U(801))).ok, true); assert.equal(await asks(), 2, 'المفتاح نفسه بعد الرد');
  await send({ ask: 'طلب الشريك' }, U(803), h); assert.deepEqual([(await mine()).asks.length, (await mine(h)).asks.map(a => a.text)], [2, ['طلب الشريك']]); await T.office('k1', 'mgr', { id: 'k1', done: 'من المكتب', ask: 'طلب من المكتب' }); assert.equal(await asks(), 3);
  for (let i = 0; i < 6; i++) await send({ ask: 'طلب رقم ' + i }, U(810 + i)); assert.equal((await mine()).asks.length, 5);
  await no(T.q(`insert into wb_asks(item_id,send_key,text) values('k1','${U(899)}','${'ا'.repeat(301)}')`), /violates check/);
});
await part('S22 الرد على الطلب', async (T) => {
  const t = await T.link('mgr'), h = await T.link('help'), mine = async (tok = t) => (await T.open(tok)).cards.find(c => c.id === 'k1'), reply = (id, text, n = 2) => T.call('wb_card_ask_reply', n, id, text), key = U(801);
  await T.send(t, { id: 'k1', blocker: { text: 'ننتظر موافقة', with: 'office' }, ask: 'غيّروا اسم المجلس' }, key); const [up, id] = [await T.val('select id from wb_card_updates'), await T.val('select id from wb_asks')];
  await T.call('wb_card_review', 2, up, 'reply', 'وصلت الموافقة'); assert.ok(!('reply' in (await mine()).asks[0]), 'الرد على العائق لا يغلق الطلب');
  const u = await reply(id, ' غيّرناه '); assert.deepEqual(u, { kind: 'ask_reply', ask: id, said: 'غيّرناه', reply: null, reply_at: null }); assert.equal((await mine()).asks[0].reply, 'غيّرناه');
  assert.deepEqual([(await mine()).updates[0].reply, (await mine(h)).updates[0].reply], ['وصلت الموافقة', 'وصلت الموافقة'], 'رد العائق كما هو'); assert.ok(!JSON.stringify(await T.open(h)).includes('غيّرناه'), 'رد الطلب لصاحبه وحده'); assert.ok(!JSON.stringify(await T.open(h)).includes('غيّروا اسم المجلس'));
  const two = await reply(id, 'ثم عدّلناه'); await no(T.undo(u), /تغيّر الرد بعدك/); await no(reply(id, 'رد المالك', 1), /stale رد زميلك/); await no(T.undo(two, 1), /تغيّر الرد بعدك/); await no(reply(id, '  '), /اكتب الرد/); await no(reply('zz', 'رد'), /الطلب غير موجود/); await no(reply(id, 'رد', 4), /42501|صلاحية/); await no(T.undo(two, 4), /42501|صلاحية/); await no(reply(id, 'اتصل 0501234567'), /.+/);
  await T.undo(two); assert.equal((await mine()).asks[0].reply, 'غيّرناه'); await T.undo(u); assert.ok(!('reply' in (await mine()).asks[0])); await reply(id, 'رد المالك', 1);
  const sees = async (n) => (await T.as(n, 'select count(*)::int from wb_asks')); assert.deepEqual([await sees(1), await sees(2), await sees(4)], [1, 1, 0], 'يقرؤه من يرد عليه'); assert.equal(await T.as(4, 'select count(*)::int from wb_card_updates'), 1, 'ضابط: هو يقرأ التحديثات');
  for (const q of [`update wb_asks set reply='x'`, `delete from wb_asks`]) await no(T.as(1, q), /42501|permission denied/); await no(T.as(2, `insert into wb_asks(item_id,send_key,text) values('k1','${U(900)}','نص')`), /42501|row-level/); await T.as(1, `insert into wb_asks(id,item_id,send_key,text) values('back','k1','${U(901)}','من نسخة')`);
  assert.equal(await T.val(`select wb_card_person_used('mgr','oa')`), true); await T.db.exec(`delete from wb_individuals where id='mgr'`); assert.equal((await T.row('wb_asks', id)).person_id, null, 'الطلب يبقى بعد حذف صاحبه'); await T.db.exec(`delete from wb_items where id='k1'`); assert.equal(await T.val('select count(*)::int from wb_asks'), 0);
});
console.log(bad ? `card-head: فشل ${bad}` : 'card-head: تم'); process.exit(bad ? 1 : 0);
