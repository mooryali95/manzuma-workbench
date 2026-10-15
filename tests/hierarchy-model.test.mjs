/* اختبارات الهيكلة والعملاء (v6.29). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productLabel, productTail, kindForStatus, validateWork, orderHierarchy, hierarchyIssues, productOptions, clientSummary, matchClient } from '../js/hierarchy-model.js';

test('اسم المنتج: «المفهوم · الفئة» بلا تكرار', () => {
  assert.equal(productLabel('بناء الأهلية', 'الأيتام'), 'بناء الأهلية · الأيتام');
  assert.equal(productLabel('بناء الأهلية', 'بناء الأهلية - الموهوبين'), 'بناء الأهلية · الموهوبين');
  assert.equal(productLabel('بناء الأهلية', 'بناء الاهلية – الأيتام'), 'بناء الأهلية · الأيتام');
  assert.equal(productLabel('بناء الأهلية', 'بناء الأهلية'), 'بناء الأهلية');
  assert.equal(productLabel('بناء الأهلية', 'بناء الأهلية · الأيتام'), 'بناء الأهلية · الأيتام');
  assert.equal(productTail('بناء الأهلية', 'بناء الأهلية · الأيتام'), 'الأيتام');
  assert.equal(productLabel('', 'الأيتام'), 'الأيتام');
});

test('النوع من حالة العميل، والتحقق', () => {
  assert.equal(kindForStatus('prospect'), 'initiative');
  assert.equal(kindForStatus('contracted'), 'project');
  assert.equal(kindForStatus(''), null);
  assert.match(validateWork({ kind: 'project', clientStatus: 'contracted' }), /عميلاً متعاقداً/);
  assert.match(validateWork({ kind: 'product', clientStatus: 'prospect' }), /المنتج لا يحمل/);
  assert.equal(validateWork({ kind: 'initiative', clientId: 'e1', clientStatus: 'prospect' }), null);
  assert.match(validateWork({ kind: 'initiative', strict: true }), /المنتج/);
});

const N = (id, kind, parent = null) => ({ item: { id, _kind: kind, parent_item_id: parent } });

test('الترتيب الهرمي: المنتج ثم أعماله، ثم بلا منتج', () => {
  const out = orderHierarchy([N('w3', 'project'), N('p1', 'product'), N('w1', 'initiative', 'p1'), N('p2', 'product'), N('w2', 'project', 'p2'), N('w4', 'initiative', 'gone')]);
  assert.deepEqual(out.map(r => `${r.node.item.id}:${r.depth}:${r.group}`),
    ['p1:0:product', 'w1:1:child', 'p2:0:product', 'w2:1:child', 'w3:0:orphan', 'w4:0:orphan']);
});

const STATE = {
  concepts: [{ id: 'c1', name: 'بناء الأهلية' }, { id: 'c2', name: 'التمكين' }],
  products: [{ id: 'p1', parent_id: 'c1', name: 'الأيتام' }, { id: 'p2', parent_id: 'c1', name: 'بناء الأهلية' }, { id: 'p3', parent_id: 'c2', name: 'الأسر' }],
  initiatives: [{ id: 'i1', parent_id: 'c1', parent_item_id: 'p1', entity_id: 'e1', client_status: 'prospect' },
                { id: 'i2', parent_id: 'c1', parent_item_id: null, entity_id: null },
                { id: 'i3', parent_id: 'c1', parent_item_id: 'p3', entity_id: 'e1', client_status: 'contracted' }],
  projects: [{ id: 'j1', parent_id: 'c1', parent_item_id: 'p1', entity_id: 'e2', client_status: 'contracted' },
             { id: 'j2', parent_id: 'c1', parent_item_id: 'p1', entity_id: null, is_active: false }],
  entities: [{ id: 'e1', name_ar: 'جمعية إنسان' }, { id: 'e2', name_ar: 'وزارة الموارد' }, { id: 'e3', name_ar: 'مؤسسة الأيتام' }]
};

test('تقرير ضبط الهيكلة', () => {
  const is = hierarchyIssues(STATE);
  assert.deepEqual(is.noProduct.map(w => w.id), ['i2']);
  assert.deepEqual(is.crossConcept.map(w => w.id), ['i3']);
  assert.deepEqual(is.noClient.map(w => w.id), ['i2']);          /* j2 مؤرشف لا يُحسب */
  assert.deepEqual(is.mismatch.map(w => w.id), ['i3']);
  assert.deepEqual(is.sameName.map(p => p.id), ['p2']);
  assert.equal(is.total, 5);
});

test('خيارات المنتج: منتجات المفهوم أولاً بالاسم الكامل', () => {
  const o = productOptions(STATE, 'c2');
  assert.equal(o[0].label, 'التمكين · الأسر');
  assert.ok(o.some(p => p.label === 'بناء الأهلية · الأيتام'));
});

test('العملاء: الملخص والبحث', () => {
  const s = clientSummary(STATE.entities, STATE);
  assert.equal(s[0].entity.id, 'e1');
  assert.equal(s[0].initiatives.length, 2);
  assert.equal(s.find(r => r.entity.id === 'e2').projects.length, 1);
  assert.deepEqual(matchClient(STATE.entities, 'الايتام').map(e => e.id), ['e3']);
});

import { rollupProgress } from '../js/hierarchy-model.js';
test('تجميع الإنجاز صعوداً: المتوسط على ما له خطة فقط', () => {
  const nodes = [
    { key: 'c', parentKey: null }, { key: 'p', parentKey: 'c' },
    { key: 'a', parentKey: 'p', v: 40 }, { key: 'b', parentKey: 'p', v: 80 }, { key: 'x', parentKey: 'p', v: null },
    { key: 'q', parentKey: 'c' }, { key: 'd', parentKey: 'q', v: 0 }];
  const r = rollupProgress(nodes, n => n.v ?? null);
  assert.deepEqual(r.get('p'), { pct: 60, n: 2 });
  assert.deepEqual(r.get('c'), { pct: 40, n: 3 });
  assert.deepEqual(r.get('q'), { pct: 0, n: 1 });
  assert.equal(r.get('x'), undefined);
});
