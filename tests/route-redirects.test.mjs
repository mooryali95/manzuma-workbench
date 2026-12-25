import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redirectRoute, redirectHash, REDIRECTS, mapToggleHrefs, mapMode, mapToggleHtml, MAP_MODES } from '../js/route-redirects.js';

test('خريطة التحويل: كل مسار قديم ← صفحته المعتمدة', () => {
  for (const [from, to] of REDIRECTS) assert.equal(redirectHash(from), to, from);
});

test('التحويل يحفظ المعاملات والمستوى (f_o/f_b)', () => {
  assert.equal(redirectHash('#tree?mode=big&f_o=o1&f_b=b1&hb=b2'), '#org?o=o1&f_o=o1&f_b=b1&hb=b2&tab=tree');
  /* T4 «الشجرة»: صارت في «الكيانات» وصفحة الكيان، والرابط القديم يصلها قفزة واحدة بفلاتره */
  for (const h of ['#tree?f_o=&f_c=c1&q=x&arch=1', '#map?mt=tree&f_o=&f_c=c1&q=x&arch=1']) assert.equal(redirectHash(h), '#councils?gv=tree&f_o=&f_c=c1%2C&q=x&arch=1');
  assert.equal(redirectHash('#map?mt=tree&f_o=o1&key=council%3Ac1'), '#org?o=o1&f_o=o1&tab=tree&at=council%3Ac1', 'العنصر المفتوح ← at');
  assert.equal(redirectHash('#map?mt=tree&key=cmo'), '#councils?gv=tree&f_o=');
  /* «بلا خطة» لا وسم لها في شريط السياق: تنتقل الحالات إلى vs فلا يضيع الفلتر بصمت؛ وغيرها يبقى f_s للشريط */
  assert.equal(redirectHash('#map?mt=tree&f_o=&f_s=late,noplan'), '#councils?gv=tree&f_o=&vs=late%2Cnoplan');
  assert.equal(redirectHash('#map?mt=tree&f_o=&f_s=late'), '#councils?gv=tree&f_o=&f_s=late');
  /* رابط شجرة بلا مستوى مكتوب يبقى في البراند الساري، والمستوى المكتوب يغلبه */
  assert.equal(redirectHash('#map?mt=tree', { levelOrg: 'o1', levelBrand: 'b1' }), '#org?o=o1&f_b=b1&f_o=o1&tab=tree');
  assert.equal(redirectHash('#tree?f_o=o1', { levelOrg: 'o1', levelBrand: 'b1' }), '#org?o=o1&f_o=o1&tab=tree');
  assert.equal(redirectHash('#board?v=xmatrix&f_o=o1&f_b=b1&cols=a'), '#org?o=o1&f_o=o1&f_b=b1&cols=a&tab=portfolios');
  assert.equal(redirectHash('#board?g=ckind&f_o=o1&gc=1'), '#org?o=o1&f_o=o1&gc=1&tab=councils');
  assert.equal(redirectHash('#lenses?lv=org&f_o=&f_b='), '#home?f_o=&f_b=');
  assert.equal(redirectHash('#tree?mode=cards&f_c=c1&x=1'), '#board?f_c=c1', 'البطاقات: f_* وحدها');
  assert.equal(redirectHash('#tree?mode=cards&f_c=c1', { canSeePortfolios: false }), '#councils?gv=tree&f_c=c1%2C&f_o=');
});

test('المسارات المعتمدة لا تُحوَّل', () => {
  for (const h of ['#map', '#councils?gv=tree&f_o=', '#councils?f_o=', '#councils?gv=pf&f_o=', '#councils?f_o=o1,o2', '#reqs?tpl=1', '#brands?b=b1', '#brands?pick=1', '#board', '#board?g=org', '#board?g=pkind', '#board?v=matrix', '#matrix', '#home', '#org?o=o1', '#admin?tab=access'])
    assert.equal(redirectHash(h), null, h);
  assert.equal(redirectRoute('admin', { tab: 'works' }), null);   /* R5: structure/tags صارا #build و#tags */
});

