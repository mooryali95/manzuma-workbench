/**
 * tests/e2e/exec.e2e.mjs  (v6.74, WP12a)
 * فحص طرفي للعروض التنفيذية بلا مبالغ:
 *  (a) «اليوم»: شريط الكيانات بكيانين، لكل كيان القرارات المنتظرة والخطر الأحمر، وكل بطاقة تفتح بيت الكيان.
 *  (b) «سجل المخاطر» (#risks): الأعمال الحية فقط، المفتاح «أحمر»، والحصر بالكيان عبر الرابط (parseScoped) يرافق التنقل.
 *  (c) التصدير (CSV): BOM ورأس عربي وبلا أعمدة مالية.
 *  (d) 390px: لا تمرير أفقي في «اليوم» ولا في السجل. ولا أخطاء JavaScript.
 *  (e) X1 «لوحة المؤشرات» في «اليوم»: الخانات بالنطاق، كل رقم يفتح صفحته المفلترة بالعدد نفسه، والطي محفوظ في المتصفح.
 *   node tests/e2e/exec.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

/* X3: طوابع زمنية نسبية لليوم: كل شيء قديم، وقرار w1 طُرح هذا الأسبوع */
const OLD_TS = new Date(Date.now() - 30 * 864e5).toISOString(), NEW_TS = new Date(Date.now() - 2 * 864e5).toISOString();
const TS = { created_at: OLD_TS, updated_at: OLD_TS };
/* ─── البيانات: كيانان بمجلس لكل منهما، وثلاثة أعمال ومخاطر ─── */
const FIXTURE = {
  orgs: [{ id: 'o1', name_ar: 'منظومة', kind: 'company', sort_order: 1, status: 'active' }, { id: 'o2', name_ar: 'بصيرة', kind: 'company', sort_order: 2, status: 'active' }],
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'o1' },
    { id: 'council_smoke', name_ar: 'مجلس بصيرة', icon: '🧪', color: '#085041', sort_order: 20, is_active: true, status: 'active', org_id: 'o2' }],
  portfolios: [
    { id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_smoke', key: 'smoke', name_ar: 'محفظة بصيرة', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_smoke' }],
  concepts: [
    { id: 'c1', name: 'خط منظومة', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true },
    { id: 'c2', name: 'خط بصيرة', entity_type: 'مفهوم', portfolio_id: 'pf_smoke', council_id: 'council_smoke', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع منظومة', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active', orbit_decision: 'اعتماد النطاق', ...TS, updated_at: NEW_TS, orbit_decision_at: NEW_TS },
    { id: 'w2', name: 'مشروع بصيرة', entity_type: 'مشروع', parent_id: 'c2', is_active: true, status: 'active', ...TS },
    { id: 'w3', name: 'مشروع مؤرشف', entity_type: 'مشروع', parent_id: 'c2', is_active: true, status: 'archived' }],
  project_phases: [{ id: 'ph2', item_id: 'w2', name: 'التصميم', status: 'in_progress', start_date: '2025-01-01', end_date: '2025-02-01' }], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  finance: [{ item_id: 'w1', currency: 'SAR', budget: 100000, spent: 85000, value_kind: 'level' }],
  risks: [
    { id: 'r1', item_id: 'w1', title: 'تأخر التوريد', likelihood: 4, impact: 4, score: 16, status: 'open', ...TS, red_since: OLD_TS },
    { id: 'r2', item_id: 'w2', title: 'نقص الكوادر', likelihood: 2, impact: 3, score: 6, status: 'open', mitigation: 'خطة توظيف', ...TS },
    { id: 'r3', item_id: 'w3', title: 'خطر عمل مؤرشف', likelihood: 5, impact: 5, score: 25, status: 'open' }]
};
const AMOUNT_RE = /100[,٬]?000|85[,٬]?000|ر\.س|SAR/;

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

