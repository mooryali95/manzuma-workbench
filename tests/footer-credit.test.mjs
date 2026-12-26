import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('التذييل: «Powered by Milestone Impact» رابط ثابت إلى الموقع يفتح في نافذة جديدة بأمان', () => {
  const foot = read('index.html').match(/<footer class="shell-footer">[\s\S]*?<\/footer>/)?.[0] || '';
  const a = foot.match(/<a class="pb-credit"[^>]*>[\s\S]*?<\/a>/)?.[0] || '';
  assert.match(a, /href="https:\/\/mi\.sunkvalue\.com\/"/);
  assert.match(a, /target="_blank" rel="noopener"/);
  assert.equal(a.replace(/<[^>]+>/g, ''), 'Powered by Milestone Impact');
});

test('التذييل: السكربت يكتب الاسم والإصدار وحدهما ولا يمحو الرابط', () => {
  const app = read('js/app.js');
  assert.ok(!/querySelector\('\.shell-footer'\)/.test(app));
  assert.match(app, /\.shell-footer \.pb-app/);
  assert.match(app, /escape\(APP\.brand\)/);
});
