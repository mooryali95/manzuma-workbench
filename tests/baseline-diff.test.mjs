/**
 * tests/baseline-diff.test.mjs  (v6.86، م2 «المقارنة وآلة الزمن» — docs/BASELINE_CONCEPT.md §9)
 * إضافة عمل وحذف آخر وتأخير مرحلة ونقل خط تُظهر ＋/−/●/↪ بالأعداد الصحيحة؛ الحفر؛ الانحراف بالأيام؛ زحف النطاق؛ معامل cmp.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMembers, rowHash, diffMembers, fieldDiff, scheduleVariance, scopeCreep, drillGroups, parseCmp, cmpParam } from '../js/baseline-model.js';

const base = () => ({
  portfolios: [{ id: 'p1', council_id: 'c1' }, { id: 'p2', council_id: 'c1' }],
  concepts: [{ id: 'k1', portfolio_id: 'p1', council_id: 'c1', is_active: true }, { id: 'k2', portfolio_id: 'p1', council_id: 'c1', is_active: true }],
  products: [], initiatives: [],
  projects: [{ id: 'w1', parent_id: 'k1', name: 'أ', is_active: true }, { id: 'w2', parent_id: 'k1', name: 'ب', is_active: true }],
  project_phases: [{ id: 'f1', item_id: 'w1', status: 'in_progress', start_date: '2026-01-01', end_date: '2026-03-01' }]
});
const snap = async (st, type = 'portfolio', id = 'p1') => {
  const ms = buildMembers(st, type, id);
  for (const m of ms) m.row_hash = await rowHash(m.data);
  return ms;
};

test('بلا تغيير: لا فروق', async () => {
  const { rows, summary } = diffMembers(await snap(base()), await snap(base()));
  assert.equal(rows.length, 0);
  assert.deepEqual(summary.total, { added: 0, removed: 0, changed: 0, moved: 0 });
});

test('إضافة عمل وحذف آخر وتأخير مرحلة: ＋1 −1 ●1 بالأعداد الصحيحة', async () => {
  const A = await snap(base());
  const st = base();
  st.projects = st.projects.filter(p => p.id !== 'w2');
  st.projects.push({ id: 'w3', parent_id: 'k1', name: 'ج', is_active: true });
  st.project_phases[0].end_date = '2026-03-15';
  const { rows, summary } = diffMembers(A, await snap(st));
  assert.deepEqual(summary.item, { added: 1, removed: 1, changed: 0, moved: 0 });
  assert.deepEqual(summary.phase, { added: 0, removed: 0, changed: 1, moved: 0 });
  assert.deepEqual(summary.total, { added: 1, removed: 1, changed: 1, moved: 0 });
  const ch = rows.find(r => r.kind === 'changed');
  assert.deepEqual(ch.fields, [{ field: 'end_date', old: '2026-03-01', new: '2026-03-15' }]);
  const sv = scheduleVariance(A, await snap(st)).find(r => r.row_id === 'f1');
  assert.equal(sv.finish_var, 14);
  assert.equal(sv.start_var, 0);
  assert.equal(scopeCreep(summary, 2), 0);
});

test('النقل ↪ فرق هيكلي منفصل عن التغيّر', async () => {
  const A = await snap(base());
  const st = base(); st.projects[1].parent_id = 'k2';
  const { summary, rows } = diffMembers(A, await snap(st));
  assert.equal(summary.item.moved, 1);
  assert.equal(summary.item.changed, 1, 'parent_id في الجسم تغيّر أيضاً');
  assert.deepEqual(rows.find(r => r.kind === 'moved').fields, [{ field: 'parent', old: 'k1', new: 'k2' }]);
});

test('مع الحالي الحي: الحقول المحددة فقط (لا بصمة)', async () => {
  const A = await snap(base());
  const st = base(); st.projects[0].extra_client_field = 'x';
  const B = buildMembers(st, 'portfolio', 'p1');
  assert.equal(diffMembers(A, B, { live: true }).rows.length, 0, 'حقل عميل إضافي لا يُعدّ تغييراً');
  st.projects[0].name = 'أ٢';
  assert.equal(diffMembers(A, buildMembers(st, 'portfolio', 'p1'), { live: true }).summary.item.changed, 1);
});

test('الانحراف «—» حين يغيب التاريخ (مبدأ الأمانة)', async () => {
  const st = base(); delete st.project_phases[0].end_date;
  const sv = scheduleVariance(await snap(base()), await snap(st)).find(r => r.row_id === 'f1');
  assert.equal(sv.finish_var, null);
});

test('الحفر: من المحفظة إلى المرحلة، مرتّباً بالمساهمة', async () => {
  const A = await snap(base());
  const st = base(); st.project_phases[0].end_date = '2026-04-01'; st.projects[0].name = 'أ٢'; st.projects[1].name = 'ب٢';
  const { rows } = diffMembers(A, await snap(st));
  const top = drillGroups(rows, '');
  assert.equal(top.length, 1); assert.equal(top[0].count, 3);
  const k = drillGroups(rows, 'portfolio:p1/concept:k1');
  assert.deepEqual(k.map(g => [g.key, g.count]), [['item:w1', 2], ['item:w2', 1]]);
  const leaf = drillGroups(rows, 'portfolio:p1/concept:k1/item:w1');
  assert.deepEqual(leaf.map(g => g.key), ['phase:f1']);
});

test('fieldDiff يتجاهل المتطاير والمعرّف', () => {
  assert.deepEqual(fieldDiff({ id: 1, updated_at: 'a', x: 1 }, { id: 2, updated_at: 'b', x: 1 }), []);
});

test('معامل المقارنة', () => {
  assert.deepEqual(parseCmp(cmpParam('s1', 'live')), { a: 's1', b: 'live' });
  assert.equal(parseCmp('bad'), null);
});

test('الترحيل v6_86: قراءة فقط ومقفلة', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_86_snap_diff_series.sql', import.meta.url), 'utf8');
  for (const f of ['wb_snap_diff', 'wb_snap_series']) {
    assert.match(sql, new RegExp(`FUNCTION public\\.${f}\\([\\s\\S]*?STABLE SECURITY DEFINER SET search_path`), `${f}: definer بمسار ثابت`);
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${f}\\([^)]*\\) FROM public, anon`));
  }
  assert.match(sql, /wb_snap_can_read\(sa\.[\s\S]*wb_snap_can_read\(sb\./, 'الصلاحية على الطرفين');
  assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE)\s+(INTO|FROM)?\s*(public\.)?wb_snap/i, 'لا كتابة');
});
