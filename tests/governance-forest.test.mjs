/* «الشجرة»: كيان ← مجلس ← محفظة ← مفهوم ← منتج ← عمل، بأرقام المصدر الواحد — node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oneSourceSeed } from './fixtures/one-source-seed.mjs';
import { boardContext, contextCards } from '../js/components/board-context.js';
import { treeOf } from '../js/components/tree-context.js';
import { treeHref } from '../js/created-by-model.js';
import { narrow, brandSpread, emptyPlaces, keyOfAt, atOfKey, isWorkNode } from '../js/governance-forest-model.js';
import { walk } from '../js/governance-tree-model.js';
import { entitiesBoard } from '../js/entities-board-model.js';
import { homeCards } from '../js/home-model.js';
import { entityCardModel } from '../js/entity-grid-model.js';
import { lifeOf } from '../js/lifecycle-model.js';
import { riyadhToday } from '../js/dates.js';
import { worksAtLevel, verdictTally } from '../js/health-model.js';
import { setActiveFilter } from '../js/context-model.js';

const TODAY = riyadhToday();
const FEATURES = { orgs: true, councilSeats: true, councilReqs: true, links: true, itemLinks: true };
const seed = (edit = () => {}) => { const f = oneSourceSeed(TODAY); f.features = { ...FEATURES }; f.council_seats = []; f.council_reqs = []; f.council_orgs = []; edit(f); return f; };
const storeOf = (full, more = {}) => ({ full, councils: full.councils.filter(c => !c.deleted_at && !c.archived_at), orgs: full.orgs, orgsEnabled: true, councilKinds: [], portfolioKinds: [], canWrite: true,
  life: lifeOf(full), orgById: (id) => full.orgs.find(o => o.id === String(id)) || null, ...more });
const ALL = { canSee: () => true }, NO_PF = { canSee: (k) => k !== 'portfolios' };
function tree(full, { level = { orgId: null, brandId: null }, access = ALL, archived = false, store = storeOf(full), orgVerdicts = null } = {}) {
  const B = boardContext(store, { level, access, whole: !level.orgId });
  return { store, B, ...treeOf(store, B, { access, archived, orgVerdicts }) };
}
const kids = (T, key) => T.forest.nodes.get(key)?.children.map(c => c.key);
/* الثابت: رقم كل عقدة = مجموع أبنائها + هي إن كانت عملاً معدوداً */
function sums(T) {
  for (const n of walk(T.forest.roots)) for (const k of ['n', 'late']) {
    assert.equal(n.tally[k], n.children.reduce((a, c) => a + c.tally[k], 0) + (n.own?.[k] || 0), `${n.key} · ${k}`);
  }
}

test('الترتيب: الكيانات ثم مجالسها (تأسيسي، تنفيذي، أمناء) ثم المحفظة فالمفهوم فالعمل', () => {
  const T = tree(seed());
  assert.deepEqual(T.forest.roots.map(r => r.key), ['o:org_m', 'o:org_c', 'o:org_a', 'o:org_q']);
  assert.deepEqual(kids(T, 'o:org_m'), ['cn:c_m_founding', 'cn:c_m_exec', 'cn:c_m_trustees']);
  assert.deepEqual(kids(T, 'cn:c_m_exec'), ['pf:pf_m_exec']);
  assert.ok(kids(T, 'pf:pf_m_exec').includes('c:k_m_exec'));
  assert.equal(T.forest.nodes.get('w:w_m_exec_ok').parent.key, 'c:k_m_exec');
  assert.equal(T.forest.nodes.get('w:w_m_exec_ok').level, 5);
});

