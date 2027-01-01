/* v6_119 «مواعيد البوابات»: تأكيد الأيام وتراجعها بأي ترتيب، بين مطلوبات تشترك في بوابة، مقابل نموذج مستقل؛ وذاكرة ما أُكّد بـv6_118 من السجل.
   CARD_SEEDS=عدد البذور (8) وCARD_STEPS=خطواتها (130). وCARD_BREAK=اسم كسر يفسد القاعدة قصداً ليثبت أن الفحص يكشفه (القائمة أدناه). أسماء مخترعة وحدها. */
import assert from 'node:assert/strict';
import { cardDb, ok, no, broken, ROLLBACK } from './fixtures/card-db.mjs';
const T = await cardDb();
const { db, q, val, day, dates, undo, gate, verify } = T;
const SEEDS = +process.env.CARD_SEEDS || 8, STEPS = +process.env.CARD_STEPS || 130;

/* كسور القاعدة: كل واحد يبدّل سطراً في الترحيل، ولا بد أن يفشل به هذا الفحص */
const BREAKS = {
  'foreign': ['r.phase_id = g.id AND r.item_id = g.item_id AND r.kind = \'dates\' AND r.deleted_at IS NULL AND x.decided_at', 'r.phase_id = g.id AND r.kind = \'dates\' AND r.deleted_at IS NULL AND x.decided_at'],
  'offer-now': ['coalesce(m.orig_end, g.end_date) AS e', 'g.end_date AS e'],
  'offer-deleted': ['(m.phase_id IS NOT NULL OR NOT EXISTS', '(true OR NOT EXISTS'],
  'race': ['m.since := least(m.since, now());', ''],
  'undo-p': ['SET start_date = b.s, end_date = b.e, updated_at = now() WHERE id = g.id;', "SET start_date = (p ->> 'start')::date, end_date = (p ->> 'end')::date, updated_at = now() WHERE id = g.id;"],
  'latest': ['SELECT max(x.value_on) FILTER (WHERE x.id IS DISTINCT FROM p_but) AS d', 'SELECT min(x.value_on) FILTER (WHERE x.id IS DISTINCT FROM p_but) AS d'],
  'start': ['ELSE least(m.orig_start, c.d) END, coalesce(c.d, m.orig_end)', 'ELSE m.orig_start END, coalesce(c.d, m.orig_end)'],
  'since': ['AND x.decided_at >= m.since', ''],
  'months': ["AND x.value_on >= date_trunc('month', coalesce(m.orig_start, m.orig_end))::date AND x.value_on < (date_trunc('month', m.orig_end) + interval '1 month')::date) c", ') c'],
  'edited': ['IF m.phase_id IS NULL OR (m.set_start, m.set_end) IS DISTINCT FROM (g.start_date, g.end_date) THEN', 'IF m.phase_id IS NULL THEN'],
  'forget': ['IF b.n = 0 THEN DELETE FROM wb_card_gate_memo WHERE phase_id = g.id; END IF;', ''],
  'done': ["WHEN g.status = 'completed' THEN 'done' ", ''],
  'undo-done': ["IF g.status = 'completed' OR (g.start_date, g.end_date) IS DISTINCT FROM (m.set_start, m.set_end) THEN RAISE", 'IF (g.start_date, g.end_date) IS DISTINCT FROM (m.set_start, m.set_end) THEN RAISE'],
  'undo-edited': ["IF g.status = 'completed' OR (g.start_date, g.end_date) IS DISTINCT FROM (m.set_start, m.set_end) THEN RAISE", "IF g.status = 'completed' THEN RAISE"],
  'siblings-state': ["OR (state = 'unchosen' AND decided_at = e.decided_at)", ''],
  'reread': ["IF q2.id IS NULL OR q2.deleted_at IS NOT NULL OR (q2.item_id, q2.kind) IS DISTINCT FROM (q.item_id, q.kind) OR q2.phase_id IS DISTINCT FROM q.phase_id THEN", 'IF false THEN'],
  'reread-undo': ["IF q2.id IS NULL OR q2.deleted_at IS NOT NULL OR (q2.item_id, q2.kind) IS DISTINCT FROM (q.item_id, q.kind) OR q2.phase_id IS DISTINCT FROM q.phase_id\n     OR (p ->> 'gate' IS NOT NULL AND p ->> 'gate' IS DISTINCT FROM q2.phase_id) THEN", 'IF false THEN'],
  'fill-pair': ['IF NOT FOUND THEN t := a.at; EXIT; END IF;\n      lim := z.id;', 't := a.at; EXIT;'],
  'fill-ours': ['AND x.decided_at = a.at AND x.value_on = v_e) THEN', 'AND x.decided_at = a.at AND false) THEN'],
  'fill-any': ['IF NOT FOUND THEN t := a.at; EXIT; END IF;', "IF NOT FOUND THEN IF a.o ? 'start_date' THEN v_s := (a.o ->> 'start_date')::date; END IF; IF a.o ? 'end_date' THEN v_e := (a.o ->> 'end_date')::date; END IF; lim := a.id; CONTINUE; END IF;"],
  'fill-kept': ['THEN v_s := m.orig_start; v_e := m.orig_end; t := m.since; EXIT; END IF;', 'THEN EXIT; END IF;'],
};
const SQL = broken(BREAKS);

