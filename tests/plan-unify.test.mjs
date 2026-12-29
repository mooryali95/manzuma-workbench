/* Q3 «الخطة صفحة واحدة»: العرض والشرائح والروابط والتحويل من الصفحات السبع */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planView, yearSection, targetsOpen, legacyPlanParams, planHref, planSwitchHrefs, yearSectionHrefs, executiveHref, scopeOf, PLAN_VIEWS } from '../js/plan-unify-model.js';
import { redirectHash } from '../js/route-redirects.js';

test('العرض: pv صريح، ثم القديم، ثم معاملات الجانت أو اللوحة، والافتراضي السنة', () => {
  assert.deepEqual(PLAN_VIEWS, ['year', 'board', 'gantt', 'cards']);
  assert.equal(planView({ pv: 'cards' }), 'cards');
  assert.equal(planView({}), 'year');
  assert.equal(planView({ pv: 'board' }), 'board');
  assert.equal(planView({ pv: 'gantt', bl: 'x' }), 'gantt', 'الصريح يغلب');
  assert.equal(planView({ pv: 'nope' }), 'year');
  assert.equal(planView({ view: 'board' }), 'board');
  assert.equal(planView({ zoom: 'quarter' }), 'gantt');
  assert.equal(planView({ h: 'late' }), 'gantt');
  assert.equal(planView({ bl: 'growth' }), 'board');
  assert.equal(planView({ f_c: 'c1', year: '2027' }), 'year', 'النطاق وحده لا يحدد العرض');
});

test('شرائح السنة والمستهدفات المفتوحة', () => {
  assert.equal(yearSection({}), '');
  assert.equal(yearSection({ ys: 'formation' }), 'formation');
  assert.equal(yearSection({ ys: 'x' }), '');
  assert.equal(targetsOpen({}), false);
  assert.equal(targetsOpen({ tx: '1' }), true);
  assert.equal(targetsOpen({ ys: 'annual' }), true, 'الخطط والمستهدفات تفتح الشريط');
});

test('تحويل الصفحات السبع بكل الفلاتر', () => {
  assert.deepEqual(legacyPlanParams({ view: 'board', year: '2027', bl: 'growth', bk: 'design', bs: 'proposed', bh: 'late', bq: 'ندوة', qt: '3', z: 'quarter', f_c: 'c1' }),
    { pv: 'board', year: '2027', bl: 'growth', bk: 'design', bs: 'proposed', bh: 'late', bq: 'ندوة', qt: '3', z: 'quarter', f_c: 'c1' });
  assert.deepEqual(legacyPlanParams({ view: 'plan', year: '2027', f_o: '' }), { pv: 'year', year: '2027', f_o: '' });
  assert.deepEqual(legacyPlanParams({ view: 'annual', year: '2031', f_o: 'o1', foundationWork: 'w' }), { pv: 'year', ys: 'annual', tx: '1', year: '2031', f_o: 'o1', foundationWork: 'w' });
  assert.deepEqual(legacyPlanParams({ view: 'formation', year: '2031', f_c: 'c' }), { pv: 'year', ys: 'formation', year: '2031', f_c: 'c' });
  assert.equal(legacyPlanParams({ view: 'executive', year: '2031' }), null, 'الملف التنفيذي صفحة وثيقة باقية');
  assert.equal(legacyPlanParams({ view: 'overview' }), null);
  assert.deepEqual(legacyPlanParams({ zoom: 'quarter', h: 'late', f_pf: 'p' }), { pv: 'gantt', zoom: 'quarter', h: 'late', f_pf: 'p' });
  assert.equal(legacyPlanParams({}), null, '#roadmap المجرد: الافتراضي (السنة) بلا تحويل');
  assert.equal(legacyPlanParams({ f_pf: 'p' }), null);
  assert.equal(legacyPlanParams({ pv: 'board', bl: 'x' }), null, 'الجديد لا يُحوَّل');
  assert.deepEqual(legacyPlanParams({ view: 'weird', h: 'late' }), { pv: 'gantt', h: 'late' }, 'عرض مجهول ← الافتراضي بمعاملاته');
});

test('روابط المبدّل والشرائح تحمل النطاق والسنة وحدهما', () => {
  const p = { pv: 'board', year: '2028', f_o: '', f_c: 'c1', bl: 'growth', zoom: 'quarter' };
  assert.deepEqual(scopeOf(p), { year: '2028', f_o: '', f_c: 'c1' });
  assert.deepEqual(planSwitchHrefs(p), {
    year: '#roadmap?pv=year&year=2028&f_o=&f_c=c1', board: '#roadmap?pv=board&year=2028&f_o=&f_c=c1', gantt: '#roadmap?pv=gantt&year=2028&f_o=&f_c=c1', cards: '#roadmap?pv=cards&year=2028&f_o=&f_c=c1' });
  assert.equal(planHref({ tx: '1', year: '2027' }, 'board'), '#roadmap?pv=board&year=2027&tx=1', 'المستهدفات المفتوحة ترافق التبديل');
  const ys = yearSectionHrefs({ year: '2027', f_c: 'c1' });
  assert.equal(ys[''], '#roadmap?pv=year&year=2027&f_c=c1');
  assert.equal(ys.formation, '#roadmap?pv=year&year=2027&f_c=c1&ys=formation');
  assert.equal(ys.annual, '#roadmap?pv=year&year=2027&f_c=c1&ys=annual&tx=1');
  assert.equal(executiveHref({ year: '2031', f_o: 'o1', bl: 'x' }), '#roadmap?view=executive&year=2031&f_o=o1');
});

test('route-redirects: الصفحات السبع ← الصفحة الموحدة', () => {
  assert.equal(redirectHash('#roadmap?view=board&year=2027&bl=growth&qt=2'), '#roadmap?pv=board&year=2027&bl=growth&qt=2');
  assert.equal(redirectHash('#roadmap?view=plan&year=2027'), '#roadmap?pv=year&year=2027');
  assert.equal(redirectHash('#roadmap?view=annual&year=2031&f_o='), '#roadmap?pv=year&ys=annual&tx=1&year=2031&f_o=');
  assert.equal(redirectHash('#roadmap?view=formation&year=2031&f_o='), '#roadmap?pv=year&ys=formation&year=2031&f_o=');
  assert.equal(redirectHash('#roadmap?view=executive&year=2031'), null);
  assert.equal(redirectHash('#roadmap?h=late'), '#roadmap?pv=gantt&h=late');
  assert.equal(redirectHash('#roadmap'), null);
  assert.equal(redirectHash('#snapshots?f_pf=p'), null, 'اللقطات بمسارها');
  /* القديم بمحفظة pf يوحَّد النطاق أولاً ثم يُحوَّل العرض في المرور التالي */
  assert.equal(redirectHash('#roadmap?view=board&pf=p1'), '#roadmap?view=board&f_pf=p1');
  assert.equal(redirectHash(redirectHash('#roadmap?view=board&pf=p1')), '#roadmap?pv=board&f_pf=p1');
});
