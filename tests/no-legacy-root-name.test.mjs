/* S1: «المكتب الأم» اسم قديم للجذر؛ الاسم «المجموعة». لا يعود إلى js/ */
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

/* اسم المنصة «MI»، والمستوى الأعلى «المجموعة»؛ «منظومة» كيان وبراند من البيانات لا اسماً للمنصة ولا للجذر */
const OLD_ROOT = 'منظومة ' + 'قيمة';
test('اسم المنصة «MI» في العنوان والإعداد', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /<title>MI<\/title>/);
  assert.match(readFileSync('config.js', 'utf8'), /brand:\s*'MI'/);
});
test('لا اسم قديم للجذر في js/ ولا في الواجهة', () => {
  const hits = [...walk('js'), 'config.js', 'index.html', 'manifest.webmanifest'].filter(p => readFileSync(p, 'utf8').includes(OLD_ROOT));
  assert.deepEqual(hits, []);
});
