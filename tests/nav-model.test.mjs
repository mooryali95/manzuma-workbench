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
  assert.deepEqual(keys(buildNav(acc({ canWrite: true })).more), ['structure', 'map', 'brands', 'risks', 'matrix', 'admin', 'snapshots', 'mine', 'tree', 'workbench']);
});

test('المقترِح يرى الشجرة ولا يرى الورشة', () => {
  assert.deepEqual(keys(buildNav(acc({ canPropose: true })).more), ['structure', 'map', 'brands', 'risks', 'matrix', 'admin', 'snapshots', 'mine', 'tree']);
});

test('المشاهد بلا حصر لا يرى أدوات العمل', () => {
  assert.deepEqual(keys(buildNav(acc()).more), ['structure', 'map', 'brands', 'risks', 'matrix', 'admin', 'snapshots', 'mine']);
});

test('المشاهد المحصور في الشجرة يراها لأن المالك منحه إياها', () => {
  const a = acc({ restricted: true, canSee: k => k === 'tree' });
  assert.deepEqual(keys(buildNav(a).more), ['structure', 'map', 'brands', 'matrix', 'admin', 'mine', 'tree']);
});

test('الصفحة المحجوبة لا تظهر حتى للمحرر', () => {
  const a = acc({ canWrite: true, restricted: true, canSee: k => k !== 'workbench' });
  assert.ok(!keys(buildNav(a).more).includes('workbench'));
});

test('بلا مصادقة: كل شيء ظاهر', () => {
  assert.equal(buildNav(null).more.length, 10);   /* v6.85: «اللقطات» */   /* «مشاريعي»؛ v6.74: و«سجل المخاطر»؛ v6.65: «الإدارة» بدل المحافظ والأرشيف وصحة البيانات */
  assert.equal(buildNav(null).primary.length, 5);
});

