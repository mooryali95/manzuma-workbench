/**
 * tests/e2e/closure.e2e.mjs  (v6.105، م7 «إغلاق مسار خطوط الأساس» — مرآة المحوّل المحلي)
 * (a) لا مسار قديم: لا setBaseline ولا wb_baselines، زر الترحيل مخفي بلا خطوط قديمة، وزر الإدارة يفتح «اللقطات»؛
 * (b) الالتقاط اليدوي يختم الحكم (h1) كما تعرضه اللوحة، مرة واحدة؛
 * (c) سهم «متأخر» من الحكم المختوم قبل أسبوع، ولا سهم بلا ختم؛
 * (d) بطاقة «خارج التسامح» مقابل الخط الساري: الانزياح بلا مالية، والرابط إلى المقارنة؛
 * (e) 390px بلا تمرير أفقي. ولا طلب خارج التطبيق.
 *   node tests/e2e/closure.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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
  await page.waitForTimeout(700);
}
async function reload(page, h) {
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForFunction(() => !!window.__mw?.store?.full, null, { timeout: 15000 });
  if (h) await gotoHash(page, h);
  await page.waitForTimeout(400);
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const DAY = 864e5;
const FIXTURE = {
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }],
  portfolios: [{ id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' }],
  concepts: [{ id: 'c1', name: 'خط التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع متأخر', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active', created_at: '2026-01-01T00:00:00Z' },
    { id: 'w2', name: 'مشروع بلا خطة', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active', created_at: '2026-01-01T00:00:00Z' }],
  project_phases: [{ id: 'ph1', item_id: 'w1', name: 'التصميم', status: 'in_progress', progress: 30, sort_order: 1, start_date: '2026-01-01', end_date: '2026-04-01' }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  finance: [], decisions: []
};
const store = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const put = (page, s) => page.evaluate(x => localStorage.setItem('manzuma_wb_v4', JSON.stringify(x)), s);
const call = (page, fn, ...a) => page.evaluate(async ([f, a]) => {
  try { return { ok: true, v: await window.__mw.store.adapter[f](...a) }; } catch (e) { return { ok: false, err: e.message, code: e.code }; }
}, [fn, a]);
const foreign = [];

async function a_noLegacy(page) {
  console.log(`${TAG} (a) لا مسار قديم`);
  const api = await page.evaluate(() => ({ set: typeof window.__mw.store.setBaseline, save: typeof window.__mw.store.adapter.saveBaseline,
    bl: 'baseline' in window.__mw.store }));
  check(api.set === 'undefined' && api.save === 'undefined' && !api.bl, 'لا setBaseline ولا saveBaseline ولا store.baseline', JSON.stringify(api));
  await gotoHash(page, '#snapshots');
  check(await page.locator('[data-snp="migrate"]').count() === 0, 'زر الترحيل مخفي بلا خطوط قديمة');
  await gotoHash(page, '#admin?tab=data');
  const btn = page.locator('#adm-baseline');
  check(/خطوط الأساس واللقطات/.test(await btn.innerText().catch(() => '')), 'زر الإدارة يحمل الاسم الجديد');
  await btn.click(); await page.waitForTimeout(700);
  check(/#snapshots/.test(page.url()), 'ويفتح «اللقطات»', page.url());
}

async function b_seal(page) {
  console.log(`${TAG} (b) ختم الحكم عند الالتقاط`);
  await gotoHash(page, '#snapshots?f_c=council_manzuma');
  await page.locator('[data-snp="capture"]').first().click();
  await page.waitForSelector('#modal-body [data-name="name"]', { timeout: 5000 });
  await page.locator('#modal-confirm').click();
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('manzuma_wb_v4')).snap_health_seal || []).length > 0, null, { timeout: 8000 }).catch(() => {});
  const s = await store(page);
  const seal = (s.snap_health_seal || [])[0];
  check(!!seal && seal.rule === 'h1' && seal.n === 2, 'خُتم الحكم بالقاعدة h1 لعملي اللقطة', JSON.stringify(seal));
  const v = Object.fromEntries((s.snap_health || []).map(h => [h.item_id, h.verdict]));
  check(v.w1 === 'late' && v.w2 === 'noplan', 'الحكم كما تعرضه اللوحة (متأخر، بلا خطة)', JSON.stringify(v));
  const r = await call(page, 'sealSnapHealth', seal?.snap_id, [{ item_id: 'w1', verdict: 'on_track' }], 'h1');
  check(r.ok && r.v.exists === true && r.v.sealed === false, 'لا يُعاد الختم');
  return seal?.snap_id;
}

/* ختم قبل أسبوع: نسخة من اللقطة بتاريخ قديم وحكم «على المسار» */
async function c_trend(page, snapId) {
  console.log(`${TAG} (c) سهم «متأخر» من الحكم المختوم`);
  await gotoHash(page, '#today');
  check(await page.locator('[data-dash="late"] [data-trend]').count() === 0, 'بلا ختم قبل أسبوع: لا سهم');
  const s = await store(page);
  const head = s.snaps.find(x => x.id === snapId);
  const weekAgo = new Date(Date.now() - 7 * DAY).toISOString();
  s.snaps.push({ ...head, id: 'snap_week', taken_at: weekAgo, content_hash: 'f'.repeat(64) });
  s.snap_members.push(...s.snap_members.filter(m => m.snap_id === snapId).map(m => ({ ...m, snap_id: 'snap_week' })));
  s.snap_health.push({ snap_id: 'snap_week', item_id: 'w1', council_id: 'council_manzuma', verdict: 'on_track' },
    { snap_id: 'snap_week', item_id: 'w2', council_id: 'council_manzuma', verdict: 'noplan' });
  s.snap_health_seal.push({ snap_id: 'snap_week', n: 2, rule: 'h1', sealed_by: 'local', sealed_at: weekAgo });
  await put(page, s);
  await reload(page, '#today');
  await page.waitForSelector('[data-dash="late"] [data-trend]', { timeout: 6000 }).catch(() => {});
  const late = page.locator('[data-dash="late"] [data-trend]');
  check(await late.count() === 1 && await late.getAttribute('data-trend') === 'up', 'سهم صاعد للمتأخر (0 ← 1)');
  check(/↑ 1 عن الأسبوع الماضي/.test(await late.innerText().catch(() => '')), 'بنص الفرق', await late.innerText().catch(() => ''));
  check(/worse/.test(await late.getAttribute('class') || ''), 'بلون التراجع');
  const risk = page.locator('[data-dash="at_risk"] [data-trend]');
  check(await risk.getAttribute('data-trend').catch(() => null) === 'flat', 'المعرّض للخطر ثابت (0 ← 0)');
}

