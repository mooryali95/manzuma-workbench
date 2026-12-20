/* R4 «الكيانات والتفصيل»: شبكة الكيان، «أنشأ / أنشأه»، نطاق البراند، ونموذج الدرج — نماذج نقية */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entityGrid, cellWorks, cellTone, entityCardModel, GRID_ROWS, cellKey } from '../js/entity-grid-model.js';
import { createdRelations, createdLines, createdEdges } from '../js/created-by-model.js';
import { applyLevel, urlLevel, resolveLevel, levelRouteParams, levelTrail, TOP } from '../js/level-model.js';
import { visibleWorks } from '../js/visible-works.js';
import { parseDr, drValue, withDr, opsHref, worksOfKind, worksOfPortfolio } from '../js/drill-model.js';
import { redirectHash, LEAD_REDIRECTS, REDIRECTS } from '../js/route-redirects.js';
import { navForMode, leadNavKeyOf, tabHref, isOpsOnlyRoute, govTabs, TABS } from '../js/nav-model.js';

const C = (id, org, brand = null) => ({ id, name_ar: 'مجلس ' + id, org_id: org, brand_id: brand, is_active: true, sort_order: Number(id.replace(/\D/g, '')) || 0 });
const PF = (id, council, kind) => ({ id, name_ar: 'محفظة ' + id, council_id: council, kind });
const K = (id, pf, council) => ({ id, portfolio_id: pf, council_id: council, is_active: true });
const W = (id, concept, brand = null, status = 'active') => ({ id, name: 'عمل ' + id, parent_id: concept, is_active: true, status, brand_id: brand });
const full = () => ({
  orgs: [
    { id: 'o1', name_ar: 'منظومة', is_active: true },
    { id: 'o2', name_ar: 'الأهلية للأيتام', is_active: true, created_by_org_id: 'o1', born_from_item_id: 'p1', born_relation: 'born_from', born_at: '2026-03-01' },
    { id: 'o3', name_ar: 'نهر', is_active: true },
    { id: 'o4', name_ar: 'محذوف', is_active: true, created_by_org_id: 'o1', deleted_at: '2026-01-01' }],
  brands: [{ id: 'bA', name: 'الأفق', org_id: 'o1', is_active: true }, { id: 'bS', name: 'مشترك', org_id: 'o3', is_active: true }],
  brand_orgs: [{ id: 'r1', brand_id: 'bS', org_id: 'o1', relation_kind: 'partner' }],
  brand_relation_kinds: [{ id: 'partner', label_ar: 'شريك' }],
  councils: [C('c1', 'o1'), C('c2', 'o1'), C('c3', 'o1', 'bS'), C('c4', 'o3'), C('c5', 'o3', 'bS')],
  portfolios: [PF('p1f', 'c1', 'founding'), PF('p2g', 'c2', 'growth'), PF('p2v', 'c2', 'vision'), PF('p3g', 'c3', 'growth'), PF('p4g', 'c4', 'growth'), PF('p5g', 'c5', 'growth')],
  concepts: [K('k1', 'p1f', 'c1'), K('k2', 'p2g', 'c2'), K('k3', 'p2v', 'c2'), K('k4', 'p3g', 'c3'), K('k5', 'p4g', 'c4'), K('k6', 'p5g', 'c5')],
  products: [{ id: 'p1', name: 'منتج الرعاية', parent_id: 'k1', is_active: true, status: 'completed' }],
  initiatives: [],
  projects: [W('w1', 'k1', 'bA'), W('w2', 'k1'), W('w3', 'k2'), W('w4', 'k3'), W('w5', 'k4', 'bS'), W('w6', 'k4', 'bS'), W('w7', 'k5'), W('w8', 'k6', 'bS'), W('w9', 'k2', null, 'completed')]
});
const health = { w1: 'late', w2: 'at_risk', w3: 'on_track', w4: 'noplan', w5: 'late', w6: 'on_track' };
const healthOf = (r) => health[r.id] || 'noplan';
const counted = (f, level) => visibleWorks(f, null, { level, filter: false }).filter(w => w.status !== 'completed');

