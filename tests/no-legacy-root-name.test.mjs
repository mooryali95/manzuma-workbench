/* S1: «المكتب الأم» اسم قديم للجذر؛ الاسم «منظومة قيمة». لا يعود إلى js/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d) => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; });
const LEGACY = 'المكتب ' + 'الأم';

test('لا «المكتب الأم» في js/', () => {
  const hits = walk('js').filter(p => readFileSync(p, 'utf8').includes(LEGACY));
  assert.deepEqual(hits, []);
});

test('لا علامة «MI» في الترويسة والعنوان', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.doesNotMatch(html, /<title>MI<\/title>|content="MI"/);
  assert.doesNotMatch(readFileSync('config.js', 'utf8'), /brand:\s*'MI'/);
});
