/* Q1 «لوحة القيادة»: الطبقات والمستوى والترتيب والصلاحيات وقناع المالية والحالة الفارغة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCockpit, NEED_LIMIT, PLAN_ADMIN_HREF } from '../js/cockpit-model.js';

const T = '2026-12-18';
const full = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة', sort_order: 1 }, { id: 'o2', name_ar: 'CMO', sort_order: 2 }],
  councils: [{ id: 'c1', name_ar: 'تنفيذي منظومة', org_id: 'o1', kind: 'exec', seat_count: 6 },
    { id: 'c2', name_ar: 'تنفيذي CMO', org_id: 'o2', kind: 'exec', seat_count: 6 },
    { id: 'c3', name_ar: 'تأسيس منظومة', org_id: 'o1', kind: 'founding', seat_count: 2 }],
  portfolios: [{ id: 'p1', council_id: 'c1', kind: 'growth' }, { id: 'p2', council_id: 'c2', kind: 'growth' }, { id: 'p3', council_id: 'c3', kind: 'founding' }],
  concepts: [], products: [{ id: 'w4', name: 'مقترح', portfolio_id: 'p1', plan_lane: 'growth', plan_state: 'proposed' }], initiatives: [],
  projects: [{ id: 'w1', name: 'متأخر', portfolio_id: 'p1' }, { id: 'w2', name: 'CMO', portfolio_id: 'p2' }, { id: 'w3', name: 'تأسيس', portfolio_id: 'p3' },
    { id: 'wx', name: 'مؤرشف', portfolio_id: 'p1', archived_at: '2026-01-01' }],
  project_phases: [{ id: 'a', item_id: 'w1', name_ar: 'البناء', end_date: '2026-12-08', status: 'in_progress' },
    { id: 'b', item_id: 'w2', name_ar: 'إطلاق', end_date: '2026-12-15', status: 'not_started', is_milestone: true },
    { id: 'm', item_id: 'w3', name_ar: 'معلم', end_date: '2027-01-05', status: 'not_started', is_milestone: true }],
  council_seats: [{ id: 's', council_id: 'c3', seat_no: 1, individual_id: 'i', status: 'confirmed' }, { id: 's2', council_id: 'c3', seat_no: 2, individual_id: 'i', status: 'confirmed' }],
  individuals: [{ id: 'i', name_ar: 'خالد' }],
  council_reqs: [{ id: 'r1', council_id: 'c1', title: 'الميثاق', status: 'pending' }, { id: 'r2', council_id: 'c2', title: 'الميثاق', status: 'pending' }],
  tasks: [{ id: 't1', title: 'مهمة اليوم', due_date: T, link_level: 'council', link_id: 'c2' }, { id: 't2', title: 'غداً', due_date: '2026-12-19', link_level: 'council', link_id: 'c1' }],
  risks: [{ id: 'k', item_id: 'w1', likelihood: 4, impact: 4, score: 16, status: 'open' }]
});
const opts = (o = {}) => ({ today: T, owner: true, seatsOn: true, reqsOn: true, tasksOn: true, miOn: true,
  miRows: [{ id: 'm1', state: 'new' }, { id: 'm2', state: 'imported' }], councilOfTask: t => t.link_id,
  healthOf: w => (w.id === 'w1' ? 'late' : 'on_track'), targets: [{ id: 'a', state: 'approved', percent: 50 }, { id: 'b', state: 'tbd', percent: null }], ...o });

test('القمة: ثلاث بطاقات وتوزيع على الكيانات، ومعالم 30 يوماً، ولا مؤرشف', () => {
  const m = buildCockpit(full(), opts());
  assert.equal(m.top, true);
  const g = m.kinds.find(k => k.id === 'growth');
  assert.deepEqual(m.kinds.map(k => k.id), ['founding', 'growth', 'vision']);
  assert.equal(g.n, 3);
  assert.deepEqual(g.split.map(s => [s.name, s.n]), [['منظومة', 2], ['CMO', 1]]);
  assert.equal(g.health.late, 1);
  assert.equal(m.kinds[0].soon, 1);
  assert.match(g.href, /f_pf=p1%2Cp2/);
});

test('مستوى الكيان: بلا توزيع، والأعمال داخل الكيان وحده', () => {
  const m = buildCockpit(full(), opts({ level: { orgId: 'o2' } }));
  assert.equal(m.top, false);
  assert.equal(m.kinds.find(k => k.id === 'growth').n, 1);
  assert.equal(m.kinds.find(k => k.id === 'growth').split.length, 0);
  assert.ok(!m.needs.all.some(n => n.key === 'late:w1'));
});

test('الترتيب: متأخر ← معلم متأخر ← مقاعد ← متطلبات ← اعتماد ← MI ← مهام، والأشد تأخراً أولاً', () => {
  const m = buildCockpit(full(), opts());
  const types = m.needs.all.map(n => n.type);
  /* L1: معلم w2 الفائت على عمل «على المسار» ← «معلم متأخر» لا «متأخر» */
  assert.deepEqual([...new Set(types)], ['late', 'milestone_late', 'seats', 'reqs', 'approval', 'mi', 'task']);
  assert.equal(m.late, 1);
  assert.equal(m.late, types.filter(t => t === 'late').length);
  assert.equal(m.needs.all[0].key, 'late:w1');
  assert.equal(m.needs.all[0].days, 10);
  assert.match(m.needs.all.find(n => n.type === 'reqs').sub, /في مجلسين$/);
  assert.match(m.needs.all.find(n => n.type === 'mi').title, /^اجتماع جديد من MI/);
  assert.ok(!m.needs.all.some(n => n.key === 'task:t2'));
  assert.ok(m.needs.top.length <= NEED_LIMIT);
  assert.equal(m.needs.more, Math.max(0, m.needs.all.length - NEED_LIMIT));
});

