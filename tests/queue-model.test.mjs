/* L6 «الطابور»: صفوفه = «يحتاج قرارك» كاملاً (مصدر واحد مع قمرة القيادة)، والفلاتر، والقابل للتحديد،
   وخطة الفعل الجماعي ومعاينتها، وخطة «تراجع» واحدة؛ وأدوات «التشغيل» المجمّعة؛ واتساق f_c/f_pf مع المستوى */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCockpit, NEED_LIMIT } from '../js/cockpit-model.js';
import { parseQueue, serializeQueue, filterRows, kindCounts, isSelectable, bulkPlan, undoPlan, contextOf, QUEUE_KINDS, BULK, hasBulk } from '../js/queue-model.js';
import { OPS_GROUPS, opsToolGroups, navForMode, sectionTabs, isOpsOnlyRoute, routeTab } from '../js/nav-model.js';
import { coherentPageFilters } from '../js/level-model.js';
import { seatsOf, seatSummary, reflectSeatCompletion, openCompletionTask, completionTaskRec } from '../js/seats-model.js';
import { execPlan, canWriteCouncil, proposesIn } from '../js/queue-actions.js';

/* متجر مزيّف بقدر ما يحتاجه المنفّذ */
function fakeStore(f, { writeIn = () => true, failRemoveOnce = null } = {}) {
  let n = 0;
  const st = { full: f, isProposer: false, auth: { canWriteIn: writeIn, canWrite: false }, councilId: 'A',
    async taskCreate(rec) { const row = { id: 'new' + (++n), done: false, ...rec }; f.tasks.unshift(row); return row; },
    async taskUpdate(id, patch) { Object.assign(f.tasks.find(t => t.id === id), patch); },
    async taskRemove(id) { if (failRemoveOnce === id) { failRemoveOnce = null; throw new Error('شبكة'); } f.tasks = f.tasks.filter(t => t.id !== id); },
    async actUpdate(table, id, patch) { Object.assign(f[table].find(r => r.id === id), patch); } };
  return st;
}

const T = '2026-12-18';
const full = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة' }, { id: 'o2', name_ar: 'CMO' }],
  brands: [{ id: 'b1', name: 'براند', org_id: 'o1' }],
  councils: [{ id: 'c1', name_ar: 'تنفيذي', org_id: 'o1', seat_count: 3 }, { id: 'c2', name_ar: 'CMO', org_id: 'o2', seat_count: 2 }, { id: 'c3', name_ar: 'أمناء', org_id: 'o1' }],
  portfolios: [{ id: 'p1', council_id: 'c1', kind: 'growth' }, { id: 'p2', council_id: 'c2', kind: 'growth' }, { id: 'p3', council_id: 'c3', kind: 'vision' }],
  concepts: [], products: [], initiatives: [],
  projects: [{ id: 'w1', name: 'متأخر 1', portfolio_id: 'p1' }, { id: 'w3', name: 'متأخر CMO', portfolio_id: 'p2' }],
  project_phases: [],
  council_seats: [{ id: 's1', council_id: 'c1', seat_no: 1, status: 'confirmed' }],
  council_reqs: [{ id: 'r1', council_id: 'c1', title: 'الميثاق', status: 'pending', due_on: '2026-12-01' },
    { id: 'r2', council_id: 'c2', title: 'الميثاق', status: 'pending' }, { id: 'r3', council_id: 'c1', title: 'اللائحة', status: 'pending' }],
  tasks: [{ id: 't1', title: 'مهمة اليوم', link_level: 'council', link_id: 'c1', due_date: T, done: false },
    { id: 't2', title: 'مهمة CMO', link_level: 'council', link_id: 'c2', due_date: T, done: false }],
  mi_meetings: [{ id: 'mi1', title: 'اجتماع', state: 'new' }, { id: 'mi2', title: 'قديم', state: 'imported' }]
});
const V = { w1: 'late', w3: 'late' };
const base = (o = {}) => ({ today: T, reqsOn: true, seatsOn: true, tasksOn: true, miOn: true, miRows: full().mi_meetings,
  healthOf: w => V[w.id] || 'noplan', councilOfTask: t => t.link_id, limit: 2, ...o });
