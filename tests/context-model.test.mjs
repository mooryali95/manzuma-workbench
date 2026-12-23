/* R3 «شريط السياق»: periodRange (حدود الأرباع بتوقيت الرياض، 2027، الشهر، الدورة) والعدّ المفلتر بالفترة والوسوم:
   للسياق نفسه تعرض نظرة وكل المحافظ والمجالس واليوم والخطة العدد نفسه (المرشّح النشط = filters الصريحة). */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {}, ses = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.sessionStorage = { getItem: k => ses[k] ?? null, setItem: (k, v) => { ses[k] = String(v); }, removeItem: k => { delete ses[k]; } };
const { periodRange, currentPer, inPeriod } = await import('../js/dates.js');
const C = await import('../js/context-model.js');
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { Store } = await import('../js/store.js');
const { oneSourceSeed } = await import('./fixtures/one-source-seed.mjs');
const { parseScoped, setOrgResolver, setLiveCouncils, parseScopedContext, rememberContext } = await import('../js/filters.js');
const { buildCockpit } = await import('../js/cockpit-model.js');
const { rowsModel, boardModel } = await import('../js/board-model.js');
const { levelTally, verdictTally, worksInCouncils, worksAtLevel, verdictOf, contextFilter } = await import('../js/health-model.js');

const at = (iso) => Date.parse(iso);

test('periodRange: حدود الأرباع بتوقيت الرياض لا UTC', () => {
  /* 30 سبتمبر 23:59 بالرياض = 20:59 UTC ← الربع الثالث؛ بعد دقيقة ← الرابع */
  assert.equal(currentPer(at('2026-09-30T20:59:00Z')), 'q3');
  assert.equal(currentPer(at('2026-09-30T21:00:00Z')), 'q4');
  /* ليلة رأس السنة: 31 ديسمبر 21:00 UTC = 1 يناير بالرياض ← الربع الأول من 2027 */
  const r = periodRange('', at('2026-12-31T21:00:00Z'));
  assert.deepEqual(r, { key: 'q1', from: '2027-01-01', to: '2027-03-31', label: 'الربع الأول 2027' });
  assert.deepEqual(periodRange('', at('2026-12-20T09:00:00Z')), { key: 'q4', from: '2026-10-01', to: '2026-12-31', label: 'الربع الرابع 2026' });
  assert.deepEqual(periodRange('q2', at('2026-12-20T09:00:00Z')), { key: 'q2', from: '2026-04-01', to: '2026-06-30', label: 'الربع الثاني 2026' });
  assert.equal(periodRange('q1', at('2026-02-10T09:00:00Z')).to, '2026-03-31');
  assert.equal(periodRange('bogus', at('2026-05-10T09:00:00Z')).key, 'q2', 'غير المعروف ← الربع الحالي');
});
test('periodRange: 2027 والشهر والدورة', () => {
  const now = at('2026-12-20T09:00:00Z');
  assert.deepEqual(periodRange('y2027', now), { key: 'y2027', from: '2027-01-01', to: '2027-12-31', label: '2027' });
  assert.deepEqual(periodRange('m', now), { key: 'm', from: '2026-12-01', to: '2026-12-31', label: 'ديسمبر 2026' });
  assert.equal(periodRange('m', at('2028-02-15T09:00:00Z')).to, '2028-02-29', 'فبراير الكبيسة');
  const cycles = [{ id: 't1', from: '2026-07-01', to: '2027-06-30', label: 'دورة مجلس الخبرة (نشطة)' }];
  assert.deepEqual(periodRange('cycle:t1', now, { cycles }), { key: 'cycle:t1', from: '2026-07-01', to: '2027-06-30', label: 'دورة مجلس الخبرة (نشطة)' });
  assert.equal(periodRange('cycle:t1', now, { cycles: [{ id: 't1', from: '2026-07-01', to: null }] }).to, '9999-12-31', 'الدورة المفتوحة');
  assert.equal(periodRange('cycle:nope', now, { cycles }).key, 'q4', 'دورة غير موجودة ← الربع الحالي');
  assert.equal(inPeriod({ from: '2026-10-01', to: '2026-12-31' }, '2026-09-01', '2026-10-02'), true);
  assert.equal(inPeriod({ from: '2026-10-01', to: '2026-12-31' }, '2027-01-01'), false);
  assert.equal(inPeriod({ from: '2026-10-01', to: '2026-12-31' }, ''), null);
});
test('دورات المجالس من council_terms، وتختفي من الخيارات بلا بيانات', () => {
  const now = at('2026-12-20T09:00:00Z');
  assert.equal(C.periodOptions({}, now).some(o => o.cycle), false);
  const full = { councils: [{ id: 'c1', name_ar: 'مجلس الخبرة' }], council_terms: [{ id: 't1', council_id: 'c1', state: 'active', starts_on: '2026-07-01', ends_on: null }] };
  const o = C.periodOptions(full, now).find(x => x.cycle);
  assert.equal(o.id, 'cycle:t1');
  assert.match(o.label, /مجلس الخبرة/);
  assert.equal(C.ctxRange({ per: 'cycle:t1' }, full, now).from, '2026-07-01');
});
test('الرابط: مفاتيح جديدة فريدة، والملخص، وwithCtx', () => {
  assert.deepEqual(C.CTX_PARAMS, ['per', 'xk', 'xc', 'xs', 'xt']);
  for (const k of C.CTX_PARAMS) assert.ok(!['q', 'qt', 'bl', 'bk', 'bs', 'bh', 'bq'].includes(k) && !k.startsWith('f_'));
  const ctx = C.parseContext({ per: 'q4', xk: 'growth,bogus', xs: 'late', xt: 'project' });
  assert.deepEqual(ctx.tags, { k: ['growth'], c: [], s: ['late'], t: ['project'] });
  assert.equal(C.ctxSummary(ctx, {}, at('2026-12-20T09:00:00Z')), 'الربع الرابع 2026 · نمو · متأخر · مشروع');
  const now = at('2026-12-20T09:00:00Z');
  assert.equal(C.withCtx('#structure?fh=late&f_o=', { per: '', tags: { s: ['late'] } }, { now }), '#structure?fh=late&f_o=&per=&xs=late', 'الافتراضية تُكتب per= الفارغ لا بربعها');
  assert.equal(C.withCtx('#today?f_o=o', { per: 'q4', tags: {} }, { now }), '#today?f_o=o&per=', 'والربع الحالي صراحةً = الافتراضي');
  assert.deepEqual([C.hasContextParams({ per: '' }), C.hasContextParams({ xs: '' }), C.hasContextParams({})], [true, false, false], 'per= صريح');
  assert.equal(C.withCtx('#queue?f_o=&per=m', { per: 'y2027', tags: {} }), '#queue?f_o=&per=y2027');
  assert.equal(C.parseContext({ per: '2027' }).per, '', 'قيمة غير صالحة تُهمل');
});
test('السياق يرافق التنقل كالنطاق: الرابط أولاً ثم المحفوظ', () => {
  rememberContext({ per: '', tags: {} });
  assert.equal(parseScopedContext({}).restored, false);
  const r1 = parseScopedContext({ per: 'y2027', xs: 'late' });
  assert.equal(r1.ctx.per, 'y2027');
  const r2 = parseScopedContext({ f_o: 'org_m' });
  assert.equal(r2.restored, true);
  assert.deepEqual([r2.ctx.per, r2.ctx.tags.s], ['y2027', ['late']]);
  rememberContext({ per: '', tags: {} });
});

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

