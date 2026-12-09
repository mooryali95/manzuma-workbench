import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyOrphans, orphanCounts, orphanOps, undoOps, orphanSummary, capsReadiness, gapGrant, confirmOk, CONFIRM_WORD } from '../js/readiness-model.js';

const full = {
  portfolios: [{ id: 'p1' }, { id: 'p2', status: 'archived', archived_at: '2026-01-01' }],
  concepts: [
    { id: 'k1', portfolio_id: 'p1', is_default_line: true, name_ar: 'السطر' },
    { id: 'k2', portfolio_id: 'p1', name_ar: 'قديم', status: 'archived', archived_at: '2026-01-01' },
    { id: 'k3', portfolio_id: 'p2', name_ar: 'في محفظة مؤرشفة', status: 'archived', archived_at: '2026-01-01' },
    { id: 'k4', portfolio_id: 'p1', name_ar: 'آخر', created_at: '2025-01-01' }
  ],
  projects: [
    { id: 'a', name_ar: 'سليم', parent_id: 'k1' },
    { id: 'b', name_ar: 'أبوه مؤرشف', parent_id: 'k2', status: 'paused' },
    { id: 'c', name_ar: 'أبوه محذوف', parent_id: 'gone' },
    { id: 'd', name_ar: 'محفظته محذوفة', portfolio_override_id: 'gonepf' },
    { id: 'e', name_ar: 'بلا أب' },
    { id: 'f', name_ar: 'مؤرشف أصلاً', parent_id: 'gone', status: 'archived', archived_at: '2026-01-01' },
    { id: 'g', name_ar: 'محفظة مُسندة حية', parent_id: 'gone', portfolio_override_id: 'p1' },
    { id: 'h', name_ar: 'أبوه في محفظة مؤرشفة', parent_id: 'k3' }
  ],
  products: [{ id: 'x', name_ar: 'منتج يتيم', parent_id: 'k2', deleted_at: '2026-01-01' }]
};

test('S5: اليتيم = أب لا وجود لسجله؛ المؤرشف وما على مستوى المجلس ليسا يُتماً', () => {
  const rows = classifyOrphans(full);
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.deepEqual(rows.map(r => r.id).sort(), ['c', 'd']);
  assert.equal(by.c.reason, 'concept_deleted');
  assert.equal(by.d.reason, 'portfolio_deleted');
  assert.ok(rows.every(r => r.fix === 'archive' && r.target === null));
  /* b وh تحت مفهوم مؤرشف (يُخفيان بالتوريث)، وe بلا أب (مستوى المجلس)، وg محفظته المُسندة حية، وf مؤرشف، وx محذوف */
  assert.deepEqual(rows.map(r => r.reason), ['concept_deleted', 'portfolio_deleted']);
  const n = orphanCounts(rows);
  assert.deepEqual([n.total, n.move, n.archive, n.by.concept_deleted], [2, 0, 2, 1]);
});

test('S5: عمليات الإصلاح بلا حذف، والتراجع يعيد الحال', () => {
  const rows = [{ id: 'c', table: 'projects', fix: 'archive', target: null }, { id: 'b', table: 'projects', fix: 'move', target: { id: 'k1', name: 'السطر' } }];
  const ops = orphanOps(rows, full);
  const mv = ops.find(o => o.id === 'b'), ar = ops.find(o => o.id === 'c');
  assert.deepEqual(mv.patch, { parent_id: 'k1', portfolio_override_id: null });
  assert.deepEqual(mv.before, { parent_id: 'k2', portfolio_override_id: null });
  assert.deepEqual([ar.status, ar.prev], ['archived', 'active']);
  const un = undoOps(ops);
  assert.deepEqual(un.map(u => u.id), ['b', 'c'], 'بالعكس');
  assert.deepEqual(un[0].patch, mv.before);
  assert.equal(un[1].status, 'active');
  assert.equal(undoOps(orphanOps([{ id: 'b', table: 'projects', fix: 'archive' }], full))[0].status, 'paused', 'يعود الموقوف موقوفاً');
  assert.equal(orphanSummary(ops), 'سيُنقل 1 وسيُؤرشف 1، ولا يُحذف شيء.');
  assert.equal(orphanSummary([]), 'لا شيء محدد.');
});

test('S5: تقرير جاهزية المفتاح والحكم وسد الفجوة', () => {
  assert.equal(capsReadiness([]).ready, true);
  assert.match(capsReadiness([]).verdict, /تكافؤ تام/);
  const rows = [
    { user_id: 'u1', role: 'editor', scope_type: 'council', scope_id: 'c1', cap: 'write', legacy: true, caps: false },
    { user_id: 'u1', role: 'editor', scope_type: 'council', scope_id: 'c2', cap: 'read', legacy: true, caps: false },
    { user_id: 'u2', role: 'viewer', scope_type: 'council', scope_id: 'c1', cap: 'read', legacy: false, caps: true },
    { user_id: 'u3', role: 'viewer', scope_type: 'platform', scope_id: null, cap: 'finance.read', legacy: true, caps: false }
  ];
  const r = capsReadiness(rows);
  assert.equal(r.ready, false);
  assert.deepEqual([r.lose, r.gain, r.losers], [3, 1, 2]);
  assert.equal(r.verdict, 'غير جاهز: 2 مستخدماً سيفقدون 3 صلاحية عند التفعيل.');
  assert.deepEqual(r.byUser.map(u => [u.user_id, u.lose.length, u.gain.length]), [['u1', 2, 0], ['u3', 1, 0], ['u2', 0, 1]]);
  assert.deepEqual(r.byCouncil.map(c => [c.id, c.losers, c.lose, c.gain]), [['c1', 1, 1, 1], ['c2', 1, 1, 0]]);
  assert.match(capsReadiness([rows[2]]).verdict, /^جاهز: لا أحد سيفقد/);
  assert.deepEqual(gapGrant(rows[0]), { op: 'grant', user_id: 'u1', scope_type: 'council', scope_id: 'c1', cap: 'write', effect: 'allow', expires_at: null, reason: 'سدّ فجوة جاهزية مركز الصلاحيات' });
  assert.equal(gapGrant(rows[3]).scope_id, null);
  assert.equal(gapGrant(rows[2]), null, 'لا فجوة في «يكتسب»');
  assert.ok(confirmOk(' ' + CONFIRM_WORD + ' '));
  assert.ok(!confirmOk('تفعيل المركز') && !confirmOk(''));
});