test('المحرّر: مجالسه ومهامه وحدها، ولا اعتماد ولا MI', () => {
  const m = buildCockpit(full(), opts({ owner: false, canWrite: cid => cid === 'c2' }));
  const keys = m.needs.all.map(n => n.key);
  assert.ok(keys.includes('ms:w2') && keys.includes('task:t1'));   /* L1: معلم متأخر على عمل على المسار */
  assert.ok(!keys.includes('late:w1') && !keys.includes('approval') && !keys.includes('mi'));
  assert.equal(m.needs.all.find(n => n.type === 'reqs').sub, 'ناقص في تنفيذي CMO');
  assert.equal(m.targets.adminHref, null);
});

test('قناع المالية: بلا الصلاحية لا خطر أحمر، ومعها يُعدّ', () => {
  assert.equal(buildCockpit(full(), opts()).kinds[1].finance, null);
  assert.equal(buildCockpit(full(), opts({ canFinance: true })).kinds[1].finance.redRisks, 1);
});

test('المستهدفات: الحلقات والحالات والمتوسط، والفارغ برابط المالك', () => {
  const m = buildCockpit(full(), opts());
  assert.deepEqual(m.targets.states, { approved: 1, proposed: 0, tbd: 1 });
  assert.equal(m.targets.overall, 50);
  const e = buildCockpit({}, opts({ targets: [], miRows: [] }));
  assert.equal(e.targets.empty, true);
  assert.equal(e.targets.adminHref, PLAN_ADMIN_HREF);
  assert.equal(e.needs.empty, true);
});

test('الموقوف: لا «متأخر»، ويُعدّ في خانة «موقوف» لا «بلا خطة»', () => {
  const m = buildCockpit(full(), opts({ healthOf: w => (w.id === 'w1' ? 'paused' : 'on_track') }));
  assert.ok(!m.needs.all.some(n => n.key === 'late:w1'));
  const g = m.kinds.find(k => k.id === 'growth');
  assert.equal(g.health.paused, 1);
  assert.equal(g.health.noplan, 0);
});

test('الملغى والمغلق: لا تأخر ولا معلم قريب', () => {
  const f = full();
  f.project_phases.find(p => p.id === 'a').status = 'cancelled';
  f.project_phases.find(p => p.id === 'b').status = 'closed';
  f.project_phases.find(p => p.id === 'm').status = 'canceled';
  const m = buildCockpit(f, opts({ healthOf: () => 'on_track' }));
  assert.ok(!m.needs.all.some(n => n.type === 'late'));
  assert.equal(m.kinds.find(k => k.id === 'founding').soon, 0);
});

test('مهام المستخدم: لا تُحجب بصلاحية الكتابة، وبلا مجلس في القمة وحدها', () => {
  const f = full();
  f.tasks.push({ id: 't3', title: 'بلا ربط', due_date: T, link_level: null, link_id: null });
  const ed = buildCockpit(f, opts({ owner: false, canWrite: () => false, councilOfTask: t => t.link_id || null }));
  const keys = ed.needs.all.map(n => n.key);
  assert.ok(keys.includes('task:t3') && keys.includes('task:t1'));
  const org = buildCockpit(f, opts({ level: { orgId: 'o2' }, councilOfTask: t => t.link_id || null }));
  assert.ok(!org.needs.all.some(n => n.key === 'task:t3'));
  assert.ok(org.needs.all.some(n => n.key === 'task:t1'));
});
