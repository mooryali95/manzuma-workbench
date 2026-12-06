/**
 * tests/baseline-model.test.mjs  (v6.85، م1 «الأساس الآمن» — docs/BASELINE_CONCEPT.md §9)
 * البصمة القانونية، إزالة التكرار، تجميع الأبناء، الحراسة في الترحيل، ومحوّل المخزن المحلي.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonical, rowHash, rootHash, buildMembers, withPaths, rollup, rollupConsistent, captureScopeFrom,
  validateCapture, groupByMonth, hexOf, projectRow } from '../js/baseline-model.js';

const STATE = {
  orgs: [{ id: 'o1', name_ar: 'الكيان' }],
  councils: [{ id: 'c1', org_id: 'o1', name_ar: 'مجلس أ' }, { id: 'c2', org_id: 'o1', name_ar: 'مجلس ب' }],
  portfolios: [{ id: 'p1', council_id: 'c1', name_ar: 'محفظة 1' }, { id: 'p2', council_id: 'c2', name_ar: 'محفظة 2' }],
  concepts: [{ id: 'k1', portfolio_id: 'p1', council_id: 'c1', name: 'خط 1', is_active: true },
             { id: 'k2', portfolio_id: 'p2', council_id: 'c2', name: 'خط 2', is_active: true }],
  products: [], initiatives: [],
  projects: [{ id: 'w1', parent_id: 'k1', name: 'عمل 1', is_active: true }, { id: 'w2', parent_id: 'k2', name: 'عمل 2', is_active: true },
             { id: 'w3', parent_id: 'k1', name: 'محذوف', is_active: false }],
  project_phases: [{ id: 'f1', item_id: 'w1', status: 'completed', end_date: '2026-01-01' },
                   { id: 'f2', item_id: 'w1', status: 'in_progress', end_date: '2026-02-01' },
                   { id: 'f3', item_id: 'w2', status: 'in_progress', end_date: '2099-01-01' }]
};
const hashed = async (ms) => { for (const m of ms) m.row_hash = await rowHash(m.data); return ms; };

test('النص القانوني يطابق jsonb (المفاتيح بالطول ثم البايت، وفواصل «, » و«: »)', () => {
  assert.equal(canonical({ bb: 1, a: [true, null], c: 'س' }), '{"a": [true, null], "c": "س", "bb": 1}');
});

test('البصمة ثابتة مع تغيير ترتيب المفاتيح، وتتغير بتغيّر القيمة', async () => {
  const a = await rowHash({ id: 'x', name: 'ن', progress: 40 });
  const b = await rowHash({ progress: 40, name: 'ن', id: 'x' });
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, await rowHash({ id: 'x', name: 'ن', progress: 41 }));
});

test('الإسقاطة تُسقط updated_at/updated_by والحقول المشتقة', () => {
  assert.deepEqual(projectRow({ id: 1, updated_at: 'z', updated_by: 'u', _x: 2, name: 'n' }), { id: 1, name: 'n' });
});

test('بصمة الجذر مستقلة عن ترتيب الأعضاء', async () => {
  const ms = await hashed(withPaths(buildMembers(STATE, 'org', 'o1')));
  assert.equal(await rootHash(ms), await rootHash([...ms].reverse()));
});

test('التقاط مرتين بلا تغيير = بصمة واحدة وصفر كتل جديدة', async () => {
  const blobs = new Set();
  const cap = async () => {
    const ms = await hashed(withPaths(buildMembers(STATE, 'org', 'o1')));
    let fresh = 0; for (const m of ms) if (!blobs.has(m.row_hash)) { blobs.add(m.row_hash); fresh++; }
    return { root: await rootHash(ms), fresh };
  };
  const one = await cap(), two = await cap();
  assert.ok(one.fresh > 0);
  assert.equal(two.root, one.root);
  assert.equal(two.fresh, 0);
});

test('الشجرة: الكيان ← المجالس ← المحافظ ← الخطوط ← الأعمال ← المراحل، بلا غير النشط', () => {
  const ms = withPaths(buildMembers(STATE, 'org', 'o1'));
  const keys = ms.map(m => m.key).sort();
  assert.deepEqual(keys, ['concept:k1', 'concept:k2', 'council:c1', 'council:c2', 'item:w1', 'item:w2', 'org:o1',
    'phase:f1', 'phase:f2', 'phase:f3', 'portfolio:p1', 'portfolio:p2']);
  assert.equal(ms.find(m => m.key === 'phase:f1').path, 'org:o1/council:c1/portfolio:p1/concept:k1/item:w1/phase:f1');
  assert.equal(buildMembers(STATE, 'org', 'nope'), null);
});

test('مجموع الأبناء = الأب، والمتأخر يُحسب بتاريخ اليوم', () => {
  const ms = withPaths(buildMembers(STATE, 'org', 'o1'));
  const r = rollup(ms, '2026-06-01');
  assert.equal(r.items, 2); assert.equal(r.phases, 3); assert.equal(r.phases_done, 1); assert.equal(r.phases_late, 1);
  assert.equal(r.children.length, 2);
  assert.ok(rollupConsistent(r, 'org'));
  const pr = rollup(withPaths(buildMembers(STATE, 'project', 'w1')), '2026-06-01');
  assert.ok(rollupConsistent(pr, 'item'));
});

test('نطاق المحفظة يحصر خطوطها وأعمالها', () => {
  const keys = withPaths(buildMembers(STATE, 'portfolio', 'p2')).map(m => m.key).sort();
  assert.deepEqual(keys, ['concept:k2', 'item:w2', 'phase:f3', 'portfolio:p2']);
});

test('النطاق من الفلاتر: الأضيق المفرد، ولا نطاق عند التعدد', () => {
  assert.deepEqual(captureScopeFrom({ o: ['o1'], c: ['c1'], pf: ['p1'] }), { scope_type: 'portfolio', scope_id: 'p1' });
  assert.deepEqual(captureScopeFrom({ c: ['c1'] }), { scope_type: 'council', scope_id: 'c1' });
  assert.equal(captureScopeFrom({ c: ['c1', 'c2'] }), null);
});

test('التحقق من المدخلات والتجميع بالشهر وhexOf', () => {
  assert.match(validateCapture({ scope_type: 'org', scope_id: 'o1', name: ' ' }), /مطلوب/);
  assert.match(validateCapture({ scope_type: 'brand', scope_id: 'b', name: 'x' }), /نطاقاً/);
  assert.equal(validateCapture({ scope_type: 'org', scope_id: 'o1', name: 'x' }), null);
  const g = groupByMonth([{ taken_at: '2026-01-05' }, { taken_at: '2026-02-01' }, { taken_at: '2026-01-20' }]);
  assert.deepEqual(g.map(x => [x.month, x.snaps.length]), [['2026-02', 1], ['2026-01', 2]]);
  assert.equal(hexOf('\\xABCD'), 'abcd');
});

test('الترحيل: ملحق فقط، RLS، ودوال مقفلة', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_85_snap_core.sql', import.meta.url), 'utf8');
  for (const t of ['wb_snap', 'wb_snap_member', 'wb_snap_blob']) {
    assert.match(sql, new RegExp(`BEFORE UPDATE OR DELETE ON public\\.${t}\\b`), `${t}: حارس UPDATE/DELETE`);
    assert.match(sql, new RegExp(`BEFORE TRUNCATE ON public\\.${t}\\b`), `${t}: حارس TRUNCATE`);
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${t}\\s+ENABLE ROW LEVEL SECURITY`), `${t}: RLS`);
  }
  for (const f of ['wb_snap_capture', 'wb_snap_rows', 'wb_snap_verify']) {
    assert.match(sql, new RegExp(`FUNCTION public\\.${f}\\([^)]*\\)[\\s\\S]*?SECURITY DEFINER[\\s\\S]*?SET search_path`), `${f}: definer بمسار ثابت`);
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${f}\\([^)]*\\) FROM public, anon`), `${f}: مسحوبة من anon`);
  }
  assert.doesNotMatch(sql, /GRANT (INSERT|UPDATE|DELETE)[^;]*wb_snap/, 'لا كتابة مباشرة');
  assert.match(sql, /CHECK \(NOT fin_included\)/, 'لا مالية في م1');
});
