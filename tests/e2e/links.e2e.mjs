/**
 * tests/e2e/links.e2e.mjs (S-2 «الموطن والروابط»): سطر «📍 يعيش في»، «＋ ربط» بدور و«تراجع»، رفض ربط الموطن، المحفظة المرتبطة بشارة 🔗 خارج العدّ،
 * عدّ بطاقة المجلس، «×» و«تراجع» والبقاء بعد التحميل، «＋ إضافة» بخطوة «هل يخدم مكاناً آخر؟»؛ 1280 و390.
 *   node tests/e2e/links.e2e.mjs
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


/* «بناء الأهلية»: موطنه نمو منظومة، ويُربط بمجلس أمناء CMO ومحفظة تأسيسه */
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_c', name_ar: 'CMO', kind: 'company', sort_order: 2, is_active: true }],
  councils: [
    { id: 'council_m', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m' },
    { id: 'council_c', name_ar: 'مجلس أمناء CMO', icon: '🏛', color: '#8B6914', sort_order: 20, is_active: true, status: 'active', org_id: 'org_c' }],
  portfolios: [
    { id: 'pf_m', key: 'm', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_m' },
    { id: 'pf_c', key: 'c', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 20, council_id: 'council_c' }],
  concepts: [
    { id: 'dl_m', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'council_m', is_active: true, is_default_line: true },
    { id: 'dl_c', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_c', council_id: 'council_c', is_active: true, is_default_line: true }],
  products: [],
  initiatives: [{ id: 'i_ah', name: 'بناء الأهلية', entity_type: 'مبادرة', parent_id: 'dl_m', portfolio_override_id: 'pf_m', is_active: true, status: 'active' }],
  projects: [{ id: 'j_c', name: 'مقر الأمناء', entity_type: 'مشروع', parent_id: 'dl_c', portfolio_override_id: 'pf_c', is_active: true, status: 'active' }],
  entities: [], tasks: [], decisions: [], item_links: [],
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

const links = async (page) => ((await LS(page)).item_links || []).filter(l => !l.deleted_at);
const undo = (page) => page.locator('.toast-undo .tu-btn').last().click().then(() => page.waitForTimeout(700));
const homeText = (page) => page.locator('.it-home').innerText().then(t => t.replace(/\s+/g, ' ').trim()).catch(() => '');

/* C3: «＋ ربط» حوار بحث بالاسم ثم زر الدور (الموطن لا يظهر في النتائج) */
async function pickTarget(page, q, role = 'serves') {
  await page.locator('[data-link-add]').click();
  await page.waitForSelector('[data-link-search]', { timeout: 4000 });
  await page.fill('#ls-q', q);
  await page.waitForTimeout(300);
  const opt = page.locator('[data-link-search] .ls-opt', { hasText: q }).first();
  if (!(await opt.count())) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); return false; }
  await opt.click();
  const btn = page.locator(`[data-link-search] [data-ls-role="${role}"]`);
  if (await btn.isDisabled()) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); return false; }
  await btn.click();
  await page.waitForTimeout(500);
  return true;
}

async function sa(page) {
  console.log(`${TAG} (a) «📍 يعيش في» و«＋ ربط» بدور ثم «تراجع»`);
  await gotoHash(page, '#item?id=i_ah');
  check(/📍 يعيش في: محفظة النمو · المجلس التنفيذي/.test(await homeText(page)), 'سطر الموطن', await homeText(page));
  await pickTarget(page, 'مجلس أمناء CMO', 'founds');
  const ls = await links(page);
  check(ls.length === 1 && ls[0].target_kind === 'council' && ls[0].target_id === 'council_c' && ls[0].role === 'founds' && ls[0].target_council_id === 'council_c',
    'رابط «يؤسس لـ» إلى مجلس الأمناء بمجلس الهدف', J(ls));
  check(/🔗 يؤسس لـ: مجلس أمناء CMO/.test(await homeText(page)), 'السطر يعرض الرابط', await homeText(page));
  await undo(page);
  check((await links(page)).length === 0 && !/يؤسس لـ/.test(await homeText(page)), '«تراجع» يفكّ الرابط');
  /* نعيده للمراحل التالية، ونضيف رابط «يخدم» إلى محفظة التأسيس */
  await pickTarget(page, 'مجلس أمناء CMO', 'founds');
  await pickTarget(page, 'محفظة التأسيس');
  check((await links(page)).length === 2, 'رابطان: مجلس ومحفظة');
  /* الموطن لا يُربط، ولا التكرار */
  await pickTarget(page, 'محفظة النمو');
  check((await links(page)).length === 2, 'ربط الموطن مرفوض');
  await closeAll(page);
  check(await overflow(page) <= 1, 'بلا تمرير أفقي', String(await overflow(page)));
}

