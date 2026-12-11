import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf, linksOf, linkedInto, linkProblem, linkRecord, parseTargetKey, targetCouncil, LINK_ROLES } from '../js/links-model.js';

/* «بناء الأهلية»: موطنه نمو منظومة، ويؤسس لمجلس أمناء CMO */
const F = () => ({
  councils: [{ id: 'c_m', name_ar: 'منظومة' }, { id: 'c_cmo', name_ar: 'أمناء CMO' }],
  portfolios: [{ id: 'pf_g', name_ar: 'النمو', council_id: 'c_m' }, { id: 'pf_f', name_ar: 'التأسيس', council_id: 'c_cmo' }],
  concepts: [{ id: 'dl_g', name: 'عام', portfolio_id: 'pf_g', council_id: 'c_m', is_default_line: true },
    { id: 'k_f', name: 'خط التأسيس', portfolio_id: 'pf_f', council_id: 'c_cmo' }],
  initiatives: [{ id: 'w1', name: 'بناء الأهلية', parent_id: 'dl_g', is_active: true },
    { id: 'w2', name: 'عمل محلي', parent_id: 'k_f', is_active: true },
    { id: 'w3', name: 'مؤرشف', parent_id: 'dl_g', is_active: false }],
  projects: [],
  item_links: [
    { id: 'l1', item_id: 'w1', target_kind: 'council', target_id: 'c_cmo', role: 'founds' },
    { id: 'l2', item_id: 'w1', target_kind: 'portfolio', target_id: 'pf_f', role: 'serves' },
    { id: 'l3', item_id: 'w1', target_kind: 'council', target_id: 'c_m', role: 'shares', deleted_at: '2026-01-01' },
    { id: 'l4', item_id: 'w3', target_kind: 'portfolio', target_id: 'pf_f', role: 'serves' }]
});

test('الموطن: المحفظة · المجلس، والخط العام لا يظهر', () => {
  const f = F();
  const h = homeOf(f, f.initiatives[0]);
  assert.equal(h.label, 'النمو · منظومة');
  assert.equal(h.portfolioId, 'pf_g');
  assert.equal(h.href, '#portfolio?pf=pf_g');
});

test('روابط العمل: الحية فقط، مرتبة بالدور', () => {
  const ls = linksOf(F(), 'w1');
  assert.deepEqual(ls.map(l => [l.role, l.name]), [['founds', 'أمناء CMO'], ['serves', 'التأسيس']]);
  assert.equal(ls[0].role_ar, LINK_ROLES.founds.ar);
});

test('المرتبط بمكان: يظهر هناك مرة واحدة بأدواره، لا المؤرشف ولا ما موطنه هنا', () => {
  const f = F();
  const inPf = linkedInto(f, 'portfolio', 'pf_f');
  assert.deepEqual(inPf.map(r => r.id), ['w1'], 'w3 مؤرشف');
  assert.equal(inPf[0].home.label, 'النمو · منظومة');
  const inC = linkedInto(f, 'council', 'c_cmo');
  assert.deepEqual(inC.map(r => r.id), ['w1']);
  assert.deepEqual(inC[0].roles.map(r => r.role).sort(), ['founds', 'serves'], 'رابط المجلس ورابط محفظته يجتمعان');
  assert.deepEqual(linkedInto(f, 'council', 'c_m').map(r => r.id), [], 'موطنه هنا والرابط المفكوك لا يُعدّ');
  /* رابط إلى مفهوم يظهر في محفظته */
  f.item_links.push({ id: 'l5', item_id: 'w1', target_kind: 'concept', target_id: 'k_f', role: 'depends' });
  assert.deepEqual(linkedInto(f, 'portfolio', 'pf_f')[0].roles.map(r => r.role).sort(), ['depends', 'serves']);
});

test('قواعد الرابط: لا نفسه، ولا موطنه، ولا تكرار بالدور نفسه', () => {
  const f = F(); const w1 = f.initiatives[0];
  assert.match(linkProblem(f, w1, 'item', 'w1', 'serves'), /بنفسه/);
  assert.match(linkProblem(f, w1, 'portfolio', 'pf_g', 'serves'), /موطنه/);
  assert.match(linkProblem(f, w1, 'council', 'c_m', 'serves'), /مجلس موطنه/);
  assert.match(linkProblem(f, w1, 'council', 'c_cmo', 'founds'), /موجود/);
  assert.equal(linkProblem(f, w1, 'council', 'c_cmo', 'serves'), null, 'دور آخر للهدف نفسه مسموح');
  assert.match(linkProblem(f, w1, 'brand', 'b', 'serves'), /اختر/);
  assert.match(linkProblem(f, w1, 'council', 'c_cmo', 'x'), /دور/);
});

test('صف الرابط يحمل مجلس الهدف لسياسة القراءة', () => {
  const f = F();
  assert.equal(targetCouncil(f, 'concept', 'k_f'), 'c_cmo');
  assert.equal(targetCouncil(f, 'item', 'w2'), 'c_cmo');
  const r = linkRecord(f, f.initiatives[0], 'portfolio', 'pf_f', 'serves');
  assert.deepEqual(r, { item_id: 'w1', target_kind: 'portfolio', target_id: 'pf_f', target_council_id: 'c_cmo', role: 'serves', note: null });
  assert.deepEqual(parseTargetKey('council:c_cmo'), { kind: 'council', id: 'c_cmo' });
  assert.equal(parseTargetKey('brand:b1'), null);
  assert.equal(parseTargetKey('cmo:cmo'), null);
});
