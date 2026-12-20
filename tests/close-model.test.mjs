/* C1 «إغلاق المشروع»: حال الإغلاق مقابل المخطِّط، وأثر الإغلاق على العدّاد الواحد (health-model) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeState, closeStateOf, planSummary, phaseSummary, openPlanTasks, completeOps, closePatch, reopenPatch, syncFor, splitClosed, isClosed } from '../js/close-model.js';
import { countedWork, verdictTally, verdictOf } from '../js/health-model.js';
import { buildCockpit } from '../js/cockpit-model.js';

const PLAN = { tasks: [
  { id: 's', name: 'ملخص', level: 0, percent: 50 },
  { id: 'a', name: 'أ', level: 1, percent: 100 },
  { id: 'b', name: 'ب', level: 1, percent: 40 }
] };
const DONE_PLAN = { tasks: [{ id: 'a', name: 'أ', level: 0, percent: 100 }, { id: 'b', name: 'ب', level: 0, percent: 100 }] };

test('openPlanTasks: الأوراق المفتوحة فقط، بلا الملخص', () => {
  assert.deepEqual(openPlanTasks(PLAN).map(t => t.id), ['b']);
  assert.deepEqual(planSummary(PLAN), { fromPlan: true, total: 2, open: 1 });
  assert.equal(planSummary({ tasks: [] }), null);
});

test('closeState: الحالات الأربع', () => {
  const open = { id: 'w' }, closed = { id: 'w', closed_at: '2026-12-20T12:00:00+03:00' };
  assert.equal(closeState(open, planSummary(PLAN)), 'open');
  assert.equal(closeState(open, planSummary(DONE_PLAN)), 'ready');
  assert.equal(closeState(closed, planSummary(PLAN)), 'closed_pending');
  assert.equal(closeState(closed, planSummary(DONE_PLAN)), 'closed', 'أُغلقت مهامه في المخطِّط لاحقاً: متزامن بلا كتابة');
  assert.equal(closeState(closed, null), 'closed');
  /* بلا ملخص خطة: نرجع إلى المختوم */
  assert.equal(closeState({ ...closed, close_sync: 'pending_planner' }, null), 'closed_pending');
  assert.equal(closeState({ ...closed, close_sync: 'synced' }, null), 'closed');
  assert.equal(closeState({ ...closed, close_sync: 'pending_planner' }, planSummary(DONE_PLAN)), 'closed', 'الخطة المقروءة تغلب المختوم');
  assert.equal(closeState(null), 'open');
});

test('ready من المراحل: آخر محطة ومراحله منجزة فقط', () => {
  const ph = [{ status: 'completed' }, { status: 'done' }];
  assert.equal(closeState({ id: 'w' }, phaseSummary(ph, true)), 'ready');
  assert.equal(closeState({ id: 'w' }, phaseSummary(ph, false)), 'open');
  assert.equal(closeState({ id: 'w' }, phaseSummary([{ status: 'in_progress' }], true)), 'open');
});

test('closeStateOf: من المتجر (planDataOf أو المراحل)', () => {
  const w = { id: 'w', planner_project_id: 'p1', closed_at: '2026-12-01' };
  assert.equal(closeStateOf({ planDataOf: () => PLAN }, w), 'closed_pending');
  assert.equal(closeStateOf({ planDataOf: () => DONE_PLAN }, w), 'closed');
  const u = { id: 'u', orbit_stage: 'handover' };
  assert.equal(closeStateOf({ full: { project_phases: [] } }, u), 'open');
});

test('completeOps: percent=100 مع القيمة التي رآها المستخدم', () => {
  assert.deepEqual(completeOps(openPlanTasks(PLAN)), [{ op: 'set', id: 'b', field: 'percent', value: 100, from: 40 }]);
});

test('syncFor والرقع', () => {
  assert.equal(syncFor({ linked: false }), 'local');
  assert.equal(syncFor({ linked: true, plannerDone: true }), 'synced');
  assert.equal(syncFor({ linked: true }), 'pending_planner');
  const p = closePatch({ at: 'X', by: 'a@b', note: '  تم  ', sync: 'bogus' });
  assert.deepEqual(p, { closed_at: 'X', closed_by: 'a@b', close_note: 'تم', close_sync: 'local' });
  assert.deepEqual(reopenPatch(), { closed_at: null, closed_by: null, close_note: null, close_sync: null });
  const { open, closed } = splitClosed([{ id: 1 }, { id: 2, closed_at: '2026-01-01' }, { id: 3, closed_at: '2026-02-01' }]);
  assert.deepEqual(open.map(r => r.id), [1]);
  assert.deepEqual(closed.map(r => r.id), [3, 2]);
  assert.equal(isClosed({ closed_at: null }), false);
});

test('health-model: المغلق منجز في العدّاد الواحد ولا يُحكم متأخراً', () => {
  const late = { id: 'L', project_phases: [] };
  const store = { full: { project_phases: [{ id: 'ph', item_id: 'L', status: 'in_progress', start_date: '2026-01-01', end_date: '2026-02-01' }, { id: 'ph2', item_id: 'C', status: 'in_progress', start_date: '2026-01-01', end_date: '2026-02-01' }] } };
  const closed = { id: 'C', closed_at: '2026-12-01' };
  assert.equal(verdictOf({ ...store, life: { isPaused: () => true } }, { id: 'C2', closed_at: '2026-12-01' }, '2026-12-20'), 'on_track', 'المغلق قبل الموقوف');
  assert.equal(verdictOf(store, late, '2026-12-20'), 'late');
  assert.equal(verdictOf(store, closed, '2026-12-20'), 'on_track');
  assert.equal(countedWork(closed), false);
  assert.equal(countedWork(late), true);
  const t = verdictTally(store, [late, closed], '2026-12-20');
  assert.equal(t.n, 1); assert.equal(t.late, 1);
});

test('buildCockpit: «فرق مع المخطِّط» و«جاهز للإغلاق»، والمغلق خارج المتأخر', () => {
  const full = {
    councils: [{ id: 'c', name_ar: 'م' }], portfolios: [{ id: 'pf', council_id: 'c', name_ar: 'محفظة' }],
    concepts: [{ id: 'k', portfolio_id: 'pf', council_id: 'c', name: 'مفهوم' }],
    projects: [{ id: 'gap', name: 'فرق', parent_id: 'k', closed_at: '2026-12-01' },
      { id: 'rdy', name: 'جاهز', parent_id: 'k' }, { id: 'x', name: 'مغلق متأخر', parent_id: 'k', closed_at: '2026-12-01' }]
  };
  const states = { gap: 'closed_pending', rdy: 'ready', x: 'closed' };
  const m = buildCockpit(full, { today: '2026-12-20', owner: true, healthOf: (r) => (r.id === 'x' ? 'late' : 'on_track'), closeOf: (r) => states[r.id] });
  const types = m.needs.all.map(n => n.type + ':' + n.ref);
  assert.ok(types.includes('close_gap:gap'), types.join(','));
  assert.ok(types.includes('close_ready:rdy'), types.join(','));
  assert.ok(!types.some(t => t.endsWith(':x')), 'المغلق لا يُعدّ متأخراً ولا يُسرد');
  const gap = m.needs.all.find(n => n.type === 'close_gap');
  assert.equal(gap.action, 'افتح في المخطِّط');
  assert.equal(gap.acts[0].label, 'أعد فتح هنا');
  assert.equal(m.works, 1);
});
