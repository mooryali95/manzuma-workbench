/**
 * tests/e2e/journey.e2e.mjs  (N4 «شريط الرحلة»)
 *  (1) صفحة المنتج: 🎙 ورشة ← ⚖ قرار المجلس (2) ← 💡 منتج ← 📋 مهام (1/2) ← 🎓 كيان، بالترتيب والأعداد والروابط، وnav بعنوان.
 *  (2) الوراثة: عمل تحت المنتج بلا ورشة يُظهر ورشة المنتج «(من المنتج)»؛ وبيت الكيان المتخرّج بخط الرحلة نفسه.
 *  (3) الخطوات الناقصة مخفية: عمل مستقل بلا بيانات بلا شريط، والعمل المنجز ينتهي بـ✅ الإنجاز.
 *  (4) «📥 الوارد من MI» في قسم «الورش» (#workshops?sub=mi) والرابطان القديمان يُحوَّلان إليه.
 *  (5) 390px: الشريط يلتف بلا تمرير أفقي، ولا أخطاء JavaScript.
 *   node tests/e2e/journey.e2e.mjs   (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي؛ N4_SHOTS لمجلد اللقطات)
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

const C = (id, name_ar, so, org_id, kind) => ({ id, name_ar, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id, kind });
const T = (id, link_id, done) => ({ id, title: 'مهمة ' + id, link_level: 'item', link_id, done, confidence: 'confirmed', source: 'manual', is_new: false, history: [] });
const FIXTURE = {
  orgs: [{ id: 'o_a', name_ar: 'كيان ألف', kind: 'company', sort_order: 1 },
    { id: 'o_n', name_ar: 'كيان سند', kind: 'company', sort_order: 2, created_by_org_id: 'o_a', born_from_item_id: 'pr_s', born_relation: 'born_from', born_at: '2026-12-01' }],
  councils: [C('c_a', 'مجلس ألف التنفيذي', 1, 'o_a', 'exec')],
  portfolios: [{ id: 'pf_ag', key: 'growth', kind: 'growth', name_ar: 'محفظة نمو ألف', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'c_a' }],
  concepts: [{ id: 'k_a', name: 'خط ألف', entity_type: 'مفهوم', portfolio_id: 'pf_ag', council_id: 'c_a', is_active: true }],
  workshops: [{ id: 'w_1', title: 'ورشة الإطلاق', held_on: '2026-09-10', status: 'done', cards: [], files: [] }],
  decisions: [{ id: 'd_1', item_id: 'pr_s', question: 'هل نطلق؟', verdict: 'approved', decided_at: '2026-10-01' },
    { id: 'd_2', item_id: 'pr_s', question: 'هل نخرّجه؟', verdict: 'approved', decided_at: '2026-11-20' }],
  products: [{ id: 'pr_s', name: 'منصة سند', entity_type: 'منتج', parent_id: 'k_a', is_active: true, workshop_id: 'w_1', graduated_to_org_id: 'o_n' }],
  initiatives: [{ id: 'i_kid', name: 'مبادرة سند', entity_type: 'مبادرة', parent_item_id: 'pr_s', is_active: true }],
  projects: [{ id: 'p_bare', name: 'مشروع مستقل', entity_type: 'مشروع', parent_id: 'k_a', is_active: true },
    { id: 'p_done', name: 'مشروع منجز', entity_type: 'مشروع', parent_id: 'k_a', is_active: true, done_at: '2026-10-15', workshop_id: 'w_1' }],
  tasks: [T('t_1', 'pr_s', true), T('t_2', 'pr_s', false), T('t_3', 'i_kid', false)],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  mi_feed: [{ id: 'mi_1', title: 'اجتماع الإطلاق', started_at: '2026-12-01T09:00:00Z', duration_min: 30, has_summary: true, summary: 'ملخص' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(800); }
const S = (page, fn, arg) => page.evaluate(fn, arg);
const noHScroll = (page) => S(page, () => document.documentElement.scrollWidth <= window.innerWidth + 1);
const SHOTS = process.env.N4_SHOTS || '';
const strip = (page) => S(page, () => [...document.querySelectorAll('[data-journey] [data-j]')].map(li => {
  const a = li.querySelector('a');
  return { k: li.dataset.j, t: a.textContent.replace(/\s+/g, ' ').trim(), h: a.getAttribute('href'), inh: li.hasAttribute('data-inherited'), cur: a.getAttribute('aria-current') };
}));

async function s1(page) {
  console.log(`${TAG} (1) صفحة المنتج: السلسلة كاملة`);
  await gotoHash(page, '#item?id=pr_s');
  const nav = page.locator('nav.jr-strip[data-journey]');
  check(await nav.count() === 1 && (await nav.getAttribute('aria-label')) === 'رحلة المنتج', 'nav بعنوان «رحلة المنتج»');
  const j = await strip(page);
  check(j.map(x => x.k).join(',') === 'workshop,decisions,product,tasks,org', 'الترتيب 🎙 ⚖ 💡 📋 🎓', j.map(x => x.k).join(','));
  check(/ورشة «ورشة الإطلاق»/.test(j[0]?.t) && /2026/.test(j[0]?.t) && /هـ/.test(j[0]?.t) && j[0]?.h === '#workshops?id=w_1', 'الورشة بعنوانها والتاريخين ورابطها', short(JSON.stringify(j[0])));
  check(/قرار المجلس \(2\)/.test(j[1]?.t) && j[1]?.h === '#item?id=pr_s&tab=decisions', 'قرار المجلس (2) برابط القرارات');
  check(j[2]?.cur === 'page', 'المنتج هو الصفحة الحالية');
  check(/مهام \(1\/2\)/.test(j[3]?.t) && j[3]?.h === '#tasks?node=item%3Apr_s&scope=self', 'مهام (1/2) برابط المهام المحصورة');
  check(/كيان «كيان سند»/.test(j[4]?.t) && j[4]?.h === '#org?o=o_n&f_o=o_n', '🎓 كيان «كيان سند»');
  const focusable = await S(page, () => [...document.querySelectorAll('[data-journey] a')].every(a => a.tabIndex >= 0));
  check(focusable, 'كل الخطوات روابط قابلة للتركيز');
  await page.locator('[data-journey] [data-j="tasks"] a').click(); await page.waitForTimeout(700);
  /* R5: في «التشغيل» #tasks قسم «مهامي» في المكتب بمعاملاته (#today?dk=tasks&node=…) */
  check(/^#(tasks\?|today\?dk=tasks&)node=item/.test(await S(page, () => location.hash)), 'النقر على المهام يفتح قائمة المهام المحصورة', await S(page, () => location.hash));
  await gotoHash(page, '#item?id=pr_s');
  await page.locator('[data-journey] [data-j="org"] a').click(); await page.waitForTimeout(800);
  const oh = await S(page, () => location.hash);
  check(/^#org\?(.*&)?o=o_n/.test(oh) || await page.locator('.og-page[data-org="o_n"]').count() === 1, 'النقر على الكيان يفتح بيته', oh);
}
async function s2(page) {
  console.log(`${TAG} (2) الوراثة وبيت الكيان`);
  await gotoHash(page, '#item?id=i_kid');
  const j = await strip(page);
  check(j.map(x => x.k).join(',') === 'workshop,product,tasks,org', 'عمل تحت المنتج: 🎙 💡 📋 🎓', j.map(x => x.k).join(','));
  check(j[0]?.inh && /من المنتج/.test(j[0]?.t) && j[0]?.h === '#workshops?id=w_1', 'الورشة موروثة من المنتج', short(JSON.stringify(j[0])));
  check(/مهام \(0\/1\)/.test(j[2]?.t), 'مهام العمل نفسه (0/1)');
  await gotoHash(page, '#org?o=o_n');
  const o = await strip(page);
  check(await page.locator('[data-born] nav[aria-label="رحلة الكيان"]').count() === 1, 'بيت الكيان بخط الرحلة الموحّد');
  check(o.map(x => x.k).join(',') === 'workshop,decisions,product,org' && o[3]?.cur === 'page', 'الكيان: 🎙 ⚖ 💡 🎓 (الحالي)', o.map(x => x.k).join(','));
  check(await page.locator('.og-journey').count() === 0, 'لا خط رحلة قديم مكرر');
}
async function s3(page) {
  console.log(`${TAG} (3) الخطوات الناقصة مخفية`);
  await gotoHash(page, '#item?id=p_bare');
  await page.waitForSelector('.it-hero', { timeout: 5000 });
  check(await page.locator('[data-journey]').count() === 0, 'عمل بلا بيانات بلا شريط');
  await gotoHash(page, '#item?id=p_done');
  const j = await strip(page);
  check(j.map(x => x.k).join(',') === 'workshop,done' && /الإنجاز/.test(j[1]?.t), 'المنجز: 🎙 ← ✅ الإنجاز', j.map(x => x.k).join(','));
}
async function s4(page) {
  console.log(`${TAG} (4) «الوارد من MI» في «الورش»`);
  await gotoHash(page, '#workshops');
  const tab = page.locator('.ws-tabs [data-tab="mi"]');
  check(await tab.count() === 1, 'تبويب «📥 الوارد من MI» في الورش');
  await tab.click(); await page.waitForTimeout(1200);
  check((await S(page, () => location.hash)).startsWith('#workshops?sub=mi'), 'الرابط #workshops?sub=mi');
  await page.waitForSelector('[data-mi-card="mi_1"]', { timeout: 6000 }).catch(() => {});
  check(await page.locator('[data-mi-card="mi_1"]').count() === 1, 'الاجتماع ظاهر بعد المزامنة');
  for (const old of ['#archive?sub=mi', '#admin?tab=archive&sub=mi&mq=x']) {
    await gotoHash(page, old); await page.waitForTimeout(500);
    const h = await S(page, () => decodeURIComponent(location.hash));
    check(h.startsWith('#workshops?sub=mi') && await page.locator('.ws-tabs [data-tab="mi"][aria-selected="true"]').count() === 1, `الرابط القديم ${old} يُحوَّل`, h);
  }
  await gotoHash(page, '#admin?tab=archive');
  check(await page.locator('.ar-tabs [data-tab="mi"]').count() === 0, 'لا تبويب MI في الأرشيف');
  await gotoHash(page, '#workshops');
  check(await page.locator('[data-ws="new"]').count() === 1, 'العودة إلى قائمة الورش');
}
async function s5(page) {
  console.log(`${TAG} (5) 390px`);
  for (const h of ['#item?id=pr_s', '#item?id=i_kid', '#org?o=o_n', '#workshops?sub=mi']) {
    await gotoHash(page, h);
    check(await noHScroll(page), `لا تمرير أفقي ${h}`);
  }
  await gotoHash(page, '#item?id=pr_s');
  const inside = await S(page, () => { const n = document.querySelector('[data-journey]'); const r = n?.getBoundingClientRect(); return !!r && r.left >= -1 && r.right <= window.innerWidth + 1; });
  check(inside, 'الشريط داخل عرض الشاشة (يلتف)');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}]`;
    console.log(`\n${TAG} ─────────`);
    const ctx = await browser.newContext({ viewport: vp, locale: 'ar', deviceScaleFactor: 2 });
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#item?id=pr_s`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [s1, s5] : [s1, s2, s3, s4];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (SHOTS) { await gotoHash(page, '#item?id=pr_s'); await page.screenshot({ path: `${SHOTS}/n4-work-${vp.width}.png`, fullPage: false }); }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص شريط الرحلة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص شريط الرحلة سليم.');
