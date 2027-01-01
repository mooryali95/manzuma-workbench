/* «وحّد» (v6_120): الاقتراح، والسجل الموحد، وصياغة المعاينة، والاستعادة من نسخة، والمرآة المحلية. أسماء مخترعة وحدها.
   القواعد في القاعدة نفسها، ومطابقة المرآة لها: tests/sql/unify.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as M from '../js/work-merge-model.js';
import { runUnify } from '../js/work-merge-local.js';
import { LANES } from '../js/council-board-model.js';
import { restoreShape } from '../js/data/realtime-tables.js';
import { OutboxAdapter } from '../js/data/outbox-adapter.js';
import { SupabaseAdapter } from '../js/data/supabase-adapter.js';
import { createClient } from '../js/vendor/supabase-js-2.117.2.js';
import { isWrite } from '../js/cards-live.js';
import { actionsFor } from '../js/admin-model.js';
import { Store } from '../js/store.js';
import { fieldName, useRefs, valueText } from '../js/activity-log-model.js';

const W = (id, name, x = {}) => ({ id, name, entity_type: 'مشروع', is_active: true, status: 'active', created_at: '2026-01-01', ...x }), P = (id, name, x = {}) => W(id, name, { card_type: 'project', ...x });
const full = (projects, x = {}) => ({ features: { unify: true, cards: true, cardAnswers: true }, projects, initiatives: [], products: [], brands: [], concepts: [], portfolios: [], councils: [], orgs: [], individuals: [], entities: [], tasks: [], project_phases: [], ...x });
const pairs = (f, o) => M.suggestions(f, { today: '2027-01-10', ...o }).map(s => s.pair), K = M.pairKey;

test('U1 الأسماء: القصير داخل الطويل بكلمتين فأكثر، بلا تشكيل', () => {
  const two = (a, b) => pairs(full([W('o', a), P('p', b)])).length;
  assert.equal(two('ملكة الباحث', 'ملكة الباحث · جهة'), 1); assert.equal(two('مَلَكة باحث', 'ملكة الباحث'), 1); assert.equal(two('برنامج الباحث', 'ملكة الباحث'), 0); assert.equal(two('تدريب', 'تدريب القادة'), 0); assert.equal(two('تدريب', 'تدريب'), 1);
});
test('U2 ما لا يُقترح', () => {
  const n = 'ملكة الباحث', one = (o, p = {}, opt) => pairs(full([W('o', n, o), P('p', n, p)]), opt);
  assert.deepEqual(one({}), [K('o', 'p')]);
  for (const [o, p] of [[{ card_type: 'project' }], [{ id: 'p27:year' }], [{ status: 'archived', archived_at: 'x' }], [{}, { status: 'archived', archived_at: 'x' }], [{ graduated_to_org_id: 'g' }], [{ entity_id: 'a' }, { entity_id: 'b' }], [{ unified_into: 'z' }], [{ deleted_at: 'x' }]]) assert.deepEqual(one(o, p), [], JSON.stringify([o, p]));
  assert.deepEqual(one({ entity_id: 'a' }), [K('o', 'p')]); assert.deepEqual(one({}, {}, { not: [['p', 'o']] }), []);
  const later = { [K('o', 'p')]: '2027-01-04' }; assert.deepEqual(one({}, {}, { later, today: '2027-01-10' }), []); assert.deepEqual(one({}, {}, { later, today: '2027-01-11' }), [K('o', 'p')]);
  const off = full([W('o', n), P('p', n)]); off.features.unify = false; assert.deepEqual(pairs(off), [], 'قبل v6_120');
});
test('U3 براند بأعمال كثيرة اقتراح واحد، وعملا خطة متساويان يُختار بينهما', () => {
  const six = Array.from({ length: 6 }, (_, i) => W('o' + i, 'ملكة الباحث · دفعة ' + i, { brand_id: 'b', created_at: `2026-0${i + 1}-01` }));
  const s = M.suggestions(full([...six, P('p', 'ملكة الباحث', { card_type: 'brand', brand_id: 'b' })], { brands: [{ id: 'b', name: 'ملكة الباحث' }] }), { today: '2027-01-10' });
  assert.deepEqual(s.map(x => [x.old.id, x.plan.id]), [['o0', 'p']]); const t = M.suggestions(full([W('o', 'ملكة الباحث'), P('p1', 'ملكة الباحث'), P('p2', 'ملكة الباحث')]), { today: '2027-01-10' }); assert.deepEqual([t.length, t[0].plans.map(x => x.id)], [1, ['p1', 'p2']]);
});
test('U4 السجل الموحد، وما يُمنع', () => {
  const f = full([W('o', 'قديم', { unified_into: 'p', status: 'archived', archived_at: 'x', parent_id: 'c1' }), P('p', 'باق', { parent_id: 'c2' }), W('z', 'غيره', { parent_id: 'c3' }), W('h', 'باقيه محجوب', { unified_into: 'hidden' })], { brands: [{ id: 'b1', name: 'أ', unified_into: 'b2' }, { id: 'b2', name: 'ب' }], concepts: ['c1', 'c2', 'c3'].map(id => ({ id, name: id })) });
  assert.deepEqual(['o', 'p', 'z', 'h', 'nope'].map(id => M.resolveUnified(f, 'work', id)), ['p', null, null, null, null]); assert.equal(M.resolveUnified(f, 'brand', 'b1'), 'b2'); const B = (...a) => M.unifiedBlock(f, ...a);
  assert.match(B('work', 'o', 'restore'), /وُحّد «قديم» في «باق»/); assert.match(B('work', 'p', 'delete'), /وُحّد فيه «قديم»/); assert.equal(B('work', 'p', 'restore'), null); assert.equal(B('work', 'z', 'delete'), null); assert.match(B('brand', 'b2', 'delete'), /وُحّد فيه «أ»/); assert.match(B('work', 'h', 'restore'), /في سجل آخر/);
  for (const c of ['c1', 'c2']) assert.match(B('concept', c, 'delete'), /فيه عمل موحّد/); assert.equal(B('concept', 'c3', 'delete'), null);
  /* القائمة المشتركة ⋯ في كل الشاشات */
  const may = (kind, o, id) => { const a = actionsFor({ full: f, canWrite: true }, kind, o, { canWrite: true, isOwner: true }).flatMap(g => g.items).find(x => x.id === id); return a.ok ? 'ok' : a.reason; };
  assert.match(String(may('work', f.projects[0], 'restore')), /تراجع عن التوحيد/); assert.match(String(may('work', f.projects[0], 'delete')), /تراجع عن التوحيد/); assert.match(String(may('work', f.projects[1], 'delete')), /قبل الحذف/); assert.equal(may('work', f.projects[2], 'delete'), 'ok'); assert.match(String(may('line', f.concepts[0], 'delete')), /فيه عمل موحّد/);
});
test('U5 صياغة المعاينة وما بقي بعد «تراجع»', () => {
  const p = { from: { name: 'قديم' }, into: { name: 'باق' }, ask: [], fill: [], stay: [], move: [], warn: [], phases: { n: 0 }, brand: null }, L = (x, o) => M.previewLines({ ...p, ...x }, o);
  const tasks = (n, own = n) => L({ move: [{ key: 'tasks', n, own }] }).move; assert.deepEqual([1, 2, 3, 11].map(n => tasks(n)), ['ينتقل إليه: مهمة واحدة', 'ينتقل إليه: مهمتان', 'ينتقل إليه: 3 مهام', 'ينتقل إليه: 11 مهمة']); assert.match(tasks(3, 2), /منها واحدة كتبها غيرك/);
  assert.equal(L({}).keep, null); assert.equal(L({}).brand, null); assert.match(L({ stay: [{ label: 'النوع', plan: 'مبادرة', old: 'مشروع' }] }).keep, /النوع: مبادرة \(كان في القديم: مشروع\)/);
  const b = { brand: { ok: true, old: 'أ', plan: 'ب', ask: [], fill: [] } }; assert.equal(L(b).brand, 'براند «أ» يبقى منفصلاً'); assert.equal(L(b, { brand: true }).brand, 'براند «أ» يُوحَّد في «ب»');
  assert.deepEqual([M.needsAnswers(p), M.needsAnswers({ ...p, ...b }), M.needsAnswers({ ...p, phases: { n: 1, ask: true } })], [false, true, true]); const q = { ...p, ask: [{ key: 'name' }, { key: 'client' }] }; assert.deepEqual([M.answersReady(q, {}), M.answersReady(q, { name: 'old' }), M.answersReady(q, { name: 'old', client: 'plan' })], ['name', 'client', null]);
  assert.equal(M.keptText([]), ''); assert.match(M.keptText([{ what: 'name', n: 1 }]), /إلا شيئاً واحداً غُيّر بعد التوحيد فبقي: الاسم/); assert.match(M.keptText([{ what: 'tasks', n: 2 }]), /إلا شيئين غُيّرا بعد التوحيد فبقيا: مهمتان/); assert.match(M.keptText([{ what: 'tasks', n: 2 }, { what: 'responsible', n: 1 }]), /إلا 3 أشياء غُيّرت بعد التوحيد فبقيت: مهمتان والمسؤول/); assert.match(M.keptText([{ what: 'tasks', n: 11 }]), /إلا 11 شيئاً .*11 مهمة/);
});

