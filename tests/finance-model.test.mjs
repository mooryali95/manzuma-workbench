/* v6.70: «التكلفة والقيمة والمخاطر» — النموذج النقي */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../js/finance-model.js';

test('عتبات شريط الميزانية', () => {
  assert.equal(F.budgetTone(null), 'none');
  assert.equal(F.budgetTone(79.9), 'ok');
  assert.equal(F.budgetTone(80), 'amber');
  assert.equal(F.budgetTone(100), 'amber');
  assert.equal(F.budgetTone(100.1), 'red');
});

test('نسبة الصرف من المبالغ أو من الخادم', () => {
  assert.equal(F.spendPct({ budget: 100000, spent: 85000 }), 85);
  assert.equal(F.spendPct({ budget: 0, spent: 5 }), null);
  assert.equal(F.spendPct({ spend_pct: 120, _masked: true }), 120);
  assert.equal(F.spendPct(null), null);
});

test('صرف يسبق الإنجاز عند 30 نقطة', () => {
  assert.equal(F.spendAhead(70, 40), true);
  assert.equal(F.spendAhead(69.9, 40), false);
  assert.equal(F.spendAhead(null, 0), false);
  assert.equal(F.spendAhead(50, null), false);
});

test('درجة الخطر والأحمر', () => {
  assert.equal(F.riskScore(3, 5), 15);
  assert.equal(F.riskTone(15), 'red');
  assert.equal(F.riskTone(14), 'amber');
  assert.equal(F.riskTone(7), 'ok');
  assert.equal(F.isRedOpen({ likelihood: 4, impact: 4, status: 'open' }), true);
  assert.equal(F.isRedOpen({ likelihood: 4, impact: 4, status: 'closed' }), false);
  assert.equal(F.isRedOpen({ score: 16, status: 'treating', deleted_at: '2026-01-01' }), false);
  assert.equal(F.needsMitigation({ score: 16, status: 'open', mitigation: '  ' }), true);
  assert.equal(F.needsMitigation({ score: 16, status: 'open', mitigation: 'خطة بديلة' }), false);
  assert.deepEqual(F.riskSignals([{ score: 16, status: 'open' }, { score: 20, status: 'open', mitigation: 'x' }, { score: 4 }]), { unmitigatedRed: 1, redOpen: 2 });
});

test('موعد المراجعة', () => {
  assert.equal(F.reviewDue({ review_date: '2026-12-03', status: 'open' }, '2026-12-03'), true);
  assert.equal(F.reviewDue({ review_date: '2026-12-04', status: 'open' }, '2026-12-03'), false);
  assert.equal(F.reviewDue({ review_date: '2026-12-01', status: 'closed' }, '2026-12-03'), false);
});

test('red_since يُختم عند التحول للأحمر فقط', () => {
  const now = '2026-12-03T08:00:00Z';
  assert.equal(F.redSinceFor({ score: 16, status: 'open' }, null, now), now);
  assert.equal(F.redSinceFor({ score: 16, status: 'open' }, { score: 16, status: 'open', red_since: 'x' }, now), 'x');
  assert.equal(F.redSinceFor({ score: 16, status: 'open' }, { score: 9, status: 'open' }, now), now);
  assert.equal(F.redSinceFor({ score: 9, status: 'open' }, { score: 16, status: 'open' }, now), null);
});

test('maskFinance يحذف المبالغ ويبقي النسبة', () => {
  const m = F.maskFinance({ item_id: 'w1', budget: 100000, spent: 120000, value_kind: 'amount', value_amount: 5e5, value_level: 'high', kpi_name: 'رضا' });
  assert.equal(m.budget, undefined); assert.equal(m.spent, undefined); assert.equal(m.value_amount, undefined);
  assert.equal(m.spend_pct, 120); assert.equal(m.value_level, null); assert.equal(m.value_hidden, true);
  assert.equal(m.kpi_name, 'رضا'); assert.equal(m._masked, true);
  assert.ok(!JSON.stringify(m).includes('100000'));
  const l = F.maskFinance({ item_id: 'w2', value_kind: 'level', value_level: 'medium' });
  assert.equal(l.value_level, 'medium');
});

test('ملخص المحفظة مع المالية وبدونها', () => {
  const works = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const fin = F.indexFinance([
    { item_id: 'a', budget: 100, spent: 50, value_kind: 'amount', value_amount: 1000 },
    { item_id: 'b', budget: 300, spent: 300, value_kind: 'level', value_level: 'high' }]);
  const risks = F.groupByItem([{ item_id: 'a', score: 16, status: 'open' }, { item_id: 'c', score: 20, status: 'closed' }]);
  const full = F.portfolioFinance(works, fin, risks, { canFinance: true });
  assert.equal(full.budget, 400); assert.equal(full.spent, 350); assert.equal(full.pct, 87.5);
  assert.equal(full.tone, 'amber'); assert.equal(full.redRisks, 1); assert.equal(full.valueAmount, 1000);
  assert.equal(full.valueLevels.high, 1); assert.equal(full.hasData, true);
  const masked = F.indexFinance(F.maskFinanceAll([...fin.values()]));
  assert.equal(masked.get('a').budget_w, 0.333333);
  const lite = F.portfolioFinance(works, masked, risks, { canFinance: false });
  assert.equal(lite.budget, null); assert.equal(lite.valueAmount, null);
  assert.equal(lite.pct, full.pct);   /* النسبة المرجّحة نفسها لكل الأدوار */
  assert.equal(lite.tone, full.tone);
  assert.equal(F.portfolioFinance([], new Map(), new Map()).hasData, false);
});

test('نقاط المصفوفة والأرباع', () => {
  const works = [{ id: 'a', name: 'أ' }, { id: 'b', name: 'ب' }];
  const fin = F.indexFinance([
    { item_id: 'a', budget: 100, spent: 10, value_kind: 'level', value_level: 'high' },
    { item_id: 'b', budget: 900, spent: 10, value_kind: 'level', value_level: 'low' }]);
  const pts = F.valueCostPoints(works, fin, { canFinance: true });
  assert.equal(pts.length, 2);
  assert.equal(F.quadrantOf(pts[0]), 'quick');
  assert.equal(F.quadrantOf(pts[1]), 'avoid');
  /* غير المالي يرى الأرباع نفسها (وزن الكلفة لا نسبة الصرف) */
  const lite = F.valueCostPoints(works, F.indexFinance(F.maskFinanceAll([...fin.values()])), { canFinance: false });
  assert.deepEqual(lite.map(F.quadrantOf), pts.map(F.quadrantOf));
});

test('red_since يتجاهل المحذوف', () => {
  const r = { score: 20, status: 'open', red_since: 'x' };
  assert.equal(F.redSinceFor({ ...r, deleted_at: 'd' }, r), null);
  assert.equal(F.redSinceFor(r, { ...r, deleted_at: 'd' }, 'now'), 'now');
});

test('تنسيق الريال', () => {
  assert.match(F.fmtSAR(12500), /^12.500 ر\.س$/);
  assert.equal(F.fmtSAR(null), '—');
  assert.equal(F.fmtPct(85), '85%');
});
