import test from 'node:test';
import assert from 'node:assert/strict';
import { networkFixture } from './fixtures/network.mjs';
import { brandCouncils, brandCouncilPaths, foundsIn } from '../js/brand-journey-model.js';
import { applyLevel, brandCouncilIds, brandScopeCouncilIds, resolveLevel, workHome } from '../js/level-model.js';
import { buildRelations, filterWorks } from '../js/relations-model.js';
import { incomingCouncilCounts, linkedInto, linksOf } from '../js/links-model.js';
import { seatsOfPerson, seatCount } from '../js/seats-model.js';

test('عمل واحد وموطن واحد مع رابطين ومجلس لدى كيان ثانٍ', () => {
  const f = networkFixture();
  const before = structuredClone(f);
  const R = buildRelations(f);
  assert.equal(R.works.length, 1);
  assert.equal(R.works[0].links.length, 2);
  assert.equal(R.places.get('portfolio:growth').home, 1);
  assert.equal(R.places.get('council:founding').home, 0);
  assert.equal(R.places.get('council:founding').linked, 1);
  assert.deepEqual(filterWorks(R, { org: 'host' }).map(w => w.id), ['work']);
  assert.deepEqual(workHome('item', { id: 'work' }, f), { orgId: 'origin', brandId: 'alpha' });
  assert.deepEqual(resolveLevel('item', { id: 'work', f_o: 'host' }, f), { orgId: 'host', brandId: null }, 'P1b: المستوى المختار لا يغيّره فتح العمل');
  assert.equal(resolveLevel('seats', { council: 'founding', f_o: 'origin' }, f).orgId, 'host');
  assert.deepEqual(f, before);
});

test('البراند يحتفظ بأسباب الظهور مع مجلس واحد لكل معرّف', () => {
  const f = networkFixture();
  const all = brandCouncils(f, 'alpha', '', { related: true });
  assert.deepEqual(brandCouncils(f, 'alpha').map(c => c.id), ['founding']);
  assert.deepEqual(all.map(c => c.id), ['founding', 'home']);
  assert.deepEqual(all.map(c => c.seatSum.total), [8, 4]);
  assert.equal(seatCount(f.councils[2]), 6);
  assert.equal(seatsOfPerson(f, 'person').length, 2);
  assert.equal(all[1].portfolio.id, 'growth');
  assert.deepEqual(all[1].workIds, ['work']);
  assert.equal(all[1].direct, false);
  assert.deepEqual(brandScopeCouncilIds(f, 'alpha', 'origin'), ['home']);
  f.councils[0].brand_id = 'alpha';
  assert.equal(brandCouncilPaths(f, 'alpha').length, 2);
  assert.equal(brandCouncilPaths(f, 'alpha')[0].direct, true);
  assert.equal(f.individuals[0].affiliation, 'external');
});

test('لا ظهور لمجلس محجوب أو مؤرشف ولا توريث صلاحيات من رابط العمل', () => {
  const f = networkFixture();
  f.orgs[1].status = 'archived';
  assert.deepEqual(brandCouncilIds(f, 'alpha'), ['home']);
  f.orgs[1].status = 'active';
  f.councils = f.councils.slice(0, 1);
  assert.deepEqual(brandCouncilIds(f, 'alpha'), ['home']);
  assert.deepEqual(buildRelations(f).works[0].links, []);
  f.projects[0].deleted_at = '2027-03-01';
  f.brands[0].portfolio_id = null;
  assert.deepEqual(brandCouncilIds(f, 'alpha'), []);
  f.brand_stages = [{ brand_id: 'alpha', started_on: '2027-01-01', portfolio_id: 'growth' }];
  assert.deepEqual(brandCouncilIds(f, 'alpha'), ['home']);
});

