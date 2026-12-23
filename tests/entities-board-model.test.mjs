/* «الكيانات»: صفوف الكيانات بمجالسها ومحافظها — node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oneSourceSeed } from './fixtures/one-source-seed.mjs';
import { boardContext, contextCards } from '../js/components/board-context.js';
import { entitiesBoard } from '../js/entities-board-model.js';
import { portfolioGroups } from '../js/portfolio-list-model.js';
import { homeCards } from '../js/home-model.js';
import { entityCardModel } from '../js/entity-grid-model.js';
import { councilLink } from '../js/council-card-model.js';
import { NO_ORG } from '../js/entity-group-model.js';
import { lifeOf } from '../js/lifecycle-model.js';
import { riyadhToday } from '../js/dates.js';
import { worksAtLevel, worksInCouncils, verdictTally } from '../js/health-model.js';
import { resolveLevel } from '../js/level-model.js';

const TODAY = riyadhToday();
const FEATURES = { orgs: true, councilSeats: true, councilReqs: true, links: true, itemLinks: true };
const seed = (edit = () => {}) => { const f = oneSourceSeed(TODAY); f.features = { ...FEATURES }; f.council_seats = []; f.council_reqs = []; f.council_orgs = []; edit(f); return f; };
const storeOf = (full) => ({ full, councils: full.councils.filter(c => !c.deleted_at), orgs: full.orgs, orgsEnabled: true, councilKinds: [], portfolioKinds: [], canWrite: true, life: lifeOf(full) });
const ALL = { canSee: () => true }, NO_PF = { canSee: (k) => k !== 'portfolios' };
function board(full, { level = {}, access = ALL, isOwner = true, whole = true } = {}) {
  const store = storeOf(full), B = boardContext(store, { level, access, whole });
  const cm = contextCards(store, B);
  const entityCards = homeCards(full, { ctx: B.ctx }).filter(c => !c.noOrg).map(card => entityCardModel({ card, m: { counts: {}, works: 0 } }));
  return { B, store, ...entitiesBoard({ ctx: B.ctx, cards: cm.all, entityCards, linkedByCouncil: B.linkedBy, seePf: B.seePf, seeTree: B.seeTree, isOwner, level }) };
}
const rowOf = (b, id) => b.rows.find(r => r.id === id);

test('كل كيان بمجالسه بالترتيب الثابت، ومحافظه الثلاث، وأعمالها = أعمال الكيان والمنظومة', () => {
  const full = seed(), b = board(full);
  assert.deepEqual(b.rows.map(r => r.id), ['org_m', 'org_c', 'org_a', 'org_q']);
  for (const r of b.rows) {
    assert.deepEqual(r.councils.map(c => c.slot), ['founding', 'exec', 'trustees']);
    assert.deepEqual(r.portfolios.map(p => p.kind), ['founding', 'growth', 'vision']);
    const T = verdictTally(b.store, worksAtLevel(b.store, { orgId: r.id }, ALL));
    assert.equal(r.portfolios.reduce((a, p) => a + p.works, 0) + r.outside, T.n, r.name);
    assert.equal(r.councils.reduce((a, c) => a + c.works, 0), T.n);
    assert.equal(r.portfolios.reduce((a, p) => a + p.late, 0), T.late);
    assert.equal(r.councils.reduce((a, c) => a + c.late, 0), T.late);
  }
  assert.equal(b.elsewhere, 0);
});

test('الموقوف يُعدّ عملاً ولا يُعدّ متأخراً، والمرتبط يُذكر ولا يُعدّ', () => {
  const b = board(seed()), g = rowOf(b, 'org_m').portfolios.find(p => p.kind === 'growth');
  assert.deepEqual([g.works, g.late, g.linked], [4, 1, 1]);
});

test('اسم المجلس يُذكر حين يزيد على الكيان والنوع أو حين يلزم للتفريق، والنوع المخصص في «أخرى»', () => {
  const full = seed(f => { f.councils.push({ id: 'x1', name_ar: 'التنفيذي الثاني', org_id: 'org_m', kind: 'exec', is_active: true }, { id: 'x2', name_ar: 'لجنة المراجعة', org_id: 'org_m', kind: 'audit', is_active: true }); f.council_kinds = [{ id: 'audit', label_ar: 'مراجعة' }]; });
  const r = rowOf(board(full), 'org_m');
  assert.deepEqual(r.councils.map(c => c.slot), ['founding', 'exec', 'exec', 'trustees', '_other']);
  assert.deepEqual(r.councils.filter(c => c.slot === 'exec').map(c => c.showName), [false, true], 'العام بلا اسم والمميّز باسمه');
  const twin = seed(f => f.councils.push({ id: 'x3', name_ar: 'المجلس التنفيذي', org_id: 'org_m', kind: 'exec', is_active: true }));
  assert.ok(rowOf(board(twin), 'org_m').councils.filter(c => c.slot === 'exec').every(c => c.showName), 'عامّان: كلاهما باسمه');
  assert.equal(r.councils[0].showName, false);   /* «المجلس التأسيسي — منظومة» لا يزيد على «تأسيسي» */
  assert.equal(r.councils.at(-1).label, 'مراجعة');
});

