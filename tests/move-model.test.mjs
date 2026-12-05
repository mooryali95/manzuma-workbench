import test from 'node:test';
import assert from 'node:assert/strict';
import { planMove, undoChanges, applyChanges, undoConflicts, resolveTarget, MOVE_KINDS, MAX_MOVE } from '../js/move-model.js';
import { ORDER_SCOPES, sortRows, canReorder } from '../js/order-model.js';
import { SENSITIVE_METHODS, SENSITIVE_REASON } from '../js/outbox-model.js';

const fx = () => ({
  orgs: [{ id: 'o1', name_ar: 'أ' }, { id: 'o2', name_ar: 'ب' }, { id: 'oA', name_ar: 'مؤرشف', status: 'archived' }],
  councils: [{ id: 'c1', org_id: 'o1', name_ar: 'م١' }, { id: 'c2', org_id: 'o1', name_ar: 'م٢' }, { id: 'cA', org_id: 'oA', name_ar: 'تحت مؤرشف' }],
  portfolios: [{ id: 'p1', council_id: 'c1', name_ar: 'ح١' }, { id: 'p2', council_id: 'c2', name_ar: 'ح٢' }, { id: 'pX', council_id: 'c2', name_ar: 'محذوفة', deleted_at: '2026-01-01' }],
  concepts: [
    { id: 'l1', portfolio_id: 'p1', council_id: 'c1', name: 'خط١' },
    { id: 'd1', portfolio_id: 'p1', council_id: 'c1', is_default_line: true, name: 'عام' },
    { id: 'd2', portfolio_id: 'p2', council_id: 'c2', is_default_line: true, name: 'عام' }],
  formations: [{ id: 'f1', concept_id: 'l1', council_id: 'c1' }],
  initiatives: [{ id: 'w1', parent_id: 'l1', portfolio_override_id: 'p1', name: 'ع١' }],
  projects: [{ id: 'w2', parent_id: 'd1', portfolio_override_id: 'p1', name: 'ع٢' }, { id: 'wA', parent_id: 'd1', status: 'archived' }],
  products: []
});

test('works → portfolio resolves to its default line; changes + undo round-trip', () => {
  const full = fx();
  const p = planMove(full, 'works', ['w1', 'w2'], { table: 'portfolios', id: 'p2' });
  assert.ok(p.ok, p.errors.join());
  assert.equal(p.target.id, 'd2');
  assert.deepEqual(p.moved, ['w1', 'w2']);
  assert.ok(p.warnings.some(w => w.includes('مجلس آخر')));
  applyChanges(full, p.changes);
  assert.equal(full.initiatives[0].parent_id, 'd2');
  assert.equal(full.projects[0].portfolio_override_id, 'p2');
  assert.equal(undoConflicts(full, p.changes).length, 0);
  applyChanges(full, undoChanges(p.changes));
  assert.deepEqual(full, fx());
});

test('lines cascade formations and work overrides; default line is skipped', () => {
  const full = fx();
  const p = planMove(full, 'lines', ['l1', 'd1'], 'p2');
  assert.ok(p.ok);
  assert.deepEqual(p.moved, ['l1']);
  assert.equal(p.skipped[0].id, 'd1');
  const t = p.changes.map(c => `${c.table}.${c.id}.${c.field}=${c.to}`);
  assert.ok(t.includes('concepts.l1.portfolio_id=p2'));
  assert.ok(t.includes('concepts.l1.council_id=c2'));
  assert.ok(t.includes('formations.f1.council_id=c2'));
  assert.ok(t.includes('initiatives.w1.portfolio_override_id=p2'));
});

test('portfolios → council cascades lines and formations; councils → org', () => {
  const full = fx();
  const p = planMove(full, 'portfolios', ['p1'], 'c2');
  assert.ok(p.ok);
  assert.equal(p.counts.line, 2);
  assert.equal(p.counts.formation, 1);
  assert.equal(p.counts.work, 3);
  const c = planMove(full, 'councils', ['c1', 'c2'], 'o2');
  assert.ok(c.ok);
  assert.equal(c.changes.length, 2);
});

test('rules: owner only, live target, archived/deleted sources skipped, no-op and limits', () => {
  const full = fx();
  assert.match(planMove(full, 'councils', ['c1'], 'o2', { isOwner: false }).errors[0], /للمالك/);
  assert.match(planMove(full, 'councils', ['c1'], 'oA').errors[0], /مؤرشف/);
  assert.match(planMove(full, 'portfolios', ['p1'], 'cA').errors[0], /مؤرشف/);   /* مؤرشف وراثةً */
  assert.match(planMove(full, 'works', ['w1'], { table: 'portfolios', id: 'pX' }).errors[0], /محذوف|مؤرشف|لا خط/);
  const s = planMove(full, 'works', ['wA', 'w1'], 'l1');
  assert.equal(s.ok, false);   /* w1 في الهدف أصلاً، وwA مؤرشف */
  assert.equal(s.skipped.length, 2);
  assert.match(planMove(full, 'nope', ['x'], 'y').errors[0], /غير معروف/);
  assert.match(planMove(full, 'councils', Array.from({ length: MAX_MOVE + 1 }, (_, i) => 'c' + i), 'o2').errors[0], /الحد/);
  assert.equal(Object.keys(MOVE_KINDS).length, 4);
});

test('strict levels prevent cycles: a council is never a portfolio target, etc.', () => {
  const full = fx();
  assert.equal(resolveTarget(full, 'portfolios', 'p2').row, null);
  assert.equal(resolveTarget(full, 'lines', 'l1').row, null);
  assert.equal(planMove(full, 'portfolios', ['p1'], 'p2').ok, false);
});

test('undo conflict detected when a row changed after the move', () => {
  const full = fx();
  const p = planMove(full, 'councils', ['c1'], 'o2');
  applyChanges(full, p.changes);
  full.councils[0].org_id = 'o1';
  assert.equal(undoConflicts(full, p.changes).length, 1);
});

test('move is a sensitive (online-only) action', () => {
  assert.equal(SENSITIVE_METHODS.bulkMove, 'move');
  assert.equal(SENSITIVE_METHODS.undoMove, 'move');
  assert.ok(SENSITIVE_REASON.move);
});

test('WP11: orgs and kinds are orderable; kinds sort by label_ar ties', () => {
  for (const t of ['orgs', 'council_kinds', 'portfolio_kinds']) {
    assert.ok(ORDER_SCOPES[t]);
    assert.equal(canReorder(null, t).ok, true);
  }
  const r = sortRows([{ id: 'b', label_ar: 'ب', sort_order: 1 }, { id: 'a', label_ar: 'أ', sort_order: 1 }]);
  assert.deepEqual(r.map(x => x.id), ['a', 'b']);
});

test('migration v6_74_d2_bulk_move: owner-gated SECURITY DEFINER, no anon, batch log', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../supabase/migrations/v6_74_d2_bulk_move.sql', import.meta.url), 'utf8');
  assert.match(sql, /wb_bulk_move[\s\S]*SECURITY DEFINER SET search_path = public/);
  assert.equal((sql.match(/IF NOT coalesce\(public\.wb_is_admin\(\), false\)/g) || []).length, 2);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.wb_bulk_move\(text, text\[\], text, boolean, text\) FROM public, anon/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.wb_move_set\(text, text, text, text\) FROM public, anon, authenticated/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.wb_move_batches/);
});
