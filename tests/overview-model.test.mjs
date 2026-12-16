import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHierarchy } from '../js/tasks-model.js';
import { lifeOf } from '../js/lifecycle-model.js';
import { overviewRows, orgSummary } from '../js/org-model.js';
import { networkFixture } from './fixtures/network.mjs';

function sample() {
  const full=networkFixture();
  full.brands.push({id:'beta',name:'ب',org_id:'origin',portfolio_id:'p2'});
  full.portfolios.push({id:'p2',council_id:'home',name_ar:'الثانية'});
  full.concepts.push({id:'line2',portfolio_id:'p2',council_id:'home'});
  full.projects.push({id:'foreign',brand_id:'beta',parent_id:'idea'},
    {id:'second',brand_id:'beta',parent_id:'line2'},{id:'past',brand_id:'alpha',parent_id:'idea',archived_at:'2026-01-01'});
  full.tasks=['item:work','item:foreign','item:past','brand:alpha','council:home','portfolio:growth','concept:idea',
    'concept:line2','portfolio:p2','brand:beta','item:second'].map(id=>{
      const [link_level,link_id]=id.split(':');
      return {id,link_level,link_id};
    });
  return {full,councils:full.councils,brands:full.brands,life:lifeOf(full),hierarchy:buildHierarchy(full,full.councils)};
}
const ids=rows=>rows.map(r=>r.id);
test('براندان في مجلس واحد. يقتصر ملخص البراند ومهامه على نطاقه',()=>{
  const store=sample();
  const m=overviewRows(store,'origin',{f_b:'alpha'});
  assert.deepEqual(ids(m.works),['work']);
  assert.deepEqual(ids(m.portfolios),['growth']);
  assert.deepEqual(ids(m.tasks),['item:work','brand:alpha','portfolio:growth']);
  const summary=orgSummary(store,'origin',{brandId:'alpha'});
  assert.equal(summary.works,m.works.length);
  assert.deepEqual(ids(summary.portfolios),ids(m.portfolios));
});
test('مهام المحفظة تشمل خطوطها وأعمالها الحية دون مهام المجلس أو محفظة أخرى',()=>{
  const m=overviewRows(sample(),'origin',{f_pf:'growth'});
  assert.equal(m.council.id,'home');
  assert.deepEqual(ids(m.tasks),['item:work','item:foreign','portfolio:growth','concept:idea']);
});
test('اختيار كيان آخر يعزل أعمال ومحافظ الكيان السابق حتى مع رابط قديم',()=>{
  const m=overviewRows(sample(),'host',{f_pf:'growth',f_c:'home'});
  assert.deepEqual(ids(m.councils),[]);
  assert.equal(m.works.length+m.portfolios.length+m.tasks.length,0);
});
test('المجلس غير المتاح وحده لا يلغي الفلتر ولا يوسّع النطاق',()=>{
  for (const f_pf of ['', 'growth']) {
    const m=overviewRows(sample(),'origin',{f_c:'missing',f_pf});
    assert.deepEqual(ids(m.councils),[]);
    assert.equal(m.pf,null);
    assert.equal(m.works.length+m.portfolios.length+m.tasks.length,0);
  }
  const mixed=overviewRows(sample(),'origin',{f_c:'missing,home',f_pf:'growth'});
  assert.deepEqual(ids(mixed.councils),['home']);
  assert.equal(mixed.pf.id,'growth');
});
