/* اختبارات التنقل المبسط ودليل العضو (v6.23) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNav, navKeyOf, activeMore, PRIMARY, hubTabs, sectionTabs, hiddenAdvanced, SECTION_TABS, growthPortfolio, shortcutTarget, hubHref, councilTarget } from '../js/nav-model.js';
import { guideFor } from '../js/guide-model.js';

const keys = (arr) => arr.map(i => i.key);
const acc = (o = {}) => ({ canSee: () => true, canWrite: false, canPropose: false, restricted: false, ...o });

const tabKeys = (r, o) => sectionTabs(r, o).map(t => t.key + (t.active ? '*' : ''));

test('S-1: القائمة ستة أقسام بالترتيب: اليوم · الخريطة · المحافظ · المجالس · الورش · الإدارة', () => {
  assert.deepEqual(keys(buildNav(null).primary), ['today', 'map', 'hub', 'councils', 'workbench', 'admin']);
  assert.deepEqual(keys(buildNav(acc({ canWrite: true })).primary), ['today', 'map', 'hub', 'councils', 'workbench', 'admin']);
  assert.deepEqual(keys(buildNav(acc({ canPropose: true })).primary), ['today', 'map', 'hub', 'councils', 'admin'], 'الورش للكاتب');
  assert.deepEqual(keys(buildNav(acc()).primary), ['today', 'map', 'hub', 'councils', 'admin']);
  const blind = acc({ restricted: true, canSee: k => k === 'workbench' });
  assert.deepEqual(keys(buildNav(blind).primary), ['today', 'hub', 'councils'], 'لا هيكل ولا محافظ: القسم يفتح البراندات؛ والورش للكاتب وحده');
  assert.deepEqual(keys(buildNav({ ...blind, canWrite: true }).primary), ['today', 'hub', 'councils', 'workbench']);
  assert.deepEqual(buildNav(acc({ canWrite: true })).more, [], 'لا «مزيد»');
  assert.equal(buildNav(null).primary.find(i => i.key === 'hub').label, 'المحافظ');
  assert.equal(buildNav(null).primary.find(i => i.key === 'workbench').href, '#workshops');
  assert.equal(buildNav(null).primary.find(i => i.key === 'admin').href, '#admin?tab=structure');
  for (const i of buildNav(null).primary) for (const k of ['gate', 'anyGate', 'writers', 'tool']) assert.ok(!(k in i), k);
  assert.equal(hubHref(''), '#board', 'زر المحافظ يبدأ بكل المحافظ');
  assert.equal(hubHref('roadmap?h=late'), '#board');
  assert.equal(hubHref('', { canSee: k => k === 'tree' }), '#structure', 'من يرى الهيكل وحده يبدأ به');
});

test('S-1: كل صفحة تنتمي إلى قسم، والروابط القديمة تُبرز قسمها', () => {
  const sec = { today: 'today', tasks: 'today', mine: 'today', map: 'map', structure: 'map', 'tree?mode=big': 'map',
    board: 'hub', 'portfolio?pf=x': 'hub', 'roadmap?h=late': 'hub', 'item?id=3': 'hub', 'project?id=3': 'hub', brands: 'hub', risks: 'hub', matrix: 'hub',
    snapshots: 'hub', 'snapshot?snap=a': 'hub', 'compare?cmp=a..b': 'hub', 'lenses?lv=council': 'map', councils: 'councils', 'org?c=x': 'councils', orbit: 'councils', 'meeting?c=x': 'councils', 'seats?council=c': 'councils', 'reqs?council=c': 'councils', reqs: 'councils', 'resources?rt=ent': 'councils',
    workshops: 'workbench', 'workshop?id=w': 'workbench', workbench: 'workbench', 'admin?tab=tags': 'admin', portfolios: 'admin', 'archive?tab=trash': 'admin', 'data-health': 'admin' };
  for (const [r, k] of Object.entries(sec)) assert.equal(navKeyOf(r), k, r);
  assert.equal(navKeyOf('unknown'), '');
  assert.equal(navKeyOf('brands', false), '', 'من لا يرى المحافظ لا يُبرز زرها');
  assert.equal(activeMore(), null);
});

test('S-1: تبويبات كل قسم والنشط منها', () => {
  assert.deepEqual(tabKeys('today'), ['today*', 'tasks', 'mine']);
  assert.deepEqual(tabKeys('mine'), ['today', 'tasks', 'mine*']);
  assert.deepEqual(tabKeys('map'), ['map*', 'lenses', 'relations', 'structure'], 'الشجرة الكبرى متقدمة');
  assert.deepEqual(tabKeys('relations?rl_v=tree'), ['map', 'lenses', 'relations*', 'structure']);
  assert.deepEqual(tabKeys('lenses?lv=org'), ['map', 'lenses*', 'relations', 'structure'], 'مركز المنظورات في قسم الخريطة');
  assert.deepEqual(tabKeys('map', { advanced: true }), ['map*', 'lenses', 'relations', 'structure', 'tree']);
  assert.deepEqual(tabKeys('tree?mode=big'), ['map', 'lenses', 'relations', 'structure', 'tree*'], 'المتقدم يظهر إن كنت فيه');
  assert.deepEqual(tabKeys('board'), ['board*', 'roadmap', 'brands', 'risks']);
  assert.deepEqual(tabKeys('portfolio?pf=p1'), ['board', 'portfolio*', 'roadmap', 'brands', 'risks']);
  assert.deepEqual(tabKeys('matrix'), ['board', 'roadmap', 'brands', 'risks', 'matrix*']);
  assert.deepEqual(tabKeys('snapshot?snap=a', { advanced: true }), ['board', 'roadmap', 'brands', 'risks', 'matrix', 'snapshots*']);
  assert.deepEqual(tabKeys('meeting?c=x'), ['councils', 'seats', 'reqs', 'resources', 'orbit*']);
  assert.deepEqual(tabKeys('seats?council=c1'), ['councils', 'seats*', 'reqs', 'resources', 'orbit']);
  assert.deepEqual(tabKeys('resources?rid=x'), ['councils', 'seats', 'reqs', 'resources*', 'orbit']);
  assert.deepEqual(tabKeys('reqs?council=c1'), ['councils', 'seats', 'reqs*', 'resources', 'orbit']);
  assert.deepEqual(tabKeys('workshop?id=w'), ['workshops*', 'workbench']);
  assert.equal(hiddenAdvanced('board'), 2);
  assert.equal(hiddenAdvanced('today'), 0);
  for (const r of ['item?id=3', 'project?id=3', 'concept?id=c', 'admin?tab=structure', 'unknown']) assert.deepEqual(sectionTabs(r), [], 'بلا شريط: ' + r);
});

test('S-1: التبويبات تتبع الصلاحية', () => {
  const viewer = acc();
  assert.deepEqual(tabKeys('workshops', { access: viewer }), [], 'التشكيلات أداة للكاتب؛ تبويب واحد = بلا شريط');
  assert.deepEqual(tabKeys('map', { access: viewer, advanced: true }), ['map*', 'lenses', 'relations', 'structure'], 'الشجرة الكبرى أداة عمل');
  const treeOnly = acc({ restricted: true, canSee: k => k === 'tree' });
  assert.deepEqual(tabKeys('map', { access: treeOnly, advanced: true }), ['map*', 'lenses', 'relations', 'structure', 'tree']);
  assert.deepEqual(tabKeys('brands', { access: treeOnly, advanced: true }), ['roadmap', 'brands*', 'matrix'], 'لا محافظ ولا مخاطر ولا لقطات');
  const all = Object.values(SECTION_TABS).flat();
  assert.equal(new Set(all.map(t => t.key)).size, all.length, 'لا تبويب مكرر');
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
  const all = [...PRIMARY, HUB57, ...MORE57, ...hubTabs('portfolio?pf=x'), ...Object.values(SECTION_TABS).flat()];
  for (const i of all) {
    assert.ok(hasIcon(i.icon), 'أيقونة مفقودة: ' + i.icon);
    const s = icon(i.icon);
    assert.match(s, /^<svg class="ic" viewBox="0 0 24 24"[^>]*aria-hidden="true"/);
    assert.match(s, /stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/);
  }
  assert.equal(icon('nope'), '');
});
test('v6.57: hubTabs/تبويبات الأقسام بتلميحات الوضع المسطّح', () => {
  for (const t of hubTabs('portfolio?pf=x', null, { flat: true })) assert.doesNotMatch(t.hint, /مفاهيم|المفاهيم/);
  const hint = (flat, r, k) => sectionTabs(r, { flat, advanced: true }).find(i => i.key === k).hint;
  assert.equal(hint(false, 'structure', 'structure'), 'المحافظ والأعمال ووسومها');
  assert.equal(hint(true, 'structure', 'structure'), 'المحافظ والأعمال، ووسم الخط');
  assert.equal(hint(true, 'matrix', 'matrix'), 'الخطوط والبراندات في جدول');
  assert.ok(!sectionTabs('matrix', { flat: true }).some(t => 'flatHint' in t));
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

test('S-1: بلا المحافظ يبقى قسم المحافظ إن سُمحت البراندات، ويفتحها', () => {
  const acc = { canSee: k => !['tree', 'portfolios'].includes(k), canWrite: false, canPropose: false, restricted: true };
  const n = buildNav(acc);
  const h = n.primary.find(i => i.key === 'hub');
  assert.ok(h && h.href === '#brands', JSON.stringify(n.primary.map(i => i.key + ':' + i.href)));
  assert.equal(navKeyOf('brands', n.hub), 'hub');
});