test('مجموع الأبناء = الأب في كل مستوى، والجذر = رأس الصفحة = صفوف «الكيانات»، لكل مستوى وبكل صلاحية', () => {
  const full = seed(f => {
    f.projects.push({ id: 'w_done', name: 'منجز', parent_id: 'k_m_exec', is_active: true, status: 'completed' },
      { id: 'w_child', name: 'فرع منتج', parent_item_id: 'w_m_founding_late', is_active: true, status: 'active' });
    f.portfolios.push({ id: 'pf_m_x', name_ar: 'محفظة أخرى', council_id: 'c_m_exec', kind: 'growth', sort_order: 90 });
  });
  const T = tree(full); sums(T);
  const head = verdictTally(T.store, worksAtLevel(T.store, { orgId: null, brandId: null }, ALL), TODAY);
  assert.deepEqual([T.forest.tally.n, T.forest.tally.late], [head.n, head.late]);
  const cm = contextCards(T.store, T.B), cards = homeCards(full, { ctx: T.B.ctx }).filter(c => !c.noOrg).map(card => entityCardModel({ card, m: { counts: {}, works: 0 } }));
  const E = entitiesBoard({ ctx: T.B.ctx, cards: cm.all, entityCards: cards, linkedByCouncil: T.B.linkedBy, isOwner: true, level: {} });
  for (const r of E.rows) {
    const n = T.forest.nodes.get('o:' + r.id);
    assert.equal(n.tally.n, r.councils.reduce((a, c) => a + (c.works || 0), 0), r.name);
    assert.equal(n.tally.late, r.councils.reduce((a, c) => a + (c.late || 0), 0), r.name);
    for (const c of r.councils) {
      const cn = T.forest.nodes.get('cn:' + c.id);
      assert.deepEqual([cn.tally.n, cn.tally.late], [c.works, c.late], c.name);
      assert.deepEqual([T.seats.get(c.id).confirmed, T.seats.get(c.id).total], [c.seats.confirmed, c.seats.total]);
    }
    const O = tree(full, { level: { orgId: r.id, brandId: null } }); sums(O);
    assert.deepEqual([O.forest.tally.n, O.forest.tally.late], [n.tally.n, n.tally.late], 'صفحة الكيان = صفه في الشجرة الكاملة');
    assert.deepEqual(O.forest.roots.map(x => x.type), ['council', 'council', 'council'], 'صفحة الكيان تبدأ بمجالسه');
  }
});

test('الباهت: المنجز وخارج الفترة أو الوسوم يُسرد بسببه ولا يُعدّ', () => {
  const full = seed(f => { f.projects.push({ id: 'w_done', name: 'منجز', parent_id: 'k_m_exec', is_active: true, status: 'completed' }); });
  const out = new Set(['w_m_exec_late']);
  setActiveFilter(Object.assign((w) => !out.has(w.id), { ctx: { per: '', tags: {} } }));
  try {
    const T = tree(full); sums(T);
    assert.equal(T.dimOf(T.forest.nodes.get('w:w_done')), 'done');
    assert.equal(T.dimOf(T.forest.nodes.get('w:w_m_exec_late')), 'out');
    assert.equal(T.dimOf(T.forest.nodes.get('w:w_m_exec_ok')), '');
    assert.equal(T.forest.tally.n, 36);
    assert.equal(T.forest.nodes.get('cn:c_m_exec').tally.late, 0);
  } finally { setActiveFilter(null); }
});

test('كل عمل مرئي في موضع واحد: «على المجلس مباشرة»، و«بلا كيان»، و«بلا مجلس» آخراً، ولا يسقط عمل', () => {
  const full = seed(f => {
    f.councils.push({ id: 'c_free', name_ar: 'مجلس عام', kind: 'exec', is_active: true, status: 'active', sort_order: 99 });
    f.concepts.push({ id: 'k_loose', name: 'سائب', council_id: 'c_c_exec', is_active: true });
    f.projects.push({ id: 'w_loose', name: 'بلا محفظة', parent_id: 'k_loose', is_active: true, status: 'active' },
      { id: 'w_free', name: 'عمل المجلس العام', council_id: 'c_free', is_active: true, status: 'active' },
      { id: 'w_nowhere', name: 'بلا مجلس', is_active: true, status: 'active' },
      { id: 'w_brand', name: 'بلا مجلس ببراند', brand_id: 'br_ahl', is_active: true, status: 'active' });
  });
  const T = tree(full); sums(T);
  const listed = [...walk(T.forest.roots)].filter(isWorkNode).map(n => n.id);
  assert.equal(new Set(listed).size, listed.length, 'لا تكرار');
  assert.equal(listed.length, 41);
  assert.equal(T.forest.tally.n, 41);
  assert.equal(T.forest.nodes.get('w:w_loose').parent.parent.key, 'direct:c_c_exec');
  assert.equal(T.forest.roots.at(-1).key, 'o:_none');
  assert.equal(T.forest.nodes.get('w:w_free').parent.key, 'direct:c_free');
  assert.equal(T.forest.nodes.get('w:w_nowhere').parent.key, 'nc:_none');
  assert.equal(T.forest.nodes.get('w:w_brand').parent.key, 'nc:org_a', 'البراند يدل على كيانه');
  assert.equal(tree(full, { level: { orgId: 'org_a', brandId: null } }).forest.nodes.get('w:w_brand').parent.key, 'nc:');
  /* منصة بلا كيانات: الجذور مجالس */
  const P = tree(full, { store: storeOf(full, { orgsEnabled: false }) }); sums(P);
  assert.ok(P.forest.roots.every(r => ['council', 'nocouncil'].includes(r.type)));
  assert.equal(P.forest.tally.n, 41);
});

