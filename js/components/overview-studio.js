import { renderOrbit } from '../views/orbit.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { targetHref, targetName, LINK_ROLES, visibleLinks } from '../links-model.js';
import { overviewRows } from '../org-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { icon } from '../icons.js';
import { beside } from '../ar.js';
import { countedWork } from '../health-model.js';

import { bindJourney } from './overview-journey.js';
import { treeHref } from '../created-by-model.js';
import { councilHref } from '../council-card-model.js';
import { NO_ORG_LABEL } from '../entity-group-model.js';

const choices = [['cards','overview','ملخص'],['orbit','orbit','المدار'],['tree','tree','الشجرة'],['grid','matrix','المحافظ'],['network','structure','الروابط'],['tasks','tasks','المهام']];
const urlOf = (view, params) => '#' + view + '?' + new URLSearchParams(params);
const link = (view, params) => attr(urlOf(view,params));
const title = r => nm(r.name_ar || r.name || '—');
const option = (id,label,sel) => `<option value="${attr(id)}"${id===sel?' selected':''}>${esc(label)}</option>`;
function artwork(n) {
  return `<svg viewBox="0 0 320 210" aria-hidden="true" class="vs-art"><g transform="translate(160 105)" fill="none" stroke="currentColor">
  ${[0,60,120].map(a=>`<ellipse rx="118" ry="53" transform="rotate(${a})"/>`).join('')}
  <circle r="78" stroke-dasharray="2 6"/><circle r="43"/>
  <g class="vs-spin">${Array.from({length:Math.min(n,16)},(_,i)=>`<circle r="5" cx="78" transform="rotate(${360*i/Math.min(n,16)})" fill="currentColor"/>`).join('')}</g>
  <path d="M0 -26L26 0 0 26 -26 0Z" fill="currentColor"/><path d="M0 -15L15 0 0 15 -15 0Z" class="vs-core"/></g></svg>`;
}

/* مضيفه [data-studio-host] داخل «نظرة» الكيان، أو .hm-page في الملخص؛ والمنظور المختار يخفي جيرانه وحدهم.
   readOnly: «القيادة» بلا بناء ولا نقل */
