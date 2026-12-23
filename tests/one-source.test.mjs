/* R1 «مصدر واحد للأرقام»: للمتجر والنطاق نفسيهما تعرض نظرة (قمرة القيادة) والطابور وكل المحافظ والمجالس واليوم
   والمنظورات العدد نفسه للأعمال والمتأخر والمعرّض. البذرة في fixtures/one-source-seed.mjs (يستعملها الفحص الطرفي أيضاً). */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {}, ses = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.sessionStorage = { getItem: k => ses[k] ?? null, setItem: (k, v) => { ses[k] = String(v); }, removeItem: k => { delete ses[k]; } };
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { Store } = await import('../js/store.js');
const { oneSourceSeed } = await import('./fixtures/one-source-seed.mjs');
const { parseScoped, setOrgResolver, setLiveCouncils } = await import('../js/filters.js');
const { buildCockpit } = await import('../js/cockpit-model.js');
const { rowsModel, boardModel } = await import('../js/board-model.js');
const { applyLevel, worksTitle } = await import('../js/level-model.js');
const { pfLens, lensContext } = await import('../js/lenses-model.js');
const { levelTally, verdictTally, worksInCouncils, worksAtLevel, verdictOf, verdictLabel, hasBaseline, LATE_NO_BASELINE, healthInputs } = await import('../js/health-model.js');
const { itemHealth, DELAY } = await import('../js/metrics.js');
const { pageDate, dualDate } = await import('../js/dates.js');

const TODAY = '2026-12-20';
async function boot(seed = oneSourceSeed(TODAY)) {
  for (const k of Object.keys(mem)) delete mem[k];
  mem.manzuma_wb_v4 = JSON.stringify(seed);
  const s = new Store(new LocalAdapter());
  s.adapter.logAudit = async (e) => e;
  await s.boot();
  setLiveCouncils(() => s.councils.map(c => c.id));
  setOrgResolver({ live: () => s.orgs.map(o => o.id), councils: (oid) => (s.councilsOfOrg?.(oid) || []).map(c => c.id) });
  return s;
}
const LEVELS = { 'القمة': { orgId: null, brandId: null }, 'منظومة': { orgId: 'org_m', brandId: null }, 'الأهلية': { orgId: 'org_a', brandId: null } };

test('القاعدة الواحدة: المتأخر بمرحلته الفائتة، والمعرّض بمعلم خلال 7 أيام، والمستقر على المسار', async () => {
  const s = await boot();
  const v = (id) => verdictOf(s, s.full.projects.concat(s.full.products).find(r => r.id === id), TODAY);
  assert.equal(v('w_m_exec_late'), DELAY.late);
  assert.equal(v('w_m_exec_risk'), DELAY.at_risk);
  assert.equal(v('w_m_exec_ok'), DELAY.on_track);
  /* الحقل health على العمل ليس عموداً في القاعدة ولا يُقرأ: الخطر من القاعدة وحدها */
  assert.equal(itemHealth(healthInputs({ hasPlan: false, phases: [{ end_date: '2026-12-22', is_milestone: true, status: 'not_started' }], today: TODAY })), DELAY.at_risk);
  assert.equal(itemHealth(healthInputs({ hasPlan: false, phases: [{ end_date: '2026-12-22', is_milestone: true, status: 'completed' }], today: TODAY })), DELAY.on_track);
  assert.equal(itemHealth(healthInputs({ hasPlan: false, phases: [{ end_date: '2027-02-22', is_milestone: true }], today: TODAY })), DELAY.on_track);
});

