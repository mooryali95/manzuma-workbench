/* اختبارات «الخريطة» (v6.51). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHierarchy } from '../js/tasks-model.js';
import { lensOf, searchMap, pageHref, mapHref, descendantCounts, countsLabel, keyFor, defaultKey, rollup, planCoverage, timelineRows, roadmapKeyOf } from '../js/map-model.js';

const full = {
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة' }, { id: 'k2', name_ar: 'مجلس الأوقاف' }],
  portfolios: [{ id: 'pf', council_id: 'council_manzuma', name_ar: 'محفظة التأسيس' }],
  concepts: [{ id: 'c', name: 'بناء الأهلية', portfolio_id: 'pf', council_id: 'council_manzuma' },
             { id: 'old', name: 'مؤرشف', portfolio_id: 'pf', archived_at: '2026-01-01' }],
  products: [{ id: 'p1', parent_id: 'c', name: 'بناء الأهلية - الأيتام' },
             { id: 'p2', parent_id: 'c', name: 'بناء الأهلية - الشباب' },
             { id: 'p3', parent_id: 'c', name: 'بناء الأهلية - الأرامل' }],
  initiatives: [{ id: 'i1', parent_id: 'c', parent_item_id: 'p1', name: 'أيتام ألبانيا', client_status: 'prospect' }],
  projects: [{ id: 'j1', parent_id: 'c', parent_item_id: 'p1', name: 'أيتام كوسوفو', planner_project_id: 'PL' },
             { id: 'j2', parent_id: 'c', parent_item_id: 'p2', name: 'شباب البوسنة', planner_project_id: 'PL2' }],
  brands: [{ id: 'b', name: 'براند' }]
};
const H = buildHierarchy(full);

test('اختيار المفهوم: أصوله حتى المجلس، وتحته ثلاثة فروع', () => {
  const L = lensOf(H, 'concept:c');
  assert.deepEqual(L.ancestors.map(a => a.level), ['cmo', 'council', 'portfolio']);
  assert.equal(L.ancestors[1].name, 'المجلس التنفيذي لمنظومة');
  assert.equal(L.parent.key, 'portfolio:pf');
  assert.deepEqual(L.children.map(c => c.name).sort((a, b) => a.localeCompare(b, 'ar')), ['الأرامل', 'الأيتام', 'الشباب']);
  assert.equal(L.node.counts.product, 3);
  assert.equal(L.node.counts.project, 2);
  assert.equal(L.node.counts.initiative, 1);
  assert.equal(L.groups.length, 1);
});

test('الفرع يحمل أحفاده وأعداده، والمشاريع قبل المبادرات', () => {
  const L = lensOf(H, 'concept:c');
  const orphans = L.children.find(c => c.name === 'الأيتام');
  assert.deepEqual(orphans.grand.map(g => g.id), ['j1', 'i1']);
  assert.equal(orphans.countsText, 'مشروع · مبادرة');
  assert.equal(orphans.href, '#item?id=p1&council=council_manzuma');
  assert.equal(orphans.mapHref, '#map?key=item%3Ap1');
});

test('العمل: المنتج أبوه، وإخوته تحت المنتج نفسه، ولا فروع له', () => {
  const L = lensOf(H, 'item:i1');
  assert.deepEqual(L.ancestors.map(a => a.key), ['cmo:cmo', 'council:council_manzuma', 'portfolio:pf', 'concept:c', 'item:p1']);
  assert.equal(L.parent.name, 'الأيتام');
  assert.deepEqual(L.siblings.map(s => s.id), ['j1']);
  assert.equal(L.children.length, 0);
});

test('المؤرشف والبراند خارج الخريطة، والمفتاح المجهول null', () => {
  assert.equal(lensOf(H, 'concept:old'), null);
  assert.equal(lensOf(H, 'brand:b'), null);
  assert.equal(lensOf(H, 'item:nope'), null);
  assert.ok(!lensOf(H, 'portfolio:pf').children.some(c => c.id === 'old'));
});

test('روابط الصفحات تنقل إلى مجلس العقدة', () => {
  const n = (k) => H.nodes.get(k);
  assert.equal(pageHref(H, n('cmo:cmo')), '#councils?f_o=');
  assert.equal(pageHref(H, n('council:k2')), '#council?id=k2');
  assert.equal(pageHref(H, n('portfolio:pf')), '#portfolio?pf=pf&council=council_manzuma');
  assert.equal(pageHref(H, n('concept:c')), '#concept?id=c&council=council_manzuma');
  assert.equal(mapHref(''), '#map');
});

test('البحث يتجاهل الهمزة والتاء المربوطة ويعرض المسار، والمجلس باسمه المختصر', () => {
  const r = searchMap(H, 'الاهليه');
  assert.equal(r[0].key, 'concept:c');
  assert.equal(r[0].path, 'المجلس التنفيذي لمنظومة ‹ محفظة التأسيس');
  assert.equal(searchMap(H, 'منظومة')[0].key, 'council:council_manzuma');
  assert.ok(searchMap(H, 'كوسوفو').some(h => h.key === 'item:j1'));
  assert.deepEqual(searchMap(H, '  '), []);
});

test('الأعداد والتسمية والإنجاز المجمّع', () => {
  const c = descendantCounts(H, 'council:council_manzuma');
  assert.equal(c.portfolio, 1); assert.equal(c.concept, 1); assert.equal(c.product, 3);
  assert.equal(countsLabel({ product: 3, project: 2, initiative: 1 }), '3 منتجات · مشروعان · مبادرة');
  assert.equal(countsLabel({}), '');
  const pct = (n) => ({ PL: 40, PL2: 80 })[n.planId] ?? null;
  assert.deepEqual(rollup(H, 'concept:c', pct), { pct: 60, n: 2 });
  assert.equal(rollup(H, 'item:i1', pct), null);
});

test('المفاتيح ونقطة البداية', () => {
  assert.equal(keyFor('project', 'j1'), 'item:j1');
  assert.equal(keyFor('concept', 'c'), 'concept:c');
  assert.equal(keyFor('concept', ''), '');
  assert.equal(defaultKey(H, 'k2'), 'council:k2');
  assert.equal(defaultKey(H, 'gone'), 'cmo:cmo');
});

test('الحالة للمبادرات والمشاريع وحدها، لا للمنتج', () => {
  const L = lensOf(H, 'concept:c', { statusOf: () => 'late' });
  assert.ok(L.children.every(c => c.status === null));
  assert.ok(L.children.find(c => c.id === 'p1').grand.every(g => g.status === 'late'));
});

test('تغطية الخطط: الأعمال بخطة، والمنتجات بخطة جاهزية، وما ينقصه خطة', () => {
  const c = planCoverage(H, 'concept:c');
  assert.deepEqual([c.works, c.worksPlanned, c.products, c.productsPlanned], [3, 2, 3, 0]);
  assert.deepEqual(c.missing.map(m => m.id), ['p3', 'p1', 'p2', 'i1']);
  assert.equal(planCoverage(H, 'item:j1').missing.length, 0);
});

test('صفوف الجدول الزمني: جزء العقدة من الخطة الشاملة بعمق محدود', () => {
  const tree = [{ key: 'f:pf', children: [{ key: 'c:c', children: [{ key: 'p:p1', children: [{ key: 'w:j1', children: [] }] }] }] }];
  assert.deepEqual(timelineRows(tree, H.nodes.get('concept:c')).map(r => [r.node.key, r.depth]), [['c:c', 0], ['p:p1', 1], ['w:j1', 2]]);
  assert.deepEqual(timelineRows(tree, H.nodes.get('council:council_manzuma'), 1).map(r => r.node.key), ['f:pf', 'c:c']);
  assert.deepEqual(timelineRows(tree, H.nodes.get('item:i1')), []);
  assert.equal(roadmapKeyOf(H.nodes.get('item:p1')), 'p:p1');
});
