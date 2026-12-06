import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHORTCUTS, shortcutAction } from '../js/nav-model.js';

test('X1: كل مفتاح في SHORTCUTS يظهر مرة واحدة', () => {
  const seen = new Map();
  for (const s of SHORTCUTS) seen.set(s.keys, (seen.get(s.keys) || 0) + 1);
  const dup = [...seen].filter(([, n]) => n > 1).map(([k]) => k);
  assert.deepEqual(dup, []);
});

test('X1: «/» للوحة الأوامر لكل الأدوار، والمبدّل على «g p»، و«c» للمحررين', () => {
  const viewer = { canSee: () => false, canWrite: false };
  const writer = { canSee: () => true, canWrite: true };
  assert.equal(shortcutAction('/', viewer), 'palette');
  assert.equal(shortcutAction('/', writer), 'palette');
  assert.equal(shortcutAction('g p', writer), 'switcher');
  assert.equal(shortcutAction('c', writer), 'create');
  assert.equal(shortcutAction('c', viewer), null);
});