test('🔗 المرتبط في موطنه معدوداً «يخدم»، وفي مكان خدمته بلا عدّ باسم كيانه؛ والمحجوب لا يُسمّى', () => {
  const full = seed(f => { f.item_links.push({ id: 'lk4', item_id: 'w_a_exec_late', target_kind: 'council', target_id: 'c_m_exec', target_council_id: 'c_m_exec', role: 'serves' },
    { id: 'lk5', item_id: 'w_a_exec_risk', target_kind: 'concept', target_id: 'k_m_exec', target_council_id: 'c_m_exec', role: 'depends' },
    { id: 'lk6', item_id: 'w_m_exec_ok', target_kind: 'portfolio', target_id: 'pf_m_exec', target_council_id: 'c_m_exec', role: 'serves' }); });
  const T = tree(full); sums(T);
  assert.ok(!T.forest.nodes.has('l:pf:pf_m_exec:w_m_exec_ok'), 'المرتبط بمحفظته نفسها يُعرض في موطنه وحده');
  assert.deepEqual(kids(T, 'pf:pf_m_exec').at(-1), 'l:pf:pf_m_exec:w_a_exec_ok');
  assert.ok(kids(T, 'c:k_m_exec').includes('l:c:k_m_exec:w_a_exec_risk'));
  assert.deepEqual(kids(T, 'direct:c_m_exec'), ['l:direct:c_m_exec:w_a_exec_late']);
  assert.equal(T.forest.nodes.get('cn:c_m_exec').tally.n, 4, 'المرتبط لا يزيد العدّ');
  /* رابط إلى مجلسه نفسه: لا موضع ثانٍ ولا مجموعة «على المجلس مباشرة» فارغة */
  const own = tree(seed(f => { f.item_links.push({ id: 'lk7', item_id: 'w_a_exec_late', target_kind: 'council', target_id: 'c_a_exec', target_council_id: 'c_a_exec', role: 'serves' }); }));
  assert.ok(![...walk(own.forest.roots)].some(n => n.type === 'direct' && !n.children.length), 'لا مجموعة فارغة');
  assert.deepEqual(T.serves(T.forest.nodes.get('w:w_a_exec_ok')).map(x => [x.role, x.name, x.org]), [['يخدم', 'محفظة النمو — منظومة', 'منظومة']]);
  assert.equal(T.homeOrg(full.projects.concat(full.products).find(w => w.id === 'w_a_exec_ok')), 'الأهلية للأيتام');
  /* مستخدم يرى منظومة وحدها: البيانات لا تحمل مجالس الأهلية (كما في RLS)، فلا أثر لاسمها في الشجرة */
  const cut = seed(f => { f.councils = f.councils.filter(c => c.org_id === 'org_m'); });
  const L = tree(cut, { store: storeOf(cut, { auth: { isOwner: false, councilRows: [{ council_id: 'c_m_exec' }] } }) });
  assert.deepEqual(L.forest.roots.map(r => r.key).filter(k => k !== 'o:_none'), ['o:org_m']);
  const text = [...walk(L.forest.roots)].filter(n => n.type === 'linked').length;
  assert.equal(text, 0);
  assert.ok(![...walk(L.forest.roots)].some(n => /الأهلية|ملكة|CMO/.test(n.name) && n.type === 'org'));
});

