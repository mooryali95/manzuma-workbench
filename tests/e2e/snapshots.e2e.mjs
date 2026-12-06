/**
 * tests/e2e/snapshots.e2e.mjs  (v6.85، م1 «الأساس الآمن»)
 * فحص طرفي لمكتبة اللقطات بالوضع المحلي: (a) الالتقاط ثم الظهور، البصمة، صفر كتل جديدة عند التكرار، «✓ مختومة»؛
 * (b) العبث بكتلة يُفشل التحقق؛ (c) 390px بلا تمرير أفقي؛ (d) الزر معطّل بلا نطاق مفرد. axe في a11y.e2e.mjs.
 * v6.86 (م2): (e) إضافة عمل وحذف آخر وتأخير مرحلة ثم «قارن بالحالي» ← ＋1 −1 ●1، الحفر إلى المرحلة، شبح غانت «تأخر 14 يوماً»؛
 *   (f) القراءة التاريخية: الشريط «تعرض لقطة» ولا أزرار كتابة؛ (g) 390px بلا تمرير أفقي في المقارنة.
 *   node tests/e2e/snapshots.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

const FIXTURE = {
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' },
    { id: 'council_smoke', name_ar: 'مجلس الفحص', icon: '🧪', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_smoke', key: 'smoke', name_ar: 'محفظة الفحص', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_smoke' }],
  concepts: [{ id: 'c1', name: 'خط التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع أول', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' },
    { id: 'w2', name: 'مشروع ثانٍ', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }],
  project_phases: [{ id: 'ph1', item_id: 'w1', name: 'التنفيذ', status: 'in_progress', progress: 40, sort_order: 1 }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  finance: [{ item_id: 'w1', currency: 'SAR', budget: 100000, spent: 85000, value_kind: 'level', value_level: null }]
};
const LIB = '#snapshots?f_pf=pf_main';
const store = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));

async function capture(page, name) {
  await page.locator('[data-snp="capture"]').click();
  await page.locator('#modal-body [data-name="name"]').fill(name);
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(800);
}

async function a_capture(page) {
  console.log(`${TAG} (a) الالتقاط ثم الظهور في المكتبة`);
  await gotoHash(page, LIB);
  check(/مكتبة اللقطات/.test(await page.locator('#app-root').innerText()), 'الصفحة تفتح');
  check(await page.locator('[data-snp="capture"]:not([disabled])').count() === 1, 'زر «التقاط لقطة» مفعّل للمحفظة');
  await capture(page, 'لقطة الفحص الأولى');
  const card = page.locator('.snp-card').first();
  check(/لقطة الفحص الأولى/.test(await card.innerText().catch(() => '')), 'اللقطة تظهر في المكتبة');
  const s = await store(page);
  check(s.snaps?.length === 1 && /^[0-9a-f]{64}$/.test(s.snaps[0].content_hash), 'الرأس مخزّن ببصمة SHA-256');
  check(s.snaps?.[0].row_count === 5, 'المحتوى: المحفظة والخط والعملان والمرحلة', String(s.snaps?.[0].row_count));
  check(!/100000|85000/.test(JSON.stringify(s.snap_blobs || {})), 'لا مبالغ مالية في الكتل');
  const blobs = Object.keys(s.snap_blobs || {}).length;
  await capture(page, 'لقطة بلا تغيير');
  const s2 = await store(page);
  check(s2.snaps.length === 2 && s2.snaps[1].content_hash === s2.snaps[0].content_hash, 'التقاط ثانٍ بلا تغيير = البصمة نفسها');
  check(Object.keys(s2.snap_blobs).length === blobs, 'وصفر كتل جديدة');
  check(/بلا تغيير عن السابقة/.test(await page.locator('.snp-card').first().innerText()), 'شارة «بلا تغيير عن السابقة»');
  await page.locator('[data-snp-verify]').first().click();
  await page.waitForTimeout(600);
  check(await page.locator('.snp-seal.ok').count() >= 1, '«تحقّق من البصمة» ← «✓ مختومة»');
}

async function b_tamper(page) {
  console.log(`${TAG} (b) العبث بكتلة يُكشف`);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); const k = Object.keys(s.snap_blobs)[0];
    s.snap_blobs[k].data.name = 'معدَّل'; localStorage.setItem('manzuma_wb_v4', JSON.stringify(s)); });
  const r = await page.evaluate(id => window.__mw.store.adapter.verifySnapshot(id), (await store(page)).snaps[0].id);
  check(r && r.ok === false && r.bad_rows >= 1, 'التحقق يفشل بعد العبث', JSON.stringify(r));
}

async function c_narrow(page) {
  console.log(`${TAG} (c) 390px`);
  await gotoHash(page, LIB);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(over <= 1, 'لا تمرير أفقي', `+${over}px`);
}

async function d_noscope(page) {
  console.log(`${TAG} (d) بلا نطاق مفرد: الزر معطّل`);
  await gotoHash(page, '#snapshots?f_c=');
  check(await page.locator('[data-snp="capture"][disabled]').count() === 1, 'الزر معطّل حتى يُختار نطاق');
}


async function e_compare(page) {
  console.log(`${TAG} (e) م2: المقارنة بالحالي بعد تغييرات حقيقية`);
  const first = (await store(page)).snaps[0].id;
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('manzuma_wb_v4'));
    s.projects = s.projects.filter(p => p.id !== 'w2');
    s.projects.push({ id: 'w9', name: 'مشروع جديد', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' });
    s.project_phases[0].start_date = '2026-01-01'; s.project_phases[0].end_date = '2026-03-15';
    localStorage.setItem('manzuma_wb_v4', JSON.stringify(s));
  });
  /* المرحلة بلا تواريخ في الخط؛ نلتقط خطاً بتواريخ ثم نؤخّر */
  await reload(page, LIB);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); s.project_phases[0].end_date = '2026-03-01'; localStorage.setItem('manzuma_wb_v4', JSON.stringify(s)); });
  await reload(page, LIB);
  await capture(page, 'خط المقارنة');
  const baseId = (await store(page)).snaps.at(-1).id;
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('manzuma_wb_v4'));
    s.projects = s.projects.filter(p => p.id !== 'w9');
    s.projects.push({ id: 'w10', name: 'عمل لاحق', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' });
    s.project_phases[0].end_date = '2026-03-15';
    localStorage.setItem('manzuma_wb_v4', JSON.stringify(s));
  });
  await reload(page);
  await gotoHash(page, `#compare?cmp=${baseId}..live`);
  await page.waitForTimeout(500);
  const tot = async (k) => (await page.locator(`[data-cmp-total="${k}"] .cmp-n`).innerText().catch(() => '?')).trim();
  check(await tot('added') === '1' && await tot('removed') === '1' && await tot('changed') === '1',
    '＋1 −1 ●1 بالأعداد الصحيحة', `${await tot('added')}/${await tot('removed')}/${await tot('changed')}`);
  check(/تأخر 14 يوماً/.test(await page.locator('[data-gh="phase:ph1"]').innerText().catch(() => '')), 'شبح غانت: «تأخر 14 يوماً»');
  check(await page.locator('.gh-ghost').count() >= 1 && await page.locator('.gh-bar').count() >= 1, 'شريط الخط والحالي');
  /* الحفر: المحفظة ← الخط ← العمل ← المرحلة (الأكثر فروقاً أولاً، والتعادل بالمسار) */
  for (let i = 0; i < 4; i++) { await page.locator('.cmp-groups a').first().click(); await page.waitForTimeout(500); }
  check(/end_date/.test(await page.locator('.cmp-fields').innerText().catch(() => '')) && /2026-03-15/.test(await page.locator('.cmp-fields').innerText().catch(() => '')),
    'الحفر إلى المرحلة يعرض «قبل ← بعد»');
  check(/at=/.test(await page.evaluate(() => location.hash)) && /cmp=/.test(await page.evaluate(() => location.hash)), 'مسار الحفر يحتفظ بالزوج في الرابط');
  /* لقطة ↔ لقطة */
  await gotoHash(page, `#compare?cmp=${first}..${baseId}`);
  await page.waitForTimeout(500);
  check(await page.locator('[data-cmp-total="added"] .cmp-n').count() === 1, 'المقارنة بين لقطتين تعمل');
}

