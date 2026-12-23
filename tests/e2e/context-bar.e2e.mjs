/**
 * tests/e2e/context-bar.e2e.mjs  (R3 «شريط السياق»)
 * البذرة: tests/fixtures/one-source-seed.mjs (أعمال مستقرة/مهددة/متأخرة نسبةً إلى اليوم).
 *  (1) الشريط تحت شريط المستوى في الصفحات الخمس (نظرة، المحافظ، المجالس، الخطة، اليوم) وفي الوضعين.
 *  (2) الفترة الافتراضية = الربع الحالي بتوقيت الرياض، و«2027» بنقرة واحدة (per=y2027).
 *  (3) رقاقات الوسوم تكتب مفاتيحها (xs/xt/xk/xc) وتبقى بعد إعادة التحميل وعبر التنقل بين الصفحات الخمس.
 *  (4) العدد نفسه في كل الصفحات تحت الفلتر (والحالة «متأخر» تجعل الأعمال = المتأخر).
 *  (5) رقم «القيادة» الكبير برابطه المفلتر يفتح قائمة صفوفها = الرقم.
 *  (6) شارة بطاقة تضبط الرقاقة، و✕ يمسح كل شيء، والملخص سطر واحد.
 *  (7) 390px: الشريط يمرّ أفقياً داخله وحده، ولا تمرير أفقي للصفحة. ولا أخطاء JavaScript.
 *   node tests/e2e/context-bar.e2e.mjs      (يحتاج playwright)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { oneSourceSeed } from '../fixtures/one-source-seed.mjs';
import { periodRange } from '../../js/dates.js';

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
const Q = periodRange('', Date.now());   /* الربع الحالي */
const PAGES = ['#home', '#board', '#councils', '#roadmap', '#today'];

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 240) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
const hashOf = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const qp = (h) => Object.fromEntries(new URLSearchParams(String(h).split('?')[1] || ''));
async function go(page, h) { await page.evaluate(v => { location.hash = v; }, h); await page.waitForTimeout(800); }
const attrNum = (page, sel, a) => page.evaluate(([s, a]) => { const el = document.querySelector(s); return el ? Number(el.getAttribute(a)) : null; }, [sel, a]);
const text = (page, sel) => page.evaluate(s => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() || '', sel);
const barShown = (page) => page.evaluate(() => { const h = document.getElementById('ctx-bar'); return !!h && !h.hidden && !!h.querySelector('[data-cx]') && h.getBoundingClientRect().height > 0; });