test('النوع الغائب يُذكر للمالك وحده', () => {
  const full = seed(f => { f.councils.find(c => c.id === 'c_a_trustees').deleted_at = TODAY; });
  assert.ok(rowOf(board(full), 'org_a').councils.some(c => c.slot === 'trustees' && c.missing));
  assert.ok(!rowOf(board(full, { isOwner: false }), 'org_a').councils.some(c => c.missing));
});

test('المتطلبات: غير المنشأة ليست 0/0، وأول ناقص هو المتأخر', () => {
  const full = seed(f => { f.council_reqs = [{ id: 'r1', council_id: 'c_m_exec', title: 'الميثاق', status: 'pending', sort_order: 1 }, { id: 'r2', council_id: 'c_m_exec', title: 'خطة السنة', status: 'pending', due_on: '2020-01-01', sort_order: 2 }]; });
  const cs = rowOf(board(full), 'org_m').councils;
  assert.equal(cs.find(c => c.slot === 'founding').reqs.seeded, false);
  const e = cs.find(c => c.slot === 'exec').reqs;
  assert.deepEqual([e.seeded, e.first, e.firstLate], [true, 'خطة السنة', true]);
});

test('«بلا كيان» آخراً بمجالسه ومحافظه، ويغيب حين يفرغ', () => {
  assert.ok(!board(seed()).rows.some(r => r.noOrg));
  const full = seed(f => { f.councils.find(c => c.id === 'c_q_exec').org_id = null; });
  const b = board(full), last = b.rows.at(-1);
  assert.deepEqual([last.id, last.noOrg, last.councils.length, last.portfolios.length], [NO_ORG, true, 1, 1]);
  assert.ok(!last.councils.some(c => c.missing));
  assert.equal(b.rows.reduce((a, r) => a + r.portfolios.reduce((x, p) => x + p.works, 0) + r.outside, 0), 37);
});

test('عمل بلا محفظة: «خارج المحافظ» يكمل عدد الكيان باسمه', () => {
  const full = seed(f => { f.concepts.push({ id: 'k_loose', name: 'سائب', council_id: 'c_m_exec', is_active: true }); f.projects.push({ id: 'w_loose', name: 'مشروع سائب', parent_id: 'k_loose', is_active: true, status: 'active' }); });
  const r = rowOf(board(full), 'org_m');
  assert.deepEqual([r.outside, r.outsideList[0].id], [1, 'w_loose']);
  const G = portfolioGroups(boardContext(storeOf(full), { access: ALL }).ctx);
  assert.deepEqual([G.outside, G.total], [1, 38]);
});

test('البراند في القمة: أعماله وحدها، والمقاعد للمجلس كله، وما في كيان آخر يُقال', () => {
  const full = seed(f => { for (const id of ['w_a_exec_late', 'w_a_exec_risk', 'w_m_exec_ok']) for (const t of ['products', 'projects']) { const w = f[t].find(x => x.id === id); if (w) w.brand_id = 'br_ahl'; } });
  const store = storeOf(full), level = { orgId: null, brandId: 'br_ahl' }, B = boardContext(store, { level, access: ALL, whole: true });
  const entityCards = [entityCardModel({ card: homeCards(full, { ctx: B.ctx }).find(c => c.id === 'org_a'), m: { counts: {}, works: 0 } })];
  const b = entitiesBoard({ ctx: B.ctx, cards: contextCards(store, B).all, entityCards, seePf: true, isOwner: true, level });
  const r = rowOf(b, 'org_a');
  assert.deepEqual(r.portfolios.map(p => p.works), [0, 2, 0]);
  assert.equal(r.councils.length, 3);
  assert.equal(r.councils[0].seats.total, 6);
  assert.equal(b.elsewhere, 1);
});

