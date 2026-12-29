/* tests/plan-waiting-model.test.mjs (S4): المجالس المنتظرة لاعتماد الخطة، من مصدر واحد مع زر الاعتماد */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plansWaiting, waitingText, waitingHref, blockedText, hiddenText, inCouncils, orgBeside } from '../js/plan-waiting-model.js';
import { buildCockpit } from '../js/cockpit-model.js';
import { setWriteGate, writeOpen } from '../js/write-gate.js';

const full = () => {
  const w = (id, k, lane, state, x = {}) => ({ id, name: id, entity_type: 'مشروع', parent_id: `k_${k}`, status: 'active', is_active: true, plan_lane: lane, plan_state: state, ...x });
  const ks = ['a', 'b', 'd'];
  return { orgs: [{ id: 'o1', name_ar: 'منظومة', sort_order: 1 }, { id: 'o2', name_ar: 'ملكة', sort_order: 2 }],
    councils: [{ id: 'c_b', name_ar: 'المجلس التنفيذي', org_id: 'o2', sort_order: 1 }, { id: 'c_a', name_ar: 'المجلس التنفيذي', org_id: 'o1', sort_order: 5 }, { id: 'c_d', name_ar: 'مجلس الأمناء', org_id: 'o2', sort_order: 9 }],
    portfolios: ks.map(k => ({ id: `pf_${k}`, name_ar: k, council_id: `c_${k}` })),
    concepts: ks.map(k => ({ id: `k_${k}`, name: k, portfolio_id: `pf_${k}`, council_id: `c_${k}` })), products: [], initiatives: [],
    projects: [w('a1', 'a', 'growth', 'proposed'), w('a2', 'a', 'growth', 'approved'), w('b1', 'b', 'foundation', 'proposed'), w('d1', 'd', 'enablers', 'approved'),
      w('x1', 'd', null, 'proposed'), w('x2', 'd', 'قديم', 'proposed'), w('z', 'a', 'growth', 'proposed', { deleted_at: '2026-01-01' })],
    project_phases: [{ id: 'p1', item_id: 'a2', start_date: '2027-01-01', end_date: '2027-02-01', plan_state: 'proposed' },
      { id: 'm1', item_id: 'a1', start_date: '2027-03-01', end_date: '2027-03-01', is_milestone: true, plan_state: 'proposed' },
      { id: 'p28', item_id: 'd1', start_date: '2028-01-01', end_date: '2028-02-01', plan_state: 'proposed' }] };
};

