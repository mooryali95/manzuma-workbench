import { escapeText } from '../utils.js';
import { sessionPrefs } from '../prefs.js';
import { openForm } from './modal.js';
import { openBuilder } from './structure-builder.js';
import { toastSuccess, toastError, toastUndo } from './toast.js';
import { personOptions } from '../governance-model.js';
import { uid } from '../models.js';

const field = (name,label,options,value='') => ({name,label,options:[{value:'',label:'اختر…'},...options],type:'select',value,required:true});
const choice = (r,parent='') => ({value:r.id,label:parent+(r.name_ar || r.name)});
const safe = fn => async d => {
  try { return await fn(d); }
  catch(e) { toastError(e.message); return false; }
};

function relocation(store,router,kind,id,destination) {
  const council=kind==='council';
  const source=(council?store.councils:store.full.portfolios).find(r=>r.id===id);
  if (!source) return;
  const before=council?source.org_id||'__general':source.council_id;
  const targets=council?[...store.orgs.map(o=>choice(o)),{value:'__general',label:'عام'}]:
    store.councils.filter(c=>!c._virtual).map(c=>choice(c,(store.orgOf(c.id)?.name_ar||'عام')+' · '));
  const options=targets.filter(t=>t.value!==before);
  if (!options.length) return toastError('أضف وجهة أخرى قبل النقل');
  const children=council?store.full.portfolios.filter(p=>p.council_id===id):store.full.concepts.filter(c=>c.portfolio_id===id);
  openForm({title:'نقل «'+source.name_ar+'»',danger:true,confirmLabel:'تأكيد النقل',
    intro:'الموضع الحالي · '+escapeText(targets.find(t=>t.value===before)?.label || 'عام')+
      '<br>يشمل النقل '+children.length+(council?' محفظة':' خط عمل')+' وقد تتغيّر صلاحيات الوصول إلى الأعمال المرتبطة.',
    fields:[field('dest',council?'الكيان الجديد':'المجلس الجديد',options,destination)],
    confirm:safe(async d=>{
      if (!options.some(t=>t.value===d.dest)) return false;
      const ops=council?[{op:'update',table:'councils',id,patch:{org_id:d.dest==='__general'?null:d.dest}}]:
        [{op:'update',table:'portfolios',id,patch:{council_id:d.dest}},
          ...children.map(c=>({op:'update',table:'concepts',id:c.id,patch:{council_id:d.dest}}))];
      const snapshot=await store.applySetupOps(ops,'structure_apply');
      router.refresh();
      toastUndo('تم النقل',async()=>{await store.undoStructure(snapshot);router.refresh();});
    })});
}

export function bindJourney(host,store,router,m,owner) {
  const journey=host.querySelector('[data-journey]');
  const build=host.querySelector('[data-build]');
  if(build){
    const key='mw:journey:'+store.myUserId;
    const expand=on=>{ journey.hidden=!on; build.setAttribute('aria-expanded',String(on)); };
    expand(sessionPrefs.get(key)==='1');
    build.onclick=()=>{expand(journey.hidden);sessionPrefs.set(key,journey.hidden?'0':'1');};
  }
  const done=()=>router.refresh();
  const pfOptions=m.portfolios.map(p=>choice(p,m.byId.get(p.council_id).name_ar+' · '));
  const pfField=field('pf','المحفظة',pfOptions,m.pf?.id);
  const name={name:'name',label:'الاسم',required:true};
  const add=async step=>{
    if(step==='task' && store.tasksEnabled){
      const targets=[...m.works.map(w=>['item',w,'عمل']),...m.portfolios.map(p=>['portfolio',p,'محفظة']),
        ...(!m.pf?m.councils.map(c=>['council',c,'مجلس']):[])];
      if(!targets.length)return toastError('اختر نطاقاً يضم مجلساً أو عملاً أولاً');
      const options=targets.map(([level,r,label])=>({value:level+':'+r.id,label:label+' · '+(r.name_ar||r.name)}));
      return openForm({title:'مهمة مرتبطة',fields:[{...name,label:'المهمة'},field('node','تتبع',options,m.pf?'portfolio:'+m.pf.id:m.council?'council:'+m.council.id:''),
        {name:'due',type:'date',label:'موعد الإنجاز'},...(store.full.features?.governance?[{name:'person',type:'select',label:'المسؤول',options:[{value:'',label:'دون إسناد'},...personOptions(store.full)]}]:[])],
        confirm:safe(async d=>{
          const [level,r]=targets[options.findIndex(x=>x.value===d.node)];
          await store.taskCreate({title:d.name,link_level:level,link_id:r.id,due_date:d.due||null,...(d.person?{assignee_individual_id:d.person}:{})});
          toastSuccess('حُفظت المهمة في مهامي');done();
        })});
    }
    if(!owner)return;
    if(step==='org')return openBuilder(host.querySelector('[data-builder]'),store,done);
    if(step==='council')return (await import('../views/councils.js')).councilForm(store,router,null,m.oid);
    if(step==='portfolio')return (await import('../views/portfolios.js')).portfolioForm(store,null,done,m.council?.id);
    if(step==='brand'){
      if(!store.orgs.length)return toastError('أنشئ الكيان أولاً');
      return openForm({title:'براند جديد',fields:[name,field('org','الكيان',store.orgs.map(o=>choice(o)),m.oid),
        ...(store.full.features?.brandJourney?[{...pfField,required:false,label:'محفظة البراند (اختياري)'}]:[])],
        confirm:safe(async d=>{
          if(store.brands.some(b=>b.name?.trim()===d.name)) throw new Error('يوجد براند بهذا الاسم');
          await store.actCreate('brands',{id:uid('brand'),name:d.name,org_id:d.org,is_active:true,...(d.pf?{portfolio_id:d.pf}:{})});
          toastSuccess('أُضيف البراند');done();
        })});
    }
    if(!pfOptions.length)return toastError('أنشئ محفظة في هذا النطاق أولاً');
    openForm({title:'مشروع جديد',fields:[name,pfField,{name:'brand',type:'select',label:'البراند',value:m.bid||'',options:[
      {value:'',label:'دون براند'},...store.brands.map(b=>choice(b))]}],
      confirm:safe(async d=>{
        await store.createFlatWork('project',{name:d.name,portfolioId:d.pf,brandId:d.brand||null});
        toastSuccess('أُضيف المشروع');done();
      })});
  };
  host.querySelectorAll('[data-add-step]').forEach(b=>b.onclick=()=>add(b.dataset.addStep).catch(e=>toastError(e.message)));
  if(!owner)return;
  let dragging;
  host.querySelectorAll('[data-move]').forEach(b=>{
    b.onclick=()=>relocation(store,router,b.dataset.move,b.dataset.id);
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
      relocation(store,router,dragging.move,dragging.id,zone.dataset.dropC||zone.dataset.dropO||'__general');
    };
  });
}
