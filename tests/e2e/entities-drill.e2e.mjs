/**
 * tests/e2e/entities-drill.e2e.mjs  (R4 «الكيانات والتفصيل»)
 * تنقل واحد في الوضعين، و«الكيانات» تبويب (#entities القديم ← #councils)؛ صفوف الكيانات بأرقام = «الملخص» للكيان؛
 * شبكة المحافظ × المجالس وعدد الخلية = صفوف الدرج؛ «أنشأ / أنشأه» في الاتجاهين وفي الشبكة؛ الدرج (فتح/Esc/رجوع/
 * إعادة تحميل/«افتح في التشغيل») بإتاحته؛ نطاق البراند f_b (داخل الكيان وفي القمة)؛ تحويل المسارات القديمة؛
 * شبكة المجالس × المحافظ في صفحة الكيان (tab=portfolios&by=council)؛ التشغيل بتبويباته نفسها؛ 390px ورقة سفلية بلا تمرير أفقي.
 *   node tests/e2e/entities-drill.e2e.mjs   (R4_SHOTS=<مجلد> لالتقاط الصور)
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

const C = (id, name, so, org, kind, brand = null) => ({ id, name_ar: name, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id: org, kind, brand_id: brand });
const PF = (id, name, so, council, kind) => ({ id, key: id, name_ar: name, color: '#8B6914', bg_color: '#FBF5E4', sort_order: so, council_id: council, kind });
const K = (id, pf, council) => ({ id: 'k_' + id, name: 'مفهوم ' + id, entity_type: 'مفهوم', portfolio_id: pf, council_id: council, is_active: true });
const W = (id, name, concept, brand = null) => ({ id, name, entity_type: 'مشروع', parent_id: concept, is_active: true, status: 'active', brand_id: brand });
const LATE = (id, item) => ({ id, item_id: item, name: 'مرحلة متأخرة', status: 'in_progress', progress: 10, sort_order: 1, start_date: '2026-01-01', end_date: '2026-02-01' });
const FIXTURE = {
  orgs: [
    { id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true },
    { id: 'org_y', name_ar: 'الأهلية للأيتام', kind: 'nonprofit', sort_order: 2, is_active: true, created_by_org_id: 'org_m', born_from_item_id: 'p_care', born_relation: 'born_from', born_at: '2026-03-01' },
    { id: 'org_n', name_ar: 'نهر', kind: 'company', sort_order: 3, is_active: true }],
  brands: [
    { id: 'br_a', name: 'براند الأفق', org_id: 'org_m', is_active: true },
    { id: 'br_s', name: 'براند مشترك', org_id: 'org_n', is_active: true }],
  brand_orgs: [{ id: 'bro1', brand_id: 'br_s', org_id: 'org_m', relation_kind: 'partner', sort_order: 10 }],
  councils: [C('c_m1', 'مجلس التأسيس', 1, 'org_m', 'founding'), C('c_m2', 'المجلس التنفيذي', 2, 'org_m', 'exec'), C('c_ms', 'مجلس المشترك', 3, 'org_m', 'exec', 'br_s'),
    C('c_y', 'مجلس الأهلية', 4, 'org_y', 'founding'), C('c_n', 'مجلس نهر', 5, 'org_n', 'exec'), C('c_ns', 'مجلس المشترك النهري', 6, 'org_n', 'exec', 'br_s')],
  portfolios: [PF('pf_m1', 'محفظة التأسيس', 1, 'c_m1', 'founding'), PF('pf_m2', 'محفظة النمو', 2, 'c_m2', 'growth'), PF('pf_m3', 'محفظة الرؤية', 3, 'c_m2', 'vision'),
    PF('pf_ms', 'محفظة المشترك', 4, 'c_ms', 'growth'), PF('pf_y', 'محفظة الأهلية', 5, 'c_y', 'founding'), PF('pf_n', 'محفظة نهر', 6, 'c_n', 'growth'), PF('pf_ns', 'محفظة المشترك النهرية', 7, 'c_ns', 'growth')],
  concepts: [K('m1', 'pf_m1', 'c_m1'), K('m2', 'pf_m2', 'c_m2'), K('m3', 'pf_m3', 'c_m2'), K('ms', 'pf_ms', 'c_ms'), K('y', 'pf_y', 'c_y'), K('n', 'pf_n', 'c_n'), K('ns', 'pf_ns', 'c_ns')],
  products: [{ id: 'p_care', name: 'منتج الرعاية', entity_type: 'منتج', parent_id: 'k_m1', is_active: true, status: 'completed' }],
  initiatives: [],
  projects: [
    W('w_m1a', 'تأسيس أ', 'k_m1', 'br_a'), W('w_m1b', 'تأسيس ب', 'k_m1'), W('w_m2a', 'نمو أ', 'k_m2'), W('w_m3a', 'رؤية أ', 'k_m3'),
    W('w_ms1', 'مشترك منظومة', 'k_ms', 'br_s'), W('w_ms2', 'مشترك منظومة ٢', 'k_ms', 'br_s'), W('w_y1', 'رعاية الأيتام', 'k_y'),
    W('w_n1', 'نهر أ', 'k_n'), W('w_ns1', 'مشترك نهر', 'k_ns', 'br_s')],
  project_phases: [LATE('ph1', 'w_m1a'), LATE('ph2', 'w_m1b'), LATE('ph3', 'w_ms1'), LATE('ph4', 'w_ns1')],
  item_links: [], entities: [], tasks: [], decisions: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const SHOTS = process.env.R4_SHOTS || '';
const shownTabs = (page) => page.$$eval('.main-nav .nav-link[data-nav]', xs => xs.filter(x => !x.hidden && x.offsetParent !== null).map(x => x.dataset.nav).join(','));
const tabLabels = (page) => page.$$eval('.main-nav .nav-link[data-nav]', xs => xs.filter(x => !x.hidden && x.offsetParent !== null).map(x => x.textContent.trim()).join('،'));
const hashNow = (page) => page.evaluate(() => location.hash);
const noHScroll = async (page, what) => check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${what}: بلا تمرير أفقي`,
  String(await page.evaluate(() => document.documentElement.scrollWidth)));
/* انتظار حالة مستقرة بدل العدّ فور النقر */
async function settle(page, fn, arg, timeout = 6000) { await page.waitForFunction(fn, arg, { timeout }).catch(() => {}); }
async function go(page, h, ready = '#app-root > *') {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForSelector(ready, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(250);
}
const GRID = '#org?o=org_m&f_o=org_m&tab=portfolios&by=council';
const ddOpen = (page) => page.evaluate(() => !!document.querySelector('.dd-root .dd[role="dialog"]'));
const ddRows = (page) => page.$$eval('.dd [data-dd-list] > li', xs => xs.length);
const ddCount = (page) => page.$eval('.dd [data-dd-count]', x => Number(x.dataset.ddCount)).catch(() => -1);

async function boot(ctx, hash = '', mode = 'lead') {
  const page = await ctx.newPage();
  page._errs = [];
  page.on('pageerror', e => page._errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) page._errs.push(m.text()); });
  await page.goto(`${base}/index.html`);
  await page.evaluate(m => { localStorage.setItem('wb_nav_mode', m); history.replaceState(null, '', location.pathname); }, mode);
  await page.goto(`${base}/index.html${hash}`);
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForFunction(() => !!document.body.dataset.navMode);
  await page.waitForTimeout(500);
  return page;
}

