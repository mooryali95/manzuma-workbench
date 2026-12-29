/* P1a «الثقة»: حكم واحد (execVerdict)، وسبب التأخر بسطر واحد، والقوائم بعدد أرقامها، وفلتر المجلس على كل مكوّن */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execVerdict, tallyVerdict, hiddenVerdict, leadTallyLine, HIDDEN_WORKS } from '../js/exec-summary-model.js';
import { count, agree, beside, forDays } from '../js/ar.js';
import { overduePhase, worstOverdue, reasonText, verdictReason } from '../js/health-model.js';
import { buildCockpit, pulseRows, pulseHref, PULSE_LIST_KEYS, HEALTH_LIST } from '../js/cockpit-model.js';
import { entityCardModel, attentionBasis } from '../js/entity-grid-model.js';
import { kpisOf } from '../js/kpi-model.js';
import { healthKey, healthCounts } from '../js/roadmap-model.js';
import { setActiveFilter, ctxHref, normCtx, isTagged } from '../js/context-model.js';
import { currentPer } from '../js/dates.js';
import { healthListHref, dashTiles } from '../js/dash-model.js';
import { seesPortfolios } from '../js/visible-works.js';
import { statusView } from '../js/filters.js';
import { doneState, workVerdictHtml, findGone } from '../js/components/work-verdict.js';

const T = '2026-12-22';

test('execVerdict: بنود الطابور وحدها «على المسار، مع N بنود…»، والمتأخر يُذكر دائماً', () => {
  assert.equal(execVerdict({ need: 7 }, 20).text, 'Value\u200F على المسار، مع 7 بنود تحتاج انتباهك');
  assert.equal(execVerdict({ need: 7 }, 20).tone, 'amber');
  assert.equal(execVerdict({ need: 2 }, 20).text, 'Value\u200F على المسار، مع بندين يحتاجان انتباهك');
  assert.equal(execVerdict({ late: 2, need: 1 }, 20).text, 'Value\u200F على المسار، مع عملين متأخرين يحتاجان انتباهك');
  assert.equal(execVerdict({ late: 13, need: 40 }, 43).text, 'Value\u200F تحتاج تدخلك، مع 13 عملاً متأخراً يحتاج انتباهك');
  assert.equal(execVerdict({ late: 1 }, 2, 'مجلس الأمناء').head, 'يحتاج تدخلك');
  for (const late of [1, 2, 3, 11]) for (const works of [1, 12, 100]) assert.match(execVerdict({ late }, works).text, /متأخر/, `${late}/${works}`);
});
test('execVerdict وtallyVerdict: الدالة نفسها، والنطاق الفارغ «لا أعمال» لا «على المسار»', () => {
  assert.equal(execVerdict({}, 0).tone, 'muted');
  assert.doesNotMatch(tallyVerdict({ n: 0 }, 'محفظة').text, /على المسار/);
  assert.deepEqual(tallyVerdict({ n: 8, late: 3, at_risk: 1 }, 'نهر'), execVerdict({ late: 3, risk: 1 }, 8, 'نهر'));
});
test('kpisOf: الحكم المصفّى يسمّي نفسه «ضمن الفلتر»', () => {
  assert.match(kpisOf({ top: true, works: 9, counts: { late: 1 }, filtered: true }).verdict.text, /^Value\u200F \(ضمن الفلتر\) /);
  assert.doesNotMatch(kpisOf({ top: true, works: 9, counts: { late: 1 } }).verdict.text, /الفلتر/);
});
test('العدد: الصفة بعد المعدود، والاسم بجوار رقمه، والمدة', () => {
  assert.equal(agree(11, ['أ', 'ب', 'ج', 'د']), 'د');
  assert.equal(agree(103, ['أ', 'ب', 'ج', 'د']), 'ج');
  assert.deepEqual([1, 2, 5, 15].map(n => beside(n, 'initiative')), ['مبادرة', 'مبادرات', 'مبادرات', 'مبادرة']);
  assert.equal(count(2, 'initiative'), 'مبادرتان');
  assert.deepEqual([1, 2, 5, 18].map(forDays), ['يوماً واحداً', 'يومين', '5 أيام', '18 يوماً']);
});

