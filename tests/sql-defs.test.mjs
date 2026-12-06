/* DI-1: اختبار حارس التعريفات المكررة (scripts/check-sql-defs.mjs) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDefs, check, orderFiles, argTypes } from '../scripts/check-sql-defs.mjs';

test('يكتشف دالة مكررة في ملف واحد', () => {
  const sql = 'CREATE FUNCTION public.f(a int) RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;\nCREATE OR REPLACE FUNCTION f(b integer DEFAULT 2) RETURNS int AS $$ SELECT 2 $$ LANGUAGE sql;';
  const { errors } = check([['a.sql', sql]], {});
  assert.equal(errors.length, 1);
  assert.match(errors[0], /function:public\.f\(int\)/);
});

test('التحميل الزائد (Overload) بأنواع مختلفة ليس تكراراً', () => {
  const sql = 'CREATE FUNCTION f(a int) RETURNS int AS $$ $$;\nCREATE FUNCTION f(a text) RETURNS int AS $$ $$;';
  assert.deepEqual(check([['a.sql', sql]], {}).errors, []);
});

test('يتجاهل pg_temp والتعليقات وكتل DO/EXECUTE المشروطة', () => {
  const a = 'CREATE OR REPLACE FUNCTION pg_temp.w(t text) RETURNS void AS $$ $$;\nCREATE FUNCTION public.r() RETURNS text AS $$ $$;';
  const b = `-- CREATE FUNCTION public.r()\n/* CREATE TABLE public.x () */\nCREATE OR REPLACE FUNCTION pg_temp.w(t text) RETURNS void AS $$ $$;
DO $$ BEGIN IF to_regprocedure('public.r()') IS NULL THEN EXECUTE $f$CREATE FUNCTION public.r() RETURNS text AS $b$ $b$ $f$; END IF; END $$;
SELECT 'CREATE TABLE public.y ()';`;
  assert.deepEqual(parseDefs(b), []);
  assert.deepEqual(check([['a.sql', a], ['b.sql', b]], {}).errors, []);
});

test('IF NOT EXISTS لا يدخل في الاسم، والجدول المكرر يُكتشف', () => {
  assert.equal(parseDefs('CREATE TABLE IF NOT EXISTS public.t (id int);')[0].key, 'table:public.t');
  const { errors } = check([['a.sql', 'CREATE TABLE IF NOT EXISTS t (id int);'], ['b.sql', 'CREATE TABLE "public"."t" (id int);']], {});
  assert.equal(errors.length, 1);
});

test('DROP بينهما يسمح بإعادة الإنشاء، والمشغّل يُميَّز بجدوله', () => {
  const a = 'CREATE VIEW v AS SELECT 1;\nDROP VIEW IF EXISTS v;\nCREATE VIEW v AS SELECT 2;\nCREATE FUNCTION g(x int) RETURNS int AS $$ $$;\nDROP FUNCTION g;\nCREATE FUNCTION g(x int) RETURNS int AS $$ $$;';
  const t = 'CREATE TRIGGER trg AFTER INSERT ON public.a FOR EACH ROW EXECUTE FUNCTION f();\nCREATE TRIGGER trg AFTER INSERT ON public.b FOR EACH ROW EXECUTE FUNCTION f();';
  assert.deepEqual(check([['a.sql', a], ['t.sql', t]], {}).errors, []);
});

test('قائمة السماح: تسكت التكرار المسجّل وتُفشل المدخل البائد', () => {
  const files = [['a.sql', 'CREATE FUNCTION f() RETURNS int AS $$ $$;'], ['b.sql', 'CREATE OR REPLACE FUNCTION f() RETURNS int AS $$ $$;']];
  assert.deepEqual(check(files, { 'function:public.f()': 'سبب' }).errors, []);
  assert.equal(check(files, { 'function:public.f()': 'سبب', 'view:public.z': 'سبب' }).errors.length, 1);
});

test('الترتيب: سجل التطبيق أولاً ثم اسم الملف', () => {
  assert.deepEqual(orderFiles(['c.sql', 'a.sql', 'b.sql'], ['b.sql', 'gone.sql']), ['b.sql', 'a.sql', 'c.sql']);
  assert.equal(argTypes('p_user uuid, OUT n double precision, VARIADIC xs text[] DEFAULT NULL'), 'uuid,double precision,text[]');
});
