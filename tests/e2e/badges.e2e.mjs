/**
 * tests/e2e/badges.e2e.mjs  (V3 «الشارات القابلة للضغط والإضافة بالمستوى»)
 * الشارات (نوع المحفظة، المجلس، 🔗 الكيان المرتبط) على الأعمال في صفحة العمل والمحفظة والخريطة والبراند واللوحة؛
 * النقر على المحفظة/المجلس فلتر صفحة (رقاقة، والمستوى كما هو)، و🔗 ينقل المستوى بتنبيه ويبقى في التبويب؛
 * «＋ إضافة» معبّأة بالكيان والبراند (ومحفظة موطنه) وفلتر الصفحة، وفارغة في القمة؛ 390px ولمس بلا تمرير أفقي.
 *   node tests/e2e/badges.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

const C = (id, name, so, org, brand = null) => ({ id, name_ar: name, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id: org, brand_id: brand });
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة الخبرة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_n', name_ar: 'نهر', kind: 'company', sort_order: 2, is_active: true },
    { id: 'org_x', name_ar: 'كيان مؤرشف', kind: 'company', sort_order: 3, is_active: true, status: 'archived' }],
  brands: [
    { id: 'br_a', name: 'براند الأفق', org_id: 'org_m', is_active: true, portfolio_id: 'pf_m1' },
    { id: 'br_b', name: 'براند الضفة', org_id: 'org_n', is_active: true },
    { id: 'br_s', name: 'براند مشترك', org_id: 'org_n', is_active: true }],
  brand_orgs: [{ id: 'bro1', brand_id: 'br_s', org_id: 'org_m', relation_kind: 'partner', sort_order: 10 }],
  councils: [C('council_m1', 'مجلس الأفق', 1, 'org_m', 'br_a'), C('council_m2', 'مجلس الخبرة', 2, 'org_m'), C('council_n', 'مجلس نهر', 3, 'org_n'),
    C('council_ms', 'مجلس المشترك', 4, 'org_m', 'br_s'), C('council_ns', 'مجلس المشترك النهري', 5, 'org_n', 'br_s')],
  portfolios: [
    { id: 'pf_m1', key: 'm1', name_ar: 'محفظة الأفق', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 1, council_id: 'council_m1', kind: 'founding' },
    { id: 'pf_m2', key: 'm2', name_ar: 'محفظة الخبرة', color: '#085041', bg_color: '#E1F5EE', sort_order: 2, council_id: 'council_m2', kind: 'growth' },
    { id: 'pf_n', key: 'n', name_ar: 'محفظة نهر', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 3, council_id: 'council_n', kind: 'growth' },
    { id: 'pf_ms', key: 'ms', name_ar: 'محفظة المشترك', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 4, council_id: 'council_ms' },
    { id: 'pf_ns', key: 'ns', name_ar: 'محفظة المشترك النهرية', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 5, council_id: 'council_ns', kind: 'vision' }],
  concepts: [
    { id: 'k_m1', name: 'مفهوم الأفق', entity_type: 'مفهوم', portfolio_id: 'pf_m1', council_id: 'council_m1', is_active: true },
    { id: 'k_m2', name: 'مفهوم الخبرة', entity_type: 'مفهوم', portfolio_id: 'pf_m2', council_id: 'council_m2', is_active: true },
    { id: 'k_n', name: 'مفهوم نهر', entity_type: 'مفهوم', portfolio_id: 'pf_n', council_id: 'council_n', is_active: true },
    { id: 'k_ms', name: 'مفهوم المشترك', entity_type: 'مفهوم', portfolio_id: 'pf_ms', council_id: 'council_ms', is_active: true },
    { id: 'k_ns', name: 'مفهوم المشترك النهري', entity_type: 'مفهوم', portfolio_id: 'pf_ns', council_id: 'council_ns', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w_a', name: 'مشروع الأفق', entity_type: 'مشروع', parent_id: 'k_m1', is_active: true, status: 'active', brand_id: 'br_a' },
    { id: 'w_m', name: 'مشروع الخبرة', entity_type: 'مشروع', parent_id: 'k_m2', is_active: true, status: 'active' },
    { id: 'w_n', name: 'مشروع نهر المشترك', entity_type: 'مشروع', parent_id: 'k_n', is_active: true, status: 'active' },
    { id: 'w_ms', name: 'مشروع المشترك', entity_type: 'مشروع', parent_id: 'k_ms', is_active: true, status: 'active', brand_id: 'br_s' },
    { id: 'w_ns', name: 'مشروع المشترك النهري', entity_type: 'مشروع', parent_id: 'k_ns', is_active: true, status: 'active', brand_id: 'br_s' },
    { id: 'w_o', name: 'عمل يتيم للضفة', entity_type: 'مشروع', parent_id: null, is_active: true, status: 'active', brand_id: 'br_b' }],
  item_links: [{ id: 'lk1', item_id: 'w_n', target_kind: 'portfolio', target_id: 'pf_m2', target_council_id: 'council_m2', role: 'serves' },
    { id: 'lk2', item_id: 'w_m', target_kind: 'council', target_id: 'council_n', target_council_id: 'council_n', role: 'founds' }],
  project_phases: [], entities: [], tasks: [], decisions: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};


const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const hashOf = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const current = (page) => page.locator('#level-bar .lv-crumb[aria-current]').innerText().catch(() => '');
const chip = (page) => page.locator('#level-bar .lv-filter').innerText().catch(() => '');
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(650); }
async function lastToast(page) { return page.$$eval('.toast', xs => xs.map(x => x.textContent).join(' | ')).catch(() => ''); }
async function clearToasts(page) { await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove())); }
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const tabOf = (page) => page.evaluate(() => document.querySelector('.main-nav .nav-link.active, .main-nav .nav-link[aria-current="page"]')?.dataset.nav || '');
async function openCards(page, vp) {
  if (vp.width < 900) return false;   /* المصفوفة (وبطاقاتها) للشاشة العريضة وحدها */
  await gotoHash(page, '#board?v=matrix&f_o=org_m');
  await page.locator('.bd-cell button[data-cell^="pf_m2|"]').first().click();
  await page.waitForTimeout(600);
  return true;
}
async function closeModal(page) {
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await page.evaluate(() => { document.querySelectorAll('#modal-cancel, .modal[data-open="true"] [data-x]').forEach(b => b.click()); });
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelectorAll('.modal[data-open="true"], .backdrop[data-open="true"]').forEach(m => { m.dataset.open = 'false'; }));
}

