/* اختبارات «العروض المحفوظة» (N6، X9) — تشغيل: node --test 'tests/*.test.mjs' */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeHash, cleanName, parseViews, addView, renameView, removeView, restoreView,
  loadViews, storeViews, VIEWS_KEY, MAX_VIEWS } from '../js/saved-views-model.js';

test('safeHash: المسارات الداخلية فقط', () => {
  assert.equal(safeHash('#tree?mode=big&f_c=council_a'), '#tree?mode=big&f_c=council_a');
  assert.equal(safeHash('#roadmap?h=late&q=مشروع'), '#roadmap?h=late&q=مشروع');
  assert.equal(safeHash('#board'), '#board');
  for (const bad of ['javascript:alert(1)', '#x?u=javascript:alert(1)', '#x?u=javascript%3Aalert(1)',
    'https://evil.example/#tree', '//evil.example', '#tree?a=<img>', '#tree?a=%3Cscript%3E', '#?a=1', '#1abc',
    '#tree#x', '#tree?a=%E0%A4%A', '', null, 42, {}, '#' + 'a'.repeat(50), '#t?' + 'a'.repeat(2100), '#x?u=//evil.example']) {
    assert.equal(safeHash(bad), null, String(bad));
  }
});

test('cleanName: يقص ويزيل المحارف الخفية', () => {
  assert.equal(cleanName('  متأخر\nفي  النمو '), 'متأخر في النمو');
  assert.equal(cleanName('x'.repeat(100)).length, 60);
  assert.equal(cleanName(5), '');
});

test('parseViews: المخزَّن غير موثوق', () => {
  assert.deepEqual(parseViews('not json'), []);
  assert.deepEqual(parseViews('{"a":1}'), []);
  const raw = JSON.stringify([
    { id: 'a1', name: 'عرض', hash: '#tree', at: 5 },
    { id: 'a1', name: 'مكرر المعرّف', hash: '#tree' },
    { id: 'a2', name: 'عرض', hash: '#board' },
    { id: 'a3', name: 'خبيث', hash: 'javascript:alert(1)' },
    { id: '<x>', name: 'معرّف سيئ', hash: '#tree' },
    { id: 'a4', name: '', hash: '#tree' }, null, 'str',
    { id: 'a5', name: 'سليم', hash: '#roadmap?h=late', at: 'x' }]);
  assert.deepEqual(parseViews(raw), [
    { id: 'a1', name: 'عرض', hash: '#tree', at: 5 },
    { id: 'a5', name: 'سليم', hash: '#roadmap?h=late', at: 0 }]);
  const many = Array.from({ length: 50 }, (_, i) => ({ id: 'v' + i, name: 'ع' + i, hash: '#tree' }));
  assert.equal(parseViews(many).length, MAX_VIEWS);
});

test('addView: الأحدث أولاً، والاسم نفسه يحدّث الرابط', () => {
  let r = addView([], 'المتأخر', '#roadmap?h=late', 1000);
  assert.ok(r.ok); assert.equal(r.list.length, 1);
  const id = r.view.id;
  r = addView(r.list, 'الكل', '#tree', 2000);
  assert.equal(r.list[0].name, 'الكل');
  r = addView(r.list, ' المتأخر ', '#roadmap?h=at_risk', 3000);
  assert.ok(r.replaced); assert.equal(r.list.length, 2);
  assert.equal(r.list[0].id, id); assert.equal(r.list[0].hash, '#roadmap?h=at_risk');
  assert.equal(addView(r.list, '', '#tree').ok, false);
  assert.equal(addView(r.list, 'س', 'javascript:alert(1)').ok, false);
  const full = Array.from({ length: MAX_VIEWS }, (_, i) => ({ id: 'v' + i, name: 'ع' + i, hash: '#tree', at: 0 }));
  assert.equal(addView(full, 'جديد', '#tree').ok, false);
  assert.ok(addView(full, 'ع3', '#board').ok);
});

test('renameView وremoveView وrestoreView', () => {
  const list = [{ id: 'a', name: 'أ', hash: '#tree', at: 0 }, { id: 'b', name: 'ب', hash: '#board', at: 0 }];
  assert.equal(renameView(list, 'a', 'ب').ok, false);
  assert.equal(renameView(list, 'a', '  ').ok, false);
  assert.equal(renameView(list, 'zz', 'ج').ok, false);
  assert.equal(renameView(list, 'a', 'ج').list[0].name, 'ج');
  const { view, list: rest } = removeView(list, 'a');
  assert.equal(view.id, 'a'); assert.deepEqual(rest.map(v => v.id), ['b']);
  assert.deepEqual(restoreView(rest, view, 0).map(v => v.id), ['a', 'b']);
  assert.deepEqual(restoreView(list, view, 0).map(v => v.id), ['a', 'b']);
});

test('loadViews/storeViews: التخزين اختياري وفشله لا يكسر', () => {
  const mem = new Map();
  const st = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(loadViews(st), []);
  assert.ok(storeViews([{ id: 'a', name: 'أ', hash: '#tree', at: 1 }, { id: 'b', name: 'ب', hash: 'javascript:x' }], st));
  assert.deepEqual(JSON.parse(mem.get(VIEWS_KEY)), [{ id: 'a', name: 'أ', hash: '#tree', at: 1 }]);
  assert.equal(loadViews(st).length, 1);
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } };
  assert.deepEqual(loadViews(broken), []);
  assert.equal(storeViews([], broken), false);
  assert.deepEqual(loadViews(null), []);
});