const ROLES = {
  owner: { owner: true },
  editor: { owner: false, canWrite: (cid) => cid === 'c1' },
  viewer: { owner: false, canWrite: () => false }
};
const CAN = { owner: { tasks: true, writeIn: () => true, mi: true }, editor: { tasks: true, writeIn: (c) => c === 'c1', mi: false }, viewer: { tasks: true, writeIn: () => false, mi: false } };

test('عدد الطابور بلا فلاتر = «ينتظر قراري» لكل صلاحية ومستوى، بلا حد', () => {
  for (const [rn, r] of Object.entries(ROLES)) for (const level of [undefined, { orgId: 'o1' }, { orgId: 'o2' }]) {
    const m = buildCockpit(full(), base({ ...r, ...(level ? { level } : {}) }));
    const rows = filterRows(m.needs.all, parseQueue({}), full());
    assert.equal(rows.length, m.counts.need, `${rn}/${level?.orgId || 'top'}`);
    assert.ok(rows.every(x => !x.follow));
  }
  const m = buildCockpit(full(), base(ROLES.owner));
  assert.ok(m.needs.all.length > 2 && m.needs.top.length === 2, 'الحد للقمرة وحدها');
  assert.equal(NEED_LIMIT, 7);
});

test('الفلاتر: النوع والمجلس والبحث، والرابط ذهاباً وإياباً', () => {
  const m = buildCockpit(full(), base(ROLES.owner));
  const f = full();
  assert.deepEqual(parseQueue({ qk: 'reqs,bogus,seats,reqs', qq: '  الميثاق ' }), { k: ['reqs', 'seats'], q: 'الميثاق' });
  assert.deepEqual(serializeQueue(parseQueue({ qk: 'task', qq: 'x' })), { qk: 'task', qq: 'x' });
  assert.deepEqual(serializeQueue({}), {});
  assert.ok(filterRows(m.needs.all, { k: ['reqs'] }, f).every(r => r.type === 'reqs'));
  const inC2 = filterRows(m.needs.all, { c: ['c2'] }, f);
  assert.ok(inC2.length && inC2.every(r => r.cids.includes('c2')));
  assert.ok(!inC2.some(r => r.type === 'mi'), 'بلا مجلس لا يطابق فلتر المجلس');
  const q = filterRows(m.needs.all, { q: 'الميثاق' }, f);
  assert.deepEqual(q.map(r => r.type), ['reqs']);
  assert.equal(filterRows(m.needs.all, { q: 'CMO' }, f).length >= 2, true, 'البحث يشمل السياق');
  const kc = kindCounts(m.needs.all);
  assert.equal(Object.values(kc).reduce((a, b) => a + b, 0), m.needs.all.length);
  assert.deepEqual(QUEUE_KINDS.slice(0, 3), ['late', 'milestone_late', 'seats']);
});

test('السياق: «الكيان › المجلس»', () => {
  assert.equal(contextOf(full(), ['c1']), 'منظومة › تنفيذي');
  assert.equal(contextOf(full(), ['c1', 'c3']), 'منظومة › مجلسان');
  assert.equal(contextOf(full(), ['c1', 'c2']), 'كيانان › مجلسان');
  assert.equal(contextOf(full(), []), '');
});

