/* T3 «لغة واحدة»: المسرد ودوال العرض (js/terms.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TERMS, trackLabel, fixCouncilName, stripOrgSuffix, displayName, trackCouncil, countsLine, setDisplayScope, nameText, saidIn } from '../js/terms.js';
import { escapeText } from '../js/utils.js';
import { TEMPLATE } from '../js/store.js';
import { buildHierarchy } from '../js/tasks-model.js';
import { crumbsFor } from '../js/crumbs-model.js';
import { targetName, homeOf } from '../js/links-model.js';
import { ctxSummary } from '../js/context-model.js';
import { deriveScope } from '../js/scope-sync.js';
import { completionTaskRec, openCompletionTask } from '../js/seats-model.js';

test('المسرد: «المسارات» للأنواع و«المحافظ» للسجلات', () => {
  assert.equal(TERMS.track.plural, 'المسارات');
  assert.equal(TERMS.portfolio.plural, 'المحافظ');
});

test('اسم المسار من النوع أو من صف المحفظة', () => {
  assert.equal(trackLabel('growth'), 'نمو');
  assert.equal(trackLabel({ kind: 'foundation' }), 'تأسيس');
  assert.equal(trackLabel({ name_ar: 'محفظة الرؤية — منظومة' }), 'رؤية');
  assert.equal(trackLabel(null), '');
});

test('«المجلس الأمناء» ← «مجلس الأمناء» ولا يمس غيره', () => {
  assert.equal(fixCouncilName('المجلس الأمناء — منظومة'), 'مجلس الأمناء — منظومة');
  assert.equal(fixCouncilName('المجلس الامناء لـCMO'), 'مجلس الامناء لـCMO');
  assert.equal(fixCouncilName('المجلس التنفيذي'), 'المجلس التنفيذي');
  assert.equal(fixCouncilName(null), '');
});

test('لاحقة الكيان تُحذف داخل نطاقه فقط', () => {
  assert.equal(stripOrgSuffix('المجلس التنفيذي — منظومة', 'منظومة'), 'المجلس التنفيذي');
  assert.equal(stripOrgSuffix('نمو · منظومة', 'منظومة'), 'نمو');
  /* نهاية الاسم فقط: لا حذف في وسط النص */
  assert.equal(stripOrgSuffix('قرار المجلس الأمناء — منظومة، ثم التالي', 'منظومة'), 'قرار المجلس الأمناء — منظومة، ثم التالي');
  assert.equal(stripOrgSuffix('المجلس التنفيذي — CMO', 'منظومة'), 'المجلس التنفيذي — CMO');
  assert.equal(stripOrgSuffix('عام · منظومة قيمة', 'منظومة'), 'عام · منظومة قيمة');
  assert.equal(stripOrgSuffix('منظومة', 'منظومة'), 'منظومة');
  assert.equal(stripOrgSuffix('المجلس التنفيذي — منظومة', ''), 'المجلس التنفيذي — منظومة');
});

test('displayName: يصحّح ويحذف لاحقة كيان النطاق', () => {
  assert.equal(displayName({ name_ar: 'المجلس الأمناء — منظومة' }, { name_ar: 'منظومة' }), 'مجلس الأمناء');
  assert.equal(displayName('المجلس الأمناء — منظومة'), 'مجلس الأمناء — منظومة');
});

test('الزوج «المسار · المجلس» واسم واحد عند التطابق', () => {
  assert.equal(trackCouncil('نمو', 'المجلس التنفيذي'), 'نمو · المجلس التنفيذي');
  assert.equal(trackCouncil('رؤية', 'المجلس الأمناء'), 'رؤية · مجلس الأمناء');
  assert.equal(trackCouncil('تأسيس', 'مجلس التأسيس'), 'مجلس التأسيس');
  assert.equal(trackCouncil('', 'المجلس التنفيذي'), 'المجلس التنفيذي');
  assert.equal(trackCouncil('نمو', ''), 'نمو');
});

test('الأعداد بمعدودها', () => {
  assert.equal(countsLine({ track: 3, portfolio: 15 }), '3 مسارات · 15 محفظة');
  assert.equal(countsLine({ track: 3, portfolio: 4 }), '3 مسارات · 4 محافظ');
  assert.equal(countsLine({ portfolio: 1 }), 'محفظة واحدة');
});

