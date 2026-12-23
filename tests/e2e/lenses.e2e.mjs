/**
 * tests/e2e/lenses.e2e.mjs («مركز المنظورات» #lenses صار تحويلاً): كل منظور قديم يفتح بيته الجديد ومعه محتواه:
 *  المحافظ ← «كل المحافظ» وصفوف «الكيانات»، الخلية ← محافظ الكيان بنوعها، المجالس ← «كل المجالس»، الكيانات ← «الملخص» و«الكيانات».
 *  الأعمال والمتأخر والمرتبط 🔗، التاريخان في صفحة المحفظة، بلا مبالغ، 1280 و390 بلا تمرير أفقي ولا أخطاء.
 *   node tests/e2e/lenses.e2e.mjs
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

const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_r', name_ar: 'رواد', kind: 'company', sort_order: 2, is_active: true }],
  councils: [
    { id: 'council_a', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m', kind: 'exec', seat_count: 2 },
    { id: 'council_b', name_ar: 'مجلس تأسيس رواد', icon: '🏛', color: '#8B6914', sort_order: 20, is_active: true, status: 'active', org_id: 'org_r', kind: 'founding' }],
  portfolios: [
    { id: 'pf_g', key: 'g', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_a', kind: 'growth' },
    { id: 'pf_f', key: 'f', name_ar: 'محفظة تأسيس رواد', color: '#085041', bg_color: '#E1F5EE', sort_order: 20, council_id: 'council_b', kind: 'founding' }],
  concepts: [
    { id: 'c_g', name: 'مفهوم النمو', entity_type: 'مفهوم', portfolio_id: 'pf_g', council_id: 'council_a', is_active: true },
    { id: 'c_f', name: 'مفهوم التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_f', council_id: 'council_b', is_active: true }],
  products: [{ id: 'w_prod', name: 'منتج النمو', entity_type: 'منتج', parent_id: 'c_g', is_active: true }],
  initiatives: [],
  projects: [
    { id: 'w_late', name: 'مشروع متأخر', entity_type: 'مشروع', parent_id: 'c_g', is_active: true, status: 'active' },
    { id: 'w_rw', name: 'مشروع رواد المشترك', entity_type: 'مشروع', parent_id: 'c_f', is_active: true, status: 'active' }],
  project_phases: [
    { id: 'ph1', item_id: 'w_late', name_ar: 'التصميم', start_date: '2025-01-05', end_date: '2025-03-01', status: 'in_progress', sort_order: 1 },
    { id: 'ph2', item_id: 'w_rw', name_ar: 'البناء', start_date: '2030-01-01', end_date: '2030-06-01', status: 'not_started', sort_order: 1 }],
  item_links: [{ id: 'lk1', item_id: 'w_rw', target_kind: 'portfolio', target_id: 'pf_g', target_council_id: 'council_a', role: 'serves' }],
  brands: [{ id: 'br1', name: 'براند أ', org_id: 'org_m', is_active: true }],
  entities: [], tasks: [], decisions: [],
  individuals: [{ id: 'ind_k', name_ar: 'خالد', affiliation: 'internal' }],
  council_seats: [{ id: 's1', council_id: 'council_a', seat_no: 1, individual_id: 'ind_k', status: 'confirmed' }],
  council_reqs: [
    { id: 'rb1', council_id: 'council_b', template_id: null, title: 'الميثاق أو اللائحة', status: 'done', sort_order: 10 },
    { id: 'rb2', council_id: 'council_b', template_id: null, title: 'اعتماد الخطة', status: 'pending', due_on: '2025-01-15', sort_order: 20 }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const hash = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/* عدد سطر المحفظة = ما يسرده بابها (أعمالها، ومعها المرتبط) */
const rowIn = (page, pf) => page.locator(`[data-pf="${pf}"]`);