test('القابل للتحديد: الفعل الجماعي الآمن وحده، وصلاحية كل صف', () => {
  assert.deepEqual(Object.keys(BULK), ['reqs', 'seats', 'task', 'mi', 'close_formal']);   /* D1: «أغلق الكل» */
  assert.ok(!hasBulk('late') && !hasBulk('approval') && !hasBulk('milestone_late'));
  const m = buildCockpit(full(), base(ROLES.owner));
  const sel = m.needs.all.filter(r => isSelectable(r, CAN.owner)).map(r => r.type);
  assert.ok(!sel.includes('late'));
  assert.ok(['reqs', 'seats', 'task', 'mi'].every(k => sel.includes(k)), sel.join(','));
  /* «للمتابعة» لا يُحدَّد أبداً */
  const e = buildCockpit(full(), base(ROLES.editor));
  assert.ok(e.follow.all.length && e.follow.all.every(r => !isSelectable(r, CAN.owner)));
  /* المشاهد: مهامه وحدها؛ بلا كتابة لا متطلبات ولا مقاعد */
  assert.equal(isSelectable({ type: 'reqs', cids: ['c1'] }, CAN.viewer), false);
  assert.equal(isSelectable({ type: 'task', ref: 't1' }, CAN.viewer), true);
  assert.equal(isSelectable({ type: 'mi', ids: ['mi1'] }, CAN.editor), false);
  assert.equal(isSelectable({ type: 'mi', ids: [] }, CAN.owner), false);
  assert.equal(isSelectable({ type: 'task', ref: 't1' }, { ...CAN.owner, tasks: false }), false);
});

test('خطة الفعل الجماعي: معاينة «سيُنشأ…» بلا تكرار، ثم خطة «تراجع» معكوسة', () => {
  const f = full();
  const m = buildCockpit(f, base(ROLES.owner));
  const rows = m.needs.all.filter(r => isSelectable(r, CAN.owner));
  const plan = bulkPlan(f, rows, { today: T, miRows: f.mi_meetings });
  assert.equal(plan.counts.reqs, 3, 'الميثاق في مجلسين واللائحة: 3 مهام إسناد');
  assert.equal(plan.counts.seats, 3, 'كل مجلس بمقاعد شاغرة');
  assert.equal(plan.counts.task, 2);
  assert.equal(plan.counts.mi, 1, 'الجديد وحده');
  assert.match(plan.summary, /^سيُنشأ 6 مهام/);
  assert.ok(plan.items.some(i => i.head === 'سيُنشأ للمتطلبات: 3 مهام إسناد'), plan.items.map(i => i.head).join('|'));
  assert.ok(plan.items.some(i => i.head === 'سيُنجز: مهمتان'));
  const rq = plan.ops.find(o => o.op === 'reqTask' && o.reqId === 'r1');
  assert.deepEqual([rq.task.link_level, rq.task.link_id, rq.task.due_date], ['council', 'c1', '2026-12-01']);
  /* متطلب بمهمة مفتوحة، ومجلس بمهمة إكمال مفتوحة: لا تكرار */
  const g = full();
  g.tasks.push({ id: 'tx', title: 'x', done: false });
  g.council_reqs[0].task_id = 'tx';
  g.tasks.push({ id: 'ty', title: 'y', done: false, seat_gap_id: 'c2' });
  const p2 = bulkPlan(g, rows, { today: T, miRows: [] });
  assert.equal(p2.counts.reqs, 2);
  assert.equal(p2.counts.seats, 2);
  assert.equal(bulkPlan(f, [], {}).empty, true);
  /* «تراجع»: بالترتيب المعكوس، ويعيد كل خطوة */
  const steps = undoPlan([{ op: 'reqTask', taskId: 'n1', reqId: 'r1', before: { status: 'pending', task_id: null } },
    { op: 'seatTask', taskId: 'n2' }, { op: 'taskDone', id: 't1' }, { op: 'miIgnore', id: 'mi1' }]);
  assert.deepEqual(steps.map(s => s.undo + ':' + s.id), ['miState:mi1', 'taskOpen:t1', 'removeTask:n2', 'restoreReq:r1', 'removeTask:n1']);
  assert.equal(steps[0].state, 'new');
  assert.deepEqual(undoPlan([]), []);
});