test('العدد نفسه في كل الصفحات لكل مستوى (أعمال · متأخر · معرّض)', async () => {
  const s = await boot();
  for (const [name, level] of Object.entries(LEVELS)) {
    const t = levelTally(s, { level, today: TODAY });
    const ck = buildCockpit(s.full, { level, today: TODAY, healthOf: r => verdictOf(s, r, TODAY) });
    const bd = rowsModel(s, parseScoped(level.orgId ? { f_o: level.orgId } : {}), { today: TODAY }).total;
    const bm = boardModel(s, parseScoped(level.orgId ? { f_o: level.orgId } : {}), 'line', TODAY).kpi;
    const L = applyLevel(s.full, level);
    const cn = verdictTally(s, worksInCouncils(s, L.councils.map(c => c.id)), TODAY);
    const lens = pfLens(s.full, { ctx: lensContext(s.full, { today: TODAY, councils: L.councils, restricted: !L.top, orgs: s.orgs,
      councilKinds: s.councilKinds, portfolioKinds: s.portfolioKinds, healthOf: r => verdictOf(s, r, TODAY) }) });
    const ln = Object.values(lens.total).reduce((a, c) => ({ n: a.n + c.n, late: a.late + c.health.late, at_risk: a.at_risk + c.health.at_risk }), { n: 0, late: 0, at_risk: 0 });
    /* يشمل عملاً موقوفاً في منظومة (يُعدّ عملاً، لا متأخراً) */
    const expect = name === 'القمة' ? { n: 37, late: 12, at_risk: 12 } : name === 'منظومة' ? { n: 10, late: 3, at_risk: 3 } : { n: 9, late: 3, at_risk: 3 };
    assert.deepEqual({ n: t.n, late: t.late, at_risk: t.at_risk }, expect, 'levelTally · ' + name);
    assert.deepEqual({ n: ck.works, late: ck.counts.late, at_risk: ck.counts.risk }, expect, 'نظرة · ' + name);
    assert.deepEqual({ n: bd.n, late: bd.late, at_risk: bd.at_risk }, expect, 'كل المحافظ (صفوف) · ' + name);
    assert.deepEqual({ n: bm.active, late: bm.late, at_risk: bm.at_risk }, expect, 'كل المحافظ (مصفوفة) · ' + name);
    assert.deepEqual({ n: cn.n, late: cn.late, at_risk: cn.at_risk }, expect, 'المجالس · ' + name);
    assert.deepEqual(ln, expect, 'المنظورات · ' + name);
    /* الطابور = needs.all من قمرة القيادة نفسها؛ صفوف «متأخر» فيه = عدد المتأخر */
    assert.equal(ck.needs.all.filter(n => n.type === 'late').length + ck.follow.all.filter(n => n.type === 'late').length, expect.late, 'الطابور · ' + name);
    assert.equal(worksAtLevel(s, level).length, expect.n);
  }
});

test('المنجز والمؤرشف خارج العدّ في كل الصفحات معاً', async () => {
  const seed = oneSourceSeed(TODAY);
  seed.products.find(r => r.id === 'w_m_exec_late').status = 'completed';
  seed.projects.find(r => r.id === 'w_m_founding_ok').status = 'archived';
  const s = await boot(seed);
  const level = LEVELS['القمة'];
  const t = levelTally(s, { level, today: TODAY });
  const ck = buildCockpit(s.full, { level, today: TODAY, healthOf: r => verdictOf(s, r, TODAY) });
  const bd = rowsModel(s, parseScoped({}), { today: TODAY }).total;
  assert.equal(t.n, 35);
  assert.deepEqual([ck.works, ck.counts.late], [t.n, t.late]);
  assert.deepEqual([bd.n, bd.late], [t.n, t.late]);
});

test('المؤرشف بأبيه (كيان أو مجلس أو محفظة أو مفهوم) خارج العدّ في كل الصفحات معاً', async () => {
  const at = { status: 'archived', archived_at: '2026-12-01T00:00:00Z' };
  const cases = { org: ['orgs', 'org_q', 28], council: ['councils', 'c_a_exec', 34], portfolio: ['portfolios', 'pf_a_exec', 34], concept: ['concepts', 'k_a_exec', 34] };
  for (const [what, [table, id, n]] of Object.entries(cases)) {
    const seed = oneSourceSeed(TODAY);
    const row = seed[table].find(r => r.id === id);
    assert.ok(row, id);
    Object.assign(row, at);
    const s = await boot(seed), level = LEVELS['القمة'], t = levelTally(s, { level, today: TODAY });
    const ck = buildCockpit(s.full, { level, today: TODAY, healthOf: r => verdictOf(s, r, TODAY) });
    const bd = rowsModel(s, parseScoped({}), { today: TODAY }).total;
    assert.equal(t.n, n, what);
    assert.deepEqual([bd.n, bd.late], [t.n, t.late], 'كل المحافظ · ' + what);
    assert.deepEqual([ck.works, ck.counts.late], [t.n, t.late], 'نظرة · ' + what);
  }
});

