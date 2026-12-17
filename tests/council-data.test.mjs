import test from 'node:test';
import assert from 'node:assert/strict';
import { councilData, overviewOf } from '../js/council-data.js';
import { buildBoard } from '../js/council-board-model.js';
import { approvalPlan } from '../js/gates-model.js';
import { financeIndexSSOT } from '../js/finance-model.js';

function fixture() {
  const product = { id: 'p', parent_id: 'concept', plan_lane: 'foundation' };
  const full = {
    portfolios: [{ id: 'a' }, { id: 'b' }],
    concepts: [{ id: 'concept', portfolio_id: 'a' }],
    products: [product, { id: 'off' }, { id: 'arch', archived_at: '2026-01-01' }],
    project_phases: [
      { id: 'today', item_id: 'p', start_date: '2026-03-01', status: 'blocked' },
      { id: 'later', item_id: 'p', start_date: '2027-02-01', end_date: '2027-06-01', plan_state: 'proposed' },
      { id: 'gate', item_id: 'p', start_date: '2027-12-31', is_milestone: true },
      { id: 'gone', item_id: 'p', start_date: '2027-12-31', deleted_at: '2026-02-01' }
    ]
  };
  const store = { full, decisions: [], financeIndex: new Map() };
  const read = (match = null) => overviewOf(store, councilData(store, full), match, '2026-03-15');
  return { store, product, full, read };
}

test('النطاق والموطن والتواريخ وحالة المقترح من سجلات العمل', () => {
  const { read, product, full } = fixture();
  const { rows, groups } = read();
  assert.equal(rows.length, 2);
  assert.equal(groups[0].portfolio.id, 'a');
  assert.equal(rows[0].now[0].id, 'today');
  assert.equal(rows[0].end[0].state, 'proposed');
  assert.equal(rows[1].classified, false);
  assert.deepEqual(rows[1].end, []);
  product.portfolio_override_id = 'b';
  full.project_phases.push({ id: 'cross', item_id: 'p', start_date: '2027-09-01', end_date: '2028-01-30' });
  const scoped = read(r => r.id === 'p');
  assert.equal(scoped.rows.length, 1);
  assert.equal(scoped.groups[0].portfolio.id, 'b');
  assert.deepEqual(scoped.rows[0].end.map(p => p.id), ['cross']);
  assert.deepEqual(buildBoard(full).lanes.flatMap(l => l.rows)[0].phases, scoped.rows[0].phases);
});

test('الخطة المرتبطة تتقدم على اليدوية في العرضين ولا تعتمد مرحلة مخفية', () => {
  const { store, full, read } = fixture();
  store.planPhasesOf = r => r.id === 'p' ? [{ id: 'linked', item_id: 'p', start_date: '2027-01-01' }] : null;
  const data = councilData(store, full);
  const board = buildBoard(data).lanes.flatMap(l => l.rows)[0];
  assert.deepEqual(board.phases, read().rows[0].end);
  assert.equal(board.phases[0].id, 'linked');
  assert.equal(board.milestones[0].id, 'gate');
  assert.equal(approvalPlan(data).empty, true);
  assert.equal(full.project_phases.length, 4);
  store.planPhasesOf = () => null;
  assert.equal(read().rows[0].end[0].id, 'later');
});

test('المؤشر والقرار يتغيران مع المصدر مع حفظ الصفر واستبعاد المبالغ والقرارات المبطلة', () => {
  const { store, read, product } = fixture();
  product.orbit_decision = ' سؤال ';
  store.financeIndex = financeIndexSSOT({ finance: [{ item_id: 'p', budget: 500, kpi_target: 0, kpi_actual: 0 }] });
  const first = read().rows[0];
  assert.equal(first.pending, 'سؤال');
  assert.equal(first.kpi.target, 0);
  assert.equal(first.kpi.actual, 0);
  assert.ok(!('budget' in first.kpi));
  product.orbit_decision = null;
  store.decisions = [{ id: 1, item_id: 'p', outcome: 'قديم' }, { id: 2, item_id: 'p', supersedes_id: 1, outcome: 'ساري' },
    { id: 3, item_id: 'p', voided_at: '2026-01-01', outcome: 'ملغى' }];
  const next = read().rows[0];
  assert.equal(next.pending, '');
  assert.equal(next.outcome, 'ساري');
});

test('سنة الملف التنفيذي تحدد المرحلة الختامية دون تغيير مرحلة اليوم', () => {
  const {store,full,read}=fixture();
  full.project_phases.push({id:'next',item_id:'p',start_date:'2031-04-01',end_date:'2031-12-31'});
  const row=overviewOf(store,councilData(store,full),null,'2026-03-15',2031).rows[0];
  assert.equal(row.now[0].id,'today');
  assert.equal(row.end[0].end,'2031-12-31');
  assert.equal(read().rows[0].end[0].end,'2027-06-01');
});
