import { planningScope, councilData, overviewOf } from './council-data.js';
import { annualModel } from './annual-model.js';
import { foundations } from './foundation-model.js';
import { overviewRows } from './org-model.js';
import { visibleLinks } from './links-model.js';
import { healthOfItem } from './health-model.js';
import { isRedOpen } from './finance-model.js';
import { riyadhToday } from './dates.js';

export function executiveFile(store,params={},today=riyadhToday()) {
  const year=/^(20\d\d|2100)$/.test(params.year)?Number(params.year):2027;
  const {f,state}=planningScope(store,params);
  const full=store.full;
  const owner=store.auth ? store.auth.isOwner : store.adapter?.localIsOwner?.()===true;
  const annual=annualModel(store,year,f,state,owner);
  const {rows}=overviewOf(store,councilData(store,state),null,today,year);
  const scoped=overviewRows(store,f.o[0],{...params,f_o:f.o.join(','),f_c:f._cFromO?'':f.c.join(','),f_pf:f.pf.join(','),f_b:f.b.join(','),f_e:f.e.join(',')});
  const brandById=new Map(scoped.works.map(w=>[w.id,w.brand_id]));
  const byId=new Map(rows.map(r=>[r.id,r]));
  const risks=[],milestones=[];
  const riskIndex=new Map();
  for (const risk of full.risks || []) {
    if (!byId.has(risk.item_id) || risk.deleted_at) continue;
    if (!riskIndex.has(risk.item_id)) riskIndex.set(risk.item_id,[]);
    riskIndex.get(risk.item_id).push(risk);
    if (isRedOpen(risk)) risks.push({risk,work:byId.get(risk.item_id)});
  }
  const healthStore=Object.create(store,{risksOf:{value:id=>riskIndex.get(id)||[]}});
  for (const r of rows) {
    r.brandId=brandById.get(r.id);
    r.health=healthOfItem(healthStore,r.raw,today);
    for (const m of r.milestones) milestones.push({...m,work:r});
  }
  milestones.sort((a,b)=>a.date.localeCompare(b.date));
  const decisions=rows.filter(r=>r.pending);
  const tasks=scoped.tasks.filter(t=>t.link_level==='item'?byId.has(t.link_id):!(f.q||f.k.length||f.s.length));
  const links=[];
  const pids=new Set(scoped.portfolios.map(p=>p.id));
  const cids=new Set(scoped.councils.map(c=>c.id));
  for(const e of visibleLinks(full).entries({includeLocal:true})) {
    const inbound=!byId.has(e.row.id);
    if(inbound && (annual.limited || !cids.has(e.target.councilId) || (f.pf.length && !pids.has(e.target.pfId)))) continue;
    links.push({...e,inbound});
  }
  const workCouncils=new Set(rows.map(r=>r.home.councilId));
  const scopeCards=scoped.councils.filter(c=>!annual.limited || workCouncils.has(c.id))
    .map(c=>annual.scopes.get('c:'+c.id)).filter(Boolean);
  const councils=foundations(store,{...annual,scopeCards,limited:false},today);
  const narrow=annual.limited;
  const pf=scoped.portfolios.map(p=>({p,rows:rows.filter(r=>r.home.portfolioId===p.id)})).filter(g=>!narrow || g.rows.length);
  const known=new Set(pf.map(g=>g.p.id));
  const loose=rows.filter(r=>!known.has(r.home.portfolioId));
  const brands=store.brands.map(b=>({b,rows:rows.filter(r=>r.brandId===b.id)}))
    .filter(g=>g.rows.length || ((!f.b.length || f.b.includes(g.b.id)) && scoped.taskBrands.some(b=>b.id===g.b.id)));
  const units=store.orgs.filter(o=>!f.o.length || f.o.includes(o.id)).map(org=>{
    const ids=new Set(councils.filter(c=>c.council.org_id===org.id).map(c=>c.council.id));
    const works=rows.filter(r=>ids.has(r.home.councilId));
    const plans=annual.cards.filter(s=>s.ref.org_id===org.id || ids.has(s.ref.council_id) ||
      pf.some(g=>g.p.id===s.ref.portfolio_id && ids.has(g.p.council_id)));
    return {org,works,councils:ids.size,portfolios:pf.filter(g=>ids.has(g.p.council_id)).length,
      targets:new Set(plans.flatMap(s=>[...s.targets.keys()])).size,decisions:works.filter(r=>r.pending).length};
  }).filter(u=>narrow?u.works.length:(!f.pf.length && (f._cFromO || !f.c.length)) || u.councils);
  const goals=[...new Map(annual.cards.flatMap(s=>[...s.targets])).values()];
  const purpose=annual.cards.find(s=>f.pf.length?s.ref.portfolio_id && f.pf.length===1:
    (!f._cFromO && f.c.length)?s.ref.council_id && f.c.length===1:f.o.length?s.ref.org_id:s.key==='all')?.plan?.purpose;
  return {year,today,f,annual,rows,risks,milestones,decisions,tasks,links,councils,pf,loose,brands,units,goals,purpose,
    late:rows.filter(r=>r.health==='late'),overdue:milestones.filter(m=>!m.done && m.date<today),
    vacant:councils.reduce((sum,c)=>sum+(c.seats?.missing||0),0)};
}

// Resolve only work visible in the current scope. Related items retain their own home.
export function workBrief(model,id) {
  const work=model.rows.find(r=>r.id===id);
  if (!work) return null;
  const tasks=model.tasks.filter(t=>t.link_level==='item' && t.link_id===id);
  const open=tasks.filter(t=>!t.done).sort((a,b)=>(a.due_date||'9999').localeCompare(b.due_date||'9999'));
  const outgoing=model.links.filter(e=>e.row.id===id);
  const incoming=model.links.filter(e=>e.link.target_kind==='item' && e.link.target_id===id);
  return {work,open,done:tasks.length-open.length,outgoing,incoming,
    targets:[...model.annual.targets.values()].filter(t=>t.item_id===id),
    risks:model.risks.filter(e=>e.work.id===id),
    milestones:model.milestones.filter(e=>e.work.id===id && !e.done)};
}

// Shortest visible dependency paths. No inferred schedule changes.
export function impactOf(model,id) {
  const visible=new Map(model.rows.map(r=>[r.id,r]));
  if (!visible.has(id)) return [];
  const edges=new Map();
  for (const {row,link} of model.links) {
    if (link.role!=='depends' || link.target_kind!=='item' || !visible.has(row.id)) continue;
    if (!edges.has(link.target_id)) edges.set(link.target_id,new Set());
    edges.get(link.target_id).add(row.id);
  }
  const seen=new Set([id]), queue=[{work:visible.get(id),depth:0}];
  for (const {work,depth} of queue) {
    for (const next of edges.get(work.id)||[]) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push({work:visible.get(next),via:work,depth:depth+1});
    }
  }
  return queue.slice(1);
}
