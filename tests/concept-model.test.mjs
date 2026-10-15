/* إدارة المفاهيم: المحتوى وإعادة التشكيل والأرشفة (v6.41) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conceptContents, conceptSummary, reshapePlan, isArchived } from '../js/concept-model.js';
import { buildHierarchy } from '../js/tasks-model.js';

const S = {
  concepts: [{ id: 'c1', name: 'أ' }, { id: 'c2', name: 'ب' }, { id: 'c3', name: 'مؤرشف', archived_at: '2026-10-01T00:00:00Z' }],
  products: [{ id: 'p1', name: 'منتج', parent_id: 'c1' }, { id: 'p9', name: 'محذوف', parent_id: 'c1', is_active: false },
             { id: 'p3', name: 'منتج مؤرشف', parent_id: 'c3' }],
  initiatives: [{ id: 'i1', name: 'تحت المنتج', parent_id: 'c1', parent_item_id: 'p1' }, { id: 'i2', name: 'حرة', parent_id: 'c1' }],
  projects: [{ id: 'j1', name: 'مشروع تحت المنتج', parent_id: 'c1', parent_item_id: 'p1' }],
  formations: [{ id: 'f1', concept_id: 'c1' }]
};

test('محتوى المفهوم: النشط فقط، والتشكيلات', () => {
  const c = conceptContents(S, 'c1');
  assert.deepEqual(c.items.map(i => i.id), ['p1', 'i1', 'i2', 'j1']);
  assert.equal(c.formations.length, 1);
  assert.equal(conceptSummary(c), 'منتج واحد · مبادرتان · مشروع واحد · تشكيل واحد');
  assert.equal(conceptContents(S, 'c2').empty, true);
  assert.equal(conceptSummary(conceptContents(S, 'c2')), 'فارغ');
});

test('إعادة التشكيل: الكل مع التشكيلات، والمنتج ينقل أعماله، والعمل وحده يُفك عن منتجه', () => {
  const all = reshapePlan(S, 'c1', 'c2');
  assert.equal(all.length, 5);
  assert.ok(all.every(x => x.table === 'formations' ? x.patch.concept_id === 'c2' : x.patch.parent_id === 'c2'));
  assert.ok(all.every(x => !('parent_item_id' in x.patch)), 'المنتج انتقل، فتبقى أعماله تحته');
  const prod = reshapePlan(S, 'c1', 'c2', ['p1']);
  assert.deepEqual(prod.map(x => x.id).sort(), ['i1', 'j1', 'p1'], 'المنتج ينقل أعماله');
  const lone = reshapePlan(S, 'c1', 'c2', ['j1']);
  assert.deepEqual(lone, [{ table: 'projects', id: 'j1', patch: { parent_id: 'c2', parent_item_id: null } }]);
  assert.throws(() => reshapePlan(S, 'c1', 'c1'));
});

test('الأرشفة: المؤرشف وما تحته خارج الهيكل', () => {
  assert.equal(isArchived(S.concepts[2]), true);
  const H = buildHierarchy(S, []);
  assert.equal(H.nodes.has('concept:c3'), false);
  assert.equal(H.nodes.has('item:p3'), false);
  assert.equal(H.nodes.has('item:p1'), true);
});

test('إعادة التشكيل: إن انتقل كل شيء (ولو بأعمال المنتج تبعاً) انتقلت التشكيلات معه', () => {
  const S2 = { ...S, initiatives: [S.initiatives[0]] };   /* p1 وأعماله فقط */
  const steps = reshapePlan(S2, 'c1', 'c2', ['p1']);       /* i1 وj1 غير مختارين لكنهما يتبعان المنتج */
  assert.ok(steps.some(x => x.table === 'formations'), 'لا يبقى تشكيل معلّق بمفهوم فارغ');
  assert.equal(reshapePlan(S, 'c1', 'c2', ['p1']).some(x => x.table === 'formations'), false, 'ويبقى إن بقي في المفهوم محتوى');
});