const uni = (x = {}) => full([W('o', 'قديم', { unified_into: 'p', status: 'archived', archived_at: 'x' }), P('p', 'باق')], x), apart = () => full([W('o', 'قديم'), P('p', 'باق')]);
test('U6 الاستعادة: الأزواج نفسها هنا وهناك، وإلا لا يُكتب شيء', () => {
  const why = (now, back) => M.unifyClash(now, back).map(c => c.why); assert.deepEqual(why(uni(), uni()), []); assert.deepEqual(why(uni(), apart()), ['older']); assert.deepEqual(why(apart(), uni()), ['undone']); assert.deepEqual(why(uni(), full([P('p', 'باق')])), ['older'], 'الباقي وحده في النسخة'); assert.deepEqual(why(uni(), full([W('q', 'غيرهما')])), []); assert.deepEqual(why(full([]), uni()), []);
  assert.match(M.clashText(M.unifyClash(uni(), apart())), /هذه النسخة أقدم من توحيد «قديم» في «باق». تراجع عن التوحيد، ثم استعد النسخة/); assert.match(M.clashText(M.unifyClash(apart(), uni())), /أُخذت هذه النسخة و«قديم» موحّد في «باق»/);
  const snap = { ...uni(), project_phases: [{ id: 'x1', item_id: 'o' }, { id: 'x2', item_id: 'p' }], card_updates: [{ id: 'u2', item_id: 'p' }], card_asks: [{ id: 'u1', item_id: 'p', text: 'غيّروا الاسم' }] }, opt = { sharing: true, cards: true, answers: true };
  const a = restoreShape(snap, { ...opt, unify: true, unified: ['o'] }); assert.deepEqual([a.projects.map(r => r.id), 'unified_into' in a.projects[0], a.project_phases.map(r => r.id), a.card_asks[0].text, a.card_skipped], [['p'], false, ['x2'], 'غيّروا الاسم', undefined]);
  const e = restoreShape(snap, { ...opt, unify: true }); assert.deepEqual([e.projects.map(r => [r.id, 'unified_into' in r]), e.project_phases.length], [[['o', false], ['p', false]], 2], 'إلى قاعدة ليس فيها القديم يدخل بمراحله');
  const old = restoreShape(snap, { ...opt, unify: false }); assert.ok(old.projects.every(r => !('unified_into' in r)) && old.card_asks.length === 0 && old.card_updates.length === 1); assert.deepEqual(old.card_skipped.map(s => s.id), ['u1']);
  const both = restoreShape({ ...snap, card_reqs: [{ id: 'r', item_id: 'p', kind: 'place', title: 'مكان' }] }, { sharing: true, cards: true, answers: false }); assert.equal(both.card_skipped.length, 2, 'v6_119 وv6_120 معاً في التقرير');
});
const shop = (live, adapter) => { const st = Object.create(Store.prototype); Object.defineProperties(st, { adapter: { value: adapter }, assertWrite: { value: () => {} }, markLocalWrite: { value: () => {} }, reload: { value: async () => {} }, auth: { value: null }, full: { value: live } }); return st; };
test('U6 المخزن: يُرفض قبل أول كتابة، والوسم آخر خطوة وما لم يُقبل يُسمّى', async () => {
  const log = [], ad = { importSnapshot: async (s) => { log.push(['write', (s.projects || []).map(r => r.id)]); return {}; }, unifyCall: async (fn, a) => { log.push([fn, a.p_pairs]); return { ok: true, marked: 1, skipped: ['b1'] }; } }, file = (data) => ({ meta: { app: 'manzuma-workbench' }, data });
  await assert.rejects(shop(uni(), ad).importSnapshot(file(apart())), /أقدم من توحيد/); await assert.rejects(shop(apart(), ad).importSnapshot(file(uni())), /موحّد في/); const un = uni(); un.features.unifyUnread = true; await assert.rejects(shop(un, ad).importSnapshot(file(uni())), /تعذّر التحقق من الأعمال الموحدة/); assert.deepEqual(log, []);
  const same = await shop(uni(), ad).importSnapshot(file(uni())); assert.deepEqual([log, same.skipped], [[['write', ['p']]], [{ id: 'o', why: 'سجل واحد موحّد بقي كما هو' }]]); log.length = 0;
  const empty = await shop(full([]), ad).importSnapshot(file(uni({ brands: [{ id: 'b1', name: 'براند', unified_into: 'b2' }, { id: 'b2', name: 'ب' }] }))); assert.deepEqual(log, [['write', ['o', 'p']], ['mark', [{ kind: 'work', from: 'o', into: 'p' }, { kind: 'brand', from: 'b1', into: 'b2' }]]]); assert.deepEqual(empty.skipped, [{ id: 'b1', why: 'لم يعد وسم توحيد «براند»' }]); log.length = 0;
  const before = full([]); before.features.unify = false; const r = await shop(before, ad).importSnapshot(file(uni())); assert.deepEqual([log.length, r.skipped.map(x => x.why)], [1, ['«قديم» موحّد في النسخة، ووسم التوحيد يحتاج ملف v6_120']]);
});

