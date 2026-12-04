import test from 'node:test';
import assert from 'node:assert/strict';
import { proposeOrgs, councilKey, inferCouncilKind, inferPortfolioKind, planSize, reassign } from '../js/structure-wizard-model.js';

const C = (id, name_ar, so, extra = {}) => ({ id, name_ar, sort_order: so, ...extra });
const councils = [C('c_m', 'المجلس التنفيذي لمنظومة', 1), C('c_b', 'مجلس بصيرة', 2), C('c_r', 'مجلس رواد', 3), C('c_h', 'Mahr', 4)];
const portfolios = [
  { id: 'pf_g', name_ar: 'محفظة النمو', council_id: 'c_m' },
  { id: 'pf_v', name_ar: 'محفظة الرؤية', council_id: 'c_m' },
  { id: 'pf_x', name_ar: 'محفظة عامة', council_id: 'c_b' }];

test('المفتاح والنوع', () => {
  assert.equal(councilKey('المجلس التنفيذي - م ن ظ و م ة'), councilKey('منظومة'));
  assert.equal(councilKey('Mahr'), councilKey('مهر'));
  assert.equal(inferCouncilKind('مجلس الأمناء'), 'trustees');
  assert.equal(inferCouncilKind('مجلس التأسيس'), 'founding');
  assert.equal(inferCouncilKind('مجلس بصيرة'), 'exec');
  assert.equal(inferPortfolioKind('محفظة النمو', 'trustees'), 'growth');
  assert.equal(inferPortfolioKind('محفظة عامة', 'trustees'), 'vision');
});

test('قرار المالك: منظومة وبصيرة ومهر كيانات، ورواد براند تحت منظومة', () => {
  const p = proposeOrgs({ councils, portfolios, brands: [] });
  assert.deepEqual(p.orgsToCreate.map(o => o.name_ar).sort(), ['بصيرة', 'منظومة الخبرة', 'مهر'].sort());
  assert.equal(p.orgsToCreate.find(o => o.name_ar === 'منظومة الخبرة').has_finance, true);
  const mz = p.orgsToCreate.find(o => o.name_ar === 'منظومة الخبرة').id;
  assert.equal(p.brandsToCreate.length, 1);
  assert.equal(p.brandsToCreate[0].name, 'رواد');
  assert.equal(p.brandsToCreate[0].org_id, mz);
  /* مجلس رواد يبقى ويُلحق بمنظومة (لا حذف) */
  assert.equal(p.councilPatches.find(x => x.id === 'c_r').org_id, mz);
  assert.equal(p.councilPatches.length, 4);
  assert.deepEqual(p.portfolioPatches.map(x => [x.id, x.kind]), [['pf_g', 'growth'], ['pf_v', 'vision'], ['pf_x', 'growth']]);
  assert.ok(planSize(p) > 0);
});

test('براند رواد قائم يُلحق ولا يُنشأ', () => {
  const p = proposeOrgs({ councils, portfolios: [], brands: [{ id: 'b_r', name: 'رواد' }] });
  assert.equal(p.brandsToCreate.length, 0);
  assert.equal(p.brandPatches[0].id, 'b_r');
});

test('آمن للتكرار: المجالس المربوطة لا يُقترح لها شيء، والكيان القائم يُعاد استعماله', () => {
  const orgs = [{ id: 'o1', name_ar: 'منظومة الخبرة' }];
  const done = councils.map(c => ({ ...c, org_id: 'o1', kind: 'exec' }));
  const p = proposeOrgs({ councils: done, portfolios: portfolios.map(x => ({ ...x, kind: 'growth' })), orgs });
  assert.equal(planSize(p), 0);
  const p2 = proposeOrgs({ councils: [councils[0]], orgs });
  assert.equal(p2.orgsToCreate.length, 0);
  assert.equal(p2.councilPatches[0].org_id, 'o1');
});

test('مجلس غير معروف يصير كياناً مقترحاً، وإعادة التعيين تُسقط الكيان غير المستعمل', () => {
  const p = proposeOrgs({ councils: [...councils, C('c_j', 'مجلس جود', 5)] });
  const row = p.rows.find(r => r.councilId === 'c_j');
  assert.equal(row.proposal, true);
  assert.equal(row.orgName, 'جود');
  const mz = p.orgsToCreate.find(o => o.name_ar === 'منظومة الخبرة').id;
  const q = reassign(p, 'c_j', mz);
  assert.ok(!q.orgsToCreate.some(o => o.name_ar === 'جود'));
});