test('T5: الخريطة صفحة واحدة بثلاثة أوضاع بأسماء مميزة', () => {
  assert.equal(mapMode({}), 'tree', '«حول عنصر» داخل «شجرة»');
  assert.equal(mapMode({ key: 'council:c1' }), 'tree');
  assert.equal(mapMode({ mt: 'rel' }), 'rel');
  assert.equal(mapMode({ mt: 'graph' }), 'graph');
  assert.deepEqual(MAP_MODES.map(m => m.label), ['شجرة', 'خريطة العلاقات', 'شبكة الكيانات']);
  assert.equal(new Set(MAP_MODES.map(m => m.label)).size, 3, 'لا اسمان متشابهان («شبكة» مرة واحدة)');
  assert.deepEqual(mapToggleHrefs({ f_o: 'o1', key: 'council:c1' }), { tree: '#org?o=o1&f_o=o1&tab=tree&at=council%3Ac1', focus: '#map?f_o=o1&key=council%3Ac1',
    rel: '#map?mt=rel&f_o=o1&key=council%3Ac1', graph: '#map?mt=graph&f_o=o1&key=council%3Ac1' });
  const html = mapToggleHtml({ f_o: 'o1' });
  assert.equal((html.match(/data-mt=/g) || []).length, 3, 'ثلاثة أوضاع');
  assert.match(html, /data-mt="tree" [^>]*aria-current="true"/);
  assert.match(html, /href="#map\?mt=rel&amp;f_o=o1" data-mt="rel"/);
  assert.match(html, />🔗<\/span> خريطة العلاقات</);
  assert.match(html, />🕸<\/span> شبكة الكيانات</);
  assert.match(html, /href="#org\?o=o1&amp;f_o=o1&amp;tab=tree" data-tv="all">/, '«الشجرة كاملة» في صفحة الكيان');
  assert.match(html, /href="#map\?f_o=o1" data-tv="focus" aria-current="true"/, 'وهنا حول عنصر');
  assert.match(mapToggleHtml({ mt: 'rel' }), /href="#councils\?gv=tree&amp;f_o=" data-mt="tree"/, 'من وضع آخر: الشجرة كاملة');
  assert.doesNotMatch(mapToggleHtml({ mt: 'rel' }), /data-tv=/, 'مبدّل الشجرة في وضع «شجرة» وحده');
  /* المسارات القديمة ← الوضع الصحيح بمعاملاتها */
  assert.equal(redirectHash('#relations?rl_o=o_m&rl_a=1&f_o=o1'), '#map?mt=rel&rl_o=o_m&rl_a=1&f_o=o1');
  assert.equal(redirectHash('#map?mt=net&key=item%3Aw1&f_o=o1'), '#map?key=item%3Aw1&f_o=o1');
  assert.equal(redirectHash('#tree?mode=big'), '#councils?gv=tree&f_o=');
  for (const h of ['#map?mt=rel', '#map?mt=graph', '#map?key=item%3Aw1']) assert.equal(redirectHash(h), null, h);
});

test('المراجعة: صلاحية «الشجرة» وبلا كيانات', () => {
  assert.equal(redirectHash('#tree?mode=cards&f_c=c1', { canSeePortfolios: false, canSeeTree: false }), '#board?f_c=c1', 'بلا «الشجرة» لا تُرسل إليها');
  for (const h of ['#tree', '#map?mt=tree', '#tree?mode=big']) assert.equal(redirectHash(h, { canSeeTree: false }), '#map', 'بلا «الشجرة»: حول عنصر');
  assert.equal(redirectHash('#home?f_o=', { orgsEnabled: false }), null, 'بلا كيانات: الملخص صفحته');
  assert.equal(redirectHash('#lenses?lv=org', { orgsEnabled: false }), '#home');
  const noTree = mapToggleHtml({}, { canSeeTree: false });
  assert.match(noTree, /href="#map" data-mt="tree"/, 'بلا «الشجرة»: «شجرة» تفتح «حول عنصر» لا الشجرة كاملة');
  assert.doesNotMatch(noTree, /(gv|tab)=tree|data-tv=/, 'ولا رابط إلى الشجرة كاملة');
  assert.match(noTree, /data-mt="rel"/); assert.match(noTree, /data-mt="graph"/);
});

test('Q3: روابط الخطة القديمة تُحوَّل بفلاترها، والوثيقتان باقيتان', () => {
  assert.equal(redirectHash('#roadmap?view=board&year=2027&bl=growth&bk=design&bs=proposed&bh=late&bq=x&qt=3&f_o=o1'), '#roadmap?pv=board&year=2027&bl=growth&bk=design&bs=proposed&bh=late&bq=x&qt=3&f_o=o1');
  assert.equal(redirectHash('#roadmap?view=formation&f_c=c1'), '#roadmap?pv=year&ys=formation&f_c=c1');
  for (const h of ['#roadmap?pv=year', '#roadmap?pv=board&bl=x', '#roadmap?view=executive&part=goals', '#roadmap?view=overview&year=2027', '#snapshots'])
    assert.equal(redirectHash(h), null, h);
});