/* كان الاختبار يثبت أن «الشجرة» وحدها كيانات ومجالس بلا أعمال؛ والقرار: ما كان لصاحبها في الشجرة القديمة يبقى له، لا أقل ولا أكثر */
test('«الشجرة» وحدها: المحافظ والأعمال والأرقام كما كانت، في كل مستوى، ولا تتسع الصلاحية خارج الشجرة', () => {
  const full = seed(f => { f.projects[0].brand_id = 'br_ahl'; }), rows = (T) => [...walk(T.forest.roots)].map(n => [n.key, n.tally.n, n.tally.late]);
  for (const level of [{ orgId: null, brandId: null }, { orgId: 'org_m', brandId: null }, { orgId: null, brandId: 'br_ahl' }]) {
    const mine = tree(full, { level, access: NO_PF }), all = tree(full, { level });
    assert.ok(all.forest.tally.n > 0);
    assert.deepEqual(rows(mine), rows(all));
    assert.deepEqual([mine.B.seePf, mine.B.works.length], [false, 0], 'سياق الصفحة نفسه بلا أعمال');
  }
});

test('بلا مجلس معروض: أول كيان حي للبراند ولو بالارتباط وحده، والمجلس المؤرشف ← «بلا كيان»، كصفوف «الكيانات»', () => {
  const at = (edit) => { const T = tree(seed(edit)); sums(T); const n = T.forest.nodes.get('w:w_x'); assert.ok(n); return n.parent.key; };
  const work = (f, more) => f.projects.push({ id: 'w_x', name: 'سائب', is_active: true, status: 'active', ...more });
  const brand = (f, org) => { f.brands.push({ id: 'bx', name_ar: 'براند', org_id: org }); f.brand_orgs = [{ brand_id: 'bx', org_id: 'org_m' }]; work(f, { brand_id: 'bx' }); };
  assert.equal(at(f => brand(f, null)), 'nc:org_m');
  assert.equal(at(f => { f.orgs.push({ id: 'org_old', name_ar: 'قديم', archived_at: '2026-01-01', status: 'archived' }); brand(f, 'org_old'); }), 'nc:org_m');
  assert.equal(at(f => brand(f, 'org_c')), 'nc:org_c', 'الأساس أولاً ومرة واحدة');
  assert.equal(at(f => { f.councils.find(c => c.id === 'c_m_trustees').archived_at = '2026-01-01'; work(f, { parent_item_id: 'w_m_trustees_late' }); }), 'nc:_none');
});

test('حكم المكان جملة المنصة الواحدة: متأخر قليل برتقالي، وكله موقوف «موقوف»، والكيان من بطاقته', () => {
  const full = seed(f => {
    for (let i = 0; i < 4; i++) f.projects.push({ id: 'w_n' + i, name: 'إضافي', parent_id: 'k_m_exec', is_active: true, status: 'active' });
    f.councils.push({ id: 'c_p', name_ar: 'مجلس الموقوف', org_id: null, is_active: true }); f.portfolios.push({ id: 'pf_p', name_ar: 'محفظة', council_id: 'c_p' });
    f.projects.push({ id: 'w_p', name: 'موقوف', portfolio_override_id: 'pf_p', is_active: true, status: 'paused' });
  });
  const T = tree(full), at = (k) => T.verdictAt(T.forest.nodes.get(k));
  assert.equal(at('cn:c_m_exec').tone, 'amber'); assert.match(at('cn:c_m_exec').text, /^على المسار، مع عمل واحد متأخر/);
  assert.equal(at('cn:c_q_exec').tone, 'red');
  for (const k of ['cn:c_p', 'pf:pf_p', 'o:_none']) { assert.equal(at(k).tone, 'muted'); assert.match(at(k).text, /^موقوف/); }
  const C = tree(full, { orgVerdicts: () => new Map([['org_m', { tone: 'amber', head: 'على المسار', text: 'منظومة على المسار، مع بندين يحتاجان انتباهك', short: 'على المسار، مع بندين يحتاجان انتباهك' }]]) });   /* short من execVerdict نفسه، لا قص الاسم من النص */
  assert.deepEqual(C.verdictAt(C.forest.nodes.get('o:org_m')), { tone: 'amber', text: 'على المسار، مع بندين يحتاجان انتباهك' });
});

