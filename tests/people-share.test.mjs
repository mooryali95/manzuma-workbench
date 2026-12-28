/* v6_115 «ملف المورد والإسناد ومتابعة المجلس»: من يرى المهمة، وصفحة الفرد، والمسؤول الواحد، وقائمة المجلس — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = {};
globalThis.localStorage ??= { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const { FIXTURE } = await import('./e2e/people.data.mjs');
const { shareDefault, reachText, reachPatch, reachOf, isPrivate, fromText, arrived, markSeen, historyText } = await import('../js/task-share.js');
const { taskFromAction } = await import('../js/mi-model.js');
const { initials, attentionText, personPage, tabsFor, tabOf, affiliationLines } = await import('../js/person-model.js');
const { responsibleOf, responsibleName, responsiblePatch, teamOf, ownerPatch, OLD } = await import('../js/responsible.js');
const { councilFollowed, councilPrivate, unfollowedWorks } = await import('../js/council-follow-model.js');
const { visibleTasksOn, ownTasks } = await import('../js/task-core.js');
const { byUrgency } = await import('../js/task-lines.js');
const { filterResources, resourceTaskIndex } = await import('../js/resources-model.js');
const { scopedWhere } = await import('../js/components/resource-memberships.js');
const { workSlots } = await import('../js/work-page-model.js');
const { writtenByOthers } = await import('../js/council-card-actions.js');
const { taskSource, dbSource } = await import('../js/tasks-model.js');
const { lifeOf } = await import('../js/lifecycle-model.js');

const T = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const F = (sharing = true, x = {}) => ({ ...structuredClone(FIXTURE), features: { sharing, governance: true }, ...x });
const S = (full, me = 'local', x = {}) => ({ full, myUserId: me, tasksEnabled: true, online: true, canWrite: true, life: lifeOf(full), orgs: full.orgs, adapter: { getPlans() {}, localIsOwner: () => me === 'local' }, ...x });
const has = (a, b) => assert.ok(a.includes(b), `«${a}» بلا «${b}»`);

test('الافتراض لكل منشئ: عمل يتابعه مجلس، ومجلس مباشرة، والباقي خاص، وما يُكتب آلياً خاص دائماً', () => {
  const f = F(), on = (t, o) => shareDefault(f, 'local', t, o);
  assert.deepEqual(on({ link_level: 'item', link_id: 'pr1' }), { follow_work: true });
  assert.deepEqual(on({ link_level: 'item', link_id: 'pr2' }), {});
  assert.deepEqual(on({ link_level: 'item', link_id: 'pj1' }), {}, 'المشروع يتابعه مديره في المخطِّط');
  assert.deepEqual(on({ link_level: 'council', link_id: 'c1' }), { follow_council_id: 'c1' });
  for (const l of [{ link_level: 'org', link_id: 'o1' }, { link_level: 'portfolio', link_id: 'pf1' }, { link_level: 'cmo', link_id: 'cmo' }, {}]) assert.deepEqual(on(l), {});
  assert.deepEqual(on({ assignee_individual_id: 'ind1' }), { share_person_id: 'ind1' }, 'له حساب');
  assert.deepEqual(on({ assignee_individual_id: 'ind3' }), {}, 'بلا حساب');
  assert.deepEqual(shareDefault(f, 'u1', { assignee_individual_id: 'ind1' }), {}, 'لنفسه');
  assert.deepEqual(on({ link_level: 'item', link_id: 'pr1', assignee_individual_id: 'ind1' }, { auto: true }), {});
  assert.deepEqual(shareDefault(F(false), 'local', { link_level: 'item', link_id: 'pr1', assignee_individual_id: 'ind1' }), {}, 'بلا الترحيل لا يُرسل شيء');
});
test('follow_work لا يصحبه follow_council_id في أي اختيار', () => {
  assert.deepEqual(reachPatch('work', { existing: true }), { follow_work: true });
  assert.deepEqual(reachPatch('me', { existing: true }), { follow_work: false, follow_council_id: null });
  assert.deepEqual(reachPatch('c2', { existing: true }), { follow_work: false, follow_council_id: 'c2' });
  assert.equal(reachOf({ follow_work: true, follow_council_id: 'c1' }), 'work'); assert.equal(reachOf({ follow_council_id: 'c1' }), 'c1'); assert.equal(reachOf({}), 'me');
});
test('جملة «من يراها؟» لكل حال', () => {
  const f = F(), r = (t, full = f, me = 'local') => reachText(full, t, me), on = { link_level: 'item', link_id: 'pr1' };
  assert.equal(r({}), '🔒 تراها أنت وحدك.');
  has(r({ ...on, follow_council_id: 'c1' }), 'يراها محررو «المجلس التنفيذي» وينجزونها.');
  const open = F(); open.councils[0].members_see_tasks = true;
  has(r({ ...on, follow_council_id: 'c1' }, open), 'يراها أعضاء «المجلس التنفيذي»، وينجزها محرروه.');
  has(r({ ...on, follow_work: true }), 'وإن تغيّر مجلس المنتج انتقلت معه.');
  const wait = F(); Object.assign(wait.products[0], { follow_council_id: null, follow_prev_id: 'c1' });
  has(r({ id: 't1', ...on, follow_work: true }, wait), 'خاصة الآن، وتعود إلى «المجلس التنفيذي» إن عاد يتابع المنتج.');
  const hidden = r({ follow_council_id: 'zz' });
  has(hidden, 'مجلسها لا يظهر لك، وقد يراها محرروه.'); assert.ok(!hidden.includes('zz'), 'لا معرّف خام');
  has(r({ assignee: 'د. نورة القحطاني', assignee_individual_id: 'ind1', share_person_id: 'ind1' }), 'في «مهامي» عند د. نورة القحطاني وينجزها، بلا إشعار.');
  has(r({ assignee_individual_id: 'ind1' }), 'لن تظهر عند د. نورة القحطاني: لم ترسلها إليه.');
  has(r({ assignee_individual_id: 'ind3' }), 'لن تصل إلى فيصل الدوسري حتى يربط المالك حسابه.');
  has(r({ assignee: 'خالد' }), 'اسم للتذكير فقط، ولا تصل إليه.');
  has(r({ link_level: 'org', link_id: 'o1', follow_council_id: 'c1' }), 'وسيعرف من يراها أنها على «منظومة».');
  assert.ok(!r({ link_level: 'org', link_id: 'o1' }).includes('منظومة'), 'الخاصة لا تحتاج التنبيه');
  assert.equal(r({ follow_council_id: 'c1' }, F(false)), '', 'بلا الترحيل');
});
test('«من: …» بالاسم إن رُبط حساب الكاتب، وإلا «عضو آخر»، ولا بريد', () => {
  const f = F();
  assert.equal(fromText(f, f.tasks.find(t => t.id === 't7'), 'local'), 'من: سالم الأحمد');
  assert.equal(fromText(f, f.tasks.find(t => t.id === 't1'), 'u1'), 'من: عضو آخر');
  assert.equal(fromText(f, f.tasks.find(t => t.id === 't1'), 'local'), '');
});
test('السجل المحفوظ بمعرّفات يُقرأ بأسمائه لمن تظهر له وحده', () => {
  const f = F(); f.workshops = [{ id: 'w1', title: 'ورشة القيادات' }];
  assert.equal(historyText(f, { text: 'من ورشة', workshop: 'w1' }), 'من ورشة «ورشة القيادات»');
  assert.equal(historyText(f, { text: 'من ورشة', workshop: 'zz' }), 'من ورشة');
  assert.equal(historyText(f, { text: 'نُقلت', from: 'council:c1', to: 'item:pr1' }), 'نُقلت من «المجلس التنفيذي» إلى «تأهيل القيادات الناشئة»');
});
test('وصلتني: ما أُرسل إليّ وكتبه غيري ولم يُعرض على هذا الجهاز، ولكل مستخدم قائمته', () => {
  const s = S(F(), 'u1'), ids = arrived(s).map(t => t.id).sort();
  assert.deepEqual(ids, ['t1', 't2', 't3']);
  markSeen(s, arrived(s).slice(0, 2)); assert.equal(arrived(s).length, 1);
  assert.equal(arrived(S(F(), 'local')).length, 0); assert.equal(arrived(S(F(false), 'u1')).length, 0);
});
test('مصدر المهمة: «اجتماع» و«ورشة» يُحفظان بعد الترحيل وحده', () => {
  const row = { id: 'm', title: 'اجتماع' };
  assert.equal(taskFromAction(row, { text: 'أ' }).source, 'manual');
  const t = taskFromAction(row, { text: 'أ' }, 'pr1', { wide: true, share: reachPatch('work') });
  assert.equal(t.source, 'mi'); assert.equal(t.follow_work, true); assert.equal(taskSource(t), 'mi');
  assert.equal(dbSource(t), 'manual'); assert.equal(dbSource(t, true), 'mi');
});

test('صفحة الفرد: الحرفان، وجملة ما يحتاج انتباهاً، والمتأخر أولاً، ولا اجتماعات ولا درجة', () => {
  assert.equal(initials('د. نورة القحطاني'), 'ن ق'); assert.equal(initials('فيصل'), 'ف');
  assert.equal(attentionText(0, 0), '');
  assert.equal(attentionText(1, 0), 'مهمة متأخرة واحدة.'); assert.equal(attentionText(2, 1), 'مهمتان متأخرتان، ومقعد واحد بانتظار التثبيت.');
  has(attentionText(3, 2), '3 مهام متأخرة'); has(attentionText(11, 0), '11 مهمة متأخرة');
  const f = F(), s = S(f), p = personPage(s, f.individuals[0], { today: T });
  assert.equal(p.role, 'مستشارة حوكمة'); assert.equal(personPage(s, f.individuals[1], { today: T }).role, 'التعليم', 'القطاع حين لا مسمى');
  assert.deepEqual(p.open.map(l => l.id).slice(0, 2), ['t1', 't2']); assert.equal(p.open.at(-1).id, 't5');
  assert.equal(p.attention, 'مهمتان متأخرتان، ومقعد واحد بانتظار التثبيت.');
  assert.ok(!Object.keys(p).some(k => /meet|score|rating|rank|grade/i.test(k)), 'لا قسم اجتماعات ولا تقييم');
  assert.deepEqual(affiliationLines(f, 'ind1').map(l => l.where), ['في منظومة', 'الانتماء العام']);
});
test('التبويب الثالث: للمالك وصاحبها ومن يعدّل الموارد، ومن سواهم إلى «نظرة»', () => {
  const f = F();
  assert.equal(tabsFor(S(f), 'ind1').length, 3); assert.equal(tabOf(S(f, 'u1', { canWrite: false }), 'ind1', 'data'), 'data', 'صاحبها');
  assert.equal(tabOf(S(f, 'u3', { canWrite: false }), 'ind1', 'data'), 'overview');
});

test('المسؤول الواحد: اسم واحد في كل صفحة مع الميزة، وأسماء اليوم بلاها', () => {
  const f = F(), w = f.products[1];   /* owner هند، وorbit_owner خالد */
  assert.deepEqual(responsibleOf(f, w), { id: null, name: 'خالد' });
  assert.equal(responsibleName(f, w, w.owner), 'خالد'); assert.equal(responsibleName(F(false), w, w.owner), 'هند');
  assert.equal(responsibleOf(f, f.products[0]).name, 'د. نورة القحطاني', 'اسم الفرد الآن لا النص المحفوظ');
  assert.deepEqual(responsiblePatch(f.individuals[1], { team_ids: ['ind2', 'ind3'] }), { responsible_id: 'ind2', orbit_owner: 'سالم الأحمد', owner: 'سالم الأحمد', team_ids: ['ind3'] });
  assert.deepEqual(responsiblePatch(null), { responsible_id: null, orbit_owner: null, owner: null });
  assert.deepEqual(teamOf(f, { team_ids: ['ind2', 'zz', 'ind1'], responsible_id: 'ind1' }).map(p => p.id), ['ind2']);
  assert.deepEqual(ownerPatch(f, OLD, w), {}); assert.deepEqual(ownerPatch(f, 'zz', w), {}); assert.deepEqual(ownerPatch(F(false), 'نص', w), { owner: 'نص' });
});

