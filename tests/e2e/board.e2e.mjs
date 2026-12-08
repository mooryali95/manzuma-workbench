/**
 * tests/e2e/board.e2e.mjs  (S3 · لوحة المجلس)
 * فحص طرفي لـ#roadmap?view=board&year=2027:
 *  (a) المسارات الأربعة والصفوف بمراحلها الملوّنة ومعالمها ◆، والمقترح بإطار متقطع.
 *  (b) الفلترة: فلتر المسار من filter-panel يُكتب في الرابط ويبقى بعد إعادة التحميل؛ ومفتاح القراءة يبدّل النوع.
 *  (c) البطاقة عند التركيز والضغط: الاسم والتاريخان (ميلادي ثم هجري) والإنجاز، وEscape يخفيها.
 *  (d) الأسهم تنتقل بين الأشرطة، واسم الصف يفتح العمل على تبويب «الخطة».
 *  (e) المقياس: السنة ↔ الربع والتنقل بين الأرباع في الرابط.
 *  (f) طيّ المسار يبقى بعد إعادة التحميل، ومبدّل الوضع في الجانت.
 *  (g) 390px: ربع واحد افتراضياً ولا تمرير أفقي للصفحة. ولا أخطاء JavaScript.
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

const NOW = '2026-11-01T08:00:00.000Z';
const ph = (id, item, name, kind, s, e, extra = {}) => ({ id, item_id: item, name_ar: name, kind, start_date: s, end_date: e, status: 'not_started', progress: 0, sort_order: 0, ...extra });
const FIXTURE = {
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_foundation', key: 'foundation', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 20, council_id: 'council_manzuma' }],
  concepts: [
    { id: 'c_g', name: 'الأيتام', entity_type: 'مفهوم', portfolio_id: 'pf_growth', council_id: 'council_manzuma', is_active: true, updated_at: NOW },
    { id: 'c_f', name: 'الموهوب', entity_type: 'مفهوم', portfolio_id: 'pf_foundation', council_id: 'council_manzuma', is_active: true, updated_at: NOW }],
  products: [
    { id: 'p_nadwa', name: 'الندوة (5 دول)', entity_type: 'منتج', parent_id: 'c_g', is_active: true, status: 'active', plan_lane: 'growth', plan_state: 'proposed', updated_at: NOW },
    { id: 'p_raed', name: 'رائد', entity_type: 'منتج', parent_id: 'c_f', is_active: true, status: 'active', plan_lane: 'foundation', updated_at: NOW },
    { id: 'p_off', name: 'خارج اللوحة', entity_type: 'منتج', parent_id: 'c_f', is_active: true, status: 'active', updated_at: NOW }],
  initiatives: [
    { id: 'i_hikma', name: 'مجلس الحكمة', entity_type: 'مبادرة', parent_id: 'c_f', is_active: true, status: 'active', plan_lane: 'councils', plan_state: 'proposed', updated_at: NOW },
    { id: 'i_id', name: 'الهوية والظهور الرقمي', entity_type: 'مبادرة', parent_id: 'c_f', is_active: true, status: 'active', plan_lane: 'enablers', updated_at: NOW }],
  projects: [], decisions: [], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  project_phases: [
    ph('n1', 'p_nadwa', 'تصميم', 'design', '2027-01-01', '2027-02-24', { plan_state: 'proposed', progress: 30 }),
    ph('n2', 'p_nadwa', 'بناء', 'build', '2027-03-01', '2027-04-30', { plan_state: 'proposed' }),
    ph('n3', 'p_nadwa', 'تشغيل', 'operate', '2027-05-05', '2027-12-31', { plan_state: 'proposed' }),
    ph('nm1', 'p_nadwa', 'خطة الدول', null, '2027-02-27', '2027-02-27', { is_milestone: true, plan_state: 'proposed' }),
    ph('nm2', 'p_nadwa', '5 دول', null, '2027-09-04', '2027-09-04', { is_milestone: true, plan_state: 'proposed' }),
    ph('r1', 'p_raed', 'بناء', 'build', '2027-01-01', '2027-02-27', { status: 'in_progress', progress: 60 }),
    ph('r2', 'p_raed', 'تشغيل', 'operate', '2027-03-08', '2027-12-31'),
    ph('h1', 'i_hikma', 'CMO', 'cmo', '2027-04-01', '2027-05-30', { plan_state: 'proposed' }),
    ph('h2', 'i_hikma', 'EMO', 'emo', '2027-08-04', '2027-10-31', { plan_state: 'proposed' }),
    ph('d1', 'i_id', 'مستمر', 'continuous', '2027-01-01', '2027-12-31'),
    ph('o1', 'p_off', 'بناء', 'build', '2027-01-01', '2027-03-01')]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const SHOTS = process.env.E2E_SHOTS || '';

async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
const hashParams = (page) => page.evaluate(() => Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || '')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const BOARD = '#roadmap?view=board&year=2027';

async function sa(page) {
  console.log(`${TAG} (a) المسارات والصفوف`);
  await gotoHash(page, BOARD + '&z=year');
  const lanes = await page.$$eval('.cb-lane', ls => ls.map(l => l.dataset.lane));
  check(lanes.join() === 'growth,foundation,councils,enablers', 'المسارات الأربعة بالترتيب', lanes.join());
  check(await page.locator('.cb-row').count() === 4, '4 صفوف (خارج اللوحة مستبعد)', String(await page.locator('.cb-row').count()));
  check(await page.locator('.cb-bar').count() === 8, '8 مراحل', String(await page.locator('.cb-bar').count()));
  check(await page.locator('.cb-ms').count() === 2, 'معلمان ◆');
  check(await page.locator('.cb-bar.is-proposed').count() === 5, 'المقترح بإطار متقطع (5)');
  check(await page.locator('.cb-row[data-row-id="p_nadwa"] .cb-prop').count() === 1, 'شارة «مقترح» على الصف');
  check(/4 من 4/.test(await page.locator('[data-cb-count]').innerText()), 'العدّ «4 من 4»');
  const kinds = await page.$$eval('.cb-bar', bs => [...new Set(bs.map(b => b.dataset.kind))].sort().join());
  check(kinds === 'build,cmo,continuous,design,emo,operate', 'الأنواع الستة ملوّنة', kinds);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/board-${page.viewportSize().width}.png`, fullPage: true });
}

async function sb(page) {
  console.log(`${TAG} (b) الفلترة`);
  await gotoHash(page, BOARD + '&z=year');
  await page.locator('.fp-gbtn[data-g="bl"]').click();
  await page.locator('input[data-gk="bl"][value="growth"]').check();
  await page.waitForTimeout(400);
  await page.locator('[data-done]:visible').first().click().catch(() => {});
  await page.waitForTimeout(500);
  let hp = await hashParams(page);
  check(hp.bl === 'growth' && hp.view === 'board', 'فلتر المسار في الرابط', JSON.stringify(hp));
  check(await page.locator('.cb-lane').count() === 1 && await page.locator('.cb-row').count() === 1, 'مسار النمو وحده ظاهر');
  await page.reload(); await page.waitForSelector('#app-root > *'); await page.waitForTimeout(700);
  check(await page.locator('.cb-lane').count() === 1, 'الفلتر يبقى بعد إعادة التحميل');
  await gotoHash(page, BOARD + '&z=year');
  await page.locator('[data-kind-toggle="design"]').click();
  await page.waitForTimeout(500);
  hp = await hashParams(page);
  check(hp.bk && !hp.bk.split(',').includes('design') && hp.bk.split(',').includes('build'), 'مفتاح القراءة يخفي «تصميم» ويكتبه في الرابط', hp.bk);
  check(await page.locator('.cb-bar[data-kind="design"]').count() === 0 && await page.locator('.cb-bar').count() === 7, 'أشرطة التصميم اختفت');
  check(await page.locator('[data-kind-toggle="design"]').getAttribute('aria-pressed') === 'false', 'الزر يعلن حالته (aria-pressed)');
  await page.locator('[data-kind-toggle="design"]').click();
  await page.waitForTimeout(500);
  check(!(await hashParams(page)).bk, 'إعادة إظهاره تمسح الفلتر');
  await gotoHash(page, BOARD + '&z=year&bs=approved');
  check(await page.locator('.cb-row').count() === 2, 'فلتر «معتمد» من الرابط');
}

async function sc(page) {
  console.log(`${TAG} (c) البطاقة`);
  await gotoHash(page, BOARD + '&z=year');
  const bar = page.locator('.cb-bar[data-id="r1"]');
  await bar.focus();
  await page.waitForTimeout(200);
  const card = page.locator('#cb-card');
  check(await card.isVisible(), 'البطاقة تظهر عند التركيز');
  const t = await card.innerText();
  check(/رائد/.test(t) && /بناء/.test(t) && /60%/.test(t) && /قيد التنفيذ/.test(t), 'البطاقة: العمل والنوع والإنجاز والحالة', short(t));
  check(/2027/.test(t) && /14\d\d/.test(t), 'التاريخان ميلادي وهجري', short(t));
  check(await bar.getAttribute('aria-describedby') === 'cb-card', 'الشريط موصول بالبطاقة (aria-describedby)');
  await page.keyboard.press('Escape');
  check(!(await card.isVisible()), 'Escape يخفي البطاقة');
  await page.locator('.cb-ms[data-id="nm1"]').click();
  await page.waitForTimeout(200);
  check(/خطة الدول/.test(await card.innerText()), 'الضغط على المعلم يعرض اسمه');
  await page.locator('.cb-hero').click();
  await page.waitForTimeout(150);
  check(!(await card.isVisible()), 'الضغط خارجها يغلقها');
  const cb = await card.boundingBox().catch(() => null);
  check(!cb || cb.x >= 0, 'البطاقة داخل الشاشة');
}

async function sd(page) {
  console.log(`${TAG} (d) لوحة المفاتيح والتنقل`);
  await gotoHash(page, BOARD + '&z=year');
  await page.locator('.cb-bar[data-id="n1"]').focus();
  await page.keyboard.press('ArrowLeft');   /* RTL: اليسار = الزمن التالي */
  let id = await page.evaluate(() => document.activeElement?.dataset.id);
  check(id === 'nm1', 'السهم ينتقل إلى ما بعده زمنياً (المعلم)', id);
  await page.keyboard.press('ArrowDown');
  id = await page.evaluate(() => document.activeElement?.closest('.cb-row')?.dataset.rowId);
  check(id === 'p_raed', 'السهم للأسفل ينتقل إلى الصف التالي', id);
  await page.keyboard.press('End');
  id = await page.evaluate(() => document.activeElement?.dataset.id);
  check(id === 'r2', 'End إلى آخر شريط في الصف', id);
  await page.locator('.cb-row[data-row-id="p_raed"] .cb-nm').click();
  await page.waitForTimeout(500);
  check(await page.evaluate(() => location.hash) === '#item?id=p_raed&tab=plan', 'اسم الصف يفتح العمل على «الخطة»', await page.evaluate(() => location.hash));
}

