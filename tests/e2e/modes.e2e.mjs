/**
 * tests/e2e/modes.e2e.mjs  (Q2 «الوضعان: القيادة / التشغيل»)
 * T2: الوضعان بهيكل واحد (التبويبات والأشرطة الفرعية نفسها)؛ «القيادة» افتراضياً بلا أدوات الترويسة؛ المفتاح بلوحة المفاتيح ويبقى بعد التحميل؛
 * الروابط المباشرة لصفحات التشغيل تعمل بلا شريط «صفحة تشغيل» وتُبرز تبويبها؛ ترحيل «المتقدم» القديم؛ 390px بلا تمرير أفقي.
 *   node tests/e2e/modes.e2e.mjs   (Q2_SHOTS=<مجلد> لالتقاط صور الترويسة)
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
const menuModeOf = (page) => page.$$eval('.acct-pop .mode-mi[aria-checked="true"]', xs => xs.map(x => x.dataset.mode).join(','));
/* L4: المفتاح في الترويسة، إلا «التشغيل» على الهاتف فيعود إلى قائمة الحساب */
async function setMode(page, m) {
  /* في «التشغيل» على الهاتف يعود المفتاح إلى قائمة الحساب (السطر يضيق بالأدوات) */
  const opt = page.locator(`.mode-opt[data-mode="${m}"]`);
  if (await opt.isVisible()) await opt.click();
  else { await page.locator('#btn-account').click(); await page.locator(`.acct-pop .mode-mi[data-mode="${m}"]`).click(); }
  await page.waitForFunction(x => document.body.dataset.navMode === x, m);
  await page.waitForTimeout(300);
}
const SHOTS = process.env.Q2_SHOTS || '';

