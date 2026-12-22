/* اختبارات مصفوفة البراندات (v6.11) — تشغيل: node --test 'tests/*.test.mjs' */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planStreams, cellStatus, buildMatrix, matrixVerdict, cellTasks, OTHER } from '../js/matrix-model.js';

const T0 = '2026-10-09';
const plan = (streams) => ({ tasks: streams.flatMap(([name, leaves]) => [
  { name, level: 0 }, ...leaves.map(l => ({ level: 1, ...l }))
]) });

test('تقسيم الخطة إلى مسارات بمهامها الورقية ومعالمها', () => {
  const s = planStreams({ tasks: [
    { name: 'الهوية', level: 0 }, { name: 'أ', level: 1 }, { name: 'ب', level: 1 }, { name: 'م', level: 1, milestone: true },
    { name: 'البناء', level: 0 }, { name: 'ج', level: 1 }, { name: 'ج١', level: 2 }
  ] });
  assert.deepEqual(s.map(x => [x.name, x.leaves.map(l => l.name)]), [['الهوية', ['أ', 'ب']], ['البناء', ['ج١']]]);
  assert.equal(s[0].milestones.length, 1);
});

test('حالة الخلية: أحمر وأصفر وأخضر ومكتمل ولم يبدأ', () => {
  const late = (d, x = {}) => ({ finish: d, percent: 10, ...x });
  assert.equal(cellStatus([late('2026-10-01'), late('2026-10-02'), late('2026-10-03')], T0).status, 'red');
  assert.equal(cellStatus([late('2026-10-05', { critical: true })], T0).status, 'red');
  assert.equal(cellStatus([late('2026-09-01')], T0).status, 'red');           /* أكثر من ١٤ يوماً */
  assert.equal(cellStatus([late('2026-10-05')], T0).status, 'amber');
  assert.equal(cellStatus([{ finish: '2026-11-01', percent: 30 }], T0).status, 'green');
  assert.equal(cellStatus([{ percent: 100 }], T0).status, 'done');
  assert.equal(cellStatus([{ start: '2026-12-01', finish: '2026-12-20' }], T0).status, 'idle');
  assert.equal(cellStatus([], T0).status, 'idle');
});

test('الأعمدة: المسارات المتكررة أعمدة، والفريدة في «أخرى»، والأسماء تُطبَّع', () => {
  const m = buildMatrix([
    { key: 'a', label: 'أ', plan: plan([['الهوية', [{ finish: '2026-10-01', percent: 0 }]], ['الظهور الرقمي', []], ['شيء خاص', []]]) },
    { key: 'b', label: 'ب', plan: plan([['الهويّة', [{ finish: '2026-12-01', percent: 50 }]], ['الظهور الرقمي', []]]) },
    { key: 'c', label: 'ج', plan: null }
  ], { today: T0, maxCols: 2 });
  assert.deepEqual(m.columns.map(c => c.name), ['الهوية', 'الظهور الرقمي', 'أخرى']);
  assert.equal(m.rows[0].cells[OTHER].names[0], 'شيء خاص');
  assert.equal(m.rows[1].cells[OTHER], null);
  assert.equal(m.rows[2].hasPlan, false);
  assert.equal(m.rows[2].cells[m.columns[0].key], null);
});

test('اختناق العمود والحكم', () => {
  const lateMany = Array.from({ length: 3 }, (_, i) => ({ finish: `2026-10-0${i + 1}`, percent: 0 }));
  const m = buildMatrix([
    { key: 'a', label: 'أ', plan: plan([['الظهور', lateMany], ['المالية', [{ finish: '2026-12-01', percent: 20 }]]]) },
    { key: 'b', label: 'ب', plan: plan([['الظهور', lateMany], ['المالية', [{ finish: '2026-12-01', percent: 20 }]]]) },
    { key: 'c', label: 'ج', plan: plan([['الظهور', [{ finish: '2026-12-01', percent: 5 }]], ['المالية', [{ finish: '2026-12-01', percent: 20 }]]]) }
  ], { today: T0 });
  const col = m.columns.find(c => c.name === 'الظهور');
  assert.deepEqual([col.red, col.present, col.jam], [2, 3, true]);
  const v = matrixVerdict(m, 'مشاريع');
  assert.match(v.text, /الظهور/);
  assert.equal(v.tone, 'red');
});

test('الحكم بلا خطط', () => {
  const v = matrixVerdict(buildMatrix([{ key: 'a', label: 'أ', plan: null }], { today: T0 }));
  assert.equal(v.tone, 'idle');
});

test('مهام الخلية: المتأخر أولاً ثم الحرج ثم الأقرب، والمكتمل أخيراً', () => {
  const rows = cellTasks({ leaves: [
    { name: 'تم', percent: 100, finish: '2026-10-01' },
    { name: 'قادم', finish: '2026-10-20' },
    { name: 'حرج', finish: '2026-10-15', critical: true },
    { name: 'متأخر', finish: '2026-10-02' }
  ] }, T0);
  assert.deepEqual(rows.map(r => r.name), ['متأخر', 'حرج', 'قادم', 'تم']);
});

