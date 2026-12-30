/* التحميل الأول (A1، A2): القراءات كلها تبدأ معاً، والنتيجة هي نفسها لو جاءت واحدة واحدة، ولو غاب جدول اختياري. ومثلها قراءة الدور */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { SupabaseAdapter } = await import('../js/data/supabase-adapter.js');
const { AuthManager } = await import('../js/auth.js');
const { createClient } = await import('../js/vendor/supabase-js-2.117.2.js');
const quiet = async (fn) => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));

/* خادم مزيف: كل طلب يُسجَّل حين يُرسل. mode: hold (ينتظر free) · one (جواب واحد في كل مرة) */
function server({ mode = '', fail = null } = {}) {
  const sent = []; let held = [], chain = Promise.resolve();
  const answer = (u) => {
    const t = u.pathname.split('/').pop(), bad = fail?.(t, u);
    if (bad) return new Response(JSON.stringify({ code: bad, message: bad }), { status: bad === '42703' ? 400 : 404 });
    const trash = u.searchParams.get('is_active') === 'eq.false';
    const rows = { wb_items: trash ? [{ id: 'd1', entity_type: 'مشروع', is_active: false, deleted_at: 'x' }] : [{ id: 'a1', entity_type: 'مشروع', is_active: true }, { id: 'a2', entity_type: 'منتج', is_active: true }],
      wb_concepts: trash ? [] : [{ id: 'k1', is_active: true }], wb_councils: [{ id: 'c1', name_ar: 'مجلس' }], wb_council_seats: [{ id: 's1' }], wb_card_updates: [{ id: 'u1' }],
      wb_council_access: [{ council_id: 'c1', ...(/role/.test(u.search) ? { role: 'viewer' } : {}) }], wb_user_roles: [{ role: 'editor', can_finance: true, allowed_views: null }], wb_org_access: [{ org_id: 'o1', role: 'editor' }] }[t] || [];
    return new Response(JSON.stringify(t === 'wb_has_finance' ? true : rows), { status: 200 });
  };
  const fetch = (url, o) => {
    const u = new URL(url), id = u.pathname.split('/').pop() + '?' + (u.searchParams.get('select') || '') + (u.searchParams.get('is_active') === 'eq.false' ? '!trash' : '');
    sent.push(id);
    if (mode === 'hold') return new Promise(r => held.push(() => r(answer(u))));
    if (mode === 'one') return (chain = chain.then(() => new Promise(setImmediate)).then(() => answer(u)));
    return Promise.resolve(answer(u));
  };
  return { sent, free() { const h = held; held = []; mode = ''; h.forEach(f => f()); }, client: createClient('https://x.test', 'k', { global: { fetch }, auth: { persistSession: false } }) };
}
const load = async (opt) => { const s = server(opt), a = new SupabaseAdapter(); a.client = s.client; return JSON.parse(JSON.stringify(await a.loadAll())); };
const src = readFileSync(new URL('../js/data/supabase-adapter.js', import.meta.url), 'utf8');

test('كل قراءات التحميل تُرسل قبل أول جواب', async () => {
  const s = server({ mode: 'hold' }), a = new SupabaseAdapter(); a.client = s.client;
  const p = a.loadAll(); await tick(20);
  const first = s.sent.length; assert.ok(first >= 55, `أُرسل ${first} فقط`);
  for (const t of ['wb_councils', 'wb_orgs', 'wb_settings', 'wb_has_finance', 'wb_ruya_change_orders', 'wb_ruya_decision_push', 'wb_card_updates', 'wb_council_seats']) assert.ok(s.sent.some(x => x.startsWith(t + '?')), t);
  for (const t of ['wb_items', 'wb_concepts']) assert.ok(s.sent.includes(`${t}?*!trash`), `محذوفات ${t} مع البقية`);
  s.free(); await quiet(() => p);
  const late = s.sent.slice(first); assert.ok(late.length <= 1, `قراءات انتظرت: ${late}`);
});

