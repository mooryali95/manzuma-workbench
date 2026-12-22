/* S3 «الكيان في كل مكان»: التجميع بالكيان ثم النوع، و«بلا كيان» آخراً، والتسمية عند الالتباس، والمسار الموحّد */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupByEntity, flattenGroups, entityLabeler, isTopLevel, NO_ORG } from '../js/entity-group-model.js';
import { crumbsFor } from '../js/crumbs-model.js';

const full = () => ({
  orgs: [{ id: 'o2', name_ar: 'CMO', sort_order: 2 }, { id: 'o1', name_ar: 'منظومة', sort_order: 1 }, { id: 'o3', name_ar: 'ميت', sort_order: 0, deleted_at: '2026-01-01' }],
  councils: [
    { id: 'c1t', name_ar: 'أمناء منظومة', org_id: 'o1', kind: 'trustees' }, { id: 'c1e', name_ar: 'تنفيذي منظومة', org_id: 'o1', kind: 'exec' },
    { id: 'c2e', name_ar: 'تنفيذي CMO', org_id: 'o2', kind: 'exec' }, { id: 'cx', name_ar: 'Mahr', org_id: null },
    { id: 'cd', name_ar: 'مجلس كيان ميت', org_id: 'o3', kind: 'founding' }, { id: 'c1c', name_ar: 'لجنة', org_id: 'o1', kind: 'committee' }],
  council_kinds: [{ id: 'committee', label_ar: 'لجنة', sort_order: 9 }],
  portfolios: [
    { id: 'p1v', name_ar: 'رؤية', kind: 'vision', council_id: 'c1e' }, { id: 'p1g', name_ar: 'نمو', kind: 'growth', council_id: 'c1e' },
    { id: 'p1f', name_ar: 'تأسيس', kind: 'foundation', council_id: 'c1e' }, { id: 'p2g', name_ar: 'نمو', kind: 'growth', council_id: 'c2e' },
    { id: 'px', name_ar: 'محفظة Mahr', council_id: 'cx' }],
  concepts: [{ id: 'k1', name: 'مفهوم', portfolio_id: 'p1g', council_id: 'c1e' }],
  products: [{ id: 'pr1', name: 'منتج', parent_id: 'k1' }],
  projects: [{ id: 'w1', name: 'مشروع', parent_item_id: 'pr1' }, { id: 'wx', name: 'يتيم', council_id: 'cx' }],
  initiatives: [], brands: [{ id: 'b1', name: 'ملكة', org_id: 'o2' }]
});

test('المحافظ: الكيان بترتيبه ثم النوع تأسيس ← نمو ← رؤية، و«بلا كيان» آخراً', () => {
  const f = full();
  const g = groupByEntity(f.portfolios, p => p.council_id, f);
  assert.deepEqual(g.map(x => x.name), ['منظومة', 'CMO', 'بلا كيان']);
  assert.deepEqual(g[0].kindGroups.map(k => k.kind.label), ['تأسيس', 'نمو', 'رؤية']);
  assert.equal(g[2].key, NO_ORG); assert.equal(g[2].org, null);
  assert.deepEqual(flattenGroups(g).map(p => p.id), ['p1f', 'p1g', 'p1v', 'p2g', 'px']);
});

test('المجالس: تأسيسي ← تنفيذي ← أمناء ← المخصص، والكيان الميت ← «بلا كيان»', () => {
  const f = full();
  const g = groupByEntity(f.councils, c => c.id, f, { kindType: 'council' });
  assert.deepEqual(g.map(x => x.name), ['منظومة', 'CMO', 'بلا كيان']);
  assert.deepEqual(g[0].kindGroups.map(k => k.kind.label), ['تنفيذي', 'أمناء', 'لجنة']);
  assert.deepEqual(flattenGroups(g.slice(2)).map(c => c.id).sort(), ['cd', 'cx']);
});

test('بلا نوع: مجموعة kind=null، وkeepEmptyOrgs يُظهر الكيان الفارغ', () => {
  const f = full();
  const g = groupByEntity([{ id: 'a', c: 'c2e' }], x => x.c, f, { kindType: null, keepEmptyOrgs: true });
  assert.deepEqual(g.map(x => x.name), ['منظومة', 'CMO']);
  assert.equal(g[1].kindGroups[0].kind, null);
});

