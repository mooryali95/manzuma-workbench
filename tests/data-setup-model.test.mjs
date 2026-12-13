/* S4 «ترتيب بياناتك»: js/data-setup-model.js وتوحيد حياة الكيان */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/data-setup-model.js';
import { isLiveOrg, liveOrg, orgsList } from '../js/level-model.js';
import { resolveHome } from '../js/hierarchy-model.js';

const full = () => ({
  orgs: [],
  councils: [
    { id: 'c1', name_ar: 'المجلس التنفيذي لمنظومة', org_id: null, kind: 'executive', is_active: true, sort_order: 1 },
    { id: 'c2', name_ar: 'Mahr', org_id: null, kind: 'board', is_active: true, sort_order: 2 },
    { id: 'c3', name_ar: 'محذوف', org_id: null, deleted_at: '2026-01-01' }],
  portfolios: [
    { id: 'p1', council_id: 'c1', kind: 'foundation', name_ar: 'محفظة التأسيس' }, { id: 'p2', council_id: 'c1', kind: 'growth' },
    { id: 'p3', council_id: 'c2', kind: 'نمو' }],
  concepts: [{ id: 'k1', name: 'مفهوم', portfolio_id: 'p2', council_id: 'c1' }],
  products: [{ id: 'pr1', name: 'منتج', parent_id: 'k1' }],
  initiatives: [{ id: 'i1', name: 'قديم', parent_id: 'pr1' }, { id: 'i2', name: 'حديث', parent_id: 'k1', parent_item_id: 'pr1' }],
  projects: [{ id: 'j1', name: 'قديم 2', parent_id: 'pr1', parent_item_id: 'pr1' }, { id: 'j2', name: 'ملتبس', parent_id: 'pr1', parent_item_id: 'x' }]
});

test('مجالس بلا كيان: الحية وحدها، والمرجع إلى كيان محذوف يُعدّ بلا كيان', () => {
  const f = full();
  assert.deepEqual(M.councilsWithoutOrg(f).map(c => c.id), ['c1', 'c2']);
  f.orgs = [{ id: 'o', name_ar: 'قديم', deleted_at: 'x' }]; f.councils[0].org_id = 'o';
  assert.equal(M.councilsWithoutOrg(f).length, 2);
  f.orgs = [{ id: 'o', name_ar: 'معطّل', is_active: false }, { id: 'ok', name_ar: 'حي' }]; f.councils[1].org_id = 'ok';
  assert.deepEqual(M.councilsWithoutOrg(f).map(c => c.id), ['c1'], 'مجلس تحت كيان معطّل يُعرض، وتحت كيان حي لا');
});

test('planMove: كيان جديد في الدفعة نفسها، والمعاينة بالعدد، والمحافظ بلا كتابة', () => {
  const f = full();
  const p = M.planMove(f, ['c1', 'c2'], { newOrg: { id: 'org_m', name_ar: 'منظومة' } });
  assert.equal(p.text, 'سيُنقل 2 مجلس و3 محافظ إلى منظومة');
  assert.equal(p.ops[0].op, 'create'); assert.equal(p.ops[0].table, 'orgs');
  assert.deepEqual(p.ops.slice(1).map(o => [o.table, o.id, o.patch.org_id]), [['councils', 'c1', 'org_m'], ['councils', 'c2', 'org_m']]);
  assert.ok(!p.ops.some(o => o.table === 'portfolios'));
  assert.equal(M.moveText(2, 6, 'منظومة'), 'سيُنقل 2 مجلس و6 محافظ إلى منظومة');
  assert.ok(M.planMove(f, [], { orgId: 'x' }).error);
  assert.ok(M.planMove(f, ['c1'], { orgId: 'nope' }).error);
  assert.ok(M.planMove(f, ['c1'], { newOrg: { id: 'z', name_ar: ' ' } }).error);
  f.orgs = [{ id: 'org_m', name_ar: 'منظومة' }];
  assert.match(M.planMove(f, ['c1'], { newOrg: { id: 'z', name_ar: 'منظومة' } }).error, /موجود/);
  const q = M.planMove(f, ['c1'], { orgId: 'org_m' });
  assert.equal(q.ops.length, 1); assert.equal(q.text, 'سيُنقل 1 مجلس و2 محفظة إلى منظومة');
});

