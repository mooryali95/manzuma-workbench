/* CC-3: عدّاد الألوان الحرفية في css/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countLiteralColors } from '../scripts/lint.mjs';

const TOK = ':root{ --paper:#FFFFFF; --ink:#111; }';

test('literal-color: hex/rgb/hsl تُعدّ، والتعليقات ومحددات المعرّف لا', () => {
  assert.equal(countLiteralColors(['a{color:#fff;background:rgba(0,0,0,.1);border-color:hsl(0 0% 0%)}'], TOK), 3);
  assert.equal(countLiteralColors(['/* #fff rgb(1,2,3) */ #acc-backdrop{color:var(--ink)}'], TOK), 0);
});

test('literal-color: الاحتياطي يُعدّ إلا إن كان الرمز معرّفاً في tokens.css', () => {
  assert.equal(countLiteralColors(['a{color:var(--paper, #fff)}'], TOK), 0);
  assert.equal(countLiteralColors(['a{color:var(--surface, #fff)}'], TOK), 1);
  assert.equal(countLiteralColors(['a{color:var(--hb, var(--paper))}'], TOK), 0);
});