test('عدد البراندات للكيان نفسه، والمرتبطة به وحدها على حدة', () => {
  const full = seed(f => { f.brands.push({ id: 'br_x', name: 'براند ملكة', org_id: 'org_m', is_active: true }); f.brand_orgs = [...(f.brand_orgs || []), { id: 'bo_x', brand_id: 'br_x', org_id: 'org_a' }]; });
  const b = board(full), a = rowOf(b, 'org_a'), m = rowOf(b, 'org_m');
  assert.deepEqual([a.brands, a.linkedBrands], [full.brands.filter(x => x.org_id === 'org_a').length, 1]);
  assert.deepEqual([m.brands, m.linkedBrands], [full.brands.filter(x => x.org_id === 'org_m').length, 0]);
});

test('بلا «المحافظ»: لا محافظ ولا أرقام أعمال (لا صفر يحل محل المحجوب)', () => {
  const b = board(seed(), { access: NO_PF, isOwner: false });
  for (const r of b.rows) { assert.deepEqual([r.portfolios.length, r.outside, r.shared], [0, 0, 0]); assert.ok(r.councils.every(c => c.works === null && c.late === null)); }
});

test('مجموع قرارات البطاقات = قرارات الأعمال في رأس الصفحة، ومنها قرار على منتج', () => {
  const full = seed(f => { f.products[0].orbit_decision = 'اعتماد'; f.projects[0].orbit_decision = 'تمويل'; f.projects.at(-1).orbit_decision = 'إيقاف'; });
  const store = storeOf(full), B = boardContext(store, { access: ALL });
  assert.equal(contextCards(store, B).all.reduce((a, c) => a + c.pending, 0), 3);
});

test('نوع المجلس «تأسيسي» وإن خزّنته البذرة «تأسيس»، والمحفظة «تأسيس»؛ وتسمية المالك تبقى', () => {
  const run = (label) => { const full = seed(), store = { ...storeOf(full), councilKinds: [{ id: 'founding', label_ar: label, sort_order: 1 }] }, B = boardContext(store, { access: ALL, whole: true });
    const cm = contextCards(store, B), r = entitiesBoard({ ctx: B.ctx, cards: cm.all, entityCards: homeCards(full, { ctx: B.ctx }).filter(c => !c.noOrg).map(card => entityCardModel({ card, m: { counts: {}, works: 0 } })), isOwner: true }).rows[0];
    return [r.councils[0].label, r.portfolios[0].label]; };
  assert.deepEqual(run('تأسيس'), ['تأسيسي', 'تأسيس']);
  assert.deepEqual(run('مجلس البناء'), ['مجلس البناء', 'تأسيس']);
});

