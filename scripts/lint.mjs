/* WP9: بوابة الجودة — ESLint بميزانية تنازلية (ratchet).
   يفشل إن زادت المخالفات عن .lint-budget.json، أو ظهرت مخالفة من فئة غير مسموحة (أي قاعدة غير الموجودة في الميزانية).
   إن نقصت المخالفات: node scripts/lint.mjs --update يخفض الميزانية (لا يرفعها أبداً).
   لا تبعيات تشغيل: يستعمل eslint المثبّت عاماً، وإلا npx (في CI). */
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const root = new URL('..', import.meta.url).pathname;
const BUDGET = root + '.lint-budget.json';

export function countByRule(results) {
  const c = {};
  for (const f of results) for (const m of f.messages) { const k = m.fatal ? 'fatal' : (m.ruleId || 'unknown'); c[k] = (c[k] || 0) + 1; }
  return c;
}
/* يقارن العدّ بالميزانية: { ok, over:[{rule,count,budget}], under:[...] } */
export function compareBudget(counts, budget) {
  const over = [], under = [];
  for (const rule of new Set([...Object.keys(counts), ...Object.keys(budget)])) {
    const n = counts[rule] || 0, b = budget[rule] || 0;
    if (n > b) over.push({ rule, count: n, budget: b }); else if (n < b) under.push({ rule, count: n, budget: b });
  }
  return { ok: over.length === 0, over, under };
}
export function ratchet(counts, budget) {
  const out = {};
  for (const [rule, b] of Object.entries(budget)) { const n = Math.min(b, counts[rule] || 0); if (n > 0) out[rule] = n; }
  return out;
}

function runEslint() {
  const opts = { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 };
  let r = spawnSync('eslint', ['-f', 'json', '.'], opts);
  if (r.error) r = spawnSync('npx', ['--yes', 'eslint@9.39.1', '-f', 'json', '.'], opts);
  if (r.error || !r.stdout) { console.error('تعذّر تشغيل eslint:', r.error?.message || r.stderr); process.exit(2); }
  return JSON.parse(r.stdout);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const results = runEslint();
  const counts = countByRule(results);
  const budget = JSON.parse(readFileSync(BUDGET, 'utf8')).rules || {};
  const cmp = compareBudget(counts, budget);
  if (!cmp.ok) {
    for (const o of cmp.over) console.error(`::error title=ميزانية الفحص (lint)::${o.rule}: ${o.count} > ${o.budget}`);
    for (const f of results) for (const m of f.messages) if (cmp.over.some(o => o.rule === (m.fatal ? 'fatal' : m.ruleId)))
      console.error(`  ${f.filePath.slice(root.length)}:${m.line} ${m.ruleId || 'fatal'} — ${m.message}`);
    process.exit(1);
  }
  if (process.argv.includes('--update') && cmp.under.length) {
    writeFileSync(BUDGET, JSON.stringify({ note: 'ميزانية تنازلية: لا تُرفع. node scripts/lint.mjs --update بعد الإصلاح', rules: ratchet(counts, budget) }, null, 2) + '\n');
    console.log('خُفّضت الميزانية:', cmp.under.map(u => `${u.rule} ${u.budget}→${u.count}`).join('، '));
  } else if (cmp.under.length) console.log('أقل من الميزانية — خفّضها: node scripts/lint.mjs --update (' + cmp.under.map(u => `${u.rule} ${u.count}/${u.budget}`).join('، ') + ')');
  console.log('lint: ' + JSON.stringify(counts));
}
