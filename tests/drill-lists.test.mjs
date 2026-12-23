/* C2 «الأرقام تفتح ما وراءها»: محلّلات قوائم العدّادات (العدد = الصفوف، المغلق خارجها، النطاق محترم) والعودة from= */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDr, parseListKey, resolveList, listDr, drillAttrs, parseFrom, fromValue, itemHrefFrom, stepInList, opsHref, LIST_OWNERS, listAllowed } from '../js/drill-model.js';

const W = (id, concept, product, extra = {}) => ({ id, name: 'عمل ' + id, parent_id: concept, parent_item_id: product, is_active: true, status: 'active', ...extra });
const FULL = {
  orgs: [{ id: 'o1', name_ar: 'منظومة', is_active: true }, { id: 'o2', name_ar: 'نهر', is_active: true }],
  councils: [{ id: 'c1', name_ar: 'مجلس أ', org_id: 'o1', is_active: true, seat_count: 3 }, { id: 'c2', name_ar: 'مجلس ب', org_id: 'o2', is_active: true }],
  portfolios: [{ id: 'pf1', name_ar: 'محفظة أ', council_id: 'c1' }, { id: 'pf2', name_ar: 'محفظة ب', council_id: 'c2' }],
  concepts: [{ id: 'k1', name: 'Milestone Impact', portfolio_id: 'pf1', is_active: true }, { id: 'k2', name: 'نهر', portfolio_id: 'pf2', is_active: true }],
  products: [{ id: 'p1', name: 'منتج أ', parent_id: 'k1', is_active: true }, { id: 'p2', name: 'منتج ب', parent_id: 'k1', is_active: true },
    { id: 'pgone', name: 'محذوف', parent_id: 'k1', is_active: true, deleted_at: '2026-01-01' }],
  projects: [W('w1', 'k1', 'p1'), W('w2', 'k1', 'p1'), W('w3', 'k1', 'p2'),
    W('wc', 'k1', 'p2', { closed_at: '2026-10-01' }), W('wd', 'k1', 'p1', { status: 'completed' }), W('wx', 'k1', 'p1', { deleted_at: '2026-01-01' }),
    W('wo', 'k2', null)],
  initiatives: [W('i1', 'k1', 'p2'), W('ic', 'k1', 'p1', { closed_at: '2026-09-01' })],
  tasks: [{ id: 't1', title: 'مهمة', link_level: 'council', link_id: 'c1', done: false }, { id: 't2', title: 'منجزة', link_level: 'council', link_id: 'c1', done: true },
    { id: 't3', title: 'أخرى', link_level: 'council', link_id: 'c2', done: false }],
  council_seats: [{ id: 's1', council_id: 'c1', seat_no: 1, status: 'confirmed', individual_id: 'u1' }],
  individuals: [{ id: 'u1', name_ar: 'فرد' }],
  council_reqs: [{ id: 'r1', council_id: 'c1', title: 'لائحة', status: 'pending' }, { id: 'r2', council_id: 'c1', title: 'تم', status: 'done' }, { id: 'r3', council_id: 'c1', title: 'لا ينطبق', status: 'na' }]
};
const ids = (r) => r.rows.map(x => x.id).sort().join(',');

test('المفتاح: صالح وغير صالح، وdr=c: يمرّ في parseDr', () => {
  assert.deepEqual(parseListKey('concept:k1:projects'), { owner: 'concept', id: 'k1', list: 'projects' });
  for (const bad of ['', 'concept:k1', 'concept:k1:bogus', 'zz:1:works', 'product:p1:products', 'council:c1:initiatives']) assert.equal(parseListKey(bad), null, bad);
  assert.deepEqual(parseDr('c:concept:k1:works'), { type: 'c', a: 'concept:k1:works', b: '' });
  assert.equal(parseDr('c:concept:k1:nope'), null);
  assert.equal(listDr('product', 'p1', 'works'), 'c:product:p1:works');
  assert.match(drillAttrs('concept', 'k1', 'projects', 6), /data-dr="c:concept:k1:projects" data-drill-n="6".*aria-label="6 مشروع — اعرض المشاريع"/);
  assert.equal(opsHref(parseDr('c:concept:k1:projects')), '#concept?id=k1&tab=works');
  assert.equal(opsHref(parseDr('c:council:c1:reqs-open')), '#council?id=c1&sec=reqs');
});

test('المفهوم: كل قائمة عددها = صفوفها، والمغلق والمنجز والمحذوف خارجها', () => {
  const r = (l) => resolveList(FULL, `concept:k1:${l}`);
  assert.equal(ids(r('projects')), 'w1,w2,w3');
  assert.equal(ids(r('initiatives')), 'i1');
  assert.equal(ids(r('works')), 'i1,w1,w2,w3');
  assert.equal(ids(r('products')), 'p1,p2');
  for (const l of LIST_OWNERS.concept) assert.equal(r(l).count, r(l).rows.length, l);
  assert.equal(r('works').count, r('projects').count + r('initiatives').count);
  assert.equal(r('projects').ownerName, 'Milestone Impact');
  assert.equal(r('projects').title, 'المشاريع');
});

test('المنتج: أعماله المباشرة المعدودة', () => {
  assert.equal(ids(resolveList(FULL, 'product:p1:works')), 'w1,w2');
  assert.equal(ids(resolveList(FULL, 'product:p2:works')), 'i1,w3');
  assert.equal(ids(resolveList(FULL, 'product:p2:initiatives')), 'i1');
});

