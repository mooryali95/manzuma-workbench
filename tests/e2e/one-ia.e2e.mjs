/**
 * tests/e2e/one-ia.e2e.mjs  (T2 «هيكل واحد للوضعين»)
 * الأسماء والوجهات والمسارات نفسها في «القيادة» و«التشغيل»؛ البداية تختلف (الملخص #home / اليوم #today)؛
 * «اليوم» أول بند باسمه (وفي الشريط السفلي على الهاتف)؛ لا شريط «صفحة تشغيل» ولا تحويل بالوضع (#councils، #map، #tasks)؛
 * صفحة التشغيل في «القيادة» تُقرأ بلا أفعال تعديل، والتبديل يعيدها؛ سطر الشرح تحت المفتاح؛ الوضع لا يمنح صلاحية؛ 390px.
 *   node tests/e2e/one-ia.e2e.mjs
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { MUT_SELECTOR } from '../../js/lead-readonly.js';
import { MODE_NOTE } from '../../js/nav-model.js';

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
    { id: 'br_a', name: 'براند الأفق', org_id: 'org_m', is_active: true },
    { id: 'br_b', name: 'براند الضفة', org_id: 'org_n', is_active: true },
    { id: 'br_s', name: 'براند مشترك', org_id: 'org_n', is_active: true }],
  brand_orgs: [{ id: 'bro1', brand_id: 'br_s', org_id: 'org_m', relation_kind: 'partner', sort_order: 10 }],
  councils: [C('council_m1', 'مجلس الأفق', 1, 'org_m', 'br_a'), C('council_m2', 'مجلس الخبرة', 2, 'org_m'), C('council_n', 'مجلس نهر', 3, 'org_n'),
    C('council_ms', 'مجلس المشترك', 4, 'org_m', 'br_s'), C('council_ns', 'مجلس المشترك النهري', 5, 'org_n', 'br_s')],
  portfolios: [
    { id: 'pf_m1', key: 'm1', name_ar: 'محفظة الأفق', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 1, council_id: 'council_m1' },
    { id: 'pf_m2', key: 'm2', name_ar: 'محفظة الخبرة', color: '#085041', bg_color: '#E1F5EE', sort_order: 2, council_id: 'council_m2' },
    { id: 'pf_n', key: 'n', name_ar: 'محفظة نهر', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 3, council_id: 'council_n', kind: 'growth' },
    { id: 'pf_ms', key: 'ms', name_ar: 'محفظة المشترك', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 4, council_id: 'council_ms' },
    { id: 'pf_ns', key: 'ns', name_ar: 'محفظة المشترك النهرية', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 5, council_id: 'council_ns' }],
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
  item_links: [{ id: 'lk1', item_id: 'w_n', target_kind: 'portfolio', target_id: 'pf_m2', target_council_id: 'council_m2', role: 'serves' }],
  project_phases: [], entities: [], tasks: [{ id: 't_ia', title: 'مراجعة الخطة', link_level: 'item', link_id: 'w_m', due_date: '2099-01-10', done: false, priority: 2, assignee_user_id: 'local', confidence: 'confirmed', source: 'manual', is_new: false, history: [] }], decisions: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};



const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(650); }
/* المسار بلا معاملة المستوى الفارغة (f_o=) التي يكتبها الشريط في القمة */
const hashNow = (page) => page.evaluate(() => location.hash.replace(/([?&])f_o=(?=&|$)&?/, '$1').replace(/[?&]$/, ''));
/* التنقل كما يراه المستخدم: المفتاح والاسم والوجهة (بلا معاملات النطاق) */
const navSig = (page) => page.$$eval('.main-nav .nav-link[data-nav], .util-nav .util-link[data-nav]', xs => xs.filter(x => !x.hidden && x.offsetParent !== null)
  .map(x => `${x.dataset.nav}|${(x.querySelector('span:not(.nav-badge):not(.util-tx)') || x.querySelector('.util-tx') || x).textContent.trim()}|${(x.getAttribute('href') || '').split('?')[0]}`).join(' · '));
