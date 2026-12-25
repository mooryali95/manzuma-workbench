/**
 * tests/e2e/tabs.e2e.mjs  (V2 «التبويبات الثابتة»، T4 ب: خمسة)
 * خمسة تبويبات بالترتيب (اليوم · الملخص · الكيانات · الموارد · الخطة) يتبع محتواها المستوى:
 * الوجهة الأفقية في «منظومة قيمة» ونسخة الكيان داخله، والتبويب ثابت عند تبديل المستوى؛ تبديل التبويب يحمل f_o/f_b؛
 * المسارات القديمة تُبرز تبويبها؛ و«الكيانات» كل الكيانات دائماً؛ أيقونتا الورش والإدارة خارج المستوى؛ المحجوب لا يرى المحجوب؛ 390px بلا تمرير أفقي.
 *   node tests/e2e/tabs.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const hashOf = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const bar = async (page) => short(await page.locator('#level-bar').innerText().catch(() => ''), 300);
const crumbs = (page) => page.$$eval('#level-bar .lv-crumb', xs => xs.filter(x => x.offsetParent !== null || true).map(x => x.textContent.trim()));
const current = (page) => page.locator('#level-bar .lv-crumb[aria-current]').innerText().catch(() => '');
async function gotoHash(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForTimeout(600);
}
async function lastToast(page) { return page.$$eval('.toast', xs => xs.map(x => x.textContent).join(' | ')).catch(() => ''); }
async function clearToasts(page) { await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove())); }
/* على 390px تُخفى الفتات العليا: الاختيار عبر «…» */
async function viaMore(page, name) {
  await page.locator('#level-bar [data-lv-more]').click();
  await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  await page.locator('.lv-menu .lv-mi', { hasText: name }).first().click();
  await page.waitForTimeout(600);
}
async function crumb(page, level, name) {
  const c = page.locator(`#level-bar .lv-crumb[data-lv-crumb="${level}"]`);
  if (await c.isVisible()) { await c.click(); await page.waitForTimeout(600); } else await viaMore(page, name);
}
async function pick(page, from, name) {
  const d = page.locator(`#level-bar .lv-drop[data-from="${from}"]`);
  if (!(await d.isVisible())) return viaMore(page, name);
  await d.click();
  await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  await page.locator('.lv-menu .lv-mi', { hasText: name }).first().click();
  await page.waitForTimeout(600);
}
const rootText = (page) => page.locator('#app-root').innerText().catch(() => '');
const tabs = (page) => page.$$eval('.main-nav .nav-link[data-nav]', xs => xs.map(x => x.dataset.nav));
const activeTab = (page) => page.$$eval('.main-nav .nav-link.active, .util-nav .util-link.active', xs => xs.map(x => x.dataset.nav).join(','));
async function clickTab(page, key) {
  await page.locator(`.main-nav .nav-link[data-nav="${key}"]`).click();
  await page.waitForTimeout(700);
}
const ORDER = ['today', 'overview', 'councils', 'resources', 'plan'];   /* T4 ب: «الكيانات» تجمع المجالس والمحافظ والبراندات (المفتاح councils) */
/* الوجهة الأفقية ← وجهة الكيان */
/* «الكيانات» كل الكيانات دائماً، والكيان الواحد صفحته #org */
const TOPV = { today: /^#today/, overview: /^#home/, councils: /^#councils\?f_o=$/, resources: /^#resources/, plan: /^#roadmap\?pv=year/ };
const ORGV = { today: /^#today/, overview: /^#(home|org)\?/, councils: /^#org\?(.*&)?o=org_m/, resources: /^#resources/, plan: /^#roadmap\?pv=year/ };

async function t1(page) {
  console.log(`${TAG} (1) خمسة تبويبات بالترتيب («اليوم» أولاً)، والأيقونتان خارجها`);
  await gotoHash(page, '#lenses?lv=org&f_o=');
  check((await tabs(page)).join(',') === ORDER.join(','), 'خمسة تبويبات بالترتيب', (await tabs(page)).join(','));
  const labels = await page.$$eval('.main-nav .nav-link', xs => xs.map(x => x.querySelector('span:not(.nav-badge)').textContent.trim()));
  check(labels.join('|') === 'اليوم|الملخص|الكيانات|الموارد|الخطة', 'الأسماء العربية', labels.join('|'));
  const util = await page.$$eval('.util-nav .util-link', xs => xs.map(x => [x.dataset.nav, x.getAttribute('aria-label'), x.getAttribute('title') || '']));
  check(util.map(u => u[0]).join(',') === 'workbench,admin', 'أيقونتا الورش والإدارة («اليوم» صار تبويباً باسمه)', JSON.stringify(util));
  check(util.every(u => u[1] && u[2].startsWith(u[1])), 'لكل أيقونة اسم لقارئ الشاشة وتلميح', JSON.stringify(util));
  check(await page.locator('.main-nav .util-link, #level-bar .util-link').count() === 0, 'الأيقونات خارج التبويبات وخارج شريط المستوى');
}

async function t2(page) {
  console.log(`${TAG} (2) كل تبويب: أفقي في القمة، ونسخة الكيان داخله، والتبويب ثابت`);
  for (const k of ORDER) {
    await gotoHash(page, '#lenses?lv=org&f_o=');
    await clickTab(page, k);
    let h = await hashOf(page);
    check(TOPV[k].test(h) && !/f_o=org/.test(h), `${k}: الوجهة الأفقية في «منظومة قيمة»`, h);
    check(await activeTab(page) === k, `${k}: التبويب مُبرز`, await activeTab(page));
    const before = await rootText(page);
    await pick(page, 'top', 'منظومة الخبرة');
    h = await hashOf(page);
    check(ORGV[k].test(h) && /f_o=org_m/.test(h), `${k}: تبديل المستوى ← نسخة الكيان`, h);
    check(await activeTab(page) === k, `${k}: التبويب باقٍ بعد تبديل المستوى`, await activeTab(page));
    const after = await rootText(page);
    check((k === 'plan' || after !== before) && after.length > 10, `${k}: المحتوى تغيّر`, short(after));
    if (['overview', 'councils'].includes(k)) check(!/مجلس نهر|براند الضفة/.test(after), `${k}: لا عناصر من كيان آخر`, short(after, 300));
    if (k === 'councils') for (const [t, yes, no] of [['councils', /مجلس الأفق/, /مجلس نهر/], ['portfolios', /محفظة الأفق/, /محفظة نهر/], ['brands', /براند الأفق/, /براند الضفة/], ['tree', /مجلس الأفق/, /مجلس نهر/]]) {
      await page.locator(`[data-og-tabs] a[data-tab="${t}"]`).click(); await page.waitForTimeout(600);
      const g = await page.locator('[data-og-body]').innerText().catch(() => '');
      check(yes.test(g) && !no.test(g), `الكيان ← ${t}: ما للكيان وحده`, short(g, 300));
      check(await activeTab(page) === k, `الكيان ← ${t}: «الكيانات» مُضاءة`, await activeTab(page));
    }
    if (k === 'councils') await gotoHash(page, '#org?o=org_m&f_o=org_m');
    await crumb(page, 'top', 'منظومة قيمة');
    h = await hashOf(page);
    check(await activeTab(page) === k, `${k}: العودة إلى القمة تبقي التبويب`, await activeTab(page) + ' ' + h);
    if (k !== 'resources' && k !== 'plan') check(TOPV[k].test(h), `${k}: والوجهة الأفقية تعود`, h);
  }
}

async function t3(page) {
  console.log(`${TAG} (3) تبديل التبويب يبقي المستوى في الرابط`);
  for (const k of ORDER) {
    await gotoHash(page, '#board?f_o=org_m&f_b=br_a');
    await clickTab(page, k);
    const h = await hashOf(page);
    if (k === 'councils') check(/f_o=$/.test(h) && !/f_b=br_a/.test(h), 'councils: كل الكيانات دائماً، بلا الكيان ولا براندة', h);
    else check(/f_o=org_m/.test(h) && /f_b=br_a/.test(h), `${k}: f_o وf_b محمولان`, h);
    check(await activeTab(page) === k, `${k}: مُبرز`, await activeTab(page));
  }
  await gotoHash(page, '#seats?f_o=org_m');
  check(/^#org\?.*o=org_m.*tab=councils|^#org\?.*tab=councils.*o=org_m/.test(await hashOf(page)), '#seats?f_o=org_m ← مجالس الكيان', await hashOf(page));
  const sub = await page.$$eval('[data-og-tabs] a', xs => xs.map(x => x.getAttribute('href')));
  check(sub.length === 5 && sub.every(x => /f_o=org_m/.test(x)), 'تبويبات الكيان الخمسة تحمل المستوى', sub.join(' '));
  await gotoHash(page, '#board?f_o=&f_b=');
}

async function t4(page) {
  console.log(`${TAG} (4) المسارات القديمة تُبرز تبويبها`);
  const R = { '#lenses': 'councils', '#tree?mode=big': 'councils', '#councils': 'councils', '#brands': 'councils', '#map': 'councils', '#seats': 'councils', '#reqs': 'councils',
    '#roadmap?view=board': 'plan', '#lenses?lv=council': 'councils', '#lenses?lv=org': 'overview', '#board': 'councils', '#structure': 'councils', '#relations': 'councils', '#orbit': 'councils',
    '#resources': 'resources', '#snapshots': 'admin', '#matrix': 'councils', '#risks': 'councils', '#entities': 'councils', '#org?o=org_n': 'councils', '#structure?fh=late&f_o=': 'overview', '#structure?fh=late&f_o=&bk=councils': 'councils' };
  for (const [h, k] of Object.entries(R)) {
    await gotoHash(page, h);
    check(await activeTab(page) === k, `${h} ← ${k}`, await activeTab(page));
    check(await page.locator('#app-root > *').count() > 0, `${h}: الصفحة مرسومة`);
  }
  await gotoHash(page, '#board?f_o=');
}

async function t5(page) {
  console.log(`${TAG} (5) أيقونات اليوم والورش والإدارة تعمل (الورش والإدارة خارج المستوى، واليوم داخله · R1)`);
  await gotoHash(page, '#board?f_o=org_m');
  for (const [k, re] of [['today', /^#today/], ['workbench', /^#workshops/], ['admin', /^#admin/]]) {
    await page.locator(k === 'today' ? '.main-nav .nav-link[data-nav="today"]' : `.util-nav .util-link[data-nav="${k}"]`).click();
    await page.waitForTimeout(700);
    const h = await hashOf(page);
    /* R1: «اليوم» داخل المستوى (يحمله في الرابط بلا ملاحظة)؛ الورش والإدارة خارجه */
    const inLevel = k === 'today';
    check(re.test(h) && (inLevel ? /f_o=org_m/.test(h) : !/f_o=/.test(h)), `${k}: يفتح صفحته ${inLevel ? 'بالمستوى' : 'بلا مستوى'} في الرابط`, h);
    check(await activeTab(page) === k, `${k}: الأيقونة مُبرزة ولا تبويب`, await activeTab(page));
    check(await page.locator('#level-bar[data-outside="1"]').count() === (inLevel ? 0 : 1), `${k}: ${inLevel ? 'داخل المستوى' : '«خارج المستوى»'}`, await bar(page));
  }
  const href = await page.locator('.main-nav .nav-link[data-nav="overview"]').getAttribute('href');
  check(/f_o=org_m/.test(href), 'من خارج المستوى تعود التبويبات إلى آخر مستوى', href);
  await page.locator('.main-nav .nav-link[data-nav="today"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  check(/^#today/.test(await hashOf(page)), 'لوحة المفاتيح: Enter على أيقونة «اليوم»', await hashOf(page));
  await gotoHash(page, '#board?f_o=');
}

async function t6(page, vp) {
  console.log(`${TAG} (6) بلا تمرير أفقي`);
  for (const h of ['#lenses?lv=org', '#org?o=org_m', '#councils?f_o=org_m', '#today', '#roadmap?view=board']) {
    await gotoHash(page, h);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${h}: لا تمرير أفقي`);
  }
  const boxes = await page.$$eval('.main-nav .nav-link, .util-nav .util-link', xs => xs.map(x => { const r = x.getBoundingClientRect(); return [x.dataset.nav, Math.round(r.left), Math.round(r.right), r.width > 0]; }));
  check(boxes.length === 7 && boxes.every(b => b[3] && b[1] >= -1 && b[2] <= vp.width + 1), 'التبويبات الخمسة والأيقونتان داخل الشاشة', JSON.stringify(boxes));
}

async function t7(page) {
  console.log(`${TAG} (7) المستخدم المحجوب لا يرى التبويبات المحجوبة`);
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', rows: [], all_councils: true, views: [] })));
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(500);
  check((await tabs(page)).join(',') === 'today,councils,resources', 'بلا هيكل ولا محافظ: اليوم والكيانات والموارد وحدها', (await tabs(page)).join(','));
  const util = await page.$$eval('.util-nav .util-link', xs => xs.map(x => x.dataset.nav));
  check(util.join(',') === '', 'الورش للكاتب والإدارة لمن يرى الهيكل', util.join(','));
  const ch = await page.locator('.main-nav .nav-link[data-nav="councils"]').getAttribute('href');
  check(/^#councils/.test(ch), '«الكيانات» تفتح أول صفحة مسموحة', ch);
  await gotoHash(page, '#seats?f_o=');
  const sub = await page.$$eval('#section-tabs a.hub-tab', xs => xs.map(x => x.dataset.tab));
  check(sub.join(',') === 'entities,councils,brands', 'الشريط الفرعي يُخفي «كل المحافظ» المحجوب', sub.join(','));
  await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await gotoHash(page, '#board');
  await page.waitForTimeout(300);
  const toasts = await page.$$eval('.toast', xs => xs.map(x => x.textContent).join(' | '));
  check(!/^#board/.test(await hashOf(page)), 'الصفحة المحجوبة (#board) تُحوَّل', await hashOf(page));
  check(/غير متاحة لحسابك/.test(toasts), 'بالتنبيه المعتاد', toasts);
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(400);
}


/* هاتف لمسي (pointer:coarse، أهداف 44px) بعرض 390 وشارتا المهام والطابور ظاهرتان: الترويسة داخل الشاشة بلا قصّ */
async function touchHeader({ touch = true, wide = false } = {}) {
  TAG = touch ? '[390px لمس]' : '[390px خط أعرض]';
  console.log(`${TAG} (8) الترويسة على هاتف لمسي مع شارتي المهام والطابور`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 3 : 1, serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (!sessionStorage.getItem('e2e_seeded')) {
      localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops'); sessionStorage.setItem('e2e_seeded', '1');
    }
  }, FIXTURE);
  const page = await ctx.newPage();
  try {
    await page.goto(`${base}/index.html#board?f_o=org_m`);
    await page.waitForSelector('#app-root > *', { timeout: 15000 });
    await page.waitForTimeout(500);
    /* خطوط CI أعرض قليلاً: نحاكيها بتكبير النص وتباعد الحروف ~6% لإثبات هامش الترويسة */
    if (wide) await page.addStyleTag({ content: 'html{font-size:106% !important} body *{letter-spacing:.05em !important}' });
    check(await page.evaluate(() => matchMedia('(pointer:coarse)').matches) === touch, touch ? 'المتصفح يحاكي مؤشراً لمسياً' : 'مؤشر دقيق بخط أعرض');
    await ctx.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    const r = await page.evaluate(() => window.__mw?.store?.actUpdate('concepts', 'k_m1', { name: 'مفهوم الأفق دون اتصال' }).then(() => true, e => e.message));
    await page.waitForTimeout(400);
    await page.evaluate(() => { const b = document.getElementById('nav-tasks-badge'); if (b) { b.hidden = false; b.textContent = '12'; } });
    check(r === true && await page.locator('#outbox-badge').isVisible(), 'شارة الطابور ظاهرة', String(r));
    check(await page.locator('#nav-tasks-badge').isVisible(), 'شارة المهام ظاهرة');
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const iw = await page.evaluate(() => innerWidth);
    check(ov <= 0 && iw === 390, 'بلا تمرير أفقي ولا تصغير للصفحة', `${ov}px، العرض ${iw}`);
    for (const h of ['#concept?id=k_m1', '#portfolio?pf=pf_m1', '#item?id=w_a', '#board?f_o=org_m']) {
      await gotoHash(page, h);
      const o2 = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, innerWidth]);
      check(o2[0] <= 0 && o2[1] === 390, `${h}: بلا تمرير أفقي مع الشارتين`, JSON.stringify(o2));
    }
    /* هامش مضمون: عناصر سطر الأدوات تترك ≥24px فارغة حتى بالخط الأعرض */
    const sl = await page.evaluate(() => { const r = document.querySelector('.app-header .rhs'); const k = [...r.children].filter(x => x.getClientRects().length && x.getBoundingClientRect().width && getComputedStyle(x).position !== 'fixed');
      const g = parseFloat(getComputedStyle(r).columnGap) || 0; return Math.round(innerWidth - k.reduce((a, x) => a + x.getBoundingClientRect().width, 0) - g * (k.length - 1)); });
    check(sl >= (touch ? 0 : 24), `هامش الترويسة ${sl}px`, String(sl));   /* اللمسي: أهداف 44px، وسطر الأدوات يلتف إن ضاق */
    const lb = await page.evaluate(() => { const c = document.querySelector('#level-bar .lv-crumb[aria-current]'); const r = c?.getBoundingClientRect(); return r ? [Math.round(r.width), c.scrollWidth, c.clientWidth] : null; });
    check(lb && lb[0] >= 24, 'شريط المستوى ظاهر غير منسحق', JSON.stringify(lb));
    const bad = await page.evaluate(() => [...document.querySelectorAll('#shell-header .util-link, #shell-header #btn-search, #shell-header #btn-tools, #shell-header #btn-account, #shell-header #outbox-badge, #shell-header #btn-new, #nav-tasks-badge')]
      .filter(x => x.getClientRects().length).map(x => { const r = x.getBoundingClientRect(); return [x.id || x.dataset.nav, Math.round(r.left), Math.round(r.right), Math.round(r.width), Math.round(r.height)]; })
      .filter(([, l, rr]) => l < -1 || rr > innerWidth + 1));
    check(!bad.length, 'لا عنصر مقصوص خارج الشاشة', JSON.stringify(bad));
    const hit = await page.$$eval('.util-nav .util-link', xs => xs.map(x => { const r = x.getBoundingClientRect(); return [x.dataset.nav, Math.round(r.width), Math.round(r.height)]; }));
    if (touch) check(hit.length === 2 && hit.every(h => h[1] >= 44 && h[2] >= 44), 'أهداف لمس 44px للأيقونات', JSON.stringify(hit));
    await page.locator('.main-nav .nav-link[data-nav="today"]')[touch ? 'tap' : 'click']();
    await page.waitForTimeout(500);
    check(/#today/.test(await hashOf(page)), 'النقر على «اليوم» يعمل', await hashOf(page));
  } catch (e) { fail(`touchHeader: استثناء ${short(e.message, 300)}`); }
  await ctx.close();
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* Q2: الفحص للتبويبات الستة كلها (وضع «التشغيل»؛ «القيادة» في modes.e2e) */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#lenses?lv=org`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    await page.waitForSelector('#level-bar .lv-crumb', { timeout: 5000 }).catch(() => {});
    for (const s of [t1, t2, t3, t4, t5, t6, t7]) {
      try { await s(page, vp); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); await page.keyboard.press('Escape').catch(() => {}); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
  await touchHeader();
  await touchHeader({ touch: false, wide: true });
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص التبويبات (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص التبويبات الستة سليم.');
