/* قوائم الكيان والكيانات: رابط كل رقم بنطاقه، والمنجز المرتبط بشارته، والفلتر النشط لا يختفي مقبضه — node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {}, ses = {};
globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.sessionStorage = { getItem: k => ses[k] ?? null, setItem: (k, v) => { ses[k] = String(v); }, removeItem: k => { delete ses[k]; } };
globalThis.location = { hash: '' }; globalThis.history = { state: null, replaceState() {} };
const { LocalAdapter } = await import('../js/data/local-adapter.js');
const { Store } = await import('../js/store.js');
const { oneSourceSeed } = await import('./fixtures/one-source-seed.mjs');
const { riyadhToday } = await import('../js/dates.js');
const { boardContext } = await import('../js/components/board-context.js');
const { portfolioGroups } = await import('../js/portfolio-list-model.js');
const { portfolioListHtml } = await import('../js/components/portfolio-list.js');
const { councilListHtml } = await import('../js/components/council-list.js');
const { brandPageHtml } = await import('../js/components/brand-gallery.js');
const { mountCouncilMore } = await import('../js/components/council-more.js');
const { worksAtLevel } = await import('../js/health-model.js');
const { migrateBoardCouncil } = await import('../js/context-model.js');
const { parseScoped, rawMatcher } = await import('../js/filters.js');
const { buildOrbit } = await import('../js/orbit-model.js');

const TODAY = riyadhToday();
async function boot(edit = () => {}) {
  for (const o of [mem, ses]) for (const k of Object.keys(o)) delete o[k];
  const f = oneSourceSeed(TODAY); edit(f);
  mem.manzuma_wb_v4 = JSON.stringify(f);
  const s = new Store(new LocalAdapter());
  s.adapter.logAudit = async (e) => e;
  await s.boot();
  return s;
}
const work = (f, id) => ['products', 'initiatives', 'projects'].flatMap(t => f[t] || []).find(x => x.id === id);
const at = (hash) => { globalThis.location.hash = hash; };
const paramsOf = (h) => Object.fromEntries(new URLSearchParams(h.split('?')[1]));

test('«المحافظ» بمجلس مختار (f_c): «الأعمال ←» و«المخاطر ←» يحملانه، والعدد = القائمة', async () => {
  const s = await boot(), level = { orgId: 'org_m', brandId: null }, cs = new Set(['c_m_exec']);
  const B = boardContext(s, { level, councils: s.councils.filter(c => cs.has(c.id)) });
  const M = portfolioGroups(B.ctx, { orgId: 'org_m', level, cs });
  assert.deepEqual(M.at, { f_c: 'c_m_exec' });
  const html = portfolioListHtml(s, M, { orgId: 'org_m', canFinance: true });
  for (const v of ['board', 'risks']) assert.match(html, new RegExp(`href="#${v}\\?f_o=org_m&amp;f_c=c_m_exec"`), v);
  /* f_c على «الأعمال» وسم المجلس في شريط السياق */
  assert.equal(worksAtLevel(s, level, null, migrateBoardCouncil({ f_o: 'org_m', f_c: 'c_m_exec' }).ctx).length, M.total);
  /* والمحفظة المختارة تغلب مجلسها */
  assert.deepEqual(portfolioGroups(B.ctx, { orgId: 'org_m', level, cs, pfs: new Set(['pf_m_exec']) }).at, { f_pf: 'pf_m_exec' });
});

test('العمل المرتبط المنجز بشارة «مكتمل» لا بحكم جارٍ، والمفتوح بحكمه', async () => {
  const chip = async (edit) => {
    const s = await boot(edit), level = { orgId: 'org_m', brandId: null };
    const h = portfolioListHtml(s, portfolioGroups(boardContext(s, { level }).ctx, { orgId: 'org_m', level }), { orgId: 'org_m' });
    return /<li class="pl-work linked" data-work="w_a_exec_ok">[\s\S]*?<\/li>/.exec(h)?.[0] || '';
  };
  assert.match(await chip(), /class="ln-h-chip"/);
  const closed = await chip(f => { Object.assign(work(f, 'w_a_exec_ok'), { closed_at: '2026-12-01T00:00:00Z', status: 'completed' }); });
  assert.match(closed, /data-close-chip="closed(_pending)?"/); assert.doesNotMatch(closed, /ln-h-chip/);
  assert.match(await chip(f => { work(f, 'w_a_exec_ok').status = 'completed'; }), /data-close-chip="completed">مكتمل</);
  assert.match(await chip(f => { work(f, 'w_a_exec_ok').status = 'cancelled'; }), /data-close-chip="cancelled">ملغى</);
});