test('المسار يُبرز الزر الصحيح', () => {
  assert.equal(navKeyOf('meeting?c=x'), 'orbit');
  assert.equal(navKeyOf('board'), 'hub', 'كل المحافظ تبويب في المساحة');
  assert.deepEqual(hubTabs('board').map(t => t.key + (t.active ? '*' : ''))[0], 'board*');
  for (const r of ['project?id=3', 'item?id=3', 'portfolio?pf=x', 'roadmap?h=late']) assert.equal(navKeyOf(r), 'hub', r);
  for (const r of ['structure', 'brands?b=1', 'map']) assert.equal(navKeyOf(r), r.split('?')[0], 'v6.61: في «المزيد» ' + r);
  for (const r of ['admin?tab=tags', 'portfolios', 'archive?tab=trash', 'data-health']) assert.equal(navKeyOf(r), 'admin', 'v6.65: يُبرز «الإدارة» ' + r);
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

test('v6.61: ثلاثة تبويبات: كل المحافظ · المحفظة (حين في النطاق) · الخطة بنطاقها', () => {
  const pfs = [{ id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو' }];
  assert.equal(growthPortfolio(pfs).id, 'pf_growth');
  const keys = (route, o) => hubTabs(route, null, o).map(t => t.key + (t.active ? '*' : ''));
  assert.deepEqual(keys('board'), ['board*', 'roadmap']);
  assert.deepEqual(keys('portfolio?pf=p1'), ['board', 'portfolio*', 'roadmap']);
  assert.equal(hubTabs('portfolio?pf=p1').find(t => t.key === 'roadmap').href, '#roadmap?pf=p1');
  assert.deepEqual(keys('roadmap?pf=p1'), ['board', 'portfolio', 'roadmap*']);
  assert.equal(hubTabs('roadmap', null, { pf: 'p2' }).find(t => t.key === 'portfolio').href, '#portfolio?pf=p2');
  assert.equal(hubTabs('roadmap').find(t => t.key === 'roadmap').href, '#roadmap');
  assert.deepEqual(hubTabs('roadmap', (k) => k === 'tree').map(t => t.key), ['roadmap'], 'من لا يرى المحافظ يرى الخطة وحدها');
});

test('v6.61: «المزيد» يجمع ما خرج من المساحة؛ صحة البيانات للمالك', () => {
  const ed = buildNav(acc({ canWrite: true }));
  for (const k of ['structure', 'map', 'brands', 'admin', 'tree']) assert.ok(keys(ed.more).includes(k), k);
  /* v6.65: «إدارة المحافظ» و«الأرشيف» و«صحة البيانات» صارت تبويبات في «الإدارة» */
  assert.equal(ed.more.find(i => i.key === 'admin').label, 'الإدارة');
  assert.equal(ed.more.find(i => i.key === 'admin').href, '#admin?tab=structure');
  for (const k of ['portfolios', 'archive', 'data-health']) assert.ok(!keys(ed.more).includes(k), k);
  assert.ok(!keys(buildNav(acc({ canWrite: true, isOwner: true })).more).includes('data-health'));
  const blind = buildNav(acc({ restricted: true, canSee: () => false }));
  assert.ok(!keys(blind.more).includes('structure'));
  assert.equal(activeMore(ed, 'structure').label, 'الهيكل');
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
  assert.equal(shortcutTarget('a'), '#admin?tab=archive');
});

/* v6.57: أيقونات SVG وتلميحات الوضع المسطّح */
import { icon, hasIcon } from '../js/icons.js';
import { MORE as MORE57, HUB as HUB57 } from '../js/nav-model.js';
test('v6.57: كل أيقونة في التنقل وتبويبات المحفظة لها SVG', () => {
  const pf = [{ id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو' }];
  const all = [...PRIMARY, HUB57, ...MORE57, ...hubTabs('portfolio?pf=x'), { icon: 'more' }];
  for (const i of all) {
    assert.ok(hasIcon(i.icon), 'أيقونة مفقودة: ' + i.icon);
    const s = icon(i.icon);
    assert.match(s, /^<svg class="ic" viewBox="0 0 24 24"[^>]*aria-hidden="true"/);
    assert.match(s, /stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/);
  }
  assert.equal(icon('nope'), '');
});
test('v6.57: hubTabs/buildNav بتلميحات الوضع المسطّح', () => {
  for (const t of hubTabs('portfolio?pf=x', null, { flat: true })) assert.doesNotMatch(t.hint, /مفاهيم|المفاهيم/);
  const hint = (flat, k) => buildNav(null, { flat }).more.find(i => i.key === k).hint;
  assert.equal(hint(false, 'structure'), 'المحافظ والأعمال، ووسوم الخط والبراند');
  assert.equal(hint(true, 'structure'), 'المحافظ والأعمال، ووسم الخط');
  assert.equal(hint(false, 'matrix'), 'المنتجات والبراندات في جدول واحد');
  assert.equal(hint(true, 'matrix'), 'الخطوط والبراندات في جدول واحد');
  assert.ok(!('flatHint' in buildNav(null, { flat: true }).more[0]));
});

test('v6.59: «دخول» المجلس — محفظة واحدة تُفتح مباشرة، وأكثر من ذلك «كل المحافظ» مصفّاة به', () => {
  const store = (pfs) => ({ scopeFor: () => ({ portfolios: pfs }) });
  assert.deepEqual(councilTarget(store([{ id: 'p1' }]), 'c1'), ['portfolio', { pf: 'p1' }]);
  assert.deepEqual(councilTarget(store([{ id: 'p1' }, { id: 'p2' }]), 'c1'), ['board', { f_c: 'c1' }]);
  assert.deepEqual(councilTarget(store([]), 'c1'), ['board', { f_c: 'c1' }]);
  /* v6.64: المؤرشفة خارج الإسقاط (scopeFor) أصلاً؛ المحذوفة تُستبعد دفاعياً */
  assert.deepEqual(councilTarget(store([{ id: 'p1' }, { id: 'x', deleted_at: '2026-01-01' }]), 'c1'), ['portfolio', { pf: 'p1' }], 'المحذوفة لا تُحسب');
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
  assert.equal(shortcutTarget('l'), '#admin?tab=structure');   /* v6.65 */
  assert.equal(shortcutAction('g p'), 'switcher');
  assert.equal(shortcutAction('/'), 'palette');   /* X1: «/» للوحة الأوامر */
  assert.equal(shortcutAction('Ctrl/⌘ 1..9'), 'pinned');
  assert.equal(shortcutAction('g s'), null);
  const blind = acc({ restricted: true, canSee: () => false });
  assert.equal(shortcutAction('g p', blind), null, 'لمن يرى المحافظ فقط');
  const keys = SC60.map(s => s.keys);
  assert.equal(new Set(keys).size, keys.length, 'لا اختصار مكرر');
  for (const s of SC60) assert.ok(s.label && /[؀-ۿ]/.test(s.label), 'تسمية عربية: ' + s.keys);
});
