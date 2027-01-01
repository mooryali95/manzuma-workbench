/* قاعدة فحص v6_120 (PGlite): الريبو حتى v6_119، ثم v6_120، ثم زوج من الأعمال يمس كل جدول يشير إلى عمل أو براند. أسماء مخترعة وحدها.
   fresh() نسخة جديدة من القاعدة نفسها لكل سيناريو، فلا يرث واحد أثر غيره. UNIFY_BREAK=اسم كسر يفسد سطراً من v6_120 قصداً، وUNIFY_BREAK=list يسرد الأسماء. */
import assert from 'node:assert/strict';
import { cardDb, ok, SQL119, text } from './card-db.mjs';

export const SQL120 = await text('supabase/migrations/v6_120_unify_head.sql');
export const VERIFY120 = await text('docs/sql/v6_120_verify.sql');
export const ROLLBACK120 = await text('docs/sql/v6_120_rollback.sql');
export const ME = (n) => `00000000-0000-0000-0000-00000000000${n}`;
/* كل كسر سطر واحد من الترحيل، ولا بد أن يفشل به الفحص */
export function broken120(breaks) {
  const k = process.env.UNIFY_BREAK; if (!k) return SQL120;
  if (k === 'list') { console.log(Object.keys(breaks).join(' ')); process.exit(0); }
  const [a, b] = breaks[k]; if (SQL120.split(a).length !== 2) { console.error('الكسر لا يجد سطره مرة واحدة', SQL120.split(a).length - 1); process.exit(2); }
  return SQL120.replace(a, () => b);
}
/* s: old (منتج قائم) وplan (بطاقة في الخطة)، وما حولهما */
export const SEED = (day) => `
  insert into wb_portfolios(id,name_ar,council_id,key) values('pc','محفظة ج','a2','pc');
  insert into wb_concepts(id,name,portfolio_id,council_id) values('cc','مفهوم ج','pc','a2');
  insert into wb_entities(id,name_ar) values('e1','جهة أولى'),('e2','جهة ثانية'),('e3','جهة ثالثة');
  insert into wb_individuals(id,name_ar) values('r1','مسؤول قديم'),('r2','مسؤول الخطة'),('t1','عضو أ'),('t2','عضو ب');
  insert into wb_workshops(id,title) values('w1','ورشة أولى');
  insert into wb_brands(id,name,org_id,owner_individual_id,vision,audience,created_at) values('bs','براند قديم','oa','r1','رؤية القديم','جمهور القديم','2025-01-01'),('bp','براند الخطة','oa','r2',null,'جمهور الخطة','2026-01-01'),('bz','براند ثالث','oa',null,null,null,'2026-01-01');
  insert into wb_items(id,name,entity_type,parent_id,description,responsible_id,orbit_owner,owner,entity_id,client_status,brand_id,tags,team_ids,ref_code,workshop_id,orbit_stage,orbit_stage_at,orbit_decision,orbit_decision_at,orbit_importance) values
    ('old','ملكة الباحث','مشروع','ca','وصف القديم','r1','مسؤول قديم','مسؤول قديم','e1','contracted','bs','{أ,ب}','{t1,t2,r2}','OLD-1','w1','plan','2026-02-01','قرار قديم','2026-03-01',3);
  insert into wb_items(id,name,entity_type,parent_id,card_type,responsible_id,orbit_owner,owner,client_status,brand_id,tags,team_ids,plan_state,import_batch,follow_council_id) values
    ('plan','ملكة الباحث · الخطة','مبادرة','cc','brand','r2','مسؤول الخطة','مسؤول الخطة','prospect','bp','{ب,ج}','{t2}','approved','p27-cards-1','a2');
  update wb_items set contracted_at='2026-01-15', contracted_by='u1@x' where id='old';
  update wb_items set orbit_stage_at='2026-02-01', orbit_decision_at='2026-03-01' where id='old';
  insert into wb_items(id,name,entity_type,parent_id,brand_id,entity_id) values('bw','عمل آخر للبراند القديم','مبادرة','ca','bs','e2'),('zz','عمل لا علاقة له','مبادرة','ca',null,null);
  insert into wb_items(id,name,entity_type,parent_item_id,parent_id) values('ch','ابن القديم','مبادرة','old','ca');
  insert into wb_items(id,name,entity_type,parent_id,card_type,sort_order) values('card2','بطاقة ثانية','مبادرة','ca','project',9);
  insert into wb_project_phases(id,item_id,name_ar,start_date,end_date,status,progress,sort_order) values('ph1','old','مرحلة أولى','${day(-30)}','${day(10)}','in_progress',20,1),('ph2','old','مرحلة ثانية','${day(11)}','${day(40)}','not_started',0,2),('gp','plan','بوابة الخطة','2030-02-01','2030-02-28','not_started',0,1);
  insert into wb_tasks(id,owner_id,title,link_level,link_id,phase_id) values('k1','${ME(1)}','مهمة المالك','item','old','ph1'),('k2','${ME(3)}','مهمة خاصة لغيره','item','old',null),('kb','${ME(2)}','مهمة البراند','brand','bs',null),('kz','${ME(1)}','مهمة أخرى','item','zz',null);
  insert into wb_tasks(id,owner_id,title,link_level,link_id,follow_council_id,follow_work) values('k3','${ME(2)}','مهمة تتبع العمل','item','old','a',true),('k4','${ME(1)}','مهمة لمجلس محجوب','item','old','b',false),('kp','${ME(2)}','مهمة الخطة','item','plan','a2',true);
  insert into wb_risks(id,item_id,title,likelihood,impact,red_since,created_by) values('rk','old','خطر',5,5,'2026-05-01','${ME(1)}');
  insert into wb_decisions(id,item_id,council_id,outcome,decided_by,decided_at) values('d1','old','a','قرار أول','u1@x','2026-04-01');
  insert into wb_decisions(id,item_id,council_id,outcome,supersedes_id) values('d2','old','a','تصحيح الأول','d1');
  insert into wb_item_links(id,item_id,target_kind,target_id,role,created_by) values('l1','old','council','a2','serves','${ME(1)}'),('l2','plan','council','a2','serves','${ME(1)}'),('l3','old','portfolio','pc','founds','${ME(1)}'),('l4','old','item','plan','depends','${ME(1)}'),('l5','zz','item','old','depends','${ME(1)}');
  insert into wb_mi_meetings(id,title,item_id,council_id) values('mi1','اجتماع','old','a');
  insert into wb_item_members(item_id,user_id,role) values('old','${ME(3)}','pm'),('old','${ME(4)}','member'),('plan','${ME(3)}','member');
  insert into wb_grants(user_id,scope_type,scope_id,role,effect) values('${ME(4)}','project','old','viewer','allow'),('${ME(5)}','project','old','editor','allow'),('${ME(5)}','project','plan','editor','allow');
  insert into wb_grants(user_id,scope_type,scope_id,cap,effect) values('${ME(7)}','project','old','read','deny');
  insert into wb_annual_plans(id,year,purpose) values('ap1',2027,'خطة') on conflict do nothing;
  insert into wb_annual_targets(id,year,plan_id,title,unit,goal,item_id) values('at1',2027,'ap1','مستهدف','عدد',10,'old');
  insert into wb_item_finance(item_id,budget,spent,updated_by) values('old',1000,250,'${ME(1)}');
  insert into wb_finance_links(item_id,ruya_project_id,status) values('old','aaaaaaaa-0000-4000-8000-000000000001','linked'),('plan',null,'no_finance');
  insert into wb_fin_snapshot(item_id,ruya_project_id,contract_value,computed_at,as_of) values('old','aaaaaaaa-0000-4000-8000-000000000001',5000,now(),now());
  insert into wb_councils(id,name_ar,org_id,brand_id) values('cb1','مجلس البراند القديم','oa','bs');
  insert into wb_brand_orgs(id,brand_id,org_id,relation_kind) values('bo1','bs','oa','subsidiary'),('bo2','bp','oa','powered_by'),('bo3','bs','ob','partner');
  insert into wb_brand_stages(id,brand_id,portfolio_id,started_on) values('bg1','bs','pa','2025-03-01'),('bg2','bp','pc','2026-03-01');
  insert into wb_card_people(item_id,individual_id,role) values('plan','r2','main');
  insert into wb_card_reqs(id,item_id,kind,title,phase_id,sort_order) values('q1','plan','dates','موعد الخطة','gp',1);`;

