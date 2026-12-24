/**
 * tests/e2e/merge-duplicates.e2e.mjs (S5 «دمج المكرر»): «الكيانات» بصف لكل كيان بترتيبه و«بلا كيان» آخراً (كانت في #home)،
 *  «الملخص» يبقى #home داخل الكيان، المسارات القديمة تُحوَّل بمعاملاتها ومستواها (replaceState)، أوضاع الخريطة الثلاثة
 *  في الخريطة يبقى في الرابط، روابط الإدارة العميقة تفتح تبويبها ومرساتها، 390px بلا تمرير أفقي، وaxe.
 *   node tests/e2e/merge-duplicates.e2e.mjs
 */
import { createRequire } from 'node:module';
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
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true, created_by_org_id: 'org_r' }, { id: 'org_r', name_ar: 'رواد', kind: 'company', sort_order: 2, is_active: true }],
  councils: [
    { id: 'council_a', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m', kind: 'exec', seat_count: 1 },
    { id: 'council_b', name_ar: 'مجلس تأسيس رواد', icon: '🏛', color: '#8B6914', sort_order: 20, is_active: true, status: 'active', org_id: 'org_r', kind: 'founding' },
    { id: 'council_x', name_ar: 'مجلس بلا كيان', icon: '🏛', color: '#8B6914', sort_order: 30, is_active: true, status: 'active' }],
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
let AXE_PATH = '';
try { AXE_PATH = createRequire(import.meta.url).resolve('axe-core/axe.min.js', { paths: [ROOT, process.cwd()] }); } catch {}

async function ma(page) {
  console.log(`${TAG} (a) «الكيانات»: صف لكل كيان بترتيبه و«بلا كيان» آخراً، و«الملخص» يحيل إليها`);
  await gotoHash(page, '#home?f_o=');
  await page.waitForSelector('[data-home-entities]', { timeout: 5000 }).catch(() => {});
  check(await page.locator('[data-entity], .hm-card').count() === 0, '«الملخص» بلا بطاقات كيانات مكررة');
  await page.locator('[data-home-entities]').click(); await page.waitForTimeout(600);
  check(/^#councils\?f_o=$/.test(await hash(page)), 'ورابط واحد «الكيانات ←»', await hash(page));
  const ids = await page.$$eval('[data-entity]', xs => xs.map(x => x.dataset.entity));
  check(ids[0] === 'org_m' && ids[1] === 'org_r' && ids.length === 3 && ids[2] !== 'org_m' && ids[2] !== 'org_r', 'الترتيب: منظومة ثم رواد ثم «بلا كيان»', ids.join(','));
  const last = page.locator('[data-entity]').last();
  check(/بلا كيان/.test(await last.innerText()), '«بلا كيان» آخراً');
  check(await last.locator('a[data-eg-move]').getAttribute('href') === '#build?at=setup', 'رابط المالك إلى بطاقة الإعداد (R5: #build)');
  const row = page.locator('[data-entity="org_m"]'), m = await row.innerText();
  check(/نمو/.test(m) && await row.locator('[data-shared="1"]').count() === 1 && await row.locator('[data-brands]').count() === 1 && await row.locator('.eb-seats, [data-complete]').count() > 0, 'محتوى الصف: المقاعد والنوع والبراندات والمشترك', m.replace(/\s+/g, ' ').slice(0, 200));
  check(!/(ر\.س|ريال|SAR|﷼)/.test(await page.locator('#app-root').innerText()), 'بلا مبالغ');
  /* البراند باسمه و«أنشأه» في صفحة الكيان */
  if (await row.locator('[data-brands]').isVisible()) { await row.locator('[data-brands]').click(); await page.waitForTimeout(600); }
  else await gotoHash(page, '#org?o=org_m&f_o=org_m&tab=brands');   /* على الهاتف: البراندات في صفحة الكيان وحدها */
  check(/براند أ/.test(await page.locator('[data-og-body]').innerText()), 'رقم البراندات يفتح براندات الكيان بأسمائها', await hash(page));
  await gotoHash(page, '#org?o=org_m&f_o=org_m');
  check(/أنشأه: رواد/.test(await page.locator('[data-og-about]').textContent()), '«🌱 أنشأه: رواد» في نظرة الكيان');
  await page.locator('.main-nav [data-nav="overview"]').first().click().catch(() => {}); await page.waitForTimeout(600);
}

async function mb(page) {
  console.log(`${TAG} (b) «الملخص» داخل كيان: صفحته نفسها بمستوى الكيان`);
  await gotoHash(page, '#home?f_o=org_m');
  const h = await hash(page);
  check(/^#home\?/.test(h) && /f_o=org_m/.test(h), '#home بمستوى كيان يبقى «الملخص»', h);
  await gotoHash(page, '#board?f_o=org_m');
  await page.locator('.main-nav [data-nav="overview"]').first().click().catch(() => {}); await page.waitForTimeout(600);
  check(/^#home\?f_o=org_m/.test(await hash(page)), 'تبويب «الملخص» داخل الكيان ← #home بمستواه', await hash(page));
  await gotoHash(page, '#home?f_o=');
}

async function mc(page) {
  console.log(`${TAG} (c) المسارات القديمة تُحوَّل بمعاملاتها ومستواها`);
  const cases = [
    ['#tree?mode=big&f_o=org_m&hb=br1', /^#org\?.*tab=tree/, ['f_o=org_m', 'hb=br1']],
    ['#tree?f_o=org_m', /^#org\?.*tab=tree/, ['f_o=org_m']],
    ['#map?mt=tree&f_o=', /^#councils\?.*gv=tree/, ['f_o=']],
    ['#board?v=xmatrix&f_o=', /^#councils\?.*gv=pf/, ['f_o=']],
    ['#board?g=ckind&f_o=', /^#councils\?.*gv=councils/, ['f_o=']],
    ['#lenses?lv=org&f_o=', /^#home/, ['f_o=']]
  ];
  for (const [from, re, keep] of cases) {
    const len = await page.evaluate(() => history.length);
    await gotoHash(page, from);
    const h = await hash(page);
    check(re.test(h) && keep.every(k => h.includes(k)), `${from} ← ${h}`);
    check(await page.evaluate(() => history.length) <= len + 1, `${from}: replaceState بلا خطوة إضافية`);
  }
  await gotoHash(page, '#board?f_o=');
  check(!(await page.locator('[data-v="xmatrix"]').count()) && await page.locator('a[data-compare-link]').count() === 1, '«الأعمال»: «كل المحافظ» رابط إلى الصفحة المعتمدة');
  await gotoHash(page, '#map?f_o=');
  const sub = await page.$$eval('#section-tabs a, #tools-pop a, #acct-pop a', xs => xs.map(a => a.getAttribute('href') || ''));
  check(!sub.some(h => /#tree/.test(h)), 'الشريط والأدوات بلا «الشجرة الكبرى» المكررة', sub.join(' '));
}

async function md(page) {
  console.log(`${TAG} (d) الخريطة: أوضاعها الثلاثة في الرابط`);
  await gotoHash(page, '#map?f_o=');
  await page.waitForSelector('.mp-mt', { timeout: 5000 }).catch(() => {});
  /* T4: «الشجرة كاملة» خرجت من الخريطة إلى زر «الشجرة» في «الكيانات» (تفصيلها في governance-tree.e2e.mjs) */
  await page.locator('.mp-tv [data-tv="all"]').click(); await page.waitForSelector('[data-tree] [role="tree"]', { timeout: 6000 }).catch(() => {});
  check(/^#councils\?gv=tree/.test(await hash(page)) && await page.locator('[data-tree] [role="tree"]').count() === 1, '«الشجرة كاملة» تفتح الشجرة في «الكيانات»', await hash(page));
  await reload(page);
  check(/gv=tree/.test(await hash(page)) && await page.locator('[data-tree] [role="tree"]').count() === 1, 'تبقى بعد التحميل');
  await gotoHash(page, '#map?mt=rel&f_o='); await page.locator('.mp-mt [data-mt="tree"]').click(); await page.waitForTimeout(700);
  check(/gv=tree/.test(await hash(page)), '«شجرة» من وضع آخر كذلك', await hash(page));
  await gotoHash(page, '#map?f_o=');
  /* T5: ثلاثة أوضاع بأسماء مميزة (لا «شبكة» مكررة)، و«حول عنصر» عرض داخل «شجرة» */
  const names = await page.locator('.mp-mt [data-mt]').allInnerTexts();
  check(names.length === 3 && new Set(names.map(t => t.trim())).size === 3 && await page.locator('.mp-mt [data-mt="net"]').count() === 0, 'ثلاثة أوضاع بأسماء مميزة', names.join(' | '));
  await page.locator('.mp-tv [data-tv="focus"]').click(); await page.waitForTimeout(700);
  check(/^#map/.test(await hash(page)) && await page.locator('.mp-hero').count() === 1, '«حول عنصر» في الخريطة');
  check(await page.locator('.mp-mt [data-mt="tree"][aria-current="true"]').count() === 1, '«حول عنصر» عرض داخل وضع «شجرة»');
}

async function me(page) {
  console.log(`${TAG} (e) روابط الإدارة العميقة`);
  await gotoHash(page, '#admin?tab=structure&at=setup');
  await page.locator('#adm-setup').first().waitFor({state:'visible',timeout:12000});
  await page.waitForTimeout(800);
  check(await page.locator('.adm-tabs .hub-tab.on[data-tab="structure"]').count() === 1, 'تبويب الهيكل');
  check(await page.evaluate(() => document.activeElement?.id) === 'adm-setup', 'التركيز على بطاقة الإعداد', await page.evaluate(() => document.activeElement?.id || ''));
  for (const t of ['access', 'governance', 'data', 'plan2027']) {
    await gotoHash(page, `#admin?tab=${t}`);
    check(await page.locator(`.adm-tabs .hub-tab.on[data-tab="${t}"]`).count() === 1, `#admin?tab=${t} يفتح تبويبه`);
  }
  await gotoHash(page, '#seats?f_o=');
  check(await page.locator('a[data-people-link]').getAttribute('href') === '#resources?rt=ind', 'المقاعد ← الأفراد مباشرة');
  await gotoHash(page, '#home?f_o=');
}

async function mg(page) {
  console.log(`${TAG} (g) المراجعة: الصلاحيات و«at» مرة واحدة والمستوى في الشجرة`);
  /* at تُزال من الرابط بعد أول تركيز */
  await gotoHash(page, '#admin?tab=structure&at=setup'); await page.waitForTimeout(800);
  check(!/at=setup/.test(await hash(page)), 'at مرة واحدة: أُزيلت من الرابط', await hash(page));
  /* «بلا كيان» بلا رابط مقاعد يعرض كل المجالس */
  await gotoHash(page, '#home?f_o=');
  check(await page.locator('.hm-noorg a[data-seats-link]').count() === 0, '«بلا كيان» بلا رابط المقاعد');
  /* T4: العنصر المفتوح (key) يصير at فتنزل الشجرة إليه، والإبراز يبقى ويُلغى */
  await gotoHash(page, '#map?mt=tree&f_o=&key=council%3Acouncil_a&hb=br1');
  await page.waitForSelector('[data-hb-off]', { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(300);
  check(/at=council:council_a/.test(decodeURIComponent(await hash(page))) && await page.evaluate(() => document.activeElement?.dataset?.gt) === 'cn:council_a', 'key ← at: التركيز على العنصر', await hash(page));
  await page.locator('[data-hb-off]').click(); await page.waitForTimeout(300);
  check(!/hb=/.test(await hash(page)) && /f_o=/.test(await hash(page)), 'إلغاء الإبراز يبقي f_o', await hash(page));
  /* حساب محلي محصور بالمحافظ (بلا «الشجرة») */
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', views: ['portfolios'] })));
  await reload(page);
  await gotoHash(page, '#tree?mode=big&f_o=');
  const h = await hash(page);
  check(/^#map/.test(h) && !/mt=tree/.test(h), 'بلا «الشجرة»: #tree ← الخريطة حول عنصر', h);
  /* T5: زر «شجرة» يفتح «حول عنصر» وحده؛ لا «الشجرة كاملة» ولا رابط إليها */
  check(await page.locator('[data-tree]').count() === 0 && await page.locator('.mp-tv [data-tv="all"]').count() === 0
    && await page.locator('a[href*="mt=tree"], a[href*="gv=tree"], a[href*="tab=tree"]').count() === 0 && await page.locator('.mp-mt [data-mt="graph"]').count() === 1, 'لا شجرة كاملة ولا رابط إليها (وتبقى «شبكة الكيانات»)');
  await gotoHash(page, '#map?mt=tree&f_o=');
  check(/^#map/.test(await hash(page)) && !/mt=tree/.test(await hash(page)), '#map?mt=tree مباشرة يُعاد إلى «حول عنصر»', await hash(page));
  /* حساب بلا هيكل ولا محافظ: #home و#lenses محجوبان */
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', views: ['workbench'] })));
  await reload(page);
  for (const r of ['#home?f_o=', '#lenses?lv=pf&f_o=']) {
    await gotoHash(page, r);
    check(!/^#(home|lenses)/.test(await hash(page)) && await page.locator('[data-home-page], .ln-page').count() === 0, `محجوب بلا هيكل: ${r}`, await hash(page));
  }
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await reload(page);
}

async function mf(page) {
  console.log(`${TAG} (f) بلا تمرير أفقي وإتاحة`);
  for (const h of ['#home?f_o=', '#map?mt=tree&f_o=', '#map?f_o=', '#lenses?lv=pf&f_o=', '#lenses?lv=council&f_o=']) {
    await gotoHash(page, h);
    check(await overflow(page) <= 1, `لا تمرير أفقي ${h}`);
    if (AXE_PATH) {
      if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE_PATH });
      const r = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }));
      const v = r.violations.flatMap(x => x.nodes.map(n => `${x.id} @ ${n.target.join(' ')}`));
      check(!v.length, `axe ${h}`, v.slice(0, 4).join(' | '));
    }
  }
}

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(600); }
async function closeAll(page) { for (let i = 0; i < 4; i++) { if (!(await page.locator('.modal[data-open="true"]').count())) return; await page.locator('#modal-cancel').click(); await page.waitForTimeout(250); } }
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_md')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded_md', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [ma, mb, mc, md, me, mf, mg]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص دمج المكرر (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص دمج المكرر سليم.');
