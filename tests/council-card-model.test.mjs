/* Q4 «بطاقة المجلس الموحدة»: البطاقة (المقاعد، المتطلبات، الاجتماع، الحالة)، التجميع وملخصه، الفلترة، المستوى والصلاحية */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCouncilCards, byIncomplete, CARD_STATUS, councilCard, groupSummary, completionTaskTitle, completionItems, nextMeeting,
  meetingTitle, groupingOf, MEETING_PREFIX, isCompletionTask } from '../js/council-card-model.js';
import { buildCockpit } from '../js/cockpit-model.js';
import { redirectHash } from '../js/route-redirects.js';

const T = '2026-12-18';
const full = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة', sort_order: 1 }, { id: 'o2', name_ar: 'CMO', sort_order: 2 }],
  brands: [{ id: 'b1', name_ar: 'الأهلية', org_id: 'o2' }],
  councils: [{ id: 'c1', name_ar: 'تنفيذي منظومة', org_id: 'o1', kind: 'exec', seat_count: 6 },
    { id: 'c2', name_ar: 'تنفيذي CMO', org_id: 'o2', kind: 'exec', seat_count: 6, brand_id: 'b1' },
    { id: 'c3', name_ar: 'تأسيس منظومة', org_id: 'o1', kind: 'founding', seat_count: 2 }],
  portfolios: [{ id: 'p1', council_id: 'c1' }],
  projects: [{ id: 'w1', name: 'قرار', portfolio_id: 'p1', orbit_decision: 'اعتماد الميزانية' }, { id: 'w2', name: 'بلا قرار', portfolio_id: 'p1' }],
  council_seats: [{ id: 's1', council_id: 'c1', seat_no: 1, individual_id: 'i', status: 'confirmed' },
    { id: 's2', council_id: 'c1', seat_no: 2, individual_id: 'i2', status: 'proposed' },
    { id: 's3', council_id: 'c1', seat_no: 3, individual_id: 'i3', status: 'invited' },
    { id: 's4', council_id: 'c3', seat_no: 1, individual_id: 'i', status: 'confirmed' }, { id: 's5', council_id: 'c3', seat_no: 2, individual_id: 'i2', status: 'confirmed' }],
  individuals: [{ id: 'i', name_ar: 'خالد' }, { id: 'i2', name_ar: 'سارة' }, { id: 'i3', name_ar: 'منى' }],
  council_reqs: [{ id: 'r1', council_id: 'c1', title: 'الميثاق', status: 'pending', sort_order: 1 },
    { id: 'r2', council_id: 'c1', title: 'أمين السر', status: 'done', sort_order: 2 },
    { id: 'r3', council_id: 'c2', title: 'الميثاق', status: 'doing', due_on: '2026-12-01', sort_order: 1 },
    { id: 'r4', council_id: 'c3', title: 'الميثاق', status: 'done', sort_order: 1 }],
  tasks: [{ id: 'm1', title: MEETING_PREFIX + 'تنفيذي منظومة', link_level: 'council', link_id: 'c1', due_date: '2027-01-10' },
    { id: 'm0', title: MEETING_PREFIX + 'تنفيذي منظومة', link_level: 'council', link_id: 'c1', due_date: '2026-12-25' },
    { id: 'mx', title: MEETING_PREFIX + 'قديم', link_level: 'council', link_id: 'c1', due_date: '2026-11-01' },
    { id: 'md', title: MEETING_PREFIX + 'منجز', link_level: 'council', link_id: 'c1', due_date: '2026-12-20', done: true }]
});
const O = (o = {}) => ({ today: T, ...o });

test('البطاقة: الرأس والمقاعد بالحالات والمتطلبات وأول ناقص والاجتماع القادم بالقرارات', () => {
  const f = full();
  const c = councilCard(f, f.councils[0], { today: T });
  assert.equal(c.name, 'تنفيذي منظومة');
  assert.equal(c.kind.id, 'exec');
  assert.equal(c.org.name, 'منظومة');
  assert.deepEqual([c.seats.total, c.seats.confirmed, c.seats.proposed, c.seats.invited, c.seats.vacant], [6, 1, 1, 1, 3]);
  assert.equal(c.seats.line, 'مثبت 1 · مقترح 1 · مدعو 1 · شاغر 3');
  assert.deepEqual([c.reqs.done, c.reqs.total, c.reqs.overdue, c.reqs.firstMissing], [1, 2, 0, 'الميثاق']);
  assert.deepEqual(c.meeting, { date: '2026-12-25', taskId: 'm0', pending: 1 });
  assert.equal(c.status, 'needs');
  assert.equal(c.status_ar, 'يحتاج إكمال');
  assert.equal(c.hrefs.seats, '#council?id=c1&sec=seats');
});

