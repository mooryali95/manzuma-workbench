import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMap, render } from '../scripts/gen-sql-defs.mjs';

const files = [
  ['a.sql', 'CREATE TABLE t (id int); CREATE FUNCTION f(x int) RETURNS int AS $$ CREATE TABLE inner_x(); $$ LANGUAGE sql;'],
  ['b.sql', 'CREATE OR REPLACE FUNCTION f(x integer) RETURNS int AS $$ select 1 $$ LANGUAGE sql; DROP TABLE t;'],
  ['c.sql', 'CREATE VIEW v AS SELECT 1;'],
];

test('التعريف الفعّال آخر ترحيل والسابقة قبله، والحذف يُعلَّم', () => {
  const m = buildMap(files);
  assert.deepEqual(m.get('function:public.f(int)').defs, ['a.sql', 'b.sql']);
  assert.equal(m.get('table:public.t').dropped, 'b.sql');
  assert.ok(!m.has('table:public.inner_x'));
});

test('غير المطبّق يُعلَّم', () => {
  const md = render(files, new Set(['a.sql', 'b.sql']));
  assert.match(md, /`c\.sql` «غير مطبّق»/);
  assert.match(md, /\| `public\.f\(int\)` \| `b\.sql` \| `a\.sql` \|/);
  assert.match(md, /wb_can_write/);
});
