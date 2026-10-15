/* اختبارات تعديل خطة المخطِّط من اللوحة (v6.41). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyOps, viewOf, describeChanges, cleanValue, summarizePlan } from '../js/plan-ops.js';

const plan = () => ({
  id: 'p1', name: 'خطة', projectStart: '2026-10-04', uid: 5, updated: 100,
  calendar: { weekendDays: [5, 6], holidays: [] },
  tasks: [
    { id: 't1', name: 'المرحلة الأولى', level: 0, duration: 0 },
    { id: 't2', name: 'تحليل', level: 1, duration: 5, percent: 20, deps: [] },
    { id: 't3', name: 'تصميم', level: 1, duration: 3, deps: [{ id: 't2', type: 'FS', lag: 0 }],
      comments: [{ id: 'c1', at: 1, by: 'a@x', text: 'قديم' }], activity: [{ at: 1, by: 'a@x', field: 'name', label: 'الاسم' }] },
    { id: 't4', name: 'تسليم', level: 0, duration: 0, milestone: true, deps: [{ id: 't3', type: 'FS', lag: 0 }] }
  ]
});

test('تعديل حقل: يُكتب، ويُسجَّل في سجل البند باسم صاحبه، ولا يُمَسّ الأصل', () => {
  const d = plan();
  const r = applyOps(d, [{ op: 'set', id: 't2', field: 'duration', from: 5, value: 8 }], { by: 'o@x', at: 500 });
  assert.deepEqual(r.errors, []);
  assert.equal(r.doc.tasks[1].duration, 8);
  assert.equal(d.tasks[1].duration, 5, 'الأصل لا يُمَسّ');
  const log = r.doc.tasks[1].activity.at(-1);
  assert.equal(log.by, 'o@x'); assert.equal(log.field, 'duration'); assert.equal(log.at, 500);
  assert.equal(r.doc.updated, 500);
  assert.equal(r.doc.tasks[2].comments.length, 1, 'التعليقات القائمة باقية');
});

test('تعارض: قيمة تغيّرت في المخطِّط بعد أن رآها المستخدم، فلا يُكتب شيء', () => {
  const d = plan(); d.tasks[1].duration = 6;          /* غيّرها غيرنا */
  const r = applyOps(d, [
    { op: 'set', id: 't2', field: 'duration', from: 5, value: 8 },
    { op: 'set', id: 't3', field: 'name', from: 'تصميم', value: 'تصميم أولي' }
  ]);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].theirs, 6); assert.equal(r.conflicts[0].mine, 8);
  assert.equal(r.doc, d, 'لا نسخة جديدة');
});

test('ليس تعارضاً: غيّرها الطرفان إلى القيمة نفسها، أو غيّر غيرنا حقلاً آخر', () => {
  const d = plan(); d.tasks[1].duration = 8; d.tasks[1].name = 'تحليل المتطلبات';
  const r = applyOps(d, [{ op: 'set', id: 't2', field: 'duration', from: 5, value: 8 },
                         { op: 'set', id: 't2', field: 'percent', from: 20, value: 50 }]);
  assert.deepEqual(r.conflicts, []);
  assert.equal(r.doc.tasks[1].name, 'تحليل المتطلبات', 'تعديل الآخر باقٍ');
  assert.equal(r.doc.tasks[1].percent, 50);
});

test('إضافة بند بعد كتلة، وبند فرعي، ومعرّفات بصيغة المخطِّط', () => {
  const r = applyOps(plan(), [
    { op: 'add', ref: 'new-1', after: 't1', name: 'مرحلة ثانية', duration: 4 },
    { op: 'add', ref: 'new-2', after: 'new-1', child: true, name: 'بناء', duration: 2 },
    { op: 'set', id: 'new-2', field: 'deps', value: [{ id: 't3' }] }
  ]);
  assert.deepEqual(r.errors, []);
  const names = r.doc.tasks.map(t => t.name);
  assert.deepEqual(names, ['المرحلة الأولى', 'تحليل', 'تصميم', 'مرحلة ثانية', 'بناء', 'تسليم']);
  assert.equal(r.doc.tasks[3].id, 't5'); assert.equal(r.doc.tasks[4].id, 't6');
  assert.equal(r.doc.tasks[4].level, 1);
  assert.deepEqual(r.doc.tasks[4].deps, [{ id: 't3', type: 'FS', lag: 0 }]);
  assert.equal(r.doc.uid, 7);
  assert.deepEqual(r.refs, { 'new-1': 't5', 'new-2': 't6' });
});

test('حذف بند أب يحذف ما تحته ويُسقط السوابق المشيرة إليه', () => {
  const r = applyOps(plan(), [{ op: 'remove', id: 't1' }]);
  assert.deepEqual(r.doc.tasks.map(t => t.id), ['t4']);
  assert.deepEqual(r.doc.tasks[0].deps, []);
  assert.deepEqual(r.removed, ['المرحلة الأولى', 'تحليل', 'تصميم']);
});