const subSig = (page) => page.$$eval('#section-tabs [data-tab]', xs => xs.map(x => x.dataset.tab + '|' + (x.getAttribute('href') || '').split('?')[0]).join(','));
const modeNow = (page) => page.evaluate(() => document.body.dataset.navMode);
async function setMode(page, m) {
  if (await modeNow(page) === m) return;
  const opt = page.locator(`.mode-opt[data-mode="${m}"]`);
  if (await opt.isVisible()) await opt.click();
  else { await page.locator('#btn-account').click(); await page.locator(`.acct-pop .mode-mi[data-mode="${m}"]`).click(); }
  await page.waitForFunction(x => document.body.dataset.navMode === x, m);
  await page.waitForTimeout(400);
}
/* أفعال التعديل الظاهرة في جسم الصفحة: العلامات الصريحة نفسها في lead-readonly.js */
const mutating = (page) => page.$$eval(`#app-root :is(${MUT_SELECTOR})`, xs => xs.filter(x => x.getClientRects().length).map(x => (x.textContent || x.getAttribute('aria-label') || x.tagName).trim().slice(0, 30)));
/* كتابة برمجية مباشرة في المتجر: تُرفض في «القيادة» على صفحة تُقرأ (بوابة البيانات) */
const tryWrite = (page) => page.evaluate(async () => {
  const st = window.__manzuma.store;
  const t = (st.full.tasks || [])[0];
  try { await st.taskUpdate(t.id, { priority: 1 }); return 'ok'; } catch (e) { return e.code || e.message; }
});
const noBanner = async (page, what) => {
  check(await page.locator('#ops-banner, .ops-banner').count() === 0, `${what}: لا شريط «صفحة تشغيل»`);
  const t = await page.locator('#app-root, #section-tabs, #shell-header').allInnerTexts().then(x => x.join(' '));
  check(!/صفحة تشغيل|العودة إلى نظرة|انتقل إلى التشغيل/.test(t), `${what}: لا نص طريق مسدود`);
};
const OPS_PAGES = ['#reqs?tpl=1', '#resources', '#matrix', '#orbit', '#map?mt=rel', '#map',   /* T5: «العلاقات» وضع في الخريطة */ '#build', '#tags', '#admin?tab=works', '#workshops', '#today?dk=tasks', '#today?dk=projects'];

async function boot(browser, vp, extra = null) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(([f, acc]) => {
    if (!sessionStorage.getItem('e2e_seeded_ia')) {
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      if (acc) localStorage.setItem('mw-local-access', JSON.stringify(acc));
      sessionStorage.setItem('e2e_seeded_ia', '1');
    }
  }, [FIXTURE, extra]);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
  await page.goto(`${base}/index.html`);
  const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
  await page.waitForTimeout(800);
  return { ctx, page, errs, booted };
}
async function landing(page) {
  await page.evaluate(() => history.replaceState(null, '', location.pathname));
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(800);
  return hashNow(page);
}

