import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeCards, SETUP_HREF } from '../js/home-model.js';

const TODAY = '2026-06-01';
const full = () => ({
  orgs: [{ id: 'o2', name_ar: 'رواد', sort_order: 2 }, { id: 'o1', name_ar: 'منظومة', sort_order: 1, created_by_org_id: 'o2' }],
  council_kinds: [{ id: 'exec', label_ar: 'تنفيذي', sort_order: 1 }, { id: 'founding', label_ar: 'تأسيس', sort_order: 2 }],
  portfolio_kinds: [{ id: 'growth', label_ar: 'نمو', sort_order: 1, paired_council_kind: 'exec' }, { id: 'founding', label_ar: 'تأسيس', sort_order: 2, paired_council_kind: 'founding' }],
  councils: [
    { id: 'c3', name_ar: 'بلا كيان', kind: null },
    { id: 'c1', name_ar: 'تنفيذي منظومة', org_id: 'o1', kind: 'exec', seat_count: 1 },
    { id: 'c2', name_ar: 'تأسيس رواد', org_id: 'o2', kind: 'founding', seat_count: 2 }],
  portfolios: [{ id: 'p1', council_id: 'c1', kind: 'growth' }, { id: 'p1b', council_id: 'c1', kind: 'growth' }, { id: 'p2', council_id: 'c2' }, { id: 'p3', council_id: 'c3' }],
  concepts: [{ id: 'k1', portfolio_id: 'p1' }, { id: 'k2', portfolio_id: 'p2' }],
  products: [{ id: 'w1', name: 'أ', parent_id: 'k1' }],
  initiatives: [], projects: [{ id: 'w3', name: 'ج', parent_id: 'k2' }],
  item_links: [{ id: 'l1', item_id: 'w3', target_kind: 'portfolio', target_id: 'p1', role: 'serves' }],
  brands: [{ id: 'b1', name_ar: 'براند', org_id: 'o1' }],
  council_seats: [{ id: 's1', council_id: 'c1', seat_no: 1, individual_id: 'i1', status: 'confirmed' }],
  individuals: [{ id: 'i1', name_ar: 'سارة' }]
});

test('بطاقة لكل كيان بترتيبه و«بلا كيان» آخراً', () => {
  const cards = homeCards(full(), { today: TODAY });
  assert.deepEqual(cards.map(c => c.id), ['o1', 'o2', cards.at(-1).id]);
  assert.equal(cards.at(-1).noOrg, true);
  assert.equal(cards.at(-1).href, SETUP_HREF, '«بلا كيان» إلى بطاقة الإعداد');
  assert.equal(SETUP_HREF, '#admin?tab=structure&at=setup');
});

test('محتوى البطاقة: المقاعد والمحافظ بنوعها والبراندات والمشترك', () => {
  const o1 = homeCards(full(), { today: TODAY }).find(c => c.id === 'o1');
  assert.equal(o1.councils.n, 1);
  assert.equal(o1.councils.complete, 1, 'مقعد واحد مثبت من واحد');
  assert.deepEqual(o1.kinds.map(k => [k.id, k.pfs]), [['growth', 2]]);
  assert.equal(o1.pfs, 2);
  assert.deepEqual(o1.brands.map(b => b.id), ['b1']);
  assert.ok(o1.brands[0].rel, 'نوع العلاقة');
  assert.equal(o1.shared, 1, 'مشروع رواد مرتبط بمحفظة منظومة');
  assert.match(o1.href, /^#org\?o=o1&f_o=o1$/);
  const o2 = homeCards(full(), { today: TODAY }).find(c => c.id === 'o2');
  assert.equal(o2.councils.complete, 0, 'مقاعد غير مكتملة');
  assert.equal(o2.brands.length, 0);
});

test('🌱 أنشأه حين يُعرف المنشئ، ولا مبالغ', () => {
  const cards = homeCards(full(), { today: TODAY });
  assert.match(cards.find(c => c.id === 'o1').creator, /🌱 أنشأه: رواد/);
  assert.equal(cards.find(c => c.id === 'o2').creator, '');
  assert.doesNotMatch(JSON.stringify(cards), /ريال|SAR|amount/i);
});
