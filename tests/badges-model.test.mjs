/* V3: نموذج الشارات (js/badges-model.js) والتعبئة المسبقة لـ«＋ إضافة» */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const B = await import('../js/badges-model.js');

const full = {
  orgs: [{ id: 'o1', name_ar: 'منظومة الخبرة' }, { id: 'o2', name_ar: 'نهر' }, { id: 'o3', name_ar: 'كيان مؤرشف', status: 'archived', archived_at: '2026-01-01' }],
  brands: [{ id: 'b1', name: 'الأفق', org_id: 'o1', portfolio_id: 'p2' }, { id: 'b2', name: 'الضفة', org_id: 'o2' }, { id: 'b3', name: 'بلا موطن', org_id: 'o1' }],
  portfolio_kinds: [{ id: 'growth', label_ar: 'نمو', paired_council_kind: 'exec' }, { id: 'founding', label_ar: 'تأسيس', paired_council_kind: 'founding' }, { id: 'vision', label_ar: 'رؤية', paired_council_kind: 'trustees' }],
  councils: [
    { id: 'c1', name_ar: 'التنفيذي', org_id: 'o1', kind: 'exec' },
    { id: 'c2', name_ar: 'التأسيس', org_id: 'o1', kind: 'founding' },
    { id: 'c3', name_ar: 'مجلس نهر', org_id: 'o2' },
    { id: 'c4', name_ar: 'مجلس محذوف', org_id: 'o2', deleted_at: '2026-01-01' },
    { id: 'c5', name_ar: 'مجلس المؤرشف', org_id: 'o3' }],
  portfolios: [
    { id: 'p1', name_ar: 'محفظة النمو', council_id: 'c1' },
    { id: 'p2', name_ar: 'محفظة التأسيس', council_id: 'c2', kind: 'founding' },
    { id: 'p3', name_ar: 'محفظة نهر', council_id: 'c3', kind: 'vision' },
    { id: 'p4', name_ar: 'محفظة مؤرشفة', council_id: 'c3', archived_at: '2026-01-01' },
    { id: 'p5', name_ar: 'في المجلس المحذوف', council_id: 'c4' },
    { id: 'p6', name_ar: 'في الكيان المؤرشف', council_id: 'c5' }],
  concepts: [{ id: 'k1', name: 'خط', portfolio_id: 'p1' }, { id: 'k3', name: 'خط نهر', portfolio_id: 'p3' }],
  products: [],
  initiatives: [{ id: 'w1', name: 'مبادرة', parent_id: 'k1' }],
  projects: [{ id: 'w2', name: 'مشروع نهر', parent_id: 'k3' }, { id: 'w3', name: 'بلا موطن' }],
  item_links: [
    { id: 'l1', item_id: 'w1', target_kind: 'portfolio', target_id: 'p3', role: 'serves' },
    { id: 'l2', item_id: 'w1', target_kind: 'council', target_id: 'c3', role: 'founds' },
    { id: 'l3', item_id: 'w1', target_kind: 'portfolio', target_id: 'p2', role: 'shares' },        /* الكيان نفسه: لا شارة */
    { id: 'l4', item_id: 'w1', target_kind: 'portfolio', target_id: 'p4', role: 'serves' },        /* هدف مؤرشف */
    { id: 'l5', item_id: 'w1', target_kind: 'portfolio', target_id: 'p5', role: 'serves' },        /* مجلس محذوف */
    { id: 'l6', item_id: 'w1', target_kind: 'portfolio', target_id: 'p6', role: 'serves' },        /* كيان مؤرشف */
    { id: 'l7', item_id: 'w2', target_kind: 'portfolio', target_id: 'p1', role: 'depends', deleted_at: '2026-02-01' }]
};
const find = (id) => [...full.initiatives, ...full.projects].find(x => x.id === id);

test('شارة نوع المحفظة: من kind أو قرين نوع المجلس، باسم المحفظة', () => {
  const b = B.workBadges(full, find('w1'));
  assert.deepEqual(b.portfolio, { id: 'p1', name: 'محفظة النمو', kind: 'growth', label: 'نمو', icon: '🌱' });
  assert.equal(B.workBadges(full, find('w2')).portfolio.icon, '🔭');
  assert.equal(B.portfolioKind(full, full.portfolios[1]).icon, '🏗');
});