test('«أعمال بمهام حرجة متأخرة»: الرقم = قائمة المدار من رابطه، ببراند وبمجالس مختارة وبلا نطاق', async () => {
  const s = await boot(f => {
    f.brands.push({ id: 'b1', name: 'براند', org_id: 'org_m', is_active: true });
    for (const id of ['w_c_exec_ok', 'w_m_exec_ok', 'w_a_exec_ok']) work(f, id).planner_project_id = 'pl_' + id;
    work(f, 'w_c_exec_ok').brand_id = 'b1';
  });
  /* مهمتان حرجتان في عمل واحد: القائمة تسرد عملاً، فالرقم عمل */
  s.planSignals = new Map([['pl_w_c_exec_ok', { criticalLate: 2 }], ['pl_w_m_exec_ok', { criticalLate: 1 }], ['pl_w_a_exec_ok', { criticalLate: 1 }]]);
  s.loadPlanSignals = async () => false;
  const run = (level, ids) => {
    const host = { innerHTML: '', querySelectorAll: () => [], isConnected: false };
    mountCouncilMore(host, s, {}, { councils: ids ? s.councils.filter(c => ids.includes(c.id)) : boardContext(s, { level }).councils, picked: !!ids, level });
    const m = /<a class="kpi danger" href="(#orbit[^"]+)"><div class="kpi-label">أعمال بمهام حرجة متأخرة<\/div><div class="kpi-value tnum">(\d+)</.exec(host.innerHTML);
    assert.ok(m, 'البلاطة رابط');
    const p = paramsOf(m[1].replace(/&amp;/g, '&')), keep = rawMatcher(s, parseScoped(p));
    assert.equal(p.ff, 'critical');
    return { p, n: Number(m[2]), list: buildOrbit(s, { type: 'all' }, Date.now(), keep && ((i) => keep(i.raw || i))).items.filter(i => i.criticalLate > 0).length };
  };
  for (const [level, ids, n, extra] of [[{ orgId: null, brandId: null }, null, 3, {}], [{ orgId: null, brandId: 'b1' }, null, 1, { f_b: 'b1' }],
    [{ orgId: null, brandId: null }, ['c_c_exec', 'c_m_exec'], 2, { f_c: 'c_m_exec,c_c_exec' }]]) {
    const r = run(level, ids);
    assert.deepEqual([r.n, r.list], [n, n], JSON.stringify(level) + ids);
    for (const [k, v] of Object.entries(extra)) assert.deepEqual(r.p[k].split(',').sort(), v.split(',').sort());
  }
});

test('فلتر نشط على مجلس واحد: اللوحة باقية ليُرى ويُلغى، وبلا فلتر لا لوحة لمجلس واحد', async () => {
  const s = await boot(f => { f.councils = f.councils.filter(c => c.org_id !== 'org_a' || c.id === 'c_a_exec'); });
  const html = (q) => { at('#org?o=org_a&f_o=org_a&tab=councils' + q); return councilListHtml(s, { orgId: 'org_a', params: {} }); };
  assert.doesNotMatch(html(''), /id="cn-filters"/);
  for (const q of ['&fq=zzz', '&fs_cs=late,complete']) assert.match(html(q), /id="cn-filters"/, q);
  assert.match(html('&fq=zzz'), /لا مجالس تطابق الفلاتر\./);
  html('');
});

test('بحث البراندات في الكيان بلا نتيجة: «لا براندات تطابق البحث.» لا «لا براندات لهذا الكيان.»', async () => {
  const s = await boot(f => { f.brands.push({ id: 'b1', name: 'براند', org_id: 'org_m', is_active: true }); });
  const html = (org, q) => { at(`#org?o=${org}&f_o=${org}&tab=brands${q}`); return brandPageHtml(s, { orgId: org }); };
  assert.match(html('org_m', '&fq=zzz'), /لا براندات تطابق البحث\./); assert.doesNotMatch(html('org_m', '&fq=zzz'), /لا براندات لهذا الكيان/);
  assert.match(html('org_q', ''), /لا براندات لهذا الكيان\./);
});