test('البراند: أعماله وحدها، والأماكن الخالية منها تغيب؛ ومواضعه تُعدّ', () => {
  const full = seed(f => { for (const id of ['w_a_exec_ok', 'w_a_exec_late', 'w_c_exec_ok']) { const w = f.projects.concat(f.products).find(x => x.id === id); w.brand_id = 'br_ahl'; } });
  const T = tree(full, { level: { orgId: null, brandId: 'br_ahl' } }); sums(T);
  assert.equal(T.forest.tally.n, 3);
  /* منظومة بلا أعمال للبراند، وتبقى لأن عملاً منه يخدم محفظة فيها؛ وأعمال غيره المرتبطة لا تُذكر */
  assert.deepEqual(T.forest.roots.map(r => [r.key, r.tally.n]), [['o:org_m', 0], ['o:org_c', 1], ['o:org_a', 2]]);
  assert.deepEqual([...walk(T.forest.roots)].filter(n => n.type === 'linked').map(n => n.id), ['w_a_exec_ok']);
  assert.deepEqual(kids(T, 'o:org_a'), ['cn:c_a_exec']);
  const sp = brandSpread(tree(full).forest).get('br_ahl');
  assert.deepEqual([sp.keys.size, sp.councils.size], [3, 2]);
});

test('«يشمل المؤرشف»: يضيفها باهتة في موضعها ولا يغيّر رقماً', () => {
  const full = seed(f => {
    f.portfolios.push({ id: 'pf_old', name_ar: 'محفظة قديمة', council_id: 'c_m_exec', kind: 'growth', archived_at: '2026-01-01T00:00:00Z', status: 'archived' });
    f.concepts.push({ id: 'k_old', name: 'مفهوم قديم', portfolio_id: 'pf_old', council_id: 'c_m_exec', is_active: true, archived_at: '2026-01-01T00:00:00Z', status: 'archived' });
    f.projects.push({ id: 'w_old', name: 'عمل قديم', parent_id: 'k_old', is_active: true, status: 'archived', archived_at: '2026-01-01T00:00:00Z' });
    f.councils.push({ id: 'c_old', name_ar: 'مجلس قديم', org_id: 'org_m', kind: 'exec', status: 'archived', archived_at: '2026-01-01T00:00:00Z' });
  });
  const off = tree(full), on = tree(full, { archived: true }); sums(on);
  assert.ok(!off.forest.nodes.has('w:w_old') && !off.forest.nodes.has('cn:c_old'));
  assert.equal(on.forest.nodes.get('w:w_old').parent.key, 'c:k_old');
  assert.equal(on.forest.nodes.get('c:k_old').parent.key, 'pf:pf_old');
  assert.equal(on.dimOf(on.forest.nodes.get('w:w_old')), 'archived');
  assert.ok(on.forest.nodes.get('cn:c_old').archived);
  assert.deepEqual(on.forest.tally, off.forest.tally);
});

