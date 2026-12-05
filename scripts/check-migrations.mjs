/* WP9: حارس سجل الترحيلات — الترحيل المطبَّق لا يُحذف ولا يُعاد تسميته ولا يُعدَّل.
   السجل: supabase/migrations/applied.lock.json (الاسم → sha256). ترحيل جديد يُضاف بـ --add (إلحاق فقط).
   CI: node scripts/check-migrations.mjs (يفشل عند أي حذف/تسمية/تعديل/اسم مخالف). */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('..', import.meta.url).pathname;
const DIR = root + 'supabase/migrations/';
const LOCK = DIR + 'applied.lock.json';
export const NAME_RE = /^v\d+_\d+[a-z]?_[a-z0-9_]+\.sql$/;
export const sha = (s) => createHash('sha256').update(s.replace(/\r\n/g, '\n')).digest('hex');

/* files: {name: sha}, lock: {name: sha} → { errors:[], fresh:[] } */
export function checkMigrations(files, lock) {
  const errors = [], fresh = [];
  const byHash = new Map(Object.entries(files).map(([n, h]) => [h, n]));
  for (const [name, h] of Object.entries(lock)) {
    if (!(name in files)) {
      const moved = byHash.get(h);
      errors.push(moved ? `أُعيدت تسمية ترحيل مطبَّق: ${name} → ${moved}` : `حُذف ترحيل مطبَّق: ${name}`);
    } else if (files[name] !== h) errors.push(`عُدِّل ترحيل مطبَّق: ${name} (أضف ترحيلاً جديداً بدل التعديل)`);
  }
  const names = Object.keys(files);
  for (const name of names) {
    if (!NAME_RE.test(name)) errors.push(`اسم ترحيل مخالف للنمط vX_Y_<وصف>.sql: ${name}`);
    if (!(name in lock)) fresh.push(name);
  }
  return { errors, fresh };
}

export function readFiles() {
  return Object.fromEntries(readdirSync(DIR).filter(f => f.endsWith('.sql')).sort().map(f => [f, sha(readFileSync(DIR + f, 'utf8'))]));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = readFiles();
  const lock = JSON.parse(readFileSync(LOCK, 'utf8')).applied || {};
  const { errors, fresh } = checkMigrations(files, lock);
  if (errors.length) { for (const e of errors) console.error(`::error title=سجل الترحيلات::${e}`); process.exit(1); }
  if (process.argv.includes('--add') && fresh.length) {
    const applied = { ...lock }; for (const f of fresh) applied[f] = files[f];
    writeFileSync(LOCK, JSON.stringify({ note: 'سجل الترحيلات المطبَّقة — إلحاق فقط: node scripts/check-migrations.mjs --add بعد تطبيق ترحيل جديد', applied }, null, 2) + '\n');
    console.log('أُضيف إلى السجل:', fresh.join('، '));
  } else if (fresh.length) console.log(`ترحيلات جديدة خارج السجل (${fresh.length}): ${fresh.join('، ')} — بعد تطبيقها: node scripts/check-migrations.mjs --add`);
  console.log(`migrations: ${Object.keys(files).length} ملفاً، ${Object.keys(lock).length} في السجل`);
}