test('العدّ المفلتر: العدد نفسه في كل الصفحات للفترة والوسوم نفسها', async () => {
  const s = await boot();
  const top = { orgId: null, brandId: null };
  const cases = [
    { per: '', tags: {} },
    { per: 'y2027', tags: {} },
    { per: '', tags: { s: ['late'] } },
    { per: 'y2027', tags: { t: ['project'] } },
    { per: '', tags: { k: ['growth'] } },
    { per: 'm', tags: { s: ['at_risk', 'on_track'] } }
  ];
  const seen = new Set();
  try {
    for (const ctx of cases) {
      const explicit = levelTally(s, { level: top, today: TODAY, per: ctx.per, tags: ctx.tags });
      C.setActiveFilter(contextFilter(s, ctx, TODAY));
      const t = levelTally(s, { level: top, today: TODAY });
      const ck = buildCockpit(s.full, { level: top, today: TODAY, healthOf: r => verdictOf(s, r, TODAY) });
      const bd = rowsModel(s, parseScoped({ f_o: '' }), { today: TODAY }).total;
      const bm = boardModel(s, parseScoped({ f_o: '' }), 'line', TODAY).kpi;
      const cn = verdictTally(s, worksInCouncils(s, s.councils.map(c => c.id)), TODAY);
      const exp = { n: explicit.n, late: explicit.late, at_risk: explicit.at_risk };
      const label = JSON.stringify(ctx);
      assert.deepEqual({ n: t.n, late: t.late, at_risk: t.at_risk }, exp, 'نشط = صريح · ' + label);
      assert.deepEqual({ n: ck.works, late: ck.counts.late, at_risk: ck.counts.risk }, exp, 'نظرة · ' + label);
      assert.deepEqual({ n: bd.n, late: bd.late, at_risk: bd.at_risk }, exp, 'كل المحافظ · ' + label);
      assert.deepEqual({ n: bm.active, late: bm.late, at_risk: bm.at_risk }, exp, 'المصفوفة · ' + label);
      assert.deepEqual({ n: cn.n, late: cn.late, at_risk: cn.at_risk }, exp, 'المجالس · ' + label);
      if (ctx.tags.s) assert.equal(exp.n, ctx.tags.s.reduce((a, v) => a + explicit[v], 0), 'الحالة تحصر بالحكم');
      seen.add(exp.n);
    }
  } finally { C.setActiveFilter(null); }
  assert.ok(seen.size >= 3, 'السياقات المختلفة تعطي أعداداً مختلفة: ' + [...seen]);
  /* بلا سياق نشط يعود العدّ الكامل (R1) */
  assert.equal(worksAtLevel(s, top).length, 37);
});
test('الفترة: بلا تواريخ يبقى العمل، والمتأخر المفتوح يُحمل، والمستقبلي خارج الربع', async () => {
  const full = { project_phases: [
    { item_id: 'a', start_date: '2027-02-01', end_date: '2027-03-01' },
    { item_id: 'b', start_date: '2026-06-01', end_date: '2026-08-01' },
    { item_id: 'c', start_date: '2026-11-01', end_date: '2027-02-01' }] };
  const q4 = { from: '2026-10-01', to: '2026-12-31' };
  assert.equal(C.workInPeriod(full, { id: 'a' }, q4, TODAY), false, 'المستقبلي');
  assert.equal(C.workInPeriod(full, { id: 'b' }, q4, TODAY), true, 'متأخر مفتوح يُحمل');
  assert.equal(C.workInPeriod(full, { id: 'c' }, q4, TODAY), true, 'يتقاطع');
  assert.equal(C.workInPeriod(full, { id: 'z' }, q4, TODAY), true, 'بلا تواريخ');
  assert.equal(C.taskInPeriod({ due_date: '2027-05-01' }, q4, TODAY), false);
  assert.equal(C.taskInPeriod({ due_date: '2026-12-01', done: false }, { from: '2027-01-01', to: '2027-12-31' }, TODAY), true);
});