await db.exec(`insert into wb_items(id,name,entity_type,parent_id,card_type) values('gk','بطاقة البوابات','مشروع','ca','project')`);
let n = 0;
/* بوابة ومطلوباتها: [بداية، نهاية] */
const make = async (id, s, e, reqs, milestone = false) => {
  await db.query(`insert into wb_project_phases(id,item_id,name_ar,start_date,end_date,is_milestone) values($1,'gk','بوابة',$2,$3,$4)`, [id, s, e, milestone]);
  for (const r of reqs) await db.query(`insert into wb_card_reqs(id,item_id,kind,title,phase_id) values($1,'gk','dates',$1,$2)`, [r, id]);
};
const offer = async (r, ...on) => { const ids = []; for (const d of on) { const id = 'e' + ++n; ids.push(id); await db.query(`insert into wb_card_entries(id,req_id,item_id,channel,state,value_on) values($1,$2,'gk','office','proposed',$3)`, [id, r, d]); } return ids; };
/* يقترح يوماً ويؤكده */
const pick = async (r, on) => { const [id] = await offer(r, on); const x = await dates(r, await T.days(r), id); assert.equal(x.ok, true, x.error); return { ...x, entry: id }; };
const at = async (id) => { const g = await gate(id); return [g.s, g.e]; };
const plan = (id, s, e) => db.query('update wb_project_phases set start_date=$2, end_date=$3, updated_at=now() where id=$1', [id, s, e]);
const memo = async (id) => (await q(`select orig_start::text os, orig_end::text oe, set_start::text ss, set_end::text se, since::text from wb_card_gate_memo where phase_id=$1`, [id]))[0];
const REFUSE = /تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا$/;

