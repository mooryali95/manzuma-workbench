// v6.57: اتجاه «اليوم» الأسبوعي
import test from 'node:test';
import assert from 'node:assert/strict';
import { isoWeek, trendOf, rollWeekSnap } from '../js/today-model.js';

test('isoWeek', () => {
  assert.equal(isoWeek(new Date(2026, 11, 1)), '2026-W49');
  assert.equal(isoWeek(new Date(2021, 0, 3)), '2020-W53');
  assert.equal(isoWeek(new Date(2024, 11, 30)), '2025-W01');
});
test('trendOf: direction and good/bad', () => {
  const prev = { week: '2026-W48', counts: { late: 3, on_track: 5, decisions: 2 } };
  const cur = { counts: { late: 5, on_track: 4, decisions: 1 } };
  const l = trendOf(prev, cur, 'late');
  assert.equal(l.dir, 'up'); assert.equal(l.good, false); assert.equal(l.text, 'أكثر بـ ٢ من الأسبوع الماضي');
  const o = trendOf(prev, cur, 'on_track');
  assert.equal(o.dir, 'down'); assert.equal(o.good, false);
  const d = trendOf(prev, cur, 'decisions');
  assert.equal(d.dir, 'down'); assert.equal(d.good, true);
  assert.equal(trendOf(prev, { counts: { late: 3 } }, 'late').dir, 'same');
});
test('trendOf: missing prev → null', () => {
  assert.equal(trendOf(null, { counts: { late: 1 } }, 'late'), null);
  assert.equal(trendOf({ counts: {} }, { counts: { late: 1 } }, 'late'), null);
});
test('rollWeekSnap keeps current + previous only', () => {
  const s = [{ week: '2026-W47', counts: { late: 1 } }, { week: '2026-W48', counts: { late: 2 } }, { week: '2026-W49', counts: { late: 9 } }];
  const r = rollWeekSnap(s, { late: 4 }, '2026-W49');
  assert.equal(r.prev.week, '2026-W48');
  assert.deepEqual(r.snaps.map(x => x.week), ['2026-W48', '2026-W49']);
  assert.equal(r.snaps[1].counts.late, 4);
  assert.equal(rollWeekSnap(null, { late: 1 }, '2026-W49').prev, null);
  assert.equal(rollWeekSnap('garbage', { late: 1 }, '2026-W49').prev, null);
});
