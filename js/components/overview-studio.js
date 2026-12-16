import { renderOrbit } from '../views/orbit.js';
import { targetHref, targetName, LINK_ROLES, visibleLinks } from '../links-model.js';
import { brandScopeCouncilIds } from '../level-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { resolveHome } from '../hierarchy-model.js';
import { icon } from '../icons.js';

import { bindJourney } from './overview-journey.js';

const choices = [['cards','overview','ملخص'],['orbit','orbit','المدار'],['tree','tree','الشجرة'],['grid','matrix','المحافظ'],['network','structure','الروابط'],['tasks','tasks','المهام']];
const urlOf = (view, params) => '#' + view + '?' + new URLSearchParams(params);
const link = (view, params) => attr(urlOf(view,params));
const title = r => r.name_ar || r.name || '—';
const option = (id,label,sel) => `<option value="${attr(id)}"${id===sel?' selected':''}>${esc(label)}</option>`;
const active = r => !r.deleted_at && r.is_active !== false && r.status !== 'archived' && !r.archived_at;

export function overviewRows(store, oid, params) {
  const f = store.full;
  const bid = params.f_b;
  const orgCouncils = store.councils.filter(c => !c._virtual && (!oid || c.org_id === oid));
  const permitted = bid ? new Set(brandScopeCouncilIds(f,bid,oid)) : null;
  const all = orgCouncils.filter(c => !permitted || permitted.has(c.id));
  const byId = new Map(all.map(c => [c.id,c]));
  const pool = (f.portfolios || []).filter(p => active(p) && byId.has(p.council_id));
  const pf = pool.find(p => p.id === params.f_pf);
  const council = byId.get(pf?.council_id || params.f_c);
  const councils = council ? [council] : all;
  const portfolios = pool.filter(p => (!council || p.council_id === council.id) && (!pf || p.id === pf.id));
  const works = ['products','initiatives','projects'].flatMap(t => (f[t] || []).filter(active)).flatMap(r => {
    const h = resolveHome(r,f);
    if (!byId.has(h.councilId) || (council && council.id !== h.councilId) || (pf && pf.id !== h.portfolioId) || (bid && r.brand_id !== bid)) return [];
    return [{...r,home:h}];
  });
  const targets = new Set([...(pf?[]:councils).map(c=>'council:'+c.id), ...portfolios.map(p=>'portfolio:'+p.id),...works.map(w=>'item:'+w.id)]);
  if (!council) for(const brand of store.brands || []) {
    if(bid ? brand.id===bid : !oid || brand.org_id===oid) targets.add('brand:'+brand.id);
  }
  const tasks = (f.tasks || []).filter(t => !t.deleted_at && targets.has(t.link_level+':'+t.link_id));
  return {oid,all,byId,pool,works,council,pf,councils,portfolios,tasks,bid};
}

function artwork(n) {
  return `<svg viewBox="0 0 320 210" aria-hidden="true" class="vs-art"><g transform="translate(160 105)" fill="none" stroke="currentColor">
  ${[0,60,120].map(a=>`<ellipse rx="118" ry="53" transform="rotate(${a})"/>`).join('')}
  <circle r="78" stroke-dasharray="2 6"/><circle r="43"/>
  <g class="vs-spin">${Array.from({length:Math.min(n,16)},(_,i)=>`<circle r="5" cx="78" transform="rotate(${360*i/Math.min(n,16)})" fill="currentColor"/>`).join('')}</g>
  <path d="M0 -26L26 0 0 26 -26 0Z" fill="currentColor"/><path d="M0 -15L15 0 0 15 -15 0Z" class="vs-core"/></g></svg>`;
}

