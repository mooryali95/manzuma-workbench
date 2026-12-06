/* X3 (Lane M): اتجاه أسبوعي لخانات «لوحة المؤشرات» — دلالة كل مؤشر، والأمانة (لا سهم بلا بيانات). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TREND_GOOD, WEEK_MS, dashTrend, trendText, trendA11y, wasRed, wasNomit, wasDecisionPending, countWas } from '../js/trend-model.js';

const NOW = Date.parse('2026-12-01T09:00:00Z');
const W = NOW - WEEK_MS;
const OLD = '2026-11-01T00:00:00Z';     /* قبل أسبوع */
const NEW = '2026-11-29T00:00:00Z';     /* خلال الأسبوع */

test('دلالة الاتجاه لكل مؤشر: النقص تحسّن والزيادة تراجع', () => {
  for (const k of ['late', 'at_risk', 'decisions', 'red', 'nomit']) {
    assert.equal(TREND_GOOD[k], 'down', k);
    assert.deepEqual(dashTrend(k, 5, 2), { dir: 'up', delta: 3, prev: 2, tone: 'worse', text: '↑ 3 عن الأسبوع الماضي' }, k);
    assert.equal(dashTrend(k, 1, 4).tone, 'better', k);
    assert.equal(dashTrend(k, 1, 4).text, '↓ 3 عن الأسبوع الماضي', k);
    assert.equal(dashTrend(k, 2, 2).tone, 'same', k);
  }
});

test('بلا بيانات: لا سهم (prev null أو مؤشر مجهول)', () => {
  assert.equal(dashTrend('red', 3, null), null);
  assert.equal(dashTrend('red', 3, undefined), null);
  assert.equal(dashTrend('unknown', 3, 1), null);
  assert.equal(trendA11y(null), '');
  assert.equal(trendText(0), '= كما الأسبوع الماضي');
});

test('النص المقروء يحمل الحكم', () => {
  assert.equal(trendA11y(dashTrend('red', 5, 2)), 'زيادة 3 عن الأسبوع الماضي (تراجع)');
  assert.equal(trendA11y(dashTrend('decisions', 1, 2)), 'نقص 1 عن الأسبوع الماضي (تحسّن)');
  assert.equal(trendA11y(dashTrend('red', 2, 2)), 'بلا تغيّر عن الأسبوع الماضي');
});

const red = (x) => ({ likelihood: 4, impact: 4, score: 16, status: 'open', created_at: OLD, ...x });
test('الخطر الأحمر قبل أسبوع: red_since، والإنشاء، والصف الثابت، والمجهول', () => {
  assert.equal(wasRed(red({ red_since: OLD, updated_at: NEW }), W), true);
  assert.equal(wasRed(red({ red_since: NEW, updated_at: NEW }), W), false);
  assert.equal(wasRed(red({ created_at: NEW, red_since: NEW }), W), false);
  assert.equal(wasRed(red({ status: 'closed', updated_at: OLD }), W), false);
  assert.equal(wasRed(red({ status: 'closed', updated_at: NEW }), W), null);   /* ربما أُغلق هذا الأسبوع */
  assert.equal(wasRed(red({ red_since: null }), W), null);
  assert.equal(wasRed(red({ deleted_at: NEW }), W), null);
  assert.equal(wasRed(red({ deleted_at: OLD }), W), false);
});

test('بلا معالجة قبل أسبوع: يُعرف فقط إن لم يتغيّر الصف', () => {
  assert.equal(wasNomit(red({ red_since: OLD, updated_at: OLD }), W), true);
  assert.equal(wasNomit(red({ red_since: OLD, updated_at: OLD, mitigation: 'بديل' }), W), false);
  assert.equal(wasNomit(red({ red_since: OLD, updated_at: NEW, mitigation: 'بديل' }), W), null);
  assert.equal(wasNomit(red({ red_since: NEW, updated_at: NEW }), W), false);
});

test('القرار المنتظر قبل أسبوع: orbit_decision_at، والمحسوم هذا الأسبوع مجهول', () => {
  assert.equal(wasDecisionPending({ orbit_decision: 'س', orbit_decision_at: OLD, created_at: OLD }, W), true);
  assert.equal(wasDecisionPending({ orbit_decision: 'س', orbit_decision_at: NEW, created_at: OLD }, W), false);
  assert.equal(wasDecisionPending({ orbit_decision: null, updated_at: OLD, created_at: OLD }, W), false);
  assert.equal(wasDecisionPending({ orbit_decision: null, updated_at: NEW, created_at: OLD }, W), null);
  assert.equal(wasDecisionPending({ orbit_decision: null, created_at: NEW }, W), false);
});

test('countWas: مجهول واحد يلغي الرقم السابق', () => {
  const rows = [red({ red_since: OLD }), red({ red_since: NEW })];
  assert.equal(countWas(rows, wasRed, W), 1);
  assert.equal(countWas([...rows, red({ status: 'closed', updated_at: NEW })], wasRed, W), null);
  assert.equal(countWas([], wasRed, W), 0);
});
