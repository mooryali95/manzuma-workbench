/**
 * tests/e2e/automation.e2e.mjs  (v6.89، م5 «الأتمتة والاستبقاء» — مرآة المحوّل المحلي لمشغّلات الخادم)
 * (a) اتخاذ قرار يولّد لقطة «حدث حوكمي · اعتماد قرار» للعمل، بمالية مختومة، وتظهر في المكتبة؛ (b) بوابة المرحلة (تغيّر الحالة)
 * تولّد لقطة، وتغيّر التقدّم وحده لا يولّد؛ (c) الأرشفة لقطة «قبل فعل حساس» بالحالة السابقة، والاستعادة لقطة حدث؛
 * (d) لا لقطة تلقائية لتعديل عادي؛ (e) اللقطة المخفية بالاستبقاء لا تُسرد؛ (f) 390px بلا تمرير أفقي. ولا طلب خارج التطبيق.
 *   node tests/e2e/automation.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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
  await page.waitForTimeout(600);
}
async function reload(page, h) {
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  if (h) await gotoHash(page, h);
  await page.waitForTimeout(400);
}


const NOW = Date.now();
const FIXTURE = {
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' }],
  portfolios: [{ id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' }],
  concepts: [{ id: 'c1', name: 'خط التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع القرار', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active', orbit_decision: 'هل نعتمد التصميم؟' },
    { id: 'w2', name: 'مشروع الأرشفة', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }],
  project_phases: [{ id: 'ph1', item_id: 'w1', name: 'التصميم', status: 'in_progress', progress: 30, sort_order: 1, start_date: '2026-01-01', end_date: '2026-03-01' }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  finance: [], decisions: [],
  fin_links: [{ item_id: 'w1', ruya_project_id: '11111111-1111-4111-8111-111111111111', status: 'linked', score: 1 }],
  fin_snapshot: [{ item_id: 'w1', ruya_project_id: '11111111-1111-4111-8111-111111111111', currency: 'SAR', bac: 1000, eac: 1100,
    ev: 400, pv: 500, cpi: 0.9, data_quality_flags: [], as_of: new Date(NOW).toISOString(), computed_at: new Date(NOW).toISOString() }]
};
const store = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const ad = (page, fn, ...a) => page.evaluate(([f, a]) => window.__mw.store.adapter[f](...a), [fn, a]);
const snaps = async (page) => (await store(page)).snaps || [];
const foreign = [];

async function a_decision(page) {
  console.log(`${TAG} (a) اتخاذ قرار ← لقطة حدث مرتبطة`);
  await ad(page, 'recordDecision', 'projects', 'w1', { outcome: 'اعتماد التصميم' });
  const s = await store(page);
  const ev = (s.snaps || []).filter(x => x.kind === 'event' && x.trigger_ref?.event === 'decision');
  check(ev.length === 1 && ev[0].scope_type === 'project' && ev[0].scope_id === 'w1', 'لقطة حدث للعمل', JSON.stringify(ev.map(x => x.scope_id)));
  check(ev[0]?.trigger_ref?.decision_id === s.decisions[0].id, 'مرتبطة بمعرّف القرار');
  check((s.snap_fin_seal || []).some(z => z.snap_id === ev[0]?.id && z.n === 1), 'بمالية مختومة');
  await reload(page, '#snapshots');
  check(/حدث حوكمي · اعتماد قرار/.test(await page.locator('#app-root').innerText()), 'المكتبة تعرض «حدث حوكمي · اعتماد قرار»');
}

async function b_gate(page) {
  console.log(`${TAG} (b) بوابة المرحلة`);
  const n0 = (await snaps(page)).length;
  await ad(page, 'update', 'project_phases', 'ph1', { progress: 60 });
  check((await snaps(page)).length === n0, 'تغيّر التقدّم وحده لا يولّد لقطة');
  await ad(page, 'update', 'project_phases', 'ph1', { status: 'completed' });
  const g = (await snaps(page)).filter(x => x.trigger_ref?.event === 'phase_gate');
  check(g.length === 1 && g[0].trigger_ref.from === 'in_progress' && g[0].trigger_ref.to === 'completed', 'لقطة بوابة بالانتقال', JSON.stringify(g[0]?.trigger_ref));
}

async function c_archive(page) {
  console.log(`${TAG} (c) الأرشفة والاستعادة`);
  await ad(page, 'update', 'projects', 'w2', { status: 'archived' });
  const s = await store(page);
  const pre = (s.snaps || []).find(x => x.kind === 'pre_action' && x.scope_id === 'w2');
  check(!!pre, 'لقطة «قبل فعل حساس»');
  const m = (s.snap_members || []).find(x => x.snap_id === pre?.id && x.entity === 'item');
  check(m?.status === 'active', 'تحمل الحالة قبل الأرشفة', m?.status);
  check(s.projects.find(p => p.id === 'w2')?.status === 'archived', 'والأرشفة تمّت');
  await ad(page, 'update', 'projects', 'w2', { status: 'active' });
  check((await snaps(page)).some(x => x.trigger_ref?.event === 'restore' && x.scope_id === 'w2'), 'الاستعادة لقطة حدث');
}

async function d_noAuto(page) {
  console.log(`${TAG} (d) لا لقطة لتعديل عادي`);
  const n0 = (await snaps(page)).length;
  await ad(page, 'update', 'projects', 'w1', { name: 'مشروع القرار (معدّل)' });
  check((await snaps(page)).length === n0, 'تعديل الاسم لا يولّد لقطة');
}

async function e_hidden(page) {
  console.log(`${TAG} (e) المخفية بالاستبقاء لا تُسرد`);
  const all = await ad(page, 'listSnapshots', {});
  await page.evaluate(id => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); s.snaps.find(x => x.id === id).hidden_at = new Date().toISOString(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(s)); }, all[0].id);
  const after = await ad(page, 'listSnapshots', {});
  check(after.length === all.length - 1 && !after.some(x => x.id === all[0].id), 'اللقطة المخفية خارج القائمة');
}

async function f_narrow(page) {
  console.log(`${TAG} (f) 390px`);
  await reload(page, '#snapshots');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(over <= 1, 'لا تمرير أفقي في المكتبة', `+${over}px`);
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
        localStorage.setItem('mi_welcome_done', '1');
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    page.on('request', r => { if (!/^(data:|blob:)|^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(r.url()) && !r.url().startsWith(base)) foreign.push(r.url()); });
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#board`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [a_decision, f_narrow] : [a_decision, b_gate, c_archive, d_noAuto, e_hidden];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    check(!foreign.length, 'لا طلب خارج التطبيق (لا اتصال بـ«رؤية»)', short(foreign.join(' '), 300));
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الأتمتة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الأتمتة سليم.');