test('الحالة: متأخر بمتطلب متأخر، ومكتمل بمقاعد ومتطلبات تامة، والبراند في الرأس', () => {
  const f = full();
  const c2 = councilCard(f, f.councils[1], { today: T });
  assert.equal(c2.status, 'late');
  assert.equal(c2.reqs.overdue, 1);
  assert.equal(c2.brand.name, 'الأهلية');
  assert.equal(c2.meeting, null);
  const c3 = councilCard(f, f.councils[2], { today: T });
  assert.equal(c3.status, 'complete');
  assert.equal(c3.pct, 100);
});

test('عدد المقاعد الافتراضي 6، والمحدد يُحترم', () => {
  const f = full();
  assert.equal(councilCard(f, { id: 'cz', name_ar: 'بلا عدد' }, { today: T }).seats.total, 6);
  assert.equal(councilCard(f, f.councils[2], { today: T }).seats.total, 2);
});

test('الاجتماع: الأقرب المفتوح اليوم أو بعده، لا المنقضي ولا المنجز', () => {
  assert.equal(nextMeeting(full(), 'c1', T).date, '2026-12-25');
  assert.equal(nextMeeting(full(), 'c1', '2026-12-26').date, '2027-01-10');
  assert.equal(nextMeeting(full(), 'c2', T), null);
  assert.equal(meetingTitle({ name_ar: 'س' }), MEETING_PREFIX + 'س');
});

test('التجميع بالكيان: منظومة ثم CMO وملخص كل مجموعة «الميثاق ناقص في 1 من 2»', () => {
  const m = buildCouncilCards(full(), O());
  assert.equal(m.grouping, 'org');
  assert.deepEqual(m.groups.map(g => g.key), ['o1', 'o2']);
  const g1 = m.groups[0];
  assert.equal(g1.summary.councils, 2);
  assert.equal(g1.summary.mostMissing.line, 'الميثاق ناقص في 1 من 2');
  assert.ok(g1.kindGroups.length >= 1);
  assert.deepEqual(m.counts, { complete: 1, needs: 1, late: 1 });
});

test('التجميع بالنوع: بترتيب الأنواع الثابت (تأسيسي ثم تنفيذي) والملخص', () => {
  const m = buildCouncilCards(full(), O({ group: 'type' }));
  assert.deepEqual(m.groups.map(g => g.key), ['founding', 'exec']);
  const ex = m.groups[1];
  assert.equal(ex.summary.councils, 2);
  assert.equal(ex.summary.mostMissing.line, 'الميثاق ناقص في 2 من 2');
  assert.equal(groupingOf({ cg: 'type' }), 'type');
  assert.equal(groupingOf({ cg: 'x' }), 'org');
});

test('الفلترة بالحالة والنص (الاسم والكيان والنوع والبراند)', () => {
  assert.deepEqual(buildCouncilCards(full(), O({ status: ['late'] })).cards.map(c => c.id), ['c2']);
  assert.deepEqual(buildCouncilCards(full(), O({ status: ['complete', 'needs'] })).cards.map(c => c.id).sort(), ['c1', 'c3']);
  assert.deepEqual(buildCouncilCards(full(), O({ q: 'الأهلية' })).cards.map(c => c.id), ['c2']);
  assert.deepEqual(buildCouncilCards(full(), O({ q: 'تأسيس' })).cards.map(c => c.id), ['c3']);
  const m = buildCouncilCards(full(), O({ status: ['nope'] }));
  assert.equal(m.cards.length, 3, 'حالة مجهولة لا تُخفي شيئاً');
  assert.equal(m.total, 3);
});

test('المستوى: داخل الكيان مجالسه وحدها ومجموعة واحدة، والصلاحية تحجب', () => {
  const m = buildCouncilCards(full(), O({ level: { orgId: 'o1' } }));
  assert.equal(m.top, false);
  assert.deepEqual(m.cards.map(c => c.id).sort(), ['c1', 'c3']);
  assert.equal(m.groups.length, 1);
  const seen = buildCouncilCards(full(), O({ canSee: (id) => id !== 'c2' }));
  assert.deepEqual(seen.cards.map(c => c.id).sort(), ['c1', 'c3']);
  const listed = buildCouncilCards(full(), O({ councils: [full().councils[2], full().councils[0]] }));
  assert.deepEqual(listed.cards.map(c => c.id), ['c3', 'c1'], 'الترتيب كما مُرِّر');
});

