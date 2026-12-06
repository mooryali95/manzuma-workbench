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
  /* البذرة السارية: آخر ترحيل يكتب wb_roles (v6_85 أضاف قدرات اللقطات) */
  const seed = readFileSync(new URL('../supabase/migrations/v6_85_snap_core.sql', import.meta.url), 'utf8');
  for (const [k, caps] of Object.entries(ROLE_CAPS))
    assert.ok(seed.includes(`('${k}',`) && seed.includes(`ARRAY[${caps.map(c => `'${c}'`).join(',')}]`), `wb_roles seed ${k}`);
  for (const c of CAPS) assert.ok(seed.includes(`'${c}'`), `wb_grants_cap_check ${c}`);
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

/* ═══ v6.80 · المرحلة 4 (الظل): الشارح والمعاينة والتحقق — مرآة wb_explain_cap وwb_grants_preview وwb_grant_set ═══ */
import { explainRows, decisionCode, cellState, validateChange, applyChanges, descendants, previewChanges, groupPreview,
  inverseChange, matrixColumns, worldFrom, logRows, roleFor, effectiveCaps, CAP_LABEL, GRANTABLE_ROLES } from '../js/caps-model.js';

const W2 = { councilOrg: { C1: 'O1', C2: 'O1', C3: null }, portfolioCouncil: { F1: 'C1', F2: 'C2', F3: 'C3' }, orgs: ['O1'], councils: ['C1', 'C2', 'C3'] };
const NOW = Date.parse('2026-12-05T00:00:00Z');
const g = (id, o) => ({ id, user_id: 'u1', effect: 'allow', ...o });

test('explainRows: chain rows by depth, then the decision row; decision agrees with hasCap for every cap', () => {
  const gs = [g(1, { scope_type: 'org', scope_id: 'O1', role: 'viewer', reason: 'r' }),
    g(2, { scope_type: 'council', scope_id: 'C1', cap: 'write' }),
    g(3, { scope_type: 'portfolio', scope_id: 'F1', cap: 'finance.read', expires_at: '2026-01-01T00:00:00Z' })];
  const rows = explainRows(U, gs, 'portfolio', 'F1', 'write', W2, NOW);
  assert.deepEqual(rows.map(r => [r.depth, r.scope_type, r.grant_id, r.covers]), [[1, 'council', 2, 'cap'], [2, 'org', 1, 'read'], [-1, 'decision', null, null]]);
  assert.equal(rows.at(-1).scope_id, 'allowed');
  for (const cap of CAPS) for (const [t, id] of [['portfolio', 'F1'], ['council', 'C2'], ['org', 'O1'], ['portfolio', 'F3']]) {
    const d = explainRows(U, gs, t, id, cap, W2, NOW).at(-1);
    assert.equal(d.active, hasCap(U, gs, t, id, cap, W2, NOW), `${cap}@${t}:${id}`);
  }
  const fin = explainRows(U, gs, 'portfolio', 'F1', 'finance.read', W2, NOW);
  assert.equal(fin.find(r => r.grant_id === 3).active, false, 'expired grant is shown, not active');
  assert.equal(fin.at(-1).scope_id, 'no-grant');
});

test('decisionCode: owner, pending, denied beats allow, no-read', () => {
  assert.equal(explainRows({ role: 'owner' }, [], 'council', 'C1', 'grant', W2).at(-1).scope_id, 'owner');
  assert.equal(explainRows({ role: 'pending' }, [g(1, { scope_type: 'platform', scope_id: null, role: 'editor' })], 'council', 'C1', 'read', W2).at(-1).scope_id, 'pending');
  const denied = [g(1, { scope_type: 'platform', scope_id: null, role: 'editor' }), g(2, { scope_type: 'council', scope_id: 'C1', cap: 'read', effect: 'deny' })];
  assert.equal(explainRows(U, denied, 'portfolio', 'F1', 'write', W2).at(-1).scope_id, 'denied');
  assert.equal(explainRows(U, denied, 'portfolio', 'F2', 'write', W2).at(-1).scope_id, 'allowed');
  assert.equal(explainRows(U, [g(1, { scope_type: 'council', scope_id: 'C1', cap: 'write' })], 'council', 'C1', 'write', W2).at(-1).scope_id, 'no-read');
  assert.equal(decisionCode(U, [], 'nope'), 'no-grant');
});

