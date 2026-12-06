/* v6.83 · مركز الصلاحيات، المرحلة 2: مفتاح التحويل — دلالة المفتاح (caps-model) وحراسة نص الترحيل */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { switchOn, switchedAccess, legacyCan, hasCapAny, switchDiff, switchSummary, switchBanner, logRows, deriveGrants,
  SWITCH_KEY } from '../js/caps-model.js';

const sql = readFileSync(new URL('../supabase/migrations/v6_83_caps_switch.sql', import.meta.url), 'utf8');
const world = { councils: ['c1', 'c2'], councilOrg: { c1: 'o1', c2: null }, orgs: ['o1'], deletedOrgs: [], portfolioCouncil: {} };

test('switchedAccess: owner always; off = legacy exactly; on = caps exactly', () => {
  for (const legacy of [true, false]) for (const caps of [true, false]) {
    assert.equal(switchedAccess({ isOwner: true, enforce: false, legacy, caps }), true);
    assert.equal(switchedAccess({ isOwner: true, enforce: true, legacy, caps }), true);
    assert.equal(switchedAccess({ enforce: false, legacy, caps }), legacy);
    assert.equal(switchedAccess({ enforce: true, legacy, caps }), caps);
  }
  assert.equal(switchOn(true), true); assert.equal(switchOn('true'), true);
  for (const v of [false, 'false', null, undefined, 1, 'yes']) assert.equal(switchOn(v), false, String(v));
  assert.equal(switchedAccess({ enforce: 'false', legacy: true, caps: false }), true, 'unknown/false value stays legacy');
  assert.equal(SWITCH_KEY, 'caps_enforce');
});

test('switchDiff: empty after backfill (parity), and lists who loses access without grants', () => {
  const users = [
    { user_id: 'o', role: 'owner' },
    { user_id: 'e', role: 'editor', can_finance: true },
    { user_id: 'v', role: 'viewer' }
  ];
  const access = { e: { councils: [{ council_id: 'c1', role: null }], orgs: [] }, v: { councils: [{ council_id: 'c2', role: null }], orgs: [] } };
  const none = switchDiff(users, [], access, world);
  assert.ok(none.length > 0 && none.every(r => r.legacy && !r.caps), 'without grants, switching on only removes');
  assert.ok(!none.some(r => r.user_id === 'o'), 'owner never in the diff');
  const grants = [];
  for (const u of users.slice(1)) {
    const a = access[u.user_id];
    grants.push(...deriveGrants(u, a.councils, a.orgs, world).grants.map((g, i) => ({ id: `${u.user_id}${i}`, user_id: u.user_id, ...g })));
  }
  assert.deepEqual(switchDiff(users, grants, access, world), [], 'backfilled grants = parity');
  const s = switchSummary(none);
  assert.equal(s.parity, false); assert.equal(s.gain, 0); assert.equal(s.lose, none.length); assert.equal(s.users, 2);
  assert.equal(switchSummary([]).parity, true);
});

test('legacyCan and hasCapAny mirror the wrappers', () => {
  const e = { user_id: 'e', role: 'editor', can_finance: false };
  const rows = [{ council_id: 'c1', role: 'viewer' }];
  assert.equal(legacyCan(e, rows, [], 'c1', 'read', world), true);
  assert.equal(legacyCan(e, rows, [], 'c1', 'write', world), false, 'row role caps write');
  assert.equal(legacyCan(e, rows, [], 'c2', 'read', world), false);
  assert.equal(legacyCan({ ...e, can_finance: true }, rows, [], 'c1', 'finance.read', world), true);
  const g = [{ id: 1, user_id: 'e', scope_type: 'platform', scope_id: null, cap: 'finance.read', effect: 'allow' },
    { id: 2, user_id: 'e', scope_type: 'council', scope_id: 'c1', role: 'viewer', effect: 'allow' }];
  assert.equal(hasCapAny(e, g, 'finance.read', world), true, 'platform finance + council read → finance somewhere');
  assert.equal(hasCapAny(e, g.slice(0, 1), 'finance.read', world), false, 'finance without read anywhere');
  assert.equal(hasCapAny(e, [...g, { id: 3, user_id: 'e', scope_type: 'council', scope_id: 'c1', cap: 'finance.read', effect: 'deny' }], 'finance.read', world), false, 'deny wins');
  assert.equal(hasCapAny({ user_id: 'o', role: 'owner' }, [], 'write', world), true);
});