test('C1: العمل المغلق خارج العدّ في كل الصفحات معاً', async () => {
  const seed = oneSourceSeed(TODAY);
  seed.products.find(r => r.id === 'w_m_exec_late').closed_at = '2026-12-10T12:00:00+03:00';
  const s = await boot(seed);
  for (const [name, level] of Object.entries(LEVELS)) {
    const t = levelTally(s, { level, today: TODAY });
    const ck = buildCockpit(s.full, { level, today: TODAY, healthOf: r => verdictOf(s, r, TODAY) });
    const bd = rowsModel(s, parseScoped(level.orgId ? { f_o: level.orgId } : {}), { today: TODAY }).total;
    const bm = boardModel(s, parseScoped(level.orgId ? { f_o: level.orgId } : {}), 'line', TODAY).kpi;
    const L = applyLevel(s.full, level);
    const cn = verdictTally(s, worksInCouncils(s, L.councils.map(c => c.id)), TODAY);
    const lens = pfLens(s.full, { ctx: lensContext(s.full, { today: TODAY, councils: L.councils, restricted: !L.top, orgs: s.orgs,
      councilKinds: s.councilKinds, portfolioKinds: s.portfolioKinds, healthOf: r => verdictOf(s, r, TODAY) }) });
    const ln = Object.values(lens.total).reduce((a, c) => ({ n: a.n + c.n, late: a.late + c.health.late, at_risk: a.at_risk + c.health.at_risk }), { n: 0, late: 0, at_risk: 0 });
    const expect = { n: t.n, late: t.late, at_risk: t.at_risk };
    if (name !== 'الأهلية') assert.equal(t.n, name === 'القمة' ? 36 : 9, 'المغلق نقص واحداً · ' + name);
    assert.deepEqual({ n: ck.works, late: ck.counts.late, at_risk: ck.counts.risk }, expect, 'نظرة · ' + name);
    assert.deepEqual({ n: bd.n, late: bd.late, at_risk: bd.at_risk }, expect, 'كل المحافظ (صفوف) · ' + name);
    assert.deepEqual({ n: bm.active, late: bm.late, at_risk: bm.at_risk }, expect, 'كل المحافظ (مصفوفة) · ' + name);
    assert.deepEqual({ n: cn.n, late: cn.late, at_risk: cn.at_risk }, expect, 'المجالس · ' + name);
    assert.deepEqual(ln, expect, 'المنظورات · ' + name);
  }
});

test('وسم «متأخر (بلا خط أساس)» للمتأخر بلا خطة مربوطة ولا خطة معتمدة', async () => {
  const seed = oneSourceSeed(TODAY);
  delete seed.products.find(r => r.id === 'w_m_exec_late').plan_state;
  const s = await boot(seed);
  const raw = s.full.products.find(r => r.id === 'w_m_exec_late');
  assert.equal(hasBaseline(raw), false);
  assert.equal(verdictLabel(s, raw, TODAY), LATE_NO_BASELINE);
  const ok = s.full.products.find(r => r.id === 'w_c_exec_late');
  assert.equal(verdictLabel(s, ok, TODAY), 'متأخر');
});

test('العناوين والتاريخ الواحد', async () => {
  const s = await boot();
  assert.equal(worksTitle(s.full, LEVELS['القمة']), 'الأعمال');
  assert.equal(worksTitle(s.full, LEVELS['الأهلية']), 'الأعمال · الأهلية للأيتام');
  assert.equal(pageDate(TODAY), dualDate(TODAY));
  assert.match(pageDate(TODAY), /20 ديسمبر 2026/);
});

