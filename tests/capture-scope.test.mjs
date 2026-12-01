import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scopeItems, rateCheck, rateFromCounts } from '../supabase/functions/_shared/capture-scope.js';

const portfolios = [{ id: 'pf_ok', council_id: 'c_ok' }, { id: 'pf_no', council_id: 'c_no' }];
const concepts = [{ id: 'k_ok', portfolio_id: 'pf_ok' }, { id: 'k_no', portfolio_id: 'pf_no' }];
const okCouncil = (cid) => cid === 'c_ok';

test('نطاق الالتقاط: المفهوم والمحفظة المباشرة والمجلس الممنوع', () => {
  const items = [
    { id: 'concept_ok', parent_id: 'k_ok' },
    { id: 'pf_direct', parent_id: null, portfolio_override_id: 'pf_ok' },
    { id: 'pf_override_wins', parent_id: 'k_no', portfolio_override_id: 'pf_ok' },
    { id: 'concept_no', parent_id: 'k_no' },
    { id: 'pf_no', portfolio_override_id: 'pf_no' },
    { id: 'pf_unknown', portfolio_override_id: 'pf_x' },
    { id: 'orphan', parent_id: null },
  ];
  assert.deepEqual(scopeItems(items, concepts, portfolios, okCouncil).map((i) => i.id),
    ['concept_ok', 'pf_direct', 'pf_override_wins', 'orphan']);
});

test('حدّ الالتقاط: دقيقة ويوم، والصورة طلب واحد', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const ago = (ms) => new Date(now - ms).toISOString();
  assert.equal(rateCheck([], now), null);
  assert.equal(rateCheck(Array(40).fill(ago(1000)), now), null);
  assert.match(rateCheck(Array.from({ length: 20 }, (_, i) => ago(i * 1000)), now), /دقيقة/);
  assert.match(rateCheck(Array.from({ length: 300 }, (_, i) => ago(120_000 + i * 60_000)), now), /اليومي/);
  assert.equal(rateCheck(Array.from({ length: 19 }, (_, i) => ago(i * 1000)), now), null);
});

test('نسخة الملف الواحد تحمل منطق النطاق الحالي', () => {
  const m = readFileSync(new URL('../supabase/functions/_shared/capture-scope.js', import.meta.url), 'utf8')
    .replace(/export (function|const)/g, '$1');
  const one = readFileSync(new URL('../supabase/functions/capture/dashboard-single-file.ts', import.meta.url), 'utf8');
  assert.ok(one.includes(m), 'شغّل node scripts/gen-capture-single.mjs');
});

test('v6.55: الحكم من عدّادَي السجل (الطلب الحالي محسوب)', () => {
  assert.equal(rateFromCounts(20, 20), null);
  assert.match(rateFromCounts(21, 21), /دقيقة/);
  assert.equal(rateFromCounts(1, 300), null);
  assert.match(rateFromCounts(1, 301), /اليومي/);
});