test('شبكة الكيان: الصفوف تأسيس/نمو/رؤية × مجالس الكيان، والعدد = قائمة الخلية', () => {
  const f = full();
  const G = entityGrid(f, { orgId: 'o1', works: counted(f, { orgId: 'o1', brandId: null }), healthOf });
  assert.deepEqual(G.rows.map(r => r.id), ['founding', 'growth', 'vision']);
  assert.deepEqual(GRID_ROWS.map(r => r.label), ['تأسيس', 'نمو', 'رؤية']);
  assert.deepEqual(G.cols.map(c => c.id), ['c1', 'c2', 'c3']);
  const n = (k, c) => G.cells[cellKey(k, c)].n;
  assert.equal(n('founding', 'c1'), 2, 'w1 وw2 (المنتج المنجز خارج العدّ)');
  assert.equal(n('growth', 'c2'), 1, 'المنجز w9 خارج العدّ');
  assert.equal(n('vision', 'c2'), 1);
  assert.equal(n('growth', 'c3'), 2);
  assert.equal(n('growth', 'c1'), 0);
  assert.equal(G.cells[cellKey('founding', 'c1')].tone, 'late', 'اللون: الأسوأ');
  assert.equal(G.cells[cellKey('growth', 'c2')].tone, 'on_track');
  assert.equal(G.cells[cellKey('growth', 'c1')].tone, '');
  for (const k of Object.keys(G.cells)) assert.equal(cellWorks(G, ...k.split('|')).length, G.cells[k].n, k);
  assert.equal(G.total, 6);
  assert.deepEqual(G.cells[cellKey('growth', 'c3')].pfIds, ['p3g']);
  assert.equal(cellTone({ n: 2, late: 0, at_risk: 1, on_track: 1 }), 'at_risk');
});

test('بطاقة الكيان: الحكم والأرقام الثلاثة من نموذج القمرة، والمقاعد والمتطلبات', () => {
  const e = entityCardModel({ card: { id: 'o1', name: 'منظومة', pfs: 4, kinds: [], brands: [{ id: 'bA' }], councils: { n: 3, confirmed: 2, total: 5 } },
    lens: { councils: [{ reqs: { seeded: true, done: 1, total: 4 } }, { reqs: { seeded: false, done: 9, total: 9 } }] }, m: { counts: { late: 1, risk: 2, need: 3 }, works: 7 } });
  assert.deepEqual(e.numbers.map(x => [x.key, x.n]), [['late', 1], ['risk', 2], ['need', 3]]);
  assert.equal(e.verdict.tone, 'amber');
  assert.deepEqual(e.councils, { n: 3, seats: { confirmed: 2, total: 5 }, reqs: { done: 1, total: 4 } });
  assert.equal(entityCardModel({ card: { id: 'x', name: 'س' } }).verdict.tone, 'green', 'بلا أرقام: على المسار');
});

test('أنشأ / أنشأه في الاتجاهين، والتخرّج والبراند، والمحذوف خارجها', () => {
  const f = full();
  const parent = createdRelations(f, 'o1');
  assert.deepEqual(parent.created.map(c => c.id), ['o2'], 'المحذوف o4 خارج');
  assert.equal(parent.created[0].via, 'graduation');
  assert.equal(parent.created[0].product.name, 'منتج الرعاية');
  assert.equal(parent.createdBy, null);
  assert.deepEqual(parent.brandsCreated.map(b => b.id), ['bA']);
  assert.deepEqual(parent.brandsLinked.map(b => [b.id, b.creator.id, b.kindLabel]), [['bS', 'o3', 'شريك']]);
  const lines = createdLines(parent, { fmt: (d) => 'D' + d });
  const made = lines.find(l => l.key === 'org:o2');
  assert.equal(`${made.prefix} ${made.name}${made.tail}`, 'أنشأ: الأهلية للأيتام (من منتج منتج الرعاية · D2026-03-01)');
  assert.ok(made.href.startsWith('#org?o=o2'));
  const child = createdLines(createdRelations(f, 'o2'));
  assert.equal(child[0].prefix + ' ' + child[0].name, 'أنشأه: منظومة');
  assert.equal(child[0].dir, 'by');
  assert.ok(child[0].href.startsWith('#org?o=o1'));
  const brandSide = createdLines(createdRelations(f, 'o3'));
  assert.ok(brandSide.some(l => l.key === 'brand:bS' && l.dir === 'made'), 'الأساس «أنشأ» البراند');
  assert.deepEqual(createdEdges(f), [{ from: 'org:o1', to: 'org:o2', type: 'created' }]);
  assert.deepEqual(createdEdges(f, ['o1', 'o3']), [], 'الحافة بين كيانين مرسومين فقط');
  assert.deepEqual(createdRelations(f, 'nope'), { created: [], createdBy: null, brandsCreated: [], brandsLinked: [] });
});

