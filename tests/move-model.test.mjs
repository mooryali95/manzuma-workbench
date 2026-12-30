/* خطة النقل (move-model): الشيء حيث قالت المعاينة ومعه ما تحته، والعكس يعيد كل سجل، والباقي لا يتحرك */
import test from 'node:test';
import assert from 'node:assert/strict';
import { movePlan, destinations, afterSteps, movingText, UNCAT, followersOf } from '../js/move-model.js';
import { resolveHome } from '../js/hierarchy-model.js';

const base = () => ({
  orgs: [{ id: 'm', name_ar: 'منظومة' }, { id: 'c', name_ar: 'أخرى' }],
  councils: [{ id: 'cm', org_id: 'm', name_ar: 'المجلس التنفيذي' }, { id: 'cc', org_id: 'c', name_ar: 'المجلس التنفيذي' }],
  portfolios: [{ id: 'p1', council_id: 'cm', name_ar: 'محفظة النمو' }, { id: 'p2', council_id: 'cm', name_ar: 'محفظة ثانية' }, { id: 'pc', council_id: 'cc', name_ar: 'محفظة النمو' }, { id: 'pz', council_id: 'cc', name_ar: 'قديمة', status: 'archived', archived_at: '2026-01-01' }],
  concepts: [{ id: 'k1', name: 'الأول', portfolio_id: 'p1', council_id: 'cm' }, { id: 'k2', name: 'الثاني', portfolio_id: 'p1', council_id: 'cm' }, { id: 'kc', name: 'مفهوم الآخر', portfolio_id: 'pc', council_id: 'cc' },
    { id: 'd1', name: 'عام', portfolio_id: 'p1', council_id: 'cm', is_default_line: true }],
  products: [{ id: 'pr', name: 'منتج', parent_id: 'k1' }, { id: 'px', name: 'منتج خارج', parent_id: 'k1', portfolio_override_id: 'pc' }],
  initiatives: [{ id: 'i1', name: 'مبادرة', parent_id: 'k1', parent_item_id: 'pr', portfolio_override_id: 'p1' }],
  projects: [
    { id: 'w1', name: 'من النموذج', parent_id: 'k1', portfolio_override_id: 'p1' },
    { id: 'w2', name: 'بلا تجاوز', parent_id: 'k1' },
    { id: 'w3', name: 'في محفظة أخرى', parent_id: 'k1', portfolio_override_id: 'p2' },
    { id: 'w4', name: 'تحت المنتج', parent_id: 'k1', parent_item_id: 'pr' },
    { id: 'w5', name: 'قديم الشكل', parent_id: 'pr', portfolio_override_id: 'p1' },
    { id: 'w6', name: 'تحت المبادرة', parent_id: 'k1', parent_item_id: 'i1', portfolio_override_id: 'p1' },
    { id: 'w7', name: 'تحت الخارج', parent_id: 'k1', parent_item_id: 'px' },
    { id: 'wa', name: 'مؤرشف', parent_id: 'k1', portfolio_override_id: 'p1', status: 'archived', archived_at: '2026-01-01' },
    { id: 'o1', name: 'غيره', parent_id: 'k2', portfolio_override_id: 'p1' }],
  formations: [{ id: 'f1', concept_id: 'k1', council_id: 'cm' }, { id: 'f2', concept_id: 'k2', council_id: 'cm' }]
});
const all = (f) => [...f.products, ...f.initiatives, ...f.projects];
const at = (f, id) => { const h = resolveHome(all(f).find(w => w.id === id), f); return [h.councilId, h.portfolioId, h.conceptId].join('/'); };
const undone = (f, steps) => afterSteps(f, steps.filter(s => s.op === 'update').reverse().map(s => ({ ...s, patch: s.before })));
const same = (a, b) => { const k = (r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v != null)); for (const t of ['concepts', 'products', 'initiatives', 'projects', 'formations']) assert.deepEqual(b[t].filter(r => a[t].some(x => x.id === r.id)).map(k), a[t].map(k)); };
/* ما لم يُذكر في الخطة لم يتحرك */
const others = (f, g, moved) => { for (const w of all(f)) if (!moved.has(w.id) && !w.archived_at) assert.equal(at(g, w.id).split('/')[1], at(f, w.id).split('/')[1], w.id + ' لا يتحرك'); };

