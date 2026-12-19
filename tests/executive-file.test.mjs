import test from 'node:test';
import assert from 'node:assert/strict';
import {workBrief,impactOf} from '../js/executive-file-model.js';
const edge=(id,target_id,role='depends')=>({row:{id},link:{target_id,target_kind:'item',role}});
const m={rows:['a','b','c','d','e'].map(id=>({id})),
  links:[edge('b','a'),edge('c','a'),edge('d','b'),edge('d','c'),edge('a','d'),
    edge('e','a','serves'),edge('hidden','a'),edge('e','hidden')],
  tasks:[{link_level:'item',link_id:'a'},{link_level:'item',link_id:'a',due_date:'2031-01-02'},
    {link_level:'item',link_id:'a',done:true},{link_level:'brand',link_id:'a'}],
  annual:{targets:new Map([['t',{item_id:'a'}],['other',{item_id:'b'}]])},milestones:[],risks:[]};
test('أثر التأخير يتوقف عند حدود النطاق ويستبعد التكرار والدورات وعلاقات الخدمة',()=>{
  assert.deepEqual(impactOf(m,'a').map(e=>[e.work.id,e.depth]),[['b',1],['c',1],['d',2]]);
  assert.deepEqual(impactOf(m,'hidden'),[]);
});
test('البطاقة تعرض مهام العمل فقط مرتبة حسب الاستحقاق ومؤشره دون نسخ',()=>{
  const d=workBrief(m,'a');
  assert.deepEqual(d.open,[m.tasks[1],m.tasks[0]]);
  assert.equal(d.done,1);
  assert.equal(d.targets.length,1);
  assert.equal(d.targets[0],m.annual.targets.get('t'));
  assert.equal(workBrief(m,'hidden'),null);
});