test('مهام المنتج واحدة في صفحته وصفحة المجلس؛ وما على عمل محجوب بلا اسم ولا معرّف', () => {
  const f = F(), s = S(f), C = councilFollowed(f, 'c1', T);
  assert.deepEqual(C.groups.map(g => g.key), ['item:pr1', 'direct']); assert.equal(C.n, 3); assert.equal(C.late, 3);
  const pr1 = C.groups[0].rows.map(l => l.id).sort();
  assert.deepEqual(visibleTasksOn(f, 'pr1', 'local').filter(t => !t.done && t.follow_council_id === 'c1').map(t => t.id).sort(), pr1);
  const m = workSlots(s, f.products[0], { today: T, online: true }), rows = [...m.late.rows, ...m.left.rows].filter(r => r.kind === 'task').map(r => r.id);
  for (const id of pr1) assert.ok(rows.includes(id), id);
  assert.equal(councilFollowed(f, 'c1', T, { skip: 't2' }).n, 2, 'الاجتماع القادم يُعرض وحده');
  f.tasks.push({ id: 'x1', title: 'على محجوب', link_level: 'item', link_id: 'secret-9', follow_council_id: 'c1', owner_id: 'u2', due_date: '2020-01-01' });
  const h = councilFollowed(f, 'c1', T).groups.at(-1);
  assert.equal(h.key, 'hidden'); assert.equal(h.name, 'أعمال لا تظهر لك'); assert.equal(h.href, null); assert.ok(!JSON.stringify([h.key, h.name, h.href]).includes('secret-9'));
});
test('بلا الميزة: قائمة المنتج مهامي وحدها كما كانت', () => {
  const f = F(false);
  assert.deepEqual(visibleTasksOn(f, 'pr1', 'local'), ownTasks(f, 'pr1', 'local'));
  assert.ok(!visibleTasksOn(f, 'pr1', 'local').some(t => t.owner_id === 'u2'));
  const m = workSlots(S(f), f.products[0], { today: T, online: true });
  assert.equal(m.tasks, ownTasks(f, 'pr1', 'local').length);
});
test('الخاص على المجلس، والأعمال التي لا يتابعها مجلس (لا مشاريع ولا منجز)', () => {
  const f = F();
  assert.deepEqual(councilPrivate(f, 'c1', 'local', T).map(l => l.id), ['t9']); assert.equal(councilPrivate(f, 'c1', 'u2', T).length, 0);
  assert.deepEqual(unfollowedWorks(f, 'c1').map(w => w.raw.id).sort(), ['in1', 'pr2']);
  f.products[1].closed_at = '2026-01-01T00:00:00Z'; assert.deepEqual(unfollowedWorks(f, 'c1').map(w => w.raw.id), ['in1']);
});
test('اجتماع أو إكمال كتبه محرر آخر: اسمه، وبلا الميزة لا شيء', () => {
  const f = F(), card = { id: 'c1', meeting: { taskId: 'mm' } };
  f.tasks.push({ id: 'mm', title: 'اجتماع المجلس: المجلس التنفيذي', link_level: 'council', link_id: 'c1', owner_id: 'u2', follow_council_id: 'c1' }, { id: 'cc', title: 'أكمل مجلس «المجلس التنفيذي» — المقعد 1', link_level: 'council', link_id: 'c1', owner_id: 'u2' });
  assert.deepEqual(writtenByOthers(S(f), card), { meeting: 'سالم الأحمد', request: 'سالم الأحمد' });
  assert.deepEqual(writtenByOthers(S(f, 'u2'), card), { meeting: '', request: '' });
  f.features.sharing = false; assert.deepEqual(writtenByOthers(S(f), card), { meeting: '', request: '' });
});
test('خمس مهام على عمل ومجلس ومحفظة وكيان وبلا ربط: أربع داخل الكيان، وتُذكر غير المربوطة', () => {
  const f = F(), mk = (id, link_level, link_id) => ({ id, title: id, link_level, link_id, owner_id: 'local', assignee_individual_id: 'ind3', assignee: 'فيصل الدوسري' });
  f.tasks = [mk('a', 'item', 'pr1'), mk('b', 'council', 'c1'), mk('c', 'portfolio', 'pf1'), mk('d', 'org', 'o1'), mk('e', null, null)];
  const w = scopedWhere(f, 'ind', 'ind3', resourceTaskIndex(f), ['c1', 'c2'], 'o1');
  assert.deepEqual(w.tasks.map(t => t.id).sort(), ['a', 'b', 'c', 'd']); assert.equal(w.loose, 1);
  assert.equal(scopedWhere(f, 'ind', 'ind3', resourceTaskIndex(f), ['c3'], 'o2').tasks.length, 0);
});
test('ملاحظات الفرد لا يبحث فيها من لا يفتح تبويبها', () => {
  const f = F();
  assert.equal(filterResources(f.individuals, { q: 'الصباح' }).length, 1); assert.equal(filterResources(f.individuals, { q: 'الصباح' }, { notes: false }).length, 0);
});
test('الترتيب: المتأخر الأقدم، ثم الأقرب، ثم بلا موعد', () => {
  const l = (late, days, due_date) => ({ late, days, task: { due_date } });
  const rows = [l(false, 0, null), l(false, 0, '2030-02-01'), l(true, 1, '2020-02-01'), l(false, 0, '2030-01-01'), l(true, 9, '2020-01-01')].sort(byUrgency);
  assert.deepEqual(rows.map(r => r.task.due_date), ['2020-01-01', '2020-02-01', '2030-01-01', '2030-02-01', null]);
});

