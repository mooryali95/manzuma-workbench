import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redirectRoute, redirectHash, REDIRECTS, mapToggleHrefs, mapMode, mapTreeView, mapToggleHtml, MAP_MODES } from '../js/route-redirects.js';

test('خريطة التحويل: كل مسار قديم ← صفحته المعتمدة', () => {
  for (const [from, to] of REDIRECTS) assert.equal(redirectHash(from), to, from);
});

test('التحويل يحفظ المعاملات والمستوى (f_o/f_b)', () => {
  assert.equal(redirectHash('#tree?mode=big&f_o=o1&f_b=b1&hb=b2'), '#map?mt=tree&f_o=o1&f_b=b1&hb=b2');
  assert.equal(redirectHash('#tree?f_o=&f_c=c1'), '#map?mt=tree&f_o=&f_c=c1');
  assert.equal(redirectHash('#board?v=xmatrix&f_o=o1&f_b=b1&cols=a'), '#lenses?lv=pf&f_o=o1&f_b=b1&cols=a');
  assert.equal(redirectHash('#board?g=ckind&f_o=o1&gc=1'), '#lenses?lv=council&f_o=o1&gc=1');
  assert.equal(redirectHash('#lenses?lv=org&f_o=&f_b='), '#home?f_o=&f_b=');
  assert.equal(redirectHash('#tree?mode=cards&f_c=c1&x=1'), '#board?f_c=c1', 'البطاقات: f_* وحدها');
  assert.equal(redirectHash('#tree?mode=cards&f_c=c1', { canSeePortfolios: false }), '#map?mt=tree&f_c=c1');
});

test('المسارات المعتمدة لا تُحوَّل', () => {
  for (const h of ['#map', '#map?mt=tree', '#lenses?lv=pf', '#lenses?lv=council', '#lenses', '#board', '#board?g=org', '#board?g=pkind', '#board?v=matrix', '#matrix', '#home', '#org?o=o1', '#admin?tab=access'])
    assert.equal(redirectHash(h), null, h);
  assert.equal(redirectRoute('admin', { tab: 'works' }), null);   /* R5: structure/tags صارا #build و#tags (اختبار OPS_REDIRECTS) */
});

test('T5: الخريطة صفحة واحدة بثلاثة أوضاع بأسماء مميزة', () => {
  assert.equal(mapMode({ mt: 'tree' }), 'tree');
  assert.equal(mapMode({}), 'tree', '«حول عنصر» داخل «شجرة»');
  assert.equal(mapMode({ key: 'council:c1' }), 'tree');
  assert.equal(mapMode({ mt: 'rel' }), 'rel');
  assert.equal(mapMode({ mt: 'graph' }), 'graph');
  assert.equal(mapTreeView({ mt: 'tree' }), 'all');
  assert.equal(mapTreeView({}), 'focus');
  assert.deepEqual(MAP_MODES.map(m => m.label), ['شجرة', 'خريطة العلاقات', 'شبكة الكيانات']);
  assert.equal(new Set(MAP_MODES.map(m => m.label)).size, 3, 'لا اسمان متشابهان («شبكة» مرة واحدة)');
  assert.deepEqual(mapToggleHrefs({ mt: 'tree', f_o: 'o1', key: 'council:c1' }), { tree: '#map?mt=tree&f_o=o1&key=council%3Ac1', focus: '#map?f_o=o1&key=council%3Ac1',
    rel: '#map?mt=rel&f_o=o1&key=council%3Ac1', graph: '#map?mt=graph&f_o=o1&key=council%3Ac1' });
  const html = mapToggleHtml({ mt: 'tree', f_o: 'o1' });
  assert.equal((html.match(/data-mt=/g) || []).length, 3, 'ثلاثة أوضاع');
  assert.match(html, /data-mt="tree" [^>]*aria-current="true"/);
  assert.match(html, /href="#map\?mt=rel&amp;f_o=o1" data-mt="rel"/);
  assert.match(html, />🔗<\/span> خريطة العلاقات</);
  assert.match(html, />🕸<\/span> شبكة الكيانات</);
  assert.match(html, /data-tv="all" aria-current="true"/, 'داخل «شجرة»: الشجرة كاملة');
  assert.match(html, /href="#map\?f_o=o1" data-tv="focus"/, '… أو حول عنصر');
  assert.doesNotMatch(mapToggleHtml({ mt: 'rel' }), /data-tv=/, 'مبدّل الشجرة في وضع «شجرة» وحده');
  /* المسارات القديمة ← الوضع الصحيح بمعاملاتها */
  assert.equal(redirectHash('#relations?rl_o=o_m&rl_a=1&f_o=o1'), '#map?mt=rel&rl_o=o_m&rl_a=1&f_o=o1');
  assert.equal(redirectHash('#map?mt=net&key=item%3Aw1&f_o=o1'), '#map?key=item%3Aw1&f_o=o1');
  assert.equal(redirectHash('#tree?mode=big'), '#map?mt=tree');
  for (const h of ['#map?mt=rel', '#map?mt=graph', '#map?key=item%3Aw1']) assert.equal(redirectHash(h), null, h);
});

test('المراجعة: صلاحية «الشجرة» وبلا كيانات', () => {
  assert.equal(redirectHash('#tree?mode=cards&f_c=c1', { canSeePortfolios: false, canSeeTree: false }), '#board?f_c=c1', 'بلا «الشجرة» لا تُرسل إلى mt=tree');
  assert.equal(redirectHash('#home?f_o=', { orgsEnabled: false }), '#lenses?lv=org&f_o=', 'بلا كيانات: الوجهة السابقة');
  assert.equal(redirectHash('#lenses?lv=org', { orgsEnabled: false }), null, 'ولا دوران');
  const noTree = mapToggleHtml({}, { canSeeTree: false });
  assert.match(noTree, /href="#map" data-mt="tree"/, 'بلا «الشجرة»: «شجرة» تفتح «حول عنصر» لا الشجرة كاملة');
  assert.doesNotMatch(noTree, /mt=tree|data-tv=/, 'ولا رابط إلى الشجرة كاملة');
  assert.match(noTree, /data-mt="rel"/); assert.match(noTree, /data-mt="graph"/);
});

test('Q3: روابط الخطة القديمة تُحوَّل بفلاترها، والوثيقتان باقيتان', () => {
  assert.equal(redirectHash('#roadmap?view=board&year=2027&bl=growth&bk=design&bs=proposed&bh=late&bq=x&qt=3&f_o=o1'), '#roadmap?pv=board&year=2027&bl=growth&bk=design&bs=proposed&bh=late&bq=x&qt=3&f_o=o1');
  assert.equal(redirectHash('#roadmap?view=formation&f_c=c1'), '#roadmap?pv=year&ys=formation&f_c=c1');
  for (const h of ['#roadmap?pv=year', '#roadmap?pv=board&bl=x', '#roadmap?view=executive&part=goals', '#roadmap?view=overview&year=2027', '#snapshots'])
    assert.equal(redirectHash(h), null, h);
});