/* ═══ 1) ما أُكّد بـv6_118 قبل الترحيل: أصله من السجل ═══ */
await make('h1', '2030-03-01', '2030-03-31', ['h1a', 'h1b']);            /* يومان، الأبعد أولاً: خطأ v6_118 نفسه */
const h1a = await pick('h1a', '2030-03-20'), h1b = await pick('h1b', '2030-03-10');
await make('h2', '2030-03-01', '2030-03-15', ['h2a', 'h2b']); const h2a = await pick('h2a', '2030-03-15');   /* يوم هو نهاية البوابة: لا سطر في السجل */
await make('h3', '2030-03-01', '2030-03-31', ['h3a', 'h3b']); await plan('h3', '2030-03-01', '2030-03-12'); const h3a = await pick('h3a', '2030-03-12');  /* نُقلت باليد ثم أُكّد */
await make('h4', '2030-03-01', '2030-03-31', ['h4a', 'h4b', 'h4c']);      /* تأكيد وتراجعه متداخلان، ثم تأكيد قائم */
const h4a = await pick('h4a', '2030-03-18'), h4b = await pick('h4b', '2030-03-25'); await undo(h4b.undo); const h4c = await pick('h4c', '2030-03-22'); const h4d = await pick('h4b', '2030-03-05'); await undo(h4d.undo);
await make('h5', '2030-03-01', '2030-03-31', ['h5a']); await pick('h5a', '2030-03-18'); await plan('h5', '2030-04-01', '2030-04-30');   /* ثم عُدّلت الخطة */
await make('h6', '2030-03-31', '2030-03-31', ['h6a'], true); const h6a = await pick('h6a', '2030-03-09');  /* معلم: يومه واحد */
await make('h7', '2030-03-01', '2030-03-31', ['h7a', 'h7b']); const h7a = await pick('h7a', '2030-03-18'); await plan('h7', '2030-03-02', '2030-03-29'); const h7b = await pick('h7b', '2030-03-21');
/* اليوم المقترح من موعد الخطة لا من يوم مجلس آخر (A2)، ومطلوب من بطاقة أخرى يشير إلى بوابتها (A1) */
await make('o1', '2030-01-01', '2030-01-31', ['o1a', 'o1b']); await pick('o1a', '2030-01-14');
await make('o2', '2030-01-05', '2030-01-25', ['o2a', 'o2b']); await pick('o2a', '2030-01-14');
await make('o3', '2030-01-01', '2030-01-31', ['o3a', 'o3b']); await pick('o3a', '2030-01-14'); await db.exec(`update wb_card_reqs set deleted_at=now() where id='o3a'`);
await make('o4', '2030-01-05', '2030-01-25', ['o4a']);
await db.exec(`insert into wb_items(id,name,entity_type,parent_id,card_type) values('gx','بطاقة أخرى','مشروع','ca','project')`);
/* مطلوب في البطاقة الأخرى معلّق على بوابة ليست بوابتها، ويومه مؤكد بلا بوابة */
const foreign = async (r, g, on) => { await db.query(`insert into wb_card_reqs(id,item_id,kind,title,phase_id) values($1,'gx','dates',$1,$2)`, [r, g]); const id = 'e' + ++n; await db.query(`insert into wb_card_entries(id,req_id,item_id,channel,state,value_on) values($1,$2,'gx','office','proposed',$3)`, [id, r, on]); const x = await dates(r, await T.days(r), id); assert.equal(x.why, 'no_gate'); return x; };
await make('x1', '2030-03-01', '2030-03-31', ['x1a']); await plan('x1', '2030-03-01', '2030-03-27'); await foreign('fx1', 'x1', '2030-03-27');
await db.exec(`insert into wb_card_reqs(id,item_id,kind,title,phase_id) values('fxm','gx','members','أعضاء','x1')`);
const H = ['o1', 'o2', 'o3', 'o4', 'x1', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7'], before = JSON.stringify(await Promise.all(H.map(at)));
await db.exec(SQL); await verify(); assert.equal(JSON.stringify(await Promise.all(H.map(at))), before, 'الترحيل لا ينقل بوابة');
{
  const off = Object.fromEntries((await q(`select id, offer_on::text o from wb_card_reqs where id like 'o%' or id in ('x1a','fx1')`)).map(x => [x.id, x.o]));
  assert.deepEqual(off, { o1a: null, o1b: null, o2a: null, o2b: '2030-01-25', o3a: null, o3b: null, o4a: '2030-01-25', x1a: '2030-03-27', fx1: null });
  assert.equal(await memo('x1'), undefined, 'يوم بطاقة أخرى لا يصنع ذاكرة'); assert.deepEqual(await q(`select distinct phase_id from wb_card_reqs where item_id='gx' and import_batch='v6_119'`), [{ phase_id: null }]);
  ok('اليوم المقترح من الخطة لا من يوم أكّده مجلس آخر، ومطلوب من بطاقة أخرى لا يدخل في الملء');
}
const orig = async (id) => { const m = await memo(id); return m && [m.os, m.oe, m.since === '-infinity']; };
assert.deepEqual(await orig('h1'), ['2030-03-01', '2030-03-31', true]); assert.deepEqual(await orig('h2'), ['2030-03-01', '2030-03-15', true]); assert.deepEqual(await orig('h3'), ['2030-03-01', '2030-03-12', false]);
assert.deepEqual(await orig('h4'), ['2030-03-01', '2030-03-31', true]); assert.equal(await orig('h5'), undefined); assert.deepEqual(await orig('h6'), ['2030-03-31', '2030-03-31', true]); assert.deepEqual(await orig('h7'), ['2030-03-02', '2030-03-29', false]);
ok('ذاكرة ما أُكّد بـv6_118: الأصل من السجل، وتعديل الخطة باليد حدّ لا يُتجاوز، ولا تتحرك بوابة');
{
  await undo(h1b.undo); assert.deepEqual(await at('h1'), ['2030-03-01', '2030-03-20']); await undo(h1a.undo); assert.deepEqual(await at('h1'), ['2030-03-01', '2030-03-31']); assert.equal(await memo('h1'), undefined);
  const x = await pick('h2b', '2030-03-08'); assert.equal(x.gate_on, '2030-03-15'); assert.deepEqual(await at('h2'), ['2030-03-01', '2030-03-15'], 'يوم أبكر لا يقصّر البوابة عن يوم مؤكد'); await undo(h2a.undo); assert.deepEqual(await at('h2'), ['2030-03-01', '2030-03-08']); await undo(x.undo); assert.deepEqual(await at('h2'), ['2030-03-01', '2030-03-15']);
  const y = await pick('h3b', '2030-03-05'); assert.equal(y.gate_on, '2030-03-12'); await undo(h3a.undo); await undo(y.undo); assert.deepEqual(await at('h3'), ['2030-03-01', '2030-03-12'], 'ما نُقل باليد قبل التأكيد يبقى');
  await undo(h4a.undo); assert.deepEqual(await at('h4'), ['2030-03-01', '2030-03-22']); await undo(h4c.undo); assert.deepEqual(await at('h4'), ['2030-03-01', '2030-03-31']);
  await undo(h6a.undo); assert.deepEqual(await at('h6'), ['2030-03-31', '2030-03-31']); await undo(h7a.undo); assert.deepEqual(await at('h7'), ['2030-03-02', '2030-03-21']); await undo(h7b.undo); assert.deepEqual(await at('h7'), ['2030-03-02', '2030-03-29']);
  ok('والتراجع بعد الترحيل يعيد المواعيد الأصلية بأي ترتيب');
}

/* ═══ 1ب) بطاقة لا تحرّك بوابة بطاقة أخرى (A1)، ومطلوب حُذف بعد تأكيده ═══ */
{
  await make('x2', '2030-05-01', '2030-05-31', ['x2a']); const a = await pick('x2a', '2030-05-10'); await foreign('fx2', 'x2', '2030-05-27'); await undo(a.undo); assert.deepEqual(await at('x2'), ['2030-05-01', '2030-05-31']);
  const b = await pick('x2a', '2030-05-11'); assert.equal(b.gate_on, '2030-05-11'); assert.deepEqual(await at('x2'), ['2030-05-01', '2030-05-11']); await undo(b.undo); assert.deepEqual(await at('x2'), ['2030-05-01', '2030-05-31']);
  await make('x3', '2030-05-01', '2030-05-31', ['x3a', 'x3b']); await pick('x3a', '2030-05-25'); await db.exec(`update wb_card_reqs set deleted_at=now() where id='x3a'`); const c = await pick('x3b', '2030-05-10'); assert.equal(c.gate_on, '2030-05-10');
  await undo(c.undo); assert.deepEqual(await at('x3'), ['2030-05-01', '2030-05-31'], 'اليوم الذي حُذف مطلوبه لا يُحسب، فالموعد الأصلي يعود'); assert.equal(await memo('x3'), undefined); ok('يوم بطاقة أخرى لا يحرّك البوابة، ومطلوب محذوف لا يُحسب');
}

/* ═══ 2) يوم أبكر بعد يوم هو نهاية البوابة، على v6_119 نفسه ═══ */
{
  await make('s1', '2030-05-01', '2030-05-15', ['s1a', 's1b']); const a = await pick('s1a', '2030-05-15'), b = await pick('s1b', '2030-05-06'); assert.equal(b.gate_on, '2030-05-15'); assert.deepEqual(await at('s1'), ['2030-05-01', '2030-05-15']); await undo(a.undo); assert.deepEqual(await at('s1'), ['2030-05-01', '2030-05-06']); await undo(b.undo); assert.deepEqual(await at('s1'), ['2030-05-01', '2030-05-15']); ok('يوم أبكر بعد يوم هو نهاية البوابة لا يقصّرها');
}

/* مكتبان معاً: من بدأت معاملته قبل الآخر ووصل إلى القفل بعده. ذاكرة بدأت «بعد» وقته تمثّلها هنا ساعة إلى الأمام */
{
  await make('w1', '2030-05-01', '2030-05-31', ['w1a', 'w1b']); await pick('w1a', '2030-05-10'); await db.exec(`update wb_card_gate_memo set since=now()+interval '1 minute' where phase_id='w1'; update wb_card_entries set decided_at=now()+interval '1 minute' where req_id='w1a'`);
  const x = await pick('w1b', '2030-05-20'); assert.equal(x.gate_on, '2030-05-20'); await undo(x.undo); assert.deepEqual(await at('w1'), ['2030-05-01', '2030-05-10']); ok('مكتبان معاً: يوم من بدأ أولاً ووصل أخيراً يُحسب');
}

/* كل سبب أولَ نداء في جلسته: إعادة تعريف الدالة تمحو ما حفظته الجلسة، وبدونها يُخفي تأكيد «fixed» سابق خطأً في قراءة متغير لم يُملأ */
{
  const fresh = async () => { for (const f of ['wb_card_dates(text,jsonb,text,text)', 'wb_card_undo(jsonb)', 'wb_card_gate_calc(text,text)']) await db.exec(await val(`select pg_get_functiondef('public.${f}'::regprocedure)`)); };
  await make('y1', '2030-05-01', '2030-05-31', ['y1a']); await make('y3', null, null, ['y3a']); await make('y4', '2030-05-01', '2030-05-31', ['y4a']);
  await db.exec(`insert into wb_card_reqs(id,item_id,kind,title) values('y2a','gk','dates','بلا بوابة'); update wb_project_phases set status='completed' where id='y4'`);
  for (const [r, g, on, why] of [['y1a', 'y1', '2030-07-09', 'outside'], ['y2a', null, '2030-05-09', 'no_gate'], ['y3a', 'y3', '2030-05-09', 'no_dates'], ['y4a', 'y4', '2030-05-09', 'done'], ['y1a', 'y1', '2030-05-09', 'fixed']]) {
    await db.query('delete from wb_card_entries where req_id=$1', [r]); const [id, other] = await offer(r, on, '2030-05-20'), was = g && await at(g), fixed = why === 'fixed';
    await fresh(); const x = await dates(r, await T.days(r), id);
    assert.deepEqual(x, { ok: true, on, why, gate: g, undo: { kind: 'dates', req: r, entry: id, ...(fixed ? { gate: g, start: was[0], end: was[1] } : {}) }, ...(fixed ? { gate_on: on } : {}) }, why);
    assert.deepEqual([(await T.entry(id)).state, (await T.entry(other)).state], ['confirmed', 'unchosen']); if (g) { assert.deepEqual(await at(g), fixed ? [was[0], on] : was, why); assert.equal(!!(await memo(g)), fixed); }
    await fresh(); await undo(x.undo); assert.deepEqual([(await T.entry(id)).state, (await T.entry(other)).state], ['proposed', 'proposed']); if (g) { assert.deepEqual(await at(g), was, why); assert.equal(await memo(g), undefined); }
  }
  ok('outside وno_gate وno_dates وdone وfixed: الرد والتراجع، وكلٌّ أولَ نداء في جلسته');
}

/* ═══ 3) المطلوب يتحرك ونحن ننتظر القفل: wb_card_gate بين القراءتين ═══ */
{
  const real = await val(`select pg_get_functiondef('public.wb_card_gate(text)'::regprocedure)`);
  const between = (sql) => db.exec(real.replace(/\bSTABLE\b/, '').replace(/\bBEGIN\b/, () => `BEGIN\n  ${sql};`));
  await make('m1', '2030-06-01', '2030-06-30', ['m1a']); await make('m2', '2030-06-01', '2030-06-30', []);
  const [e] = await offer('m1a', '2030-06-10'), seen = await T.days('m1a');
  for (const move of [`UPDATE wb_card_reqs SET phase_id = 'm2' WHERE id = 'm1a'`, `UPDATE wb_card_reqs SET phase_id = NULL WHERE id = 'm1a'`, `UPDATE wb_card_reqs SET deleted_at = now() WHERE id = 'm1a'`]) {
    await between(move); await no(dates('m1a', seen, e), /stale تغيّر المطلوب\. حدّث الصفحة$/); await db.exec(real); assert.equal(await val(`select phase_id from wb_card_reqs where id='m1a' and deleted_at is null`), 'm1');
  }
  const x = await dates('m1a', seen, e); assert.deepEqual(await at('m1'), ['2030-06-01', '2030-06-10']);
  for (const move of [`UPDATE wb_card_reqs SET phase_id = 'm2' WHERE id = 'm1a'`, `UPDATE wb_card_reqs SET deleted_at = now() WHERE id = 'm1a'`]) { await between(move); await no(undo(x.undo), /stale تغيّر المطلوب\. حدّث الصفحة$/); await db.exec(real); assert.deepEqual(await at('m1'), ['2030-06-01', '2030-06-10']); }
  await db.exec(`update wb_card_reqs set phase_id='m2' where id='m1a'`); await no(undo(x.undo), /stale /); await db.exec(`update wb_card_reqs set phase_id='m1' where id='m1a'`); await undo(x.undo); assert.deepEqual(await at('m1'), ['2030-06-01', '2030-06-30']); ok('مطلوب نُقل أو حُذف ونحن ننتظر القفل: يُرفض التأكيد والتراجع ولا تتحرك أي بوابة');
}

/* ═══ 4) عشوائي: ثلاثة مطلوبات على بوابة واحدة، مقابل نموذج مكتوب من القاعدة لا من الكود ═══ */
const D = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10), mon = (d) => d.slice(0, 7);
const seen = { fixed: 0, outside: 0, done: 0, no_dates: 0, undone: 0, refused: 0 };
for (let seed = 1; seed <= SEEDS; seed++) {
  let z = seed * 7919; const rnd = (k) => { z = (z * 1103515245 + 12345) % 2147483648; return Math.floor(z / 65536) % k; };
  const G = 'r' + seed, R = [0, 1, 2].map(i => `${G}q${i}`), milestone = seed % 4 === 0;
  const g = { s: milestone ? '2031-06-30' : seed % 3 ? '2031-05-01' : null, e: '2031-06-30', done: false }; let m = null, t = 0;
  await make(G, g.s, g.e, R, milestone); const st = R.map(() => ({ rows: [], undo: null }));
  /* النموذج */
  const inside = (o, d) => mon(d) >= mon(o.s || o.e) && mon(d) <= mon(o.e);
  const calc = (but) => { const c = st.flatMap(r => r.rows).filter(x => x.state === 'confirmed' && x.id !== but && x.t >= m.since && inside(m.o, x.on)).map(x => x.on).sort(); const d = c.at(-1); return { k: c.length, s: !d ? m.o.s : milestone ? d : m.o.s && m.o.s < d ? m.o.s : d, e: d || m.o.e }; };
  const same = () => m.set.s === g.s && m.set.e === g.e, put = (c) => { g.s = c.s; g.e = c.e; m.set = { s: c.s, e: c.e }; };
  const confirm = (r, x) => { t++; const live = !g.e ? null : m && same() ? m : { o: { s: g.s, e: g.e }, set: { s: g.s, e: g.e }, since: t }; const why = g.done ? 'done' : !g.e ? 'no_dates' : inside(live.o, x.on) ? 'fixed' : 'outside';
    for (const y of r.rows) if (y.state === 'proposed') { y.state = y === x ? 'confirmed' : 'unchosen'; y.t = t; } if (why === 'fixed') { m = live; put(calc()); } return why; };
  const back = (r, x, gated) => { if (gated && !m) return false; if (m) { const was = x.t >= m.since && inside(m.o, x.on), b = calc(x.id); if (was && (b.s !== m.set.s || b.e !== m.set.e)) { if (g.done || !same()) return false; put(b); } if (!b.k) m = null; } for (const y of r.rows) if (y.t === x.t && y.state !== 'proposed') { y.state = 'proposed'; } return true; };
  for (let step = 0; step < STEPS; step++) {
    const i = rnd(3), r = st[i], what = rnd(20), tag = `بذرة ${seed} خطوة ${step}`;
    if (what < 9 && !r.rows.some(x => x.state === 'confirmed')) {
      if (!r.rows.length || rnd(2)) { await db.query('delete from wb_card_entries where req_id=$1', [R[i]]); const on = [...new Set(Array.from({ length: 1 + rnd(3) }, () => rnd(7) ? D('2031-05-01', rnd(61)) : D('2031-04-20', rnd(95))))], ids = await offer(R[i], ...on); r.rows = on.map((d, k) => ({ id: ids[k], on: d, state: 'proposed' })); }
      const x = r.rows[rnd(r.rows.length)], why = confirm(r, x), a = await dates(R[i], await T.days(R[i]), x.id); assert.deepEqual([a.ok, a.why, a.gate_on], [true, why, why === 'fixed' ? g.e : undefined], tag); r.undo = a.undo; seen[why]++;
    } else if (what < 16 && !(g.done && rnd(2))) { const k = st.findIndex((y, j) => (j >= i) && y.undo && y.rows.some(x => x.state === 'confirmed')); if (k < 0) continue; const y = st[k], x = y.rows.find(v => v.state === 'confirmed');
      if (back(y, x, !!y.undo.gate)) { await undo(y.undo); y.undo = null; seen.undone++; } else { await no(undo(y.undo), REFUSE); seen.refused++; }
    } else if (what < 18 && !g.done) { const k = rnd(6); if (k === 0 && m) { g.s = m.set.s; g.e = m.set.e; } else if (k === 1) { g.e = milestone || rnd(3) ? D('2031-05-02', rnd(70)) : null; g.s = g.e && rnd(2) ? D(g.e, -rnd(40)) : null; } else { g.s = '2031-05-01'; g.e = k !== 3 ? '2031-06-30' : D('2031-05-02', rnd(70)); } if (milestone) g.s = g.e; await plan(G, g.s, g.e); }
    else if (g.done || !rnd(3)) { g.done = !g.done; await db.query('update wb_project_phases set status=$2 where id=$1', [G, g.done ? 'completed' : 'not_started']); }
    const db1 = await gate(G), mm = await memo(G); assert.deepEqual([db1.s, db1.e, mm ? [mm.os, mm.oe, mm.ss, mm.se] : null], [g.s, g.e, m ? [m.o.s, m.o.e, m.set.s, m.set.e] : null], tag);
    assert.deepEqual((await q('select id, state from wb_card_entries where item_id=$1 and req_id like $2 order by id', ['gk', G + 'q%'])).map(x => x.id + x.state), st.flatMap(y => y.rows).map(x => x.id + x.state).sort((a, b) => a < b ? -1 : 1), tag);
  }
}
if (SEEDS * STEPS >= 1000) for (const [k, min] of Object.entries({ fixed: 80, undone: 80, outside: 10, done: 10, no_dates: 3, refused: 10 })) assert.ok(seen[k] >= min, 'البذور لم تمرّ على الحالات: ' + JSON.stringify(seen));
ok(`${SEEDS} بذور × ${STEPS} خطوة: البوابة والذاكرة وحالات الأيام كالنموذج في كل خطوة`);

