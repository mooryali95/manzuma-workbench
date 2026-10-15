/* اختبارات تطبيع خطة المخطِّط والمزامنة (v6.30). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizePlan, isoDay } from '../js/plan-normalize.js';
import { planToPhases } from '../js/plan-phases.js';
import { planSignals } from '../js/orbit-model.js';

test('التاريخ: الطابع الزمني يُقرأ بتوقيت الرياض', () => {
  assert.equal(isoDay('2026-10-04'), '2026-10-04');
  assert.equal(isoDay('2026-10-03T21:00:00.000Z'), '2026-10-04');   /* منتصف ليل الرياض */
  assert.equal(isoDay(''), null);
  assert.equal(isoDay('غير تاريخ'), null);
});

test('تواريخ محفوظة (_start/_finish): تُستعمل كما هي، والتجميعية تُحسب', () => {
  const n = normalizePlan({ id: 7, name: 'خطة', tasks: [
    { id: 1, name: 'التأسيس', level: 0 },
    { id: 2, name: 'تحليل', level: 1, duration: 4, percent: 100, _start: '2026-10-03T21:00:00Z', _finish: '2026-10-07T21:00:00Z', _critical: true },
    { id: 3, name: 'تصميم', level: 1, duration: 4, percent: 50, _start: '2026-10-08T21:00:00Z', _finish: '2026-10-12T21:00:00Z' },
    { id: 4, name: 'اعتماد', level: 1, milestone: true, _start: '2026-10-12T21:00:00Z', _finish: '2026-10-12T21:00:00Z' }] });
  assert.equal(n.dates, 'stored');
  assert.equal(n.id, '7');
  assert.deepEqual([n.tasks[0].start, n.tasks[0].finish], ['2026-10-04', '2026-10-13']);
  assert.equal(n.tasks[0].percent, 75);
  assert.equal(n.tasks[1].critical, true);
  assert.equal(n.overall_pct, 75);
  assert.ok(!('deps' in n.tasks[0]));
  const ph = planToPhases(n, 'item1', '2026-10-10');
  assert.equal(ph.length, 1);
  assert.equal(ph[0].start_date, '2026-10-04');
});

test('بلا تواريخ ومعه ملخص المخطِّط: المراحل والمعالم من الملخص', () => {
  const n = normalizePlan({ id: 'a', name: 'خطة', tasks: [{ id: 1, name: 'x', duration: 3 }] }, {
    pct: 40, taskCount: 12, health: 'late',
    phases: [{ id: 'p2', name: 'التنفيذ', start: '2026-11-01', finish: '2026-12-01', pct: 10 }, { id: 'p1', name: 'التخطيط', start: '2026-10-01', finish: '2026-10-30', pct: 100 }],
    milestones: [{ id: 'm1', name: 'اعتماد الخطة', date: '2026-10-30', done: true }] });
  assert.equal(n.dates, 'summary');
  assert.deepEqual(n.tasks.map(t => t.name), ['التخطيط', 'اعتماد الخطة', 'التنفيذ']);
  assert.equal(n.overall_pct, 40);
  assert.equal(n.task_count, 12);
  assert.equal(n.health, 'late');
  const ph = planToPhases(n, 'i', '2026-11-10');
  assert.equal(ph.length, 2);
  assert.equal(ph[0]._milestones.length, 1);
  assert.equal(planSignals(n, Date.parse('2026-11-10')).lastMilestone, '2026-10-30');
});

