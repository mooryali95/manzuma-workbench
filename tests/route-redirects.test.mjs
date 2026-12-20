import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redirectRoute, redirectHash, REDIRECTS, mapToggleHrefs, mapMode, mapToggleHtml } from '../js/route-redirects.js';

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

test('مفتاح «شجرة / شبكة» في الخريطة', () => {
  assert.equal(mapMode({ mt: 'tree' }), 'tree');
  assert.equal(mapMode({}), 'net');
  assert.deepEqual(mapToggleHrefs({ mt: 'tree', f_o: 'o1', key: 'council:c1' }), { tree: '#map?mt=tree&f_o=o1&key=council%3Ac1', net: '#map?f_o=o1&key=council%3Ac1', graph: '#map?mt=graph&f_o=o1&key=council%3Ac1' });
  assert.equal(mapMode({ mt: 'graph' }), 'graph');
  const html = mapToggleHtml({ mt: 'tree', f_o: 'o1' });
  assert.match(html, /data-mt="tree" aria-current="true"/);
  assert.match(html, /href="#map\?f_o=o1" data-mt="net"/);
});

test('المراجعة: صلاحية «الشجرة» وبلا كيانات', () => {
  assert.equal(redirectHash('#tree?mode=cards&f_c=c1', { canSeePortfolios: false, canSeeTree: false }), '#board?f_c=c1', 'بلا «الشجرة» لا تُرسل إلى mt=tree');
  assert.equal(redirectHash('#home?f_o=', { orgsEnabled: false }), '#lenses?lv=org&f_o=', 'بلا كيانات: الوجهة السابقة');
  assert.equal(redirectHash('#lenses?lv=org', { orgsEnabled: false }), null, 'ولا دوران');
  const noTree = mapToggleHtml({}, { canSeeTree: false });
  assert.doesNotMatch(noTree, /data-mt="tree"/, 'زر «الشجرة» مخفي بلا صلاحيتها');
  assert.match(noTree, /data-mt="net"/); assert.match(noTree, /data-mt="graph"/);
});

test('Q3: روابط الخطة القديمة تُحوَّل بفلاترها، والوثيقتان باقيتان', () => {
  assert.equal(redirectHash('#roadmap?view=board&year=2027&bl=growth&bk=design&bs=proposed&bh=late&bq=x&qt=3&f_o=o1'), '#roadmap?pv=board&year=2027&bl=growth&bk=design&bs=proposed&bh=late&bq=x&qt=3&f_o=o1');
  assert.equal(redirectHash('#roadmap?view=formation&f_c=c1'), '#roadmap?pv=year&ys=formation&f_c=c1');
  for (const h of ['#roadmap?pv=year', '#roadmap?pv=board&bl=x', '#roadmap?view=executive&part=goals', '#roadmap?view=overview&year=2027', '#snapshots'])
    assert.equal(redirectHash(h), null, h);
});