test('banner and log rows describe the switch', () => {
  assert.equal(switchBanner(true).state, 'on'); assert.equal(switchBanner(false).state, 'off');
  assert.match(switchBanner(true).text, /المالك مسموح دائماً/);
  const [r] = logRows([{ id: 1, at: '2026-12-01T00:00:00Z', op: 'change', user_id: null, scope_type: 'platform', before: { caps_enforce: false }, after: { caps_enforce: true }, reason: 'go' }]);
  assert.equal(r.what, 'تفعيل مركز الصلاحيات'); assert.equal(r.reason, 'go');
});

/* ─── حراسة نص الترحيل ─── */
const fn = (name) => {
  const m = sql.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(([^)]*)\\)\\s*RETURNS (\\w+) LANGUAGE (\\w+) (\\w+ )?SECURITY DEFINER SET search_path = public AS \\$\\$([\\s\\S]*?)\\$\\$;`));
  assert.ok(m, `defines ${name}`);
  return { args: m[1], ret: m[2], lang: m[3], vol: (m[4] || '').trim(), body: m[5] };
};
const WRAPPED = {
  wb_can_write: ['', 'auth'], wb_council_can_write: ['cid text', 'auth'], wb_can_see_council: ['cid text', 'auth'],
  wb_can_see_council_for: ['uid uuid, cid text', 'uid'], wb_has_finance: ['', 'auth'], wb_has_finance_for: ['uid uuid', 'uid']
};

test('v6_83: legacy signatures unchanged, STABLE definer, owner short-circuit first, switch read via helper', () => {
  for (const [name, [args, who]] of Object.entries(WRAPPED)) {
    const f = fn(name);
    assert.equal(f.args, args, `${name} signature`);
    assert.equal(f.ret, 'boolean'); assert.equal(f.lang, 'sql'); assert.equal(f.vol, 'STABLE', `${name} STABLE`);
    const first = f.body.indexOf('WHEN'), enf = f.body.indexOf('wb_caps_enforced()'), leg = f.body.indexOf(`${name}_legacy(`);
    const owner = who === 'auth' ? /^\s*WHEN coalesce\(public\.wb_current_role\(\) = 'owner', false\) THEN true/
      : /^\s*WHEN EXISTS \(SELECT 1 FROM wb_user_roles r WHERE r\.user_id = uid AND r\.role = 'owner'\) THEN true/;
    assert.match(f.body.slice(first - 1), owner, `${name}: owner first`);
    assert.ok(first < enf && enf < leg, `${name}: owner → switch → legacy`);
    assert.match(f.body, /wb_has_cap(_any)?_for\(/, `${name}: caps branch`);
    const l = fn(`${name}_legacy`);
    assert.equal(l.args, args); assert.equal(l.vol, 'STABLE');
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${name}_legacy(${args.replace(/\b(cid|uid) /g, '')})`) &&
      new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}_legacy\\([^)]*\\)\\s+FROM public, anon, authenticated;`).test(sql), `${name}_legacy revoked`);
  }
  assert.equal(fn('wb_caps_enforced').vol, 'STABLE');
  assert.match(fn('wb_caps_enforced').body, /WHERE s\.key = 'caps_enforce'/);
  assert.match(fn('wb_has_cap_any_for').body, /wb_has_cap_for\(/);
});

test('v6_83: legacy bodies are the applied bodies verbatim', () => {
  const read = (f) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8');
  const body = (src, name) => { const m = src.match(new RegExp(`FUNCTION public\\.${name}\\([^)]*\\)\\s*RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS \\$b?\\$([\\s\\S]*?)\\$b?\\$`)); return m && m[1].replace(/\s+/g, ' ').trim(); };
  const src = { wb_can_write: 'v6_62b_roles_baseline.sql', wb_council_can_write: 'v6_18_permissions.sql', wb_can_see_council: 'v6_71_orgs.sql',
    wb_can_see_council_for: 'v6_71_orgs.sql', wb_has_finance: 'v6_70_finance_risk.sql', wb_has_finance_for: 'v6_70_finance_risk.sql' };
  /* wb_can_write في الإنتاج أُنشئ خارج المستودع (v6_62b ينشئه شرطياً فتخطّاه)؛ جسمه المقروء من pg_proc: */
  const prod = { wb_can_write: "SELECT wb_current_role() IN ('owner','editor');" };
  for (const [name, file] of Object.entries(src)) {
    const old = prod[name] ?? body(read(file), name);
    assert.ok(old, `found ${name} in ${file}`);
    assert.equal(fn(`${name}_legacy`).body.replace(/\s+/g, ' ').trim(), old, `${name}_legacy = ${file}`);
  }
});

test('v6_83: grants preserved, switch owner-only with reason and logged, guarded, idempotent, no policy change', () => {
  for (const f of ['wb_can_write()', 'wb_council_can_write(text)', 'wb_can_see_council(text)', 'wb_has_finance()'])
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION public.${f}`) && /TO authenticated;/.test(sql), f);
  for (const f of ['wb_can_see_council_for(uuid, text)', 'wb_has_finance_for(uuid)']) {
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${f.replace(/[()]/g, '\\$&')}\\s+FROM public, anon, authenticated;`), f);
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${f.replace(/[()]/g, '\\$&')}\\s+TO service_role;`), f);
  }
  assert.match(sql, /INSERT INTO public\.wb_settings \(key, value\) VALUES \('caps_enforce', 'false'::jsonb\) ON CONFLICT \(key\) DO NOTHING;/);
  const set = sql.slice(sql.indexOf('FUNCTION public.wb_caps_set_enforce('));
  assert.match(set.slice(0, 600), /auth\.uid\(\) IS NULL OR NOT coalesce\(public\.wb_is_admin\(\), false\)/);
  assert.match(set, /'السبب مطلوب'/); assert.match(set, /INSERT INTO wb_grant_log/); assert.match(set, /INSERT INTO wb_audit/);
  assert.match(sql, /CREATE TRIGGER wb_settings_caps_guard BEFORE INSERT OR UPDATE OR DELETE ON public\.wb_settings/);
  assert.match(sql, /wb\.caps_switch/);
  assert.ok(!/CREATE POLICY|DROP POLICY|DISABLE ROW LEVEL/.test(sql), 'no RLS change');
  assert.ok(!/CREATE FUNCTION /.test(sql), 'only CREATE OR REPLACE (idempotent)');
  assert.ok(!/FUNCTION public\.wb_is_item_pm\(/.test(sql), 'wb_is_item_pm untouched (follows wb_can_see_council)');
  const prev = sql.slice(sql.indexOf('FUNCTION public.wb_caps_switch_preview('));
  assert.match(prev.slice(0, 600), /owner only/);
});