test('الخادم: delayBand/delayOfWork يرى قاعدة المعلم القريب (الموجز بلا verdict)', async () => {
  const { delayBand, delayOfWork, delayRollup } = await import('../js/metrics.js');
  const { toInitiative } = await import('../js/orbit-model.js');
  assert.equal(delayBand({ phasesSoon: true }), DELAY.at_risk);
  assert.equal(delayBand({ phasesSoon: true, phasesLate: true }), DELAY.late);
  assert.equal(delayBand({}), DELAY.noplan);
  /* R6: مراحل يدوية غير متأخرة ← «على المسار» لا «بلا خطة» */
  assert.equal(delayBand({ hasPhases: true }), DELAY.on_track);
  assert.equal(delayBand({ hasPhases: true, phasesLate: true }), DELAY.late);
  const now = Date.parse(TODAY + 'T09:00:00Z');
  const soon = toInitiative({ id: 'x', name: 'x', is_active: true }, { tb: 'projects', council: { id: 'c' }, phases: [{ end_date: '2026-12-22', is_milestone: true, status: 'not_started' }] }, now);
  assert.equal(soon.phasesSoon, true);
  assert.equal(delayOfWork(soon), DELAY.at_risk);
  assert.equal(delayRollup([soon]).atRisk, 1);
  /* الواجهة والخادم يتفقان على بذرة R1 (بلا verdict مقابل verdictOf) */
  const s = await boot();
  const { buildOrbit } = await import('../js/orbit-model.js');
  const srv = buildOrbit(s, { type: 'all' }, now).items, ui = buildOrbit(s, { type: 'all' }, now, null, { verdictOf: (r) => verdictOf(s, r, TODAY) }).items;
  /* R6: تكافؤ كامل بما فيه «بلا خطة» (المراحل اليدوية غير المتأخرة «على المسار» في الخادم أيضاً) */
  assert.deepEqual(delayRollup(srv), delayRollup(ui));
  assert.ok(delayRollup(srv).noPlan > 0 || delayRollup(srv).tracked > 0);
  assert.deepEqual(srv.map(i => [i.id, delayOfWork(i)]), ui.map(i => [i.id, delayOfWork(i)]), 'الحكم لكل عمل متطابق');
});

test('الصلاحية: بلا «المحافظ» لا أعمال في اليوم والمجالس كقمرة القيادة', async () => {
  const s = await boot();
  const access = { canSee: (k) => k !== 'portfolios' };
  const ck = buildCockpit(s.full, { level: LEVELS['القمة'], today: TODAY, access, healthOf: r => verdictOf(s, r, TODAY) });
  assert.equal(levelTally(s, { level: LEVELS['القمة'], access, today: TODAY }).n, ck.works);
  assert.equal(verdictTally(s, worksInCouncils(s, s.councils.map(c => c.id), { access }), TODAY).n, 0);
  const seeC = { canSee: () => true, canSeeCouncil: (cid) => cid.startsWith('c_m_') };
  assert.equal(levelTally(s, { access: seeC, today: TODAY }).n, 10);
  assert.equal(verdictTally(s, worksInCouncils(s, s.councils.map(c => c.id), { access: seeC }), TODAY).n, 10);
});

test('لقطة الأسبوع بمفتاح المستوى، والقمة على المفتاح القديم', async () => {
  const { weekSnapKey, WEEK_SNAP_KEY } = await import('../js/today-model.js');
  assert.equal(weekSnapKey(null), WEEK_SNAP_KEY);
  assert.equal(weekSnapKey({ orgId: null }), WEEK_SNAP_KEY);
  assert.notEqual(weekSnapKey({ orgId: 'org_a' }), WEEK_SNAP_KEY);
  assert.notEqual(weekSnapKey({ orgId: 'org_a', brandId: 'b' }), weekSnapKey({ orgId: 'org_a' }));
});

test('R6: تعريف خط الأساس الواحد (hasBaseline): خطة مربوطة أو plan_state = approved', () => {
  assert.equal(hasBaseline({ planner_project_id: 'p1' }), true);
  assert.equal(hasBaseline({ plan_state: 'approved' }), true);
  assert.equal(hasBaseline({ plan_state: 'proposed' }), false);
  assert.equal(hasBaseline({}), false);
  assert.equal(hasBaseline(null), false);
});

