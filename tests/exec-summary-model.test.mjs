/* R2: نموذج «الملخص التنفيذي» (js/exec-summary-model.js): جملة الحكم، الأرقام الثلاثة = عدّاد المستوى وطابور القرار، سقف الكتل */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execVerdict, hiddenVerdict, tallyVerdict, execCounts, execNumbers, execNeeds, execBlocks, leadTallyLine, EXEC_MAX_BLOCKS, EXEC_NEED_MAX, EXEC_BLOCKS } from '../js/exec-summary-model.js';
import { levelTally, emptyTally } from '../js/health-model.js';
import { MODES } from '../js/nav-model.js';

test('جملة الحكم: المثال المطلوب حرفياً', () => {
  assert.equal(execVerdict({ late: 3, risk: 1, need: 2 }, 40).text, 'Value\u200F على المسار، مع 3 أعمال متأخرة تحتاج انتباهك');
});
test('جملة الحكم: لا شيء ← على المسار بلا استثناء، والنبرة خضراء', () => {
  const v = execVerdict({}, 10);
  assert.equal(v.tone, 'green');
  assert.match(v.text, /^Value\u200F على المسار، بلا أعمال متأخرة/);
});
test('جملة الحكم: المتأخر ربع الأعمال أو أكثر ← «تحتاج تدخلك» بالأحمر، وباسم الكيان', () => {
  const v = execVerdict({ late: 3 }, 8, 'نهر');
  assert.equal(v.tone, 'red');
  assert.match(v.text, /^نهر تحتاج تدخلك، مع 3 أعمال متأخرة$/);
});
test('جملة الحكم: معرّض وحده، وقرار وحده', () => {
  assert.match(execVerdict({ risk: 1 }, 9).text, /عمل واحد معرّض للخطر/);
  assert.match(execVerdict({ need: 1 }, 9).text, /^Value\u200F على المسار، مع بند واحد يحتاج انتباهك$/);
});

test('الأرقام الثلاثة = levelTally (متأخر، معرّض) وطول الطابور (يحتاج انتباهك)', () => {
  const store = { full: { orgs: [], councils: [], portfolios: [], concepts: [], products: [], initiatives: [], projects: [] } };
  const tally = levelTally(store);
  assert.deepEqual(tally, emptyTally());
  const t = { ...emptyTally(), n: 9, late: 3, at_risk: 2, on_track: 4 };
  const c = execCounts({ tally: t, queue: 5 });
  assert.deepEqual(c, { late: 3, risk: 2, need: 5 });
  const nums = execNumbers(c, (k) => '#structure?fh=' + k);
  assert.deepEqual(nums.map(x => [x.key, x.label, x.n, x.href]), [
    ['late', 'متأخر', 3, '#structure?fh=late'], ['risk', 'معرّض', 2, '#structure?fh=risk'], ['need', 'يحتاج انتباهك', 5, '#structure?fh=need']]);
});
test('counts من نموذج القمرة (أطوال القوائم) لها الأولوية على العدّاد', () => {
  assert.deepEqual(execCounts({ tally: { late: 9, at_risk: 9 }, queue: 9, counts: { late: 1, risk: 0, need: 2 } }), { late: 1, risk: 0, need: 2 });
});

test('«يحتاج قرارك» سبعة على الأكثر، والفعل للاعتماد وحده', () => {
  const all = Array.from({ length: 10 }, (_, i) => ({ type: i % 2 ? 'approval' : 'seats', title: 't' + i }));
  const n = execNeeds(all);
  assert.equal(EXEC_NEED_MAX, 7);
  assert.equal(n.list.length, 7);
  assert.equal(n.more, 3);
  assert.ok(n.list.every(x => x.act === (x.type === 'approval')));
});

test('الكتل: الترتيب ثابت والسقف سبع، والحكم والأرقام دائماً', () => {
  assert.equal(EXEC_MAX_BLOCKS, 7);
  assert.deepEqual(execBlocks({}), ['verdict', 'numbers']);
  assert.deepEqual(execBlocks({ kinds: true, needs: true, targets: true }), ['verdict', 'numbers', 'kinds', 'needs', 'targets']);
  assert.ok(execBlocks({ kinds: true, needs: true, targets: true }).length <= EXEC_MAX_BLOCKS);
  assert.ok(EXEC_BLOCKS.length <= EXEC_MAX_BLOCKS);
  assert.equal(execBlocks({ kinds: true, needs: true }, 3).length, 3);
});

test('سطر الملخص لصفحات القيادة', () => {
  assert.equal(leadTallyLine({ n: 0 }), 'لا أعمال في هذا النطاق بعد');
  assert.equal(leadTallyLine({ n: 5, late: 1, at_risk: 2, on_track: 2 }), '5 أعمال · 1 متأخر · 2 معرّض · 2 على المسار');
});

test('نصوص تلميح الوضع', () => {
  assert.match(MODES.find(m => m.key === 'lead').hint, /^ملخص للقرار/);
  assert.match(MODES.find(m => m.key === 'ops').hint, /^مكتب العمل اليومي/);
});

test('كل الأعمال موقوفة: «موقوف» لا «على المسار»، وعمل واحد غير موقوف يعيد الحكم المعتاد', () => {
  const v = tallyVerdict({ n: 2, paused: 2 }, 'المجلس التنفيذي');
  assert.deepEqual([v.tone, v.head], ['muted', 'موقوف']); assert.match(v.text, /^المجلس التنفيذي: موقوف/);
  assert.equal(tallyVerdict({ n: 3, paused: 2, on_track: 1 }, 'x').tone, 'green');
  assert.equal(tallyVerdict({ n: 2, paused: 2 }, 'x', 1).tone, 'amber', 'وبند ينتظر يُذكر');
  /* state-numbers-2: ولا يصير «على المسار» لأن بنداً ينتظر */
  const w = tallyVerdict({ n: 2, paused: 2 }, 'المجلس التنفيذي', 2);
  assert.deepEqual([w.head, w.icon, w.text, w.short], ['موقوف', '🟠', 'المجلس التنفيذي: موقوف، كل الأعمال موقوفة، مع بندين يحتاجان انتباهك', 'موقوف، كل الأعمال موقوفة، مع بندين يحتاجان انتباهك']);
});
test('state-numbers-6: short هي الجملة نفسها بلا الاسم في كل حكم، ولو احتوى الاسم فاصلة أو نقطتين', () => {
  const who = 'مجلس التأسيس: الأول، والثاني';
  for (const [c, n] of [[{}, 4], [{ late: 1 }, 9], [{ late: 3 }, 4], [{ risk: 1, need: 2 }, 5], [{ need: 3 }, 5], [{ need: null }, 5], [{ paused: 4 }, 4], [{ paused: 4, need: 1 }, 4]]) {
    const v = execVerdict(c, n, who);
    assert.ok(v.short && !v.short.includes('الأول') && v.short.startsWith(v.head), JSON.stringify(c));
    assert.equal(v.text.slice(who.length).replace(/^[: ]+/, ''), v.short);
  }
  assert.ok(execVerdict({}, 0, who).short); assert.ok(hiddenVerdict(2).short);
});
