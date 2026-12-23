/* T4 «صفحة المجلس»: الجملة والمطلوب الآن والمهام والروابط والمقارنة، وفرع المحافظ والأعمال (نماذج نقية) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { councilSentence, councilNow, councilTasks, councilLinks, overseenOrgs, councilCompare } from '../js/council-page-model.js';
import { branchOf, openPath, walk, sortPortfolios } from '../js/governance-tree-model.js';
import { councilCard, buildCouncilCards, councilHref, completionItems, isCompletionTask } from '../js/council-card-model.js';

const T = '2026-12-22';
const full = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة', is_active: true, sort_order: 1 }, { id: 'o2', name_ar: 'رواد', is_active: true, sort_order: 2 }, { id: 'o3', name_ar: 'سكينة', is_active: true, sort_order: 3 }],
  councils: [{ id: 'a', name_ar: 'التنفيذي', org_id: 'o1', kind: 'exec', is_active: true }, { id: 'b', name_ar: 'الأمناء', org_id: 'o1', kind: 'trustees', seat_count: 1, is_active: true },
    { id: 'c', name_ar: 'تنفيذي رواد', org_id: 'o2', kind: 'exec', is_active: true }],
  portfolios: [{ id: 'v', name_ar: 'الرؤية', council_id: 'a', kind: 'vision', sort_order: 1 }, { id: 'g', name_ar: 'النمو', council_id: 'a', kind: 'growth', sort_order: 9 },
    { id: 'f', name_ar: 'التأسيس', council_id: 'a', kind: 'founding', sort_order: 99 }, { id: 'x', name_ar: 'خاصة', council_id: 'a', kind: 'custom', sort_order: 0 }, { id: 'r', name_ar: 'رواد', council_id: 'c', kind: 'growth', sort_order: 1 }],
  concepts: [{ id: 'k1', name: 'التوسع', portfolio_id: 'g', council_id: 'a', is_active: true }, { id: 'kd', name: 'افتراضي', portfolio_id: 'g', council_id: 'a', is_default_line: true, is_active: true }, { id: 'kr', name: 'مفهوم رواد', portfolio_id: 'r', council_id: 'c', is_active: true }],
  products: [{ id: 'p1', name: 'منتج', parent_id: 'k1' }], initiatives: [],
  projects: [{ id: 'w1', name: 'تحت المنتج', parent_id: 'k1', parent_item_id: 'p1' }, { id: 'w2', name: 'على المحفظة', portfolio_id: 'f' }, { id: 'w3', name: 'على المجلس', council_id: 'a' },
    { id: 'w4', name: 'على الافتراضي', parent_id: 'kd' }, { id: 'wr', name: 'عمل رواد', parent_id: 'kr' }],
  council_seats: [{ id: 's1', council_id: 'a', seat_no: 1, individual_id: 'i1', status: 'confirmed' }, { id: 's2', council_id: 'a', seat_no: 2, individual_id: 'i2', status: 'proposed' }, { id: 'sb', council_id: 'b', seat_no: 1, individual_id: 'i1', status: 'confirmed' }],
  individuals: [{ id: 'i1', name_ar: 'خالد' }, { id: 'i2', name_ar: 'سارة' }],
  council_reqs: [{ id: 'q1', council_id: 'a', title: 'الميثاق', status: 'doing', due_on: '2026-12-10', sort_order: 1 }, { id: 'q2', council_id: 'a', title: 'الخطة', status: 'pending', sort_order: 2 }, { id: 'qb', council_id: 'b', title: 'الميثاق', status: 'done', sort_order: 1 }],
  item_links: [{ id: 'l1', item_id: 'wr', target_kind: 'council', target_id: 'a', target_council_id: 'a', role: 'serves' }, { id: 'l2', item_id: 'wr', target_kind: 'portfolio', target_id: 'g', target_council_id: 'a', role: 'depends' },
    { id: 'l3', item_id: 'p1', target_kind: 'council', target_id: 'c', target_council_id: 'c', role: 'serves' }],
  council_orgs: [{ id: 'co1', council_id: 'a', org_id: 'o2', role: 'oversight', is_active: true }],
  tasks: [{ id: 't1', title: 'ثانية', link_level: 'council', link_id: 'a', due_date: '2027-01-05' }, { id: 't2', title: 'أولى', link_level: 'council', link_id: 'a', due_date: '2026-12-01' }, { id: 't3', title: 'بلا موعد', link_level: 'council', link_id: 'a' },
    { id: 't4', title: 'منجزة', link_level: 'council', link_id: 'a', done: true }, { id: 't5', title: 'على عمل', link_level: 'item', link_id: 'w2' }, { id: 'm', title: 'اجتماع المجلس: التنفيذي', link_level: 'council', link_id: 'a', due_date: '2026-12-30' }]
});
const cardOf = (f, id) => councilCard(f, f.councils.find(c => c.id === id), { today: T });
const works = (f) => [...f.products, ...f.initiatives, ...f.projects];

test('الجملة: ما ينقصه أولاً بالمتأخر وأيامه، ثم العمل المتأخر، ثم الاجتماع', () => {
  const f = full(); f.tasks = [];
  const s = councilSentence({ card: cardOf(f, 'a'), tally: { n: 4, late: 1 }, today: T, works: 4 });
  assert.equal(s.text, 'ينقصه 5 مقاعد و«الميثاق» (متأخر 12 يوماً) ومتطلب واحد، وفيه عمل واحد متأخر، ولا اجتماع مجدول');
  assert.equal(s.tone, 'danger'); assert.equal(s.complete, false);
});
test('الجملة: المكتمل بلا متأخر، وما تخفيه الفترة لا يُقال عنه «بلا أعمال»', () => {
  const f = full(), card = cardOf(f, 'b');
  assert.match(councilSentence({ card, tally: { n: 2, late: 0 }, today: T, works: 2, meetings: false }).text, /^مكتمل المقاعد والمتطلبات، ولا عمل متأخراً$/);
  assert.match(councilSentence({ card, tally: { n: 0, late: 0 }, today: T, works: 3 }).text, /ولا أعمال في الفترة/);
  assert.match(councilSentence({ card, tally: { n: 0, late: 0 }, today: T, works: 0 }).text, /ولا أعمال عليه بعد/);
});
test('الجملة: المتأخر هو «المقاعد» المحسوب، فكل المتطلبات الناقصة الباقية تُذكر', () => {
  const f = full(); f.tasks = [];
  f.council_reqs = [{ id: 'qs', council_id: 'a', title: 'اكتمال المقاعد', auto_kind: 'seats', status: 'pending', due_on: '2026-12-10', sort_order: 1 }, { id: 'q2', council_id: 'a', title: 'الخطة', status: 'pending', sort_order: 2 }, { id: 'q3', council_id: 'a', title: 'اللائحة', status: 'pending', sort_order: 3 }];
  const say = () => councilSentence({ card: cardOf(f, 'a'), tally: { n: 1, late: 0 }, today: T, works: 1 }).text;
  assert.match(say(), /^ينقصه 5 مقاعد و«اكتمال المقاعد» \(متأخر 12 يوماً\) ومتطلبان،/);
  f.council_reqs.pop();
  assert.match(say(), /\(متأخر 12 يوماً\) و«الخطة»،/);
  f.council_reqs.pop();
  assert.match(say(), /\(متأخر 12 يوماً\)، ولا اجتماع/);
});
test('الجملة: وسم يصفّي الأعمال فالقول «ضمن الفلتر» ولا طمأنة بلا قيد', () => {
  const f = full(), card = cardOf(f, 'b'), say = (n, late) => councilSentence({ card, tally: { n, late }, today: T, works: 3, filtered: true });
  assert.match(say(2, 1).text, /وفيه عمل واحد متأخر \(ضمن الفلتر\)/);
  assert.match(say(2, 0).text, /ولا عمل متأخراً ضمن الفلتر/); assert.equal(say(2, 0).tone, 'none');
  const g = full(); assert.match(councilSentence({ card: cardOf(g, 'a'), tally: { n: 1, late: 0 }, today: T, works: 3, filtered: true }).text, /^ينقصه .*ولا عمل متأخراً ضمن الفلتر/, 'والناقص كذلك: الفلتر قد يخفي متأخراً');
  assert.match(say(0, 0).text, /ولا أعمال تطابق الفلتر/); assert.ok(!/في الفترة/.test(say(0, 0).text));
});
test('الجملة والمطلوب: بلا «المحافظ» لا كلمة عن الأعمال ولا صفر', () => {
  const f = full(), card = cardOf(f, 'a');
  const s = councilSentence({ card, tally: { hidden: true, n: 0, late: 0 }, today: T });
  assert.ok(!/عمل|أعمال/.test(s.text), s.text);
  const n = councilNow({ card, tally: { hidden: true }, today: T, decisions: 3, worst: { id: 'w', name: 'سري' } });
  assert.ok(!n.some(x => x.key === 'work' || x.key === 'decision'), JSON.stringify(n));
});
test('الجملة: متطلبات لم تُنشأ نقصٌ لا اكتمال', () => {
  const f = full(); f.council_reqs = f.council_reqs.filter(r => r.council_id !== 'b');
  const s = councilSentence({ card: cardOf(f, 'b'), tally: { n: 1, late: 0 }, today: T, works: 1 });
  assert.match(s.text, /^ينقصه إنشاء متطلباته/); assert.equal(s.tone, 'warn');
  assert.ok(completionItems(cardOf(f, 'b')).reqs.some(x => /إنشاء متطلبات/.test(x)));
});
test('المطلوب الآن: المتأخر أولاً ثم القرار ثم المقاعد ثم الموعد', () => {
  const f = full(); f.tasks = [];
  const n = councilNow({ card: cardOf(f, 'a'), tally: { n: 1, late: 1 }, today: T, decisions: 2, worst: { id: 'w1', name: 'بوابة', text: 'متأخر 9 أيام' } });
  assert.deepEqual(n.map(x => x.key), ['req', 'work', 'decision', 'seat', 'meeting']);
  assert.equal(n[0].text, 'أنجز «الميثاق»: متأخر 12 يوماً');
  assert.equal(n[1].href, '#item?id=w1');
  assert.equal(n[2].text, 'اعتمد القرارين المعلّقين');
  assert.equal(n[3].text, 'اشغل 4 مقاعد شاغرة وثبّت مقعداً واحداً');
});
test('مهام المجلس: المفتوحة بالموعد، والاجتماع القادم وحده فلا يتكرر', () => {
  const f = full(), t = councilTasks(f, 'a', { today: T, card: cardOf(f, 'a') });
  assert.deepEqual(t.own.map(x => x.id), ['t2', 't1', 't3']);
  assert.deepEqual([t.own[0].late, t.own[1].late], [true, false]);
});
test('الروابط: وارد في صف واحد بكل أدواره، وصادر بمكانه، ومجلس محجوب لا يُذكر', () => {
  const f = full(), L = councilLinks(f, 'a');
  assert.equal(L.incoming.length, 1);
  assert.equal(L.incoming[0].roles.length, 2);
  assert.equal(L.incoming[0].from.org.name, 'رواد');
  assert.deepEqual(L.outgoing.map(x => [x.id, x.to.map(t => t.councilId).join()]), [['p1', 'c']]);
  f.councils = f.councils.filter(c => c.id !== 'c');
  assert.equal(councilLinks(f, 'a').outgoing.length, 0);
});
test('الإشراف على كيانات أخرى بلا كيانه', () => {
  const f = full();
  assert.deepEqual(overseenOrgs(f, f.councils[0]).map(o => o.id), ['o2']);
  assert.deepEqual(overseenOrgs(f, f.councils[1]), []);
});
test('المقارنة: كيانه ونوعه، و«بلا مجلس» لمن يرى الكل وحده، ولا شيء بمجلس واحد', () => {
  const f = full(), all = buildCouncilCards(f, { councils: f.councils, today: T, byEntity: false }).all, me = all.find(c => c.id === 'a');
  const c = councilCompare(all, me, { full: f, complete: true });
  assert.deepEqual(c.org.rows.map(r => r.id).sort(), ['a', 'b']);
  assert.deepEqual(c.type.rows.map(r => r.id).sort(), ['a', 'c']);
  assert.deepEqual(c.missing.map(o => o.id), ['o3']);
  assert.match(c.line, /^إنجازه \d+٪ · متوسط مجالس منظومة \d+٪ · متوسط «.+» في الكيانات \d+٪$/);
  assert.deepEqual(councilCompare(all, me, { full: f }).missing, [], 'غير المالك: قد يكون محجوباً لا غائباً');
  assert.equal(councilCompare([me], me, { full: f }), null);
});
test('الفرع: تأسيس ثم نمو ثم رؤية ثم غيرها، وكل عمل مرة واحدة', () => {
  const f = full(), b = branchOf(f, 'a', works(f));
  assert.deepEqual(b.groups.map(g => g.key), ['pf:f', 'pf:g', 'pf:v', 'pf:x', 'direct']);
  assert.equal(b.count, 5);
  const ids = [...walk(b.groups)].filter(n => n.home).map(n => n.id).sort();
  assert.deepEqual(ids, ['p1', 'w1', 'w2', 'w3', 'w4']);
  const g = b.groups[1];
  assert.deepEqual(g.children.map(n => n.id), ['k1', 'w4'], 'المفهوم الافتراضي لا يُعرض: عمله على المحفظة');
  assert.equal(g.children[0].children[0].children[0].id, 'w1', 'مفهوم ← منتج ← مشروع');
});
test('الفرع: حلقة في الأبوة لا تُسقط عملاً ولا تتكرر', () => {
  const f = full();
  f.projects[0].parent_item_id = 'p1'; f.products[0].parent_item_id = 'w1';
  assert.equal(branchOf(f, 'a', works(f)).count, 5);
});
test('الفتح الابتدائي: أول محفظة بمتأخر ومسارها، وإلا المحفظة الوحيدة', () => {
  const f = full(), b = branchOf(f, 'a', works(f));
  assert.deepEqual([...openPath(b.groups, r => r.id === 'w1')].sort(), ['c:k1', 'pf:g', 'w:p1'].sort());
  assert.equal(openPath(b.groups).size, 0);
  assert.deepEqual([...openPath(branchOf(f, 'c', works(f)).groups)], ['pf:r']);
  assert.deepEqual(sortPortfolios([]), []);
});
test('رابط المجلس وأنواع مهمة الإكمال القديمة', () => {
  assert.equal(councilHref('a b'), '#council?id=a%20b');
  assert.equal(councilHref('a', 'reqs'), '#council?id=a&sec=reqs');
  const card = cardOf(full(), 'a');
  for (const title of ['أكمل مجلس «التنفيذي»: س', 'أكمل مقاعد «التنفيذي»', 'استكمل متطلبات «التنفيذي»']) assert.ok(isCompletionTask({ title, link_level: 'council', link_id: 'a' }, card), title);
  assert.ok(!isCompletionTask({ title: 'أكمل مجلس «التنفيذي»', link_level: 'council', link_id: 'a', done: true }, card));
});

import { redirectHash } from '../js/route-redirects.js';
import { levelRouteParams, resolveLevel, pageLevel, WORK_VIEWS, asList } from '../js/level-model.js';
import { dropStaleCouncil, deriveScope } from '../js/scope-sync.js';
import { navKeyOf, pageName } from '../js/nav-model.js';
import { crumbsFor } from '../js/crumbs-model.js';

test('التحويل: الرابط الصريح إلى مجلس واحد وحده يفتح صفحته، والسياق والمستوى يبقيان', () => {
  assert.equal(redirectHash('#councils?f_c=a'), '#council?id=a');
  assert.equal(redirectHash('#councils?council=a&f_o=o1&per=2026-Q4'), '#council?id=a&f_o=o1&per=2026-Q4');
  assert.equal(redirectHash('#seats?council=a&f_o=o1'), '#council?id=a&sec=seats&f_o=o1');
  assert.equal(redirectHash('#reqs?council=a'), '#council?id=a&sec=reqs');
  for (const h of ['#councils?f_o=', '#councils?gv=councils&f_c=a,&f_o=', '#councils?gv=councils&f_c=a,b&f_o=', '#reqs?tpl=1', '#council?id=a', '#board?f_c=a', '#map?f_c=a']) assert.equal(redirectHash(h), null, h);
  for (const h of ['#councils', '#councils?f_c=a,b', '#councils?f_c=a,', '#councils?f_o=o1', '#seats?f_c=a', '#reqs?f_c=a']) assert.doesNotMatch(redirectHash(h), /^#council\?/, 'قائمة لا صفحة مجلس: ' + h);
});
test('المجلس المحفوظ لا يحصر «الكيانات» ولا صفحة الكيان، ولا يُكتب في صفحة المجلس', () => {
  const f = full();
  const mem = levelRouteParams('councils', {}, { f_o: 'o1', f_c: 'a' }, { orgId: 'o1' }, f);
  assert.ok(!('f_c' in mem.params));
  assert.ok(!('f_c' in levelRouteParams('org', { o: 'o1' }, { o: 'o1', f_o: 'o1', f_c: 'a' }, { orgId: 'o1' }, f).params));
  assert.equal(levelRouteParams('councils', { f_c: 'a,', f_o: '' }, { f_c: 'a,', f_o: '' }, {}, f).params.f_c, 'a,', 'والصريح يبقى');
  assert.equal(levelRouteParams('councils', { f_o: 'o1,o2' }, { f_o: 'o1,o2' }, {}, f).params.f_o, 'o1,o2', 'وعدة كيانات قائمة');
  assert.equal(levelRouteParams('structure', {}, { f_o: 'o1', f_c: 'a' }, { orgId: 'o1' }, f).params.f_c, 'a');
  assert.deepEqual([asList('councils', 'a'), asList('councils', 'a,b'), asList('councils', ''), asList('board', 'a')], ['a,', 'a,b', '', 'a']);
  const one = levelRouteParams('council', { id: 'c' }, { id: 'c', f_o: 'o1', f_c: 'a' }, resolveLevel('council', { id: 'c', f_o: 'o1', f_c: 'a' }, f), f);
  assert.ok(!('f_c' in one.params)); assert.equal(one.params.f_o, 'o2', 'المستوى ينتقل إلى كيان المجلس');
  const s = { councils: f.councils };
  assert.equal(dropStaleCouncil('councils', { f_c: 'a,gone' }, s).params.f_c, 'a,');
  assert.equal(dropStaleCouncil('board', { f_c: 'a,gone' }, s).params.f_c, 'a');
  assert.ok(!WORK_VIEWS.has('council'));
  assert.equal(pageLevel('council', { id: 'c' }, f).orgId, 'o2');
  const g = full(); g.brands = [{ id: 'br', name_ar: 'براند', org_id: 'o2' }]; g.councils.find(c => c.id === 'c').brand_id = 'br';
  assert.deepEqual(resolveLevel('council', { id: 'c', f_o: '' }, g), { orgId: 'o2', brandId: null }, 'مجلس تابع لبراند: كيانه لا البراند');
  assert.deepEqual(resolveLevel('council', { id: 'c', f_o: 'o2', f_b: 'br' }, g), { orgId: 'o2', brandId: 'br' }, 'والبراند المختار يبقى');
  assert.equal(deriveScope('council', { id: 'c' }, { councils: f.councils, full: f, orgs: f.orgs }).councilId, 'c');
});
test('التنقل: تبويب «الكيانات»، والاسم من المرئي وحده، والمسار بلا رابط إلى نفسه', () => {
  const f = full();
  assert.equal(navKeyOf('council?id=a'), navKeyOf('councils'));
  assert.equal(pageName('council?id=a', f), 'التنفيذي');
  assert.ok(!/a|undefined/.test(pageName('council?id=hidden', f) || ''));
  assert.equal(crumbsFor(f, { kind: 'portfolio', id: 'g' }).find(c => c.level === 'council').href, '#council?id=a');
});
