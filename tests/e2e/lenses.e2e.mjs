/**
 * tests/e2e/lenses.e2e.mjs («مركز المنظورات» #lenses): المحافظ والمجالس والكيانات، المنظور في الرابط وبقاؤه بعد التحميل،
 *  الخلية تفتح المحافظ بأعمالها والتاريخين وشارة 🔗 للمرتبط، حصر الكيان و«الكل»، روابط المقاعد والمتطلبات،
 *  «بيت الكيان» بنطاقه، بلا مبالغ، 1280 و390 بلا تمرير أفقي ولا أخطاء.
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
const text = (page) => page.locator('.ln-page').innerText();

async function la(page) {
  console.log(`${TAG} (a) منظور المحافظ والمجموع`);
  await gotoHash(page, '#lenses');
  await page.locator('[data-lens="pf"]').first().waitFor({state:'visible',timeout:12000});
  check(await page.locator('[data-lens="pf"]').count() === 1, 'المحافظ افتراضياً');
  check(await page.locator('#section-tabs a[href^="#lenses?lv=pf"]').count() >= 1 && await page.locator('.main-nav .nav-link.active[data-nav="hub"]').count() === 1, 'V2: المنظور الأفقي تبويب فرعي «عبر الكيانات» في «المحافظ»');
  const rows = await page.locator('table[data-matrix="pf"] tbody th[scope="row"]').allInnerTexts();
  check(rows.join('|') === 'منظومة|رواد', 'صف لكل كيان', rows.join('|'));
  const cols = await page.locator('table[data-matrix="pf"] thead th').allInnerTexts();
  check(cols.slice(1).join('|') === 'تأسيس|نمو|رؤية', 'أعمدة أنواع المحافظ', cols.join('|'));
  const g = page.locator('[data-cell="org_m|growth"]');
  check(/^2/.test((await g.locator('.ln-n').innerText()).trim()), 'عدد أعمال الخلية');
  check(await g.locator('[data-overdue]').count() === 1, '⚠ المتأخر في الخلية');
  check(await g.locator('[data-shared]').count() === 1, '🔗 المرتبط من خارجها');
  check(await g.locator('.bd-bar[role="img"]').count() === 1, 'شريط الصحة');
  check(/المجموع/.test(await page.locator('tfoot [data-total]').innerText()), 'صف المجموع');
  check(await page.locator('.ln-scroll[role="region"][aria-label]').count() === 1, 'المصفوفة في منطقة موسومة');
}

async function lb(page) {
  console.log(`${TAG} (b) الخلية تفتح المحافظ بأعمالها`);
  await page.locator('[data-cell="org_m|growth"]').click(); await page.waitForTimeout(500);
  const h = await hash(page);
  check(/lvo=org_m/.test(h) && /lvk=growth/.test(h), 'التفاصيل في الرابط', h);
  /* V1: النقر على الخلية ينقل المستوى إلى كيانها */
  check(/f_o=org_m/.test(h) && (await page.locator('#level-bar .lv-crumb[aria-current]').innerText()).trim() === 'منظومة', 'الخلية تنقل المستوى إلى الكيان', h);
  /* شارة 🔗 تُفحص في «منظومة قيمة» (في مستوى الكيان يُعدّ المرتبط من مواطن داخل النطاق فقط، كما في الحصر سابقاً) */
  await gotoHash(page, '#lenses?lv=pf&lvo=org_m&lvk=growth&f_o=');
  const d = page.locator('.ln-detail');
  check(await d.locator('[data-pf="pf_g"]').count() === 1, 'محفظة الكيان من النوع');
  check(await d.locator('[data-work="w_prod"] [data-badge="home"]').count() === 1, '📍 موطن');
  const lk = d.locator('[data-work="w_rw"][data-linked="1"]');
  check(await lk.count() === 1 && /🔗/.test(await lk.locator('[data-badge="linked"]').innerText()), 'شارة 🔗 للعمل المرتبط');
  const dt = await d.locator('[data-work="w_late"] .ln-dates').innerText();
  check(/2025/.test(dt) && /هـ/.test(dt), 'التاريخ ميلادي ثم هجري', dt);
  check(await d.locator('a[href="#item?id=w_late"]').count() === 1, 'رابط صفحة العمل');
  await reload(page);
  check(await page.locator('.ln-detail [data-pf="pf_g"]').count() === 1, 'التفاصيل باقية بعد التحميل');
  await page.locator('[data-close]').click(); await page.waitForTimeout(400);
  check(await page.locator('.ln-detail').count() === 0, 'الإغلاق');
}

