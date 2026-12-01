// v6.62: قواعد الأدوار المشتركة (الالتقاط، الدعوة، مستلمو الموجز)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canCapture, parseInvite, activeRecipients, safeRedirect, CAPTURE_ROLES } from '../supabase/functions/_shared/roles.js';

const root = new URL('..', import.meta.url).pathname;

test('الالتقاط للمالك والمحرر والمقترِح فقط', () => {
  for (const r of ['owner', 'editor', 'contributor']) assert.equal(canCapture(r), true);
  for (const r of ['viewer', 'pending', '', undefined, null]) assert.equal(canCapture(r), false);
});

test('capture يكرّر قائمة الأدوار نفسها ويفحص wb_user_roles، والنسخة المفردة محدّثة', () => {
  const src = readFileSync(root + 'supabase/functions/capture/index.ts', 'utf8');
  assert.match(src, new RegExp(`CAPTURE_ROLES = \\[${CAPTURE_ROLES.map(r => `"${r}"`).join(', ')}\\]`));
  assert.match(src, /from\("wb_user_roles"\)/);
  assert.match(src, /403/);
  const single = readFileSync(root + 'supabase/functions/capture/dashboard-single-file.ts', 'utf8');
  assert.ok(single.includes('CAPTURE_ROLES.includes'), 'شغّل node scripts/gen-capture-single.mjs');
});

test('parseInvite: بريد ودور قابل للمنح', () => {
  assert.deepEqual(parseInvite({ email: ' A@B.sa ', role: 'editor' }), { email: 'a@b.sa', role: 'editor' });
  assert.ok(parseInvite({ email: 'a@b.sa', role: 'owner' }).error);
  assert.ok(parseInvite({ email: 'a@b.sa', role: 'pending' }).error);
  assert.ok(parseInvite({ email: 'bad', role: 'viewer' }).error);
  assert.ok(parseInvite(null).error);
});

test('activeRecipients: يستبعد pending والبريد الخارجي ويزيل التكرار', () => {
  const users = [
    { email: 'Own@x.sa', role: 'owner' }, { email: 'v@x.sa', role: 'viewer' },
    { email: 'p@x.sa', role: 'pending' }, { email: null, role: 'editor' },
  ];
  const r = activeRecipients(['own@x.sa', 'p@x.sa', 'out@gmail.com', 'V@x.sa', 'own@x.sa', ''], users);
  assert.deepEqual(r.to, ['own@x.sa', 'v@x.sa']);
  assert.deepEqual(r.dropped, ['p@x.sa', 'out@gmail.com']);
});

test('safeRedirect: أصل مسموح فقط', () => {
  const allow = (o) => o === 'https://app.sa';
  assert.equal(safeRedirect('https://app.sa/x/?q=1#h', allow), 'https://app.sa/x/');
  assert.equal(safeRedirect('https://evil.sa/', allow), null);
  assert.equal(safeRedirect('javascript:alert(1)', allow), null);
  assert.equal(safeRedirect('', allow), null);
});

test('المتصفح لا يُنشئ حساباً: shouldCreateUser:false دائماً والدعوة عبر invite', () => {
  const src = readFileSync(root + 'js/auth.js', 'utf8');
  assert.ok(!/shouldCreateUser:\s*(true|create)/.test(src));
  assert.match(src, /functions\.invoke\('invite'/);
});

test('ترحيل v6_62d: مُشغِّل بتعريف آمن ومسار بحث', () => {
  const sql = readFileSync(root + 'supabase/migrations/v6_62d_capture_revoke.sql', 'utf8');
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path/);
  assert.match(sql, /DROP TRIGGER IF EXISTS wb_user_roles_capture_revoke/);
  assert.ok(!/DELETE FROM public\.wb_user_roles/.test(sql));
});