/* ─── الكتابة: بوابة المجلس قبل كل كتابة، وعملية واحدة، والفشل يعيد ما سبقه ─── */
const FA = await import('../js/follow-actions.js');
function writer(full, { failAt = 0 } = {}) {
  let n = 0; const log = [];
  const s = { ...S(full), councils: full.councils, canWriteIn: () => true, auth: null, isProposer: false, reload: async () => {}, assertOnline() {}, markLocalWrite() {},
    actUpdate: async (t, id, p) => { if (failAt && ++n === failAt) throw new Error('انقطع'); log.push([t, id, p]); return Object.assign(full[t].find(r => r.id === id), p); },
    taskUpdate: async (id, p) => { log.push(['tasks', id, p]); return Object.assign(full.tasks.find(t => t.id === id), p); } };
  return { s, log };
}
test('المتابعة بالجملة: كلها أو لا شيء، و«تراجع» واحد يعيدها، والمشاريع لا يتابعها مجلس', async () => {
  const f = F(), works = unfollowedWorks(f, 'c1'), at = () => works.map(w => w.raw.follow_council_id ?? null).join();
  let { s } = writer(f); const undo = await FA.setFollow(s, works, 'c1');
  assert.equal(at(), 'c1,c1'); await undo(); assert.equal(at(), ',');
  ({ s } = writer(f, { failAt: 2 })); await assert.rejects(() => FA.setFollow(s, works, 'c1')); assert.equal(at(), ',', 'الأول عاد كما كان');
  assert.equal(FA.mayFollow(s, 'projects', f.projects[0]), false);
  assert.equal(FA.mayFollow({ ...s, full: F(false) }, 'products', f.products[1]), false);
});
test('مشاركة القائمة: ما كتبته أنا وحده، و«تراجع» يعيد كل مهمة إلى حالها', async () => {
  const f = F(), { s, log } = writer(f), pick = ['t4', 't8'].map(id => f.tasks.find(t => t.id === id));
  const undo = await FA.shareTasks(s, pick, 'work');
  assert.deepEqual(log, [['tasks', 't4', { follow_work: true }]], 'مهمة سالم لا تُمس'); await undo();
  assert.deepEqual(log.at(-1), ['tasks', 't4', { follow_work: false, follow_council_id: null }]);
  assert.equal(await FA.shareTasks(s, [f.tasks.find(t => t.id === 't8')], 'work'), null);
});
test('المسؤول والفريق كتابة واحدة، ولا كتابة حين لا يتغير شيء، و«تراجع» يعيد الاسمين القديمين', async () => {
  const f = F(), { s, log } = writer(f), w = f.products[1];
  const undo = await FA.setPeople(s, 'products', w, { ...responsiblePatch(f.individuals[2]), team_ids: ['ind2'] });
  assert.equal(log.length, 1); assert.equal(w.orbit_owner, 'فيصل الدوسري');
  assert.equal(await FA.setPeople(s, 'products', w, { team_ids: ['ind2'] }), null); await undo();
  assert.deepEqual([w.responsible_id, w.orbit_owner, w.owner, w.team_ids], [null, 'خالد', 'هند', []]);
});
test('كل كتابة و«تراجعها» تدخل مجلس العمل قبلها مباشرة، ومن لا يكتب فيه لا يُعرض عليه شيء', async () => {
  const f = F(), { s, log } = writer(f); let at = 'c3'; const entered = [];
  Object.defineProperty(s, 'canWrite', { get: () => at === 'c1' });
  s.setCouncil = (c) => { at = c; entered.push(`${c}@${log.length}`); }; s.auth = { canWriteIn: (c) => c === 'c1' };
  const undo = await FA.setFollow(s, [{ table: 'products', raw: f.products[1] }], 'c1');
  assert.deepEqual(entered, ['c1@0']); at = 'c3'; await undo(); assert.deepEqual(entered, ['c1@0', 'c1@1']);
  s.auth = { canWriteIn: () => false }; assert.equal(await FA.setFollow(s, unfollowedWorks(f, 'c1'), 'c1'), null); assert.equal(FA.followCouncils(s).length, 0);
});
