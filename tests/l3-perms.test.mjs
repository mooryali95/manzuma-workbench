/* L3 «الصلاحيات في الوضعين»: الكتابة تقرر زر الفعل وحده لا السرد («للمتابعة»)، والمصفاة الواحدة visibleWorks */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCockpit } from '../js/cockpit-model.js';
import { visibleWorks, liveWork, seesPortfolios } from '../js/visible-works.js';

const T = '2026-12-18';
const full = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة', sort_order: 1 }, { id: 'o2', name_ar: 'CMO', sort_order: 2 }],
  councils: [{ id: 'c1', name_ar: 'تنفيذي منظومة', org_id: 'o1', kind: 'exec', seat_count: 6 },
    { id: 'c2', name_ar: 'تنفيذي CMO', org_id: 'o2', kind: 'exec', seat_count: 6 }],
  portfolios: [{ id: 'p1', council_id: 'c1', kind: 'growth' }, { id: 'p2', council_id: 'c2', kind: 'growth' }],
  concepts: [], products: [], initiatives: [],
  projects: [{ id: 'w1', name: 'متأخر منظومة', portfolio_id: 'p1' }, { id: 'w2', name: 'متأخر CMO', portfolio_id: 'p2' },
    { id: 'w3', name: 'سليم', portfolio_id: 'p2' }, { id: 'wx', name: 'مؤرشف', portfolio_id: 'p1', archived_at: '2026-01-01' },
    { id: 'wd', name: 'محذوف', portfolio_id: 'p1', deleted_at: '2026-01-01' }],
  project_phases: [{ id: 'a', item_id: 'w1', name_ar: 'البناء', end_date: '2026-12-08', status: 'in_progress' },
    { id: 'b', item_id: 'w2', name_ar: 'التشغيل', end_date: '2026-12-10', status: 'in_progress' }],
  council_seats: [], individuals: [],
  council_reqs: [{ id: 'r1', council_id: 'c1', title: 'الميثاق', status: 'pending' }, { id: 'r2', council_id: 'c2', title: 'الميثاق', status: 'pending' }],
  tasks: [{ id: 't1', title: 'مهمة اليوم', due_date: T, link_level: 'council', link_id: 'c1' }]
});
const opts = (o = {}) => ({ today: T, owner: false, reqsOn: true, tasksOn: true, councilOfTask: t => t.link_id,
  healthOf: w => (['w1', 'w2'].includes(w.id) ? 'late' : 'on_track'), ...o });

test('visibleWorks: الحي وحده، ونطاق المستوى، وبلا «المحافظ» لا شيء', () => {
  const f = full();
  assert.deepEqual(visibleWorks(f).map(w => w.id).sort(), ['w1', 'w2', 'w3']);
  assert.deepEqual(visibleWorks({ full: f }, null, { level: { orgId: 'o2' } }).map(w => w.id).sort(), ['w2', 'w3']);
  assert.deepEqual(visibleWorks(f, { canSee: k => k !== 'portfolios' }), []);
  assert.deepEqual(visibleWorks(f, { canSee: () => true, canSeeCouncil: cid => cid === 'c1' }).map(w => w.id), ['w1']);
  assert.equal(liveWork({ status: 'archived' }), false);
  assert.equal(liveWork({ is_active: false }), false);
  assert.equal(seesPortfolios(null), true);
});

test('المحرّر لمجلس واحد: مجلسه قابل للفعل، والمرئي الآخر «للمتابعة» بعدّه المستقل', () => {
  const m = buildCockpit(full(), opts({ canWrite: cid => cid === 'c2' }));
  const act = m.needs.all.map(n => n.key), fol = m.follow.all.map(n => n.key);
  assert.ok(act.includes('late:w2') && !act.includes('late:w1'));
  assert.ok(fol.includes('late:w1') && !fol.includes('late:w2'));
  assert.ok(m.needs.all.every(n => !n.follow) && m.follow.all.every(n => n.follow));
  assert.equal(m.follow.n, m.follow.all.length);
  /* المتطلب المجمّع: مجموعة الفعل منفصلة عن «للمتابعة» */
  assert.equal(m.needs.all.find(n => n.type === 'reqs').sub, 'ناقص في تنفيذي CMO');
  assert.equal(m.follow.all.find(n => n.type === 'reqs').sub, 'ناقص في تنفيذي منظومة');
  /* مهام المستخدم نفسه قابلة للفعل دائماً */
  assert.ok(act.includes('task:t1'));
  /* «متأخر» = كل المرئي (كما في #board) */
  assert.equal(m.late, 2);
});

test('المشاهد: لا شيء ينتظر قراره إلا مهامه، والمتأخر كله «للمتابعة»، والعدد صادق', () => {
  const m = buildCockpit(full(), opts({ canWrite: () => false, tasksOn: false }));
  assert.equal(m.needs.all.length, 0);
  assert.equal(m.needs.empty, true);
  assert.deepEqual(m.follow.all.filter(n => n.type === 'late').map(n => n.key).sort(), ['late:w1', 'late:w2']);
  assert.equal(m.late, 2);
  assert.equal(m.follow.empty, false);
});

test('المالك: كل شيء قابل للفعل ولا «للمتابعة»', () => {
  const m = buildCockpit(full(), opts({ owner: true }));
  assert.equal(m.follow.n, 0);
  assert.equal(m.needs.all.filter(n => n.type === 'late').length, 2);
});

test('بلا «المحافظ»: لا بطاقات محافظ ولا أعمال ولا متأخر مشتق، والمجالس باقية', () => {
  const m = buildCockpit(full(), opts({ canWrite: () => false, access: { canSee: k => k === 'tree' } }));
  assert.equal(m.portfolios, false);
  assert.deepEqual(m.kinds, []);
  assert.equal(m.works, 0);
  assert.equal(m.late, 0);
  assert.ok(![...m.needs.all, ...m.follow.all].some(n => n.type === 'late' || n.type === 'milestone_late'));
  assert.ok(m.follow.all.some(n => n.type === 'reqs'));
});
