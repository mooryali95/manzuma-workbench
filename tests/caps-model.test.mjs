/* مركز الصلاحيات، المرحلة 1 (v6.79): مرآة wb_has_cap وwb_caps_backfill */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAPS, ROLE_CAPS, OWNER_ONLY_CAPS, scopeChain, hasCap, explainCap, deriveGrants, legacyCouncilRole } from '../js/caps-model.js';

const world = {
  itemCouncil: { P1: 'C1', P2: 'C2', P3: 'C3' },
  portfolioCouncil: { F1: 'C1' },
  councilOrg: { C1: 'O1', C2: 'O1', C3: 'O2' },
  deletedOrgs: ['O2']
};
const U = { role: 'viewer' };
const allow = (scope_type, scope_id, o) => ({ scope_type, scope_id, effect: 'allow', ...o });
const deny = (scope_type, scope_id, o) => ({ scope_type, scope_id, effect: 'deny', ...o });

test('scopeChain: project → council → org → platform; deleted org drops', () => {
  assert.deepEqual(scopeChain('project', 'P1', world), [['project', 'P1'], ['council', 'C1'], ['org', 'O1'], ['platform', null]]);
  assert.deepEqual(scopeChain('portfolio', 'F1', world), [['portfolio', 'F1'], ['council', 'C1'], ['org', 'O1'], ['platform', null]]);
  assert.deepEqual(scopeChain('project', 'P3', world), [['project', 'P3'], ['council', 'C3'], ['platform', null]]);
  assert.deepEqual(scopeChain('project', 'X', world), [['project', 'X'], ['platform', null]]);
});

test('owner all; pending/missing/unknown cap nothing', () => {
  assert.equal(hasCap({ role: 'owner' }, [], 'project', 'P1', 'finance.link', world), true);
  assert.equal(hasCap({ role: 'pending' }, [allow('platform', null, { role: 'editor' })], 'council', 'C1', 'read', world), false);
  assert.equal(hasCap(null, [], 'council', 'C1', 'read', world), false);
  assert.equal(hasCap(U, [allow('platform', null, { role: 'viewer' })], 'council', 'C1', 'fly', world), false);
  assert.equal(hasCap(U, [allow('platform', null, { role: 'viewer' })], 'galaxy', 'C1', 'read', world), false);
});

test('inheritance flows down, never up', () => {
  const g = [allow('org', 'O1', { role: 'editor' })];
  assert.equal(hasCap(U, g, 'project', 'P2', 'write', world), true);
  assert.equal(hasCap(U, g, 'council', 'C3', 'read', world), false);
  const low = [allow('project', 'P1', { role: 'editor' })];
  assert.equal(hasCap(U, low, 'project', 'P1', 'write', world), true);
  assert.equal(hasCap(U, low, 'council', 'C1', 'read', world), false);
});

test('explicit deny wins over allow at any level above or at scope', () => {
  const g = [allow('platform', null, { role: 'editor' }), deny('council', 'C1', { cap: 'write' })];
  assert.equal(hasCap(U, g, 'project', 'P1', 'write', world), false);
  assert.equal(hasCap(U, g, 'project', 'P2', 'write', world), true);
  const g2 = [deny('org', 'O1', { role: 'viewer' }), allow('project', 'P1', { role: 'editor' })];
  assert.equal(hasCap(U, g2, 'project', 'P1', 'read', world), false);
  assert.equal(hasCap(U, g2, 'project', 'P1', 'write', world), false, 'no read → nothing');
});

test('expiry: expired allow and expired deny are ignored', () => {
  const now = Date.parse('2026-06-01T00:00:00Z');
  const past = '2026-05-01T00:00:00Z', fut = '2026-07-01T00:00:00Z';
  assert.equal(hasCap(U, [allow('council', 'C1', { role: 'viewer', expires_at: past })], 'council', 'C1', 'read', world, now), false);
  assert.equal(hasCap(U, [allow('council', 'C1', { role: 'viewer', expires_at: fut })], 'council', 'C1', 'read', world, now), true);
  const g = [allow('council', 'C1', { role: 'editor' }), deny('council', 'C1', { cap: 'write', expires_at: past })];
  assert.equal(hasCap(U, g, 'council', 'C1', 'write', world, now), true);
  const ex = explainCap(U, g, 'council', 'C1', 'write', world, now);
  assert.equal(ex.denies.length, 0); assert.equal(ex.expired.length, 1); assert.equal(ex.allows.length, 1);
});

test('PM: no finance by default; finance only with explicit grant and read', () => {
  const pm = [allow('project', 'P1', { role: 'pm' })];
  for (const c of ['read', 'write', 'assign', 'propose']) assert.equal(hasCap(U, pm, 'project', 'P1', c, world), true, c);
  for (const c of ['finance.read', 'finance.link', 'decide', 'delete', 'grant', 'structure'])
    assert.equal(hasCap(U, pm, 'project', 'P1', c, world), false, c);
  assert.equal(hasCap(U, [...pm, allow('project', 'P1', { cap: 'finance.read' })], 'project', 'P1', 'finance.read', world), true);
  assert.equal(hasCap(U, [allow('platform', null, { cap: 'finance.read' })], 'project', 'P1', 'finance.read', world), false, 'finance without read');
});

