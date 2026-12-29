/**
 * tests/e2e/seats.e2e.mjs (U3 «مقاعد المجلس»): النظرة العامة بالأقواس والحكم، تفاصيل المجلس، اشغل بفرد خارجي جديد، دعوة ثم تثبيت،
 *  التراجع، التفريغ، عدد المقاعد، «اطلب إكمال المجلس» ينشئ مهمة، قوس بطاقة المجلس يفتح المقاعد؛ 1280 و390.
 *   node tests/e2e/seats.e2e.mjs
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
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }],
  councils: [
    { id: 'council_a', name_ar: 'مجلس الأهلية', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m' },
    { id: 'council_b', name_ar: 'مجلس الأمناء', icon: '🏛', color: '#8B6914', sort_order: 20, is_active: true, status: 'active', org_id: 'org_m', seat_count: 3 }],
  portfolios: [{ id: 'pf_a', key: 'a', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_a' }],
  concepts: [], products: [], initiatives: [], projects: [], entities: [], tasks: [], decisions: [], item_links: [],
  individuals: [{ id: 'ind_s', name_ar: 'سارة', affiliation: 'external' }, { id: 'ind_k', name_ar: 'خالد', affiliation: 'internal' }],
  council_seats: [
    { id: 's1', council_id: 'council_a', seat_no: 1, individual_id: 'ind_k', status: 'confirmed', title: 'رئيس المجلس' },
    { id: 's2', council_id: 'council_a', seat_no: 2, individual_id: 'ind_s', status: 'proposed' },
    { id: 'b1', council_id: 'council_b', seat_no: 1, individual_id: 'ind_k', status: 'confirmed' },
    { id: 'b2', council_id: 'council_b', seat_no: 2, individual_id: 'ind_s', status: 'confirmed' }],
  /* ما يكتبه v6_115 عند تطبيقه لمن له مقعد مثبت: لا مقعد مثبت بلا انتماء في القاعدة الحقيقية */
  resource_orgs: ['ind_k', 'ind_s'].map(p => ({ id: `ro:org_m:${p}`, org_id: 'org_m', individual_id: p, affiliation: 'internal', seat_prev: 'none' })),
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
/* T4: ما دون الفعل الأول في صف المقعد والمتطلب داخل «⋯» */
async function act(loc) {
  const more = loc.locator('xpath=ancestor::details[contains(@class,"gv-more")][1]');
  if (await more.count() && !await more.evaluate(d => d.open)) await more.locator('summary').click();
  await loc.click();
}
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(400); }
async function closeAll(page) { for (let i = 0; i < 4; i++) { if (!(await page.locator('.modal[data-open="true"]').count())) return; await page.locator('#modal-cancel').click(); await page.waitForTimeout(250); } }
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
async function confirmModal(page) { await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(600); }
const seatState = (page, n) => page.locator(`.st-seat[data-seat="${n}"]`).getAttribute('data-state');
const seatText = (page, n) => page.locator(`.st-seat[data-seat="${n}"]`).innerText().then(t => t.replace(/\s+/g, ' '));
const seatRow = async (page, n) => (await LS(page)).council_seats.find(s => s.council_id === 'council_a' && Number(s.seat_no) === n && !s.deleted_at);
async function undo(page) { await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(700); }

