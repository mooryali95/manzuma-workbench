/**
 * tests/e2e/work-level.e2e.mjs  (P1b، ما بعد المراجعة: مصدر واحد للمستوى، وكتابة لا تتخطى الوضع)
 *  scope-1/2  «＋ إضافة» من صفحة عمل أو مفهوم أو محفظة: من موطن الصفحة وحده (كيان ومجلس)، والمحفظة المجهولة فارغة إلزامية، ولا براند من خارجه
 *  scope-3    الصفحة تُرسم من مجلسها في كل رسم، وفلتر مجلس محفوظ لا يخفي العمل بعد نقر تبويب
 *  scope-4/5/8 المستوى لكل تبويب متصفح: رابط في تبويب آخر أو إقلاع من «الإدارة» لا يغيّره ولا المحفوظ، والرجوع يُبقي آخر اختيار
 *  scope-6/7  من بيت المحفظة: داخل المستوى يبقى والمحفظة فلتر، وخارجه ينتقل إلى كيانها بتنبيه (التبويبات ورابطا الصفحة)
 *  معاً       المستوى والسياق (الفترة والوسوم): فتح عمل ثم الرجوع يُبقيهما، ورابط بسياق في تبويب آخر لا يغيّرهما ولا المحفوظ،
 *             ووسم مجلس لا يخفي صفحة عمل ولا يصفّيها، والرجوع إلى بيت محفظة بآخر سياق ومستوى
 *  write-*    «تراجع» الإضافة يزيل براندها وحده، وقرار أمر التغيير في «القيادة»، ولا كتابة في المخطِّط بعد تبدّل الوضع، وقرار MI على أي عمل
 *   node tests/e2e/work-level.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
const ROOT = normalize(join(import.meta.dirname, '..', '..'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const p = normalize(join(ROOT, path.endsWith('/') ? path + 'index.html' : path));
  if (p !== ROOT && !p.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
  try {
    let body = await readFile(p);
    if (path === '/config.js') body = String(body).replace(/BACKEND\s*=\s*'supabase'/, "BACKEND = 'local'");
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const O = (id, name, so) => ({ id, name_ar: name, kind: 'company', sort_order: so, is_active: true });
const C = (id, name, so, org) => ({ id, name_ar: name, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id: org });
const P = (id, name, so, council) => ({ id, key: id, name_ar: name, color: '#8B6914', bg_color: '#FBF5E4', sort_order: so, council_id: council, kind: 'growth' });
const K = (id, name, pf, council) => ({ id, name, entity_type: 'مفهوم', portfolio_id: pf, council_id: council, is_active: true });
const W = (id, name, k, x = {}) => ({ id, name, entity_type: 'مشروع', parent_id: k, is_active: true, status: 'active', ...x });
const mi = (id, title, entity, item) => ({ id, title, started_at: '2026-12-01T09:00:00Z', duration_min: 30, state: 'imported', entity_key: entity, council_id: null, item_id: item, summary: 'ملخص',
  decisions: [{ text: 'قرار ' + title }], actions: [], applied: {} });
const FIXTURE = {
  orgs: [O('org_m', 'منظومة الخبرة', 1), O('org_c', 'CMO', 2), O('org_e', 'كيان بلا أعمال', 3)],
  councils: [C('council_m', 'المجلس التنفيذي', 1, 'org_m'), C('council_m2', 'مجلس الأمناء', 2, 'org_m'), C('council_c', 'المجلس التأسيسي', 3, 'org_c'), C('council_e', 'مجلس فارغ', 4, 'org_e')],
  portfolios: [P('pf_m1', 'محفظة النمو', 1, 'council_m'), P('pf_m3', 'محفظة الرؤية', 3, 'council_m2'), P('pf_c', 'محفظة CMO', 4, 'council_c')],
  brands: [{ id: 'br_c', name: 'ملكة', org_id: 'org_c', portfolio_id: 'pf_c', is_active: true, sort_order: 1 }],
  concepts: [K('k_m', 'مفهوم الخبرة', 'pf_m1', 'council_m'), K('k_c', 'مفهوم المكتب', 'pf_c', 'council_c'), K('k_free', 'مفهوم بلا محفظة', null, 'council_m')],
  products: [], initiatives: [],
  projects: [W('w_m', 'مشروع خبرة', 'k_m', { planner_project_id: 'plan_1' }), W('w_c', 'مشروع المكتب', 'k_c', { brand_id: 'br_c' })],
  project_phases: [], entities: [], tasks: [], decisions: [], item_links: [],
  fin_links: [{ item_id: 'w_m', status: 'linked', ruya_project_id: 'rp1' }],
  ruya_change_orders: [{ id: 'co1', item_id: 'w_m', description: 'تمديد التسليم', change_type: 'schedule', duration_impact: 10, status: 'proposed', created_at: '2026-12-01T09:00:00Z', as_of: '2026-12-20T09:00:00Z' }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }], workshops: [], mi_feed: [],
  mi_meetings: [mi('mi_e', 'اجتماع بلا أعمال', 'org_e', 'w_m'), mi('mi_e2', 'اجتماع بلا ربط', 'org_e', null), mi('mi_c', 'اجتماع المكتب', 'org_c', null)]
};
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const check = (cond, msg, detail = '') => { if (cond) console.log(`  ✓ ${msg}`); else fail(msg + (detail ? ` — ${detail}` : '')); return !!cond; };
const short = (s, n = 220) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const SHOTS = process.env.SHOTS || '';
const shot = (page, name) => SHOTS ? page.screenshot({ path: `${SHOTS}/wl-${name}-${page.viewportSize().width}.png` }) : null;
const wait = (page, ms = 500) => page.waitForTimeout(ms);
const hashOf = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const saved = (page) => page.evaluate(() => (JSON.parse(localStorage.getItem('mi_scope') || '{}').o || []).join());
const current = (page) => page.locator('#level-bar .lv-crumb[aria-current]').innerText().then(s => s.trim(), () => '');
const toasts = (page) => page.$$eval('.toast', xs => xs.map(x => x.textContent).join(' | ')).catch(() => '');
const clearToasts = (page) => page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
const rootText = (page) => page.locator('#app-root').innerText().catch(() => '');
const val = (page, n) => page.locator(`#modal-body [data-name="${n}"]`).inputValue().catch(() => '?');
const tab = (page, key) => page.locator(`.main-nav [data-nav="${key}"]`).first();
async function go(page, h) { await page.evaluate(x => { location.hash = x; }, h); await wait(page, 550); }
async function closeAll(page) {
  for (let i = 0; i < 5; i++) {
    if (!(await page.locator('.modal[data-open="true"], .os-sheet').count())) return;
    const c = page.locator('.modal[data-open="true"] #modal-cancel');
    if (await c.count() && await c.isVisible()) await c.click(); else await page.keyboard.press('Escape');
    await wait(page, 200);
  }
}
async function open(browser, vp, hash, { m = 'ops', mem = '', ctx = null, planner = false } = {}) {
  const own = !ctx;
  if (own) {
    ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', ...(vp.width === 390 ? { hasTouch: true } : {}) });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(([f, md, mm]) => {
      if (localStorage.getItem('e2e_seeded')) return;
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', md);
      if (mm) localStorage.setItem('mi_scope', JSON.stringify({ o: [mm] }));
      localStorage.setItem('e2e_seeded', '1');
    }, [FIXTURE, m, mem]);
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page._errs = [];
  page.on('pageerror', e => page._errs.push(e.message));
  await page.goto(`${base}/index.html${hash}`);
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForSelector('#level-bar .lv-crumb', { timeout: 6000 }).catch(() => {});
  if (planner) await page.evaluate(async () => {   /* مخطِّط مزيّف يعدّ الكتابات */
    const { LocalAdapter } = await import('./js/data/local-adapter.js');
    window.__saves = 0;
    const tasks = [{ id: 't1', name: 'مهمة مفتوحة', level: 0, duration: 3, percent: 0, milestone: false, deps: [], comments: [], start: '2026-12-01', finish: '2026-12-04' }];
    LocalAdapter.prototype.getPlan = async () => ({ name: 'خطة', projectStart: '2026-12-01', tasks });
    LocalAdapter.prototype.loadPlanForEdit = async () => ({ ok: true, canEdit: true, role: 'owner', plan: { name: 'خطة', updated: 'u1', projectStart: '2026-12-01', calendar: null, uid: 1 }, tasks });
    LocalAdapter.prototype.savePlanOps = async () => { window.__saves++; return { ok: true, tasks, updated: 'u2' }; };
  });
  await wait(page, 500);
  return { ctx, page };
}
const add = async (page, level = 'project') => { await page.locator('#btn-new').click(); await wait(page, 300); await page.locator(`.qc-modal [data-level="${level}"]`).click(); await wait(page, 400); };