async function b1(page, vp) {
  console.log(`${TAG} (1) الشارات ظاهرة على الأعمال في عدة صفحات`);
  await gotoHash(page, '#item?id=w_m');
  const it = page.locator('.it-hero .wbg-row');
  check(await it.count() === 1, 'رأس صفحة العمل يحمل الشارات');
  check(/نمو/.test(await it.locator('[data-wbg="pf"]').innerText().catch(() => '')) && await it.locator('[data-wbg="pf"]').getAttribute('title').then(t => /محفظة الخبرة/.test(t || '')),
    'شارة نوع المحفظة 🌱 نمو باسم المحفظة تلميحاً');
  check(/مجلس الخبرة/.test(await it.locator('[data-wbg="c"]').innerText().catch(() => '')), 'شارة المجلس');
  check(/نهر/.test(await it.locator('[data-wbg="link"]').innerText().catch(() => '')) && /يؤسس/.test(await it.locator('[data-wbg="link"]').getAttribute('title') || ''), 'شارة 🔗 باسم الكيان الآخر والدور تلميحاً');
  check(await page.locator('.it-hero [data-wbg]').evaluateAll(xs => xs.every(x => x.tagName === 'BUTTON' && x.getAttribute('aria-label') && !x.closest('a'))), 'أزرار حقيقية بوسم aria وليست داخل رابط');
  await gotoHash(page, '#portfolio?pf=pf_m2');
  check(await page.locator('.ph-rows [data-wbg="c"]').count() > 0, 'صفوف المحفظة تحمل الشارات');
  await gotoHash(page, '#map?key=item:w_a');
  if (await page.locator('.mp-chips').count()) check(await page.locator('.mp-chips [data-wbg="pf"]').count() === 1, 'الخريطة: شارة المحفظة على العمل');
  await gotoHash(page, '#brands?b=br_a');
  check(await page.locator('.br-apps [data-wbg]').count() > 0, 'أعمال البراند تحمل الشارات');
  if (await openCards(page, vp)) check(await page.locator('.bd-card [data-wbg="pf"]').count() > 0, 'بطاقات اللوحة تحمل الشارات');
}