test('أدوات «التشغيل» مجمّعة: متابعة · بناء · صيانة، بالصلاحيات والمستوى', () => {
  assert.deepEqual(OPS_GROUPS.map(g => g.label), ['متابعة', 'بناء', 'صيانة']);
  assert.deepEqual(OPS_GROUPS[0].items.map(i => i.key), ['today', 'tasks', 'queue', 'matrix', 'orbit', 'risks']);
  assert.deepEqual(OPS_GROUPS[1].items.map(i => i.key), ['structure', 'build', 'map', 'gantt', 'workshops']   /* T5: «إعداد الهيكل» يضم الوسوم، و«الخريطة» تضم العلاقات */);
  assert.equal(OPS_GROUPS[1].items.find(i => i.key === 'build').label, 'إعداد الهيكل');
  assert.ok(opsToolGroups(null, null, 'tags').flatMap(g => g.items).find(i => i.key === 'build').active, '#tags يُبرز «إعداد الهيكل»');
  assert.deepEqual(OPS_GROUPS[2].items.map(i => i.key), ['admin', 'snapshots', 'plan2027', 'mi']);
  const all = opsToolGroups(null, { orgId: 'o1' }, 'roadmap?pv=gantt');
  const flat = all.flatMap(g => g.items);
  assert.equal(flat.find(i => i.key === 'queue').href, '#today?dk=queue&f_o=o1'   /* R5: قسم المكتب */, 'صفحات المستوى تحمل المستوى');
  assert.equal(flat.find(i => i.key === 'today').href, '#today', 'الشخصية بلا مستوى');
  assert.equal(flat.find(i => i.key === 'admin').href, '#admin?tab=works');   /* R5 */
  assert.ok(flat.find(i => i.key === 'gantt').active);
  assert.ok(!('gate' in flat[0]) && !('personal' in flat[0]));
  /* مشاهد بلا المحافظ ولا الورشة: بلا المخاطر واللقطات والورش، وبلا بنود المالك */
  const viewer = { canSee: (k) => k === 'tree', canWrite: false, canPropose: false, restricted: true, isOwner: false };
  const vk = opsToolGroups(viewer).flatMap(g => g.items.map(i => i.key));
  assert.ok(!vk.includes('risks') && !vk.includes('snapshots') && !vk.includes('workshops') && !vk.includes('plan2027') && !vk.includes('mi'));
  assert.ok(vk.includes('queue') && vk.includes('structure') && vk.includes('admin'));
  /* «الطابور» في شريط «اليوم» بالتشغيل، و«القيادة» بلا أشرطة ولا تتغير تبويباتها */
  assert.deepEqual(routeTab('queue'), { tab: 'today', sub: 'queue' });
  /* R5: «اليوم» في «التشغيل» مكتب بأقسامه (dk) فلا شريط فرعي؛ #queue يُحوَّل إلى #today?dk=queue (desk-model.test) */
  assert.deepEqual(sectionTabs('queue', { mode: 'ops' }), []);
  assert.ok(sectionTabs('queue', {}).some(t => t.key === 'queue' && t.active), 'بلا وضع: الشريط القديم كما هو');
  assert.deepEqual(sectionTabs('queue', { mode: 'lead' }), []);
  /* T2: التنقل واحد في الوضعين */
  assert.deepEqual(navForMode('lead').tabs.map(t => t.key), navForMode('ops').tabs.map(t => t.key));
  assert.deepEqual(navForMode('lead').tabs.map(t => t.key), ['today', 'overview', 'councils', 'resources', 'plan']);
  assert.equal(isOpsOnlyRoute('queue'), false, 'امتداد «الملخص» لا صفحة تشغيل');
});

test('تغيّر المستوى: يُسقط f_c/f_pf التي لا تنتمي ويُبقي المتسق', () => {
  const f = full();
  assert.deepEqual(coherentPageFilters(f, { orgId: 'o1' }, { f_c: 'c1,c2', f_pf: 'p2,p3' }), { f_c: 'c1', f_pf: 'p3' });
  assert.deepEqual(coherentPageFilters(f, { orgId: 'o2' }, { f_c: 'c1', f_pf: 'p1' }), { f_c: '', f_pf: '' });
  assert.deepEqual(coherentPageFilters(f, { orgId: null }, { f_c: 'c1', f_pf: 'p1' }), { f_c: '', f_pf: '' }, 'القمة: يسقطان');
  assert.deepEqual(coherentPageFilters(f, { orgId: 'o1' }, { f_c: 'nope', f_pf: 'gone' }), { f_c: '', f_pf: '' });
  assert.deepEqual(coherentPageFilters(f, { orgId: 'o1' }, {}), { f_c: '', f_pf: '' });
});

