import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { auditQuery, pageInfo, redact, isSecretKey, changedKeys, diffLines, tableLabel, actorLabel, PERMISSION_TABLES } from '../js/audit-model.js';

test('auditQuery: مرشّحات صالحة تتحول لمعاملات wb_audit_list', () => {
  const q = auditQuery({ table: 'wb_invites', actor: 'AAAAAAAA-1111-2222-3333-444444444444', from: '2026-12-01', to: '2026-12-03' }, 2, 50);
  assert.deepEqual(q, {
    p_table: 'wb_invites', p_actor: 'aaaaaaaa-1111-2222-3333-444444444444',
    p_from: '2026-12-01T00:00:00+03:00', p_to: '2026-12-04T00:00:00+03:00', p_limit: 50, p_offset: 100,
  });
});

test('auditQuery: القيم غير الصالحة تُهمل، والمدى المعكوس يُصحَّح، والحد مقيّد', () => {
  const q = auditQuery({ table: 'pg_authid', actor: "x' or 1=1", from: '2026-12-31', to: '2026-12-30' }, -3, 9999);
  assert.equal(q.p_table, null);
  assert.equal(q.p_actor, null);
  assert.equal(q.p_from, '2026-12-30T00:00:00+03:00');
  assert.equal(q.p_to, '2027-01-01T00:00:00+03:00');
  assert.equal(q.p_limit, 200);
  assert.equal(q.p_offset, 0);
});

test('pageInfo يقرأ total من أول صف', () => {
  assert.deepEqual(pageInfo([{ total: 120 }], 1, 50), { total: 120, page: 1, pages: 3, hasPrev: true, hasNext: true });
  assert.deepEqual(pageInfo([], 0, 50), { total: 0, page: 0, pages: 1, hasPrev: false, hasNext: false });
});

test('الحجب: الرموز والأسرار لا تظهر', () => {
  for (const k of ['token', 'invite_token', 'secret', 'code_hash', 'password', 'api_key', 'tokens']) assert.ok(isSecretKey(k), k);
  for (const k of ['email', 'role', 'accepted_user', 'invited_by', 'tokenize_x']) assert.ok(!isSecretKey(k), k);
  assert.deepEqual(redact({ email: 'a@b.c', token: 'xyz' }), { email: 'a@b.c', token: '[محجوب]' });
  const lines = diffLines({ old_row: { token: 'a', role: 'viewer' }, new_row: { token: 'b', role: 'editor' } });
  assert.ok(!JSON.stringify(lines).includes('"a"') && !JSON.stringify(lines).match(/\bb\b/));
  assert.deepEqual(lines.find(l => l[0] === 'role'), ['role', 'viewer', 'editor']);
});

test('changedKeys يتجاهل updated_at ويقارن البنى', () => {
  assert.deepEqual(changedKeys({ a: 1, g: [1], updated_at: 1 }, { a: 1, g: [2], updated_at: 2, n: true }), ['g', 'n']);
  assert.deepEqual(changedKeys(null, { x: 1 }), ['x']);
});

test('التسميات', () => {
  assert.equal(tableLabel('wb_org_access'), 'منح الكيانات');
  assert.ok(PERMISSION_TABLES.has('wb_user_roles'));
  assert.equal(actorLabel({ actor_email: 'o@x.y' }), 'o@x.y');
  assert.equal(actorLabel({}), 'النظام');
});

test('الترحيل v6_77: حماية دالة القراءة والمشغّل على جداول الصلاحيات', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_77_audit_grants.sql', import.meta.url), 'utf8');
  assert.match(sql, /'wb_user_roles', 'wb_org_access', 'wb_invites'/);
  assert.match(sql, /wb_audit_list[\s\S]*SECURITY DEFINER SET search_path = public/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.wb_audit_list\([^)]*\) FROM PUBLIC, anon;/);
  assert.match(sql, /IS DISTINCT FROM 'owner'/);
  assert.match(sql, /o := public\.wb_audit_redact\(o\)/);
  assert.match(sql, /least\(greatest\(coalesce\(p_limit, 50\), 1\), 200\)/);
});
