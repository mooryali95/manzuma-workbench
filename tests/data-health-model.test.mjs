import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dataHealth, nameKey, isSpacedName, isLatinName, duplicateAdvice } from '../js/data-health-model.js';

test('v6.61: التطبيع والكشف', () => {
  assert.equal(nameKey('م ن ظ و م ة'), nameKey('منظومـــة'));
  assert.equal(nameKey('مُنظومة'), nameKey('منظومه'));
  assert.ok(isSpacedName('م ن ظ و م ة'));
  assert.ok(!isSpacedName('مجلس منظومة التنفيذي'));
  assert.ok(isLatinName('Mahr'));
  assert.ok(!isLatinName('مهر (Mahr)'));
});

test('v6.61: dataHealth', () => {
  const store = { full: {
    councils: [
      { id: 'c1', name_ar: 'منظومة', created_at: '2026-01-01' },
      { id: 'c2', name_ar: 'م ن ظ و م ة', created_at: '2026-02-01' },
      { id: 'c3', name_ar: 'Mahr' },
      { id: 'c4', name_ar: 'قديم', is_active: false }
    ],
    portfolios: [{ id: 'p1', council_id: 'c1', name_ar: 'التأسيس' }, { id: 'p2', council_id: 'c3', name_ar: 'نمو' }],
    concepts: [{ id: 'k1', portfolio_id: 'p1' }],
    projects: [{ id: 'i1', parent_id: 'k1' }, { id: 'i2', parent_id: 'gone', name_ar: 'يتيم' }, { id: 'i3', parent_id: 'k1', planner_project_id: 'x' }],
    products: [{ id: 'i4', parent_id: 'k1' }]
  } };
  const h = dataHealth(store);
  assert.equal(h.duplicateCouncils.length, 1);
  assert.deepEqual(h.duplicateCouncils[0].members.map(m => [m.id, m.portfolios]), [['c1', 1], ['c2', 0]]);
  assert.match(duplicateAdvice(h.duplicateCouncils[0]), /×2: أحدها فارغ — أرشفته آمنة/);
  assert.deepEqual(h.spacedNames.map(x => x.id), ['c2']);
  assert.deepEqual(h.latinNames.map(x => x.id), ['c3']);
  assert.deepEqual(h.emptyCouncils.map(x => x.id), ['c2']);
  assert.deepEqual(h.orphanItems.map(x => x.id), ['i2']);
  assert.equal(h.itemsWithoutPlan, 2);
  assert.deepEqual(dataHealth({}).duplicateCouncils, []);
});

test('v6.61: مجلس فيه محافظ مؤرشفة فقط ليس فارغاً، والتوصية بصيغة الجمع', () => {
  const h = dataHealth({ full: { councils: [{ id: 'a', name_ar: 'مجلس س', created_at: '1' }, { id: 'b', name_ar: 'مجلس س', created_at: '2' }],
    portfolios: [{ id: 'p', council_id: 'b', name_ar: 'قديمة', is_active: false }] } });
  assert.deepEqual(h.emptyCouncils.map(c => c.id), ['a']);
  const adv = duplicateAdvice(h.duplicateCouncils[0]);
  assert.doesNotMatch(adv, /كلها فارغة/);
  assert.match(adv, /مؤرشفة/);
  const g = { key: 'k', members: [{ name: 'س', portfolios: 1 }, { portfolios: 0 }, { portfolios: 0 }] };
  assert.match(duplicateAdvice(g), /البقية فارغة — أرشفتها آمنة/);
});

/* v6.65: أزرار الإصلاح */
import { fixesFor } from '../js/data-health-model.js';
test('fixesFor: إصلاح لكل نوع ملاحظة', () => {
  const ids = (f) => fixesFor(f).map(x => x.id);
  assert.deepEqual(ids({ type: 'duplicate', kind: 'council', id: 'c1' }), ['merge']);
  assert.deepEqual(ids({ type: 'empty', kind: 'council', id: 'c1' }), ['archive', 'merge']);
  assert.deepEqual(ids({ type: 'spaced', kind: 'portfolio', id: 'p1' }), ['edit']);
  assert.deepEqual(ids({ type: 'latin', kind: 'council', id: 'c1' }), ['edit', 'merge']);
  assert.deepEqual(ids({ type: 'orphan', kind: 'work', id: 'w1' }), ['move', 'archive']);
  assert.deepEqual(fixesFor({ type: 'nope' }), []);
  assert.deepEqual(fixesFor({ type: 'orphan', kind: 'work', id: 'w1' })[0], { id: 'move', label: 'انقل', kind: 'work', target: 'w1' });
});
