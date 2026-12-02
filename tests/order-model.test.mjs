/* v6.65: الترتيب بفجوات (order-model) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAP, sortRows, reorder, moveBy, gappedPatch, snapshot, canReorder, nextOrder, ORDER_SCOPES, keyOfTable, edgeOf } from '../js/order-model.js';

const rows = (...ns) => ns.map((n, i) => ({ id: 'r' + i, name_ar: 'ع' + i, sort_order: n }));

test('reorder: نقل إلى موضع مع الحصر', () => {
  assert.deepEqual(reorder(['a', 'b', 'c'], 'c', 0), ['c', 'a', 'b']);
  assert.deepEqual(reorder(['a', 'b', 'c'], 'a', 99), ['b', 'c', 'a']);
  assert.deepEqual(reorder(['a', 'b', 'c'], 'x', 0), ['a', 'b', 'c']);
});

test('moveBy: خطوة محصورة عند الطرفين', () => {
  assert.deepEqual(moveBy(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
  assert.deepEqual(moveBy(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
  assert.deepEqual(moveBy(['a', 'b', 'c'], 'c', 1), ['a', 'b', 'c']);
  assert.deepEqual(edgeOf(['a', 'b'], 'a'), { first: true, last: false, index: 0 });
});

test('sortRows: بالترتيب ثم بالاسم', () => {
  const r = [{ id: 1, name_ar: 'ب', sort_order: 0 }, { id: 2, name_ar: 'أ', sort_order: 0 }, { id: 3, name_ar: 'ج', sort_order: -5 }];
  assert.deepEqual(sortRows(r).map(x => x.id), [3, 2, 1]);
});

test('gappedPatch: منتصف الفجوة يغيّر صفاً واحداً', () => {
  const r = rows(10, 20, 30);
  const p = gappedPatch(r, ['r0', 'r2', 'r1'], x => x.id);
  assert.equal(p.length, 1);
  assert.deepEqual(p[0], { key: 'r2', sort_order: 15 });
  /* إلى الطرفين */
  assert.deepEqual(gappedPatch(r, ['r2', 'r0', 'r1']), [{ key: 'r2', sort_order: 0 }]);
  assert.deepEqual(gappedPatch(r, ['r1', 'r2', 'r0']), [{ key: 'r0', sort_order: 40 }]);
  assert.deepEqual(gappedPatch(r, ['r0', 'r1', 'r2']), [], 'بلا تغيير');
});

test('gappedPatch: بلا فجوة يُعاد الترقيم 10، 20، 30 ويُكتب المتغيّر وحده', () => {
  const r = rows(1, 2, 3);
  const p = gappedPatch(r, ['r0', 'r2', 'r1']);   /* بين 1 و2 لا فجوة */
  const all = new Map([['r0', 1], ['r1', 2], ['r2', 3]]);
  for (const x of p) all.set(x.key, x.sort_order);
  assert.deepEqual([...all].sort((a, b) => a[1] - b[1]).map(x => x[0]), ['r0', 'r2', 'r1']);
  assert.deepEqual([...all.values()].sort((a, b) => a - b), [10, 20, 30]);
  /* إلى الأعلى: صف واحد قبل الأول بفجوة */
  assert.deepEqual(gappedPatch(r, ['r2', 'r0', 'r1']), [{ key: 'r2', sort_order: 1 - GAP }]);
  /* كلها أصفار (قبل التعبئة) */
  const z = rows(0, 0, 0);
  assert.deepEqual(gappedPatch(z, ['r1', 'r0', 'r2']).map(x => [x.key, x.sort_order]), [['r1', 10], ['r0', 20], ['r2', 30]]);
});

test('مفاتيح مركّبة لجدولي الربط', () => {
  const k = keyOfTable('formation_members');
  const links = [{ formation_id: 'f', individual_id: 'a', sort_order: 10 }, { formation_id: 'f', individual_id: 'b', sort_order: 20 }];
  assert.equal(k(links[0]), 'f|a');
  assert.deepEqual(gappedPatch(links, ['f|b', 'f|a'], k), [{ key: 'f|b', sort_order: 0 }]);
  assert.equal(ORDER_SCOPES.formation_entities.key({ formation_id: 'f', entity_id: 'e' }), 'f|e');
});

test('snapshot: التراجع يعيد الترتيب نفسه', () => {
  const r = rows(10, 20, 30);
  const before = snapshot(r);
  const p = gappedPatch(r, ['r2', 'r1', 'r0']);
  for (const x of p) r.find(y => y.id === x.key).sort_order = x.sort_order;
  assert.deepEqual(sortRows(r).map(x => x.id), ['r2', 'r1', 'r0']);
  for (const x of before) r.find(y => y.id === x.key).sort_order = x.sort_order;
  assert.deepEqual(sortRows(r).map(x => x.id), ['r0', 'r1', 'r2']);
  assert.equal(nextOrder(r), 30 + GAP);
});

test('canReorder: الكاتب والمالك فقط', () => {
  assert.equal(canReorder(null, 'councils').ok, true, 'الوضع المحلي');
  assert.equal(canReorder({ isOwner: true }, 'councils').ok, true);
  assert.equal(canReorder({ canWrite: true }, 'formations').ok, true);
  const pr = canReorder({ canPropose: true }, 'formations');
  assert.equal(pr.ok, false); assert.match(pr.reason, /اقتراح/);
  const vw = canReorder({}, 'formations');
  assert.equal(vw.ok, false); assert.match(vw.reason, /للقراءة/);
});

import { withHiddenSiblings } from '../js/order-model.js';
test('withHiddenSiblings: المخفي يبقى في موضعه ولا يتعادل', () => {
  const all = [{ id: 'a', council_id: 'c', sort_order: 10 }, { id: 'h', council_id: 'c', sort_order: 20, is_active: false },
    { id: 'b', council_id: 'c', sort_order: 30 }, { id: 'x', council_id: 'z', sort_order: 5 }];
  const vis = [all[0], all[2]];
  const r = withHiddenSiblings('portfolios', vis, ['b', 'a'], all);
  assert.deepEqual(r.newIds, ['b', 'h', 'a']);
  const p = gappedPatch(r.rows, r.newIds, x => x.id);
  const so = Object.fromEntries(all.map(x => [x.id, x.sort_order]));
  for (const q of p) so[q.key] = q.sort_order;
  assert.ok(so.b < so.h && so.h < so.a);
});
