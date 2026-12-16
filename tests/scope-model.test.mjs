/* اختبارات نموذج «مبدّل الشارة» (v6.60). تشغيل: node --test tests/ */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { buildHierarchy } from '../js/tasks-model.js';
import { scopeModel, dupKey, getPinned, togglePin, getRecent, pushRecent, MAX_PINS, MAX_RECENT, rankMatch } from '../js/scope-model.js';

const T = '2026-10-15';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
beforeEach(() => mem.clear());

function mkStore(extra = {}) {
  const councils = [
    { id: 'c2', name_ar: 'مهر', sort_order: 2 },
    { id: 'c1', name_ar: 'منظومة', sort_order: 1 },
    { id: 'c3', name_ar: 'م ن ظ و م ة', sort_order: 3 },
    ...(extra.councils || [])
  ];
  const full = {
    councils,
    portfolios: [
      { id: 'pa', name_ar: 'محفظة الأساس', council_id: 'c1' },
      { id: 'pg', name_ar: 'محفظة النمو', key: 'growth', council_id: 'c1' },
      { id: 'pm', name_ar: 'محفظة مهر', council_id: 'c2' },
      { id: 'ps', name_ar: 'محفظة متباعدة', council_id: 'c3' }
    ],
    concepts: [
      { id: 'ka', portfolio_id: 'pa', name: 'أ' }, { id: 'kg', portfolio_id: 'pg', name: 'ن' },
      { id: 'km', portfolio_id: 'pm', name: 'م' }, { id: 'ks', portfolio_id: 'ps', name: 'س' }
    ],
    products: [], initiatives: [],
    projects: [
      { id: 'x1', parent_id: 'kg', name: 'مشروع إطلاق' },
      { id: 'x2', parent_id: 'kg', name: 'مشروع ثان' },
      { id: 'x3', parent_id: 'ka', name: 'مشروع أساس', status: 'completed' },
      { id: 'x4', parent_id: 'ka', name: 'مشروع تجاوز', portfolio_override_id: 'pm' },
      { id: 'x5', parent_id: 'ks', name: 'مشروع س' }
    ],
    project_phases: [
      { item_id: 'x1', end_date: '2026-01-01', status: 'active' },
      { item_id: 'x2', end_date: '2026-01-01', status: 'active' },
      { item_id: 'x3', end_date: '2027-01-01', status: 'active' }
    ]
  };
  const list = councils.slice().sort((a, b) => a.sort_order - b.sort_order);
  return { full, councils: list, hierarchy: buildHierarchy(full, list, { flat: !!extra.flat }) };
}

test('الترتيب: المجالس بـ sort_order والمحافظ الأسوأ أولاً، والمفتوح ما فيه متأخر', () => {
  const m = scopeModel(mkStore(), { today: T });
  assert.deepEqual(m.councils.map(c => c.id), ['c1', 'c2', 'c3']);
  const c1 = m.councils[0];
  assert.deepEqual(c1.portfolios.map(p => p.id), ['pg', 'pa']);
  assert.equal(c1.portfolios[0].late, 2);
  assert.equal(c1.open, true);
  assert.equal(m.councils[1].open, false);
  assert.equal(c1.portfolios[1].active, 0);
  assert.equal(m.councils[1].portfolios[0].active, 1, 'التجاوز في محفظته الفعلية في الوضعين');
  assert.equal(m.allPortfolios.count, 4);
  assert.equal(m.allPortfolios.late, 2);
  assert.equal(m.allPortfolios.councils, 3);
  assert.equal(m.allPortfolios.works, 5);
  assert.equal(m.projects.length, 0);
});

test('المحفظة الحالية: ✓ ومجلسها مفتوح', () => {
  const m = scopeModel(mkStore(), { today: T, currentPf: 'pm' });
  const c2 = m.councils.find(c => c.id === 'c2');
  assert.equal(c2.open, true);
  assert.equal(c2.portfolios[0].current, true);
});