async function run(vp) {
  TAG = `[${vp.width}px]`;
  const narrow = vp.width <= 420;
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: 1 });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (!sessionStorage.getItem('e2e_seeded')) {
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      sessionStorage.setItem('e2e_seeded', '1');
    }
  }, FIXTURE);
  const page = await boot(ctx, '#home?f_o=', 'lead');

  console.log(`${TAG} (1) التنقل الواحد، و«الكيانات» تبويب`);
  check(await shownTabs(page) === 'today,overview,councils,resources,plan', 'اليوم · الملخص · الكيانات · الموارد · الخطة', await shownTabs(page));
  if (!narrow) check(/^.*اليوم.*،.*الملخص.*،.*الكيانات.*،.*الموارد.*،.*الخطة.*$/.test(await tabLabels(page)), 'التسميات بالعربية بالترتيب', await tabLabels(page));
  check(await page.$eval('.main-nav .nav-link[data-nav="councils"]', x => x.getAttribute('href')) === '#councils?f_o=', '«الكيانات» ← كل الكيانات');

  console.log(`${TAG} (2) صفوف الكيانات في القمة: الأرقام = «الملخص» للكيان`);
  await go(page, '#entities?f_o=', '[data-entities="top"]');
  check((await hashNow(page)).startsWith('#councils?f_o='), '#entities القديم ← «الكيانات»', await hashNow(page));
  const cards = await page.$$eval('[data-entity]', xs => xs.map(x => ({ id: x.dataset.entity, nums: Object.fromEntries([...x.querySelectorAll('[data-entity-num]')].map(a => [a.dataset.entityNum, Number(a.dataset.n)])),
    verdict: !!x.querySelector('[data-entity-verdict]'), pfs: !!x.querySelector('[data-pkind]'), progress: /مقاعد \d+\/\d+/.test(x.textContent) && /متطلبات/.test(x.textContent) })));
  check(cards.map(c => c.id).join(',') === 'org_m,org_y,org_n', 'بطاقة لكل كيان بترتيبه', cards.map(c => c.id).join(','));
  check(cards.every(c => c.verdict && c.pfs && c.progress), 'كل صف: الحكم والمحافظ وتقدّم المقاعد والمتطلبات', JSON.stringify(cards));
  for (const c of cards) {
    await go(page, `#home?f_o=${c.id}`, '[data-exec-num]');
    const home = await page.$$eval('[data-exec-num]', xs => Object.fromEntries(xs.map(a => [a.dataset.execNum, Number(a.dataset.n)])));
    check(JSON.stringify(home) === JSON.stringify(c.nums), `${c.id}: أرقام البطاقة = «الملخص» (${JSON.stringify(c.nums)})`, JSON.stringify(home));
  }
  check(cards.find(c => c.id === 'org_m')?.nums.late === 3, 'منظومة: ثلاثة متأخرة (تأسيس أ وب ومشترك منظومة)', JSON.stringify(cards.find(c => c.id === 'org_m')?.nums));

  console.log(`${TAG} (3) أنشأ / أنشأه في الاتجاهين وقابلة للنقر`);
  /* «أنشأ / أنشأه» في نظرة الكيان («عن الكيان»)؛ وفي صف الكيان لمن بلا «المحافظ» وحده (9c) */
  await go(page, '#org?o=org_m&f_o=org_m', '[data-og-about]');
  const madeTxt = await page.$eval('[data-og-about] [data-created]', x => x.textContent.replace(/\s+/g, ' ')).catch(() => '');
  check(/أنشأ:\s*الأهلية للأيتام/.test(madeTxt) && /من منتج منتج الرعاية/.test(madeTxt) && /2026/.test(madeTxt), 'الأم: «أنشأ: الأهلية للأيتام (من منتج … · التاريخ)»', madeTxt);
  check(/براند مشترك · أنشأه:\s*نهر/.test(madeTxt), 'علاقة البراند: المرتبط يرى «◆ البراند · أنشأه: نهر»', madeTxt);
  await go(page, '#org?o=org_y&f_o=org_y', '[data-og-about]');
  const byTxt = await page.$eval('[data-og-about] [data-created]', x => x.textContent.replace(/\s+/g, ' ')).catch(() => '');
  check(/أنشأه:\s*منظومة/.test(byTxt), 'الابن: «أنشأه: منظومة»', byTxt);
  await page.click('[data-og-about] summary');
  await page.click('[data-og-about] [data-created-dir="by"] a');
  await settle(page, () => location.hash.startsWith('#org?o=org_m'));
  check((await hashNow(page)).startsWith('#org?o=org_m'), '«أنشأه» رابط إلى صفحة الأم', await hashNow(page));
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'ops'));
  await page.reload(); await page.waitForSelector('#app-root > *'); await page.waitForTimeout(300);
  await go(page, '#map?mt=graph&f_o=', '.nm-org');
  const netTxt = await page.$eval('[data-nm-org="org_m"] [data-created]', x => x.textContent).catch(() => '');
  check(/أنشأ:\s*الأهلية للأيتام/.test(netTxt), 'الشبكة: «أنشأ» على بطاقة الكيان', netTxt.slice(0, 80));
  check(await page.$('[data-nm-org="org_y"] [data-created] a[href*="org_m"]') !== null, 'الشبكة: «أنشأه» رابط قابل للنقر');
  if (!narrow) {
    await settle(page, () => !!document.querySelector('path.nm-e-created'));
    check(await page.$('path.nm-e-created[data-from="org:org_m"][data-to="org:org_y"]') !== null, 'الشبكة: حافة «أنشأ» من الأم إلى الابن');
  }

  console.log(`${TAG} (4) التشغيل: التبويبات نفسها، و«الكيانات» الصفحة نفسها (لا تحويل بالوضع)`);
  check((await shownTabs(page)) === 'today,overview,councils,resources,plan', 'التشغيل: التبويبات نفسها', await shownTabs(page));
  await go(page, '#entities?f_o=');
  await settle(page, () => !!document.querySelector('[data-entities]'));
  check((await hashNow(page)).startsWith('#councils?f_o=') && await page.locator('[data-entities]').count() > 0, 'التشغيل: #entities ← «الكيانات» نفسها', await hashNow(page));
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead'));
  await page.reload(); await page.waitForSelector('#app-root > *'); await page.waitForTimeout(300);

  console.log(`${TAG} (5) المسارات القديمة في القيادة: «الحوكمة» و«عبر الكيانات» ← أزرار «الكيانات»`);
  for (const [from, to] of [['#lenses?lv=pf&f_o=', '#councils?gv=pf'], ['#governance?gt=pf', '#board'], ['#governance', '#councils?gv=councils']]) {
    await go(page, from);
    await settle(page, (t) => location.hash.startsWith(t), to);
    check((await hashNow(page)).startsWith(to), `${from} ← ${to}`, await hashNow(page));
  }
  await go(page, '#councils');
  check(await page.$('#section-tabs [data-gov-tabs]') === null && await page.$('#section-tabs a.hub-tab[data-tab="entities"].on') !== null, 'الكيانات: شريطها بأزراره (لا «الحوكمة»)');
  check(await page.$eval('.main-nav .nav-link.active', x => x.dataset.nav).catch(() => '') === 'councils', '«الكيانات» نشطة على #councils');
  await go(page, '#board');
  check(await page.$eval('.main-nav .nav-link.active', x => x.dataset.nav).catch(() => '') === 'councils' && await page.$('#section-tabs a.hub-tab') === null, '«الكيانات» نشطة على #board، بلا شريط فوقها');
  check(await page.locator('#ops-banner').count() === 0, 'لا شريط «صفحة تشغيل»');
  /* بطاقة المحفظة في الحوكمة تفتح الدرج لا صفحة المحفظة */
  await page.click('[data-lead-card="pf_m1"]');
  await settle(page, () => document.querySelector('.dd')?.dataset.ddType === 'pf');
  check(await page.evaluate(() => document.querySelector('.dd')?.dataset.ddType) === 'pf' && (await hashNow(page)).startsWith('#board') && await ddRows(page) === 2,
    'بطاقة المحفظة تفتح الدرج بأعمالها (2)', `${await hashNow(page)} rows=${await ddRows(page)}`);
  await page.keyboard.press('Escape');
  await settle(page, () => !document.querySelector('.dd-root'));

  console.log(`${TAG} (6) شبكة الكيان: عدد الخلية = صفوف الدرج`);
  await go(page, GRID, '[data-grid]');
  const grid = await page.$$eval('[data-grid] td[data-cell]', xs => xs.map(x => ({ k: x.dataset.cell, n: Number(x.dataset.n), tone: x.dataset.tone || '' })));
  const rowsK = await page.$$eval('[data-grid] tbody tr', xs => xs.map(x => x.dataset.kind).join(','));
  const colsC = await page.$$eval('[data-grid] thead th[data-council]', xs => xs.map(x => x.dataset.council).join(','));
  check(rowsK === 'founding,growth,vision', 'الصفوف: تأسيس، نمو، رؤية', rowsK);
  check(colsC === 'c_m1,c_m2,c_ms', 'الأعمدة: مجالس الكيان', colsC);
  const cellOf = (k) => grid.find(g => g.k === k) || { n: -1 };
  check(cellOf('founding|c_m1').n === 2 && cellOf('founding|c_m1').tone === 'late', 'تأسيس × مجلس التأسيس: 2 بلون «متأخر»', JSON.stringify(cellOf('founding|c_m1')));
  check(cellOf('growth|c_m2').n === 1 && cellOf('vision|c_m2').n === 1 && cellOf('growth|c_ms').n === 2, 'بقية الخلايا', JSON.stringify(grid));
  for (const g of grid.filter(x => x.n > 0)) {
    await page.click(`[data-grid] td[data-cell="${g.k}"] a`);
    await settle(page, () => !!document.querySelector('.dd [data-dd-list]'));
    await settle(page, (n) => document.querySelectorAll('.dd [data-dd-list] > li').length === n, g.n, 3000);
    check(await ddRows(page) === g.n && await ddCount(page) === g.n, `${g.k}: الدرج ${g.n} صفوف`, `${await ddRows(page)}/${await ddCount(page)}`);
    await page.keyboard.press('Escape');
    await settle(page, () => !document.querySelector('.dd-root'));
  }

  console.log(`${TAG} (7) الدرج: فتح، إتاحة، Esc، رجوع، إعادة تحميل، «افتح في التشغيل»`);
  await page.click('[data-grid] td[data-cell="founding|c_m1"] a');
  await settle(page, () => !!document.querySelector('.dd-root'));
  check(/[?&]dr=cell%3Afounding%7Cc_m1|dr=cell:founding\|c_m1/.test(decodeURIComponent(await hashNow(page))) || /dr=cell/.test(await hashNow(page)), 'الحالة في الرابط (dr=…)', await hashNow(page));
  const a11y = await page.evaluate(() => { const d = document.querySelector('.dd'); return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), label: !!document.getElementById(d.getAttribute('aria-labelledby')), focusIn: d.contains(document.activeElement), inert: document.querySelector('#app-root')?.closest('[inert]') !== null || document.querySelector('#app')?.hasAttribute('inert') }; });
  check(a11y.role === 'dialog' && a11y.modal === 'true' && a11y.label, 'role=dialog وaria-modal وعنوان', JSON.stringify(a11y));
  check(a11y.focusIn, 'التركيز داخل الدرج عند فتحه');
  for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');
  check(await page.evaluate(() => document.querySelector('.dd').contains(document.activeElement)), 'حصر التركيز: Tab لا يخرج من الدرج');
  await page.keyboard.press('Shift+Tab');
  check(await page.evaluate(() => document.querySelector('.dd').contains(document.activeElement)), 'حصر التركيز: Shift+Tab');
  const side = await page.evaluate(async () => { await Promise.all(document.querySelector('.dd').getAnimations().map(a => a.finished)); const r = document.querySelector('.dd').getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight, nav: document.querySelector('.main-nav').getBoundingClientRect().top }; });
  /* S4: الورقة تنتهي عند رأس الشريط السفلي (لا تحته)، فأزرارها كلها تُضغط */
  if (narrow) check(Math.abs(side.b - side.nav) <= 2 && side.l <= 1 && side.r >= side.w - 1 && side.t > 40, '390px: ورقة سفلية بعرض الشاشة وفوق الشريط السفلي', JSON.stringify(side));
  else check(side.r >= side.w - 1 && side.l > side.w / 3, 'الحاسوب: درج يمين الشاشة (RTL)', JSON.stringify(side));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/r4-drawer-${vp.width}.png` });
  await noHScroll(page, 'الدرج');
  /* عمل داخل الدرج: تفصيله وشريط الرحلة */
  await page.click('.dd [data-dd-list] > li:first-child .dd-open');
  await settle(page, () => document.querySelector('.dd')?.dataset.ddType === 'w');
  check(await page.$('.dd [data-dd-work]') !== null, 'النقر على عمل في الدرج يفتح تفصيله في الدرج نفسه');
  /* P1b: لكل درجة في الدرج مدخل تاريخ، وEsc يطويها كلها: Esc بعد التعمّق يغلقه كاملاً بضغطة واحدة ويعود إلى الصفحة قبل الدرج */
  const preDrawer = await page.evaluate(() => history.length);
  await page.keyboard.press('Escape');
  await settle(page, () => !document.querySelector('.dd-root'));
  check(!(await ddOpen(page)) && !/dr=/.test(await hashNow(page)), 'فتح ← تعمّق داخل الدرج ← Esc واحد يغلقه كاملاً', await hashNow(page));
  check((await hashNow(page)).startsWith('#org?o=org_m') && /by=council/.test(await hashNow(page)), 'العودة إلى الصفحة قبل الدرج', await hashNow(page) + ' len=' + preDrawer);
  /* P1b (task-06): الرجوع من العمل يعيد القائمة، والرجوع منها يغلق الدرج */
  await page.click('[data-grid] td[data-cell="founding|c_m1"] a');
  await settle(page, () => !!document.querySelector('.dd [data-dd-list]'));
  await page.click('.dd [data-dd-list] > li:first-child .dd-open');
  await settle(page, () => document.querySelector('.dd')?.dataset.ddType === 'w');
  await page.goBack();
  await settle(page, () => !!document.querySelector('.dd [data-dd-list]'));
  check(await ddOpen(page) && await page.$('.dd [data-dd-list]') !== null, 'الرجوع من العمل المتعمَّق يعيد قائمته في الدرج');
  await page.goBack();
  await settle(page, () => !document.querySelector('.dd-root'));
  check(!(await ddOpen(page)), 'والرجوع من القائمة يغلق الدرج ويعود إلى الصفحة');
  await page.click('[data-grid] td[data-cell="founding|c_m1"] a');
  await settle(page, () => !!document.querySelector('.dd [data-dd-list]'));
  await page.reload(); await page.waitForSelector('#app-root > *');
  await settle(page, () => !!document.querySelector('.dd [data-dd-list]'));
  check(await ddOpen(page) && await ddRows(page) === 2, 'إعادة التحميل تعيد الدرج مفتوحاً بقائمته', String(await ddRows(page)));
  await page.keyboard.press('Escape');
  await settle(page, () => !document.querySelector('.dd-root'));
  check(!(await ddOpen(page)) && !/dr=/.test(await hashNow(page)), 'Esc يغلق ويمسح dr', await hashNow(page));
  await page.click('[data-grid] td[data-cell="founding|c_m1"] a');
  await settle(page, () => !!document.querySelector('.dd-root'));
  await page.goBack();
  await settle(page, () => !document.querySelector('.dd-root'));
  check(!(await ddOpen(page)), 'الرجوع يغلق الدرج');
  await page.goForward();
  await settle(page, () => !!document.querySelector('.dd-root'));
  check(await ddOpen(page), 'التقدّم يعيد فتحه');
  const opsHref = await page.$eval('.dd [data-dd-ops]', a => a.getAttribute('href'));
  await page.click('.dd [data-dd-ops]');
  await settle(page, () => document.body.dataset.navMode === 'ops');
  /* R6: ينتظر تحويل f_c إلى xc (replaceState) قبل قراءة الرابط، وإلا تقع القراءة بينهما */
  await page.waitForFunction(() => /[?&]xc=/.test(location.hash), null, { timeout: 15000 }).catch(() => {});
  check(await page.evaluate(() => document.body.dataset.navMode) === 'ops' && (await hashNow(page)).startsWith('#board') && /xc=c_m1/.test(await hashNow(page)) && /f_pf=pf_m1/.test(await hashNow(page)), '«افتح في التشغيل» ينقل إلى التشغيل وصفحته بنطاق الخلية (R6: مجلس الخلية وسم xc)', `${opsHref} → ${await hashNow(page)}`);
  check(!(await ddOpen(page)), 'لا درج في التشغيل');
  /* R6: وسم المجلس سياق يرافق التنقل (R3)؛ يُمسح كي لا يحصر الخطوات التالية */
  await page.click('[data-cx-clear]'); await page.waitForTimeout(500);
  await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead'));

  console.log(`${TAG} (8) الرقم الكبير في الملخص يفتح الدرج بعدده`);
  await page.goto(`${base}/index.html#home?f_o=`); await page.waitForSelector('[data-exec-num]'); await page.waitForTimeout(300);
  const lateN = await page.$eval('[data-exec-num="late"]', a => Number(a.dataset.n));
  await page.click('[data-exec-num="late"]');
  await settle(page, () => !!document.querySelector('.dd-root'));
  check((await hashNow(page)).startsWith('#home'), 'لا انتقال إلى صفحة تشغيل', await hashNow(page));
  check(await ddCount(page) === lateN && (lateN === 0 || await ddRows(page) === lateN), `متأخر: الدرج ${lateN} صفوف`, `${await ddRows(page)}`);
  await page.keyboard.press('Escape');
  await settle(page, () => !document.querySelector('.dd-root'));
  check(await page.evaluate(() => document.activeElement?.dataset?.dr === 'n:late'), 'Esc يعيد التركيز إلى الرقم');
  await page.click('[data-exec-block="kinds"] [data-dr^="k:"]');
  await settle(page, () => !!document.querySelector('.dd-root'));
  check(await ddOpen(page), 'بطاقة نوع المحافظ تفتح الدرج');
  await page.keyboard.press('Escape');

  console.log(`${TAG} (9) نطاق البراند f_b`);
  await go(page, GRID + '&f_b=br_s', '[data-grid]');
  const gb = await page.$$eval('[data-grid] td[data-cell]', xs => Object.fromEntries(xs.map(x => [x.dataset.cell, Number(x.dataset.n)])));
  const tot = Object.values(gb).reduce((s, n) => s + n, 0);
  check(tot === 2 && gb['growth|c_ms'] === 2, 'داخل الكيان: أعمال البراند في الكيان وحده (2، لا عمل نهر)', JSON.stringify(gb));
  await go(page, `#home?f_o=org_m&f_b=br_s`, '[data-exec-num]');
  const bLate = await page.$eval('[data-exec-num="late"]', a => Number(a.dataset.n));
  check(bLate === 1, 'الملخص بالبراند داخل الكيان: متأخر 1', String(bLate));
  await go(page, '#councils?f_o=&f_b=br_s', '[data-entities="top"]');
  const topB = await page.$$eval('[data-entity]', xs => xs.map(x => x.dataset.entity + ':' + x.querySelector('[data-entity-num="late"]').dataset.n).join(','));
  check(topB === 'org_m:1,org_n:1', 'في القمة: كيانات البراند وحدها بأعماله في كل منها', topB);
  check(/f_b=br_s/.test(await hashNow(page)) && /f_o=(&|$)/.test(await hashNow(page)), 'الرابط يحفظ البراند في القمة', await hashNow(page));
  await go(page, '#home?f_o=&f_b=br_s', '[data-exec-num]');
  const homeB = await page.$eval('[data-exec-num="late"]', a => Number(a.dataset.n));
  check(homeB === 2, 'الملخص في القمة بالبراند: كل أعماله المتأخرة (2) عبر الكيانين', String(homeB));
  const ctxBar = await page.$('#ctx-bar') !== null;
  check(ctxBar, 'شريط السياق حاضر مع نطاق البراند');

  if (!narrow) {
    const th = await page.$$eval('.main-nav .nav-link[data-nav]', xs => Object.fromEntries(xs.map(x => [x.dataset.nav, x.getAttribute('href')])));
    await go(page, '#councils?f_o=&f_b=br_s', '[data-entities="top"]');
    const ent = await page.$eval('#section-tabs a.hub-tab[data-tab="entities"]', a => a.getAttribute('href')).catch(() => '');
    check(/f_o=(&|$)/.test(th.overview) && /f_b=br_s/.test(th.overview) && /f_b=br_s/.test(th.councils) && /f_b=br_s/.test(ent), 'روابط التبويبات و«الكيانات» تحفظ البراند في القمة (f_o=&f_b=)', JSON.stringify({ ...th, ent }));
  }

  console.log(`${TAG} (9b) تغيير المستوى يغلق الدرج`);
  await go(page, GRID, '[data-grid]');
  await page.click('[data-grid] td[data-cell="founding|c_m1"] a');
  await settle(page, () => !!document.querySelector('.dd-root'));
  await page.evaluate(() => { location.hash = location.hash.replaceAll('org_m', 'org_n'); });
  await settle(page, () => !document.querySelector('.dd-root') && !/dr=/.test(location.hash));
  check(!(await ddOpen(page)) && !/dr=/.test(await hashNow(page)), 'الانتقال إلى كيان آخر يسقط dr ويغلق الدرج', await hashNow(page));

  console.log(`${TAG} (9c) مستخدم بلا «المحافظ»: المجالس وحدها بلا أنواع ولا أعمال ولا روابط #board`);
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', views: ['tree'], rows: [], all_councils: true })));
  await page.reload(); await page.waitForSelector('#app-root > *'); await page.waitForTimeout(300);
  await go(page, '#councils?f_o=', '[data-entities="top"]');
  check(await page.$('[data-entity] [data-pkind], [data-entity] .eb-w') === null, 'الصفوف بلا أنواع المحافظ وأعدادها');
  check(await page.$('[data-entity="org_y"] [data-created]') !== null, 'والصف يقول «أنشأه» بدلاً منها');
  await go(page, GRID, '[data-og-tabs]');
  check(await page.$('[data-grid]') === null && await page.$('[data-og-tabs] a[data-tab="portfolios"]') === null && await page.locator('.cc-card').count() === 3, 'داخل الكيان: المجالس، بلا تبويب المحافظ ولا شبكة', await hashNow(page));
  check(await page.$('#app-root a[href^="#board"]') === null, 'لا رابط إلى #board');
  await page.evaluate(() => { location.hash = location.hash + '&dr=' + encodeURIComponent('cell:founding|c_m1'); });
  await settle(page, () => !!document.querySelector('.dd-root'));
  check(await page.$('.dd [data-dd-ops]') === null && await page.$('.dd [data-dd-empty]') !== null, 'الدرج بلا قائمة محافظ ولا «افتح في التشغيل»');
  await page.keyboard.press('Escape');
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await page.reload(); await page.waitForSelector('#app-root > *'); await page.waitForTimeout(300);

  console.log(`${TAG} (10) 390px وبلا تمرير أفقي`);
  for (const h of ['#councils?f_o=', GRID, '#councils?gv=councils&f_o=', '#board']) {
    await go(page, h);
    await noHScroll(page, h);
  }
  if (SHOTS) { await go(page, '#councils?f_o='); await page.screenshot({ path: `${SHOTS}/r4-entities-${vp.width}.png`, fullPage: true }); }
  if (page._errs.length) fail(`أخطاء JavaScript: ${page._errs.join(' | ').slice(0, 400)}`);
  await ctx.close();
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    try { await run(vp); } catch (e) { fail(`استثناء ${String(e.message).slice(0, 300)}`); }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص «الكيانات والتفصيل» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «الكيانات والتفصيل» سليم.');
