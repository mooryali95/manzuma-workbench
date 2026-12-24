/**
 * tests/e2e/lead-structure.e2e.mjs  (L4 «هيكل القيادة»)
 * T2: «القيادة» بالتبويبات والأشرطة الفرعية نفسها في «التشغيل»، وبلا ＋ ولا صيانة، و⚙ صفحات قراءة وحدها؛ الورش والإدارة وجهتان في الوضعين؛
 * صفحة تشغيل برابط ← تُقرأ في مكانها بلا شريط ولا تحويل ولا أفعال تعديل، والمفتاح يعيد أفعالها؛ البداية الملخص في القيادة واليوم في التشغيل؛
 * 390px: المفتاح ظاهر بهدف ≥44px وبلا تمرير أفقي.
 *   node tests/e2e/lead-structure.e2e.mjs   (L4_SHOTS=<مجلد> لالتقاط الصور)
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

const C = (id, name, so, org, brand = null) => ({ id, name_ar: name, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id: org, brand_id: brand });
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة الخبرة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_n', name_ar: 'نهر', kind: 'company', sort_order: 2, is_active: true },
    { id: 'org_x', name_ar: 'كيان مؤرشف', kind: 'company', sort_order: 3, is_active: true, status: 'archived' }],
  brands: [
    { id: 'br_a', name: 'براند الأفق', org_id: 'org_m', is_active: true },
    { id: 'br_b', name: 'براند الضفة', org_id: 'org_n', is_active: true },
    { id: 'br_s', name: 'براند مشترك', org_id: 'org_n', is_active: true }],
  brand_orgs: [{ id: 'bro1', brand_id: 'br_s', org_id: 'org_m', relation_kind: 'partner', sort_order: 10 }],
  councils: [C('council_m1', 'مجلس الأفق', 1, 'org_m', 'br_a'), C('council_m2', 'مجلس الخبرة', 2, 'org_m'), C('council_n', 'مجلس نهر', 3, 'org_n'),
    C('council_ms', 'مجلس المشترك', 4, 'org_m', 'br_s'), C('council_ns', 'مجلس المشترك النهري', 5, 'org_n', 'br_s')],
  portfolios: [
    { id: 'pf_m1', key: 'm1', name_ar: 'محفظة الأفق', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 1, council_id: 'council_m1' },
    { id: 'pf_m2', key: 'm2', name_ar: 'محفظة الخبرة', color: '#085041', bg_color: '#E1F5EE', sort_order: 2, council_id: 'council_m2' },
    { id: 'pf_n', key: 'n', name_ar: 'محفظة نهر', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 3, council_id: 'council_n', kind: 'growth' },
    { id: 'pf_ms', key: 'ms', name_ar: 'محفظة المشترك', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 4, council_id: 'council_ms' },
    { id: 'pf_ns', key: 'ns', name_ar: 'محفظة المشترك النهرية', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 5, council_id: 'council_ns' }],
  concepts: [
    { id: 'k_m1', name: 'مفهوم الأفق', entity_type: 'مفهوم', portfolio_id: 'pf_m1', council_id: 'council_m1', is_active: true },
    { id: 'k_m2', name: 'مفهوم الخبرة', entity_type: 'مفهوم', portfolio_id: 'pf_m2', council_id: 'council_m2', is_active: true },
    { id: 'k_n', name: 'مفهوم نهر', entity_type: 'مفهوم', portfolio_id: 'pf_n', council_id: 'council_n', is_active: true },
    { id: 'k_ms', name: 'مفهوم المشترك', entity_type: 'مفهوم', portfolio_id: 'pf_ms', council_id: 'council_ms', is_active: true },
    { id: 'k_ns', name: 'مفهوم المشترك النهري', entity_type: 'مفهوم', portfolio_id: 'pf_ns', council_id: 'council_ns', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w_a', name: 'مشروع الأفق', entity_type: 'مشروع', parent_id: 'k_m1', is_active: true, status: 'active', brand_id: 'br_a' },
    { id: 'w_m', name: 'مشروع الخبرة', entity_type: 'مشروع', parent_id: 'k_m2', is_active: true, status: 'active' },
    { id: 'w_n', name: 'مشروع نهر المشترك', entity_type: 'مشروع', parent_id: 'k_n', is_active: true, status: 'active' },
    { id: 'w_ms', name: 'مشروع المشترك', entity_type: 'مشروع', parent_id: 'k_ms', is_active: true, status: 'active', brand_id: 'br_s' },
    { id: 'w_ns', name: 'مشروع المشترك النهري', entity_type: 'مشروع', parent_id: 'k_ns', is_active: true, status: 'active', brand_id: 'br_s' },
    { id: 'w_o', name: 'عمل يتيم للضفة', entity_type: 'مشروع', parent_id: null, is_active: true, status: 'active', brand_id: 'br_b' }],
  item_links: [{ id: 'lk1', item_id: 'w_n', target_kind: 'portfolio', target_id: 'pf_m2', target_council_id: 'council_m2', role: 'serves' }],
  project_phases: [], entities: [], tasks: [], decisions: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};


const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); }
const shownTabs = (page) => page.$$eval('.main-nav .nav-link[data-nav]', xs => xs.filter(x => !x.hidden && x.offsetParent !== null).map(x => x.dataset.nav).join(','));
const subTabs = (page) => page.$$eval('#section-tabs [data-tab]', xs => xs.map(x => x.dataset.tab + (x.classList.contains('on') ? '*' : '')).join(','));
const activeTab = (page) => page.$$eval('.main-nav .nav-link.active', xs => xs.map(x => x.dataset.nav).join(','));
const utilKeys = (page) => page.$$eval('.util-nav .util-link', xs => xs.filter(x => !x.hidden && x.offsetParent !== null).map(x => x.dataset.nav).join(','));
const modeOf = (page) => page.$$eval('.mode-sw .mode-opt[aria-checked="true"]', xs => xs.map(x => x.dataset.mode).join(','));
const SHOTS = process.env.L4_SHOTS || '';
const NAV5 = 'today,overview,councils,resources,plan';   /* T2: تنقل واحد في الوضعين */
const visible = (page, sel) => page.locator(sel).evaluateAll(xs => xs.some(x => !x.hidden && x.offsetParent !== null));
/* المسار بلا معاملات النطاق (الموجّه قد يُلحق f_o بنطاق محفوظ) */
/* T5: أوضاع الخريطة (mt) جزء من المسار */
const hashNow = (page) => page.evaluate(() => { const [v, qs = ''] = location.hash.split('?'); const mt = new URLSearchParams(qs).get('mt'); return v + (v === '#map' && mt ? '?mt=' + mt : ''); });

