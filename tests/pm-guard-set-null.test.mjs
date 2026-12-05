// v6.81: حارس مدير المشروع يسمح بإجراء ON DELETE SET NULL من محو المفهوم (v6_56) فقط
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/v6_81_pm_guard_set_null.sql', import.meta.url), 'utf8');

test('v6_81: استثناء SET NULL ضيق: parent_id صار NULL والمفهوم زال ولا تغيير آخر', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.wb_items_pm_guard\(\)/);
  assert.match(sql, /SET search_path = public/);
  assert.match(sql, /NEW\.parent_id IS NULL AND OLD\.parent_id IS NOT NULL/);
  assert.match(sql, /NOT EXISTS \(SELECT 1 FROM wb_concepts WHERE id::text = OLD\.parent_id::text\)/);
  assert.match(sql, /\(o - 'parent_id' - 'updated_at'\) = \(n - 'parent_id' - 'updated_at'\)/);
});

test('v6_81: بقية حماية v6_78 باقية (النقل والأرشفة والحذف الناعم)', () => {
  assert.match(sql, /cannot move item to a council you cannot write/);
  for (const k of ['parent_id', 'archived_at', 'deleted_at', 'portfolio_override_id']) assert.ok(sql.includes(`'${k}'`), k);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.wb_items_pm_guard\(\) FROM public, anon/);
});
