/**
 * tests/e2e/relations.e2e.mjs (S-3 «خريطة العلاقات»): الأعمدة بالكيانات، المشترك فقط افتراضياً، الخطوط بأدوارها (الموطن متصل)،
 * الإضاءة والملخّص وEsc، المكان يُضيء ما يدخل إليه، الفلاتر في الرابط (rl_o/rl_r/rl_a/rl_q) وبقاؤها، الشجرة بشارة «من» والطيّ المحفوظ،
 * «＋ ربط» من الملخّص؛ 1280 و390 (بلا خطوط، بالشارات).
 *   node tests/e2e/relations.e2e.mjs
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



/* ثلاثة كيانات: «بناء الأهلية» يعيش في نمو منظومة، ويؤسس لأمناء CMO، ويخدم تأسيس نهر؛ و«مشروع نهر» يعتمد عليه؛ و«وحيدة» بلا روابط */
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_n', name_ar: 'نهر', kind: 'company', sort_order: 2, is_active: true },
    { id: 'org_c', name_ar: 'CMO', kind: 'company', sort_order: 3, is_active: true }],
  councils: [
    { id: 'council_m', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m' },
    { id: 'council_n', name_ar: 'المجلس التأسيسي لنهر', icon: '🏛', color: '#8B6914', sort_order: 20, is_active: true, status: 'active', org_id: 'org_n' },
    { id: 'council_c', name_ar: 'مجلس أمناء CMO', icon: '🏛', color: '#8B6914', sort_order: 30, is_active: true, status: 'active', org_id: 'org_c' }],
  portfolios: [
    { id: 'pf_m', key: 'm', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_m' },
    { id: 'pf_n', key: 'n', name_ar: 'محفظة تأسيس نهر', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 20, council_id: 'council_n' },
    { id: 'pf_c', key: 'c', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 30, council_id: 'council_c' }],
  concepts: [
    { id: 'dl_m', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'council_m', is_active: true, is_default_line: true },
    { id: 'dl_n', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_n', council_id: 'council_n', is_active: true, is_default_line: true },
    { id: 'dl_c', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_c', council_id: 'council_c', is_active: true, is_default_line: true }],
  products: [],
  initiatives: [
    { id: 'i_ah', name: 'بناء الأهلية', entity_type: 'مبادرة', parent_id: 'dl_m', portfolio_override_id: 'pf_m', is_active: true, status: 'active' },
    { id: 'i_solo', name: 'مبادرة وحيدة', entity_type: 'مبادرة', parent_id: 'dl_m', portfolio_override_id: 'pf_m', is_active: true, status: 'active' }],
  projects: [{ id: 'j_n', name: 'مشروع نهر', entity_type: 'مشروع', parent_id: 'dl_n', portfolio_override_id: 'pf_n', is_active: true, status: 'active' },
    { id: 'j_c', name: 'مقر الأمناء', entity_type: 'مشروع', parent_id: 'dl_c', portfolio_override_id: 'pf_c', is_active: true, status: 'active' }],
  entities: [], tasks: [], decisions: [],
  item_links: [
    { id: 'l1', item_id: 'i_ah', target_kind: 'council', target_id: 'council_c', target_council_id: 'council_c', role: 'founds' },
    { id: 'l2', item_id: 'i_ah', target_kind: 'portfolio', target_id: 'pf_n', target_council_id: 'council_n', role: 'serves' },
    { id: 'l3', item_id: 'j_n', target_kind: 'item', target_id: 'i_ah', target_council_id: 'council_m', role: 'depends' }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const J = (x) => JSON.stringify(x);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(400); }
async function closeAll(page) { for (let i = 0; i < 3; i++) { if (!(await page.locator('.os-sheet, .modal[data-open="true"]').count())) return; await page.keyboard.press('Escape'); await page.waitForTimeout(200); } }
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const loc = (page) => page.evaluate(() => decodeURIComponent(location.hash));
async function confirmModal(page) { await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(500); }
async function confirmDiffDlg(page) { await page.waitForSelector('[data-imp="diff"]', { timeout: 5000 }); await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(700); }


const narrow = (page) => page.evaluate(() => matchMedia('(max-width: 700px)').matches);
const works = (page) => page.locator('.rl-work').evaluateAll(els => els.map(e => e.querySelector('.rl-wn').textContent.trim()));
const edges = (page) => page.locator('.rl-e').evaluateAll(els => els.map(e => e.dataset.ew + ':' + e.dataset.type).sort());
const summary = (page) => page.locator('[data-summary]').innerText().then(t => t.replace(/\s+/g, ' ').trim()).catch(() => '');

async function sa(page) {
  console.log(`${TAG} (a) الأعمدة والأعمال المشتركة والخطوط`);
  await gotoHash(page, '#relations');
  await page.waitForSelector('.rl-net', { timeout: 6000 });
  const cols = await page.locator('.rl-col-h').allInnerTexts();
  check(J(cols.map(s => s.trim())) === J(['منظومة', 'نهر', 'CMO']), 'ثلاثة أعمدة بالكيانات', J(cols));
  check(J(await works(page)) === J(['بناء الأهلية', 'مشروع نهر']), 'المشترك فقط افتراضياً', J(await works(page)));
  check(/2\s*عملاً مشتركاً/.test(await page.locator('[data-stats]').innerText()), 'العدّ في الرأس');
  /* T5: «خريطة العلاقات» وضع في «الخريطة»: #relations ← #map?mt=rel، والوضع نشط وتبويب «الخريطة» نشط */
  check((await loc(page)).startsWith('#map?mt=rel'), '#relations ← #map?mt=rel', await loc(page));
  check(await page.locator('.mp-mt [data-mt="rel"][aria-current="true"]').count() === 1 && /خريطة العلاقات/.test(await page.locator('.mp-mt [data-mt="rel"]').innerText()), 'الوضع «خريطة العلاقات» نشط');
  check(await page.locator('#tools-pop [data-optool="map"]').count() === 1 && await page.locator('.main-nav .nav-link.active[data-nav="councils"]').count() === 1, '«الخريطة» بند في ⚙، وتبويبها «الكيانات»');
  if (await narrow(page)) {
    check((await page.locator('.rl-e').count()) === 0, 'لا خطوط على الجوال');
    check(/يؤسس لـ/.test(await page.locator('.rl-work', { hasText: 'بناء الأهلية' }).innerText()), 'شارات الأدوار بدل الخطوط');
  } else {
    check(J(await edges(page)) === J(['i_ah:founds', 'i_ah:home', 'i_ah:serves', 'j_n:depends', 'j_n:home']), 'الخطوط: الموطن وكل رابط بدوره', J(await edges(page)));
    const dash = await page.locator('.rl-e[data-type="founds"]').evaluate(e => getComputedStyle(e).strokeDasharray);
    const solid = await page.locator('.rl-e[data-type="home"]').first().evaluate(e => getComputedStyle(e).strokeDasharray);
    check(dash !== 'none' && solid === 'none', 'الموطن متصل والرابط متقطع', dash + ' / ' + solid);
  }
  check(await overflow(page) <= 1, 'بلا تمرير أفقي', String(await overflow(page)));
  if (process.env.RL_SHOT) { await page.locator('.rl-work', { hasText: 'بناء الأهلية' }).click(); await page.waitForTimeout(300); await page.screenshot({ path: process.env.RL_SHOT + '/rl-' + page.viewportSize().width + '.png', fullPage: true }); await page.keyboard.press('Escape'); }
}

async function sb(page) {
  console.log(`${TAG} (b) الإضاءة والملخّص وEsc`);
  await page.locator('.rl-work', { hasText: 'بناء الأهلية' }).click();
  await page.waitForTimeout(250);
  const s = await summary(page);
  check(/📍 يعيش في: محفظة النمو · المجلس التنفيذي · منظومة/.test(s) && /يؤسس لـ: مجلس أمناء CMO · CMO/.test(s) && /يخدم: محفظة تأسيس نهر/.test(s), 'سطر الملخّص', s);
  const hl = await page.locator('.rl-place.is-hl').evaluateAll(els => els.map(e => e.dataset.place).sort());
  check(J(hl) === J(['council:council_c', 'portfolio:pf_m', 'portfolio:pf_n']), 'تُضاء أماكنه الثلاثة', J(hl));
  check(await page.locator('#app-root').evaluate(r => r.classList.contains('rl-focus')) && (await page.locator('.rl-work.is-hl').count()) === 1, 'الباقي خافت');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check(!(await page.locator('#app-root').evaluate(r => r.classList.contains('rl-focus'))) && (await summary(page)) === '', 'Esc يلغي الإضاءة');
  /* مكان: مجلس أمناء CMO يُضيء العمل المرتبط به */
  await page.locator('[data-place="council:council_c"]').click();
  await page.waitForTimeout(200);
  const w = await page.locator('.rl-work.is-hl .rl-wn').allInnerTexts();
  check(J(w) === J(['بناء الأهلية']) && /1 عملاً يدخل إليه/.test(await summary(page)), 'المكان يُضيء ما يدخل إليه', J(w) + ' ' + await summary(page));
  await page.keyboard.press('Escape');
  /* الأسهم بين الأعمال */
  await page.locator('.rl-work').first().focus();
  await page.keyboard.press('End');
  check((await page.evaluate(() => document.activeElement?.dataset.work)) === 'j_n', 'End ينقل التركيز إلى آخر عمل');
}

async function sc(page) {
  console.log(`${TAG} (c) الفلاتر في الرابط وبقاؤها بعد التحميل`);
  await gotoHash(page, '#relations?rl_o=org_c');
  check(/f_o=org_c/.test(await loc(page)) && !/rl_o=/.test(await loc(page)), 'الرابط القديم يختار مستوى الشريط', await loc(page));
  check(J(await works(page)) === J(['بناء الأهلية']), 'الكيان يُبقي ما يمسّه', J(await works(page)));
  check(J((await page.locator('.rl-col-h').allInnerTexts()).map(s => s.trim())) === J(['CMO']), 'عمود الكيان وحده');
  await reload(page);
  await page.waitForSelector('.rl-net', { timeout: 6000 });
  check(!(await page.locator('select[data-f="org"]').count()) && /f_o=org_c/.test(await loc(page)) && J(await works(page)) === J(['بناء الأهلية']), 'الفلتر باقٍ بلا محدد كيان ثانٍ بعد التحميل');
  await page.selectOption('select[data-f="council"]', 'council_c');
  check(/f_o=org_c/.test(await loc(page)) && /rl_c=council_c/.test(await loc(page)), 'فلتر المجلس يضيّق المستوى ويبقيه', await loc(page));
  await page.locator('[data-clear]').click();
  check((await loc(page)) === '#map?mt=rel&f_o=org_c' && await page.locator('.rl-col').count() === 1, 'مسح الفلاتر يحفظ المستوى', await loc(page));
  await gotoHash(page, '#relations?f_o=org_c&rl_o=org_n&rl_c=council_m&rl_p=pf_n&rl_a=1');
  check(!/rl_[ocp]=/.test(await loc(page)) && J(await works(page)) === J(['بناء الأهلية','مقر الأمناء']), 'الرابط المتعارض لا يتجاوز الكيان المختار', await loc(page));
  await gotoHash(page, '#relations?f_o=');
  await page.selectOption('select[data-f="role"]', 'depends');
  await page.waitForTimeout(400);
  check(J(await works(page)) === J(['مشروع نهر']) && /rl_r=depends/.test(await loc(page)), 'فلتر الدور', J(await works(page)));
  await page.selectOption('select[data-f="role"]', '');
  await page.locator('[data-f="all"]').check();
  await page.waitForTimeout(400);
  const all = await works(page);
  check(all.includes('مبادرة وحيدة') && all.includes('مقر الأمناء') && /rl_a=1/.test(await loc(page)), '«إظهار الكل» يضمّ غير المشترك', J(all));
  await page.fill('[data-f="q"]', 'الاهليه');
  await page.waitForTimeout(600);
  check(J(await works(page)) === J(['بناء الأهلية']), 'البحث يتسامح بالهمزة والتاء', J(await works(page)));
  await page.locator('[data-clear]').click();
  await page.waitForTimeout(400);
  check((await loc(page)) === '#map?mt=rel&f_o=' && (await works(page)).length === 2, '«مسح» يعيد الافتراضي', await loc(page));
}

async function sd(page) {
  console.log(`${TAG} (d) الشجرة وشارة «من» والطيّ المحفوظ`);
  await page.locator('[data-view="tree"]').click();
  await page.waitForTimeout(400);
  check(/rl_v=tree/.test(await loc(page)) && (await page.locator('.rl-tree').count()) === 1, 'مفتاح الشجرة في الرابط');
  const cmo = await page.locator('[data-fold="t:council:council_c"]').innerText();
  check(/بناء الأهلية/.test(cmo) && /🔗 من محفظة النمو · المجلس التنفيذي · منظومة/.test(cmo), 'المرتبط في مكانه الآخر بشارة «من»', short(cmo));
  await page.locator('[data-fold="t:org_n"] > summary').click();
  await page.waitForTimeout(200);
  await reload(page);
  await page.waitForSelector('.rl-tree', { timeout: 6000 });
  check(!(await page.locator('[data-fold="t:org_n"]').evaluate(d => d.open)) && await page.locator('[data-fold="t:org_m"]').evaluate(d => d.open), 'الطيّ محفوظ بعد التحميل');
  await page.locator('[data-fold="t:org_n"] > summary').click();
  check(await overflow(page) <= 1, 'الشجرة بلا تمرير أفقي', String(await overflow(page)));
  await page.locator('[data-view="net"]').click();
  await page.waitForTimeout(300);
}

async function se(page) {
  console.log(`${TAG} (e) «＋ ربط» من الملخّص`);
  await page.locator('[data-f="all"]').check();
  await page.waitForTimeout(400);
  await page.locator('.rl-work', { hasText: 'مبادرة وحيدة' }).click();
  await page.locator('[data-sum-link]').click();
  await page.waitForSelector('#lp', { timeout: 4000 });
  await page.fill('#lp-q', 'مجلس أمناء CMO');
  await page.waitForTimeout(300);
  await page.locator('#lp-list .lp-opt', { hasText: 'مجلس أمناء CMO' }).first().click();
  await page.waitForSelector('.modal[data-open="true"] select[data-name="role"]', { timeout: 4000 });
  await page.selectOption('.modal[data-open="true"] select[data-name="role"]', 'shares');
  await confirmModal(page);
  await page.waitForTimeout(500);
  const l = ((await LS(page)).item_links || []).find(x => x.item_id === 'i_solo' && !x.deleted_at);
  check(!!l && l.role === 'shares' && l.target_id === 'council_c', 'أُضيف الرابط', J(l));
  check(/يشارك في/.test(await page.locator('.rl-work', { hasText: 'مبادرة وحيدة' }).innerText().catch(() => '')), 'الصفحة تعرضه بعد الرسم');
  await page.locator('.toast-undo .tu-btn').last().click().catch(() => {});
  await page.waitForTimeout(600);
  await page.locator('[data-clear]').click();
  await page.waitForTimeout(300);
}

async function sf(page) {
  console.log(`${TAG} (f) الصفحة من مفتاح الخريطة، وبلا روابط مفعّلة لا تنكسر`);
  await gotoHash(page, '#map');
  await page.locator('.mp-mt [data-mt="rel"]').click();
  await page.waitForTimeout(500);
  check((await loc(page)).startsWith('#map?mt=rel') && (await page.locator('.rl-net').count()) === 1, 'وضع «خريطة العلاقات» يفتح الصفحة');
  await gotoHash(page, '#today');
  check(!(await page.locator('#app-root').evaluate(r => r.classList.contains('rl-focus'))), 'الإضاءة لا تتسرب إلى صفحة أخرى');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_rl')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* Q2: الفحص يتنقل عبر كل التبويبات (وضع «التشغيل») */
        sessionStorage.setItem('e2e_seeded_rl', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [sa, sb, sc, sd, se, sf]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص خريطة العلاقات (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص خريطة العلاقات سليم.');