test('شارة المجلس: مجلس الموطن', () => {
  assert.deepEqual(B.workBadges(full, find('w1')).council, { id: 'c1', name: 'التنفيذي' });
  assert.deepEqual(B.workBadges(full, find('w2')).council, { id: 'c3', name: 'مجلس نهر' });
});

test('شارات 🔗: كيان آخر واحد بأدواره مجمّعة، والكيان نفسه والمؤرشف والمحذوف خارجها', () => {
  const { links } = B.workBadges(full, find('w1'));
  assert.equal(links.length, 1);
  assert.equal(links[0].orgId, 'o2');
  assert.equal(links[0].name, 'نهر');
  assert.deepEqual(links[0].roles, ['يؤسس لـ', 'يخدم']);
  assert.match(links[0].title, /نهر/);
  assert.deepEqual(B.workBadges(full, find('w2')).links, [], 'الرابط المحذوف لا شارة له');
});

test('عمل بلا موطن: لا شارات محفظة ولا مجلس', () => {
  const b = B.workBadges(full, find('w3'));
  assert.equal(b.portfolio, null);
  assert.equal(b.council, null);
  assert.deepEqual(B.workBadges(full, null), { portfolio: null, council: null, links: [] });
});

test('وجهة النقر: الفلتر في الصفحة نفسها ويبقى المستوى، وغيرها إلى «كل المحافظ»', () => {
  assert.deepEqual(B.badgeFilterRoute('board', { f_o: 'o1', f_c: 'c2', g: 'line', cell: 'x' }, 'pf', 'p1'),
    { view: 'board', params: { f_o: 'o1', g: 'line', f_pf: 'p1' } });
  assert.deepEqual(B.badgeFilterRoute('item', { id: 'w1', f_o: 'o1' }, 'c', 'c1'), { view: 'board', params: { f_o: 'o1', f_c: 'c1' } });
  for (const v of ['councils', 'org']) {
    assert.deepEqual(B.badgeFilterRoute(v, { o: 'o1', f_o: 'o1' }, 'c', 'c1'), { view: 'council', params: { id: 'c1' } }, 'T4: الشارة تفتح الصفحة نفسها');
    assert.deepEqual(B.badgeFilterRoute(v, {}, 'pf', 'p1'), { view: 'portfolio', params: { pf: 'p1' } });
  }
  assert.deepEqual(B.badgeFilterRoute('mine', { f_o: 'o1', f_pf: 'p1' }, 'c', 'c1'), { view: 'mine', params: { f_o: 'o1', f_c: 'c1' } });
});

test('التعبئة المسبقة: القمة فارغة، والكيان وحده، والبراند ومحفظة موطنه', () => {
  assert.deepEqual(B.addPrefill(full, { orgId: null, brandId: null }), { orgId: '', brandId: '', portfolioId: '', councilId: '' });
  assert.deepEqual(B.addPrefill(full, { orgId: 'o1' }), { orgId: 'o1', brandId: '', portfolioId: '', councilId: '' });
  assert.deepEqual(B.addPrefill(full, { orgId: 'o1', brandId: 'b1' }), { orgId: 'o1', brandId: 'b1', portfolioId: 'p2', councilId: 'c2' });
  assert.deepEqual(B.addPrefill(full, { orgId: 'o1', brandId: 'b3' }), { orgId: 'o1', brandId: 'b3', portfolioId: '', councilId: '' });
  assert.equal(B.addPrefill(full, { orgId: 'o1', brandId: 'b2' }).brandId, '', 'براند كيان آخر لا يُعبّأ');
  assert.equal(B.addPrefill(full, { orgId: 'o3' }).orgId, '', 'الكيان المؤرشف لا يُعبّأ');
});

test('التعبئة المسبقة: فلتر الصفحة f_c / f_pf يغلب داخل الكيان، ومتعدد القيم أو من كيان آخر يُتجاهل', () => {
  assert.deepEqual(B.addPrefill(full, { orgId: 'o1' }, { f_c: 'c1' }), { orgId: 'o1', brandId: '', portfolioId: '', councilId: 'c1' });
  assert.deepEqual(B.addPrefill(full, { orgId: 'o1', brandId: 'b1' }, { f_c: 'c1' }), { orgId: 'o1', brandId: 'b1', portfolioId: '', councilId: 'c1' });
  assert.deepEqual(B.addPrefill(full, { orgId: 'o1' }, { f_pf: 'p1' }), { orgId: 'o1', brandId: '', portfolioId: 'p1', councilId: 'c1' });
  assert.deepEqual(B.addPrefill(full, {}, { f_pf: 'p3' }), { orgId: 'o2', brandId: '', portfolioId: 'p3', councilId: 'c3' });
  assert.equal(B.addPrefill(full, { orgId: 'o1' }, { f_pf: 'p3' }).portfolioId, '');
  assert.equal(B.addPrefill(full, { orgId: 'o1' }, { f_c: 'c1,c2' }).councilId, '');
  assert.equal(B.addPrefill(full, { orgId: 'o2' }, { f_pf: 'p4' }).portfolioId, '', 'المحفظة المؤرشفة لا تُعبّأ');
});

