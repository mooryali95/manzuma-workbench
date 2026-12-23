/* v6.61: «بيت المحفظة» — النموذج النقي */
import test from 'node:test';
import assert from 'node:assert/strict';
import { portfolioHome, neighbors, filterItems, groupItems, reasonOf } from '../js/portfolio-home-model.js';

const TODAY = '2026-12-01';
const H = { a1: 'late', a2: 'at_risk', a3: 'noplan', a4: 'on_track', a5: 'on_track', b1: 'late', b2: 'late', f1: 'on_track' };

function mkStore(extra = {}) {
  const full = {
    councils: [{ id: 'c1', name_ar: 'منظومة' }],
    portfolios: [
      { id: 'pA', name_ar: 'النمو', council_id: 'c1', sort_order: 1 },
      { id: 'pB', name_ar: 'التشغيل', council_id: 'c1', sort_order: 2 },
      { id: 'pC', name_ar: 'الهادئة', council_id: 'c1', sort_order: 0 }
    ],
    concepts: [
      { id: 'kA', name: 'خط التسويق', portfolio_id: 'pA' },
      { id: 'kD', name: 'عام', portfolio_id: 'pA', is_default_line: true },
      { id: 'kB', name: 'خط ب', portfolio_id: 'pB' }
    ],
    brands: [{ id: 'br1', name_ar: 'براند أ' }],
    initiatives: [{ id: 'a5', name: 'مبادرة', parent_id: 'kA', updated_at: '2026-10-01' }],
    projects: [
      { id: 'a1', name: 'متأخر', parent_id: 'kA', owner: 'سارة', updated_at: '2026-11-30', phases: [] },
      { id: 'a2', name: 'معرّض', parent_id: 'kA', orbit_decision: 'هل نوسّع؟', updated_at: '2026-11-30' },
      { id: 'a3', name: 'بلا خطة', parent_id: 'kD', brand_id: 'br1', updated_at: '2026-11-30' },
      { id: 'a4', name: 'سليم', parent_id: 'kA', updated_at: '2026-11-30', orbit_decision: 'x' },
      { id: 'b1', name: 'ب١', parent_id: 'kB' },
      { id: 'b2', name: 'ب٢', parent_id: 'kB' },
      /* مسطّح: مفهومه في pB لكنه مُسند إلى pA */
      { id: 'f1', name: 'مُسند', parent_id: 'kB', portfolio_override_id: 'pA', updated_at: '2026-11-30' },
      /* مفهومه في pA لكنه مُسند إلى pB، فلا يُعدّ في pA */
      { id: 'o1', name: 'خارج', parent_id: 'kA', portfolio_override_id: 'pB' },
      { id: 'x1', name: 'محذوف', parent_id: 'kA', is_active: false }
    ],
    project_phases: [
      { id: 'ph1', item_id: 'a1', end_date: '2026-11-20', start_date: '2026-11-01', progress: 50 },
      { id: 'ph2', item_id: 'a2', end_date: '2026-12-10', start_date: '2026-11-01', progress: 50 },
      { id: 'ph3', item_id: 'a4', end_date: '2027-03-01', start_date: '2026-11-01', progress: 10 },
      { id: 'ph4', item_id: 'a5', end_date: '2026-12-12', start_date: '2026-11-01', progress: 10 },
      { id: 'ph5', item_id: 'f1', end_date: '2026-12-05', start_date: '2026-11-01', progress: 10 }
    ],
    ...extra
  };
  return { full, state: full, councils: full.councils, brands: full.brands, planOf: () => null, planDataOf: () => null };
}
const opts = { today: TODAY, healthOf: (r) => H[r.id] || 'on_track' };

test('العضوية بالمحفظة الفعلية (التجاوز portfolio_override_id)', () => {
  const m = portfolioHome(mkStore(), 'pA', opts);
  const ids = m.items.map(i => i.id).sort();
  assert.deepEqual(ids, ['a1', 'a2', 'a3', 'a4', 'a5', 'f1']);
  assert.equal(m.portfolio.id, 'pA');
  assert.equal(m.council.name_ar, 'منظومة');
});

test('الصحة والمؤشرات الستة', () => {
  const m = portfolioHome(mkStore(), 'pA', opts);
  assert.deepEqual(m.health, { late: 1, at_risk: 1, on_track: 3, noplan: 1, paused: 0 });
  assert.equal(m.kpis.active, 6);
  assert.equal(m.kpis.late, 1);
  assert.equal(m.kpis.atRisk, 1);
  assert.equal(m.kpis.decisions, 2);
  /* المستحق خلال 14 يوماً: a2 (12-10)، a5 (12-12)، f1 (12-05)؛ a1 مضى، a4 بعيد */
  assert.equal(m.kpis.due14, 3);
  assert.equal('avgProgress' in m.kpis, false);
});