async function se(page) {
  console.log(`${TAG} (e) المقياس`);
  await gotoHash(page, BOARD + '&z=year');
  await page.locator('[data-zoom="quarter"]').click();
  await page.waitForTimeout(500);
  let hp = await hashParams(page);
  check(hp.z === 'quarter' && hp.qt === '1', 'الربع الأول (اليوم قبل 2027)', JSON.stringify(hp));
  check(await page.locator('.cb-ms-axis span').count() === 3, 'ثلاثة أشهر في الربع');
  await page.locator('[data-q="2"]').click();
  await page.waitForTimeout(500);
  hp = await hashParams(page);
  check(hp.qt === '2', 'التالي ← الربع الثاني');
  check(await page.locator('.cb-ms').count() === 0 && await page.locator('.cb-bar[data-id="h1"]').count() === 1, 'الربع الثاني: CMO ظاهر ولا معالم');
  check(await page.locator('.cb-bar.clip-s').count() >= 1, 'المرحلة الممتدة من الربع السابق مقصوصة الحافة');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/board-q-${page.viewportSize().width}.png`, fullPage: true });
  await page.locator('[data-zoom="year"]').click();
  await page.waitForTimeout(500);
  check((await hashParams(page)).z === 'year', 'العودة إلى السنة');
}

async function sf(page) {
  console.log(`${TAG} (f) الطيّ والمبدّل`);
  await gotoHash(page, BOARD + '&z=year');
  await page.locator('[data-fold="councils"]').click();
  await page.waitForTimeout(300);
  check(await page.locator('[data-fold="councils"]').getAttribute('aria-expanded') === 'false' && await page.locator('.cb-row').count() === 3, 'طيّ «المجالس»');
  await page.reload(); await page.waitForSelector('#app-root > *'); await page.waitForTimeout(700);
  check(await page.locator('.cb-row').count() === 3, 'الطيّ يبقى بعد إعادة التحميل');
  await page.locator('[data-fold="councils"]').click();
  await page.waitForTimeout(300);
  check(await page.locator('.cb-row').count() === 4, 'الفتح يعيده');
  await gotoHash(page, '#roadmap');
  check(await page.locator('.cb-mode a[href^="#roadmap?view=board"]').count() === 1, 'الجانت فيه مبدّل «لوحة المجلس»');
  await page.locator('.cb-mode a[href^="#roadmap?view=board"]').click();
  await page.waitForTimeout(600);
  check(await page.locator('.cb-grid').count() === 1, 'المبدّل يفتح اللوحة');
}

async function sg(page) {
  console.log(`${TAG} (g) الجوال`);
  await gotoHash(page, BOARD);
  check(await page.locator('.cb-wrap[data-zoom="quarter"]').count() === 1, 'ربع واحد افتراضياً على 390px');
  check(await overflow(page) <= 0, 'لا تمرير أفقي للصفحة', `${await overflow(page)}px`);
  const wo = await page.evaluate(() => { const w = document.querySelector('.cb-wrap'); return w ? w.scrollWidth - w.clientWidth : 0; });
  check(wo <= 1, 'اللوحة نفسها بلا تمرير أفقي في الربع', `${wo}px`);
  await gotoHash(page, BOARD + '&z=year');
  check((await hashParams(page)).z === 'year' && await page.locator('.cb-wrap[data-zoom="year"]').count() === 1, 'اختيار «السنة» صراحةً يبقى');
  check(await overflow(page) <= 0, 'السنة: الصفحة بلا تمرير أفقي (التمرير داخل اللوحة)', `${await overflow(page)}px`);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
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
    await page.goto(`${base}/index.html#workbench`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width < 500 ? [sa, sc, se, sf, sg] : [sa, sb, sc, sd, se, sf];
    for (const s of steps) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await page.keyboard.press('Escape').catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص لوحة المجلس (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص لوحة المجلس سليم.');