test('براند في القمة: رابط كل رقم يحمل مستواه، وما يخص الكيان كله لا يُذكر بجواره', () => {
  const full = seed(f => {
    f.brands.push({ id: 'b1', name: 'براند', org_id: 'org_m', is_active: true }); f.brand_orgs = [{ id: 'bo', brand_id: 'b1', org_id: 'org_a' }];
    for (const id of ['w_a_exec_late', 'w_m_exec_ok', 'w_c_exec_ok']) for (const t of ['products', 'projects']) { const w = f[t].find(x => x.id === id); if (w) w.brand_id = 'b1'; }
    f.council_orgs = [{ id: 'co', council_id: 'c_m_exec', org_id: 'org_a', role: 'oversight' }];
  });
  const a = rowOf(board(full, { level: { orgId: null, brandId: 'b1' } }), 'org_a'), P = (h) => Object.fromEntries(new URLSearchParams(h.split('?')[1]));
  assert.deepEqual(P(a.councils.find(c => c.slot === 'exec').href), { id: 'c_a_exec', f_o: 'org_a', f_b: 'b1' });
  const g = a.portfolios.find(p => p.kind === 'growth');
  assert.deepEqual([g.works, P(g.href)], [1, { o: 'org_a', f_o: 'org_a', f_b: 'b1', tab: 'portfolios', k: 'growth' }]);
  assert.deepEqual([a.brands, a.linkedBrands, a.shared, a.associated], [0, 0, 0, 0]);
  const whole = rowOf(board(full), 'org_a');
  assert.deepEqual([whole.linkedBrands, whole.associated], [1, 1]);
  assert.match(whole.portfolios.find(p => p.kind === 'growth').href, /^#portfolio\?pf=pf_a_exec$/);
  /* مجلس خارج كيانات البراند، أو بلا عمل منه: صفحته بالبراند في القمة، بلا وسم مجلس يبقى بعد المغادرة */
  assert.deepEqual(P(councilLink(full, 'c_c_exec', { brandId: 'b1' }, 'works')), { id: 'c_c_exec', sec: 'works', f_o: '', f_b: 'b1' });
  assert.deepEqual(P(councilLink(full, 'c_m_founding', { brandId: 'b1' })), { id: 'c_m_founding', f_o: '', f_b: 'b1' });
});

test('رقم أعمال كل مجلس ببراند = ما تعدّه صفحته من الرابط نفسه: المشترك والغريب والصفر وبراند المجلس', () => {
  const full = seed(f => {
    f.brands.push({ id: 'b1', name: 'براند', org_id: 'org_m', is_active: true }, { id: 'b2', name: 'براند المجلس', org_id: 'org_m', is_active: true }); f.brand_orgs = [{ id: 'bo', brand_id: 'b1', org_id: 'org_a' }];
    for (const id of ['w_a_exec_late', 'w_m_exec_ok', 'w_c_exec_ok', 'w_m_trustees_ok']) for (const t of ['products', 'projects']) { const w = f[t].find(x => x.id === id); if (w) w.brand_id = 'b1'; }
    f.councils.find(c => c.id === 'c_m_trustees').brand_id = 'b2';
  });
  const seen = {};
  for (const at of [{ orgId: null, brandId: 'b1' }, { orgId: 'org_m', brandId: 'b1' }]) for (const r of board(full, { level: at }).rows) for (const c of r.councils.filter(c => c.id)) {
    const level = resolveLevel('council', Object.fromEntries(new URLSearchParams(c.href.split('?')[1])), full);
    assert.equal(level.brandId, 'b1', c.id + ': البراند باقٍ');
    assert.equal(worksInCouncils({ full }, [c.id], { level }).length, c.works, c.id);
    seen[c.id] = c.works;
  }
  assert.deepEqual([seen.c_m_founding, seen.c_m_exec, seen.c_m_trustees, seen.c_a_exec, seen.c_c_exec], [0, 1, 1, 1, 1]);
  /* والبراند المحفوظ (لا المكتوب في الرابط) لا يتبع مجلساً خارج نطاقه */
  assert.equal(resolveLevel('council', { id: 'c_m_founding', f_b: 'b1' }, full).brandId, null);
});

test('🔗 المشترك يشمل المغلق كما في المجالس وصفحته، ومجلس كيان مؤرشف لا يُذكر مرتبطاً', () => {
  const full = seed(f => { for (const t of ['products', 'projects']) { const w = f[t].find(x => x.id === 'w_a_exec_ok'); if (w) w.closed_at = '2026-12-01T00:00:00Z'; }
    f.council_orgs = [{ id: 'co', council_id: 'c_q_exec', org_id: 'org_a', role: 'oversight' }]; });
  const m = rowOf(board(full), 'org_m');
  assert.equal(m.shared, 2);
  assert.equal(m.councils.reduce((a, c) => a + c.linked, 0), 2);
  assert.equal(m.portfolios.reduce((a, p) => a + p.linked, 0), 2);
  assert.equal(rowOf(board(full), 'org_a').associated, 1);
  Object.assign(full.orgs.find(o => o.id === 'org_q'), { status: 'archived', archived_at: '2026-12-01' });
  assert.equal(rowOf(board(full), 'org_a').associated, 0);
});

test('محافظ مختارة في الرابط: القائمة والعدد لها وحدها، بلا «بلا محفظة»', () => {
  const full = seed(), B = boardContext(storeOf(full), { level: { orgId: 'org_m', brandId: null }, access: ALL, councils: full.councils.filter(c => c.id === 'c_m_exec') });
  const G = portfolioGroups(B.ctx, { orgId: 'org_m', pfs: new Set(['pf_m_exec']) });
  assert.deepEqual([G.n, G.all, G.outside, G.total], [1, 1, 0, 4]);
});
