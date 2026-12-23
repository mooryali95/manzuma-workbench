/* T2: بوابة الكتابة الواحدة لـ«القيادة»، وعلامات الإخفاء الصريحة مرآة بين JS وCSS */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setWriteGate, checkWriteGate, systemWrite, LEAD_RO_MSG } from '../js/write-gate.js';
import { MUT_SELECTOR } from '../js/lead-readonly.js';
import { leadReadOnly, leadDecides } from '../js/nav-model.js';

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
  assert.match(src, /assertWrite\(act = ''\) \{\n\s+checkWriteGate\(act\);/);
  assert.match(src, /markLocalWrite\(act = ''\) \{ checkWriteGate\(act\);/);
  /* P1b: اسم الفعل المستثنى يمرّره اعتماد القرار وحده: recordDecision وrecordChangeDecision (أمر التغيير) */
  assert.deepEqual([...src.matchAll(/(?:assertWrite|markLocalWrite)\('(\w+)'\)/g)].map(m => m[1]), ['decision', 'decision', 'decision']);
});

test('P1b: المجسّ يستثني «decision» على صفحات التفاصيل وحدها، ولا يمنح شيئاً غيره', () => {
  let route = 'item?id=x';
  setWriteGate((act) => leadReadOnly(route) && !(act === 'decision' && leadDecides(route)));
  assert.doesNotThrow(() => checkWriteGate('decision'));
  assert.throws(() => checkWriteGate(), { code: 'LEAD_READONLY' });
  assert.throws(() => checkWriteGate('edit'), { code: 'LEAD_READONLY' });
  route = 'seats';
  assert.throws(() => checkWriteGate('decision'), { code: 'LEAD_READONLY' });
  setWriteGate(null);
});

test('قاعدة CSS مرآة MUT_SELECTOR، ولا علامة للفلاتر أو الإغلاق', () => {
  const css = readFileSync(new URL('../css/components.css', import.meta.url), 'utf8');
  assert.ok(css.includes(`#app-root[data-ro="lead"] :is(${MUT_SELECTOR})`));
  for (const k of ['[data-f]', '[data-close]', '[data-sort]', '[data-cell]']) assert.ok(!MUT_SELECTOR.split(', ').includes(k), k);
  for (const k of ['[data-tadd]', '[data-tedit]', '[data-tdel]', '[data-prio]', '[data-remove]', '[data-mut]', '[data-q-sel]', '[data-done]']) assert.ok(MUT_SELECTOR.split(', ').includes(k), k);
});