export function mountStudio(root,store,router,params,org,{canSeeTree=true,readOnly=false}={}) {
  const slot = root.querySelector('[data-studio-host]'), page = slot || root.querySelector('.hm-page');
  if (!page) return;
  const model = overviewRows(store,org?.id,params);
  const {all,byId,pool,works,council,pf,councils,portfolios,tasks,bid,selectedPf,selectedCouncils} = model;
  const liveN = works.filter(countedWork).length;   /* P1a: بلا المنجز كالملخص */
  const owner = !readOnly && store.canWrite && !store.isProposer && (store.auth ? store.auth.isOwner : store.adapter?.localIsOwner?.() !== false);
  const tabs = choices.filter(([key])=> (key!=='tasks' || store.tasksEnabled) && (key!=='tree' || canSeeTree));
  const mode = tabs.some(([k])=>k===params.look) ? params.look : 'cards';
  const scope = {f_o:org?.id || '',f_b:bid || '',f_c:[...selectedCouncils].join(',') || council?.id || '',f_pf:[...selectedPf].join(','),...(params.f_e?{f_e:params.f_e}:{})};
  function route(look, cid=scope.f_c, pid=scope.f_pf, format=link) {
    const oid = byId.get(cid)?.org_id || org?.id || '';
    return format(oid?'org':'home',{...scope,...(oid?{o:oid}:{}),f_o:oid,f_c:cid,f_pf:pid,look});
  }
  const orgName = c => nm(store.orgOf(c.id)?.name_ar || NO_ORG_LABEL);
  const select = (key,label,items) => `<label>${label}<select data-focus="${key}"><option value="">الكل</option>${items.join('')}</select></label>`;
  const scoped = !!(selectedCouncils.size || selectedPf.size || params.f_e);
  const clear = link(org?'org':'home',{f_o:org?.id || '',...(org?{o:org.id}:{}),f_b:scope.f_b,look:mode});
  const options = (rows, value, plural, label) => {
    const items = rows.map(r=>option(r.id,label(r),value));
    if (value && !rows.some(r=>r.id===value)) {
      const count = value.split(',').length;
      items.unshift(option(value,count>1 ? plural+' · '+count : 'غير متاح في هذا النطاق',value));
    }
    return items;
  };
  const pfOptions = pool.filter(p=>selectedCouncils.size ? selectedCouncils.has(p.council_id) : !council || p.council_id===council.id);
  const custom = mode!=='cards' || scoped;
  if (custom) for (const node of slot ? slot.closest('[data-og-overview]').children : page.children) if (!slot || !node.contains(slot)) node.hidden=true;
  const heading = pf || council || (bid && store.brands.find(b=>b.id===bid)) || org;
  const stat = (look,count,label) => `<a href="${route(look==='tree'&&!canSeeTree?'cards':look)}"><strong class="tnum">${count}</strong>${label}</a>`;
  const buttons = [['org','كيان'],['council','مجلس'],['portfolio','محفظة'],['brand','براند'],['project','مشروع'],['task','مهمة']];
  const host = document.createElement('div');
  host.className='vs';
  host.innerHTML=`<section class="vs-stage"><div><span class="vs-kicker">${esc(nm(org?.name_ar || 'منظومة قيمة'))}　 /　 الملخص</span>
    <h2>${heading ? esc(title(heading)) : 'المشهد الشامل'}</h2>
    <div class="vs-stats">${!org?stat('tree',store.orgs.length,beside(store.orgs.length,'org')):''}${stat('tree',councils.length,beside(councils.length,'council'))}${stat('grid',portfolios.length,beside(portfolios.length,'portfolio'))}${stat('orbit',liveN,beside(liveN,'work'))}</div>
    </div>${artwork(councils.length)}
    <div class="vs-cta"><a data-executive href="${link('roadmap',{...scope,view:'executive',year:'2027'})}">${icon('overview')} الملف التنفيذي ←</a><a href="${link('roadmap',{...scope,view:'overview',year:'2027'})}">${icon('roadmap')} خطة ٢٠٢٧ ←</a>
    ${owner?'<button data-build aria-expanded="false">＋ رحلة البناء</button>':''}</div></section>
    <div data-journey hidden><div class="vs-flow">${buttons.filter(([k])=>k!=='task'||store.tasksEnabled).map(([k,v],i)=>`<button data-add-step="${k}"><b>${i+1}</b>${v}</button>`).join('')}</div>
    <div data-builder hidden class="card og-card"></div></div>
    <div class="vs-tools"><nav aria-label="مناظير النظرة">${tabs.map(([key,i,label])=>`<a href="${route(key)}" ${mode===key?'aria-current="page"':''}>${icon(i)}${label}</a>`).join('')}</nav>
    <div class="vs-filters">${select('c','المجلس',options(all,scope.f_c,'مجالس',c=>org?title(c):orgName(c)+' · '+title(c)))}
    ${select('p','المحفظة',options(pfOptions,scope.f_pf,'محافظ',p=>council?title(p):title(byId.get(p.council_id))+' · '+title(p)))}
    ${params.f_e?'<span>تصفية بالجهة</span>':''}
    ${scoped?`<a href="${clear}">مسح</a>`:''}</div></div>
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
    <a href="${attr(councilHref(c.id,'seats'))}">المقاعد ←</a>
    ${inCouncil(c.id).map(portfolio).join('') || '<p>لا محافظ بعد</p>'}
    ${works.filter(w=>!w.home.portfolioId && w.home.councilId===c.id).map(row).join('')}</div>`;
  const grid = content=>`<div class="vs-grid">${content || empty}</div>`;
  const more = (v,p,text)=>`<a class="btn sm" href="${link(v,{...scope,...p})}">${esc(text)} ←</a>`;
  if(mode==='tree'){
    const groups=[...store.orgs,{id:'',name_ar:NO_ORG_LABEL}].filter(o=>!org || o.id===org.id);
    scene.innerHTML=`<a class="btn sm" href="${attr(treeHref(org?.id))}">الشجرة كاملة ←</a>`+' '+more('map',{key:pf?'portfolio:'+pf.id:council?'council:'+council.id:'cmo'},'الخريطة')+
      (owner?'<p>اسحب المجلس إلى الكيان أو المحفظة إلى المجلس، أو استخدم «نقل» لمراجعة الوجهة.</p>':'')+
      grid(groups.map(o=>({o,list:councils.filter(c=>(c.org_id||'')===o.id)})).filter(g=>!scoped||g.list.length)
      .map(({o,list})=>`<section class="vs-org" data-drop-o="${attr(o.id)}"><h3>${o.id?`<a href="${link('org',{o:o.id,f_o:o.id,look:'tree'})}">${esc(title(o))} ←</a>`:NO_ORG_LABEL}</h3>${list.map(branch).join('') || '<p>لا مجالس بعد</p>'}</section>`).join(''));
  } else if(mode==='grid'){
    scene.innerHTML=more('board',{},'الأعمال')+' '+(org?more('org',{o:org.id,tab:'portfolios'},'محافظ الكيان'):more('councils',{gv:'pf',f_o:''},'كل المحافظ'))+
      grid(portfolios.map(p=>`<section class="vs-org"><small>${esc(orgName(byId.get(p.council_id)))} · ${esc(title(byId.get(p.council_id)))}</small>${portfolio(p)}</section>`).join(''));
  } else if(mode==='orbit'){
    const orbitScope = {...scope,...(council?{c:council.id}:{}),...(pf?{pf:pf.id}:{})};
    scene.innerHTML=more('orbit',orbitScope,'توسيع المدار')+'<div data-orbit-host></div>';
    renderOrbit(scene.querySelector('[data-orbit-host]'),store,router,orbitScope);
  } else if(mode==='network'){
    const ids=new Set(works.map(w=>w.id));
    const receiving = new Set(councils.map(c=>c.id));
    const links=[], incoming=new Map();
    for (const {link:l,row:work,target,home} of visibleLinks(store.full).entries({includeLocal:true})) {
      if (ids.has(work.id)) { links.push(l); continue; }
      if (!receiving.has(target.councilId) || (selectedPf.size && !selectedPf.has(target.pfId)) || (bid && work.brand_id!==bid)) continue;
      if (selectedPf.size ? selectedPf.has(home.portfolioId) : receiving.has(home.councilId)) continue;
      if (!incoming.has(work.id)) incoming.set(work.id,{work,home,roles:new Set()});
      incoming.get(work.id).roles.add(LINK_ROLES[l.role]?.ar || 'ارتباط');
    }
    const related = group(links,l=>l.item_id);
    const shared = [...incoming.values()].map(({work,home,roles})=>{
      const origin=store.orgOf(home.councilId);
      return `<section class="vs-org" data-incoming="${attr(work.id)}">
        <small>🔗 من ${esc(nm(origin?.name_ar || NO_ORG_LABEL))}</small>
        <a class="vs-work" href="${attr(targetHref('item',work.id))}">${esc(title(work))} ←</a>
        <p>${esc([...roles].join(' · '))}</p>
        <a href="${attr(home.portfolioId ? targetHref('portfolio',home.portfolioId) : targetHref('council',home.councilId))}">فتح موطن العمل ←</a>
      </section>`;
    }).join('');
    const local=works.filter(w=>w.brand_id || related(w.id).length).map(w=>{
        const b=store.brands.find(r=>r.id===w.brand_id);
        return `<section class="vs-org">${row(w)}${b?more('brands',{b:b.id},title(b)):''}
          <p>${esc(title(byId.get(w.home.councilId)))} · ${related(w.id).length} روابط</p>
          ${related(w.id).map(l=>`<a class="vs-work" href="${attr(targetHref(l.target_kind,l.target_id))}"><small>${esc(LINK_ROLES[l.role]?.ar || 'ارتباط')}</small> ${esc(targetName(store.full,l.target_kind,l.target_id))} ←</a>`).join('')}</section>`;
      }).join('');
    scene.innerHTML=more('map',{mt:'rel'},'خريطة العلاقات')+' '+more('map',{},'الخريطة')+
      (shared?`<h3>أعمال مشتركة من خارج النطاق · ${incoming.size}</h3>`+grid(shared):'')+
      (local||!shared?(shared?'<h3>روابط أعمال النطاق</h3>':'')+grid(local):'');
  } else if(mode==='tasks'){
    scene.innerHTML=more('tasks',{},'كل مهامي')+' <button class="btn sm" data-add-step="task">＋ مهمة مرتبطة</button>'+
      (tasks.length?'<button class="btn sm" data-export-tasks>تصدير مهام النطاق · JSON</button>':'')+
      grid(tasks.map(t=>`<a class="vs-org" href="${link('tasks',{node:t.link_level+':'+t.link_id})}"><small>${t.done?'✓ مكتملة':'قيد المتابعة'} · ${esc(t.due_date||'دون موعد')}</small><h3>${esc(t.title)}</h3></a>`).join(''));
  } else if(scoped) scene.innerHTML=more('roadmap',{view:'board'},'لوحة المجلس')+' '+
    (council?`<a class="btn sm" href="${attr(councilHref(council.id,'seats'))}">المقاعد ←</a>`:'')+grid(councils.map(branch).join(''));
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
