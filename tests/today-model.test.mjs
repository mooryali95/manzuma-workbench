/* اختبارات صفحة «اليوم» (v6.17) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildToday, headline, councilLine, greeting, countAr } from '../js/today-model.js';
import { todayISO } from '../js/tasks-model.js';

const NOW = Date.parse('2026-10-09T09:00:00');
const T0 = todayISO(NOW);
const Y = todayISO(NOW - 86400000);
const task = (id, o = {}) => ({ id, title: 't' + id, link_level: 'item', link_id: 'j1', done: false, created_at: '2026-10-01', ...o });
const orbit = (o = {}) => ({ items: [], sectors: [], decisions: [], late: 0, neck: null, ...o });

test('greeting follows the hour', () => {
  assert.equal(greeting(Date.parse('2026-10-09T08:00:00')), 'صباح الخير');
  assert.equal(greeting(Date.parse('2026-10-09T19:00:00')), 'مساء الخير');
});

test('countAr uses dual forms', () => {
  const f = ['قرار واحد', 'قراران', 'قرارات'];
  assert.equal(countAr(1, f), 'قرار واحد');
  assert.equal(countAr(2, f), 'قراران');
  assert.equal(countAr(5, f), '5 قرارات');
});

test('focus: decisions first, then overdue, then today; unsure captures collapse into one row', () => {
  const tasks = [
    task(1, { due_date: T0 }),
    task(2, { due_date: Y }),
    task(3, { due_date: '2026-12-01' }),
    task(4, { is_new: true, link_level: null, link_id: null }),
    task(5, { is_new: true, confidence: 'low', due_date: Y }),
    task(6, { due_date: Y, done: true })
  ];
  const all = orbit({ decisions: [{ id: 'd1', decision: 'اعتماد', decisionDays: 3 }] });
  const m = buildToday({ tasks, all, now: NOW });
  assert.deepEqual(m.focus.map(f => f.kind), ['decision', 'overdue', 'today', 'unsure']);
  assert.equal(m.focus[1].task.id, 2);
  assert.equal(m.counts.unsure, 2);
  assert.equal(m.counts.overdue, 1, 'low-confidence capture is not counted as overdue');
  assert.equal(m.headline, 'قرار واحد ينتظرك، مهمة متأخرة، مهمة اليوم.');
});

test('non-owner does not get decisions in focus', () => {
  const all = orbit({ decisions: [{ id: 'd1', decision: 'x', decisionDays: 0 }] });
  const m = buildToday({ tasks: [], all, isOwner: false, now: NOW });
  assert.equal(m.focus.length, 0);
  assert.match(m.headline, /ينتظر Value/);
  assert.equal(m.headline[m.headline.indexOf('Value') + 5], '\u200F', 'علامة الاتجاه بعد الاسم: الرقم التالي لا يقفز إلى يمينه');
});

test('limit caps focus and reports the rest', () => {
  const tasks = Array.from({ length: 9 }, (_, i) => task(i, { due_date: Y }));
  const m = buildToday({ tasks, now: NOW, limit: 6 });
  assert.equal(m.focus.length, 6);
  assert.equal(m.more, 3);
});

test('calm day headline', () => {
  assert.equal(headline({ decisions: 0, overdue: 0, today: 0, unsure: 0 }), 'لا شيء عاجل اليوم. كل شيء في مساره.');
  assert.match(headline({ decisions: 0, overdue: 0, today: 0, unsure: 2 }), /راجع ما التقطته/);
});

test('councils: the one needing attention sorts first', () => {
  const calm = { council: { id: 'a', name_ar: 'أ' }, model: orbit({ items: [{}], sectors: [{ open: 2 }] }) };
  const hot = { council: { id: 'b', name_ar: 'ب' }, model: orbit({ items: [{}], sectors: [{ open: 1 }], decisions: [{}, {}], late: 1 }) };
  const m = buildToday({ councils: [calm, hot], now: NOW });
  assert.deepEqual(m.councils.map(c => c.id), ['b', 'a']);
  assert.equal(m.councils[0].tone, 'warn');
  assert.deepEqual(m.councils[0].facts, ['قراران معلّقان', 'عمل متأخر']);
  assert.deepEqual(m.councils[1].facts, ['على المسار']);
  assert.equal(councilLine({ id: 'c', name_ar: 'ج' }, orbit()).tone, 'idle');
});

test('countAr: من 11 فصاعداً مفرد منصوب حين يُعطى', () => {
  const f = ['قرار واحد', 'قراران', 'قرارات', 'قراراً'];
  assert.equal(countAr(10, f), '10 قرارات');
  assert.equal(countAr(11, f), '11 قراراً');
  assert.equal(countAr(11, f.slice(0, 3)), '11 قرارات');
});

test('v6.39: صحة الأعمال المفتوحة من خططها', async () => {
  const { workHealth } = await import('../js/today-model.js');
  const h = workHealth([
    { stage: 'execute', planId: 'a', planHealth: 'late' }, { stage: 'execute', planId: 'b', criticalLate: 2 },
    { stage: 'plan', planId: 'c', planHealth: 'at_risk' }, { stage: 'plan', planId: 'd', planHealth: 'on_track' },
    { stage: 'define' }, { stage: 'deliver', planId: 'e', planHealth: 'late' }]);
  assert.deepEqual(h, { late: 2, risk: 1, ok: 1, noPlan: 1, total: 5 });
});

/* v6.55 */
import { decisionHref, healthHref } from '../js/today-model.js';
test('decisionHref يحمل المجلس والبند', () => {
  assert.equal(decisionHref({ id: 7, council: { id: 3 } }), '#orbit?c=3&i=7');
  assert.equal(decisionHref({ id: 7 }), '#orbit?i=7');
  assert.equal(decisionHref(null), '#orbit');
});
test('healthHref: رقم الصحة يفتح قائمة أعماله بالحكم نفسه، لا المصفوفة ولا الخطة (P1a)', () => {
  assert.equal(healthHref('late'), '#structure?fh=late&f_o=');
  assert.equal(healthHref('at_risk', { orgId: 'o1' }), '#structure?fh=risk&f_o=o1');
  assert.equal(healthHref('on_track'), '#structure?fh=ok&f_o=');
  assert.equal(healthHref('noplan', { orgId: 'o1', brandId: 'b1' }), '#structure?fh=noplan&f_o=o1&f_b=b1');
});

