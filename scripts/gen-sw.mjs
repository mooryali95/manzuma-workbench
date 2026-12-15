/* يحدّث في sw.js: VERSION من config.js، وASSETS من ملفات js وcss.
   تشغيل بعد إضافة ملف أو رفع الإصدار: node scripts/gen-sw.mjs (الاختبار يذكّر به) */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const walk = (d) => readdirSync(d).flatMap(f => statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]);
const files = [...walk(root + 'js').filter(f => f.endsWith('.js')), ...walk(root + 'css').filter(f => f.endsWith('.css'))]
  .map(f => '/' + f.slice(root.length)).sort();
const assets = ['/', '/workbench.html', '/config.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/mark-gold.svg', ...files];
const version = readFileSync(root + 'config.js', 'utf8').match(/version: '([^']+)'/)[1];
let sw = readFileSync(root + 'sw.js', 'utf8');
sw = sw.replace(/const VERSION = '[^']+';/, `const VERSION = '${version}';`)
       .replace(/const ASSETS = \[[\s\S]*?\];/, `const ASSETS = [\n${assets.map(a => `  '${a}'`).join(',\n')}\n];`);
/* R9/SEC-2: معالج wipe-data مكتوب يدوياً في sw.js؛ يفشل التوليد إن ضاع (مثلاً بعد حل تعارض دمج) */
if (!/type !== 'wipe-data'/.test(sw)) { console.error('sw.js: معالج wipe-data (R9/SEC-2) مفقود — أعده قبل التوليد'); process.exit(1); }
writeFileSync(root + 'sw.js', sw);
console.log(`sw.js: ${version}, ${assets.length} ملفاً`);
