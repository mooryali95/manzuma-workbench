import test from 'node:test';
import assert from 'node:assert/strict';
import { networkFixture } from './fixtures/network.mjs';
import { buildHierarchy, pathOf } from '../js/tasks-model.js';
import { lifeOf } from '../js/lifecycle-model.js';
import { parseFilters } from '../js/filters.js';
import { overviewRows } from '../js/org-model.js';
import { buildRoadmap, visibleRows } from '../js/roadmap-model.js';
import { membersOf } from '../js/portfolio-home-model.js';
import { itemBreadcrumb } from '../js/item-model.js';
import { boardModel, rowsModel } from '../js/board-model.js';
import { planningScope, councilData, overviewOf } from '../js/council-data.js';
import { buildBoard, filterBoard, parseBoardParams } from '../js/council-board-model.js';
import { boardCsvRows, scopeStamp } from '../js/board-export-model.js';
import { approvalPlan } from '../js/gates-model.js';
import { redirectHash } from '../js/route-redirects.js';
import { sectionTabs, tabHref } from '../js/nav-model.js';

const ids = rows => rows.map(r => r.id).sort();
const today = '2027-01-01';
function fixture(flat = false) {
  const full = networkFixture();
  full.portfolios.push({ id:'second', name_ar:'الثانية', council_id:'home' },
    { id:'third', name_ar:'الثالثة', council_id:'founding' });
  full.products.push({ id:'parent', parent_id:'idea', portfolio_override_id:'second', name:'منتج' });
  Object.assign(full.projects[0], { parent_item_id:'parent', plan_lane:'growth' });
  full.projects.push(
    { id:'old', parent_id:'parent', name:'الشكل القديم' },
    { id:'own', parent_id:'idea', parent_item_id:'parent', portfolio_override_id:'third', name:'تخصيص العمل' },
    { id:'direct', portfolio_id:'second', name:'مباشر' },
    { id:'base', parent_id:'idea', name:'الأصل' },
    { id:'gone', parent_id:'idea', deleted_at:today },
    { id:'past', parent_id:'idea', status:'archived' }
  );
  full.project_phases = [{ id:'early', item_id:'old', start_date:'2026-01-01', end_date:'2026-02-01' }];
  const { councils, brands } = full;
  return { full, state: full, councils, brands, hierarchy:buildHierarchy(full, councils, { flat }), life:lifeOf(full),
    orgOf: id => full.orgs.find(o => o.id === councils.find(c => c.id === id)?.org_id) };
}
const projects = tree => visibleRows(tree, new Set()).map(n => n.node).filter(n => n.level === 'project');
for (const flat of [false, true]) test('معرّفات العمل بعد تخصيص محفظة المنتج والعمل في كل القراءات · ' + (flat ? 'مسطّح' : 'هرمي'), () => {
  const store = fixture(flat);
  for (const [pf, expected] of [['growth', ['base']], ['second', ['direct','old','work']], ['third', ['own']]]) {
    const params = { f_pf:pf };
    const filter = parseFilters(params);
    const { state } = planningScope(store, params);
    const plan = councilData(store, state);
    const { rows } = overviewOf(store, plan, null, today);
    const board = buildBoard(plan);
    assert.deepEqual(ids(rows.filter(r => r.kind === 'project')), expected);
    assert.deepEqual(ids(board.lanes.flatMap(l => l.rows).filter(r => r.kind === 'project')), expected);
    assert.deepEqual(ids(membersOf(store.full, pf).items.filter(r => r._tb !== 'products')), expected);
    /* R1: «كل المحافظ» تعدّ المنتجات أعمالاً كقمرة القيادة؛ المقارنة هنا للمشاريع */
    assert.deepEqual(ids(boardModel(store, filter).items.map(i => i.node).filter(n => n.kind !== 'product')), expected);
    assert.deepEqual(ids(rowsModel(store, filter).rows.flatMap(r => r.works).filter(r => r.id !== 'parent')), expected);
    assert.deepEqual(ids(overviewRows(store, null, params).works.filter(r => r.id !== 'parent')), expected);
    assert.deepEqual(ids(projects(buildRoadmap(store.full, { portfolioId:pf }).tree)), expected);
    for (const id of expected) {
      const path = pathOf(store.hierarchy.nodes, 'item:' + id);
      assert.equal(path.find(n => n.level === 'portfolio').id, pf);
      assert.equal(itemBreadcrumb(store, id, { flat }).crumbs.find(c => c.level === 'portfolio').href, '#portfolio?pf=' + pf);
    }
  }
  const all = buildRoadmap(store.full, { groupByPortfolio:true });
  assert.deepEqual(ids(projects(all.tree)), ['base','direct','old','own','work']);
  assert.equal(all.counts.products, 1);
  assert.deepEqual(ids(projects(all.tree.find(n => n.id === 'second').children)), ['direct','old','work']);
  assert.deepEqual(ids(projects(all.tree.find(n => n.id === 'third').children)), ['own']);
});

