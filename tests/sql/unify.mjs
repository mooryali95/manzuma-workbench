/* «وحّد» في القاعدة (v6_120، PGlite): المعاينة والتوحيد والتراجع والحراسة والإشارات والمرآة المحلية. أسماء مخترعة وحدها.
   PGLITE_ROOT=… node tests/sql/unify.mjs      UNIFY_BREAK=<اسم> يفسد سطراً من الترحيل ولا بد أن يفشل الفحص (UNIFY_BREAK=list للأسماء) */
import { cardDb, no, SQL119, text, VERIFY, ROLLBACK } from './fixtures/card-db.mjs';
import { assert, broken120, build, fresh, ME, ok, ROLLBACK120, SQL120, VERIFY120 } from './fixtures/unify-db.mjs';
import { runUnify } from '../../js/work-merge-local.js';
import { LANES } from '../../js/council-board-model.js';

const BREAKS = {
  seal: ['IF md5(p::text) IS DISTINCT FROM p_seal THEN', 'IF false THEN'],
  answers: ["IF FOUND THEN RAISE EXCEPTION 'اختر قيمة «%»', m; END IF;", ''],
  unknown: ["IF EXISTS (SELECT 1 FROM jsonb_object_keys(pick) q(key) WHERE NOT asks", "IF false AND EXISTS (SELECT 1 FROM jsonb_object_keys(pick) q(key) WHERE NOT asks"],
  owner: ["IF public.wb_current_role() IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'التوحيد للمالك وحده'", "IF false THEN RAISE EXCEPTION 'التوحيد للمالك وحده'"],
  guard: ["IF ks IS NOT NULL AND (NOT ks <@ '{entity_id,parent_id,parent_item_id,portfolio_override_id}' OR TG_TABLE_NAME <> 'wb_items') THEN", 'IF false THEN'],
  guard_set: ["IF NEW.unified_into IS NOT NULL THEN RAISE EXCEPTION 'التوحيد من زره وحده'", "IF false THEN RAISE EXCEPTION 'التوحيد من زره وحده'"],
  guard_trash: ["IF TG_OP = 'UPDATE' AND NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN", 'IF false THEN'],
  guard_delete: ["m := wb_unify_said(TG_TABLE_NAME, OLD.id); IF m IS NOT NULL THEN RAISE EXCEPTION '%', m USING ERRCODE = '23503', HINT = 'unified'; END IF;", ''],
  still: ["keep := row_ IS NULL OR EXISTS (SELECT 1 FROM jsonb_each(e -> 'now') c WHERE row_ -> c.key IS DISTINCT FROM c.value)", 'keep := row_ IS NULL'],
  order: ["IF m IS NOT NULL THEN RAISE EXCEPTION 'وُحّد «%» بعد ذلك. تراجع عن الأحدث أولاً', m; END IF;", ''],
  chain: ["OR (e ->> 't' = 'wb_decisions' AND e -> 'k' ->> 'id' = ANY (held))", ''],
  used_phase: ["EXISTS (SELECT 1 FROM wb_card_reqs q WHERE q.phase_id = e -> 'k' ->> 'id')", 'false'],
  stamp: ["IF coalesce(current_setting('wb.unify_ctx', true), '') <> '1' OR current_user IN ('authenticated', 'anon') THEN", "IF coalesce(current_setting('wb.unify_ctx', true), '') <> '1' THEN"],
  ctx_off: ["IF p_t = 'wb_decisions' THEN PERFORM set_config('wb.unify_ctx', '', true); END IF;", ''],
  stamps_kept: ["stamps constant text[] := '{contracted_at,contracted_by,orbit_stage_at,orbit_decision_at,follow_prev_id}'", "stamps constant text[] := '{}'"],
  readers: ["|| CASE WHEN t.follow_work AND t.follow_council_id IS DISTINCT FROM y THEN '{\"follow_work\":false}' ELSE '{}'::jsonb END, 'tasks');", ", 'tasks');"],
  money_both: ["IF (fa ->> 'has')::boolean AND (fb ->> 'has')::boolean THEN", 'IF false THEN'],
  money_order: ['J := J || f3 || f2 || f1;', 'J := J || f1 || f2 || f3;'],
  ref_tasks: ["('wb_tasks', 'forward', 'link_id', 'link_id, link_level'), ", ''],
  ref_members: ["('wb_item_members', 'refuse', 'item_id', 'item_id'), ", ''],
  ref_here: ['CONTINUE WHEN here;', ''],
  lock_first: ['BEFORE INSERT OR UPDATE OF %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.wb_unify_ref', 'BEFORE INSERT ON public.%2$I FOR EACH ROW EXECUTE FUNCTION public.wb_unify_ref'],
  rule: ['"plan_lane","plan_lane_batch",', '"plan_lane",'],
  hidden_name: ['SELECT CASE WHEN wb_can_read() AND wb_home_allowed(w, false) THEN w.name', 'SELECT CASE WHEN wb_can_read() THEN w.name'], no_role: ['SELECT CASE WHEN wb_can_read() AND wb_home_allowed(w, false) THEN w.name', 'SELECT CASE WHEN wb_home_allowed(w, false) THEN w.name'],
  brand_name: ["افتح السجل الموحد', CASE WHEN wb_can_read() THEN wb_unify_name('brand', id_) ELSE 'سجل لا تصل إليه' END", "افتح السجل الموحد', wb_unify_name('brand', id_)"],
  guard_place: ["'{entity_id,parent_id,parent_item_id,portfolio_override_id}' OR TG_TABLE_NAME", "'{entity_id}' OR TG_TABLE_NAME"],
  trash_concept: ['WHERE c.deleted_at IS NOT NULL GROUP BY', 'WHERE false GROUP BY'],
  one_cell: [`'{"brand_id":null}', 'brand');`, `jsonb_build_object('brand_id', NULL, 'ref_code', CASE WHEN 'ref_code' = ANY (use) THEN NULL ELSE a.ref_code END), 'brand');`],
  dead: ["OR wb_unify_dead(e -> 'was', e -> 'now');", ';'],
  later_brand: [" OR c -> 'was' ->> 'brand_id' = u.brand_a)", ')'],
  clash_name: ["IF con = 'uq_wb_items_brand_entity' THEN", 'IF false THEN'],
  lost_phase: ["IF was ->> 'phase_id' IS NOT NULL AND NOT EXISTS", "IF false AND NOT EXISTS"],
  split_phase: ["AND NOT EXISTS (SELECT 1 FROM wb_project_phases p WHERE p.id = t.phase_id AND p.item_id = t.link_id)\n", 'AND false\n'],
  dead_place: ['  IF was <> row_ THEN', '  IF false THEN'],
};
const SQL = broken120(BREAKS), only = (process.env.UNIFY_ONLY || '').split(',').filter(Boolean);
let bad = 0;      // كل الأجزاء تُفحص، ثم يفشل إن فشل واحد
const part = async (name, f) => { if (only.length && !only.includes(name)) return; const T = await fresh();
  try { await f(T); ok(name); } catch (e) { bad++; console.error('✗', name, e.code || '', e.hint || '', String(e.message).slice(0, 1500), String(e.where || '').slice(0, 300), String(e.stack).split('\n').filter(l => /tests\/sql\//.test(l)).slice(0, 3).join('\n')); } await T.db.close().catch(() => {}); };
const clean = (d) => d.filter(l => !/^wb_grant_log\/|^(wb_risks|wb_item_finance)\/[^.]*\.updated_by/.test(l));      // أثر يكتبه الزناد لنفسه
const cols = (d) => d.map(l => l.replace(/: .*/, '')).sort();

/* ─── S1 التطبيق ─── */
if (!only.length || only.includes('S1')) {
  const T = await cardDb();
  await no(T.db.exec(SQL), /شغّل v6_119 أولاً/); await T.db.exec('rollback');
  await T.db.exec(SQL119); await T.db.exec(SQL); await T.db.exec(SQL);
  const all = async (m) => { const r = (await T.q(VERIFY120))[0]; assert.deepEqual(Object.entries(r).filter(([, v]) => v !== true), [], 'تحقق v6_120 ' + m); };
  await all('مرتين'); await T.verify('بعد v6_120');
  assert.equal(SQL120.slice(SQL120.lastIndexOf('SELECT\n  (SELECT count(*)')).trim(), VERIFY120.slice(VERIFY120.indexOf('SELECT\n')).trim(), 'جدول التحقق في الترحيل هو ملف التحقق نفسه');
  const def = await T.val(`select pg_get_functiondef('wb_decisions_stamp()'::regprocedure)`); assert.match(def, /unify_ctx/);
  await T.db.exec(ROLLBACK120); await T.verify('بعد تراجع v6_120'); assert.doesNotMatch(await T.val(`select pg_get_functiondef('wb_decisions_stamp()'::regprocedure)`), /unify_ctx/);
  assert.equal(await T.val(`select to_regclass('wb_asks')::text`), null); assert.equal(await T.val(`select count(*)::int from pg_proc where proname like 'wb\\_unify%' or proname like 'wb\\_card\\_%\\_119'`), 0);
  await no(T.db.exec(ROLLBACK120), /غير مطبّق/); await T.db.exec('rollback');
  await T.db.exec(SQL); await all('بعد تراجع وإعادة'); await T.db.exec(`insert into wb_items(id,name,entity_type,parent_id,card_type) values('kx','بطاقة','مشروع','ca','project'); insert into wb_asks(item_id,send_key,text) values('kx','${ME(1)}','نص طلب')`); await T.db.exec(ROLLBACK120); await T.verify('والجدول باقٍ'); assert.equal(await T.val('select text from wb_asks'), 'نص طلب', 'كلام الناس لا يُمحى'); await T.db.exec(SQL); await all('وإعادة بعده'); assert.equal(await T.val('select count(*)::int from wb_asks'), 1); await T.db.exec('delete from wb_asks'); await T.db.exec(ROLLBACK120); await T.db.exec(ROLLBACK); await T.db.close(); ok('S1 التطبيق والتكرار والتراجع، وتحقق v6_119 معه');
}
await build(SQL);

/* ─── S2 الصلاحيات ─── */
await part('S2', async (T) => {
  const calls = [['wb_unify_state'], ['wb_unify_preview', 'old', 'plan', {}], ['wb_unify_do', 'old', 'plan', {}, {}, 'x'], ['wb_unify_undo', 'old', ME(1)], ['wb_unify_not', 'old', 'plan', true], ['wb_unify_mark', []]];
  for (const n of [2, 3, 4]) for (const [fn, ...a] of calls) await no(T.call(fn, n, ...a), /42501 .*التوحيد للمالك وحده/);
  for (const [fn, ...a] of calls) await no(T.call(fn, 0, ...a), /42501/);
  await T.db.exec('set role anon'); for (const fn of ['wb_unify_state()', `wb_unify_said('wb_items','old')`]) await no(T.q('select ' + fn), /42501/); await T.db.exec('reset role');
  for (const fn of [`wb_unify_plan('old','plan','{}')`, `wb_unify_put('[]','wb_items','{}','{}','')`, `wb_unify_lock('old','plan',false,false)`, `wb_unify_money('old')`, `wb_unify_name('person','r1')`]) await no(T.as(1, 'select ' + fn), /42501/);
  for (const n of [1, 0]) { await no(T.as(n, 'select count(*) from wb_unify'), /42501/); await no(T.as(n, `insert into wb_unify(a,b,state) values('a','b','not')`), /42501/); }
});

/* ─── S3 كل سطر من القاعدة A7: القاعدة كلها قبل وبعد ─── */
const BASE = ['wb_annual_targets/at1.item_id', 'wb_decisions/d1.item_id', 'wb_decisions/d2.item_id', 'wb_fin_snapshot/old -', 'wb_fin_snapshot/plan +', 'wb_finance_links/old -', 'wb_finance_links/plan.ruya_project_id', 'wb_finance_links/plan.status', 'wb_grants/1.scope_id', 'wb_grants/4.scope_id',
  'wb_item_finance/old -', 'wb_item_finance/plan +', 'wb_item_links/l1.deleted_at', 'wb_item_links/l3.item_id', 'wb_item_links/l4.deleted_at', 'wb_item_links/l5.target_council_id', 'wb_item_links/l5.target_id', `wb_item_members/old/${ME(4)} -`, `wb_item_members/plan/${ME(3)}.role`, `wb_item_members/plan/${ME(4)} +`,
  'wb_items/ch.parent_item_id', ...['archived_at', 'archived_batch', 'archived_by', 'archived_prev_status', 'brand_id', 'ref_code', 'status', 'unified_into'].map(c => 'wb_items/old.' + c),
  ...['description', 'entity_id', 'orbit_decision', 'orbit_decision_at', 'orbit_stage', 'orbit_stage_at', 'ref_code', 'tags', 'team_ids', 'workshop_id'].map(c => 'wb_items/plan.' + c), 'wb_mi_meetings/mi1.item_id', 'wb_risks/rk.item_id',
  'wb_tasks/k1.link_id', 'wb_tasks/k1.phase_id', 'wb_tasks/k2.link_id', 'wb_tasks/k3.follow_work', 'wb_tasks/k3.link_id', 'wb_tasks/k4.link_id'];
const PICKED = ['client_status', 'contracted_at', 'contracted_by', 'entity_type', 'name', 'orbit_owner', 'owner', 'responsible_id'].map(c => 'wb_items/plan.' + c);
const BRAND = ['wb_brand_orgs/bo1.deleted_at', 'wb_brand_orgs/bo3.brand_id', 'wb_brand_stages/bg1.brand_id', 'wb_brands/bp.vision', ...['archived_at', 'archived_batch', 'archived_by', 'archived_prev_status', 'status', 'unified_into'].map(c => 'wb_brands/bs.' + c), 'wb_councils/cb1.brand_id', 'wb_items/bw.brand_id', 'wb_tasks/kb.link_id'];
const BRAND_PICKED = ['wb_brand_orgs/bo2.relation_kind', 'wb_brands/bp.audience', 'wb_brands/bp.name', 'wb_brands/bp.owner_individual_id'];
for (const [name, opts, all, want] of [['S3 بلا خيار، وقيم الخطة', {}, 'plan', BASE], ['S3 بالمراحل، وقيم القديم', { phases: true }, 'old', [...BASE.filter(c => c !== 'wb_tasks/k1.phase_id'), ...PICKED, 'wb_project_phases/ph1.item_id', 'wb_project_phases/ph2.item_id']],
  ['S3 بالبراند، وقيم القديم', { brand: true }, 'old', [...BASE, ...PICKED, ...BRAND, ...BRAND_PICKED]], ['S8 بالبراند، وقيم الخطة', { brand: true }, 'plan', [...BASE, ...BRAND]]])
  await part(name, async (T) => {
    const a = await T.all(), r = await T.unify(opts, all); assert.equal(r.ok, true);
    const b = await T.all(); assert.deepEqual(cols(clean(T.diff(a, b))), [...want].sort());
    const p = b.wb_items.plan, o = b.wb_items.old;
    assert.deepEqual([o.status, o.archived_batch, o.unified_into, o.brand_id, o.entity_id], ['archived', 'unify-' + r.run, 'plan', null, 'e1']);
    assert.deepEqual([p.orbit_stage_at.slice(0, 10), p.orbit_decision_at.slice(0, 10), p.tags], ['2026-02-01', '2026-03-01', ['ب', 'ج', 'أ']]);
    if (all === 'old') assert.deepEqual([p.client_status, p.entity_type, p.contracted_at.slice(0, 10), p.contracted_by, p.responsible_id, p.orbit_owner, p.owner], ['contracted', 'مشروع', '2026-01-15', 'u1@x', 'r1', 'مسؤول قديم', 'مسؤول قديم']);
    assert.deepEqual([b.wb_tasks.k4.follow_council_id, b.wb_tasks.k3.follow_council_id, b.wb_tasks.kp.follow_work], ['b', 'a', true]);
    assert.equal(b.wb_item_finance.plan.budget, 1000); assert.equal(b.wb_risks.rk.red_since, a.wb_risks.rk.red_since);
    /* S9 تراجع بلا تغيير لاحق: القاعدة كما كانت */
    const u = await T.back(r.run); assert.deepEqual(u, { ok: true, kept: [] });
    assert.deepEqual(clean(T.diff(a, await T.all())), []); await no(T.back(r.run), /stale تراجعت عنه من قبل/);
    assert.equal(await T.val(`select state from wb_unify where id='${r.run}'`), 'undone');
  });
await part('S3b لكل عمود قاعدة، والمسارات كما في الواجهة', async (T) => {
  const rules = await T.val('select wb_unify_rules()');
  for (const t of ['wb_items', 'wb_brands']) { const has = (await T.q(`select column_name c from information_schema.columns where table_name=$1 order by 1`, [t])).map(r => r.c), known = Object.values(rules[t]).flat(); assert.equal(new Set(known).size, known.length); assert.deepEqual([...new Set(['planner_project_id', ...has])].sort(), known.sort(), t); }
  for (const l of LANES) assert.equal(await T.val('select wb_unify_planned($1)', [JSON.stringify({ plan_lane: l.key })]), true, l.key);
  assert.equal(await T.val(`select wb_unify_planned('{"plan_lane":"other","import_batch":"x"}')`), false);
});

/* ─── S4 الرفض بنصه ─── */
await part('S4', async (T) => {
  const X = T.db, stop = async (re, sql = '', undo = '', a = 'old', b = 'plan', o = {}) => { if (sql) await X.exec(sql); const p = await T.preview(o, a, b); assert.match(p.stop.join(' | '), re); await no(T.call('wb_unify_do', 1, a, b, o, {}, p.seal), re); if (undo) await X.exec(undo); };
  await stop(/أحد العملين لم يعد موجوداً/, '', '', 'old', 'old'); await stop(/أحد العملين لم يعد موجوداً/, '', '', 'nope', 'plan');
  await stop(/أحد العملين/, `update wb_items set deleted_at=now() where id='old'`, `update wb_items set deleted_at=null where id='old'`);
  await stop(/«ملكة الباحث · الخطة» مؤرشف. استرجعه أولاً/, `update wb_items set status='archived',archived_at=now() where id='plan'`, `update wb_items set status='active',archived_at=null where id='plan'`);
  await stop(/«عمل لا علاقة له» ليس من أعمال الخطة/, '', '', 'old', 'zz'); await stop(/«بطاقة ثانية» من أعمال الخطة، فلا يُوحَّد في غيره/, '', '', 'card2', 'plan');
  await stop(/تخرّج «ملكة الباحث» إلى كيان/, `update wb_orgs set born_from_item_id='old' where id='ob'`, `update wb_orgs set born_from_item_id=null where id='ob'`);
  await stop(/للعملين بيانات مالية/, `update wb_finance_links set status='linked',ruya_project_id='aaaaaaaa-0000-4000-8000-000000000002' where item_id='plan'`, `update wb_finance_links set status='no_finance',ruya_project_id=null where item_id='plan'`);
  await stop(/للعملين بيانات مالية/, `insert into wb_item_finance(item_id,kpi_name) values('plan','مؤشر')`, `delete from wb_item_finance where item_id='plan'`);
  await X.exec(`alter table wb_proposals add column record_id text`);
  await stop(/على «ملكة الباحث» مقترح تعديل ينتظر اعتمادك/, `insert into wb_proposals(id,op,table_name,record_id) values('pr','update','items','old')`, `update wb_proposals set status='approved'`); await stop(/على «ملكة الباحث · الخطة» مقترح/, `update wb_proposals set status='pending',record_id='plan'`, `delete from wb_proposals`);
  await X.exec(`insert into wb_ruya_change_orders(id,item_id,ruya_project_id,status,as_of) values('bbbbbbbb-0000-4000-8000-000000000001','old','aaaaaaaa-0000-4000-8000-000000000001','pending',now())`);
  await stop(/على «ملكة الباحث» قرار ينتظر وصوله إلى «رؤية»/, `insert into wb_decisions(id,item_id,council_id,outcome,ruya_change_order_id,change_verdict) values('dx','old','a','اعتماد أمر','bbbbbbbb-0000-4000-8000-000000000001','approved')`, `delete from wb_decisions where id='dx'`);
  await stop(/للبراند «براند الخطة» عمل آخر لهذه الجهة: «ثالث»/, `insert into wb_items(id,name,entity_type,parent_id,brand_id,entity_id) values('th','ثالث','مبادرة','ca','bp','e1')`, `delete from wb_items where id='th'`);
  await stop(/أعمال تحت «ملكة الباحث» ستبقى بلا محفظة/, `update wb_items set parent_id=null where id='ch'`, `update wb_items set parent_id='ca' where id='ch'`);
  /* البراند: السبب معه، ويُرفض بالخيار وحده */
  await X.exec(`insert into wb_items(id,name,entity_type,parent_id,brand_id,card_type) values('cb','بطاقة القديم','مبادرة','ca','bs','brand')`);
  let p = await T.preview({}); assert.deepEqual([p.stop, p.brand.ok, p.brand.why], [[], false, 'للبراند «براند قديم» بطاقة أخرى في الخطة']); await stop(/بطاقة أخرى في الخطة/, '', `delete from wb_items where id='cb'`, 'old', 'plan', { brand: true });
  await X.exec(`insert into wb_items(id,name,entity_type,parent_id,brand_id,entity_id) values('th','ثالث','مبادرة','ca','bp','e2')`); p = await T.preview({}); assert.match(p.brand.why, /في البراندين عملان للجهة نفسها: «عمل آخر للبراند القديم» و«ثالث»/); await X.exec(`delete from wb_items where id='th'`);
  /* ما وُحّد من قبل */
  const r = await T.unify({}); assert.match((await T.preview()).stop[0], /وُحّد «ملكة الباحث» من قبل/); await stop(/وُحّد «ملكة الباحث» من قبل/, '', '', 'zz', 'old');
  await X.exec(`update wb_items set card_type=null,import_batch=null where id='plan'`); await stop(/وُحّد فيه «ملكة الباحث» من قبل. تراجع عن ذلك أولاً/, '', '', 'plan', 'card2'); assert.ok(r.ok);
});

/* ─── S5 S6 الختم والأجوبة ─── */
await part('S5', async (T) => {
  const go = async (p, pick = null, opts = {}) => T.call('wb_unify_do', 1, 'old', 'plan', opts, pick || T.answers(p), p.seal), a = await T.all(); let p = await T.preview();
  await T.db.exec(`update wb_items set description='آخر' where id='old'`); await no(go(p), /stale تغيّر شيء بعد المعاينة/); await T.db.exec(`update wb_items set description='وصف القديم' where id='old'`);
  await T.db.exec(`update wb_tasks set link_id='zz' where id='k2'; update wb_tasks set link_id='old' where id='kz'`); const q = await T.preview(); assert.deepEqual(q.move, p.move.map(m => (m.key === 'tasks' ? { ...m, own: 3 } : m))); await no(go(p), /stale/);
  await T.db.exec(`update wb_tasks set link_id='old' where id='k2'; update wb_tasks set link_id='zz' where id='kz'`);
  await no(go(p, null, { brand: true }), /stale/); assert.deepEqual(T.diff(a, await T.all()), []); p = await T.preview();
  await no(go(p, {}), /اختر قيمة «الاسم»/); await no(go(p, { ...T.answers(p), responsible: 'x' }), /اختر قيمة «المسؤول»/); await no(go(p, { ...T.answers(p), zzz: 'old' }), /stale في الأجوبة سؤال غير معروف/); await no(go(p, { ...T.answers(p), description: 'old' }), /سؤال غير معروف/);
  assert.deepEqual(T.diff(a, await T.all()), []);
  const r = await go(p), two = await T.call('wb_unify_do', 1, 'old', 'plan', {}, {}, 'x'); assert.deepEqual(two, { ok: true, again: true, run: r.run });      // ضاع الرد
});
await part('S6 مسؤول باسم مكتوب وحده، وP بلا مسؤول', async (T) => {
  await T.db.exec(`update wb_items set responsible_id=null,orbit_owner=null,owner='  اسم مكتوب ' where id='old'`); let r = await T.unify({}, 'plan', { responsible: 'old' }), p = await T.row('wb_items', 'plan'); assert.deepEqual([p.responsible_id, p.orbit_owner, p.owner], [null, 'اسم مكتوب', 'اسم مكتوب']); await T.back(r.run);
  await T.db.exec(`update wb_items set responsible_id=null,orbit_owner=null,owner=null where id='plan'`); const v = await T.preview(); assert.ok(v.fill.some(f => f.key === 'responsible' && f.value === 'اسم مكتوب'));
});

/* ─── S7 المالية ─── */
await part('S7', async (T) => {
  await T.db.exec(`delete from wb_fin_snapshot; delete from wb_finance_links; update wb_item_finance set value_kind='level',value_level='high' where item_id='old'; insert into wb_item_finance(item_id) values('plan'); insert into wb_finance_links(item_id,ruya_project_id,status) values('plan','aaaaaaaa-0000-4000-8000-000000000009','suggested')`);
  const a = await T.all(), r = await T.unify({}); assert.equal((await T.row('wb_item_finance', 'plan', 'item_id')).value_level, 'high'); assert.equal(await T.row('wb_finance_links', 'plan', 'item_id'), undefined);
  await T.back(r.run); assert.deepEqual(clean(T.diff(a, await T.all())), []);      // السطر الفارغ والاقتراح عادا
  await T.db.exec(`update wb_item_finance set budget=null,spent=null,value_kind=null,value_level=null where item_id='old'; update wb_item_finance set budget=5 where item_id='plan'`); const p = await T.preview(); assert.ok(!p.move.some(m => m.key === 'finance')); await T.unify({}); assert.equal((await T.row('wb_item_finance', 'plan', 'item_id')).budget, 5);
});
await part('S8 البراند بلا خيار وبلا براند في الخطة', async (T) => {
  await T.db.exec(`update wb_items set brand_id=null where id='plan'`); const a = await T.all(), p = await T.preview({ brand: true }); assert.equal(p.brand, null); assert.ok(p.fill.some(f => f.key === 'brand')); const r = await T.unify({}); assert.deepEqual([(await T.row('wb_items', 'plan')).brand_id, (await T.row('wb_brands', 'bs')).status], ['bs', 'active']); await T.back(r.run); assert.deepEqual(clean(T.diff(a, await T.all())), []);
});
await part('S9 عمل مؤرشف من قبل في دفعة يعود إليها', async (T) => {
  await T.db.exec(`update wb_items set status='archived',archived_at='2026-06-01',archived_batch='b-9',archived_prev_status='paused' where id='old'`); const a = await T.all(), r = await T.unify({}); assert.equal((await T.row('wb_items', 'old')).archived_prev_status, 'paused'); await T.back(r.run); assert.deepEqual(clean(T.diff(a, await T.all())), []);
});

/* ─── S10 تراجع بعد تغييرات لاحقة ─── */
await part('S10', async (T) => {
  const r = await T.unify({ phases: true }, 'old');
  await T.db.exec(`update wb_items set name='اسم جديد' where id='plan'; update wb_tasks set link_id='zz' where id='k2'; delete from wb_tasks where id='k4'; insert into wb_tasks(id,owner_id,title,link_level,link_id) values('new','${ME(1)}','جديدة','item','plan'); update wb_tasks set title='عنوان جديد' where id='k1';
    insert into wb_decisions(id,item_id,council_id,outcome,supersedes_id) values('d3','plan','a2','تصحيح لاحق','d2'); insert into wb_card_reqs(id,item_id,kind,title,phase_id) values('q9','plan','text','يستعمل المرحلة','ph1')`);
  const u = await T.back(r.run); assert.deepEqual(u, { ok: true, kept: [{ what: 'decisions', n: 2 }, { what: 'name', n: 1 }, { what: 'phases', n: 1 }, { what: 'task_phases', n: 1 }, { what: 'tasks', n: 2 }] });
  const b = await T.all(); assert.deepEqual([b.wb_items.plan.name, b.wb_items.plan.responsible_id, b.wb_tasks.k2.link_id, b.wb_tasks.k1.link_id, b.wb_tasks.k1.title, b.wb_tasks.k1.phase_id, b.wb_tasks.new.link_id, b.wb_decisions.d1.item_id, b.wb_decisions.d2.item_id, b.wb_project_phases.ph1.item_id, b.wb_project_phases.ph2.item_id, b.wb_items.old.status, b.wb_items.old.unified_into, b.wb_finance_links.old.status],
    ['اسم جديد', 'r2', 'zz', 'old', 'عنوان جديد', null, 'plan', 'plan', 'plan', 'plan', 'old', 'active', null, 'linked']);
});

/* ─── S11 ترتيب التراجع ─── */
await part('S11 قديمان في باقٍ واحد', async (T) => {
  await T.db.exec(`update wb_items set tags='{هـ}',description='وصف آخر',follow_council_id='a' where id='zz'`); const a = await T.all(), r1 = await T.unify({}, 'old'), r2 = await T.unify({}, 'old', {}, 'zz', 'plan');
  await no(T.back(r1.run), /وُحّد «عمل لا علاقة له» بعد ذلك. تراجع عن الأحدث أولاً/); await T.back(r2.run, 'zz'); await T.back(r1.run); assert.deepEqual(clean(T.diff(a, await T.all())), []);
});
await part('S11 براندان في براند واحد، ومفتاح أُخذ', async (T) => {
  await T.db.exec(`insert into wb_items(id,name,entity_type,parent_id,brand_id) values('o2','قديم ثان','مبادرة','ca','bz'); update wb_items set brand_id='bp',entity_id='e3' where id='card2'`); const a = await T.all();
  const r1 = await T.unify({ brand: true }, 'old'), r2 = await T.unify({ brand: true }, 'old', {}, 'o2', 'card2'); await no(T.back(r1.run), /وُحّد «قديم ثان» بعد ذلك/); await T.back(r2.run, 'o2'); await T.back(r1.run); assert.deepEqual(clean(T.diff(a, await T.all())), []);
  const r = await T.unify({}); await T.db.exec(`insert into wb_items(id,name,entity_type,parent_id,ref_code) values('tk','أخذ الرمز','مبادرة','ca','free')`); await T.db.exec(`update wb_items set ref_code=null where id='plan'; update wb_items set ref_code='OLD-1' where id='tk'`); await no(T.back(r.run), /استُعمل «OLD-1» في عمل آخر بعد التوحيد/);
});

/* ─── ما حُذف أو دُمج أو وُحّد بين التوحيد والتراجع ─── */
const kept = (u) => Object.fromEntries(u.kept.map(k => [k.what, k.n]));
await part('S11ب براند حُذف نهائياً: الرمز يعود', async (T) => {
  const r = await T.unify({}); await T.db.exec(`delete from wb_items where id='bw'; update wb_councils set brand_id=null where brand_id='bs'; update wb_brands set deleted_at=now()-interval '100 days' where id='bs'`); await T.as(0, 'select wb_purge_trash()'); assert.equal(await T.row('wb_brands', 'bs'), undefined);
  assert.deepEqual(kept(await T.back(r.run)), { brand: 1 }); assert.deepEqual([(await T.row('wb_items', 'old')).ref_code, (await T.row('wb_items', 'plan')).ref_code, (await T.row('wb_items', 'old')).brand_id], ['OLD-1', null, null]);
});
await part('S11ج مجلس دُمج وجهة وفرد حُذفا', async (T) => {
  await T.db.exec(`update wb_items set follow_council_id='a' where id='old'; update wb_items set entity_id='e3' where id='plan'`); const r = await T.unify({}, 'old'); await T.as(1, `select wb_merge_councils('a2','a')`); await T.db.exec(`update wb_entities set deleted_at=now() where id='e3'; update wb_individuals set deleted_at=now() where id='r2'`);
  const k = kept(await T.back(r.run)), p = await T.row('wb_items', 'plan'); assert.deepEqual([p.follow_council_id, p.entity_id, p.responsible_id, (await T.row('wb_tasks', 'kp')).follow_council_id], ['a', 'e1', 'r1', 'a']); assert.deepEqual([k.follow, k.entity, k.responsible, k.tasks >= 1], [1, 1, 1, true]);
  assert.deepEqual([(await T.row('wb_items', 'plan')).name, (await T.row('wb_items', 'old')).status], ['ملكة الباحث · الخطة', 'active'], 'والباقي كله عاد');
});
await part('S11د عمل جديد للبراند والجهة', async (T) => {
  const r = await T.unify({}); await T.db.exec(`insert into wb_items(id,name,entity_type,parent_id,brand_id,entity_id) values('nw','عمل جديد','مبادرة','ca','bs','e1')`); await no(T.back(r.run), /للبراند «براند قديم» عمل آخر لهذه الجهة: «عمل جديد». غيّر أحدهما ثم أعد/); await T.db.exec(`update wb_items set entity_id=null where id='nw'`); assert.deepEqual((await T.back(r.run)).kept, []);
});
await part('S11هـ براند وُحّد بعد توحيد لم يمسه', async (T) => {
  await T.db.exec(`insert into wb_items(id,name,entity_type,parent_id,card_type,brand_id,sort_order) values('card3','بطاقة 3','مبادرة','ca','project','bp',1)`); const a = await T.all(), r1 = await T.unify({}), r2 = await T.unify({ brand: true }, 'plan', {}, 'bw', 'card3');
  assert.deepEqual((await T.call('wb_unify_state', 1)).done.map(d => [d.from, d.later]), [['old', true], ['bw', false]]); await no(T.back(r1.run), /وُحّد «عمل آخر للبراند القديم» بعد ذلك. تراجع عن الأحدث أولاً/); await T.back(r2.run, 'bw'); assert.deepEqual((await T.back(r1.run)).kept, []); assert.deepEqual(clean(T.diff(a, await T.all())), []);
});
await part('S11و مهمة ومرحلتها افترقتا', async (T) => {
  let r = await T.unify({ phases: true }); await T.db.exec(`update wb_tasks set phase_id='gp' where id='k4'; insert into wb_tasks(id,owner_id,title,link_level,link_id,phase_id) values('n1','${ME(1)}','جديدة على مرحلة منقولة','item','plan','ph2')`);
  assert.deepEqual(kept(await T.back(r.run)), { task_phases: 2 }); assert.deepEqual([(await T.row('wb_tasks', 'k4')).link_id, (await T.row('wb_tasks', 'k4')).phase_id, (await T.row('wb_tasks', 'n1')).link_id, (await T.row('wb_tasks', 'n1')).phase_id, (await T.row('wb_tasks', 'k1')).phase_id], ['old', null, 'plan', null, 'ph1']);
  await T.db.exec(`delete from wb_tasks where id='n1'`); r = await T.unify({}); await T.db.exec(`delete from wb_project_phases where id='ph1'`); await T.back(r.run); assert.deepEqual([(await T.row('wb_tasks', 'k1')).link_id, (await T.row('wb_tasks', 'k1')).phase_id], ['old', null], 'حُذفت مرحلتها: المهمة تعود');
});
await part('S11ز مفهوم في المحذوفات', async (T) => {
  await T.db.exec(`update wb_concepts set deleted_at=now() where id='ca'`); assert.match((await T.preview()).stop[0], /^مفهوم «.*» في المحذوفات. استعده أو انقل العمل أولاً$/); await no(T.unify({}), /في المحذوفات/); await T.db.exec(`update wb_concepts set deleted_at=null where id='ca'; update wb_concepts set deleted_at=now() where id='cc'`); assert.match((await T.preview()).stop[0], /^مفهوم «مفهوم ج»/);
});
/* نُقل ما فوق المخفي وهو مخفي: يمر مع أهله، والتراجع إلى المكان الحي */
await part('S11ح نقل المنتج والمفهوم وحذف المحفظة', async (T) => {
  const X = (s) => T.as(1, s), at = async () => { const w = await T.row('wb_items', 'old'); return [w.parent_item_id, w.parent_id, w.portfolio_override_id]; }, home = () => T.val(`select wb_resolve_home(i)->>'portfolio' from wb_items i where id='old'`);
  await T.db.exec(`insert into wb_items(id,name,entity_type,parent_id) values('px','منتج','منتج','ca'); insert into wb_concepts(id,name,portfolio_id,council_id) values('cn','مفهوم جديد','pc','a2'); update wb_items set parent_item_id='px',parent_id='ca',portfolio_override_id='pa' where id='old'`);
  let r = await T.unify({}); await X(`update wb_items set parent_id='cn',portfolio_override_id='pc' where id='px'`); await X(`update wb_items set parent_id='cn',portfolio_override_id='pc' where id='old'`); await no(X(`update wb_items set parent_id='ca',name='س' where id='old'`), /unified/); await no(X(`update wb_brands set org_id='ob' where id='bs'`).then(async () => { if ((await T.row('wb_brands', 'bs')).unified_into == null) throw new Error('unified: ليس موحّداً هنا'); }), /unified/);
  await X(`update wb_portfolios set deleted_at=now() where id='pa'`); assert.deepEqual((await T.back(r.run)).kept, []); assert.deepEqual(await at(), ['px', 'cn', 'pc'], 'المكان الحي الجديد'); await T.db.exec(`update wb_portfolios set deleted_at=null where id='pa'`);
  /* ما فوقه صار في المحذوفات ولم يُنقل معه: مكان السجل الباقي */
  r = await T.unify({}); await T.db.exec(`update wb_items set deleted_at=now() where id='px'; update wb_items set parent_id=null,portfolio_override_id=null where id='old'`); assert.deepEqual(kept(await T.back(r.run)), { place: 1 }); assert.deepEqual(await at(), [null, 'cc', null]); assert.equal(await home(), 'pc');
  /* والجزء الميت وحده يُمحى إن بقي له مكان */
  await T.db.exec(`update wb_items set parent_item_id='px',parent_id='ca' where id='old'`); r = await T.unify({}); assert.deepEqual(kept(await T.back(r.run)), { place: 1 }); assert.deepEqual(await at(), [null, 'ca', null]);
  /* والباقي كان تحت القديم: لا يصير القديم تحت نفسه */
  await T.db.exec(`insert into wb_items(id,name,entity_type,parent_id) values('po','منتج قديم','منتج','ca'); update wb_items set parent_item_id='po',parent_id=null where id='card2'`); r = await T.unify({}, 'plan', {}, 'po', 'card2'); await T.db.exec(`alter table wb_concepts disable trigger aa_wb_unify_guard; update wb_concepts set deleted_at=now() where id='ca'; alter table wb_concepts enable trigger aa_wb_unify_guard`); await T.back(r.run, 'po'); const po = await T.row('wb_items', 'po'); assert.notEqual(po.parent_item_id, 'po'); assert.notEqual(po.parent_id, 'ca');
});

/* ─── S12 الحراسة ─── */
await part('S12', async (T) => {
  await T.as(1, `insert into wb_items(id,name,entity_type,parent_id,unified_into) values('n1','جديد','مبادرة','ca','plan')`); assert.equal((await T.row('wb_items', 'n1')).unified_into, null);
  await no(T.as(1, `update wb_items set unified_into='plan' where id='zz'`), /unified التوحيد من زره وحده/); const r = await T.unify({ brand: true }), W = /unified وُحّد «ملكة الباحث» في «ملكة الباحث · الخطة». تراجع عن التوحيد أولاً/;
  for (const s of [`name='س'`, `status='active',archived_at=null`, `deleted_at=now()`, `unified_into=null`, `entity_id='e2',name='س'`]) await no(T.as(1, `update wb_items set ${s} where id='old'`), W);
  await T.as(1, `update wb_items set entity_id='e2',updated_at=now() where id='old'`); await T.as(1, `update wb_items set entity_id='e1' where id='old'`);
  await no(T.as(1, `update wb_brands set name='س' where id='bs'`), /unified وُحّد «براند قديم» في «براند الخطة»/); await no(T.as(1, `update wb_brands set deleted_at=now() where id='bp'`), /unified وُحّد فيه «براند قديم»/);
  await no(T.as(1, `update wb_items set deleted_at=now() where id='plan'`), /unified وُحّد فيه «ملكة الباحث». تراجع عن التوحيد قبل الحذف/);
  for (const c of ['ca', 'cc']) { await no(T.as(1, `update wb_concepts set deleted_at=now() where id='${c}'`), /unified فيه عمل موحّد/); await no(T.as(1, `delete from wb_concepts where id='${c}'`), /23503 unified/); }
  for (const [t, id] of [['wb_items', 'old'], ['wb_items', 'plan'], ['wb_brands', 'bs'], ['wb_brands', 'bp']]) for (const n of [1, 0]) await no(T.as(n, `delete from ${t} where id='${id}'`), /23503 unified/);
  /* لا يسمّي ما لا يراه السائل */
  await T.db.exec(`update wb_portfolios set council_id='b' where id='pc'; update wb_concepts set council_id='b' where id='cc'`); assert.equal(await T.as(2, `select wb_unify_said('wb_items','old')`), 'وُحّد «ملكة الباحث» في «سجل لا تصل إليه». تراجع عن التوحيد أولاً'); assert.match(await T.as(2, `select wb_unify_said('wb_concepts','cc')`), /سجل لا تصل إليه/);
  await T.db.exec(`update wb_portfolios set council_id='b' where id='pa'; update wb_concepts set council_id='b' where id='ca'`); assert.equal(await T.as(2, `select wb_unify_said('wb_items','plan')`), 'وُحّد فيه «سجل لا تصل إليه». تراجع عن التوحيد قبل الحذف');
  /* حساب بلا دور: لا اسم براند ولا عمل من رسالة الرفض */
  await T.db.exec(`update wb_portfolios set council_id='a' where id in ('pa','pc'); update wb_concepts set council_id='a' where id in ('ca','cc')`);
  for (const n of [6, 9]) for (const q of [`insert into wb_brand_orgs(id,brand_id,org_id) values('zz${n}','bs','ob')`, `insert into wb_items(id,name,entity_type,parent_item_id) values('zz${n}','س','مبادرة','old')`, `select wb_unify_said('wb_items','old')`, `select wb_unify_said('wb_items','plan')`, `select wb_unify_said('wb_brands','bs')`, `select wb_unify_said('wb_concepts','ca')`])
    { const said = await T.as(n, q).then(S => String(S), (e) => e.message); assert.ok(!/ملكة|براند قديم|براند الخطة/.test(said), `${n}: ${said}`); }
  await no(T.as(2, `insert into wb_brand_orgs(id,brand_id,org_id) values('zz2','bs','ob')`), /وُحّد «براند قديم» في «براند الخطة»/);
  /* التفريغ الليلي يتم ويفرّغ غيرهما */
  await T.db.exec(`update wb_items set deleted_at=now()-interval '400 days' where id='old'; update wb_entities set deleted_at=now()-interval '400 days' where id='e3'`);
  await T.as(0, 'select wb_purge_trash()'); assert.ok(await T.row('wb_items', 'old')); assert.equal(await T.row('wb_entities', 'e3'), undefined); await T.db.exec(`update wb_items set deleted_at=null where id='old'`);
  await T.db.exec(`update wb_items set client_status=null where id='old'; delete from wb_entities where id='e1'`); assert.equal((await T.row('wb_items', 'old')).entity_id, null); assert.ok(r.ok);
  await no(T.db.exec(ROLLBACK120), /عدد التوحيدات القائمة: 1/); await T.db.exec('rollback');
});

/* ─── S13 الإشارات: إضافة متأخرة وتعديل متأخر لكل زناد من الخمسة عشر ─── */
await part('S13', async (T) => {
  const r = await T.unify({ brand: true }), into = async (t, id, c, want, k) => assert.equal((await T.row(t, id, k))[c], want, `${t}.${c}`), X = (s) => T.as(1, s), R = /unified وُحّد «.*» في «.*». افتح السجل الموحد/;
  const FWD = [['wb_tasks', 'link_id', `(id,owner_id,title,link_level,link_id) values('n','${ME(1)}','م','item','old')`, 'kz'], ['wb_project_phases', 'item_id', `(id,item_id,name_ar) values('n','old','م')`, null], ['wb_risks', 'item_id', `(id,item_id,title,likelihood,impact) values('n','old','م',1,1)`, null],
    ['wb_decisions', 'item_id', `(id,item_id,outcome) values('n','old','م')`, null], ['wb_item_links', 'item_id', `(id,item_id,target_kind,target_id) values('n','old','portfolio','pa')`, null], ['wb_mi_meetings', 'item_id', `(id,item_id) values('n','old')`, null]];
  for (const [t, c, v, upd] of FWD) { await (t === 'wb_mi_meetings' ? T.db.exec(`insert into ${t}${v}`) : X(`insert into ${t}${v}`)); await into(t, 'n', c, 'plan'); if (t === 'wb_decisions') continue;      // القرار لا يُنقل بتعديل
    await T.db.exec(`update ${t} set ${c}='zz' where id='${upd || 'n'}'`); await T.db.exec(`update ${t} set ${c}='old' where id='${upd || 'n'}'`); await into(t, upd || 'n', c, 'plan'); }
  await X(`insert into wb_item_links(id,item_id,target_kind,target_id) values('n2','zz','item','old')`); await into('wb_item_links', 'n2', 'target_id', 'plan'); await no(X(`insert into wb_item_links(id,item_id,target_kind,target_id) values('n3','plan','item','old')`), /23514/);
  await X(`insert into wb_tasks(id,owner_id,title,link_level,link_id) values('nb','${ME(1)}','م','brand','bs')`); await into('wb_tasks', 'nb', 'link_id', 'bp'); await X(`insert into wb_tasks(id,owner_id,title,link_level,link_id,phase_id) values('np','${ME(1)}','م','item','old','ph1')`); await into('wb_tasks', 'np', 'phase_id', null);
  const REF = [['wb_items', `(id,name,entity_type,parent_item_id) values('x','س','مبادرة','old')`, `parent_id='old' where id='zz'`], ['wb_items', `(id,name,entity_type,parent_id,brand_id) values('x','س','مبادرة','ca','bs')`, `brand_id='bs' where id='zz'`], ['wb_councils', `(id,name_ar,org_id,brand_id) values('x','س','oa','bs')`, `brand_id='bs' where id='a'`],
    ['wb_brand_orgs', `(id,brand_id,org_id) values('x','bs','ob')`, `brand_id='bs' where id='bo2'`], ['wb_brand_stages', `(id,brand_id) values('x','bs')`, `brand_id='bs' where id='bg2'`], ['wb_item_finance', `(item_id,budget) values('old',1)`, `item_id='old' where item_id='plan'`], ['wb_finance_links', `(item_id,status) values('old','no_finance')`, `item_id='old' where item_id='plan'`],
    ['wb_item_members', `(item_id,user_id) values('old','${ME(7)}')`, `item_id='old' where user_id='${ME(4)}'`], ['wb_grants', `(user_id,scope_type,scope_id,role) values('${ME(2)}','project','old','viewer')`, `scope_id='old' where scope_type='project' and user_id='${ME(4)}'`], ['wb_annual_targets', `(id,year,plan_id,title,unit,goal,item_id) values('x',2027,'ap1','س','س',1,'old')`, `item_id='old' where id='at1'`]];
  for (const [t, v, u] of REF) for (const s of [`insert into ${t}${v}`, `update ${t} set ${u}`]) await T.db.exec(s).then(() => assert.fail('لم يُرفض: ' + s), (e) => assert.match(`${e.hint} ${e.message}`, R, s));
  /* المعاد بالإشارة نفسها ليس إشارة جديدة */
  await X(`insert into wb_project_phases(id,item_id,name_ar) values('ph1','old','باقية') on conflict(id) do update set item_id=excluded.item_id,name_ar=excluded.name_ar`); assert.deepEqual([(await T.row('wb_project_phases', 'ph1')).item_id, (await T.row('wb_project_phases', 'ph1')).name_ar], ['old', 'باقية']);
  await T.db.exec(`update wb_project_phases set item_id='old',progress=5 where id='ph1'`); await T.db.exec(`insert into wb_grants(user_id,scope_type,scope_id,role) values('${ME(2)}','council','old','viewer')`);
  /* من لا يكتب في الباقي يُرفض ونصه معه */
  await T.db.exec(`update wb_portfolios set council_id='b' where id='pc'; update wb_concepts set council_id='b' where id='cc'`); await no(T.as(2, `insert into wb_risks(id,item_id,title,likelihood,impact) values('rz','old','س',1,1)`), /42501/); await no(T.db.exec(`insert into wb_item_members(item_id,user_id) values('old','${ME(8)}')`), /unified/); assert.ok(r.ok);
});

/* ─── S15 ختم القرار ─── */
await part('S15', async (T) => {
  const at = async (id) => (await T.row('wb_decisions', id)).item_id; await T.as(1, `update wb_decisions set item_id='zz' where id='d1'`).catch(() => {}); assert.equal(await at('d1'), 'old');
  await T.db.exec('begin'); await T.q(`select set_config('request.jwt.claims','${JSON.stringify({ role: 'authenticated', sub: ME(1) })}',true)`); await T.db.exec(`set local role authenticated; select set_config('wb.unify_ctx','1',true)`); await T.db.exec(`update wb_decisions set item_id='zz' where id='d1'`).catch(() => {}); await T.db.exec('commit').catch(() => T.db.exec('rollback')); assert.equal(await at('d1'), 'old', 'العلم من الواجهة لا يفتح شيئاً');
  const r = await T.unify({}); assert.deepEqual([await at('d1'), (await T.row('wb_decisions', 'd1')).council_id, (await T.row('wb_decisions', 'd1')).decided_at.slice(0, 4)], ['plan', 'a', '2027'].map((x, i) => (i === 2 ? T.today.slice(0, 4) : x)));
  await T.db.exec(`update wb_decisions set item_id='zz' where id='d1'`); assert.equal(await at('d1'), 'plan'); await T.db.exec('begin'); await T.q(`select set_config('request.jwt.claims','${JSON.stringify({ role: 'authenticated', sub: ME(1) })}',true)`); await T.q(`select wb_unify_undo('old','${r.run}')`); await T.db.exec(`update wb_decisions set item_id='zz' where id='d1'`); await T.db.exec('commit'); assert.equal(await at('d1'), 'old', 'يُغلق بعد التوحيد في المعاملة نفسها');
});

/* ─── S16 من يقرأ المهام ─── */
for (const [name, old, plan] of [['المجلسان', 'a', 'a2'], ['القديم وحده', 'a', null], ['الخطة وحدها', null, 'a2'], ['بلا', null, null], ['المجلس نفسه', 'a2', 'a2']]) await part('S16 ' + name, async (T) => {
  await T.db.exec(`delete from wb_tasks where id in ('k3','kp'); update wb_items set follow_council_id=${old ? `'${old}'` : 'null'} where id='old'; update wb_items set follow_council_id=${plan ? `'${plan}'` : 'null'} where id='plan'`);
  await T.db.exec(`insert into wb_council_access(user_id,council_id,role) values('${ME(7)}','a2',null) on conflict do nothing; insert into wb_tasks(id,owner_id,title,link_level,link_id,follow_council_id,follow_work) values('f1','${ME(2)}','تتبع القديم','item','old',${old ? `'${old}'` : 'null'},${!!old})`);
  const reads = async () => { const o = {}; for (let n = 1; n < 9; n++) o[n] = (await T.as(n, `select coalesce(array_agg(id order by id),'{}') from wb_tasks`)) || []; return o; }, a = await reads(), p = await T.preview(), r = await T.unify({}, 'old', plan ? { follow: 'plan' } : {}), b = await reads();
  for (const n of Object.keys(a)) assert.deepEqual(b[n].filter(t => !a[n].includes(t)), [], `الحساب ${n} صار يرى ما لم يره`); for (const n of Object.keys(a)) assert.deepEqual(a[n].filter(t => !b[n].includes(t)), [], `الحساب ${n} فقد مهمة`);
  const f = await T.row('wb_tasks', 'f1'), follow = (await T.row('wb_items', 'plan')).follow_council_id; assert.deepEqual([f.follow_council_id, f.follow_work], [old, !!old && old === follow]); if (old && !plan) assert.ok(p.warn.some(w => /يتابعه «مجلس أ»، فتظهر مهامه التي تتبع العمل لأعضائه/.test(w))); assert.ok(r.ok);
});

/* ─── S17 المراحل ورابط البطاقة ─── */
await part('S17', async (T) => {
  const gates = async () => (await T.val(`select wb_card_view('r2')`))[0].gates.map(g => g.id).sort(), names = ['مرحلة أولى', 'مرحلة ثانية']; assert.deepEqual(await gates(), ['gp']); assert.deepEqual((await T.preview()).phases, { n: 2, ask: true, names });
  let r = await T.unify({}); assert.deepEqual(await gates(), ['gp']); await T.back(r.run); r = await T.unify({ phases: true }); assert.deepEqual(await gates(), ['gp', 'ph1', 'ph2']); assert.equal((await T.row('wb_tasks', 'k1')).phase_id, 'ph1'); await T.back(r.run); assert.deepEqual(await gates(), ['gp']);
});

/* ─── S18 السجل ─── */
await part('S18', async (T) => {
  const top = await T.val('select coalesce(max(id),0)::text from wb_audit'), p = await T.preview({ brand: true }); await T.db.query(`select set_config('request.headers','{"x-client-info":"wb-op=unify1234"}',false)`); await T.call('wb_unify_do', 1, 'old', 'plan', { brand: true }, T.answers(p), p.seal);
  const rows = (await T.q(`select to_jsonb(l) j from wb_audit l where id>$1::bigint`, [top])).map(r => r.j); assert.ok(rows.length > 20, 'كل صف في السجل'); assert.equal(new Set(rows.map(r => r.op)).size, 1, 'عملية واحدة'); assert.ok(!rows.some(r => r.table_name === 'wb_unify')); await T.db.query(`select set_config('request.headers','',false)`); await T.db.exec(`insert into wb_tasks(id,owner_id,title,link_level,link_id) values('later','${ME(1)}','م','item','plan')`);
  const at = await T.val('select max(id)::text from wb_audit'); await T.as(1, `update wb_risks set title='عنوان' where id='rk'`); const edit = (await T.q(`select to_jsonb(l) j from wb_audit l where id>$1::bigint`, [at])).map(r => r.j); assert.equal(edit.length, 1);assert.deepEqual([edit[0].new_row, edit[0].item_id], [{ title: 'عنوان' }, 'plan'], 'لا «نُقل» مع كل تعديل لاحق');
});

/* ─── S19 بعد استعادة نسخة ─── */
await part('S19', async (T) => {
  const pair = [{ kind: 'work', from: 'old', into: 'plan' }, { kind: 'brand', from: 'bs', into: 'bp' }], go = (x) => T.call('wb_unify_mark', 1, x);
  assert.deepEqual(await go(pair), { ok: true, marked: 0, skipped: ['old', 'bs'] });      // ليس مؤرشفاً
  await T.db.exec(`update wb_items set status='archived',archived_at=now(),brand_id=null where id='old'; update wb_brands set status='archived',archived_at=now() where id='bs'`); assert.deepEqual(await go([{ kind: 'work', from: 'old', into: 'nope' }]), { ok: true, marked: 0, skipped: ['old'] });
  const a = await T.all(); assert.deepEqual(await go([pair[1], pair[0]]), { ok: true, marked: 2, skipped: [] }); assert.deepEqual(await go(pair), { ok: true, marked: 0, skipped: [] }); const s = await T.call('wb_unify_state', 1); assert.deepEqual(s.done.map(d => [d.from, d.into, d.brand_from, d.brand_into]), [['old', 'plan', 'bs', 'bp']]);
  const u = await T.back(s.done[0].run); assert.match(u.note, /جاء التوحيد من نسخة احتياطية، فلا نعرف ما نُقل. يبقى «ملكة الباحث» مؤرشفاً/); assert.deepEqual(T.diff(a, await T.all()), []);
});
await part('S20 ليسا واحداً', async (T) => {
  for (let i = 0; i < 2; i++) assert.deepEqual(await T.call('wb_unify_not', 1, 'plan', 'old', true), { ok: true }); assert.deepEqual((await T.call('wb_unify_state', 1)).not, [['old', 'plan']]); await T.call('wb_unify_not', 1, 'old', 'plan', false); await T.call('wb_unify_not', 1, 'old', 'plan', false); assert.deepEqual((await T.call('wb_unify_state', 1)).not, []); await no(T.call('wb_unify_not', 1, 'old', 'old', true), /اختر عملين مختلفين/);
});

/* ─── الأبناء: باقٍ منتج، وباقٍ تحت القديم ─── */
await part('الأبناء', async (T) => {
  await T.db.exec(`insert into wb_items(id,name,entity_type,parent_id,card_type) values('pp','منتج الخطة','منتج','cc','project'); insert into wb_items(id,name,entity_type,parent_id) values('po','منتج قديم','منتج','ca'); insert into wb_items(id,name,entity_type,parent_item_id,parent_id) values('c1','ابن','مبادرة','po','ca'); insert into wb_items(id,name,entity_type,parent_item_id) values('c2','ابن بلا مفهوم','مشروع','po')`);
  let r = await T.unify({}, 'plan', {}, 'po', 'pp'); assert.deepEqual([(await T.row('wb_items', 'c1')).parent_item_id, (await T.row('wb_items', 'c2')).parent_item_id, (await T.row('wb_items', 'c2')).parent_id], ['pp', 'pp', null]); await T.back(r.run, 'po');
  await T.db.exec(`delete from wb_items where id='c2'; update wb_items set parent_item_id='po',parent_id=null where id='card2'`); const a = await T.all(); r = await T.unify({}, 'plan', {}, 'po', 'card2'); assert.deepEqual([(await T.row('wb_items', 'card2')).parent_item_id, (await T.row('wb_items', 'card2')).parent_id, (await T.row('wb_items', 'c1')).parent_item_id], [null, 'ca', null]); await T.back(r.run, 'po'); assert.deepEqual(clean(T.diff(a, await T.all())), []);
});

/* ─── المرآة المحلية تجيب كما تجيب القاعدة ─── */
const MIRROR = { concepts: 'concepts', orgs: 'orgs', brands: 'brands', councils: 'councils', portfolios: 'portfolios', individuals: 'individuals', entities: 'entities', workshops: 'workshops', tasks: 'tasks', risks: 'risks', decisions: 'decisions', item_links: 'item_links', mi_meetings: 'mi_meetings', item_members: 'item_members', grants: 'grants', annual_targets: 'annual_targets',
  fin_links: 'finance_links', finance: 'item_finance', fin_snapshot: 'fin_snapshot', brand_orgs: 'brand_orgs', brand_stages: 'brand_stages', brand_relation_kinds: 'brand_relation_kinds', orbit_stages: 'orbit_stages', project_phases: 'project_phases', card_reqs: 'card_reqs', card_updates: 'card_updates' };
async function state(T) { const rows = async (t) => (await T.q(`select to_jsonb(x) j from wb_${t} x`)).map(r => r.j), s = { features: { cards: true, cardAnswers: true, sharing: true, unify: true }, _unify: [], proposals: [] }; const it = await rows('items'); for (const [k, t] of Object.entries({ products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' })) s[k] = it.filter(i => i.entity_type === t); for (const [k, t] of Object.entries(MIRROR)) s[k] = await rows(t); return s; }
const SKIPC = /^(updated_at|updated_by|target_council_id|contracted_by|created_at|granted_by|spent_updated_.*|decided_by|decided_at|sort_order)$/, flat = (v) => (v == null ? null : v);
function shape(s, run) { const o = {}; for (const k of ['products', 'initiatives', 'projects', ...Object.keys(MIRROR)]) for (const r of s[k] || []) { const id = r.id ?? r.key ?? [r.item_id, r.user_id].filter(Boolean).join('/'); o[`${k}/${id}`] = Object.fromEntries(Object.entries(r).filter(([c, v]) => !SKIPC.test(c) && v != null).map(([c, v]) => [c, /^(archived_at|deleted_at)$/.test(c) ? true : c === 'archived_batch' && run ? String(v).replace(run, 'RUN') : /_at$/.test(c) ? String(v).slice(0, 10) : flat(v)])); } return o; }
async function twin(T, steps) {
  let s = await state(T), runs = {}; const ctx = { me: ME(1), owner: true, person: null, live: () => true, see: () => true, write: () => true };
  for (const [fn, a, edit] of steps) {
    if (edit) { await T.db.exec(edit[0]); edit[1](s); }
    const arg = (who) => Object.fromEntries(Object.entries(typeof a === 'function' ? a(who) : a)), go = async (f) => { try { return { got: await f() }; } catch (e) { return { no: e.message, hint: e.hint || null }; } };
    const A = arg('db'), B = arg('me'); if (fn === 'do') { const p = await T.preview(A.p_opts, A.p_from, A.p_into), m = runUnify(s, 'preview', B, ctx); A.p_seal ??= p.seal; B.p_seal ??= m.seal; delete p.seal; delete m.seal; assert.deepEqual(m, p, `معاينة ${A.p_from}`); A.p_pick = B.p_pick = T.answers(p, A.all, A.pick || {}); }
    if (fn === 'undo') { A.p_run = runs[a.p_from].db; B.p_run = runs[a.p_from].me; } const keys = { preview: ['p_from', 'p_into', 'p_opts'], do: ['p_from', 'p_into', 'p_opts', 'p_pick', 'p_seal'], undo: ['p_from', 'p_run'] }[fn];
    const real = await go(() => T.call('wb_unify_' + fn, 1, ...keys.map(k => A[k]))), t = structuredClone(s), mine = await go(() => runUnify(t, fn, B, ctx)); if (!mine.no) s = t;
    if (fn === 'do' && real.got) runs[a.p_from] = { db: real.got.run, me: mine.got?.run }; for (const x of [real, mine]) { if (x.got) { x.got = { ...x.got }; delete x.got.run; delete x.got.seal; } }
    assert.deepEqual(mine, real, `${fn} ${a.p_from} ${JSON.stringify([mine, real])}`); const ids = Object.values(runs), norm = (o) => JSON.parse(ids.reduce((x, r, i) => x.replaceAll(r.me, 'RUN' + i).replaceAll(r.db, 'RUN' + i), JSON.stringify(o))); assert.deepEqual(norm(shape(s)), norm(shape(await state(T))), `بعد ${fn} ${a.p_from}`);
  }
}
const one = { p_from: 'old', p_into: 'plan', p_opts: {} }, zz = { p_from: 'zz', p_into: 'plan', p_opts: {}, all: 'old' };
await part('المرآة S3', async (T) => twin(T, [['do', { ...one, all: 'old' }], ['undo', one], ['do', { ...one, p_opts: { phases: true }, all: 'plan' }], ['undo', one], ['do', { ...one, p_opts: { brand: true, phases: true }, all: 'old' }], ['undo', one]]));
await part('المرآة S5 وS10 وS11', async (T) => twin(T, [['do', { ...one, p_seal: 'x' }], ['do', { ...one, p_opts: { phases: true }, all: 'old' }], ['do', zz, [`update wb_items set tags='{هـ}',description='وصف آخر' where id='zz'`, (s) => Object.assign(s.initiatives.find(i => i.id === 'zz'), { tags: ['هـ'], description: 'وصف آخر' })]], ['undo', one], ['undo', zz],
  ['undo', one, [`update wb_items set name='اسم جديد' where id='plan'; update wb_tasks set link_id='zz' where id='k2'; delete from wb_tasks where id='k4'; insert into wb_decisions(id,item_id,council_id,outcome,supersedes_id) values('d3','plan','a2','تصحيح لاحق','d2'); insert into wb_card_reqs(id,item_id,kind,title,phase_id) values('q9','plan','text','يستعمل المرحلة','ph1')`, (s) => {
    [...s.initiatives, ...s.projects].find(i => i.id === 'plan').name = 'اسم جديد'; s.tasks.find(t => t.id === 'k2').link_id = 'zz'; s.tasks = s.tasks.filter(t => t.id !== 'k4');
    s.decisions.push({ id: 'd3', item_id: 'plan', council_id: 'a2', outcome: 'تصحيح لاحق', supersedes_id: 'd2' }); s.card_reqs.push({ id: 'q9', item_id: 'plan', kind: 'text', title: 'يستعمل المرحلة', phase_id: 'ph1' }); }]], ['undo', one]]));
/* ما حُذف أو دُمج بين التوحيد والتراجع: الجواب نفسه والصفوف نفسها */
const W = (s, id) => [...s.products, ...s.initiatives, ...s.projects].find(i => i.id === id), sql = (q, f) => [q, f], dropBrand = (s) => { s.brands.find(b => b.id === 'bs').deleted_at = 'x'; };
await part('المرآة: براند وجهة وفرد ومجلس ماتوا', async (T) => twin(T, [['do', { ...one, all: 'old' }, sql(`update wb_items set follow_council_id='a' where id='old'; update wb_items set entity_id='e3' where id='plan'`, (s) => { W(s, 'old').follow_council_id = 'a'; W(s, 'plan').entity_id = 'e3'; })],
  ['undo', one, sql(`update wb_brands set deleted_at=now() where id='bs'; update wb_councils set deleted_at=now() where id='a2'; update wb_entities set deleted_at=now() where id='e3'; update wb_individuals set deleted_at=now() where id='r2'`, (s) => { dropBrand(s); for (const [t, id] of [['councils', 'a2'], ['entities', 'e3'], ['individuals', 'r2']]) s[t].find(x => x.id === id).deleted_at = 'x'; })]]));
await part('المرآة: رمز وجهة أُخذا، ومرحلة افترقت', async (T) => twin(T, [['do', { ...one, p_opts: { phases: true }, all: 'plan' }],
  ['undo', one, sql(`insert into wb_items(id,name,entity_type,parent_id,brand_id,entity_id) values('nw','عمل جديد','مبادرة','ca','bs','e1')`, (s) => s.initiatives.push({ id: 'nw', name: 'عمل جديد', entity_type: 'مبادرة', parent_id: 'ca', brand_id: 'bs', entity_id: 'e1', orbit_importance: 2, team_ids: [], tags: [], status: 'active', is_active: true }))],
  ['undo', one, sql(`update wb_items set entity_id=null where id='nw'; update wb_items set ref_code=null where id='plan'; update wb_items set ref_code='old-1' where id='nw'`, (s) => { Object.assign(W(s, 'nw'), { entity_id: null, ref_code: 'old-1' }); W(s, 'plan').ref_code = null; })],
  ['undo', one, sql(`update wb_items set ref_code=null where id='nw'; update wb_items set ref_code='OLD-1' where id='plan'; update wb_tasks set phase_id='gp' where id='k4'; delete from wb_project_phases where id='ph1'`, (s) => { W(s, 'nw').ref_code = null; W(s, 'plan').ref_code = 'OLD-1'; s.tasks.find(t => t.id === 'k4').phase_id = 'gp'; s.project_phases = s.project_phases.filter(p => p.id !== 'ph1'); s.tasks.find(t => t.id === 'k1').phase_id = null; })]]));
await part('المرآة: توحيد أحدث للبراند، ومفهوم في المحذوفات', async (T) => twin(T, [['do', one, sql(`insert into wb_items(id,name,entity_type,parent_id,card_type,brand_id,sort_order) values('card3','بطاقة 3','مبادرة','ca','project','bp',1)`, (s) => s.initiatives.push({ id: 'card3', name: 'بطاقة 3', entity_type: 'مبادرة', parent_id: 'ca', card_type: 'project', brand_id: 'bp', orbit_importance: 2, team_ids: [], tags: [], status: 'active', is_active: true }))],
  ['do', { p_from: 'bw', p_into: 'card3', p_opts: { brand: true }, all: 'plan' }], ['undo', one], ['undo', { p_from: 'bw', p_into: 'card3' }], ['undo', one], ['do', one, sql(`update wb_concepts set deleted_at=now() where id='cc'`, (s) => { s.concepts.find(c => c.id === 'cc').deleted_at = 'x'; })]]));
await part('المرآة: مكان مات وهو مخفي', async (T) => twin(T, [['do', one, sql(`insert into wb_items(id,name,entity_type,parent_id) values('px','منتج','منتج','ca'); update wb_items set parent_item_id='px' where id='old'`, (s) => { s.products.push({ id: 'px', name: 'منتج', entity_type: 'منتج', parent_id: 'ca', orbit_importance: 2, team_ids: [], tags: [], status: 'active', is_active: true }); W(s, 'old').parent_item_id = 'px'; })],
  ['undo', one, sql(`update wb_items set deleted_at=now() where id='px'; update wb_items set parent_id=null where id='old'`, (s) => { W(s, 'px').deleted_at = 'x'; W(s, 'old').parent_id = null; })], ['do', one, sql(`update wb_items set parent_item_id='px',parent_id='ca' where id='old'`, (s) => Object.assign(W(s, 'old'), { parent_item_id: 'px', parent_id: 'ca' }))], ['undo', one]]));
await part('المرآة: متابعة الخطة تتغيّر', async (T) => twin(T, [['do', { ...one, all: 'old' }, [`update wb_items set follow_council_id='a' where id='old'`, (s) => { s.projects.find(i => i.id === 'old').follow_council_id = 'a'; }]], ['undo', one]]));
console.log(bad ? `unify: فشل ${bad}` : 'unify: تم'); process.exit(bad ? 1 : 0);
