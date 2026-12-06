/**
 * tests/baseline-approval.test.mjs  (v6.87، م3 «خطوط الأساس وإعادة التأسيس» — docs/BASELINE_CONCEPT.md §8، §9)
 * الانتقالات، السبب الإلزامي، الخط الساري الواحد، BL0 أولاً، وحراسة الترحيل.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canTransition, validateProposal, validateReject, activeBaseline, firstBaseline, baselineBySnap, nextSeq, blLabel, BL_REASONS } from '../js/baseline-model.js';

test('الانتقالات المسموحة فقط', () => {
  assert.ok(canTransition('proposed', 'approved'));
  assert.ok(canTransition('proposed', 'rejected'));
  assert.ok(canTransition('approved', 'superseded'));
  for (const [a, b] of [['approved', 'proposed'], ['rejected', 'approved'], ['superseded', 'approved'], ['proposed', 'superseded'], ['approved', 'rejected']])
    assert.equal(canTransition(a, b), false, `${a} ← ${b}`);
});

test('الاقتراح يُرفض بلا سبب', () => {
  assert.match(validateProposal({ reason_code: 'initial', reason: '' }), /اكتب/);
  assert.match(validateProposal({ reason_code: 'nope', reason: 'سبب كافٍ' }), /اختر/);
  assert.equal(validateProposal({ reason_code: 'scope_change', reason: 'نطاق معتمد' }), null);
  assert.match(validateReject(' '), /اكتب/);
  assert.equal(Object.keys(BL_REASONS).length, 7);
});

test('BL0 أولاً، والساري واحد، والسابق مستبدَل يبقى', () => {
  const L = [
    { id: 'b0', scope_type: 'portfolio', scope_id: 'p1', seq: 0, state: 'superseded', snap_id: 's0' },
    { id: 'b1', scope_type: 'portfolio', scope_id: 'p1', seq: 1, state: 'approved', snap_id: 's1' },
    { id: 'b2', scope_type: 'portfolio', scope_id: 'p1', seq: 2, state: 'rejected', snap_id: 's1' },
    { id: 'b3', scope_type: 'portfolio', scope_id: 'p1', seq: 3, state: 'proposed', snap_id: 's3' }];
  assert.equal(activeBaseline(L, 'portfolio', 'p1').id, 'b1');
  assert.equal(firstBaseline(L, 'portfolio', 'p1').id, 'b0');
  assert.equal(nextSeq(L, 'portfolio', 'p1'), 4);
  assert.equal(nextSeq(L, 'council', 'c1'), 0);
  assert.equal(blLabel(0), 'BL0');
  assert.equal(baselineBySnap(L).get('s1').id, 'b1', 'المرفوض لا يغطي الساري');
  assert.equal(activeBaseline(L, 'portfolio', 'p2'), null);
});

test('الترحيل v6_87: الحارس، الساري الواحد، والدوال المقفلة', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_87_baseline_approval.sql', import.meta.url), 'utf8');
  assert.match(sql, /UNIQUE INDEX IF NOT EXISTS wb_baseline_one_active ON public\.wb_baseline \(scope_type, scope_id\) WHERE state = 'approved'/);
  assert.match(sql, /BEFORE UPDATE OR DELETE ON public\.wb_baseline/);
  assert.match(sql, /BEFORE TRUNCATE ON public\.wb_baseline/);
  assert.match(sql, /OLD\.state = 'proposed' AND NEW\.state IN \('approved', 'rejected'\)[\s\S]*OLD\.state = 'approved' AND NEW\.state = 'superseded'/);
  assert.match(sql, /ALTER TABLE public\.wb_baseline ENABLE ROW LEVEL SECURITY/);
  for (const f of ['wb_baseline_propose', 'wb_baseline_approve', 'wb_baseline_reject']) {
    assert.match(sql, new RegExp(`FUNCTION public\\.${f}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER SET search_path`), `${f}: definer`);
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${f}\\([^)]*\\) FROM public, anon`), `${f}: مقفلة`);
  }
  assert.match(sql, /wb_baseline_can\(s\.scope_type, s\.scope_id, 'baseline\.propose'\)/);
  assert.match(sql, /wb_baseline_can\(b\.scope_type, b\.scope_id, 'baseline\.approve'\)/);
  assert.match(sql, /wb_snap_verify\(b\.snap_id\)[\s\S]*لا اعتماد/, 'البصمة المكسورة تمنع الاعتماد');
  assert.doesNotMatch(sql, /GRANT (INSERT|UPDATE|DELETE)[^;]*wb_baseline/);
});