test('التجاوز في الوضع المسطّح يُعدّ في المحفظة المُسنَد إليها', () => {
  const m = scopeModel(mkStore({ flat: true }), { today: T });
  const pm = m.councils.find(c => c.id === 'c2').portfolios[0];
  assert.equal(pm.active, 1);
});

test('البحث: يتجاهل الهمزات ويعيد المشاريع (8 كحد أقصى)', () => {
  const m = scopeModel(mkStore(), { today: T, query: 'اطلاق' });
  assert.deepEqual(m.projects.map(p => p.id), ['x1']);
  assert.equal(m.projects[0].pfName, 'محفظة النمو');
  const m2 = scopeModel(mkStore(), { today: T, query: 'الاساس' });
  assert.deepEqual(m2.portfolios.map(p => p.id), ['pa']);
  const m3 = scopeModel(mkStore(), { today: T, query: 'مشروع' });
  assert.ok(m3.projects.length <= 8 && m3.projects.length === 5);
  const m4 = scopeModel(mkStore(), { today: T, query: 'مهر' });
  assert.ok(m4.councils.some(c => c.id === 'c2'));
});

test('الصلاحيات: بلا صلاحية المحافظ لا شيء، ومجلس محجوب يختفي، والتنبيهات للمالك فقط', () => {
  const none = scopeModel(mkStore(), { today: T, access: { canSee: () => false } });
  assert.equal(none.councils.length, 0);
  assert.equal(none.allPortfolios.count, 0);
  const part = scopeModel(mkStore(), { today: T, access: { canSee: () => true, canCouncil: id => id !== 'c2', isOwner: false } });
  assert.ok(!part.councils.some(c => c.id === 'c2'));
  assert.equal(part.allPortfolios.count, 3);
  assert.equal(part.dataWarnings.length, 0);
});

test('تنبيهات البيانات: المكرر بالاسم المطبَّع والمتباعد الحروف والفارغ', () => {
  const s = mkStore({ councils: [{ id: 'c4', name_ar: 'منظومه', sort_order: 4 }, { id: 'c5', name_ar: 'Mahr', sort_order: 5 }] });
  const m = scopeModel(s, { today: T });
  const kinds = m.dataWarnings.map(w => w.kind);
  assert.ok(kinds.filter(k => k === 'duplicate').length >= 3);   /* c3 و c4 مع منظومة، و Mahr مع مهر */
  assert.ok(kinds.includes('empty'));
  assert.ok(m.councils.some(c => c.id === 'c4' && c.empty));   /* v6.61: الفارغ ظاهر بسطر خافت، لا مخفي */
  assert.ok(m.councils.some(c => c.id === 'c5'));              /* المكرر ظاهر مع التنبيه */
  assert.equal(dupKey('م ن ظ و م ة'), dupKey('منظومة'));
  assert.equal(dupKey('Mahr'), dupKey('مهر'));
  assert.notEqual(dupKey('Xyz'), dupKey('مهر'));
});

test('التخزين: لا تثبيت افتراضي، وحدود 9 مثبّتات و5 أخيرة', () => {
  assert.deepEqual(getPinned(), []);
  togglePin('pg');
  assert.deepEqual(getPinned(), ['pg']);
  togglePin('pg');
  assert.deepEqual(getPinned(), []);
  for (let i = 0; i < 12; i++) togglePin('p' + i);
  assert.equal(getPinned().length, MAX_PINS);
  for (let i = 0; i < 8; i++) pushRecent('r' + i);
  pushRecent('r5');
  const r = getRecent();
  assert.equal(r.length, MAX_RECENT);
  assert.equal(r[0], 'r5');
  assert.equal(new Set(r).size, r.length);
  const m = scopeModel(mkStore(), { today: T, pinned: ['pg'], recent: ['pg', 'pa'] });
  assert.deepEqual(m.pinned.map(p => p.id), ['pg']);
  assert.deepEqual(m.recent.map(p => p.id), ['pa']);
  assert.equal(m.pinned[0].pinned, true);
});