test('v6_83: production-body guard aborts on drift; NULL council and per-row cost documented', () => {
  const g = sql.slice(sql.indexOf('حارس التطابق'), sql.indexOf('الأغلفة (التوقيعات القديمة نفسها)'));
  for (const f of ['wb_can_write()', 'wb_council_can_write(text)', 'wb_can_see_council(text)', 'wb_can_see_council_for(uuid,text)', 'wb_has_finance()', 'wb_has_finance_for(uuid)'])
    assert.ok(g.includes(`'${f}'`), `guard covers ${f}`);
  assert.match(g, /RAISE EXCEPTION 'v6_83: جسم %/); assert.match(g, /provolatile/); assert.match(g, /prosecdef/);
  assert.match(g, /position\('wb_caps_enforced\(\)' IN cur\.prosrc\) > 0 THEN CONTINUE/, 'idempotent re-run skips wrappers');
  assert.ok(sql.indexOf('حارس التطابق') < sql.indexOf('FUNCTION public.wb_can_write()\nRETURNS'), 'guard runs before wrappers');
  assert.match(sql, /wb_council_can_write\(NULL\)/); assert.match(sql, /الكلفة لكل صف/);
  assert.match(fn('wb_council_can_write').body, /WHEN cid IS NULL THEN public\.wb_has_cap_any_for\(auth\.uid\(\), 'write'\)/);
});

test('v6_83 sql: TRUNCATE cannot bypass the switch guard (wb_settings / wb_grants)', () => {
  assert.match(sql, /REVOKE TRUNCATE ON public\.wb_settings FROM public, anon, authenticated;/);
  assert.match(sql, /REVOKE TRUNCATE ON public\.wb_grants\s+FROM public, anon, authenticated;/);
  assert.match(sql, /CREATE TRIGGER wb_settings_no_truncate BEFORE TRUNCATE ON public\.wb_settings/);
  assert.match(sql, /CREATE TRIGGER wb_settings_no_truncate BEFORE TRUNCATE ON public\.wb_grants/);
});