async function readCounts(page) {
  const out = {};
  await go(page, '#home?f_o=');
  out['نظرة'] = { works: await attrNum(page, '[data-one-works]', 'data-one-works'), late: await attrNum(page, '[data-ck-stat="late"]', 'data-n'), at_risk: await attrNum(page, '[data-ck-stat="risk"]', 'data-n') };
  await go(page, '#board?f_o=');
  out['الأعمال'] = { works: await attrNum(page, '.bd-kpis', 'data-one-works'), late: await attrNum(page, '.bd-kpis', 'data-one-late'), at_risk: await attrNum(page, '.bd-kpis', 'data-one-at_risk') };
  await go(page, '#councils?f_o=');
  out['الكيانات'] = { works: await attrNum(page, '.cn-num[data-one="works"]', 'data-n'), late: await attrNum(page, '.cn-num[data-one="late"]', 'data-n'), at_risk: await attrNum(page, '.cn-num[data-one="at_risk"]', 'data-n') };
  await go(page, '#today?f_o=');
  out['اليوم'] = { works: await attrNum(page, '[data-one-works]', 'data-one-works'), late: await attrNum(page, '.td-h-tile[data-one="late"]', 'data-n'), at_risk: await attrNum(page, '.td-h-tile[data-one="at_risk"]', 'data-n') };
  return out;
}
async function pickTag(page, g, v) {
  await page.locator(`#ctx-bar [data-g="${g}"]`).click();
  await page.waitForTimeout(200);
  await page.locator(`input[data-gk="${g}"][value="${v}"]`).check();
  await page.locator('.fp-pop:not([hidden]) [data-done]').first().click();
  await page.waitForTimeout(800);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}]`;
    console.log(`\n— ${vp.width}px —`);
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript((f) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops'); sessionStorage.setItem('s', '1'); } }, F);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(`${base}/index.html#home?f_o=`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail('التطبيق لم يقلع'); await ctx.close(); continue; }
    await page.waitForTimeout(600);

    /* (1)+(2) الافتراضي: الربع الحالي، والشريط في الصفحات الخمس (التشغيل) */
    for (const h of PAGES) { await go(page, h + '?f_o='); check(await barShown(page), `التشغيل · ${h}: الشريط ظاهر`); }
    await go(page, '#home?f_o=');
    check(await page.locator('[data-cx-per]').inputValue() === Q.key, `الفترة الافتراضية = الربع الحالي (${Q.key})`, await page.locator('[data-cx-per]').inputValue());
    check((await text(page, '[data-cx-summary]')) === Q.label, `الملخص «${Q.label}»`, await text(page, '[data-cx-summary]'));
    check(!qp(await hashOf(page)).per, 'الافتراضي لا يُكتب في الرابط');
    const base0 = vp.width === 1280 ? await readCounts(page) : null;
    /* صفحات الأرقام (الكيان، قائمة الرقم) بلا سياق في رابطها تعدّ الكل؛ تُقرأ قبل أي وسم ثم بعده */
    const followCounts = async () => {
      await go(page, '#org?o=org_m&f_o=org_m');
      const org = await page.evaluate(() => [...document.querySelectorAll('[data-entity-num]')].map(x => x.dataset.entityNum + '=' + x.dataset.n).join(','));
      await go(page, '#structure?fh=late&f_o=');
      await page.waitForSelector('[data-pulse-list]', { timeout: 6000 }).catch(() => {});
      return { org, rows: await page.locator('[data-pulse-row]').count() };
    };
    const follow0 = await followCounts();

    await go(page, '#home?f_o=');
    await page.locator('[data-cx-y2027]').click();
    await page.waitForTimeout(800);
    check(qp(await hashOf(page)).per === 'y2027', 'نقرة «2027» ← per=y2027', await hashOf(page));
    check(/^2027/.test(await text(page, '[data-cx-summary]')), 'الملخص يبدأ بـ2027', await text(page, '[data-cx-summary]'));
    check(await page.locator('[data-cx-y2027]').getAttribute('aria-pressed') === 'true', 'زر 2027 مضغوط');

    /* (3) الوسوم في الرابط وبعد إعادة التحميل وعبر الصفحات */
    await pickTag(page, 's', 'late');
    let h = await hashOf(page);
    check(qp(h).xs === 'late' && qp(h).per === 'y2027', 'رقاقة الحالة ← xs=late (والفترة باقية)', h);
    check(/2027 · متأخر/.test(await text(page, '[data-cx-summary]')), 'الملخص «2027 · متأخر»', await text(page, '[data-cx-summary]'));
    await page.reload();
    await page.waitForSelector('#ctx-bar [data-cx]', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(700);
    h = await hashOf(page);
    check(qp(h).xs === 'late' && qp(h).per === 'y2027', 'بعد إعادة التحميل: باقية', h);
    check(await page.locator('#ctx-bar [data-g="s"].on').count() === 1, 'رقاقة الحالة مفعّلة بعد التحميل');
    {
      const f1 = await followCounts();
      /* P1a: السياق واحد: صفحات الأرقام بلا سياق في الرابط تتبع المحفوظ كغيرها، ومكتوباً في شارة ظاهرة (لا فلتر خفي) */
      check(/risk=0/.test(f1.org) && f1.rows > 0 && JSON.stringify(f1) !== JSON.stringify(follow0), 'الكيان وقائمة الرقم يتبعان السياق المحفوظ (متأخر · 2027)', `${JSON.stringify(f1)} vs ${JSON.stringify(follow0)}`);
      check(await page.locator('#ctx-bar [data-cx-chip]').count() === 1 && await page.locator('#ctx-bar [data-cx]').count() === 0 && /2027 · متأخر/.test(await text(page, '[data-cx-summary]')), 'بلا شريط في صفحات الأرقام: شارة السياق وحدها', await text(page, '#ctx-bar'));
    }
    for (const p of PAGES.slice(1)) {
      await go(page, p + '?f_o=');   /* رابط التبويب بلا سياق: يُستعاد ويُكتب في الرابط */
      const hh = await hashOf(page);
      check(qp(hh).xs === 'late' && qp(hh).per === 'y2027' && /2027 · متأخر/.test(await text(page, '[data-cx-summary]')), `التنقل إلى ${p}: السياق يرافقك`, hh);
    }

    /* (4) العدد نفسه تحت الفلتر */
    if (vp.width === 1280) {
      const c = await readCounts(page);
      const vals = Object.values(c).map(v => JSON.stringify(v));
      check(new Set(vals).size === 1, 'العدد نفسه في الملخص والأعمال والكيانات واليوم', JSON.stringify(c));
      const one = Object.values(c)[0];
      check(one.works === one.late && one.at_risk === 0 && one.late > 0, '«متأخر» وحده: الأعمال = المتأخر، ولا معرّض', JSON.stringify(one));
      check(one.works < base0['نظرة'].works, 'الفلتر يغيّر العدد عن غير المفلتر', `${one.works} < ${base0['نظرة'].works}`);
      check(new Set(Object.values(base0).map(v => JSON.stringify(v))).size === 1, 'بلا فلتر: العدد نفسه أيضاً', JSON.stringify(base0));
      /* نوع العمل (xt) يجتمع مع الحالة */
      await go(page, '#board?f_o=');
      await pickTag(page, 't', 'product');
      const c2 = await readCounts(page);
      check(new Set(Object.values(c2).map(v => JSON.stringify(v))).size === 1 && Object.values(c2)[0].works <= one.works, 'الحالة + النوع: العدد نفسه وأضيق', JSON.stringify(c2));
      check(qp(await hashOf(page)).xt === 'product', 'xt=product في الرابط');
      /* الخطة في «القيادة»: سطر العدّ نفسه */
    }

    /* (5) «القيادة»: الشريط ظاهر، والرقم الكبير برابطه المفلتر = صفوف القائمة */
    await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'lead'));
    await page.goto(`${base}/index.html#home?f_o=`);
    await page.waitForSelector('#app-root > *', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(900);
    for (const p of PAGES) { await go(page, p + '?f_o='); check(await barShown(page), `القيادة · ${p}: الشريط ظاهر`); }
    if (vp.width === 1280) {
      const lines = [];
      for (const p of ['#board', '#roadmap', '#today']) { await go(page, p + '?f_o='); lines.push(await text(page, '[data-lead-summary] .lead-summary, p.lead-summary[data-lead-summary]')); }
      check(new Set(lines).size === 1 && lines[0], 'القيادة: سطر العدّ نفسه في الأعمال والخطة واليوم', JSON.stringify(lines));
      await go(page, '#councils?f_o=');
      const top = await page.evaluate(() => ['works', 'late', 'at_risk'].map(k => document.querySelector(`.cn-num[data-one="${k}"]`)?.dataset.n));
      check(top.every(x => new RegExp(`(^|\\D)${x}(\\D|$)`).test(lines[0]) || x === '0'), 'والأرقام نفسها في رأس «الكيانات»', `${top} ${lines[0]}`);
    }
    await go(page, '#home?f_o=');
    const stat = page.locator('[data-ck-stat="late"]').first();
    const n = Number(await stat.getAttribute('data-n'));
    const href = await stat.getAttribute('href');
    check(/per=y2027/.test(href) && /xs=late/.test(href), 'رابط الرقم الكبير يحمل الفترة والوسوم', href);
    /* R4: في «القيادة» النقر على الرقم يفتح درج التفصيل بالعدد نفسه (بالسياق نفسه)، وقائمة التشغيل برابط الرقم */
    await stat.click();
    await page.waitForFunction(() => !!document.querySelector('.dd [data-dd-count]'), null, { timeout: 6000 }).catch(() => {});
    const ddN = await page.locator('.dd [data-dd-count]').getAttribute('data-dd-count').catch(() => null);
    check(Number(ddN) === n, `الدرج بعدد الرقم (${n})`, String(ddN));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.dd-root'), null, { timeout: 4000 }).catch(() => {});
    await go(page, href);
    await page.waitForSelector('[data-pulse-list]', { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(500);
    const rows = await page.locator('[data-pulse-row]').count();
    check(rows === n && n > 0, `صفوف القائمة = الرقم (${n})`, `${rows}`);
    check(await page.locator('#ctx-bar [data-cx]').count() === 0 || await page.evaluate(() => document.getElementById('ctx-bar').hidden), 'قائمة الرقم ليست صفحة مشتركة: بلا شريط');

    /* (6) شارة البطاقة تضبط الرقاقة (المصفوفة للشاشة العريضة)، وشارة المجلس في «كل المجالس» */
    await page.evaluate(() => localStorage.setItem('wb_nav_mode', 'ops'));
    await page.goto(`${base}/index.html#home?f_o=`);
    await page.waitForSelector('#app-root > *', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(700);
    await page.locator('[data-cx-clear]').click();
    await page.waitForTimeout(800);
    h = await hashOf(page);
    check(!['per', 'xk', 'xc', 'xs', 'xt'].some(k => k in qp(h)), '✕ يمسح الفترة والوسوم من الرابط', h);
    check((await text(page, '[data-cx-summary]')) === Q.label, '✕ يعيد الملخص إلى الربع الحالي', await text(page, '[data-cx-summary]'));
    check(await page.locator('[data-cx-clear]').count() === 0, 'لا ✕ بلا سياق');
    if (vp.width === 1280) {
      await go(page, '#board?v=matrix&f_o=');
      await page.locator('.bd-cell button[data-cell]').first().click();
      await page.waitForTimeout(600);
      const tb = page.locator('.bd-card [data-cx-tag^="t:"]').first();
      const tv = String(await tb.getAttribute('data-cx-tag')).split(':')[1];
      await tb.click();
      await page.waitForTimeout(800);
      h = await hashOf(page);
      check(qp(h).xt === tv && await page.locator('#ctx-bar [data-g="t"].on').count() === 1, `شارة النوع على البطاقة ← xt=${tv} والرقاقة مفعّلة`, h);
      await page.locator('[data-cx-clear]').click();
      await page.waitForTimeout(700);
    }
    await go(page, '#councils?gv=councils&f_o=');
    const cb = page.locator('[data-cx-tag^="c:"]').first();
    const cv = String(await cb.getAttribute('data-cx-tag')).split(':')[1];
    await cb.click();
    await page.waitForTimeout(800);
    h = await hashOf(page);
    check(qp(h).xc === cv && /^#councils/.test(h), `شارة المجلس ← xc=${cv} (الصفحة نفسها)`, h);
    await page.locator('[data-cx-clear]').click();
    await page.waitForTimeout(700);

    /* الروابط القديمة f_k/f_s ← xt/xs، وتعارض f_c مع xc ينبّه */
    await go(page, '#board?f_o=&f_k=project&f_s=late');
    h = await hashOf(page);
    check(!/f_k=|f_s=/.test(h) && qp(h).xt === 'project' && qp(h).xs === 'late', 'f_k/f_s القديمة نُقلت إلى xt/xs في الرابط', h);
    check(/مشروع/.test(await text(page, '[data-cx-summary]')) && /متأخر/.test(await text(page, '[data-cx-summary]')), 'وتظهر في الملخص (لا فلتر خفي)');
    await page.locator('[data-cx-clear]').click(); await page.waitForTimeout(700);
    const cs = F.councils.map(c => c.id);
    /* R6: على «كل المحافظ» f_c يُنقل إلى وسم المجلس xc (يحلّ محل الوسم السابق) فلا تعارض هناك */
    await go(page, `#board?f_o=&f_c=${cs[0]}&xc=${cs[1]}`);
    h = await hashOf(page);
    check(!('f_c' in qp(h)) && qp(h).xc === cs[0] && await page.locator('[data-cx-clash]').count() === 0, '#board: f_c صار xc بلا تعارض', h);
    await page.locator('[data-cx-clear]').click(); await page.waitForTimeout(700);
    /* T4: رابط المجلس الواحد يفتح صفحته، والتنبيه عليها كما كان على «المجالس» */
    await go(page, `#councils?f_o=&f_c=${cs[0]}&xc=${cs[1]}`);
    h = await hashOf(page);
    check(/^#council\?/.test(h) && qp(h).id === cs[0] && await page.locator('[data-cx-clash]').count() === 1, 'صفحة المجلس ووسم مجلس آخر لا يلتقيان: تنبيه ظاهر', h);
    await page.locator('[data-cx-clash-fix]').click(); await page.waitForTimeout(700);
    h = await hashOf(page);
    check(!('xc' in qp(h)) && qp(h).id === cs[0] && await page.locator('[data-cx-clash]').count() === 0, '«أسقط وسم المجلس» يزيل xc ويبقي المجلس', h);
    await go(page, `#councils?f_o=&f_c=${cs[0]}&xc=${cs[0]}`);
    check(await page.locator('[data-cx-clash]').count() === 0, 'متفقان: بلا تنبيه');
    /* وعلى القائمة المصفّاة بمجالس (f_c=أ،ب) كما كان */
    await go(page, `#councils?gv=councils&f_o=&f_c=${cs[0]},&xc=${cs[1]}`);
    check(/^#councils/.test(await hashOf(page)) && await page.locator('[data-cx-clash]').count() === 1, 'قائمة «المجالس» المصفّاة ووسم لا يلتقي بها: تنبيه ظاهر', await hashOf(page));
    await page.locator('[data-cx-clear]').click(); await page.waitForTimeout(700);
    /* R6 (مراجعة): مجلس النطاق المحفوظ (A من #councils) لا يتقاطع مع وسم xc=B على «كل المحافظ» */
    await go(page, `#councils?gv=councils&f_o=&f_c=${cs[0]},`);
    await go(page, `#home?f_o=&xc=${cs[1]}`);
    await go(page, '#board');
    h = await hashOf(page);
    const nB = Number(await page.locator('[data-one-works]').first().getAttribute('data-one-works').catch(() => '0'));
    check(qp(h).xc === cs[1] && !('f_c' in qp(h)) && nB > 0, '#board: وسم B وحده يحصر (لا فارغ، ولا f_c من النطاق المحفوظ)', `${h} · أعمال ${nB}`);
    const gcIn = page.locator('.bd-gc-in');
    if (await gcIn.count()) { await gcIn.first().click(); await page.waitForTimeout(800); }
    else { await go(page, '#board?gc=1'); }
    h = await hashOf(page);
    check(qp(h).xc === cs[1] && !('f_c' in qp(h)), 'تغيير أداة في اللوحة يبقي xc=B ولا يعيد f_c', h);
    await go(page, `#councils?gv=councils&f_o=&f_c=${cs[0]},`);
    check(qp(await hashOf(page)).f_c === `${cs[0]},`, 'نطاق المجلس A باقٍ في #councils');
    await page.locator('[data-cx-clear]').click(); await page.waitForTimeout(700);

    /* (7) 390px: الشريط يمرّ داخله وحده */
    for (const p of PAGES) { await go(page, p + '?f_o='); check(!(await hScroll(page)), `${p}: لا تمرير أفقي للصفحة`); }
    if (vp.width === 390) {
      await go(page, '#home?f_o=&per=y2027&xs=late,at_risk&xt=project');
      const sc = await page.evaluate(() => { const s = document.querySelector('[data-cx-scroll]'); const cs = getComputedStyle(s); return { ox: cs.overflowX, wrap: cs.flexWrap, w: s.getBoundingClientRect().width }; });
      check(sc.ox === 'auto' && sc.wrap === 'nowrap' && sc.w <= 390, 'الشريط: تمرير أفقي داخلي بسطر واحد', JSON.stringify(sc));
      check(!(await hScroll(page)), 'بالسياق كاملاً: لا تمرير أفقي للصفحة');
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص «شريط السياق» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «شريط السياق» سليم.');