async function d_exceptions(page, snapId) {
  console.log(`${TAG} (d) «خارج التسامح» في اللوحة`);
  check(await page.locator('[data-dash-exc]').count() === 0, 'بلا خط ساري: لا بطاقة');
  const p = await call(page, 'proposeBaseline', snapId, 'initial', 'خط أول للمجلس');
  const a = p.ok ? await call(page, 'approveBaseline', p.v.id) : p;
  check(p.ok && a.ok, 'اعتماد خط على اللقطة', p.err || a.err);
  const s = await store(page);
  s.project_phases.find(x => x.id === 'ph1').end_date = '2026-08-01';   /* انزياح 122 يوماً > 30 */
  await put(page, s);
  await reload(page, '#today');
  await page.waitForSelector('[data-dash-exc]', { timeout: 8000 }).catch(() => {});
  const card = page.locator('[data-dash-exc]');
  check(await card.count() === 1 && Number(await card.getAttribute('data-dash-exc')) >= 1, 'البطاقة تعرض الاستثناء');
  check(await page.locator('[data-dash-exc-item="w1"]').count() === 1, 'المشروع المنزاح فيها');
  const txt = await card.innerText().catch(() => '');
  check(/(انزياح الموعد|SPI\(t\) تقديري)/.test(txt) && /BL0/.test(txt), 'السبب والخط', short(txt));
  check(!/CPI|ر\.س|﷼/.test(txt), 'بلا مالية', short(txt));
  const href = await page.locator('[data-dash-exc-item="w1"] a').getAttribute('href');
  check(href === `#compare?cmp=${encodeURIComponent(snapId + '..live')}`, 'الرابط إلى المقارنة', href);
}

async function e_narrow(page) {
  console.log(`${TAG} (e) 390px`);
  await gotoHash(page, '#today');
  await page.waitForSelector('[data-dash-exc]', { timeout: 8000 }).catch(() => {});
  check(await page.locator('[data-dash-exc]').count() === 1, 'البطاقة ظاهرة');
  const over = await overflow(page);
  check(over <= 1, 'لا تمرير أفقي في «اليوم» مع البطاقة', `+${over}px`);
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
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        localStorage.setItem('mw-local-finance', '0');
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    page.on('request', r => { if (!/^(data:|blob:)|^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(r.url()) && !r.url().startsWith(base)) foreign.push(r.url()); });
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::|Failed to fetch/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    await page.waitForFunction(() => !!window.__mw?.store?.full, null, { timeout: 15000 });
    try {
      if (vp.width === 1280) await a_noLegacy(page);
      const snapId = await b_seal(page);
      await c_trend(page, snapId);
      await d_exceptions(page, snapId);
      if (vp.width === 390) await e_narrow(page);
    } catch (e) { fail(`استثناء: ${short(e.message, 300)}`); }
    check(!foreign.length, 'لا طلب خارج التطبيق (لا اتصال بـ«رؤية»)', short(foreign.join(' '), 300));
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص إغلاق المسار (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص إغلاق المسار سليم.');