test('cellState: explicit, inherited, denied, temporary, owner; PM has no finance without explicit grant', () => {
  const gs = [g(1, { scope_type: 'org', scope_id: 'O1', role: 'pm' }), g(2, { scope_type: 'council', scope_id: 'C2', cap: 'read', effect: 'deny' }),
    g(3, { scope_type: 'portfolio', scope_id: 'F3', role: 'viewer', expires_at: '2027-02-01T00:00:00Z' })];
  const org = cellState(U, gs, 'org', 'O1', W2, NOW);
  assert.equal(org.kind, 'explicit'); assert.equal(org.role, 'pm'); assert.equal(org.short, 'PM'); assert.ok(!org.caps.includes('finance.read'));
  assert.equal(cellState(U, gs, 'portfolio', 'F1', W2, NOW).kind, 'inherited');
  assert.equal(cellState(U, gs, 'council', 'C2', W2, NOW).kind, 'denied');
  assert.equal(cellState(U, gs, 'portfolio', 'F2', W2, NOW).kind, 'denied', 'deny flows down');
  const t = cellState(U, gs, 'portfolio', 'F3', W2, NOW);
  assert.equal(t.kind, 'explicit'); assert.ok(t.temp); assert.equal(t.expires, '2027-02-01T00:00:00Z');
  assert.equal(cellState(U, gs, 'council', 'C3', W2, NOW).kind, 'none');
  assert.equal(cellState({ role: 'owner' }, [], 'council', 'C3', W2).kind, 'owner');
  const fin = cellState(U, [...gs, g(4, { scope_type: 'org', scope_id: 'O1', cap: 'finance.read' })], 'portfolio', 'F1', W2, NOW);
  assert.equal(fin.short, 'PM $');
  assert.deepEqual(roleFor(ROLE_CAPS.editor), { role: 'editor', finance: false });
  assert.deepEqual(effectiveCaps(U, [], 'council', 'C1', W2), []);
});

test('validateChange: reason required, owner-only caps rejected, owner target rejected, expiry in future', () => {
  const users = [{ user_id: 'u1', role: 'viewer' }, { user_id: 'own', role: 'owner' }];
  const grants = [g(7, { scope_type: 'council', scope_id: 'C1', role: 'viewer' })];
  const base = { op: 'grant', user_id: 'u1', scope_type: 'council', scope_id: 'C1', role: 'pm', reason: 'مشروع' };
  const v = (ch) => validateChange(ch, { users, grants }, NOW);
  assert.equal(v(base), null);
  assert.equal(v({ ...base, reason: '  ' }), 'السبب مطلوب');
  assert.equal(v({ ...base, role: null, cap: 'grant' }), 'منح الصلاحيات وإدارة البيانات للمالك وحده');
  assert.equal(v({ ...base, role: null, cap: 'admin.data' }), 'منح الصلاحيات وإدارة البيانات للمالك وحده');
  assert.equal(v({ ...base, role: 'owner' }), 'منح الصلاحيات وإدارة البيانات للمالك وحده');
  assert.equal(v({ ...base, user_id: 'own' }), 'المالك يملك كل القدرات؛ لا منحة له');
  assert.equal(v({ ...base, cap: 'read' }), 'اختر دوراً أو قدرة واحدة');
  assert.equal(v({ ...base, scope_id: null }), 'النطاق غير مكتمل');
  assert.equal(v({ ...base, expires_at: '2026-01-01T00:00:00Z' }), 'تاريخ الانتهاء يجب أن يكون في المستقبل');
  assert.equal(v({ op: 'revoke', id: 99, reason: 'x' }), 'المنحة غير موجودة');
  assert.equal(v({ op: 'revoke', id: 7, reason: 'x' }), null);
  assert.equal(v({ op: 'change', id: 7, cap: 'write', reason: 'x' }), null, 'switching role → cap is one thing');
  assert.equal(v({ op: 'change', id: 7, cap: 'grant', reason: 'x' }), 'منح الصلاحيات وإدارة البيانات للمالك وحده');
  assert.ok(!GRANTABLE_ROLES.includes('owner'));
});

