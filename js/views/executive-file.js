import { executiveFile, workBrief, impactOf } from '../executive-file-model.js';
import { measurement } from '../annual-model.js';
import { planParams } from '../council-data.js';
import { filterBarHtml, bindFilterBar } from '../filters.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { dualDate, shortDate } from '../dates.js';
import { HEALTH_LABEL } from '../health-model.js';
import { targetHref, targetName, LINK_ROLES } from '../links-model.js';
import { phaseKind, PHASE_KINDS } from '../phase-kind.js';
import { icon } from '../icons.js';

const parts={brief:'الموجز', goals:'الخطط والمستهدفات', work:'المحافظ والأعمال', boards:'المجالس', brands:'البراندات', links:'العلاقات', dates:'المعالم', action:'القرارات والمخاطر', tasks:'المهام'};
const name=r=>r?.name_ar || r?.name || '—';
const path=(view,p)=>'#'+view+'?'+attr(new URLSearchParams(p).toString());
const empty=(label='لا توجد سجلات مطابقة')=>`<p class="xf-empty">${label}</p>`;
const list=(rows,render,label)=>rows.map(render).join('') || empty(label);
const link=(url,text,sub='',num='')=>`<a class="xf-row" href="${url}"><span>${esc(text)}${sub?`<small>${esc(sub)}</small>`:''}</span><b>${esc(String(num))} ←</b></a>`;
const box=(title,html,extra='')=>`<section class="xf-box"><header><h3>${esc(title)}</h3>${extra}</header>${html}</section>`;
const group=html=>`<div class="xf-grid">${html}</div>`;
const phases=arr=>arr.map(p=>p.name_ar || p.name || PHASE_KINDS[phaseKind(p)]?.label || 'مرحلة بلا اسم').join('، ') || 'غير محدد';
const kind={product:'منتج',initiative:'مبادرة',project:'مشروع'};
const count=n=>`<span class="xf-count">${n}</span>`;
const item=(r,tab='plan')=>path('item',{id:r.id,tab});
const dial=(value,total,label)=>{
  const ratio=total?Math.round(100*value/total):0;
  return `<div class="xf-dial"><svg viewBox="0 0 132 132" aria-hidden="true">
    <circle cx="66" cy="66" r="59" pathLength="100" stroke-dasharray=".35 1.65"/>
    <circle cx="66" cy="66" r="51"/><circle cx="66" cy="66" r="51" pathLength="100" stroke-dasharray="${ratio} 100"/>
    </svg><div><strong>${total?ratio+'٪':'—'}</strong><small>${label}</small></div></div>`;
};
export function renderExecutiveFile(root,store,router,params={}) {
  const m=executiveFile(store,params);
  const {year,f,annual,rows,goals,councils,units,pf,brands,milestones,decisions,risks,links,tasks}=m;
  const part=Object.hasOwn(parts,params.part)?params.part:'brief';
  const flags=store.full.features || {};
  const base={...planParams(f),year};
  const here=(section,patch={})=>path('roadmap',{...base,view:'executive',part:section,...patch});
  const other=(view,extra={})=>path('roadmap',{...base,view,...extra});
  const org=store.orgs.find(o=>o.id===f.o[0]);
  const title=org?name(org):'منظومة قيمة';
  const all=path('roadmap',{view:'executive',part,year,f_o:''});
  const focus=(o)=>path('roadmap',{view:'executive',year,f_o:o.id,part:'brief'});
  const planLink=s=>{
    const {org_id,council_id,portfolio_id}=s.ref;
    const cid=council_id || store.full.portfolios.find(p=>p.id===portfolio_id)?.council_id;
    return path('roadmap',{view:'annual',year,f_o:org_id || (cid && store.orgOf(cid)?.id) || '',f_c:council_id || '',f_pf:portfolio_id || ''});
  };
  const planned=rows.filter(r=>r.phases.length || r.milestones.length).length;
  const metrics=[['work','الأعمال',rows.length,'portfolio'],['goals','المستهدفات',flags.annual?goals.length:'—','roadmap'],
    ['boards','المجالس',councils.length,'councils'],['dates','المعالم',milestones.length,'roadmap'],['action','قرارات مطلوبة',decisions.length,'overview']];
  const workRow=r=>`<div class="xf-work" data-x-work="${attr(r.id)}">
    <a data-x-brief href="${here('work',{work:r.id})}"><strong>${esc(r.name)}</strong><small>بطاقة العمل ← · ${kind[r.kind]} · ${esc(HEALTH_LABEL[r.health] || '')}</small></a>
    <div><small>مرحلة اليوم</small>${esc(phases(r.now))}</div>
    <div><small>آخر مرحلة في ${year}</small>${esc(phases(r.end))}${r.end.length && r.end[0].end < year+'-12-31'?`<small>حتى ${esc(shortDate(r.end[0].end))}</small>`:''}</div>
    <a href="${item(r,'decisions')}">${esc(r.pending || r.outcome || 'سجل القرارات')} ←</a></div>`;
  const timeline=r=>link(item(r.work),r.label || 'معلم',r.work.name+' · '+(r.done?'مكتمل':r.date<m.today?'متأخر':'مرتقب'),shortDate(r.date));
  const flag=(key,label,n)=>link(here(key),label,'',n);
  const ratio=(n,total)=>`<progress max="${total||1}" value="${n}" aria-label="${n} من ${total}"></progress>`;
  function brief(){
    const agenda=milestones.filter(r=>!r.done).slice(0,4);
    const attention=flag('action','قرارات بانتظار الحسم',decisions.length)+flag('action','مخاطر حمراء مفتوحة',store.risksEnabled?risks.length:'—')+
      flag('dates','معالم تجاوزت موعدها',m.overdue.length)+flag('boards','مقاعد لم تُثبّت',flags.councilSeats?m.vacant:'—');
    const portrait=org?box('توزيع الأعمال على المحافظ',list([...pf,...(m.loose.length?[{rows:m.loose}]:[])],g=>
      `<a class="xf-bar" href="${here('work',g.p?{f_pf:g.p.id}:{})}"><span>${g.p?esc(name(g.p)):'بلا محفظة محددة'}</span><b>${g.rows.length}</b>${ratio(g.rows.length,rows.length)}</a>`)):
      box('مقارنة الكيانات',`<div class="xf-units">${list(units,u=>`<a data-x-org="${attr(u.org.id)}" href="${focus(u.org)}">
      <strong>${esc(name(u.org))} ←</strong><small>${u.councils} مجالس　·　${u.portfolios} محافظ</small>
      <div><b>${u.works.length}</b> أعمال　<b>${flags.annual?u.targets:'—'}</b> مستهدفات　<b>${u.decisions}</b> قرارات مطلوبة</div>
      ${ratio(u.works.length,rows.length)}<small>حصة الكيان من الأعمال</small></a>`)}</div>`,count(units.length));
    return portrait+group(box('ما يحتاج انتباهك',attention)+box('أقرب المعالم المفتوحة',list(agenda,timeline,'لا معالم مفتوحة في السنة'),`<a href="${here('dates')}">العام كاملًا ←</a>`))+
      group(box('التنفيذ',flag('work','أعمال متأخرة',m.late.length)+flag('work','بلا مراحل أو معالم في السنة',rows.length-planned)+flag('tasks','مهام مفتوحة',store.tasksEnabled?tasks.filter(t=>!t.done).length:'—'))+
      box('نطاق المشاركة',flag('brands','البراندات',brands.length)+flag('links','علاقات واردة',flags.itemLinks?links.filter(l=>l.inbound).length:'—')+flag('links','علاقات من أعمال النطاق',flags.itemLinks?links.filter(l=>!l.inbound).length:'—')));
  }
  function goalsView() {
    if (!flags.annual) return empty('الخطط السنوية غير متاحة. لا يمكن احتساب التحقق حاليًا.');
    return group(box('خطط العام',list(annual.cards,s=>link(planLink(s),s.label+' · '+s.name,s.plan?.purpose || 'لم تُنشأ خطة',s.targets.size)))+
      box('مستهدفات فريدة',list(goals,t=>{
        const v=measurement(t), source=annual.plans.get(t.plan_id);
        return `<div data-x-target="${attr(t.id)}">${link(planLink(source),t.title,source.name+' · '+(v?'الربع '+v.quarter+' · '+v.actual:'لم يُقَس')+' / '+t.goal+' '+t.unit,v?v.percent+'٪':'—')}
          ${v?ratio(Math.max(0,Math.min(100,v.percent)),100):''}</div>`;
      }),count(goals.length)));
  }
  function detail() {
    const d=workBrief(m,params.work);
    const back=link(here('work'),'العودة إلى أعمال النطاق');
    if (!d) return back+empty('العمل غير متاح في النطاق الحالي.');
    const {work:r,open,done,outgoing,incoming,targets}=d;
    const c=store.councils.find(o=>o.id===r.home.councilId);
    const p=pf.find(g=>g.p.id===r.home.portfolioId)?.p;
    const brand=store.brands.find(b=>b.id===r.brandId);
    const taskUrl=path('tasks',{node:'item:'+r.id});
    const related=id=>rows.some(w=>w.id===id)?here('work',{work:id}):item({id});
    const context=[r.raw.orbit_owner || r.raw.owner || 'المسؤول غير محدد',HEALTH_LABEL[r.health]].filter(Boolean);
    const impact=impactOf(m,r.id);
    return back+box(r.name,link(item(r),'فتح خطة العمل',context.join(' · '))+
      link(item(r,'decisions'),r.pending || 'سجل القرارات',r.outcome || '')+
      link(item(r),'اليوم · '+phases(r.now),'آخر مرحلة في '+year+' · '+phases(r.end)))+
      group(box('الموطن', (c?link(other('board',{f_c:c.id,f_pf:''}),name(c),name(store.orgOf(c.id))):empty('المجلس غير محدد'))+
        (p?link(path('portfolio',{pf:p.id}),name(p),'المحفظة'):'')+
        (brand?link(path('brands',{b:brand.id}),name(brand),'البراند'):''))+
      box('المهام حسب الاستحقاق',!store.tasksEnabled?empty('المهام غير متاحة'):
        link(taskUrl,'كل مهام العمل',done+' مكتملة · '+open.length+' مفتوحة')+
        list(open,t=>link(taskUrl,t.title,[t.assignee,t.due_date?dualDate(t.due_date):'بلا موعد'].filter(Boolean).join(' · '),
          t.due_date && t.due_date<m.today?'متأخرة':''),'لا مهام مفتوحة'))+
      box('المستهدفات المرتبطة · '+year,!flags.annual?empty('الخطط السنوية غير متاحة'):
        list(targets,t=>link(planLink(annual.plans.get(t.plan_id)),t.title,t.goal+' '+t.unit,
          measurement(t)?measurement(t).percent+'٪':'لم يُقَس')))+
      box('المعالم المفتوحة · '+year,list(d.milestones,timeline))+
      box('أثر التأخير المحتمل داخل النطاق',!flags.itemLinks?empty('العلاقات غير متاحة'):
        list(impact,e=>link(related(e.work.id),e.work.name,e.depth===1?'اعتماد مباشر':'عبر '+e.via.name,
          HEALTH_LABEL[e.work.health] || ''),'لا أعمال تعتمد عليه ضمن النطاق'),flags.itemLinks?count(impact.length):'')+
      box('العلاقات الصادرة',!flags.itemLinks?empty('العلاقات غير متاحة'):list(outgoing,({link:l})=>
        link(l.target_kind==='item'?related(l.target_id):attr(targetHref(l.target_kind,l.target_id)),
          targetName(store.full,l.target_kind,l.target_id),LINK_ROLES[l.role].ar)))+
      box('الأعمال المرتبطة بهذا العمل',!flags.itemLinks?empty('العلاقات غير متاحة'):
        list(incoming,e=>link(related(e.row.id),name(e.row),e.link.role==='depends'?'يعتمد على هذا العمل':LINK_ROLES[e.link.role].ar+' هذا العمل')))+
      box('المخاطر الحمراء المفتوحة',store.risksEnabled?list(d.risks,e=>link(item(r,'finance'),e.risk.title)):empty('المخاطر غير متاحة')));
  }
  function workView() {
    const cards=pf.map(g=>box(name(g.p),`<a href="${path('portfolio',{pf:g.p.id})}">${esc(name(store.councils.find(c=>c.id===g.p.council_id)))} · فتح المحفظة ←</a>`+list(g.rows,workRow,'لا أعمال في هذه المحفظة'),count(g.rows.length))).join('');
    return box('متابعة الأعمال',link(other('board'),'لوحة المجلس','المراحل والمعالم على خط الزمن',year))+
      (cards+(m.loose.length?box('أعمال بلا محفظة محددة',m.loose.map(workRow).join('')):'') || empty());
  }
  function boardsView(){
    return group(list(councils,c=>{
      const {council:r,seats,requirements:req,scope:s}=c;
      const focusCouncil={f_o:r.org_id || '',f_c:r.id,f_pf:''};
      return box(name(r),`<small>${esc(name(store.orgOf(r.id)))}</small>`+
        (seats?link(path('seats',{council:r.id}),'المقاعد المثبتة',seats.verdict.ar,seats.confirmed+' / '+seats.total)+ratio(seats.confirmed,seats.total):'')+
        (req?link(path('reqs',{council:r.id}),'المتطلبات',req.seeded?req.line:'لم تُحدّد بعد'):'')+
        link(other('formation',focusCouncil),'التأسيس والتنفيذ',flags.annual?s.plan?.purpose || 'لم تُنشأ خطة للسنة':'')+
        link(other('board',focusCouncil),'لوحة المجلس','',year));
    }));
  }
  function section(){
    if(part==='brief') return brief();
    if(part==='goals') return goalsView();
    if(part==='work') return params.work?detail():workView();
    if(part==='boards') return boardsView();
    if(part==='brands') return group(list(brands,g=>box(name(g.b),link(path('brands',{b:g.b.id}),'رحلة البراند',name(store.orgs.find(o=>o.id===g.b.org_id)))+
      g.rows.map(r=>link(item(r),r.name,phases(r.now))).join(''),count(g.rows.length))));
    if(part==='links') return !flags.itemLinks?empty('بيانات العلاقات غير متاحة'):group([true,false].map(inbound=>box(inbound?'علاقات واردة من خارج النطاق':'علاقات أعمال النطاق',
      list(links.filter(e=>e.inbound===inbound),e=>`<div class="xf-edge"><a href="${item(e.row)}">${esc(name(e.row))}</a>
      <b>${esc(LINK_ROLES[e.link.role].ar)}</b><a href="${attr(targetHref(e.link.target_kind,e.link.target_id))}">${esc(targetName(store.full,e.link.target_kind,e.link.target_id))} ←</a></div>`))).join(''));
    if(part==='dates') return box('الجدول الزمني',link(other('board'),'استعراض المراحل والمعالم','',year))+
      group([1,2,3,4].map(q=>{
        const ms=milestones.filter(r=>Math.ceil(Number(r.date.slice(5,7))/3)===q);
        return box('الربع '+q,list(ms,timeline,'لا معالم مجدولة') ,count(ms.length));
      }).join(''));
    if(part==='tasks') return !store.tasksEnabled?empty('المهام غير متاحة'):group([false,true].map(done=>box(done?'مكتملة':'قيد المتابعة',
      list(tasks.filter(t=>!!t.done===done),t=>link(path('tasks',{node:t.link_level+':'+t.link_id}),t.title,t.due_date?dualDate(t.due_date):'دون موعد')))).join(''));
    return group(box('قرارات بانتظار الحسم',list(decisions,r=>link(item(r,'decisions'),r.pending,r.name)))+
      box('مخاطر حمراء مفتوحة',store.risksEnabled?list(risks,e=>link(item(e.work,'finance'),e.risk.title,e.work.name)):empty('بيانات المخاطر غير متاحة'))+
      box('آخر القرارات السارية',list(rows.filter(r=>r.outcome),r=>link(item(r,'decisions'),r.outcome,r.name)))+
      box('أعمال متأخرة',list(m.late,r=>link(item(r),r.name,phases(r.now)))));
  }
  root.innerHTML=`<section class="xf" data-executive-file>
    <header class="xf-hero"><div><div class="xf-top">${icon('overview')} الملف التنفيذي　/　${year}</div>
      <h2>${esc(title)}</h2><p>${esc(m.purpose || (org?'المحافظ والمجالس وأعمال الكيان':'المشهد الشامل للكيانات'))}</p>
      <div class="xf-year">${year>2000?`<a href="${here(part,{year:year-1})}">${year-1}</a>`:''}
      <b>${year}</b>${year<2100?`<a href="${here(part,{year:year+1})}">${year+1}</a>`:''}
      ${org || f.c.length || f.pf.length?`<a href="${all}">جميع الكيانات ←</a>`:''}</div></div>
      <a class="xf-ring" href="${here('work')}">${dial(planned,rows.length,'تغطية الجدول')}<span>${planned} من ${rows.length} عملًا لها مراحل أو معالم في السنة</span></a>
      <a class="xf-ring" href="${here('goals')}">${dial(annual.achieved,goals.length,'تحقق الأهداف')}<span>${flags.annual?annual.achieved+' من '+goals.length+' · قِيس منها '+annual.measured:'بيانات القياس غير متاحة'}</span></a>
    </header>
    <div class="xf-metrics">${metrics.map(([k,label,n,i])=>`<a href="${here(k)}">${icon(i)}<span>${label}</span><strong>${n}</strong></a>`).join('')}</div>
    ${filterBarHtml(store,f,{fields:['o','c','pf','b','e'],count:rows.length,search:false})}
    <nav aria-label="أقسام الملف التنفيذي">${Object.entries(parts).map(([k,l])=>`<a data-part="${k}" href="${here(k)}" ${part===k?'aria-current="page"':''}>${l}</a>`).join('')}</nav>
    <div class="xf-heading"><h2>${parts[part]}</h2><small>${esc(dualDate(m.today))} · حالة الأعمال اليوم ومعالم ${year}</small></div>
    <div class="xf-body">${section()}</div></section>`;
  bindFilterBar(root,f,nf=>router.navigate('roadmap',{...planParams(nf),year,part,view:'executive'}));
}
