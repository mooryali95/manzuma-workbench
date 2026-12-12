/* WP9: حارس النسخ التوأم — كل ملف في supabase/functions/_shared له نظير بالمسار نفسه في js/ يجب أن يطابقه حرفياً.
   ملفات الخادم وحدها (بلا نظير) مسجّلة في SERVER_ONLY؛ ملف جديد بلا نظير وغير مسجّل يُفشل الفحص (حتى لا يُنسى نسخه). */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
export const SERVER_ONLY = ['capture-scope.js', 'cors.js', 'roles.js', 'mi-core.js', 'ruya-sync-core.js', 'sso-model.js', 'workshop-analyze-core.js'];
const walk = (d, p = '') => readdirSync(d).flatMap(f => statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`, `${p}${f}/`) : [`${p}${f}`]);

/* shared/js: {relPath: content|undefined} → { errors, twins } */
export function checkParity(shared, js, serverOnly = SERVER_ONLY) {
  const errors = [], twins = [];
  for (const [rel, body] of Object.entries(shared)) {
    if (!rel.endsWith('.js')) continue;
    if (js[rel] === undefined) {
      if (!serverOnly.includes(rel)) errors.push(`_shared/${rel} بلا نظير في js/ — انسخه أو أضفه إلى SERVER_ONLY`);
      continue;
    }
    twins.push(rel);
    if (js[rel] !== body) errors.push(`js/${rel} ≠ supabase/functions/_shared/${rel} — انسخ js/${rel} إلى _shared`);
  }
  for (const rel of serverOnly) if (js[rel] !== undefined) errors.push(`${rel} مسجّل خادمياً وله نظير في js/ — احذفه من SERVER_ONLY`);
  return { errors, twins };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sdir = root + 'supabase/functions/_shared';
  const shared = Object.fromEntries(walk(sdir).map(r => [r, readFileSync(`${sdir}/${r}`, 'utf8')]));
  const js = Object.fromEntries(Object.keys(shared).map(r => [r, existsSync(root + 'js/' + r) ? readFileSync(root + 'js/' + r, 'utf8') : undefined]));
  const { errors, twins } = checkParity(shared, js);
  if (errors.length) { for (const e of errors) console.error(`::error title=النسخ التوأم::${e}`); process.exit(1); }
  console.log(`shared parity: ${twins.length} نسخة توأم متطابقة`);
}
