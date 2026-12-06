/* X7: طبقة التفضيلات js/prefs.js */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPrefs, isArray, isObject, strings } from '../js/prefs.js';

const fake = () => {
  const m = new Map();
  return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
};

test('يحفظ المفاتيح حرفياً ويقرأ القيم القديمة', () => {
  const s = fake(); s.m.set('tk_view', 'timeline');
  const p = createPrefs(() => s);
  assert.equal(p.get('tk_view'), 'timeline');
  p.set('oc_zoom', 1.2);
  assert.equal(s.m.get('oc_zoom'), '1.2');
  assert.equal(p.get('missing', 'def'), 'def');
  assert.equal(p.get('missing'), null);
  p.remove('tk_view');
  assert.equal(s.m.has('tk_view'), false);
});

test('JSON مع التحقق: القيم التالفة أو المرفوضة تعطي الافتراضي', () => {
  const s = fake(); const p = createPrefs(() => s);
  p.setJSON('a', ['x', 2, 'y']);
  assert.deepEqual(p.getJSON('a', [], strings), ['x', 'y']);
  s.m.set('bad', '{not json');
  assert.deepEqual(p.getJSON('bad', []), []);
  s.m.set('obj', '[1]');
  assert.deepEqual(p.getJSON('obj', { d: 1 }, isObject), { d: 1 });
  s.m.set('arr', '{"a":1}');
  assert.deepEqual(p.getJSON('arr', [], isArray), []);
  assert.deepEqual(p.getJSON('none', 'd'), 'd');
  assert.deepEqual(p.getJSON('obj', 'd', () => { throw new Error('x'); }), 'd');
  s.m.set('nul', 'null');
  assert.equal(p.getJSON('nul', 7), 7);
});

test('ns يضيف بادئة', () => {
  const s = fake(); const p = createPrefs(() => s);
  const n = p.ns('mz.saved');
  n.setJSON('v', { a: 1 });
  assert.equal(s.m.get('mz.saved.v'), '{"a":1}');
  assert.deepEqual(n.getJSON('v'), { a: 1 });
  n.remove('v'); assert.equal(n.get('v'), null);
});

test('التخزين يرمي: ذاكرة مؤقتة بلا استثناء', () => {
  const thrower = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('Quota'); }, removeItem() { throw new Error('x'); } };
  const p = createPrefs(() => thrower);
  assert.equal(p.get('k', 'd'), 'd');
  assert.equal(p.set('k', 'v'), false);
  assert.equal(p.get('k'), 'v');
  p.setJSON('j', [1]); assert.deepEqual(p.getJSON('j', []), [1]);
  p.remove('k'); assert.equal(p.get('k'), null);
  assert.equal(p.usingMemory, true);
});

test('الوصول إلى التخزين نفسه يرمي أو غائب', () => {
  const p = createPrefs(() => { throw new Error('denied'); });
  p.set('a', '1'); assert.equal(p.get('a'), '1');
  const q = createPrefs(() => undefined);
  q.set('b', '2'); assert.equal(q.get('b'), '2');
});

test('الكتابة فقط تفشل (ممتلئ): القراءة تعود للذاكرة', () => {
  const s = fake(); s.setItem = () => { throw new Error('Quota'); };
  const p = createPrefs(() => s);
  assert.equal(p.set('x', 'y'), false);
  assert.equal(p.get('x'), 'y');
});

test('لا وصول مباشر للتخزين في الواجهات والمكوّنات (القاعدة في eslint)', () => {
  const cfg = readFileSync(new URL('../eslint.config.mjs', import.meta.url), 'utf8');
  assert.match(cfg, /no-restricted-globals/);
  assert.match(cfg, /js\/views\/\*\*\/\*\.js/);
});

test('كتابة فاشلة فوق قيمة قديمة: تُقرأ الأحدث لا القديمة', () => {
  const data = new Map([['k', 'old']]);
  const st = { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: () => { throw new Error('quota'); }, removeItem: (k) => data.delete(k) };
  const p = createPrefs(() => st);
  p.set('k', 'new');
  assert.equal(p.get('k'), 'new');
  p.remove('k');
  assert.equal(p.get('k', 'd'), 'd');
});
