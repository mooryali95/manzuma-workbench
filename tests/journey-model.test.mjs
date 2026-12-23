import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildJourney, isDone } from '../js/journey-model.js';
import { redirectRoute } from '../js/route-redirects.js';
import { opsToolGroups, navKeyOf } from '../js/nav-model.js';

const fixture = () => ({
  workshops: [{ id: 'w1', title: 'ورشة الانطلاق', held_on: '2026-03-01' }, { id: 'w2', title: 'ورشة العمل', held_on: '2026-04-01' }],
  products: [{ id: 'P', name: 'منصة سند', workshop_id: 'w1', graduated_to_org_id: 'oN' }, { id: 'Q', name: 'منتج بلا شيء' }],
  initiatives: [{ id: 'I', name: 'مبادرة', parent_item_id: 'P' }, { id: 'J', name: 'مبادرة بورشة', parent_item_id: 'P', workshop_id: 'w2' },
    { id: 'K', name: 'منجزة', parent_item_id: 'Q', done_at: '2026-06-01' }],
  projects: [{ id: 'L', name: 'مشروع مستقل' }],
  decisions: [{ id: 'd1', item_id: 'P', decided_at: '2026-03-05' }, { id: 'd2', item_id: 'P', decided_at: '2026-03-09' }, { id: 'd3', item_id: 'I', decided_at: '2026-05-01' }],
  tasks: [{ id: 't1', link_level: 'item', link_id: 'P', done: true }, { id: 't2', link_level: 'item', link_id: 'P' },
    { id: 't3', link_level: 'item', link_id: 'P', deleted_at: 'x' }, { id: 't4', link_level: 'item', link_id: 'I', done: true }],
  orgs: [{ id: 'o1', name_ar: 'الأم' }, { id: 'oN', name_ar: 'سند', born_from_item_id: 'P', created_by_org_id: 'o1', born_at: '2026-12-01' }],
  councils: [], portfolios: [], concepts: []
});
const keys = (j) => j.map(s => s.key).join(',');

test('product: full chain in order with counts and links', () => {
  const j = buildJourney(fixture(), { kind: 'item', id: 'P' });
  assert.equal(keys(j), 'workshop,decisions,product,tasks,org');
  assert.equal(j[0].label, 'ورشة «ورشة الانطلاق»'); assert.equal(j[0].date, '2026-03-01'); assert.equal(j[0].href, '#workshops?id=w1');
  assert.equal(j[1].label, 'قرار المجلس (2)'); assert.equal(j[1].href, '#item?id=P&tab=decisions');
  assert.equal(j[2].current, true);
  assert.equal(j[3].label, 'مهام (1/2)'); assert.equal(j[3].href, '#tasks?node=item%3AP&scope=self');
  assert.equal(j[4].label, 'كيان «سند»'); assert.equal(j[4].href, '#org?o=oN&f_o=oN');
});

test('work inherits product workshop; own workshop wins', () => {
  const f = fixture();
  const i = buildJourney(f, { kind: 'item', id: 'I' });
  assert.equal(keys(i), 'workshop,decisions,product,tasks,org');
  assert.equal(i[0].inherited, true); assert.equal(i[0].href, '#workshops?id=w1');
  assert.equal(i[1].label, 'قرار المجلس (1)'); assert.equal(i[3].label, 'مهام (1/1)');
  const jj = buildJourney(f, { kind: 'item', id: 'J' });
  assert.equal(jj[0].href, '#workshops?id=w2'); assert.ok(!jj[0].inherited);
});

test('missing steps hidden; done work ends with ✅', () => {
  const f = fixture();
  assert.equal(keys(buildJourney(f, { kind: 'item', id: 'L' })), '');
  assert.equal(keys(buildJourney(f, { kind: 'item', id: 'Q' })), 'product');
  const k = buildJourney(f, { kind: 'item', id: 'K' });
  assert.equal(keys(k), 'product,done'); assert.equal(k[1].date, '2026-06-01');
  assert.equal(isDone({ orbit_stage: 'handover' }), true);
  assert.deepEqual(buildJourney(f, { kind: 'item', id: 'nope' }), []);
});

test('MI meeting is the origin when there is no workshop (product or inherited)', () => {
  const f = fixture();
  const mi = [{ id: 'm1', state: 'imported', item_id: 'Q', title: 'اجتماع المجلس', started_at: '2026-02-02' }, { id: 'm2', state: 'new', item_id: 'L', title: 'x' }];
  const q = buildJourney(f, { kind: 'item', id: 'Q' }, { mi });
  assert.equal(keys(q), 'meeting,product'); assert.ok(q[0].href.startsWith('#workshops?sub=mi'));
  assert.equal(buildJourney(f, { kind: 'item', id: 'K' }, { mi })[0].inherited, true);
  assert.equal(keys(buildJourney(f, { kind: 'item', id: 'L' }, { mi })), '', 'not imported ⇒ no origin');
});

test('graduated entity: workshop → decisions → product → entity (current)', () => {
  const j = buildJourney(fixture(), { kind: 'org', id: 'oN' });
  assert.equal(keys(j), 'workshop,decisions,product,org');
  assert.equal(j[3].current, true); assert.equal(j[2].href, '#item?id=P');
  assert.deepEqual(buildJourney(fixture(), { kind: 'org', id: 'o1' }), []);
});

test('permissions filter steps', () => {
  const j = buildJourney(fixture(), { kind: 'item', id: 'P' }, { can: (s) => s.key !== 'workshop' && s.key !== 'tasks' });
  assert.equal(keys(j), 'decisions,product,org');
});

test('MI inbox moved into «الورش»: old links redirect, nav entry and section', () => {
  assert.deepEqual(redirectRoute('admin', { tab: 'archive', sub: 'mi', me: 'org_c', mq: 'x' }), { view: 'workshops', params: { sub: 'mi', me: 'org_c', mq: 'x' } });
  assert.equal(redirectRoute('admin', { tab: 'archive', sub: 'library' }), null);
  const mi = opsToolGroups(null, null, 'workshops?sub=mi').flatMap(g => g.items).find(i => i.key === 'mi');
  assert.equal(mi.href, '#workshops?sub=mi'); assert.equal(mi.active, true);
  assert.equal(navKeyOf('workshops?sub=mi'), 'workbench');
});

test('graduated entity whose source product is deleted: no journey', () => {
  const f = fixture(); f.products[0].deleted_at = '2026-12-10';
  assert.deepEqual(buildJourney(f, { kind: 'org', id: 'oN' }), []);
});