test('البيانات واحدة مع «نظرة»: الشاغر والمتطلبات الناقصة كما في buildCockpit', () => {
  const f = full();
  const ck = buildCockpit(f, { today: T, owner: true, seatsOn: true, reqsOn: true });
  const m = buildCouncilCards(f, O());
  for (const n of ck.needs.all.filter(x => x.type === 'seats')) {
    const c = m.all.find(x => x.name === n.title);
    assert.equal(n.sub, `${c.seats.vacant} من ${c.seats.total} مقاعد شاغرة`);
  }
  const ch = ck.needs.all.find(x => x.type === 'reqs' && x.title === 'الميثاق');
  assert.match(ch.sub, /في مجلسين$/);
  assert.equal(m.all.filter(c => c.reqs.missing.some(r => r.title === 'الميثاق')).length, 2);
});

test('«اطلب الإكمال»: مهمة واحدة بالمقاعد والمتطلبات الناقصة، وفارغة للمكتمل', () => {
  const f = full();
  const c = councilCard(f, f.councils[0], { today: T });
  const it = completionItems(c);
  assert.equal(it.seats.length, 5);
  assert.deepEqual(it.reqs, ['الميثاق']);
  const t = completionTaskTitle(c);
  assert.match(t, /^أكمل مجلس «تنفيذي منظومة»/);
  assert.match(t, /المقاعد: المقعد 2: مقترح · سارة/);
  assert.match(t, /المتطلبات: الميثاق/);
  assert.ok(t.length <= 300);
  assert.equal(completionItems(councilCard(f, f.councils[2], { today: T })).empty, true);
  assert.deepEqual(groupSummary([]), { councils: 0, avg: 0, counts: { complete: 0, needs: 0, late: 0 }, mostMissing: null });
});

test('الروابط: cq وcs ← fq وfs_cs بباقي المعاملات', () => {
  assert.equal(redirectHash('#councils?cg=type&cq=رواد&cs=late,needs&f_o=o1'), '#org?o=o1&f_o=o1&fq=' + encodeURIComponent('رواد') + '&fs_cs=late%2Cneeds&tab=councils');
  assert.equal(redirectHash('#councils?cq=رواد'), '#councils?gv=councils&fq=' + encodeURIComponent('رواد') + '&f_o=');
});

test('مهمة الإكمال: مفتاح ثابت يطابق المفتوحة وإن تغيّرت النواقص', () => {
  const f = full();
  const c1 = councilCard(f, f.councils[0], { today: T });
  const t = { id: 'x', title: completionTaskTitle(c1), link_level: 'council', link_id: 'c1' };
  f.council_reqs[0].due_on = '2026-12-01';
  f.council_seats[1].status = 'confirmed';
  const c2 = councilCard(f, f.councils[0], { today: T });
  assert.notEqual(completionTaskTitle(c2), t.title);
  assert.ok(isCompletionTask(t, c2));
  assert.ok(!isCompletionTask({ ...t, done: true }, c2));
  assert.ok(!isCompletionTask({ ...t, link_id: 'c2' }, c2));
});

test('المجلس الافتراضي (بلا جدول مجالس) يبقى ظاهراً بلا فحص مستوى', () => {
  const v = { id: 'default', name_ar: 'المجلس', _virtual: true };
  const m = buildCouncilCards(full(), O({ councils: [v], level: { orgId: 'o1' }, canSee: () => false }));
  assert.deepEqual(m.cards.map(c => c.id), ['default']);
});

test('ترتيب «كل المجالس»: 0٪ قبل 90٪ ولو كان عليه متأخر، والمتأخر أولاً عند التساوي، ثم الاسم', () => {
  const c = (name, pct, overdue = 0) => ({ name, pct, reqs: { overdue } });
  assert.deepEqual([c('ب', 90, 2), c('ج', 40), c('أ', 40), c('د', 40, 1), c('هـ', 0)].sort(byIncomplete).map(x => x.name), ['هـ', 'د', 'أ', 'ج', 'ب']);
});

test('«أخرى» مجموعة واحدة أخيرة للمخصص وبلا نوع، والقرارات بتعريف الصفحة حين تُمرَّر', () => {
  const full = { orgs: [], council_kinds: [{ id: 'audit', label_ar: 'مراجعة' }, { id: 'risk', label_ar: 'مخاطر' }],
    councils: [['a', 'exec'], ['b', 'audit'], ['c', 'risk'], ['d', null], ['e', 'founding']].map(([id, kind]) => ({ id, name_ar: 'س ' + id, kind, is_active: true })) };
  const g = buildCouncilCards(full, { group: 'type', other: true, pendingOf: (id) => (id === 'a' ? 4 : 0) });
  assert.deepEqual(g.groups.map(x => [x.name, x.cards.length]), [['تأسيسي', 1], ['تنفيذي', 1], ['أخرى', 3]]);
  assert.equal(g.all.find(x => x.id === 'a').pending, 4);
  assert.equal(g.groups[2].cards.find(x => x.id === 'b').kind.label, 'مراجعة');
  assert.equal(CARD_STATUS.late.ar, 'متطلبات متأخرة');
});
