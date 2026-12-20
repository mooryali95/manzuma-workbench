/**
 * tests/e2e/plan-unify.e2e.mjs  (Q3 «الخطة صفحة واحدة»، الوضع المحلي)
 *  (1) تبويب «الخطة» يفتح #roadmap?pv=year بلا شريط فرعي في «القيادة».
 *  (2) الترويسة: هدف العام والمستهدفات السبع شريطاً مطوياً يتسع بنقرة (tx في الرابط ويبقى بعد التحميل)،
 *      وزر «🖨 الملف التنفيذي» يفتح صفحته الوثيقة.
 *  (3) العروض الثلاثة: السنة (المحافظ ومسار المنتجات والطاقة)، اللوحة (بطباعتها وCSV)، الجانت (وفلاتره تبقيه).
 *  (4) «التأسيس والتنفيذ» شريحة داخل السنة.
 *  (5) الروابط القديمة السبعة تُحوَّل بفلاترها (والملف التنفيذي واللقطات بمساريهما).
 *  (6) «اللقطات» من «الإدارة». (7) 390px بلا تمرير أفقي، ولا أخطاء JavaScript.
 *  Q3_SHOTS=<مجلد> يحفظ لقطات الشاشة (deviceScaleFactor 2).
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

const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', sort_order: 10, is_active: true, status: 'active' }],
  councils: [{ id: 'council_manzuma', org_id: 'org_m', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_foundation', key: 'foundation', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 20, council_id: 'council_manzuma' },
    { id: 'pf_vision', key: 'vision', name_ar: 'محفظة الرؤية', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 30, council_id: 'council_manzuma' }],
  brands: [{ id: 'b_ahl', name: 'بناء الأهلية', color: '#8A6D2F', is_active: true, org_id: 'org_m' }],
  concepts: [], products: [], initiatives: [], projects: [], decisions: [], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [], project_phases: []
};

const failures = [];
let TAG = '';
const check = (cond, msg, detail = '') => { if (cond) console.log(`  ✓ ${msg}`); else { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}${detail ? ' — ' + detail : ''}`); } return !!cond; };
const J = (x) => JSON.stringify(x);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); }
const psCounts = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-ps-count]')].map(e => [e.dataset.psCount, +e.textContent])));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const confirm = async (page) => { await page.waitForSelector('[data-imp="diff"]', { timeout: 5000 }); await page.locator('#modal-confirm').click(); await page.waitForTimeout(1100); };
const snap = (page) => page.evaluate(() => { const f = window.__manzuma.store.full; const liveP = (f.projects || []).filter(x => x.is_active !== false && !x.deleted_at);
  return { codes: (f.products || []).filter(x => x.ref_code).length, projects: liveP.length, targets: (f.annual_targets || []).length, plans: (f.annual_plans || []).length }; });

const SHOTS = process.env.Q3_SHOTS || '';
const hashOf = (page) => page.evaluate(() => location.hash);
const subTabs = (page) => page.$$eval('#section-tabs .hub-tab[data-tab]', xs => xs.map(x => x.dataset.tab).join(','));

async function run(page, vp) {
  TAG = `[${vp.width}px]`;
  const narrow = vp.width < 500;
  console.log(`${TAG} (0) زرع خطة 2027 (الجدول ثم النموذج)`);
  await page.goto(`${base}/index.html#admin?tab=plan2027`);
  await page.waitForSelector('[data-pi-apply]', { timeout: 15000 });
  await page.locator('[data-pi-apply]').click(); await confirm(page);
  await page.locator('[data-ps-apply]').click(); await confirm(page);
  check((await snap(page)).targets === 7, 'سبعة مستهدفات مزروعة');

  console.log(`${TAG} (1) التبويب يفتح الصفحة الموحدة بلا شريط فرعي (القيادة)`);
  await page.locator('a.nav-link[data-nav="plan"]').first().click().catch(async () => gotoHash(page, '#roadmap?pv=year'));
  await page.waitForSelector('[data-pu-head]', { timeout: 8000 });
  check(/^#roadmap\?pv=year/.test(await hashOf(page)), 'تبويب «الخطة» ← السنة', await hashOf(page));
  check(await subTabs(page) === '', 'بلا شريط فرعي', await subTabs(page));

  console.log(`${TAG} (2) الترويسة: الهدف والمستهدفات والملف التنفيذي`);
  await gotoHash(page, '#roadmap?pv=year&year=2027');
  check(/نقل منظومة من التأسيس إلى النمو/.test(await page.locator('[data-pu-head] [data-pd-goal]').innerText()), 'هدف العام في الترويسة');
  check(await page.locator('[data-pu-head] [data-pd-target]').count() === 7, 'المستهدفات السبع شريطاً');
  check(await page.locator('[data-pd-goal]').count() === 1 && await page.locator('[data-pd-target]').count() === 7, 'بلا تكرار في الجسم');
  check(await page.locator('[data-pu-targets]').getAttribute('data-open') === '0', 'الشريط مطوي افتراضياً');
  check(!(await page.locator('[data-pd-target] .pd-t-note').first().isVisible()), 'المطوي بلا شروح');
  await page.locator('[data-pu-tx]').click(); await page.waitForTimeout(250);
  check(await page.locator('[data-pu-targets]').getAttribute('data-open') === '1' && await page.locator('[data-pu-tx]').getAttribute('aria-expanded') === 'true', 'النقر يوسّع (aria-expanded)');
  check(await page.locator('[data-pd-target] .pd-t-note').first().isVisible(), 'الموسّع بشروحه');
  check(/tx=1/.test(await hashOf(page)), 'التوسيع في الرابط', await hashOf(page));
  await page.reload(); await page.waitForSelector('[data-pu-targets]', { timeout: 10000 });
  check(await page.locator('[data-pu-targets]').getAttribute('data-open') === '1', 'يبقى موسّعاً بعد التحميل');
  await page.locator('[data-pu-tx]').click(); await page.waitForTimeout(250);
  check(!/tx=1/.test(await hashOf(page)), 'الطيّ يزيل tx', await hashOf(page));
  const ex = await page.locator('[data-pu-exec]').getAttribute('href');
  check(/^#roadmap\?view=executive&/.test(ex) && /year=2027/.test(ex), 'زر «🖨 الملف التنفيذي» بالسنة', ex);
  await page.locator('[data-pu-exec]').click(); await page.waitForTimeout(800);
  check(/view=executive/.test(await hashOf(page)) && await page.locator('[data-part]').count() > 0, 'يفتح الملف التنفيذي بأقسامه (الطباعة والعرض فيه)');
  await page.goBack(); await page.waitForSelector('[data-pu-head]', { timeout: 8000 });

  console.log(`${TAG} (3) العروض الثلاثة`);
  await gotoHash(page, '#roadmap?pv=year&year=2027');
  check(await page.locator('[data-pu="year"] [data-pd="2027"] [data-pd-col]').count() === 3 && await page.locator('[data-pd-track]').count() === 11 && await page.locator('[data-pd-cap]').count() === 1, 'السنة: المحافظ الثلاث ومسار 11 منتجاً والطاقة');
  check(await page.locator('.pu-switch [aria-current="page"]').getAttribute('data-pv') === 'year', 'المبدّل على «السنة»');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/q3-year-${vp.width}.png`, fullPage: !narrow });
  await page.locator('.pu-switch [data-pv="board"]').click(); await page.waitForSelector('.cb-hero', { timeout: 8000 }); await page.waitForTimeout(400);
  check(/pv=board/.test(await hashOf(page)) && /year=2027/.test(await hashOf(page)), 'اللوحة بالسنة', await hashOf(page));
  check(await page.locator('[data-pu-head]').count() === 1 && await page.locator('[data-cb-print]').count() === 1 && await page.locator('[data-cb-csv]').count() === 1, 'اللوحة تحت الترويسة بطباعتها وCSV');
  if (SHOTS && !narrow) await page.screenshot({ path: `${SHOTS}/q3-board-${vp.width}.png` });
  await page.locator('.pu-switch [data-pv="gantt"]').click(); await page.waitForSelector('.rm-hero', { timeout: 8000 }); await page.waitForTimeout(400);
  check(/pv=gantt/.test(await hashOf(page)), 'الجانت', await hashOf(page));
  await page.locator('.rm-zoom [data-zoom="quarter"]').click(); await page.waitForTimeout(500);
  check(/pv=gantt/.test(await hashOf(page)) && /zoom=quarter/.test(await hashOf(page)) && await page.locator('.rm-hero').count() === 1, 'فلتر الجانت يبقيه في الجانت', await hashOf(page));
  if (SHOTS && !narrow) await page.screenshot({ path: `${SHOTS}/q3-gantt-${vp.width}.png` });

  console.log(`${TAG} (4) «التأسيس والتنفيذ» شريحة داخل السنة`);
  await gotoHash(page, '#roadmap?pv=year&year=2027');
  await page.locator('.pu-chip[data-ys="formation"]').click(); await page.waitForTimeout(700);
  check(/ys=formation/.test(await hashOf(page)) && await page.locator('.pu-chip[data-ys="formation"][aria-current]').count() === 1, 'الشريحة نشطة في الرابط', await hashOf(page));
  check(await page.locator('[data-pu-body] [data-found-card]').count() > 0 && await page.locator('[data-pu-head]').count() === 1, 'جسم التأسيس تحت الترويسة');
  await page.locator('.pu-chip[data-ys="deck"]').click(); await page.waitForTimeout(600);
  check(await page.locator('[data-pd-col]').count() === 3 && !/ys=/.test(await hashOf(page)), 'العودة إلى المحفظة');

  console.log(`${TAG} (5) الروابط القديمة السبعة تُحوَّل بفلاترها`);
  const OLD = [
    ['#roadmap?view=board&year=2027&bl=growth&bk=design&qt=2&z=quarter&f_c=council_manzuma', /^#roadmap\?pv=board&year=2027&bl=growth&bk=design&qt=2&z=quarter&f_c=council_manzuma/, '.cb-hero'],
    ['#roadmap?view=plan&year=2027&f_c=council_manzuma', /^#roadmap\?pv=year&year=2027&f_c=council_manzuma/, '[data-pd-col]'],
    ['#roadmap?view=executive&year=2027', /^#roadmap\?view=executive&year=2027/, '[data-part]'],
    ['#roadmap?view=formation&year=2027&f_o=', /^#roadmap\?pv=year&ys=formation&year=2027&f_o=/, '[data-found-card]'],
    ['#roadmap?view=annual&year=2027&f_o=', /^#roadmap\?pv=year&ys=annual&tx=1&year=2027&f_o=/, '[data-ap-scope]'],
    ['#roadmap?zoom=quarter&h=late', /^#roadmap\?pv=gantt&zoom=quarter&h=late/, '.rm-hero'],
    ['#snapshots', /^#snapshots/, '#app-root > *']];
  for (const [from, to, sel] of OLD) {
    await gotoHash(page, from);
    const ok = await page.waitForSelector(sel, { timeout: 8000 }).then(() => true, () => false);
    check(to.test(await hashOf(page)) && ok, `${from} ←`, await hashOf(page));
  }
  check(await page.locator('[data-pu-targets]').getAttribute('data-open').catch(() => '') === '', 'اللقطات خارج الصفحة الموحدة');
  await gotoHash(page, '#roadmap?view=annual&year=2027&f_o=');
  check(await page.locator('[data-pu-targets]').getAttribute('data-open') === '1', 'الخطط السنوية: المستهدفات موسّعة');
  await gotoHash(page, '#roadmap?view=board&year=2027&bl=growth');
  check(await page.locator('.cb-lane').count() >= 1 && /bl=growth/.test(await hashOf(page)), 'فلتر المسار يعمل بعد التحويل');

  console.log(`${TAG} (5b) المستهدفات الموسّعة (tx) تبقى عبر فلاتر الأجسام المضمّنة`);
  const txKept = async (what) => {
    check(/(^|[?&])tx=1(&|$)/.test(await hashOf(page)), `${what}: tx=1 في الرابط`, await hashOf(page));
    await page.reload(); await page.waitForSelector('[data-pu-targets]', { timeout: 10000 }); await page.waitForTimeout(500);
    check(await page.locator('[data-pu-targets]').getAttribute('data-open') === '1', `${what}: موسّع بعد التحميل`);
  };
  const expand = async () => { if (await page.locator('[data-pu-targets]').getAttribute('data-open') !== '1') { await page.locator('[data-pu-tx]').click(); await page.waitForTimeout(250); } };
  await gotoHash(page, '#roadmap?pv=gantt&year=2027'); await page.waitForSelector('.rm-hero');
  await expand();
  await page.locator('.rm-zoom [data-zoom="quarter"]').click(); await page.waitForTimeout(600);
  await txKept('فلتر الجانت');
  await page.locator('.rm-search input').fill('الأيتام'); await page.waitForTimeout(900);
  check(/rq=/.test(await hashOf(page)), 'بحث الجانت في الرابط', await hashOf(page));
  await txKept('بحث الجانت');
  await gotoHash(page, '#roadmap?pv=board&year=2027'); await page.waitForSelector('.cb-hero');
  await expand();
  await page.locator('[data-kind-toggle]').first().click(); await page.waitForTimeout(600);
  check(/bk=/.test(await hashOf(page)), 'فلتر اللوحة في الرابط', await hashOf(page));
  await txKept('فلتر اللوحة');
  await gotoHash(page, '#roadmap?pv=year&year=2027'); await page.waitForSelector('[data-pd-col]');
  await expand();
  await page.locator('.fp-gbtn[data-g="pf"]').click();
  await page.locator('input[data-gk="pf"][value="pf_growth"]').check();
  await page.waitForTimeout(400);
  await page.locator('[data-done]:visible').first().click().catch(() => {});
  await page.waitForTimeout(600);
  check(/f_pf=pf_growth/.test(await hashOf(page)), 'فلتر السنة في الرابط', await hashOf(page));
  await txKept('فلتر السنة');
  await gotoHash(page, '#roadmap?pv=year&year=2027&f_pf=');

  console.log(`${TAG} (6) «اللقطات» من «الإدارة»`);
  await gotoHash(page, '#admin?tab=works');   /* R5: «الإدارة» تبدأ بالأعمال (structure صار #build) */
  const snapA = page.locator('.adm-tabs a[data-tab="snapshots"]');
  check(await snapA.count() === 1, 'تبويب «اللقطات» في الإدارة');
  await snapA.click(); await page.waitForTimeout(800);
  check(/^#snapshots/.test(await hashOf(page)), 'يفتح #snapshots', await hashOf(page));
  check(await page.locator('.nav-link.active[data-nav="plan"]').count() === 0, '«الخطة» لا تُبرز للقطات');

  console.log(`${TAG} (7) 390px وبلا تمرير أفقي`);
  for (const h of ['#roadmap?pv=year&year=2027', '#roadmap?pv=year&year=2027&tx=1', '#roadmap?pv=board&year=2027', '#roadmap?pv=gantt', '#roadmap?pv=year&ys=formation&year=2027']) {
    await gotoHash(page, h); await page.waitForTimeout(300);
    check(await overflow(page) <= 0, `${h}: بلا تمرير أفقي`, `${await overflow(page)}px`);
  }
  if (SHOTS && narrow) { await gotoHash(page, '#roadmap?pv=year&year=2027'); await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `${SHOTS}/q3-year-${vp.width}.png` }); }
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: SHOTS ? 2 : 1 });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */ sessionStorage.setItem('e2e_seeded', '1'); }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await run(page, vp);
    check(!errs.length, 'بلا أخطاء JavaScript', errs.slice(0, 3).join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل ${failures.length}:\n` + failures.join('\n')); process.exit(1); }
console.log('\n«الخطة صفحة واحدة»: كل الفحوص سليمة.');
