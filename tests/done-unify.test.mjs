/* D1 «المكتمل واحد في كل مكان»: تعريف المنجز الواحد (health-model.isDone = مغلق رسمياً أو حالته منجزة)،
   والعدد نفسه في نظرة وكل المحافظ (صفوف ومصفوفة) والمنظورات وبيت المحفظة لبذرة فيها مغلق ومكتمل،
   وحاجة «أغلقه رسمياً» وفعل «أغلق الكل» الجماعي بخطته و«تراجعه». */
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
const { applyLevel } = await import('../js/level-model.js');
const { pfLens, lensContext } = await import('../js/lenses-model.js');
const { portfolioHome } = await import('../js/portfolio-home-model.js');
const { levelTally, verdictOf, isDone, needsFormalClose, countedWork } = await import('../js/health-model.js');
const { bulkPlan, undoPlan, isSelectable, BULK } = await import('../js/queue-model.js');
const { splitClosed } = await import('../js/close-model.js');

const TODAY = '2026-12-20';
const CLOSED = 'w_m_founding_late', COMPLETED = 'w_m_founding_risk';

function seedD1() {
  const seed = oneSourceSeed(TODAY);
  const all = [...seed.projects, ...seed.products];
  all.find(r => r.id === CLOSED).closed_at = '2026-12-10T12:00:00+03:00';
  all.find(r => r.id === COMPLETED).status = 'completed';
  return seed;
}
async function boot(seed) {
  for (const k of Object.keys(mem)) delete mem[k];
  mem.manzuma_wb_v4 = JSON.stringify(seed);
  const s = new Store(new LocalAdapter());
  s.adapter.logAudit = async (e) => e;
  await s.boot();
  setLiveCouncils(() => s.councils.map(c => c.id));
  setOrgResolver({ live: () => s.orgs.map(o => o.id), councils: (oid) => (s.councilsOfOrg?.(oid) || []).map(c => c.id) });
  return s;
}

test('isDone: المغلق أو المكتمل بالحالة؛ المفتوح والموقوف ليسا منجزين', () => {
  assert.equal(isDone({ id: 1, closed_at: '2026-12-01' }), true);
  assert.equal(isDone({ id: 1, status: 'completed' }), true);
  assert.equal(isDone({ id: 1, status: 'COMPLETED' }), true);
  assert.equal(isDone({ id: 1, status: 'active' }), false);
  assert.equal(isDone({ id: 1, status: 'paused' }), false);
  assert.equal(isDone(null), false);
  assert.equal(countedWork({ id: 1, status: 'completed' }), false);
  assert.equal(needsFormalClose({ id: 1, status: 'completed' }), true);
  assert.equal(needsFormalClose({ id: 1, status: 'completed', closed_at: 'x' }), false);
  assert.equal(needsFormalClose({ id: 1, status: 'active' }), false);
  const { open, closed } = splitClosed([{ id: 'a' }, { id: 'b', status: 'completed' }, { id: 'c', closed_at: '2026-01-01' }], isDone);
  assert.deepEqual(open.map(r => r.id), ['a']);
  assert.deepEqual(closed.map(r => r.id).sort(), ['b', 'c']);
});

test('العدد نفسه في كل الصفحات مع مغلق ومكتمل (نظرة · كل المحافظ · المصفوفة · المنظورات · بيت المحفظة)', async () => {
  const s = await boot(seedD1());
  const LEVELS = { 'القمة': { orgId: null, brandId: null }, 'منظومة': { orgId: 'org_m', brandId: null } };
  for (const [name, level] of Object.entries(LEVELS)) {
    const t = levelTally(s, { level, today: TODAY });
    assert.equal(t.n, name === 'القمة' ? 35 : 8, 'نقص اثنان (المغلق والمكتمل) · ' + name);
    const expect = { n: t.n, late: t.late, at_risk: t.at_risk };
    const ck = buildCockpit(s.full, { level, today: TODAY, healthOf: r => verdictOf(s, r, TODAY) });
    const P = parseScoped(level.orgId ? { f_o: level.orgId } : {});
    const bd = rowsModel(s, P, { today: TODAY }).total;
    const bm = boardModel(s, P, 'line', TODAY).kpi;
    const L = applyLevel(s.full, level);
    const lens = pfLens(s.full, { ctx: lensContext(s.full, { today: TODAY, councils: L.councils, restricted: !L.top, orgs: s.orgs,
      councilKinds: s.councilKinds, portfolioKinds: s.portfolioKinds, healthOf: r => verdictOf(s, r, TODAY) }) });
    const ln = Object.values(lens.total).reduce((a, c) => ({ n: a.n + c.n, late: a.late + c.health.late, at_risk: a.at_risk + c.health.at_risk }), { n: 0, late: 0, at_risk: 0 });
    assert.deepEqual({ n: ck.works, late: ck.counts.late, at_risk: ck.counts.risk }, expect, 'نظرة · ' + name);
    assert.deepEqual({ n: bd.n, late: bd.late, at_risk: bd.at_risk }, expect, 'كل المحافظ · ' + name);
    assert.deepEqual({ n: bm.active, late: bm.late, at_risk: bm.at_risk }, expect, 'المصفوفة · ' + name);
    assert.deepEqual(ln, expect, 'المنظورات · ' + name);
  }
  const ph = portfolioHome(s, 'pf_m_founding', { today: TODAY });
  assert.equal(ph.kpis.active, 1, 'بيت المحفظة: المستقر وحده نشط');
  assert.deepEqual(ph.closed.map(r => r.id).sort(), [CLOSED, COMPLETED].sort(), '«المكتملة (n)» تضم النوعين');
  assert.ok(!ph.items.some(i => i.id === CLOSED || i.id === COMPLETED));
});

