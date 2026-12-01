/**
 * tests/smoke/smoke.mjs  (v6.54)
 * فحص متصفح: يفتح التطبيق في الوضع المحلي ويمرّ على كل صفحة على الحاسوب والجوال،
 * ويفشل عند أي خطأ JavaScript (مثل تعريف مكرر بعد دمج)، أو صفحة فارغة، أو تمرير أفقي.
 *   node tests/smoke/smoke.mjs        (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 * الإنتاج يعمل على supabase؛ الفحص يقدّم config.js بالوضع المحلي دون تعديل الملف.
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

/* بيانات صغيرة: مجلسان، والمشروع والمفهوم في المجلس الثاني (يختبر فتحهما من مجلس آخر) */
const FIXTURE = {
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 1, is_active: true },
    { id: 'council_smoke', name_ar: 'مجلس الفحص', icon: '🧪', color: '#085041', sort_order: 2, is_active: true }],
  portfolios: [
    { id: 'pf_foundation', key: 'foundation', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 1, council_id: 'council_manzuma' },
    { id: 'pf_smoke', key: 'smoke', name_ar: 'محفظة الفحص', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'council_smoke' }],
  concepts: [{ id: 'c_smoke', name: 'مفهوم الفحص', entity_type: 'مفهوم', portfolio_id: 'pf_smoke', council_id: 'council_smoke', is_active: true }],
  products: [{ id: 'pr_smoke', name: 'منتج الفحص', entity_type: 'منتج', parent_id: 'c_smoke', is_active: true }],
  projects: [{ id: 'p_smoke', name: 'مشروع الفحص', entity_type: 'مشروع', parent_id: 'c_smoke', is_active: true }]
};
const ROUTES = ['today', 'tasks', 'orbit', 'councils', 'board', 'board?g=brand', 'map', 'structure', 'portfolios', 'portfolio?pf=pf_foundation',
  'roadmap', 'brands', 'archive', 'matrix', 'tree', 'tree?mode=cards', 'workbench',
  'item?id=p_smoke', 'project?id=p_smoke', 'item?id=pr_smoke', 'concept?id=c_smoke'];
const MUST_SHOW = { board: 'كل المحافظ', 'board?g=brand': 'كل المحافظ', 'item?id=p_smoke': 'مشروع الفحص', 'project?id=p_smoke': 'مشروع الفحص', 'concept?id=c_smoke': 'مفهوم الفحص' };

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const failures = [];
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());   /* لا شبكة خارجية: فحص ثابت في CI */
    await ctx.addInitScript(f => {
      if (!localStorage.getItem('manzuma_wb_v4')) localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
    }, FIXTURE);
    const page = await ctx.newPage();
    let errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { failures.push(`[${vp.width}px] التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); break; }
    for (const r of ROUTES) {
      errs = [];
      if (r.startsWith('item') || r.startsWith('project') || r.startsWith('concept')) {
        await page.evaluate(() => { location.hash = '#orbit?c=council_manzuma'; });   /* ابدأ من المجلس الآخر */
        await page.waitForTimeout(300);
      }
      await page.evaluate(h => { location.hash = h; }, r);
      await page.waitForTimeout(900);
      const text = (await page.locator('#app-root').innerText().catch(() => '')).trim();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const tag = `[${vp.width}px] #${r}`;
      const bad = [];
      if (errs.length) bad.push(errs.join(' | '));
      if (text.length < 10) bad.push('الصفحة فارغة');
      if (MUST_SHOW[r] && !text.includes(MUST_SHOW[r])) bad.push(`لم يظهر «${MUST_SHOW[r]}»`);
      if (overflow > 4) bad.push(`تمرير أفقي ${overflow}px`);
      if (bad.length) failures.push(`${tag}: ${bad.join(' · ')}`);
      console.log(`${bad.length ? '✗' : '✓'} ${tag}`);
    }
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error('\nفشل الفحص:\n' + failures.join('\n')); process.exit(1); }
console.log('\nكل الصفحات سليمة.');