async function sb(page) {
  console.log(`${TAG} (b) المحفظة المرتبطة تعرضه بشارة 🔗 خارج العدّ`);
  await gotoHash(page, '#portfolio?pf=pf_c');
  await page.waitForSelector('.ph-list', { timeout: 6000 });
  const sec = page.locator('[data-linked]');
  check(await sec.count() === 1, 'قسم «🔗 مرتبطة من أماكن أخرى»');
  const t = short(await sec.innerText(), 300);
  check(/بناء الأهلية/.test(t) && /يخدم/.test(t) && /📍 محفظة النمو/.test(t), 'العمل بدوره وموطنه', t);
  const list = await page.locator('.ph-list').innerText();
  check(!/بناء الأهلية/.test(list) && /مقر الأمناء/.test(list), '«كل الأعمال» لموطنه فقط (لا تكرار في العدّ)', short(list));
  await gotoHash(page, '#portfolio?pf=pf_m');
  await page.waitForSelector('.ph-list', { timeout: 6000 });
  check(await page.locator('[data-linked]').count() === 0 && /بناء الأهلية/.test(await page.locator('.ph-list').innerText()), 'في موطنه كالمعتاد بلا قسم مرتبط');
}

async function sc(page) {
  console.log(`${TAG} (c) بطاقة المجلس تعدّ المرتبط من خارجه`);
  await gotoHash(page, '#councils?gv=councils&f_o=');
  await page.waitForSelector('.cn-card', { timeout: 6000 });
  const n = await page.locator('.cn-card[data-enter="council_c"] [data-linked-n]').getAttribute('data-linked-n').catch(() => null);
  check(n === '1', 'مجلس الأمناء: عمل مرتبط واحد (رابطاه يجتمعان)', String(n));
  check(await page.locator('.cn-card[data-enter="council_m"] [data-linked-n]').count() === 0, 'مجلس الموطن بلا عدّ مرتبط');
}

async function sd(page) {
  console.log(`${TAG} (d) «×» يفكّ رابطاً و«تراجع» يعيده`);
  await gotoHash(page, '#item?id=i_ah');
  await page.locator('.it-home [data-unlink]').first().click();
  await page.waitForTimeout(600);
  check((await links(page)).length === 1, 'فُكّ رابط واحد (حذف ناعم)');
  await undo(page);
  check((await links(page)).length === 2, '«تراجع» يعيده');
  await reload(page);
  check(/يؤسس لـ: مجلس أمناء CMO/.test(await homeText(page)) && /يخدم: محفظة التأسيس/.test(await homeText(page)), 'باقٍ بعد إعادة التحميل', await homeText(page));
}

async function se(page) {
  console.log(`${TAG} (e) «＋ إضافة» بخطوة «هل يخدم مكاناً آخر؟»`);
  await gotoHash(page, '#today');
  await page.locator('#btn-new').click();
  await page.waitForSelector('.qc-card[data-level="initiative"]', { timeout: 4000 });
  await page.locator('.qc-card[data-level="initiative"]').click();
  await page.waitForSelector('.modal[data-open="true"] select[data-name="_pf"]', { timeout: 4000 });
  await page.selectOption('.modal[data-open="true"] select[data-name="_pf"]', 'pf_m');
  await page.fill('.modal[data-open="true"] [data-name="name"]', 'أيتام كوسوفو');
  check(await page.locator('.modal[data-open="true"] select[data-name="_link_to"]').count() === 1, 'خطوة الرابط في النموذج');
  await page.selectOption('.modal[data-open="true"] select[data-name="_link_to"]', 'council:council_c');
  await page.selectOption('.modal[data-open="true"] select[data-name="_link_role"]', 'shares');
  await confirmModal(page);
  await page.waitForTimeout(600);
  const s = await LS(page);
  const w = (s.initiatives || []).find(i => i.name === 'أيتام كوسوفو');
  const l = (s.item_links || []).find(x => w && x.item_id === String(w.id) && !x.deleted_at);
  check(!!w && !!l && l.target_id === 'council_c' && l.role === 'shares', 'أُنشئ العمل في موطنه ومعه الرابط', J(l));
  check(/أيتام كوسوفو/.test(await page.locator('.it-title').innerText().catch(() => '')) && /يشارك في: مجلس أمناء CMO/.test(await homeText(page)), 'فُتحت صفحته بالسطر', await homeText(page));
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_lk')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* L4: «＋ إضافة» و«مشاريعي» في «التشغيل» */
        sessionStorage.setItem('e2e_seeded_lk', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [sa, sb, sc, sd, se]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الروابط (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الموطن والروابط سليم.');