test('مفهوم إلى محفظة في مجلس آخر: كل ما فيه بتجاوزه وبلا تجاوزه، والمتداخل والمؤرشف والتشكيل', () => {
  const f = base(), p = movePlan(f, { kind: 'concept', id: 'k1', dest: 'pc' }), g = afterSteps(f, p.steps);
  assert.equal(g.concepts[0].portfolio_id, 'pc'); assert.equal(g.concepts[0].council_id, 'cc', 'صلاحية الخادم من council_id');
  for (const id of ['pr', 'i1', 'w1', 'w2', 'w4', 'w5', 'w6']) assert.equal(at(g, id), 'cc/pc/k1', id);
  assert.equal(g.projects.find(w => w.id === 'wa').portfolio_override_id, 'pc', 'المؤرشف يلحق بمفهومه إن استُعيد');
  assert.deepEqual(g.formations.map(x => x.council_id), ['cc', 'cm']);
  assert.deepEqual(p.staying.map(x => [x.id, x.pfName]), [['px', 'محفظة النمو'], ['w3', 'محفظة ثانية'], ['w7', 'محفظة النمو']]);
  assert.equal(movingText(p.moving), 'منتج واحد · مبادرة واحدة · 5 مشاريع');
  assert.equal(p.from.label, 'منظومة · المجلس التنفيذي · محفظة النمو · الأول'); assert.equal(p.dest.label, 'أخرى · المجلس التنفيذي · محفظة النمو · الأول');
  others(f, g, new Set(['pr', 'i1', 'w1', 'w2', 'w4', 'w5', 'w6']));
  same(f, undone(g, p.steps));
});
test('مفهوم إلى «غير مصنف»: بلا محفظة وفي مجلسه، وتجاوز محتواه يُزال', () => {
  const f = base(), p = movePlan(f, { kind: 'concept', id: 'k1', dest: UNCAT }), g = afterSteps(f, p.steps);
  for (const id of ['pr', 'w1', 'w5', 'w6']) assert.equal(at(g, id), 'cm//k1', id);
  assert.equal(at(g, 'w3').split('/')[1], 'p2'); same(f, undone(g, p.steps));
});
test('عمل من نموذج الإضافة إلى مفهوم في كيان آخر: يصل إليه', () => {
  const f = base(), p = movePlan(f, { kind: 'work', id: 'w1', to: 'concept', dest: 'kc' }), g = afterSteps(f, p.steps);
  assert.equal(at(g, 'w1'), 'cc/pc/kc'); others(f, g, new Set(['w1'])); same(f, undone(g, p.steps));
});
test('منتج إلى مفهوم: ينتقل بأعماله كلها، وما كان في محفظة أخرى يبقى', () => {
  const f = base(); f.projects.push({ id: 'wx', name: 'تحته في غيرها', parent_id: 'k1', parent_item_id: 'pr', portfolio_override_id: 'p2' });
  const p = movePlan(f, { kind: 'work', id: 'pr', to: 'concept', dest: 'kc' }), g = afterSteps(f, p.steps);
  for (const id of ['pr', 'i1', 'w4', 'w5', 'w6']) assert.equal(at(g, id), 'cc/pc/kc', id);
  assert.equal(g.projects.find(w => w.id === 'w4').parent_item_id, 'pr'); assert.equal(g.projects.find(w => w.id === 'w5').parent_id, 'pr', 'الشكل القديم يبقى تحت منتجه');
  assert.deepEqual(p.staying.map(x => x.id), ['wx']);
  others(f, g, new Set(['pr', 'i1', 'w4', 'w5', 'w6'])); same(f, undone(g, p.steps));
});
test('عمل نُقل وحده يُفك عن منتجه، وإلى مفهوم في المحفظة نفسها كذلك', () => {
  const f = base(), p = movePlan(f, { kind: 'work', id: 'w4', to: 'concept', dest: 'k2' }), g = afterSteps(f, p.steps), w = g.projects.find(x => x.id === 'w4');
  assert.equal(w.parent_item_id, null); assert.equal(at(g, 'w4'), 'cm/p1/k2'); same(f, undone(g, p.steps));
  const old = afterSteps(f, movePlan(f, { kind: 'work', id: 'w5', to: 'concept', dest: 'k2' }).steps);
  assert.equal(at(old, 'w5'), 'cm/p1/k2');
});
test('عمل إلى محفظة: خطها الافتراضي (يُنشأ إن غاب) لأن كتابة الخادم بمجلس المفهوم، ومعه ما تحته', () => {
  const f = base(), p = movePlan(f, { kind: 'work', id: 'pr', to: 'portfolio', dest: 'pc' }, { makeId: () => 'new' }), g = afterSteps(f, p.steps);
  assert.equal(p.steps[0].op, 'create'); assert.equal(p.steps[0].row.council_id, 'cc');
  for (const id of ['pr', 'i1', 'w4', 'w5', 'w6']) { assert.equal(at(g, id), 'cc/pc/new', id); }
  same(f, undone(g, p.steps));
  const back = movePlan(f, { kind: 'work', id: 'w3', to: 'portfolio', dest: 'p1' });
  assert.deepEqual(back.steps.map(s => s.patch), [{ portfolio_override_id: 'p1' }], 'مفهومه في الوجهة: يبقى فيه');
});
test('تجاوز المنتج الأب لا يعيد العمل إلى مكانه القديم', () => {
  const f = base(), g = afterSteps(f, movePlan(f, { kind: 'work', id: 'w7', to: 'concept', dest: 'k2' }).steps);
  assert.equal(at(g, 'w7'), 'cm/p1/k2');
});
test('الوجهات: بمكانها، بلا «عام» ولا الحالي ولا المؤرشف، وبمجالس يكتب فيها وحدها', () => {
  const f = base();
  assert.deepEqual(destinations(f, { kind: 'work', id: 'w1', to: 'concept' }), [{ value: 'k2', label: 'منظومة · المجلس التنفيذي · محفظة النمو · الثاني' }, { value: 'kc', label: 'أخرى · المجلس التنفيذي · محفظة النمو · مفهوم الآخر' }]);
  assert.deepEqual(destinations(f, { kind: 'concept', id: 'k1' }).map(o => o.value), ['p2', 'pc', UNCAT]);
  assert.deepEqual(destinations(f, { kind: 'concept', id: 'k1' }, (c) => c === 'cm').map(o => o.value), ['p2', UNCAT]);
  assert.deepEqual(destinations(f, { kind: 'work', id: 'w3', to: 'concept' }).map(o => o.value), ['k1', 'k2', 'kc'], 'مفهومه وجهة إن كان معروضاً خارجه');
});
/* كل عمل إلى كل وجهة: يصل، وما بقي لا يتحرك، والعكس يعيد كل شيء */
test('ثوابت النقل على كل عمل ومفهوم وكل وجهة', () => {
  const f = base(); let n = 0;
  for (const w of all(f).filter(x => !x.archived_at)) for (const to of ['portfolio', 'concept']) for (const o of destinations(f, { kind: 'work', id: w.id, to })) {
    const p = movePlan(f, { kind: 'work', id: w.id, to, dest: o.value }, { makeId: () => 'new' }), g = afterSteps(f, p.steps), moved = [w.id, ...p.moving.map(x => x.id)];
    const pf = to === 'portfolio' ? o.value : f.concepts.find(c => c.id === o.value).portfolio_id;
    for (const id of moved) { const h = resolveHome(all(g).find(x => x.id === id), g); assert.equal(h.portfolioId, pf, `${w.id}→${o.value}: ${id}`); if (to === 'concept') assert.equal(h.conceptId, o.value, id); }
    others(f, g, new Set(moved)); same(f, undone(g, p.steps)); n++;
  }
  for (const c of ['k1', 'k2', 'kc']) for (const o of destinations(f, { kind: 'concept', id: c })) {
    const p = movePlan(f, { kind: 'concept', id: c, dest: o.value }), g = afterSteps(f, p.steps), moved = p.moving.map(x => x.id);
    for (const id of moved) assert.equal(S(resolveHome(all(g).find(x => x.id === id), g).portfolioId), o.value === UNCAT ? '' : o.value, `${c}→${o.value}: ${id}`);
    others(f, g, new Set(moved)); same(f, undone(g, p.steps)); n++;
  }
  assert.ok(n > 30, String(n));
});
const S = (v) => (v == null ? '' : String(v));
/* المفهوم يُكتب أولاً ثم أعماله؛ أي خطوة تُرفض تعيد ما قبلها، فلا مفهوم في مجلس وأعماله في آخر */
test('رفض أي خطوة يعيد ما نُفِّذ كما كان', async () => {
  const { runUnits } = await import('../js/works-table-actions.js');
  const f = base(), p = movePlan(f, { kind: 'concept', id: 'k1', dest: 'pc' });
  assert.ok(p.steps.length > 2 && p.steps[0].table === 'concepts');
  for (let bad = 0; bad < p.steps.length; bad++) {
    let g = structuredClone(f), n = 0;
    const put = (s, patch) => { g = afterSteps(g, [{ ...s, patch }]); };
    const e = await runUnits(p.steps.map(s => ({ run: async () => { if (n++ === bad) throw new Error('مرفوض'); put(s, s.patch); }, undo: async () => put(s, s.before) }))).catch(x => x);
    assert.match(e.message, /مرفوض/); same(f, g); assert.equal(!!e.reverted, bad > 0, 'وتُقال الإعادة إن وُجدت');
  }
});

