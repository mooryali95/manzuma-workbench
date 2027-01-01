/* عقد البطاقات: المرآة المحلية (js/cards-local.js) تجيب كما تجيب دوال القاعدة نفسها (PGlite)، على v6_120 وعلى v6_119 وعلى v6_118 وحدها.
   كل خطوة تُنفَّذ هنا وهناك بالجسم نفسه الذي يبنيه المكتب (wireDraft وcardBody) أو مخزن صفحة الجوال (begin)، ثم يُقارن: الجواب أو نص الرفض، والجداول، والعرض (1.3 بلا mine وrole وkey).
   PGLITE_ROOT=… node tests/sql/card-contract.mjs . أسماء مخترعة وحدها. */
import assert from 'node:assert/strict';
import { cardDb, ok, U, SQL119, text as file } from './fixtures/card-db.mjs';
import { canOk, cardView, daysPanel, daysSeen, decideRows, memberSeen, membersPanel, wireDraft } from '../../js/cards-model.js';
import { phaseDoneOn, runCard } from '../../js/cards-local.js';
import { cardBody, newDraft, wireRow } from '../../js/card-rules.js';
import { createStore } from '../../js/card-store.js';

const S = (v) => (v == null ? '' : String(v)), ME = (n) => `00000000-0000-0000-0000-00000000000${n}`, strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '' && v !== false));
const ENTRY = ['id', 'req_id', 'item_id', 'person_id', 'channel', 'state', 'name', 'title', 'stage', 'value_text', 'reason', 'decided_by', 'individual_id', 'seat_id'], ENTRY119 = ['org', 'time_text', 'choice'];
const UPDATE = ['item_id', 'person_id', 'channel', 'nothing', 'done', 'next', 'no_blocker', 'blocker', 'blocker_with', 'gate_id', 'gate_name', 'evidence', 'gate_state', 'gate_reason', 'reply', 'send_key'];
const VIEW_ENTRY = ['id', 'state', 'name', 'title', 'stage', 'org', 'time', 'choice', 'offer', 'ok', 'seat', 'on', 'text', 'reason'];

const SQL120 = await file('supabase/migrations/v6_120_unify_head.sql');
async function twin(v119, v120 = false) {
  const T = await cardDb(), { db, q, as, day, today } = T, opts = { answers: v119, head: v120 }, ids = new Map();
  if (v119) await db.exec(SQL119); if (v120) await db.exec(SQL120);
  await db.exec(`insert into wb_individuals(id,name_ar) values('mgr','مسؤول أ'),('help','شريك أ'),('own','مالك البراند'),('sit','جالس أ'),('old0','اسم موجود');
    insert into wb_brands(id,name,org_id,owner_individual_id) values('b1','براند أ','oa','own');
    insert into wb_councils(id,name_ar,org_id,seat_count) values('c3','مجلس ثلاثة','oa',3),('c6','مجلس ستة','oa',6);
    insert into wb_council_access(user_id,council_id,role) values('${ME(2)}','a2',null),('${ME(2)}','c3',null),('${ME(2)}','c6',null);
    insert into wb_council_seats(id,council_id,seat_no,title,individual_id,status) values('55555555-0000-4000-8000-000000000001','c3',1,'أمين','sit','proposed'),('55555555-0000-4000-8000-000000000002','c3',2,'نائب',null,'vacant');
    insert into wb_items(id,name,entity_type,parent_id,card_type,brand_id,sort_order) values('k1','بطاقة أ','مشروع','ca','brand','b1',1),('k2','بطاقة ب','مشروع','ca','project',null,2);
    insert into wb_project_phases(id,item_id,name_ar,start_date,end_date,status,progress,sort_order,is_milestone) values
      ('gp','k1','التجهيز','${day(-40)}','${day(-3)}','not_started',0,1,false),('gm','k1','الانعقاد','2030-02-01','2030-02-28','not_started',0,2,false),('gs','k1','الإطلاق','2030-04-10','2030-04-10','not_started',0,3,true),
      ('gn','k1','بلا موعد',null,null,'not_started',0,4,false),('gz','k1','مغلقة','2030-06-01','2030-06-30','completed',100,5,false),('gw','k2','الأول',null,'2030-05-31','not_started',0,1,false);
    insert into wb_card_people(item_id,individual_id,role) values('k1','mgr','main'),('k1','help','contributor'),('k2','help','main');`);
  const kinds = [['mb', 'members', 'gp', 'c3'], ['dt', 'dates', 'gm'], ['dt2', 'dates', 'gm'], ['ds', 'dates', 'gs'], ['dn', 'dates', 'gn'], ['dz', 'dates', 'gz'], ['d0', 'dates', null], ['da', 'date', 'gp'], ['tx', 'text', null], ['dc', 'decision', null], ['tk', 'tick', null], ['ls', 'list', null], ...(v119 ? [['pl', 'place', 'gm'], ['do', 'docs', 'gm']] : [])];
  let n = 0; for (const [id, kind, g, c] of kinds) await db.query('insert into wb_card_reqs(id,item_id,kind,title,phase_id,council_id,sort_order) values($1,$2,$3,$4,$5,$6,$7)', [id, 'k1', kind, 'مطلوب ' + id, g, c || null, ++n]);
  await db.exec(`insert into wb_card_reqs(id,item_id,kind,title,phase_id,council_id,sort_order) values('m2','k2','members','أعضاء ب','gw','c6',1),('m0','k2','members','أعضاء بلا مجلس',null,null,2),('w2','k2','dates','موعد ب','gw',null,3)`);

  /* المرآة تبدأ من صفوف القاعدة نفسها: التواريخ نص YYYY-MM-DD كما يعيدها الخادم */
  const rows = async (t, more = '') => (await q(`select to_jsonb(x) j from ${t} x ${more}`)).map(r => r.j);
  let s; const load = async () => { const items = await rows('wb_items'); s = { features: { cards: true, cardAnswers: v119, unify: v120, councilSeats: true }, projects: items.filter(i => i.card_type), products: [], initiatives: [], concepts: await rows('wb_concepts'), orgs: await rows('wb_orgs'),
    brands: await rows('wb_brands'), councils: await rows('wb_councils'), portfolios: await rows('wb_portfolios'), individuals: await rows('wb_individuals'), council_seats: await rows('wb_council_seats'), project_phases: await rows('wb_project_phases'), resource_orgs: await rows('wb_resource_orgs'),
    card_people: await rows('wb_card_people'), card_reqs: await rows('wb_card_reqs'), card_entries: await rows('wb_card_entries'), card_updates: await rows('wb_card_updates'), card_asks: v120 ? await rows('wb_asks') : [], card_links: [] }; }; await load();

  const ctx = (u) => ({ me: ME(u), owner: u === 1, write: () => u <= 2, see: () => u <= 2 });
  const mapped = (x) => JSON.parse(JSON.stringify(x ?? null, (k, v) => (typeof v === 'string' && ids.has(v) ? ids.get(v) : v)));   /* معرّف أنشأته القاعدة ← الذي أنشأته المرآة */
  const ARGS = { office_send: ['p_item', 'p_person', 'p_key', 'p_card'], decide: ['p_rows', 'p_reason'], edit: ['p_item', 'p_patch', 'p_seen'], undo: ['p'], dates: ['p_req', 'p_seen', 'p_pick', 'p_reason'], members: ['p_req', 'p_rows'], return: ['p_entry', 'p_reason', 'p_seen', ...(v119 ? ['p_seen_more'] : [])], review: ['p_update', 'p_action', 'p_text'], req_add: ['p_item', 'p_rows'], req_remove: ['p_req', 'p_seen'], removed: ['p_item'], reopen: ['p_req', 'p_entry', 'p_offer'], ask_reply: ['p_ask', 'p_text'] };
  const local = (fn, a, u) => { const t = structuredClone(s), r = runCard(t, fn, a, ctx(u), opts);
    if (r.phase) { const i = t.project_phases.findIndex(g => g.id === r.phase.id), was = t.project_phases[i]; t.project_phases[i] = phaseDoneOn(t, was, { ...was, ...r.phase.patch }, ME(u)); }
    s = t; return r.result ?? null; };
  const pairUp = async () => {   /* ما يولد بمعرّف عشوائي: المقاعد والأفراد الجدد والتحديثات */
    const pair = (dbRows, mine, key) => { for (const r of dbRows) { const m = mine.find(x => key(x) === key(r)); if (m && S(m.id) !== S(r.id)) ids.set(S(r.id), S(m.id)); } };
    pair(await q(`select id, council_id, seat_no from wb_council_seats where deleted_at is null`), s.council_seats, x => `${x.council_id}/${x.seat_no}`);
    pair(await q(`select id, name_ar from wb_individuals where deleted_at is null`), s.individuals.filter(x => !x.deleted_at), x => x.name_ar);
    pair(await q(`select id, send_key, item_id from wb_card_updates`), s.card_updates, x => `${x.send_key}/${x.item_id}`);
  };
  const back = (x) => { const inv = new Map([...ids].map(([a, b]) => [b, a])); return JSON.parse(JSON.stringify(x ?? null, (k, v) => (typeof v === 'string' && inv.has(v) ? inv.get(v) : v))); };

  const pick = (r, ks) => strip(Object.fromEntries(ks.map(k => [k, r[k]]))), d10 = (v) => (v ? S(v).slice(0, 10) : null), byId = (l, k = 'id') => l.sort((a, b) => S(a[k]).localeCompare(S(b[k])));
  async function same(msg) {
    await pairUp();
    const entry = (e) => ({ ...pick(e, [...ENTRY, ...(v119 ? ENTRY119 : [])]), on: d10(e.value_on), ...(v119 ? { offer: d10(e.offer_seen), ok: !!e.ok_at } : {}) });
    assert.deepEqual(byId(s.card_entries.map(entry)), byId(mapped((await rows('wb_card_entries')).map(entry))), msg + ': السطور');
    const req = (r) => ({ ...pick(r, ['id', 'needed', 'council_id']), closed: !!r.closed_at, offer: d10(r.offer_on), gone: !!r.deleted_at }); assert.deepEqual(byId(s.card_reqs.map(req)), byId((await rows('wb_card_reqs')).map(req)), msg + ': المطلوبات');
    const gate = (g) => ({ id: g.id, status: g.status, progress: Number(g.progress || 0), s: d10(g.start_date), e: d10(g.end_date), done: d10(g.done_on), rep: d10(g.reported_on) }); assert.deepEqual(byId(s.project_phases.map(gate)), byId((await rows('wb_project_phases')).map(gate)), msg + ': البوابات');
    const recs = (u) => [...(u.recs || [])].sort((a, b) => a.req.localeCompare(b.req)), up = (u) => ({ ...pick(u, [...UPDATE, ...(v119 ? ['blocker_from'] : [])]), on: d10(u.gate_on), since: d10(u.gate_since), recs: recs(u) }); assert.deepEqual(byId(s.card_updates.map(up), 'send_key'), byId(mapped((await rows('wb_card_updates')).map(up)), 'send_key'), msg + ': التحديثات');
    const seat = (x) => ({ council: x.council_id, no: Number(x.seat_no), title: x.title || null, who: x.individual_id || null, status: x.status }), full = (l) => l.filter(x => !x.deleted_at && (x.individual_id || x.title)).map(seat).sort((a, b) => S(a.council).localeCompare(S(b.council)) || a.no - b.no); assert.deepEqual(full(s.council_seats), full(mapped(await rows('wb_council_seats'))), msg + ': المقاعد');
    assert.deepEqual(byId(s.projects.map(i => pick(i, ['id', ...(v119 ? ['card_partner'] : [])]))), byId((await rows('wb_items')).filter(i => i.card_type).map(i => pick(i, ['id', ...(v119 ? ['card_partner'] : [])]))), msg + ': الرأس');
    if (v119) { const memo = Object.entries(s._cardGateMemo || {}).map(([id, m]) => [id, m.orig_start ?? null, m.orig_end, m.set_start ?? null, m.set_end]).sort(), real = (await rows('wb_card_gate_memo')).map(m => [m.phase_id, d10(m.orig_start), d10(m.orig_end), d10(m.set_start), d10(m.set_end)]).sort(); assert.deepEqual(memo, real, msg + ': ذاكرة البوابات'); }
    /* العرض كما يخرج في الرابط مقابل cardView */
    for (const who of ['mgr', 'help']) for (const c of mapped(Object.values((await q('select wb_card_view($1) v', [who]))[0])[0])) {
      const m = cardView(s, s.projects.find(i => i.id === c.id), { today });
      const gate2 = (g) => strip({ id: g.id, name: g.name, start: d10(g.start), end: d10(g.end), when: g.when, status: g.status, done_on: d10(g.done_on), reported_on: d10(g.reported_on) });
      const req2 = (r) => ({ ...strip({ id: r.id, title: r.title, kind: r.kind, gate: r.gate, needed: r.needed, filled: r.filled || null, fixed: r.fixed || null, closed: r.closed, ...(v119 ? { offer: d10(r.offer) } : {}) }), entries: r.entries.map(e => strip(Object.fromEntries(VIEW_ENTRY.map(k => [k, e[k]])))) });
      const card = (x) => ({ id: x.id, name: x.name, type: x.type, ...(v119 ? { head: x.head, owner: x.owner } : {}), gates: x.gates.map(gate2), reqs: x.reqs.map(req2) });
      assert.deepEqual(card(m), card(c), `${msg}: عرض ${c.id}`);
      if (v119) for (const r of c.reqs) assert.ok('offer' in r, 'offer في كل مطلوب');
      const line = (u) => strip({ done: u.done, next: u.next, no_blocker: u.no_blocker, blocker: u.blocker, with: u.blocker_with ?? u.with, ...(v119 ? { from: u.blocker_from ?? u.from } : {}), reply: u.reply });
      const said = m.updates.filter(u => !u.nothing), old = said.findIndex(u => u.blocker || u.no_blocker), shown = said.filter((u, i) => i < 6 || (v119 && i === old));
      assert.deepEqual(shown.map(line), c.updates.map(line), `${msg}: تحديثات ${c.id}`);
    }
  }
  /* خطوة هنا وهناك. why: نص الرفض المنتظر، أو لا شيء فتنجح */
  async function step(msg, fn, a, { why = null, u = 2 } = {}) {
    const go = async (f) => { try { return { got: await f() }; } catch (e) { return { no: e.message }; } };
    const real = await go(() => as(u, `select wb_card_${fn}(${ARGS[fn].map((_, i) => '$' + (i + 1)).join()})`, ARGS[fn].map(k => { const v = back(a[k]); return v && typeof v === 'object' ? JSON.stringify(v) : v; }))), mine = await go(() => local(fn, a, u));
    const inText = (r) => r.no ?? r.got?.error ?? null;
    if (why) { assert.equal(inText(real), why, msg + ': نص القاعدة'); assert.equal(inText(mine), why, msg + ': نص المرآة'); } else { assert.equal(inText(real), null, msg + ': رُفض في القاعدة'); assert.equal(inText(mine), null, msg + ': رُفض في المرآة'); }
    await pairUp();
    const norm = (r) => JSON.parse(JSON.stringify(r.got || null), (k, v) => (['decided_at', 'since', 'reply_at'].includes(k) ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? strip(v) : v)); assert.deepEqual(norm(mine), norm({ got: mapped(real.got) }), msg + ': الجواب');
    await same(msg); return mine.got;
  }
  let key = 700000;
  const send = async (msg, card, { person = 'mgr', item = 'k1', skipped = [], ...o } = {}) => { const r = await step(msg, 'office_send', { p_item: item, p_person: person, p_key: U(key++), p_card: { id: item, ...card } }, o); if (!o.why) assert.deepEqual(r.skipped, skipped, msg + ': المتروك'); return r; };
  /* مسودة نموذج المكتب: entries بحقول نوعها كلها، ثم wireDraft وcardBody */
  const view = (id = 'k1') => cardView(s, s.projects.find(i => i.id === id), { today }), req = (id, card = 'k1') => view(card).reqs.find(r => r.id === id);
  const form = (msg, entries, o) => send(msg, cardBody('k1', wireDraft(view(), { ...newDraft(), entries })), o);
  return { ...T, v119, step, send, form, view, req, same, load, get s() { return s; }, set: async (sql, f) => { await db.exec(sql); f(s); } };
}