test('ولا طلب عارٍ في loadAll: كل ثابت ينتظر لاحقاً يُرسل الآن', () => {
  const body = src.slice(src.indexOf('  async loadAll() {'), src.indexOf('const [\n      portfolios')), bare = body.match(/^ {4}const \w+P\s*= c\.\w+\(.*/gm);
  assert.equal(bare, null, String(bare));
});

test('النتيجة هي نفسها واحدة واحدة أو معاً، ولو غاب أي جدول اختياري', async () => {
  const whole = await quiet(() => load()); assert.deepEqual(whole, await quiet(() => load({ mode: 'one' })));
  assert.deepEqual(whole.projects.map(p => p.id).sort(), ['a1', 'd1'], 'المحذوف يصل مع البقية');
  const seen = server(), a = new SupabaseAdapter(); a.client = seen.client; await quiet(() => a.loadAll());
  const must = ['wb_portfolios', 'wb_individuals', 'wb_entities', 'wb_formations', 'wb_formation_members', 'wb_formation_entities', 'wb_concepts', 'wb_items', 'wb_project_phases'];
  for (const t of new Set(seen.sent.map(x => x.split('?')[0]))) for (const code of ['42P01', 'PGRST205', '42703']) {
    if (must.includes(t)) continue;
    const fail = (x) => (x === t ? code : null);
    assert.deepEqual(await quiet(() => load({ fail })), await quiet(() => load({ fail, mode: 'one' })), `${t} ${code}`);
  }
  for (const col of ['tags', 'deleted_at, deleted_batch', 'imported_from']) { const fail = (_t, u) => (u.searchParams.get('select') === col ? '42703' : null); assert.deepEqual(await quiet(() => load({ fail })), await quiet(() => load({ fail, mode: 'one' })), col); }
});

test('بلا عمود المحذوفات لا تُستعمل صفوفها', async () => {
  const r = await quiet(() => load({ fail: (_t, u) => (/deleted_batch/.test(u.search) ? '42703' : null) }));
  assert.equal(!!r.features.trash, false); assert.deepEqual(r.projects.map(p => p.id), ['a1']);
});

const role = async (opt) => { const s = server(opt), a = new AuthManager(s.client); a.user = { id: 'u' }; const out = quiet(() => a.fetchRole()); if (opt?.mode === 'hold') { await tick(20); a.sent = s.sent.length; a.early = [a.role, a.councilRows]; s.free(); } a.out = await out; return a; };
test('قراءة الدور: الأربع معاً، ولا يُنشر شيء قبل قبول الدور', async () => {
  const a = await role({ mode: 'hold' });
  assert.equal(a.sent, 4); assert.equal(a.early[0], null);
  assert.equal(a.role, 'editor'); assert.equal(a.finance, true); assert.deepEqual(a.councilRows, [{ council_id: 'c1', role: 'viewer' }, { org_id: 'o1', role: 'editor' }]);
});
test('بلا عمود role: المجلس معروف ودوره null، لا قائمة فارغة', async () => {
  const a = await role({ fail: (t, u) => (t === 'wb_council_access' && /role/.test(u.search) ? '42703' : t === 'wb_org_access' ? '42P01' : null) });
  assert.deepEqual(a.councilRows, [{ council_id: 'c1', role: null }]);
});
test('تعذّر الدور: role فارغ وسببه معروف، ولا تُنشر المجالس', async () => {
  const a = await role({ fail: (t, u) => (t === 'wb_user_roles' && /allowed_views/.test(u.search) ? '42501' : null) });
  assert.equal(a.out, null); assert.equal(a.role, null); assert.equal(a.roleError, '42501'); assert.ok(!a.councilRows?.length);
});
test('تعذّر «المالية» لا يمنحها ولا يكسر الدور', async () => {
  const a = await role({ fail: (t, u) => (/can_finance/.test(u.search) ? '42703' : null) });
  assert.equal(a.finance, false); assert.equal(a.role, 'editor');
});

test('reload: فشل التحميل يصل إلى من طلبه، ولا يمحو من يدير العمل', async () => {
  const { Store } = await import('../js/store.js');
  const s = new Store({ loadAll: async () => { throw new Error('سقط'); }, listItemMembers: async () => [] }); s._itemMembers = [{ item_id: 'a1' }];
  await assert.rejects(() => s.reload(), /سقط/); assert.equal(s._itemMembers.length, 1);
});
