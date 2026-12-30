import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveVerdict, moveFacts, stagePlan, MOVED, BORN } from '../js/deck-move-model.js';
import { afterSteps } from '../js/move-model.js';
import { resolveHome } from '../js/hierarchy-model.js';

const line = (pf, c) => ({ id: 'cn_' + pf, name: 'عام', is_default_line: true, portfolio_id: pf, council_id: c, is_active: true });
const card = (id, pf, x = {}) => ({ id, name: id, parent_id: 'cn_' + pf, is_active: true, status: 'active', card_type: 'brand', brand_id: 'b_' + id, plan_state: 'proposed', ...x });
const base = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة' }, { id: 'o2', name_ar: 'المكتب' }],
  councils: [{ id: 'c1', org_id: 'o1', name_ar: 'التنفيذي' }, { id: 'c2', org_id: 'o1', name_ar: 'الثاني' }, { id: 'c3', org_id: 'o2', name_ar: 'التأسيسي' }],
  portfolios: [['F', 'c1'], ['G', 'c1'], ['H', 'c2'], ['X', 'c3']].map(([id, council_id]) => ({ id, name_ar: 'محفظة ' + id, council_id, status: 'active' })),
  concepts: [line('F', 'c1'), line('G', 'c1'), line('H', 'c2'), line('X', 'c3')],
  brands: ['w', 'm'].map(k => ({ id: 'b_' + k, name: k, org_id: 'o1', portfolio_id: 'F', is_active: true, created_at: '2026-12-29T08:00:00Z' })),
  products: [], initiatives: [], brand_stages: [], project_phases: [],
  projects: [card('w', 'F'), card('m', 'F'), { id: 'm2', name: 'ورشة', parent_id: 'cn_F', is_active: true, status: 'active', brand_id: 'b_m' }]
});
const V = (f, id, dest) => moveVerdict(f, id, dest, { makeId: () => 'new' });
const keys = (v) => moveFacts(v).map(x => x[0]);

test('المجلس نفسه بلا ما يبقى: فوراً، ومحفظته: لا شيء', () => {
  const v = V(base(), 'w', 'G');
  assert.deepEqual([v.mode, v.why, v.homeFollows], ['now', [], true]);
  assert.equal(V(base(), 'w', 'F').mode, 'none');
});
test('مجلس آخر أو كيان آخر: معاينة بأسبابها', () => {
  const f = base(), h = V(f, 'w', 'H'), x = V(f, 'w', 'X');
  assert.deepEqual([h.mode, h.why], ['ask', ['council']]);
  assert.deepEqual([x.mode, x.why], ['ask', ['org', 'council']]);
  assert.deepEqual(keys(h), ['who', 'base', 'home', 'same']);
  assert.deepEqual(keys(x), ['who', 'base', 'home', 'org', 'same']);
  assert.match(moveFacts(x).find(r => r[0] === 'org')[2], /يبقى «منظومة» كياناً أساساً\. تغييره من صفحة البراند/);
});
test('أعمال أخرى للبراند في المحفظة نفسها: معاينة ولو في المجلس نفسه', () => {
  const v = V(base(), 'm', 'G');
  assert.deepEqual([v.mode, v.why, v.others.map(w => w.id), v.away], ['ask', ['brand'], ['m2'], 0]);
});
test('براند أعماله في محفظتين: ما في غير محفظة البطاقة لا يتحرك ولا يُعرض للنقل', () => {
  const f = base(); f.projects[2].parent_id = 'cn_G';
  const v = V(f, 'm', 'H');
  assert.deepEqual([v.others, v.away], [[], 1]);
  assert.match(moveFacts(v).find(r => r[0] === 'away')[2], /للبراند خارج هذه المحفظة: عمل واحد/);
  const g = afterSteps(f, v.plan.steps), home = (id) => resolveHome(g.projects.find(p => p.id === id), g).portfolioId;
  assert.deepEqual([home('m'), home('m2')], ['H', 'G']);
  assert.equal(V(f, 'm', 'G').mode, 'now');
  f.brands[1].portfolio_id = 'G';
  assert.equal(V(f, 'm', 'H').homeFollows, false, 'الموطن في محفظة أخرى: لا يتبع البطاقة');
});
test('عمل تحته باقٍ في محفظة أخرى: معاينة تقول ما يبقى', () => {
  const f = base(); f.projects.push({ id: 'k', name: 'تابع', parent_id: 'cn_F', parent_item_id: 'w', portfolio_override_id: 'G', is_active: true, status: 'active' });
  const v = V(f, 'w', 'H'); assert.ok(v.why.includes('staying') && keys(v).includes('stay'));
});
test('الاعتماد من المراحل يكفي لتحذير خط الأساس', () => {
  const f = base(); f.projects[0].plan_state = null; f.project_phases = [{ id: 'p', item_id: 'w', plan_state: 'approved' }];
  const v = V(f, 'w', 'H'); assert.equal(v.approved, true);
  assert.match(moveFacts(v).find(r => r[0] === 'base')[2], /محذوفاً/);
  f.project_phases.push({ id: 'g', item_id: 'w', plan_state: 'proposed', is_milestone: true });
  assert.equal(V(f, 'w', 'H').approved, false, 'بوابة مقترحة: لم يكتمل اعتماده');
});

const opts = { today: '2027-01-05', me: 'u1', dayOf: (x) => String(x).slice(0, 10) };
const st = (id, portfolio_id, reason, started_on = '2027-01-05', x = {}) => ({ id, brand_id: 'b_w', portfolio_id, reason, started_on, created_at: `${started_on}T0${id}:00:00Z`, created_by: 'u1', ...x });
const brand = { id: 'b_w', portfolio_id: 'F', created_at: '2026-12-29T08:00:00Z' };
test('stagePlan: أول نقل «نشأ» ثم «نُقل»، والثاني في اليوم نفسه يستبدل، والعودة لا تترك شيئاً', () => {
  assert.deepEqual(stagePlan({ brand_stages: [] }, brand, 'G', opts), { remove: [], add: [['F', '2026-12-29', BORN], ['G', '2027-01-05', MOVED]] });
  const born = st('1', 'F', BORN, '2026-12-29', { created_at: '2027-01-05T01:00:00Z' }), moved = st('2', 'G', MOVED), full = { brand_stages: [born, moved] };
  const again = stagePlan(full, brand, 'H', opts);
  assert.deepEqual([again.remove.map(r => r.id), again.add], [['2'], [['H', '2027-01-05', MOVED]]]);
  const back = stagePlan(full, brand, 'F', opts);
  assert.deepEqual([back.remove.map(r => r.id), back.add], [['2', '1'], []]);
});
test('stagePlan: مرحلة كتبها غيرك أو في يوم سابق لا تُحذف', () => {
  const full = { brand_stages: [st('1', 'F', BORN, '2026-12-29'), st('2', 'G', MOVED, '2027-01-05', { created_by: 'u2' })] };
  assert.deepEqual(stagePlan(full, brand, 'H', opts).remove, []);
  const old = { brand_stages: [st('1', 'F', BORN, '2026-12-29'), st('2', 'G', MOVED, '2027-01-04')] };
  assert.deepEqual(stagePlan(old, brand, 'F', opts), { remove: [], add: [['F', '2027-01-05', MOVED]] });
});