test('bundles: finance.link and grant only in owner; no non-owner bundle carries finance except finance_viewer', () => {
  for (const [k, caps] of Object.entries(ROLE_CAPS)) {
    if (k === 'owner') { assert.deepEqual(caps, CAPS); continue; }
    assert.ok(!caps.includes('finance.link') && !caps.includes('grant'), k);
    if (k !== 'finance_viewer') assert.ok(!caps.includes('finance.read'), k);
    for (const c of caps) assert.ok(CAPS.includes(c), `${k}:${c}`);
  }
});

test('deriveGrants reproduces legacy council role for every combination (parity)', () => {
  const roles = ['editor', 'contributor', 'viewer'];
  const opt = [undefined, null, ...roles];
  const w = { councilOrg: { C1: 'O1', C2: 'O1', C9: 'O2' }, deletedOrgs: ['O2'] };
  const level = (r) => r === null ? null : (ROLE_CAPS[r] ? r : null);
  let checked = 0, conflicts = 0;
  for (const g of roles) for (const all of [false, true]) for (const cr of opt) for (const or of opt) for (const fin of [false, true]) {
    const user = { role: g, all_councils: all, can_finance: fin };
    const cRows = cr === undefined ? [] : [{ council_id: 'C1', role: cr }];
    const oRows = or === undefined ? [] : [{ org_id: 'O1', role: or }, { org_id: 'O2', role: or }];
    const d = deriveGrants(user, cRows, oRows, w);
    conflicts += d.conflicts.length;
    for (const cid of ['C1', 'C2', 'C9', 'CX']) {
      const legacy = level(legacyCouncilRole(user, cRows, oRows, cid, w));
      if (d.conflicts.some(x => x.council_id === cid)) continue;
      for (const cap of ['read', 'propose', 'write', 'delete', 'decide']) {
        const want = legacy ? ROLE_CAPS[legacy].includes(cap) : false;
        assert.equal(hasCap(user, d.grants, 'council', cid, cap, w), want, JSON.stringify({ g, all, cr, or, cid, cap }));
        checked++;
      }
      assert.equal(hasCap(user, d.grants, 'council', cid, 'finance.read', w), !!legacy && fin);
    }
  }
  assert.ok(checked > 1000 && conflicts > 0);
});

test('deriveGrants: owner and pending produce no rows', () => {
  assert.deepEqual(deriveGrants({ role: 'owner', all_councils: true }).grants, []);
  assert.deepEqual(deriveGrants({ role: 'pending', can_finance: true }).grants, []);
});

test('migration: shadow only, hardened definer functions, append-only log', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_79_caps_shadow.sql', import.meta.url), 'utf8');
  for (const f of ['wb_can_write', 'wb_can_see_council', 'wb_has_finance', 'wb_council_can_write', 'wb_council_role'])
    assert.ok(!new RegExp(`FUNCTION public\\.${f}\\(`).test(sql), `must not redefine ${f}`);
  const defs = sql.match(/SECURITY DEFINER[^$]*/g) || [];
  assert.ok(defs.length >= 5);
  for (const d of defs) assert.ok(/SET search_path = public/.test(d), d.slice(0, 80));
  for (const f of ['wb_has_cap(text, text, text)', 'wb_has_cap_for(uuid, text, text, text)', 'wb_scope_chain(text, text)', 'wb_caps_backfill(boolean)'])
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${f} FROM public, anon`), f);
  assert.ok(/REVOKE ALL ON FUNCTION public\.wb_has_cap_for\(uuid, text, text, text\) FROM public, anon, authenticated/.test(sql));
  assert.ok(/REVOKE ALL ON FUNCTION public\.wb_scope_chain\(text, text\) FROM public, anon, authenticated/.test(sql));
  assert.ok(!/GRANT EXECUTE ON FUNCTION public\.wb_scope_chain/.test(sql), 'scope chain stays internal');
  assert.ok(/wb_grants_owner_caps_chk CHECK \(cap IS NULL OR cap NOT IN \('grant', 'admin\.data'\)\)/.test(sql));
  assert.ok(/wb_grant_log_append_only/.test(sql) && /BEFORE UPDATE OR DELETE ON public\.wb_grant_log/.test(sql));
  for (const [k, caps] of Object.entries(ROLE_CAPS))
    assert.ok(sql.includes(`('${k}',`) && sql.includes(`ARRAY[${caps.map(c => `'${c}'`).join(',')}]`), `wb_roles seed ${k}`);
});

test('owner-only caps cannot be granted to a non-owner, even as a single cap or owner bundle', () => {
  const u = { role: 'editor' };
  const gs = [{ scope_type: 'platform', scope_id: null, role: 'viewer', effect: 'allow' },
    { scope_type: 'platform', scope_id: null, cap: 'grant', effect: 'allow' },
    { scope_type: 'platform', scope_id: null, cap: 'admin.data', effect: 'allow' },
    { scope_type: 'platform', scope_id: null, role: 'owner', effect: 'allow' }];
  for (const c of OWNER_ONLY_CAPS) assert.equal(hasCap(u, gs, 'council', 'C1', c), false, c);
  assert.equal(hasCap(u, gs, 'council', 'C1', 'write'), false);
  assert.equal(hasCap(u, gs, 'council', 'C1', 'read'), true);
});
