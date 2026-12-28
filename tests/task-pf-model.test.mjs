/* N1 «مهام الكيان ووسم المحفظة»: الوسم الموروث، الكيان، نطاق الشجرة، الصلاحية، ومرآة الخادم في المحوّل المحلي */
import test from 'node:test';
import assert from 'node:assert/strict';
import { taskPfKind, taskOrgOf, taskPfTag, taskInOrgScope, canTaskOrg, orgTaskInCouncils, PF_DEFAULT } from '../js/task-pf-model.js';
import { guardTaskRow } from '../js/data/local-adapter.js';
import { buildHierarchy, taskKey } from '../js/tasks-model.js';
import { taskPredicate } from '../js/filter-model.js';

const full = {
  features: { orgTasks: true },
  orgs: [{ id: 'o1', name_ar: 'الكيان أ' }, { id: 'o2', name_ar: 'الكيان ب' }],
  councils: [{ id: 'c1', name_ar: 'مجلس ١', org_id: 'o1' }, { id: 'c2', name_ar: 'مجلس ٢', org_id: 'o2' }],
  portfolios: [{ id: 'pG', name_ar: 'محفظة النمو', council_id: 'c1', kind: 'growth' },
               { id: 'pV', name_ar: 'محفظة', council_id: 'c2', kind: 'رؤية' }],
  concepts: [{ id: 'k1', name: 'خط', portfolio_id: 'pG', council_id: 'c1' }],
  projects: [{ id: 'w1', name: 'عمل', parent_id: 'k1', is_active: true }],
  brands: [{ id: 'b1', name: 'براند', portfolio_id: 'pV', org_id: 'o2' }, { id: 'b2', name: 'بلا محفظة', org_id: 'o1' }],
  portfolio_kinds: []
};

test('الوسم يرث من الموطن، ومهام الكيان والمجلس صريحة وافتراضها تأسيس', () => {
  assert.equal(taskPfKind(full, { link_level: 'item', link_id: 'w1' }), 'growth');
  assert.equal(taskPfKind(full, { link_level: 'concept', link_id: 'k1' }), 'growth');
  assert.equal(taskPfKind(full, { link_level: 'portfolio', link_id: 'pV' }), 'vision');   /* اسم بديل عربي */
  assert.equal(taskPfKind(full, { link_level: 'org', link_id: 'o1' }), PF_DEFAULT);
  assert.equal(PF_DEFAULT, 'founding');
  assert.equal(taskPfKind(full, { link_level: 'org', link_id: 'o1', pf_kind: 'growth' }), 'growth');
  assert.equal(taskPfKind(full, { link_level: 'council', link_id: 'c1', pf_kind: 'vision' }), 'vision');
  assert.equal(taskPfKind(full, { link_level: 'brand', link_id: 'b1' }), 'vision');
  assert.equal(taskPfKind(full, { link_level: 'brand', link_id: 'b2' }), 'founding');
  assert.equal(taskPfKind(full, { link_level: null, link_id: null }), 'founding');
});

test('taskOrgOf يحلّ الكيان من كل مستوى، والوسم نصاً «النوع · الكيان»', () => {
  assert.equal(taskOrgOf(full, { link_level: 'org', link_id: 'o2' })?.id, 'o2');
  assert.equal(taskOrgOf(full, { link_level: 'item', link_id: 'w1' })?.id, 'o1');
  assert.equal(taskOrgOf(full, { link_level: 'portfolio', link_id: 'pV' })?.id, 'o2');
  assert.equal(taskOrgOf(full, { link_level: 'brand', link_id: 'b2' })?.id, 'o1');
  assert.equal(taskOrgOf(full, { link_level: 'cmo', link_id: null }), null);
  const g = taskPfTag(full, { link_level: 'org', link_id: 'o1' });
  assert.deepEqual([g.icon, g.text], ['🏗', 'تأسيس · الكيان أ']);
});

test('نطاق الكيان يشمل شجرته كلها، والبراند يضيّق', () => {
  const tasks = [{ id: 1, link_level: 'org', link_id: 'o1' }, { id: 2, link_level: 'item', link_id: 'w1' },
    { id: 3, link_level: 'council', link_id: 'c2' }, { id: 4, link_level: 'org', link_id: 'o2' }, { id: 5, link_level: 'brand', link_id: 'b1' }, { id: 6, link_level: 'nope_x' }];
  assert.deepEqual(tasks.filter(t => taskInOrgScope(full, t, { orgId: 'o1' })).map(t => t.id), [1, 2]);
  assert.deepEqual(tasks.filter(t => taskInOrgScope(full, t, { orgId: 'o2' })).map(t => t.id), [3, 4, 5]);
  assert.deepEqual(tasks.filter(t => taskInOrgScope(full, t, { brandId: 'b1' })).map(t => t.id), [4, 5]);
  assert.equal(tasks.filter(t => taskInOrgScope(full, t, {})).length, 6);
});

