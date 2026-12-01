/* اختبارات لوحة قرار «اليوم» (v6.56) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landingRoute, portfolioHealth, rankPortfolios, coverageText, pendingDecisions, neckSentence, bottlenecks, portfolioHref } from '../js/today-model.js';

test('landingRoute: owner or no auth → today, others → board', () => {
  assert.equal(landingRoute(null), 'today');
  assert.equal(landingRoute({ isOwner: true }), 'today');
  assert.equal(landingRoute({ isOwner: false }), 'board');
});

const pf = (id) => ({ id, name_ar: 'م' + id });
const rows = [
  { portfolio: pf(1), health: 'late' }, { portfolio: pf(1), health: 'noplan' }, { portfolio: pf(1), health: 'on_track' },
  { portfolio: pf(2), health: 'at_risk' }, { portfolio: pf(2), health: 'at_risk' },
  { portfolio: pf(3), health: 'on_track' }, { portfolio: pf(3), health: 'on_track' },
  { portfolio: pf(4), health: 'noplan' }, { portfolio: pf(4), health: 'on_track' },
  { portfolio: null, health: 'late' }
];

test('portfolioHealth counts and coverage', () => {
  const ps = portfolioHealth(rows);
  const p1 = ps.find(p => p.id === '1');
  assert.deepEqual([p1.late, p1.noplan, p1.on_track, p1.total, p1.planned], [1, 1, 1, 3, 2]);
  assert.equal(coverageText(p1), 'صحة 2 من 3');
  assert.equal(ps.length, 4);
});

test('rankPortfolios: late, then at risk, then weak coverage; healthy excluded; top n', () => {
  const r = rankPortfolios(portfolioHealth(rows));
  assert.deepEqual(r.map(p => p.id), ['1', '2', '4']);
  assert.equal(rankPortfolios(portfolioHealth(rows), 1).length, 1);
});

test('pendingDecisions sorts by age and flags late', () => {
  const d = pendingDecisions([
    { id: 'a', decision: 'x', decisionDays: 2 },
    { id: 'b', decision: 'y', decisionDays: 9, planId: 'p', planHealth: 'late' },
    { id: 'c', decision: null }
  ]);
  assert.deepEqual(d.map(x => x.id), ['b', 'a']);
  assert.equal(d[0].lateFlag, true);
  assert.equal(d[1].lateFlag, false);
});

test('neckSentence shows bottleneck even with decisions', () => {
  const m = { items: [{}], decisions: [{}], overWip: [], neck: { stage: 'zz', days: 10, count: 2, max: 7 }, neckSector: { name: 'ق' } };
  const s = neckSentence(m);
  assert.match(s, /العنق في/);
  assert.match(s, /لدى «ق»/);
  assert.equal(neckSentence({ items: [{}], overWip: [], neck: null }), 'يتحرك بلا اختناق ظاهر.');
  const b = bottlenecks([{ council: { id: 1, name_ar: 'أ' }, model: { items: [], neck: null } }, { council: { id: 2, name_ar: 'ب' }, model: m }]);
  assert.equal(b[0].id, 2);
});

test('portfolioHref', () => assert.equal(portfolioHref({ id: 7 }), '#portfolio?pf=7'));