async function run(vp) {
  TAG = `[${vp.width}px]`;
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (!sessionStorage.getItem('e2e_seeded')) {
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      sessionStorage.setItem('e2e_seeded', '1');
    }
  }, FIXTURE);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
  await page.goto(`${base}/index.html#board`);
  const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
  if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ')}`); await ctx.close(); return; }
  await page.waitForTimeout(700);
  const noHScroll = async (what) => check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${what}: بلا تمرير أفقي`);

  console.log(`${TAG} (1) القيادة افتراضياً: التبويبات نفسها («اليوم» أولاً) والأشرطة الفرعية نفسها`);
  check(await menuModeOf(page) === 'lead', 'الوضع الافتراضي «القيادة»', await menuModeOf(page));
  /* T2: تنقل واحد في الوضعين: اليوم · الملخص · الكيانات · الموارد · الخطة */
  check(await shownTabs(page) === 'today,overview,councils,resources,plan', 'التبويبات الخمسة', await shownTabs(page));
  check(await utilKeys(page) === 'workbench,admin', 'T2: الورش والإدارة وجهتان في الوضعين', await utilKeys(page));
  check(!(await page.locator('#btn-new').isVisible()) && await page.locator('#tools-pop [data-optools-group]').count() <= 1, 'القيادة: بلا «＋ إضافة»، و⚙ صفحات قراءة وحدها');
  check(await subTabs(page) === '', 'صفحات العمل بلا شريط فرعي', await subTabs(page));
  const leadTools = await page.$$eval('#tools-pop [data-optool]', xs => xs.map(x => x.dataset.optool).join(','));
  check(leadTools === 'structure,build,map,orbit,matrix', '⚙ في القيادة: صفحات القراءة', leadTools);
  await gotoHash(page, '#councils');
  check(await subTabs(page) === 'entities*,councils,pf,brands,tree', 'الكيانات: خمسة أزرار في الوضعين', await subTabs(page));
  await gotoHash(page, '#seats');
  check(await subTabs(page) === 'entities,councils*,pf,brands,tree', 'المقاعد ← «كل المجالس»', await subTabs(page));
  check(await page.locator('#ops-banner').count() === 0, 'المقاعد: لا شريط «صفحة تشغيل»');
  check(await page.locator('#app-root [data-lead-page]').count() === 1 && await page.locator('[data-add-council], [data-cc-request]').count() === 0, 'المقاعد في القيادة للقراءة');
  await gotoHash(page, '#roadmap?view=board');
  /* Q3: «الخطة» صفحة واحدة: لا شريط فرعي، والمبدّل (السنة · اللوحة · الجانت · البطاقات) والملف التنفيذي داخلها */
  check(await subTabs(page) === '', 'الخطة: صفحة واحدة بلا شريط فرعي', await subTabs(page));
  check(await page.locator('.pu-switch [data-pv]').count() === 4 && await page.locator('[data-pu-exec]').count() === 1, 'الخطة: المبدّل بأربعة عروض وزر الملف التنفيذي');
  await gotoHash(page, '#home');
  check(await subTabs(page) === '', 'الملخص صفحة واحدة بلا شريط فرعي', await subTabs(page));
  const narrow = vp.width <= 420;
  const sw = page.locator('.mode-sw');
  check(await sw.getAttribute('role') === 'radiogroup', 'المفتاح radiogroup');
  check(await menuModeOf(page) === 'lead', 'قائمة الحساب تعرف الوضع', await menuModeOf(page));
  check(await sw.isVisible(), 'المفتاح ظاهر في الترويسة');
  if (narrow) {
    const box = await sw.boundingBox();
    check(box && box.x >= 0 && box.x + box.width <= vp.width, 'L4: المفتاح داخل الشاشة على الجوال', JSON.stringify(box));
  } else {
    await page.locator('#btn-account').focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const f0 = await page.evaluate(() => { const a = document.activeElement; return a && a.closest('#acct-pop') && a.offsetParent !== null ? a.textContent.trim() : ''; });
    check(!!f0, 'قائمة الحساب بلوحة المفاتيح: التركيز داخلها على بند ظاهر', f0);
    await page.keyboard.press('ArrowDown');
    const f1 = await page.evaluate(() => { const a = document.activeElement; return a && a.closest('#acct-pop') ? a.textContent.trim() : ''; });
    check(!!f1 && f1 !== f0, 'السهم ينقل إلى البند التالي', f0 + ' → ' + f1);
    await page.keyboard.press('Escape');
  }
  await gotoHash(page, '#brands');
  check(await subTabs(page) === 'entities,councils,pf,brands*,tree', 'البراندات ← «كل البراندات» في القيادة', await subTabs(page));
  await gotoHash(page, '#home');
  await noHScroll('القيادة');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/q2-lead-${vp.width}.png`, clip: { x: 0, y: 0, width: vp.width, height: vp.width < 500 ? 844 : 260 } });

  console.log(`${TAG} (2) رابط مباشر لصفحة تشغيل يعمل في القيادة: تبويبه نشط، بلا شريط «صفحة تشغيل»`);
  for (const [h, tab] of [['#resources', 'resources'], ['#matrix', 'councils'], ['#relations', 'councils'], ['#map?mt=rel', 'councils']]) {
    await gotoHash(page, h);
    check(await shownTabs(page) === 'today,overview,councils,resources,plan', `${h}: التبويبات نفسها`, await shownTabs(page));
    check(await activeTab(page) === tab, `${h}: تبويبه «${tab}» نشط`, await activeTab(page));
    check(await page.locator('#app-root > *').count() > 0, `${h}: الصفحة رُسمت`);
    check(await page.locator('#ops-banner').count() === 0 && !/صفحة تشغيل/.test(await page.locator('body').innerText()), `${h}: لا شريط «صفحة تشغيل»`);
  }
  await gotoHash(page, '#board');
  check(await shownTabs(page) === 'today,overview,councils,resources,plan', 'بعد المغادرة التبويبات كما هي', await shownTabs(page));

  console.log(`${TAG} (3) التبديل إلى التشغيل بلوحة المفاتيح، والبقاء بعد التحميل`);
  if (narrow) await setMode(page, 'ops');
  else {
    await page.locator('.mode-opt[data-mode="lead"]').focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(400);
    check(await page.evaluate(() => document.activeElement?.dataset?.mode) === 'ops', 'التركيز على الخيار المختار');
  }
  check(await menuModeOf(page) === 'ops', (narrow ? 'النقر' : 'السهم') + ' ينقل إلى «التشغيل»', await menuModeOf(page));
  check(await shownTabs(page) === 'today,overview,councils,resources,plan', 'التشغيل: التبويبات نفسها', await shownTabs(page));
  check(await subTabs(page) === '', 'التشغيل: صفحات العمل بلا شريط فرعي', await subTabs(page));
  const opsTools = await page.$$eval('#tools-pop [data-optool]', xs => xs.map(x => x.dataset.optool));
  check(leadTools.split(',').every(k => opsTools.includes(k)) && opsTools.length >= leadTools.split(',').length, '⚙ في التشغيل: صفحات القيادة وزيادة', opsTools.join(','));
  await gotoHash(page, '#roadmap?view=board');
  check(await subTabs(page) === '', 'Q3: الخطة بلا شريط فرعي في التشغيل أيضاً', await subTabs(page));
  await gotoHash(page, '#admin?tab=works');   /* R5: «الإدارة» تبدأ بالأعمال (structure صار #build) */
  check(await page.locator('.adm-tabs a[data-tab="snapshots"][href^="#snapshots"]').count() === 1, 'Q3: «اللقطات» من «الإدارة»');
  check(await page.locator('#ops-banner').count() === 0, 'التشغيل: لا شريط «صفحة تشغيل»');
  check(await page.locator('#app-root[data-ro]').count() === 0, 'التشغيل: الإدارة بأفعالها');
  check(await page.locator('[data-sec="advanced"]').count() === 0, 'لا زر «المتقدم» بعد اليوم');
  await noHScroll('التشغيل');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/q2-ops-${vp.width}.png`, clip: { x: 0, y: 0, width: vp.width, height: vp.width < 500 ? 844 : 260 } });
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(700);
  check(await menuModeOf(page) === 'ops' && (await shownTabs(page)).split(',').length === 5, 'الوضع محفوظ بعد إعادة التحميل', await modeOf(page));
  await setMode(page, 'lead');
  check(await menuModeOf(page) === 'lead' && await shownTabs(page) === 'today,overview,councils,resources,plan', 'النقر يعيد «القيادة» بالتبويبات نفسها', await shownTabs(page));

  console.log(`${TAG} (4) ترحيل تفضيل «المتقدم» القديم`);
  await page.evaluate(() => { localStorage.removeItem('wb_nav_mode'); localStorage.setItem('wb_nav_advanced', '1'); });
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(700);
  check(await menuModeOf(page) === 'ops', 'المتقدم القديم ← «التشغيل»', await modeOf(page));
  if (errs.length) fail(`أخطاء JavaScript: ${errs.join(' | ').slice(0, 400)}`);
  await ctx.close();
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    try { await run(vp); } catch (e) { fail(`استثناء ${String(e.message).slice(0, 300)}`); }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الوضعين (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الوضعين «القيادة | التشغيل» سليم.');
