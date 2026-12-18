import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBoard, filterBoard, windowOf, geo, todayAt, kindCounts, parseBoardParams, serializeBoard, quarterOf } from '../js/council-board-model.js';

const full = () => ({
  products: [
    { id: 'p1', name: 'الندوة', plan_lane: 'growth', plan_state: 'proposed', is_active: true, sort_order: 2 },
    { id: 'p2', name: 'رائد', plan_lane: 'foundation', is_active: true },
    { id: 'p3', name: 'بلا مسار', is_active: true },
    { id: 'p4', name: 'مؤرشف', plan_lane: 'growth', is_active: false }],
  initiatives: [{ id: 'i1', name: 'مجلس الحكمة', plan_lane: 'councils', plan_state: 'proposed', is_active: true }],
  projects: [],
  project_phases: [
    { id: 'a', item_id: 'p1', name_ar: 'تصميم', kind: 'design', start_date: '2027-01-01', end_date: '2027-02-24', progress: 40, plan_state: 'proposed' },
    { id: 'b', item_id: 'p1', name_ar: 'تشغيل', kind: 'operate', start_date: '2027-04-05', end_date: '2027-12-31' },
    { id: 'm', item_id: 'p1', name_ar: 'خطة الدول', is_milestone: true, start_date: '2027-02-27', end_date: '2027-02-27' },
    { id: 'old', item_id: 'p1', name_ar: 'قديم', kind: 'build', start_date: '2025-01-01', end_date: '2025-03-01' },
    { id: 'c', item_id: 'p2', name_ar: 'مرحلة البناء الأولى', start_date: '2026-11-01', end_date: '2027-02-28', progress: 150 },
    { id: 'd', item_id: 'i1', name_ar: 'CMO', kind: 'cmo', start_date: '2027-04-01', end_date: '2027-05-31' }]
});

test('S3: البناء — المسارات الأربعة وفئة بلا مسار، المراحل والمعالم داخل السنة', () => {
  const b = buildBoard(full(), { year: 2027, healthOf: (r) => r.id === 'p2' ? 'late' : null });
  assert.deepEqual(b.lanes.map(l => l.key), ['growth', 'foundation', 'councils', 'enablers', 'unassigned']);
  assert.equal(b.total, 4, 'المؤرشف خارج اللوحة');
  assert.deepEqual(b.lanes[4].rows.map(r => r.id), ['p3']);
  const p1 = b.lanes[0].rows[0];
  assert.equal(p1.state, 'proposed');
  assert.deepEqual(p1.phases.map(p => p.id), ['a', 'b'], 'المرحلة القديمة خارج السنة');
  assert.deepEqual(p1.milestones.map(m => [m.id, m.date]), [['m', '2027-02-27']]);
  const p2 = b.lanes[1].rows[0];
  assert.equal(p2.health, 'late');
  assert.equal(p2.phases[0].kind, 'build', 'النوع يُستنتج من الاسم');
  assert.equal(p2.phases[0].progress, 100, 'الإنجاز محصور بين 0 و100');
  assert.equal(b.lanes[2].rows[0].health, 'noplan');
  assert.equal(p1.href, '#item?id=p1&tab=plan');
});

test('S3: المطابقة بالنطاق تستبعد الصف', () => {
  const b = buildBoard(full(), { year: 2027, match: (r) => r.id !== 'i1' });
  assert.equal(b.total, 3);
  assert.equal(b.lanes[2].rows.length, 0);
});

test('S3: التصفية — المسار والحالة والصحة والبحث والنوع', () => {
  const b = buildBoard(full(), { year: 2027, healthOf: (r) => r.id === 'p2' ? 'late' : 'on_track' });
  assert.equal(filterBoard(b, { lanes: ['growth'] }).shown, 1);
  assert.equal(filterBoard(b, { lanes: ['growth'] }).lanes.length, 1);
  assert.equal(filterBoard(b, { states: ['proposed'] }).shown, 2);
  assert.equal(filterBoard(b, { states: ['approved'] }).shown, 0, 'الاعتماد يتطلب حالة صريحة');
  assert.equal(filterBoard(b, { states: ['unknown'] }).shown, 2);
  assert.equal(filterBoard(b, { health: new Set(['late']) }).shown, 1);
  assert.equal(filterBoard(b, { q: 'الحكمه' }).shown, 1, 'البحث يتسامح مع التاء المربوطة');
  const k = filterBoard(b, { kinds: ['design'] });
  assert.equal(k.shown, 1);
  assert.deepEqual(k.lanes[0].rows[0].phases.map(p => p.id), ['a']);
  assert.equal(b.lanes[0].rows[0].phases.length, 2, 'الأصل لا يُعدَّل');
  assert.equal(filterBoard(b, {}).shown, 4);
});

