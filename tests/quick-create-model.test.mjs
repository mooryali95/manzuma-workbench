import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRIMARY_CHOICES, TAG_CHOICES, useWorkForm, formTitle, workPrefill } from '../js/quick-create-model.js';
import { hasIcon } from '../js/icons.js';

const st = {
  portfolios: [{ id: 'pf1' }, { id: 'pf2' }],
  concepts: [{ id: 'c1', portfolio_id: 'pf1' }, { id: 'c0', portfolio_id: null }, { id: 'cd', portfolio_id: 'pf1', is_default_line: true }],
  products: [{ id: 'p1', parent_id: 'c1' }]
};

test('العمل أولاً: مبادرة ثم مشروع، والوسوم ثانوية', () => {
  assert.deepEqual(PRIMARY_CHOICES.map(c => c.key), ['initiative', 'project']);
  assert.deepEqual(TAG_CHOICES.map(c => c.key), ['concept', 'product']);
  for (const c of PRIMARY_CHOICES) assert.ok(hasIcon(c.icon), c.icon);
});

test('نموذج العمل الموحّد متى توفر الترحيل', () => {
  assert.equal(useWorkForm({ flatAvailable: true }, 'project'), true);
  assert.equal(useWorkForm({ flatAvailable: false }, 'project'), false);
  assert.equal(useWorkForm({ flatAvailable: true }, 'concept'), false);
});

test('عناوين النماذج', () => {
  assert.equal(formTitle('concept'), 'خط جديد');
  assert.equal(formTitle('product'), 'براند جديد');
  assert.equal(formTitle('initiative'), 'مبادرة جديدة');
});

test('التعبئة المسبقة من المحفظة أو الخط أو المنتج', () => {
  assert.deepEqual(workPrefill(st, { parentId: 'pf2' }), { portfolioId: 'pf2', lineId: '' });
  assert.deepEqual(workPrefill(st, { parentId: 'c1' }), { portfolioId: 'pf1', lineId: 'c1' });
  assert.deepEqual(workPrefill(st, { parentId: 'p1' }), { portfolioId: 'pf1', lineId: 'c1' });
  assert.deepEqual(workPrefill(st, { conceptId: 'c1' }), { portfolioId: 'pf1', lineId: 'c1' });
  assert.deepEqual(workPrefill(st, { parentId: 'pf2', lineId: 'c1' }), { portfolioId: 'pf2', lineId: '' });
  assert.deepEqual(workPrefill(st, { parentId: 'cd' }), { portfolioId: 'pf1', lineId: '' });
  assert.deepEqual(workPrefill(st, {}), { portfolioId: '', lineId: '' });
});
