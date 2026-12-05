/* اختبارات الفلاتر الموحّدة وفهم الالتقاط (v6.14) — تشغيل: node --test 'tests/*.test.mjs' */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyFilter, activeCount, textMatch, orbitPredicate, treePredicate, taskPredicate,
  dueWindow, sortCouncils, getFilter, syncFilter,
  encodePageFilter, decodePageFilter, withPageFilter, parseHash, hasPageFilter, pageFilterParams
} from '../js/filter-model.js';
import { parseCapture, postponeTo } from '../js/tasks-model.js';

const NOW = Date.parse('2026-10-09T09:00:00');   /* جمعة */
const day = (n) => new Date(NOW + n * 86400000).toISOString().slice(0, 10);

test('العدّ والبحث المتسامح مع الهمزات', () => {
  assert.equal(activeCount(emptyFilter()), 0);
  assert.equal(activeCount({ q: ' x ', sets: { a: ['1'], b: [] }, flags: { c: true, d: false } }), 3);
  assert.ok(textMatch('اكاديمي منظومه', 'منظومة أكاديمي'));
  assert.ok(!textMatch('مهر', 'منظومة'));
  assert.ok(textMatch('', 'أي شيء'));
});

test('فلتر المدار: المجموعات «أو» داخلها و«و» بينها، والمفاتيح السريعة', () => {
  const it = (o) => ({ name: 'م', importance: 2, stage: 'plan', tb: 'projects', days: 3, decision: null,
    criticalLate: 0, estimated: false, planId: 'p', raw: {}, ...o });
  assert.equal(orbitPredicate(emptyFilter()), null);
  const p = orbitPredicate({ q: '', sets: { importance: ['3', '2'], stage: ['plan'] }, flags: {} });
  assert.ok(p(it({})));
  assert.ok(!p(it({ importance: 1 })));
  assert.ok(!p(it({ stage: 'execute' })));
  const late = orbitPredicate({ q: '', sets: {}, flags: { late: true } });
  assert.ok(late(it({ planHealth: 'late' })));
  assert.ok(late(it({ criticalLate: 2 })), 'مهام حرجة متأخرة في الخطة');
  assert.ok(!late(it({ days: 40 })), 'طول الوقوف وحده ليس تأخراً (v6.38)');
  assert.ok(!late(it({ planId: null, planHealth: 'late', days: 90 })), 'بلا خطة: لا حكم بالتأخير');
  assert.ok(late(it({ planHealth: 'late', decision: 'اعتماد' })), 'v6.55: المتأخر المنتظر قراراً يبقى متأخراً');
  assert.ok(orbitPredicate({ q: 'اعتماد', sets: {}, flags: {} })(it({ decision: 'اعتماد الميزانية' })));
  assert.ok(orbitPredicate({ q: '', sets: { brand: ['_none'] }, flags: {} })(it({})));
  assert.ok(!orbitPredicate({ q: '', sets: {}, flags: { noPlan: true } })(it({})));
});

test('فلتر الشجرة يتجاهل البحث (يُطبَّق منفصلاً)', () => {
  assert.equal(treePredicate({ q: 'شيء', sets: {}, flags: {} }), null);
  const p = treePredicate({ q: '', sets: { kind: ['project'] }, flags: { late: true } });
  assert.ok(p({ item: { _kind: 'project' }, status: 'in_progress', overdue: 2, plan: null }));
  assert.ok(!p({ item: { _kind: 'project' }, status: 'in_progress', overdue: 0, plan: null }));
  assert.ok(!p({ item: { _kind: 'product' }, status: 'in_progress', overdue: 2, plan: null }));
});

test('فلتر مهامي: نافذة الموعد والمجلس والمسؤول', () => {
  assert.equal(dueWindow(null, NOW), 'undated');
  assert.equal(dueWindow(day(-1), NOW), 'overdue');
  assert.equal(dueWindow(day(0), NOW), 'today');
  assert.equal(dueWindow(day(3), NOW), 'week');
  assert.equal(dueWindow(day(20), NOW), 'later');
  const ctx = { councilOf: (t) => t.c || null, pathText: () => 'مجلس مهر' };
  const week = taskPredicate({ q: '', sets: { due: ['week'] }, flags: {} }, ctx, NOW);
  assert.ok(week({ title: 'x', due_date: day(-2) }), '«خلال أسبوع» يشمل المتأخر واليوم');
  assert.ok(!week({ title: 'x', due_date: day(20) }));
  const c = taskPredicate({ q: 'مهر', sets: { council: ['c1'], assignee: ['_none'] }, flags: {} }, ctx, NOW);
  assert.ok(c({ title: 'x', c: 'c1' }));
  assert.ok(!c({ title: 'x', c: 'c1', assignee: 'سارة' }));
  assert.ok(!c({ title: 'x', c: 'c2' }));
});

