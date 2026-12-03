/* اختبارات الموجز الأسبوعي (v6.26) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBrief, briefHeadline, briefText } from '../js/brief-model.js';

const NOW = Date.parse('2026-10-11T12:00:00Z');
const ago = (d) => new Date(NOW - d * 86400000).toISOString();
const day = (d) => new Date(NOW + d * 86400000).toISOString().slice(0, 10);
const council = { name_ar: 'مهر' };
const it = (o) => ({ id: 'i1', name: 'منصة الولاء', council, stage: 'execute', days: 3, decision: null, estimated: false, raw: {}, ...o });

const m = {
  items: [
    it({ id: 'i1', raw: { orbit_stage_at: ago(2) } }),
    it({ id: 'i2', name: 'بوابة الموردين', days: 40, planId: 'p2', planHealth: 'late' }),   /* v6.38: متأخر عن خطته */
    it({ id: 'i3', name: 'تطبيق العملاء', decision: 'اعتماد الميزانية', decisionDays: 5 }),
    it({ id: 'i4', name: 'مكتمل', stage: 'deliver', days: 90 })
  ],
  decisions: [it({ id: 'i3', name: 'تطبيق العملاء', decision: 'اعتماد الميزانية', decisionDays: 5 })],
  neck: null
};
const decisions = [
  { id: 'd1', item_id: 'i1', outcome: 'اعتماد المرحلة', decided_at: ago(2), action: 'خطة التنفيذ', action_owner: 'سارة', action_due: day(-1) },
  { id: 'd2', item_id: 'i2', outcome: 'قديم', decided_at: ago(20), action: 'تقرير', action_done_at: ago(1) },
  { id: 'd3', item_id: 'i2', outcome: 'متابعة', decided_at: ago(10), action: 'عرض', action_due: day(2) },
  { id: 'd4', item_id: 'zz', outcome: 'خارج النطاق', decided_at: ago(1), action: 'x', action_due: day(-5) }
];

test('الموجز يحصر القرارات بمبادرات المستوى ويقسمها بالأسبوع', () => {
  const b = buildBrief({ m, decisions, now: NOW, title: 'مهر' });
  assert.deepEqual(b.decided.map(d => d.id), ['d1']);
  assert.deepEqual(b.done.map(d => d.id), ['d2']);
  assert.deepEqual(b.overdue.map(d => d.id), ['d1']);
  assert.deepEqual(b.soon.map(d => d.id), ['d3']);
  assert.equal(b.decided[0].name, 'منصة الولاء');
  assert.equal(b.decided[0].council, 'مهر');
});

test('المتوقف: متأخر عن خطته فقط (بلا خطة لا حكم)، بلا قرار منتظر ولا في المحطة الأخيرة', () => {
  const b = buildBrief({ m, decisions, now: NOW });
  assert.deepEqual(b.stalled.map(i => i.id), ['i2']);
  assert.equal(b.counts.waiting, 1);
  assert.equal(b.counts.moved, 1);
});

test('جملة الأسبوع: الإنجاز ثم ما يحتاج تدخلاً، بصياغة عربية', () => {
  const b = buildBrief({ m, decisions, now: NOW });
  assert.equal(b.headline, 'هذا الأسبوع: قرار واحد اتُّخذ، تكليف واحد أُنجز، مبادرة واحدة تقدمت. يحتاج تدخلاً: تكليف متأخر، قرار ينتظر، عمل متأخر عن خطته.');
  assert.equal(briefHeadline({ counts: { decided: 0, done: 0, moved: 0, overdue: 0, waiting: 0, stalled: 0 } }),
    'أسبوع بلا قرارات أو إنجازات مسجلة. لا شيء متأخر أو معلّق.');
  assert.match(briefHeadline({ counts: { decided: 12, done: 0, moved: 0, overdue: 2, waiting: 0, stalled: 0 } }), /12 قراراً اتُّخذ.*تكليفان متأخران/);
});