test('T1 التغطية بتعريف «كل المحافظ»: غير المكتمل الذي له خطة أو مراحل', () => {
  const st = mkStore();
  const d = st.full || st;
  const P = d.projects;
  P.find(p => p.id === 'a1').planner_project_id = 'pl1';
  P.find(p => p.id === 'a2').planner_project_id = 'pl2';
  P.push({ id: 'dn', name: 'مكتمل', parent_id: 'kA', status: 'completed', planner_project_id: 'pl3' });
  const m = portfolioHome(st, 'pA', opts);
  /* المكتمل لا يدخل؛ T1: التغطية بقاعدة kpi-model الواحدة (خطة مربوطة أو مراحل يدوية، أي ما ليس «بلا خطة»)، كصف «كل المحافظ» */
  assert.deepEqual(m.kpis.coverageOf, { withPlan: 5, total: 6 });
  assert.equal(m.kpis.coverage, 83);
});

test('ترتيب الاستثناءات: متأخر ثم معرّض ثم بلا خطة ثم بلا تحديث', () => {
  const m = portfolioHome(mkStore(), 'pA', opts);
  assert.deepEqual(m.exceptions.map(e => [e.id, e.kind]), [['a1', 'late'], ['a2', 'at_risk'], ['a3', 'noplan'], ['a5', 'stale']]);
  assert.match(m.exceptions[0].reason, /^متأخر 11 يوماً: مرحلة/, 'السبب من verdictReason كصفحة العمل والطابور');
  assert.match(m.exceptions[1].reason, /ينتظر قراراً/);
  assert.match(m.exceptions[3].reason, /بلا تحديث منذ/);
  assert.equal(m.exceptions[0].owner, 'سارة');
  assert.equal(m.exceptions[0].due, '2026-11-20');
});

test('الحد الأعلى للاستثناءات', () => {
  const m = portfolioHome(mkStore(), 'pA', { ...opts, maxExceptions: 2 });
  assert.equal(m.exceptions.length, 2);
});

test('قائمة المشاريع مرتبة بالصحة ثم بالموعد', () => {
  const m = portfolioHome(mkStore(), 'pA', opts);
  assert.deepEqual(m.items.map(i => i.id), ['a1', 'a2', 'a3', 'f1', 'a5', 'a4']);
  const a3 = m.items.find(i => i.id === 'a3');
  assert.equal(a3.lineId, null, 'الخط الافتراضي لا يظهر وسماً');
  assert.equal(a3.brandName, 'براند أ');
});

test('الأشقاء بترتيب الأسوأ أولاً والتنقل الدائري', () => {
  const m = portfolioHome(mkStore(), 'pA', opts);
  assert.deepEqual(m.siblings.map(s => [s.id, s.late]), [['pB', 2], ['pA', 1], ['pC', 0]]);
  const n = neighbors(m.siblings, 'pA');
  assert.equal(n.prev.id, 'pB');
  assert.equal(n.next.id, 'pC');
  assert.deepEqual(neighbors([{ id: 'x' }], 'x'), { prev: null, next: null });
});

test('محفظة غير موجودة تعيد هيكلاً فارغاً آمناً', () => {
  const m = portfolioHome(mkStore(), 'nope', opts);
  assert.equal(m.portfolio, null);
  assert.equal(m.items.length, 0);
  assert.equal(m.kpis.coverage, null);
  assert.deepEqual(m.siblings, []);
});

test('الترشيح والتجميع', () => {
  const m = portfolioHome(mkStore(), 'pA', opts);
  assert.deepEqual(filterItems(m.items, { sets: { health: ['late', 'noplan'] } }).map(i => i.id), ['a1', 'a3']);
  assert.deepEqual(filterItems(m.items, { q: 'مُسند' }).map(i => i.id), ['f1']);
  assert.deepEqual(filterItems(m.items, { sets: { kind: ['initiative'] } }).map(i => i.id), ['a5']);
  const g = groupItems(m.items, 'line');
  assert.equal(g[g.length - 1].label, 'بلا خط');
  assert.equal(groupItems(m.items, 'none').length, 1);
});

test('reasonOf', () => {
  assert.equal(reasonOf('noplan', { today: TODAY }), 'بلا خطة مربوطة ولا مراحل');
  assert.equal(reasonOf('late', { today: TODAY }), 'متأخر عن خطته');
});

test('v6.64: الخط المؤرشف أو الموقوف بالـ status يغيب أو يبقى بالمصفاة الموحّدة (isLive)', () => {
  const s = mkStore();
  s.full.concepts.find(c => c.id === 'kD').status = 'archived';
  s.full.projects.find(p => p.id === 'a4').status = 'paused';
  const ids = portfolioHome(s, 'pA', opts).items.map(i => i.id).sort();
  assert.deepEqual(ids, ['a1', 'a2', 'a4', 'a5', 'f1'], 'a3 غاب تبعاً لخطه، والموقوف باقٍ');
  const s2 = mkStore();
  s2.full.portfolios.find(p => p.id === 'pB').status = 'archived';
  assert.deepEqual(portfolioHome(s2, 'pA', opts).items.map(i => i.id).sort(), ['a1', 'a2', 'a3', 'a4', 'a5'], 'f1 خطه في محفظة مؤرشفة');
});