test('kindFixes: البدائل الإنجليزية والعربية إلى المفاتيح القياسية، والقياسي يُترك', () => {
  const k = M.kindFixes(full());
  assert.deepEqual(k.map(x => `${x.table}:${x.id}:${x.from}>${x.to}`).sort(),
    ['councils:c1:executive>exec', 'councils:c2:board>trustees', 'portfolios:p1:foundation>founding', 'portfolios:p3:نمو>growth']);
  assert.deepEqual(M.kindOps(k)[0].patch, { kind: k[0].to });
  const f = full(); f.councils[0].kind = 'custom_x';
  assert.ok(!M.kindFixes(f).some(x => x.id === 'c1'));
});

test('workShapeFixes: القديم إلى الحديث دون تغيير الموطن، والملتبس والحديث يُتركان', () => {
  const f = full();
  const w = M.workShapeFixes(f);
  assert.deepEqual(w.map(x => x.id).sort(), ['i1', 'j1']);
  assert.deepEqual(w.find(x => x.id === 'i1').patch, { parent_id: 'k1', parent_item_id: 'pr1' });
  const before = resolveHome(f.initiatives[0], f);
  const after = resolveHome({ ...f.initiatives[0], ...w[0].patch }, f);
  assert.deepEqual(after, before);
  assert.equal(before.councilId, 'c1');
});

test('creatorError: لا نفس ولا حلقة، والمُنشئ يجب أن يوجد', () => {
  const f = { orgs: [{ id: 'm', name_ar: 'منظومة' }, { id: 'cmo', name_ar: 'CMO' }, { id: 'a', name_ar: 'الأهلية', created_by_org_id: 'm' },
    { id: 'q', name_ar: 'ملكة', created_by_org_id: 'cmo' }, { id: 'd', name_ar: 'محذوف', deleted_at: 'x' }] };
  assert.equal(M.creatorError(f, 'a', 'm'), null);
  assert.equal(M.creatorError(f, 'a', null), null);
  assert.match(M.creatorError(f, 'a', 'a'), /نفسه/);
  assert.match(M.creatorError(f, 'm', 'a'), /حلقة/);
  assert.match(M.creatorError(f, 'a', 'd'), /غير موجود/);
  assert.equal(M.creatorLine(f, f.orgs[2]), '🌱 أنشأه: منظومة');
  assert.equal(M.creatorLine(f, f.orgs[0]), '');
  assert.ok(!M.creatorOptions(f, 'm').some(o => o.id === 'a' || o.id === 'm' || o.id === 'd'));
});

test('حياة الكيان قاعدة واحدة: is_active=false ليس حياً في liveOrg وorgsList', () => {
  const f = { orgs: [{ id: 'on', name_ar: 'أ' }, { id: 'off', name_ar: 'ب', is_active: false }], councils: [] };
  assert.equal(isLiveOrg(f, f.orgs[1]), false);
  assert.equal(liveOrg(f, 'off'), null);
  assert.deepEqual(orgsList(f).map(o => o.id), ['on']);
});

test('اللافتة والملخص', () => {
  assert.equal(M.bannerText(2), 'لديك 2 مجالس بلا كيان — رتّبها');
  assert.equal(M.bannerText(1), 'لديك مجلس واحد بلا كيان — رتّبه');
  assert.equal(M.bannerText(3), 'لديك 3 مجالس بلا كيان — رتّبها');
  assert.deepEqual(M.setupSummary(full()), { noOrg: 2, kinds: 4, works: 2 });
});
