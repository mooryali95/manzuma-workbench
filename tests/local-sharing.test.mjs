/* v6_115 محلياً: مرآة قواعد القاعدة (tests/sql/people-sharing.mjs هو المرجع) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { OutboxAdapter } = await import('../js/data/outbox-adapter.js');
const { remoteSim } = await import('../js/data/remote-sim.js');
const { Outbox } = await import('../js/outbox.js');
const { Store } = await import('../js/store.js');
const { nextOccurrence } = await import('../js/tasks-model.js');
const { nextIdOf } = await import('../js/task-actions.js');

const seed = () => { mem.manzuma_wb_v4 = JSON.stringify({
  orgs: [{ id: 'o1', name_ar: 'كيان' }, { id: 'o2', name_ar: 'آخر' }], council_kinds: [], portfolio_kinds: [], councils: [{ id: 'c1', name_ar: 'أ', org_id: 'o1' }, { id: 'c2', name_ar: 'ب', org_id: 'o1' }, { id: 'c3', name_ar: 'ج', org_id: 'o2' }],
  portfolios: [{ id: 'pf', council_id: 'c1', key: 'k', name_ar: 'م' }], concepts: [{ id: 'k', portfolio_id: 'pf', name: 'خط' }], products: [{ id: 'w', concept_id: 'k', name: 'منتج', entity_type: 'منتج' }], project_phases: [{ id: 'ph', item_id: 'w' }],
  individuals: [{ id: 'p1', name_ar: 'سالم' }, { id: 'p2', name_ar: 'نورة' }], person_accounts: [{ individual_id: 'p2', user_id: 'resp' }], tasks: [] }); delete mem['mw-local-access']; delete mem['mw-local-sharing']; };
const as = (user_id, role = 'owner', rows = []) => { mem['mw-local-access'] = JSON.stringify({ user_id, role, rows }); };
const ED = () => as('ed', 'editor', [{ council_id: 'c2', role: 'editor' }]), VIEW = () => as('vw', 'viewer', [{ council_id: 'c2', role: 'viewer' }]), RESP = () => as('resp', 'viewer', [{ council_id: 'c3', role: 'viewer' }]);
const A = new LocalAdapter(), ids = async () => (await A.loadAll()).tasks.map(t => t.id).sort(), raw = () => JSON.parse(mem.manzuma_wb_v4);

test('المهمة الخاصة لكاتبها وحده حتى عن المالك، والمرسلة لمسؤولها، والمتابعة لمحرري مجلسها، ولأعضائه حين يُفتح', async () => {
  seed(); as('own'); await A.update('products', 'w', { follow_council_id: 'c2' });
  await A.create('tasks', { id: 'priv', title: 'أ', link_level: 'item', link_id: 'w' });
  await A.create('tasks', { id: 'sent', title: 'ب', assignee_individual_id: 'p2', share_person_id: 'p2' });
  await A.create('tasks', { id: 'foll', title: 'ج', link_level: 'item', link_id: 'w', follow_work: true, phase_id: 'ph' });
  assert.equal(raw().tasks[2].follow_council_id, 'c2');
  assert.deepEqual(await ids(), ['foll', 'priv', 'sent']);
  ED(); assert.deepEqual(await ids(), ['foll']); VIEW(); assert.deepEqual(await ids(), []); RESP(); assert.deepEqual(await ids(), ['sent']);
  as('own2'); assert.deepEqual(await ids(), ['foll'], 'مالك آخر لا يرى الخاص');
  await A.update('councils', 'c2', { members_see_tasks: true }); VIEW(); assert.deepEqual(await ids(), ['foll']);
  await assert.rejects(A.update('tasks', 'foll', { done: true }), /لم تعد/);
  ED(); await assert.rejects(A.update('councils', 'c2', { members_see_tasks: false }), /للمالك وحده/);
});
test('غير الكاتب ينجز ولا يعدّل ولا يحذف، ويُكتب سطر من أنجز', async () => {
  seed(); as('own'); await A.create('tasks', { id: 't', title: 'أ', follow_council_id: 'c2', assignee_individual_id: 'p2', share_person_id: 'p2', history: [{ text: 'من الاجتماع «سرّي»', mi_meeting: 'm1' }], alts: [1] });
  assert.deepEqual([raw().tasks[0].history[0], raw().tasks[0].alts], [{ text: 'من اجتماع', mi_meeting: 'm1' }, null]);
  for (const who of [ED, RESP]) { who();
    for (const p of [{ title: 'x' }, { due_date: '2026-01-01' }, { share_person_id: null }, { follow_council_id: null }, { owner_id: 'ed' }, { priority: 3 }]) await assert.rejects(A.update('tasks', 't', p), /كتبها غيرك/);
    await assert.rejects(A.remove('tasks', 't'), /لم يُحذف/); }
  await A.update('tasks', 't', { done: true, done_at: '2001-01-01' });
  assert.match(raw().tasks[0].history[1].text, /^الإنجاز: «نورة»$/); assert.ok(raw().tasks[0].done_at > '2025');
  ED(); await A.update('tasks', 't', { done: false }); assert.equal(raw().tasks[0].history[2].text, 'إعادة الفتح: محرر المجلس المتابع');
  as('own'); await A.update('tasks', 't', { assignee_individual_id: 'p1' }); assert.equal(raw().tasks[0].share_person_id, null, 'تغيير المسؤول وحده ينهي المشاركة');
});
test('المجلس المتابع: أ ← ب ينقل follow_work وحدها، والإزالة تجعلها خاصة، والعودة للمجلس نفسه وحده تعيدها', async () => {
  seed(); as('own'); await A.update('products', 'w', { follow_council_id: 'c1' });
  await A.create('tasks', { id: 'f', title: 'أ', link_level: 'item', link_id: 'w', follow_work: true }); await A.create('tasks', { id: 'x', title: 'ب', link_level: 'item', link_id: 'w', follow_council_id: 'c1' });
  const at = () => Object.fromEntries(raw().tasks.map(t => [t.id, t.follow_council_id ?? null]));
  await A.update('products', 'w', { follow_council_id: 'c2' }); assert.deepEqual(at(), { f: 'c2', x: 'c1' });
  await A.update('products', 'w', { follow_council_id: null }); assert.deepEqual(at(), { f: null, x: 'c1' });
  await A.update('products', 'w', { follow_council_id: 'c2' }); assert.equal(at().f, 'c2');
  await A.update('products', 'w', { follow_council_id: null }); await A.update('products', 'w', { follow_council_id: 'c1' });
  assert.deepEqual([at().f, raw().tasks[0].follow_work], [null, false]);
  ED(); await assert.rejects(A.update('products', 'w', { follow_council_id: 'c2' }), /لمن يكتب فيه/);
});
test('المتكررة ينجزها غير كاتبها: تالية واحدة لكاتبها، وإعادة الفتح تحذفها ما لم تُمس', async () => {
  seed(); as('own'); await A.create('tasks', { id: 't', title: 'أ', recur: 'weekly', due_date: '2026-01-05', follow_council_id: 'c2' });
  ED(); await A.update('tasks', 't', { done: true });
  const n = raw().tasks[1]; assert.deepEqual([n.owner_id, n.id, n.follow_council_id], ['own', nextIdOf('t', n.due_date), 'c2']);
  await A.update('tasks', 't', { done: false }); assert.equal(raw().tasks.length, 1);
  await A.update('tasks', 't', { done: true }); as('own'); await new Promise(r => setTimeout(r, 5)); await A.update('tasks', n.id, { title: 'عدّلها' });
  ED(); await A.update('tasks', 't', { done: false }); assert.equal(raw().tasks.length, 2);
});
test('التاريخ والمعرّف يطابقان القاعدة: يومي وأسبوعي ونهاية الشهر', () => {
  /* [الموعد، التكرار، اليوم، التالي]: القيم من حلقة wb_tasks_next_for_writer في PostgreSQL */
  for (const [due, r, day, next] of [['2030-01-31', 'monthly', '2030-01-31', '2030-02-28'], ['2032-01-31', 'monthly', '2032-01-31', '2032-02-29'], ['2030-01-31', 'monthly', '2030-03-01', '2030-03-28'],
    ['2030-12-31', 'daily', '2030-12-31', '2031-01-01'], ['2030-01-01', 'weekly', '2030-01-10', '2030-01-15'], ['2031-08-31', 'monthly', '2030-01-01', '2031-09-30']]) assert.equal(nextOccurrence(due, r, Date.parse(day + 'T12:00:00Z')), next, due + r);
  assert.equal(nextIdOf('a~b', '2030-02-28'), 'a~20300228');
});
test('المقعد المثبت: داخلي في كيان مجلسه وحده، ويعود كما كان بانتهاء آخر مقعد، وما حدده المالك بيده يبقى', async () => {
  seed(); as('own'); const aff = (o = 'o1') => { const r = (raw().resource_orgs || []).find(x => x.org_id === o && x.individual_id === 'p1' && !x.deleted_at); return r?.affiliation ?? null; };
  await A.create('council_seats', { id: 's1', council_id: 'c1', seat_no: 1, individual_id: 'p1', status: 'proposed' }); assert.equal(aff(), null);
  await A.update('council_seats', 's1', { status: 'confirmed' }); assert.deepEqual([aff(), aff('o2'), raw().individuals[0].affiliation], ['internal', null, undefined]);
  await A.create('council_seats', { id: 's2', council_id: 'c2', seat_no: 1, individual_id: 'p1', status: 'confirmed' });
  await A.update('council_seats', 's1', { status: 'vacant', individual_id: null }); assert.equal(aff(), 'internal', 'بقي مقعد');
  await A.update('councils', 'c2', { status: 'archived' }); assert.equal(aff(), 'internal', 'الأرشفة لا تنهيه');
  await A.update('councils', 'c2', { deleted_at: 'x' }); assert.equal(aff(), null); await A.update('councils', 'c2', { deleted_at: null }); assert.equal(aff(), 'internal');
  const id = raw().resource_orgs.find(r => !r.deleted_at).id;
  await A.update('resource_orgs', id, { affiliation: 'external' }); await A.update('council_seats', 's2', { status: 'proposed' }); assert.equal(aff(), 'external', 'اختيار المالك');
  await A.update('council_seats', 's2', { status: 'confirmed' }); assert.equal(aff(), 'internal'); await A.update('council_seats', 's2', { status: 'proposed' }); assert.equal(aff(), 'external');
  assert.ok(raw().affiliation_log.every(l => l.org_id === 'o1' && !l.reason), 'السطر لا يقول إن السبب مقعد');
});
test('«تراجع» عن المقعد (wb_seat_undo): ما كان قبله بالضبط ولو بقي مقعد، ولمن فعله وحده', async () => {
  seed(); as('own'); const row = () => (raw().resource_orgs || []).find(x => x.individual_id === 'p1' && !x.deleted_at), aff = () => row()?.affiliation ?? null;
  await A.create('council_seats', { id: 's1', council_id: 'c1', seat_no: 1, individual_id: 'p1', status: 'confirmed' });
  await A.update('resource_orgs', row().id, { affiliation: 'external' });
  ED(); await A.create('council_seats', { id: 's2', council_id: 'c2', seat_no: 1, individual_id: 'p1', status: 'confirmed' }); assert.equal(aff(), 'internal');
  await A.update('council_seats', 's2', { status: 'vacant', individual_id: null }); assert.equal(aff(), 'internal', 'بقي المقعد الأول');
  await assert.rejects(A.seatUndo('c1', 'p1'), /لمن يكتب/);
  as('own2'); assert.equal(await A.seatUndo('c2', 'p1'), false); assert.equal(aff(), 'internal', 'لغير من فعله: لا شيء');
  ED(); assert.equal(await A.seatUndo('c2', 'p1'), true); assert.equal(aff(), 'external'); assert.equal(await A.seatUndo('c2', 'p1'), false);
  /* إزالة الانتماء الآلي ثم «تراجع»: يبقى آلياً فينتهي مع المقعد */
  as('own'); await A.update('council_seats', 's1', { status: 'proposed' }); await A.update('resource_orgs', row().id, { deleted_at: 'x' });
  await A.update('council_seats', 's1', { status: 'confirmed' }); const id = row().id;
  await A.update('resource_orgs', id, { deleted_at: 'x' }); await A.update('resource_orgs', id, { deleted_at: null }); assert.equal(aff(), 'internal');
  await A.update('council_seats', 's1', { status: 'proposed' }); assert.equal(aff(), null);
});
test('«تراجع» لا يزيل انتماءً اعتمد عليه تثبيت لاحق، واستعادة مجلس تعيد ما أنهاه حذفه وحده', async () => {
  const row = () => (raw().resource_orgs || []).find(x => x.individual_id === 'p1' && !x.deleted_at), aff = () => row()?.affiliation ?? null;
  const seat = (id, c) => A.create('council_seats', { id, council_id: c, seat_no: 1, individual_id: 'p1', status: 'confirmed' }), st = (id, status) => A.update('council_seats', id, { status }), trash = (c, on) => A.update('councils', c, { deleted_at: on ? 'x' : null });
  seed(); as('own'); await seat('s1', 'c1'); await seat('s2', 'c2'); await st('s1', 'proposed');
  assert.equal(await A.seatUndo('c1', 'p1'), false); assert.equal(aff(), 'internal'); await st('s2', 'proposed'); assert.equal(aff(), null);
  /* آلي: ينتهي بالحذف ويعود بالاستعادة، ولو جاء مقعد آخر وذهب بينهما */
  await st('s1', 'confirmed'); await trash('c1', true); assert.equal(aff(), null); await st('s2', 'confirmed'); await st('s2', 'proposed'); await trash('c1', false); assert.equal(aff(), 'internal');
  /* أزاله المالك ومقعداه قائمان: لا يعود */
  await st('s2', 'confirmed'); const id = row().id; await A.update('resource_orgs', id, { deleted_at: 'x' }); await trash('c1', true); await trash('c1', false); assert.equal(aff(), null);
  /* جعله المالك خارجياً: يبقى خارجياً */
  await A.update('resource_orgs', id, { deleted_at: null }); await A.update('resource_orgs', id, { affiliation: 'external' }); const n = raw().affiliation_log.length;
  await trash('c1', true); await trash('c1', false); assert.equal(aff(), 'external'); assert.equal(raw().affiliation_log.length, n, 'بلا سطر سجل');
  /* صار داخلياً بالمقعد بعد أن كان خارجياً: يعود خارجياً بالحذف وداخلياً بالاستعادة */
  await st('s2', 'proposed'); await st('s1', 'proposed'); await st('s1', 'confirmed'); await trash('c1', true); assert.equal(aff(), 'external'); await trash('c1', false); assert.equal(aff(), 'internal');
  await A.remove('councils', 'c1'); assert.equal(aff(), 'external', 'والحذف النهائي ينهيه');
});
test('مهمة تُحفظ وعملها بلا مجلس لا تحمل اسم اجتماع: يشاركها عودة المجلس بلا مرور بالحارس', async () => {
  seed(); as('own'); await A.update('products', 'w', { follow_council_id: 'c1' }); await A.update('products', 'w', { follow_council_id: null });
  await A.create('tasks', { id: 'wt', title: 'أ', link_level: 'item', link_id: 'w', follow_work: true, alts: [{ label: 'سري' }], history: [{ text: 'من اجتماع MI: سري', mi_meeting: 'm' }] });
  await A.update('products', 'w', { follow_council_id: 'c1' }); const t = raw().tasks[0];
  assert.deepEqual([t.follow_council_id, t.alts, t.history], ['c1', null, [{ text: 'من اجتماع', mi_meeting: 'm' }]]);
});
test('مهمة تنتظر عودة مجلس عملها: حذفها ثم «تراجع» لا يضيع انتظارها', async () => {
  seed(); as('own'); await A.update('products', 'w', { follow_council_id: 'c1' }); const T = { id: 'f', title: 'أ', link_level: 'item', link_id: 'w', follow_work: true };
  await A.create('tasks', T); await A.update('products', 'w', { follow_council_id: null });
  await A.remove('tasks', 'f'); await A.create('tasks', T); assert.deepEqual([raw().tasks[0].follow_work, raw().tasks[0].follow_council_id], [true, null]);
  await A.update('tasks', 'f', { follow_work: false }); await A.update('tasks', 'f', { follow_work: true });
  await A.update('products', 'w', { follow_council_id: 'c1' }); assert.equal(raw().tasks[0].follow_council_id, 'c1');
});
test('فرد داخل كيان: للمالك ومحرر الكيان، كله أو لا شيء، ولا كيان على صف الفرد', async () => {
  seed(); ED(); const r = await A.addPersonIn('o1', { id: 'n1', name_ar: 'جديد', affiliation: 'internal', job_title: 'مدير' });
  assert.ok(!('org_id' in r)); assert.equal(raw().resource_orgs[0].id, 'ro:o1:n1');
  await assert.rejects(A.addPersonIn('o2', { id: 'n2', name_ar: 'س' }), /لا صلاحية/); assert.ok(!raw().individuals.some(p => p.id === 'n2')); VIEW(); await assert.rejects(A.addPersonIn('o1', { id: 'n3', name_ar: 'س' }), /لا صلاحية/);
});
test('التواصل والحساب: المالك وصاحبها، ولا يدخلان ما يُحمَّل', async () => {
  seed(); as('own'); await A.savePersonContact('p2', { phone: '0500000000', email: 'n@example.com' });
  assert.ok(!JSON.stringify(await A.loadAll()).includes('0500000000'));
  RESP(); assert.equal((await A.personContact('p2')).phone, '0500000000'); assert.equal(await A.personContact('p1'), null); await assert.rejects(A.savePersonContact('p2', {}), /المالك وحده/);
  ED(); assert.equal(await A.personContact('p2'), null); await assert.rejects(A.linkAccount('p1', 'ed'), /للمالك/);
  as('own'); await assert.rejects(A.linkAccount('p1', 'resp'), { code: '23505' }); await A.unlinkAccount('p2'); RESP(); assert.equal(await A.personContact('p2'), null);
});
test('الأفعال الأربعة تُرفض دون اتصال ولا يبقى منها شيء على الجهاز', async () => {
  seed(); const ob = new Outbox({ memory: true }), a = new OutboxAdapter(remoteSim(new LocalAdapter()), ob, { userId: 'local' });
  a.netDown = true; mem['mw-remote-down'] = '1';
  for (const [m, ...args] of [['savePersonContact', 'p1', { phone: '0555' }], ['linkAccount', 'p1', 'u'], ['unlinkAccount', 'p2'], ['addPersonIn', 'o1', { id: 'z', name_ar: 'ز' }], ['seatUndo', 'c1', 'p1']]) await assert.rejects(async () => a[m](...args), { code: 'OFFLINE_SENSITIVE' }, m);
  assert.equal(ob.list().length, 0); delete mem['mw-remote-down'];
});
test('v6_115 غير مطبَّق: لا مشاركة ولا حسابات ولا أعمدة جديدة على الصف', async () => {
  seed(); mem['mw-local-sharing'] = '0'; const full = await A.loadAll(); assert.deepEqual([full.features.sharing, full.person_accounts], [false, []]);
  const s = new Store(A); s.full = full; await s.taskCreate({ title: 'أ' });
  assert.ok(!Object.keys(raw().tasks[0]).some(k => ['owner_id', 'share_person_id', 'follow_council_id', 'follow_work', 'phase_id'].includes(k)));
  await A.create('council_seats', { id: 's1', council_id: 'c1', seat_no: 1, individual_id: 'p1', status: 'confirmed' }); assert.ok(!(raw().resource_orgs || []).length);
});