const STALE = 'تغيّر المطلوب. حدّث الصفحة', AFTER = 'تغيّر السطر بعد فعلك', MOVED = 'تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا';

async function run(v119, v120 = false) {
  const T = await twin(v119, v120), { step, send, form, view, req, day, today } = T, tag = v119 ? 'v6_119' : 'v6_118 وحدها', say = (m) => ok(`${tag}: ${m}`), N = (k) => U(k + (v119 ? 0 : 5000));
  const S_ = (id, r, o) => ({ id, req: r, ...o }), ent = (id) => T.s.card_entries.find(e => e.id === id);
  await T.same('البداية');

  /* ─── كل نوع، والرفض بنصه ─── */
  await send('كل نوع مرة', { done: ' اكتمل  العرض ', next: 'زيارة', blocker: { text: 'خطاب رسمي', ...(v119 ? { from: 'إدارة الجهة' } : { with: 'entity' }) }, gate: { id: 'gp', on: day(-2), evidence: 'محضر' }, entries: [
    S_(N(1), 'mb', { name: 'عضو أول', title: 'الرئيس', stage: 'agreed', ...(v119 ? { org: 'جهة أولى' } : {}) }), S_(N(2), 'mb', { name: 'عضو ثان' }), S_(N(3), 'mb', { name: 'اسم موجود', stage: 'approached' }), S_(N(4), 'dt', { on: '2030-02-10', text: 'مساءً' }), S_(N(5), 'dt', { on: '2030-03-05' }), S_(N(6), 'dt', { on: '2030-02-20' }),
    S_(N(7), 'da', { on: day(-1) }), S_(N(8), 'tx', { text: 'https://example.org/plan' }), S_(N(9), 'dc', { text: 'نعتمد النموذج' }), S_(N(10), 'tk', {}), S_(N(11), 'ls', { name: 'جهة أ', text: 'ملاحظة' }), S_(N(12), 'ls', { name: 'جهة ب' }), { req: 'ls', closed: true }] });
  await send('«لا جديد»', {}); await send('بلا عائق', { no_blocker: true }, { person: null });
  const bad = [[{ done: 'ا'.repeat(301) }], [{ done: 'هاتفي 0501234567' }], [{ blocker: { text: 'س', with: 'غيره' } }], [{ gate: { id: 'nope', on: today } }], ...(v119 ? [[{ gate: { id: 'gp', on: '' } }]] : []), [{ gate: { id: 'gp', on: day(1) } }], [{ gate: { id: 'gp', on: day(-400) } }], [{ gate: { id: 'gp', on: today, evidence: 'ا'.repeat(301) } }],
    ...[['zz', {}], ['mb', { name: 'س' }], ['mb', { name: 'عضو', stage: 'غير' }], ['mb', { name: 'ا'.repeat(81) }], ['mb', { name: 'عضو', title: 'ا'.repeat(61) }], ['dt', { on: day(-1) }], ['dt', {}], ['dt', { on: '2036-01-01' }], ['dt', { on: '2030-02-25', text: 'ا'.repeat(61) }], ['dt', { on: '2030-02-10' }], ['dt', { on: '2030-02-25' }], ['da', { on: today.replace(/^\d+/, '2099') }], ['da', { on: '2020-01-01' }], ['da', {}], ['tx', {}], ['tx', { text: 'ا'.repeat(501) }], ['dc', { text: '' }], ['ls', { name: 'ا' }], ['ls', { name: 'اسم', text: 'ا'.repeat(201) }]].map(([r, o]) => [{ entries: [S_(N(90), r, o)] }]), [{ entries: Array.from({ length: 41 }, (_, i) => S_(N(100 + i), 'ls', { name: 'اسم ' + i })) }]];
  /* اليوم الفارغ على v6_118 خطأ تحويل من القاعدة لا نص رفض، والصفحتان لا ترسلانه */
  for (const [card] of bad) await both(T, 'رفض الكتابة ' + JSON.stringify(card).slice(0, 70), card);
  say('كل نوع وكل رفض في الكتابة');
  await send('سطر لم يعد: يُترك بسببه', { entries: [S_(N(1), 'ls', { name: 'اسم آخر' })] }, { skipped: [v119 ? { entry: N(1), req: 'ls', why: 'taken' } : { entry: N(1) }] });
  await send('حذف ثم حذف', { entries: [S_(N(12), 'ls', { remove: true })] }); await send('حذف المحذوف', { entries: [S_(N(12), 'ls', { remove: true })] }); await send('إحياء المحذوف', { entries: [S_(N(12), 'ls', { name: 'عاد' })] }, { skipped: [v119 ? { entry: N(12), req: 'ls', why: 'closed' } : { entry: N(12) }] });
  await send('حذف آخر اسم يفتح القائمة', { entries: [S_(N(11), 'ls', { remove: true })] }); await both(T, 'اكتملت بلا أسماء', { entries: [{ req: 'ls', closed: true }] }); await send('سطر بعد الحذف', { entries: [S_(N(13), 'ls', { name: 'جهة ج' }), S_(N(14), 'ls', { name: 'جهة د' })] });
  await send('بوابة مغلقة تُترك', { gate: { id: 'gz', on: today } }, { skipped: [v119 ? { gate: 'gz', why: 'closed' } : { gate: 'gz' }] });
  await step('ليس على البطاقة', 'office_send', { p_item: 'k1', p_person: 'own', p_key: U(900001), p_card: {} }, { why: 'الشخص ليس على هذه البطاقة' }); await step('ليست بطاقة', 'office_send', { p_item: 'zz', p_person: null, p_key: U(900001), p_card: {} }, { u: 5, why: 'لا تملك صلاحية الكتابة في هذه البطاقة' });
  const once = { p_item: 'k1', p_person: 'mgr', p_key: U(999), p_card: { id: 'k1', done: 'مرة' } }; await step('مرة', 'office_send', once); await step('الإعادة بالمفتاح نفسه', 'office_send', once); say('المتروك والحذف والإعادة بالمفتاح');

  /* ─── البوابة والرد ─── */
  const up = () => T.s.card_updates.find(u => u.gate_state === 'pending' || u.gate_state === 'confirmed').id;
  let u = await step('تأكيد البوابة', 'review', { p_update: up(), p_action: 'confirm', p_text: null }); await step('تأكيد مرتين', 'review', { p_update: up(), p_action: 'confirm', p_text: null }, { why: 'لم يعد هذا البلاغ بانتظار التأكيد. حدّث الصفحة' });
  await step('تراجع غيره', 'undo', { p: u }, { u: 1, why: MOVED }); await step('تراجع التأكيد', 'undo', { p: u });
  await step('إعادة بلا سبب', 'review', { p_update: up(), p_action: 'return', p_text: ' ' }, { why: 'اكتب سبب الإعادة' }); u = await step('إعادة البوابة', 'review', { p_update: up(), p_action: 'return', p_text: 'أرفق المحضر' }); await step('تراجع الإعادة', 'undo', { p: u });
  u = await step('رد', 'review', { p_update: up(), p_action: 'reply', p_text: 'وصل' }); await step('تراجع رد غيره', 'undo', { p: u }, { u: 1, why: 'كتب غيرك رداً بعدك' }); await step('تراجع الرد', 'undo', { p: u });
  await step('لا تحديث', 'review', { p_update: U(900001), p_action: 'reply', p_text: 'س' }, { why: 'التحديث غير موجود' }); await step('لا شيء', 'undo', { p: { kind: 'غيره' } }, { why: 'لا شيء للتراجع عنه' }); say('البوابة والرد وتراجعهما');

  /* ─── إعادة السطر بالدالة السابقة ─── */
  const ret = (id, seen, reason = 'راجعه') => ({ p_entry: id, p_reason: reason, p_seen: seen });
  u = await step('إعادة نص', 'return', ret(N(8), 'https://example.org/plan')); await step('تراجع إعادة غيره', 'undo', { p: u }, { u: 1, why: AFTER }); await step('تراجع إعادة النص', 'undo', { p: u });
  u = await step('إعادة عضو', 'return', ret(N(2), 'عضو ثان')); await step('تراجع إعادة العضو', 'undo', { p: u }); await step('إعادته ثانية', 'return', ret(N(2), 'عضو ثان')); await send('تصحيح المُعاد', { entries: [S_(N(2), 'mb', { name: 'عضو ثانٍ', stage: 'named' })] });
  await step('إعادة تغيّر', 'return', ret(N(2), 'غيره'), { why: 'تغيّر هذا السطر. حدّث الصفحة' }); await step('إعادة بلا سبب', 'return', ret(N(2), 'عضو ثانٍ', ''), { why: 'اكتب سبب الإعادة' }); await step('إعادة يوم', 'return', ret(N(4), '2030-02-10'), { why: 'الأيام المقترحة تُعاد كلها معاً' }); await step('إعادة لا شيء', 'return', ret(U(900001), ''), { why: 'السطر غير موجود' }); say('إعادة السطر وتراجعها');

  /* ─── الأعضاء ─── */
  const mem = (id, o) => ({ entry: id, name: ent(id).name, title: ent(id).title, ...(v119 ? { org: ent(id).org, stage: ent(id).stage } : {}), ...o }), confirmM = (msg, rows, o) => step(msg, 'members', { p_req: 'mb', p_rows: rows }, o);
  await confirmM('اسم موجود يُسأل عنه، وتغيّر الصفة', [mem(N(3), {}), { ...mem(N(1), { new: true }), title: 'غيرها' }, { entry: U(900001), name: 'س', title: null }, mem(N(3), { person: 'nobody' })]);
  await confirmM('مقعد بصفة أخرى يُختار', [mem(N(1), { new: true })]); await confirmM('مقعد مشغول', [mem(N(1), { new: true, seat: 1 })]);
  const u1 = await confirmM('جديد وقائم وله مقعد', [mem(N(1), { new: true, seat: 2 }), mem(N(3), { person: 'old0', seat: 3 }), mem(N(2), { person: 'sit' })]); await send('ممتلئ', { entries: [S_(N(15), 'mb', { name: 'عضو زائد', title: 'عضو' })] }); await confirmM('لا مقعد', [mem(N(15), { new: true })]);
  await send('جوابه بعد التأكيد وحده', { entries: [S_(N(1), 'mb', { stage: 'approached', ...(v119 ? { org: 'جهة أخرى' } : {}) })] }); await send('اسم مؤكد يُترك', { entries: [S_(N(1), 'mb', { name: 'غيره' })] }, { skipped: [v119 ? { entry: N(1), req: 'mb', why: 'confirmed' } : { entry: N(1) }] });
  await step('تراجع غيره عن الأعضاء', 'undo', { p: u1.undo }, { u: 1, why: AFTER }); await step('تراجع الأعضاء', 'undo', { p: u1.undo });
  await step('قائمة بلا مجلس', 'members', { p_req: 'm0', p_rows: [] }, { why: 'اختر المجلس أولاً، ثم أكّد الأعضاء.' }); await step('ليست قائمة', 'members', { p_req: 'dt', p_rows: [] }, { why: 'قائمة الأعضاء غير موجودة' }); say('الأعضاء ومقاعدهم وتراجعهم');

  /* ─── الأيام ─── */
  const seen = (id, card = 'k1') => daysSeen(daysPanel(view(card), req(id, card), today)), choose = (msg, r, pick, o = {}) => step(msg, 'dates', { p_req: r, p_seen: o.seen || seen(r, o.card), p_pick: pick, p_reason: o.reason || null }, o);
  await choose('تغيّرت الأيام', 'dt', N(4), { seen: seen('dt').slice(1), why: 'تغيّرت الأيام المقترحة. راجعها ثم اختر' }); await choose('بلا سبب', 'dt', null, { why: 'اكتب سبب الإعادة' });
  u = (await choose('إعادة الأيام', 'dt', null, { reason: 'تعارض' })).undo; await step('تراجع إعادتها', 'undo', { p: u }); u = (await choose('خارج الشهر', 'dt', N(5))).undo; await step('تراجعه', 'undo', { p: u });
  const first = await choose('داخل الشهر', 'dt', N(4)); assert.equal(first.why, 'fixed'); await choose('اختير', 'dt', N(6), { seen: [{ id: N(6), on: '2030-02-20', text: null }], why: 'اختير يوم من قبل. حدّث الصفحة' });
  await send('يوم بعد الاختيار', { entries: [S_(N(16), 'dt', { on: '2030-02-22' }), S_(N(4), 'dt', { on: '2030-02-23' }), S_(N(5), 'dt', { on: '2030-02-23' })] }, { skipped: v119 ? [{ entry: N(16), req: 'dt', why: 'chosen' }, { entry: N(4), req: 'dt', why: 'confirmed' }, { entry: N(5), req: 'dt', why: 'closed' }] : [{ entry: N(16) }, { entry: N(4) }, { entry: N(5) }] });
  await send('أيام مطلوب ثان للبوابة نفسها', { entries: [S_(N(20), 'dt2', { on: '2030-02-25' }), S_(N(21), 'dt2', { on: '2030-02-05' })] });
  const second = await choose('يوم أبعد للبوابة نفسها', 'dt2', N(20)); if (v119) { assert.equal(second.gate_on, '2030-02-25'); await step('تراجع الأول والثاني باقٍ', 'undo', { p: first.undo }); assert.equal(T.s.project_phases.find(g => g.id === 'gm').end_date, '2030-02-25'); await step('ثم الثاني', 'undo', { p: second.undo }); assert.equal(T.s.project_phases.find(g => g.id === 'gm').end_date, '2030-02-28');
    await T.set(`insert into wb_card_reqs(id,item_id,kind,title,phase_id,sort_order) values('wx','k2','dates','موعد على بوابة بطاقة أخرى','gm',9)`, s => { s.card_reqs.push({ id: 'wx', item_id: 'k2', kind: 'dates', title: 'موعد على بوابة بطاقة أخرى', phase_id: 'gm', council_id: null, needed: null, offer_on: null, closed_at: null, sort_order: 9 }); });
    await send('يوم من بطاقة أخرى', { entries: [S_(N(27), 'wx', { on: '2030-02-27' })] }, { item: 'k2', person: 'help' }); assert.equal((await choose('لا تعرفه البوابة', 'wx', N(27), { card: 'k2' })).why, 'no_gate');
    const out = await choose('يوم لم تحسبه البوابة', 'dt', N(5)), in_ = await choose('ثم يوم تحسبه', 'dt2', N(21)); assert.deepEqual([out.why, in_.why, in_.gate_on], ['outside', 'fixed', '2030-02-05']); await step('تراجع ما لم تحسبه لا يحركها', 'undo', { p: out.undo }); assert.equal(T.s.project_phases.find(g => g.id === 'gm').end_date, in_.gate_on); await step('ثم ما حسبته', 'undo', { p: in_.undo });
    const a = await choose('الأول', 'dt', N(6)), b = await choose('يوم أقرب', 'dt2', N(21)); assert.equal(b.gate_on, '2030-02-20'); await step('تراجع بترتيب آخر', 'undo', { p: a.undo }); assert.equal(T.s.project_phases.find(g => g.id === 'gm').end_date, '2030-02-05');
    await T.set(`update wb_project_phases set end_date='2030-02-15' where id='gm'`, s => { s.project_phases.find(g => g.id === 'gm').end_date = '2030-02-15'; }); await step('عُدّلت الخطة بعده', 'undo', { p: b.undo }, { why: MOVED }); const c = await choose('وبعد التعديل تبدأ من جديد', 'dt', N(4)); assert.equal(c.undo.end, '2030-02-15'); await step('وتعود إليه', 'undo', { p: c.undo }); }
  else { await step('تراجع الأول وقد تحركت', 'undo', { p: first.undo }, { why: MOVED }); await step('تراجع الثاني', 'undo', { p: second.undo }); await step('ثم الأول', 'undo', { p: first.undo }); }
  await send('أيام بقية البوابات', { entries: [S_(N(22), 'ds', { on: '2030-04-20' }), S_(N(23), 'dn', { on: '2030-04-20' }), S_(N(24), 'dz', { on: '2030-06-20' }), S_(N(25), 'd0', { on: '2030-04-20' })] }); for (const [r, id, why] of [['ds', N(22), 'fixed'], ['dn', N(23), 'no_dates'], ['dz', N(24), 'done'], ['d0', N(25), 'no_gate']]) { const x = await choose(why, r, id); assert.equal(x.why, why); await step('تراجع ' + why, 'undo', { p: x.undo }); }
  await send('بوابة بلا بداية', { entries: [S_(N(26), 'w2', { on: '2030-05-09' })] }, { item: 'k2', person: 'help' }); u = await choose('بلا بداية', 'w2', N(26), { card: 'k2' }); await step('تراجعها', 'undo', { p: u.undo }); say('الأيام والبوابات وتراجعها بأي ترتيب');

  if (!v119) {   /* ما لا تعرفه v6_118 لا تعرفه المرآة أيضاً */
    await both(T, 'معتذر', { entries: [S_(N(15), 'mb', { stage: 'declined' })] }); await send('حقول لا تعرفها تُترك', { blocker: { text: 'س', from: 'جهة' }, entries: [S_(N(15), 'mb', { name: 'عضو زائد', org: 'جهة' })] });
    await send('شريكان واليوم نفسه', { entries: [S_(N(30), 'd0', { on: '2030-04-20' })] }, { person: 'help', why: 'اليوم نفسه مكتوب مرتين. اختر أياماً مختلفة' }); say('بلا معتذر ولا أعمدة جديدة، وحدّ الأيام للمطلوب كله'); return fromPhone(T, N);
  }

  /* ─── حقول v6_119 كما يكتبها نموذج المكتب ─── */
  for (const [r, o] of [['mb', { name: 'عضو', org: 'ا'.repeat(81) }], ['pl', {}], ['pl', { time: 'ا'.repeat(61) }], ['pl', { text: 'ا'.repeat(501) }], ['do', {}], ['do', { on: day(-1) }], ['do', { on: '2036-01-01' }], ['do', { text: 'ا'.repeat(501) }], ['dc', { choice: 'غيره' }], ['dc', { choice: 'accepted' }], ['dc', { choice: 'declined', on: day(1) }], ['dc', { choice: 'accepted', on: '2025-12-31' }], ['dc', { choice: 'waiting', text: 'ا'.repeat(501) }]]) await both(T, `رفض ${r} ${JSON.stringify(o).slice(0, 50)}`, { entries: [S_(N(91), r, o)] });
  await both(T, 'ممن طويل', { blocker: { text: 'س', from: 'ا'.repeat(81) } });
  await form('الوقت والمكان والوثائق والقرار', { [N(40)]: { req: 'pl', time: '7:00 مساءً', text: 'القاعة' }, [N(41)]: { req: 'do', text: 'مكتب المشروع', on: day(5) }, [N(42)]: { req: 'dc', choice: 'accepted', on: day(-1), text: 'بالإجماع' } });
  assert.deepEqual(T.s.card_updates.at(-1).recs.map(r => Object.keys(r).sort().join()), ['kind,req,title', 'kind,req,title', 'kind,req,title'], 'السجل بلا يوم ولا قرار');
  await form('مسح الوقت', { [N(40)]: { req: 'pl', time: '', text: 'القاعة' } }); assert.equal(ent(N(40)).time_text, null); await form('مسح يوم الوثائق', { [N(41)]: { req: 'do', text: 'مكتب المشروع', on: '' } }); assert.equal(ent(N(41)).value_on, null);
  await form('مسح الجهة', { [N(15)]: { req: 'mb', name: 'عضو زائد', org: 'جهة', title: 'عضو', stage: 'named' } }); await form('ثم فراغها', { [N(15)]: { req: 'mb', name: 'عضو زائد', org: '', title: 'عضو', stage: 'named' } }); assert.equal(ent(N(15)).org, null);
  await form('مكان من الشريك', { [N(43)]: { req: 'pl', time: '8 مساءً', text: 'الفندق' } }, { person: 'help' }); assert.equal(ent(N(40)).state, 'withdrawn'); await form('«عدّله» على مكان الزميل: الحقلان باقيان', { [N(43)]: { time: '9 مساءً' } && { req: 'pl', time: '9 مساءً', text: 'الفندق' } }); assert.deepEqual([ent(N(43)).time_text, ent(N(43)).value_text, ent(N(43)).person_id], ['9 مساءً', 'الفندق', 'help']);
  await send('صفحة قديمة: النص وحده لا يمسح الوقت واليوم والقرار', { entries: [S_(N(43), 'pl', { text: 'القاعة' }), S_(N(41), 'do', { text: 'المكتب' }), S_(N(42), 'dc', { text: 'ملاحظة' })] }); assert.deepEqual([ent(N(43)).time_text, ent(N(42)).choice, ent(N(42)).value_on], ['9 مساءً', 'accepted', day(-1)]);
  await send('قرار تغيّر لا يرث اليوم', { entries: [S_(N(42), 'dc', { choice: 'declined' })] }, { why: 'اختر يوم القرار' }); await form('لم يُقرَّر بعد', { [N(42)]: { req: 'dc', choice: 'waiting', on: day(-1), text: '' } }); assert.equal(ent(N(42)).value_on, null);

  await both(T, 'قرار مُسح بلا نص', { entries: [S_(N(42), 'dc', { choice: '' })] }); await send('قرار مُسح ومعه نص', { entries: [S_(N(42), 'dc', { choice: '', text: 'نص وحده' })] }); assert.equal(ent(N(42)).choice, null); await form('ويعود قراراً', { [N(42)]: { req: 'dc', choice: 'waiting', on: '', text: '' } });
  await T.set(`update wb_card_entries set value_on='${day(-3)}' where id='${N(41)}'`, s => { s.card_entries.find(e => e.id === N(41)).value_on = day(-3); }); await send('يوم الوثائق مضى ولم يُرسل: يبقى', { entries: [S_(N(41), 'do', { text: 'مكتب آخر' })] }); assert.equal(ent(N(41)).value_on, day(-3)); await form('وأُرسل كما هو: يبقى', { [N(41)]: { req: 'do', text: 'مكتب ثالث', on: day(-3) } }); await both(T, 'وإن تغيّر إلى يوم مضى يُرفض', { entries: [S_(N(41), 'do', { text: 'مكتب آخر', on: day(-4) })] });
  /* سطر جديد ولمطلوبه جواب قائم: الغائب يبقى منه، والفارغ يمحو */
  await send('وثائق من الشريك باليوم وحده الذي مضى', { entries: [S_(N(61), 'do', { on: day(-3) })] }, { person: 'help' }); assert.deepEqual([ent(N(61)).value_text, ent(N(61)).value_on, ent(N(41)).state], ['مكتب ثالث', day(-3), 'withdrawn']);
  await send('ومن المسؤول بالنص وحده', { entries: [S_(N(62), 'do', { text: 'مكتب المشروع' })] }); assert.equal(ent(N(62)).value_on, day(-3)); await both(T, 'ويوم آخر مضى يُرفض', { entries: [S_(N(63), 'do', { on: day(-4) })] });
  await send('والوقت وحده من المسؤول', { entries: [S_(N(64), 'pl', { time: '10 مساءً' })] }); assert.deepEqual([ent(N(64)).time_text, ent(N(64)).value_text], ['10 مساءً', 'القاعة']);
  await send('ونسخة بوقت فارغ تمحوه', { entries: [wireRow(req('pl'), { id: N(65), time: '', text: 'القاعة', copy: true })] }, { person: 'help' }); assert.equal(ent(N(65)).time_text, null);
  await send('ومن المكتب نفسه بلا شخص', { entries: [S_(N(66), 'pl', { time: '11 مساءً' })] }, { person: null }); assert.equal(ent(N(66)).value_text, 'القاعة'); u = await step('أُعيد المكان', 'decide', { p_rows: decideRows(req('pl').entries), p_reason: 'أي قاعة؟' }); await send('والمُعاد من غيره يبقى منه أيضاً', { entries: [S_(N(83), 'pl', { text: 'القاعة' })] }); assert.equal(ent(N(83)).time_text, '11 مساءً');
  await step('أُكد المكان', 'decide', { p_rows: decideRows(req('pl').entries), p_reason: null }); await send('شاشة قديمة تكتب الوقت وحده عن الشخص نفسه: مكانه باقٍ', { entries: [S_(N(67), 'pl', { time: '8 مساءً' })] }); assert.deepEqual([ent(N(67)).time_text, ent(N(67)).value_text, ent(N(83)).state], ['8 مساءً', 'القاعة', 'withdrawn']); await send('والفارغ يمحو', { entries: [S_(N(69), 'pl', { time: '', text: 'القاعة' })] }); assert.equal(ent(N(69)).time_text, null); await send('ويعود جواب المسؤول', { entries: [S_(N(68), 'pl', { time: '9 مساءً', text: 'القاعة' }), S_(N(84), 'do', { text: 'المكتب', on: day(5) })] });

  /* ─── اليوم المقترح ─── */
  const offer = (o) => T.set(`update wb_card_reqs set offer_on='${o}' where id='d0'`, s => { s.card_reqs.find(r => r.id === 'd0').offer_on = o; }); await offer('2030-04-20'); await send('سحب السابق', { entries: [S_(N(25), 'd0', { remove: true })] });
  await form('المقترح مناسب، منهما معاً', { [N(50)]: { req: 'd0', on: '2030-04-20', text: '', offer: '2030-04-20' } }); await form('والشريك اليوم نفسه', { [N(51)]: { req: 'd0', on: '2030-04-20', text: '', offer: '2030-04-20' } }, { person: 'help' }); await both(T, 'واليوم نفسه منه مرتين', { entries: [S_(N(52), 'd0', { on: '2030-04-20' })] });
  await offer('2030-04-25'); await form('الوقت وحده: يبقى المقترح السابق', { [N(50)]: { req: 'd0', on: '2030-04-20', text: '5 عصراً' } }); assert.equal(ent(N(50)).offer_seen, '2030-04-20'); await form('يصرّ على اليوم السابق', { [N(50)]: { req: 'd0', on: '2030-04-20', text: '5 عصراً', offer: '2030-04-25' } }); assert.equal(ent(N(50)).offer_seen, '2030-04-25');
  await send('صفحة قديمة تغيّر اليوم: بلا مقترح', { entries: [S_(N(50), 'd0', { on: '2030-04-21' })] }); assert.equal(ent(N(50)).offer_seen, null); say('حقول كل نوع، ومسحها، واليوم المقترح');

  /* ─── المعتذر ─── */
  await form('معتذر', { [N(1)]: { req: 'mb', name: 'عضو أول', org: 'جهة أخرى', title: 'الرئيس', stage: 'declined' } }); assert.equal(membersPanel(T.s, req('mb')).declined.length, 1); await confirmM('المعتذر يوقف الدفعة', [mem(N(2), { person: 'sit' }), mem(N(1), { new: true, seat: 2 })], { why: 'اعتذر عضو أول، فلا يؤكد. حدّث الصفحة' });
  await confirmM('يؤكد غيره', [mem(N(2), { person: 'sit' })]); await send('ثم يعتذر بعد التأكيد', { entries: [S_(N(2), 'mb', { stage: 'declined' })] }); assert.equal(membersPanel(T.s, req('mb')).inside[0].out, true); 
  /* ─── ما رآه المكتب من جهة العضو وجوابه ─── */
  await send('عضوان آخران', { entries: [S_(N(70), 'mb', { name: 'عضو سابع', org: 'جهة سابعة', stage: 'agreed' }), S_(N(71), 'mb', { name: 'عضو ثامن' })] });
  const got = await confirmM('تغيّرت جهته أو جوابه: لا يؤكد، وغيره يُجاب في مكانه', [mem(N(70), { new: true, org: 'غيرها' }), mem(N(71), { new: true, stage: 'agreed' }), mem(N(71), { person: 'nobody', org: '' }), mem(N(70), { new: true, org: null })]); assert.deepEqual(got.rows.map(r => r.code), Array(4).fill('gone'));
  await step('إعادة عضو تغيّرت جهته', 'return', { ...ret(N(70), 'عضو سابع'), p_seen_more: { org: null, stage: 'agreed' } }, { why: STALE }); await step('أو جوابه', 'return', { ...ret(N(70), 'عضو سابع'), p_seen_more: { org: 'جهة سابعة', stage: 'named' } }, { why: STALE });
  await T.set(`update wb_card_entries set stage='declined' where id='${N(70)}'`, s => { s.card_entries.find(e => e.id === N(70)).stage = 'declined'; }); const late = await confirmM('اعتذر بعد رسم الشاشة', [mem(N(70), { new: true, stage: 'agreed' })]); assert.equal(late.rows[0].code, 'gone'); const { stage: _s, ...noStage } = mem(N(70), { new: true }); await confirmM('وشاشة لا ترسل جوابه', [noStage], { why: 'اعتذر عضو سابع، فلا يؤكد. حدّث الصفحة' });
  u = await step('وكما رآه يُعاد', 'return', { ...ret(N(70), 'عضو سابع'), p_seen_more: memberSeen(req('mb').entries.find(e => e.id === N(70))) }); await step('وتراجعها', 'undo', { p: u }); await send('ويُحذفان', { entries: [S_(N(70), 'mb', { remove: true }), S_(N(71), 'mb', { remove: true })] }); say('المعتذر قبل التأكيد وبعده، وما رآه المكتب من الجهة والجواب');

  /* ─── التأكيد والإعادة بسبب ─── */
  const all = (r) => req(r).entries, dec = (msg, r, o = {}) => step(msg, 'decide', { p_rows: o.rows || decideRows(all(r)), p_reason: o.reason ?? null }, o);
  await dec('لم يُقرَّر بعد', 'dc', { why: 'لم يُقرَّر بعد، فلا يؤكد' }); u = await dec('ويُعاد بسبب', 'dc', { reason: 'متى؟' }); await step('تراجعه', 'undo', { p: u }); await form('ثم صدر', { [N(42)]: { req: 'dc', choice: 'accepted', on: today, text: '' } });
  for (const r of ['pl', 'do', 'dc', 'da', 'tx', 'tk', 'ls']) { u = await dec('تأكيد ' + r, r); assert.equal(u.rows.length, all(r).length); assert.deepEqual((await dec('مؤكد من قبل ' + r, r)).rows, []); assert.ok(all(r).every(e => !canOk(e))); if (r !== 'ls') await step('تراجع غيره', 'undo', { p: u }, { u: 1, why: AFTER }); await step('تراجع تأكيد ' + r, 'undo', { p: u }); await step('تراجعه مرتين', 'undo', { p: u }, { why: AFTER }); }
  const list = await dec('القائمة من مكتب', 'ls', { rows: decideRows(all('ls').slice(0, 1)) }), rest = await dec('وبقيتها من آخر', 'ls', { u: 1 }); assert.equal(rest.rows.length, 1); await step('كل واحد يتراجع عن فعله', 'undo', { p: list }); await step('والآخر', 'undo', { p: rest }, { u: 1 });
  await step('لا شيء مؤكد', 'undo', { p: { kind: 'decide', rows: [] } }, { why: 'لا شيء للتراجع عنه' }); await dec('أُكد ثم أُعيد', 'pl'); u = await dec('إعادة المؤكد', 'pl', { reason: 'أي قاعة؟' }); await step('يعود «أكّده المكتب»', 'undo', { p: u }); assert.equal(req('pl').entries[0].ok, true); await send('وأي كتابة تمحوه', { entries: [S_(N(68), 'pl', { text: 'القاعة الكبرى' })] }); assert.equal(req('pl').entries[0].ok, false);
  const before = decideRows(all('pl')); await send('تغيّر وقته وحده', { entries: [S_(N(68), 'pl', { time: '6 مساءً', text: 'القاعة الكبرى' })] }); await dec('فلا يُعاد', 'pl', { rows: before, reason: 'س', why: STALE });
  await dec('سبب فارغ', 'pl', { reason: ' ', why: 'اكتب سبب الإعادة' }); await dec('إعادة اثنين', 'ls', { reason: 'س', why: 'أعد إجابة واحدة في المرة' }); await dec('من مطلوبين', 'pl', { rows: [...decideRows(all('pl')), ...decideRows(all('tx'))], why: STALE }); await dec('مكرر', 'pl', { rows: [...decideRows(all('pl')), ...decideRows(all('pl'))], why: STALE }); for (const [m, rows] of [['بلا أسطر', []], ['سطر بلا معرّف', [{ seen: {} }]], ['معرّف تالف', [{ entry: 'x', seen: {} }]], ['بلا ما رآه', [{ entry: N(68) }]], ['ليست قائمة', { entry: N(68) }], ['سطر غير موجود', [{ entry: U(900001), seen: {} }]]]) { await dec(m, 'pl', { rows, why: STALE }); await dec(m + ' وبسبب', 'pl', { rows, reason: 'س', why: STALE }); } await send('المكتب يكتب عن الشريك فوق مؤكد زميله: «مؤكد»', { entries: [S_(N(2), 'mb', { name: 'غيره' })] }, { person: 'help', skipped: [{ entry: N(2), req: 'mb', why: 'confirmed' }] });
  await dec('أعضاء', 'mb', { rows: [{ entry: N(15), seen: {} }], why: STALE }); await dec('أيام', 'd0', { why: STALE }); await dec('بلا صلاحية', 'pl', { u: 5, why: 'لا تملك صلاحية الكتابة في هذه البطاقة' }); say('التأكيد والإعادة بسبب وتراجعهما');

  /* ─── الرأس ─── */
  const head = (msg, patch, was, o = {}) => step(msg, 'edit', { p_item: o.item || 'k1', p_patch: patch, p_seen: was }, o);
  u = await head('الرأس كله', { partner: ' جهة شريكة ', return_on: day(9), offers: { d0: '2030-04-14' } }, { partner: null, return_on: null, offers: { d0: '2030-04-25' } }); await head('تغيّر بعدها', { partner: 'أخرى' }, { partner: '' }, { why: STALE }); await step('تراجعه', 'undo', { p: u }); await step('مرتين', 'undo', { p: u }, { why: STALE });
  for (const [m, p, w, why] of [['مفاتيح لا تتفق', { partner: 'س' }, {}, STALE], ['مفتاح غريب', { name: 'س' }, { name: '' }, STALE], ['مطلوب غير معروف', { offers: { zz: null } }, { offers: { zz: null } }, STALE], ['نوع آخر', { offers: { mb: null } }, { offers: { mb: null } }, STALE], ['من بطاقة أخرى', { seats: { m2: 4 } }, { seats: { m2: 6 } }, STALE], ['يوم إعادة مضى', { return_on: day(-1) }, { return_on: null }, 'يوم الإعادة مضى. اختر يوماً قادماً'], ['سنته', { return_on: '2036-01-01' }, { return_on: null }, 'راجع سنة يوم الإعادة'],
    ['مقترح مضى', { offers: { d0: day(-1) } }, { offers: { d0: '2030-04-25' } }, 'اليوم المقترح مضى. اختر يوماً قادماً'], ['سنة المقترح', { offers: { d0: '2036-01-01' } }, { offers: { d0: '2030-04-25' } }, 'راجع سنة اليوم المقترح'], ['فوق مقاعد المجلس', { seats: { mb: 4 } }, { seats: { mb: 3 } }, 'للمجلس 3 مقاعد. غيّر عددها من صفحة المجلس'], ['لا مقاعد', { seats: { mb: 0 } }, { seats: { mb: 3 } }, 'عدد المقاعد بين 1 و30']]) await head(m, p, w, { why });
  await both(T, 'شريك طويل', { partner: 'ا'.repeat(81) }, 'edit'); u = await head('أقل من مقاعد المجلس', { seats: { mb: 2 } }, { seats: { mb: null } }); await head('والعدد نفسه = بلا عدد', { seats: { mb: 3 } }, { seats: { mb: 2 } }); u = await head('بطاقة ب', { seats: { m2: 4, m0: 9 } }, { seats: { m2: 6, m0: 6 } }, { item: 'k2' }); await step('تراجع المقاعد', 'undo', { p: u });
  await T.set(`update wb_council_seats set individual_id='own', status='proposed' where id='55555555-0000-4000-8000-000000000002'`, s => { Object.assign(s.council_seats.find(x => x.id === '55555555-0000-4000-8000-000000000002'), { individual_id: 'own', status: 'proposed' }); }); await head('وفيه من خارج القائمة', { seats: { mb: 2 } }, { seats: { mb: 3 } }, { why: 'في المجلس مقاعد من خارج هذه القائمة. غيّر عددها من صفحة المجلس' });
  u = await head('والعدد كما هو لا يُرفض، فيُحفظ الشريك معه', { partner: 'جهة ثانية', seats: { mb: 3 } }, { partner: req('mb') && view().head.partner, seats: { mb: 3 } }); await step('وتراجعه', 'undo', { p: u });
  await T.set(`update wb_card_reqs set needed=2 where id='mb'`, s => { s.card_reqs.find(r => r.id === 'mb').needed = 2; }); u = await head('القائمة الجزئية تنقص', { seats: { mb: 1 } }, { seats: { mb: 2 } }); await step('وتعود', 'undo', { p: u }); u = await head('وتزيد إلى المجلس كله', { seats: { mb: 3 } }, { seats: { mb: 2 } }); await step('وتراجعها لا يُرفض', 'undo', { p: u }); await T.set(`update wb_card_reqs set needed=null where id='mb'`, s => { s.card_reqs.find(r => r.id === 'mb').needed = null; });
  await T.set(`update wb_card_reqs set needed=5 where id='m2'`, s => { s.card_reqs.find(r => r.id === 'm2').needed = 5; }); u = await head('أربعة', { seats: { m2: 3 } }, { seats: { m2: 5 } }, { item: 'k2' }); await T.set(`update wb_councils set seat_count=4 where id='c6'`, s => { s.councils.find(x => x.id === 'c6').seat_count = 4; }); await step('صغر المجلس بعدها: التراجع يعيد ما كان', 'undo', { p: u });
  await T.set(`update wb_card_reqs set offer_on='${day(-2)}' where id='d0'`, s => { s.card_reqs.find(r => r.id === 'd0').offer_on = day(-2); }); u = await head('مقترح مضى يُبدل', { offers: { d0: null } }, { offers: { d0: day(-2) } }); await step('وتراجعه يعيد ما كان ولو مضى', 'undo', { p: u });
  const yes = await choose('اختير يوم', 'd0', N(50)); await head('فلا مقترح بعده', { offers: { d0: '2030-05-01' } }, { offers: { d0: day(-2) } }, { why: 'اختير يوم من قبل. حدّث الصفحة' }); await step('تراجع اليوم', 'undo', { p: yes.undo }); say('رأس البطاقة وتراجعه');

  await fromPhone(T, N);
}
/* خطوة يُنتظر رفضها بالنص نفسه هنا وهناك، مهما كان: النص يُقرأ من القاعدة */
async function both(T, msg, card, fn = 'office_send') {
  const a = fn === 'edit' ? ['k1', card, { partner: null }] : ['k1', 'mgr', U(900001), { id: 'k1', ...card }]; let why = null;
  try { await T.as(2, `select wb_card_${fn}(${a.map((_, i) => '$' + (i + 1)).join()})`, a.map(x => (typeof x === 'object' ? JSON.stringify(x) : x))); } catch (e) { why = e.message; }
  assert.ok(why, msg + ': لم يُرفض'); await T.step(msg, fn, fn === 'edit' ? { p_item: a[0], p_patch: a[1], p_seen: a[2] } : { p_item: a[0], p_person: a[1], p_key: a[2], p_card: a[3] }, { why });
}
/* جسم مخزن صفحة الجوال نفسه (put ثم begin) في القاعدة والمرآة، ثم يُقرأ العرض الحقيقي: المخزن نظيف ولا شيء في «لم يصل» */
async function fromPhone(T, N) {
  const { v119, step, q, today, day } = T, kinds = [['qm', 'members'], ['qd', 'dates', '2030-06-12'], ['qx', 'text'], ['qt', 'tick'], ['ql', 'list'], ['qa', 'date'], ...(v119 ? [['qp', 'place'], ['qo', 'docs'], ['qc', 'decision']] : [])];
  let n = 90; for (const [id, kind, offer] of kinds) { const row = { id, item_id: 'k1', kind, title: 'من الجوال ' + id, phase_id: null, council_id: null, sort_order: ++n, ...(v119 ? { offer_on: offer || null } : {}) }, ks = Object.keys(row), lit = (v) => (v == null ? 'null' : `'${v}'`); await T.set(`insert into wb_card_reqs(${ks.join()}) values(${ks.map(k => lit(row[k])).join()})`, s => { s.card_reqs.push({ needed: null, closed_at: null, ...row }); }); }
  let k = 5000, sendKey = 800000 + (v119 ? 0 : 5000);
  const phone = async (who) => {
    let raw = null; const st = createStore({ read: () => raw, write: (x) => { raw = x; return true; }, now: () => Date.now(), uuid: () => U(sendKey++) });
    const page = async () => ({ ok: true, person: who, today, until: '2030-12-31', cards: Object.values((await q('select wb_card_view($1) v', [who]))[0])[0] });
    st.adopt(await page()); const rq = (id) => st.page().cards.find(c => c.id === 'k1').reqs.find(r => r.id === id), own = (id) => rq(id).entries.filter(e => e.mine !== false && e.state !== 'withdrawn');
    const go = async (msg, skipped = []) => {
      const b = st.begin(['k1']); assert.ok(b, msg + ': لا شيء يُرسل'); const body = b.body.cards[0], r = await step('الجوال: ' + msg, 'office_send', { p_item: 'k1', p_person: who, p_key: b.key, p_card: body });
      assert.deepEqual(r.skipped, skipped, msg + ': المتروك'); st.landed(b.key, { ...await page(), skipped: r.skipped }); assert.deepEqual([st.rows('k1'), st.upd('k1'), st.unsent()], [{}, null, []], msg + ': المخزن نظيف'); if (!skipped.length) assert.deepEqual(st.lost(), [], msg + ': لا شيء لم يصل'); return body;
    };
    return { st, rq, own, go, put: (id, slot, patch) => st.put('k1', rq(id), slot, patch), refresh: async () => st.adopt(await page()) };
  };
  const a = await phone('mgr'), m1 = N(k++), d1 = N(k++), d2 = N(k++), l1 = N(k++);
  a.put('qm', m1, { name: 'اسم من الجوال', title: 'عضو', stage: 'agreed', ...(v119 ? { org: 'جهة الجوال' } : {}) }); a.put('qd', d1, { on: '2030-06-12', text: 'صباحاً', ...(v119 ? { offer: '2030-06-12' } : {}) }); a.put('qd', d2, { on: '2030-06-19' });
  a.put('qx', '', { text: 'نص' }); a.put('qt', '', {}); a.put('ql', l1, { name: 'جهة ج' }); a.put('ql', 'closed', { closed: true }); a.put('qa', '', { on: day(-1) });
  if (v119) { a.put('qp', '', { time: '7:00 مساءً', text: 'قاعة أ' }); a.put('qo', '', { text: 'مكتب أ', on: '2030-05-20' }); a.put('qc', '', { choice: 'accepted', on: day(-1), text: 'ملاحظة' }); }
  a.st.note('k1', 'done', 'جهّزنا القاعة'); a.st.note('k1', 'block', { block: 'yes', blocker: 'ننتظر خطاباً', ...(v119 ? { from: 'البلدية' } : { with: 'entity' }) }); await a.go('كل الأنواع');
  a.put('qm', m1, { stage: 'approached' }); await a.go('الجواب وحده'); a.put('qm', m1, { title: '' }); await a.go('مسح الصفة'); assert.equal(a.own('qm')[0].title ?? null, null);
  a.put('qd', d1, { text: '' }); await a.go('مسح وقت اليوم'); a.st.clear('k1', a.rq('qd'), d2); a.put('ql', 'closed', { closed: false }); await a.go('حذف يوم وفتح القائمة');
  a.st.clear('k1', a.rq('qx'), ''); await a.go('حذف النص'); assert.equal(a.own('qx').length, 0);
  if (!v119) { say118(T); return; }
  a.put('qm', m1, { org: '' }); await a.go('مسح الجهة'); assert.equal(a.own('qm')[0].org ?? null, null);
  a.put('qp', '', { time: '' }); await a.go('مسح الوقت وبقاء المكان'); assert.deepEqual([a.own('qp')[0].time ?? null, a.own('qp')[0].text], [null, 'قاعة أ']);
  a.put('qo', '', { on: '' }); await a.go('مسح يوم الوثائق'); assert.deepEqual([a.own('qo')[0].on ?? null, a.own('qo')[0].text], [null, 'مكتب أ']);
  a.put('qc', '', { choice: 'waiting' }); await a.go('القرار لم يصدر: بلا يوم'); assert.equal(a.own('qc')[0].on ?? null, null); a.put('qc', '', { choice: 'declined', on: today }); await a.go('ثم لم يُعتمد');
  /* المقترح: ما وافق عليه يبقى مربوطاً بما رآه ولو غيّره المكتب، وجواب جديد يربطه بالجديد */
  await step('المكتب يغيّر المقترح', 'edit', { p_item: 'k1', p_patch: { offers: { qd: '2030-06-26' } }, p_seen: { offers: { qd: '2030-06-12' } } }); await a.refresh();
  a.put('qd', d1, { text: 'الظهر' }); await a.go('الوقت وحده لا يغيّر ما رآه'); assert.equal(a.own('qd')[0].offer, '2030-06-12'); const d3 = N(k++); a.put('qd', d3, { on: '2030-06-26', offer: '2030-06-26' }); await a.go('ووافق على الجديد'); assert.equal(a.own('qd').find(e => e.id === d3).offer, '2030-06-26');
  /* «عدّله»: زميله يكتب جواباً مكان جوابه، ثم يعدّل الأول فيعود إليه */
  const b = await phone('help'), old = b.rq('qp').entries[0]; assert.equal(old.mine, false); b.put('qp', '', { time: old.time || '', text: 'قاعة ب' }); await b.go('زميله يعدّل المكان'); assert.deepEqual(b.rq('qp').entries.map(e => [e.text, e.mine]), [['قاعة ب', true]]);
  await a.refresh(); assert.equal(a.rq('qp').entries[0].mine, false); a.put('qp', '', { time: '8:00 مساءً', text: 'قاعة ب' }); await a.go('ويعيده الأول بوقت');
  await b.refresh(); b.put('qp', '', { time: '', text: 'قاعة ج', copy: true }); const copied = await b.go('«عدّله» ومسح وقت زميله'); assert.deepEqual([copied.entries[0].time, 'copy' in copied.entries[0], b.own('qp')[0].time ?? null, b.own('qp')[0].text], ['', false, null, 'قاعة ج']);
  /* أكده المكتب: لا يُكتب فوقه إلا بجواب جديد، والمعاد يُجاب ثانية */
  await step('أعاد المكتب القرار', 'decide', { p_rows: decideRows(a.rq('qc').entries.filter(e => e.state === 'recorded')), p_reason: 'أرفق المحضر' }); await a.refresh(); a.put('qc', '', { choice: 'declined', on: today, text: 'المحضر مرفق' }); await a.go('يجيب عن المعاد');
  ok('v6_119: ما ترسله صفحة الجوال من مخزنها، بالمسح والمقترح و«عدّله» والمعاد');
}
const say118 = () => ok('v6_118 وحدها: ما ترسله صفحة الجوال من مخزنها');