const server = (fail) => createClient('https://x.test', 'k', { auth: { persistSession: false }, global: { fetch: async (url) => { const u = new URL(url), code = /\/wb_items$/.test(u.pathname) && u.searchParams.get('select') === 'unified_into' ? fail : null; if (code === 'net') throw new TypeError('Failed to fetch'); return new Response(JSON.stringify(code ? { code, message: code } : []), { status: code ? 400 : 200 }); } } });
test('U10 العلم من العمود نفسه، والقراءة ليست كتابة', async () => {
  const flags = async (fail) => { const a = new SupabaseAdapter(); a.client = server(fail); const w = console.warn; console.warn = () => {}; try { const f = (await a.loadAll()).features; return [f.unify, f.unifyUnread]; } finally { console.warn = w; } };
  assert.deepEqual(await flags(null), [true, false]); assert.deepEqual(await flags('42703'), [false, false]); assert.deepEqual(await flags('PGRST204'), [false, false]); assert.deepEqual(await flags('net'), [false, true]); assert.deepEqual(await flags('57014'), [false, true]);
  assert.deepEqual(['state', 'preview'].map(f => isWrite('unifyCall', [f])), [false, false]); assert.ok(['do', 'undo', 'not', 'mark'].every(f => isWrite('unifyCall', [f]))); assert.equal(isWrite('cardCall', ['removed']), false); assert.ok(['req_add', 'req_remove', 'reopen', 'undo'].every(f => isWrite('cardCall', [f])));
  const sent = [], inner = { unifyCall: async (f) => { sent.push(f); return f; }, cardCall: async (f) => { sent.push(f); return f; } }, ob = new OutboxAdapter(inner), nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
  try { for (const f of ['do', 'undo', 'not']) await assert.rejects(async () => ob.unifyCall(f, {}), /التوحيد يحتاج اتصالاً/); assert.ok(!sent.includes('do')); } finally { if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator; }
});
test('U11 مسارات الخطة في الترحيل هي LANES، واسم العمود في السجل', async () => {
  const sql = await readFile(new URL('../supabase/migrations/v6_120_unify_head.sql', import.meta.url), 'utf8'), fn = sql.slice(sql.indexOf('FUNCTION public.wb_unify_planned')).split('$$')[1]; for (const l of LANES) assert.ok(fn.includes(`'${l.key}'`), l.key);
  assert.equal(fieldName('unified_into'), 'وُحّد في'); useRefs(uni()); assert.equal(valueText('wb_items', 'unified_into', 'p'), 'باق');
});
test('المرآة: معاينة ثم توحيد ثم تراجع، وغير المالك لا يصل', () => {
  const s = full([W('o', 'ملكة الباحث', { parent_id: 'c', description: 'وصف', tags: [], team_ids: [] }), P('p', 'ملكة الباحث · الخطة', { parent_id: 'c', tags: [], team_ids: [] })], { concepts: [{ id: 'c', name: 'م', portfolio_id: 'f' }], portfolios: [{ id: 'f', name_ar: 'محفظة', council_id: 'k' }], councils: [{ id: 'k', name_ar: 'مجلس' }], tasks: [{ id: 't', title: 'م', link_level: 'item', link_id: 'o', owner_id: 'u' }], _unify: [] });
  const c = { me: 'u', owner: true, live: () => true, see: () => true, write: () => true }, a = { p_from: 'o', p_into: 'p', p_opts: {} }; assert.throws(() => runUnify(s, 'preview', a, { ...c, owner: false }), /التوحيد للمالك وحده/);
  const p = runUnify(s, 'preview', a, c); assert.deepEqual([p.stop, p.ask.map(x => x.key)], [[], ['name']]); const r = runUnify(s, 'do', { ...a, p_pick: { name: 'old' }, p_seal: p.seal }, c), by = (id) => s.projects.find(x => x.id === id); assert.deepEqual([by('p').name, by('p').description, by('o').unified_into, by('o').status, s.tasks[0].link_id], ['ملكة الباحث', 'وصف', 'p', 'archived', 'p']);
  assert.deepEqual(runUnify(s, 'undo', { p_from: 'o', p_run: r.run }, c), { ok: true, kept: [] }); assert.deepEqual([by('p').name, by('o').unified_into, by('o').status, s.tasks[0].link_id], ['ملكة الباحث · الخطة', null, 'active', 'o']);
});

