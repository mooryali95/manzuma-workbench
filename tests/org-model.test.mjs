import test from 'node:test';
import assert from 'node:assert/strict';
import { groupByKind, orgSummary } from '../js/org-model.js';
import { orgKindMatrix, groupRows, cellHealth } from '../js/board-model.js';

const kinds = [{ id: 'growth', label_ar: 'نمو' }, { id: 'vision', label_ar: 'رؤية' }];
test('groupByKind: بترتيب الأنواع و«بلا نوع» آخراً', () => {
  const g = groupByKind([{ kind: 'vision' }, { kind: null }, { kind: 'growth' }, { kind: 'growth' }], kinds);
  assert.deepEqual(g.map(x => [x.id, x.rows.length]), [['growth', 2], ['vision', 1], ['_none', 1]]);
  assert.equal(g[2].label, 'بلا نوع');
});

/* مخزن مصغّر بهرم يدوي */
function fakeStore() {
  const nodes = new Map();
  const add = (n) => { nodes.set(n.key, n); return n; };
  add({ key: 'council:c1', level: 'council', id: 'c1', name: 'تنفيذي أ' });
  add({ key: 'council:c2', level: 'council', id: 'c2', name: 'تنفيذي ب' });
  add({ key: 'portfolio:p1', level: 'portfolio', id: 'p1', name: 'نمو أ', parentKey: 'council:c1' });
  add({ key: 'portfolio:p2', level: 'portfolio', id: 'p2', name: 'نمو ب', parentKey: 'council:c2' });
  add({ key: 'item:i1', level: 'item', kind: 'project', id: 'i1', name: 'م1', parentKey: 'portfolio:p1', raw: { id: 'i1', orbit_decision: 'اعتماد' } });
  return {
    hierarchy: { nodes, list: [...nodes.values()] },
    councils: [{ id: 'c1', name_ar: 'تنفيذي أ', org_id: 'o1', kind: 'exec' }, { id: 'c2', name_ar: 'تنفيذي ب', org_id: 'o2', kind: 'exec' }],
    orgs: [{ id: 'o1', name_ar: 'أ', sort_order: 1, has_finance: true }, { id: 'o2', name_ar: 'ب', sort_order: 2 }],
    brands: [{ id: 'b1', name: 'رواد', org_id: 'o1' }],
    councilKinds: [{ id: 'exec', label_ar: 'تنفيذي' }], portfolioKinds: kinds,
    full: { councils: [{ id: 'c1', org_id: 'o1', kind: 'exec' }, { id: 'c2', org_id: 'o2', kind: 'exec' }],
      portfolios: [{ id: 'p1', kind: 'growth', council_id: 'c1' }, { id: 'p2', kind: 'growth', council_id: 'c2' }] },
    orgById(id) { return this.orgs.find(o => o.id === id); }
  };
}

test('orgSummary: مجالس الكيان ومحافظه بالنوع وبراندته وقراراته وحالة المالية', () => {
  const s = orgSummary(fakeStore(), 'o1', { today: '2026-01-01' });
  assert.equal(s.councils.length, 1);
  assert.equal(s.councils[0].kindLabel, 'تنفيذي');
  assert.deepEqual(s.portfoliosByKind.map(g => [g.id, g.rows.map(r => r.id)]), [['growth', ['p1']]]);
  assert.deepEqual(s.brands.map(b => b.name), ['رواد']);
  assert.equal(s.decisions.length, 1);
  assert.equal(s.works, 1);
  assert.equal(s.finance.badge, '⚠');
  assert.equal(orgSummary(fakeStore(), 'o2').finance.badge, '—');
  assert.equal(orgSummary(fakeStore(), 'nope'), null);
});

test('orgKindMatrix: الكيانات × أنواع المحافظ، والخلية الفارغة null', () => {
  const st = fakeStore();
  const rows = [{ id: 'p1', councilId: 'c1', n: 2, health: { late: 1, at_risk: 0, on_track: 1, noplan: 0, paused: 0 } },
    { id: 'p2', councilId: 'c2', n: 1, health: { late: 0, at_risk: 0, on_track: 1, noplan: 0, paused: 0 } }];
  const M = orgKindMatrix(st, rows);
  assert.deepEqual(M.cols.map(c => c.id), ['founding', 'growth', 'vision']);   /* S1: القياسية دائماً بترتيبها */
  assert.deepEqual(M.rows.map(r => r.name), ['أ', 'ب']);
  assert.equal(M.rows[0].cells.get('growth').dot, 'late');
  assert.equal(M.rows[0].cells.get('growth').score, 50);
  assert.equal(M.rows[1].cells.get('growth').dot, 'on_track');
  assert.equal(M.rows[0].cells.get('vision'), null);
  assert.deepEqual(groupRows(st, rows, 'org').map(g => g.name), ['أ', 'ب']);
  assert.deepEqual(groupRows(st, rows, 'pkind').map(g => [g.name, g.rows.length]), [['نمو', 2]]);
  assert.deepEqual(groupRows(st, rows, 'ckind').map(g => g.name), ['تنفيذي']);
  assert.equal(cellHealth({}, 0).dot, 'empty');
});

test('ملخص البراند يلتزم بحدود الكيان ومجالس البراند', () => {
  const store = fakeStore();
  store.full.brands = store.brands;
  store.full.councils[1].brand_id = 'b1';
  const empty = orgSummary(store, 'o1', { brandId: 'b1' });
  assert.equal(empty.works, 0);
  assert.equal(empty.councils.length, 0);
  assert.deepEqual(empty.decisions, []);
  store.full.councils[0].brand_id = 'b1';
  const linked = orgSummary(store, 'o1', { brandId: 'b1' });
  assert.deepEqual(linked.councils.map(c => c.id), ['c1']);
  assert.equal(linked.works, 1);
});