test('العدد والمعدود بالعربية', async () => {
  const { arCount } = await import('../js/matrix-model.js');
  const w = ['مسار أحمر', 'مساران أحمران', 'مسارات حمراء', 'مساراً أحمر'];
  assert.equal(arCount(1, w), 'مسار أحمر واحد');
  assert.equal(arCount(2, w), 'مساران أحمران');
  assert.equal(arCount(5, w), '5 مسارات حمراء');
  assert.equal(arCount(12, w), '12 مساراً أحمر');
  assert.equal(arCount(1, ['مهمة متأخرة', '', '', '']), 'مهمة متأخرة واحدة');
});

/* v6.56: صفوف مبنية كما يبنيها العرض (health: healthOfItem) — حكم الصف يطابق healthOfItem لا الحساب من الخطة وحدها */
test('حكم الصف = healthOfItem (مراحل فقط، ملخص المخطِّط متأخر، criticalLate)', async () => {
  const { healthOfItem } = await import('../js/health-model.js');
  const T = '2026-10-15';
  const okPlan = { tasks: [{ name: 'أ', start: '2026-10-01', finish: '2026-12-31', percent: 20, duration: 60 }] };
  const items = [
    { id: 'ph', name: 'مراحل' },                                   /* بلا خطة، مرحلة يدوية متأخرة */
    { id: 'sm', name: 'ملخص', planner_project_id: 'sm' },           /* ملخص المخطِّط يقول متأخر */
    { id: 'cr', name: 'حرج', planner_project_id: 'cr' },            /* إشارات الخطة: مهمة حرجة متأخرة */
    { id: 'ok', name: 'سليم', planner_project_id: 'ok' }
  ];
  const store = {
    full: { project_phases: [{ item_id: 'ph', status: 'in_progress', end_date: '2026-10-01' }] },
    planDataOf: (r) => (r.planner_project_id ? okPlan : null),
    planOf: (r) => (r.planner_project_id === 'sm' ? { health: 'late' } : null),
    planSignals: new Map([['cr', { criticalLate: 2 }]])
  };
  const rows = items.map(raw => ({ key: raw.id, label: raw.name, plan: store.planDataOf(raw), adhoc: 0,
    health: healthOfItem(store, raw, T) }));
  const m = buildMatrix(rows, { today: T });
  for (const raw of items) assert.equal(m.rows.find(r => r.key === raw.id).health, healthOfItem(store, raw, T), raw.id);
  assert.equal(m.rows.find(r => r.key === 'sm').health, 'late');
  assert.equal(m.rows.find(r => r.key === 'cr').health, 'late');
  assert.equal(m.rows.find(r => r.key === 'ok').health, 'on_track');
  /* بلا health ممرّر يُعاد الحساب من الخطة فقط (ملخص المخطِّط غائب) */
  const bare = buildMatrix([{ key: 'sm', label: 'x', plan: okPlan }], { today: T });
  assert.equal(bare.rows[0].health, 'on_track');
});

/* v6.58 */
test('D-11 نسبة الخلية موزونة بالمدة، وD-10 «تأخر البدء»', () => {
  const c = cellStatus([{ duration: 9, percent: 100 }, { duration: 1, percent: 0, finish: '2026-12-01' }], T0);
  assert.equal(c.pct, 90);
  assert.equal(cellStatus([{ start: '2026-10-01', finish: '2026-11-30', percent: 0 }], T0).status, 'late_start');
  assert.equal(cellStatus([{ start: '2026-10-01', finish: '2026-11-30', percent: 10 }], T0).status, 'green');
});

test('L-03 الحكم لا يطمئن مع ما بلا خطة أو تجاوز حد العمل', () => {
  const ok = plan([['أ', [{ finish: '2026-12-01', percent: 50 }]]]);
  const m = buildMatrix([{ key: 'a', label: 'أ', plan: ok }, { key: 'b', label: 'ب', plan: null }], { today: T0 });
  const v = matrixVerdict(m);
  assert.notEqual(v.tone, 'good');
  assert.match(v.sub, /عمل واحد بلا ربط بالمخطِّط/);
  const v2 = matrixVerdict(buildMatrix([{ key: 'a', label: 'أ', plan: ok }], { today: T0 }), 'work', { wip: [{ name: 'بصيرة' }] });
  assert.equal(v2.tone, 'amber');
  assert.match(v2.sub, /تجاوز حد العمل في بصيرة/);
  assert.equal(matrixVerdict(buildMatrix([{ key: 'a', label: 'أ', plan: ok }], { today: T0 })).tone, 'good');
  const v3 = matrixVerdict(buildMatrix([{ key: 'a', label: 'أ', plan: ok }], { today: T0 }), 'work', { lateWorks: 3 });   /* P1a: لا «بلا تعثر» مطمئنة وفي النطاق أعمال متأخرة */
  assert.equal(v3.tone, 'amber'); assert.match(v3.text, /المتأخر/);
});

test('D-12 علامة الملخص من plan-normalize تتقدم على الترتيب', () => {
  const s = planStreams({ tasks: [{ name: 'س', level: 0, isSummary: false }, { name: 'ورقة', level: 1, isSummary: false }] });
  assert.equal(s[0].leaves.length, 2);
});
