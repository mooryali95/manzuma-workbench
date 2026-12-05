/* WP9: بوابات الجودة — الميزانية التنازلية، حارس الترحيلات، النسخ التوأم، أمر الإصدار */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { countByRule, compareBudget, ratchet } from '../scripts/lint.mjs';
import { checkMigrations, readFiles, NAME_RE } from '../scripts/check-migrations.mjs';
import { checkParity, SERVER_ONLY } from '../scripts/check-shared-parity.mjs';
import { nextVersion, bumpConfig, addChangelog } from '../scripts/release.mjs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('lint: العدّ والميزانية التنازلية', () => {
  const c = countByRule([{ messages: [{ ruleId: 'no-unused-vars' }, { ruleId: 'no-unused-vars' }, { fatal: true }] }]);
  assert.deepEqual(c, { 'no-unused-vars': 2, fatal: 1 });
  assert.equal(compareBudget({ 'no-unused-vars': 2 }, { 'no-unused-vars': 3 }).ok, true);
  const bad = compareBudget({ 'no-unused-vars': 2, 'no-dupe-keys': 1 }, { 'no-unused-vars': 2 });
  assert.equal(bad.ok, false); assert.equal(bad.over[0].rule, 'no-dupe-keys');
  assert.deepEqual(ratchet({ a: 1 }, { a: 3, b: 2 }), { a: 1 });
  assert.deepEqual(ratchet({ a: 9 }, { a: 3 }), { a: 3 }, 'لا ترفع الميزانية أبداً');
  const b = JSON.parse(read('.lint-budget.json')).rules;
  assert.ok(Object.values(b).every(n => Number.isInteger(n) && n > 0));
});

test('الترحيلات: حذف/تسمية/تعديل مطبَّق يفشل، والجديد يُلحق', () => {
  const lock = { 'v6_1_a.sql': 'h1', 'v6_2_b.sql': 'h2' };
  assert.deepEqual(checkMigrations({ 'v6_1_a.sql': 'h1', 'v6_2_b.sql': 'h2', 'v6_3_c.sql': 'h3' }, lock), { errors: [], fresh: ['v6_3_c.sql'] });
  assert.match(checkMigrations({ 'v6_1_a.sql': 'h1' }, lock).errors[0], /حُذف/);
  assert.match(checkMigrations({ 'v6_1_a.sql': 'h1', 'v6_2_x.sql': 'h2' }, lock).errors[0], /أُعيدت تسمية/);
  assert.match(checkMigrations({ 'v6_1_a.sql': 'hX', 'v6_2_b.sql': 'h2' }, lock).errors[0], /عُدِّل/);
  assert.match(checkMigrations({ ...{ 'v6_1_a.sql': 'h1', 'v6_2_b.sql': 'h2' }, 'bad name.sql': 'h9' }, lock).errors[0], /مخالف/);
  assert.ok(NAME_RE.test('v6_74_wp9_x.sql') && NAME_RE.test('v6_73b_finance_links_policy.sql'));
});

test('الترحيلات: المستودع يطابق السجل', () => {
  const lock = JSON.parse(read('supabase/migrations/applied.lock.json')).applied;
  assert.deepEqual(checkMigrations(readFiles(), lock).errors, []);
});

test('النسخ التوأم: الاختلاف أو النظير الناقص يفشل، والمستودع متطابق', () => {
  assert.deepEqual(checkParity({ 'a.js': 'x', 'cors.js': 'y' }, { 'a.js': 'x', 'cors.js': undefined }).errors, []);
  assert.match(checkParity({ 'a.js': 'x' }, { 'a.js': 'z' }).errors[0], /≠/);
  assert.match(checkParity({ 'new.js': 'x' }, { 'new.js': undefined }).errors[0], /بلا نظير/);
  for (const f of SERVER_ONLY) assert.ok(existsSync(new URL('../supabase/functions/_shared/' + f, import.meta.url)), `${f} في SERVER_ONLY غير موجود`);
});

test('الإصدار: الرقم والعنوان أعلى CHANGELOG', () => {
  assert.equal(nextVersion('6.72.0', 'minor'), '6.73.0');
  assert.equal(nextVersion('6.72.3', 'patch'), '6.72.4');
  assert.equal(nextVersion('6.72.0', '6.74.0'), '6.74.0');
  assert.throws(() => nextVersion('6.72.0', '6.71.9'));
  assert.equal(bumpConfig("  version: '6.72.0',", '6.73.0'), "  version: '6.73.0',");
  const log = '# سجل\n\n> الأحدث أولاً\n\n### v6.72.0 — قديم\n- x\n';
  const out = addChangelog(log, '6.73.0', 'جديد', ['أ']);
  assert.ok(out.indexOf('### v6.73.0 — جديد\n- أ') < out.indexOf('### v6.72.0'));
  assert.throws(() => addChangelog(out, '6.73.0', 'مكرر'));
});

test('CI يشغّل بوابات الجودة', () => {
  const ci = read('.github/workflows/tests.yml');
  for (const s of ['scripts/lint.mjs', 'scripts/check-migrations.mjs', 'scripts/check-shared-parity.mjs']) assert.ok(ci.includes(s), s);
});
