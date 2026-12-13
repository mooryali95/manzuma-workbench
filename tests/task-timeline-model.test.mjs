/* اختبارات الخط الزمني لمهامي (v6.44) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  spanOf, axisRange, axisTicks, applyDrag, patchFor, timelineGroups, dayAtX, duePatch, addDays, diffDays,
  periodRange, overlaps, fitRange, sorter, groupOf, periodOf
} from '../js/task-timeline-model.js';

test('الامتداد: بلا موعد لا شريط، وبلا بداية يوم واحد، والبداية بعد الموعد تُهمل', () => {
  assert.equal(spanOf({ title: 'x' }), null);
  assert.deepEqual(spanOf({ due_date: '2026-10-20' }), { start: '2026-10-20', end: '2026-10-20', days: 1 });
  assert.deepEqual(spanOf({ start_date: '2026-10-18', due_date: '2026-10-20' }), { start: '2026-10-18', end: '2026-10-20', days: 3 });
  assert.equal(spanOf({ start_date: '2026-10-25', due_date: '2026-10-20' }).start, '2026-10-20');
});

test('حساب الأيام عبر نهاية الشهر والسنة', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(diffDays('2026-02-27', '2026-03-02'), 3);
});

test('السحب: التحريك يحفظ المدة، وتغيير الطرف لا يتجاوز الآخر', () => {
  const s = { start: '2026-10-10', end: '2026-10-12' };
  assert.deepEqual(applyDrag(s, 'move', 5), { start: '2026-10-15', end: '2026-10-17' });
  assert.deepEqual(applyDrag(s, 'end', 3), { start: '2026-10-10', end: '2026-10-15' });
  assert.deepEqual(applyDrag(s, 'end', -9), { start: '2026-10-10', end: '2026-10-10' });
  assert.deepEqual(applyDrag(s, 'start', -2), { start: '2026-10-08', end: '2026-10-12' });
  assert.deepEqual(applyDrag(s, 'start', 9), { start: '2026-10-12', end: '2026-10-12' });
});

test('الحفظ: قبل الترحيل الموعد وحده، وبعده بداية فقط لما يزيد عن يوم', () => {
  assert.deepEqual(patchFor({ start: '2026-10-10', end: '2026-10-12' }, false), { due_date: '2026-10-12' });
  assert.deepEqual(patchFor({ start: '2026-10-10', end: '2026-10-12' }, true), { start_date: '2026-10-10', due_date: '2026-10-12' });
  assert.deepEqual(patchFor({ start: '2026-10-12', end: '2026-10-12' }, true), { start_date: null, due_date: '2026-10-12' });
});

test('تغيير الموعد من القائمة يحترم قيد البداية ≤ الموعد', () => {
  const t = { start_date: '2026-10-10', due_date: '2026-10-12' };
  assert.deepEqual(duePatch({ due_date: '2026-10-12' }, '2026-10-20'), { due_date: '2026-10-20' });
  assert.deepEqual(duePatch(t, '2026-10-20'), { due_date: '2026-10-20', start_date: '2026-10-10' });
  assert.deepEqual(duePatch(t, '2026-10-05'), { due_date: '2026-10-05', start_date: null });
  assert.deepEqual(duePatch(t, '2026-10-19', { keepSpan: true }), { due_date: '2026-10-19', start_date: '2026-10-17' });
  assert.deepEqual(duePatch(t, null), { due_date: null, start_date: null });
});

test('المحور: يحوي اليوم وكل المهام، يبدأ الأحد، ولا يقل عن حده الأدنى', () => {
  const r = axisRange([{ start: '2026-11-03', end: '2026-12-20' }], 'week', '2026-10-15');
  assert.equal(new Date(r.from + 'T00:00:00Z').getUTCDay(), 0);
  assert.ok(r.from <= '2026-10-15');
  assert.ok(addDays(r.from, r.days - 1) >= '2026-12-20');
  assert.ok(r.days >= 126);
  const m = axisRange([], 'month', '2026-10-15');
  assert.equal(m.from, '2026-09-01');
  assert.ok(m.days >= 365);
});

test('التدرّج: أيام بنهاية أسبوع (الجمعة والسبت)، وأسابيع تغطي النطاق بلا فجوات', () => {
  const d = axisTicks('2026-10-11', 14, 'day');
  assert.equal(d.bottom.length, 14);
  assert.deepEqual(d.bottom.filter(x => x.weekend).map(x => x.iso), ['2026-10-16', '2026-10-17', '2026-10-23', '2026-10-24']);
  assert.equal(d.top.length, 1);
  const w = axisTicks('2026-10-11', 28, 'week');
  assert.equal(w.bottom.length, 4);
  assert.equal(w.bottom.reduce((s, x) => s + x.span, 0), 28);
  const m = axisTicks('2026-12-01', 62, 'month');
  assert.deepEqual(m.top.map(x => x.label), ['2026', '2027']);
  assert.equal(m.bottom[1].first, true);
});

test('المجموعات: المجلس ثم منظومة قيمة ثم الصندوق، وبلا موعد في الدُرج العاجل أولاً', () => {
  const councils = [{ id: 'c1', name_ar: 'منظومة' }, { id: 'c2', name_ar: 'مهر' }];
  const tasks = [
    { id: 1, title: 'ب', due_date: '2026-10-20', link_level: 'item', link_id: 'x', _c: 'c2' },
    { id: 2, title: 'أ', due_date: '2026-10-18', link_level: 'item', link_id: 'y', _c: 'c1' },
    { id: 3, title: 'ج', due_date: '2026-10-16', link_level: null },
    { id: 4, title: 'د', due_date: '2026-10-16', link_level: 'cmo', link_id: 'cmo' },
    { id: 5, title: 'هـ', link_level: 'item', link_id: 'x', priority: 1 },
    { id: 6, title: 'و', link_level: 'item', link_id: 'x', priority: 3 }
  ];
  const { groups, undated } = timelineGroups(tasks, { councilOf: (t) => t._c || null, councils });
  assert.deepEqual(groups.map(g => g.key), ['c1', 'c2', '_cmo', '_inbox']);
  assert.deepEqual(undated.map(t => t.id), [6, 5]);
});

test('اليوم تحت المؤشر في RTL وLTR', () => {
  const rect = { left: 100, right: 500 };
  assert.equal(dayAtX(495, rect, 16, true), 0);
  assert.equal(dayAtX(500 - 33, rect, 16, true), 2);
  assert.equal(dayAtX(100 + 33, rect, 16, false), 2);
});

test('الفترات: الأسبوع من الأحد، والشهر والربع بحدودهما، والقادمة من اليوم', () => {
  assert.deepEqual(periodRange('week', '2026-10-15'), { start: '2026-10-11', end: '2026-10-17' });
  assert.deepEqual(periodRange('month', '2026-02-10'), { start: '2026-02-01', end: '2026-02-28' });
  assert.deepEqual(periodRange('quarter', '2026-11-03'), { start: '2026-10-01', end: '2026-12-31' });
  assert.deepEqual(periodRange('next30', '2026-10-15'), { start: '2026-10-15', end: '2026-11-13' });
  assert.equal(periodRange('', '2026-10-15'), null);
  assert.equal(periodOf('bogus'), '');
  assert.equal(groupOf('bogus'), 'council');
});

test('التقاطع: مهمة تمتد عبر حد الفترة تظهر فيها', () => {
  const r = { start: '2026-10-11', end: '2026-10-17' };
  assert.equal(overlaps({ start: '2026-10-05', end: '2026-10-11' }, r), true);
  assert.equal(overlaps({ start: '2026-10-17', end: '2026-10-30' }, r), true);
  assert.equal(overlaps({ start: '2026-10-01', end: '2026-10-10' }, r), false);
  assert.equal(overlaps({ start: '2026-10-01', end: '2026-10-10' }, null), true);
});

test('المحور على الفترة: يبدأ الأحد ويغطيها كلها', () => {
  const f = fitRange({ start: '2026-10-15', end: '2026-11-13' }, 'week');
  assert.equal(new Date(f.from + 'T00:00:00Z').getUTCDay(), 0);
  assert.ok(addDays(f.from, f.days - 1) >= '2026-11-13');
  const m = fitRange({ start: '2026-10-01', end: '2026-12-31' }, 'month');
  assert.deepEqual(m, { from: '2026-10-01', days: 92 });
});

test('التجميع بالمسؤول والأولوية وبلا تجميع، وامتداد كل مجموعة', () => {
  const T = [
    { id: 1, title: 'أ', due_date: '2026-10-20', start_date: '2026-10-12', link_level: 'cmo', assignee: 'سارة', priority: 3 },
    { id: 2, title: 'ب', due_date: '2026-10-25', link_level: 'cmo', assignee: 'سارة', priority: 1 },
    { id: 3, title: 'ج', due_date: '2026-10-18', link_level: 'cmo', priority: 2 }
  ];
  const a = timelineGroups(T, { by: 'assignee' }).groups;
  assert.deepEqual(a.map(g => g.label), ['أنا', 'سارة']);
  assert.deepEqual([a[1].start, a[1].end, a[1].urgent], ['2026-10-12', '2026-10-25', 1]);
  assert.deepEqual(timelineGroups(T, { by: 'priority' }).groups.map(g => g.label), ['عاجلة', 'مهمة', 'عادية']);
  const n = timelineGroups(T, { by: 'none', sort: 'due' }).groups;
  assert.equal(n.length, 1);
  assert.deepEqual(n[0].tasks.map(t => t.id), [3, 1, 2]);
  assert.deepEqual(T.slice().sort(sorter('priority')).map(t => t.id), [1, 3, 2]);
});
