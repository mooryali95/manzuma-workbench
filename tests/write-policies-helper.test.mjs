import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const M = new URL('../supabase/migrations/', import.meta.url);
const read = f => readFileSync(new URL(f, M), 'utf8');
const body = (src, name) => {
  const i = src.indexOf(`FUNCTION ${name}(`);
  assert.ok(i >= 0, `${name} غير موجود`);
  const s = src.indexOf('$$', i) + 2;
  return src.slice(s, src.indexOf('$$', s)).replace(/\s+/g, ' ').trim();
};
const helper = read('v6_84_write_policies_helper.sql');

test('wb_apply_write_policies يطابق المساعد المؤقت في v6_18 و v6_70', () => {
  const b = body(helper, 'public.wb_apply_write_policies');
  for (const f of ['v6_18_permissions.sql', 'v6_70_finance_risk.sql'])
    assert.equal(b, body(read(f), 'pg_temp.wb_write_policies'), f);
});

test('المساعد مسحوب من الأدوار العامة ومحاط بمعاملة ولا يُستدعى', () => {
  assert.match(helper, /REVOKE ALL ON FUNCTION public\.wb_apply_write_policies\(text, text\) FROM public, anon, authenticated;/);
  assert.match(helper, /SET search_path = public/);
  assert.match(helper, /^BEGIN;/m);
  assert.match(helper, /^COMMIT;/m);
  assert.doesNotMatch(helper, /^[^-\n]*SECURITY DEFINER/m);
  assert.doesNotMatch(helper, /PERFORM\s+public\.wb_apply_write_policies/);
});