let dump = null;
export async function build(sql = SQL120, seed = true) {
  const T = await cardDb(); await T.db.exec(SQL119); await T.db.exec(sql);
  if (seed) { await T.db.exec('set session_replication_role=origin'); await T.db.exec(SEED(T.day)); }
  dump = await T.dump(); await T.db.close();
}
/* ما لا يُقارن: السجل واللقطات وتاريخ المواطن والصفوف التي تكتبها الزنادات لنفسها */
const SKIP = /^(wb_audit|wb_snap|wb_work_homes|wb_unify$|wb_fin_history|wb_task_audit|wb_card_links)/;
export async function fresh() {
  const T = await cardDb({ load: dump });
  T.tables = (await T.q(`select c.relname t from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' order by 1`)).map(r => r.t).filter(t => !SKIP.test(t));
  /* القاعدة كلها: {جدول: {مفتاح: صف}} بلا أختام */
  T.all = async () => { const out = {}; for (const t of T.tables) { const rows = (await T.q(`select to_jsonb(x) j from public.${t} x`)).map(r => r.j); if (!rows.length) continue;
    out[t] = Object.fromEntries(rows.map(r => { const { updated_at: _u, ...x } = r; return [r.id ?? [r.item_id, r.user_id].filter(Boolean).join('/') ?? JSON.stringify(r), x]; })); } return out; };
  T.diff = (a, b) => { const out = []; for (const t of new Set([...Object.keys(a), ...Object.keys(b)])) for (const k of new Set([...Object.keys(a[t] || {}), ...Object.keys(b[t] || {})])) { const x = a[t]?.[k], y = b[t]?.[k];
    if (!x) out.push(`${t}/${k} +`); else if (!y) out.push(`${t}/${k} -`); else for (const c of Object.keys({ ...x, ...y })) if (JSON.stringify(x[c]) !== JSON.stringify(y[c])) out.push(`${t}/${k}.${c}: ${JSON.stringify(x[c])} → ${JSON.stringify(y[c])}`); } return out.sort(); };
  T.preview = (opts = {}, from = 'old', into = 'plan', n = 1) => T.call('wb_unify_preview', n, from, into, opts);
  /* كل سؤال بجواب واحد، إلا ما في pick */
  T.answers = (p, all = 'plan', pick = {}) => Object.fromEntries([...p.ask, ...(p.brand?.ask || [])].map(a => [a.key, pick[a.key] || all]));
  T.unify = async (opts = {}, all = 'plan', pick = {}, from = 'old', into = 'plan') => { const p = await T.preview(opts, from, into); return T.call('wb_unify_do', 1, from, into, opts, T.answers(p, all, pick), p.seal); };
  T.back = (run, from = 'old', n = 1) => T.call('wb_unify_undo', n, from, run);
  T.row = async (t, id, k = 'id') => (await T.q(`select to_jsonb(x) j from public.${t} x where ${k}::text=$1`, [id]))[0]?.j;
  return T;
}
export { assert, ok };