test('ترتيب المجالس: الأشد أولاً', () => {
  const r = (id, key, overdue, avg) => ({ c: { id, name_ar: id }, h: { key }, st: { overdue, decisions: 0, avg } });
  const out = sortCouncils([r('a', 'good', 0, 90), r('b', 'danger', 6, 40), r('c', 'warn', 1, 50), r('d', 'danger', 9, 40)]);
  assert.deepEqual(out.map(x => x.c.id), ['d', 'b', 'c', 'a']);
  assert.deepEqual(sortCouncils(out, 'progress').map(x => x.c.id)[0], 'a');
});

test('فلاتر الصفحة في الرابط: ترميز وفك متطابقان مع فواصل ونسب مئوية', () => {
  const f = { q: ' بحث ', sets: { due: ['overdue', 'today'], owner: ['أحمد, علي', '50%'], empty: [] }, flags: { decision: true, late: false } };
  const enc = encodePageFilter(f);
  assert.deepEqual(Object.keys(enc).sort(), ['ff', 'fq', 'fs_due', 'fs_owner']);
  const back = decodePageFilter(enc);
  assert.equal(back.q, 'بحث');
  assert.deepEqual(back.sets, { due: ['overdue', 'today'], owner: ['أحمد, علي', '50%'] });
  assert.deepEqual(back.flags, { decision: true });
  assert.deepEqual(pageFilterParams({ flags: { late: true } }), { ff: 'late' });
  assert.equal(hasPageFilter({ f_c: '1', q: 'x' }), false);
  assert.equal(hasPageFilter({ fs_kind: 'project' }), true);
  /* مفتاح مجموعة غير آمن لا يُكتب */
  assert.deepEqual(encodePageFilter({ sets: { 'a&b': ['1'] } }), {});
});

test('withPageFilter يبدّل فلاتر الصفحة ويُبقي النطاق وترتيبه، ويمر عبر قارئ الموجّه', () => {
  const h = withPageFilter('#tasks?node=item%3A5&fq=old&f_c=1', { q: 'ج د', sets: { due: ['today'] }, flags: {} });
  const { view, params } = parseHash(h);
  assert.equal(view, 'tasks');
  assert.deepEqual(params, { node: 'item:5', f_c: '1', fq: 'ج د', fs_due: 'today' });
  assert.equal(withPageFilter('#councils?fq=x', { q: '', sets: {}, flags: {} }), '#councils');
});

test('syncFilter: الرابط أولاً، ثم ترحيل حالة الجلسة القديمة مرة واحدة', () => {
  const mem = new Map();
  globalThis.sessionStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  try {
    const f = getFilter('t_sync');
    mem.set('flt_t_sync', JSON.stringify({ q: 'قديم', sets: { due: ['today'] }, flags: {} }));
    syncFilter('t_sync', '#tasks?fq=' + encodeURIComponent('جديد'));
    assert.equal(f.q, 'جديد');                    /* الرابط يغلب */
    assert.ok(mem.has('flt_t_sync'));             /* لا يُمس القديم ما دام الرابط يحمل فلتراً */
    syncFilter('t_sync', '#tasks');
    assert.equal(getFilter('t_sync'), f);         /* النسخة الحيّة نفسها */
    assert.equal(f.q, 'قديم');
    assert.deepEqual(f.sets, { due: ['today'] });
    assert.equal(mem.has('flt_t_sync'), false);   /* مُسح بعد الترحيل */
    syncFilter('t_sync', '#tasks');
    assert.equal(f.q, '');                        /* مرة واحدة فقط */
  } finally { delete globalThis.sessionStorage; }
});

test('فهم الموعد والمسؤول من نص الالتقاط', () => {
  assert.deepEqual(parseCapture('مجلس مهر: جدولة الاجتماع غداً', NOW), { text: 'مجلس مهر: جدولة الاجتماع', due: day(1), assignee: null, priority: null, recur: null });
  assert.deepEqual(parseCapture('اتصل بالمورد بعد ٣ أيام @سارة', NOW), { text: 'اتصل بالمورد', due: day(3), assignee: 'سارة', priority: null, recur: null });
  assert.equal(parseCapture('مراجعة العرض يوم الأحد', NOW).due, day(2));
  assert.equal(parseCapture('الجمعة القادم مراجعة', NOW).due, day(7), 'اليوم نفسه يعني الأسبوع القادم');
  assert.equal(parseCapture('بعد غد اجتماع', NOW).due, day(2));
  assert.deepEqual(parseCapture('مهمة بلا تاريخ', NOW), { text: 'مهمة بلا تاريخ', due: null, assignee: null, priority: null, recur: null });
  assert.equal(parseCapture('تقرير اليومية', NOW).due, null, 'لا يُقتطع جزء من كلمة');
});

test('التأجيل', () => {
  assert.equal(postponeTo('tomorrow', NOW), day(1));
  assert.equal(postponeTo('sunday', NOW), day(2));
  assert.equal(postponeTo('week', NOW), day(7));
  assert.equal(postponeTo('x', NOW), null);
});