test('بلا تواريخ ولا ملخص: جدولة بأيام العمل والتبعيات', () => {
  /* 2026-10-04 أحد؛ الجمعة والسبت عطلة */
  const n = normalizePlan({ id: 'b', projectStart: '2026-10-04', calendar: { weekendDays: [5, 6], holidays: [] }, tasks: [
    { id: 'A', name: 'أ', duration: 5, percent: 100 },
    { id: 'B', name: 'ب', duration: 2, deps: [{ id: 'A', type: 'FS' }] },
    { id: 'C', name: 'معلم', milestone: true, deps: [{ id: 'B' }] }] });
  assert.equal(n.dates, 'computed');
  assert.deepEqual([n.tasks[0].start, n.tasks[0].finish], ['2026-10-04', '2026-10-08']);
  assert.deepEqual([n.tasks[1].start, n.tasks[1].finish], ['2026-10-11', '2026-10-12']);   /* بعد العطلة */
  assert.equal(n.tasks[2].start, '2026-10-13');
  assert.equal(n.overall_pct, 71);   /* (100×5 + 0×2) ÷ 7 */
});

test('خطة فارغة أو تالفة لا تكسر المزامنة', () => {
  assert.equal(normalizePlan(null).dates, 'none');
  assert.equal(normalizePlan({ tasks: 'x' }).tasks.length, 0);
});

test('نسخة الدالة مطابقة لملف التطبيق', () => {
  const a = readFileSync(new URL('../js/plan-normalize.js', import.meta.url), 'utf8');
  const fn = readFileSync(new URL('../supabase/functions/planner-sync/index.ts', import.meta.url), 'utf8');
  const b = fn.split(/\/\/ ─── BEGIN plan-normalize\.js.*\n/)[1]?.split('// ─── END plan-normalize.js ───')[0];
  assert.equal(b, a, 'انسخ js/plan-normalize.js بين علامتي BEGIN وEND في planner-sync/index.ts');
});

test('الترحيل: لا كتابة للأعضاء على نسخة الخطط، والسر محصور في service_role', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_30_planner_sync.sql', import.meta.url), 'utf8');
  assert.match(sql, /REVOKE INSERT, UPDATE, DELETE ON public\.wb_plans, public\.wb_plan_sync FROM authenticated/);
  assert.match(sql, /GRANT\s+EXECUTE ON FUNCTION public\.wb_planner_sync_secret\(\) TO service_role/);
  assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.wb_planner_sync_secret\(\) FROM anon, authenticated, public/);
  const fn = readFileSync(new URL('../supabase/functions/planner-sync/index.ts', import.meta.url), 'utf8');
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(fn.split('\n').filter(l => /planner\./.test(l)).join('\n')), 'لا كتابة في المخطِّط');
});

import { plannedActual, plannedCurve, baselineOf, baselineShift } from '../js/plan-normalize.js';
const P = { tasks: [
  { id: 'a', name: 'أ', level: 0, start: '2026-10-01', finish: '2026-10-10', percent: 100, duration: 10 },
  { id: 'b', name: 'ب', level: 0, start: '2026-10-11', finish: '2026-10-20', percent: 20, duration: 10 },
  { id: 'm', name: 'م', level: 0, start: '2026-10-20', finish: '2026-10-20', milestone: true }] };

test('المخطط والفعلي ليوم، والمنحنى من البداية للنهاية', () => {
  assert.deepEqual(plannedActual(P, '2026-10-15'), { planned: 75, actual: 60 });
  assert.deepEqual(plannedActual(P, '2026-09-01'), { planned: 0, actual: 60 });
  const c = plannedCurve(P, 5);
  assert.equal(c.length, 5);
  assert.equal(c[0].day, '2026-10-01');
  assert.equal(c[4].planned, 100);
  assert.deepEqual(plannedCurve({ tasks: [] }), []);
});

test('خط الأساس: لقطة ثم انزياح بالأيام', () => {
  const base = baselineOf(P, '2026-10-01');
  assert.equal(base.end, '2026-10-20');
  const moved = { tasks: P.tasks.map(t => t.id === 'b' ? { ...t, finish: '2026-10-25' } : t) };
  const s = baselineShift(moved, base);
  assert.equal(s.end, 5);
  assert.equal(s.byTask.get('b'), 5);
  assert.equal(s.byTask.get('a'), 0);
  assert.equal(baselineShift(P, null), null);
});