async function boot(ctx, hash = '', mode = null) {
  const page = await ctx.newPage();
  page._errs = [];
  page.on('pageerror', e => page._errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) page._errs.push(m.text()); });
  await page.goto(`${base}/index.html${hash}`);
  if (mode !== null) {
    await page.evaluate(m => { if (m) localStorage.setItem('wb_nav_mode', m); else localStorage.removeItem('wb_nav_mode'); history.replaceState(null, '', location.pathname); }, mode);
    await page.goto(`${base}/index.html${hash}`);
  }
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForFunction(() => !!document.body.dataset.navMode);
  await page.waitForTimeout(600);
  return page;
}

async function run(vp) {
  TAG = `[${vp.width}px]`;
  const narrow = vp.width <= 420;
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: 2 });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (!sessionStorage.getItem('e2e_seeded')) {
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      sessionStorage.setItem('e2e_seeded', '1');
    }
  }, FIXTURE);

  console.log(`${TAG} (1) البداية في «القيادة» نظرة (للمالك أيضاً)`);
  let page = await boot(ctx, '', '');
  check(await hashNow(page) === '#home', 'بلا رابط: البداية #home', await hashNow(page));
  check(await page.evaluate(() => document.body.dataset.navMode) === 'lead', 'الوضع الافتراضي «القيادة»');
  const noHScroll = async (what) => check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${what}: بلا تمرير أفقي`);

  console.log(`${TAG} (2) التبويبات الخمسة بوجهاتها، والشريط الفرعي كما في التشغيل`);
  check(await shownTabs(page) === NAV5, 'خمسة: اليوم، الملخص، الكيانات، الموارد، الخطة', await shownTabs(page));
  const hrefs = await page.$$eval('.main-nav .nav-link[data-nav]', xs => Object.fromEntries(xs.filter(x => !x.hidden).map(x => [x.dataset.nav, (x.getAttribute('href') || '').split('?')[0]])));
  check(hrefs.today === '#today' && hrefs.overview === '#home' && hrefs.councils === '#councils' && hrefs.plan === '#roadmap', 'الوجهات: #today، #home، #councils، #roadmap', JSON.stringify(hrefs));
  for (const [h, sub] of [['#home', ''], ['#board', ''], ['#councils', 'entities*,councils,pf,brands,tree'], ['#councils?gv=pf', 'entities,councils,pf*,brands,tree'], ['#roadmap?pv=year', '']]) {
    await gotoHash(page, h);
    check(await subTabs(page) === sub, `${h}: الشريط الفرعي نفسه في الوضعين`, await subTabs(page));
    check(await page.locator('#ops-banner').count() === 0, `${h}: لا شريط «صفحة تشغيل»`);
    check(await shownTabs(page) === NAV5, `${h}: التبويبات الخمسة`, await shownTabs(page));
  }

  console.log(`${TAG} (3) أفعال الترويسة مخفية في القيادة، والوجهات باقية`);
  await gotoHash(page, '#home');
  check(!(await visible(page, '#btn-new')), '＋ إضافة مخفية');
  const leadTools = await page.$$eval('#tools-pop [data-optool], #tools-pop [data-ops-tools] > *', xs => xs.filter(x => !x.hidden && !x.closest('[hidden]:not(#tools-pop)') && !(x.closest('[data-ops-tools]') && getComputedStyle(x.closest('[data-ops-tools]')).display === 'none')).map(x => x.dataset.optool || x.textContent.trim()).filter(Boolean));
  check(leadTools.join(',') === 'structure,build,map,orbit,matrix', 'قائمة ⚙ في القيادة صفحات قراءة وحدها', leadTools.join(','));
  check(await visible(page, '.util-link[data-nav="workbench"]'), 'الورش وجهة ظاهرة');
  check(await visible(page, '.util-link[data-nav="admin"]'), 'الإدارة وجهة ظاهرة');
  const sw = page.locator('.mode-sw');
  check(await sw.isVisible(), 'مفتاح «القيادة/التشغيل» ظاهر في الترويسة');
  for (const b of await page.locator('.mode-sw .mode-opt').all()) {
    const box = await b.boundingBox();
    if (narrow) check(box && box.height >= 44 && box.width >= 44, 'هدف لمس ≥44px: ' + (await b.textContent()), JSON.stringify(box));
    check(box && box.x >= 0 && box.x + box.width <= vp.width, 'المفتاح داخل الشاشة', JSON.stringify(box));
  }
  await noHScroll('القيادة');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/l4-lead-${vp.width}.png`, fullPage: false });

  console.log(`${TAG} (4) صفحة تشغيل برابط: تُقرأ في مكانها بلا شريط ولا تحويل ولا أفعال`);
  for (const h of ['#map?mt=rel', '#matrix', '#map', '#admin?tab=works', '#workshops', '#orbit', '#structure']) {   /* T5: «العلاقات» وضع في الخريطة */
    await gotoHash(page, h);
    check(await hashNow(page) === (h.startsWith('#map') ? h : h.split('?')[0]), `${h}: لا تحويل`, await hashNow(page));
    check(await page.locator('#ops-banner').count() === 0 && !/صفحة تشغيل|العودة إلى نظرة/.test(await page.locator('body').innerText()), `${h}: لا شريط ولا طريق مسدود`);
    check(await shownTabs(page) === NAV5, `${h}: التبويبات نفسها`, await shownTabs(page));
    check(await page.locator('#app-root[data-ro="lead"]').count() === 1 && await page.locator('#app-root [data-ro-hidden]').evaluateAll(xs => xs.every(x => x.hidden)), `${h}: للقراءة (أفعال التعديل مخفية)`);
  }
  /* المقاعد والبراندات صارتا زرّين في «الكيانات» (صفحة قراءة): الروابط القديمة تصل، وبلا أفعال تعديل */
  for (const [h, gv, sel] of [['#seats', 'councils', '.cc-card'], ['#brands', 'brands', '.bx-card']]) {
    await gotoHash(page, h);
    check(page.url().includes('#councils?gv=' + gv) && await page.locator(sel).count() > 0, `${h} ← «الكيانات»`, page.url());
    check(await page.locator('#ops-banner').count() === 0 && !(await visible(page, '#app-root [data-mut], #app-root [data-cc-request], #app-root [data-add-council], #app-root [data-new-brand]')), `${h}: للقراءة بلا شريط`);
  }
  await gotoHash(page, '#structure');
  check(await subTabs(page) === '' && await activeTab(page) === 'councils', 'القيادة: «الكيانات» مُضاءة ولا شريط فوق صفحة العمل', `${await subTabs(page)} ${await activeTab(page)}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/t2-lead-ops-page-${vp.width}.png`, fullPage: false });
  await noHScroll('صفحة تشغيل في القيادة');
  /* المفتاح بلوحة المفاتيح يعيد الأفعال في مكانها (الصفحة نفسها) */
  if (narrow) { await page.locator('.mode-opt[data-mode="ops"]').click(); }
  else { await page.locator('.mode-opt[data-mode="lead"]').focus(); await page.keyboard.press('ArrowLeft'); }
  await page.waitForFunction(() => document.body.dataset.navMode === 'ops');
  await page.waitForTimeout(400);
  check(await hashNow(page) === '#structure', 'التبديل إلى «التشغيل» يبقي الصفحة', await hashNow(page));
  if (!narrow) check(await page.evaluate(() => { const a = document.activeElement; return a?.classList.contains('mode-opt') && a.dataset.mode === 'ops' && a.getAttribute('aria-checked') === 'true'; }),
    'التركيز على خيار «التشغيل» المختار (لا يسقط إلى body)', await page.evaluate(() => document.activeElement?.outerHTML?.slice(0, 80)));
  check(await page.locator('#app-root[data-ro]').count() === 0, 'التشغيل: الأفعال عادت');
  check(await shownTabs(page) === NAV5, 'التشغيل: التبويبات نفسها', await shownTabs(page));
  check(await subTabs(page) === '' && await activeTab(page) === 'councils', 'التشغيل: «الكيانات» مُضاءة ولا شريط فوق صفحة العمل', `${await subTabs(page)} ${await activeTab(page)}`);

  console.log(`${TAG} (5) التشغيل للمالك: الأدوات ظاهرة، والبداية كما كانت`);
  check(await visible(page, '#btn-new'), '＋ إضافة ظاهرة');
  check(await visible(page, '#btn-tools'), 'قائمة ⚙ ظاهرة');
  check(await visible(page, '.util-link[data-nav="workbench"]'), 'الورش ظاهرة');
  check(await visible(page, '.util-link[data-nav="admin"]'), 'الإدارة ظاهرة');
  await gotoHash(page, '#board');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/l4-ops-${vp.width}.png`, fullPage: false });
  await noHScroll('التشغيل');
  if (page._errs.length) fail(`أخطاء JavaScript: ${page._errs.join(' | ').slice(0, 400)}`);
  await page.close();
  page = await boot(ctx, '', 'ops');
  check(await hashNow(page) === '#today' && await page.locator('[data-desk]').count() === 1, 'التشغيل: البداية «اليوم» (المكتب)', await hashNow(page));
  await page.close();
  page = await boot(ctx, '', 'lead');
  check(await hashNow(page) === '#home', 'العودة إلى القيادة: البداية #home', await hashNow(page));

  console.log(`${TAG} (6) مستخدم بلا «الملخص»: البداية «اليوم»، وصفحة التشغيل تُقرأ، ولا وجهة محجوبة في أي وضع`);
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', all_councils: true, views: ['workbench'] })));
  await gotoHash(page, '#seats');
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(700);
  check(await hashNow(page) === '#councils' && page.url().includes('gv=councils') && await page.locator('.cc-card').count() > 0 && await page.locator('#ops-banner').count() === 0, '#seats ← «كل المجالس» مقروءة وبلا شريط', page.url());
  const tabsNo = await shownTabs(page);
  check(!tabsNo.split(',').includes('overview') && tabsNo.startsWith('today,councils'), 'لا «الملخص» بلا صلاحيته، و«اليوم» أولاً ثم «الكيانات»', tabsNo);
  check(!(await subTabs(page)).split(',').includes('pf'), 'ولا «كل المحافظ» بلا صلاحيتها', await subTabs(page));
  await page.evaluate(() => history.replaceState(null, '', location.pathname));
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(600);
  check(await hashNow(page) === '#today', 'بلا «الملخص»: البداية «اليوم» حتى في القيادة', await hashNow(page));
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  if (page._errs.length) fail(`أخطاء JavaScript: ${page._errs.join(' | ').slice(0, 400)}`);
  await ctx.close();
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    try { await run(vp); } catch (e) { fail(`استثناء ${String(e.message).slice(0, 300)}`); }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص هيكل القيادة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «هيكل القيادة» سليم.');
