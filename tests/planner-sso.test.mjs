/* اختبارات الدخول الموحّد إلى المخطِّط (v6.49). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  originAllowed, validTicket, newTicket, ticketId, plannerAccountState, TICKET_TTL_S,
} from '../supabase/functions/_shared/sso-model.js';
import { withTicket, openPlannerTab } from '../js/planner-link.js';

test('الأصول: اللوحة تُصدر والمخطِّط يستبدل، ولا تبادل بينهما', () => {
  assert.ok(originAllowed('https://dash.manzoma.sa', 'issue'));
  assert.ok(originAllowed('https://planner-sso.manzuma-workbench.pages.dev', 'issue'));
  assert.ok(!originAllowed('https://dash.manzoma.sa', 'redeem'));
  assert.ok(originAllowed('https://planner.sunkvalue.com', 'redeem'));
  assert.ok(!originAllowed('https://planner.sunkvalue.com', 'issue'));
  assert.ok(!originAllowed('https://evil.manzuma-workbench.pages.dev.attacker.com', 'issue'));
  assert.ok(!originAllowed('http://dash.manzoma.sa', 'issue'));
  assert.ok(!originAllowed('', 'issue'));
});

test('التذكرة: 256 بت عشوائية بترميز base64url، وفريدة', () => {
  const a = newTicket(), b = newTicket();
  assert.equal(a.length, 43);
  assert.ok(validTicket(a) && validTicket(b));
  assert.notEqual(a, b);
  assert.ok(!validTicket('short'));
  assert.ok(!validTicket(a + '='));
  assert.ok(!validTicket(null));
  assert.ok(TICKET_TTL_S <= 60);
});

test('البصمة لا التذكرة: sha256 ثابتة الطول ومختلفة عن الأصل', async () => {
  const t = newTicket();
  const id = await ticketId(t);
  assert.match(id, /^[0-9a-f]{64}$/);
  assert.equal(id, await ticketId(t));
  assert.notEqual(id, await ticketId(newTicket()));
});

test('حساب المخطِّط: لا دخول آلي إلا لحساب معتمد بالبريد نفسه', () => {
  const u = { email: 'O@x.sa' };
  assert.equal(plannerAccountState(null, null, 'o@x.sa'), 'no-account');
  assert.equal(plannerAccountState({ status: 'pending' }, u, 'o@x.sa'), 'pending');
  assert.equal(plannerAccountState({ status: 'rejected' }, u, 'o@x.sa'), 'rejected');
  assert.equal(plannerAccountState({ status: 'approved' }, null, 'o@x.sa'), 'no-account');
  assert.equal(plannerAccountState({ status: 'approved' }, { email: 'other@x.sa' }, 'o@x.sa'), 'mismatch');
  assert.equal(plannerAccountState({ status: 'approved' }, { email: 'o@x.sa', banned_until: '2999-01-01' }, 'o@x.sa'), 'rejected');
  assert.equal(plannerAccountState({ status: 'approved' }, u, 'o@x.sa'), 'ok');
});

test('الرابط: التذكرة في جزء # مع الإبقاء على ما فيه حرفياً', () => {
  const P = 'https://planner.sunkvalue.com';
  assert.equal(withTicket(P, 'T'), `${P}#sso=T`);
  assert.equal(withTicket(`${P}#project=a%20b`, 'T'), `${P}#project=a%20b&sso=T`);
  assert.equal(withTicket(`${P}#new=1&name=%D8%AE&sso=OLD`, 'T'), `${P}#new=1&name=%D8%AE&sso=T`);
  assert.equal(withTicket(`${P}#project=x`, null), `${P}#project=x`);
  assert.ok(!withTicket(P, 'T').includes('?'));   /* لا شيء في الاستعلام الذي يصل الخادم */
});

function fakeWin() {
  const calls = [];
  const tab = { opener: 'dash', location: { replace: (u) => { tab.url = u; } } };
  return { calls, tab, open: (...a) => { calls.push(a); return a[0] === '' ? tab : null; } };
}

test('الفتح: تبويب فوري بلا opener ثم التوجيه بالتذكرة', async () => {
  const w = fakeWin();
  const r = await openPlannerTab('https://planner.sunkvalue.com#project=p', async () => 'TKT', { win: w });
  assert.equal(r, 'sso');
  assert.equal(w.tab.opener, null);
  assert.equal(w.tab.url, 'https://planner.sunkvalue.com#project=p&sso=TKT');
});

test('الفتح: فشل الإصدار أو بطؤه يفتح المخطِّط كالمعتاد', async () => {
  const w1 = fakeWin();
  assert.equal(await openPlannerTab('https://p#a=1', async () => { throw new Error('x'); }, { win: w1 }), 'plain');
  assert.equal(w1.tab.url, 'https://p#a=1');
  const w2 = fakeWin();
  assert.equal(await openPlannerTab('https://p', () => new Promise(() => {}), { win: w2, timeoutMs: 10 }), 'plain');
  assert.equal(w2.tab.url, 'https://p');
  const w3 = fakeWin();
  assert.equal(await openPlannerTab('https://p', null, { win: w3 }), 'plain');
  assert.deepEqual(w3.calls[0], ['https://p', '_blank', 'noopener']);
});

test('الدالة: CORS مقيّد، والاستبدال عبر wb_sso_redeem، ولا token_hash في الرد على الإصدار', () => {
  const src = readFileSync(new URL('../supabase/functions/planner-sso/index.ts', import.meta.url), 'utf8');
  assert.ok(!src.includes('"Access-Control-Allow-Origin": "*"'));
  assert.ok(src.includes('db.rpc("wb_sso_redeem"'));
  assert.ok(src.includes('email_confirmed_at'));
  assert.match(src, /return json\(\{ ok: true, ticket, expires_in: TICKET_TTL_S \}\)/);
  const sql = readFileSync(new URL('../supabase/migrations/v6_49_planner_sso.sql', import.meta.url), 'utf8');
  assert.match(sql, /REVOKE ALL ON public\.wb_sso_tickets FROM anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.wb_sso_redeem\(text\) TO service_role/);
});