async function la(page) {
  console.log(`${TAG} (a) المحافظ عبر الكيانات: كيان × نوع`);
  await gotoHash(page, '#lenses?f_o=');
  check(/^#councils\?gv=pf/.test(await hash(page)) && await page.locator('[data-portfolio-list]').count() === 1, '#lenses ← «كل المحافظ»', await hash(page));
  check(await page.locator('#section-tabs a.hub-tab.on[data-tab="pf"]').count() === 1 && await page.locator('.main-nav .nav-link.active[data-nav="councils"]').count() === 1, 'زرّها نشط، و«الكيانات» تبويبها');
  const kinds = await page.$$eval('.pl-group[data-pkind]', xs => xs.map(x => x.dataset.pkind));
  check(kinds.join('|') === 'founding|growth|vision' || kinds.join('|') === 'founding|growth', 'أنواع المحافظ بترتيبها', kinds.join('|'));
  const g = rowIn(page, 'pf_g');
  check(await g.locator('[data-pf-works="2"]').count() === 1, 'أعمال المحفظة بعددها');
  check(/متأخر 1/.test(await g.locator('summary').innerText()), 'والمتأخر في سطرها');
  check(/🔗 1/.test(await g.locator('summary').innerText()), '🔗 المرتبط من خارجها');
  check(await g.locator('.bd-bar[role="img"][aria-label]').count() === 1, 'شريط الصحة باسمه');
  /* الصفوف كيانات والأعمدة أنواع: في «الكيانات» نفسها */
  await gotoHash(page, '#councils?f_o=');
  const rows = await page.$$eval('[data-entity]:not([data-entity="_no_org"])', xs => xs.map(x => x.dataset.entity));
  check(rows.join('|') === 'org_m|org_r', 'صف لكل كيان', rows.join('|'));
  check(await page.locator('[data-entity="org_m"] [data-pkind="growth"]').count() === 1 && await page.locator('[data-entity="org_r"] [data-pkind="founding"]').count() === 1, 'خانة لكل نوع محفظة');
}

async function lb(page) {
  console.log(`${TAG} (b) الخلية تفتح المحافظ بأعمالها`);
  await gotoHash(page, '#lenses?lv=pf&lvo=org_m&lvk=growth&f_o=');
  const h = await hash(page);
  check(/^#org\?/.test(h) && /o=org_m/.test(h) && /tab=portfolios/.test(h) && /k=growth/.test(h), 'خلية المصفوفة ← محافظ الكيان بنوعها', h);
  check(/f_o=org_m/.test(h) && flat(await page.locator('#level-bar .lv-crumb[aria-current]').innerText()) === 'منظومة', 'والمستوى كيانها', h);
  const d = rowIn(page, 'pf_g');
  check(await d.count() === 1, 'محفظة الكيان من النوع');
  if (!await d.locator('details').evaluate(x => x.open)) await d.locator('summary').click();
  check(await d.locator('[data-work="w_prod"]').count() === 1 && await d.locator('[data-work="w_prod"].linked').count() === 0, 'أعمال موطنها فيها');
  const lk = d.locator('[data-work="w_rw"].linked');
  check(await lk.count() === 1 && /🔗/.test(await lk.innerText()) && /رواد/.test(await lk.innerText()), 'والمرتبط 🔗 باسم كيانه', await lk.innerText().catch(() => ''));
  check(await d.locator('a[href="#item?id=w_late"]').count() === 1, 'رابط صفحة العمل');
  await reload(page);
  check(await rowIn(page, 'pf_g').count() === 1 && /tab=portfolios/.test(await hash(page)), 'التبويب باقٍ بعد التحميل');
  /* التاريخان في صفحة المحفظة */
  await rowIn(page, 'pf_g').locator('.pl-name a').click(); await page.waitForTimeout(600);
  const t = flat(await page.locator('#app-root').innerText());
  check(/^#portfolio\?pf=pf_g/.test(await hash(page)) && /2025/.test(t) && /هـ/.test(t), 'صفحة المحفظة: التاريخ ميلادي ثم هجري', t.slice(0, 160));
  check(/مشروع رواد المشترك/.test(t), 'والمرتبط فيها');
}

async function lc(page) {
  console.log(`${TAG} (c) الكيان الواحد و«الكل»`);
  await gotoHash(page, '#councils?f_o=');
  await page.locator('[data-entity="org_r"] .eb-name a').click(); await page.waitForTimeout(500);
  check(/^#org\?/.test(await hash(page)) && /f_o=org_r/.test(await hash(page)), 'اسم الكيان يفتح صفحته', await hash(page));
  await page.locator('[data-og-tabs] a[data-tab="portfolios"]').click(); await page.waitForTimeout(500);
  check(await page.locator('[data-pf]').count() === 1 && await rowIn(page, 'pf_f').count() === 1, 'محافظه وحدها');
  await page.locator('.main-nav [data-nav="councils"]').click(); await page.waitForTimeout(500);
  check(!/f_o=org_r/.test(await hash(page)) && await page.locator('[data-entity]').count() >= 2, 'التبويب يعيد كل الكيانات');
  await gotoHash(page, '#lenses?lv=pf');
  check(await page.locator('[data-pf]').count() === 2, 'و«كل المحافظ» بعدها بلا حصر');
}

async function ld(page) {
  console.log(`${TAG} (d) المجالس`);
  await gotoHash(page, '#lenses?lv=council');
  check(/^#councils\?gv=councils/.test(await hash(page)), 'منظور المجالس ← «كل المجالس»', await hash(page));
  await reload(page);
  check(await page.locator('.cc-card').count() === 2, 'باقية بعد التحميل');
  const a = page.locator('.cc-card[data-cc="council_a"]');
  check(/مثبت 1/.test(flat(await a.locator('[data-cc-seats]').innerText())) && /شاغر 1|من 2/.test(flat(await a.locator('[data-cc-seats]').innerText())), 'المقاعد: المثبت والشاغر', flat(await a.locator('[data-cc-seats]').innerText()));
  const b = page.locator('.cc-card[data-cc="council_b"] a[data-reqs]');
  check(/1/.test(await b.innerText()) && /2/.test(await b.innerText()), 'المتطلبات 1 من 2', flat(await b.innerText()));
  check(/council_a.*sec=seats/.test(await a.locator('a[data-seats]').getAttribute('href')), 'رابط المقاعد');
  await b.click(); await page.waitForTimeout(600);
  check(/^#council\?id=council_b.*sec=reqs/.test(await hash(page)), 'رابط المتطلبات يفتح المجلس');
  check(/متأخر/.test(await page.locator('#app-root').innerText()), 'والمتأخر منها موسوم في صفحته');
}

async function le(page) {
  console.log(`${TAG} (e) الكيانات وصفحة الكيان`);
  await gotoHash(page, '#board?f_o=');
  await gotoHash(page, '#lenses?lv=org&f_o=');
  await page.locator('[data-home-page]').waitFor({ state: 'visible', timeout: 5000 });
  check(await page.locator('[data-home-entities]').count() === 1, 'منظور الكيانات ← «الملخص»، ومنه «الكيانات»');
  await page.locator('[data-home-entities]').click(); await page.waitForTimeout(600);
  const m = page.locator('[data-entity="org_m"]'), t = flat(await m.innerText());
  check(/مثبت 1 من 2|1 من 2/.test(flat(await page.locator('[data-entity="org_m"]').textContent())) || await m.locator('.eb-seats, [data-slot]').count() > 0, 'المجالس باكتمال مقاعدها', t.slice(0, 200));
  check(await m.locator('[data-shared="1"]').count() === 1 && await m.locator('[data-brands]').count() === 1, 'المرتبط والبراندات بعددهما');
  check(!/[0-9][0-9,.]*\s*(ر\.س|ريال|SAR)/.test(await page.locator('#app-root').innerText()), 'بلا مبالغ مالية');
  await m.locator('.eb-name a').click(); await page.waitForTimeout(700);
  const h = await hash(page);
  check(/^#org\?o=org_m/.test(h) && /f_o=org_m/.test(h), 'صفحة الكيان بنطاقه', h);
  const br = page.locator('[data-og-tabs] a[data-tab="brands"]');
  check(await br.locator('b').getAttribute('data-n') === '1', 'براند واحد');
  await br.click(); await page.waitForTimeout(500);
  check(/براند أ/.test(await page.locator('[data-og-body]').innerText()), 'والبراند باسمه');
}

async function lf(page) {
  console.log(`${TAG} (f) بلا مبالغ وبلا تمرير أفقي`);
  for (const h of ['#lenses?f_o=', '#lenses?lv=pf&lvo=org_m&lvk=growth', '#lenses?lv=council&f_o=', '#lenses?lv=org&f_o=', '#councils?f_o=']) {
    await gotoHash(page, h);
    check(!/(ر\.س|ريال|SAR|﷼)/.test(await page.locator('#app-root').innerText()), `بلا مبالغ ${h}`);
    check(await overflow(page) <= 1, `لا تمرير أفقي ${h}`, await overflow(page));
  }
}

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(500); }
async function closeAll(page) { for (let i = 0; i < 4; i++) { if (!(await page.locator('.modal[data-open="true"]').count())) return; await page.locator('#modal-cancel').click(); await page.waitForTimeout(250); } }
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_ln')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* L4: المنظورات صفحة تشغيل؛ القيادة بلا أشرطة فرعية */
        sessionStorage.setItem('e2e_seeded_ln', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [la, lb, lc, ld, le, lf]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص مركز المنظورات (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص مركز المنظورات سليم.');
