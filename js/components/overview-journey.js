import { nameText as nm } from '../terms.js';   /* اسم المجلس للعرض */
import { sharingOn } from '../task-core.js';
import { openTaskForm } from './task-form.js';
import { escapeText } from '../utils.js';
import { sessionPrefs } from '../prefs.js';
import { openForm } from './modal.js';
import { openBuilder } from './structure-builder.js';
import { toastSuccess, toastError, toastUndo } from './toast.js';
import { personOptions } from '../governance-model.js';
import { uid } from '../models.js';
import { NO_ORG_LABEL } from '../entity-group-model.js';

const field = (name,label,options,value='') => ({name,label,options:[{value:'',label:'اختر…'},...options],type:'select',value,required:true});
const choice = (r,parent='') => ({value:r.id,label:parent+nm(r.name_ar || r.name)});
const safe = fn => async d => {
  try { return await fn(d); }
  catch(e) { toastError(e.message); return false; }
};

/* نقل مجلس إلى كيان أو محفظة إلى مجلس: معاينة وحراسة تغيّر الهيكل و«تراجع». تستعمله «نظرة» والشجرة */
export function relocation(store,router,kind,id,destination,follow,back=()=>router.refresh()) {   /* back: إعادة الرسم بعد «تراجع» */
  const council=kind==='council';
  const source=(council?store.councils:store.full.portfolios).find(r=>r.id===id);
  if (!source) return;
  const before=council?source.org_id||'__general':source.council_id;
  const targets=council?[...store.orgs.map(o=>choice(o)),{value:'__general',label:NO_ORG_LABEL}]:
    store.councils.filter(c=>!c._virtual).map(c=>choice(c,(store.orgOf(c.id)?.name_ar||NO_ORG_LABEL)+' · '));
  const options=targets.filter(t=>t.value!==before);
  if (!options.length) return toastError('أضف وجهة أخرى قبل النقل');
  const childrenOf=()=>council?(store.full.portfolios||[]).filter(p=>p.council_id===id):(store.full.concepts||[]).filter(c=>c.portfolio_id===id);
  const children=childrenOf();
  const fingerprint=()=>JSON.stringify([
    council?store.councils.find(c=>c.id===id)?.org_id:store.full.portfolios.find(p=>p.id===id)?.council_id,
    childrenOf().map(c=>[c.id,c.council_id]).sort()
  ]);
  const previous=fingerprint();
  openForm({title:'نقل «'+nm(source.name_ar)+'»',danger:true,confirmLabel:'تأكيد النقل',
    intro:'الموضع الحالي · '+escapeText(targets.find(t=>t.value===before)?.label || NO_ORG_LABEL)+
      '<br>يشمل النقل '+children.length+(council?' محفظة':' خط عمل')+' وقد تتغيّر صلاحيات الوصول إلى الأعمال المرتبطة.',
    fields:[field('dest',council?'الكيان الجديد':'المجلس الجديد',options,destination)],
    confirm:safe(async d=>{
      if (!options.some(t=>t.value===d.dest)) return false;
      const valid=council ? d.dest==='__general'||store.orgs.some(o=>o.id===d.dest) : store.councils.some(c=>c.id===d.dest);
      if (!valid || previous!==fingerprint()) throw new Error('تغيّر الهيكل. راجع الوجهة ومحتوياتها من جديد');
      const ops=council?[{op:'update',table:'councils',id,patch:{org_id:d.dest==='__general'?null:d.dest}}]:
        [{op:'update',table:'portfolios',id,patch:{council_id:d.dest}},
          ...children.map(c=>({op:'update',table:'concepts',id:c.id,patch:{council_id:d.dest}}))];
      const snapshot=await store.applySetupOps(ops,'structure_apply');
      const moved=fingerprint();
      const from=location.hash;
      if (follow) follow(d.dest); else router.refresh();
      const to=location.hash;
      toastUndo('تم النقل',async()=>{
        if (moved!==fingerprint()) return toastError('تغيّر الهيكل بعد النقل. راجع الموضع الحالي قبل التراجع');
        await store.undoStructure(snapshot);
        if (location.hash===to && from!==to) location.hash=from;
        else back();
      });
    })});
}