async function sa(page) {
  console.log(`${TAG} (a) النظرة العامة`);
  /* #seats القديم ← «كل المجالس»: مقاعد كل مجلس في بطاقته */
  await gotoHash(page, '#seats');
  check(/^#councils\?gv=councils/.test(await page.evaluate(() => location.hash)), '#seats ← «كل المجالس»', await page.evaluate(() => location.hash));
  const all = await page.locator('.cc-card').evaluateAll(els => els.map(e => e.innerText.replace(/\s+/g, ' ')));
  const cards = [all.find(t => /الأهلية/.test(t)), all.find(t => /الأمناء/.test(t))];
  check(all.length === 2, 'بطاقتان للمجلسين', String(all.length));
  check(/مثبت 1 · مقترح 1 · شاغر 4/.test(cards[0] || '') && !/مكتمل ✓/.test(cards[0] || ''), 'مقاعد «مجلس الأهلية» 1 من 6 وغير مكتمل', short(cards[0], 160));
  check(/مثبت 2 · شاغر 1/.test(cards[1] || ''), 'مجلس بثلاثة مقاعد يُحسب من عدده', short(cards[1], 160));
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

async function sb(page) {
  console.log(`${TAG} (b) اشغل بفرد خارجي جديد ثم التراجع`);
  await page.locator('.cc-card[data-cc="council_a"] [data-cc-seats]').click(); await page.waitForTimeout(600);
  check(/^#council\?id=council_a/.test(await page.evaluate(() => location.hash)), 'التفاصيل في الرابط');
  check(await page.locator('.st-seat').count() === 6, 'ستة مقاعد');
  check(/رئيس المجلس/.test(await seatText(page, 1)) && await seatState(page, 1) === 'confirmed', 'المقعد 1 مثبت بصفته');
  check(await seatState(page, 3) === 'vacant', 'المقعد 3 شاغر');
  await page.locator('.st-seat[data-seat="3"] [data-fill]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="person"]').selectOption('__new');
  await page.locator('[data-name="new_name"]').fill('نورة');
  await confirmModal(page);
  const st = await LS(page);
  const nora = (st.individuals || []).find(p => p.name_ar === 'نورة');
  check(nora && nora.affiliation === 'external', 'فرد جديد خارجي في الموارد', JSON.stringify(nora));
  check(await seatState(page, 3) === 'proposed' && /نورة/.test(await seatText(page, 3)), 'المقعد 3 «مقترح» بنورة');
  await undo(page);
  check(await seatState(page, 3) === 'vacant', 'التراجع يعيد المقعد شاغراً');
  await page.locator('.st-seat[data-seat="3"] [data-fill]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="person"]').selectOption('ind_s');
  await confirmModal(page);
  check(await page.locator('.modal[data-open="true"]').count() > 0 || await seatState(page, 3) === 'vacant', 'الفرد نفسه لا يشغل مقعدين في مجلس واحد');
  await closeAll(page);
}

async function sc(page) {
  console.log(`${TAG} (c) دعوة ثم تثبيت: داخلي في كيان المجلس، والانتماء العام كما هو`);
  await act(page.locator('.st-seat[data-seat="2"] [data-to="invited"]')); await page.waitForTimeout(600);
  check(await seatState(page, 2) === 'invited', 'المقعد 2 «مدعو»');
  await act(page.locator('.st-seat[data-seat="2"] [data-to="confirmed"]')); await page.waitForTimeout(700);
  check(await seatState(page, 2) === 'confirmed', 'المقعد 2 «مثبت»');
  const sara = (await LS(page)).individuals.find(p => p.id === 'ind_s');
  check(sara.affiliation === 'external', 'سارة بقيت خارجية', JSON.stringify(sara));
  check(/داخلي/.test(await seatText(page, 2)), 'داخلي في كيان المجلس (v6_115)');
  check((await LS(page)).resource_orgs.some(r => r.individual_id === 'ind_s' && r.org_id === 'org_m' && r.affiliation === 'internal' && !r.deleted_at), 'وانتماؤه محفوظ');
  await undo(page);
  check((await LS(page)).resource_orgs.some(r => r.individual_id === 'ind_s' && r.org_id === 'org_m' && r.affiliation === 'internal' && !r.deleted_at), 'ومقعدها المثبت في «مجلس الأمناء» يُبقيها داخلية في الكيان نفسه');
  const sara2 = (await LS(page)).individuals.find(p => p.id === 'ind_s');
  check(await seatState(page, 2) === 'invited' && sara2.affiliation === 'external', 'التراجع يعيد «مدعو» و«خارجي»', JSON.stringify(sara2));
}

async function sd(page) {
  console.log(`${TAG} (d) التفريغ وعدد المقاعد`);
  await act(page.locator('.st-seat[data-seat="2"] [data-vacate]')); await page.waitForTimeout(300);
  if (await page.locator('#modal-confirm').count()) await confirmModal(page);
  check(await seatState(page, 2) === 'vacant', 'فُرّغ المقعد 2');
  check(!(await seatRow(page, 2))?.individual_id, 'المقعد بلا فرد في البيانات');
  await page.locator('[data-count]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="n"]').fill('7');
  await confirmModal(page);
  check(await page.locator('.st-seat').count() === 7, 'سبعة مقاعد بعد التعديل');
  check((await LS(page)).councils.find(c => c.id === 'council_a').seat_count === 7, 'العدد محفوظ');
  await reload(page);
  check(await page.locator('.st-seat').count() === 7, 'باقٍ بعد إعادة التحميل');
}

async function se(page) {
  console.log(`${TAG} (e) اطلب الإكمال (T4: فعل واحد للمقاعد والمتطلبات)`);
  await page.locator('[data-gv-request]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="assignee"]').fill('عمر');
  await confirmModal(page);
  const t = ((await LS(page)).tasks || []).find(x => /^أكمل /.test(x.title || ''));
  check(t && t.link_level === 'council' && String(t.link_id) === 'council_a' && t.assignee === 'عمر', 'مهمة مسندة على المجلس', JSON.stringify(t));
  check(/شاغر/.test(t?.title || ''), 'المهمة تذكر الشواغر', short(t?.title, 120));
}

async function sf(page) {
  console.log(`${TAG} (f) مقاعد بطاقة المجلس`);
  await gotoHash(page, '#councils?gv=councils');
  const a = page.locator('.cc-card [data-cc-seats]').first();
  check(await a.count() > 0, 'المقاعد على بطاقة المجلس');
  await a.click(); await page.waitForTimeout(600);
  check(/^#council\?id=.*sec=seats/.test(await page.evaluate(() => location.hash)), 'الضغط يفتح مقاعد المجلس');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_st')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded_st', '1');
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
if (failures.length) { console.error(`\nفشل فحص مقاعد المجلس (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص مقاعد المجلس سليم.');
