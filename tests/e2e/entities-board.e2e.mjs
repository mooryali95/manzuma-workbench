/**
 * tests/e2e/entities-board.e2e.mjs (T4 ب) «الكيانات» بأزرارها الأربعة
 *  مجموع الصفوف = رقم الرأس، وكل رقم يفتح قائمة بعدد صفوفه، وأنواع المجالس سطر واحد لا ينكسر،
 *  ولا تمرير أفقي على 1280 و390 و360 في الوضعين، ومصفوفة المتطلبات تكتب في رابط صفحتها.
 *   node tests/e2e/entities-board.e2e.mjs
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { oneSourceSeed } from '../fixtures/one-source-seed.mjs';

const ROOT = normalize(join(import.meta.dirname, '..', '..'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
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

/* أطول الحالات: اسم مجلس طويل، ومتطلب متأخر ناقص، وعمل متأخر ومرتبط، ومجلس بلا كيان */
function seed() {
  const T = new Date().toISOString().slice(0, 10), F = oneSourceSeed(T);
  F.councils.push({ id: 'x_long', name_ar: 'مجلس التحول الرقمي والشراكات الدولية', org_id: 'org_c', kind: 'exec', seat_count: 12, is_active: true, status: 'active', sort_order: 90 },
    { id: 'x_free', name_ar: 'مجلس المبادرات', org_id: null, kind: 'exec', is_active: true, status: 'active', sort_order: 91 });
  F.individuals = [{ id: 'i1', name_ar: 'خالد', affiliation: 'internal' }];
  F.council_seats = F.councils.map((c, i) => ({ id: 's' + i, council_id: c.id, seat_no: 1, individual_id: 'i1', status: 'confirmed' }));
  F.council_reqs = F.councils.flatMap((c, i) => [{ id: 'ra' + i, council_id: c.id, title: 'اعتماد الميثاق واللائحة الداخلية وسياسة تعارض المصالح', status: 'pending', due_on: i % 2 ? '2020-01-01' : null, sort_order: 1 }, { id: 'rb' + i, council_id: c.id, title: 'أمين السر', status: 'done', sort_order: 2 }]);
  return F;
}
let bad = 0;
const check = (c, m, d = '') => { if (!c) bad++; console.log(`  ${c ? '✓' : '✗'} ${m}${c || !d ? '' : ' — ' + d}`); };
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const TABS = ['#councils?f_o=', '#councils?gv=councils&f_o=', '#councils?gv=councils&cv=reqs&f_o=', '#councils?gv=pf&f_o=', '#councils?gv=brands&f_o='];

for (const width of [1280, 390, 360]) for (const mode of ['lead', 'ops']) {
  console.log(`[${width} ${mode}]`);
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, locale: 'ar', serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(([f, m]) => { if (sessionStorage.getItem('s')) return; localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('wb_nav_mode', m); localStorage.setItem('mi_welcome_done', '1'); sessionStorage.setItem('s', '1'); }, [seed(), mode]);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  const go = async (h, sel = '.cn-page') => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForSelector(sel, { timeout: 15000 }); await page.waitForTimeout(500); };
  await page.goto(base + '/' + TABS[0]); await page.waitForSelector('[data-entity]', { timeout: 20000 });
  for (const h of TABS) { await go(h); const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(over <= 0, `${h}: لا تمرير أفقي`, String(over)); }

  await go(TABS[0], '[data-entity]');
  const labels = await page.$$eval('.eb-ct', xs => xs.filter(x => { const t = x.firstChild, r = document.createRange(); r.selectNodeContents(t); return r.getClientRects().length > 1; }).map(x => x.innerText));
  check(!labels.length, 'نوع المجلس سطر واحد', labels.join('، '));
  const spill = await page.$$eval('.eb-c, .eb-p', xs => xs.filter(x => { const c = x.closest('.eb-row').getBoundingClientRect(); return [...x.children].some(k => { const r = k.getBoundingClientRect(); return r.width && (r.left < c.left - 1 || r.right > c.right + 1); }); }).length);
  check(!spill, 'لا حقيقة خارج بطاقتها', String(spill));
  check(await page.locator('.eb-row [data-kpi-basis], .cn-head [data-kpi-basis]').count() === 0, 'حاشية المجموع في الشرح وحده');

  if (width === 1280 && mode === 'ops') {
    const nums = await page.$$eval('.cn-num', xs => Object.fromEntries(xs.map(x => [x.dataset.one, { n: Number(x.dataset.n), h: x.querySelector('a')?.getAttribute('href') }])));
    for (const [k, row] of [['works', '[data-wt-row]'], ['late', '[data-pulse-row]'], ['at_risk', '[data-pulse-row]']]) { await go(nums[k].h, row); const n = await page.locator(row).count(); check(n === nums[k].n, `الرأس «${k}» ${nums[k].n} = قائمته`, String(n)); }
    await go(TABS[0], '[data-entity]');
    const cells = await page.$$eval('[data-entity-num]', xs => xs.map(a => ({ n: Number(a.dataset.n), h: a.getAttribute('href'), k: a.dataset.entityNum + '|' + a.dataset.dr })).filter(x => x.n));
    for (const c of cells) { await go(c.h, '[data-pulse-list]'); const n = await page.locator('[data-pulse-row]').count(); if (n !== c.n) check(false, `${c.k} ${c.n} = قائمته`, String(n)); }
    check(cells.length > 0, `أرقام الكيانات (${cells.length}) تفتح قوائمها`);
    await go(TABS[1], '.cc-card');
    const sum = await page.$$eval('.cc-works', xs => xs.reduce((a, x) => a + Number(x.dataset.ccWorks), 0));
    check(sum === nums.works.n, 'مجموع بطاقات المجالس = الرأس', `${sum} ≠ ${nums.works.n}`);
    await go(TABS[3], '.pl-row');
    const pf = await page.evaluate(() => [...document.querySelectorAll('.pl [data-pf-works]')].reduce((a, x) => a + Number(x.dataset.pfWorks), 0) + [...document.querySelectorAll('.pl [data-loose]')].reduce((a, x) => a + Number(x.dataset.loose), 0));
    check(pf === nums.works.n, 'مجموع المحافظ وما بلا محفظة = الرأس', `${pf} ≠ ${nums.works.n}`);
    await go(TABS[2], '[data-lens="org"]'); await page.locator('[data-lens="org"]').first().click(); await page.waitForTimeout(500);
    const h = await page.evaluate(() => location.hash);
    check(/^#councils\?/.test(h) && /ql=org/.test(h) && /gv=councils/.test(h), 'المصفوفة تكتب في رابط صفحتها', h);
  }
  if (mode === 'lead') check(await page.locator('[data-new-entity], [data-add-council], [data-eg-move]').count() === 0, 'القيادة بلا أفعال');
  check(!errs.length, 'لا أخطاء JavaScript', errs.join(' | '));
  await ctx.close();
}
await browser.close(); server.close();
console.log(bad ? `\n${bad} فشل` : '\nسليم');
process.exit(bad ? 1 : 0);
