/* T1 «مصدر واحد لكل رقم، ومعه مسرد»: المحدِّد kpisOf يقرأ نموذج القمرة، فتعرض #home و#board و#councils و#today
   و#orbit و#entities الأعداد نفسها للنطاق نفسه، وحيث يختلف الأساس (المدار، الإدارة) تشرح الحاشية الفرق. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {}, ses = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.sessionStorage = { getItem: k => ses[k] ?? null, setItem: (k, v) => { ses[k] = String(v); }, removeItem: k => { delete ses[k]; } };
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { Store } = await import('../js/store.js');
const { oneSourceSeed } = await import('./fixtures/one-source-seed.mjs');
const { parseScoped, setOrgResolver, setLiveCouncils } = await import('../js/filters.js');
const { buildCockpit, pulseHref } = await import('../js/cockpit-model.js');
const { rowsModel } = await import('../js/board-model.js');
const { applyLevel } = await import('../js/level-model.js');
const { levelTally, verdictTally, worksInCouncils, verdictOf, verdictFn, isDone } = await import('../js/health-model.js');
const { buildOrbit } = await import('../js/orbit-model.js');
const { entityCardModel } = await import('../js/entity-grid-model.js');
const { kpisOf, KPI_DEFS, KPI_KEYS, coveragePct, basisNote, pendingDecisionsOf, isPendingDecision } = await import('../js/kpi-model.js');
const { delayOfWork, DELAY } = await import('../js/metrics.js');

const TODAY = '2026-12-20';
function seedT1() {
  const F = oneSourceSeed(TODAY);
  F.projects.find(r => r.id === 'w_m_exec_ok').orbit_decision = 'اعتماد الميزانية';
  F.projects.push({ id: 'w_m_noplan', name: 'مشروع بلا خطة (منظومة)', entity_type: 'مشروع', parent_id: 'k_m_exec', is_active: true, status: 'active', plan_lane: 'growth', plan_state: 'proposed' });
  F.projects.push({ id: 'w_m_done', name: 'مشروع منجز (منظومة)', entity_type: 'مشروع', parent_id: 'k_m_founding', is_active: true, status: 'completed', plan_lane: 'founding' });
  return F;
}
async function boot(seed = seedT1()) {
  for (const k of Object.keys(mem)) delete mem[k];
  mem.manzuma_wb_v4 = JSON.stringify(seed);
  const s = new Store(new LocalAdapter());
  s.adapter.logAudit = async (e) => e;
  await s.boot();
  setLiveCouncils(() => s.councils.map(c => c.id));
  setOrgResolver({ live: () => s.orgs.map(o => o.id), councils: (oid) => (s.councilsOfOrg?.(oid) || []).map(c => c.id) });
  return s;
}
const ck = (s, level, owner = true) => buildCockpit(s.full, { level, today: TODAY, owner, year: 2027, healthOf: r => verdictOf(s, r, TODAY) });

test('المسرد: تعريف عربي واحد لكل رقم في المحدِّد', () => {
  for (const k of KPI_KEYS) { assert.ok(KPI_DEFS[k]?.label, k); assert.match(KPI_DEFS[k].def, /[\u0600-\u06FF]/, k); }
  assert.equal(KPI_DEFS.needsAttention.label, 'يحتاج انتباهك');
  assert.equal(KPI_DEFS.pendingDecisions.label, 'قرارات معلّقة');
});

test('القواعد: التغطية والقرارات والحاشية', () => {
  assert.equal(coveragePct(43, 2), 95); assert.equal(coveragePct(0, 0), null); assert.equal(coveragePct(4, 9), 0);
  assert.equal(pendingDecisionsOf({ works: 2, plans: 1 }), 3);
  assert.ok(isPendingDecision({ orbit_decision: ' نعم ' })); assert.ok(!isPendingDecision({ orbit_decision: '  ' }));
  assert.equal(basisNote(43, 43), null);
  assert.equal(basisNote(46, 43, [{ n: 3, label: 'مشتركة' }]).text, '46 = 43 + 3 مشتركة');
  assert.equal(basisNote(34, 43, [{ n: -12, label: 'منتجات' }, { n: 3, label: 'منجزة' }]).text, '34 = 43 − 12 منتجات + 3 منجزة');
  assert.match(basisNote(40, 43).text, /أساس آخر/);
  assert.equal(pulseHref('need', { orgId: 'org_m' }), '#structure?fh=need&f_o=org_m', 'قائمة التشغيل لرقم «يحتاج انتباهك»');
});

test('الأرقام نفسها عبر الصفحات للقمة والكيان', async () => {
  const s = await boot();
  for (const level of [{ orgId: null, brandId: null }, { orgId: 'org_m', brandId: null }, { orgId: 'org_a', brandId: null }]) {
    const m = ck(s, level);
    const K = kpisOf(m);
    const L = applyLevel(s.full, level);
    const home = { n: K.works, late: K.late, at_risk: K.risk };
    const board = rowsModel(s, parseScoped(level.orgId ? { f_o: level.orgId } : {}), { today: TODAY }).total;
    const councils = verdictTally(s, worksInCouncils(s, L.councils.map(c => c.id)), TODAY);
    const today = levelTally(s, { level, today: TODAY });
    const tag = level.orgId || 'القمة';
    assert.deepEqual({ n: board.n, late: board.late, at_risk: board.at_risk }, home, '#board · ' + tag);
    assert.deepEqual({ n: councils.n, late: councils.late, at_risk: councils.at_risk }, home, '#councils · ' + tag);
    assert.deepEqual({ n: today.n, late: today.late, at_risk: today.at_risk }, home, '#today · ' + tag);
    /* «بلا خطة» والتغطية بقاعدة واحدة في الملخص واللوحة */
    assert.equal(board.noplan, K.noPlan, 'بلا خطة · ' + tag);
    assert.equal(board.coverage, K.coverage, 'التغطية · ' + tag);
    /* القرارات الرسمية: على الأعمال في اللوحة والمدار = المحدِّد، والخطة المقترحة تُضاف مرة */
    const orbit = buildOrbit(s, { type: 'all', councilIds: L.councils.map(c => c.id) }, Date.parse(TODAY), null, { verdictOf: verdictFn(s, TODAY) });
    assert.equal(board.decisions, K.decisionParts.works, 'قرارات اللوحة · ' + tag);
    assert.equal(orbit.decisions.length, K.decisionParts.works, 'قرارات المدار · ' + tag);
    assert.equal(K.pendingDecisions, K.decisionParts.works + K.decisionParts.plans);
    /* «يحتاج انتباهك» = الطابور (needs.all)، وليس القرارات */
    assert.equal(K.needsAttention, m.needs.all.length);
    /* المدار يعدّ بأساس آخر: الحاشية تفسّر الفرق كاملاً بلا «أساس آخر» */
    const done = orbit.items.filter(i => isDone(i.raw)).length;
    const note = basisNote(orbit.items.length, K.works, [{ n: orbit.items.length - done - K.works, label: 'منتجات خارج المدار' }, { n: done, label: 'منجزة' }]);
    if (note) assert.doesNotMatch(note.text, /أساس آخر/, tag);
    /* «بلا خطة» في المدار بالحكم الموحّد: لا يتجاوز «بلا خطة» الأعمال الحية ومنجزه معاً */
    assert.ok(orbit.items.filter(i => !isDone(i.raw) && delayOfWork(i) === DELAY.noplan).length <= K.noPlan, 'بلا خطة في المدار · ' + tag);
  }
});