test('قمرة القيادة: «أغلقه رسمياً» للمكتمل بلا closed_at وحده، و«للمتابعة» لمن لا يُغلق', async () => {
  const s = await boot(seedD1());
  const base = { today: TODAY, owner: true, healthOf: r => verdictOf(s, r, TODAY), closeOf: () => 'open' };
  const m = buildCockpit(s.full, base);
  const cf = m.needs.all.filter(n => n.type === 'close_formal');
  assert.deepEqual(cf.map(n => n.ref), [COMPLETED]);
  assert.equal(cf[0].label, 'أغلقه رسمياً');
  assert.equal(cf[0].tb, 'projects');
  assert.match(cf[0].href, /act=close/);
  const ro = buildCockpit(s.full, { ...base, closeCan: () => false });
  assert.ok(!ro.needs.all.some(n => n.type === 'close_formal'));
  assert.ok(ro.follow.all.some(n => n.type === 'close_formal'));
});

test('«أغلق الكل»: خطة بلا مخطِّط، تسقط ما أُغلق، و«تراجع» يعيد فتحه', () => {
  const full = { projects: [{ id: 'a', name: 'أ', status: 'completed' }, { id: 'b', name: 'ب', status: 'completed', closed_at: 'x' }],
    initiatives: [{ id: 'i', name: 'م', status: 'completed' }] };
  const rows = [{ type: 'close_formal', ref: 'a', tb: 'projects', key: 'k1' }, { type: 'close_formal', ref: 'b', tb: 'projects', key: 'k2' },
    { type: 'close_formal', ref: 'i', tb: 'initiatives', key: 'k3' }, { type: 'close_formal', ref: 'a', tb: 'projects', key: 'k1' }];
  assert.ok(BULK.close_formal);
  assert.equal(isSelectable(rows[0], { close: true }), true);
  assert.equal(isSelectable(rows[0], {}), false);
  assert.equal(isSelectable({ ...rows[0], follow: true }, { close: true }), false);
  const plan = bulkPlan(full, rows, { today: TODAY, closeBy: 'owner@local' });
  assert.deepEqual(plan.ops.map(o => `${o.table}:${o.id}`), ['projects:a', 'initiatives:i']);
  assert.equal(plan.ops[0].patch.close_sync, 'local');
  assert.equal(plan.ops[0].patch.closed_by, 'owner@local');
  assert.equal(plan.ops[0].patch.closed_at, `${TODAY}T12:00:00+03:00`);
  assert.ok(plan.ops.every(o => o.op === 'closeFormal'));
  assert.match(plan.summary, /يُغلق رسمياً عملان/);
  assert.match(plan.items[0].head, /لا كتابة في المخطِّط/);
  const steps = undoPlan(plan.ops.map(o => ({ op: o.op, table: o.table, id: o.id })));
  assert.deepEqual(steps, [{ undo: 'reopen', table: 'initiatives', id: 'i' }, { undo: 'reopen', table: 'projects', id: 'a' }]);
});

test('الملغى: خارج العدّ، وفي القسم المطوي «ملغى» محايداً بلا «لم يُغلق رسمياً»، والعنوان «المكتملة والملغاة»', async () => {
  globalThis.document ??= undefined;
  const { closedSectionHtml, isCancelled } = await import('../js/components/close-work.js');
  const c = { id: 'x', name: 'ملغى', status: 'cancelled' };
  assert.equal(isDone(c), true); assert.equal(countedWork(c), false); assert.equal(isCancelled(c), true);
  const html = closedSectionHtml({}, [c, { id: 'y', name: 'مكتمل', status: 'completed' }]);
  assert.match(html, /data-close-chip="cancelled">ملغى/);
  assert.equal((html.match(/data-closed-informal/g) || []).length, 1, 'السطر للمكتمل وحده');
  assert.match(html, /المكتملة والملغاة/);
  assert.match(html, /data-n="2"/);
  assert.doesNotMatch(closedSectionHtml({}, [{ id: 'y', name: 'م', status: 'completed' }]), /الملغاة/);
});