test('الإسقاط يعزل الأسماء خارج المجلس ويحتفظ بموطن العمل وحيداً حتى مع غياب الخط أو المنتج', () => {
  const { full } = fixture();
  const scoped = { ...full, concepts:[], products:[], projects:[full.projects[0]] };
  const plan = buildRoadmap(scoped, { homeData:full, portfolioId:'second' });
  assert.deepEqual(ids(projects(plan.tree)), ['work']);
  assert.equal(plan.counts.products, 0);
  assert.equal(plan.counts.concepts, 0);
  assert.doesNotMatch(JSON.stringify(plan.tree), /فكرة|منتج/);
  assert.equal(buildRoadmap(scoped, { homeData:full, portfolioId:'growth' }).counts.works, 0);
});

test('بلا مسار يشمل التصنيف المجهول ولا يمنح اعتماداً أو يُسقط العمل في التصدير', () => {
  const full = { projects: [{ id:'m', name:'ب', plan_lane:'custom', plan_state:'proposed' }, { id:'n', name:'أ' }],
    project_phases: [{ id:'p', item_id:'m', start_date:today, plan_state:'proposed' }] };
  const params = parseBoardParams({ bl:'unassigned' });
  const view = filterBoard(buildBoard(full), { lanes:params.lanes });
  assert.equal(view.shown, 2);
  assert.equal(approvalPlan(full).empty, true);
  assert.deepEqual(boardCsvRows(view).map(row => [row[0],row[1],row[10]]), [['بلا مسار','أ','غير محدد'],['بلا مسار','ب','مقترح']]);
  assert.match(JSON.stringify(scopeStamp(params)), /بلا مسار/);
  assert.equal(filterBoard(buildBoard(full), { states:['approved'] }).shown, 0);
});

test('روابط الخطة القديمة والاختيار الصريح والمسح ونقل الفلاتر بين التبويبات', () => {
  /* Q3: رابط الجانت القديم بـpf يبقى جانتاً (pv=gantt) في الصفحة الموحدة */
  assert.equal(redirectHash('#roadmap?pf=second&council=home'), '#roadmap?pv=gantt&f_pf=second&f_c=home');
  assert.equal(redirectHash('#roadmap?pf=growth&f_pf='), '#roadmap?pv=gantt&f_pf=');
  assert.equal(redirectHash('#roadmap?pf=growth&f_pf=second'), '#roadmap?pv=gantt&f_pf=second');
  assert.equal(redirectHash('#portfolio?pf=growth'), null);
  const route = 'roadmap?view=board&f_c=home&f_pf=growth,second&year=2028&bl=unassigned';
  /* Q3: الخطة بلا شريط فرعي؛ التبويب الرئيسي يحمل النطاق والسنة إلى الصفحة الموحدة */
  assert.deepEqual(sectionTabs(route), []);
  assert.equal(tabHref('plan', null, null, route), '#roadmap?pv=year&f_c=home&f_pf=growth%2Csecond&year=2028');
  /* P1b: التبويب الرئيسي يعيد إلى مستوى المستخدم لا إلى المحفظة المفتوحة */
  assert.doesNotMatch(tabHref('plan', null, null, 'portfolio?pf=second'), /f_pf=/);
});
