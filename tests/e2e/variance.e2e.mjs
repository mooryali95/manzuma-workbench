/**
 * tests/e2e/variance.e2e.mjs  (v6.88، م4 «المالية والانحراف»)
 * (a) الالتقاط يختم أرقام «رؤية» للأعمال المرتبطة وحدها ببصمة منفصلة؛ (b) المقارنة: SV/SPI/CPI/VAC بنغمة نصية، وختم as_of لكل طرف،
 * والاستثناءات وSPI(t) «تقديري»؛ (c) «بيانات قديمة» بعد ساعة؛ (d) بلا «المالية»: لا مبلغ في أي فرق والمحوّل يُرجع صفراً؛
 * (e) عتبات المالك تغيّر الحكم وتُحجب عن غيره؛ (f) العبث بالمالية المختومة يُكشف؛ (g) 390px بلا تمرير أفقي.
 * ولا طلب خارج التطبيق (لا اتصال بـ«رؤية»)، ولا أخطاء JavaScript.
 *   node tests/e2e/variance.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

/* ─── أدوات ────────────────────────────────────────────────── */
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForTimeout(600);
}
async function reload(page, h) {
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  if (h) await gotoHash(page, h);
  await page.waitForTimeout(400);
}


const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const FIXTURE = {
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }],
  portfolios: [{ id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' }],
  concepts: [{ id: 'c1', name: 'خط التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع مرتبط', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' },
    { id: 'w2', name: 'مشروع بلا ربط', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }],
  project_phases: [
    { id: 'ph1', item_id: 'w1', name: 'التصميم', status: 'in_progress', progress: 20, sort_order: 1, start_date: '2026-01-01', end_date: '2026-03-01' },
    { id: 'ph2', item_id: 'w2', name: 'التنفيذ', status: 'in_progress', progress: 50, sort_order: 1, start_date: '2026-01-01', end_date: '2026-02-01' }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  finance: [],
  fin_links: [{ item_id: 'w1', ruya_project_id: '11111111-1111-4111-8111-111111111111', status: 'linked', score: 1 }],
  fin_snapshot: [{ item_id: 'w1', ruya_project_id: '11111111-1111-4111-8111-111111111111', currency: 'SAR', bac: 1000000, eac: 1250000,
    ev: 400000, pv: 500000, cpi: 0.8, counted_expenses: 500000, data_quality_flags: [], as_of: iso(NOW - 10 * 60000), computed_at: iso(NOW - 10 * 60000) }]
};
const LIB = '#snapshots?f_pf=pf_main';
const store = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const foreign = [];
async function capture(page, name) {
  await page.locator('[data-snp="capture"]').click();
  await page.locator('#modal-body [data-name="name"]').fill(name);
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(800);
}
const firstSnap = async (page) => (await store(page)).snaps?.[0]?.id;
const cmp = async (page) => { await gotoHash(page, `#compare?cmp=${await firstSnap(page)}..live`); await page.waitForTimeout(700); };
const varText = (page) => page.locator('[data-var]').innerText().catch(() => '');

async function a_seal(page) {
  console.log(`${TAG} (a) الالتقاط يختم مالية «رؤية» للأعمال المرتبطة وحدها`);
  await gotoHash(page, LIB);
  await capture(page, 'خط المالية');
  const s = await store(page);
  check((s.snap_fin || []).length === 1 && s.snap_fin[0].item_id === 'w1', 'صف مالي مختوم للعمل المرتبط وحده', JSON.stringify(s.snap_fin?.map(f => f.item_id)));
  check(s.snap_fin_seal?.[0]?.n === 1 && /^[0-9a-f]{64}$/.test(s.snap_fin_seal[0].fin_hash), 'ختم المالية ببصمة SHA-256');
  check(s.snaps[0].content_hash && !('fin' in (s.snap_blobs || {})), 'بصمة الحوكمة منفصلة');
}

async function b_compare(page) {
  console.log(`${TAG} (b) المقارنة: SV/SPI/CPI/VAC والختم والاستثناءات`);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); s.project_phases[0].end_date = '2026-04-15'; localStorage.setItem('manzuma_wb_v4', JSON.stringify(s)); });
  await reload(page);
  await cmp(page);
  check(await page.locator('[data-var]').count() === 1, 'قسم «الانحراف» ظاهر');
  check(await page.locator('[data-var-fin="1"]').count() === 1, 'صف مالي واحد');
  const row = await page.locator('[data-var-fin-row="w1"]').innerText().catch(() => '');
  check(/0\.80/.test(row) && /تجاوز/.test(row), 'SPI وCPI 0.80 «تجاوز» (رمز نصي مع اللون)', short(row));
  check(/250/.test(row) && /100/.test(row), 'VAC −250٬000 وSV −100٬000', short(row));
  check(await page.locator('[data-var-fin-row="w1"] [data-var-src]').count() === 2, 'ختم «رؤية · بتاريخ» لكل طرف');
  check(await page.locator('[data-var-stale]').count() === 0, 'لا «بيانات قديمة» لمزامنة حديثة');
  check(await page.locator('[data-var-exc-item="w1"]').count() === 1, 'استثناء للعمل المتجاوز');
  check(await page.locator('[data-var-spit] [data-var-row="w1"]').count() === 1 && /تقديري/.test(await varText(page)), 'SPI(t) موسوم «تقديري»');
  check(/مرجّح بـ BAC/.test(await varText(page)), 'التجميع يعلن أسلوبه');
}

