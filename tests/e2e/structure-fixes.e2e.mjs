/**
 * tests/e2e/structure-fixes.e2e.mjs  (S1 «تصحيح سريع للهيكل»)
 * بيانات بشكل الإنتاج: بلا كيانات، مجلس «المجلس التنفيذي لمنظومة» بنوع 'executive'، وثلاث محافظ بأنواع
 * 'foundation'/'growth'/'vision'، وأعمال بالشكل القديم (مفهوم ← منتج ← مشروع عبر parent_id إلى المنتج).
 *  (a) العنوان «MI · المجموعة»، والشعار ماسة واحدة بلا اسم كبير بجواره.
 *  (b) صفر أعمال يتيمة («بلا مجلس/بلا محفظة») على المحافظ والمصفوفة وبيت المحفظة والهيكل والشجرة.
 *  (c) الأنواع تظهر تأسيس/نمو/رؤية لا «أخرى» (المنظورات).
 *  (d) #map بلا تمرير أفقي على 390px ولا فيض يساري على 1280px. ولا أخطاء JavaScript.
 *   node tests/e2e/structure-fixes.e2e.mjs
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

const NOW = '2026-11-01T08:00:00.000Z';
const C = 'council_manzuma';
const FIXTURE = {
  councils: [{ id: C, name_ar: 'المجلس التنفيذي لمنظومة', kind: 'executive', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' },
    /* مجالس شقيقة كثيرة بأسماء طويلة (شريط «في المستوى نفسه» في الخريطة) */
    ...['المجلس الأمناء لـمنظومة', 'المجلس الأمناء لـCMO', 'المجلس الأمناء لـMI', 'المجلس التأسيسي لـمنظومة', 'المجلس التأسيسي لـCMO', 'المجلس التأسيسي لـMI', 'المجلس التنفيذي لـCMO', 'المجلس التنفيذي لـMI', 'مجلس الأهلية']
      .map((n, i) => ({ id: 'cx' + i, name_ar: n, kind: i < 3 ? 'trustees' : i < 6 ? 'founding' : 'exec', icon: '🏛', sort_order: 20 + i, is_active: true, status: 'active' }))],
  portfolios: [
    { id: 'pf_f', key: 'foundation', kind: 'foundation', name_ar: 'محفظة التأسيس', color: '#8B6914', sort_order: 10, council_id: C },
    { id: 'pf_g', key: 'growth', kind: 'growth', name_ar: 'محفظة النمو', color: '#085041', sort_order: 20, council_id: C },
    { id: 'pf_v', key: 'vision', kind: 'vision', name_ar: 'محفظة الرؤية', color: '#1F4E79', sort_order: 30, council_id: C }],
  concepts: [
    { id: 'c_ahl', name: 'بناء الأهلية', entity_type: 'مفهوم', portfolio_id: 'pf_f', council_id: C, is_active: true, updated_at: NOW },
    { id: 'c_g', name: 'الموهوب', entity_type: 'مفهوم', portfolio_id: 'pf_g', council_id: C, is_active: true, updated_at: NOW },
    { id: 'c_v', name: 'الأثر', entity_type: 'مفهوم', portfolio_id: 'pf_v', council_id: C, is_active: true, updated_at: NOW }],
  products: [
    { id: 'p_ayt', name: 'الأيتام', entity_type: 'منتج', parent_id: 'c_ahl', is_active: true, status: 'active', updated_at: NOW },
    { id: 'p_raed', name: 'رائد', entity_type: 'منتج', parent_id: 'c_g', is_active: true, status: 'active', updated_at: NOW }],
  initiatives: [
    { id: 'i_v', name: 'مبادرة الأثر', entity_type: 'مبادرة', parent_id: 'c_v', is_active: true, status: 'active', updated_at: NOW }],
  projects: [
    { id: 'j_alb', name: 'أيتام ألبانيا', entity_type: 'مشروع', parent_id: 'p_ayt', is_active: true, status: 'active', updated_at: NOW },   /* الشكل القديم */
    { id: 'j_kos', name: 'أيتام كوسوفو', entity_type: 'مشروع', parent_item_id: 'p_ayt', is_active: true, status: 'active', updated_at: NOW },
    { id: 'j_raed', name: 'رائد الرياض', entity_type: 'مشروع', parent_id: 'c_g', parent_item_id: 'p_raed', is_active: true, status: 'active', updated_at: NOW }],
  decisions: [], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [], project_phases: []
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); }
const text = (page) => page.evaluate(() => document.getElementById('app-root')?.innerText || '');
const ORPHAN = /بلا مجلس|بلا محفظة/;

async function sa(page) {
  console.log(`${TAG} (a) الاسم`);
  const t = await page.title();
  check(/^MI · /.test(t) && /المجموعة/.test(t) && !/منظومة/.test(t), 'العنوان «MI · المجموعة»', t);
  check(await page.locator('.app-header .brand-mark rect').count() === 1, 'الشعار ماسة واحدة');
  const brandVisible = await page.evaluate(() => { const s = document.querySelector('.h1.brand span'); return s ? s.getBoundingClientRect().width > 2 : false; });
  check(!brandVisible, 'لا اسم كبير بجوار الشعار');
  /* مفتاح الألوان من قائمة الحساب: يشرح اللون والنقطة وشكل الإطار، ويُغلق بـEsc */
  await page.locator('#btn-account').click();
  await page.locator('#btn-legend').click();
  const lg = page.locator('#legend-pop');
  check(await lg.isVisible() && await lg.locator('.lg-chip').count() === 3 && await lg.locator('.lg-pill').count() === 3, 'مفتاح الألوان يشرح النوع والحالة والاعتماد');
  const lb = await lg.boundingBox(); const vw = await page.evaluate(() => innerWidth);
  check(lb.x >= 0 && lb.x + lb.width <= vw, 'مفتاح الألوان داخل الشاشة', JSON.stringify(lb));
  await page.keyboard.press('Escape');
  check(await lg.isHidden(), 'Esc يغلق مفتاح الألوان');
  if (vw >= 1180) check(await page.evaluate(() => getComputedStyle(document.querySelector('#shell-header .main-nav')).position) === 'fixed', 'التنقل شريط جانبي على الحاسوب');
}