test('مهمة «أكمل المقاعد» من الطابور = requestCompletion: تكشفها صفحة المقاعد وتُغلق تلقائياً ولا تتكرر', async () => {
  const f = full();
  f.features = { governance: true };
  const c1 = f.councils[0];
  const rows = [{ type: 'seats', cids: ['c1'] }];
  const plan = bulkPlan(f, rows, { today: T });
  assert.deepEqual(plan.ops[0].task, completionTaskRec(f, c1), 'السجل نفسه');
  assert.equal(plan.ops[0].task.seat_gap_id, 'c1');
  const st = fakeStore(f);
  await execPlan(st, plan);
  const made = f.tasks.find(t => t.seat_gap_id === 'c1');
  assert.ok(made && f.tasks.some(t => t.seat_gap_id === 'c1' && !t.done && !t.deleted_at), 'صفحة المقاعد ترى المهمة المفتوحة');
  assert.equal(openCompletionTask(f, c1).id, made.id);
  /* تغيّر حال مقعد ثم تطبيق ثانٍ: العنوان تغيّر ولا تكرار */
  f.council_seats.push({ id: 's2', council_id: 'c1', seat_no: 2, status: 'proposed' });
  assert.equal(bulkPlan(f, rows, { today: T }).empty, true);
  /* بلا حوكمة: البادئة الثابتة تمنع التكرار أيضاً */
  const g = full(); const p1 = bulkPlan(g, rows, { today: T }); await execPlan(fakeStore(g), p1);
  g.council_seats.push({ id: 's3', council_id: 'c1', seat_no: 3, status: 'proposed' });
  assert.equal(bulkPlan(g, rows, { today: T }).empty, true);
  /* اكتمال المقاعد ← reflectSeatCompletion يغلقها */
  f.council_seats = [1, 2, 3].map(no => ({ id: 'x' + no, council_id: 'c1', seat_no: no, status: 'confirmed', individual_id: 'p' + no }));
  f.individuals = [1, 2, 3].map(no => ({ id: 'p' + no, name_ar: 'فرد ' + no }));
  assert.ok(seatSummary(seatsOf(f, c1)).complete);
  reflectSeatCompletion(f, 'council_seats', f.council_seats[0]);
  assert.equal(f.tasks.find(t => t.id === made.id).done, true);
});

test('المقترِح في المجلس الحالي يكتب في مجلس يملكه ولا يقترح، ويقترح في غيره', () => {
  const st = { isProposer: true, auth: { canWriteIn: (c) => c === 'c2' } };
  assert.deepEqual([canWriteCouncil(st, 'c2'), proposesIn(st, 'c2'), proposesIn(st, 'c1'), proposesIn({ ...st, isProposer: false }, 'c1')], [true, false, true, false]);
});

test('الكتابة لكل صف بمجلسه: يكتب في B لا في المجلس الحالي A ← يحدد صفوف B ويطبّقها', async () => {
  const f = full();
  const writeIn = (cid) => cid === 'c2';
  const st = fakeStore(f, { writeIn });
  assert.equal(canWriteCouncil(st, 'c2'), true);
  assert.equal(canWriteCouncil(st, 'c1'), false);
  const can = { tasks: true, writeIn: (cid) => canWriteCouncil(st, cid) };
  const m = buildCockpit(f, base({ owner: false, canWrite: writeIn }));
  const sel = m.needs.all.filter(r => isSelectable(r, can));
  assert.ok(sel.some(r => r.type === 'seats' && r.cids[0] === 'c2'));
  assert.ok(!sel.some(r => (r.cids || []).includes('c1') && r.type !== 'task'));
  const plan = bulkPlan(f, sel.filter(r => r.type !== 'task'), { today: T });
  assert.ok(!plan.empty);
  await execPlan(st, plan);
  assert.ok(f.tasks.some(t => t.link_id === 'c2' && /^أكمل مقاعد/.test(t.title)));
  assert.equal(f.council_reqs.find(r => r.id === 'r2').status, 'doing');
  /* صف مجلس A يُرفض عند التنفيذ ويُعكس ما سبقه */
  const g = full(); const before = g.tasks.length;
  await assert.rejects(execPlan(fakeStore(g, { writeIn }), bulkPlan(g, [{ type: 'seats', cids: ['c2', 'c1'] }], { today: T })));
  assert.equal(g.tasks.length, before, 'لا نصف دفعة');
});