async function a_today(page) {
  console.log('(a) شريط الكيانات في «اليوم»');
  await gotoHash(page, '#today');
  const cards = page.locator('.td-orgs .td-org');
  check(await cards.count() === 2, 'بطاقتا الكيانين', String(await cards.count()));
  const t1 = await cards.nth(0).innerText().catch(() => '');
  check(/منظومة/.test(t1) && /قرار/.test(t1) && /خطر أحمر/.test(t1), 'منظومة: قرار ينتظر وخطر أحمر', short(t1));
  check(await cards.nth(0).getAttribute('class').then(c => /\bbad\b/.test(c)), 'نبرة منظومة حمراء');
  const t2 = await cards.nth(1).innerText().catch(() => '');
  check(!/خطر أحمر/.test(t2), 'بصيرة بلا خطر أحمر (المؤرشف لا يُعدّ)', short(t2));
  check(!AMOUNT_RE.test(await page.locator('.td').innerText()), 'لا مبالغ في «اليوم»');
  await cards.nth(1).click();
  await page.waitForTimeout(500);
  check((await page.evaluate(() => location.hash)).startsWith('#org?o=o2'), 'البطاقة تفتح بيت الكيان');
}

async function b_register(page) {
  console.log('(b) سجل المخاطر');
  await gotoHash(page, '#risks?f_o=');
  const rows = page.locator('.rk-table tbody tr.rk-row');
  check(await rows.count() === 2, 'خطران حيان (المؤرشف خارج السجل)', String(await rows.count()));
  check(/تأخر التوريد/.test(await rows.nth(0).innerText()), 'الأحمر أولاً');
  check(!AMOUNT_RE.test(await page.locator('.rk').innerText()), 'لا مبالغ في السجل');
  await page.locator('.fp-flag[data-flag="red"]').click();
  await page.waitForTimeout(600);
  check(await rows.count() === 1, 'المفتاح «أحمر» يبقي خطراً واحداً', String(await rows.count()));
  check(/rf=red/.test(await page.evaluate(() => location.hash)), 'المفتاح في الرابط');
  await gotoHash(page, '#risks?f_o=o2');
  check(await rows.count() === 1 && /نقص الكوادر/.test(await rows.nth(0).innerText()), 'الحصر بكيان بصيرة');
  await gotoHash(page, '#board');
  await gotoHash(page, '#risks');
  check(await rows.count() === 1, 'النطاق يرافق التنقل (parseScoped)', String(await rows.count()));
  await gotoHash(page, '#risks?f_o=');
}

async function c_csv(page) {
  console.log('(c) التصدير');
  await gotoHash(page, '#risks?f_o=');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.locator('#rk-csv').click()]);
  const p = await dl.path();
  const txt = await readFile(p, 'utf8');
  check(txt.charCodeAt(0) === 0xFEFF, 'BOM في بداية الملف');
  check(/الكيان \(Entity\),المجلس,المحفظة/.test(txt), 'رأس عربي');
  check(txt.trim().split('\r\n').length === 3, 'سطران بعد الرأس', String(txt.split('\r\n').length));
  check(!AMOUNT_RE.test(txt) && !/ميزانية|budget|spent/i.test(txt), 'بلا أعمدة مالية');
}

async function d_narrow(page) {
  console.log('(d) 390px');
  for (const h of ['#today', '#risks?f_o=']) {
    await gotoHash(page, h);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    check(w <= 390, `لا تمرير أفقي في ${h}`, String(w));
  }
}