/* المؤرشف بأبيه: تعريف واحد (visible-works.js: archivedIn) للعدّ ولـ«يشمل المؤرشف» ولصفحة المجلس المؤرشف */
const { archivedWorksAt, worksTableRows, closedWorksAt } = await import('../js/components/works-table.js');
const { visibleWorks } = await import('../js/visible-works.js');
const archive = (s, table, id) => Object.assign(s.full[table].find(r => r.id === id), { status: 'archived', archived_at: '2026-12-01T00:00:00Z' });
const reboot = async (fn) => { const seed = oneSourceSeed(TODAY); fn({ full: seed }); return boot(seed); };

test('صفحة مجلس مؤرشف، أو في كيان مؤرشف، تعرض أعماله؛ وكل عدّ آخر يستثنيها', async () => {
  for (const [what, id, n, go] of [
    ['المجلس مؤرشف', 'c_m_exec', 4, s => archive(s, 'councils', 'c_m_exec')],
    ['كيانه مؤرشف', 'c_q_exec', 3, s => archive(s, 'orgs', 'org_q')]]) {
    const s = await reboot(go);
    assert.equal(worksInCouncils(s, [id], { openCouncil: id }).length, n, what + ': المعدود في صفحته');
    assert.equal(visibleWorks(s.full, null, { filter: false, openCouncil: id }).length >= n, true, what + ': قائمته');
    assert.equal(worksInCouncils(s, [id]).length, 0, what + ': عدّ الصفحات الأخرى');
    assert.equal(s.full.councils.some(c => c.id === id), true);
  }
  /* المفتوح مجلس واحد: مجلس مؤرشف آخر يبقى خارج العدّ، والعمل المؤرشف بنفسه كذلك */
  const s = await reboot(x => { archive(x, 'councils', 'c_m_exec'); archive(x, 'councils', 'c_m_founding'); archive(x, 'projects', 'w_m_exec_ok'); });
  assert.equal(worksInCouncils(s, ['c_m_exec', 'c_m_founding'], { openCouncil: 'c_m_exec' }).length, 3);
  assert.equal(s.full.councils.find(c => c.id === 'c_m_exec').status, 'archived', 'لا كتابة على البيانات');
});

test('«يشمل المؤرشف»: المؤرشف بكيانه أو مجلسه أو محفظته أو خطه يظهر فيها مرة واحدة ولا يغيب عن القائمتين', async () => {
  const ids = (xs) => xs.map(w => String(w.id)).sort();
  const all = ids(worksTableRows(await boot(), { f_o: '' }));
  for (const [t, id, live] of [['orgs', 'org_q', 28], ['councils', 'c_m_exec', 33], ['portfolios', 'pf_m_exec', 33], ['concepts', 'k_m_exec', 33], ['projects', 'w_m_exec_ok', 36]]) {
    const s = await reboot(x => archive(x, t, id));
    const L = ids(worksTableRows(s, { f_o: '' })), A = ids(archivedWorksAt(s, { f_o: '' }));
    assert.equal(L.length, live, t + ': الحية');
    assert.deepEqual([...L, ...A].sort(), all, t + ': الحية + المؤرشفة = الكل، بلا تكرار');
  }
  /* في مستوى الكيان: أعمال مجلسه المؤرشف تُسرد */
  const s = await reboot(x => archive(x, 'councils', 'c_m_exec'));
  assert.equal(archivedWorksAt(s, { f_o: 'org_m' }).length, 4);
  assert.equal(archivedWorksAt(s, { f_o: 'org_a' }).length, 0);
  /* المنجز في مجلس مؤرشف: في المؤرشفة وحدها لا في «المكتملة» أيضاً */
  const d = await reboot(x => { archive(x, 'councils', 'c_m_exec'); x.full.projects.find(r => r.id === 'w_m_exec_ok').closed_at = '2026-12-01T00:00:00Z'; });
  assert.equal(ids(archivedWorksAt(d, { f_o: '' })).filter(x => x === 'w_m_exec_ok').length, 1);
  assert.equal(closedWorksAt(d, { f_o: '' }).some(w => w.id === 'w_m_exec_ok'), false);
});
