/* S1: «المكتب الأم» اسم قديم للجذر. D3 (قرار المالك): اسم القمة والمنصة «Value» وحده، و«منظومة قيمة» لا يعود إلى الواجهة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { TOP_NAME, TOP_NAME_WAS } from '../js/terms.js';
import { TOP_NAME as LEVEL_TOP, levelTrail, levelName } from '../js/level-model.js';
import { APP } from '../config.js';
import { LEVEL, buildHierarchy } from '../js/tasks-model.js';

const walk = (d, ext = /\.js$/) => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p, ext) : ext.test(p) ? [p] : []; });
const LEGACY = 'المكتب ' + 'الأم';
const WAS = 'منظومة ' + 'قيمة';
/* الاسم السابق مسموح في موضع واحد: ثابت المطابقة في js/terms.js (نص قديم لا عرض) */
const ALLOWED = ['js/terms.js'];

test('لا «المكتب الأم» في js/', () => {
  const hits = walk('js').filter(p => readFileSync(p, 'utf8').includes(LEGACY));
  assert.deepEqual(hits, []);
});

test('D3: لا «منظومة قيمة» في أي ملف تعرضه الواجهة أو تطبعه الخوادم', () => {
  const files = [...walk('js'), ...walk('css', /\.css$/), ...walk('supabase/functions', /\.(js|ts)$/),
    'config.js', 'index.html', 'workbench.html', 'manifest.webmanifest', 'sw.js'];
  assert.deepEqual(files.filter(p => readFileSync(p, 'utf8').includes(WAS) && !ALLOWED.includes(p)), []);
  const terms = readFileSync('js/terms.js', 'utf8').split('\n').filter(l => l.includes(WAS) && !/^\/\*/.test(l.trim()));
  assert.deepEqual(terms, [`export const TOP_NAME_WAS = '${WAS}';`], 'ثابت المطابقة وحده');
  /* وثابت المطابقة لا يُستعمل إلا في فهرس مطابقة الالتقاط */
  assert.deepEqual(walk('js').filter(p => readFileSync(p, 'utf8').includes('TOP_NAME_WAS')).sort(), ['js/tasks-model.js', 'js/terms.js']);
});

test('D3: الاسم «Value» بالحرف في كل مصدر: الثابت والإعداد والعنوان والبيان والمستوى والمهام', () => {
  assert.equal(TOP_NAME, 'Value');
  assert.equal(TOP_NAME_WAS, WAS);
  assert.equal(LEVEL_TOP, TOP_NAME);
  assert.equal(APP.brand, TOP_NAME);
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /<title>Value<\/title>/);
  assert.match(html, /name="apple-mobile-web-app-title" content="Value"/);
  const man = JSON.parse(readFileSync('manifest.webmanifest', 'utf8'));
  assert.deepEqual([man.name, man.short_name], ['Value', 'Value']);
  assert.equal(levelName({}, { orgId: null, brandId: null }), 'Value');
  assert.deepEqual(levelTrail({}, {}).map(t => t.name), ['Value']);
  assert.equal(LEVEL.cmo.label, 'Value');
  assert.equal(buildHierarchy({}).nodes.get('cmo:cmo').name, 'Value');
  assert.match(readFileSync('js/orbit-model.js', 'utf8'), /تنتظر قرار Value'/);   /* نسخة خادمية: حرف لا استيراد */
});

test('D3: اسم الكيان «منظومة» بيانات المالك: لا يُمسّ', () => {
  const full = { orgs: [{ id: 'o', name_ar: 'منظومة' }] };
  assert.equal(levelName(full, { orgId: 'o' }), 'منظومة');
});

test('لا علامة «MI» في الترويسة والعنوان', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.doesNotMatch(html, /<title>MI<\/title>|content="MI"/);
  assert.doesNotMatch(readFileSync('config.js', 'utf8'), /brand:\s*'MI'/);
});