/* ═══ 5) تراجع الترحيل ← تأكيد بـv6_118 ← إعادته ═══ */
{
  await make('b1', '2030-08-01', '2030-08-31', ['b1a', 'b1b', 'b1c']); const a = await pick('b1a', '2030-08-20'); await make('b2', '2030-08-01', '2030-08-31', ['b2a']); const c = await pick('b2a', '2030-08-09'); await make('b3', '2030-08-01', '2030-08-31', ['b3a']); await pick('b3a', '2030-08-09');
  await db.exec(ROLLBACK); assert.deepEqual(await at('b1'), ['2030-08-01', '2030-08-20']);
  const b = await pick('b1b', '2030-08-06'); assert.deepEqual(await at('b1'), ['2030-08-01', '2030-08-06'], 'v6_118 يأخذ آخر تأكيد'); await undo(c.undo); assert.deepEqual(await at('b2'), ['2030-08-01', '2030-08-31']); await plan('b3', '2030-09-01', '2030-09-30');
  await db.exec(SQL); await verify(); assert.deepEqual(await at('b1'), ['2030-08-01', '2030-08-06'], 'والإعادة لا تنقل بوابة'); assert.deepEqual(await orig('b1'), ['2030-08-01', '2030-08-31', false]); assert.deepEqual([await memo('b2'), await memo('b3')], [undefined, undefined]);
  await undo(b.undo); assert.deepEqual(await at('b1'), ['2030-08-01', '2030-08-20']); await undo(a.undo); assert.deepEqual(await at('b1'), ['2030-08-01', '2030-08-31']); ok('تراجع الترحيل ثم تأكيد بـv6_118 ثم إعادته: الموعد الأصلي يعود');
}
await db.close(); console.log('تم');
