/* اختبارات الخطة الشاملة (v6.38). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSpan, healthOf, buildRoadmap, visibleRows, timeline } from '../js/roadmap-model.js';

const DATA = {
  A: { tasks: [{ name: 'أ', start: '2026-09-01', finish: '2026-09-30', percent: 100, duration: 20 },
               { name: 'ب', start: '2026-10-01', finish: '2026-11-30', percent: 25, duration: 40 },
               { name: 'تسليم', start: '2026-11-30', finish: '2026-11-30', milestone: true }] },
  B: { tasks: [{ name: 'س', start: '2026-12-01', finish: '2027-01-31', percent: 0, duration: 40 }] }
};
const S = {
  concepts: [{ id: 'c', name: 'بناء الأهلية', portfolio_id: 'pf' }, { id: 'd', name: 'أخرى', portfolio_id: 'other' }],
  products: [{ id: 'p', parent_id: 'c', name: 'بناء الأهلية · الأيتام' }],
  projects: [{ id: 'j', parent_id: 'c', parent_item_id: 'p', name: 'كوسوفو', planner_project_id: 'A' }],
  initiatives: [{ id: 'i', parent_id: 'c', parent_item_id: 'p', name: 'ألبانيا', planner_project_id: 'B' },
                { id: 'n', parent_id: 'c', parent_item_id: 'p', name: 'بلا خطة' },
                { id: 'o', parent_id: 'c', name: 'يتيمة' }]
};
const opts = { planDataOf: (r) => DATA[r.planner_project_id] || null,
  planOf: (r) => r.planner_project_id === 'A' ? { overall_pct: 50, health: 'late' } : null, today: '2026-10-15' };

test('مدى الخطة: البداية والنهاية والمخطط والفعلي والمعالم', () => {
  const s = planSpan(DATA.A, '2026-10-15');
  assert.deepEqual([s.start, s.finish], ['2026-09-01', '2026-11-30']);
  assert.equal(s.actual, 50);
  assert.equal(s.planned, 50);   /* أ مكتملة المدة (20) + ب ربعها تقريباً (40) */
  assert.deepEqual(s.milestones, [{ name: 'تسليم', date: '2026-11-30', done: false }]);
  assert.equal(planSpan({ tasks: [] }), null);
});

test('الصحة: من المخطِّط إن وُجدت، وإلا من الفرق', () => {
  assert.equal(healthOf({ actual: 10, planned: 40 }), 'late');
  assert.equal(healthOf({ actual: 30, planned: 40 }), 'at_risk');
  assert.equal(healthOf({ actual: 40, planned: 40 }), 'on_track');
  assert.equal(healthOf({ actual: 10, planned: 40 }, 'on_track'), 'on_track');
  assert.equal(healthOf(null), null);
});

test('الشجرة: مفهوم ← منتج ← أعمال، والتجميع، وبلا منتج، وبلا خطة', () => {
  const r = buildRoadmap(S, { ...opts, portfolioId: 'pf' });
  assert.equal(r.tree.length, 1);
  const c = r.tree[0], p = c.children[0];
  assert.equal(p.name, 'الأيتام');
  assert.deepEqual(p.children.map(w => w.id), ['j', 'i', 'n']);
  assert.deepEqual([p.start, p.finish], ['2026-09-01', '2027-01-31']);
  assert.equal(p.health, 'late', 'المجمّع يأخذ أسوأ صحة');
  const n = p.children.find(w => w.id === 'n');
  assert.equal(n.start, null); assert.equal(n.health, null, 'بلا خطة: لا حكم');
  assert.equal(c.children[1].level, 'loose');
  assert.deepEqual(r.counts, { works: 4, planned: 2, late: 1, noPlan: 2 });
  assert.deepEqual([r.start, r.finish], ['2026-09-01', '2027-01-31']);
});

test('الطيّ والمحور الزمني', () => {
  const r = buildRoadmap(S, opts);
  assert.equal(visibleRows(r.tree).length, 2 + 3 + 1 + 1 + 1);
  assert.equal(visibleRows(r.tree, new Set(['c:c'])).length, 2);
  const tl = timeline(r.start, r.finish, '2026-10-15');
  assert.equal(tl.from, '2026-09-01'); assert.equal(tl.to, '2027-02-01');
  assert.equal(tl.ticks.length, 5);
  assert.equal(tl.pos('2026-09-01'), 0);
  const q = timeline(r.start, r.finish, '2026-10-15', 'quarter');
  assert.equal(q.from, '2026-07-01'); assert.equal(q.ticks.length, 3);
  assert.equal(timeline(null, null, null), null);
});