/* ─── v6.58 D-15: حصة «ابدأ بهذا» ─── */
test('v6.58 D-15: 3 قرارات على الأكثر ثم المتأخر ثم الباقي، و+N', () => {
  const decs = Array.from({ length: 6 }, (_, i) => ({ id: 'd' + i, decision: 'x', decisionDays: i }));
  const tasks = [task(1, { due_date: Y }), task(2, { due_date: Y }), task(3, { due_date: T0 })];
  const m = buildToday({ tasks, all: orbit({ decisions: decs }), now: NOW, limit: 6 });
  assert.deepEqual(m.focus.map(f => f.kind), ['decision', 'decision', 'decision', 'overdue', 'overdue', 'today']);
  assert.equal(m.more, 3);
  const few = buildToday({ tasks: [task(1, { due_date: T0 })], all: orbit({ decisions: decs.slice(0, 2) }), now: NOW, limit: 6 });
  assert.deepEqual(few.focus.map(f => f.kind), ['decision', 'decision', 'today']);
  assert.equal(few.more, 0);
});

test('v6.58 L-01: سطر المجلس يعرض neck.max لا المجموع', () => {
  const l = councilLine({ id: 'a', name_ar: 'أ' }, orbit({ items: [{}], sectors: [{ open: 2 }], neck: { stage: 'plan', total: 2781, days: 2781, max: 171, count: 30 } }));
  assert.deepEqual(l.facts, ['أطول وقوف 171 يوماً']);
});
