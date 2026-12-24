import { annualModel, measurement, quarters, targetData } from '../annual-model.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { planningScope, planParams } from '../council-data.js';
import { filterBarHtml, bindFilterBar } from '../filters.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { openForm } from '../components/modal.js';
import { toastSuccess, toastError } from '../components/toast.js';
import { TARGET_STATES, STATE_KEYS, targetState } from '../plan-deck-model.js';

const title = s => s.label+' · '+s.name;
const btn = (key, label, id='') => `<button class="btn sm" data-ap-${key}="${attr(id)}">${label}</button>`;
const opt = (value,label) => ({value,label});
const field = (name,label,value='',type='text') => ({name,label,value,type,required:true});
const select = (name,label,options,value='',required=true) => ({name,label,type:'select',options,value,required});

import { isLeadView } from '../components/hub-tabs.js';   /* R2 */
export function renderAnnual(root,store,router,params,opts={}) {
  const {f,state} = planningScope(store,params);
  const year = /^(20\d\d|2100)$/.test(params.year) ? Number(params.year) : 2027;
  const owner = store.auth ? store.auth.isOwner : store.adapter?.localIsOwner?.() === true;
  const ready = store.full.features?.annual;
  const stateOn = !!store.full.features?.planDeck;   /* v6_109: حالة الاعتماد ومستهدف بلا رقم */
  const model = annualModel(store,year,f,state,owner);
  const {cards,plans,targets,works,limited} = model;
  const write = ready && owner && store.canWrite && !store.isProposer && !limited;
  const edit = write && !isLeadView(opts);   /* R2: «القيادة»: هدف السنة وحده (data-ap-plan)، بلا تحرير القياس ولا الربط */
  const href = (view, y=year) => '#roadmap?'+attr(new URLSearchParams({...planParams(f),view,year:y}).toString());
  const focus = (s,view='annual') => {
    const {org_id, council_id, portfolio_id} = s.ref;
    const cid = council_id || store.full.portfolios.find(p=>p.id===portfolio_id)?.council_id;
    const q = {view,year,f_o:org_id || (cid && store.orgOf(cid)?.id) || ''};
    if (council_id) q.f_c = council_id;
    if (portfolio_id) q.f_pf = portfolio_id;
    return '#roadmap?'+attr(new URLSearchParams(q).toString());
  };
  const suggested = f.c.length===1 && !f._cFromO && !f.pf.length ? works.get(params.foundationWork) : null;
  const name = w => w.name || w.name_ar || 'عمل';
  const row = (t,s) => {
    const m = measurement(t);
    const home = plans.get(t.plan_id);
    const shared = home !== s;
    const work = works.get(t.item_id);
    const refs = [...plans.values()].filter(p=>p!==home && p.targets.has(t.id));
    return `<article class="ap-target" data-ap-target="${attr(t.id)}">
      <div class="ap-line"><strong>${esc(t.title)}</strong>${edit ? shared ? btn('unlink','فك الربط',t.id) : btn('edit','تحديث القياس',t.id) : ''}</div>
      <div class="ap-line"><span>${m ? esc(String(m.actual)) : 'لم يُقَس'} / ${esc(String(t.goal ?? '؟'))} ${esc(t.unit)}${stateOn ? ` <span class="id-pill ${TARGET_STATES[targetState(t)].tone}">${TARGET_STATES[targetState(t)].label}</span>` : ''}</span>
      <b>${m ? 'الربع '+m.quarter+' · '+m.percent+'٪' : '—'}</b></div>
      ${m ? `<progress aria-label="نسبة التحقق" max="100" value="${Math.min(100,Math.max(0,m.percent))}"></progress>` : ''}
      <div class="ap-quarters">${quarters.map((k,i)=>`<span>ر${i+1}　${esc(String(t[k] ?? '—'))}</span>`).join('')}</div>
      ${shared ? `<a data-ap-source href="${focus(home)}">المصدر · ${esc(title(home))} ←</a>` : refs.length ? `<small>مرتبط مع ${esc(refs.map(title).join('، '))}</small>` : ''}
      ${work ? `<a href="#item?id=${encodeURIComponent(work.id)}">${esc(name(work))} ←</a>` : t.item_id ? '<small>العمل خارج النطاق الحالي</small>' : ''}
    </article>`;
  };
  const card = s => {
    const parent = s.ref.portfolio_id ? store.full.portfolios.find(p=>p.id===s.ref.portfolio_id)?.council_id : s.ref.council_id;
    const context = parent ? [store.orgOf(parent)?.name_ar,s.ref.portfolio_id && nm(store.councils.find(c=>c.id===parent)?.name_ar)].filter(Boolean).join(' · ') : '';
    return `<section class="card ap-card" data-ap-scope="${attr(s.key)}">
      <small>${esc([s.label,context].filter(Boolean).join('　/　'))}</small>
      <div class="ap-line"><h3><a data-ap-focus href="${focus(s)}">${esc(nm(s.name))}</a></h3>${write ? btn('plan',s.plan?'تعديل الهدف':'＋ إنشاء خطة') : ''}</div>
      ${s.ref.org_id || s.ref.council_id ? `<a href="${focus(s,'formation')}">التأسيس والتنفيذ ←</a>` : ''}
      <p>${esc(s.plan?.purpose || 'لم تُنشأ خطة لهذا العام.')}</p>
      ${s.plan ? `<div class="ap-line"><b>المستهدفات · ${s.targets.size}</b>${edit ? btn('add','＋ مستهدف')+btn('link','ربط مستهدف') : ''}</div>` : ''}
      ${[...s.targets.values()].map(t=>row(t,s)).join('')}
    </section>`;
  };
  const stats = [['الخطط',cards.filter(c=>c.plan).length],['مستهدفات فريدة',model.total],['تم قياسها',model.measured],['تحقّقت',model.achieved]];
  root.innerHTML = `<section class="ov-year ap">
    <header class="ov-banner"><div><span>التخطيط السنوي</span><h2>الخطط والمستهدفات · ${year}</h2></div>
    <div class="ap-line">${year>2000 ? `<a class="btn sm" href="${href('annual',year-1)}">${year-1}</a>` : ''}
    ${year<2100 ? `<a class="btn sm" href="${href('annual',year+1)}">${year+1}</a>` : ''}
    <a class="btn sm" href="${href('board')}">لوحة المجلس</a>${year===2027?`<a class="btn sm" href="${href('overview')}">نظرة 2027</a>`:''}</div></header>
    ${ready ? `<dl>${stats.map(([label,v])=>`<div><dt>${label}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${filterBarHtml(store,f,{fields:['o','c','pf','b','e'],count:model.total,search:false})}
    <p>يُحتسب المستهدف المشترك مرة واحدة. يقارن التحقق آخر قراءة مسجلة بهدف السنة.</p>
    ${limited ? '<p>تظهر المستهدفات المرتبطة بالأعمال المطابقة فقط. امسح فلاتر الأعمال للتخطيط.</p>' : ''}
    ${suggested ? `<p class="card ap-card">عمل التأسيس · <strong>${esc(name(suggested))}</strong> ${write?'سيُحدّد هذا العمل عند إضافة مستهدف جديد.':''}</p>` : ''}
    <div class="ap-grid">${cards.map(card).join('') || '<p>لا توجد خطط متاحة في هذا النطاق.</p>'}</div>`
    : '<p role="status">بيانات الخطط السنوية غير متاحة. تحقق من تفعيل جداول الخطط واكتمال المزامنة.</p>'}
  </section>`;
  if (!ready) return;
  bindFilterBar(root,f,nf=>router.navigate('roadmap',{...planParams(nf),view:'annual',year}));
  if (!write) return;
  const panel = root.querySelector('.ap-grid');
  async function save(table, record, data) {
    const current = store.full[table] || [];
    if (!record && table==='annual_plans' && current.some(p=>p.year===year &&
      ['org_id','council_id','portfolio_id'].every(k=>(p[k] || null)===(data[k] || null))))
      throw new Error('توجد خطة لهذا العام. أعد فتحها للتعديل.');
    if (record && JSON.stringify(current.find(r=>r.id===record.id))!==JSON.stringify(record))
      throw new Error('تغير السجل. أعد فتحه لمراجعة آخر تحديث.');
    const result = record ? await store.actUpdate(table,record.id,data,'تحديث الخطة السنوية')
      : await store.actCreate(table,{year,...data},'إضافة إلى الخطة السنوية');
    if (!result) throw new Error('لم يتم الحفظ.');
    if (panel.isConnected) renderAnnual(root,store,router,params,opts);
    toastSuccess('حُفظت التغييرات');
    return true;
  }
  root.querySelectorAll('[data-ap-scope]').forEach(el=>{
    const s = cards.find(c=>c.key===el.dataset.apScope);
    const plan = s.plan;
    (el.querySelector('[data-ap-plan]')||{}).onclick=()=>openForm({
      title:title(s)+' · '+year,fields:[field('purpose','هدف العام',plan?.purpose,'textarea')],
      confirm:({purpose})=>{
        if (!purpose || purpose.length>2000) throw new Error('أدخل هدفاً حتى ٢٠٠٠ حرف.');
        return save('annual_plans',plan,plan?{purpose}:{...s.ref,purpose});
      }
    });
    if (!plan) return;
    const edit = t => {
      const items = [opt('','دون ربط'),...[...works.values()].map(w=>opt(w.id,name(w)))];
      if (t?.item_id && !works.has(t.item_id)) items.push(opt(t.item_id,'العمل الحالي خارج النطاق'));
      openForm({title:(t?'تحديث مستهدف':'مستهدف جديد')+' · '+s.name,
        intro:'أدخل القراءة التراكمية في نهاية كل ربع. اترك الربع غير المقاس فارغاً. يظهر التعديل في جميع الخطط المرتبطة.',
        fields:[field('title','اسم المؤشر',t?.title),field('unit','وحدة القياس',t?.unit),
          {...field('goal','المستهدف السنوي',t?.goal,'number'),required:!stateOn},
          ...(stateOn ? [select('state','حالة الاعتماد',STATE_KEYS.map(k=>opt(k,TARGET_STATES[k].label)),t ? targetState(t) : 'proposed')] : []),select('item_id','العمل المرتبط',items,t ? t.item_id : s.ref.council_id ? suggested?.id : null,false),
          ...quarters.map((k,i)=>({...field(k,'الربع '+(i+1),t?.[k],'number'),required:false}))],
        confirm:d=>save('annual_targets',t,{...(!t?{plan_id:plan.id}:{}),...targetData(stateOn ? d : {...d,state:undefined})})});
    };
    (el.querySelector('[data-ap-add]')||{}).onclick=()=>edit(null);
    el.querySelectorAll('[data-ap-edit]').forEach(b=>b.onclick=()=>edit(targets.get(b.dataset.apEdit)));
    const link = (id,enabled) => {
      const old = (store.full.annual_links || []).find(l=>l.plan_id===plan.id && l.target_id===id);
      if (!targets.has(id) || targets.get(id).plan_id===plan.id || !!old?.enabled===enabled)
        throw new Error('تحقق من حالة الربط الحالية.');
      return save('annual_links',old,old?{enabled}:{plan_id:plan.id,target_id:id,enabled});
    };
    (el.querySelector('[data-ap-link]')||{}).onclick=()=>{
      const options = [...targets.values()].filter(t=>!s.targets.has(t.id)).map(t=>
        opt(t.id,title(plans.get(t.plan_id))+' / '+t.title+' · '+(t.goal ?? '؟')+' '+t.unit));
      openForm({title:'ربط مستهدف من خطة أخرى',
        intro:options.length?'يبقى القياس في خطة المصدر. لا يغيّر الربط صلاحيات الاطلاع.':'أنشئ مستهدفاً في خطة أخرى للسنة نفسها أولاً.',
        fields:[select('target','مستهدف السنة',[opt('','اختر مستهدفاً'),...options])],
        confirm:d=>link(d.target,true)});
    };
    el.querySelectorAll('[data-ap-unlink]').forEach(b=>b.onclick=()=>link(b.dataset.apUnlink,false).catch(e=>toastError(e.message)));
  });
}