test('S3: النافذة والموضع — السنة والربع والقصّ واليوم', () => {
  const y = windowOf(2027);
  assert.equal(y.len, 365); assert.equal(y.months.length, 12);
  const g = geo(y, '2027-01-01', '2027-12-31');
  assert.ok(Math.abs(g.start) < 1e-9 && Math.abs(g.width - 100) < 1e-9);
  const q2 = windowOf(2027, 'quarter', 2);
  assert.equal(q2.len, 91); assert.deepEqual(q2.months.map(m => m.month), [3, 4, 5]);
  assert.equal(geo(q2, '2027-01-01', '2027-02-01'), null, 'خارج الربع');
  const c = geo(q2, '2027-03-01', '2027-04-10');
  assert.ok(c.clipStart && !c.clipEnd && c.start === 0 && Math.abs(c.width - 10 / 91 * 100) < 1e-9);
  assert.ok(geo(y, '2027-03-05', '2027-03-01').width > 0, 'التاريخان المعكوسان يُصحَّحان');
  assert.equal(todayAt(y, '2026-12-08'), null);
  assert.ok(Math.abs(todayAt(y, '2027-01-01') - 0.5 / 365 * 100) < 1e-9);
  assert.equal(windowOf(2028).len, 366, 'سنة كبيسة');
  assert.equal(quarterOf('2027-08-15'), 3);
});

test('S3: عدّ الأنواع', () => {
  assert.deepEqual(kindCounts(buildBoard(full(), { year: 2027 })), { design: 1, operate: 1, build: 1, cmo: 1 });
});

test('S3: الرابط ↔ الحالة ذهاباً وإياباً، والقيم المجهولة تُهمل', () => {
  const s = parseBoardParams({ year: '2027', z: 'quarter', qt: '3', bl: 'growth,xx', bk: 'design,none,zz', bs: 'proposed', bh: 'late', bq: ' ندوة ' });
  assert.deepEqual([s.zoom, s.q, s.lanes, s.kinds, s.states, s.health], ['quarter', 3, ['growth'], ['design', 'none'], ['proposed'], ['late']]);
  const o = serializeBoard(s);
  assert.deepEqual(o, { pv: 'board', year: 2027, z: 'quarter', qt: 3, bl: 'growth', bk: 'design,none', bs: 'proposed', bh: 'late', bq: 'ندوة' });
  assert.deepEqual(parseBoardParams(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]))).lanes, ['growth']);
  assert.equal(parseBoardParams({}, '2027-08-01').q, 3, 'الربع الافتراضي ربع اليوم في السنة نفسها');
  assert.equal(parseBoardParams({}, '2026-12-08').q, 1);
  assert.deepEqual(serializeBoard(parseBoardParams({})), { pv: 'board', year: 2027, z: 'year' });   /* Q3: pv في الصفحة الموحدة */
});

test('S3 مراجعة: المراحل بلا نوع تُصفّى بـ none، وصف المعالم وحدها يبقى مع فلتر النوع', () => {
  const f = full();
  f.products.push({ id: 'p5', name: 'معالم فقط', plan_lane: 'enablers', is_active: true });
  f.project_phases.push({ id: 'z', item_id: 'p5', name_ar: 'تقرير', is_milestone: true, start_date: '2027-03-31', end_date: '2027-03-31' },
    { id: 'u', item_id: 'p2', name_ar: 'مرحلة غامضة', start_date: '2027-05-01', end_date: '2027-06-01' });
  const b = buildBoard(f, { year: 2027 });
  assert.equal(kindCounts(b).none, 1);
  const v = filterBoard(b, { kinds: ['design', 'none'] });
  assert.ok(v.lanes.find(l => l.key === 'enablers').rows.some(r => r.id === 'p5'), 'صف المعالم يبقى');
  assert.deepEqual(v.lanes.find(l => l.key === 'foundation').rows[0].phases.map(p => p.id), ['u'], 'بلا نوع ظاهرة بـ none');
});