test('الاتجاه (الأسهم والأختام) على السياق الافتراضي وحده', () => {
  const now = at('2026-12-20T09:00:00Z');
  assert.equal(C.isDefaultCtx(null, now), true);
  assert.equal(C.isDefaultCtx({ per: '', tags: {} }, now), true);
  assert.equal(C.isDefaultCtx({ per: 'q4', tags: { s: [] } }, now), true, 'الربع الحالي صراحةً = الافتراضي');
  assert.equal(C.isDefaultCtx({ per: 'y2027', tags: {} }, now), false);
  assert.equal(C.isDefaultCtx({ per: '', tags: { s: ['late'] } }, now), false);
});
test('الحمل إلى الفترة: المتأخر المفتوح وحده، والمنجز المنتهي قبلها خارجها', () => {
  const full = { project_phases: [{ item_id: 'b', start_date: '2026-06-01', end_date: '2026-08-01' }] };
  const q4 = { from: '2026-10-01', to: '2026-12-31' };
  assert.equal(C.workInPeriod(full, { id: 'b', status: 'active' }, q4, '2026-12-20'), true);
  assert.equal(C.workInPeriod(full, { id: 'b', status: 'completed' }, q4, '2026-12-20'), false);
  assert.equal(C.workInPeriod(full, { id: 'b', status: 'done' }, q4, '2026-12-20'), false);
});
test('الروابط القديمة f_k/f_s تُنقل إلى xt/xs', () => {
  assert.equal(C.migrateLegacyTags({ f_o: '' }), null);
  assert.deepEqual(C.migrateLegacyTags({ f_o: '', f_k: 'project', f_s: 'late,plan,noplan', xs: 'late' }), { f_o: '', xt: 'project', xs: 'late,on_track,at_risk' });
});
test('R6: f_c على #board يُنقل إلى وسم المجلس xc ببقية السياق', () => {
  assert.equal(C.migrateBoardCouncil({ f_o: 'o1' }), null, 'بلا f_c لا شيء');
  /* f_c=X يحلّ محل وسم المجلس السابق، والفترة والوسوم الأخرى من المحفوظ إن خلا الرابط منها */
  assert.deepEqual(C.migrateBoardCouncil({ f_o: 'o1', f_c: 'c1' }, { per: '2027-Q1', tags: { c: ['c9'], t: ['project'] } }),
    { params: { f_o: 'o1', per: '2027-Q1', xc: 'c1', xt: 'project' }, ctx: { per: '2027-Q1', tags: { c: ['c1'], t: ['project'] } } });
  /* سياق صريح في الرابط يغلب المحفوظ */
  assert.deepEqual(C.migrateBoardCouncil({ f_c: 'c1,c2', xs: 'late' }, { per: '', tags: { t: ['project'] } }).params, { xc: 'c1,c2', xs: 'late' });
  /* f_c= الفارغ («كل المجالس» صراحة) يُسقط وسم المجلس ويبقي غيره */
  assert.deepEqual(C.migrateBoardCouncil({ f_c: '' }, { per: '', tags: { c: ['c9'], s: ['late'] } }).params, { xs: 'late' });
  /* f_k/f_s وحدهما في migrateLegacyTags؛ f_c لا يمسه */
  assert.equal(C.migrateLegacyTags({ f_c: 'c1' }), null);
});
