/* اختبارات سجل القرارات والتكليفات — تشغيل:
   node --test 'tests/*.test.mjs' */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionState, dueAr, openActions, followUp, historyOf, validateDecision, minutesText } from '../js/decisions-model.js';

const NOW = Date.parse('2026-10-09T15:00:00Z');
const dc = (o) => ({ id: 'd', item_id: 'i1', outcome: 'اعتُمد', decided_at: '2026-10-01T10:00:00Z', ...o });

test('حالة التكليف: بلا تكليف، منجز، متأخر، قريب، مفتوح، بلا موعد', () => {
  assert.equal(actionState(dc({})), 'none');
  assert.equal(actionState(dc({ action: 'س', action_done_at: '2026-10-02' }), NOW), 'done');
  assert.equal(actionState(dc({ action: 'س', action_due: '2026-10-08' }), NOW), 'overdue');
  assert.equal(actionState(dc({ action: 'س', action_due: '2026-10-09' }), NOW), 'soon');
  assert.equal(actionState(dc({ action: 'س', action_due: '2026-10-12' }), NOW), 'soon');
  assert.equal(actionState(dc({ action: 'س', action_due: '2026-10-20' }), NOW), 'open');
  assert.equal(actionState(dc({ action: 'س' }), NOW), 'open');
});

test('صياغة الاستحقاق بالعربية', () => {
  assert.equal(dueAr(dc({ action_due: '2026-10-09' }), NOW), 'يستحق اليوم');
  assert.equal(dueAr(dc({ action_due: '2026-10-10' }), NOW), 'يستحق غداً');
  assert.equal(dueAr(dc({ action_due: '2026-10-08' }), NOW), 'متأخر يوماً واحداً');
  assert.equal(dueAr(dc({ action_due: '2026-10-04' }), NOW), 'متأخر 5 أيام');
  assert.equal(dueAr(dc({ action_due: '2026-10-29' }), NOW), 'بعد 20 يوماً');
  assert.equal(dueAr(dc({}), NOW), 'بلا موعد');
});

test('التكليفات المفتوحة: المتأخرة أولاً وما بلا موعد آخراً، والمنجزة خارجها', () => {
  const list = [
    dc({ id: 'a', action: 'بلا موعد' }),
    dc({ id: 'b', action: 'قريب', action_due: '2026-10-11' }),
    dc({ id: 'c', action: 'متأخر', action_due: '2026-10-01' }),
    dc({ id: 'd', action: 'منجز', action_due: '2026-09-01', action_done_at: '2026-09-02' }),
    dc({ id: 'e' })
  ];
  assert.deepEqual(openActions(list, NOW).map(a => a.id), ['c', 'b', 'a']);
});

test('المتابعة تُحصر بمبادرات المستوى', () => {
  const list = [dc({ id: 'a', item_id: 'x', action: 'س', action_due: '2026-10-01' }),
                dc({ id: 'b', item_id: 'y', action: 'ص', action_due: '2026-10-01' })];
  const fu = followUp(list, ['x'], NOW);
  assert.equal(fu.open.length, 1);
  assert.equal(fu.overdue, 1);
  assert.equal(followUp(list, null, NOW).open.length, 2);
});

test('سجل المبادرة: الأحدث أولاً', () => {
  const h = historyOf([dc({ id: 'old', decided_at: '2026-01-01' }), dc({ id: 'new', decided_at: '2026-09-01' }), dc({ id: 'other', item_id: 'z' })], 'i1');
  assert.deepEqual(h.map(d => d.id), ['new', 'old']);
});

test('تحقق المدخلات: القرار إلزامي، والمسؤول والموعد يتطلبان تكليفاً', () => {
  assert.ok(validateDecision({ outcome: '  ' }));
  assert.ok(validateDecision({ outcome: 'نعم', owner: 'سارة' }));
  assert.ok(validateDecision({ outcome: 'نعم', action: 'أ', due: '9/10' }));
  assert.equal(validateDecision({ outcome: 'نعم' }), null);
  assert.equal(validateDecision({ outcome: 'نعم', action: 'أرسل العرض', owner: 'سارة', due: '2026-10-20' }), null);
});

test('المحضر النصي يحمل القرار والسؤال والتكليف', () => {
  const t = minutesText({ title: 'مجلس مهر', date: '2026-10-09',
    decisions: [dc({ question: 'نعتمد الميزانية؟', action: 'أرسل الاعتماد', action_owner: 'سارة', action_due: '2026-10-12' })],
    names: new Map([['i1', 'منصة الولاء']]) });
  assert.match(t, /محضر مجلس مهر/);
  assert.match(t, /1\. منصة الولاء: اعتُمد/);
  assert.match(t, /السؤال: نعتمد الميزانية؟/);
  assert.match(t, /التكليف: أرسل الاعتماد · المسؤول: سارة · الموعد: 2026-10-12/);
  assert.match(minutesText({ title: 'س', date: 'ت' }), /لم تُتخذ قرارات/);
});

test('المتجر: اتخاذ القرار يحفظه في السجل ويمسح السؤال، والإنجاز يُختم', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  globalThis.document ??= { hidden: false, addEventListener() {} };
  mem.set('manzuma_wb_v4', JSON.stringify({
    concepts: [{ id: 'c1', name: 'نموذج', portfolio_id: 'pf_foundation' }],
    projects: [{ id: 'p1', name: 'منصة', entity_type: 'مشروع', parent_id: 'c1', orbit_decision: 'نبدأ؟' }]
  }));
  const { Store } = await import('../js/store.js');
  const { LocalAdapter } = await import('../js/data/local-adapter.js');
  const store = new Store(new LocalAdapter());
  await store.boot();
  assert.equal(store.decisionsEnabled, true);
  const row = await store.recordDecision('projects', { id: 'p1', name: 'منصة' },
    { outcome: 'نعم نبدأ', action: 'جهّز الفريق', owner: 'علي', due: '2026-10-20' });
  assert.equal(row.question, 'نبدأ؟');
  assert.equal(store.full.projects[0].orbit_decision, null);
  assert.equal(store.state.decisions.length, 1);
  await store.setActionDone(row.id, true);
  assert.ok(store.decisions[0].action_done_at);
  const saved = JSON.parse(mem.get('manzuma_wb_v4'));
  assert.equal(saved.decisions[0].action, 'جهّز الفريق');
  assert.equal(saved.projects[0].orbit_decision, null);
});