test('المرآة: شكل قديم أبوه منتجه (parent_id) يعود إليه بعد «تراجع»، هو وما تحت المنتج', () => {
  const c = { me: 'u', owner: true, live: () => true, see: () => true, write: () => true };
  for (const from of ['o', 'x']) {
    const s = full([W('o', 'ملكة الباحث', { parent_id: 'x', tags: [], team_ids: [] })], { products: [P('p', 'ملكة الباحث · الخطة', { entity_type: 'منتج', parent_id: 'cb', tags: [], team_ids: [] }), W('x', 'منتج قديم', { entity_type: 'منتج', parent_id: 'c', tags: [], team_ids: [] })], concepts: [{ id: 'c', name: 'م', portfolio_id: 'f' }, { id: 'cb', name: 'ن', portfolio_id: 'f' }], portfolios: [{ id: 'f', name_ar: 'محفظة', council_id: 'k' }], councils: [{ id: 'k', name_ar: 'مجلس' }], _unify: [] });
    const a = { p_from: from, p_into: 'p', p_opts: {} }, p = runUnify(s, 'preview', a, c); assert.deepEqual(p.stop, []); const r = runUnify(s, 'do', { ...a, p_pick: Object.fromEntries(p.ask.map(x => [x.key, 'plan'])), p_seal: p.seal }, c); assert.deepEqual(runUnify(s, 'undo', { p_from: from, p_run: r.run }, c), { ok: true, kept: [] }, from); assert.equal(s.projects.find(x => x.id === 'o').parent_id, 'x', from);
  }
});

