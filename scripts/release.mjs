/* WP9: إصدار بأمر واحد — يرفع APP.version في config.js، ويضيف عنوان الإصدار أعلى CHANGELOG.md، ثم يشغّل gen-sw.
   الاستعمال (عند الدمج، الرقم التالي لما في main):
     node scripts/release.mjs <minor|patch|major|X.Y.Z> "<عنوان الإصدار>" [--note "سطر"]... [--dry-run]
   لا يُنشئ commit. */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const root = new URL('..', import.meta.url).pathname;

export function nextVersion(cur, bump) {
  if (/^\d+\.\d+\.\d+$/.test(bump)) {
    const cmp = (a, b) => a.split('.').map(Number).reduce((r, x, i) => r || x - b.split('.').map(Number)[i], 0);
    if (cmp(bump, cur) <= 0) throw new Error(`الإصدار ${bump} ليس أكبر من ${cur}`);
    return bump;
  }
  const [M, m, p] = cur.split('.').map(Number);
  if (bump === 'major') return `${M + 1}.0.0`;
  if (bump === 'minor') return `${M}.${m + 1}.0`;
  if (bump === 'patch') return `${M}.${m}.${p + 1}`;
  throw new Error(`نوع رفع غير معروف: ${bump}`);
}
export function bumpConfig(src, version) {
  if (!/version: '[^']+'/.test(src)) throw new Error('config.js: لم يُعثر على version');
  return src.replace(/version: '[^']+'/, `version: '${version}'`);
}
export function addChangelog(src, version, title, notes = []) {
  if (src.includes(`### v${version} `)) throw new Error(`CHANGELOG.md: v${version} موجود`);
  const entry = `### v${version} — ${title}\n${(notes.length ? notes : ['…']).map(n => `- ${n}`).join('\n')}\n\n`;
  const i = src.indexOf('### v');
  return i < 0 ? src.trimEnd() + '\n\n' + entry : src.slice(0, i) + entry + src.slice(i);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2), notes = [];
  const dry = args.includes('--dry-run');
  const pos = [];
  for (let i = 0; i < args.length; i++) { if (args[i] === '--note') notes.push(args[++i]); else if (args[i] !== '--dry-run') pos.push(args[i]); }
  const [bump, title] = pos;
  if (!bump || !title) { console.error('الاستعمال: node scripts/release.mjs <minor|patch|major|X.Y.Z> "<العنوان>" [--note "…"] [--dry-run]'); process.exit(2); }
  const cfg = readFileSync(root + 'config.js', 'utf8'), log = readFileSync(root + 'CHANGELOG.md', 'utf8');
  const cur = cfg.match(/version: '([^']+)'/)[1];
  const v = nextVersion(cur, bump);
  const nextCfg = bumpConfig(cfg, v), nextLog = addChangelog(log, v, title, notes);
  if (dry) { console.log(`(تجربة) ${cur} → ${v}: «${title}»`); process.exit(0); }
  writeFileSync(root + 'config.js', nextCfg); writeFileSync(root + 'CHANGELOG.md', nextLog);
  execFileSync(process.execPath, [root + 'scripts/gen-sw.mjs'], { stdio: 'inherit' });
  console.log(`أُصدر v${v} (من ${cur}). راجع CHANGELOG.md ثم commit.`);
}
