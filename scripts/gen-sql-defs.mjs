/* DI-3: خريطة التعريفات الحالية — لكل FUNCTION/TABLE/VIEW/TRIGGER الترحيل الذي يحمل تعريفه الفعّال (آخر تطبيق) والسابقة.
   الترتيب: applied.lock.json ثم غير المطبّق باسم الملف (يُعلَّم «غير مطبّق»). التحليل من check-sql-defs.mjs (استيراد لا نسخ).
   الاستعمال: node scripts/gen-sql-defs.mjs [--check] */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { parseDefs, orderFiles } from './check-sql-defs.mjs';

const root = new URL('..', import.meta.url).pathname;
const MIG = root + 'supabase/migrations';
const OUT = root + 'docs/SQL_CURRENT_DEFS.md';
const KINDS = [['function', 'الدوال (FUNCTION)'], ['table', 'الجداول (TABLE)'], ['view', 'العروض (VIEW)'], ['trigger', 'المشغّلات (TRIGGER)']];

/* files: [[اسم, نص]] مرتّبة → Map key → {kind, defs:[ملف], dropped: ملف|null} */
export function buildMap(files) {
  const map = new Map();
  for (const [file, sql] of files) {
    for (const e of parseDefs(sql)) {
      if (e.op === 'drop') {
        for (const [k, v] of map) if ((k === e.key || (e.prefix && k.startsWith(e.key + '('))) && !v.dropped) v.dropped = file;
        continue;
      }
      const v = map.get(e.key) || { kind: e.kind, defs: [], dropped: null };
      if (v.defs[v.defs.length - 1] !== file) v.defs.push(file);
      v.dropped = null;
      map.set(e.key, v);
    }
  }
  return map;
}

export function render(files, applied) {
  const map = buildMap(files);
  const tag = f => `\`${f}\`` + (applied.has(f) ? '' : ' «غير مطبّق»');
  const L = [
    '# خريطة تعريفات SQL الحالية (DI-3)',
    '',
    '> مولَّد آلياً: `node scripts/gen-sql-defs.mjs` — لا تعدّله يدوياً. CI يفشل إن تقادم (`--check`).',
    '',
    'لكل كائن: الترحيل الذي يحمل تعريفه **الفعّال** (آخر تعريف بترتيب `applied.lock.json`، ثم غير المطبّق باسم الملف) والترحيلات السابقة التي عرّفته.',
    'يُقرأ المستوى الأعلى فقط (لا ما داخل كتل `$…$`).',
    '',
    '## ملاحظة: `wb_can_write()`',
    '',
    'في الإنتاج أُنشئت `public.wb_can_write()` خارج الريبو. الترحيل `v6_62b_roles_baseline.sql` ينشئها شرطياً (داخل `EXECUTE` إن لم تكن موجودة) فقد لا تظهر في الجدول أدناه بتعريفها الأول، وجسمها القديم مثبَّت في `v6_83`.',
    '',
    `الترحيلات: ${files.length} (غير المطبّق: ${files.filter(([f]) => !applied.has(f)).length}). الكائنات: ${map.size}.`,
  ];
  for (const [kind, title] of KINDS) {
    const rows = [...map].filter(([, v]) => v.kind === kind).sort(([a], [b]) => a.localeCompare(b));
    if (!rows.length) continue;
    L.push('', `## ${title}`, '', '| الكائن | التعريف الفعّال | السابقة |', '|---|---|---|');
    for (const [k, v] of rows) {
      const name = k.slice(kind.length + 1).replace(/\|/g, '\\|');
      const eff = v.dropped ? `محذوف في ${tag(v.dropped)} (آخر تعريف ${tag(v.defs.at(-1))})` : tag(v.defs.at(-1));
      const prev = v.defs.slice(0, -1).map(tag).join('، ') || '—';
      L.push(`| \`${name}\` | ${eff} | ${prev} |`);
    }
  }
  return L.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const names = readdirSync(MIG).filter(f => f.endsWith('.sql'));
  const lockPath = MIG + '/applied.lock.json';
  const lock = existsSync(lockPath) ? Object.keys(JSON.parse(readFileSync(lockPath, 'utf8')).applied || {}) : [];
  const files = orderFiles(names, lock).map(f => [f, readFileSync(`${MIG}/${f}`, 'utf8')]);
  const md = render(files, new Set(lock));
  if (process.argv.includes('--check')) {
    const cur = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
    if (cur !== md) { console.error('::error title=خريطة SQL متقادمة::docs/SQL_CURRENT_DEFS.md متقادم — شغّل node scripts/gen-sql-defs.mjs'); process.exit(1); }
    console.log('sql defs map: محدَّث');
  } else { writeFileSync(OUT, md); console.log('كُتب docs/SQL_CURRENT_DEFS.md'); }
}
