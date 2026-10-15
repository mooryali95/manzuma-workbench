/* اختبارات صفحة العنصر الموحّدة وصفحة الهيكل (v6.33). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findItem, itemContext, structureRows, structureCounts } from '../js/item-model.js';

const S = {
  councils: [{ id: 'k', name_ar: 'المجلس التنفيذي' }],
  portfolios: [{ id: 'pf', council_id: 'k', name_ar: 'محفظة التأسيس' }],
  concepts: [{ id: 'c', name: 'بناء الأهلية (الرواد)', portfolio_id: 'pf', council_id: 'k' }],
  products: [{ id: 'p', parent_id: 'c', name: 'بناء الأهلية (الرواد) - الأيتام', entity_type: 'منتج' },
             { id: 'gone', parent_id: 'c', name: 'قديم', is_active: false }],
  initiatives: [{ id: 'i', parent_id: 'c', parent_item_id: 'p', name: 'أيتام ألبانيا', entity_id: 'e', client_status: 'prospect' }],
  projects: [{ id: 'j', parent_id: 'c', parent_item_id: 'p', name: 'أيتام كوسوفو', planner_project_id: 'PL', orbit_owner: 'سرور' },
             { id: 'o', parent_id: 'c', name: 'مشروع بلا منتج' }],
  entities: [{ id: 'e', name_ar: 'جمعية إنسان' }]
};

test('العثور على العنصر ونوعه، والمؤرشف لا يُعثر عليه', () => {
  assert.equal(findItem(S, 'p').kind, 'product');
  assert.equal(findItem(S, 'j').table, 'projects');
  assert.equal(findItem(S, 'gone'), null);
  assert.equal(itemContext(S, 'nope'), null);
});

test('سياق المنتج: الاسم القصير، المسار، والأعمال تحته (المشاريع أولاً)', () => {
  const c = itemContext(S, 'p');
  assert.equal(c.title, 'الأيتام');
  assert.deepEqual(c.path.map(p => p.level), ['council', 'portfolio', 'concept']);
  assert.deepEqual(c.children.map(w => w.id), ['j', 'i']);
});

test('سياق العمل: المنتج في المسار ورابطه صفحة المنتج', () => {
  const c = itemContext(S, 'i');
  assert.equal(c.product.id, 'p');
  const last = c.path[c.path.length - 1];
  assert.equal(last.level, 'product');
  assert.equal(last.label, 'الأيتام');
  assert.equal(last.href, '#item?id=p');
  assert.deepEqual(c.children, []);
});

test('صفوف الهيكل: الاسم الكامل للمنتج، والعميل، والخطة، والبحث، والتصفية', () => {
  const prods = structureRows(S, { kind: 'product' });
  assert.equal(prods.length, 1);
  assert.equal(prods[0].name, 'بناء الأهلية (الرواد) · الأيتام');
  assert.equal(prods[0].children, 2);
  const projs = structureRows(S, { kind: 'project', pctOf: r => r.planner_project_id ? 42.4 : null });
  const j = projs.find(r => r.id === 'j');
  assert.equal(j.product, 'الأيتام');
  assert.equal(j.pct, 42);
  assert.equal(j.hasPlan, true);
  assert.equal(j.owner, 'سرور');
  assert.equal(projs.find(r => r.id === 'o').product, '');
  const inits = structureRows(S, { kind: 'initiative' });
  assert.equal(inits[0].client, 'جمعية إنسان');
  assert.equal(inits[0].clientStatus, 'محتمل');
  assert.equal(structureRows(S, { kind: 'project', q: 'كوسوفو' }).length, 1);
  assert.equal(structureRows(S, { kind: 'project', q: 'جمعيه انسان' }).length, 0);
  assert.equal(structureRows(S, { kind: 'initiative', q: 'جمعيه انسان' }).length, 1, 'البحث يتجاهل التاء المربوطة والهمزات');
  assert.equal(structureRows(S, { kind: 'project', conceptId: 'x' }).length, 0);
});

test('أعداد التبويبات تستثني المؤرشف', () => {
  assert.deepEqual(structureCounts(S), { concept: 1, product: 1, initiative: 1, project: 2 });
});

import { conceptContext, parentOptions, CREATE_LEVELS } from '../js/item-model.js';
test('سياق المفهوم: المنتجات بأعمالها، والأعمال بلا منتج، والأعداد', () => {
  const c = conceptContext(S, 'c');
  assert.equal(c.products.length, 1);
  assert.equal(c.products[0]._label, 'الأيتام');
  assert.deepEqual(c.products[0]._works.map(w => w.id).sort(), ['i', 'j']);
  assert.deepEqual(c.orphans.map(w => w.id), ['o']);
  assert.deepEqual(c.counts, { products: 1, projects: 2, initiatives: 1 });
  assert.deepEqual(c.path.map(p => p.level), ['council', 'portfolio']);
  assert.equal(conceptContext(S, 'nope'), null);
  assert.equal(itemContext(S, 'p').path.find(p => p.level === 'concept').href, '#concept?id=c');
});

test('«＋ جديد»: الأب المناسب لكل مستوى', () => {
  assert.deepEqual(CREATE_LEVELS.map(l => l.parent), ['portfolio', 'concept', 'product', 'product']);
  assert.deepEqual(parentOptions(S, 'concept'), [{ value: 'pf', label: 'محفظة التأسيس' }]);
  assert.deepEqual(parentOptions(S, 'product'), [{ value: 'c', label: 'بناء الأهلية (الرواد)' }]);
  assert.deepEqual(parentOptions(S, 'project'), [{ value: 'p', label: 'بناء الأهلية (الرواد) · الأيتام' }]);
});

test('تصفية الهيكل بالمحفظة: محفظة المفهوم، أو تجاوز العنصر', () => {
  assert.equal(structureRows(S, { kind: 'project', portfolioId: 'pf' }).length, 2);
  assert.equal(structureRows(S, { kind: 'project', portfolioId: 'other' }).length, 0);
  const moved = { ...S, projects: [{ ...S.projects[0], portfolio_override_id: 'other' }, S.projects[1]] };
  assert.deepEqual(structureRows(moved, { kind: 'project', portfolioId: 'other' }).map(r => r.id), ['j']);
});
