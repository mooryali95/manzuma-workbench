/* 🗑 المحذوفات (v6.48) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sweepTrash, daysLeft, isExpired, batchOf, purgeOrder, councilOf, originOf, trashList, kindCounts, normRetention } from '../js/trash-model.js';
import { Store, DEFAULT_COUNCIL } from '../js/store.js';

const NOW = Date.parse('2026-10-15T12:00:00Z');
const ago = (d) => new Date(NOW - d * 86400000).toISOString();

test('الكنس: المحذوف يذهب إلى المحذوفات، والمستعاد يعود إلى جدوله', () => {
  const full = { portfolios: [{ id: 'a' }, { id: 'b', deleted_at: ago(1) }], products: [{ id: 'p', deleted_at: ago(2) }] };
  assert.equal(sweepTrash(full), true);
  assert.deepEqual(full.portfolios.map(r => r.id), ['a']);
  assert.deepEqual(full.trash.map(t => t._tb + ':' + t.id).sort(), ['portfolios:b', 'products:p']);
  assert.equal(sweepTrash(full), false, 'لا تغيير في المرة الثانية');
  full.trash.find(t => t.id === 'b').deleted_at = null;
  sweepTrash(full);
  assert.deepEqual(full.portfolios.map(r => r.id), ['a', 'b']);
  assert.equal(full.trash.length, 1);
});

test('مدة الاحتفاظ: 30 أو 90 فقط، والأيام الباقية والانتهاء', () => {
  assert.equal(normRetention(90), 90); assert.equal(normRetention('90'), 90); assert.equal(normRetention(7), 30); assert.equal(normRetention(undefined), 30);
  assert.equal(daysLeft({ deleted_at: ago(10) }, 30, NOW), 20);
  assert.equal(daysLeft({ deleted_at: ago(10) }, 90, NOW), 80);
  assert.equal(daysLeft({ deleted_at: ago(40) }, 30, NOW), 0);
  assert.equal(isExpired({ deleted_at: ago(31) }, 30, NOW), true);
  assert.equal(isExpired({ deleted_at: ago(31) }, 90, NOW), false);
});

test('الدفعة تُستعاد معاً، والحذف النهائي يبدأ بالأبناء', () => {
  const trash = [{ _tb: 'concepts', id: 'c', deleted_batch: 'x' }, { _tb: 'products', id: 'p', deleted_batch: 'x' }, { _tb: 'products', id: 'q', deleted_batch: 'y' }, { _tb: 'brands', id: 'b' }];
  assert.deepEqual(batchOf(trash, trash[0]).map(t => t.id), ['c', 'p']);
  assert.deepEqual(batchOf(trash, trash[3]).map(t => t.id), ['b']);
  assert.deepEqual(purgeOrder([trash[0], { _tb: 'portfolios', id: 'f' }, trash[1]]).map(t => t._tb), ['products', 'concepts', 'portfolios']);
});

test('المجلس والأصل والقائمة', () => {
  const full = { portfolios: [{ id: 'pf', name_ar: 'النمو', council_id: 'k2' }], concepts: [],
    trash: [{ _tb: 'concepts', id: 'c', name: 'بناء', portfolio_id: 'pf', deleted_at: ago(1) },
            { _tb: 'products', id: 'p', name: 'الأيتام', parent_id: 'c', deleted_at: ago(1) },
            { _tb: 'individuals', id: 'i', name_ar: 'سالم', deleted_at: ago(3) }] };
  assert.equal(councilOf(full, full.trash[1], 'k1'), 'k2', 'المنتج يتبع مجلس محفظة مفهومه المحذوف');
  assert.equal(councilOf(full, full.trash[2], 'k1'), null, 'الفرد عام');
  assert.equal(originOf(full, full.trash[1]), '🗂 النمو · 💡 بناء');
  assert.deepEqual(trashList(full.trash).map(t => t.id), ['c', 'p', 'i']);
  assert.deepEqual(trashList(full.trash, { kind: 'individuals' }).map(t => t.id), ['i']);
  assert.deepEqual(trashList(full.trash, { q: 'الأيتام' }).map(t => t.id), ['p']);
  assert.deepEqual(kindCounts(full.trash), { concepts: 1, products: 1, individuals: 1 });
});

const mem = () => {
  const rows = {};
  return { rows,
    async update(t, id, patch) { return { id, ...patch }; },
    async purge(t, id) { (rows.purged ||= []).push(t + ':' + id); },
    async remove() {}, async create(_t, r) { return r; } };
};
const freshStore = () => {
  const ad = mem();
  const s = new Store(ad);
  s.full = { features: { trash: true }, settings: {}, councils: [{ id: DEFAULT_COUNCIL }],
    portfolios: [{ id: 'pf' }], concepts: [{ id: 'c', name: 'مفهوم', portfolio_id: 'pf' }],
    products: [{ id: 'p', name: 'منتج', parent_id: 'c' }], initiatives: [{ id: 'i', name: 'مبادرة', parent_id: 'c', parent_item_id: 'p' }], projects: [],
    individuals: [{ id: 'm', name_ar: 'فرد' }], formations: [{ id: 'f', concept_id: 'c' }], formation_members: [{ formation_id: 'f', individual_id: 'm' }],
    audit_log: [] };
  s.logAudit = async () => {};
  s._project();
  return { s, ad };
};

test('المتجر: الحذف إلى المحذوفات بدفعة، والاستعادة معاً، والحذف النهائي', async () => {
  const { s, ad } = freshStore();
  await s.withBatch(async () => { await s.actRemove('initiatives', 'i'); await s.actRemove('products', 'p'); });
  assert.equal(s.state.products.length, 0);
  assert.equal(s.trash().length, 2);
  assert.equal(s.trash()[0].is_active, false);
  assert.equal(await s.restoreTrash(s.trash().find(t => t.id === 'p')), 2, 'المنتج وعمله معاً');
  assert.deepEqual([s.state.products.length, s.state.initiatives.length, s.trash().length], [1, 1, 0]);
  await s.actRemove('individuals', 'm');
  assert.equal(s.state.formation_members.length, 0, 'الفرد المحذوف يغيب عن التشكيل');
  await s.purgeTrash(s.trash());
  assert.deepEqual(ad.rows.purged, ['individuals:m']);
  assert.equal(s.trash().length, 0);
});

test('المتجر: الحذف النهائي التلقائي بعد مدة الاحتفاظ', async () => {
  const { s, ad } = freshStore();
  await s.actRemove('products', 'p');
  s.full.trash[0].deleted_at = ago(31);
  assert.equal(await s.purgeExpired(NOW), 1);
  assert.deepEqual(ad.rows.purged, ['products:p']);
  s.full.settings.trash_retention_days = 90;
  await s.actRemove('concepts', 'c');
  s.full.trash[0].deleted_at = ago(31);
  assert.equal(await s.purgeExpired(NOW), 0, 'مع 90 يوماً يبقى');
});

test('العرض: ما حُذف معاً صف واحد بأعلى مستوياته', async () => {
  const { groupBatches } = await import('../js/trash-model.js');
  const g = groupBatches([{ _tb: 'products', id: 'p', deleted_batch: 'x' }, { _tb: 'concepts', id: 'c', deleted_batch: 'x' }, { _tb: 'brands', id: 'b' }]);
  assert.deepEqual(g.map(x => [x.lead.id, x.mates.map(m => m.id)]), [['c', ['p']], ['b', []]]);
});

/* ─── v6.64: المجلس في المحذوفات، ومدة الاحتفاظ بحسب الجدول ─── */
test('v6.64: المجلس في TRASH_TABLES وSOFT_TABLES، ويُمحى آخراً بعد المحافظ', async () => {
  const tm = await import('../js/trash-model.js');
  assert.ok(tm.TRASH_TABLES.includes('councils'));
  assert.ok(tm.SOFT_TABLES.has('councils'));
  assert.equal(tm.TRASH_KINDS.councils.label, 'مجلس');
  const order = tm.purgeOrder([{ _tb: 'councils' }, { _tb: 'portfolios' }, { _tb: 'products' }]).map(r => r._tb);
  assert.deepEqual(order, ['products', 'portfolios', 'councils']);
  /* v6.71: الكيان أب المجلس فيُمحى بعده */
  assert.deepEqual(tm.PURGE_TABLES.slice(-2), ['councils', 'orgs']);
});
test('v6.64: councilOf للمجلس نفسه، وretentionFor بحسب الجدول', async () => {
  const tm = await import('../js/trash-model.js');
  assert.equal(tm.councilOf({}, { _tb: 'councils', id: 'c9' }, 'x'), 'c9');
  assert.equal(tm.retentionFor('councils', 30), 90);
  assert.equal(tm.retentionFor('concepts', 90), 90);
  assert.equal(tm.retentionFor('concepts'), 30);
  const now = Date.parse('2026-06-01T00:00:00Z');
  const row = { deleted_at: '2026-04-01T00:00:00Z' };   /* قبل 61 يوماً */
  assert.equal(tm.isExpired(row, tm.retentionFor('concepts'), now), true);
  assert.equal(tm.isExpired(row, tm.retentionFor('portfolios'), now), false);
});