/* ما تركه المستخدم يبقى ولو انتقل أبوه، وما يتبع ولم يُختر يُسمّى */
const family = () => {
  const c = (pf) => ({ id: 'cn_' + pf, name: 'عام', is_default_line: true, portfolio_id: pf, council_id: 'c1', is_active: true });
  const w = (id, up, x = {}) => ({ id, name: id, parent_id: 'cn_F', parent_item_id: up, is_active: true, status: 'active', ...x });
  return { orgs: [], councils: [{ id: 'c1', name_ar: 'م' }], portfolios: ['F', 'G'].map(id => ({ id, name_ar: id, council_id: 'c1', status: 'active' })), concepts: [c('F'), c('G')],
    products: [w('P', null)], initiatives: [], projects: [w('A', 'P'), w('B', 'P', { portfolio_override_id: 'F' }), w('B1', 'B'), w('C', 'P')] };
};
const pfOf = (f, id) => resolveHome([...f.products, ...f.projects].find(x => x.id === id), f).portfolioId;
test('keep: المتروك يبقى في محفظته ومعه ما تحته، ويُذكر باقياً', () => {
  const f = family(), p = movePlan(f, { kind: 'work', id: 'P', dest: 'G' }, { keep: ['B'] }), g = afterSteps(f, p.steps);
  assert.deepEqual(['P', 'A', 'B', 'B1', 'C'].map(id => pfOf(g, id)), ['G', 'G', 'F', 'F', 'G']);
  assert.deepEqual([p.moving.map(x => x.id), p.staying.map(x => x.id)], [['A', 'C'], ['B', 'B1']]);
  assert.equal(g.projects.find(x => x.id === 'B').parent_item_id, 'P', 'ارتباطه بأبيه باقٍ');
});
test('followersOf: ما يتبع ولم يُختر، منسوباً إلى أقرب مختار', () => {
  const f = family();
  assert.deepEqual(followersOf(f, ['P', 'B'], 'G').map(x => [x.id, x.with]), [['B1', 'B'], ['A', 'P'], ['C', 'P']]);
  assert.deepEqual(followersOf(f, ['P'], 'G', ['B', 'C']).map(x => x.id), ['A']);
});
