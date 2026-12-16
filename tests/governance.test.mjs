import { test } from 'node:test';
import assert from 'node:assert/strict';
import { networkFixture } from './fixtures/network.mjs';
import { activeOn, affiliationIn, gapActions, loadIn, startLocalTerm, taskIdentity, termPlan } from '../js/governance-model.js';
import { associatedCouncils, structureOps } from '../js/structure-plan.js';
import { resourceTaskIndex, whereOf } from '../js/resources-model.js';
import { seatsOf, seatSummary } from '../js/seats-model.js';
import { applyLocalAccess } from '../js/data/local-adapter.js';
import { Store } from '../js/store.js';
import { deriveCouncil } from '../js/decisions-model.js';
import { placeOf } from '../js/push-model.js';
import { miniStore } from '../js/brief-source.js';
import { buildHierarchy, pathOf } from '../js/tasks-model.js';
import { pfCellDetail, pfLens } from '../js/lenses-model.js';
import { visibleLinks } from '../js/links-model.js';
import { workBadges } from '../js/badges-model.js';

function fixture() {
  const f = networkFixture();
  f.features = { governance: true };
  f.resource_orgs = [['origin','internal',1],['host','external',3]].map(([org_id,affiliation,capacity]) =>
    ({ org_id, individual_id:'person', affiliation, capacity }));
  f.council_orgs = [{ council_id:'founding', org_id:'origin', role:'trustees' }];
  f.council_terms = [];
  return f;
}

test('الموطن واحد في الشجرة والمصفوفة ولوحة المجلس والموجز والإشعار والقرار مع اختلاف محفظة المفهوم', () => {
  const f = fixture(), store = new Store({});
  store.full = f;
  f.portfolios.push({ id:'target', name_ar:'تأسيس', kind:'founding', council_id:'founding' });
  const item = f.projects[0];
  Object.assign(item, { portfolio_override_id:'target', entity_type:'مشروع' });
  const raw = { ...f, items:[item] };
  assert.equal(store.orgOfItem(item).id,'host');
  assert.equal(store.effectivePortfolioId(item),'target');
  for (const flat of [true,false]) {
    const h = buildHierarchy(f, f.councils, { flat });
    const path = pathOf(h.nodes,'item:work');
    assert.equal(path.find(n => n.level === 'council').id, 'founding');
    assert.equal(path.find(n => n.level === 'portfolio').id, 'target');
  }
  for (const reader of [store,miniStore(raw)]) {
    assert.deepEqual(reader.scopeFor('home').projects,[]);
    assert.deepEqual(reader.scopeFor('founding').projects,[item]);
  }
  assert.equal(placeOf(item.id,raw).councilId,'founding');
  assert.equal(deriveCouncil(item.id,raw),'founding');
  const detail = pfCellDetail(f,'host','founding');
  assert.equal(detail.portfolios[0].works.length,1);
  assert.equal(pfLens(f).total.founding.n,1);
  assert.equal(pfLens(f).total.growth.n,0);
  store.attachAuth({ isOwner:false,canWriteIn: id => id==='home' });
  assert.equal(store.canWriteItem(item),false);
  f.portfolios[1] = { ...f.portfolios[1], council_id:'home' };
  store.emit();
  assert.equal(store.canWriteItem(item),true);
});

test('الفترة نصف مفتوحة والشارة تتبع الرسم', () => {
  const f = fixture();
  assert.equal(activeOn({ valid_from:'2027-01-01' },'2027-01-01'),true);
  assert.equal(activeOn({ valid_until:'2027-01-01' },'2027-01-01'),false);
  f.item_links[0].valid_until = '2000-01-01';
  f.item_links[1].valid_from = '2999-01-01';
  assert.equal([...visibleLinks(f).entries()].length,0);
  assert.equal(workBadges(f,f.projects[0]).links.length,0);
});

test('الربط لا ينقل الصلاحية أو السجل المالي أو مقاعد المجلس', () => {
  const f = fixture();
  f.projects.push({ id:'other', parent_id:'idea', portfolio_override_id:'secret' });
  f.portfolios.push({ id:'secret', council_id:'founding' });
  f.fin_snapshot = [{item_id:'other'}];
  f.council_terms = [{council_id:'founding'}];
  const out = applyLocalAccess(f, {role:'viewer',rows:[{org_id:'origin',role:'viewer'}],all_councils:false});
  assert.deepEqual(out.projects.map(r => r.id),['work']);
  for (const t of ['fin_snapshot','council_terms','item_links','council_orgs']) assert.deepEqual(out[t],[]);
  assert.equal(out.council_seats.length,1);
  assert.equal(out.resource_orgs.length,1);
});