async function sb(page) {
  console.log(`${TAG} (b) لا أيتام`);
  for (const h of ['#board', '#matrix', '#portfolio?pf=pf_f', '#structure', '#structure?tab=project', '#tree', '#tree?mode=big']) {
    await gotoHash(page, h);
    const tx = await text(page);
    check(!ORPHAN.test(tx), `${h}: لا «بلا مجلس/بلا محفظة»`, short(tx.match(/.{0,40}(بلا مجلس|بلا محفظة).{0,40}/)?.[0]));
  }
  await gotoHash(page, '#portfolio?pf=pf_f');
  check(/أيتام ألبانيا/.test(await text(page)), 'أيتام ألبانيا في بيت محفظة التأسيس');
  await gotoHash(page, '#board');
  check(/أيتام ألبانيا|محفظة التأسيس/.test(await text(page)), 'المحافظ تعرض محفظة التأسيس');
  const homes = await page.evaluate(async () => {
    const m = await import('./js/hierarchy-model.js');
    const s = window.__manzuma.store;
    return ['j_alb', 'j_kos'].map(id => m.resolveHome((s.full.projects || []).find(r => r.id === id), s.full));
  });
  check(homes.every(h => h.portfolioId === 'pf_f' && h.councilId === 'council_manzuma' && h.productId === 'p_ayt'), 'resolveHome: المحفظة والمجلس والمنتج', JSON.stringify(homes));
  await gotoHash(page, '#tree?mode=big');
  await page.locator('#bt-open').click(); await page.waitForTimeout(300);
  const pfs = await page.evaluate(() => (document.getElementById('app-root').innerText.match(/محفظة (التأسيس|النمو|الرؤية)/g) || []).join('|'));
  check(pfs.startsWith('محفظة التأسيس|محفظة النمو|محفظة الرؤية'), 'المحافظ بالترتيب تأسيس ← نمو ← رؤية', pfs);
  const lbl = await page.evaluate(() => [...document.querySelectorAll('#app-root a, #app-root button, #app-root li')].map(a => a.innerText).filter(t => /ألبانيا/.test(t)).sort((a, b) => a.length - b.length)[0] || '');
  check(!/مشروعأيتام/.test(lbl) && /ألبانيا/.test(lbl), 'فاصل بين الشارة والاسم في الشجرة', JSON.stringify(lbl));
}

async function sc(page) {
  console.log(`${TAG} (c) الأنواع`);
  await gotoHash(page, '#lenses');
  const heads = await page.evaluate(() => [...document.querySelectorAll('#app-root thead th[data-kind]')].map(t => t.textContent.trim()));
  check(heads.join('|') === 'تأسيس|نمو|رؤية', 'أعمدة المحافظ: تأسيس ← نمو ← رؤية بلا «أخرى»', heads.join('|'));
  await gotoHash(page, '#lenses?lv=council');
  const ch = await page.evaluate(() => [...document.querySelectorAll('#app-root thead th[data-kind]')].map(t => t.textContent.trim()));
  check(ch.length && !ch.includes('أخرى') && /^تأسيس/.test(ch[0]) && ch[1] === 'تنفيذي', 'أعمدة المجالس: تأسيسي ← تنفيذي ← أمناء بلا «أخرى»', ch.join('|'));
  await gotoHash(page, '#structure?tab=product');
  await gotoHash(page, '#structure?tab=product&q=zzz');
  const empty = await text(page);
  check(!/لا المنتجات/.test(empty), 'نص الفراغ ليس «لا المنتجات هنا»');
}

async function sd(page) {
  console.log(`${TAG} (d) الخريطة`);
  for (const k of ['', 'council:council_manzuma', 'portfolio:pf_f', 'concept:c_ahl', 'item:p_ayt', 'item:j_alb']) {
  await gotoHash(page, '#map' + (k ? '?key=' + encodeURIComponent(k) : ''));
  await page.waitForTimeout(300);
  const o = await page.evaluate(() => ({ h: document.documentElement.scrollWidth - window.innerWidth,
    left: Math.min(0, ...[...document.querySelectorAll('#app-root *')].filter(e => { if (!e.getClientRects().length || getComputedStyle(e).position === 'fixed' || e.closest('.sr-only')) return false; for (let a = e.parentElement; a && a.id !== 'app-root'; a = a.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) return false; return true; }).map(e => Math.round(e.getBoundingClientRect().left))) }));
  check(o.h <= 0, `#map ${k} بلا تمرير أفقي`, String(o.h));
  check(o.left >= -1, `#map ${k} بلا فيض يساري`, String(o.left));
  }
}

const browser = await chromium.launch();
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
    await page.waitForTimeout(500);
    for (const s of vp.width < 500 ? [sa, sb, sd] : [sa, sb, sc, sd]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص تصحيح الهيكل (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص تصحيح الهيكل سليم.');
