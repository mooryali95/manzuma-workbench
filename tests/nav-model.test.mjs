/* اختبارات التنقل المبسط ودليل العضو (v6.23) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNav, navKeyOf, activeMore, PRIMARY, hubTabs, growthPortfolio, hubHref } from '../js/nav-model.js';
import { guideFor } from '../js/guide-model.js';

const keys = (arr) => arr.map(i => i.key);
const acc = (o = {}) => ({ canSee: () => true, canWrite: false, canPropose: false, restricted: false, ...o });

test('الصفحات الأساسية خمس، و«المحفظة» لمن يرى الشجرة أو المحافظ', () => {
  for (const a of [null, acc(), acc({ canWrite: true }), acc({ canPropose: true })]) {
    assert.deepEqual(keys(buildNav(a).primary), ['today', 'orbit', 'councils', 'tasks', 'hub']);
  }
  assert.equal(PRIMARY.length, 5);
  assert.deepEqual(keys(buildNav(acc({ canSee: k => k === 'today' })).primary), ['today', 'orbit', 'councils', 'tasks']);
});

test('«المحفظة» تعود إلى آخر تبويب فيها', () => {
  assert.equal(hubHref(''), '#roadmap');
  assert.equal(hubHref('portfolio?pf=pf_growth'), '#portfolio?pf=pf_growth');
  assert.equal(hubHref('structure?tab=project'), '#structure?tab=project');
  assert.equal(hubHref('tasks'), '#roadmap');
});

test('المحرر يرى كل أدوات العمل في «المزيد»', () => {
  assert.deepEqual(keys(buildNav(acc({ canWrite: true })).more), ['matrix', 'brands', 'tree', 'workbench']);
});

test('المقترِح يرى الشجرة والمحافظ ولا يرى الورشة', () => {
  assert.deepEqual(keys(buildNav(acc({ canPropose: true })).more), ['matrix', 'brands', 'tree']);
});

test('المشاهد بلا حصر لا يرى أدوات العمل', () => {
  assert.deepEqual(keys(buildNav(acc()).more), ['matrix', 'brands']);
});

test('المشاهد المحصور في الشجرة يراها لأن المالك منحه إياها', () => {
  const a = acc({ restricted: true, canSee: k => k === 'tree' });
  assert.deepEqual(keys(buildNav(a).more), ['matrix', 'brands', 'tree']);
});

test('الصفحة المحجوبة لا تظهر حتى للمحرر', () => {
  const a = acc({ canWrite: true, restricted: true, canSee: k => k !== 'workbench' });
  assert.ok(!keys(buildNav(a).more).includes('workbench'));
});

test('بلا مصادقة: كل شيء ظاهر', () => {
  assert.equal(buildNav(null).more.length, 4);
});

test('المسار يُبرز الزر الصحيح', () => {
  assert.equal(navKeyOf('meeting?c=x'), 'orbit');
  assert.equal(navKeyOf('project?id=3'), 'hub');
  assert.equal(navKeyOf('item?id=3'), 'hub');
  assert.equal(navKeyOf('unknown'), '');
  const nav = buildNav(acc({ canWrite: true }));
  assert.equal(navKeyOf('roadmap?h=late'), 'hub');
  assert.equal(activeMore(nav, 'portfolio?id=1'), null, 'المحافظ صارت في «المحفظة» لا في «المزيد»');
  assert.equal(activeMore(nav, 'tree').label, 'الشجرة');
  assert.equal(activeMore(nav, 'today'), null);
});

test('الدليل: خمس مهام بعد الدخول، وتتغير بحسب الدور', () => {
  const ed = guideFor('editor'), vw = guideFor('viewer'), co = guideFor('contributor'), ow = guideFor('owner');
  for (const g of [ed, vw, co, ow]) assert.equal(g.steps.length, 6);
  assert.equal(ed.steps[3].title, 'سجّل قراراً');
  assert.equal(vw.steps[3].title, 'تابع القرارات');
  assert.match(co.steps[5].title, /اقترح/);
  assert.match(vw.steps[5].title, /صلاحية/);
  assert.match(ow.lead, /المالك/);
  assert.equal(guideFor(null).lead, ed.lead);
});

test('مساحة المحفظة (v6.40): أربعة تبويبات والنشط بحسب المسار', () => {
  const pfs = [{ id: 'pf_foundation', key: 'foundation', name_ar: 'محفظة التأسيس' }, { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو' }];
  assert.equal(growthPortfolio(pfs).id, 'pf_growth');
  assert.equal(growthPortfolio([{ id: 'x', name_ar: 'محفظة النمو' }]).id, 'x');
  const keys = (route) => hubTabs(pfs, route).map(t => t.key + (t.active ? '*' : ''));
  assert.deepEqual(keys('structure?tab=product'), ['structure*', 'portfolios', 'growth', 'roadmap']);
  assert.deepEqual(keys('portfolio?pf=pf_growth'), ['structure', 'portfolios', 'growth*', 'roadmap']);
  assert.deepEqual(keys('portfolio?pf=pf_foundation'), ['structure', 'portfolios*', 'growth', 'roadmap']);
  assert.deepEqual(keys('roadmap?h=late'), ['structure', 'portfolios', 'growth', 'roadmap*']);
  assert.equal(hubTabs(pfs, 'roadmap').find(t => t.key === 'growth').href, '#portfolio?pf=pf_growth');
  assert.deepEqual(hubTabs([], 'roadmap').map(t => t.key), ['structure', 'portfolios', 'roadmap'], 'بلا محفظة نمو: لا تبويب لها');
  assert.deepEqual(hubTabs(pfs, 'roadmap', (k) => k === 'tree').map(t => t.key), ['structure', 'roadmap'], 'من لا يرى المحافظ لا يرى تبويباتها');
});