/* v6_120: أضف وأزل وأعد وغيّر الموعد، بأجوبتها ورفضها وتراجعها، وذاكرة البوابة معها */
async function head(T, N) {
  const { step, day, view, req } = T, ids = [N(9001), N(9002), N(9003), N(9004)], add = (msg, rows, o) => step(msg, 'req_add', { p_item: 'k2', p_rows: rows }, o), seen = (id, card) => { const r = T.s.card_reqs.find(x => x.id === id); return { title: r.title, offer_on: r.offer_on, needed: r.needed, council_id: r.council_id, phase_id: r.phase_id, entries: T.s.card_entries.filter(e => e.req_id === id && e.state !== 'withdrawn').map(e => e.id) }; };
  const two = [{ id: ids[0], kind: 'members', title: 'أعضاء مجلس الثلاثة', council: 'c3', needed: 3, gate: 'gw' }, { id: ids[1], kind: 'dates', title: 'موعد المجلس', offer: '2030-05-20', gate: 'gw' }], u = await add('اثنان معاً', two); await add('النداء المكرر', two); for (const [msg, i, over] of [['العنوان', 0, { title: 'عنوان آخر' }], ['العدد', 0, { needed: 2 }], ['البوابة', 0, { gate: '' }], ['اليوم', 1, { offer: '2030-05-21' }], ['النوع', 1, { kind: 'docs', offer: '' }]]) await add('تغيّر بعد رد ضائع: ' + msg, two.map((r, j) => (j === i ? { ...r, ...over } : r)), { why: STALE });
  for (const [msg, rows, why] of [['بعضها موجود', [two[0], { id: ids[2], kind: 'docs', title: 'وثائق' }], STALE], ['بوابة بطاقة أخرى', [{ id: ids[2], kind: 'docs', title: 'وثائق', gate: 'gp' }], 'هذه البوابة لم تعد في البطاقة. حدّث الصفحة'], ['المجلس مكرر', [{ id: ids[2], kind: 'members', title: 'قائمة ثانية', council: 'c3' }], 'لهذا المجلس قائمة في البطاقة'],
    ['عنوان مكرر', [{ id: ids[2], kind: 'docs', title: 'موعد المجلس' }], 'في البطاقة «موعد المجلس» من قبل'], ['عنوان قصير', [{ id: ids[2], kind: 'docs', title: 'و' }], 'اكتب العنوان'], ['يوم مضى', [{ id: ids[2], kind: 'dates', title: 'يوم', offer: day(-1) }], 'اليوم المقترح مضى. اختر يوماً قادماً'],
    ['سنة بعيدة', [{ id: ids[2], kind: 'dates', title: 'يوم', offer: '2036-01-01' }], 'راجع سنة اليوم المقترح'], ['مقاعد أكثر', [{ id: ids[2], kind: 'members', title: 'قائمة', needed: 31 }], 'عدد المقاعد بين 1 و30'], ['نوع غير معروف', [{ id: ids[2], kind: 'tick', title: 'علامة' }], 'نوع المطلوب غير معروف'], ['خمسة', Array.from({ length: 5 }, (_, i) => ({ id: N(9100 + i), kind: 'docs', title: 'وثيقة ' + i })), STALE]]) await add(msg, rows, { why });
  await step('تراجع الإضافة', 'undo', { p: u }); await step('ومرتين', 'undo', { p: u }, { why: 'لا شيء للتراجع عنه' }); await add('إعادتها بعد إزالتها', two, { why: STALE }); await step('وتعود من «ما أُزيل»', 'undo', { p: { kind: 'req_remove', req: ids[0] } }); await step('والثاني', 'undo', { p: { kind: 'req_remove', req: ids[1] } });
  await T.send('اسم في القائمة الجديدة', { entries: [{ req: ids[0], id: N(9201), name: 'اسم جديد تماماً' }] }, { person: 'help', item: 'k2' }); await step('كُتب فيه', 'undo', { p: u }, { why: 'كُتب فيه بعد إضافته، فلم نُزله' });
  await step('شاشة قديمة', 'req_remove', { p_req: ids[0], p_seen: { ...seen(ids[0]), entries: [] } }, { why: STALE }); const gone = await step('إزالة وفيها سطر', 'req_remove', { p_req: ids[0], p_seen: seen(ids[0]) }); await step('ليست على البطاقة', 'req_remove', { p_req: ids[0], p_seen: seen(ids[0]) }, { why: 'المطلوب غير موجود' });
  await add('المجلس في قائمة أخرى', [{ id: ids[3], kind: 'members', title: 'قائمة بديلة', council: 'c3' }]); await step('فلا تعود الأولى', 'undo', { p: gone }, { why: 'لهذا المجلس قائمة في البطاقة' }); await step('تُزال البديلة', 'req_remove', { p_req: ids[3], p_seen: seen(ids[3]) }); await step('وتعود الأولى', 'undo', { p: gone });
  /* «غيّر الموعد»: البوابة من أيام المجالس الباقية، ثم تراجع */
  await T.send('يوم لكل موعد', { entries: [{ req: ids[1], id: N(9301), on: '2030-05-20' }, { req: 'w2', id: N(9302), on: '2030-05-25' }] }, { person: 'help', item: 'k2' });
  const chosen = async (q) => step('اختيار يوم ' + q, 'dates', { p_req: q, p_seen: daysSeen(daysPanel(view('k2'), req(q, 'k2'), '')), p_pick: daysPanel(view('k2'), req(q, 'k2'), '').options[0].id, p_reason: 'لم يُختر' });
  const first = await chosen(ids[1]); await chosen('w2'); await step('لا يُزال وفيه يوم', 'req_remove', { p_req: ids[1], p_seen: seen(ids[1]) }, { why: 'اختير يوم لهذا الموعد. غيّر الموعد أولاً، ثم أزله' });
  const open = (q, e, offer = null, o) => step('غيّر الموعد ' + q, 'reopen', { p_req: q, p_entry: e, p_offer: offer }, o); await open('w2', N(9302), day(-1), { why: 'اليوم المقترح مضى. اختر يوماً قادماً' }); await open('w2', N(9301), null, { why: STALE });
  const a = await open('w2', N(9302), '2030-05-28'), b = await open(ids[1], N(9301)); await step('تراجع الثاني', 'undo', { p: b.undo }); await step('وتراجع الأول', 'undo', { p: a.undo }); await step('ومرتين', 'undo', { p: a.undo }, { why: 'تغيّر الموعد بعد فعلك' });
  const old = await open('w2', N(9302)); await step('الأقدم أولاً: تراجع اختيار الأول', 'undo', { p: first.undo }); await step('ثم تراجع «غيّر الموعد»', 'undo', { p: old.undo }); assert.equal(T.s.project_phases.find(g => g.id === 'gw').end_date, '2030-05-25'); await chosen(ids[1]);
  const c = await open('w2', N(9302)); await T.send('أجاب من جديد', { entries: [{ req: 'w2', id: N(9303), on: '2030-05-29' }] }, { person: 'help', item: 'k2' }); await step('بعد جواب جديد', 'undo', { p: c.undo }, { why: 'تغيّر الموعد بعد فعلك' });
  /* البوابة بيد غيرنا أو مغلقة: تبقى */
  await T.set(`update wb_project_phases set end_date='2030-05-30' where id='gw'`, (s) => { s.project_phases.find(g => g.id === 'gw').end_date = '2030-05-30'; }); const d = await open(ids[1], N(9301)); assert.equal(d.gate, 'kept'); await step('وتراجعه', 'undo', { p: d.undo });
  await T.set(`update wb_project_phases set status='completed',progress=100 where id='gw'`, (s) => { Object.assign(s.project_phases.find(g => g.id === 'gw'), { status: 'completed', progress: 100, done_on: T.today }); }); const z = await open(ids[1], N(9301)); assert.equal(z.gate, 'kept'); await step('وتراجعه', 'undo', { p: z.undo });
  ok('v6_120: أضف وأزل وأعد وغيّر الموعد');
  /* طلب التعديل ورده */
  await T.set(`insert into wb_asks(id,item_id,person_id,send_key,text) values('as1','k2','mgr','${N(9401)}','غيّروا الاسم')`, (s) => s.card_asks.push({ id: 'as1', item_id: 'k2', person_id: 'mgr', channel: 'link', send_key: N(9401), at: new Date().toISOString(), text: 'غيّروا الاسم', reply: null, reply_by: null, reply_at: null }));
  const reply = (msg, text, o) => step(msg, 'ask_reply', { p_ask: 'as1', p_text: text }, o), asks = async () => { const pick = (a) => [a.id, a.text, a.reply, a.reply_by, !!a.reply_at]; assert.deepEqual(T.s.card_asks.map(pick), (await T.q('select * from wb_asks')).map(pick)); };
  const r1 = await reply('رد', ' غيّرناه '); await asks(); const r2 = await reply('ورد ثان', 'ثم عدّلناه'); await reply('رد فارغ', ' ', { why: 'اكتب الرد' }); await reply('زميل', 'رد', { u: 1, why: 'رد زميلك على هذا الطلب. حدّث الصفحة' }); await step('تراجع قديم', 'undo', { p: r1 }, { why: 'تغيّر الرد بعدك' });
  await step('تراجع الثاني', 'undo', { p: r2 }); await asks(); await step('وتراجع الأول', 'undo', { p: r1 }); await asks(); await step('ومرتين', 'undo', { p: r1 }, { why: 'تغيّر الرد بعدك' }); await step('بلا طلب', 'ask_reply', { p_ask: 'zz', p_text: 'رد' }, { why: 'الطلب غير موجود' });
  ok('v6_120: طلب التعديل ورده وتراجعه');
}

if (!process.env.CARD_ONLY120) { await run(true); await run(false); }
await run(true, true); { const T = await twin(true, true); await head(T, (n) => `77777777-0000-4000-8000-${String(n).padStart(12, '0')}`); }
ok('المرآة المحلية = القاعدة، على v6_120 وعلى v6_119 وعلى v6_118 وحدها');