test('canTaskOrg: المالك، أو محرر في مجلس من مجالس الكيان', () => {
  const councils = full.councils;
  assert.equal(canTaskOrg({ auth: null, councils }, 'o1'), true);
  assert.equal(canTaskOrg({ auth: { isOwner: true }, councils }, 'o1'), true);
  const ed = { isOwner: false, canWriteIn: (cid) => cid === 'c1' };
  assert.equal(canTaskOrg({ auth: ed, councils }, 'o1'), true);
  assert.equal(canTaskOrg({ auth: ed, councils }, 'o2'), false);
});

test('الكيان عقدة ربط في الهيكل بعد v6_110 فقط', () => {
  const H = buildHierarchy(full);
  assert.ok(H.nodes.has('org:o1'));
  assert.equal(H.nodes.get(taskKey({ link_level: 'org', link_id: 'o1' }))?.name, 'الكيان أ');
  assert.ok(!buildHierarchy({ ...full, features: {} }).nodes.has('org:o1'));
});

test('فلتر «المحفظة» في مهامي', () => {
  const pred = taskPredicate({ q: '', sets: { pf: ['growth'] }, flags: {} }, { pfOf: (t) => taskPfKind(full, t) });
  assert.equal(pred({ title: 'أ', link_level: 'item', link_id: 'w1' }), true);
  assert.equal(pred({ title: 'ب', link_level: 'org', link_id: 'o1' }), false);
});

test('المحوّل المحلي يقبل link_level «org» ويرفض المجهول ويحرس الصلاحية كالخادم', () => {
  const s = { councils: full.councils };
  assert.doesNotThrow(() => guardTaskRow(s, { link_level: 'org', link_id: 'o1', pf_kind: 'growth' }, null));
  assert.doesNotThrow(() => guardTaskRow(s, { link_level: 'org', link_id: 'o1' }, { role: 'owner' }));
  assert.throws(() => guardTaskRow(s, { link_level: 'galaxy', link_id: 'x' }, null), /مستوى/);
  assert.throws(() => guardTaskRow(s, { link_level: 'org', link_id: 'o1', pf_kind: 'foundation' }, null), /نوع المحفظة/);
  const editor = { role: 'editor', rows: [{ council_id: 'c1', role: 'editor' }] };
  const viewer = { role: 'editor', rows: [{ council_id: 'c1', role: 'viewer' }] };
  assert.doesNotThrow(() => guardTaskRow(s, { link_level: 'org', link_id: 'o1' }, editor));
  assert.throws(() => guardTaskRow(s, { link_level: 'org', link_id: 'o1' }, viewer), /صلاحية/);
  assert.throws(() => guardTaskRow(s, { link_level: 'org', link_id: 'o2' }, editor), /صلاحية/);
  assert.doesNotThrow(() => guardTaskRow(s, { link_level: 'council', link_id: 'c2' }, viewer));
  /* قيد v6_10 على المصدر: الكتابة به تُرفض، وتعديل صف أقدم يحمله لا يُرفض */
  assert.throws(() => guardTaskRow(s, { source: 'mi' }, null), /مصدر/);
  assert.doesNotThrow(() => guardTaskRow(s, { source: 'mi', done: true }, null, { source: 'mi' }));
});

test('منظومة قيمة وغير المربوطة ظاهرة تحت أي نطاق كيان أو براند (كما في main)', () => {
  for (const t of [{ link_level: 'cmo', link_id: null }, { link_level: null, link_id: null }, {}]) {
    assert.equal(taskInOrgScope(full, t, { orgId: 'o1' }), true);
    assert.equal(taskInOrgScope(full, t, { brandId: 'b1' }), true);
  }
});

test('مهمة الكيان تحت نطاق مجالس: كيانها كيان أحد المجالس، وإلا تُخفى', () => {
  const f2 = { ...full, councils: [...full.councils, { id: 'c3', org_id: 'o1' }] };
  const b = { link_level: 'org', link_id: 'o2' }, a = { link_level: 'org', link_id: 'o1' };
  assert.equal(orgTaskInCouncils(f2, b, ['c1', 'c3']), false);   /* f_c=c1,c3 من كيان ألف يحجب مهمة كيان باء */
  assert.equal(orgTaskInCouncils(f2, a, ['c1', 'c3']), true);
  assert.equal(orgTaskInCouncils(f2, b, []), true);
});

test('المحوّل المحلي: المهمة القائمة على كيان تُعدَّل بعد خفض الدور، والربط الجديد يُرفض', () => {
  const s = { councils: full.councils };
  const viewer = { role: 'editor', rows: [{ council_id: 'c1', role: 'viewer' }] };
  const prev = { link_level: 'org', link_id: 'o1', done: false };
  assert.doesNotThrow(() => guardTaskRow(s, { ...prev, done: true }, viewer, prev));
  assert.throws(() => guardTaskRow(s, { ...prev, link_id: 'o2' }, viewer, prev), /صلاحية/);
  assert.throws(() => guardTaskRow(s, { link_level: 'org', link_id: 'o1' }, viewer, { link_level: 'council', link_id: 'c1' }), /صلاحية/);
});