test('descendants and previewChanges: diff over the scope and below, nothing written', () => {
  assert.deepEqual(descendants('org', 'O1', W2), [['org', 'O1'], ['council', 'C1'], ['council', 'C2'], ['portfolio', 'F1'], ['portfolio', 'F2']]);
  assert.deepEqual(descendants('council', 'C3', W2), [['council', 'C3'], ['portfolio', 'F3']]);
  assert.equal(descendants('platform', null, W2).length, 1 + 1 + 3 + 3);
  const users = [{ user_id: 'u1', role: 'viewer' }];
  const grants = [g(1, { scope_type: 'org', scope_id: 'O1', role: 'viewer' })];
  const frozen = JSON.stringify(grants);
  const rows = previewChanges(users, grants, [{ op: 'grant', user_id: 'u1', scope_type: 'council', scope_id: 'C1', cap: 'finance.read', reason: 'x' }], W2, NOW);
  assert.deepEqual(rows.map(r => `${r.scope_type}:${r.scope_id}:${r.cap}:${r.after}`).sort(), ['council:C1:finance.read:true', 'portfolio:F1:finance.read:true']);
  assert.equal(JSON.stringify(grants), frozen);
  const { groups, summary } = groupPreview(rows);
  assert.equal(groups.length, 2); assert.equal(summary.gainFinance, 2); assert.equal(summary.gainRead, 0);
  const lose = groupPreview(previewChanges(users, grants, [{ op: 'revoke', id: 1, reason: 'x' }], W2, NOW)).summary;
  assert.equal(lose.loseRead, 5);
  const deny = groupPreview(previewChanges(users, grants, [{ op: 'grant', user_id: 'u1', scope_type: 'council', scope_id: 'C2', cap: 'read', effect: 'deny', reason: 'x' }], W2, NOW));
  assert.deepEqual(deny.groups.map(x => x.scope_id).sort(), ['C2', 'F2']);
  assert.ok(groupPreview([]).summary.empty);
});

test('applyChanges and inverseChange round-trip (undo restores effective caps)', () => {
  const users = [{ user_id: 'u1', role: 'viewer' }];
  const grants = [g(1, { scope_type: 'org', scope_id: 'O1', role: 'viewer', expires_at: '2027-03-01T00:00:00Z' })];
  const T = { O: 'org', C: 'council', F: 'portfolio' };
  const caps = (list) => JSON.stringify(['O1', 'C1', 'F1'].map(id => effectiveCaps(users[0], list, T[id[0]], id, W2, NOW)));
  for (const ch of [{ op: 'grant', user_id: 'u1', scope_type: 'council', scope_id: 'C1', role: 'editor', reason: 'x' },
    { op: 'revoke', id: 1, reason: 'x' }, { op: 'change', id: 1, role: 'pm', expires_at: null, reason: 'x' }]) {
    const before = grants.find(x => x.id === ch.id) || null;
    const after = applyChanges(grants, [{ ...ch, id: ch.op === 'grant' ? 50 : ch.id }]);
    assert.notEqual(caps(after), caps(grants), ch.op);
    const back = applyChanges(after, [inverseChange(ch, before, 50)]);
    assert.equal(caps(back), caps(grants), 'undo ' + ch.op);
    assert.match(inverseChange(ch, before, 50).reason, /^تراجع/);
  }
});

