/* أحداث التطبيق لـ«سجل المنصة»: الدخول الصريح والتصدير والطباعة (js/app-events.js، js/download.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { noteSignIn, noteExport } from '../js/app-events.js';
import { EXPORT_NAME } from '../js/activity-log-model.js';

const src = (p) => readFileSync(new URL(`../js/${p}`, import.meta.url), 'utf8');
const files = readdirSync(new URL('../js/', import.meta.url), { recursive: true }).filter(f => f.endsWith('.js') && !f.startsWith('vendor'));

test('تُرسل بمعاملاتها، ولا تعيد وعداً ينتظره أحد', async () => {
  const calls = [], adapter = { auditAppEvent: async (...a) => { calls.push(a); return true; } };
  assert.equal(noteSignIn(adapter), undefined);
  assert.equal(noteExport(adapter, 'risks', 'csv', 12), undefined);
  noteExport(adapter, 'brief', 'print');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(calls, [['signin'], ['export', 'risks', 'csv', 12], ['export', 'brief', 'print', null]]);
});

test('الخطأ تحذير فقط، والمحوّل المحلي بلا دالة لا يفعل شيئاً', async () => {
  const warn = console.warn, seen = [];
  console.warn = (...a) => seen.push(a.join(' '));
  try {
    noteExport({ auditAppEvent: async () => { throw new Error('offline'); } }, 'risks', 'csv');
    noteExport({ auditAppEvent: () => { throw new Error('sync'); } }, 'risks', 'csv');
    noteSignIn({}); noteSignIn(null);
    await new Promise(r => setTimeout(r, 5));
  } finally { console.warn = warn; }
  assert.equal(seen.length, 2);
});

test('كل رمز ملف في الكود له اسم عربي، وكل اسم مستعمل', () => {
  const used = new Set();
  for (const f of files) {
    if (['app-events.js', 'download.js'].includes(f)) continue;
    const s = src(f);
    for (const m of s.matchAll(/noteExport\([^,]+, '([a-z_]+)'/g)) used.add(m[1]);
    for (const m of s.matchAll(/downloadFile\(.*what: ?'([a-z_]+)'/g)) used.add(m[1]);
  }
  assert.deepEqual([...used].sort(), Object.keys(EXPORT_NAME).sort());
});

test('التنزيل في موضع واحد، وكل زر طباعة يُسجَّل', () => {
  for (const f of files) {
    const s = src(f);
    if (f !== 'download.js') assert.doesNotMatch(s, /createObjectURL\((?:new Blob|blob)/, f);
    const prints = (s.match(/window\.print\(\);/g) || []).length;
    /* صفحة الرابط الخاص بلا حساب ولا خادم سجل، فطباعتها لا تُسجَّل: طباعة واحدة في ملف واحد */
    if (f === 'card-print.js') { assert.equal(prints, 1); assert.doesNotMatch(src('app.js'), /card-print/); continue; }
    if (prints) assert.ok((s.match(/noteExport\([^\n]*'print'/g) || []).length >= prints, f);
  }
});

test('الدخول يُسجَّل بعد دخول صريح أو رابط بريد فقط، لا مع استعادة الجلسة', () => {
  const app = src('app.js');
  assert.equal((app.match(/noteSignIn\(adapter\)/g) || []).length, 2);
  assert.match(app, /if \(authLink && authLink\.kind !== 'error' && auth\.user\) noteSignIn\(adapter\)/);
  assert.match(app, /renderLogin\(appRoot, auth, \(\) => \{ noteSignIn\(adapter\); resolve\(\); \}/);
});
