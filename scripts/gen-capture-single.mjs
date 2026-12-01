/* v6.55: يولّد supabase/functions/capture/dashboard-single-file.ts (نسخة ملف واحد للصق في محرر Supabase)
   من capture/index.ts + js/tasks-match.js + _shared/capture-scope.js + _shared/cors.js (v6.57).
   تشغيل بعد أي تعديل فيها: node scripts/gen-capture-single.mjs (الاختبارات تذكّر به) */
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
const strip = (s) => s.replace(/export (function|const)/g, '$1');
const HEADER = `// ═══════════════════════════════════════════════════════════════
// نسخة ملف واحد من دالة capture — للصق في محرر Supabase مباشرة
// (Edge Functions ← Deploy a new function ← Via Editor، الاسم: capture)
// مولَّدة من supabase/functions/capture/index.ts + js/tasks-match.js
// لا تعدّلها يدوياً؛ أعد توليدها عند تغيّر المصدر.
// ═══════════════════════════════════════════════════════════════
`;
const lines = read('supabase/functions/capture/index.ts').split('\n');
const lastImport = lines.findLastIndex(l => l.startsWith('import '));
const head = lines.slice(0, lastImport + 1).filter(l => !l.includes('../_shared/')).join('\n');
const rest = lines.slice(lastImport + 1).join('\n');
const out = HEADER + head + '\n\n// ─── المطابقة (من js/tasks-match.js) ───\n' + strip(read('js/tasks-match.js'))
  + '\n// ─── النطاق وحدّ الطلبات (من _shared/capture-scope.js) ───\n' + strip(read('supabase/functions/_shared/capture-scope.js'))
  + '\n// ─── CORS المقيّد بالأصل (من _shared/cors.js، v6.57) ───\n' + strip(read('supabase/functions/_shared/cors.js'))
  + rest;
writeFileSync(root + 'supabase/functions/capture/dashboard-single-file.ts', out);
console.log('dashboard-single-file.ts: ' + out.split('\n').length + ' سطراً');
