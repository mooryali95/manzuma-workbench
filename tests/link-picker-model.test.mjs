/* اختبارات «اربط بـ» (v6.52) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHierarchy, taskKey } from '../js/tasks-model.js';
import { linkIndex, searchLinks, parseLinkQuery, openCounts, openPathKeys, markRanges, levelOf } from '../js/link-picker-model.js';

const H = buildHierarchy({
  councils: [{ id: 'c_mohr', name_ar: 'مجلس مهر' }, { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة' }],
  portfolios: [{ id: 'p1', name_ar: 'محفظة الأثر', council_id: 'c_mohr' }],
  concepts: [{ id: 'k1', name: 'الإسكان الميسّر', portfolio_id: 'p1' }],
  initiatives: [{ id: 'i1', name: 'مبادرة الأسر المنتجة', parent_id: 'k1' }],
  projects: [{ id: 'j1', name: 'مشروع المنصة', parent_id: 'k1', parent_item_id: 'i1' }, { id: 'j2', name: 'إطلاق الهوية', parent_id: 'k1' }],
  brands: [{ id: 'b1', name: 'مهرة' }]
});
const idx = linkIndex(H);
const keys = (r) => r.map(e => e.key);

test('كلمة المستوى في أول البحث تصير فلتراً', () => {
  assert.deepEqual(parseLinkQuery('مشروع المنصة'), { level: 'project', text: 'المنصه', word: 'مشروع' });
  assert.deepEqual(parseLinkQuery('مبادرات'), { level: 'initiative', text: '', word: 'مبادرات' });
  assert.equal(parseLinkQuery('الاسكان').level, null);
  assert.deepEqual(keys(searchLinks(idx, 'مشاريع')).sort(), ['item:j1', 'item:j2']);
});

test('البحث يتسامح مع الهمزة والتاء المربوطة ويقدّم مطابقة الاسم على المسار', () => {
  assert.equal(searchLinks(idx, 'الاثر')[0].key, 'portfolio:p1');
  assert.equal(searchLinks(idx, 'ميسر')[0].key, 'concept:k1');
  assert.equal(searchLinks(idx, 'الإسكان')[0].key, 'concept:k1');
  /* «مهر» اسم مجلس ومسار لما تحته: المجلس أولاً، والبراند «مهرة» يبدأ بها */
  const r = keys(searchLinks(idx, 'مهر'));
  assert.equal(r[0], 'council:c_mohr');
  assert.ok(r.includes('brand:b1'));
  assert.ok(r.includes('item:j1'), 'ما تحت المجلس يظهر بمساره');
  assert.ok(r.indexOf('item:j1') > r.indexOf('brand:b1'));
});

test('كل الكلمات يجب أن تطابق، وفي أي جزء من المسار', () => {
  assert.deepEqual(keys(searchLinks(idx, 'الاثر المنصه')), ['item:j1']);
  assert.deepEqual(keys(searchLinks(idx, 'المنصه غير')), []);
});

test('شريحة المستوى تحصر النتائج، والمكتب الأم مع المجالس', () => {
  const r = keys(searchLinks(idx, '', { level: 'council' }));
  assert.ok(r.includes('cmo:cmo') && r.includes('council:c_mohr') && r.length === 3);
  assert.equal(levelOf('cmo'), 'council');
  assert.equal(levelOf('initiative'), 'initiative');
});

test('بلا نص: الأخيرة ثم الأكثر مهاماً', () => {
  const counts = openCounts([
    { link_level: 'item', link_id: 'j2' }, { link_level: 'item', link_id: 'j2' }, { link_level: 'item', link_id: 'j2', done: true }
  ], taskKey);
  assert.equal(counts.get('item:j2'), 2);
  const r = keys(searchLinks(idx, '', { level: 'project', recent: ['item:j1'], counts }));
  assert.deepEqual(r, ['item:j1', 'item:j2']);
  assert.deepEqual(keys(searchLinks(idx, '', { level: 'project', counts })), ['item:j2', 'item:j1']);
});

test('المسار المعروض والمفاتيح المفتوحة في الشجرة', () => {
  const j1 = idx.find(e => e.key === 'item:j1');
  assert.deepEqual(j1.trail, ['مجلس مهر', 'محفظة الأثر', 'الإسكان الميسّر', 'مبادرة: مبادرة الأسر المنتجة']);
  assert.deepEqual(openPathKeys(H, 'item:j1'), ['cmo:cmo', 'council:c_mohr', 'portfolio:p1', 'concept:k1', 'item:i1']);
  assert.deepEqual(openPathKeys(H, null), []);
});

test('التظليل يحدد المواضع في الاسم الأصلي رغم التشكيل والهمزة', () => {
  assert.deepEqual(markRanges('الإسكان الميسّر', 'الميسر'), [[8, 15]]);
  assert.deepEqual(markRanges('محفظة الأثر', 'الاثر محفظه'), [[0, 5], [6, 11]]);
  assert.deepEqual(markRanges('أي شيء', ''), []);
});
