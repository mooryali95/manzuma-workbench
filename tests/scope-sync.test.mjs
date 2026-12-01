import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveScope, pinnedIndexOf, isTypingTarget } from '../js/scope-sync.js';

const store = {
  councilId: 'c1',
  councils: [{ id: 'c1', name_ar: 'منظومة', color: '#111' }, { id: 'c2', name_ar: 'الإبداع', short_ar: 'إبداع' }],
  get currentCouncil() { return this.councils[0]; },
  full: { portfolios: [{ id: 'p1', name_ar: 'محفظة النمو', council_id: 'c2', color: '#0a0' }, { id: 'p2', name_ar: 'بلا مجلس' }] },
  inScope: (t, id) => id === 'here',
  councilOfNode: (k) => ({ 'item:x': 'c2', 'concept:y': 'c2' }[k] ?? null)
};

test('v6.60: المحفظة ← مجلسها ونص الشارة', () => {
  const s = deriveScope('portfolio', { pf: 'p1' }, store);
  assert.equal(s.councilId, 'c2'); assert.equal(s.pfId, 'p1');
  assert.equal(s.label.kind, 'portfolio');
  assert.equal(s.label.text, '● إبداع › محفظة النمو');
  assert.equal(s.label.short, 'محفظة النمو'); assert.equal(s.label.color, '#0a0');
  assert.equal(deriveScope('portfolio', { pf: 'p2' }, store).councilId, 'c1', 'بلا council_id ← الحالي');
  assert.equal(deriveScope('portfolio', { pf: 'zz' }, store).label.kind, 'all');
});

test('v6.60: f_c مجلس واحد أو عدة', () => {
  const one = deriveScope('board', { f_c: 'c1' }, store);
  assert.equal(one.councilId, 'c1'); assert.equal(one.label.text, '● منظومة');
  const many = deriveScope('board', { f_c: 'c1,c2' }, store);
  assert.equal(many.councilId, null); assert.equal(many.label.text, '◎ كل المحافظ');
});

test('v6.60: العنصر والمفهوم و?council= كما كانت', () => {
  assert.equal(deriveScope('item', { id: 'x' }, store).councilId, 'c2');
  assert.equal(deriveScope('item', { id: 'here' }, store).councilId, null, 'في النطاق: لا تبديل');
  assert.equal(deriveScope('concept', { id: 'y' }, store).councilId, 'c2');
  assert.equal(deriveScope('today', { council: 'c2' }, store).councilId, 'c2');
  assert.equal(deriveScope('orbit', { c: 'c2' }, store).councilId, 'c2');
  assert.equal(deriveScope('item', { id: 'x' }, store).label.kind, 'all');
});

test('v6.60: بلا نطاق ← كل المحافظ', () => {
  const s = deriveScope('today', {}, store);
  assert.deepEqual([s.councilId, s.pfId, s.label.text], [null, null, '◎ كل المحافظ']);
  assert.equal(deriveScope('board', {}, null).label.kind, 'all');
});

test('v6.60: مفاتيح المثبّتات وأهداف الكتابة', () => {
  assert.equal(pinnedIndexOf({ ctrlKey: true, code: 'Digit3', key: '3' }), 2);
  assert.equal(pinnedIndexOf({ metaKey: true, key: '9' }), 8);
  assert.equal(pinnedIndexOf({ key: '1' }), -1);
  assert.equal(pinnedIndexOf({ ctrlKey: true, code: 'Digit0', key: '0' }), -1);
  assert.equal(isTypingTarget({ tagName: 'INPUT' }), true);
  assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false);
});