const ph = (o) => ({ id: 'p', item_id: 'w', name_ar: 'التأسيس القانوني', status: 'in_progress', end_date: '2026-12-17', ...o });
test('المرحلة المتأخرة: فائتة غير مكتملة وغير محذوفة، والأسوأ أقدمها', () => {
  assert.equal(overduePhase(ph(), T), true);
  assert.equal(overduePhase(ph({ status: 'completed' }), T), false);
  assert.equal(overduePhase(ph({ end_date: T }), T), false, 'اليوم ليس تأخراً');
  assert.equal(overduePhase(ph({ deleted_at: 'x' }), T), false);
  const w = worstOverdue([ph(), ph({ name_ar: 'الأقدم', end_date: '2026-12-01', is_milestone: true })], T);
  assert.deepEqual([w.name, w.days, w.milestone], ['الأقدم', 21, true]);
  assert.equal(worstOverdue([], T), null);
});
test('السبب: سطر واحد بمدة المرحلة واسمها', () => {
  assert.equal(reasonText('late', { worst: worstOverdue([ph()], T), today: T }), 'متأخر 5 أيام: مرحلة «التأسيس القانوني» لم تكتمل');
  assert.equal(reasonText('late', { worst: worstOverdue([ph({ is_milestone: true, name_ar: 'الإطلاق' })], T), today: T }), 'متأخر 5 أيام: معلم «الإطلاق» لم يتحقق');
  assert.match(reasonText('at_risk', { red: true }), /خطر أحمر/);
  assert.doesNotMatch(reasonText('on_track', { worst: worstOverdue([ph()], T), today: T }), /^متأخر/, 'حكم «على المسار» لا يبدأ سببه بـ«متأخر»');
});
test('verdictReason: المنجز والموقوف بلا سبب تأخر، والمتأخر من مراحله', () => {
  const store = (w) => ({ full: { projects: [w], project_phases: [ph()], risks: [] }, life: { status: (_t, r) => r.status || 'active', isPaused: (_t, r) => r.status === 'paused' } });
  const late = { id: 'w', status: 'active' };
  const r = verdictReason(store(late), late, T);
  assert.equal(r.verdict, 'late'); assert.equal(r.days, 5); assert.match(r.text, /^متأخر 5 أيام/);
  const done = { id: 'w', status: 'completed' };
  assert.equal(verdictReason(store(done), done, T).text, '');
  const closed = { id: 'w', status: 'active', closed_at: '2026-12-20' };
  assert.equal(verdictReason(store(closed), closed, T).text, '');
});

const full = () => ({
  orgs: [{ id: 'o1', name_ar: 'أ' }, { id: 'o2', name_ar: 'ب' }], brands: [],
  councils: [{ id: 'c1', name_ar: 'المجلس الأول', org_id: 'o1' }, { id: 'c2', name_ar: 'المجلس الثاني', org_id: 'o2' }],
  portfolios: [{ id: 'p1', council_id: 'c1', kind: 'growth' }, { id: 'p2', council_id: 'c2', kind: 'growth' }],
  concepts: [], products: [], initiatives: [],
  projects: [['w1', 'p1'], ['w2', 'p1'], ['w3', 'p2'], ['w4', 'p2'], ['w5', 'p1']].map(([id, p]) => ({ id, name: id, portfolio_id: p })),
  project_phases: [], council_reqs: [{ id: 'r1', council_id: 'c1', title: 'الميثاق', status: 'pending' }, { id: 'r2', council_id: 'c2', title: 'الميثاق', status: 'pending' }],
  tasks: [{ id: 't1', title: 'فائتة', due_date: '2026-12-18', link_level: 'council', link_id: 'c1' }, { id: 't2', title: 'اليوم', due_date: T, link_level: 'council', link_id: 'c2' }, { id: 't3', title: 'لاحقاً', due_date: '2026-12-30', link_level: 'council', link_id: 'c1' }]
});
const V = { w1: 'late', w2: 'on_track', w3: 'noplan', w4: 'paused', w5: 'at_risk' };
const MI = [{ id: 'm1', state: 'new', title: 'بلا كيان' }];
const opts = (o = {}) => ({ today: T, owner: true, reqsOn: true, tasksOn: true, miOn: true, miRows: MI, healthOf: w => V[w.id], councilOfTask: t => t.link_id, ...o });

