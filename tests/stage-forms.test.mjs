/* P3 نماذج المراحل: القائمة من الخطة العامة لا من مراحل المخطِّط، والبداية الفارغة، وصلاحية مجلس العمل — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.location ??= { hash: '', search: '' };
const { Store } = await import('../js/store.js');
const { generalPhases } = await import('../js/work-page-model.js');
const { dependencyOptions, startOr } = await import('../js/views/project.js');
const { planAccess, enterPlan } = await import('../js/queue-actions.js');

const T = '2026-12-20';
const storeOf = (auth) => {
  const s = new Store({ getPlans() {} });
  s.full = { orgs: [], councils: [{ id: 'c1' }, { id: 'c2' }], portfolios: [{ id: 'f', council_id: 'c1' }], concepts: [], products: [], projects: [], tasks: [],
    initiatives: [{ id: 'w', name: 'م', portfolio_id: 'f', planner_project_id: 'p1' }],
    project_phases: [{ id: 'b', item_id: 'w', name_ar: 'ثانية', sort_order: 2, depends_on_phase_id: 'a' }, { id: 'a', item_id: 'w', name_ar: 'أولى', sort_order: 1 },
      { id: 'x', item_id: 'w', name_ar: 'محذوفة', deleted_at: '2026-01-01' }, { id: 'o', item_id: 'z', name_ar: 'لغيره' }] };
  if (auth) s.auth = auth;
  s.councilId = 'c1'; s._project?.();
  s.planData = new Map([['p1', { id: 'p1', tasks: [{ id: 't', name: 'مهمة المخطِّط', level: 0, start: '2026-01-01', finish: '2026-02-01', percent: 0 }] }]]);
  return s;
};
test('قائمة «تعتمد على» بعد وصول خطة المخطِّط: مراحل الخطة العامة وحدها، والتبعية القائمة باقية', () => {
  const s = storeOf(), w = s.full.initiatives[0];
  assert.match(String(s.phasesOfProject('w')[0]?.id), /^plan:/, 'المتجر يعيد مراحل المخطِّط فعلاً');
  const list = generalPhases(s, 'w');
  assert.deepEqual(list.map(p => p.id), ['a', 'b']);
  assert.deepEqual(dependencyOptions(list, null).map(o => o.value), ['', 'a', 'b']);
  assert.deepEqual(dependencyOptions(list, list[1]).map(o => o.value), ['', 'a'], 'التبعية القائمة ضمن الخيارات');
  assert.deepEqual(dependencyOptions(list, list[0]).map(o => o.value), [''], 'بلا حلقة');
  assert.ok(w);
});
test('البداية الفارغة: اليوم، أو النهاية إن سبقته', () => {
  assert.equal(startOr('', '2027-01-05', T), T);
  assert.equal(startOr('', '2026-12-01', T), '2026-12-01');
  assert.equal(startOr('2026-11-01', '2026-12-01', T), '2026-11-01');
});
test('صلاحية الخطة بمجلس العمل: المحرر يكتب، والمقترِح يقترح، والقارئ ومحرر مجلس آخر لا', () => {
  const auth = (roles) => ({ isOwner: false, user: { id: 'u' }, canWriteIn: (c) => roles[c] === 'editor', canProposeIn: (c) => roles[c] === 'contributor' });
  const of = (roles) => { const s = storeOf(auth(roles)); return { s, a: planAccess(s, s.full.initiatives[0]) }; };
  assert.deepEqual(of({ c1: 'editor' }).a, { cid: 'c1', write: true, propose: false });
  assert.deepEqual(of({ c1: 'contributor' }).a, { cid: 'c1', write: false, propose: true });
  assert.deepEqual(of({ c1: 'viewer' }).a, { cid: 'c1', write: false, propose: false });
  const other = of({ c1: 'viewer', c2: 'editor' }); other.s.councilId = 'c2';
  assert.throws(() => enterPlan(other.s, other.s.full.initiatives[0]), /للقراءة فقط/, 'صلاحية المجلس الحالي لا تكفي');
  const pro = of({ c1: 'contributor' });
  assert.throws(() => enterPlan(pro.s, pro.s.full.initiatives[0]), /للقراءة فقط/, 'لا إتمام ولا حذف للمقترِح');
  assert.doesNotThrow(() => enterPlan(pro.s, pro.s.full.initiatives[0], { propose: true }));
});
