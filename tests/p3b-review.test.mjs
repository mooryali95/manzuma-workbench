/* v6_115: ما أصلحته المراجعة المستقلة للمرحلة 3ب. كل فحص هنا يفشل على الشيفرة قبل الإصلاح — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const mem = {};
globalThis.localStorage ??= { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const F = { sharing: true, governance: true, resources: true };

test('keepAffiliation: «تراجع» يطلب المحفوظ لمن لم يكن داخلياً وصار داخلياً، ولا يمس غيره', async () => {
  const { keepAffiliation } = await import('../js/seat-affiliation.js');
  const calls = [], council = { id: 'c1', org_id: 'o1' }, row = (individual_id, affiliation) => ({ org_id: 'o1', individual_id, affiliation });
  const store = { full: { features: F, resource_orgs: [row('ext', 'external'), row('in', 'internal')] }, adapter: { seatUndo: async (...a) => { calls.push(a); return true; } }, reload: async () => { calls.push('reload'); } };
  const back = keepAffiliation(store, ['ext', 'in', 'none', null].map(id => ({ council, id })));
  store.full.resource_orgs = [row('ext', 'internal'), row('in', 'internal')];
  await back(); assert.deepEqual(calls, [['c1', 'ext'], 'reload']);
  store.full.resource_orgs = [row('ext', 'external')]; calls.length = 0; await back(); assert.deepEqual(calls, []);
  /* بلا الترحيل: لا شيء */
  const off = { ...store, full: { features: {}, resource_orgs: [] } }, b2 = keepAffiliation(off, [{ council, id: 'ext' }]);
  off.full.resource_orgs = [row('ext', 'internal')]; await b2(); assert.deepEqual(calls, []);
});

test('ذاكرة المقعد لا تقرؤها واجهة: القاعدة لا ترسلها', () => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(new URL(e.name + '/', d)) : [new URL(e.name, d)]));
  const users = walk(new URL('../js/', import.meta.url)).filter(f => /seat_prev/.test(readFileSync(f, 'utf8'))).map(f => f.pathname.split('/').pop());
  assert.deepEqual(users, ['local-sharing.js']);
});

test('mergeTies: مهمة كتبها غيري لا تمنع الدمج، وانتماء المقعد المثبت لا يمنعه', async () => {
  const { mergeTies } = await import('../js/resources-actions.js');
  const store = { myUserId: 'me', adapter: {}, full: { features: F, councils: [{ id: 'c1', org_id: 'o1' }], council_seats: [{ id: 's', council_id: 'c1', individual_id: 'p', status: 'confirmed' }],
    resource_orgs: [{ org_id: 'o1', individual_id: 'p', affiliation: 'internal' }], tasks: [{ id: 't', owner_id: 'u2', assignee_individual_id: 'p' }] } };
  assert.deepEqual(await mergeTies(store, { id: 'p' }), []);
  store.full.tasks.push({ id: 'm', owner_id: 'me', assignee_individual_id: 'p' }); store.full.resource_orgs.push({ org_id: 'o2', individual_id: 'p', affiliation: 'internal' });
  assert.deepEqual(await mergeTies(store, { id: 'p' }), ['انتماء إلى كيان', 'مهام كتبتها أنت']);
});