test('خريطة البراند تقصر الأعمال والعدّادات على البراند حتى عند مشاركة المحفظة', () => {
  const f = networkFixture();
  f.projects.push({ ...f.projects[0], id: 'other', brand_id: 'another-brand' });
  const scoped = buildRelations(f, { brandId: 'alpha' });
  assert.equal(buildRelations(f).places.get('portfolio:growth').home, 2);
  assert.deepEqual(scoped.works.map(w => w.id), ['work']);
  assert.deepEqual(applyLevel(f, { orgId: 'origin', brandId: 'alpha' }).works.map(w => w.id), ['work']);
  assert.equal(scoped.places.get('portfolio:growth').home, 1);
  assert.equal(scoped.places.get('council:founding').linked, 1);
});

test('الأدوار الواردة متسقة في الخريطة والمجلس والبراند من دون توسيع مستوى البراند', () => {
  const f = networkFixture();
  f.councils[1].brand_id = null;
  f.item_links.push({ ...f.item_links[0], id: 'repeated' });
  const paths = () => brandCouncils(f, 'alpha', '', { related: true });
  const incoming = paths().find(c => c.id === 'founding');
  assert.equal(incoming.direct, false);
  assert.deepEqual(incoming.linkRoles.map(r => [r.role, r.works.length]), [['founds', 1], ['shares', 1]]);
  assert.deepEqual(brandCouncilIds(f, 'alpha'), ['home']);
  assert.equal(incomingCouncilCounts(f).get('founding'), 1);
  assert.equal(linkedInto(f, 'council', 'founding').length, 1);
  assert.equal(buildRelations(f).works[0].links.length, 2);
  assert.equal(foundsIn(f, 'alpha').length, 1);
  f.orgs[1].status = 'archived';
  assert.deepEqual(paths().map(c => c.id), ['home']);
  assert.deepEqual(linksOf(f, 'work'), []);
  assert.deepEqual(foundsIn(f, 'alpha'), []);
  assert.deepEqual(linkedInto(f, 'council', 'founding'), []);
  assert.equal(incomingCouncilCounts(f).size, 0);
  assert.deepEqual(buildRelations(f).works[0].links, []);
});

test('الرابط إلى عمل آخر يُنسب لموطنه نفسه في الخريطة والبراند والمحفظة', () => {
  const f = networkFixture();
  f.portfolios.push({ id: 'second', council_id: 'other', name_ar: 'المحفظة الثانية' });
  f.projects.push({ id: 'peer', portfolio_override_id: 'second', name: 'المشروع الآخر' });
  f.item_links = [{ id: 'l', item_id: 'work', role: 'depends', target_kind: 'item', target_id: 'peer' }];
  assert.equal(brandCouncilPaths(f, 'alpha', { includeLinks: true }).find(c => c.id === 'other').linkRoles[0].role, 'depends');
  assert.equal(linkedInto(f, 'portfolio', 'second')[0].id, 'work');
  assert.equal(incomingCouncilCounts(f).get('other'), 1);
  assert.equal(buildRelations(f).places.get('portfolio:second').linked, 1);
  f.projects[1].deleted_at = '2026-01-01';
  assert.deepEqual(linksOf(f, 'work'), []);
  assert.equal(incomingCouncilCounts(f).size, 0);
  assert.deepEqual(linkedInto(f, 'portfolio', 'second'), []);
});

test('التبعية داخل المحفظة تظهر في تفاصيل العمل دون إضافة عمل وارد أو مسار مكرر', () => {
  const f = networkFixture();
  f.projects.push({ id: 'peer', parent_id: 'idea', name: 'عمل آخر' });
  f.item_links = [{ id: 'local', item_id: 'work', role: 'depends', target_kind: 'item', target_id: 'peer' }];
  assert.equal(linksOf(f, 'work')[0].name, 'عمل آخر');
  assert.equal(incomingCouncilCounts(f).size, 0);
  assert.equal(linkedInto(f, 'portfolio', 'growth').length, 0);
  assert.equal(buildRelations(f).works.some(w => w.shared), false);
});