async function f_past(page) {
  console.log(`${TAG} (f) القراءة التاريخية`);
  const id = (await store(page)).snaps[0].id;
  await gotoHash(page, `#snapshot?snap=${id}`);
  await page.waitForTimeout(500);
  check(/تعرض لقطة/.test(await page.locator('.snp-banner').innerText().catch(() => '')), 'الشريط «تعرض لقطة …»');
  check(await page.locator('.snp-node').count() === 5, 'شجرة اللقطة كما كانت (5 عناصر)', String(await page.locator('.snp-node').count()));
  check(await page.locator('#app-root [data-snp="capture"], #app-root [data-a="new"], #app-root input, #app-root textarea').count() === 0, 'لا كتابة في القراءة التاريخية');
  await page.locator('.snp-banner a', { hasText: 'قارن بالحالي' }).click();
  await page.waitForTimeout(600);
  check(/#compare\?cmp=/.test(await page.evaluate(() => location.hash)), '«قارن بالحالي» يفتح المقارنة');
}

async function g_narrowCmp(page) {
  console.log(`${TAG} (g) 390px في المقارنة والقراءة`);
  const s = await store(page);
  for (const h of [`#compare?cmp=${s.snaps[0].id}..live`, `#snapshot?snap=${s.snaps[0].id}`]) {
    await gotoHash(page, h); await page.waitForTimeout(400);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(over <= 1, `لا تمرير أفقي: ${h.split('?')[0]}`, `+${over}px`);
  }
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
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#board`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [a_capture, c_narrow, f_past, g_narrowCmp] : [a_capture, f_past, e_compare, b_tamper, d_noscope];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص اللقطات (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص اللقطات سليم.');