/* T4 ب: كل تحويل قفزة واحدة: وجهته لا تُحوَّل، بكل المستويات والصلاحيات والميزات */
test('حارس التحويل: وجهة كل رابط قديم صفحة معتمدة، في القمة وداخل الكيان وبكل الصلاحيات', () => {
  const links = [...REDIRECTS.map(([from]) => from), '#councils?gv=councils', '#councils?gv=brands', '#councils?gv=tree', '#councils?gv=tree&f_o=o1', '#map?mt=tree&f_o=o1&f_c=c1&f_b=b1', '#councils?gv=pf&f_o=o1', '#councils?f_o=o1', '#councils?f_b=b1', '#councils?fq=x&f_o=', '#councils?f_c=a,b',
    '#entities?dr=cell:growth|c1', '#entities?f_o=o1', '#seats?f_c=a', '#seats?sq=x', '#reqs?ql=mine', '#reqs?cv=reqs&gv=pf', '#lenses?lv=pf&lvo=_none&f_o=o1', '#lenses?lvk=vision&lvo=o1', '#lenses?lv=council&lvo=o1',
    '#board?v=xmatrix&cell=o1|growth', '#board?g=ckind&v=rows', '#brands?f_b=', '#brands?b=&f_o=', '#governance?gt=portfolios', '#org?tab=brands', '#org?tab=portfolios&f_o=', '#home?look=orbit', '#home?look=orbit&f_o=o1', '#home?f_o='];
  const perms = [[true, true], [true, false], [false, true], [false, false]];
  let n = 0;
  for (const from of links) for (const levelOrg of ['', 'o1', null]) for (const orgsEnabled of [true, false]) for (const brandsEnabled of [true, false]) for (const [canSeePortfolios, canSeeTree] of perms) {
    const opts = { levelOrg, orgsEnabled, brandsEnabled, canSeePortfolios, canSeeTree };
    const to = redirectHash(from, opts);
    if (to === null) continue;
    assert.doesNotMatch(to, /^#(entities|seats|lenses)\b/, 'صفحة تقاعدت');
    /* الكيان الساري بعد التحويل هو المكتوب في الوجهة */
    const at = orgsEnabled ? new URLSearchParams(to.split('?')[1]).get('f_o') ?? levelOrg : '';
    assert.equal(redirectHash(to, { ...opts, levelOrg: at }), null, `${from} ← ${to} ${JSON.stringify(opts)}`);
    n++;
  }
  assert.ok(n > 500, 'حالات: ' + n);
});

test('T4 ب: الروابط القديمة داخل كيان سارٍ تفتح تبويبها في صفحته', () => {
  const at = (h, o = {}) => redirectHash(h, { levelOrg: 'o1', ...o });
  assert.equal(at('#entities'), '#org?o=o1&f_o=o1');
  assert.equal(at('#entities?dr=cell:growth'), '#org?o=o1&dr=cell%3Agrowth&f_o=o1&tab=portfolios&by=council');
  assert.equal(at('#seats?sq=x'), '#org?o=o1&sq=x&f_o=o1&tab=councils');
  assert.equal(at('#reqs?ql=mine'), '#org?o=o1&ql=mine&f_o=o1&tab=councils&cv=reqs');
  assert.equal(at('#lenses?lv=pf'), '#org?o=o1&f_o=o1&tab=portfolios');
  assert.equal(at('#lenses?lv=pf&lvo=o2'), '#org?o=o2&f_o=o2&tab=portfolios', 'الكيان المكتوب يغلب');
  assert.equal(at('#lenses?lv=org'), '#home?f_o=o1');
  assert.equal(at('#brands'), '#org?o=o1&f_o=o1&tab=brands');
  assert.equal(at('#org'), '#org?o=o1&f_o=o1');
  assert.equal(at('#home?look=orbit'), '#org?o=o1&look=orbit&f_o=o1');
  assert.equal(at('#governance?gt=pf'), '#board?f_o=o1');
  /* «الكيانات» كل الكيانات: المحفوظ لا يحصرها، والمكتوب في الرابط يفتح صفحة كيانه */
  assert.equal(at('#councils'), '#councils?f_o=');
  assert.equal(at('#councils?gv=pf'), '#councils?gv=pf&f_o=');
  assert.equal(at('#councils?f_o=o1'), '#org?o=o1&f_o=o1&tab=councils');
  assert.equal(at('#councils?gv=pf&f_o=o1'), '#org?o=o1&f_o=o1&tab=portfolios');
  assert.equal(at('#councils?f_b=b1'), '#org?o=o1&f_b=b1&f_o=o1&tab=councils');
});

test('T4 ب: بلا «المحافظ» لا تهبط الروابط القديمة على صفحة محجوبة', () => {
  assert.equal(redirectHash('#lenses?lv=pf', { canSeePortfolios: false }), '#councils?gv=tree&f_o=');
  assert.equal(redirectHash('#board?v=xmatrix', { canSeePortfolios: false, canSeeTree: false }), '#councils?gv=councils&f_o=');
  assert.equal(redirectHash('#governance?gt=pf', { canSeePortfolios: false }), '#councils?gv=councils&f_o=');
});