test('R3: «نمو · منظومة» عند تكرار الاسم في كيانين فقط', () => {
  const f = full();
  const L = entityLabeler(f.portfolios, p => p.name_ar, p => p.council_id, f);
  assert.equal(L(f.portfolios[1]), 'نمو · منظومة');
  assert.equal(L(f.portfolios[3]), 'نمو · CMO');
  assert.equal(L(f.portfolios[0]), 'رؤية');
});

test('isTopLevel: القمة بلا f_o، وداخل كيان لا', () => {
  const f = full();
  const store = { orgsEnabled: true, full: f };
  assert.equal(isTopLevel(store, 'board', {}), true);
  assert.equal(isTopLevel(store, 'board', { f_o: 'o1' }), false);
  assert.equal(isTopLevel({ orgsEnabled: false, full: f }, 'board', {}), false);
});

test('R1 المسار: منظومة قيمة › الكيان › المحفظة › المفهوم › المنتج › العمل، والروابط تضبط المستوى', () => {
  const c = crumbsFor(full(), { kind: 'item', id: 'w1' });
  assert.deepEqual(c.map(x => x.label), ['منظومة قيمة', 'منظومة', 'تنفيذي منظومة', 'نمو', 'مفهوم', 'منتج', 'مشروع']);   /* P1b: المجلس في المسار دائماً */
  assert.equal(c[0].href, '#board?f_o=');
  assert.equal(c[1].href, '#org?o=o1&f_o=o1');
  assert.equal(c[2].href, '#councils?council=c1e', 'المجلس صفحته (تنقل المستوى إليه)');
  assert.equal(c[3].href, '#portfolio?pf=p1g', 'P1b: المحفظة لا تحمل مستوى');
  assert.equal(c.at(-1).current, true);
});

test('R1: مجلس بلا كيان ← «بلا كيان» بلا رابط، والمستويات الغائبة تُتخطّى', () => {
  const f = full();
  const c = crumbsFor(f, { kind: 'item', id: 'wx' });
  assert.deepEqual(c.map(x => x.label), ['منظومة قيمة', 'بلا كيان', 'Mahr', 'يتيم']);
  assert.equal(c[1].href, null);
  assert.deepEqual(crumbsFor(f, { kind: 'portfolio', id: 'p2g' }).map(x => x.label), ['منظومة قيمة', 'CMO', 'تنفيذي CMO', 'نمو']);
  assert.equal(crumbsFor(f, { kind: 'portfolio', id: 'p2g' })[2].href, '#councils?council=c2e');
  assert.deepEqual(crumbsFor(f, { kind: 'council', id: 'c1e' }).map(x => x.label), ['منظومة قيمة', 'منظومة', 'تنفيذي منظومة']);
  assert.deepEqual(crumbsFor(f, { kind: 'concept', id: 'k1' }).map(x => x.label), ['منظومة قيمة', 'منظومة', 'تنفيذي منظومة', 'نمو', 'مفهوم']);
  assert.deepEqual(crumbsFor(f, { kind: 'item', id: 'pr1' }).map(x => x.label), ['منظومة قيمة', 'منظومة', 'تنفيذي منظومة', 'نمو', 'مفهوم', 'منتج']);
  assert.deepEqual(crumbsFor(f, { kind: 'brand', id: 'b1' }).map(x => x.label), ['منظومة قيمة', 'CMO', 'ملكة']);
});

test('extraKinds: دلو إضافي بعد الأنواع (أعمال بلا محفظة) لا يختلط بـ«بلا نوع»', () => {
  const f = full();
  const rows = [{ id: 'loose', c: 'c1e', loose: true }, { id: 'p1g', c: 'c1e', kind: 'growth' }, { id: 'x', c: 'c1e', kind: 'weird' }];
  const g = groupByEntity(rows, r => r.c, f, { extraKinds: [{ id: '_loose', label: 'أعمال بلا محفظة' }], getKind: r => r.loose ? '_loose' : r.kind });
  assert.deepEqual(g[0].kindGroups.map(k => k.kind.label), ['نمو', 'أعمال بلا محفظة', 'بلا نوع']);
});

test('R1: صفحة المحفظة تمر بالمجلس (طريق العودة)', () => {
  const c = crumbsFor(full(), { kind: 'portfolio', id: 'p1g' });
  assert.deepEqual(c.map(x => x.level), ['top', 'org', 'council', 'portfolio']);
});