test('بطاقة الكيان في #entities = ملخص الكيان، ومجموع الكيانات = القمة', async () => {
  const s = await boot();
  const top = kpisOf(ck(s, { orgId: null, brandId: null }));
  let sumWorks = 0, sumLate = 0;
  for (const o of s.orgs) {
    const m = ck(s, { orgId: o.id, brandId: null });
    const card = entityCardModel({ card: { id: o.id, name: o.name_ar }, m });
    const K = kpisOf(m, o.name_ar);
    assert.deepEqual(card.counts, { late: K.late, risk: K.risk, need: K.needsAttention }, o.id);
    assert.equal(card.numbers.find(x => x.key === 'need').label, 'يحتاج انتباهك');
    assert.equal(card.verdict.text, K.verdict.text);
    sumWorks += K.works; sumLate += K.late;
  }
  assert.equal(sumWorks, top.works); assert.equal(sumLate, top.late);
});

test('الأرقام مُثبتة للبذرة: القرارات الرسمية ليست حجم الطابور', async () => {
  const s = await boot();
  const K = kpisOf(ck(s, { orgId: null, brandId: null }));
  assert.equal(K.works, 38); assert.equal(K.noPlan, 1); assert.equal(K.coverage, 97);
  assert.deepEqual(K.decisionParts, { works: 1, plans: 1 });
  assert.equal(K.pendingDecisions, 2);
  assert.ok(K.needsAttention > K.pendingDecisions, 'الطابور أوسع من القرارات');
  const ro = kpisOf(ck(s, { orgId: null, brandId: null }, false));
  assert.deepEqual(ro.decisionParts, { works: 1, plans: 0 }, 'الخطة المقترحة قرار المالك وحده');
});

test('«قرارات معلّقة» تعريف واحد: قرار على منتج يُعدّ، وقرار على عمل منجز لا يُعدّ، والقائمة = الرقم', async () => {
  const seed = seedT1();
  seed.products.find(r => r.id === 'w_m_exec_late').orbit_decision = 'تسعير المنتج';
  seed.projects.find(r => r.id === 'w_m_done').orbit_decision = 'قرار قديم';
  const s = await boot(seed);
  for (const level of [{ orgId: null, brandId: null }, { orgId: 'org_m', brandId: null }]) {
    const m = ck(s, level);
    const K = kpisOf(m);
    assert.equal(K.decisionParts.works, 2, 'w_m_exec_ok + منتج، بلا المنجز');
    assert.equal(m.decisions.rows.length, K.decisionParts.works, 'قائمة «اليوم» = الرقم');
    assert.ok(!m.decisions.rows.some(r => r.id === 'w_m_done'));
    const L = applyLevel(s.full, level);
    const orbit = buildOrbit(s, { type: 'all', councilIds: L.councils.map(c => c.id) }, Date.parse(TODAY), null, { verdictOf: verdictFn(s, TODAY) });
    const obLive = orbit.decisions.filter(i => !isDone(i.raw)).length;
    const prodDec = m.decisions.rows.filter(r => s.full.products.some(p => p.id === r.id)).length;
    assert.equal(obLive + prodDec, K.decisionParts.works, 'المدار (حيّ) + المنتجات = المحدِّد');
    const board = rowsModel(s, parseScoped(level.orgId ? { f_o: level.orgId } : {}), { today: TODAY }).total;
    assert.equal(board.decisions, K.decisionParts.works, 'اللوحة = المحدِّد');
    /* غير المالك: قرارات الأعمال نفسها، والخطة للمالك وحده */
    const ro = kpisOf(ck(s, level, false));
    assert.equal(ro.decisionParts.works, K.decisionParts.works); assert.equal(ro.decisionParts.plans, 0);
  }
});