export function mountStudio(root,store,router,params,org) {
  const page = root.querySelector('.hm-page,.og-page');
  if (!page) return;
  const model = overviewRows(store,org?.id,params);
  const {all,byId,pool,works,council,pf,councils,portfolios,tasks,bid} = model;
  const owner = store.canWrite && !store.isProposer && (store.auth ? store.auth.isOwner : store.adapter?.localIsOwner?.() !== false);
  const tabs = choices.filter(([key])=> key!=='tasks' || store.tasksEnabled);
  const mode = tabs.some(([k])=>k===params.look) ? params.look : 'cards';
  const scope = {f_o:org?.id || '',f_b:bid || '',f_c:council?.id || '',f_pf:pf?.id || ''};
  function route(look, cid=scope.f_c, pid=scope.f_pf, format=link) {
    const oid = byId.get(cid)?.org_id || org?.id || '';
    return format(oid?'org':'home',{...scope,...(oid?{o:oid}:{}),f_o:oid,f_c:cid,f_pf:pid,look});
  }
  const orgName = c => store.orgOf(c.id)?.name_ar || 'عام';
  const select = (key,label,items) => `<label>${label}<select data-focus="${key}"><option value="">الكل</option>${items.join('')}</select></label>`;
  const scoped = !!(council || pf);
  const custom = mode!=='cards' || scoped;
  if (custom) for (const node of page.children) node.hidden=true;
  const heading = pf || council || (bid && store.brands.find(b=>b.id===bid)) || org;
  const stat = (look,count,label) => `<a href="${route(look)}"><strong class="tnum">${count}</strong>${label}</a>`;
  const buttons = [['org','كيان'],['council','مجلس'],['portfolio','محفظة'],['brand','براند'],['project','مشروع'],['task','مهمة']];
  const host = document.createElement('div');
  host.className='vs';
  host.innerHTML=`<section class="vs-stage"><div><span class="vs-kicker">${esc(org?.name_ar || 'منظومة قيمة')}　 /　 نظرة</span>
    <h2>${heading ? esc(title(heading)) : 'المشهد الشامل'}</h2>
    <div class="vs-stats">${!org?stat('tree',store.orgs.length,'الكيانات'):''}${stat('tree',councils.length,'المجالس')}${stat('grid',portfolios.length,'المحافظ')}${stat('orbit',works.length,'الأعمال')}</div>
    </div>${artwork(councils.length)}
    <div class="vs-cta"><a href="${link('roadmap',{...scope,view:'overview',year:'2027'})}">${icon('roadmap')} خطة ٢٠٢٧ ←</a>
    ${owner?'<button data-build aria-expanded="false">＋ رحلة البناء</button>':''}</div></section>
    <div data-journey hidden><div class="vs-flow">${buttons.filter(([k])=>k!=='task'||store.tasksEnabled).map(([k,v],i)=>`<button data-add-step="${k}"><b>${i+1}</b>${v}</button>`).join('')}</div>
    <div data-builder hidden class="card og-card"></div></div>
    <div class="vs-tools"><nav aria-label="مناظير النظرة">${tabs.map(([key,i,label])=>`<a href="${route(key)}" ${mode===key?'aria-current="page"':''}>${icon(i)}${label}</a>`).join('')}</nav>
    <div class="vs-filters">${select('c','المجلس',all.map(c=>option(c.id,org?title(c):orgName(c)+' · '+title(c),council?.id)))}
    ${select('p','المحفظة',pool.filter(p=>!council||p.council_id===council.id).map(p=>option(p.id,council?title(p):title(byId.get(p.council_id))+' · '+title(p),pf?.id)))}
    ${scoped?`<a href="${route(mode,'','')}">مسح</a>`:''}</div></div>
    <section data-scene></section>`;
  page.prepend(host);
  host.querySelectorAll('select[data-focus]').forEach(el=>el.onchange=()=>{
    const p=pool.find(r=>r.id===el.value);
    const cid=el.dataset.focus==='c'?el.value:p?.council_id || scope.f_c;
    location.hash=route(mode,cid,el.dataset.focus==='p'?el.value:'',urlOf);
  });
  const scene = host.querySelector('[data-scene]');
  const row = w => `<a class="vs-work" href="${link('item',{id:w.id,...scope})}">${esc(title(w))} <small>${esc(w.entity_type || '')} ←</small></a>`;
  const move = (k,r) => owner ? `<button class="vs-move" draggable="true" data-move="${k}" data-id="${attr(r.id)}" aria-label="نقل ${attr(title(r))}">⠿ نقل</button>` : '';
  const empty = '<p class="vs-empty">لا نتائج في هذا النطاق.</p>';
  const group = (rows,key) => {
    const index = new Map();
    for(const r of rows){ const id=key(r); if(!index.has(id))index.set(id,[]); index.get(id).push(r); }
    return id=>index.get(id)||[];
  };
  const inPf=group(works,w=>w.home.portfolioId), inCouncil=group(portfolios,p=>p.council_id);
  const portfolio = p => `<div class="vs-pf"><div class="vs-line"><a href="${route('cards',p.council_id,p.id)}">${icon('portfolio')} ${esc(title(p))}</a>
    ${move('portfolio',p)}</div><details ${pf?'open':''}><summary>${inPf(p.id).length} عمل</summary>${inPf(p.id).map(row).join('') || empty}</details>
    <a href="${link('portfolio',{pf:p.id})}">فتح المحفظة ←</a></div>`;
  const branch = c => `<div class="vs-branch" data-drop-c="${attr(c.id)}"><div class="vs-line"><a href="${route('cards',c.id,'')}">${icon('councils')} ${esc(title(c))}</a>${move('council',c)}</div>
    <a href="${link('seats',{council:c.id})}">المقاعد ←</a>
    ${inCouncil(c.id).map(portfolio).join('') || '<p>لا محافظ بعد</p>'}
    ${works.filter(w=>!w.home.portfolioId && w.home.councilId===c.id).map(row).join('')}</div>`;
  const grid = content=>`<div class="vs-grid">${content || empty}</div>`;
  const more = (v,p,text)=>`<a class="btn sm" href="${link(v,{...scope,...p})}">${text} ←</a>`;
  if(mode==='tree'){
    const groups=[...store.orgs,{id:'',name_ar:'عام'}].filter(o=>!org || o.id===org.id);
    scene.innerHTML=more('map',{mt:'tree'},'الشجرة الكبرى')+' '+more('map',{key:pf?'portfolio:'+pf.id:council?'council:'+council.id:'cmo'},'الخريطة')+
      (owner?'<p>اسحب المجلس إلى الكيان أو المحفظة إلى المجلس، أو استخدم «نقل» لمراجعة الوجهة.</p>':'')+
      grid(groups.map(o=>({o,list:councils.filter(c=>(c.org_id||'')===o.id)})).filter(g=>!scoped||g.list.length)
      .map(({o,list})=>`<section class="vs-org" data-drop-o="${attr(o.id)}"><h3>${o.id?`<a href="${link('org',{o:o.id,f_o:o.id})}">${esc(title(o))} ←</a>`:'عام'}</h3>${list.map(branch).join('') || '<p>لا مجالس بعد</p>'}</section>`).join(''));
  } else if(mode==='grid'){
    scene.innerHTML=more('board',{},'لوحة المحافظ')+' '+more('lenses',{lv:'pf'},'مصفوفة الكيانات')+
      grid(portfolios.map(p=>`<section class="vs-org"><small>${esc(orgName(byId.get(p.council_id)))} · ${esc(title(byId.get(p.council_id)))}</small>${portfolio(p)}</section>`).join(''));
  } else if(mode==='orbit'){
    const orbitScope = {...scope,...(council?{c:council.id}:{}),...(pf?{pf:pf.id}:{})};
    scene.innerHTML=more('orbit',orbitScope,'توسيع المدار')+'<div data-orbit-host></div>';
    renderOrbit(scene.querySelector('[data-orbit-host]'),store,router,orbitScope);
  } else if(mode==='network'){
    const ids=new Set(works.map(w=>w.id));
    const links=[...visibleLinks(store.full).entries({includeLocal:true})].map(x=>x.link).filter(l=>ids.has(l.item_id));
    const related = group(links,l=>l.item_id);
    scene.innerHTML=more('relations',{},'شبكة العلاقات')+' '+more('map',{},'الخريطة')+
      grid(works.filter(w=>w.brand_id || related(w.id).length).map(w=>{
        const b=store.brands.find(r=>r.id===w.brand_id);
        return `<section class="vs-org">${row(w)}${b?more('brands',{b:b.id},title(b)):''}
          <p>${esc(title(byId.get(w.home.councilId)))} · ${related(w.id).length} روابط</p>
          ${related(w.id).map(l=>`<a class="vs-work" href="${attr(targetHref(l.target_kind,l.target_id))}"><small>${esc(LINK_ROLES[l.role]?.ar || 'ارتباط')}</small> ${esc(targetName(store.full,l.target_kind,l.target_id))} ←</a>`).join('')}</section>`;
      }).join(''));
  } else if(mode==='tasks'){
    scene.innerHTML=more('tasks',{},'كل مهامي')+' <button class="btn sm" data-add-step="task">＋ مهمة مرتبطة</button>'+
      (tasks.length?'<button class="btn sm" data-export-tasks>تصدير مهام النطاق · JSON</button>':'')+
      grid(tasks.map(t=>`<a class="vs-org" href="${link('tasks',{node:t.link_level+':'+t.link_id})}"><small>${t.done?'✓ مكتملة':'قيد المتابعة'} · ${esc(t.due_date||'دون موعد')}</small><h3>${esc(t.title)}</h3></a>`).join(''));
  } else if(scoped) scene.innerHTML=more('board',{},'لوحة المجلس')+' '+more('seats',{council:council.id},'المقاعد')+grid(branch(council));
  scene.querySelector('[data-export-tasks]')?.addEventListener('click',()=>{
    const rows=tasks.map(({id,title,done,due_date,link_level,link_id,assignee_individual_id})=>
      ({id,title,done,due_date,link_level,link_id,assignee_individual_id}));
    const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,tasks:rows},null,2)],{type:'application/json'}));
    const a=document.createElement('a');
    a.href=url; a.download='manzuma-tasks.json'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  bindJourney(host,store,router,model,owner);
}