test('المجالس المنتظرة بالاسم والعدد والترتيب، والمعتمد والمحذوف خارجها', () => {
  const m = plansWaiting(full(), { year: 2027 });
  assert.deepEqual(m.councils.map(c => c.id), ['c_a', 'c_b'], 'بترتيب الكيانات ثم المجالس');
  assert.deepEqual(m.councils.map(c => c.org), ['منظومة', 'ملكة'], 'الكيان يميّز الاسم المتكرر');
  assert.deepEqual(m.councils[0].plan.counts, { items: 1, phases: 1, milestones: 1 });
  assert.equal(waitingText(m.councils[0].plan.counts), 'عمل واحد ومرحلة واحدة ومعلم واحد');
  assert.deepEqual(m.counts, { items: 2, phases: 1, milestones: 1 });
});
test('بلا مسار صالح: لا يُحسب منتظراً، ويُذكر في جملة واحدة', () => {
  const m = plansWaiting(full(), { year: 2027 });
  assert.equal(m.blocked, 2);
  assert.ok(!m.councils.some(c => c.id === 'c_d'));
  assert.match(blockedText(1), /^عمل مقترح واحد لا يدخل الاعتماد بعد/);
  assert.match(blockedText(2), /^عملان مقترحان لا يدخلان الاعتماد/);
  assert.match(blockedText(3), /^3 أعمال مقترحة لا تدخل/);
  assert.match(blockedText(29), /^29 عملاً مقترحاً لا تدخل/);
  assert.equal(blockedText(0), '');
});
test('مجلس موقوف (is_active=false) لا تفتحه اللوحة: لا يُحسب منتظراً، وأعماله تُذكر', () => {
  const f = full(); f.councils.find(c => c.id === 'c_b').is_active = false;
  const m = plansWaiting(f, { year: 2027 });
  assert.deepEqual([m.councils.map(c => c.id), m.blocked], [['c_a'], 3]);
});
test('السنة والمستوى والرؤية تحصر القائمة', () => {
  assert.deepEqual(plansWaiting(full(), { year: 2028 }).councils.map(c => c.id), ['c_a', 'c_b', 'c_d'], 'مرحلة 2028 في سنتها');
  assert.deepEqual(plansWaiting(full(), { year: 2027, level: { orgId: 'o2' } }).councils.map(c => c.id), ['c_b']);
  assert.deepEqual(plansWaiting(full(), { year: 2027, access: { canSee: () => true, canSeeCouncil: c => c === 'c_a' } }).councils.map(c => c.id), ['c_a'], 'ما يحق له رؤيته وحده');
  assert.equal(plansWaiting(full(), { year: 2027, access: { canSee: () => false } }).empty, true);
});
test('بطاقة «اليوم»: مجلس واحد ← لوحته، وأكثر ← القائمة، وتختفي بعد الاعتماد ولو بقي ما هو بلا مسار', () => {
  const need = (f) => buildCockpit(f, { today: '2026-12-29', owner: true }).needs.all.find(x => x.type === 'approval');
  const f = full(), q = (n) => new URLSearchParams(n.href.split('?')[1]);
  assert.match(need(f).sub, /في مجلسين بانتظار الاعتماد$/);
  assert.deepEqual(need(f).cids, ['c_a', 'c_b'], 'فلتر المجلس في «الطابور» يبقي الصف لمجلس منتظر');
  assert.equal(q(need(f)).get('year'), '2027'); assert.equal(q(need(f)).has('f_c'), false);
  f.projects.find(w => w.id === 'b1').plan_state = 'approved';
  assert.equal(q(need(f)).get('f_c'), 'c_a');
  f.projects.find(w => w.id === 'a1').plan_state = 'approved';
  for (const p of f.project_phases) if (p.id !== 'p28') p.plan_state = 'approved';
  assert.equal(need(f), undefined);
});
test('الرابط والصياغة', () => {
  assert.equal(waitingHref(2027, { orgId: 'o1', brandId: 'b1' }, 'c_a'), '#roadmap?view=board&year=2027&f_o=o1&f_b=b1&f_c=c_a&ap=1');
  assert.equal(waitingHref(2027), '#roadmap?view=board&year=2027&f_o=&ap=1');
  assert.equal(inCouncils(2), 'مجلسين'); assert.equal(inCouncils(3), '3 مجالس');
  assert.deepEqual([1, 2, 3, 11].map(n => hiddenText(n).split(' الاعتماد')[0]), ['مجلس ينتظر', 'مجلسان ينتظران', '3 مجالس تنتظر', '11 مجلساً ينتظر']);
  const full = { orgs: [{ id: 'o', name_ar: 'منظومة' }] };
  assert.equal(orgBeside(full, { org_id: 'o', name_ar: 'المجلس التنفيذي' }), 'منظومة');
  assert.equal(orgBeside(full, { org_id: 'o', name_ar: 'المجلس التنفيذي لمنظومة' }), ''); assert.equal(orgBeside(full, { name_ar: 'مجلس' }), '');
});
test('writeOpen يسأل البوابة بلا تنبيه', () => {
  let told = 0;
  setWriteGate(() => true, () => { told++; });
  assert.equal(writeOpen(), false); assert.equal(told, 0);
  setWriteGate(null); assert.equal(writeOpen(), true);
});