test('نطاق البراند f_b: داخل الكيان أعماله فيه، وفي القمة كل أعماله (القاعدة الموثّقة)', () => {
  const f = full();
  const ids = (lv) => applyLevel(f, lv).works.map(w => w.id).sort();
  assert.deepEqual(ids({ orgId: 'o1', brandId: 'bS' }), ['w5', 'w6'], 'المرتبط داخل منظومة: لا يسرّب عمل نهر');
  assert.deepEqual(ids({ orgId: 'o3', brandId: 'bS' }), ['w8']);
  assert.deepEqual(ids({ orgId: null, brandId: 'bS' }), ['w5', 'w6', 'w8'], 'في القمة: كل أعمال البراند');
  assert.equal(applyLevel(f, { orgId: null, brandId: 'bS' }).top, false);
  assert.equal(applyLevel(f, TOP).top, true);
  /* الرابط: f_o= الصريح مع f_b ← القمة بالبراند؛ وبلا f_o ← كيانه الأساس (السلوك القائم) */
  assert.deepEqual(urlLevel('board', { f_o: '', f_b: 'bS' }, f), { orgId: null, brandId: 'bS' });
  assert.deepEqual(urlLevel('board', { f_b: 'bS' }, f), { orgId: 'o3', brandId: 'bS' });
  assert.deepEqual(resolveLevel('entities', { f_o: '', f_b: 'bS' }, f), { orgId: null, brandId: 'bS' });
  assert.deepEqual(urlLevel('board', { f_o: 'o1', f_b: 'bA' }, f), { orgId: 'o1', brandId: 'bA' });
  assert.deepEqual(urlLevel('board', { f_o: 'o3', f_b: 'bA' }, f), { orgId: 'o3', brandId: null }, 'براند من كيان آخر يسقط');
  const r = levelRouteParams('entities', { f_o: '', f_b: 'bS' }, { f_o: '', f_b: 'bS' }, { orgId: null, brandId: 'bS' }, f);
  assert.deepEqual(r.params, { f_o: '', f_b: 'bS' }, 'الرابط يحفظ البراند في القمة');
  assert.deepEqual(levelRouteParams('board', { f_o: '', f_b: 'bS' }, {}, TOP, f).params, { f_o: '', f_b: '' }, 'القمة بلا براند تمسحه');
  assert.deepEqual(levelTrail(f, { orgId: null, brandId: 'bS' }).map(x => x.level), ['top', 'brand']);
  /* العدّ وشبكة الكيان بالبراند */
  const G = entityGrid(f, { orgId: 'o1', works: counted(f, { orgId: 'o1', brandId: 'bS' }), healthOf });
  assert.equal(G.total, 2);
  assert.equal(G.cells[cellKey('growth', 'c3')].n, 2);
  assert.equal(G.cells[cellKey('founding', 'c1')].n, 0);
});