async function b2(page, vp) {
  console.log(`${TAG} (2) شارة المحفظة تصفّي الصفحة والمستوى كما هو`);
  if (await openCards(page, vp)) {
  await page.locator('.bd-card [data-wbg="pf"]').first().click();
  await page.waitForTimeout(700);
  const h = await hashOf(page);
  check(/^#board/.test(h) && /f_pf=pf_m2/.test(h), 'يبقى في اللوحة بفلتر f_pf', h);
  check(/f_o=org_m/.test(h) && await current(page) === 'منظومة الخبرة', 'المستوى لم يتغيّر', h);
  check(/محفظة الخبرة/.test(await chip(page)), 'رقاقة «فلتر الصفحة» ظاهرة', await chip(page));
  }
  await gotoHash(page, '#item?id=w_m');
  const tab0 = await tabOf(page);
  await page.locator('.it-hero [data-wbg="pf"]').click();
  await page.waitForTimeout(700);
  check(/^#board/.test(await hashOf(page)) && /f_pf=pf_m2/.test(await hashOf(page)), 'من صفحة العمل إلى «كل المحافظ» بالفلتر', await hashOf(page));
  check(await tabOf(page) === tab0, 'التبويب نفسه', `${tab0} → ${await tabOf(page)}`);
  check(/f_o=org_m/.test(await hashOf(page)) && /محفظة الخبرة/.test(await chip(page)), 'المستوى كما هو والرقاقة ظاهرة', await chip(page));
}

async function b3(page) {
  console.log(`${TAG} (3) شارة المجلس تصفّي بالمجلس`);
  await gotoHash(page, '#portfolio?pf=pf_m2');
  await page.locator('.ph-rows [data-wbg="c"]').first().click();
  await page.waitForTimeout(700);
  const h = await hashOf(page);
  /* R6: شارة المجلس على «كل المحافظ» تصفّي بوسم المجلس xc (f_c يُنقل إليه) */
  check(/xc=council_m2/.test(h) && !/f_c=/.test(h) && !/f_pf=/.test(h), 'فلتر وسم المجلس xc', h);
  check(await current(page) === 'منظومة الخبرة', 'المستوى كما هو');
  check(/مجلس الخبرة/.test(await page.locator('[data-cx-summary]').innerText()), 'وسم المجلس ظاهر في شريط السياق', await page.locator('[data-cx-summary]').innerText());
}

async function b4(page, vp) {
  console.log(`${TAG} (4) شارة 🔗 تنقل المستوى بتنبيه وتبقى في التبويب`);
  const wide = await openCards(page, vp);
  if (!wide) await gotoHash(page, '#item?id=w_m');
  const tab0 = await tabOf(page);
  await clearToasts(page);
  const link = page.locator(wide ? '.bd-card [data-wbg="link"]' : '.it-hero [data-wbg="link"]').first();
  if (!check(await link.count() === 1, 'شارة 🔗 على بطاقة العمل المرتبط')) return;
  await link.click();
  await page.waitForTimeout(800);
  check(await current(page) === 'نهر' && /f_o=org_n/.test(await hashOf(page)), 'المستوى انتقل إلى الكيان المرتبط', await hashOf(page));
  check(/انتقلت إلى نهر/.test(await lastToast(page)), 'تنبيه «انتقلت إلى نهر»', await lastToast(page));
  const h4 = await hashOf(page);
  /* من اللوحة تبقى اللوحة؛ ومن صفحة العمل (الهاتف) صفحة الكيان المرتبط بمحافظه، والتبويب نفسه */
  check((wide ? /^#board/ : /^#org\?o=org_n&tab=portfolios/).test(h4) && await tabOf(page) === tab0, 'يبقى في التبويب نفسه', h4);
  check(!/xc=/.test(h4), 'وسم مجلس الكيان السابق لا يتبع إلى الكيان الجديد', h4);
}

async function addFlow(page, hash) {
  await gotoHash(page, hash);
  await page.locator('#btn-new').click();
  await page.waitForSelector('.qc-modal [data-level="initiative"]', { timeout: 3000 });
  await page.locator('.qc-modal [data-level="initiative"]').click();
  await page.waitForSelector('#modal-body select[data-name="_pf"]', { timeout: 3000 });
  const v = await page.evaluate(() => { const g = (n) => document.querySelector(`#modal-body select[data-name="${n}"]`); return { o: g('_org')?.value ?? null, c: g('_council')?.value ?? null, pf: g('_pf')?.value ?? null, b: g('_brand')?.value ?? null, pfs: [...(g('_pf')?.options || [])].map(o => o.value).filter(Boolean) }; });
  return v;
}
async function b5(page) {
  console.log(`${TAG} (5) «＋ إضافة» معبّأة من المستوى`);
  let v = await addFlow(page, '#board?f_o=org_m');
  check(v.o === 'org_m' && v.c === '', 'داخل الكيان: الكيان مختار والمجلس يبقى للاختيار', JSON.stringify(v));
  check(v.pfs.length && v.pfs.every(id => ['pf_m1', 'pf_m2', 'pf_ms'].includes(id)), 'المحافظ محصورة بالكيان', v.pfs.join(','));
  await page.locator('#modal-body select[data-name="_org"]').selectOption('org_n');
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => [...document.querySelector('#modal-body select[data-name="_pf"]').options].map(o => o.value).filter(Boolean));
  check(after.length && after.every(id => ['pf_n', 'pf_ns'].includes(id)), 'يمكن تغيير الكيان فتتبدّل المحافظ', after.join(','));
  await closeModal(page);
  v = await addFlow(page, '#board?f_o=org_m&f_b=br_a');
  check(v.o === 'org_m' && v.b === 'br_a' && v.pf === 'pf_m1' && v.c === 'council_m1', 'مستوى البراند: البراند ومحفظة موطنه مختاران', JSON.stringify(v));
  await closeModal(page);
  v = await addFlow(page, '#board?f_o=org_m&f_c=council_m2');
  /* R6: الرابط القديم f_c يصير وسم xc، والوسم بمجلس واحد يبقى المجلس الافتراضي للإضافة */
  check(v.c === 'council_m2' && v.pf === 'pf_m2', 'وسم المجلس (من f_c) يصير المجلس الافتراضي', JSON.stringify(v));
  await closeModal(page);
  /* R6: وسم المجلس سياق يرافق التنقل (R3)؛ «كل المجالس» الصريح على اللوحة هو f_c= الفارغ فيُسقطه */
  await gotoHash(page, '#board?f_o=&f_c=');
  v = await addFlow(page, '#board');
  check(await current(page) === 'منظومة قيمة' && !v.o && !v.c && !v.pf, 'في «منظومة قيمة» لا شيء مختار', JSON.stringify(v));
  await closeModal(page);
}

async function b7(page) {
  console.log(`${TAG} (8) شارة مجلس في كيان آخر: الشريط والفلتر والمحتوى متفقون، بتنبيه`);
  await gotoHash(page, '#portfolio?pf=pf_m2&f_o=org_m');
  check(await current(page) === 'منظومة الخبرة', 'البداية في منظومة الخبرة');
  const linked = page.locator('[data-linked] [data-wbg="c"]').first();
  if (!check(await linked.count() === 1, 'العمل المرتبط من نهر يحمل شارة مجلسه')) return;
  await clearToasts(page);
  await linked.click();
  await page.waitForTimeout(800);
  const h = await hashOf(page);
  check(/xc=council_n/.test(h) && /f_o=org_n/.test(h), 'الفلتر (xc) ومستوى كيانه معاً', h);
  check(await current(page) === 'نهر' && /مجلس نهر/.test(await page.locator('[data-cx-summary]').innerText()), 'الشريط ووسم السياق على نهر', `${await current(page)} / ${await page.locator('[data-cx-summary]').innerText()}`);
  check(/انتقلت إلى نهر/.test(await lastToast(page)), 'تنبيه «انتقلت إلى نهر»', await lastToast(page));
  check(!/محفظة الخبرة/.test(await page.locator('#app-root').innerText()), 'المحتوى محصور بنهر');
}

async function b8(page) {
  console.log(`${TAG} (9) الأب الصريح من مجلس آخر يغلب تعبئة المستوى وفلتر الصفحة`);
  await gotoHash(page, '#board?f_o=org_m&f_pf=pf_m1');
  await page.evaluate(() => import('/js/components/quick-create.js').then(m => m.openQuickCreate(window.__mw.store, { navigate() {} },
    { level: 'project', parentId: 'w_n', prefill: { orgId: 'org_m', councilId: 'council_m1', portfolioId: 'pf_m1' } })));
  await page.waitForSelector('#modal-body select[data-name="_pf"]', { timeout: 3000 });
  const v = await page.evaluate(() => { const g = (n) => document.querySelector(`#modal-body select[data-name="${n}"]`)?.value; return { o: g('_org'), c: g('_council'), pf: g('_pf') }; });
  check(v.pf === 'pf_n' && v.c === 'council_n' && v.o === 'org_n', 'محفظة الأب (نهر) لا محفظة الفلتر', JSON.stringify(v));
  await closeModal(page);
}

async function perms(browser) {
  TAG = '[صلاحية محدودة]';
  console.log(`${TAG} (10) «＋ إضافة» لا يعرض إلا ما يكتب فيه، والتعبئة تتخطى غيره`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (!sessionStorage.getItem('e2e_seeded')) {
      localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* L4: «＋ إضافة» و«مشاريعي» في «التشغيل» */
      localStorage.setItem('mw-local-access', JSON.stringify({ role: 'editor', rows: [{ council_id: 'council_m2', role: 'editor' }, { council_id: 'council_m1', role: 'viewer' }] }));
      sessionStorage.setItem('e2e_seeded', '1');
    }
  }, FIXTURE);
  const page = await ctx.newPage();
  try {
    await page.goto(`${base}/index.html#board?f_o=org_m&f_b=br_a`);
    await page.waitForSelector('#app-root > *', { timeout: 15000 });
    await page.waitForTimeout(600);
    const v = await addFlow(page, '#board?f_o=org_m&f_b=br_a').catch(async e => { throw new Error(e.message.slice(0, 80) + ' toasts=' + await lastToast(page) + ' hash=' + await hashOf(page)); });
    check(v.pfs.length === 1 && v.pfs[0] === 'pf_m2', 'المحافظ: ما يكتب فيه وحده', v.pfs.join(','));
    check(v.pf !== 'pf_m1' && v.c !== 'council_m1', 'محفظة موطن البراند (بلا صلاحية) لا تُعبّأ', JSON.stringify(v));
    const cs = await page.evaluate(() => [...document.querySelector('#modal-body select[data-name="_council"]').options].map(o => o.value).filter(Boolean));
    check(cs.join(',') === 'council_m2', 'المجالس: ما يكتب فيه وحده', cs.join(','));
    await closeModal(page);
  } catch (e) { fail(`perms: استثناء ${short(e.message, 300)}`); }
  await ctx.close();
}

async function mine(page) {
  console.log(`${TAG} (11) «مشاريعي» تحترم f_pf`);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); s.item_members = [{ id: 'im1', item_id: 'w_m', user_id: 'local', role: 'pm' }, { id: 'im2', item_id: 'w_a', user_id: 'local', role: 'pm' }]; localStorage.setItem('manzuma_wb_v4', JSON.stringify(s)); });
  await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await gotoHash(page, '#mine?f_o=org_m');
  const n0 = await page.locator('.mw-row').count();
  if (!check(n0 >= 2, 'عملان في «مشاريعي»', String(n0))) return;
  await page.locator('.mw-row[data-item="w_m"] [data-wbg="pf"]').click();
  await page.waitForTimeout(700);
  const ids = await page.$$eval('.mw-row', xs => xs.map(x => x.dataset.item));
  /* R5: في «التشغيل» #mine قسم «مشاريعي» في المكتب (#today?dk=projects) */
  check(/^#(mine|today\?dk=projects)/.test(await hashOf(page)) && ids.join(',') === 'w_m', 'يبقى في «مشاريعي» بأعمال المحفظة وحدها', `${await hashOf(page)} ${ids.join(',')}`);
}

