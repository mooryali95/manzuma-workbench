import test from 'node:test';
import assert from 'node:assert/strict';
import { foundations } from '../js/foundation-model.js';
import { networkFixture } from './fixtures/network.mjs';
import { annualModel } from '../js/annual-model.js';
import { lifeOf } from '../js/lifecycle-model.js';
import { parseFilters } from '../js/filters.js';

function sample() {
  const full=networkFixture();
  full.features={councilSeats:true,councilReqs:true};
  full.council_orgs=[
    {id:'originator',role:'founding',org_id:'host',council_id:'home'},
    {id:'adviser',role:'advisory',org_id:'host',council_id:'home'}
  ];
  full.annual_plans=[{id:'source',year:2031,council_id:'home'},{id:'execution',year:2031,council_id:'founding'}];
  const store={full,life:lifeOf(full),orgs:full.orgs,councils:full.councils};
  const read=(filters={},year=2031)=>{
    const annual=annualModel(store,year,parseFilters(filters),full,true);
    return new Map(foundations(store,annual).map(r=>[r.scope.key,r]));
  };
  return {full,store,read};
}

test('سجل تأسيس واحد من جهتي العلاقة وخطة تنفيذ مستقلة عن المشروع',()=>{
  const {full,read}=sample();
  const rows=read();
  const target=rows.get('c:founding');
  assert.equal(target.incoming.length,1);
  assert.equal(target.incoming[0].work,full.projects[0]);
  assert.equal(target.scope.plan.id,'execution');
  assert.equal(target.seats.total,8);
  assert.equal(target.seats.missing,7);
  assert.equal(rows.get('c:home').seats.total,4);
  assert.equal(rows.get('o:host').incoming.length,1);
  assert.equal(rows.get('c:home').outgoing.length,2);
  assert.equal(rows.get('p:growth').outgoing[0],target.incoming[0]);
  full.projects[0].status='completed';
  assert.equal(read().get('c:founding').seats.complete,false);
  assert.equal(read({},2032).get('c:founding').scope.plan,undefined);
  assert.equal(read({},2032).get('c:founding').incoming.length,1);
});
test('لا تتسرب روابط منتهية أو مخفية ولا يتبدل موطن العمل',()=>{
  const {store,full,read}=sample();
  full.council_orgs[0].valid_until='2020-01-01';
  assert.equal(read().get('o:host').incoming.length,0);
  store.councils=store.councils.filter(c=>c.id!=='home');
  assert.equal(read().get('c:founding').incoming.length,0);
  store.councils=full.councils;
  full.item_links[0].deleted_at='2020-01-01';
  assert.equal(read().get('c:founding').incoming.length,0);
  assert.equal(full.projects[0].parent_id,'idea');
  assert.equal(read({f_pf:'growth'}).size,0);
});