async function c_stale(page) {
  console.log(`${TAG} (c) «بيانات قديمة» للطرف الحي بعد ساعة`);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); s.fin_snapshot[0].as_of = new Date(Date.now() - 3 * 3600e3).toISOString(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(s)); });
  await reload(page);
  await cmp(page);
  check(await page.locator('[data-var-fin-row="w1"] [data-var-stale]').count() === 1, 'شارة «بيانات قديمة» على «ب» وحده');
}

async function d_masked(page) {
  console.log(`${TAG} (d) بلا «المالية»: لا مبلغ في أي فرق`);
  await page.evaluate(() => localStorage.setItem('mw-local-finance', '0'));
  await reload(page);
  await cmp(page);
  const t = await varText(page);
  check(await page.locator('[data-var-masked]').count() === 1, 'المؤشرات المالية محجوبة');
  check(!/ر\.س|VAC|CPI/.test(t), 'لا مبلغ ولا مؤشر مالي في القسم', short(t));
  check(await page.locator('[data-var-spit]').count() === 1, 'SPI(t) الزمني يبقى (بلا مبالغ)');
  const rows = await page.evaluate(id => window.__mw.store.adapter.getSnapshotFin(id), await firstSnap(page));
  check(Array.isArray(rows) && rows.length === 0, 'المحوّل يُرجع صفر صفوف (القناع)');
  check(!/ر\.س/.test(await page.locator('#app-root').innerText()), 'لا مبلغ في الصفحة كلها');
  await page.evaluate(() => localStorage.removeItem('mw-local-finance'));
  await reload(page);
}

async function e_tolerance(page) {
  console.log(`${TAG} (e) عتبات المالك تغيّر الحكم`);
  await cmp(page);
  await page.locator('.var-tol summary').click();
  await page.locator('[data-tol="green"]').fill('0.9');
  await page.locator('[data-tol="red"]').fill('0.75');
  await page.locator('[data-tol-form] button[type="submit"]').click();
  await page.waitForTimeout(900);
  const s = await store(page);
  check((s.variance_tol || []).some(r => r.level === 'portfolio' && r.red === 0.75), 'العتبة محفوظة للمستوى');
  check(/تنبيه/.test(await page.locator('[data-var-fin-row="w1"]').innerText().catch(() => '')), '0.80 صار «تنبيه»');
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'editor', all_councils: true, rows: [] })));
  await reload(page);
  await cmp(page);
  check(await page.locator('[data-tol-form]').count() === 0, 'نموذج العتبات محجوب لغير المالك');
  const err = await page.evaluate(() => window.__mw.store.adapter.setVarianceTolerance('project', { green: 0.9, red: 0.8, slip_pct: 10, slip_days: 30 }).then(() => '', e => e.message));
  check(/للمالك/.test(err), 'المحوّل يرفض', err);
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await reload(page);
}

async function f_tamper(page) {
  console.log(`${TAG} (f) العبث بالمالية المختومة يُكشف`);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); s.snap_fin[0].data.bac = 1; localStorage.setItem('manzuma_wb_v4', JSON.stringify(s)); });
  await reload(page);
  const v = await page.evaluate(id => window.__mw.store.adapter.verifySnapshotFin(id), await firstSnap(page));
  check(v.sealed && v.ok === false && v.bad_rows === 1, 'التحقق يكشف الصف المعدَّل', JSON.stringify(v));
}

async function g_narrow(page) {
  console.log(`${TAG} (g) 390px`);
  await cmp(page);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(over <= 1, 'لا تمرير أفقي في المقارنة', `+${over}px`);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* T2: أفعال التعديل في «التشغيل»؛ «القيادة» تقرأ صفحاته بلا أفعال */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    page.on('request', r => { if (!/^(data:|blob:)|^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(r.url()) && !r.url().startsWith(base)) foreign.push(r.url()); });
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#board`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [a_seal, g_narrow] : [a_seal, b_compare, c_stale, d_masked, e_tolerance, f_tamper];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    check(!foreign.length, 'لا طلب خارج التطبيق (لا اتصال بـ«رؤية»)', short(foreign.join(' '), 300));
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص المالية والانحراف (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص المالية والانحراف سليم.');
