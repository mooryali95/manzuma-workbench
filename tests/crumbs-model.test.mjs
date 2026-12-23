/* T4 ب: مسار صفحات القوائم (#page-crumbs): الكيانات › الكيان › … › الصفحة. مسار صفحات التفاصيل في entity-group-model.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crumbsFor, crumbsForPage } from '../js/crumbs-model.js';
import { crumbsHtml, setCrumbGuard } from '../js/components/crumbs.js';

const full = { orgs: [{ id: 'o1', name_ar: 'الأول' }], councils: [{ id: 'c1', name_ar: 'التنفيذي', org_id: 'o1' }], portfolios: [{ id: 'p1', name_ar: 'النمو', council_id: 'c1' }], concepts: [], products: [], initiatives: [], projects: [], brands: [] };
const E = { orgId: 'o1', brandId: null }, TOP = { orgId: null, brandId: null };
const at = (view, params, level = E) => crumbsForPage(full, { view, params, level });
const text = (...a) => at(...a).map(c => c.label).join(' › ');

test('داخل الكيان وفي القمة: كل حلقة رابط عدا الصفحة الحالية', () => {
  assert.equal(text('board', {}), 'الكيانات › الأول › المحافظ › الأعمال');
  assert.equal(text('board', {}, TOP), 'الكيانات › كل المحافظ › الأعمال');
  assert.equal(text('risks', {}), 'الكيانات › الأول › المحافظ › المخاطر');
  assert.equal(text('structure', {}), 'الكيانات › الأول › الهيكل');
  assert.equal(text('map', { mt: 'rel' }, TOP), 'الكيانات › الخريطة');
  assert.equal(text('orbit', { c: 'c1' }), 'الكيانات › الأول › التنفيذي › المدار');
  assert.equal(text('orbit', { c: 'c1', pf: 'p1' }), 'الكيانات › الأول › التنفيذي › النمو › المدار');
  assert.equal(text('org', { o: 'o1' }), 'الكيانات › الأول');
  assert.equal(text('org', { o: 'o1', tab: 'portfolios' }), 'الكيانات › الأول › المحافظ');
  assert.equal(text('build', {}), 'الكيانات › إعداد الهيكل', 'خارج المستوى: بلا كيان');
  assert.deepEqual(at('board', {}).map(c => c.href), ['#councils?f_o=', '#org?o=o1&f_o=o1', '#org?o=o1&f_o=o1&tab=portfolios', null]);
  assert.equal(at('board', {}, TOP)[1].href, '#councils?gv=pf&f_o=');
});

test('قائمة رقم «الملخص» بلا مسار إلا إن فُتحت من «الكيانات»، والصفحات الأخرى ترسم مسارها أو بلا مسار', () => {
  assert.deepEqual(at('structure', { fh: 'late' }), []);
  assert.equal(text('structure', { fh: 'late', bk: 'councils' }), 'الكيانات › الأول › الأعمال المتأخرة');
  for (const [v, p] of [['councils', {}], ['home', {}], ['today', {}], ['resources', {}], ['roadmap', {}], ['admin', {}], ['item', { id: 'x' }], ['portfolio', { pf: 'p1' }], ['council', { id: 'c1' }], ['brands', { b: 'b' }], ['reqs', {}], ['org', { o: 'gone' }]])
    assert.deepEqual(at(v, p), [], v);
  assert.equal(text('reqs', { tpl: '1' }, TOP), 'الكيانات › قوالب المتطلبات');
});

test('صفحة لا يفتحها المستخدم تصير نصاً في المسار', () => {
  const list = crumbsFor(full, { kind: 'council', id: 'c1' });
  assert.match(crumbsHtml(list), /<a href="#org\?o=o1&amp;f_o=o1">الأول<\/a>/);
  try {
    setCrumbGuard(h => !h.startsWith('#org'));
    assert.match(crumbsHtml(list), /<li class="cr-none" data-cr="org">الأول<\/li>/);
    assert.match(crumbsHtml(list), /<a href="#councils\?f_o=">الكيانات<\/a>/);
  } finally { setCrumbGuard(() => true); }
});