test('تكليفان بالاسم نفسه لا يختلطان بعد تصحيح الاسم أو إلغاء الربط', () => {
  const f = fixture(), a = f.individuals[0], b = { ...a, id:'other' };
  f.individuals.push(b);
  f.tasks = [taskIdentity(f,{id:'one',assignee_individual_id:a.id}),{id:'old',assignee:a.name_ar}];
  const index = resourceTaskIndex(f);
  assert.equal(whereOf(f,'ind',a.id,index).ambiguous,true);
  assert.deepEqual(whereOf(f,'ind',a.id,index).tasks.map(t=>t.id),['one']);
  assert.deepEqual(whereOf(f,'ind',b.id,index).tasks,[]);
  a.name_ar='اسم مصحح';
  assert.equal(whereOf(f,'ind',a.id).tasks[0].id,'one');
  assert.equal(taskIdentity(f,{assignee:'آخر'},f.tasks[0]).assignee_individual_id,null);
  assert.throws(()=>taskIdentity(f,{assignee_individual_id:'unknown'}));
});

test('نفس الشخص بعضويتين مستقلتين وسعة منفصلة', () => {
  const f = fixture(), p=f.individuals[0];
  assert.equal(affiliationIn(f,p,'origin'),'internal');
  assert.equal(affiliationIn(f,p,'host'),'external');
  assert.equal(affiliationIn(f,p,'new'),null);
  assert.equal(loadIn(f,p.id,'origin').state,'full');
  assert.equal(loadIn(f,p.id,'host').state,'available');
});

test('أربعة مثبتين ومدعو وشاغر يولدون إجراءين، ويتلاشى التنبيه بعد الحل', () => {
  const f=fixture(), c=f.councils[2];
  for (let i=1;i<=6;i++) {
    f.individuals.push({ id:String(i) });
    if (i<=5) f.council_seats.push({ council_id:c.id, seat_no:i, individual_id:String(i), status:i===5?'invited':'confirmed' });
  }
  assert.deepEqual(gapActions(seatsOf(f,c)),[{no:5,action:'متابعة الدعوة'},{no:6,action:'ترشيح'}]);
  f.council_seats.at(-1).status='confirmed';
  f.council_seats.push({council_id:c.id,seat_no:6,status:'confirmed',individual_id:'6'});
  assert.equal(seatSummary(seatsOf(f,c)).complete,true);
  assert.deepEqual(gapActions(seatsOf(f,c)),[]);
});

test('حفظ دورة مؤجلة لا يغيّر عدد المقاعد والأرشيف لا يتأثر بالدورة التالية', () => {
  const f=fixture(), c=f.councils[0], d='2027-06-01';
  const plan = termPlan(f,c,{ seat_count:'8',starts_on:d,delegation:'تطوير' },'2027-01-01');
  f.council_terms.push({id:'next',state:'planned',council_id:c.id,...plan});
  assert.throws(()=>startLocalTerm(f,'next','2027-01-01'));
  assert.equal(c.seat_count,4);
  startLocalTerm(f,'next',d);
  assert.equal(c.seat_count,8);
  assert.equal(seatSummary(seatsOf(f,c)).vacant,8);
  assert.throws(()=>startLocalTerm(f,'next',d));
  f.council_seats[0].status='vacant';
  assert.equal(f.council_terms[1].roster[0].status,'confirmed');
  assert.throws(()=>termPlan(f,c,{seat_count:'0',starts_on:'2027-07-01'},d));
});

test('المعالج يقبل خمسة مجالس وارتباطاً مستقلاً ويرفض التكرار قبل الكتابة', () => {
  const f=fixture(), rows=Array.from({length:5},(_,i)=>({name:'مجلس '+i,count:i+4}));
  rows.push({existing:'founding',role:'trustees'});
  const ops=structureOps(f,{ name:'كيان جديد',rows });
  assert.equal(ops.filter(r=>r.table==='councils').length,5);
  assert.equal(ops.filter(r=>r.table==='council_orgs').length,1);
  assert.ok(ops.every(o=>o.op==='create'));
  assert.equal(associatedCouncils(f,'origin')[0].council.org_id,'host');
  assert.throws(()=>structureOps(f,{name:'كيان المحفظه',rows}));
  assert.throws(()=>structureOps(f,{name:'كيان',rows:[...rows,rows[0]]}));
});
