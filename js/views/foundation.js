import { planningScope, planParams } from '../council-data.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { annualModel } from '../annual-model.js';
import { foundations } from '../foundation-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { filterBarHtml, bindFilterBar } from '../filters.js';
import { toastError } from '../components/toast.js';
import { confirm, openForm } from '../components/modal.js';
import { linksOn, linkProblem } from '../links-model.js';
import { addLink, removeLink } from '../links-actions.js';
import { resolveHome } from '../hierarchy-model.js';
import { statusLabelAr } from '../models.js';
import { activeOn } from '../governance-model.js';
import { riyadhToday } from '../dates.js';

const title = r=>r.name_ar || r.name || '—';
const btn = (action,label,id='')=>`<button class="btn sm" data-found-${action}="${attr(id)}">${label}</button>`;
const url = (view,p)=>'#'+view+'?'+attr(new URLSearchParams(p).toString());

import { isLeadView } from '../components/hub-tabs.js';   /* R2 */
export function renderFoundation(root,store,router,params,opts={}) {
  const {f,state}=planningScope(store,params);
  const year=/^(20\d\d|2100)$/.test(params.year)?Number(params.year):2027;
  const full=store.full;
  const owner=store.auth ? store.auth.isOwner : store.adapter?.localIsOwner?.()===true;
  const annual=annualModel(store,year,f,state,owner);
  const write=owner && store.canWrite && !store.isProposer && !annual.limited && !isLeadView(opts);   /* R2: «القيادة» للقراءة: لا إنشاء ولا ربط ولا فك */
  const rows=foundations(store,annual).filter(r=>!r.scope.ref.portfolio_id || f.pf.length);
  const councils=store.councils.filter(c=>!c._virtual);
  const context=c=>[store.orgOf(c.id)?.name_ar,nm(title(c))].filter(Boolean).join(' · ');
  const route=(org,council,view='formation')=>({year,view,f_o:org?.id || (council && store.orgOf(council.id)?.id) || '',f_c:council?.id || ''});
  const go=(o,c)=>router.navigate('roadmap',route(o,c));
  const jump=(o,c)=>`<a href="${url('roadmap',route(o,c))}">${esc(c?context(c):title(o))} ←</a>`;
  const sponsors=new Map([...annual.plans.values()].filter(s=>s.ref.council_id).map(s=>[s.ref.council_id,s]));
  function sponsorPlan(e) {
    if (!e.work || !full.features?.annual) return '';
    const plan=sponsors.get(e.sponsor.id);
    const count=plan ? [...plan.targets.values()].filter(t=>t.item_id===e.work.id).length : 0;
    const href=url('roadmap',{...route(null,e.sponsor,'annual'),foundationWork:e.work.id});
    return `<a data-found-sponsor href="${href}">خطة المجلس المؤسّس · ${year} ←</a>
      <small>${!plan?'لم تُنشأ خطة للمجلس المؤسّس':count?'مستهدفات مرتبطة بالمشروع · '+count:'المشروع غير مرتبط بمستهدف في هذه الخطة'}</small>`;
  }
  const edge=(e,incoming)=>`<div class="fd-edge">
    ${e.work?`<a href="${url('item',{id:e.work.id})}">${esc(title(e.work))} ←</a>
    <small>${e.work.status ? esc(statusLabelAr(e.work.status))+' · ' : ''}${incoming?'مجلس المشروع':'يؤسس لمجلس'}</small>`
    : `<small>${incoming?'المجلس المؤسّس':'يؤسس لكيان'}</small>`}
    ${incoming?jump(null,e.sponsor):jump(e.org,e.target)}
    ${sponsorPlan(e)}
    ${write && incoming?btn('detach','فك الارتباط',e.link.id):''}</div>`;
  function card({scope:s,org,council,incoming,outgoing,seats,requirements,children}) {
    const id=council?.id;
    const planUrl=url('roadmap',route(org,council,'annual'));
    const orgName=council && store.orgOf(id)?.name_ar;
    return `<section class="card ap-card" data-found-card="${attr(s.key)}">
      <small>${esc([s.label,orgName].filter(Boolean).join(' / '))}</small>
      <h3>${esc(nm(s.name))}</h3>
      ${org || council ? `<section class="fd-step"><b>١　${org?'المجلس المؤسّس':'مشروع التأسيس'}</b>
        ${incoming.map(e=>edge(e,true)).join('') || '<p>لا توجد علاقة تأسيس ظاهرة.</p>'}
        ${write && (org?full.features?.governance:linksOn(store)) ? btn('attach',org?'ربط مجلس مؤسّس':'ربط عمل تأسيس'):''}
        ${write && council && linksOn(store) ? btn('project','＋ مشروع تأسيس'):''}</section>
      <section class="fd-step"><b>٢　${org?'هيكل الكيان':'تشكيل المجلس'}</b>
        ${org ? `<div class="fd-edge">${children.map(c=>jump(null,c)).join('') || 'لا مجالس تابعة بعد'}</div>
        ${write?btn('council','＋ مجلس تابع'):''}` : `<div class="fd-edge">
        ${seats?`<a href="${url('council',{id,sec:'seats'})}">المقاعد المثبتة　${seats.confirmed} / ${seats.total} · ${seats.complete?'مكتمل':'المتبقي '+seats.missing} ←</a>`:''}
        ${requirements?`<a href="${url('council',{id,sec:'reqs'})}">${requirements.seeded?esc(requirements.line):'إعداد المتطلبات'} ←</a>`:''}
        </div>`}</section>
      <section class="fd-step"><b>٣　الخطة التنفيذية · ${year}</b>
        ${full.features?.annual ? `<p>${s.plan?esc(s.plan.purpose):'لم تُنشأ خطة لهذا العام.'}</p>
          <a class="btn sm" href="${planUrl}">${s.plan?'المستهدفات · '+s.targets.size:write?'إنشاء الخطة':'عرض الخطط'} ←</a>`
          : '<p>الخطط السنوية غير مفعّلة.</p>'}
        <a class="btn sm" href="${url('roadmap',route(org,council,'board'))}">لوحة التنفيذ ←</a></section>`:''}
      ${outgoing.length?`<section class="fd-step"><b>أعمال التأسيس الصادرة</b>${outgoing.map(e=>edge(e,false)).join('')}</section>`:''}
    </section>`;
  }
  root.innerHTML=`<section class="ov-year">
    <header class="ov-banner"><div><span>الحوكمة · ${year}</span><h2>التأسيس والتنفيذ</h2></div>
    <div class="ap-line">${write?btn('org','＋ إنشاء كيان')+btn('new','＋ إنشاء مجلس'):''}
    <a class="btn sm" href="${url('roadmap',{...planParams(f),year,view:'annual'})}">الخطط السنوية ←</a></div></header>
    <div data-founder hidden class="card"></div>
    <p>يبقى مشروع التأسيس في محفظته. تُتابع المقاعد والمتطلبات والخطة التنفيذية بصورة مستقلة عن إنجاز المشروع.</p>
    ${filterBarHtml(store,f,{fields:['o','c','pf','b','e'],count:rows.length,search:false})}
    <div class="ap-grid">${rows.map(card).join('') || '<p>لا توجد علاقات تأسيس مطابقة للنطاق.</p>'}</div></section>`;
  bindFilterBar(root,f,nf=>router.navigate('roadmap',{...planParams(nf),view:'formation',year}));
  if (!write) return;
  const panel=root.querySelector('.ap-grid');
  const refresh=()=>{ if(panel.isConnected) renderFoundation(root,store,router,params,opts); };
  async function createCouncil(orgId) {
    const {councilForm}=await import('./councils.js');
    councilForm(store,router,null,orgId,c=>go(null,c));
  }
  (root.querySelector('[data-found-new]')||{}).onclick=()=>createCouncil(f.o.length===1?f.o[0]:null);
  (root.querySelector('[data-found-org]')||{}).onclick=async()=>{
    const {openBuilder}=await import('../components/structure-builder.js');
    const host=root.querySelector('[data-founder]');
    host.hidden=false;
    openBuilder(host,store,id=>go(id?{id}:null,null));
  };
  root.querySelectorAll('[data-found-card]').forEach(el=>{
    const {org,council,incoming}=rows.find(r=>r.scope.key===el.dataset.foundCard);
    el.querySelector('[data-found-council]')?.addEventListener('click',()=>createCouncil(org.id));
    el.querySelector('[data-found-project]')?.addEventListener('click',()=>{
      const options=[];
      for (const pf of full.portfolios || []) {
        const c=councils.find(r=>r.id===pf.council_id);
        if (c && c.id!==council.id && pf.is_active!==false && store.life.isLive('portfolios',pf))
          options.push({value:pf.id,label:context(c)+' / '+title(pf)});
      }
      if (!options.length) return toastError('أنشئ محفظة للمجلس المؤسّس أولاً.');
      openForm({title:'مشروع تأسيس '+nm(title(council)),
        intro:'اختر المحفظة المسؤولة عن التأسيس. سيظهر المشروع فيها ويُربط بالمجلس الجديد.',
        fields:[{name:'name',label:'اسم المشروع',required:true},
          {name:'pf',type:'select',label:'محفظة المجلس المؤسّس',required:true,options:[{value:'',label:'اختر…'},...options]}],
        confirm:async d=>{
          store.assertOnline?.('إنشاء مشروع التأسيس');
          const pf=store.full.portfolios.find(p=>p.id===d.pf);
          if (!options.some(o=>o.value===d.pf) || !pf || pf.council_id===council.id || !store.life.isLive('portfolios',pf))
            throw new Error('راجع محفظة التأسيس.');
          const project=await store.createFlatWork('project',{name:d.name,portfolioId:d.pf});
          if (!project) return false;
          const linked=await addLink(store,project,'council',council.id,'founds',{after:refresh});
          if (!linked) toastError('حُفظ المشروع في محفظته. اختر «ربط عمل تأسيس» لإتمام الربط دون إنشاء نسخة أخرى.');
          refresh();
          return true;
        }});
    });
    el.querySelector('[data-found-attach]')?.addEventListener('click',()=>{
      const options=[];
      if (org) {
        for (const c of councils) if (c.org_id!==org.id && !incoming.some(e=>e.sponsor.id===c.id))
          options.push({value:c.id,label:context(c)});
      } else {
        for (const table of ['projects','initiatives']) for (const w of full[table] || []) {
          if (w.is_active===false || !store.life.isLive(table,w) || linkProblem(full,w,'council',council.id,'founds')) continue;
          const source=councils.find(c=>c.id===resolveHome(w,full).councilId);
          if (source) options.push({value:w.id,label:context(source)+' / '+title(w),work:w});
        }
      }
      openForm({title:'تأسيس · '+nm(title(org || council)),
        intro:options.length?'الربط يحفظ الملكية والصلاحيات الحالية.':org?'لا يوجد مجلس خارجي متاح.':'أنشئ مشروعاً أو مبادرة في المجلس المؤسّس أولاً.',
        fields:[{type:'select',name:'source',required:true,label:org?'المجلس المؤسّس':'مشروع أو مبادرة في مجلس آخر',
          options:[{value:'',label:'اختر…'},...options]}],
        confirm:async ({source})=>{
          const choice=options.find(o=>o.value===source);
          if (!choice) return false;
          if (!org) return !!await addLink(store,choice.work,'council',council.id,'founds',{after:refresh});
          store.assertOnline?.('ربط مجلس مؤسّس');
          if ((store.full.council_orgs || []).some(r=>r.council_id===source && r.org_id===org.id && r.role==='founding' && activeOn(r)))
            throw new Error('المجلس مرتبط بالفعل');
          const saved=await store.actCreate('council_orgs',{org_id:org.id,council_id:source,role:'founding',valid_from:riyadhToday(),source:'manual'},'ربط مجلس مؤسّس');
          refresh();
          return !!saved;
        }});
    });
    el.querySelectorAll('[data-found-detach]').forEach(b=>b.onclick=()=>{
      const e=incoming.find(x=>x.link.id===b.dataset.foundDetach);
      confirm({title:'فك ارتباط التأسيس',message:'سيُفك هذا الرابط وحده. يبقى العمل والمجلس والكيان وخططهم محفوظة.',confirmLabel:'فك الارتباط',onConfirm:async()=>{
        if (e.work) return removeLink(store,e.link,{after:refresh});
        store.assertOnline?.('فك ارتباط');
        await store.actUpdate('council_orgs',e.link.id,{deleted_at:new Date().toISOString()},'فك ارتباط التأسيس');
        refresh();
      }});
    });
  });
}
