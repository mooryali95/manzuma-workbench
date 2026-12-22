/* P1b: «تراجع» التحويل بين مبادرة ومشروع ومنتج على مهايئ يحاكي قاعدة الخادم wb_items_client_rule (v6_29) */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
/* DOM أدنى للتنبيه: زر «تراجع» ونصوص التنبيهات */
const shown = []; let undoClick = null;
const el = () => {
  const x = { style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, contains: () => false }, className: '', textContent: '', _q: {},
    setAttribute() {}, addEventListener(ev, fn) { if (ev === 'click') x.click = fn; }, remove() {}, closest: () => null,
    querySelectorAll: () => [], querySelector(s) { return (x._q[s] ||= el()); },
    appendChild(c) { x.children.push(c); shown.push(c); if (c._q?.['.tu-btn']) undoClick = () => c._q['.tu-btn'].click(); } };
  return x;
};
globalThis.document = { createElement: el, querySelector: () => null, body: el() };
globalThis.window = globalThis.window || { addEventListener() {} };
const { Store } = await import('../js/store.js');
const { offerUndoConvert, offerUndoEdit } = await import('../js/components/undo.js');
const { setWriteGate, plannerWrite } = await import('../js/write-gate.js');

const NOW = '2026-12-22T00:00:00Z', ME = 'me@x';
const LIST = { products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' };
/* الجدول واحد في الخادم (wb_items)، والقاعدة تعمل على تحديث client_status أو entity_id أو entity_type */
function server(row, { stampFails = false } = {}) {
  let db = { client_status: null, entity_id: null, contracted_at: null, contracted_by: null, ...row };
  const calls = [];
  return { calls, get db() { return db; }, async update(_t, _id, patch) {
    calls.push(patch);
    if (stampFails && 'contracted_at' in patch) throw new Error('رفض');
    const old = db, n = { ...db, ...patch };
    if (['client_status', 'entity_id', 'entity_type'].some(k => k in patch)) {
      if (n.entity_type === 'منتج') n.client_status = null;
      else {
        if (n.client_status === 'contracted' && !n.entity_id) throw new Error('المشروع يحتاج عميلاً متعاقداً: اختر الجهة أولاً');
        if (n.client_status === 'contracted') n.entity_type = 'مشروع'; else if (n.client_status === 'prospect') n.entity_type = 'مبادرة';
        if (n.client_status === 'contracted' && old.client_status !== 'contracted') { n.contracted_at = NOW; n.contracted_by = ME; }
        else if (n.client_status !== 'contracted') { n.contracted_at = null; n.contracted_by = null; }
      }
    }
    db = n; return { ...db };
  } };
}
function world(row, opts) {
  const srv = server(row, opts);
  const s = new Store(srv);
  s.full = { products: [], initiatives: [], projects: [], concepts: [], councils: [], portfolios: [] };
  const tb = Object.keys(LIST).find(k => LIST[k] === row.entity_type);
  s.full[tb].push({ ...srv.db }); s.councilId = null; s._project?.();
  s.logAudit = async () => {};
  return { srv, s, before: { ...srv.db } };
}
const texts = () => shown.map(x => `${x.textContent || ''} ${x._q?.['.tu-msg']?.textContent || ''}`).join(' | ');
beforeEach(() => { shown.length = 0; undoClick = null; });
const same = (a, b, m) => { for (const k of ['entity_type', 'client_status', 'entity_id', 'contracted_at', 'contracted_by']) assert.equal(a[k] ?? null, b[k] ?? null, `${m}: ${k}`); };
const inOne = (s) => Object.entries({ product: 'products', initiative: 'initiatives', project: 'projects' }).filter(([, t]) => s.full[t].length).map(([k]) => k).join();

const CASES = [
  ['مشروع بلا حالة ← مبادرة محتملة', { entity_type: 'مشروع' }, 'project', 'initiative', { client_status: 'prospect' }],
  ['مبادرة بلا حالة ← مشروع متعاقد', { entity_type: 'مبادرة' }, 'initiative', 'project', { client_status: 'contracted', entity_id: 'e1' }],
  ['مبادرة محتملة ← مشروع متعاقد', { entity_type: 'مبادرة', client_status: 'prospect', entity_id: 'e2' }, 'initiative', 'project', { client_status: 'contracted', entity_id: 'e1' }],
  ['مشروع متعاقد ← مبادرة محتملة', { entity_type: 'مشروع', client_status: 'contracted', entity_id: 'e1', contracted_at: '2025-01-01', contracted_by: 'old@x' }, 'project', 'initiative', { client_status: 'prospect' }],
  ['مشروع متعاقد ← منتج', { entity_type: 'مشروع', client_status: 'contracted', entity_id: 'e1', contracted_at: '2025-01-01', contracted_by: 'old@x' }, 'project', 'product', {}]
];
for (const [name, row, from, to, patch] of CASES) test(`«تراجع» كامل: ${name}`, async () => {
  const { srv, s, before } = world({ id: 'w', name: 'عمل', ...row });
  await s.convertItemKind(before, from, to, patch);
  assert.equal(srv.db.entity_type, LIST[{ product: 'products', initiative: 'initiatives', project: 'projects' }[to]]);
  assert.equal(inOne(s), to);
  srv.calls.length = 0;
  offerUndoConvert(s, { before, from, to, message: 'حُوّل', after() {} });
  assert.ok(undoClick, 'زر التراجع معروض'); await undoClick();
  same(srv.db, before, name);
  assert.equal(inOne(s), from, 'والسجل في سلته');
  same(s.full[{ product: 'products', initiative: 'initiatives', project: 'projects' }[from]][0], before, 'وفي الذاكرة');
  assert.ok('client_status' in srv.calls[0] && 'entity_id' in srv.calls[0] && 'entity_type' in srv.calls[0], 'الحقول والنوع في تحديث واحد');
  assert.equal(srv.calls.length, before.contracted_at ? 2 : 1, 'وختم التعاقد وحده في الثاني');
});

test('ختم التعاقد إن تعذّرت استعادته يُقال صراحة', async () => {
  const row = { id: 'w', entity_type: 'مشروع', client_status: 'contracted', entity_id: 'e1', contracted_at: '2025-01-01', contracted_by: 'old@x' };
  const { srv, s, before } = world(row, { stampFails: true });
  await s.convertItemKind(before, 'project', 'initiative', { client_status: 'prospect' });
  offerUndoConvert(s, { before, from: 'project', to: 'initiative', message: 'حُوّل', after() {} });
  await undoClick();
  assert.equal(srv.db.entity_type, 'مشروع'); assert.equal(srv.db.contracted_at, NOW);
  assert.match(texts(), /لم يُستعد تاريخ التعاقد السابق/);
});

test('نوع قديم يخالف حالة العميل: لا نعد بتراجع يرفضه الخادم', async () => {
  const { s, before } = world({ id: 'w', entity_type: 'مبادرة', client_status: 'contracted', entity_id: 'e1' });
  offerUndoConvert(s, { before, from: 'initiative', to: 'project', message: 'حُوّل', after() {} });
  assert.equal(undoClick, null); assert.match(texts(), /حُوّل/);
});

test('التحويل الذي أبقى الخادم فيه النوع لا يُعدّ تاماً', async () => {
  const { s, before } = world({ id: 'w', entity_type: 'مشروع', client_status: 'contracted', entity_id: 'e1', contracted_at: '2025-01-01' });
  await assert.rejects(() => s.convertItemKind(before, 'project', 'initiative'), /بقي النوع «مشروع»/);
});

test('تراجع تعديل عادي أخرج العمل من «متعاقد» يعيد الختم', async () => {
  const { srv, s, before } = world({ id: 'w', entity_type: 'مشروع', client_status: 'contracted', entity_id: 'e1', contracted_at: '2025-01-01', contracted_by: 'old@x' });
  await s.actUpdate('projects', 'w', { client_status: null });
  assert.equal(srv.db.contracted_at, null);
  offerUndoEdit(s, 'projects', before, { client_status: null }, 'عمل', () => {});
  await undoClick(); same(srv.db, before, 'تعديل');
});

test('كتابة المخطِّط تمر بالبوابة أولاً، وكل مستدعٍ يمر من plannerWrite', async () => {
  let wrote = 0;
  setWriteGate(() => true);
  await assert.rejects(() => plannerWrite(async () => { wrote++; }), { code: 'LEAD_READONLY' });
  assert.equal(wrote, 0, 'لا كتابة قبل البوابة');
  setWriteGate(null);
  await plannerWrite(async () => { wrote++; }); assert.equal(wrote, 1);
  const root = new URL('../js/', import.meta.url); let seen = 0;
  for (const f of readdirSync(root, { recursive: true }).map(String).filter(x => x.endsWith('.js') && !x.startsWith('data'))) {
    for (const line of readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8').split('\n')) {
      if (!/\.(savePlanOps|setPlanBaseline)\(/.test(line)) continue;
      seen++; assert.match(line, /plannerWrite\(\(\) => /, `${f}: ${line.trim()}`);
    }
  }
  assert.ok(seen >= 3, String(seen));
});

test('قرار أمر التغيير يمر في «القيادة»، والتعديل العادي لا', async () => {
  const { s, before } = world({ id: 'w', entity_type: 'مشروع' });
  s.adapter.recordChangeDecision = async (id, co, verdict) => ({ id: 'd1', item_id: id, ruya_change_order_id: co, change_verdict: verdict });
  s.adapter.localCanWriteCouncil = () => true;
  setWriteGate((act) => act !== 'decision');
  assert.equal((await s.recordChangeDecision(before, 'co1', 'approved', '')).change_verdict, 'approved');
  await assert.rejects(() => s.actUpdate('projects', 'w', { name: 'س' }), { code: 'LEAD_READONLY' });
  s.adapter.localCanWriteCouncil = () => false;
  await assert.rejects(() => s.recordChangeDecision(before, 'co1', 'approved', ''), { code: '42501' }, 'والصلاحية كما هي');
  setWriteGate(null);
});
