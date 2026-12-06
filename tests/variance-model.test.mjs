/* tests/variance-model.test.mjs — م4 «المالية والانحراف» (js/variance-model.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_TOL, tolFor, levelOfScope, validateTol, indexTone, slipTone, earnedSchedule, earnedScheduleByItem,
  finStale, finVariance, finRollup, exceptions } from '../js/variance-model.js';
import { STALE_MS } from '../js/ruya-model.js';

const ph = (id, item, start, end, progress = null, status = 'in_progress') =>
  ({ entity: 'phase', row_id: id, parent_id: item, data: { start_date: start, end_date: end, progress, status } });

test('العتبات: الافتراض 0.95/0.85/10%/30 يوماً، وصف المستوى يغلب', () => {
  assert.deepEqual(tolFor([], 'council'), DEFAULT_TOL);
  assert.deepEqual(tolFor([{ level: 'council', green: '0.9', red: '0.8', slip_pct: '5', slip_days: 10 }], 'council'),
    { green: 0.9, red: 0.8, slip_pct: 5, slip_days: 10 });
  assert.equal(levelOfScope('portfolio'), 'portfolio');
  assert.equal(levelOfScope('brand'), 'project');
});

test('العتبات: التحقق يطابق رسائل الخادم', () => {
  assert.equal(validateTol(DEFAULT_TOL), null);
  assert.match(validateTol({ ...DEFAULT_TOL, red: 0.95 }), /أصغر من الخضراء/);
  assert.match(validateTol({ ...DEFAULT_TOL, green: 1.6 }), /أصغر من الخضراء/);
  assert.match(validateTol({ ...DEFAULT_TOL, slip_days: 0 }), /الانزياح/);
  assert.match(validateTol({ ...DEFAULT_TOL, slip_pct: 101 }), /الانزياح/);
  assert.match(validateTol({ ...DEFAULT_TOL, slip_days: 2.5 }), /الانزياح/);
});

test('النغمة: الحدود شاملة للأخضر وحصرية للأحمر، وnull بلا قيمة', () => {
  assert.equal(indexTone(0.95), 'green');
  assert.equal(indexTone(0.9), 'amber');
  assert.equal(indexTone(0.85), 'amber');
  assert.equal(indexTone(0.849), 'red');
  assert.equal(indexTone(null), null);
  assert.equal(indexTone(''), null);
});

test('الانزياح: أحمر فوق 30 يوماً أو فوق 10% من المدة، كهرماني لأي تأخر أقل', () => {
  assert.equal(slipTone(0), 'green');
  assert.equal(slipTone(-5), 'green');
  assert.equal(slipTone(5, 365), 'amber');
  assert.equal(slipTone(31, 1000), 'red');
  assert.equal(slipTone(11, 100), 'red');
  assert.equal(slipTone(10, 100), 'amber');
  assert.equal(slipTone(null), null);
});

test('SPI(t): في الموعد = 1، ومتأخر < 1، ومتقدم > 1، ويُوسم تقديرياً', () => {
  const base = [ph('p1', 'w', '2026-01-01', '2026-01-11'), ph('p2', 'w', '2026-01-11', '2026-01-21')];
  const at = (p1, p2) => earnedSchedule(base, [ph('p1', 'w', 'x', 'x', p1), ph('p2', 'w', 'x', 'x', p2)], '2026-01-11');
  const onTime = at(100, 0);
  assert.equal(onTime.spit, 1);
  assert.equal(onTime.es, 10);
  assert.equal(onTime.at, 10);
  assert.equal(onTime.estimated, true);
  assert.equal(at(50, 0).spit, 0.5);
  assert.equal(at(100, 50).spit, 1.5);
});

test('SPI(t): المكتملة 100، والإنجاز التام = نهاية الخط حتى بعدها', () => {
  const base = [ph('p1', 'w', '2026-01-01', '2026-01-11')];
  const r = earnedSchedule(base, [ph('p1', 'w', null, null, 10, 'completed')], '2026-01-21');
  assert.equal(r.es, 10);
  assert.equal(r.spit, 0.5);
});

test('SPI(t): null بلا تواريخ، أو قبل البداية، أو بلا تقدّم معروف (مبدأ الأمانة)', () => {
  assert.equal(earnedSchedule([ph('p1', 'w', null, '2026-02-01')], [ph('p1', 'w', null, null, 50)], '2026-03-01'), null);
  assert.equal(earnedSchedule([ph('p1', 'w', '2026-01-01', '2026-02-01')], [ph('p1', 'w', null, null, 50)], '2025-12-01'), null);
  assert.equal(earnedSchedule([ph('p1', 'w', '2026-01-01', '2026-02-01')], [], '2026-01-15'), null);
  assert.equal(earnedSchedule([ph('p1', 'w', '2026-01-01', '2026-01-01')], [ph('p1', 'w', null, null, 50)], '2026-01-15'), null);
});

test('SPI(t) لكل عمل: يجمع المراحل بالأب (parent_id أو parent_key)', () => {
  const A = [ph('p1', 'w1', '2026-01-01', '2026-01-11'), ph('p2', 'w2', '2026-01-01', '2026-01-11')];
  const B = [{ entity: 'phase', row_id: 'p1', parent_key: 'item:w1', data: { progress: 50 } }];
  const m = earnedScheduleByItem(A, B, '2026-01-06');
  assert.equal(m.get('w1').spit, 1);
  assert.equal(m.has('w2'), false);
});

test('القِدم: طرف اللقطة بوقت التقاطها، والحالي بالآن (القاعدة نفسها في ruya-model)', () => {
  const now = Date.parse('2026-06-01T12:00:00Z');
  assert.equal(finStale('2026-06-01T11:30:00Z', now), false);
  assert.equal(finStale(new Date(now - STALE_MS - 1).toISOString(), now), true);
  assert.equal(finStale('2026-06-01T09:00:00Z', '2026-06-01T09:30:00Z'), false);
  assert.equal(finStale(null, now), false);
});

test('المالية: SV وSPI من «ب»، وCPI كما ورد، وVAC من BAC «أ» وEAC «ب»', () => {
  const base = [{ item_id: 'w1', as_of: '2026-01-01T00:00:00Z', data: { bac: 1000, eac: 1000 } }];
  const cur = [{ item_id: 'w1', ev: 400, pv: 500, cpi: 0.8, bac: 1100, eac: 1250, as_of: '2026-02-01T00:00:00Z', data_quality_flags: ['x'] }];
  const [r] = finVariance(base, cur, { baseRef: '2026-01-01T00:30:00Z', curRef: Date.parse('2026-02-01T00:10:00Z') });
  assert.equal(r.sv, -100);
  assert.equal(r.spi, 0.8);
  assert.equal(r.cpi, 0.8);
  assert.equal(r.vac, -250);
  assert.equal(r.base.as_of, '2026-01-01T00:00:00Z');
  assert.equal(r.base.stale, false);
  assert.deepEqual(r.cur.flags, ['x']);
});

test('المالية: ما لا يُعرف null، وعمل في طرف واحد يبقى بطرف null', () => {
  const rows = finVariance([{ item_id: 'a', bac: 10 }], [{ item_id: 'b', ev: 5, pv: 0 }]);
  assert.deepEqual(rows.map(r => r.item_id), ['a', 'b']);
  assert.equal(rows[0].cur, null);
  assert.equal(rows[0].vac, null);
  assert.equal(rows[1].base, null);
  assert.equal(rows[1].spi, null, 'PV صفر لا يقسم');
  assert.equal(rows[1].sv, 5);
});

test('التجميع مرجّح بـ BAC ويعلن أسلوبه', () => {
  const rows = [
    { spi: 1, cpi: 1, sv: 0, vac: 0, cur: { bac: 300 }, base: null },
    { spi: 0.5, cpi: null, sv: -50, vac: -100, cur: { bac: 100 }, base: null },
    { spi: null, cpi: null, sv: null, vac: null, cur: null, base: null }];
  const r = finRollup(rows);
  assert.equal(r.method, 'bac');
  assert.equal(r.items, 2);
  assert.equal(r.spi, 0.875);
  assert.equal(r.cpi, 1);
  assert.equal(r.sv, -50);
  assert.equal(r.vac, -100);
  assert.deepEqual(finRollup([]), { method: 'bac', items: 0, bac: null, spi: null, cpi: null, sv: null, vac: null });
});

test('الاستثناءات: الأحمر وحده، بأسبابه، والأكثر أسباباً أولاً', () => {
  const fin = [{ item_id: 'w1', spi: 0.7, cpi: 0.9 }, { item_id: 'w2', spi: 0.96, cpi: 0.5 }, { item_id: 'w3', spi: 0.9, cpi: 0.9 }];
  const spit = new Map([['w1', { spit: 0.6 }]]);
  const slips = [{ entity: 'item', row_id: 'w2', finish_var: 45, base: { start: '2026-01-01', end: '2026-12-31' } },
    { entity: 'phase', row_id: 'p9', finish_var: 400 }];
  const ex = exceptions({ fin, spit, slips, names: new Map([['w1', 'أول'], ['w2', 'ثانٍ']]) });
  assert.deepEqual(ex.map(e => e.item_id), ['w1', 'w2']);
  assert.deepEqual(ex[0].reasons.map(r => r.kind), ['spi', 'spit']);
  assert.deepEqual(ex[1].reasons.map(r => r.kind), ['cpi', 'slip']);
  assert.equal(ex[0].name, 'أول');
});

test('الترحيل v6_88: القناع في الخادم وعتبات المالك وملحقة فقط', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_88_snap_finance_variance.sql', import.meta.url), 'utf8');
  assert.match(sql, /IF NOT coalesce\(public\.wb_has_finance\(\), false\) THEN RETURN; END IF;/, 'صفر صفوف بلا «المالية»');
  assert.match(sql, /REVOKE ALL ON public\.wb_snap_fin, public\.wb_snap_fin_seal FROM public, anon, authenticated/);
  assert.match(sql, /tolerance_set[\s\S]*?wb_current_role\(\) = 'owner'/);
  assert.match(sql, /wb_snap_fin_ro BEFORE UPDATE OR DELETE/);
  assert.doesNotMatch(sql, /net\.http|INSERT INTO (public\.)?wb_fin_snapshot|UPDATE (public\.)?wb_fin_snapshot/, 'لا اتصال بـ«رؤية» ولا كتابة إليها');
  assert.match(sql, /\('org', 0\.95, 0\.85, 10, 30\)/);
});
