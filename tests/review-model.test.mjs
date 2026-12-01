import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewQueue, reviewReasons, reviewAlts, altKey } from '../js/review-model.js';

test('reviewQueue: يختار المنخفضة وذات البدائل وغير المربوطة من سيري/الصورة فقط', () => {
  const ts = [
    { id: 1, confidence: 'confirmed', link_level: 'item', link_id: 'a', source: 'manual' },
    { id: 2, confidence: 'low', link_level: 'item', link_id: 'a' },
    { id: 3, confidence: 'confirmed', link_level: 'item', link_id: 'a', alts: [{ level: 'item', id: 'b' }] },
    { id: 4, link_level: null, source: 'siri' },
    { id: 5, link_level: null, source: 'manual' },
    { id: 6, confidence: 'low', done: true },
    { id: 7, link_level: null, source: 'photo' }
  ];
  assert.deepEqual(reviewQueue(ts).map(t => t.id).sort(), [2, 3, 4, 7]);
});

test('reviewQueue: المنخفضة أولاً ثم الأحدث', () => {
  const ts = [
    { id: 'a', confidence: 'confirmed', alts: [{ level: 'item', id: 'x' }], created_at: '2026-11-30T10:00:00Z' },
    { id: 'b', confidence: 'low', created_at: '2026-11-01T10:00:00Z' },
    { id: 'c', confidence: 'low', created_at: '2026-11-29T10:00:00Z' },
    { id: 'd', link_level: null, source: 'siri', created_at: '2026-12-01T08:00:00Z' }
  ];
  assert.deepEqual(reviewQueue(ts).map(t => t.id), ['c', 'b', 'd', 'a']);
});

test('reviewReasons وaltKey', () => {
  assert.deepEqual(reviewReasons({ confidence: 'low', alts: [{}], link_level: null, source: 'photo' }), ['low', 'alts', 'unlinked']);
  assert.equal(altKey({ level: 'cmo', id: null }), 'cmo:cmo');
  assert.equal(altKey({ level: 'council', id: 7 }), 'council:7');
  assert.equal(altKey(null), null);
});

test('reviewAlts: حتى ثلاثة، بلا الحالي ولا المكرر ولا المفقود', () => {
  const t = { link_level: 'item', link_id: 'a', alts: [
    { level: 'item', id: 'a' }, { level: 'item', id: 'b' }, { level: 'item', id: 'b' },
    { level: 'item', id: 'gone' }, { level: 'council', id: 1 }, { level: 'cmo' }, { level: 'item', id: 'z' }] };
  const keys = reviewAlts(t, k => k !== 'item:gone').map(a => a.key);
  assert.deepEqual(keys, ['item:b', 'council:1', 'cmo:cmo']);
  assert.deepEqual(reviewAlts({}), []);
});
