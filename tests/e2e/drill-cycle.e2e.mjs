/**
 * tests/e2e/drill-cycle.e2e.mjs  (C2 «الأرقام تفتح ما وراءها»)
 * عدّادات صفحة المفهوم (الرقاقات وبطاقات الأرقام وبطاقات المنتجات) تفتح الدرج بعدد صفوف = الرقم (المغلق خارج العدّ)؛
 * الصف ينقل إلى العمل برقاقة «الأصل › القائمة (n)»؛ السابق/التالي في القائمة نفسها؛ الرجوع ← الدرج مفتوحاً، ثم الصفحة؛
 * إعادة التحميل تحفظ الحالة؛ تغيير المستوى يسقطها؛ القيادة قراءة فقط و«التشغيل» بلا «افتح في التشغيل»؛ لوحة المفاتيح؛ 390px.
 *   node tests/e2e/drill-cycle.e2e.mjs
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


const W = (id, name, product, kind = 'مشروع', extra = {}) => ({ id, name, entity_type: kind, parent_id: 'k_mi', parent_item_id: product, is_active: true, status: 'active', ...extra });
const FIXTURE = {
  brands: [{ id: 'br_x', name: 'براند الأثر', org_id: 'org_m', is_active: true }],
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_n', name_ar: 'نهر', kind: 'company', sort_order: 2, is_active: true }],
  councils: [{ id: 'c_m', name_ar: 'مجلس الأثر', icon: '🏛', color: '#8B6914', sort_order: 1, is_active: true, status: 'active', org_id: 'org_m', kind: 'exec' },
    { id: 'c_n', name_ar: 'مجلس نهر', icon: '🏛', color: '#8B6914', sort_order: 2, is_active: true, status: 'active', org_id: 'org_n', kind: 'exec' }],
  portfolios: [{ id: 'pf_m', key: 'pf_m', name_ar: 'محفظة الأثر', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 1, council_id: 'c_m', kind: 'growth' },
    { id: 'pf_n', key: 'pf_n', name_ar: 'محفظة نهر', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 2, council_id: 'c_n', kind: 'growth' }],
  concepts: [{ id: 'k_mi', name: 'Milestone Impact', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'c_m', is_active: true },
    { id: 'k_n', name: 'مفهوم نهر', entity_type: 'مفهوم', portfolio_id: 'pf_n', council_id: 'c_n', is_active: true }],
  products: [{ id: 'p_a', name: 'Milestone Impact الأيتام', entity_type: 'منتج', parent_id: 'k_mi', is_active: true },
    { id: 'p_b', name: 'Milestone Impact الموهوبون', entity_type: 'منتج', parent_id: 'k_mi', is_active: true }],
  initiatives: [W('i1', 'مبادرة أولى', 'p_a', 'مبادرة'), W('i2', 'مبادرة ثانية', 'p_b', 'مبادرة')],
  projects: [W('w1', 'مشروع ١', 'p_a'), W('w2', 'مشروع ٢', 'p_a'), W('w3', 'مشروع ٣', 'p_a', 'مشروع', { brand_id: 'br_x' }), W('w4', 'مشروع ٤', 'p_b'), W('w5', 'مشروع ٥', 'p_b'), W('w6', 'مشروع ٦', 'p_b'),
    W('w7', 'مشروع مغلق', 'p_b', 'مشروع', { closed_at: '2026-11-01T00:00:00Z', close_sync: 'local' }),
    { id: 'wn', name: 'مشروع نهر', entity_type: 'مشروع', parent_id: 'k_n', is_active: true, status: 'active' }],
  project_phases: [], item_links: [], entities: [], tasks: [], decisions: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const hashNow = (page) => page.evaluate(() => location.hash);
const noHScroll = async (page, what) => check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${what}: بلا تمرير أفقي`,
  String(await page.evaluate(() => document.documentElement.scrollWidth)));
async function settle(page, fn, arg, timeout = 6000) { await page.waitForFunction(fn, arg, { timeout }).catch(() => {}); }
async function go(page, h, ready = '#app-root > *') {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForSelector(ready, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(250);
}
const ddOpen = (page) => page.evaluate(() => !!document.querySelector('.dd-root .dd[role="dialog"]'));
const ddRows = (page) => page.$$eval('.dd [data-dd-list] > li', xs => xs.length).catch(() => 0);
const ddCount = (page) => page.$eval('.dd [data-dd-count]', x => Number(x.dataset.ddCount)).catch(() => -1);
const DR = (l) => `c:concept:k_mi:${l}`;

async function boot(ctx, hash = '', mode = 'lead') {
  const page = await ctx.newPage();
  page._errs = [];
  page.on('pageerror', e => page._errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) page._errs.push(m.text()); });
  await page.goto(`${base}/index.html`);
  await page.evaluate(m => { localStorage.setItem('wb_nav_mode', m); history.replaceState(null, '', location.pathname); }, mode);
  await page.goto(`${base}/index.html${hash}`);
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForFunction(() => !!document.body.dataset.navMode);
  await page.waitForTimeout(500);
  return page;
}

async function run(vp, mode) {
  TAG = `[${vp.width}px ${mode}]`;
  const narrow = vp.width <= 420;
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: 1 });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (!sessionStorage.getItem('e2e_seeded')) {
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      sessionStorage.setItem('e2e_seeded', '1');
    }
  }, FIXTURE);
  const page = await boot(ctx, '#concept?id=k_mi', mode);
  await page.waitForSelector('[data-dr^="c:concept:k_mi:"]', { timeout: 8000 }).catch(() => {});

  console.log(`${TAG} (1) العدّادات أزرار، والعدد = صفوف الدرج (المغلق خارج العدّ)`);
  const chips = await page.$$eval('.it-hero [data-dr^="c:"]', xs => xs.map(x => ({ dr: x.dataset.dr, n: Number(x.dataset.drillN), tag: x.tagName, aria: x.getAttribute('aria-label') || '', txt: x.textContent.replace(/\s+/g, ' ').trim() })));
  check(chips.length === 3 && chips.every(c => c.tag === 'BUTTON' && /— اعرض/.test(c.aria)), 'ثلاث رقاقات أزرار بـaria-label', JSON.stringify(chips));
  const want = { products: 2, projects: 6, initiatives: 2 };
  for (const c of chips) {
    const l = c.dr.split(':').pop();
    check(c.n === want[l] && c.txt.includes(String(want[l])), `رقاقة ${l} = ${want[l]}`, JSON.stringify(c));
  }
  const kpis = await page.$$eval('.it-kpis [data-dr]', xs => xs.map(x => x.dataset.dr + '=' + x.dataset.drillN));
  check(kpis.includes(DR('works') + '=8') && kpis.includes(DR('products') + '=2'), 'بطاقتا «الأعمال 8» و«المنتجات 2» تفتحان', kpis.join(','));
  const cards = await page.$$eval('[data-product-card] [data-dr]', xs => xs.map(x => x.dataset.dr + '=' + x.dataset.drillN));
  check(cards.includes('c:product:p_a:projects=3') && cards.includes('c:product:p_b:projects=3') && cards.includes('c:product:p_a:initiatives=1'), 'عدّادات بطاقات المنتجات (المغلق خارجها)', cards.join(','));
  for (const l of ['products', 'works', 'initiatives']) {
    await page.click(`.it-hero [data-dr="${DR(l)}"], .it-kpis [data-dr="${DR(l)}"]`);
    await settle(page, () => !!document.querySelector('.dd [data-dd-count]'));
    const n = { products: 2, works: 8, initiatives: 2 }[l];
    check(await ddCount(page) === n && await ddRows(page) === n, `درج ${l}: العدد ${n} = الصفوف`, `${await ddCount(page)}/${await ddRows(page)}`);
    await page.keyboard.press('Escape');
    await settle(page, () => !document.querySelector('.dd-root'));
  }
  check(!(await page.$('.dd-root')), 'Esc يغلق الدرج');
  await page.click(`.it-hero [data-dr="${DR('projects')}"]`);
  await settle(page, () => !!document.querySelector('.dd [data-dd-count]'));
  check(await ddCount(page) === 6 && await ddRows(page) === 6, 'المشاريع 6 = صفوف الدرج', `${await ddCount(page)}/${await ddRows(page)}`);
  check((await hashNow(page)).includes('dr=' + encodeURIComponent(DR('projects'))) || (await hashNow(page)).includes('dr=' + DR('projects')), 'dr في الرابط', await hashNow(page));
  const names = await page.$$eval('.dd [data-dd-list] [data-dd-go]', xs => xs.map(x => x.textContent.trim()));
  check(!names.includes('مشروع مغلق'), 'المغلق ليس في القائمة', names.join('،'));
  const ops = !!(await page.$('.dd [data-dd-ops]'));
  check(mode === 'lead' ? ops : !ops, mode === 'lead' ? 'القيادة: «افتح في التشغيل» في الدرج' : 'التشغيل: لا «افتح في التشغيل»');
  check(!(await page.$('.dd button[data-a], .dd [data-close-work]')), 'الدرج قراءة فقط (لا أفعال كتابة)');
  if (narrow) {
    const sheet = await page.$eval('.dd', async el => { await Promise.all(el.getAnimations().map(a => a.finished)); const r = el.getBoundingClientRect(); return { bottom: Math.round(r.bottom), w: Math.round(r.width), nav: Math.round(document.querySelector('.main-nav').getBoundingClientRect().top), vw: innerWidth }; });
    /* S4: الورقة تنتهي عند رأس الشريط السفلي (لا تحته)، فأزرارها كلها تُضغط */
    check(Math.abs(sheet.bottom - sheet.nav) <= 2 && sheet.w >= sheet.vw - 2, 'ورقة سفلية بعرض الشاشة وفوق الشريط السفلي', JSON.stringify(sheet));
    await noHScroll(page, 'الدرج على 390px');
  }

  console.log(`${TAG} (2) الصف ← العمل برقاقة الأصل والخطوة في القائمة`);
  await page.$eval('.dd .dd-body', b => { b.scrollTop = 40; });
  const y0 = await page.$eval('.dd .dd-body', b => b.scrollTop);
  await page.$$eval('.dd [data-dd-list] [data-dd-go]', xs => xs[1].click());   /* بلا تمرير playwright التلقائي */
  await settle(page, () => location.hash.startsWith('#item?') && !!document.querySelector('[data-from-back]'));
  const h1 = await hashNow(page);
  check(/^#item\?id=w2&from=/.test(h1) && !(await page.$('.dd-root')), 'الصف ينقل إلى العمل ويغلق الدرج', h1);
  const chip = await page.$eval('[data-from-back]', x => x.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
  check(/Milestone Impact › المشاريع \(6\)/.test(chip), 'رقاقة «Milestone Impact › المشاريع (6)»', chip);
  const pos = await page.$eval('[data-step-pos]', x => x.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
  check(pos === 'المشاريع 2 من 6', 'الخطوة: «المشاريع 2 من 6»', pos);
  await page.click('[data-step-nav] a[data-step]:has-text("التالي")');
  await settle(page, () => /id=w3/.test(location.hash));
  check(/^#item\?id=w3&from=/.test(await hashNow(page)), 'التالي ← العمل الثالث في القائمة نفسها', await hashNow(page));
  check((await page.$eval('[data-step-pos]', x => x.textContent.trim()).catch(() => '')) === 'المشاريع 3 من 6', 'الموضع 3 من 6');

  console.log(`${TAG} (3) إعادة التحميل تحفظ الأصل`);
  await page.reload();
  await page.waitForSelector('[data-from-back]', { timeout: 10000 }).catch(() => {});
  check(!!(await page.$('[data-from-back]')) && /id=w3/.test(await hashNow(page)), 'بعد التحميل: الرقاقة والخطوة باقيتان');

  console.log(`${TAG} (4) الرجوع ← الأصل بالدرج مفتوحاً، ثم الصفحة`);
  await page.goBack();
  await settle(page, () => location.hash.startsWith('#concept') && !!document.querySelector('.dd [data-dd-count]'));
  check((await hashNow(page)).startsWith('#concept?id=k_mi') && await ddOpen(page) && await ddRows(page) === 6, 'الرجوع: المفهوم والدرج مفتوح على المشاريع الستة', await hashNow(page));
  const y1 = await page.$eval('.dd .dd-body', b => b.scrollTop).catch(() => -1);
  check(y0 === 0 || y1 === y0, 'موضع التمرير نفسه', `${y0}/${y1}`);
  await page.goBack();
  await settle(page, () => !document.querySelector('.dd-root'));
  check(/^#concept\?id=k_mi(&|$)/.test(await hashNow(page)) && !/dr=/.test(await hashNow(page)) && !(await ddOpen(page)), 'رجوع ثانٍ: الصفحة بلا درج', await hashNow(page));

  console.log(`${TAG} (5) الرقاقة نفسها تعيد إلى الدرج`);
  await page.click(`.it-hero [data-dr="${DR('projects')}"]`);
  await settle(page, () => !!document.querySelector('.dd [data-dd-go]'));
  await page.click('.dd [data-dd-list] [data-dd-go] >> nth=2');
  await settle(page, () => !!document.querySelector('[data-from-back]'));
  check(/id=w3&from=/.test(await hashNow(page)) && !!(await page.$('[data-from-back]')), 'عمل ببراند من أصل بلا براند: الرقاقة باقية', await hashNow(page));
  await page.click('[data-step-nav] a[data-step]:has-text("التالي")');
  await settle(page, () => /id=w4/.test(location.hash));
  check(/id=w4&from=/.test(await hashNow(page)) && (await page.$eval('[data-step-pos]', x => x.textContent.trim()).catch(() => '')) === 'المشاريع 4 من 6', 'الخطوة من عمل ببراند إلى عمل بلا براند', await hashNow(page));
  await page.click('[data-from-back]');
  await settle(page, () => location.hash.startsWith('#concept') && !!document.querySelector('.dd [data-dd-count]'));
  check(await ddOpen(page) && await ddRows(page) === 6, 'رقاقة العودة ← الدرج مفتوحاً');
  await page.keyboard.press('Escape');
  await settle(page, () => !document.querySelector('.dd-root'));
  check(/^#concept\?id=k_mi(&|$)/.test(await hashNow(page)) && !/dr=/.test(await hashNow(page)), 'Esc بعد العودة: الصفحة نفسها', await hashNow(page));

  console.log(`${TAG} (6) لوحة المفاتيح: Enter يفتح وEsc يغلق ويعيد التركيز`);
  await page.focus(`.it-hero [data-dr="${DR('initiatives')}"]`);
  await page.keyboard.press('Enter');
  await settle(page, () => !!document.querySelector('.dd [data-dd-count]'));
  check(await ddOpen(page) && await ddCount(page) === 2, 'Enter على الرقاقة يفتح المبادرتين');
  const inDlg = await page.evaluate(() => !!document.activeElement?.closest('.dd'));
  check(inDlg, 'التركيز داخل الدرج');
  await page.keyboard.press('Escape');
  await settle(page, () => !document.querySelector('.dd-root'));
  const back = await page.evaluate(() => document.activeElement?.dataset?.dr || '');
  check(back === DR('initiatives'), 'Esc يعيد التركيز إلى الرقاقة', back);

  console.log(`${TAG} (7) تغيير المستوى يسقط الأصل والدرج`);
  await go(page, `#item?id=w1&from=${encodeURIComponent('concept?id=k_mi&dr=' + DR('projects'))}`, '[data-from-back]');
  check(!!(await page.$('[data-from-back]')), 'العمل بالأصل');
  /* P1b: فتح مفهوم لا يغيّر المستوى بعد الآن؛ الانتقال الفعلي بصفحة مستوى */
  await go(page, `#board?f_o=org_n&dr=${encodeURIComponent(DR('projects'))}&from=x`);
  await page.waitForTimeout(300);
  const h7 = await hashNow(page);
  check(!/dr=|from=/.test(h7) && !(await ddOpen(page)), 'مستوى آخر (نهر): لا dr ولا from', h7);

  console.log(`${TAG} (8) صفحة المنتج: «n أعمال تحته» يفتح`);
  await go(page, '#item?id=p_b', '[data-dr="c:product:p_b:works"]');
  const pn = await page.$eval('[data-dr="c:product:p_b:works"]', x => Number(x.dataset.drillN)).catch(() => -1);
  await page.click('[data-dr="c:product:p_b:works"]');
  await settle(page, () => !!document.querySelector('.dd [data-dd-count]'));
  check(pn === 4 && await ddRows(page) === 4, 'منتج الموهوبين: 4 أعمال (المغلق خارجها) = الصفوف', `${pn}/${await ddRows(page)}`);
  await page.keyboard.press('Escape');
  if (narrow) await noHScroll(page, 'صفحة المنتج');

  console.log(`${TAG} (9) بيت المحفظة: «أعمال نشطة» يفتح بالعدد نفسه`);
  await go(page, '#portfolio?pf=pf_m', '[data-dr="c:portfolio:pf_m:active"]');
  const an = await page.$eval('[data-dr="c:portfolio:pf_m:active"]', x => Number(x.dataset.drillN)).catch(() => -1);
  await page.click('[data-dr="c:portfolio:pf_m:active"]');
  await settle(page, () => !!document.querySelector('.dd [data-dd-count]'));
  check(an === 10 && await ddRows(page) === 10 && await ddCount(page) === 10, 'أعمال نشطة 10 (المنتجان والمبادرتان والمشاريع الستة) = الصفوف', `${an}/${await ddRows(page)}`);
  await page.keyboard.press('Escape');
  check(page._errs.length === 0, 'بلا أخطاء في الصفحة', page._errs.slice(0, 3).join(' | '));
  await ctx.close();
}

/* رابط dr مصنوع لقائمة ميزة معطّلة: المقاعد معطّلة في المحوّل المحلي ← «لا صلاحية» بلا صفوف */
async function denied() {
  TAG = '[denied]';
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.route(u => u.pathname.endsWith('/js/data/local-adapter.js'), async r => {
    const body = (await readFile(join(ROOT, 'js/data/local-adapter.js'), 'utf8')).replace('councilSeats: true', 'councilSeats: false');
    await r.fulfill({ status: 200, contentType: 'text/javascript', body });
  });
  await ctx.addInitScript(f => { if (!sessionStorage.getItem('e2e_seeded')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); sessionStorage.setItem('e2e_seeded', '1'); } }, FIXTURE);
  console.log(`${TAG} (10) المقاعد معطّلة ورابط dr مصنوع`);
  for (const mode of ['lead', 'ops']) {
    const page = await boot(ctx, '#concept?id=k_mi', mode);
    await go(page, `#concept?id=k_mi&dr=${encodeURIComponent('c:council:c_m:seats-vacant')}`);
    await settle(page, () => !!document.querySelector('.dd'));
    const dbg = await page.evaluate(() => [location.hash, document.querySelector('.dd')?.innerText?.slice(0, 120)]);
    check(!!(await page.$('.dd [data-dd-denied]')) && await ddRows(page) === 0, `${mode}: الدرج بحالة «لا صلاحية» بلا صفوف`, JSON.stringify(dbg));
    await page.close();
  }
  await ctx.close();
}

const browser = await chromium.launch();
try {
  await denied();
  await run({ width: 1280, height: 860 }, 'lead');
  await run({ width: 1280, height: 860 }, 'ops');
  await run({ width: 390, height: 844 }, 'lead');
} catch (e) { failures.push('exception: ' + (e?.stack || e)); console.log('  ✗ exception', e); }
await browser.close();
server.close();
if (failures.length) { console.log(`\n✗ ${failures.length} failures`); failures.forEach(f => console.log(' - ' + f)); process.exit(1); }
console.log('\n✓ drill-cycle: كل الفحوص نجحت');
