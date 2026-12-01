/* اختبارات التنقل المبسط ودليل العضو (v6.23) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNav, navKeyOf, activeMore, PRIMARY, hubTabs, growthPortfolio, shortcutTarget, hubHref, councilTarget } from '../js/nav-model.js';
import { guideFor } from '../js/guide-model.js';

const keys = (arr) => arr.map(i => i.key);
const acc = (o = {}) => ({ canSee: () => true, canWrite: false, canPropose: false, restricted: false, ...o });

test('الصفحات الأساسية: الأربع الثابتة و«المحفظة» لمن يرى الهيكل (v6.41)', () => {
  for (const a of [null, acc(), acc({ canWrite: true }), acc({ canPropose: true })]) {
    assert.deepEqual(keys(buildNav(a).primary), ['today', 'tasks', 'hub', 'orbit', 'councils']);
  }
  assert.equal(PRIMARY.length, 4);
  const blind = acc({ restricted: true, canSee: k => k === 'workbench' });
  assert.deepEqual(keys(buildNav(blind).primary), ['today', 'tasks', 'orbit', 'councils'], 'من لا يرى الهيكل ولا المحافظ لا يرى «المحفظة»');
  assert.equal(hubHref(''), '#board', 'زر المحفظة يبدأ بكل المحافظ');
  assert.equal(hubHref('roadmap?h=late'), '#board', 'v6.59: الوجهة ثابتة ولا تتبع آخر تبويب');
  assert.equal(hubHref('today'), '#board', 'ولا يعود إلى صفحة خارج المساحة');
  assert.equal(hubHref('', { canSee: k => k === 'tree' }), '#structure', 'من يرى الهيكل وحده يبدأ به');
  assert.ok(keys(buildNav(blind).more).includes('brands'), 'وتبقى له البراندات في «المزيد»');
});

test('المحرر يرى كل أدوات العمل في «المزيد»', () => {
  assert.deepEqual(keys(buildNav(acc({ canWrite: true })).more), ['matrix', 'tree', 'workbench']);
});

test('المقترِح يرى الشجرة ولا يرى الورشة', () => {
  assert.deepEqual(keys(buildNav(acc({ canPropose: true })).more), ['matrix', 'tree']);
});

test('المشاهد بلا حصر لا يرى أدوات العمل', () => {
  assert.deepEqual(keys(buildNav(acc()).more), ['matrix']);
});

test('المشاهد المحصور في الشجرة يراها لأن المالك منحه إياها', () => {
  const a = acc({ restricted: true, canSee: k => k === 'tree' });
  assert.deepEqual(keys(buildNav(a).more), ['matrix', 'tree']);
});

test('الصفحة المحجوبة لا تظهر حتى للمحرر', () => {
  const a = acc({ canWrite: true, restricted: true, canSee: k => k !== 'workbench' });
  assert.ok(!keys(buildNav(a).more).includes('workbench'));
});

test('بلا مصادقة: كل شيء ظاهر', () => {
  assert.equal(buildNav(null).more.length, 3);
  assert.equal(buildNav(null).primary.length, 5);
});

test('المسار يُبرز الزر الصحيح', () => {
  assert.equal(navKeyOf('meeting?c=x'), 'orbit');
  assert.equal(navKeyOf('board'), 'hub', 'كل المحافظ تبويب في المساحة');
  assert.deepEqual(hubTabs([], 'board').map(t => t.key + (t.active ? '*' : ''))[0], 'board*');
  for (const r of ['project?id=3', 'item?id=3', 'structure', 'portfolios', 'portfolio?pf=x', 'roadmap?h=late', 'brands?b=1']) assert.equal(navKeyOf(r), 'hub', r);
  assert.equal(navKeyOf('brands', false), 'brands', 'بلا مساحة المحفظة تُبرز البراندات في «المزيد»');
  assert.equal(navKeyOf('unknown'), '');
  const nav = buildNav(acc({ canWrite: true }));
  assert.equal(activeMore(nav, 'tree').label, 'الشجرة الكبرى');
  assert.equal(activeMore(nav, 'portfolio?id=1'), null, 'صفحات المحفظة يُبرزها زرها الرئيسي');
  assert.equal(activeMore(nav, 'today'), null);
});

test('الدليل: خمس مهام بعد الدخول، وتتغير بحسب الدور', () => {
  const ed = guideFor('editor'), vw = guideFor('viewer'), co = guideFor('contributor'), ow = guideFor('owner');
  for (const g of [ed, vw, co, ow]) assert.equal(g.steps.length, 6);
  assert.equal(ed.steps[3].title, 'سجّل قراراً');
  assert.equal(vw.steps[3].title, 'تابع القرارات');
  assert.match(co.steps[5].title, /اقترح/);
  assert.match(vw.steps[5].title, /صلاحية/);
  assert.match(ow.lead, /المالك/);
  assert.equal(guideFor(null).lead, ed.lead);
});

test('مساحة المحفظة (v6.40، v6.41): سبعة تبويبات (v6.51: الخريطة بعد الهيكل) من الأعم إلى الأخص، والنشط بحسب المسار', () => {
  const pfs = [{ id: 'pf_foundation', key: 'foundation', name_ar: 'محفظة التأسيس' }, { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو' }];
  assert.equal(growthPortfolio(pfs).id, 'pf_growth');
  assert.equal(growthPortfolio([{ id: 'x', name_ar: 'محفظة النمو' }]).id, 'x');
  const keys = (route) => hubTabs(pfs, route).map(t => t.key + (t.active ? '*' : ''));
  assert.deepEqual(keys('structure?tab=product'), ['board', 'portfolios', 'growth', 'structure*', 'map', 'brands', 'roadmap', 'archive']);
  assert.deepEqual(keys('portfolio?pf=pf_growth'), ['board', 'portfolios', 'growth*', 'structure', 'map', 'brands', 'roadmap', 'archive']);
  assert.deepEqual(keys('portfolio?pf=pf_foundation'), ['board', 'portfolios*', 'growth', 'structure', 'map', 'brands', 'roadmap', 'archive']);
  assert.deepEqual(keys('roadmap?h=late'), ['board', 'portfolios', 'growth', 'structure', 'map', 'brands', 'roadmap*', 'archive']);
  assert.deepEqual(keys('brands?b=x&pick=1'), ['board', 'portfolios', 'growth', 'structure', 'map', 'brands*', 'roadmap', 'archive']);
  assert.deepEqual(keys('archive'), ['board', 'portfolios', 'growth', 'structure', 'map', 'brands', 'roadmap', 'archive*']);
  assert.deepEqual(keys('map?key=concept:c1'), ['board', 'portfolios', 'growth', 'structure', 'map*', 'brands', 'roadmap', 'archive']);
  assert.equal(hubTabs(pfs, 'roadmap').find(t => t.key === 'growth').href, '#portfolio?pf=pf_growth');
  assert.deepEqual(hubTabs([], 'roadmap').map(t => t.key), ['board', 'portfolios', 'structure', 'map', 'brands', 'roadmap', 'archive'], 'بلا محفظة نمو: لا تبويب لها');
  assert.deepEqual(hubTabs(pfs, 'roadmap', (k) => k === 'tree').map(t => t.key), ['structure', 'map', 'brands', 'roadmap', 'archive'], 'من لا يرى المحافظ لا يرى تبويباتها');
});

test('اختصارات g (v6.41): الوجهة بحسب الصلاحية', () => {
  assert.equal(shortcutTarget('s'), '#structure');
  assert.equal(shortcutTarget('B'), '#brands');
  assert.equal(shortcutTarget('r'), '#roadmap');
  assert.equal(shortcutTarget('w'), '#map');
  assert.equal(shortcutTarget('z'), null);
  const viewer = acc({ restricted: true, canSee: k => k === 'tree' });
  assert.equal(shortcutTarget('p', viewer), null, 'المحافظ لمن يراها فقط');
  assert.equal(shortcutTarget('s', viewer), '#structure');
  const blind = acc({ restricted: true, canSee: () => false });
  assert.equal(shortcutTarget('r', blind), null);
  assert.equal(shortcutTarget('t', blind), '#today');
  assert.equal(shortcutTarget('a'), '#archive');
});

/* v6.57: أيقونات SVG وتلميحات الوضع المسطّح */
import { icon, hasIcon } from '../js/icons.js';
import { MORE as MORE57, HUB as HUB57 } from '../js/nav-model.js';
test('v6.57: كل أيقونة في التنقل وتبويبات المحفظة لها SVG', () => {
  const pf = [{ id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو' }];
  const all = [...PRIMARY, HUB57, ...MORE57, ...hubTabs(pf, 'board'), { icon: 'more' }];
  for (const i of all) {
    assert.ok(hasIcon(i.icon), 'أيقونة مفقودة: ' + i.icon);
    const s = icon(i.icon);
    assert.match(s, /^<svg class="ic" viewBox="0 0 24 24"[^>]*aria-hidden="true"/);
    assert.match(s, /stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/);
  }
  assert.equal(icon('nope'), '');
});
test('v6.57: hubTabs/buildNav بتلميحات الوضع المسطّح', () => {
  const pf = [{ id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو' }];
  const hint = (flat, k) => hubTabs(pf, 'board', null, { flat }).find(t => t.key === k).hint;
  assert.equal(hint(false, 'structure'), 'المفاهيم والمنتجات والأعمال');
  assert.equal(hint(true, 'structure'), 'المحافظ والخطوط والأعمال');
  assert.equal(hint(true, 'portfolios'), 'كل المحافظ وخطوطها');
  assert.equal(hint(true, 'growth'), 'الخطوط في طور التوسع');
  for (const t of hubTabs(pf, 'board', null, { flat: true })) assert.doesNotMatch(t.hint, /مفاهيم|المفاهيم/);
  const m = (flat) => buildNav(null, { flat }).more.find(i => i.key === 'matrix');
  assert.equal(m(false).hint, 'المنتجات والبراندات في جدول واحد');
  assert.equal(m(true).hint, 'الخطوط والبراندات في جدول واحد');
  assert.ok(!('flatHint' in m(true)));
});

test('v6.59: «دخول» المجلس — محفظة واحدة تُفتح مباشرة، وأكثر من ذلك «كل المحافظ» مصفّاة به', () => {
  const store = (pfs) => ({ scopeFor: () => ({ portfolios: pfs }) });
  assert.deepEqual(councilTarget(store([{ id: 'p1' }]), 'c1'), ['portfolio', { pf: 'p1' }]);
  assert.deepEqual(councilTarget(store([{ id: 'p1' }, { id: 'p2' }]), 'c1'), ['board', { f_c: 'c1' }]);
  assert.deepEqual(councilTarget(store([]), 'c1'), ['board', { f_c: 'c1' }]);
  assert.deepEqual(councilTarget(store([{ id: 'p1' }, { id: 'x', archived_at: '2026-01-01' }]), 'c1'), ['portfolio', { pf: 'p1' }], 'المؤرشفة لا تُحسب');
});

test('v6.59: من لا يرى المحافظ يدخل المجلس عبر الشجرة الكبرى المصفّاة به', () => {
  const store = { scopeFor: () => ({ portfolios: [{ id: 'p1' }] }) };
  assert.deepEqual(councilTarget(store, 'c1', { canSee: k => k === 'tree' }), ['tree', { mode: 'big', f_c: 'c1' }]);
  assert.deepEqual(councilTarget(store, 'c1', { canSee: () => false }), ['today', {}]);
  assert.deepEqual(councilTarget(store, 'c1', { canSee: () => true }), ['portfolio', { pf: 'p1' }]);
});

/* v6.60: مبدّل الشارة في قائمة الاختصارات */
import { SHORTCUTS as SC60, shortcutAction } from '../js/nav-model.js';
test('v6.60: g p و/ للمبدّل، وCtrl/⌘ 1..9 للمثبّتات، والمحافظ صارت g l', () => {
  assert.equal(shortcutTarget('p'), null, 'g p فعل لا رابط');
  assert.equal(shortcutTarget('l'), '#portfolios');
  assert.equal(shortcutAction('g p'), 'switcher');
  assert.equal(shortcutAction('/'), 'switcher');
  assert.equal(shortcutAction('Ctrl/⌘ 1..9'), 'pinned');
  assert.equal(shortcutAction('g s'), null);
  const blind = acc({ restricted: true, canSee: () => false });
  assert.equal(shortcutAction('g p', blind), null, 'لمن يرى المحافظ فقط');
  const keys = SC60.map(s => s.keys);
  assert.equal(new Set(keys).size, keys.length, 'لا اختصار مكرر');
  for (const s of SC60) assert.ok(s.label && /[؀-ۿ]/.test(s.label), 'تسمية عربية: ' + s.keys);
});