test('escapeText هروب فقط؛ nameText للأسماء بالنطاق المحيط', () => {
  setDisplayScope('منظومة');
  assert.equal(escapeText('المجلس الأمناء — منظومة، ملاحظة <b>'), 'المجلس الأمناء — منظومة، ملاحظة &lt;b&gt;');
  assert.equal(nameText('المجلس الأمناء — منظومة'), 'مجلس الأمناء');
  assert.equal(nameText('مفهوم — منظومة · منتج (منظومة)'), 'مفهوم · منتج (منظومة)');
  assert.equal(nameText('المجلس التنفيذي — CMO'), 'المجلس التنفيذي — CMO');
  assert.equal(nameText('تأسيس · منظومة'), 'تأسيس');
  assert.equal(nameText('منظومة'), 'منظومة');
  setDisplayScope('');
  assert.equal(nameText('المجلس الأمناء — منظومة'), 'مجلس الأمناء — منظومة');
});

test('القالب القياسي لا يولّد «المجلس الأمناء»', () => {
  for (const t of TEMPLATE) assert.equal(fixCouncilName(t.councilName), t.councilName);
});

test('saidIn: ما قاله الاسم لا يُعاد بعده', () => {
  const n = 'المجلس التنفيذي — ملكة';
  assert.ok(saidIn(n, 'تنفيذي')); assert.ok(saidIn(n, 'ملكة'));
  assert.ok(!saidIn(n, 'نمو')); assert.ok(!saidIn(n, 'ملكة العطور')); assert.ok(!saidIn(n, ''));
});

test('اسم المجلس من نماذج العرض مصحَّح، والسجل المخزّن كما هو', () => {
  const council = { id: 'c1', name_ar: 'المجلس الأمناء — منظومة', org_id: 'o1', is_active: true };
  const full = { orgs: [{ id: 'o1', name_ar: 'منظومة' }], councils: [council], portfolios: [{ id: 'p1', name_ar: 'محفظة', council_id: 'c1', is_active: true }],
    concepts: [], products: [], initiatives: [], projects: [{ id: 'w1', name: 'عمل', portfolio_override_id: 'p1', council_id: 'c1', is_active: true }], tasks: [], item_links: [], council_seats: [] };
  const good = 'مجلس الأمناء — منظومة';
  assert.equal(buildHierarchy(full, full.councils).nodes.get('council:c1').name, good);
  assert.ok(crumbsFor(full, { kind: 'council', id: 'c1' }).some(x => x.label === good));
  assert.ok(crumbsFor(full, { kind: 'item', id: 'w1' }).some(x => x.level === 'council' && x.label === good));
  assert.equal(targetName(full, 'council', 'c1'), good);
  assert.match(homeOf(full, full.projects[0]).label, /مجلس الأمناء — منظومة$/);
  assert.ok(!homeOf(full, full.projects[0]).label.includes('المجلس'));
  assert.ok(ctxSummary({ per: '', tags: { c: ['c1'] } }, full).endsWith(good));
  assert.equal(deriveScope('board', { f_c: 'c1' }, { full, councils: full.councils, orgs: full.orgs }).label.council, good);
  assert.equal(council.name_ar, 'المجلس الأمناء — منظومة');
});

test('مهمة الإكمال: عنوانها الجديد بالاسم المصحَّح، والمفتوحة بالعنوان القديم تُعرف فلا تتكرر', () => {
  const council = { id: 'c1', name_ar: 'المجلس الأمناء — منظومة', seat_count: 3 };
  const full = { councils: [council], council_seats: [], individuals: [], tasks: [] };
  assert.ok(completionTaskRec(full, council).title.startsWith('أكمل مقاعد «مجلس الأمناء — منظومة»'));
  for (const w of ['أكمل مقاعد «المجلس الأمناء — منظومة»: 3', 'أكمل مجلس «مجلس الأمناء — منظومة» — المقاعد']) {
    full.tasks = [{ id: 't1', title: w, link_level: 'council', link_id: 'c1', done: false }];
    assert.equal(openCompletionTask(full, council)?.id, 't1', w);
  }
});
