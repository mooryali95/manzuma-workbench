// v6.58 (RC-02): حارس يمنع حساب «اليوم» بتوقيت UTC/الجهاز. «اليوم» من riyadhToday في js/dates.js فقط.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const walk = (d) => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; });

// أنماط «اليوم» الممنوعة
const BAD = [
  /new Date\(\)\.toISOString\(\)\.slice\(0,\s*10\)/,           // يوم UTC الآن
  /new Date\(Date\.now\(\)[^)]*\)\.toISOString\(\)\.slice\(0,\s*10\)/, // إزاحة يدوية لـ«الآن»
  /getTimezoneOffset\(\)/,                                     // يوم الجهاز
];

// استثناءات مثبتة ليست «اليوم» — ملف: سبب
const ALLOW = {
  'js/dates.js': 'المصدر الوحيد لـ riyadhToday نفسه',
};
// استثناءات بسطر محدد (ملف + نص): وسم اسم لا يدخل في أي حكم تأخر أو عدّ أيام
const ALLOW_LINE = [
  ['js/app.js', 'a.download = `manzuma-workbench-', 'اسم ملف التصدير فقط'],
  ['js/store.js', "'خط الأساس ' + new Date()", 'اسم افتراضي لخط الأساس يعدّله المستخدم'],
];

test('لا حساب لـ«اليوم» بتوقيت UTC أو الجهاز خارج js/dates.js', () => {
  const bad = [];
  for (const f of walk(join(ROOT, 'js'))) {
    const rel = relative(ROOT, f).split('\\').join('/');
    if (ALLOW[rel]) continue;
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (ALLOW_LINE.some(([f2, frag]) => f2 === rel && line.includes(frag))) return;
      if (BAD.some(r => r.test(line))) bad.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(bad, [], 'استعمل riyadhToday() من js/dates.js:\n' + bad.join('\n'));
});
