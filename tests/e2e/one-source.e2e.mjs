/**
 * tests/e2e/one-source.e2e.mjs  (R1 «مصدر واحد للأرقام»)
 * البذرة: tests/fixtures/one-source-seed.mjs (أربعة كيانات × ثلاثة مجالس × ثلاثة أعمال: مستقر/مهدد/متأخر؛ ثلثها منتجات).
 *  (1) نظرة (#home) والأعمال (#board) والكيانات (#councils) واليوم (#today) تعرض العدد نفسه للأعمال والمتأخر والمعرّض،
 *      في القمة (37 · 12 · 12، بعمل موقوف) وفي الكيان (10/9 · 3 · 3).
 *  (2) «اليوم» و«مهامي» في المجالس والخريطة تتبدّل مع f_o (مهام كيان آخر لا تظهر، ومجالس الخريطة من المستوى).
 *  (3) العناوين: «المجالس»، «كل المحافظ» ← «محافظ ‹الكيان›»، رأس المصفوفة باسم المستوى، مسار الورش يبدأ بـ«الأدوات».
 *  (4) صيغة تاريخ واحدة في رؤوس نظرة وكل المحافظ والمجالس واليوم.
 *  (5) 390px: لا تمرير أفقي. ولا أخطاء JavaScript.
 *   node tests/e2e/one-source.e2e.mjs      (يحتاج playwright)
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
const attrNum = (page, sel, a) => page.evaluate(([s, a]) => { const el = document.querySelector(s); return el ? Number(el.getAttribute(a)) : null; }, [sel, a]);
const text = (page, sel) => page.evaluate(s => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() || '', sel);

/* أرقام كل صفحة: { works, late, at_risk } */
async function readCounts(page, fo) {
  const out = {};
  await go(page, '#home', fo);
  out['نظرة'] = { works: await attrNum(page, '[data-one-works]', 'data-one-works'), late: await attrNum(page, '[data-ck-stat="late"]', 'data-n'), at_risk: await attrNum(page, '[data-ck-stat="risk"]', 'data-n') };
  await go(page, '#board', fo);
  out['الأعمال'] = { works: await attrNum(page, '.bd-kpis', 'data-one-works'), late: await attrNum(page, '.bd-kpis', 'data-one-late'), at_risk: await attrNum(page, '.bd-kpis', 'data-one-at_risk') };
  /* الكيان الواحد: رقماه في صفحته، وأعماله رقم «الأعمال» */
  await go(page, fo ? `#org?o=${fo}` : '#councils', fo);
  out[fo ? 'صفحة الكيان' : 'الكيانات'] = fo
    ? { works: out['الأعمال'].works, late: await attrNum(page, '[data-entity-num="late"]', 'data-n'), at_risk: await attrNum(page, '[data-entity-num="risk"]', 'data-n') }
    : { works: await attrNum(page, '.cn-num[data-one="works"]', 'data-n'), late: await attrNum(page, '.cn-num[data-one="late"]', 'data-n'), at_risk: await attrNum(page, '.cn-num[data-one="at_risk"]', 'data-n') };
  await go(page, '#today', fo);
  out['اليوم'] = { works: await attrNum(page, '[data-one-works]', 'data-one-works'), late: await attrNum(page, '.td-h-tile[data-one="late"]', 'data-n'), at_risk: await attrNum(page, '.td-h-tile[data-one="at_risk"]', 'data-n') };
  return out;
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}]`;
    console.log(`\n— ${vp.width}px —`);
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript((f) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops'); /* R2: عناصر العدّ المقروءة هنا (البلاطات والمؤشرات) في «التشغيل»؛ تطابق أرقام «القيادة» في modes-pages.e2e */ sessionStorage.setItem('s', '1'); } }, F);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(`${base}/index.html#home`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail('التطبيق لم يقلع'); await ctx.close(); continue; }
    await page.waitForTimeout(600);

    if (vp.width === 1280) {
      /* (1) العدد نفسه */
      for (const [fo, exp] of [['', { works: 37, late: 12, at_risk: 12 }], ['org_m', { works: 10, late: 3, at_risk: 3 }], ['org_a', { works: 9, late: 3, at_risk: 3 }]]) {
        const c = await readCounts(page, fo);
        for (const [pg, v] of Object.entries(c)) check(JSON.stringify(v) === JSON.stringify(exp), `${fo || 'القمة'} · ${pg}: أعمال ${exp.works} · متأخر ${exp.late} · معرّض ${exp.at_risk}`, JSON.stringify(v));
      }
      /* (2) اليوم والمجالس والخريطة بالمستوى */
      await go(page, '#today', '');
      const tTop = await text(page, '.td-mine');
      await go(page, '#today', 'org_a');
      const tA = await text(page, '.td-mine');
      check(/\(منظومة\)/.test(tTop), 'اليوم في القمة: مهام منظومة ظاهرة', short(tTop, 120));
      check(!/\((منظومة|CMO|ملكة)\)/.test(tA) && /\(الأهلية للأيتام\)/.test(tA), 'اليوم في الأهلية: مهام الأهلية وحدها', short(tA, 160));
      const mine = async (fo) => { await go(page, '#today?dk=tasks', fo); return page.locator('.tk-row:not(.done), .tk-item:not(.done), [data-task]').evaluateAll(xs => new Set(xs.map(x => x.dataset.id || x.dataset.task || x.textContent)).size); };
      const mTop = await mine(''), mA = await mine('org_a');
      check(mTop > mA && mA > 0, 'مهامي تتبدّل مع الكيان', `${mTop} ← ${mA}`);
      await go(page, '#map', '');
      const mapTop = await text(page, '#app-root');
      await go(page, '#map', 'org_a');
      const mapA = await text(page, '#app-root');
      check(mapTop !== mapA, 'الخريطة: النص يتبدّل مع الكيان');
      { const m = mapA.match(/.{0,300}— (منظومة|CMO|ملكة)[^ ]*.{0,60}/); check(!m, 'الخريطة في الأهلية: لا مجالس كيان آخر', m ? m[0] : ''); }
      /* (3) العناوين */
      await go(page, '#councils', '');
      check((await text(page, '.cn-title')) === 'الكيانات', 'عنوان الصفحة «الكيانات»');
      await go(page, '#board', '');
      check((await text(page, '.bd-head h1')) === 'الأعمال', 'القمة: «الأعمال»', await text(page, '.bd-head h1'));
      await go(page, '#board', 'org_a');
      check((await text(page, '.bd-head h1')) === 'الأعمال · الأهلية للأيتام', 'الكيان: «الأعمال · الأهلية للأيتام»', await text(page, '.bd-head h1'));
      await go(page, '#matrix', 'org_a');
      check(/^الكيانات\s*›?\s*الأهلية للأيتام/.test(await text(page, '#page-crumbs')), 'رأس المصفوفة باسم المستوى (مسار الصفحة الموحّد)', await text(page, '#page-crumbs'));
      await go(page, '#workshops', null);
      check((await text(page, '.breadcrumb a')) === 'الأدوات', 'مسار الورش يبدأ بـ«الأدوات»', await text(page, '.breadcrumb a'));
      /* (4) صيغة التاريخ الواحدة */
      const dates = {};
      for (const [h, sel] of [['#home', '.ck-date'], ['#board', '.bd-date'], ['#councils', '.db-date'], ['#today', '.td-date']]) { await go(page, h, ''); dates[h] = await text(page, sel); }
      const uniq = new Set(Object.values(dates));
      check(uniq.size === 1 && /\d{4}/.test([...uniq][0]), 'تاريخ واحد بالصيغة نفسها (بالسنة) في الرؤوس', JSON.stringify(dates));
    }
    /* (5) 390px */
    for (const h of ['#home', '#board', '#councils', '#today']) { await go(page, h, vp.width === 390 ? 'org_a' : ''); check(!(await hScroll(page)), `${h}: لا تمرير أفقي`); }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص «مصدر واحد للأرقام» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «مصدر واحد للأرقام» سليم.');