test('النص المنسوخ يحمل الفترة والأقسام', () => {
  const t = briefText(buildBrief({ m, decisions, now: NOW, title: 'مهر' }));
  assert.match(t, /^الموجز الأسبوعي: مهر\nمن 2026-10-04 إلى 2026-10-11/);
  assert.match(t, /قرارات الأسبوع\n1\. منصة الولاء · مهر: اعتماد المرحلة \(تكليف: خطة التنفيذ، سارة\)/);
  assert.match(t, /تكليفات متأخرة\n1\. خطة التنفيذ · سارة · متأخر يوم واحد/);
  assert.match(t, /قرارات تنتظر المجلس\n1\. تطبيق العملاء: اعتماد الميزانية · منذ 5 أيام/);
  assert.doesNotMatch(t, /خارج النطاق/);
});

test('مستوى فارغ لا ينهار', () => {
  const b = buildBrief({ m: { items: [], decisions: [] }, decisions: [], now: NOW });
  assert.equal(b.counts.decided, 0);
  assert.match(briefText(b), /أسبوع بلا قرارات/);
});

import { planChangesOf } from '../js/brief-model.js';
test('الموجز: ما تغيّر في الخطط، عمل لكل سطر وأكثرها تغييراً أولاً', () => {
  const m = { items: [{ id: 'i1', name: 'رواد', raw: { planner_project_id: 'p1' } }, { id: 'i2', name: 'وعي', raw: { planner_project_id: 'p2' } }, { id: 'i3', name: 'بلا خطة', raw: {} }] };
  const now = Date.parse('2026-10-15T12:00:00Z');
  const ev = [
    { plan_id: 'p1', at: '2026-10-14T10:00:00Z', by: 'sarour@x', kind: 'change', task_name: 'تحليل', label: 'المدة', from_txt: '5 يوم', to_txt: '8 يوم' },
    { plan_id: 'p2', at: '2026-10-13T10:00:00Z', by: 'ali@x', kind: 'comment', task_name: 'بناء', to_txt: 'تم' },
    { plan_id: 'p2', at: '2026-10-14T11:00:00Z', by: 'o@x', kind: 'add', task_name: 'اختبار' },
    { plan_id: 'p1', at: '2026-09-01T10:00:00Z', by: 'x@x', kind: 'change', label: 'الاسم' },
    { plan_id: 'zz', at: '2026-10-14T10:00:00Z', by: 'x@x', kind: 'change', label: 'الاسم' }
  ];
  const r = planChangesOf(m, ev, now - 7 * 86400000, now);
  assert.deepEqual(r.map(g => [g.name, g.count]), [['وعي', 2], ['رواد', 1]]);
  assert.deepEqual(r[0].people, ['ali', 'o']);
  assert.equal(r[0].last[0].kind, 'add', 'الأحدث أولاً');
});

/* v6.70: قسم المخاطر الحمراء */
import { redRisksOf as v670Red, buildBrief as v670Build, briefText as v670Text } from '../js/brief-model.js';
import { briefEmail as v670Email } from '../js/brief-email.js';
test('v6.70: المخاطر الحمراء المفتوحة لأعمال المستوى فقط، الأعلى درجة أولاً، بلا مبالغ', () => {
  const m = { items: [{ id: 'a', name: 'عمل أ', council: { name_ar: 'مجلس' } }, { id: 'b', name: 'عمل ب' }], decisions: [] };
  const risks = [
    { id: 'r1', item_id: 'a', title: 'متوسط', likelihood: 3, impact: 5, status: 'open', mitigation: 'x' },
    { id: 'r2', item_id: 'b', title: 'الأعلى', likelihood: 5, impact: 5, status: 'treating' },
    { id: 'r3', item_id: 'a', title: 'مغلق', likelihood: 5, impact: 5, status: 'closed' },
    { id: 'r4', item_id: 'zz', title: 'خارج المستوى', likelihood: 5, impact: 5, status: 'open' },
    { id: 'r5', item_id: 'a', title: 'منخفض', likelihood: 2, impact: 2, status: 'open' }];
  const rr = v670Red(m, risks);
  assert.deepEqual(rr.map(r => r.id), ['r2', 'r1']);
  assert.equal(rr[0].mitigation, false);
  const b = v670Build({ m, risks });
  assert.equal(b.counts.redRisks, 2);
  assert.match(v670Text(b), /المخاطر الحمراء \(Red risks\)/);
  assert.match(b.headline, /خطران أحمران مفتوحان/);
  assert.match(v670Email(b).html, /الأعلى/);
});