test('كل حكم صحة قائمة بعدده: متأخر ومعرّض وعلى المسار وبلا خطة وموقوف', () => {
  const m = buildCockpit(full(), opts());
  assert.deepEqual(Object.values(HEALTH_LIST).map(k => pulseRows(m, k).length), [1, 1, 1, 1, 1]);
  assert.equal(pulseRows(m, 'noplan')[0].ref, 'w3');
  for (const k of PULSE_LIST_KEYS) assert.match(pulseHref(k, { orgId: 'o1' }), new RegExp(`^#structure\\?fh=${k}&f_o=o1$`));
  assert.equal(Object.values(HEALTH_LIST).reduce((a, k) => a + pulseRows(m, k).length, 0), m.works, 'مجموع القوائم = الأعمال');
});
test('الطابور: المهمة المتأخرة ومهمة اليوم معاً، والقادمة خارجه', () => {
  const t = buildCockpit(full(), opts()).needs.all.filter(n => n.type === 'task');
  assert.deepEqual(t.map(n => n.ref), ['t1', 't2']);
  assert.match(t[0].sub, /متأخرة 4 أيام/);
});
test('اجتماع MI بلا كيان: في القمة وحدها، لا في كل كيان', () => {
  const has = (o) => buildCockpit(full(), opts(o)).needs.all.some(n => n.type === 'mi');
  assert.equal(has({}), true);
  assert.equal(has({ level: { orgId: 'o1' } }), false);
  assert.equal(has({ level: { orgId: 'o2' } }), false);
});
test('وسم المجلس يصفّي المتطلبات والمهام أيضاً، لا الأعمال وحدها', () => {
  const all = buildCockpit(full(), opts({ onlyCouncils: ['c1'] })).needs.all;
  assert.ok(all.filter(n => n.type === 'reqs').every(n => n.cids.join() === 'c1'));
  assert.deepEqual(all.filter(n => n.type === 'task').map(n => n.ref), ['t1']);
  assert.ok(!all.some(n => n.type === 'mi'));
});

test('بطاقة الكيان خارج الفلتر: بلا حكم ولا أرقام', () => {
  const e = entityCardModel({ card: { id: 'x', name: 'س' }, m: { counts: { late: 0, risk: 0, need: 0 }, works: 0 }, outside: true });
  assert.deepEqual(e.numbers, []);
  assert.match(e.verdict.text, /خارج الفلتر/); assert.doesNotMatch(e.verdict.text, /على المسار/);
});
test('حاشية مجموع البطاقات: الفرق مفروز بنوعه، والمتطابق بلا حاشية', () => {
  const R = (...t) => t.map(type => ({ type }));
  assert.equal(attentionBasis([R('late'), R('late')], R('late', 'late')), null);
  const n = attentionBasis([R('reqs', 'late'), R('reqs')], R('reqs', 'late', 'mi'));
  assert.equal(n, null, 'متساويان عدداً: لا حاشية');
  assert.match(attentionBasis([R('reqs'), R('reqs'), R('reqs')], R('reqs', 'mi')).text, /3 = 2 \+ 2 متطلبات مكررة بين الكيانات − 1 اجتماع بلا كيان مؤكد/);
});

test('الخطة الشاملة: الخانة بالحكم الواحد للمخطَّط واليدوي، والمنجز على حدة', () => {
  assert.equal(healthKey({ verdict: 'late', manual: true, health: null }), 'late');
  assert.equal(healthKey({ verdict: 'late', done: true }), 'done');
  const w = (o) => ({ level: 'project', children: [], ...o });
  assert.deepEqual(healthCounts([{ level: 'concept', children: [w({ verdict: 'late' }), w({ done: true }), w({ verdict: 'noplan' })] }]),
    { late: 1, at_risk: 0, on_track: 0, done: 1, noplan: 1, paused: 0 });
});

