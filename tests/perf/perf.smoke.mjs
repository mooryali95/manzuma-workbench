/**
 * tests/perf/perf.smoke.mjs  (v6.74، الأداء)
 * فحص أداء في المتصفح بتغذية محلية كبيرة (~5000 سجل): إقلاع حتى أول عرض، ورسم الصفحات الثقيلة،
 * والصفحات الكسولة (الخريطة، الجانت، الهيكلة، الإدارة) تُحمَّل عند الطلب لا عند الإقلاع.
 *   node tests/perf/perf.smoke.mjs   (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 *   PERF_SCALE=2 يضاعف الأعداد؛ الميزانيات بالملّي ثانية في BUDGET (PERF_SLACK يضاعفها لأجهزة بطيئة).
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';

const ROOT = normalize(join(import.meta.dirname, '..', '..'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const requested = new Set();
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  requested.add(path);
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

const SLACK = Number(process.env.PERF_SLACK || 1);
const BUDGET = { boot: 8000 * SLACK, view: 3000 * SLACK };

/* ─── التغذية: 1 مجلس، 4 محافظ، 40 مفهوماً، 400 منتج، 1600 مشروع، 1600 مرحلة، 1400 مهمة ≈ 5000 ─── */
export function bigFixture(scale = 1) {
  const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  const nC = 40 * scale, nPr = 400 * scale, nP = 1600 * scale, nT = 1400 * scale;
  const portfolios = [1, 2, 3, 4].map(i => ({ id: 'pf' + i, key: 'k' + i, name_ar: 'محفظة ' + i, color: '#085041', bg_color: '#E1F5EE', sort_order: i, council_id: 'council_perf' }));
  const concepts = Array.from({ length: nC }, (_, i) => ({ id: 'c' + i, name: 'مفهوم ' + i, entity_type: 'مفهوم', portfolio_id: 'pf' + (1 + i % 4), council_id: 'council_perf', is_active: true }));
  const products = Array.from({ length: nPr }, (_, i) => ({ id: 'pr' + i, name: 'منتج ' + i, entity_type: 'منتج', parent_id: 'c' + (i % nC), is_active: true }));
  const projects = Array.from({ length: nP }, (_, i) => ({ id: 'p' + i, name: 'مشروع ' + i, entity_type: 'مشروع', parent_id: 'c' + (i % nC), parent_item_id: 'pr' + (i % nPr), is_active: true }));
  const project_phases = projects.map((p, i) => ({ id: 'ph' + i, item_id: p.id, name: 'التنفيذ', start_date: day(-30 - i % 20), end_date: day(-10 + i % 40), status: 'in_progress', sort_order: 0 }));
  const tasks = Array.from({ length: nT }, (_, i) => ({ id: 't' + i, title: 'مهمة ' + i, status: i % 5 ? 'open' : 'done', link_level: 'item', link_id: 'p' + (i % nP), confidence: 'high', created_at: new Date(Date.now() - i * 60000).toISOString() }));
  return {
    councils: [{ id: 'council_perf', name_ar: 'مجلس الأداء', icon: '🏛', color: '#8B6914', sort_order: 1, is_active: true, status: 'active' }],
    portfolios, concepts, products, projects, initiatives: [], project_phases, tasks
  };
}

const failures = [];
const check = (cond, msg, detail = '') => { if (cond) console.log(`  ✓ ${msg}`); else { failures.push(msg + (detail ? ` — ${detail}` : '')); console.log(`  ✗ ${msg}${detail ? ' — ' + detail : ''}`); } };

const FIX = bigFixture(Number(process.env.PERF_SCALE || 1));
const rows = Object.values(FIX).reduce((a, v) => a + (Array.isArray(v) ? v.length : 0), 0);
console.log(`تغذية الأداء: ${rows} سجل`);

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (!sessionStorage.getItem('perf_seeded')) {
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      sessionStorage.setItem('perf_seeded', '1');
    }
  }, FIX);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });

  const t0 = Date.now();
  await page.goto(`${base}/index.html#board`);
  const booted = await page.waitForSelector('#app-root > *:not(.sk-wrap)', { timeout: BUDGET.boot * 2 }).then(() => true, () => false);
  const wall = Date.now() - t0;
  check(booted, 'التطبيق أقلع بالتغذية الكبيرة');
  const perf = await page.waitForFunction(() => window.__mwPerf, null, { timeout: 5000 }).then(h => h.jsonValue(), () => null);
  check(!!perf && Number.isFinite(perf.first_render_ms), 'قياس الإقلاع متاح في window.__mwPerf', JSON.stringify(perf));
  console.log(`  الإقلاع: ${wall}ms (من التطبيق: البيانات ${perf?.data_ms}ms، أول عرض ${perf?.first_render_ms}ms)`);
  check(wall < BUDGET.boot, `الإقلاع حتى أول عرض < ${BUDGET.boot}ms`, `${wall}ms`);

  const lazy = ['/js/views/map.js', '/js/views/roadmap.js', '/js/views/structure.js', '/js/views/admin.js'];
  const early = lazy.filter(p => requested.has(p));
  check(early.length === 0, 'الصفحات الكسولة لا تُجلب عند الإقلاع', early.join(', '));

  for (const [hash, sel, label] of [
    ['#tasks', '#app-root', 'المهام'], ['#tree', '#app-root', 'الشجرة'], ['#matrix', '#app-root', 'المصفوفة'],
    ['#map', '#app-root', 'الخريطة (كسولة)'], ['#roadmap', '#app-root', 'الجانت (كسولة)']]) {
    const before = await page.evaluate(() => document.getElementById('app-root').innerHTML.length);
    const t = Date.now();
    await page.evaluate(h => { document.getElementById('app-root').innerHTML = ''; location.hash = h; }, hash);
    const drawn = await page.waitForFunction(s => (document.querySelector(s)?.innerText || '').trim().length > 20, sel, { timeout: BUDGET.view * 2 }).then(() => true, () => false);
    const ms = Date.now() - t;
    check(drawn && ms < BUDGET.view, `رسم ${label} < ${BUDGET.view}ms (${ms}ms)`, `${ms}ms (قبله ${before} حرفاً)`);
  }
  check(requested.has('/js/views/map.js'), 'وحدة الخريطة جُلبت عند فتحها');
  if (errs.length) check(false, 'بلا أخطاء JavaScript', errs.slice(0, 3).join(' | '));
  await ctx.close();
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الأداء (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الأداء سليم.');
