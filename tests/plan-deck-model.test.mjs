import { test } from 'node:test';
import assert from 'node:assert/strict';
import { targetState, deckTargets, stageTrack, designLoad, panorama, planStateOf, topPlan } from '../js/plan-deck-model.js';
import { targetData, measurement } from '../js/annual-model.js';

test('targetState: بلا رقم «يُحدَّد»، والرقم بلا حالة «مقترح»', () => {
  assert.equal(targetState({ goal: null, state: 'approved' }), 'tbd');
  assert.equal(targetState({ goal: 5 }), 'proposed');
  assert.equal(targetState({ goal: 5, state: 'approved' }), 'approved');
});

test('deckTargets: الترتيب والنسبة وقراءة اليوم', () => {
  const out = deckTargets([
    { id: 'b', title: 'الاستدامة', unit: '%', goal: 50, state: 'proposed', sort_order: 20, q1: 10 },
    { id: 'a', title: 'التوسع', unit: 'دولة', goal: 5, state: 'approved', sort_order: 10, q1: 0, q2: 2 },
    { id: 'c', title: 'الأيتام', unit: 'يتيم', goal: null, state: 'tbd', sort_order: 30 }]);
  assert.deepEqual(out.map(t => t.id), ['a', 'b', 'c']);
  assert.deepEqual([out[0].goalText, out[0].todayText, out[0].percent], ['5', '2', 40]);
  assert.deepEqual([out[1].goalText, out[1].todayText], ['50%', '10%']);
  assert.deepEqual([out[2].goalText, out[2].todayText, out[2].percent], ['؟', '—', null]);
});

test('القياس والتحقق: مستهدف بلا رقم لا نسبة له، والصفر قراءة', () => {
  assert.equal(measurement({ goal: null, q1: 3 }), null);
  assert.equal(measurement({ goal: 5, q1: 0 }).percent, 0);
  assert.equal(targetData({ title: 'س', unit: 'و', goal: '', state: 'tbd' }).goal, null);
  assert.throws(() => targetData({ title: 'س', unit: 'و', goal: '', state: 'proposed' }));
  assert.throws(() => targetData({ title: 'س', unit: 'و', goal: '' }));
  assert.equal(targetData({ title: 'س', unit: 'و', goal: '4', state: 'tbd' }).state, 'tbd');
  assert.equal('state' in targetData({ title: 'س', unit: 'و', goal: '4' }), false);
});

const row = (id, phases, end) => ({ id, kind: 'product', name: id, href: '#' + id, state: 'proposed', raw: { ref_code: id.toUpperCase() }, phases, end });
const ph = (kind, start, end) => ({ kind, start, end });

test('stageTrack وdesignLoad: الموضع اليوم والنهاية، والطاقة للمراحل الجارية فقط', () => {
  const rows = [
    row('p1', [ph('design', '2027-01-01', '2027-03-31'), ph('build', '2027-04-01', '2027-12-31')], [ph('build')]),
    row('p2', [ph('design', '2027-06-01', '2027-12-31')], [ph('design')]),
    row('p3', [ph('build', '2026-01-01', '2026-06-30')], []),
    { ...row('x', [], []), kind: 'initiative' }];
  const t = stageTrack(rows, { today: '2027-02-10' });
  assert.equal(t.length, 3);
  assert.deepEqual([t[0].today, t[0].active, t[0].end, t[0].code], ['design', true, 'build', 'P1']);
  assert.deepEqual([t[1].today, t[1].active], ['design', false]);   /* لم تبدأ: أقرب مرحلة ولا تُحسب */
  assert.deepEqual([t[2].today, t[2].end], ['build', null]);
  assert.deepEqual(designLoad(t), { count: 1, limit: 4, full: false, over: false });
  assert.equal(designLoad(Array(5).fill({ today: 'design', active: true })).over, true);
});

test('panorama: تأسيس ثم نمو ثم رؤية ولو فارغة، ومحفظة بلا نوع في عمودها، و«بلا محفظة» أخيراً', () => {
  const g = (id, kind, n) => ({ portfolio: { id, name_ar: id, kind }, council: 'م', rows: Array(n).fill({}) });
  const cols = panorama([g('b', 'growth', 2), g('a', 'founding', 3), g('z', 'custom', 1), g('y', null, 2), { portfolio: null, rows: [{}] }], p => p.kind);
  assert.deepEqual(cols.map(c => [c.kind, c.count]), [['founding', 3], ['growth', 2], ['vision', 0], ['other', 1], ['other', 2], ['none', 1]]);
  assert.deepEqual(cols.slice(3, 5).map(c => c.portfolios.map(p => p.id)), [['z'], ['y']]);
  assert.equal(cols.at(-1).rows.length, 1);
  assert.equal(new Set(cols.map(c => c.key)).size, cols.length);
  assert.deepEqual(panorama([], p => p.kind).map(c => c.kind), ['founding', 'growth', 'vision'], 'لا عمود «بلا محفظة» بلا أعمال');
});
test('panorama: محافظ النطاق الفارغة تظهر، والمحفظة الواحدة لا تتكرر من مجموعتين', () => {
  const pf = (id, kind) => ({ id, name_ar: id, kind, council_id: 'c1' });
  const cols = panorama([{ portfolio: pf('b', 'growth'), council: 'م', rows: [{ id: 1 }] }, { portfolio: pf('b', 'growth'), council: 'م', rows: [{ id: 2 }] }], p => p.kind, [pf('a', 'founding'), pf('b', 'growth'), pf('x', null)]);
  assert.deepEqual(cols.map(c => c.portfolios.map(p => [p.id, p.rows.length])), [[['a', 0]], [['b', 2]], [], [['x', 0]]]);
  assert.equal(cols[0].portfolios[0].councilId, 'c1');
});
test('planStateOf: المكتوبة، ثم المراحل والبوابات، ثم «خارج الخطة»', () => {
  const card = { card_type: 'brand' }, ok = { plan_state: 'approved' }, no = { plan_state: 'proposed', is_milestone: true };
  assert.equal(planStateOf({ ...card, plan_state: 'approved' }, [no]), 'approved');
  assert.equal(planStateOf(card, [ok, no]), 'proposed', 'بوابة مقترحة تُبقيه مقترحاً');
  assert.equal(planStateOf(card, [ok, { ...no, deleted_at: '2027-01-01' }]), 'approved');
  assert.equal(planStateOf(card), 'unset');
  assert.equal(planStateOf({ plan_lane: 'growth' }, [ok]), 'approved');
  assert.equal(planStateOf({}, [ok]), 'outside');
});

test('topPlan: خطة الكيان المختار ثم المجموعة ثم أول كيان له خطة', () => {
  const sc = (key, ref, plan) => [key, { key, ref, plan }];
  const model = { scopes: new Map([sc('all', {}, null), sc('o:1', { org_id: '1' }, { id: 'a' }), sc('o:2', { org_id: '2' }, { id: 'b' })]) };
  assert.equal(topPlan(model, { o: ['2'] }).key, 'o:2');
  assert.equal(topPlan(model, { o: [] }).key, 'o:1');
  model.scopes.get('all').plan = { id: 'g' };
  assert.equal(topPlan(model, { o: [] }).key, 'all');
});