async function prefill(browser, vp) {
  console.log(`${TAG} scope-1/2: «＋ إضافة» من موطن الصفحة`);
  const { ctx, page } = await open(browser, vp, '#board?f_o=org_c&f_b=br_c');
  await go(page, '#concept?id=k_free');
  check(await current(page) === 'ملكة', 'المستوى «ملكة» كما هو على مفهوم كيان آخر', await current(page));
  await add(page);
  const got = [await val(page, '_org'), await val(page, '_council'), await val(page, '_pf'), await val(page, '_brand'), await val(page, '_line')].join();
  check(got === 'org_m,council_m,,,k_free', 'مفهوم بلا محفظة: كيانه ومجلسه، والمحفظة والبراند فارغان', got);
  await page.locator('#modal-body [data-name="name"]').fill('عمل من مفهوم حر');
  await page.locator('#modal-confirm').click(); await wait(page, 400);
  const db = await LS(page);
  check(!db.projects.some(p => p.name === 'عمل من مفهوم حر') && await page.locator('#modal-body [data-name="_pf"]').getAttribute('aria-invalid') === 'true', 'ولا يُحفظ قبل اختيار المحفظة، والخطأ على حقلها');
  await shot(page, 'add-free');
  await closeAll(page);
  for (const [h, pf] of [['#portfolio?pf=pf_m1', 'pf_m1'], ['#concept?id=k_m', 'pf_m1'], ['#item?id=w_m', 'pf_m1']]) {
    await go(page, h); await add(page);
    const g = [await val(page, '_org'), await val(page, '_pf'), await val(page, '_brand')].join();
    check(g === `org_m,${pf},`, `${h}: موطن الصفحة وبلا براند المستوى`, g);
    await closeAll(page);
  }
  await go(page, '#portfolio?pf=pf_c'); await add(page);
  check(await val(page, '_brand') === '' || await val(page, '_brand') === 'br_c', 'وداخل الكيان لا براند غريب', await val(page, '_brand'));
  await closeAll(page);
  await go(page, '#board?f_o=org_c&f_b=br_c'); await add(page);
  check(await val(page, '_brand') === 'br_c' && await val(page, '_pf') === 'pf_c', 'ومن صفحة المستوى نفسها يبقى براندها ومحفظته كما كان');
  await closeAll(page);
  await ctx.close();
}
async function rerender(browser, vp) {
  console.log(`${TAG} scope-3: الصفحة من مجلسها في كل رسم`);
  const { ctx, page } = await open(browser, vp, '#board?f_o=org_c');
  const missing = async () => /غير موجود/.test(await rootText(page));
  for (const [from, note] of [['#structure?f_c=council_c&f_o=org_c', 'فلتر مجلس كيان آخر'], ['#structure?f_c=council_m2&f_o=org_m', 'فلتر مجلس آخر في الكيان نفسه'], ['#structure?f_pf=pf_m3&f_o=org_m', 'فلتر محفظة أخرى']]) {
    for (const h of ['#item?id=w_m', '#concept?id=k_m']) {
      await go(page, from); await go(page, h);
      const first = !(await missing());
      const tabs = page.locator('#app-root [role="tab"]:visible, #app-root .it-tab:visible');
      if (await tabs.count() > 1) { await tabs.nth(1).click(); await wait(page, 500); }
      const second = !(await missing());
      await page.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange'))); await wait(page, 400);
      check(first && second && !(await missing()), `${note} ← ${h}: أول رسم، وبعد نقر تبويب، وبعد إعادة الرسم`, `${first} ${second} ${await hashOf(page)}`);
      check(!/f_c=|f_pf=/.test(await hashOf(page)), 'ورابط العمل بلا فلتر صفحة أخرى', await hashOf(page));
    }
  }
  /* بعد الحفظ من الصفحة نفسها */
  await go(page, '#structure?f_c=council_m2&f_o=org_m'); await go(page, '#portfolio?pf=pf_m1&manage=1'); await go(page, '#item?id=w_m');
  await page.reload(); await page.waitForSelector('#app-root > *'); await wait(page, 600);
  check(!(await missing()) && await current(page) === 'منظومة الخبرة', 'وبعد إعادة التحميل: العمل والمستوى كما هما', await current(page));
  await ctx.close();
}
async function perTab(browser, vp) {
  console.log(`${TAG} scope-4/5/8: المستوى لكل تبويب، ولا يُكتب إلا باختيار`);
  const { ctx, page } = await open(browser, vp, '#structure?f_o=org_c', { mem: 'org_c' });
  const two = await open(browser, vp, '#item?id=w_m', { ctx });
  check(await current(two.page) === 'Value', 'رابط عمل في تبويب جديد يُفتح في القمة', await current(two.page));
  check(await saved(page) === 'org_c', 'ولا يكتب فوق المستوى المحفوظ', await saved(page));
  await tab(two.page, 'overview').click(); await wait(two.page);
  check(await current(two.page) === 'Value' && await saved(page) === 'org_c', 'وتبويبه الرئيسي يبقى في قمته وحده');
  await go(page, '#item?id=w_c');
  check(await current(page) === 'CMO', 'والتبويب الأول على مستواه عند فتح عمل', await current(page));
  await tab(page, 'overview').click(); await wait(page);
  check(/f_o=org_c/.test(await hashOf(page)), 'وتبويبه الرئيسي يعود إلى CMO', await hashOf(page));
  await two.page.close();
  /* الإقلاع من صفحة خارج المستويات */
  for (const h of ['#admin?tab=works', '#tasks', '#workshops']) {
    const x = await open(browser, vp, h, { mem: 'org_c' });
    await clearToasts(x.page);
    await go(x.page, '#item?id=w_m');
    check(await current(x.page) === 'CMO' && await saved(x.page) === 'org_c' && !/انتقلت/.test(await toasts(x.page)), `إقلاع من ${h} ثم فتح عمل: المستوى والمحفوظ CMO`, `${await current(x.page)} ${await saved(x.page)}`);
    await x.ctx.close();
  }
  /* الرجوع إلى عمل بعد اختيار مستوى آخر */
  await go(page, '#item?id=w_m');
  await page.locator(vp.width === 390 ? '[data-lv-more]' : '[data-lv-menu="top"]').first().click(); await wait(page, 300);
  await page.locator('.lv-menu .lv-mi', { hasText: 'منظومة الخبرة' }).first().click(); await wait(page, 600);
  check(await current(page) === 'منظومة الخبرة', 'اختيار مستوى من الشريط', await current(page));
  await clearToasts(page);
  await page.goBack(); await wait(page, 600);
  check(/#item/.test(await hashOf(page)) && await current(page) === 'منظومة الخبرة' && /f_o=org_m/.test(await hashOf(page)), 'الرجوع إلى العمل يُبقي آخر مستوى اختاره المستخدم', `${await hashOf(page)} ${await current(page)}`);
  await tab(page, 'overview').click(); await wait(page);
  check(/f_o=org_m/.test(await hashOf(page)) && await saved(page) === 'org_m', 'ومنه إلى التبويب الرئيسي بالمستوى نفسه', await hashOf(page));
  /* رابط بمستوى صريح يُلصق في التبويب المفتوح: يعمل، وللتبويب وحده */
  await go(page, '#item?id=w_c&f_o=org_c');
  check(await current(page) === 'CMO' && await saved(page) === 'org_m', 'رابط عمل بمستوى صريح يُتبع في تبويبه ولا يُحفظ', `${await current(page)} ${await saved(page)}`);
  await ctx.close();
}
async function together(browser, vp) {
  console.log(`${TAG} المستوى والسياق معاً`);
  const { ctx, page } = await open(browser, vp, '#board?f_o=org_m');
  const ctxSaved = (p) => p.evaluate(() => { const c = JSON.parse(localStorage.getItem('mi_ctx') || '{}'); return `${c.per || ''}|${(c.tags?.t || []).join()}|${(c.tags?.c || []).join()}`; });
  await go(page, '#board?f_o=org_m&per=y2027&xt=project');
  await go(page, '#item?id=w_c');
  check(await current(page) === 'منظومة الخبرة' && !/per=|xt=/.test(await hashOf(page)), 'عمل كيان آخر: المستوى ثابت ورابطه بلا سياق', await hashOf(page));
  await page.goBack(); await wait(page, 600);
  check(/#board/.test(await hashOf(page)) && /f_o=org_m/.test(await hashOf(page)) && /per=y2027/.test(await hashOf(page)) && /xt=project/.test(await hashOf(page)) && await current(page) === 'منظومة الخبرة', 'والرجوع بالمستوى والفترة والوسم', await hashOf(page));
  await go(page, '#item?id=w_c'); await tab(page, 'overview').click(); await wait(page);
  check(/f_o=org_m/.test(await hashOf(page)) && /per=y2027/.test(await hashOf(page)) && /xt=project/.test(await hashOf(page)), 'والتبويب الرئيسي من العمل بهما كذلك', await hashOf(page));
  /* وسم مجلس لا يخفي عملاً ولا يصفّي صفحته */
  await go(page, '#home?f_o=org_m&xc=council_m2');
  for (const h of ['#item?id=w_m', '#item?id=w_m&xc=council_c&f_c=council_c', '#concept?id=k_m', '#concept?id=k_m&xc=council_m2']) {
    await go(page, h);
    const first = await rootText(page);
    const tabs = page.locator('#app-root .it-tab:visible'); if (await tabs.count() > 1) { await tabs.nth(1).click(); await wait(page, 400); }
    const t = first + await rootText(page);
    check(!/غير موجود/.test(t) && (!/concept/.test(h) || await page.locator('#app-root a[href*="w_m"], #app-root [data-id="w_m"]').count() > 0 || /مشروع خبرة|1 مشروع|مشروع واحد/.test(t)) && !/xc=|f_c=/.test(await hashOf(page)), `وسم مجلس آخر ← ${h}: الصفحة ومحتواها كاملان`, `${await hashOf(page)} ${short(t, 160)}`);
    check(await page.locator('#ctx-bar').isHidden(), 'وبلا شارة سياق لا أثر له');
  }
  /* رابط مشارَك بمستوى وسياق في تبويب ثانٍ */
  await go(page, '#home?f_o=org_m&per=y2027&xt=project&xc=');
  const [lv0, cx0] = [await saved(page), await ctxSaved(page)];
  /* ربع غير الحالي دائماً: الحالي هو الافتراضي فيُحذف من الرابط (كان q1 ثابتاً ففشل الفحص من 1 يناير) */
  const nowQ = Math.floor(new Date(Date.now() + 3 * 3600e3).getUTCMonth() / 3) + 1, Q = `q${nowQ % 4 + 1}`;
  for (const h of [`#home?f_o=org_c&per=${Q}&xt=product`, `#portfolio?pf=pf_c&f_o=org_c&per=${Q}&xt=product`]) {
    const two = await open(browser, vp, h, { ctx });
    check(await current(two.page) === 'CMO' && (await hashOf(two.page)).includes(`per=${Q}`) && /xt=product/.test(await hashOf(two.page)), `${h.split('?')[0]}: الرابط يُفتح بمستواه وسياقه`, await hashOf(two.page));
    check(await saved(page) === lv0 && await ctxSaved(page) === cx0, 'ولا يكتب فوق المحفوظ', `${await saved(page)} ${await ctxSaved(page)}`);
    await two.page.close();
    await go(page, '#item?id=w_c'); await tab(page, 'overview').click(); await wait(page);
    check(await current(page) === 'منظومة الخبرة' && /per=y2027/.test(await hashOf(page)) && /xt=project/.test(await hashOf(page)), 'والتبويب الأول على مستواه وسياقه', await hashOf(page));
  }
  /* بيت المحفظة: شارة السياق، والرجوع بآخر اختيار */
  await go(page, '#portfolio?pf=pf_m1');
  check(/xt=project/.test(await hashOf(page)) && await page.locator('#ctx-bar [data-cx-chip]').count() === 1, 'بيت المحفظة بالسياق وشارته', await hashOf(page));
  await go(page, '#home?f_o=org_c&xt=product&per=');
  await page.goBack(); await wait(page, 600);
  check(/#portfolio/.test(await hashOf(page)) && await current(page) === 'CMO' && /xt=product/.test(await hashOf(page)) && !/per=y2027/.test(await hashOf(page)), 'والرجوع إليه بآخر مستوى وآخر سياق', `${await current(page)} ${await hashOf(page)}`);
  await page.locator('#ctx-bar [data-cx-clear]').click(); await wait(page, 600);
  check(!/xt=|per=/.test(await hashOf(page)) && await ctxSaved(page) === '||', 'و✕ على الشارة اختيار صريح يُحفظ', await hashOf(page));
  check(!page._errs.length, 'لا أخطاء JavaScript', page._errs.join(' | '));
  await ctx.close();
}
async function pfLinks(browser, vp) {
  console.log(`${TAG} scope-6/7: الخروج من بيت المحفظة`);
  const { ctx, page } = await open(browser, vp, '#structure?f_o=');
  const inPage = (v) => page.locator(`#app-root .ph-links a[href^="#${v}"]`);
  const run = async (level, h, click, want, moved) => {
    await go(page, `#board?f_o=${level}`); await go(page, '#portfolio?pf=pf_m1'); await clearToasts(page);
    await (await click()).click(); await wait(page, 700);
    const at = await hashOf(page), t = await toasts(page);
    check(await current(page) === want && /f_pf=pf_m1/.test(at) && new RegExp(`f_o=${moved ? 'org_m' : level}(&|$)`).test(at), `${h}: المستوى «${want}» والمحفظة فلتر`, `${await current(page)} ${at}`);
    check(moved ? /انتقلت إلى منظومة الخبرة/.test(t) : !/انتقلت/.test(t), moved ? 'وبتنبيه الانتقال' : 'وبلا انتقال', t);
  };
  /* لا شريط فوق صفحات العمل: الهيكل من قائمة ⚙ */
  const sub = (v) => async () => { await page.locator('#btn-tools').click(); await wait(page, 200); return page.locator(`#tools-pop [data-optool="${v}"]`); };
  for (const v of ['structure', 'roadmap']) {
    await run('', `القمة ← رابط ${v}`, () => inPage(v), 'Value', false);
    await run('org_m', `داخل الكيان ← رابط ${v}`, () => inPage(v), 'منظومة الخبرة', false);
    await run('org_c', `من CMO ← رابط ${v}`, () => inPage(v), 'منظومة الخبرة', true);
  }
  await run('', 'القمة ← ⚙ الهيكل', sub('structure'), 'Value', false);
  await run('org_c', 'من CMO ← ⚙ الهيكل', sub('structure'), 'منظومة الخبرة', true);
  await shot(page, 'pf-out');
  await ctx.close();
}
async function writes(browser, vp) {
  console.log(`${TAG} write-*: التراجع والقرار والمخطِّط وMI`);
  const { ctx, page } = await open(browser, vp, '#concept?id=k_m', { planner: true });
  const undo = async () => { await page.locator('.toast-undo .tu-btn').last().click(); await wait(page, 700); };
  /* براند أنشأته الإضافة يزول معها، والمستعمل يبقى */
  await add(page, 'product');
  await page.locator('#modal-body [data-name="name"]').fill('الأيتام');
  await page.locator('#modal-confirm').click(); await wait(page, 900);
  let db = await LS(page); const p = db.products.find(x => /الأيتام/.test(x.name)), b = db.brands.find(x => x.id === p?.brand_id);
  check(!!b && b.is_active !== false, 'منتج جديد ينشئ برانده', JSON.stringify(p));
  await undo(); db = await LS(page);
  check(!!db.products.find(x => x.id === p.id).deleted_at && !!db.brands.find(x => x.id === b.id).deleted_at && !db.brands.find(x => x.id === 'br_c').deleted_at, '«تراجع» يزيل المنتج وبرانده وحدهما');
  await clearToasts(page);
  /* «القيادة»: قرار أمر التغيير */
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead'));
  await go(page, '#item?id=w_m&tab=finance'); await wait(page, 300);
  const co = page.locator('[data-fin="change-orders"]');
  check(await co.locator('[data-co-act]').count() === 2 && await co.locator('[data-co-readonly]').count() === 0, '«القيادة»: «اعتماد» و«رفض» ظاهران بلا رسالة صلاحية', short(await co.innerText().catch(() => '')));
  await shot(page, 'co-lead');
  await co.locator('[data-co-act="approved"]').click({ timeout: 2000 }).catch(() => {}); await wait(page, 300);
  if (await page.locator('.modal[data-open="true"] #modal-confirm').count()) { await page.locator('#modal-confirm').click(); await wait(page, 600); }
  check((await LS(page)).decisions.some(d => d.ruya_change_order_id === 'co1' && d.change_verdict === 'approved'), 'والاعتماد يُسجَّل');
  /* المخطِّط: ورقة إغلاق فُتحت في التشغيل ثم عاد الوضع */
  const saves = () => page.evaluate(() => window.__saves);
  const toWork = async () => {
    await page.evaluate(() => { localStorage.setItem('wb_nav_mode', 'lead'); location.hash = '#portfolio?pf=pf_m1'; }); await wait(page, 500);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('manzuma:open-in-ops', { detail: { href: '#item?id=w_m' } }))); await wait(page, 600);
    await page.locator('[data-a="close-work"]').first().click().catch(async () => { await page.evaluate(() => document.querySelector('[data-a="close-work"]').click()); }); await wait(page, 500);
  };
  await toWork();
  check(await page.locator('.cw-sheet').count() === 1, 'ورقة الإغلاق مفتوحة في التشغيل');
  await page.goBack(); await wait(page, 600);
  check(await page.locator('.cw-sheet').count() === 0 && await saves() === 0, 'الرجوع إلى «القيادة» يغلق الورقة الخالية ولا يكتب في المخطِّط', String(await saves()));
  await toWork();
  await page.locator('[data-cw-note]').fill('ملاحظة مهمة');
  await page.goBack(); await wait(page, 600);
  check(await page.locator('.cw-sheet .mode-lock-note').count() === 1 && await page.locator('[data-cw-confirm]').isDisabled() && await page.locator('[data-cw-note]').inputValue() === 'ملاحظة مهمة', 'وما كُتب فيها يبقى مقفلاً بزر العودة');
  await shot(page, 'locked');
  await page.evaluate(() => { const x = document.querySelector('[data-cw-confirm]'); if (x) { x.disabled = false; x.click(); } }); await wait(page, 500);
  check(await saves() === 0 && !(await LS(page)).projects.find(x => x.id === 'w_m').closed_at, 'والبوابة ترفض قبل كتابة المخطِّط ولو نُقر', String(await saves()));
  await page.locator('.mode-lock-note [data-to-ops]').click(); await wait(page, 500);
  check(await page.locator('.mode-lock-note').count() === 0 && !(await page.locator('[data-cw-confirm]').isDisabled()), '«عد إلى التشغيل» يفك القفل');
  await page.locator('[data-cw-confirm]').click(); await wait(page, 800);
  check(await saves() === 1 && !!(await LS(page)).projects.find(x => x.id === 'w_m').closed_at, 'ثم يُغلق في المكانين', String(await saves()));
  await closeAll(page); await ctx.close();

  /* محرر الخطة: تعديل غير محفوظ وتبدّل الوضع من تبويب آخر */
  const e = await open(browser, vp, '#board', { planner: true });
  await go(e.page, '#item?id=w_m&tab=plan'); await wait(e.page, 400);
  const wide = await e.page.evaluate(() => { const w = document.querySelector('.plan-table-wrap'); return [document.documentElement.scrollWidth - innerWidth, w ? w.scrollWidth - w.clientWidth : -1]; });
  check(wide[0] <= 1 && wide[1] >= 0 && (vp.width !== 390 || wide[1] > 0), 'العمل بخطة مربوطة: لا تمرير أفقي للصفحة، والجدول يُمرَّر داخل حاويته', wide.join());
  const btn = e.page.locator('#plan-edit');
  if (await btn.count()) {
    await btn.click(); await wait(e.page, 600);
    await e.page.locator('[data-pe="add"]').click(); await wait(e.page, 300);
    await e.page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead'));
    await shot(e.page, 'plan-editor');
    if (vp.width === 390) { await e.page.locator('.pe-close').click(); await wait(e.page, 200); }   /* ورقة السطر تعلو الذيل */
    await e.page.locator('[data-pe="save"]').click(); await wait(e.page, 500);
    check(await e.page.evaluate(() => window.__saves) === 0 && await e.page.locator('#pe-modal').count() === 1, 'محرر الخطة: لا حفظ في «القيادة»، والتعديل باقٍ');
    const other = await e.ctx.newPage(); await other.goto(`${base}/index.html#home`); await other.waitForSelector('#app-root > *');
    await other.evaluate(() => { localStorage.setItem('wb_nav_mode', 'ops'); localStorage.setItem('wb_nav_mode', 'lead'); }); await wait(e.page, 500);
    check(await e.page.locator('#pe-modal .mode-lock-note').count() === 1, 'وتبديل الوضع في تبويب آخر يقفله هنا');
    await other.evaluate(() => localStorage.setItem('wb_nav_mode', 'ops')); await wait(e.page, 500);
    await e.page.locator('[data-pe="save"]').click(); await wait(e.page, 500);
    check(await e.page.evaluate(() => window.__saves) === 1, 'والعودة إلى «التشغيل» تحفظ');
  } else fail('زر تعديل الخطة غير ظاهر');
  await e.ctx.close();

  /* قرار من اجتماع MI */
  const q = await open(browser, vp, '#admin?tab=archive&sub=mi&ms=imported');
  await q.page.waitForSelector('[data-mi-card="mi_e"]', { timeout: 6000 });
  for (const [id, first, picked, note] of [['mi_e', 'w_m', 'w_m', 'جهة بلا أعمال: العمل المرتبط من كيان آخر معروض ومختار'], ['mi_e2', '', '', 'جهة بلا أعمال ولا ربط: يُختار من بقية الأعمال'], ['mi_c', 'w_c', 'w_c', 'أعمال الجهة أولاً ثم البقية']]) {
    await q.page.evaluate(x => document.querySelector(`[data-mi-card="${x}"] [data-mi-act="decide"]`).click(), id); await wait(q.page, 400);
    const o = await q.page.$$eval('#modal-body [data-name="item"] option', xs => xs.map(x => x.value).filter(Boolean)).catch(() => []);
    check(o.length === 2 && (!first || o[0] === first) && await val(q.page, 'item') === picked, note, `${o.join()} · ${await val(q.page, 'item')} · ${await toasts(q.page)}`);
    await closeAll(q.page);
  }
  await q.ctx.close();
}
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    for (const s of [prefill, rerender, perTab, together, pfLinks, writes].filter(f => !process.env.ONLY || process.env.ONLY.split(',').includes(f.name))) {
      try { await s(browser, vp); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 900)}`); }
    }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص المستوى الواحد (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص المستوى الواحد سليم.');
