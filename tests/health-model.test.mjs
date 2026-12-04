/* اختبارات حكم الصحة الموحّد (v6.56). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemHealth, healthOfItem, HEALTH_LABEL, planTaskSignals } from '../js/health-model.js';
import { buildRoadmap } from '../js/roadmap-model.js';
import { buildMatrix } from '../js/matrix-model.js';
import { itemStatus, itemHealthStatus, matchItem } from '../js/filters.js';

const T = '2026-10-15';

test('القاعدة: noplan / late / at_risk / on_track', () => {
  assert.equal(itemHealth({ hasPlan: false }), 'noplan');
  assert.equal(itemHealth({ hasPlan: true, planned: 50, actual: 35 }), 'late');
  assert.equal(itemHealth({ hasPlan: true, planned: 50, actual: 45 }), 'at_risk');
  assert.equal(itemHealth({ hasPlan: true, planned: 50, actual: 48 }), 'on_track');
  assert.equal(itemHealth({ hasPlan: true, planned: 50, actual: 50, criticalLate: 1 }), 'late');
  assert.equal(itemHealth({ hasPlan: true, planned: 50, actual: 50, lateTasks: 2, criticalLate: 0 }), 'at_risk');
  assert.equal(itemHealth({ hasPlan: false, hasPhases: true, phasesLate: true }), 'late');
  assert.equal(itemHealth({ hasPlan: false, hasPhases: true }), 'on_track');
  assert.equal(itemHealth({ hasPlan: true, planned: 50, actual: 35 }, { lateGap: 20, riskGap: 10 }), 'at_risk');
  assert.equal(HEALTH_LABEL.at_risk, 'معرّض للخطر');
});

test('إشارات المهام: الأوراق المتأخرة والحرجة فقط', () => {
  const s = planTaskSignals({ tasks: [
    { name: 'ملخص', level: 0 }, { name: 'أ', level: 1, finish: '2026-10-01', percent: 50, critical: true },
    { name: 'ب', level: 1, finish: '2026-10-01', percent: 100, critical: true },
    { name: 'ج', level: 1, finish: '2026-10-10', percent: 0 }] }, T);
  assert.deepEqual(s, { lateTasks: 2, criticalLate: 1 });
});

/* سيناريوهات: كل منها خطة؛ يجب أن يتفق الحكم في الخطة الشاملة والمصفوفة والفلتر */
const PLANS = {
  gap:  { tasks: [{ name: 'أ', start: '2026-09-01', finish: '2026-11-30', percent: 10, duration: 60 }] },
  crit: { tasks: [{ name: 'أ', start: '2026-09-01', finish: '2026-10-01', percent: 100, duration: 20 },
                  { name: 'ب', start: '2026-10-01', finish: '2026-10-10', percent: 90, duration: 5, critical: true },
                  { name: 'ج', start: '2026-10-10', finish: '2026-12-31', percent: 5, duration: 50 }] },
  risk: { tasks: [{ name: 'أ', start: '2026-10-01', finish: '2026-10-10', percent: 95, duration: 8 },
                  { name: 'ب', start: '2026-10-11', finish: '2026-12-31', percent: 5, duration: 60 }] },
  ok:   { tasks: [{ name: 'أ', start: '2026-10-01', finish: '2026-12-31', percent: 20, duration: 60 }] }
};

