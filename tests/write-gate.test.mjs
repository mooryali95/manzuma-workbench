/* T2: بوابة الكتابة الواحدة لـ«القيادة»، وعلامات الإخفاء الصريحة مرآة بين JS وCSS */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setWriteGate, checkWriteGate, systemWrite, LEAD_RO_MSG } from '../js/write-gate.js';
import { MUT_SELECTOR } from '../js/lead-readonly.js';

test('البوابة ترفض حين يقول المِجسّ «قراءة»، وتنبّه مرة لكل رفض', async () => {
  let on = false, n = 0;
  setWriteGate(() => on, () => n++);
  assert.doesNotThrow(() => checkWriteGate());
  on = true;
  assert.throws(() => checkWriteGate(), (e) => e.code === 'LEAD_READONLY' && e.message === LEAD_RO_MSG);
  assert.equal(n, 1);
  assert.equal(await systemWrite(async () => { checkWriteGate(); return 'ok'; }), 'ok', 'الكتابة النظامية تمر');
  assert.throws(() => checkWriteGate(), 'وتعود البوابة بعدها');
  setWriteGate(null);
  assert.doesNotThrow(() => checkWriteGate());
});

test('Store يمر بالبوابة في assertWrite وmarkLocalWrite', () => {
  const src = readFileSync(new URL('../js/store.js', import.meta.url), 'utf8');
  assert.match(src, /assertWrite\(\) \{\n\s+checkWriteGate\(\);/);
  assert.match(src, /markLocalWrite\(\) \{ checkWriteGate\(\);/);
});

test('قاعدة CSS مرآة MUT_SELECTOR، ولا علامة للفلاتر أو الإغلاق', () => {
  const css = readFileSync(new URL('../css/components.css', import.meta.url), 'utf8');
  assert.ok(css.includes(`#app-root[data-ro="lead"] :is(${MUT_SELECTOR})`));
  for (const k of ['[data-f]', '[data-close]', '[data-sort]', '[data-cell]']) assert.ok(!MUT_SELECTOR.split(', ').includes(k), k);
  for (const k of ['[data-prio]', '[data-remove]', '[data-mut]', '[data-q-sel]', '[data-done]']) assert.ok(MUT_SELECTOR.split(', ').includes(k), k);
});
