/**
 * tests/e2e/one-language.e2e.mjs  (T3 «لغة واحدة»، الوضع المحلي)
 * البذرة: tests/fixtures/one-source-seed.mjs — أسماء مخزنة بالخطأ القديم «المجلس الأمناء — ‹الكيان›» ولاحقة الكيان «— ‹الكيان›».
 *  (1) لا «المجلس الأمناء» في أي صفحة (يُصحَّح عند العرض إلى «مجلس الأمناء» بلا ترحيل).
 *  (2) داخل نطاق «منظومة» لا لاحقة «— منظومة»، وفي القمة تبقى لتمييز الكيانات.
 *  (3) «المسارات» (تأسيس/نمو/رؤية) لا «المحافظ» في ملخص الأنواع، والأعداد بمعدودها «3 مسارات · N محفظة».
 *  (4) الزوج «‹المسار› · ‹المجلس›» على صفوف المحافظ وبطاقاتها وبطاقات المجالس وجدول الأعمال.
 *  (6) aria-label بطاقة المجلس = الاسم الظاهر. (7) النص الحر وقيم النماذج حرفية في نموذج التعديل وبعد الحفظ.
 *  (5) 390px: لا تمرير أفقي، ولا أخطاء JavaScript.
 *   node tests/e2e/one-language.e2e.mjs      (يحتاج playwright)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { oneSourceSeed } from '../fixtures/one-source-seed.mjs';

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

const TODAY = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);   /* يوم الرياض */
const F = oneSourceSeed(TODAY);

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 240) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
async function go(page, h, fo) {
  const x = fo == null ? h : h + (h.includes('?') ? '&' : '?') + 'f_o=' + fo;
  await page.evaluate(v => { location.hash = v; }, x);
  await page.waitForTimeout(800);
}
const bodyText = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
const texts = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim()), sel);
const around = (s, rx) => { const m = s.match(new RegExp('.{0,60}' + rx.source + '.{0,40}')); return m ? m[0] : ''; };

