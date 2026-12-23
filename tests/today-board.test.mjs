/* اختبارات لوحة قرار «اليوم» (v6.56) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landingRoute, portfolioHealth, rankPortfolios, coverageText, pendingDecisions, neckSentence, bottlenecks, councilLine, portfolioHref } from '../js/today-model.js';

test('landingRoute: owner or no auth → today, others → board', () => {
  assert.equal(landingRoute(null), 'today');
  assert.equal(landingRoute({ isOwner: true }), 'today');
  assert.equal(landingRoute({ isOwner: false }), 'board');
});

const pf = (id) => ({ id, name_ar: 'م' + id });
const rows = [
  { portfolio: pf(1), health: 'late' }, { portfolio: pf(1), health: 'noplan' }, { portfolio: pf(1), health: 'on_track' },
  { portfolio: pf(2), health: 'at_risk' }, { portfolio: pf(2), health: 'at_risk' },
  { portfolio: pf(3), health: 'on_track' }, { portfolio: pf(3), health: 'on_track' },
  { portfolio: pf(4), health: 'noplan' }, { portfolio: pf(4), health: 'on_track' },
  { portfolio: null, health: 'late' }
];

test('portfolioHealth counts and coverage', () => {
  const ps = portfolioHealth(rows);
  const p1 = ps.find(p => p.id === '1');
  assert.deepEqual([p1.late, p1.noplan, p1.on_track, p1.total, p1.planned], [1, 1, 1, 3, 2]);
  assert.equal(coverageText(p1), 'صحة 2 من 3');
  assert.equal(ps.length, 4);
});

test('rankPortfolios: late, then at risk, then weak coverage; healthy excluded; top n', () => {
  const r = rankPortfolios(portfolioHealth(rows));
  assert.deepEqual(r.map(p => p.id), ['1', '2', '4']);
  assert.equal(rankPortfolios(portfolioHealth(rows), 1).length, 1);
});

test('pendingDecisions sorts by age and flags late', () => {
  const d = pendingDecisions([
    { id: 'a', decision: 'x', decisionDays: 2 },
    { id: 'b', decision: 'y', decisionDays: 9, planId: 'p', planHealth: 'late' },
    { id: 'c', decision: null }
  ]);
  assert.deepEqual(d.map(x => x.id), ['b', 'a']);
  assert.equal(d[0].lateFlag, true);
  assert.equal(d[1].lateFlag, false);
});

test('neckSentence shows bottleneck even with decisions', () => {
  const m = { items: [{}], decisions: [{}], overWip: [], neck: { stage: 'zz', days: 10, count: 2, max: 7 }, neckSector: { name: 'ق' } };
  const s = neckSentence(m);
  assert.match(s, /العنق في/);
  assert.match(s, /لدى «ق»/);
  assert.equal(neckSentence({ items: [{}], overWip: [], neck: null }), 'لا عمل متأخر ولا واقف في محطته.');
  assert.match(neckSentence({ items: [{}], overWip: [], neck: null }, 2), /^عملان متأخران/, 'P1a: لا جملة مطمئنة وفي المجلس متأخر');
  /* المدار بلا منتجات: مجلس كل أعماله منتجات له أعمال */
  const none = { items: [], sectors: [], decisions: [], overWip: [], neck: null };
  assert.equal(neckSentence(none, 1, false, 2), 'عمل واحد متأخر عن الموعد.');
  assert.equal(neckSentence(none, 0, false, 2), 'لا عمل متأخر ولا واقف في محطته.');
  assert.match(neckSentence(none, 0, false, 0), /^لا أعمال/);
  assert.equal(neckSentence(none, 1, true, 2), 'لا أعمال في مداره.', 'والمحجوب لا يُقال');
  assert.equal(bottlenecks([{ council: { id: 'c', name_ar: 'م' }, model: none, late: 1, works: 1 }])[0].sentence, 'عمل واحد متأخر عن الموعد.');
  assert.deepEqual([councilLine({ id: 'c', name_ar: 'م' }, none, 0, false, 1).facts, councilLine({ id: 'c', name_ar: 'م' }, none, 0, false, 0).tone], [['على المسار'], 'idle']);
  const b = bottlenecks([{ council: { id: 1, name_ar: 'أ' }, model: { items: [], neck: null } }, { council: { id: 2, name_ar: 'ب' }, model: m }]);
  assert.equal(b[0].id, 2);
});

test('portfolioHref', () => assert.equal(portfolioHref({ id: 7 }), '#portfolio?pf=7'));

/* v6.56: الحكم غير المعرّف يُطبَّع إلى «بلا خطة» فلا تتجاوز التغطية الإجمالي */
test('portfolioHealth normalizes undefined/unknown health to noplan', () => {
  const ps = portfolioHealth([
    { portfolio: { id: 9, name_ar: 'ز' } },
    { portfolio: { id: 9, name_ar: 'ز' }, health: 'weird' },
    { portfolio: { id: 9, name_ar: 'ز' }, health: 'late' }
  ]);
  assert.equal(ps[0].total, 3);
  assert.equal(ps[0].noplan, 2);
  assert.equal(ps[0].planned, 1);
  assert.ok(ps[0].noplan + ps[0].planned <= ps[0].total);
  assert.equal(ps[0].undefined, undefined);
});

/* v6.56: قاعدة تأخر واحدة: دالة الصحة الممرَّرة تحكم علم القرار وخانات الصحة */
test('pendingDecisions and workHealth use the injected health function', async () => {
  const { workHealth } = await import('../js/today-model.js');
  const hf = (it) => it.id === 'a' ? 'late' : 'on_track';
  const d = pendingDecisions([{ id: 'a', decision: 'x', decisionDays: 1 }, { id: 'b', decision: 'y', decisionDays: 5, planId: 'p', planHealth: 'late' }], hf);
  assert.equal(d.find(x => x.id === 'a').lateFlag, true);
  assert.equal(d.find(x => x.id === 'b').lateFlag, false);
  const h = workHealth([{ id: 'a', stage: 's1' }, { id: 'b', stage: 's1' }], hf);
  assert.equal(h.late, 1); assert.equal(h.ok, 1); assert.equal(h.total, 2);
});

/* ─── v6.58 NL-01 وL-01 ─── */
test('v6.58 NL-01: «أين الاختناق» يرتّب المجالس بأطول وقوف لا بالمجموع، والجملة تعرض max', () => {
  const big = { council: { id: 'big', name_ar: 'كبير' }, model: { items: [{}], neck: { stage: 'plan', total: 300, days: 300, max: 20, count: 30 }, neckSector: null } };
  const stuck = { council: { id: 'stuck', name_ar: 'عالق' }, model: { items: [{}], neck: { stage: 'plan', total: 90, days: 90, max: 90, count: 1 }, neckSector: null } };
  const r = bottlenecks([big, stuck]);
  assert.deepEqual(r.map(x => x.id), ['stuck', 'big']);
  assert.equal(r[0].days, 90);
  assert.match(r[0].sentence, /عمل واحد واقف 90 يوماً/);
  assert.match(r[1].sentence, /30 عملاً بمتوسط وقوف 10 أيام، أقدمها 20 يوماً/);
  assert.doesNotMatch(r[1].sentence, /300/);
});