test('v6.60: ترتيب المطابقة تام ثم بادئة ثم بداية كلمة ثم احتواء', () => {
  assert.equal(rankMatch('تطوير', 'تطوير'), 0);
  assert.equal(rankMatch('تطوير المنصة', 'تطوير'), 1);
  assert.equal(rankMatch('خطة تطوير', 'تطوير'), 2);
  assert.equal(rankMatch('إعادةتطوير', 'تطوير'), 3);
});

test('v6.60: متأخر المجلس لا يتغير بالبحث', () => {
  const all = scopeModel(mkStore(), { today: T }).councils.find(c => c.id === 'c1');
  const pa = all.portfolios.find(p => p.id === 'pa');
  const m = scopeModel(mkStore(), { today: T, query: pa.name });
  const c1 = m.councils.find(c => c.id === 'c1');
  if (c1) assert.equal(c1.late, all.late);
});

/* v6.61: مجالس أعمالها تحت مفاهيم بلا محفظة (council_id فقط) */
function mkLoose() {
  const s = mkStore({ councils: [{ id: 'cb', name_ar: 'بصيرة', sort_order: 4 }, { id: 'cr', name_ar: 'رواد', sort_order: 5 }, { id: 'ce', name_ar: 'فارغ', sort_order: 6 }] });
  s.full.concepts.push({ id: 'kb', council_id: 'cb', name: 'مفهوم بصيرة' }, { id: 'kr', council_id: 'cr', name: 'مفهوم رواد' });
  s.full.initiatives.push({ id: 'ib', parent_id: 'kb', name: 'مبادرة بصيرة' });
  s.full.projects.push({ id: 'xb', parent_id: 'kb', name: 'مشروع بصيرة' }, { id: 'xr', parent_id: 'kr', name: 'مشروع رواد' });
  s.full.project_phases.push({ item_id: 'xb', end_date: '2026-01-01', status: 'active' });
  s.hierarchy = buildHierarchy(s.full, s.councils, {});
  return s;
}

test('v6.61: مجلس بلا محافظ ظاهر بعدد أعماله ومتأخره، ويدخل في «كل المحافظ»', () => {
  const m = scopeModel(mkLoose(), { today: T });
  const ids = m.councils.map(c => c.id);
  for (const id of ['c1', 'c2', 'c3', 'cb', 'cr', 'ce']) assert.ok(ids.includes(id), id);
  const cb = m.councils.find(c => c.id === 'cb');
  assert.equal(cb.pfCount, 0);
  assert.equal(cb.works, 2);
  assert.equal(cb.late, 1);
  assert.equal(cb.loose.count, 2);
  assert.equal(cb.empty, false);
  assert.equal(cb.open, false);
  assert.equal(m.councils.find(c => c.id === 'ce').empty, true);
  assert.equal(m.allPortfolios.councils, 6);
  assert.equal(m.allPortfolios.works, 8);
  assert.equal(m.allPortfolios.late, 3);
  const w = m.dataWarnings.filter(x => x.kind === 'empty').map(x => x.label).join(' ');
  assert.ok(!w.includes('بصيرة') && !w.includes('رواد') && w.includes('فارغ'));
  /* الترتيب: الأكثر تأخراً أولاً ثم sort_order */
  assert.deepEqual(ids.slice(0, 2), ['c1', 'cb']);
});

test('v6.61: بحث المشاريع يشمل أعمال المجلس بلا محفظة', () => {
  const m = scopeModel(mkLoose(), { today: T, query: 'رواد' });
  assert.ok(m.projects.some(p => p.id === 'xr' && p.councilName === 'رواد'), JSON.stringify(m.projects));
  assert.ok(m.councils.some(c => c.id === 'cr'));
});

test('v6.61: بلا تثبيت لا مثبّتات في النموذج', () => {
  const m = scopeModel(mkStore(), { today: T, pinned: getPinned() });
  assert.deepEqual(m.pinned, []);
});