test('عملية من خطوات كثيرة تُرفض قبل أولها إن كان فيها موحّد، والمكان والجهة يمران', async () => {
  const s = uni({ products: [{ id: 'px', name: 'منتج', entity_type: 'منتج', parent_id: 'c' }], concepts: [{ id: 'c', name: 'م', portfolio_id: 'f' }] }), o = s.projects.find(x => x.id === 'o'), p = s.projects.find(x => x.id === 'p'); s.projects.unshift(W('k1', 'عمل أول', { parent_item_id: 'px', parent_id: 'c' }));
  const not = (ops, re = /تراجع عن التوحيد/) => assert.throws(() => M.checkUnified(s, ops), re), ok = (ops) => M.checkUnified(s, ops);
  /* المنتج وتحته الباقي، ثم وتحته القديم المخفي */
  for (const r of [p, o]) { r.parent_item_id = 'px'; assert.match(M.unifiedBlock(s, 'work', 'px', 'delete'), new RegExp(`فيه عمل موحّد: «${r.name}»`)); assert.equal(actionsFor({ full: s, canWrite: true }, 'work', s.products[0], { canWrite: true, isOwner: true }).flatMap(g => g.items).find(a => a.id === 'delete').ok, false); r.parent_item_id = null; }
  assert.equal(M.unifiedBlock(s, 'work', 'px', 'delete'), null); assert.equal(M.unifiedBlock(s, 'work', 'px', 'archive'), null); assert.ok(M.unifiedBlock(s, 'work', 'o', 'archive'), 'حالة القديم لا تتغيّر أيضاً');
  const rm = (table, id) => ({ table, id, op: 'remove' }), up = (id, patch) => ({ table: 'projects', id, patch });
  not([rm('projects', 'k1'), rm('projects', 'p')], /وُحّد فيه/); not([rm('projects', 'o')]); not([up('k1', { tags: ['س'] }), up('o', { tags: ['س'] })]); not([up('o', { parent_id: 'c2', name: 'غيره' })]); not([up('o', { deleted_at: 'x' })]);
  ok([up('o', { parent_id: 'c2', parent_item_id: null, portfolio_override_id: 'f2', entity_id: 'e' }), up('o', { name: o.name }), up('p', { name: 'س' }), rm('projects', 'k1'), rm('tasks', 'o')]);
  /* المفهوم يُحذف بعد أن يفرغ لا قبله */
  o.parent_id = p.parent_id = 'c'; not([rm('concepts', 'c')], /فيه عمل موحّد/); not([up('p', { parent_id: 'c2' }), rm('concepts', 'c')], /فيه عمل موحّد/); ok([up('p', { parent_id: 'c2' }), up('o', { parent_id: 'c2' }), rm('concepts', 'c')]);
  M.checkUnified({ ...s, features: {} }, [rm('projects', 'o')]);
  /* كل حلقة تسأل قبل أول كتابة */
  for (const [f, from, write] of [['components/impact-dialog', 'async function execute', 'actUpdate'], ['components/concept-actions', 'reshapePlan(store.full', 'actUpdate'], ['components/free-tags', 'if (done.length) offerUndo', 'actUpdate'], ['views/council-board', 'offerUndo(`اعتُمد', 'actUpdate'], ['components/plan-import', 'async function runOps', 'actCreate'], ['components/plan-seed', 'async function runOps', 'actCreate']]) {
    const src = await readFile(new URL(`../js/${f}.js`, import.meta.url), 'utf8'), at = src.indexOf(from), ask = src.indexOf('checkUnified(', at); assert.ok(at > 0 && ask > at && ask < src.indexOf(write, at), f); assert.match(src, /import \{ checkUnified \}/, f); }
});
test('مكتبة الأرشيف بلا الموحّد، وما يُستورد بلا وسمه', async () => {
  const { libraryEntries, copyFields } = await import('../js/library-model.js'), s = uni({ concepts: [{ id: 'c', name: 'م', status: 'archived' }] }); s.projects.push(W('z', 'مؤرشف عادي', { status: 'archived', parent_id: 'c' })); s.projects.find(x => x.id === 'o').parent_id = 'c';
  const l = libraryEntries(s); assert.deepEqual(l.map(e => e.id).sort(), ['c', 'z']); assert.deepEqual(l.find(e => e.id === 'c').children.map(c => c.id), ['z']); assert.equal('unified_into' in copyFields({ name: 'س', unified_into: 'p' }), false);
});
test('حارس المرآة: نقل المحفظة والمفهوم يكتمل وفيهما القديم المخفي', async () => {
  const { guardUnified } = await import('../js/work-merge-local.js'), { reshapePlan } = await import('../js/concept-model.js'), { deleteSteps } = await import('../js/admin-model.js');
  const s = uni({ concepts: [{ id: 'c', name: 'م', portfolio_id: 'f' }, { id: 'c2', name: 'م2', portfolio_id: 'f2' }], portfolios: [{ id: 'f', name: 'أ', council_id: 'a' }, { id: 'f2', name: 'ب', council_id: 'a' }], councils: [{ id: 'a', name_ar: 'مجلس' }] }), o = s.projects.find(x => x.id === 'o'); for (const r of s.projects) r.parent_id = 'c'; o.portfolio_override_id = 'f';
  const go = (ups) => { for (const u of ups) { const row = (s[u.table] || []).find(r => r.id === u.id); Object.assign(row, guardUnified(s, u.table, { ...row, ...u.patch }, row)); } };
  const mv = deleteSteps(s, 'portfolio', 'f', { mode: 'move', target: 'f2', councilId: 'a' }); assert.ok(mv.updates.some(u => u.id === 'o')); M.checkUnified(s, mv.updates); go(mv.updates); assert.equal(o.portfolio_override_id === 'f', false);
  const re = reshapePlan(s, 'c', 'c2'); assert.ok(re.some(u => u.id === 'o')); M.checkUnified(s, re); go(re); assert.deepEqual(s.projects.map(r => r.parent_id), ['c2', 'c2']);
  for (const x of [{ name: 'س' }, { status: 'active' }, { deleted_at: 'x' }, { unified_into: null }, { parent_id: 'c', tags: ['س'] }]) assert.throws(() => guardUnified(s, 'projects', { ...o, ...x }, o), /وُحّد/);
});