async function b6(page, vp) {
  if (vp.width !== 390) return;
  console.log(`${TAG} (6) 390px بلا تمرير أفقي`);
  for (const h of ['#item?id=w_m', '#portfolio?pf=pf_m2', '#brands?b=br_a', '#board?f_o=org_m']) {
    await gotoHash(page, h);
    const ov = await noHScroll(page);
    check(ov <= 0, `بلا تمرير أفقي: ${h}`, `${ov}px`);
  }
}

async function touch390(browser) {
  TAG = '[390px لمس]';
  console.log(`${TAG} (7) جهاز لمسي: الشارات تلتف ولا تمرير أفقي`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (!sessionStorage.getItem('e2e_seeded')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* L4: «＋ إضافة» و«مشاريعي» في «التشغيل» */ sessionStorage.setItem('e2e_seeded', '1'); }
  }, FIXTURE);
  const page = await ctx.newPage();
  try {
    await page.goto(`${base}/index.html#item?id=w_m`);
    await page.waitForSelector('#app-root > *', { timeout: 15000 });
    await page.waitForTimeout(600);
    check(await page.evaluate(() => matchMedia('(pointer:coarse)').matches), 'مؤشر لمسي');
    for (const h of ['#item?id=w_m', '#portfolio?pf=pf_m2', '#board?f_o=org_m']) {
      await gotoHash(page, h);
      const r = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, innerWidth]);
      check(r[0] <= 0 && r[1] === 390, `بلا تمرير أفقي: ${h}`, `${r[0]}px، العرض ${r[1]}`);
    }
    await gotoHash(page, '#item?id=w_m');
    const hgt = await page.locator('.it-hero [data-wbg]').first().evaluate(x => x.getBoundingClientRect().height).catch(() => 0);
    check(hgt >= 30, 'هدف لمس الشارة ≥ 32px تقريباً', String(hgt));
    await page.locator('.it-hero [data-wbg="c"]').tap();
    await page.waitForTimeout(700);
    check(/xc=council_m2/.test(await hashOf(page)), 'النقر باللمس يصفّي بالمجلس (xc)', await hashOf(page));
  } catch (e) { fail(`touch390: استثناء ${short(e.message, 300)}`); }
  await ctx.close();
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
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* L4: «＋ إضافة» و«مشاريعي» في «التشغيل» */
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
    await page.waitForSelector('#level-bar .lv-crumb', { timeout: 5000 }).catch(() => {});
    for (const s of [b1, b2, b3, b4, b5, b6, b7, b8, mine]) {
      try { await s(page, vp); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); await page.keyboard.press('Escape').catch(() => {}); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
  await touch390(browser);
  await perms(browser);
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الشارات (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الشارات سليم.');