export function bindJourney(host,store,router,m,owner) {
  const journey=host.querySelector('[data-journey]');
  const build=host.querySelector('[data-build]');
  const key='mw:journey:'+store.myUserId;
  const lastBrand=sessionPrefs.get(key+':brand');
  const lastProject=sessionPrefs.get(key+':project');
  const project=m.works.find(w=>w.id===lastProject);
  const brand=store.brands.find(b=>b.id===lastBrand && b.org_id===m.oid && (!m.pf || b.portfolio_id===m.pf.id));
  if(build){
    const next=!store.orgs.length?'org':!m.councils.length?'council':!m.portfolios.length?'portfolio':
      project && store.tasksEnabled?'task':brand || m.bid?'project':'brand';
    journey.querySelector('[data-add-step="'+next+'"]')?.setAttribute('aria-current','step');
    const expand=on=>{ journey.hidden=!on; build.setAttribute('aria-expanded',String(on)); };
    expand(sessionPrefs.get(key)==='1');
    build.onclick=()=>{expand(journey.hidden);sessionPrefs.set(key,journey.hidden?'0':'1');};
  }
  const done=()=>router.refresh();
  const focus=(oid,cid='',pid='',look='tree')=>{
    const route=(oid?'org':'home')+'?'+new URLSearchParams({...(oid?{o:oid}:{}),f_o:oid||'',f_b:'',f_c:cid,f_pf:pid,look});
    if (location.hash==='#'+route) done(); else location.hash=route;
  };
  const pfOptions=m.portfolios.map(p=>choice(p,nm(m.byId.get(p.council_id).name_ar)+' · '));
  const pfField=field('pf','المحفظة',pfOptions,m.pf?.id);
  const name={name:'name',label:'الاسم',required:true};
  const add=async step=>{
    if(step==='task' && store.tasksEnabled){
      const targets=[...m.works.map(w=>['item',w,'عمل']),...m.taskPfs.map(p=>['portfolio',p,'محفظة']),
        ...m.taskCouncils.map(c=>['council',c,'مجلس']),...m.taskBrands.map(b=>['brand',b,'براند'])];
      if(!targets.length)return toastError('اختر نطاقاً يضم مجلساً أو عملاً أولاً');
      const options=targets.map(([level,r,label])=>({value:level+':'+r.id,label:label+' · '+nm(r.name_ar||r.name)}));
      const suggested=project?'item:'+project.id:m.pf?'portfolio:'+m.pf.id:m.council?'council:'+m.council.id:m.bid?'brand:'+m.bid:'';
      if(sharingOn(store.full)){
        const [level,id]=options.some(o=>o.value===suggested)?[suggested.slice(0,suggested.indexOf(':')),suggested.slice(suggested.indexOf(':')+1)]:[];
        return openTaskForm(store,{title:'مهمة مرتبطة',link:level?{link_level:level,link_id:id}:null,after:done});
      }
      return openForm({title:'مهمة مرتبطة',fields:[{...name,label:'المهمة'},field('node','تتبع',options,options.some(o=>o.value===suggested)?suggested:''),
        {name:'due',type:'date',label:'موعد الإنجاز'},...(store.full.features?.governance?[{name:'person',type:'select',label:'المسؤول',options:[{value:'',label:'دون إسناد'},...personOptions(store.full)]}]:[])],
        confirm:safe(async d=>{
          const [level,r]=targets[options.findIndex(x=>x.value===d.node)];
          await store.taskCreate({title:d.name,link_level:level,link_id:r.id,due_date:d.due||null,...(d.person?{assignee_individual_id:d.person}:{})});
          toastSuccess('حُفظت المهمة في مهامي');done();
        })});
    }
    if(!owner)return;
    if(step==='org')return openBuilder(host.querySelector('[data-builder]'),store,id=>focus(id));
    if(step==='council')return (await import('../views/councils.js')).councilForm(store,router,null,m.oid,c=>focus(c.org_id,c.id));
    if(step==='portfolio')return (await import('../views/portfolios.js')).portfolioForm(store,null,done,m.council?.id,p=>focus(store.orgOf(p.council_id)?.id,p.council_id,p.id,'grid'));
    if(step==='brand'){
      if(!store.orgs.length)return toastError('أنشئ الكيان أولاً');
      return openForm({title:'براند جديد',fields:[name,field('org','الكيان',store.orgs.map(o=>choice(o)),m.oid),
        ...(store.full.features?.brandJourney?[{...pfField,required:false,label:'محفظة البراند (اختياري)'}]:[])],
        confirm:safe(async d=>{
          if(store.brands.some(b=>b.name?.trim()===d.name)) throw new Error('يوجد براند بهذا الاسم');
          const row=await store.actCreate('brands',{id:uid('brand'),name:d.name,org_id:d.org,is_active:true,...(d.pf?{portfolio_id:d.pf}:{})});
          if (!row) return false;
          sessionPrefs.set(key+':brand',row.id);
          sessionPrefs.remove(key+':project');
          toastSuccess('أُضيف البراند');done();
        })});
    }
    if(!pfOptions.length)return toastError('أنشئ محفظة في هذا النطاق أولاً');
    openForm({title:'مشروع جديد',fields:[name,pfField,{name:'brand',type:'select',label:'البراند',value:m.bid||brand?.id||'',options:[
      {value:'',label:'دون براند'},...store.brands.map(b=>choice(b))]}],
      confirm:safe(async d=>{
        const row=await store.createFlatWork('project',{name:d.name,portfolioId:d.pf,brandId:d.brand||null});
        if (!row) return false;
        sessionPrefs.set(key+':project',row.id);
        toastSuccess('أُضيف المشروع');done();
      })});
  };
  host.querySelectorAll('[data-add-step]').forEach(b=>b.onclick=()=>add(b.dataset.addStep).catch(e=>toastError(e.message)));
  if(!owner)return;
  const move=(kind,id,dest)=>{
    const follow=kind==='council' && m.oid ? oid=>focus(oid==='__general'?'':oid,id,m.pf?.id) :
      kind==='portfolio' && (m.oid || m.council) ? cid=>focus(store.orgOf(cid)?.id,cid,id,'grid') : null;
    relocation(store,router,kind,id,dest,follow);
  };
  let dragging;
  host.querySelectorAll('[data-move]').forEach(b=>{
    b.onclick=()=>move(b.dataset.move,b.dataset.id);
    b.ondragstart=e=>{dragging=b.dataset;e.dataTransfer.setData('text/plain',b.dataset.id);};
    b.ondragend=()=>{dragging=null;host.querySelectorAll('.vs-over').forEach(el=>el.classList.remove('vs-over'));};
  });
  host.querySelectorAll('[data-drop-o],[data-drop-c]').forEach(zone=>{
    const match=()=>dragging && dragging.move===('dropO' in zone.dataset?'council':'portfolio');
    zone.ondragover=e=>{if(match()){e.preventDefault();zone.classList.add('vs-over');}};
    zone.ondragleave=e=>{if(!zone.contains(e.relatedTarget))zone.classList.remove('vs-over');};
    zone.ondrop=e=>{
      if(!match())return;
      e.preventDefault();zone.classList.remove('vs-over');
      move(dragging.move,dragging.id,zone.dataset.dropC||zone.dataset.dropO||'__general');
    };
  });
}
