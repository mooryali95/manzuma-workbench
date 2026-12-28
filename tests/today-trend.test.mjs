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
/* P3: قاعدة الحكم تغيّرت: لا سهم على ما يتبعها، والقرارات باقية بسهمها */
test('rollWeekSnap: سابق بلا قاعدة أو بقاعدة أخرى لا يُقارن حكمه', () => {
  const old = { late: 3, at_risk: 1, on_track: 5, noplan: 2, decisions: 2 }, now = { late: 0, at_risk: 0, on_track: 8, noplan: 2, decisions: 1 };
  for (const stored of [[{ week: '2026-W50', counts: old }], [{ week: '2026-W50', counts: old, rule: 'h1' }]]) {
    const r = rollWeekSnap(stored, now, '2026-W51', 'h2');
    for (const k of ['late', 'at_risk', 'on_track']) assert.equal(trendOf(r.prev, { counts: now }, k), null, k);
    assert.equal(trendOf(r.prev, { counts: now }, 'decisions').dir, 'down');
    assert.deepEqual(r.snaps[0], stored[0], 'المخزَّن كما هو بقاعدته');
    assert.equal(r.snaps[1].rule, 'h2');
  }
  const same = rollWeekSnap([{ week: '2026-W51', counts: old, rule: 'h2' }], now, '2026-W52', 'h2');
  assert.equal(trendOf(same.prev, { counts: now }, 'late').dir, 'down', 'القاعدة نفسها تُقارن');
});
