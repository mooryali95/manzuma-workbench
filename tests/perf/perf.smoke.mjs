/**
 * tests/perf/perf.smoke.mjs  (v6.74، الأداء)
 * فحص أداء في المتصفح بتغذية محلية كبيرة (~5000 سجل): إقلاع حتى أول عرض، ورسم الصفحات الثقيلة،
 * والصفحات الكسولة (الخريطة، الجانت، الهيكلة، الإدارة) تُحمَّل عند الطلب لا عند الإقلاع.
 *   node tests/perf/perf.smoke.mjs   (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 *   PERF_REPORT=/tmp/perf.json لحفظ القياسات، PERF_TRACE=/tmp/perf.zip لحفظ أثر Playwright اختياريًا.
 *   PERF_SCALE=2 يضاعف الأعداد؛ الميزانيات بالملّي ثانية في BUDGET (PERF_SLACK يضاعفها لأجهزة بطيئة).
 */
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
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
  const now = Number(process.env.PERF_TIME || Date.now());
  const day = (d) => new Date(now + d * 86400000).toISOString().slice(0, 10);
  const nC = 40 * scale, nPr = 400 * scale, nP = 1600 * scale, nT = 1400 * scale;
  const portfolios = [1, 2, 3, 4].map(i => ({ id: 'pf' + i, key: 'k' + i, name_ar: 'محفظة ' + i, color: '#085041', bg_color: '#E1F5EE', sort_order: i, council_id: 'council_perf' }));
  const concepts = Array.from({ length: nC }, (_, i) => ({ id: 'c' + i, name: 'مفهوم ' + i, entity_type: 'مفهوم', portfolio_id: 'pf' + (1 + i % 4), council_id: 'council_perf', is_active: true }));
  const products = Array.from({ length: nPr }, (_, i) => ({ id: 'pr' + i, name: 'منتج ' + i, entity_type: 'منتج', parent_id: 'c' + (i % nC), is_active: true }));
  const projects = Array.from({ length: nP }, (_, i) => ({ id: 'p' + i, name: 'مشروع ' + i, entity_type: 'مشروع', parent_id: 'c' + (i % nC), parent_item_id: 'pr' + (i % nPr), is_active: true }));
  const project_phases = projects.map((p, i) => ({ id: 'ph' + i, item_id: p.id, name: 'التنفيذ', start_date: day(-30 - i % 20), end_date: day(-10 + i % 40), status: 'in_progress', sort_order: 0 }));
  const tasks = Array.from({ length: nT }, (_, i) => ({ id: 't' + i, title: 'مهمة ' + i, status: i % 5 ? 'open' : 'done', link_level: 'item', link_id: 'p' + (i % nP), confidence: 'high', created_at: new Date(now - i * 60000).toISOString() }));
  return {
    councils: [{ id: 'council_perf', name_ar: 'مجلس الأداء', icon: '🏛', color: '#8B6914', sort_order: 1, is_active: true, status: 'active' }],
    portfolios, concepts, products, projects, initiatives: [], project_phases, tasks
  };
}

const samples = [];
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
  if (process.env.PERF_TRACE) await ctx.tracing.start({ screenshots: true, snapshots: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });

  /* التوقيت كله في ساعة الصفحة نفسها. لا نفرغ جذر التطبيق ولا نقبل نص الصفحة السابقة. */
  async function measure(hash, content, action, label, limit) {
    const result = await page.evaluate(({ hash, content, action, limit }) => {
      const started = hash === '#board' ? 0 : performance.now();
      if (hash !== '#board') location.hash = hash;
      const [route, search] = hash.slice(1).split('?');
      let first = null, actionable = false;
      return new Promise(resolve => {
        function frame() {
          const ms = Math.round(performance.now() - started);
          const [view, query] = location.hash.slice(1).split('?');
          const params = new URLSearchParams(query);
          const correct = route === view && [...new URLSearchParams(search)].every(([k, v]) => params.get(k) === v);
          const root = document.querySelector('#app-root');
          const visible = el => el && el.getClientRects().length && getComputedStyle(el).visibility === 'visible'
            && !el.closest('[inert], [aria-hidden="true"]');
          const rendered = correct && visible(root?.querySelector(content));
          if (rendered && first === null) first = Math.round(performance.now() - started);
          const control = rendered && root.querySelector(action);
          const shown = !!control && visible(control) && !control.matches(':disabled, [aria-disabled="true"]');
          if (shown && actionable) return resolve({ ready: true, content_ms: first, action_ms: Math.round(performance.now() - started) });
          actionable = shown;
          /* حدّ الانتظار منفصل عن الميزانية، فلا يُسجَّل انتهاء المهلة زمن رسم ناجحًا. */
          if (ms > Math.max(15000, limit * 3)) return resolve({ ready: false, content_ms: first, action_ms: null, view });
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
    }, { hash, content, action, limit });
    samples.push({ hash, ...result, budget_ms: limit });
    check(result.ready && result.action_ms < limit, label + ' < ' + limit + 'ms',
      result.ready ? result.action_ms + 'ms' : 'لم تظهر الوجهة أو أداة التفاعل في ' + result.view);
    console.log('   ', hash, JSON.stringify(result));
  }
  await page.goto(`${base}/index.html#board`, { waitUntil: 'commit' });
  await measure('#board', '.bd-kpis', 'a.bd-row', 'فتح المحافظ', BUDGET.boot);
  const perf = await page.waitForFunction(() => window.__mwPerf, null, { timeout: 5000 }).then(h => h.jsonValue(), () => null);
  check(!!perf && Number.isFinite(perf.first_render_ms), 'قياس الإقلاع متاح في window.__mwPerf', JSON.stringify(perf));
  console.log('  توقيت التطبيق', { data_ms: perf?.data_ms, first_render_ms: perf?.first_render_ms });

  const lazy = ['/js/views/map.js', '/js/views/roadmap.js', '/js/views/structure.js', '/js/views/admin.js'];
  const early = lazy.filter(p => requested.has(p));
  check(early.length === 0, 'الصفحات الكسولة لا تُجلب عند الإقلاع', early.join(', '));

  for (const [hash, content, action, label] of [
    ['#tasks', '.tk-row .tk-title', '#tk-cap-in', 'المهام'],
    ['#councils?gv=tree&f_o=', '[data-tree] [data-gt-toggle]', '[data-gt-all]', 'الشجرة'],   /* T4: بدل الشجرة الكبرى؛ الفعل «فتح الكل» */
    ['#matrix', '.mx-table', '#mx-reload', 'المصفوفة'],
    ['#map', '#mp-title', '#mp-q', 'الخريطة'],
    ['#roadmap', '.rm-grid .rm-row', '.rm-zoom [data-zoom="quarter"]', 'الجانت']
  ]) await measure(hash, content, action, label, BUDGET.view);
  check(requested.has('/js/views/map.js'), 'وحدة الخريطة جُلبت عند فتحها');
  if (errs.length) check(false, 'بلا أخطاء JavaScript', errs.slice(0, 3).join(' | '));
  if (process.env.PERF_TRACE) await ctx.tracing.stop({ path: process.env.PERF_TRACE });
  if (process.env.PERF_REPORT) await writeFile(process.env.PERF_REPORT, JSON.stringify({
    rows, browser: browser.version(), viewport: page.viewportSize(), slack: SLACK, samples, failures
  }, null, 2) + '\n');
  await ctx.close();
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الأداء (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الأداء سليم.');
