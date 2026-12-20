/* v6.65: مركز «الإدارة» — التبويبات والصفوف والعدّادات والروابط القديمة وقائمة ⚙ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_TABS, visibleTabs, resolveTab, rowsFor, countsFor, bulkActions, redirectLegacy, hashOf,
  adminHref, toolsMenu, toolsCount, MAX_TOOLS } from '../js/admin-tabs-model.js';

const OWNER = { isOwner: true, canWrite: true };
const WRITER = { isOwner: false, canWrite: true, canSee: () => true };
const PROPOSER = { canPropose: true, canSee: () => true };
const VIEWER = { canSee: () => true };
const keys = (a) => visibleTabs(a).map(t => t.key);

test('visibleTabs بحسب الدور', () => {
  assert.deepEqual(keys(OWNER), ADMIN_TABS.map(t => t.key));
  assert.deepEqual(keys(null), ADMIN_TABS.map(t => t.key), 'الوضع المحلي = مالك');
  assert.ok(!keys(WRITER).includes('governance'), 'الحوكمة للمالك');
  assert.ok(keys(WRITER).includes('data'));
  assert.deepEqual(keys(PROPOSER), ['structure', 'tags', 'works', 'archive', 'snapshots'], 'Q3: اللقطات لمن يرى المحافظ');
  assert.deepEqual(keys(VIEWER), ['structure', 'tags', 'works', 'archive', 'snapshots']);
  assert.ok(!keys({ canSee: k => k !== 'portfolios' }).includes('snapshots'), 'اللقطات خلف بوابة المحافظ');
  assert.equal(resolveTab('snapshots', VIEWER), 'structure', 'تبويب الرابط ليس لوحة: الرجوع للأول');
  assert.ok(visibleTabs(VIEWER).every(t => t.readOnly));
  assert.ok(!keys({ canWrite: true, canSee: k => k !== 'workbench' }).includes('workbench'), 'الورشة لمن يراها');
  assert.equal(visibleTabs(WRITER).find(t => t.key === 'data').fixes, false, 'إصلاحات الصحة للمالك');
  assert.equal(visibleTabs(OWNER).find(t => t.key === 'data').fixes, true);
});

test('resolveTab: الرجوع لأول تبويب ظاهر', () => {
  assert.equal(resolveTab('governance', WRITER), 'structure');
  assert.equal(resolveTab('data', VIEWER), 'structure');
  assert.equal(resolveTab('tags', VIEWER), 'tags');
  assert.equal(resolveTab(undefined, OWNER), 'structure');
});

const S = () => ({
  councils: [{ id: 'c1', name_ar: 'مجلس أ', sort_order: 20 }, { id: 'c2', name_ar: 'مجلس ب', sort_order: 10 }],
  portfolios: [{ id: 'p1', name_ar: 'رواد', council_id: 'c1' }, { id: 'p2', name_ar: 'مجتهد', council_id: 'c1', status: 'paused' },
    { id: 'p3', name_ar: 'أرشيف', council_id: 'c2', status: 'archived' }, { id: 'p4', name_ar: 'محذوفة', council_id: 'c1', deleted_at: '2026-01-01' }],
  concepts: [{ id: 'l1', name: 'خط الإبداع', portfolio_id: 'p1' }, { id: 'l3', name: 'خط مؤرشف تبعاً', portfolio_id: 'p3' }],
  products: [{ id: 'pr1', name: 'منتج', parent_id: 'l1' }],
  projects: [{ id: 'j1', name: 'مشروع النور', parent_id: 'l1' }, { id: 'j2', name: 'مشروع آخر', parent_id: 'l3' }],
  initiatives: [], brands: [{ id: 'b1', name: 'براند' }], formations: []
});

test('rowsFor: الحالة الفعلية والمسار والأبناء والبحث', () => {
  const s = S();
  const st = rowsFor(s, 'structure');
  assert.deepEqual(st.filter(r => r.kind === 'council').map(r => r.id), ['c2', 'c1'], 'بالترتيب');
  assert.ok(!st.some(r => r.id === 'p4'), 'المحذوف خارج القائمة');
  assert.equal(st.find(r => r.id === 'c1').children, 2);
  assert.deepEqual(rowsFor(s, 'structure', { status: 'paused' }).map(r => r.id), ['p2']);
  assert.deepEqual(rowsFor(s, 'structure', { status: 'archived' }).map(r => r.id), ['p3']);
  const works = rowsFor(s, 'works');
  assert.equal(works.find(r => r.id === 'j2').status, 'archived', 'موروث من المحفظة');
  assert.deepEqual(works.find(r => r.id === 'j1').path, ['مجلس أ', 'رواد', 'خط الإبداع']);
  assert.deepEqual(rowsFor(s, 'works', { q: 'النور' }).map(r => r.id), ['j1']);
  assert.deepEqual(rowsFor(s, 'works', { q: 'الابداع' }).map(r => r.id).sort(), ['j1', 'pr1'], 'البحث بالمسار وبالتطبيع');
  assert.deepEqual(rowsFor(s, 'works', { councilId: 'c2' }).map(r => r.id), ['j2']);
  assert.deepEqual(rowsFor(s, 'tags').map(r => r.kind + ':' + r.id), ['line:l1', 'line:l3', 'brand:b1']);
  assert.deepEqual(rowsFor(s, 'archive'), []);
});

test('countsFor', () => {
  assert.deepEqual(countsFor(S(), 'structure', '', 'portfolio'), { total: 3, active: 1, paused: 1, archived: 1 });
  assert.deepEqual(countsFor(S(), 'works', 'c1'), { total: 2, active: 2, paused: 0, archived: 0 });
});

test('bulkActions بحسب التبويب والدور', () => {
  assert.deepEqual(bulkActions('works', VIEWER), []);
  assert.deepEqual(bulkActions('works', WRITER).map(a => a.id), ['archive', 'pause', 'move', 'retag', 'delete']);
  assert.deepEqual(bulkActions('structure', OWNER).map(a => a.id), ['archive', 'pause', 'delete']);
  assert.deepEqual(bulkActions('data', OWNER), []);
});

test('redirectLegacy: الروابط القديمة الثلاثة بنطاقها', () => {
  assert.equal(redirectLegacy('board', {}), null);
  assert.deepEqual(redirectLegacy('portfolios', { c: 'c1', pf: 'p1', brand: 'b1', entity: 'e1' }),
    { view: 'admin', params: { tab: 'structure', c: 'c1', pf: 'p1', brand: 'b1', entity: 'e1' } });
  assert.deepEqual(redirectLegacy('archive', { tab: 'trash', c: 'c1' }), { view: 'admin', params: { tab: 'archive', sub: 'trash', c: 'c1' } });
  assert.deepEqual(redirectLegacy('archive', { tab: 'archived' }), { view: 'admin', params: { tab: 'archive', sub: 'archived' } });
  assert.deepEqual(redirectLegacy('data-health', { status: 'paused', q: 'x' }), { view: 'admin', params: { tab: 'data', status: 'paused', q: 'x' } });
  assert.equal(hashOf(redirectLegacy('portfolios', { c: 'council_smoke' })), '#admin?tab=structure&c=council_smoke');
  assert.equal(adminHref('tags', { c: 'c1', status: 'paused', tab: 'works' }), '#admin?tab=tags&c=c1', 'النطاق يرافق التبويب، والحالة لا');
});

test('toolsMenu: 8 بنود على الأكثر، وبلا مفاتيح المرور والدليل والملاحظات', () => {
  for (const a of [OWNER, WRITER, PROPOSER, VIEWER, null]) {
    const g = toolsMenu(a, { trash: 3 });
    assert.ok(toolsCount(g) <= MAX_TOOLS, JSON.stringify(a) + ' ' + toolsCount(g));
    const all = g.flatMap(x => x.items);
    for (const bad of ['btn-passkeys', 'btn-guide', 'btn-feedback', 'btn-structure', 'btn-flat', 'btn-brief-mail'])
      assert.ok(!all.some(i => i.id === bad), bad);
    assert.ok(all.some(i => i.href === '#admin?tab=works'), 'مركز الإدارة (R5: يبدأ بالأعمال)');
  }
  const own = toolsMenu(OWNER, { trash: 3 });
  assert.deepEqual(own.map(g => g.head), ['إدارة', 'البيانات', 'الحوكمة']);
  assert.equal(own[0].items.find(i => i.id === 'tm-trash').badge, 3);
  assert.ok(own[2].items.some(i => i.href === '#admin?tab=governance'), 'الحوكمة…');
  assert.ok(!toolsMenu(WRITER).some(g => g.head === 'الحوكمة'));
  assert.ok(toolsMenu(WRITER).flatMap(g => g.items).some(i => i.id === 'btn-import'));
  assert.ok(!toolsMenu(VIEWER).flatMap(g => g.items).some(i => i.id === 'tm-trash'));
});
