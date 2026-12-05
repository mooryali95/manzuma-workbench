/**
 * tests/e2e/move.e2e.mjs  (WP10 + WP11)
 * فحص طرفي للنقل الذري في الهيكل والترتيب في «الإدارة ← الهيكل» (للمالك، الوضع المحلي):
 *  (a) نقل عملين إلى محفظة أخرى: المعاينة تسرد الأثر وتنبّه لتغيّر المجلس ← تأكيد ← انتقلا ← «تراجع» يعيدهما.
 *  (b) نقل محفظة إلى مجلس آخر: خطوطها وتشكيلاتها تتبعها، ويبقى بعد إعادة التحميل.
 *  (c) نقل مجلس إلى كيان آخر، والهدف المؤرشف غائب عن القائمة.
 *  (d) دون اتصال: النقل يُرفض بسبب مقروء ولا يتغير شيء.
 *  (e) ترتيب الكيانات وأنواع المجالس بـAlt+↓، ويبقى بعد إعادة التحميل.
 *  (f) 390×844: لا تمرير أفقي. ولا أخطاء JavaScript.
 *   node tests/e2e/move.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

const C = (id, name_ar, so, org_id) => ({ id, name_ar, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id });
const FIXTURE = {
  orgs: [{ id: 'org_a', name_ar: 'كيان أول', kind: 'company', sort_order: 10, status: 'active' },
    { id: 'org_b', name_ar: 'كيان ثانٍ', kind: 'company', sort_order: 20, status: 'active' },
    { id: 'org_x', name_ar: 'كيان مؤرشف', kind: 'company', sort_order: 30, status: 'archived' }],
  council_kinds: [{ id: 'exec', label_ar: 'تنفيذي', sort_order: 10 }, { id: 'founding', label_ar: 'تأسيس', sort_order: 20 }],
  portfolio_kinds: [{ id: 'growth', label_ar: 'نمو', sort_order: 10 }],
  councils: [C('council_manzuma', 'المجلس التنفيذي لمنظومة', 1, 'org_a'), C('council_two', 'مجلس ثانٍ', 2, 'org_a')],
  portfolios: [
    { id: 'pf_a', key: 'a', name_ar: 'محفظة أولى', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'council_manzuma' },
    { id: 'pf_b', key: 'b', name_ar: 'محفظة ثانية', color: '#085041', bg_color: '#E1F5EE', sort_order: 2, council_id: 'council_two' }],
  concepts: [
    { id: 'l_a', name: 'خط أول', entity_type: 'مفهوم', portfolio_id: 'pf_a', council_id: 'council_manzuma', is_active: true },
    { id: 'd_b', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_b', council_id: 'council_two', is_active: true, is_default_line: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع للنقل ١', entity_type: 'مشروع', parent_id: 'l_a', portfolio_override_id: 'pf_a', is_active: true, status: 'active' },
    { id: 'w2', name: 'مشروع للنقل ٢', entity_type: 'مشروع', parent_id: 'l_a', portfolio_override_id: 'pf_a', is_active: true, status: 'active' }],
  formations: [{ id: 'frm1', concept_id: 'l_a', name_ar: 'تشكيل', sort_order: 10, council_id: 'council_manzuma' }],
  individuals: [], entities: [], formation_members: [], formation_entities: [], project_phases: []
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const S = (page, fn, arg) => page.evaluate(fn, arg);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); }
async function reload(page, h) {
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  if (h) await gotoHash(page, h);
  await page.waitForTimeout(300);
}
const H = '#admin?tab=structure';
const row = (page, tb, id) => S(page, ([tb, id]) => { const r = window.__mw.store.full[tb].find(x => x.id === id); return r ? { ...r } : null; }, [tb, id]);
async function pick(page, kind, ids, target) {
  await page.click(`[data-mv-kind="${kind}"]`);
  for (const id of ids) await page.check(`[data-mv-id="${id}"]`);
  await page.selectOption('[data-mv-target]', target);
  await page.click('[data-mv-preview]');
  await page.waitForTimeout(150);
}

async function sa(page) {
  console.log(`${TAG} (a) نقل الأعمال مع المعاينة والتراجع`);
  await gotoHash(page, H);
  if (!check(await page.locator('.adm-move').count() === 1, 'لوحة النقل ظاهرة للمالك')) return;
  await pick(page, 'works', ['w1', 'w2'], 'portfolios|pf_b');
  const prev = await page.locator('[data-mv-plan]').innerText().catch(() => '');
  check(/مشروعان|عملان/.test(prev) && /مجلس آخر/.test(prev), 'المعاينة تسرد العدد وتنبّه لتغيّر المجلس', short(prev));
  check((await row(page, 'projects', 'w1')).parent_id === 'l_a', 'لا كتابة قبل التأكيد');
  await page.click('[data-mv-apply]');
  await page.waitForTimeout(400);
  const w1 = await row(page, 'projects', 'w1');
  check(w1.parent_id === 'd_b' && w1.portfolio_override_id === 'pf_b', 'انتقل العمل إلى الخط العام للمحفظة', JSON.stringify(w1));
  const undo = page.locator('.toast button', { hasText: 'تراجع' }).first();
  if (check(await undo.count() === 1, 'زر «تراجع»')) {
    await undo.click(); await page.waitForTimeout(400);
    const back = await row(page, 'projects', 'w2');
    check(back.parent_id === 'l_a' && back.portfolio_override_id === 'pf_a', 'التراجع أعاد العملين', JSON.stringify(back));
  }
}

async function sb(page) {
  console.log(`${TAG} (b) نقل محفظة إلى مجلس آخر`);
  await gotoHash(page, H);
  await pick(page, 'portfolios', ['pf_a'], 'councils|council_two');
  await page.click('[data-mv-apply]'); await page.waitForTimeout(400);
  await reload(page, H);
  const pf = await row(page, 'portfolios', 'pf_a'), ln = await row(page, 'concepts', 'l_a'), fm = await row(page, 'formations', 'frm1');
  check(pf.council_id === 'council_two' && ln.council_id === 'council_two' && fm.council_id === 'council_two',
    'المحفظة وخطها وتشكيلها في المجلس الجديد بعد التحميل', JSON.stringify([pf.council_id, ln.council_id, fm.council_id]));
}

async function sc(page) {
  console.log(`${TAG} (c) نقل مجلس إلى كيان`);
  await gotoHash(page, H);
  await page.click('[data-mv-kind="councils"]');
  const opts = await page.$$eval('[data-mv-target] option', xs => xs.map(x => x.value));
  check(!opts.includes('orgs|org_x'), 'الكيان المؤرشف ليس هدفاً', opts.join());
  await pick(page, 'councils', ['council_two'], 'orgs|org_b');
  await page.click('[data-mv-apply]'); await page.waitForTimeout(400);
  check((await row(page, 'councils', 'council_two')).org_id === 'org_b', 'المجلس في الكيان الجديد');
}

async function sd(page) {
  console.log(`${TAG} (d) دون اتصال`);
  await gotoHash(page, H);
  const r = await S(page, async () => {
    const s = window.__mw.store;
    const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(s), 'online');
    Object.defineProperty(s, 'online', { get: () => false, configurable: true });
    try { await s.bulkMove('councils', ['council_two'], 'org_a'); return 'moved'; }
    catch (e) { return e.code + '|' + e.message; }
    finally { delete s.online; void d; }
  });
  check(/OFFLINE_SENSITIVE/.test(r) && /اتصال/.test(r), 'رُفض بسبب مقروء', r);
  check((await row(page, 'councils', 'council_two')).org_id === 'org_b', 'لم يتغير شيء');
}

async function se(page) {
  console.log(`${TAG} (e) ترتيب الكيانات والأنواع`);
  await gotoHash(page, H);
  const orgOrder = () => page.$$eval('[data-org-list] > [data-order-key]', xs => xs.map(x => x.dataset.orderKey));
  check((await orgOrder())[0] === 'org_a', 'الترتيب الأولي', (await orgOrder()).join());
  const h = page.locator('[data-org-list] > [data-order-key="org_a"] .drag-handle');
  if (!check(await h.count() === 1, 'مقبض الترتيب على الكيان')) return;
  await h.focus(); await page.keyboard.press('Alt+ArrowDown'); await page.waitForTimeout(500);
  await reload(page, H);
  check((await orgOrder())[0] === 'org_b', 'ترتيب الكيانات باقٍ بعد التحميل', (await orgOrder()).join());
  const kh = page.locator('[data-kinds="council_kinds"] [data-order-key="exec"] .drag-handle');
  await kh.focus(); await page.keyboard.press('Alt+ArrowDown'); await page.waitForTimeout(500);
  await reload(page, H);
  const kinds = await page.$$eval('[data-kinds="council_kinds"] [data-order-key]', xs => xs.map(x => x.dataset.orderKey));
  check(kinds[0] === 'founding', 'ترتيب أنواع المجالس باقٍ بعد التحميل', kinds.join());
}

async function sf(page) {
  console.log(`${TAG} (f) 390px`);
  await gotoHash(page, H);
  const r = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
  check(r.s <= r.c, 'لا تمرير أفقي', `${r.s} > ${r.c}`);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#board`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [sa, sf] : [sa, sb, sc, sd, se];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص النقل والترتيب (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص النقل والترتيب سليم.');
