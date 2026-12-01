/* إدارة المحافظ: محتوى المحفظة وخطة حذفها الآمن (v6.41) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portfolioContents, contentsSummary, deletionPlan } from '../js/portfolio-model.js';

const state = {
  portfolios: [{ id: 'pf_a', name_ar: 'أ' }, { id: 'pf_b', name_ar: 'ب' }, { id: 'pf_empty', name_ar: 'فارغة' }],
  concepts: [
    { id: 'c1', name: 'مفهوم 1', portfolio_id: 'pf_a' },
    { id: 'c2', name: 'مفهوم 2', portfolio_id: 'pf_a' },
    { id: 'c3', name: 'محذوف', portfolio_id: 'pf_a', is_active: false },
    { id: 'c4', name: 'في ب', portfolio_id: 'pf_b' }
  ],
  products: [{ id: 'p1', name: 'منتج', parent_id: 'c1' }, { id: 'p2', name: 'منتج 2', parent_id: 'c2' }],
  initiatives: [{ id: 'i1', name: 'مبادرة', parent_id: 'c1' }, { id: 'i2', name: 'وارد', parent_id: 'c4', portfolio_override_id: 'pf_a' }],
  projects: [{ id: 'j1', name: 'مشروع', parent_id: 'c3' }]
};

test('محتوى المحفظة: المفاهيم النشطة وما تحتها والعناصر المُسندة إليها', () => {
  const c = portfolioContents(state, 'pf_a');
  assert.deepEqual(c.concepts.map(x => x.id), ['c1', 'c2']);
  assert.equal(c.products.length, 2);
  assert.equal(c.initiatives.length, 1);
  assert.equal(c.projects.length, 0, 'ما تحت مفهوم محذوف لا يُحسب');
  assert.deepEqual(c.overrides.map(x => x.id), ['i2']);
  assert.equal(c.total, 6);
  assert.equal(c.empty, false);
  assert.equal(portfolioContents(state, 'pf_empty').empty, true);
});

test('ملخص المحتوى بالعربية', () => {
  assert.equal(contentsSummary(portfolioContents(state, 'pf_a')), 'مفهومان · منتجان · مبادرة واحدة · عنصر مُسند إليها');
  assert.equal(contentsSummary(portfolioContents(state, 'pf_b')), 'مفهوم واحد · مبادرة واحدة');
  /* v6.56: في وضع التسطيح فقط يُعدّ i2 في محفظة تجاوزه وحدها */
  /* v6.58: وضع التسطيح يسمّي المفهوم «خطاً»، والخط الافتراضي المخفي لا يُعدّ */
  assert.equal(contentsSummary(portfolioContents(state, 'pf_b', { flat: true })), 'خط واحد');
  const st2 = { ...state, concepts: [...state.concepts, { id: 'dl', portfolio_id: 'pf_b', is_default_line: true }] };
  assert.equal(contentsSummary(portfolioContents(st2, 'pf_b', { flat: true })), 'خط واحد');
  assert.equal(portfolioContents(st2, 'pf_b').concepts.length, 2);   /* يبقى لتنقله خطة الحذف */
});

test('خطة الحذف تنقل المفاهيم وتعيد العناصر المُسندة، ولا تحذف شيئاً منها', () => {
  assert.deepEqual(deletionPlan(state, 'pf_a', 'pf_b'), [
    { table: 'concepts', id: 'c1', patch: { portfolio_id: 'pf_b' } },
    { table: 'concepts', id: 'c2', patch: { portfolio_id: 'pf_b' } },
    { table: 'initiatives', id: 'i2', patch: { portfolio_override_id: null } }
  ]);
  const toUncat = deletionPlan(state, 'pf_a', null, { councilId: 'council_x' });
  assert.deepEqual(toUncat[0].patch, { portfolio_id: null, council_id: 'council_x' }, 'غير المصنف يُختم بمجلسه كي لا يغيب');
  assert.deepEqual(deletionPlan(state, 'pf_empty'), []);
  assert.throws(() => deletionPlan(state, 'pf_a', 'pf_a'));
});