const PAGES = ['#home', '#board', '#councils', '#councils?gv=councils', '#councils?gv=pf', '#councils?gv=brands', '#org?o=org_m', '#org?o=org_m&tab=councils', '#councils?gv=tree', '#org?o=org_m&tab=portfolios', '#org?o=org_m&tab=tree', '#map', '#today', '#tasks', '#structure'];
const TYPO = /المجلس ال[أا]مناء/;
const SUFFIX = /— منظومة(?! قيمة)/;

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const [vp, mode] of [[{ width: 1280, height: 900 }, 'ops'], [{ width: 390, height: 844 }, 'lead']]) {
    TAG = `[${vp.width}·${mode}]`;
    console.log(`\n— ${vp.width}px · ${mode} —`);
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(([f, m]) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', m); sessionStorage.setItem('s', '1'); } }, [F, mode]);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(`${base}/index.html#home`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail('التطبيق لم يقلع'); await ctx.close(); continue; }
    await page.waitForTimeout(600);

    /* (1)+(2) */
    const typoAt = [], sufAt = [];
    let topSuffix = false;
    for (const h of PAGES) {
      await go(page, h, '');
      const top = await bodyText(page);
      if (TYPO.test(top)) typoAt.push(`${h}@القمة: ${around(top, TYPO)}`);
      if (SUFFIX.test(top)) topSuffix = true;
      await go(page, h, 'org_m');
      const inM = await bodyText(page);
      if (TYPO.test(inM)) typoAt.push(`${h}@منظومة: ${around(inM, TYPO)}`);
      if (SUFFIX.test(inM)) sufAt.push(`${h}: ${around(inM, SUFFIX)}`);
    }
    check(!typoAt.length, 'لا «المجلس الأمناء» في أي صفحة', short(typoAt.join(' | '), 500));
    check(!sufAt.length, 'داخل «منظومة» لا لاحقة «— منظومة»', short(sufAt.join(' | '), 500));
    check(topSuffix, 'في القمة تبقى اللاحقة لتمييز الكيانات');
    await go(page, '#org?o=org_m&tab=councils', 'org_m');
    check(/مجلس الأمناء/.test(await bodyText(page)), '«مجلس الأمناء» يظهر مصحّحاً');

    /* (3) المسارات بمعدودها */
    await go(page, '#home', '');
    const kh = (await texts(page, '#ck-kinds-h, #ex-kinds-h'))[0] || '';
    check(kh.startsWith('المسارات'), 'ملخص الأنواع بعنوان «المسارات»', kh);
    const cl = (await texts(page, '[data-terms-counts]'))[0] || '';
    check(/^3 مسارات · \d+ (محفظة|محافظ)$/.test(cl), 'العدد بمعدوده «3 مسارات · N محفظة»', cl);
    check(!/^المحافظ\b/.test(kh), 'لا «المحافظ» عنواناً للمسارات');

    /* (4) الزوج */
    await go(page, '#board', 'org_m');
    const pairs = await texts(page, '[data-track-council]');
    check(pairs.some(p => p === 'نمو · المجلس التنفيذي'), 'صف/بطاقة المحفظة: «نمو · المجلس التنفيذي»', short(pairs.join(' | ')));
    check(pairs.some(p => p === 'رؤية · مجلس الأمناء'), '«رؤية · مجلس الأمناء» مصحّحاً وبلا لاحقة', short(pairs.join(' | ')));
    await go(page, '#councils?gv=councils', '');
    const cc = await page.$$eval('.cc-card', xs => xs.map(x => [x.querySelector('.cc-name').textContent.trim(), x.querySelector('.cc-sub')?.textContent.trim() || '']));
    check(cc.length && cc.every(([n, s]) => !s.split('·').some(t => t.trim() && n.includes(t.trim()))), 'بطاقة المجلس: سطرها الثاني لا يعيد ما في الاسم', short(JSON.stringify(cc)));

    /* (6) الاسم للعرض وحده: aria-label بطاقة المجلس = الاسم الظاهر */
    if (mode === 'ops') {
    await go(page, '#org?o=org_m&tab=councils', 'org_m');
    const ar = await page.evaluate(() => { const a = document.querySelector('[data-cc="c_m_trustees"]'); return a ? [a.getAttribute('aria-label'), a.querySelector('.cc-name')?.textContent.trim()] : null; });
    check(ar && ar[0] === ar[1] && ar[1] === 'مجلس الأمناء', 'aria-label بطاقة المجلس يطابق الاسم الظاهر', JSON.stringify(ar));
    }
    /* (7) النص الحر وقيم النماذج حرفية: الوصف يبقى كما كُتب في النموذج وبعد الحفظ */
    if (mode === 'ops') {
      const TXT = 'قرار المجلس الأمناء — منظومة، ثم يُرفع (منظومة) — منظومة';
      await page.evaluate((t) => window.__mw.store.actUpdate('councils', 'c_m_trustees', { description_ar: t }, 'اختبار'), TXT);
      await go(page, '#org?o=org_m&tab=councils', 'org_m');
      await page.locator('[data-edit="c_m_trustees"]').first().click();
      await page.waitForSelector('textarea[data-name="description_ar"]', { timeout: 5000 }).catch(() => {});
      const form = await page.evaluate(() => [document.querySelector('textarea[data-name="description_ar"]')?.value, document.querySelector('input[data-name="name_ar"]')?.value]);
      check(form[0] === TXT, 'الوصف حرفي في نموذج التعديل', JSON.stringify(form[0]));
      check(form[1] === 'المجلس الأمناء — منظومة', 'اسم المجلس في النموذج كما خُزّن (لا تعديل صامت)', JSON.stringify(form[1]));
      await page.locator('#modal-confirm').click();
      await page.waitForTimeout(700);
      const saved = await page.evaluate(() => { const c = window.__mw.store.full.councils.find(x => x.id === 'c_m_trustees'); return [c.description_ar, c.name_ar]; });
      check(saved[0] === TXT && saved[1] === 'المجلس الأمناء — منظومة', 'بعد الحفظ: الوصف والاسم المخزنان بلا تغيير', JSON.stringify(saved));
    }

    /* (5) */
    if (vp.width === 390) for (const h of ['#home', '#board', '#org?o=org_m', '#org?o=org_m&tab=councils']) { await go(page, h, 'org_m'); check(!(await hScroll(page)), `${h}: لا تمرير أفقي`); }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص «لغة واحدة» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «لغة واحدة» سليم.');