async function e_dash(page) {
  console.log('(e) لوحة المؤشرات');
  await gotoHash(page, '#today?f_o=');
  const dash = page.locator('#td-dash');
  check(await dash.count() === 1, 'قسم «لوحة المؤشرات» أعلى «اليوم»');
  const n = async (k) => Number(await page.locator(`[data-dash="${k}"] b`).innerText().catch(() => 'NaN'));
  const keys = await page.locator('.td-dash-tile').evaluateAll(xs => xs.map(x => x.dataset.dash));
  check(keys.join(',') === 'late,at_risk,decisions,red,nomit', 'الخانات الخمس', keys.join(','));
  check(await n('late') === 1 && await n('decisions') === 1 && await n('red') === 1 && await n('nomit') === 1, 'الأرقام: متأخر 1، قرار 1، أحمر 1، بلا معالجة 1',
    `${await n('late')}/${await n('decisions')}/${await n('red')}/${await n('nomit')}`);
  check(!AMOUNT_RE.test(await dash.innerText()), 'لا مبالغ في اللوحة');
  /* X3: الاتجاه الأسبوعي — قرار جديد هذا الأسبوع (تراجع)، والأحمر ثابت، و«متأخر» بلا سهم */
  const tr = (k) => page.locator(`[data-dash="${k}"] .td-dash-trend`);
  check(await tr('decisions').count() === 1 && /worse/.test(await tr('decisions').getAttribute('class')) && (await tr('decisions').innerText()).includes('↑ 1 عن الأسبوع الماضي'),
    'سهم القرارات: ↑ 1 بلون التراجع', short(await tr('decisions').innerText().catch(() => '')));
  check((await tr('decisions').locator('.sr-only').textContent()).includes('تراجع'), 'نص مقروء لقارئ الشاشة يحمل الحكم');
  check(await tr('red').count() === 1 && /same/.test(await tr('red').getAttribute('class')), 'الأحمر بلا تغيّر');
  check(await tr('late').count() === 0 && await tr('at_risk').count() === 0, 'لا سهم حيث لا يُشتق السابق بأمانة');
  /* كل رقم يفتح الصفحة المفلترة بالعدد نفسه */
  const red = await n('red');
  await page.locator('[data-dash="red"]').click(); await page.waitForTimeout(600);
  check(/^#risks\?.*rf=red/.test(await page.evaluate(() => location.hash)), 'الأحمر يفتح السجل بمفتاحه');
  check(await page.locator('.rk-table tbody tr.rk-row').count() === red, 'صفوف السجل = رقم الخانة', String(await page.locator('.rk-table tbody tr.rk-row').count()));
  await gotoHash(page, '#today?f_o=');
  const dec = await n('decisions');
  await page.locator('[data-dash="decisions"]').click(); await page.waitForTimeout(600);
  const obN = Number(await page.locator('#ob-decisions .ob-count').innerText().catch(() => 'NaN'));
  check(obN === dec, 'قرارات المدار = رقم الخانة', `${obN} ≠ ${dec}`);
  await gotoHash(page, '#today?f_o=');
  const lateN = await n('late');
  await page.locator('[data-dash="late"]').click(); await page.waitForTimeout(600);
  check(/^#structure\?fh=late/.test(await page.evaluate(() => location.hash)), 'P1a: المتأخر يفتح قائمة الأعمال نفسها');
  check(await page.locator('[data-pulse-row]').count() === lateN, 'وصفوف القائمة = رقم الخانة', String(lateN));
  /* الحصر بالكيان: بصيرة بلا قرار ولا أحمر، والمتأخر لها */
  await gotoHash(page, '#today?f_o=o2');
  check(await n('decisions') === 0 && await n('red') === 0 && await n('late') === 1, 'النطاق بكيان بصيرة', `${await n('late')}/${await n('decisions')}/${await n('red')}`);
  check(/^#risks\?f_o=o2/.test(await page.locator('[data-dash="red"]').getAttribute('href')), 'الرابط يحمل النطاق');
  /* الطي يُحفظ لكل متصفح */
  await page.locator('#td-dash > summary').click(); await page.waitForTimeout(200);
  await page.reload(); await page.waitForSelector('#app-root > *'); await page.waitForTimeout(600);
  check(await page.locator('#td-dash').evaluate(d => !d.open).catch(() => false), 'الطي محفوظ بعد إعادة التحميل');
  await page.locator('#td-dash > summary').click(); await page.waitForTimeout(200);
  check(await page.locator('#td-dash').evaluate(d => d.open), 'يُفتح مجدداً');
  await gotoHash(page, '#today?f_o=');
}

/* ─── التشغيل ──────────────────────────────────────────────── */
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [a_today, b_register, e_dash, d_narrow] : [a_today, b_register, c_csv, e_dash];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص العروض التنفيذية (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص العروض التنفيذية سليم.');