test('المحفظة والكيان: النطاق محترم (لا أعمال كيان آخر)', () => {
  assert.equal(ids(resolveList(FULL, 'portfolio:pf1:projects')), 'w1,w2,w3');
  assert.equal(ids(resolveList(FULL, 'portfolio:pf2:works')), 'wo');
  /* «أعمال نشطة» = أعضاء المحفظة بالمنتجات بلا المنجز والمغلق */
  assert.equal(ids(resolveList(FULL, 'portfolio:pf1:active')), 'i1,p1,p2,w1,w2,w3');
  assert.equal(ids(resolveList(FULL, 'org:o1:works')), 'i1,w1,w2,w3');
  assert.equal(ids(resolveList(FULL, 'org:o2:works')), 'wo');
  assert.equal(ids(resolveList(FULL, 'org:o1:products')), 'p1,p2');
});

test('المجلس: الأعمال والمهام المفتوحة والمقاعد الشاغرة والمتطلبات غير المنجزة', () => {
  assert.equal(ids(resolveList(FULL, 'council:c1:works')), 'i1,w1,w2,w3');
  assert.equal(ids(resolveList(FULL, 'council:c1:tasks')), 't1');
  const seats = resolveList(FULL, 'council:c1:seats-vacant');
  assert.equal(seats.count, 2);
  assert.ok(seats.rows.every(x => x.kind === 'link' && x.href === '#council?id=c1&sec=seats'));
  assert.equal(ids(resolveList(FULL, 'council:c1:reqs-open')), 'r1');
  assert.equal(resolveList(FULL, 'council:c2:tasks').count, 1);
});

test('كائن مجهول أو محذوف ← null', () => {
  assert.equal(resolveList(FULL, 'concept:nope:works'), null);
  assert.equal(resolveList(FULL, 'product:pgone:works'), null);
});

test('from=: القيمة والتحليل والخطوة في القائمة', () => {
  const from = fromValue('#concept?id=k1&dr=c%3Aconcept%3Ak1%3Aprojects&from=old');
  assert.equal(from, 'concept?id=k1&dr=c%3Aconcept%3Ak1%3Aprojects');
  const f = parseFrom(from);
  assert.equal(f.origin, '#' + from);
  assert.deepEqual(f.key, { owner: 'concept', id: 'k1', list: 'projects' });
  for (const bad of ['', 'https://evil.example/x', '//evil', 'bad view?x=1']) assert.equal(parseFrom(bad), null, bad);
  assert.equal(parseFrom('home').key, null);
  assert.equal(itemHrefFrom('w2', from), '#item?id=w2&from=' + encodeURIComponent(from));
  const st = stepInList(resolveList(FULL, f.key), 'w2');
  assert.equal(st.index, 1); assert.equal(st.total, 3);
  assert.equal(st.prev.id, 'w1'); assert.equal(st.next.id, 'w3');
  assert.equal(st.label, 'Milestone Impact › المشاريع (3)');
  assert.equal(stepInList(resolveList(FULL, f.key), 'wc'), null, 'عمل خارج القائمة ← السلوك السابق');
});

test('حارس القوائم: الصفحة والميزة', () => {
  const deny = (k) => (x) => x !== k;
  assert.equal(listAllowed('tasks', {}), true);
  assert.equal(listAllowed('tasks', { canSee: deny('tasks') }), false);
  assert.equal(listAllowed('tasks', { tasksEnabled: false }), false);
  assert.equal(listAllowed('seats-vacant', { seatsOn: false }), false);
  assert.equal(listAllowed('reqs-open', { reqsOn: false }), false);
  assert.equal(listAllowed('works', { canSee: deny('portfolios') }), false);
  assert.equal(listAllowed('projects', { seatsOn: false, reqsOn: false, tasksEnabled: false }), true);
});

test('قائمة المحفظة خارج صفحتها بسياقها هي: from يحمل الفترة والوسوم، والعدد والخطوة منه', () => {
  const only = (r) => ['w1', 'w3'].includes(r.id);
  assert.equal(resolveList(FULL, 'portfolio:pf1:active', { filter: null }).count, 6, 'بلا سياق: كل المفتوحة (ومنها المنتجات)');
  const r = resolveList(FULL, 'portfolio:pf1:active', { filter: only });
  assert.equal(ids(r), 'w1,w3');
  const st = stepInList(r, 'w1');
  assert.deepEqual([st.index, st.total, st.prev, st.next?.id], [0, 2, null, 'w3']);
  assert.match(st.label, /\(2\)$/);
  const from = fromValue('#portfolio?pf=pf1&dr=c%3Aportfolio%3Apf1%3Aactive', { per: '', tags: { t: ['product'] } });
  assert.deepEqual(parseFrom(from).ctx, { per: '', tags: { k: [], c: [], s: [], t: ['product'] } });
  assert.match(from, /[?&]per=(&|$)/, 'والافتراضية صراحةً لا بربعها');
  assert.equal(parseFrom(fromValue('#concept?id=k1&dr=c%3Aconcept%3Ak1%3Aprojects')).ctx, null, 'صفحة بلا سياق: لا فلتر');
});