test('البحث والتصفية: المطابق بآبائه وما تحته، والآباء تُفتح، والعدّ لما طابق', () => {
  const full = seed(f => { f.projects.find(p => p.id === 'w_q_exec_ok') && (f.projects.find(p => p.id === 'w_q_exec_ok').entity_id = 'e1'); });
  const T = tree(full), F = T.forest;
  assert.equal(narrow(F, {}).keep, null);
  const q = narrow(F, { q: 'مفهوم النمو — ملكه' });   /* يتسامح مع التاء المربوطة */
  assert.deepEqual([...q.hits], ['c:k_q_exec']);
  assert.ok(q.keep.has('o:org_q') && q.keep.has('w:w_q_exec_ok') && !q.keep.has('o:org_m'));
  assert.ok(q.open.has('pf:pf_q_exec') && !q.open.has('c:k_q_exec'));
  assert.equal(q.works, 3);
  const late = narrow(F, { late: true }, { verdict: T.verdict });
  assert.equal(late.works, F.tally.late);
  assert.ok(![...late.keep].some(k => /_(ok|risk)$/.test(k)));
  assert.equal(narrow(F, { c: ['c_m_exec'], late: true }, { verdict: T.verdict }).works, 1);
  assert.equal(narrow(F, { pf: ['pf_m_exec'] }).works, 4);
  assert.equal(narrow(F, { v: ['late'] }, { verdict: T.verdict }).works, F.tally.late, 'vs من رابط قديم: الأحكام المذكورة');
  assert.equal(narrow(F, { v: ['noplan'] }, { verdict: T.verdict }).works, F.tally.noplan);
  assert.equal(narrow(F, { q: 'لا شيء كهذا' }).keep.size, 0);
  /* المرتبط يغيب مع «المتأخر»: موطنه يقوله */
  assert.ok(![...late.keep].some(k => k.startsWith('l:')));
});

test('الجهة: على العمل أو على ما فوقه من الأعمال، كفلتر بقية الصفحات', () => {
  const T = tree(seed(f => { f.products.find(x => x.id === 'w_m_founding_late').entity_id = 'e1';
    f.projects.push({ id: 'w_kid', name: 'فرع', parent_item_id: 'w_m_founding_late', entity_id: 'e2', is_active: true, status: 'active' }); }));
  const by = (e) => narrow(T.forest, { e: [e] }, { entity: T.entityOf }).works;
  assert.deepEqual([by('e1'), by('e2'), by('e3')], [2, 1, 0]);
});

test('وسم في السياق: ما لا عمل معدوداً تحته يُخفى بعدده، ويبقى ما وُجد بالبحث بآبائه', () => {
  const full = seed();
  setActiveFilter(Object.assign((w) => String(w.id).startsWith('w_m_exec'), { ctx: { per: '', tags: { c: ['c_m_exec'] } } }));
  try {
    const F = tree(full).forest, E = emptyPlaces(F), left = [...walk(F.roots)].filter(n => !E.hide.has(n.key));
    assert.ok(left.length && left.every(n => n.tally?.n || isWorkNode(n) || n.type === 'linked'));
    assert.deepEqual(F.roots.filter(n => !E.hide.has(n.key)).map(n => n.key), ['o:org_m']);
    assert.equal(E.count, [...E.hide].filter(k => /^(o|cn|pf|c):/.test(k)).length);
    const K = emptyPlaces(F, ['cn:c_q_exec']); assert.ok(!K.hide.has('cn:c_q_exec') && !K.hide.has('o:org_q') && K.hide.has('cn:c_q_trustees'));
    /* مع بحث الشجرة: لا يُعدّ مخفياً إلا ما طابق البحث نفسه؛ وما لا مخفي فيه صفر */
    const found = narrow(F, { q: 'النمو' }), W = emptyPlaces(F, [], found.keep);
    assert.ok(W.count && W.count < E.count && [...W.hide].every(k => found.keep.has(k)));
    assert.equal(emptyPlaces(F, [], narrow(F, { q: 'النمو المستقر (منظومة)' }).keep).count, 0);
  } finally { setActiveFilter(null); }
});

/* «أسوأ حكم» (worstOf) أُزيل: كان متأخر واحد يحمّر الكيان كله خلاف حكمه في «الكيانات»؛ وحكم المكان مختبر أعلاه */
test('الروابط المباشرة', () => {
  assert.equal(keyOfAt('council:c1'), 'cn:c1'); assert.equal(keyOfAt('item:a:b'), 'w:a:b'); assert.equal(keyOfAt('none'), 'o:_none'); assert.equal(keyOfAt('zzz:1'), '');
  for (const k of ['o:x', 'cn:x', 'pf:x', 'c:x', 'w:x', 'o:_none']) assert.equal(keyOfAt(atOfKey(k)), k);
  assert.equal(treeHref('o1', { at: 'council:c' }), '#org?o=o1&f_o=o1&tab=tree&at=council%3Ac');
  assert.equal(treeHref(), '#councils?gv=tree&f_o=');
});