test('matrixColumns/worldFrom: org → councils → portfolios; orphan councils after; logRows labels', () => {
  const state = { orgs: [{ id: 'O1', name_ar: 'كيان' }], councils: [{ id: 'C1', name_ar: 'م1', org_id: 'O1' }, { id: 'C3', name_ar: 'م3' }, { id: 'CX', name_ar: 'محذوف', deleted_at: 'x' }],
    portfolios: [{ id: 'F1', name_ar: 'ف1', council_id: 'C1' }, { id: 'F3', name_ar: 'ف3', council_id: 'C3' }] };
  assert.deepEqual(matrixColumns(state).map(c => `${c.type}:${c.id}:${c.depth}`), ['org:O1:0', 'council:C1:1', 'portfolio:F1:2', 'council:C3:0', 'portfolio:F3:1']);
  const w = worldFrom(state);
  assert.deepEqual(scopeChain('portfolio', 'F1', w), [['portfolio', 'F1'], ['council', 'C1'], ['org', 'O1'], ['platform', null]]);
  const lr = logRows([{ id: 1, at: '2026-12-01', op: 'grant', after: { cap: 'finance.read' }, reason: 'r' }, { id: 2, at: '2026-12-02', op: 'revoke', before: { role: 'pm', reason: 'old' } }]);
  assert.deepEqual(lr.map(r => [r.id, r.op_label, r.what, r.reason]), [[2, 'سحب', 'مدير مشروع (PM)', 'old'], [1, 'منح', CAP_LABEL['finance.read'], 'r']]);
});

test('migration v6_80: owner-only definer functions, no policy or legacy function redefined, reuses chain and central check', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_80_caps_explain.sql', import.meta.url), 'utf8');
  for (const f of ['wb_can_write', 'wb_can_see_council', 'wb_has_finance', 'wb_has_cap_for', 'wb_scope_chain'])
    assert.ok(!new RegExp(`FUNCTION public\\.${f}\\(`).test(sql), `must not redefine ${f}`);
  assert.ok(!/CREATE POLICY|DROP POLICY|DISABLE ROW LEVEL/.test(sql), 'no RLS change');
  const defs = sql.match(/SECURITY DEFINER[^$]*/g) || [];
  assert.ok(defs.length >= 6);
  for (const d of defs) assert.ok(/SET search_path = public/.test(d), d.slice(0, 80));
  for (const f of ['wb_explain_cap', 'wb_grants_preview', 'wb_grant_set']) {
    const body = sql.slice(sql.indexOf(`FUNCTION public.${f}(`));
    assert.ok(/auth\.uid\(\) IS NULL OR NOT coalesce\(public\.wb_is_admin\(\), false\)/.test(body.slice(0, 1500)), `${f} checks owner`);
  }
  assert.ok(/REVOKE ALL ON FUNCTION public\.wb_grant_apply\(jsonb\) FROM public, anon, authenticated/.test(sql));
  assert.ok(/REVOKE ALL ON FUNCTION public\.wb_scope_descend\(text, text\) FROM public, anon, authenticated/.test(sql));
  for (const f of ['wb_explain_cap(uuid, text, text, text)', 'wb_grants_preview(jsonb)'])
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${f} FROM public, anon`), f);
  assert.ok(/wb_scope_chain\(p_scope_type, p_scope_id\)/.test(sql) && /wb_has_cap_for\(/.test(sql), 'reuses the chain and central check');
  assert.ok(/'السبب مطلوب'/.test(sql) && /v_cap IN \('grant', 'admin\.data'\)/.test(sql), 'reason required and owner-only caps rejected');
  assert.ok(/RAISE EXCEPTION 'wb_preview_rollback'/.test(sql), 'preview rolls back its writes');
});