test('MI: المعرّفات المعدودة في الصف وحدها، وتراجع قابل للاستئناف', async () => {
  const m = buildCockpit(full(), base(ROLES.owner));
  const mi = m.needs.all.find(r => r.type === 'mi');
  assert.deepEqual(mi.ids, ['mi1']);
  const later = [...full().mi_meetings, { id: 'mi9', title: 'وصل بعد الرسم', state: 'new' }];
  assert.deepEqual(bulkPlan(full(), [mi], { miRows: later }).ops.map(o => o.id), ['mi1']);
  assert.equal(bulkPlan(full(), [mi], { miRows: [{ id: 'mi1', state: 'ignored' }] }).empty, true);
  /* تراجع: فشل في منتصفه ثم إعادة تتخطى المعكوس وتعدّ الغائب معكوساً */
  const f = full();
  const plan = bulkPlan(f, [{ type: 'seats', cids: ['c1'] }, { type: 'seats', cids: ['c3'] }, { type: 'task', ref: 't1' }], { today: T });
  const st = fakeStore(f, { failRemoveOnce: 'new1' });
  const undo = await execPlan(st, plan);
  const removed = [];
  const orig = st.taskRemove; st.taskRemove = async (id) => { removed.push(id); return orig.call(st, id); };
  await assert.rejects(undo());
  assert.equal(f.tasks.find(t => t.id === 't1').done, false, 'ما قبل الفشل عُكس');
  f.tasks = f.tasks.filter(t => t.id !== 'new2');   /* حُذفت من مكان آخر */
  await undo();
  assert.ok(!f.tasks.some(t => /^new/.test(t.id)));
  assert.equal(removed.filter(x => x === 'new2').length, 1, 'لا إعادة لخطوة معكوسة');
});

test('اتساق المستوى: المحفظة أو المجلس المحذوف/المؤرشف يسقط', () => {
  const f = full();
  f.portfolios[0].archived_at = '2026-01-01';
  f.councils[2].deleted_at = '2026-01-01';
  assert.deepEqual(coherentPageFilters(f, { orgId: 'o1' }, { f_c: 'c1,c3', f_pf: 'p1,p3' }), { f_c: 'c1', f_pf: '' });
  const g = full(); g.portfolios[0].is_active = false;
  assert.deepEqual(coherentPageFilters(g, { orgId: 'o1' }, { f_pf: 'p1' }), { f_c: '', f_pf: '' });
});

test('إنجاز مهمة متكررة من الطابور يولّد التالية، والتراجع يحذفها ويُستأنف بعد فشل', async () => {
  const f = full();
  const t = f.tasks.find(x => x.id === 't1'); Object.assign(t, { recur: 'weekly', pf_kind: 'growth' });
  const st = Object.assign(fakeStore(f, { failRemoveOnce: 'new1' }), { taskPriorityEnabled: true });
  const undo = await execPlan(st, bulkPlan(f, [{ type: 'task', ref: 't1' }], { today: T }));
  assert.equal(f.tasks.find(x => x.id === 't1').done, true);
  assert.equal(f.tasks.find(x => x.id === 'new1').pf_kind, 'growth', 'التالية بمسارها');
  await assert.rejects(undo());
  await undo();
  assert.ok(!f.tasks.some(x => x.id === 'new1'));
  assert.equal(f.tasks.find(x => x.id === 't1').done, false);
});
