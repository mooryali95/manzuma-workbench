/* المتجر (v6.64): setStatus والاستعادة بالدفعة، ودمج المجالس، والرجوع من مجلس غير حي — LocalAdapter */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { Store } = await import('../js/store.js');

const seed = () => ({
  councils: [{ id: 'c1', name_ar: 'أ', is_active: true, sort_order: 1 }, { id: 'c2', name_ar: 'أ مكرر', is_active: true, sort_order: 2 }],
  portfolios: [{ id: 'p1', name_ar: 'رواد', council_id: 'c1' }, { id: 'p2', name_ar: 'مكررة', council_id: 'c2' }],
  concepts: [{ id: 'l1', name: 'خط', portfolio_id: 'p1', is_active: true }, { id: 'l2', name: 'خط مجلس', council_id: 'c2', is_active: true }],
  products: [], initiatives: [{ id: 'i1', name: 'مبادرة', parent_id: 'l1', is_active: true, status: 'paused' }], projects: [],
  formations: [{ id: 'f2', name_ar: 'تشكيل', council_id: 'c2' }], decisions: [{ id: 'd1', item_id: 'i1', council_id: 'c2' }],
  individuals: [], entities: [], formation_members: [], formation_entities: [], project_phases: [], audit_log: [], baselines: []
});
async function boot(data = seed(), councilId = 'c1') {
  for (const k of Object.keys(mem)) delete mem[k];
  mem.manzuma_wb_v4 = JSON.stringify(data);
  mem['manzuma.council'] = councilId;
  const s = new Store(new LocalAdapter());
  s.adapter.logAudit = async (e) => ({ id: Math.random(), ...e });
  await s.boot();
  return s;
}
const ids = (a) => (a || []).map(r => r.id);

test('setStatus: الأرشفة تكتب الصفوف المحددة وحدها، والأبناء يُخفون ويعودون بحالاتهم', async () => {
  const s = await boot();
  assert.equal(s.lifecycleEnabled, true);
  const batch = await s.archive('portfolio', ['p1']);
  assert.match(batch, /^arc/);
  assert.deepEqual(ids(s.state.portfolios), []);
  assert.deepEqual(ids(s.state.concepts), [], 'الخط تبعاً لمحفظته');
  assert.deepEqual(ids(s.state.initiatives), []);
  assert.equal(s.full.initiatives[0].status, 'paused', 'الحالة المخزّنة لم تتغير');
  assert.equal(s.statusOf('initiatives', 'i1').inheritedFrom.id, 'p1');
  assert.deepEqual(s.archived().map(r => r.id), ['p1']);
  const saved = JSON.parse(mem.manzuma_wb_v4).portfolios.find(p => p.id === 'p1');
  assert.equal(saved.status, 'archived');
  assert.equal(saved.archived_batch, batch);
  const n = await s.restoreArchived(batch);
  assert.equal(n, 1);
  assert.deepEqual(ids(s.state.portfolios), ['p1']);
  assert.deepEqual(ids(s.state.initiatives), ['i1']);
  assert.equal(s.statusOf('initiatives', 'i1').effective, 'paused');
});

test('setStatus: الإيقاف والاستئناف، وأرشفة المفهوم تحفظ archived_at للقرّاء القدامى', async () => {
  const s = await boot();
  await s.pause('line', ['l1']);
  assert.equal(s.statusOf('concepts', 'l1').own, 'paused');
  assert.deepEqual(ids(s.state.concepts), ['l1'], 'الموقوف يبقى ظاهراً');
  await s.resume('line', ['l1']);
  assert.equal(s.statusOf('concepts', 'l1').own, 'active');
  const b = await s.archive('line', ['l1']);
  const c = s.full.concepts.find(x => x.id === 'l1');
  assert.ok(c.archived_at && c.status === 'archived' && c.archived_batch === b);
  assert.deepEqual(ids(s.archivedConcepts()), ['l1']);
  await s.restoreArchived(c);
  assert.equal(c.archived_at, null);
});

test('mergeCouncils: ينقل المحافظ والخطوط والتشكيلات والقرارات، والمصدر في المحذوفات', async () => {
  const s = await boot(seed(), 'c2');
  const n = await s.mergeCouncils('c2', 'c1');
  assert.equal(n, 4);
  assert.equal(s.full.portfolios.find(p => p.id === 'p2').council_id, 'c1');
  assert.equal(s.full.decisions[0].council_id, 'c1');
  assert.deepEqual(ids(s.councils), ['c1']);
  const t = s.full.trash.find(x => x._tb === 'councils');
  assert.equal(t.id, 'c2');
  assert.equal(t.deleted_batch, 'merge-c2');
  assert.equal(s.councilId, 'c1', 'المجلس الحالي ينتقل إلى الهدف');
  assert.ok(ids(s.state.portfolios).includes('p2'));
  await assert.rejects(() => s.mergeCouncils('c1', 'c1'));
});

test('مجلس غير حي (محذوف أو مؤرشف) لا يُختار: الإقلاع وsetCouncil يرجعان إلى أول مجلس حي', async () => {
  const d = seed();
  d.councils[1].status = 'archived';
  const s = await boot(d, 'c2');
  assert.equal(s.councilId, 'c1');
  assert.equal(s.setCouncil('c2'), false);
  assert.ok(s.allCouncils.some(c => c.id === 'c2'));
  await s.setStatus('councils', ['c2'], 'active');
  assert.equal(s.setCouncil('c2'), true);
  await s.archive('council', ['c2']);
  assert.equal(s.councilId, 'c1', 'أرشفة المجلس الحالي تعيد إلى أول حي');
});

test('حذف المجلس ينقله إلى المحذوفات ويستعاد', async () => {
  const d = seed();
  d.portfolios = d.portfolios.filter(p => p.council_id !== 'c2');
  const s = await boot(d);
  await s.actRemove('councils', 'c2');
  assert.deepEqual(ids(s.councils), ['c1']);
  const t = s.trash('c2');
  assert.equal(t[0]?.id, 'c2');
  await s.restoreTrash(t[0]);
  assert.deepEqual(ids(s.councils), ['c1', 'c2']);
  assert.match(s.trashNoteFor('councils'), /90/);
});

test('الاستعادة من الأرشيف تعيد الموقوف موقوفاً، والإيقاف يمسح أرشفة قديمة', async () => {
  const s = await boot();
  const batch = await s.archive('work', ['i1']);
  assert.equal(s.full.initiatives[0].archived_prev_status, 'paused');
  await s.restoreArchived(batch, 'work');
  assert.equal(s.full.initiatives[0].status, 'paused', 'عاد إلى حالته قبل الأرشفة');
  const b2 = await s.archive('portfolio', ['p1']);
  await s.pause('portfolio', ['p1']);
  assert.equal(s.full.portfolios.find(p => p.id === 'p1').archived_batch, null);
  await s.restoreArchived(b2, 'portfolio');
  assert.equal(s.full.portfolios.find(p => p.id === 'p1').status, 'paused', 'استعادة الدفعة القديمة لا تمسّه');
});

test('دمج في مجلس مؤرشف مرفوض', async () => {
  const s = await boot();
  await s.archive('council', ['c2']);
  await assert.rejects(() => s.mergeCouncils('c1', 'c2'), /مؤرشف/);
});