test('نقل كتلة وتغيير مستواها', () => {
  const r = applyOps(plan(), [{ op: 'move', id: 't3', after: 't4', level: 0 }]);
  assert.deepEqual(r.doc.tasks.map(t => t.id), ['t1', 't2', 't4', 't3']);
  assert.equal(r.doc.tasks[3].level, 0);
});

test('الموانع: تبعية دائرية، وسابقة على مهمة أب، وبند مربوط، ومعلَم مقفل، وقيم خاطئة', () => {
  assert.match(applyOps(plan(), [{ op: 'set', id: 't2', field: 'deps', value: [{ id: 't3' }] }]).errors[0], /دائرية/);
  assert.match(applyOps(plan(), [{ op: 'set', id: 't4', field: 'deps', value: [{ id: 't1' }] }]).errors[0], /مهمة أب/);
  const d = plan(); d.tasks[2].link = { planId: 'x' };
  assert.match(applyOps(d, [{ op: 'set', id: 't3', field: 'name', value: 'س' }]).errors[0], /مربوط/);
  const m = plan(); m.tasks[3].lock = { date: '2026-11-01' };
  assert.match(applyOps(m, [{ op: 'set', id: 't4', field: 'manualStart', value: '2026-12-01' }]).errors[0], /مقفل/);
  assert.equal(applyOps(m, [{ op: 'set', id: 't4', field: 'percent', value: 100 }]).errors.length, 0, 'الإنجاز مسموح');
  assert.ok(cleanValue('percent', 140).error);
  assert.ok(cleanValue('name', '  ').error);
  assert.ok(cleanValue('manualStart', '2026-13-40').error);
  assert.ok(cleanValue('owner', 'x').error, 'حقل خارج القائمة');
});

test('تعليق يُضاف بصيغة المخطِّط', () => {
  const r = applyOps(plan(), [{ op: 'comment', id: 't2', text: 'تأخر المورد' }], { by: 'o@x' });
  assert.equal(r.doc.tasks[1].comments[0].text, 'تأخر المورد');
  assert.equal(r.doc.tasks[1].comments[0].by, 'o@x');
  assert.match(describeChanges(r), /تعليق/);
});

test('العرض والملخص بمحرك المخطِّط: التواريخ تتبع السوابق', () => {
  const r = applyOps(plan(), [{ op: 'set', id: 't2', field: 'duration', from: 5, value: 10 }]);
  const v = viewOf(r.doc);
  const t3 = v.find(t => t.id === 't3'), t2 = v.find(t => t.id === 't2');
  assert.ok(t3.start > t2.finish);
  assert.equal(v[0].isSummary, true);
  const s = summarizePlan(r.doc, new Date('2026-10-05'));
  assert.equal(s.planId, 'p1');
  assert.equal(s.finish, v.find(t => t.id === 't4').finish);
  assert.match(describeChanges(r), /«تحليل»: المدة/);
});

test('نسخ الدالة مطابقة لملفات التطبيق (js/ ← supabase/functions/_shared/)', () => {
  for (const f of ['plan-normalize.js', 'plan-ops.js', 'plan-events.js', ...['scheduler', 'progress', 'planSummary', 'activity', 'ids', 'links'].map(n => `planner-engine/${n}.js`)]) {
    const a = readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
    const b = readFileSync(new URL(`../supabase/functions/_shared/${f}`, import.meta.url), 'utf8');
    assert.equal(b, a, `انسخ js/${f} إلى supabase/functions/_shared/${f}`);
  }
});

import { eventsSince, structureEvents, eventLine, unseen } from '../js/plan-events.js';

test('أحداث الخطة: ما بعد اللحظة وحده، بنص مقروء، وبلا ما صنعته أنا', () => {
  const doc = { id: 'p9', tasks: [{ id: 't1', name: 'تحليل',
    activity: [{ at: 100, by: 'a@x', field: 'duration', label: 'المدة', from: '{n} يوم', fromVars: { n: 5 }, to: '{n} يوم', toVars: { n: 8 } },
               { at: 50, by: 'a@x', field: 'name', label: 'الاسم' }],
    comments: [{ at: 120, by: 'b@x', text: 'تأخر المورد' }] }] };
  const ev = eventsSince(doc, 60);
  assert.equal(ev.length, 2);
  assert.equal(ev[0].kind, 'comment'); assert.equal(ev[1].from_txt, '5 يوم'); assert.equal(ev[1].plan_id, 'p9');
  assert.equal(eventLine(ev[1]), 'a غيّر المدة في «تحليل» من 5 يوم إلى 8 يوم');
  assert.match(eventLine(ev[0]), /b علّق على «تحليل»: تأخر المورد/);
  assert.equal(unseen(ev, new Date(0).toISOString(), 'B@x').length, 1, 'تعليقي لا يُبلَّغ لي');
  const st = structureEvents({ added: ['بناء'], removed: ['قديم'] }, { planId: 'p9', by: 'o@x', at: 5 });
  assert.deepEqual(st.map(e => eventLine(e)), ['o أضاف «بناء»', 'o حذف «قديم»']);
});
