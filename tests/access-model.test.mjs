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