test('المحافظ تحت الكيان والمجلس', () => {
  assert.deepEqual(B.portfoliosUnder(full, full.portfolios, { orgId: 'o1' }).map(p => p.id), ['p1', 'p2']);
  assert.deepEqual(B.portfoliosUnder(full, full.portfolios, { orgId: 'o1', councilId: 'c2' }).map(p => p.id), ['p2']);
  assert.equal(B.portfoliosUnder(full, full.portfolios, {}).length, full.portfolios.length);
});

test('وجهة النقر: هدف في كيان آخر ينقل f_o إليه ويُسقط البراند خارج نطاقه', () => {
  const f2 = { ...full, brands: [...full.brands, { id: 'bn', name: 'براند نهر', org_id: 'o2' }],
    councils: full.councils.map(c => c.id === 'c3' ? { ...c, brand_id: 'bn' } : c) };
  assert.deepEqual(B.badgeFilterRoute('board', { f_o: 'o1', f_b: 'b1' }, 'pf', 'p3', f2), { view: 'board', params: { f_o: 'o2', f_b: '', f_pf: 'p3' } });
  assert.deepEqual(B.badgeFilterRoute('board', { f_o: 'o2', f_b: 'bn' }, 'c', 'c3', f2), { view: 'board', params: { f_o: 'o2', f_b: 'bn', f_c: 'c3' } }, 'المجلس داخل البراند يبقيه');
  assert.deepEqual(B.badgeFilterRoute('board', { f_o: 'o1', f_b: 'b1' }, 'c', 'c1', f2), { view: 'board', params: { f_o: 'o1', f_b: '', f_c: 'c1' } }, 'الكيان نفسه، والمجلس خارج البراند يُسقطه');
  assert.deepEqual(B.badgeFilterRoute('item', { id: 'w1' }, 'pf', 'p1', f2), { view: 'board', params: { f_pf: 'p1', f_o: 'o1' } }, 'من القمة: يُضبط الكيان');
});

test('صلاحية الإضافة بالمجلس: المالك والمحرر كتابة، والمقترح مقترح مع نموذج العمل، وغيره لا شيء', () => {
  const auth = { isOwner: false, canWriteIn: (c) => c === 'c1', canProposeIn: (c) => c === 'c2' };
  assert.equal(B.councilAccess({ auth: { isOwner: true } }, 'c9'), 'write');
  assert.equal(B.councilAccess({ auth, flatAvailable: true }, 'c1'), 'write');
  assert.equal(B.councilAccess({ auth, flatAvailable: true }, 'c2'), 'propose');
  assert.equal(B.councilAccess({ auth, flatAvailable: false }, 'c2'), null);
  assert.equal(B.councilAccess({ auth, flatAvailable: true }, 'c3'), null);
  assert.equal(B.councilAccess({}, 'c3'), 'write');
  assert.equal(B.councilAccess({ localCanWrite: (c) => c === 'c1' }, 'c3'), null);
});

test('التعبئة المسبقة تتخطى مجلساً أو محفظة لا يملك الإضافة فيها', () => {
  const canAdd = (cid) => cid !== 'c2';
  assert.deepEqual(B.addPrefill(full, { orgId: 'o1', brandId: 'b1' }, {}, { canAdd }), { orgId: 'o1', brandId: 'b1', portfolioId: '', councilId: '' });
  assert.equal(B.addPrefill(full, { orgId: 'o1' }, { f_c: 'c2' }, { canAdd }).councilId, '');
  assert.equal(B.addPrefill(full, { orgId: 'o1' }, { f_pf: 'p2' }, { canAdd }).portfolioId, '');
  assert.equal(B.addPrefill(full, { orgId: 'o1' }, { f_pf: 'p1' }, { canAdd }).portfolioId, 'p1');
});
