/* اختبارات الصلاحيات متعددة المستويات (v6.18) — تطابق منطق v6_18_permissions.sql */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveRole, grantsFromChoice, choiceFromGrants, accessSummary, validEmail, lower } from '../js/access-model.js';
import { readAuthLink, passkeyError } from '../js/auth.js';

const C = [{ id: 'A', name_ar: 'منظومة' }, { id: 'B', name_ar: 'مهر' }, { id: 'K', name_ar: 'جود' }];
const IDS = C.map(c => c.id);

test('effectiveRole: owner, pending, no rows', () => {
  assert.equal(effectiveRole('owner', [{ council_id: 'A', role: 'viewer' }], 'B'), 'owner');
  assert.equal(effectiveRole('pending', [], 'A'), null);
  assert.equal(effectiveRole('editor', [], 'A'), 'editor');
});

test('effectiveRole: council role lowers but never raises', () => {
  const rows = [{ council_id: 'A', role: null }, { council_id: 'B', role: 'viewer' }];
  assert.equal(effectiveRole('editor', rows, 'A'), 'editor');
  assert.equal(effectiveRole('editor', rows, 'B'), 'viewer');
  assert.equal(effectiveRole('editor', rows, 'K'), null);
  assert.equal(effectiveRole('viewer', [{ council_id: 'A', role: 'editor' }], 'A'), 'viewer');
  assert.equal(effectiveRole('editor', rows, null), 'editor', 'unknown council uses the best council');
  assert.equal(effectiveRole('editor', [{ council_id: 'B', role: 'contributor' }], null), 'contributor');
});

test('grantsFromChoice: all inherit means no restriction', () => {
  assert.deepEqual(grantsFromChoice({ A: 'inherit', B: 'inherit', K: 'inherit' }, IDS, 'editor'), []);
  assert.deepEqual(grantsFromChoice({ A: 'editor', B: 'inherit', K: 'inherit' }, IDS, 'editor'), [], 'same as global counts as inherit');
});

test('grantsFromChoice: mixed levels and exclusions', () => {
  assert.deepEqual(grantsFromChoice({ A: 'inherit', B: 'viewer', K: 'none' }, IDS, 'editor'),
    [{ council_id: 'A', role: null }, { council_id: 'B', role: 'viewer' }]);
});

test('choiceFromGrants round trip', () => {
  const ch = { A: 'inherit', B: 'viewer', K: 'none' };
  assert.deepEqual(choiceFromGrants(grantsFromChoice(ch, IDS, 'editor'), IDS), ch);
  assert.deepEqual(choiceFromGrants([], IDS), { A: 'inherit', B: 'inherit', K: 'inherit' });
});

test('accessSummary reads like a sentence', () => {
  assert.equal(accessSummary({ role: 'owner' }, C), 'مالك: كل المجالس وكل الصفحات');
  assert.equal(accessSummary({ role: 'editor', rows: [] }, C), 'محرر');
  assert.equal(accessSummary({ role: 'editor', rows: [{ council_id: 'A', role: null }] }, C), 'محرر · في منظومة فقط');
  assert.equal(accessSummary({ role: 'editor', rows: [{ council_id: 'A', role: null }, { council_id: 'B', role: 'viewer' }] }, C),
    'محرر · مشاهد في مهر · بلا وصول: جود');
  assert.equal(accessSummary({ role: 'viewer', rows: [], views: ['tree'] }, C), 'مشاهد · الشجرة فقط');
});

test('helpers', () => {
  assert.equal(lower('editor', 'viewer'), 'viewer');
  assert.ok(validEmail('a.b@x.co'));
  assert.ok(!validEmail('a@b'));
  assert.deepEqual(readAuthLink('#access_token=x&type=magiclink'), { kind: 'link' });
  assert.deepEqual(readAuthLink('#access_token=x&type=invite'), { kind: 'link' });
  assert.deepEqual(readAuthLink('#type=recovery'), { kind: 'recovery' });
});

test('passkeyError: cancel is silent, others are Arabic', () => {
  assert.equal(passkeyError({ name: 'NotAllowedError', message: 'The operation either timed out or was not allowed' }).cancelled, true);
  assert.match(passkeyError({ message: 'Passkey authentication is not enabled' }).message, /غير مفعّلة/);
  assert.match(passkeyError({ name: 'InvalidStateError', message: 'x' }).message, /مسجّل/);
});

/* v6.62: «كل المجالس» علم صريح، والوصول مغلق افتراضياً (تطابق v6_62c_council_access_closed.sql) */
test('v6.62 effectiveRole: no rows is closed unless allCouncils', () => {
  assert.equal(effectiveRole('editor', [], 'A', false), null);
  assert.equal(effectiveRole('editor', [], null, false), null);
  assert.equal(effectiveRole('editor', [], 'A', true), 'editor');
  assert.equal(effectiveRole('editor', [], 'A'), 'editor', 'undefined keeps legacy behaviour');
  assert.equal(effectiveRole('owner', [], 'A', false), 'owner');
  assert.equal(effectiveRole('pending', [], 'A', true), null);
});

test('v6.62 grantsFromChoice: explicit all-councils vs explicit restriction', () => {
  const all = { A: 'inherit', B: 'inherit', K: 'inherit' };
  assert.deepEqual(grantsFromChoice({ A: 'none', B: 'viewer', K: 'none' }, IDS, 'editor', { allCouncils: true }), []);
  assert.deepEqual(grantsFromChoice(all, IDS, 'editor', { allCouncils: false }),
    [{ council_id: 'A', role: null }, { council_id: 'B', role: null }, { council_id: 'K', role: null }],
    'restricted mode keeps explicit rows so new councils stay closed');
  assert.deepEqual(grantsFromChoice({ A: 'none', B: 'none', K: 'none' }, IDS, 'editor', { allCouncils: false }), []);
  assert.deepEqual(grantsFromChoice(all, IDS, 'editor'), [], 'legacy call unchanged');
});

test('v6.62 accessSummary mentions council scope', () => {
  assert.equal(accessSummary({ role: 'editor', rows: [], allCouncils: false }, C), 'محرر · بلا وصول لأي مجلس');
  assert.equal(accessSummary({ role: 'editor', rows: [], allCouncils: true }, C), 'محرر · كل المجالس');
  assert.equal(accessSummary({ role: 'editor', rows: [], allCouncils: true }, [C[0]]), 'محرر');
  assert.equal(accessSummary({ role: 'owner', allCouncils: false }, C), 'مالك: كل المجالس وكل الصفحات');
});

/* v6.70: صلاحية «المالية» */
import { canFinance as v670Can, accessSummary as v670Sum, FINANCE as v670F } from '../js/access-model.js';
test('v6.70: المالية — المالك دائماً، والممنوح فقط، ولا للمعلّق', () => {
  assert.equal(v670Can({ role: 'owner' }), true);
  assert.equal(v670Can({ role: 'editor' }), false);
  assert.equal(v670Can({ role: 'editor', finance: true }), true);
  assert.equal(v670Can({ role: 'pending', finance: true }), false);
  assert.equal(v670F.label, 'المالية');
  assert.match(v670Sum({ role: 'editor', finance: true }), /· المالية$/);
  assert.doesNotMatch(v670Sum({ role: 'editor' }), /المالية/);
});
