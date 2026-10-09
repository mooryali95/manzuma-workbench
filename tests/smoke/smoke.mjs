/**
 * tests/smoke/smoke.mjs  (v6.20)
 * فحص متصفح: يفتح التطبيق في الوضع المحلي ويمرّ على كل صفحة،
 * ويفشل عند أي خطأ JavaScript (مثل تعريف مكرر بعد دمج) أو صفحة فارغة.
 *   node tests/smoke/smoke.mjs
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const ROOT = normalize(join(import.meta.dirname, '..', '..'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const p = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!p.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try { const body = await readFile(p.endsWith('/') ? join(p, 'index.html') : p); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }).end(body); }
  catch { res.writeHead(404).end(); }
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const ROUTES = ['today', 'tasks', 'matrix', 'orbit', 'councils', 'tree', 'tree?mode=cards', 'portfolios', 'workbench', 'brands'];
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const failures = [];
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport: vp });
    let errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { failures.push(`[${vp.width}px] التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await page.close(); break; }
    const routes = [...ROUTES];
    for (let i = 0; i < routes.length; i++) {
      const r = routes[i];
      errs = [];
      await page.evaluate(h => { location.hash = h; }, r);
      await page.waitForTimeout(600);
      const text = (await page.locator('#app-root').innerText().catch(() => '')).trim();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const tag = `[${vp.width}px] #${r}`;
      if (errs.length) failures.push(`${tag}: ${errs.join(' | ')}`);
      if (text.length < 10) failures.push(`${tag}: الصفحة فارغة`);
      if (overflow > 4) failures.push(`${tag}: تمرير أفقي ${overflow}px`);
      if (r === 'tree') {   /* أول مشروع في الشجرة الكبرى يُضاف للفحص */
        const pid = await page.evaluate(() => document.querySelector('a[href^="#project?id="]')?.getAttribute('href').slice(1));
        if (pid) routes.push(pid);
      }
      console.log(`${errs.length || text.length < 10 || overflow > 4 ? '✗' : '✓'} ${tag}`);
    }
    await page.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error('\nفشل الفحص:\n' + failures.join('\n')); process.exit(1); }
console.log('\nكل الصفحات سليمة.');