async function run(browser, vp) {
  TAG = `[${vp.width}px]`;
  const narrow = vp.width <= 420;
  const { ctx, page, errs, booted } = await boot(browser, vp);
  if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ')}`); await ctx.close(); return; }
  const noHScroll = async (what) => check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${what}: بلا تمرير أفقي`);

  console.log(`${TAG} (1) صفحة البداية تختلف بالوضع: القيادة ← الملخص، التشغيل ← اليوم (المكتب)`);
  check(await modeNow(page) === 'lead', 'الوضع الافتراضي «القيادة»');
  check(await landing(page) === '#home' && await page.locator('[data-cockpit], [data-exec-summary]').count() > 0, 'القيادة تبدأ بالملخص #home', await hashNow(page));
  const leadNav = await navSig(page);
  await setMode(page, 'ops');
  const opsNav = await navSig(page);
  check(await landing(page) === '#today' && await page.locator('[data-desk]').count() === 1, 'التشغيل يبدأ باليوم #today (المكتب)', await hashNow(page));

  console.log(`${TAG} (2) هيكل واحد: الأسماء والوجهات نفسها في الوضعين`);
  check(leadNav === opsNav, 'التنقل متطابق في الوضعين', `${leadNav}  ≠  ${opsNav}`);
  check(/^today\|اليوم\|#today · overview\|الملخص\|#home/.test(leadNav), '«اليوم» أول بند باسمه ثم «الملخص»', leadNav);
  check(!/نظرة|الحوكمة/.test(leadNav), 'لا «نظرة» ولا «الحوكمة» (اسم واحد لكل وجهة)', leadNav);
  const today = page.locator('.main-nav .nav-link[data-nav="today"]');
  check(await today.isVisible() && (await today.innerText()).includes('اليوم'), '«اليوم» بنص ظاهر لا أيقونة بلا اسم');
  if (narrow) {
    const box = await page.locator('.main-nav').boundingBox();
    const tb = await today.boundingBox();
    check(box && box.y + box.height >= vp.height - 2 && tb && tb.x + tb.width >= box.x + box.width - tb.width - 2, '390px: «اليوم» أول بند في الشريط السفلي (يمين RTL)', JSON.stringify({ box, tb }));
  }
  for (const h of ['#councils', '#councils?gv=councils', '#councils?gv=pf', '#home', '#board', '#brands', '#entities']) {
    await setMode(page, 'lead'); await gotoHash(page, h);
    const l = await subSig(page), lh = await hashNow(page);
    await setMode(page, 'ops'); await gotoHash(page, h);
    const o = await subSig(page), oh = await hashNow(page);
    check(l === o && lh === oh, `${h}: الشريط الفرعي والمسار متطابقان`, `${lh} ${l} ≠ ${oh} ${o}`);
  }

  console.log(`${TAG} (3) روابط تعمل في الوضعين بلا تحويل بالوضع، والقديمة تُحوَّل كما هي`);
  for (const m of ['lead', 'ops']) {
    await setMode(page, m);
    await gotoHash(page, '#entities');
    check((await hashNow(page)) === '#councils' && await page.locator('[data-entities]').count() > 0, `${m}: #entities ← «الكيانات»`, await hashNow(page));
    await gotoHash(page, '#lenses?lv=pf');
    check((await hashNow(page)).startsWith('#councils?gv=pf') && await page.locator('[data-portfolio-list]').count() === 1, `${m}: #lenses?lv=pf ← «كل المحافظ»`, await hashNow(page));
    await gotoHash(page, '#tasks');
    check((await hashNow(page)).startsWith('#today') && /dk=tasks/.test(await hashNow(page)) && await page.locator('[data-desk="tasks"]').count() === 1, `${m}: #tasks ← #today?dk=tasks`, await hashNow(page));
    await gotoHash(page, '#governance');
    check((await hashNow(page)).startsWith('#councils'), `${m}: #governance ← #councils`, await hashNow(page));
  }

  console.log(`${TAG} (4) القيادة: صفحة التشغيل تُقرأ بلا شريط ولا تحويل ولا أفعال تعديل`);
  await setMode(page, 'lead');
  check(await page.locator('#btn-new').isHidden() && await page.locator('[data-ops-tools] [data-optool], [data-ops-tools] a:not([hidden]), [data-optools-group="build"]').evaluateAll(xs => xs.every(x => !x.getClientRects().length)), 'القيادة: لا «＋ إضافة» ولا صيانة في ⚙');
  for (const h of OPS_PAGES) {
    await gotoHash(page, h);
    check(await hashNow(page) === h, `${h}: المسار كما هو (لا تحويل)`, await hashNow(page));
    await noBanner(page, h);
    check(await page.locator('#app-root[data-ro="lead"]').count() === 1, `${h}: كثافة القراءة`);
    const m = await mutating(page);
    check(m.length === 0, `${h}: لا أفعال تعديل ظاهرة`, m.join(' | '));
  }
  console.log(`${TAG} (4b) الفلاتر والإغلاق باقية، والأفعال المعلَّمة مخفية، والبوابة ترفض الكتابة`);
  await gotoHash(page, '#reqs?ql=type');
  check(await page.locator('#app-root input[type="checkbox"][data-f="qo"]').isVisible(), '#reqs ← عرض المتطلبات: خانة الفلتر «المتأخر فقط» باقية', await hashNow(page));
  await gotoHash(page, '#map?mt=rel');
  check(await page.$$eval('#app-root input[type="checkbox"]', xs => xs.some(x => x.getClientRects().length)), 'خريطة العلاقات: خانات الفلتر باقية');
  await gotoHash(page, '#map?mt=graph');
  check(await page.$$eval('#app-root .nm-f input, #app-root input[type="checkbox"]', xs => xs.some(x => x.getClientRects().length)), 'خريطة الشبكة: خانات الفلتر باقية');
  await gotoHash(page, '#today?dk=tasks');
  check(await page.$$eval('#app-root [data-prio]', xs => xs.every(x => !x.getClientRects().length)), 'مهامي: قائمة الأولوية مخفية');
  check(await tryWrite(page) === 'LEAD_READONLY', 'مهامي: كتابة برمجية تُرفض في طبقة البيانات');
  check(await page.locator('.toast', { hasText: 'التعديل من «التشغيل»' }).count() > 0, 'الرفض برسالة هادئة «التعديل من «التشغيل»»');
  await gotoHash(page, '#workbench');
  check(await page.$$eval('#app-root [data-remove]', xs => xs.every(x => !x.getClientRects().length)), 'التشكيلات: «×» الإزالة مخفية');
  await gotoHash(page, '#councils?gv=pf');
  const row = page.locator('[data-pf-works] summary').first();
  if (await row.count()) { await row.click(); await page.waitForTimeout(300); check(await page.locator('[data-pf-works][open] [data-work]').count() > 0, '«كل المحافظ»: فتح أعمال المحفظة باقٍ في القراءة'); }
  await gotoHash(page, '#home');
  await page.keyboard.press('c'); await page.waitForTimeout(400);
  check(await page.locator('.modal[data-open="true"]').count() === 0, 'الاختصار c لا يفتح الإنشاء في القيادة');
  for (const h of ['#home', '#board', '#councils', '#councils?gv=councils', '#councils?gv=pf', '#roadmap?pv=year', '#today']) {
    await gotoHash(page, h);
    await noBanner(page, h);
    if (h.startsWith('#councils')) check(await page.locator('#app-root[data-ro="lead"]').count() === 1 && (await mutating(page)).length === 0, `${h}: للقراءة بلا أفعال تعديل`);
    else check(await page.locator('#app-root[data-ro]').count() === 0, `${h}: صفحة قراءة بأفعال القرار (لا قناع)`);
    if (h.startsWith('#councils')) { const x = await mutating(page); check(!x.length, `${h}: وبلا أفعال تعديل ظاهرة`, x.join(' | ')); }
  }
  await gotoHash(page, '#build');
  if (narrow) await noHScroll('القيادة #build');

  console.log(`${TAG} (5) التشغيل: الصفحات نفسها بأفعالها`);
  await setMode(page, 'ops');
  check(await page.locator('#app-root[data-ro]').count() === 0, 'التبديل يرفع القناع في مكانه');
  check(await page.locator('#btn-new').isVisible(), 'التشغيل: «＋ إضافة» ظاهر');
  await gotoHash(page, '#today?dk=tasks');
  const opsActs = await mutating(page);
  check(opsActs.length > 0, 'التشغيل: أفعال التعديل ظاهرة في مهامي (التغطية ليست فارغة)', String(opsActs.length));
  check(await tryWrite(page) === 'ok', 'التشغيل: الكتابة نفسها تمر');
  await gotoHash(page, '#home');
  await page.keyboard.press('c'); await page.waitForTimeout(500);
  check(await page.locator('.modal[data-open="true"]').count() === 1, 'التشغيل: الاختصار c يفتح الإنشاء');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await gotoHash(page, '#build');
  await setMode(page, 'lead');
  check(await page.locator('#app-root[data-ro="lead"]').count() === 1 && (await mutating(page)).length === 0, 'العودة إلى القيادة تخفيها في مكانها');

  console.log(`${TAG} (6) سطر الشرح تحت مفتاح الوضع`);
  const note = page.locator('#mode-note');
  check((await note.textContent()).trim() === MODE_NOTE, 'النص «القيادة: ملخص للقرار — التشغيل: مكتب العمل اليومي»', await note.textContent());
  check(await page.locator('.mode-sw').getAttribute('aria-describedby') === 'mode-note', 'المفتاح موصوف بالسطر (aria-describedby)');
  if (!narrow) {
    check(await note.evaluate(x => x.classList.contains('sr-only')), 'وهو لقارئ الشاشة، فالترويسة سطر واحد');
  }
  for (const m of ['lead', 'ops']) {
    await setMode(page, m);
    for (const h of ['#home', '#today', '#councils', '#councils?gv=councils']) { await gotoHash(page, h); await noHScroll(`${m} ${h}`); }
  }
  if (errs.length) fail(`أخطاء JavaScript: ${errs.join(' | ').slice(0, 400)}`);
  await ctx.close();

  console.log(`${TAG} (7) الوضع لا يمنح صلاحية: المشاهد بالتنقل نفسه في الوضعين وبلا أفعال في التشغيل أيضاً`);
  const v = await boot(browser, vp, { role: 'viewer', all_councils: true, rows: [], views: ['councils', 'tree'] });
  if (!v.booted) { fail('المشاهد: لم يقلع'); await v.ctx.close(); return; }
  await setMode(v.page, 'lead');
  const vl = await navSig(v.page);
  await setMode(v.page, 'ops');
  const vo = await navSig(v.page);
  check(vl === vo, 'المشاهد: التنقل متطابق في الوضعين', `${vl} ≠ ${vo}`);
  check(!/\|#board/.test(vo) && !/workbench/.test(vo), 'المشاهد: لا وجهة محجوبة في أي وضع', vo);
  check(!/\|#roadmap/.test(vo) === !/\|#roadmap/.test(vl), 'المشاهد: الخطة بالصلاحية نفسها في الوضعين');
  await gotoHash(v.page, '#board');
  check(await v.page.locator('.bd-kpi').count() === 0, 'المشاهد: #board محجوب في التشغيل كما في القيادة', await hashNow(v.page));
  if (v.errs.length) fail(`أخطاء JavaScript (المشاهد): ${v.errs.join(' | ').slice(0, 400)}`);
  await v.ctx.close();
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    try { await run(browser, vp); } catch (e) { fail(`استثناء ${String(e.message).slice(0, 300)}`); }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الهيكل الواحد (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «هيكل واحد للوضعين» سليم.');
