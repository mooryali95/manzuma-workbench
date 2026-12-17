import test from 'node:test';
import assert from 'node:assert/strict';
import { annualModel, measurement, targetData } from '../js/annual-model.js';
import { parseFilters } from '../js/filters.js';
import { networkFixture } from './fixtures/network.mjs';
import { lifeOf } from '../js/lifecycle-model.js';
import { applyLocalAccess } from '../js/data/local-adapter.js';

function sample() {
  const full = networkFixture();
  full.annual_plans = [
    {id:'a',year:2031,org_id:'origin'}, {id:'p',year:2031,portfolio_id:'growth'},
    {id:'c',year:2031,council_id:'founding'}, {id:'b',year:2032,org_id:'origin'}
  ];
  full.annual_targets = [
    {id:'one',year:2031,plan_id:'a',item_id:'work',goal:10,unit:'وحدة',q1:11,q2:0},
    {id:'two',year:2031,plan_id:'p',goal:50,unit:'يوم'},
    {id:'next',year:2032,plan_id:'b',goal:5,q1:8}
  ];
  full.annual_links = ['p','c'].map(plan_id=>({plan_id,year:2031,target_id:'one',enabled:true}));
  const store = {full,orgs:full.orgs,councils:full.councils,life:lifeOf(full)};
  return {full,read:(f={},year=2031)=>annualModel(store,year,parseFilters(f),full,true)};
}
test('الربط بين كيان ومحفظة ومجلس خارجي يحتفظ بسجل قياس واحد ويعزل السنوات',()=>{
  const {read,full}=sample();
  const all=read();
  assert.equal(all.total,2);
  assert.equal(all.measured,1);
  assert.equal(all.achieved,0);
  assert.equal(all.plans.get('c').targets.get('one'),full.annual_targets[0]);
  assert.equal(read({f_o:'host'}).total,1);
  assert.equal(read({f_c:'founding',f_pf:'growth'}).total,0);
  assert.equal(read({f_pf:'growth'}).total,2);
  full.annual_targets[0].q3=12;
  assert.equal(read({f_o:'host'}).achieved,1);
  full.annual_links[1].enabled=false;
  assert.equal(read({f_o:'host'}).total,0);
  assert.equal(read({},2032).total,1);
});
test('آخر قراءة تراكمية تشمل الصفر وتختلف عن غياب القياس',()=>{
  assert.equal(measurement({goal:10}),null);
  assert.deepEqual(measurement({q1:20,q3:0,goal:10}),{quarter:'3',actual:0,percent:0});
  const d={title:' رقم ',goal:'1.5',unit:'عدد',q2:'0',q4:''};
  assert.equal(targetData(d).q4,null);
  assert.equal(targetData(d).q2,0);
  for (const goal of ['','NaN','Infinity','0','-5']) assert.throws(()=>targetData({...d,goal}));
});
test('ارتباط المجلس لا يمنح صلاحية قراءة هدف كيان آخر',()=>{
  const {full}=sample();
  const visible=applyLocalAccess(full,{role:'viewer',rows:[{council_id:'founding',role:'viewer'}]});
  assert.deepEqual(visible.annual_plans.map(p=>p.id),['c']);
  assert.deepEqual(visible.annual_targets,[]);
  assert.deepEqual(visible.annual_links,[]);
});