test('الدرج: القيمة في الرابط، ووجهة «افتح في التشغيل»', () => {
  assert.deepEqual(parseDr('n:late'), { type: 'n', a: 'late', b: '' });
  assert.deepEqual(parseDr('n:need|o1'), { type: 'n', a: 'need', b: 'o1' });
  assert.deepEqual(parseDr('cell:growth|c3'), { type: 'cell', a: 'growth', b: 'c3' });
  for (const bad of ['', 'x', 'n:bogus', 'cell:growth', 'zz:1', 'w:']) assert.equal(parseDr(bad), null, bad);
  assert.equal(drValue(parseDr('cell:growth|c3')), 'cell:growth|c3');
  assert.equal(withDr('#entities?f_o=o1', 'w:w1'), '#entities?f_o=o1&dr=w%3Aw1');
  assert.equal(withDr('#entities?f_o=o1&dr=w%3Aw1', ''), '#entities?f_o=o1');
  assert.equal(opsHref(parseDr('n:late'), { orgId: 'o1' }), '#structure?fh=late&f_o=o1');
  assert.equal(opsHref(parseDr('cell:growth|c3'), { orgId: 'o1', brandId: 'bS' }, { pfIds: ['p3g'] }), '#board?f_o=o1&f_b=bS&f_c=c3&f_pf=p3g');
  assert.equal(opsHref(parseDr('w:w1'), {}), '#item?id=w1');
  assert.equal(opsHref(parseDr('pf:p1f'), {}), '#portfolio?pf=p1f');
  const f = full();
  const works = counted(f, { orgId: 'o1', brandId: null });
  assert.deepEqual(worksOfKind(f, works, 'growth').map(w => w.id).sort(), ['w3', 'w5', 'w6']);
  assert.deepEqual(worksOfPortfolio(f, works, 'p2v').map(w => w.id), ['w4']);
});

test('تنقل القيادة أربعة بالضبط، والتشغيل ستة، والتحويلات', () => {
  const keys = (l) => l.map(t => t.key);
  assert.deepEqual(keys(navForMode('lead', null, 'home').tabs), ['overview', 'entities', 'governance', 'plan']);
  assert.deepEqual(navForMode('lead').tabs.map(t => t.label), ['الملخص', 'الكيانات', 'الحوكمة', 'الخطة']);
  assert.deepEqual(keys(navForMode('ops', null, 'home').tabs), keys(TABS));
  assert.equal(tabHref('entities', { orgId: 'o1' }), '#entities?f_o=o1');
  assert.equal(tabHref('governance', null), '#councils');
  /* البراند في القمة يبقى عبر التبويبات */
  assert.equal(tabHref('entities', { orgId: null, brandId: 'bS' }), '#entities?f_o=&f_b=bS');
  assert.equal(tabHref('governance', { orgId: null, brandId: 'bS' }), '#councils?f_o=&f_b=bS');
  assert.equal(tabHref('overview', { orgId: null, brandId: 'bS' }), '#home?f_o=&f_b=bS');
  assert.equal(leadNavKeyOf('board?f_o=o1'), 'governance');
  assert.equal(leadNavKeyOf('councils'), 'governance');
  assert.equal(leadNavKeyOf('entities?f_o=o1'), 'entities');
  assert.equal(leadNavKeyOf('lenses?lv=pf'), 'entities');
  assert.equal(leadNavKeyOf('home'), 'overview');
  assert.equal(leadNavKeyOf('roadmap?pv=year'), 'plan');
  assert.equal(isOpsOnlyRoute('entities?f_o=o1'), false);
  assert.deepEqual(govTabs(null).map(t => t.key), ['councils', 'board']);
  assert.deepEqual(govTabs({ canSee: (k) => k !== 'portfolios' }).map(t => t.key), ['councils'], 'المحافظ بصلاحيتها');
  for (const [from, to] of LEAD_REDIRECTS) assert.equal(redirectHash(from, { mode: 'lead' }), to, from);
  for (const [from, to] of REDIRECTS) assert.equal(redirectHash(from, { mode: 'lead' }) ?? from, redirectHash(from) ?? from, 'المشترك نفسه في الوضعين: ' + from + ' ← ' + to);
  assert.equal(redirectHash('#lenses?lv=pf', { mode: 'ops' }), null, 'التشغيل: المنظورات كما هي');
  assert.equal(redirectHash('#entities?f_o=o1&dr=n%3Alate', { mode: 'ops' }), '#lenses?lv=pf&f_o=o1');
  assert.equal(redirectHash('#lenses?lv=council', { mode: 'lead' }), null);
});