/* ─── مراجعة P1a ─── */
const withFilter = (ctx, fn) => { setActiveFilter(Object.assign(() => true, { ctx })); try { return fn(); } finally { setActiveFilter(null); } };
test('السياق: رابط كل رقم يحمل الفترة والوسوم من مساعد واحد', () => {
  const ctx = { per: '', tags: { t: ['project'], c: ['c1'] } };
  const f = { o: [], c: [], pf: [], b: [], e: [] };
  for (const mk of [() => pulseHref('late', {}), () => healthListHref('late', f)]) {
    assert.doesNotMatch(mk(), /xt=/);
    const h = new URLSearchParams(withFilter(ctx, mk).split('?')[1]);
    assert.equal(h.get('xt'), 'project'); assert.equal(h.get('xc'), 'c1'); assert.equal(h.get('fh'), 'late');
  }
  assert.equal(ctxHref('#orbit'), '#orbit');
  assert.equal(normCtx({ per: currentPer(), tags: {} }).per, '', 'الربع الحالي هو الافتراضي فلا يُحفظ');
  assert.equal(withFilter(ctx, isTagged), true);
  assert.match(withFilter(ctx, () => execVerdict({}, 0).text), /الفلتر/);
  assert.match(withFilter({ per: '', tags: {} }, () => execVerdict({}, 0).text), /الفترة/);
});
test('المحجوب: لا رقم ولا حكم ولا خانة لمن لا يرى «المحافظ»', () => {
  const access = { canSeePortfolios: false, canSee: (k) => k !== 'portfolios' };
  assert.equal(seesPortfolios(access), false);
  assert.match(tallyVerdict({ n: 0, late: 0, hidden: true }).text, /غير متاحة لحسابك/);
  assert.match(hiddenVerdict(3).text, /ولديك 3 بنود/); assert.match(hiddenVerdict(2).text, /ولديك بندان يحتاجان/);
  assert.equal(leadTallyLine({ n: 0, late: 0, hidden: true }), HIDDEN_WORKS);
  assert.deepEqual(dashTiles({ full: full(), hierarchy: { list: [], nodes: new Map() }, risksEnabled: true }, {}, { access }), []);
});
test('حالة itemStatus: الموقوف موصوف، والقيمة غير المعروفة لا تُسقط الصفحة', () => {
  assert.deepEqual(statusView('paused'), { cls: 'paused', t: 'موقوف' });
  for (const v of ['late', 'plan', 'noplan', 'paused', 'جديدة', undefined, null]) { assert.ok(statusView(v).cls); assert.ok(statusView(v).t); }
  assert.equal(statusView('xyz').t, 'بلا خطة');
});
test('السبب يذكر المخطِّط لعمل مربوط به وحده', () => {
  const worst = worstOverdue([ph({ is_milestone: true, name_ar: 'توقيع' })], T);
  assert.doesNotMatch(reasonText('on_track', { worst, today: T }), /المخطِّط/);
  assert.match(reasonText('on_track', { worst, today: T, linked: true }), /المخطِّط/);
});
test('الملغى «ملغى» لا «منجز»، والمغلق رسمياً منجز', () => {
  assert.deepEqual([doneState({ status: 'cancelled' }).key, doneState({ status: 'canceled' }).label], ['cancelled', 'ملغى']);
  assert.equal(doneState({ status: 'completed' }).key, 'done');
  assert.equal(doneState({ status: 'active', closed_at: '2026-12-01' }).key, 'done');
  assert.equal(doneState({ status: 'active' }), null);
  assert.match(workVerdictHtml({ full: {} }, { id: 'w', status: 'cancelled' }), /data-h="other">ملغى</);
});
test('المحذوف يُعثر عليه في full.trash لمن يكتب في مجلسه وحده', () => {
  const store = (w) => ({ full: { projects: [], trash: [{ id: 'g1', _tb: 'projects', name: 'محذوف', deleted_at: 'x' }, { id: 'g2', _tb: 'councils' }] }, canWriteItem: () => w });
  assert.deepEqual([findGone(store(true), 'g1').state, findGone(store(true), 'g1').kind], ['deleted', 'project']);
  assert.equal(findGone(store(false), 'g1'), null, 'لا يُكشف اسم محذوف لمن لا يكتب في مجلسه');
  assert.equal(findGone(store(true), 'g2'), null, 'ليس عملاً');
});