test('v6.22: فلتر المسؤول والأولوية والتكرار', () => {
  const it = (o) => ({ name: 'م', importance: 2, stage: 'plan', tb: 'projects', days: 1, raw: {}, ...o });
  const own = orbitPredicate({ q: '', sets: { owner: ['سارة'] }, flags: {} });
  assert.ok(own(it({ raw: { orbit_owner: 'سارة' } })));
  assert.ok(!own(it({})));
  assert.ok(orbitPredicate({ q: 'ساره', sets: {}, flags: {} })(it({ raw: { orbit_owner: 'سارة' } })), 'البحث يشمل المسؤول');
  assert.ok(orbitPredicate({ q: '', sets: { owner: ['_none'] }, flags: {} })(it({})));
  const tr = treePredicate({ q: '', sets: { owner: ['أحمد'] }, flags: {} });
  assert.ok(tr({ item: { _kind: 'project', orbit_owner: 'أحمد' }, status: 'x', overdue: 0 }));
  const ctx = { councilOf: () => null };
  const urgent = taskPredicate({ q: '', sets: { priority: ['3'] }, flags: {} }, ctx, NOW);
  assert.ok(urgent({ title: 'x', priority: 3 }));
  assert.ok(!urgent({ title: 'x' }), 'الافتراضي «مهمة»');
  assert.ok(taskPredicate({ q: '', sets: { priority: ['2'] }, flags: {} }, ctx, NOW)({ title: 'x' }));
  assert.ok(!taskPredicate({ q: '', sets: {}, flags: { recur: true } }, ctx, NOW)({ title: 'x' }));
});

test('v6.22: الأولوية والتكرار من نص الالتقاط، والموعد التالي', async () => {
  const { nextOccurrence, groupTasks } = await import('../js/tasks-model.js');
  assert.deepEqual(parseCapture('تقرير المجلس كل أحد', NOW), { text: 'تقرير المجلس', due: day(2), assignee: null, priority: null, recur: 'weekly' });
  assert.equal(parseCapture('مراجعة الميزانية عاجل غداً', NOW).priority, 3);
  assert.equal(parseCapture('اتصل بالمورد!', NOW).priority, 3);
  const d = parseCapture('المتابعة كل يوم', NOW);
  assert.equal(d.recur, 'daily'); assert.equal(d.due, day(0));
  assert.equal(parseCapture('تقرير اليومية', NOW).recur, null);
  assert.equal(nextOccurrence(day(-21), 'weekly', NOW), day(7), 'المتأخرة لا تولّد سلسلة متأخرة');
  assert.equal(nextOccurrence('2026-01-31', 'monthly', Date.parse('2026-01-31T09:00:00')), '2026-02-28');
  assert.equal(nextOccurrence(day(0), 'daily', NOW), day(1));
  assert.equal(nextOccurrence(day(0), 'x', NOW), null);
  const g = groupTasks([
    { id: 'a', title: 'a', link_level: 'cmo', due_date: day(0), priority: 1, created_at: '1' },
    { id: 'b', title: 'b', link_level: 'cmo', due_date: day(0), priority: 3, created_at: '2' },
    { id: 'c', title: 'c', link_level: 'cmo', due_date: day(0), created_at: '0' }
  ], NOW);
  assert.deepEqual(g.today.map(t => t.id), ['b', 'c', 'a'], 'العاجلة أولاً');
});

test('v6.24: تكليفات القرارات بشكل المهمة وتمرّ بفلاتر مهامي', async () => {
  const { decisionTasks, taskKey } = await import('../js/tasks-model.js');
  const { taskPredicate } = await import('../js/filter-model.js');
  const ds = [
    { id: 'd1', item_id: 'p1', outcome: 'اعتماد', action: 'إرسال العقد', action_owner: 'سارة', action_due: '2026-10-20', decided_at: '2026-10-01' },
    { id: 'd2', item_id: 'p2', outcome: 'تأجيل', action: 'إعادة التسعير', action_due: '2026-10-05', decided_at: '2026-10-02' },
    { id: 'd3', item_id: 'p1', outcome: 'رفض' },
    { id: 'd4', item_id: 'p1', outcome: 'تم', action: 'منجز', action_done_at: '2026-10-03' },
    { id: 'd5', item_id: 'p3', outcome: 'لاحقاً', action: 'بلا موعد' }
  ];
  const a = decisionTasks(ds);
  assert.deepEqual(a.map(x => x.decisionId), ['d2', 'd1', 'd5']);
  assert.equal(taskKey(a[1]), 'item:p1');
  assert.equal(a[1].assignee, 'سارة');
  assert.equal(a[1].source, 'decision');
  const bySrc = taskPredicate({ q: '', sets: { source: ['decision'] }, flags: {} });
  assert.equal(a.filter(bySrc).length, 3);
  const byQ = taskPredicate({ q: 'العقد', sets: {}, flags: {} });
  assert.deepEqual(a.filter(byQ).map(x => x.decisionId), ['d1']);
  assert.deepEqual(decisionTasks(null), []);
});

test('decodePageFilter ignores unsafe set keys (prototype pollution)', async () => {
  const { decodePageFilter } = await import('../js/filter-model.js');
  const f = decodePageFilter({ fs___proto__: 'x', 'fs_a.b': 'y', fs_due: 'today' });
  assert.deepEqual(Object.keys(f.sets), ['due']);
  assert.equal(Object.getPrototypeOf(f.sets), Object.prototype);
});