test('الحكم نفسه عبر الخطة الشاملة والمصفوفة والفلتر', () => {
  const ids = Object.keys(PLANS);
  const state = { concepts: [{ id: 'c', name: 'خط' }], products: [],
    projects: ids.map(k => ({ id: k, parent_id: 'c', name: k, planner_project_id: k })),
    initiatives: [{ id: 'none', parent_id: 'c', name: 'بلا' }] };
  const rm = buildRoadmap(state, { planDataOf: (r) => PLANS[r.planner_project_id] || null, today: T });
  const works = rm.tree[0].children[0].children;
  const mx = buildMatrix(ids.map(k => ({ key: k, label: k, plan: PLANS[k] })), { today: T });
  const store = { full: { project_phases: [] }, planDataOf: (r) => PLANS[r.planner_project_id] || null, planOf: () => null,
    planSignals: new Map() };
  const want = { gap: 'late', crit: 'late', risk: 'at_risk', ok: 'on_track' };
  for (const k of ids) {
    const raw = state.projects.find(p => p.id === k);
    const viaRoadmap = works.find(w => w.id === k).verdict;
    const viaMatrix = mx.rows.find(r => r.key === k).health;
    const viaStore = healthOfItem(store, raw, T);
    assert.equal(viaRoadmap, want[k], 'roadmap ' + k);
    assert.equal(viaMatrix, want[k], 'matrix ' + k);
    assert.equal(viaStore, want[k], 'store ' + k);
    assert.equal(itemHealthStatus(store, raw, T), want[k]);
    assert.equal(itemStatus(store, raw, T), want[k] === 'late' ? 'late' : 'plan');
  }
  assert.equal(works.find(w => w.id === 'none').verdict, 'noplan');
  assert.equal(itemStatus(store, state.initiatives[0], T), 'noplan');
});

test('الفلتر: plan القديم يشمل المعرّض وعلى المسار، وat_risk خيار مستقل', () => {
  const store = { full: { project_phases: [] }, planDataOf: (r) => PLANS[r.planner_project_id], planOf: () => null };
  const H = { nodes: new Map() };
  const node = (k) => ({ key: k, kind: 'project', raw: { id: k, planner_project_id: k } });
  const f = (s) => ({ c: [], pf: [], b: [], e: [], k: [], s, q: '' });
  assert.equal(matchItem(store, H, node('risk'), f(['plan']), T), true);
  assert.equal(matchItem(store, H, node('risk'), f(['at_risk']), T), true);
  assert.equal(matchItem(store, H, node('ok'), f(['at_risk']), T), false);
  assert.equal(matchItem(store, H, node('gap'), f(['plan']), T), false);
  assert.equal(matchItem(store, H, node('gap'), f(['late']), T), true);
});

/* v6.70: خطر أحمر مفتوح بلا معالجة */
import { healthWarnings as v670Warnings, healthOfItem as v670Health } from '../js/health-model.js';
test('v6.70: خطر أحمر بلا معالجة يضيف تحذيراً ويرفع على المسار إلى معرّض', () => {
  const risks = [{ id: 'r1', item_id: 'w1', likelihood: 4, impact: 4, score: 16, status: 'open', mitigation: '' }];
  const store = { risksOf: () => risks, getFinance: () => null, full: { project_phases: [{ item_id: 'w1', status: 'active', progress: 50 }] } };
  const raw = { id: 'w1', entity_type: 'مشروع' };
  assert.deepEqual(v670Warnings(store, raw, '2026-12-03').map(w => w.key), ['risk_unmitigated']);
  assert.equal(v670Health(store, raw, '2026-12-03'), 'at_risk');
  risks[0].mitigation = 'خطة بديلة';
  assert.deepEqual(v670Warnings(store, raw, '2026-12-03'), []);
  assert.equal(v670Health(store, raw, '2026-12-03'), 'on_track');
});
test('v6.70: صرف يسبق الإنجاز (v6.71: المبالغ من «رؤية»، فلا تحذير صرف من الحوكمة حتى الربط)', async () => {
  const { AMOUNTS_ENABLED, spendAhead, spendPct } = await import('../js/finance-model.js');
  const store = { risksOf: () => [], getFinance: () => ({ budget: 100, spent: 85 }), full: { project_phases: [{ item_id: 'w1', status: 'active', progress: 40 }] } };
  /* الحكم النقي باقٍ كما هو */
  assert.equal(spendAhead(spendPct({ budget: 100, spent: 85 }), 40), true);
  assert.deepEqual(v670Warnings(store, { id: 'w1', entity_type: 'مشروع' }, '2026-12-03').map(w => w.key), AMOUNTS_ENABLED ? ['spend_ahead'] : []);
});