async function lc(page) {
  console.log(`${TAG} (c) الحصر بالكيان و«الكل»`);
  await gotoHash(page, '#lenses?f_o=');
  await page.locator('[data-narrow="org_r"]').click(); await page.waitForTimeout(500);
  const rows = await page.locator('.sx-body').count();
  check(rows === 1 && /f_o=org_r/.test(await hash(page)), 'الحصر بكيان واحد');
  await page.locator('[data-lv-home]').click(); await page.waitForTimeout(500);
  /* L4: «الهيكل» لم يعد وجهة «المحافظ»، فالعودة إلى القمة تبقى فيه وتمسح الحصر؛ والمنظور الأفقي يعود بلا حصر */
  check(!/f_o=org_r/.test(await hash(page)), '«الكل» يمسح الحصر من الرابط');
  await gotoHash(page, '#lenses?lv=pf');
  check(await page.locator('table[data-matrix="pf"] tbody tr').count() === 2, '«الكل» يمسح الحصر');
}

async function ld(page) {
  console.log(`${TAG} (d) منظور المجالس`);
  /* Q4: تبويب «المجالس» الرئيسي صار #councils (البطاقة الموحدة)؛ منظور المجالس يبقى صفحة تشغيل عبر الرابط */
  await page.locator('.main-nav [data-nav="councils"]').click(); await page.waitForTimeout(500);
  check(/^#councils/.test(await hash(page)), 'تبويب المجالس ← البطاقة الموحدة');
  await gotoHash(page, '#lenses?lv=council');
  check(/lv=council/.test(await hash(page)), 'المنظور في الرابط');
  await reload(page);
  check(await page.locator('[data-lens="council"]').count() === 1, 'المنظور باقٍ بعد التحميل');
  const a = page.locator('[data-council="council_a"]');
  check(/المقاعد 1\/2/.test(await a.locator('[data-seats]').innerText()), 'المقاعد x/N');
  const b = page.locator('[data-council="council_b"] [data-reqs]');
  check(/المتطلبات 1\/2/.test(await b.innerText()) && /متأخر/.test(await b.innerText()), 'المتطلبات والمتأخر', await b.innerText());
  check(await a.locator('a[href="#council?id=council_a&sec=seats"]').count() === 1, 'رابط المقاعد');
  await b.click(); await page.waitForTimeout(600);
  check(/^#council\?id=council_b.*sec=reqs/.test(await hash(page)), 'رابط المتطلبات يفتح المجلس');
}

async function le(page) {
  console.log(`${TAG} (e) منظور الكيانات وبيت الكيان`);
  await gotoHash(page, '#lenses?lv=org&f_o=');
  await page.locator('[data-home-page]').waitFor({ state: 'visible', timeout: 5000 });
  const cards = await page.locator('.ln-card').evaluateAll(nodes => nodes.map(n => n.dataset.org));
  check(cards.join('|') === 'org_m|org_r', 'بطاقة لكل كيان', cards.join('|'));
  const m = page.locator('.ln-card[data-org="org_m"]');
  check(/البراندات\s*1/.test(await m.innerText()) && /مكتملة المقاعد 0\/1/.test(await m.innerText()), 'S5 (#home): البراندات والمجالس باكتمالها', short(await m.innerText()));
  check(/🔗 أعمال مشتركة 1/.test(await m.innerText()), 'عدد المرتبط');
  check(!/[0-9][0-9,.]*\s*(ر\.س|ريال|SAR)/.test(await text(page)), 'بلا مبالغ مالية');
  await m.locator('[data-home]').click(); await page.waitForTimeout(700);
  const h = await hash(page);
  check(/^#org\?o=org_m/.test(h) && /f_o=org_m/.test(h), 'بيت الكيان بنطاقه', h);
  await gotoHash(page, '#lenses?lv=pf&f_o=');
}

async function lf(page) {
  console.log(`${TAG} (f) بلا مبالغ وبلا تمرير أفقي`);
  for (const h of ['#lenses', '#lenses?lv=pf&lvo=org_m&lvk=growth', '#lenses?lv=council', '#lenses?lv=org&f_o=']) {
    await gotoHash(page, h);
    const t = await text(page);
    check(!/(ر\.س|ريال|SAR|﷼)/.test(t), `بلا مبالغ ${h}`);
    check(await overflow(page) <= 1, `لا تمرير أفقي ${h}`);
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
