/**
 * tests/e2e/council-page.e2e.mjs (T4 «صفحة المجلس»، #council?id=)
 *  الرأس وجملته والمطلوب الآن وعدّ الأقسام، التحويل من الروابط القديمة بلا أن يحوّل مجلس محفوظ في الذاكرة صفحةً أخرى،
 *  أفعال المقاعد والمتطلبات و«اطلب الإكمال» و«تراجع» مع مطابقة الرأس وثبات التمرير، الفرع بما هو خارج الفترة خافتاً بلا عدّ،
 *  الروابط من كيانات أخرى وإليها، المقارنة، الأرشيف، دون اتصال، «القيادة» للقراءة مع اعتماد القرار،
 *  من لا يرى «المحافظ»، المجلس المحجوب والمفقود برسالة واحدة، ولا مالية؛ 1280 و390 بلا تمرير أفقي.
 *   node tests/e2e/council-page.e2e.mjs        لقطات: SHOTS=<مجلد>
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
const SHOTS = process.env.SHOTS || '';

/* اليوم ثابت (ساعة المتصفح نفسها): لا يفشل الفحص عند حدود الربع أو السنة. E2E_NOW يجرّبه في يوم آخر */
const NOW = new Date(process.env.E2E_NOW || '2026-11-18T09:00:00Z').getTime();
const day = (n) => new Date(NOW + 3 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);   /* يوم الرياض */
const MEET = 'اجتماع المجلس: ';
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true },
    { id: 'org_r', name_ar: 'رواد', kind: 'company', sort_order: 2, is_active: true },
    { id: 'org_z', name_ar: 'سكينة', kind: 'company', sort_order: 3, is_active: true }],
  brands: [{ id: 'br1', name: 'الأهلية', org_id: 'org_m', is_active: true }],
  councils: [
    { id: 'ca', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m', kind: 'exec', description_ar: 'يقود التنفيذ ويعتمد خطط المحافظ.' },
    { id: 'cb', name_ar: 'مجلس الأمناء', icon: '🛡', color: '#085041', sort_order: 20, is_active: true, status: 'active', org_id: 'org_m', kind: 'trustees', seat_count: 2 },
    { id: 'cc', name_ar: 'المجلس التنفيذي لرواد', icon: '🧭', color: '#3C3489', sort_order: 30, is_active: true, status: 'active', org_id: 'org_r', kind: 'exec' },
    { id: 'cx', name_ar: 'مجلس مؤرشف', icon: '📦', color: '#3C3489', sort_order: 40, is_active: true, status: 'archived', archived_at: '2026-01-01T00:00:00Z', org_id: 'org_r', kind: 'founding' }],
  portfolios: [
    { id: 'pf_v', key: 'v', name_ar: 'محفظة الرؤية', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 5, council_id: 'ca', kind: 'vision' },
    { id: 'pf_g', key: 'g', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 20, council_id: 'ca', kind: 'growth' },
    { id: 'pf_f', key: 'f', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 30, council_id: 'ca', kind: 'founding' },
    { id: 'pf_r', key: 'r', name_ar: 'محفظة نمو رواد', color: '#085041', bg_color: '#E1F5EE', sort_order: 40, council_id: 'cc', kind: 'growth' }],
  concepts: [{ id: 'k1', name: 'مفهوم التوسع', entity_type: 'مفهوم', portfolio_id: 'pf_g', council_id: 'ca', is_active: true },
    { id: 'k2', name: 'مفهوم رواد', entity_type: 'مفهوم', portfolio_id: 'pf_r', council_id: 'cc', is_active: true }],
  products: [{ id: 'p1', name: 'منتج الخدمات الرقمية', entity_type: 'منتج', parent_id: 'k1', is_active: true, status: 'active' }],
  initiatives: [{ id: 'i1', name: 'مبادرة فتح أسواق', entity_type: 'مبادرة', parent_id: 'k1', is_active: true, status: 'active', brand_id: 'br1' }],
  projects: [
    { id: 'w_late', name: 'مشروع بوابة العملاء', entity_type: 'مشروع', parent_id: 'k1', parent_item_id: 'p1', is_active: true, status: 'active', orbit_decision: 'اعتماد نطاق المرحلة الثانية' },
    { id: 'w_pf', name: 'مشروع الهيكل المؤسسي', entity_type: 'مشروع', portfolio_id: 'pf_f', is_active: true, status: 'active' },
    { id: 'w_far', name: 'مشروع مؤجل للعام القادم', entity_type: 'مشروع', portfolio_id: 'pf_g', is_active: true, status: 'active' },
    { id: 'w_dir', name: 'مشروع على المجلس', entity_type: 'مشروع', council_id: 'ca', is_active: true, status: 'active' },
    { id: 'w_r', name: 'مشروع رواد المشترك', entity_type: 'مشروع', parent_id: 'k2', is_active: true, status: 'active' }],
  project_phases: [
    { id: 'h1', item_id: 'w_late', name_ar: 'التصميم', start_date: day(-40), end_date: day(-9), status: 'in_progress', sort_order: 1 },
    { id: 'h2', item_id: 'w_pf', name_ar: 'الإعداد', start_date: day(-5), end_date: day(40), status: 'in_progress', sort_order: 1 },
    { id: 'h3', item_id: 'w_far', name_ar: 'الانطلاق', start_date: day(500), end_date: day(560), status: 'not_started', sort_order: 1 }],
  item_links: [
    { id: 'lk1', item_id: 'w_r', target_kind: 'council', target_id: 'ca', target_council_id: 'ca', role: 'serves' },
    { id: 'lk2', item_id: 'w_r', target_kind: 'portfolio', target_id: 'pf_g', target_council_id: 'ca', role: 'depends' },
    { id: 'lk3', item_id: 'p1', target_kind: 'council', target_id: 'cc', target_council_id: 'cc', role: 'serves' }],
  entities: [], decisions: [],
  tasks: [
    { id: 't1', title: 'مراجعة لائحة المجلس', link_level: 'council', link_id: 'ca', follow_council_id: 'ca', due_date: day(-3), done: false, assignee: 'سارة' },
    { id: 't2', title: 'تحديث سجل الأعضاء', link_level: 'council', link_id: 'ca', follow_council_id: 'ca', due_date: day(6), done: false },
    { id: 't3', title: 'مهمة على العمل', link_level: 'item', link_id: 'w_pf', due_date: day(4), done: false },
    { id: 'mb', title: MEET + 'مجلس الأمناء', link_level: 'council', link_id: 'cb', due_date: day(12), done: false }],
  individuals: [{ id: 'n1', name_ar: 'خالد العتيبي', affiliation: 'internal' }, { id: 'n2', name_ar: 'سارة الحربي', affiliation: 'external' },
    { id: 'n3', name_ar: 'نورة السبيعي', affiliation: 'internal' }, { id: 'n4', name_ar: 'فهد القحطاني', affiliation: 'internal' }],
  council_seats: [
    { id: 's1', council_id: 'ca', seat_no: 1, individual_id: 'n1', status: 'confirmed', title: 'رئيس المجلس' },
    { id: 's2', council_id: 'ca', seat_no: 2, individual_id: 'n2', status: 'confirmed' },
    { id: 's3', council_id: 'ca', seat_no: 3, individual_id: 'n3', status: 'confirmed' },
    { id: 's4', council_id: 'ca', seat_no: 4, individual_id: 'n4', status: 'proposed' },
    { id: 'b1', council_id: 'cb', seat_no: 1, individual_id: 'n1', status: 'confirmed' },
    { id: 'b2', council_id: 'cb', seat_no: 2, individual_id: 'n2', status: 'confirmed' },
    { id: 'c1', council_id: 'cc', seat_no: 1, individual_id: 'n4', status: 'invited' }],
  council_reqs: [
    { id: 'r1', council_id: 'ca', title: 'الميثاق أو اللائحة', status: 'doing', due_on: day(-12), sort_order: 10 },
    { id: 'r2', council_id: 'ca', title: 'اعتماد الخطة السنوية', status: 'pending', due_on: day(20), sort_order: 20 },
    { id: 'r3', council_id: 'ca', title: 'مصفوفة الصلاحيات', status: 'pending', sort_order: 30 },
    { id: 'r4', council_id: 'ca', title: 'تعيين أمين السر', status: 'done', sort_order: 40 },
    { id: 'r5', council_id: 'ca', title: 'قناة التواصل', status: 'done', sort_order: 50 },
    { id: 'q1', council_id: 'cb', title: 'الميثاق أو اللائحة', status: 'done', sort_order: 10 }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const check = (cond, msg, detail = '') => (cond ? console.log(`  ✓ ${msg}`) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 260) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const go = async (page, h) => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(650); };
const reload = async (page) => { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(700); };
const hashOf = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const DB = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const txt = (page, sel) => page.locator(sel).first().innerText({ timeout: 3000 }).then(short, () => '');
const sayOf = (page) => txt(page, '[data-gv-say]');
const undo = async (page) => { await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(700); };
const clearToasts = (page) => page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
const confirmModal = async (page) => { await page.locator('.modal[data-open="true"] #modal-confirm').click(); await page.waitForTimeout(700); };
const closeAll = async (page) => { for (let i = 0; i < 4 && await page.locator('.modal[data-open="true"]').count(); i++) { await page.locator('#modal-cancel').click(); await page.waitForTimeout(250); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `t4a-${name}-${TAG.replace(/\D/g, '')}.png`), fullPage: true }); };
const seat = (page, n) => page.locator(`article.st-seat[data-seat="${n}"]`);
const rootOf = (page) => page.evaluate(() => document.querySelector('#app-root').innerText);
const setMode = async (page, m) => { await page.evaluate(x => localStorage.setItem('wb_nav_mode', x), m); await reload(page); };

async function header(page) {
  console.log(`${TAG} (a) الرأس وعدّ الأقسام`);
  await go(page, '#council?id=ca');
  const say = await sayOf(page);
  check(/ينقصه 3 مقاعد و«الميثاق أو اللائحة» \(متأخر 12 يوماً\) ومتطلبان، وفيه عمل واحد متأخر، ولا اجتماع مجدول/.test(say), 'الجملة: ما ينقصه والمتأخر والاجتماع', say);
  check(/3\/6/.test(await txt(page, '.gv-arc-n')) && /مثبت 3 · مقترح 1 · شاغر 2/.test(await txt(page, '[data-gv-seatline]')), 'المقاعد: مثبت ومقترح وشاغر');
  const jump = await txt(page, '.gv-jump');
  check(/المقاعد 3\/6/.test(jump) && /المتطلبات 2\/5/.test(jump) && /المهام 2/.test(jump) && /الأعمال 5 · متأخر 1/.test(jump) && /الروابط 2/.test(jump), 'شريط الأقسام بأعدادها', jump);
  const now = await page.$$eval('[data-now]', xs => xs.map(x => x.dataset.now).join());
  check(now === 'req,work,decision,seat,meeting', '«المطلوب الآن» مرتب: المتأخر ثم القرار ثم المقاعد ثم الموعد', now);
  check(/^الكيانات.*منظومة.*المجلس التنفيذي لمنظومة$/.test(await txt(page, '.gv-crumbs')), 'المسار');
  check(await page.locator('.main-nav .nav-link.active').first().getAttribute('data-nav').catch(() => '') === 'councils', 'تبويب «الكيانات» مضاء');
  check(await page.title().then(t => t.startsWith('المجلس التنفيذي لمنظومة')), 'عنوان الصفحة باسم المجلس');
  check(!/ريال|ر\.س|SAR|ميزانية/.test(await page.locator('[data-council-page]').innerText()), 'لا مالية في الصفحة');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
  await shot(page, 'ops');
  await go(page, '#council?id=cb');
  check(/^مكتمل المقاعد والمتطلبات/.test(await sayOf(page)) && await page.locator('[data-gv-request], .gv-now').count() === 0, 'المكتمل: بلا «اطلب الإكمال» ولا «المطلوب الآن»', await sayOf(page));
  await go(page, '#council?id=cc');
  check(/إنشاء متطلباته/.test(await sayOf(page)) && /لم تُنشأ متطلبات/.test(await txt(page, '[data-req-line]')), 'بلا متطلبات: «لم تُنشأ متطلبات» لا «مكتمل»', await sayOf(page));
  check(/رواد/.test(await txt(page, '#level-bar')), 'المستوى انتقل إلى كيان المجلس', await txt(page, '#level-bar'));
}

async function redirects(page) {
  console.log(`${TAG} (b) الروابط القديمة والذاكرة`);
  for (const [h, rx, sec] of [['#councils?f_c=ca', /^#council\?id=ca/, ''], ['#councils?council=ca', /^#council\?id=ca/, ''], ['#seats?council=ca', /^#council\?id=ca&sec=seats/, 'seats'], ['#reqs?council=ca', /^#council\?id=ca&sec=reqs/, 'reqs']]) {
    await go(page, '#today'); await go(page, h);
    check(rx.test(await hashOf(page)) && await page.locator('[data-council-page="ca"]').count() === 1, `${h} ← صفحة المجلس`, await hashOf(page));
    if (sec) { const y = await page.locator(`[data-gv-sec="${sec}"]`).evaluate(e => e.getBoundingClientRect().top); check(y > -5 && y < 140, `ويصل إلى قسم ${sec}`, String(y)); }
  }
  await go(page, '#council?id=ca&sec=compare');
  check(await page.locator('[data-gv-sec="compare"]').evaluate(e => e.open), 'sec= يفتح القسم المطوي');
  /* مجلس باقٍ في الذاكرة لا يحوّل صفحة أخرى ولا إعادة تحميل */
  for (const h of ['#councils', '#seats', '#reqs', '#councils?f_c=', '#councils?f_o=org_m', '#councils?f_c=ca,cb', '#lenses?lv=council']) {
    await go(page, '#map?f_c=ca');
    await go(page, h);
    check(!/^#council\?/.test(await hashOf(page)), `ذاكرة ca ثم ${h}: لا تحويل`, await hashOf(page));
    await reload(page);
    check(!/^#council\?/.test(await hashOf(page)), 'ولا بعد إعادة التحميل', await hashOf(page));
  }
  await go(page, '#map?f_c=ca'); await go(page, '#councils');
  check(await page.locator('[data-entity]').count() >= 2 && !/f_c=ca/.test(await hashOf(page)), '«الكيانات» كلها دائماً مهما كان المجلس المحفوظ', await hashOf(page));
  /* T4: المجلس المحفوظ من صفحة أخرى لا يحصر «كل المجالس»؛ والصريح في الرابط يحصرها والشارة تسمّيه */
  await go(page, '#map?f_c=ca'); await go(page, '#councils?gv=councils');
  check(await page.locator('.cc-card').count() >= 2 && !/f_c=ca/.test(await hashOf(page)), 'مجلس محفوظ لا يحصر «كل المجالس» صامتاً', await hashOf(page));
  await go(page, '#councils?gv=councils&f_c=ca,');
  check(/f_c=ca,(&|$)/.test(await hashOf(page)) && await page.locator('.cc-card').count() === 1 && /المجلس التنفيذي لمنظومة/.test(await txt(page, '.lv-filter')), 'مجلس مختار فلتراً للصفحة: يحصر «كل المجالس» قائمةً والشارة تسمّيه', `${await hashOf(page)} | ${await txt(page, '.lv-filter')}`);
  await go(page, '#councils?gv=councils&f_c=');
  check(await page.locator('.cc-card').count() >= 2, 'و«كل المجالس» تعيد القائمة كلها', String(await page.locator('.cc-card').count()));
  await go(page, '#council?id=ca'); await go(page, '#board');
  check(!/f_c=ca|xc=ca/.test(await hashOf(page)), 'صفحة المجلس لا تترك فلتر مجلس وراءها', await hashOf(page));
}

async function links(page) {
  console.log(`${TAG} (c) كل «افتح المجلس» يصل إلى الصفحة`);
  const open = async (h, sel, name) => {
    await go(page, h);
    const el = page.locator(sel).first();
    if (!await el.count()) { fail(`${name}: لا عنصر ${sel}`); return; }
    await el.evaluate(e => e.click()); await page.waitForTimeout(700);
    check(/^#council\?id=c/.test(await hashOf(page)), name, await hashOf(page));
  };
  await open('#councils?f_o=', '[data-entity="org_m"] a[data-council="ca"]', 'مجلس في صف الكيان');
  await open('#councils?gv=councils&f_o=', '.cc-card [data-seats]', 'مقاعد البطاقة');
  await open('#councils?gv=councils&f_o=', '.cc-card [data-cc-open]', '«افتح المجلس» في البطاقة');
  await open('#seats?f_o=', '.cc-card[data-cc="ca"] [data-seats]', '#seats القديم ← مقاعد البطاقة');
  await open('#reqs?f_o=', '.rq-row[data-council="ca"] a', 'صف المتطلبات');
  await open('#lenses?lv=council', '.cc-card[data-cc="ca"] [data-seats]', '#lenses القديم ← بطاقة «كل المجالس»');
  await open('#org?o=org_m&tab=councils', '.cc-card[data-cc="ca"] [data-cc-open]', 'مجلس في صفحة الكيان');
  await open('#orbit?c=ca', '[data-council-page-link]', 'المدار ← صفحة المجلس');
  await open('#item?id=w_pf', '.mw-crumbs a[href^="#council?"]', 'المجلس في مسار العمل');
  await go(page, '#today'); await page.keyboard.press('Control+k'); await page.waitForTimeout(400);
  await page.keyboard.type('المجلس التنفيذي لمنظومة'); await page.waitForTimeout(500);
  await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  check(/^#council\?id=ca/.test(await hashOf(page)), 'البحث ← صفحة المجلس', await hashOf(page));
}

async function seatsReqs(page) {
  console.log(`${TAG} (d) المقاعد والمتطلبات: الحفظ والتراجع والرأس والتمرير`);
  await go(page, '#today'); await go(page, '#council?id=ca&sec=seats');
  const y0 = await page.evaluate(() => scrollY);
  await seat(page, 4).locator('[data-to="confirmed"]').click(); await page.waitForTimeout(700);
  check(/4\/6/.test(await txt(page, '.gv-arc-n')) && /ينقصه مقعدان/.test(await sayOf(page)) && /4\/6/.test(await txt(page, '.gv-jump')), 'تثبيت مقعد: الرأس والشريط والجملة تتبعه', await sayOf(page));
  check(Math.abs(await page.evaluate(() => scrollY) - y0) < 40, 'التمرير ثابت بعد الحفظ', `${y0} ← ${await page.evaluate(() => scrollY)}`);
  await undo(page);
  check(/3\/6/.test(await txt(page, '.gv-arc-n')) && await seat(page, 4).getAttribute('data-state') === 'proposed', '«تراجع» يعيد المقعد والرأس');
  await clearToasts(page);
  await seat(page, 1).locator('.gv-more > summary').click();
  await seat(page, 1).locator('[data-vacate]').click(); await page.waitForTimeout(300); await confirmModal(page);
  check(await seat(page, 1).getAttribute('data-state') === 'vacant' && /2\/6/.test(await txt(page, '.gv-arc-n')), 'تفريغ من «⋯»');
  await undo(page); await clearToasts(page);
  check(/3\/6/.test(await txt(page, '.gv-arc-n')), 'والتراجع عنه');
  await page.locator('[data-count]').click(); await page.waitForTimeout(300);
  await page.locator('.modal[data-open="true"] input[type="number"]').fill('3'); await confirmModal(page);
  check(/3\/3/.test(await txt(page, '.gv-arc-n')) && /فوق عدد المقاعد/.test(await txt(page, '[data-gv-host="seats"]')), 'عدد مقاعد أقل: المقعد الزائد ظاهر بسببه', await txt(page, '.gv-arc-n'));
  await undo(page); await clearToasts(page);
  const req = page.locator('[data-gv-host="reqs"] [data-req="r1"]');
  check((await page.$$eval('[data-gv-host="reqs"] .rq-item', xs => xs[0].dataset.req)) === 'r1', 'المتأخر أول المتطلبات');
  await req.locator('[data-status]').click(); await page.waitForTimeout(700);
  check(/3\/5/.test(await txt(page, '.gv-jump')) && !/الميثاق/.test(await sayOf(page)), 'إنجاز المتطلب المتأخر: الجملة تتحدث', await sayOf(page));
  check(await page.locator('[data-now="req"][data-tone="danger"]').count() === 0, 'ويخرج من «المطلوب الآن»');
  await undo(page);
  check(/2\/5/.test(await txt(page, '.gv-jump')) && /الميثاق/.test(await sayOf(page)), '«تراجع» يعيده');
  await clearToasts(page);
  await page.locator('[data-gv-host="reqs"] .gv-done > summary').click(); await page.waitForTimeout(150);
  await req.locator('[data-assign]').click(); await page.waitForTimeout(300); await closeAll(page);
  await page.locator('[data-gv-done="t2"]').click(); await page.waitForTimeout(700);
  check(await page.locator('[data-gv-task="t2"]').count() === 0 && /المهام 1/.test(await txt(page, '.gv-jump')), 'إنجاز مهمة من الصفحة');
  check(await page.locator('.gv-done').evaluate(e => e.open), 'المطوي الذي فتحته بقي مفتوحاً بعد الحفظ');
  await undo(page); await clearToasts(page);
  check(await page.locator('[data-gv-task="t2"]').count() === 1, 'والتراجع عنه');
}

async function complete(page) {
  console.log(`${TAG} (e) «اطلب الإكمال» والاجتماع`);
  await go(page, '#council?id=ca');
  const n0 = (await DB(page)).tasks.length;
  await page.locator('[data-gv-request]').click(); await page.waitForTimeout(400);
  const m = await txt(page, '.modal[data-open="true"]');
  check(/المقعد 5/.test(m) && /الميثاق أو اللائحة/.test(m), 'المعاينة تذكر المقاعد والمتطلبات معاً', m);
  await confirmModal(page);
  let db = await DB(page);
  const made = db.tasks.filter(t => /^أكمل مجلس «/.test(t.title || '') && !t.deleted_at);
  check(db.tasks.length === n0 + 1 && made.length === 1 && made[0].link_id === 'ca' && made[0].link_level === 'council', 'مهمة واحدة على المجلس', JSON.stringify(made.map(t => t.title)));
  check(/حدّث مهمة الإكمال/.test(await txt(page, '[data-gv-request]')) && /أكمل مجلس/.test(await page.locator('[data-gv-sec="tasks"]').innerText()), 'الزر صار «حدّث مهمة الإكمال» والمهمة ظاهرة');
  await page.locator('[data-gv-request]').click(); await page.waitForTimeout(400);
  if (await page.locator('.modal[data-open="true"]').count()) await confirmModal(page);
  db = await DB(page);
  check(db.tasks.filter(t => /^أكمل مجلس «/.test(t.title || '') && !t.deleted_at && !t.done).length === 1, 'طلب ثانٍ لا يكرر المهمة');
  await clearToasts(page);
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('manzuma_wb_v4')); d.tasks = d.tasks.filter(t => !/^أكمل مجلس/.test(t.title || '')); localStorage.setItem('manzuma_wb_v4', JSON.stringify(d)); });
  await reload(page);
  await page.locator('[data-gv-request]').click(); await page.waitForTimeout(400); await confirmModal(page); await undo(page);
  check(!(await DB(page)).tasks.some(t => /^أكمل مجلس «/.test(t.title || '') && !t.deleted_at) && /اطلب الإكمال/.test(await txt(page, '[data-gv-request]')), '«تراجع» يحذفها');
  await clearToasts(page);
  await page.locator('[data-gv-schedule]').click(); await page.waitForTimeout(300);
  await page.locator('.modal[data-open="true"] input[type="date"]').fill(day(15)); await confirmModal(page);
  check(await page.locator('[data-gv-meeting]').getAttribute('data-gv-meeting') === day(15) && !/لا اجتماع/.test(await sayOf(page)), 'جدولة الاجتماع تصل إلى الجملة');
  await undo(page); await clearToasts(page);
}

async function works(page) {
  console.log(`${TAG} (f) المحافظ والأعمال والروابط والمقارنة`);
  await go(page, '#council?id=ca&sec=works');
  const order = await page.$$eval('[data-gv-node]', xs => xs.map(x => x.dataset.gvNode).join());
  check(order === 'pf:pf_f,pf:pf_g,pf:pf_v,direct', 'المحافظ: تأسيس ثم نمو ثم رؤية ثم «على المجلس مباشرة»', order);
  check(await page.locator('[data-gv-node="pf:pf_g"]').evaluate(e => e.open) && !await page.locator('[data-gv-node="pf:pf_f"]').evaluate(e => e.open), 'المحفظة التي فيها المتأخر وحدها مفتوحة');
  check(await page.locator('[data-gv-concept="k1"] [data-gv-work="p1"] [data-gv-work="w_late"]').count() === 1, 'مفهوم ← منتج ← مشروع');
  check(/متأخر 9 أيام/.test(await txt(page, '[data-gv-work="w_late"] .gv-why')), 'سبب التأخر من النموذج الموحّد', await txt(page, '[data-gv-work="w_late"]'));
  check(await page.locator('[data-gv-work="w_far"][data-dim="out"]').count() === 1 && /خارج الفترة/.test(await txt(page, '[data-gv-work="w_far"]')) && /عمل واحد خارج الفترة/.test(await txt(page, '[data-gv-out]')), 'خارج الفترة: خافت بسببه ولا يُعدّ');
  await page.locator('[data-gv-node="pf:pf_f"] > summary').click(); await page.waitForTimeout(150);
  await page.locator('[data-gv-work="w_pf"] a').first().click(); await page.waitForTimeout(700);
  check(/^#item\?id=w_pf/.test(await hashOf(page)), 'فتح عمل منها');
  await page.goBack(); await page.waitForTimeout(900);
  check(await page.locator('[data-gv-node="pf:pf_f"]').evaluate(e => e.open), 'الرجوع يعيد الطيّ كما تركته');
  await go(page, '#council?id=ca&sec=links');
  const inn = await txt(page, '[data-gv-in="w_r"]');
  check(/مشروع رواد المشترك/.test(inn) && /يخدم، يعتمد على/.test(inn) && /رواد/.test(inn) && await page.locator('[data-gv-in]').count() === 1, 'الوارد: صف واحد بكل أدواره وكيانه', inn);
  check(await page.locator('[data-gv-outlink="p1"] a[href="#council?id=cc"]').count() === 1, 'الصادر إلى مجلس كيان آخر');
  await go(page, '#council?id=ca&sec=compare');
  check(/إنجازه 45٪ · متوسط مجالس منظومة/.test(await txt(page, '[data-gv-pos]')), 'سطر الموقع', await txt(page, '[data-gv-pos]'));
  check(await page.locator('[data-gv-cmp="cb"]').count() === 1 && await page.locator('[data-gv-cmp="cc"]').count() === 1 && /سكينة/.test(await txt(page, '[data-gv-missing]')), 'مجالس الكيان ومجالس النوع والكيان بلا مجلس');
  check(await overflow(page) <= 1, 'لا تمرير أفقي بكل الأقسام مفتوحة');
}

async function levels(page) {
  console.log(`${TAG} (م) المستوى المحفوظ والبراند`);
  const saved = () => page.evaluate(k => JSON.stringify(JSON.parse(localStorage.getItem(k) || '{}').o || []), 'mi_scope');
  await go(page, '#org?o=org_m'); await go(page, '#council?id=cc');
  check(await saved() === '["org_r"]', 'فتح المجلس اختيار صريح: يُحفظ كيانه', await saved());
  const tab = await page.context().newPage();
  await tab.goto(`${base}/index.html#council?id=ca`); await tab.waitForSelector('[data-council-page]', { timeout: 15000 }); await tab.waitForTimeout(500);
  check(await saved() === '["org_r"]' && /منظومة/.test(await txt(tab, '#level-bar')), 'رابط مشارَك في تبويب جديد: كيانه للتبويب ولا يُحفظ', await saved());
  await tab.close();
  await go(page, '#council?id=ca&f_o=org_m&f_b=br1');
  const say = await sayOf(page);
  check(/ينقصه 3 مقاعد/.test(say) && !/عمل واحد متأخر/.test(say), 'مستوى البراند: المقاعد للمجلس كله والمتأخر لأعمال البراند وحدها', say);
  check(/الأعمال 1$|الأعمال 1 /.test(await txt(page, '.gv-jump')) && await page.locator('[data-gv-work="w_late"][data-dim="out"]').count() === 1 && /خارج البراند/.test(await page.locator('[data-gv-work="w_late"]').textContent()), 'وغيرها خافت «خارج البراند» بلا عدّ', await txt(page, '.gv-jump'));
  await go(page, '#org?o=org_m&f_b=');
}

async function edges(page) {
  console.log(`${TAG} (g) المؤرشف والمفقود ودون اتصال`);
  await go(page, '#council?id=cx');
  check(await page.locator('[data-council-page="cx"] .badge-archived').count() === 1 && await page.locator('[data-council-page] :is([data-gv-request],[data-fill],[data-add],[data-gv-schedule])').count() === 0, 'المؤرشف: شارة وقراءة فقط');
  await go(page, '#council?id=nope');
  const miss = await txt(page, '#app-root');
  check(/هذا المجلس غير متاح لك/.test(miss) && await page.locator('[data-council-missing] a[href^="#councils?"]').count() === 1, 'المفقود: رسالة واحدة ورابط القائمة', miss);
  await go(page, '#council?id=ca');
  await page.context().setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await page.waitForTimeout(500);
  await go(page, '#council?id=cb'); await go(page, '#council?id=ca');
  if (await page.locator('[data-gv-offline]').count()) check(await page.locator('[data-gv-request]').isDisabled() && await page.locator('[data-gv-schedule]').isDisabled(), 'دون اتصال: الطلب والجدولة معطّلان بسبب مكتوب');
  else { await page.locator('[data-gv-request]').click(); await page.waitForTimeout(500); check(!await page.locator('.modal[data-open="true"]').count(), 'دون اتصال: الطلب يُرفض برسالة'); }
  await page.context().setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online'))); await page.waitForTimeout(500);
}

async function lead(page) {
  console.log(`${TAG} (h) «القيادة»: قراءة إلا القرار`);
  await setMode(page, 'lead'); await go(page, '#council?id=ca');
  const seen = await page.$$eval('[data-council-page] :is(button, [data-mut])', xs => xs.filter(x => x.offsetParent && !x.matches('[data-to-ops], [data-wbg]')).map(x => x.outerHTML.slice(0, 80)));
  check(seen.length === 1 && /data-gv-decide/.test(seen[0]), 'لا زر كتابة إلا «اعتمد القرار»', seen.join(' | '));
  check(await page.locator('[data-council-page] .st-seat').count() === 6 && /عدّل في التشغيل/.test(await txt(page, '.gv-acts')), 'المقاعد ظاهرة ومدخل «عدّل في التشغيل»');
  const wrote = await page.evaluate(async () => { const s = (window.__manzuma || window.__mw)?.store; if (!s?.actUpdate) return 'بلا متجر'; try { await s.actUpdate('council_seats', 's4', { status: 'confirmed' }); return 'كُتب'; } catch { return 'مُنع'; } });
  check(wrote !== 'كُتب', 'بوابة الكتابة تمنع تعديل المقعد في «القيادة»', wrote);
  await shot(page, 'lead');
  await page.locator('[data-gv-decide="w_late"]').click(); await page.waitForTimeout(300);
  const form = page.locator('[data-gv-dec="w_late"] form');
  check(await form.count() === 1, 'نموذج القرار في مكانه');
  await form.locator('textarea, input[type="text"]').first().fill('يُعتمد النطاق');
  await form.locator('button[type="submit"]').click(); await page.waitForTimeout(900);
  check((await DB(page)).decisions.length === 1 && await page.locator('[data-gv-dec]').count() === 0 && await page.locator('[data-now="decision"]').count() === 0, 'القرار حُفظ وخرج من الصفحة');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
  await setMode(page, 'ops');
}

/* ملاحظات المراجعة المستقلة (nav-*، W*) */
async function review(page) {
  console.log(`${TAG} (ر) ملاحظات المراجعة`);
  const patch = async (fn, arg) => { await page.evaluate(`(() => { const d = JSON.parse(localStorage.getItem('manzuma_wb_v4')); (${fn})(d, ${JSON.stringify(arg ?? null)}); localStorage.setItem('manzuma_wb_v4', JSON.stringify(d)); })()`); await reload(page); };
  const tasks = async () => (await DB(page)).tasks.filter(t => /^أكمل مجلس «/.test(t.title || '') && !t.deleted_at);
  await go(page, '#today');
  const base0 = await page.evaluate(() => localStorage.getItem('manzuma_wb_v4'));
  const reset = async () => { await clearToasts(page); await go(page, '#today'); await page.evaluate(v => localStorage.setItem('manzuma_wb_v4', v), base0); await reload(page); };

  /* nav-1 */
  await patch((d, on) => { d.council_reqs.push({ id: 'z1', council_id: 'cc', title: 'اكتمال المقاعد', auto_kind: 'seats', status: 'pending', due_on: on, sort_order: 1 }, { id: 'z2', council_id: 'cc', title: 'الميثاق', status: 'pending', sort_order: 2 }, { id: 'z3', council_id: 'cc', title: 'الخطة', status: 'pending', sort_order: 3 }); }, day(-20));
  await go(page, '#council?id=cc');
  check(/«اكتمال المقاعد» \(متأخر 20 يوماً\) ومتطلبان/.test(await sayOf(page)), 'nav-1: المتأخر هو المقاعد والباقيان يُذكران', await sayOf(page));
  await reset();

  /* nav-2 */
  await go(page, '#home?f_o=org_m&xk=founding'); await go(page, '#council?id=ca');
  check(/^ينقصه .*ولا عمل متأخراً ضمن الفلتر/.test(await sayOf(page)), 'nav-2: وسم يخفي المتأخر: لا طمأنة بلا قيد', await sayOf(page));
  await patch((d) => { for (const s of d.council_seats) s.status = 'confirmed'; d.councils.find(c => c.id === 'ca').seat_count = 4; for (const r of d.council_reqs) r.status = 'done'; });
  await go(page, '#council?id=ca');
  check(/^مكتمل المقاعد والمتطلبات، ولا عمل متأخراً ضمن الفلتر/.test(await sayOf(page)) && await page.locator('[data-gv-head][data-tone="good"], .gv-head[data-tone="good"]').count() === 0, 'nav-2: المكتمل المصفّى «ضمن الفلتر» وبلا أخضر', await sayOf(page));
  await go(page, '#home?f_o=org_m&xk=growth'); await go(page, '#council?id=ca');
  check(/عمل واحد متأخر \(ضمن الفلتر\)/.test(await sayOf(page)), 'nav-2: والمتأخر المصفّى «(ضمن الفلتر)»', await sayOf(page));
  await go(page, '#home?f_o=org_m&xk=&xc=cb'); await go(page, '#council?id=ca');
  check(/ولا أعمال تطابق الفلتر/.test(await sayOf(page)) && !/لا أعمال في الفترة/.test(await sayOf(page)), 'nav-2: وسم مجلس آخر: «لا أعمال تطابق الفلتر»', await sayOf(page));
  /* تعارض وسم المجلس مع صفحة المجلس: التنبيه والإصلاح باقيان */
  check(await page.locator('[data-cx-clash]').count() === 1 && await overflow(page) <= 1, 'وسم مجلس آخر على صفحة المجلس: تنبيه ظاهر');
  await page.locator('[data-cx-clash-fix]').click(); await page.waitForTimeout(700);
  check(/^#council\?/.test(await hashOf(page)) && !/xc=/.test(await hashOf(page)) && await page.locator('[data-cx-clash]').count() === 0 && /عمل واحد متأخر/.test(await sayOf(page)), '«أسقط وسم المجلس» يعيد أعماله ويبقيك عليها', await hashOf(page));
  await reset();

  /* nav-3 = W4 */
  for (const [id, pf] of [['cc', 'pf_r'], ['ca', '']]) {
    await go(page, `#council?id=${id}`);
    await page.locator('#btn-new').evaluate(e => e.click()); await page.waitForTimeout(300);
    await page.locator('.qc-modal [data-level="initiative"]').click(); await page.waitForTimeout(400);
    const v = await page.evaluate(() => [...document.querySelectorAll('.modal[data-open="true"] select, .modal[data-open="true"] input')].map(x => x.value));
    check(v.includes(id) && (!pf || v.includes(pf)), `nav-3/W4: «＋ إضافة» على ${id} تعبّئ مجلسها${pf ? ' ومحفظته الوحيدة' : ''}`, v.join());
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); await closeAll(page);
  }

  /* nav-4 */
  await go(page, '#risks?f_o=org_m&f_pf=pf_g'); await page.locator('[data-scope-x]').first().click(); await page.waitForTimeout(700);
  /* ✕ درجة درجة على الصفحة نفسها: المحفظة ← مجلسها ← الكيان */
  check(/^#risks/.test(await hashOf(page)) && !/f_pf=/.test(await hashOf(page)) && /f_c=ca/.test(await hashOf(page)) && /المجلس التنفيذي لمنظومة/.test(await txt(page, '.lv-filter')), 'nav-4: ✕ على فلتر المحفظة يبقيك في الصفحة بمجلسها', await hashOf(page));
  await page.locator('[data-scope-x]').first().click(); await page.waitForTimeout(700);
  check(/^#risks/.test(await hashOf(page)) && !/f_pf=pf_g|f_c=ca/.test(await hashOf(page)) && /f_o=org_m/.test(await hashOf(page)), 'nav-4: و✕ ثانية تعيد الكيان كاملاً', await hashOf(page));
  /* و«الكيانات» لا يضيّقها فلتر محفظة أصلاً */
  await go(page, '#councils?f_o=&f_pf=pf_g');
  check(await page.locator('[data-entity]').count() >= 2, 'nav-4: «الكيانات» كاملة مع فلتر محفظة في الرابط', await hashOf(page));
  await go(page, '#council?id=ca'); await go(page, '#councils?gv=councils&f_c=');

  /* nav-5 وnav-6 */
  await patch((d, on) => { d.projects.find(w => w.id === 'w_far').archived_at = '2026-01-01T00:00:00Z'; d.projects.find(w => w.id === 'w_far').status = 'archived';
    d.tasks.push({ id: 'ta', title: 'مهمة على مؤرشف', link_level: 'item', link_id: 'w_far', due_date: on, done: false }); d.projects.push({ id: 'w_x', name: 'عمل المؤرشف', entity_type: 'مشروع', council_id: 'cx', is_active: true, status: 'active' });
    d.tasks.push({ id: 'tx', title: 'مهمة المؤرشف', link_level: 'council', link_id: 'cx', done: false }); }, day(3));
  await go(page, '#council?id=ca');
  const all = page.locator('[data-gv-alltasks]'), n = Number(/\((\d+)\)/.exec(await all.innerText())?.[1]);
  await all.click(); await page.waitForTimeout(800);
  const open = await page.locator('.tk-row:not(.done), .tk-item:not(.done), [data-task]').evaluateAll(xs => new Set(xs.map(x => x.dataset.id || x.dataset.task || x.dataset.act || x.textContent)).size);
  check(n > 0 && n === open, 'nav-5: عدد المهام = قائمته (بلا مهام المؤرشف)', `${n} ← ${open}`);
  await go(page, '#council?id=cx');
  check(await page.locator('[data-council-page="cx"] :is(a[href^="#orbit"], [data-gv-alltasks])').count() === 0, 'nav-6: المؤرشف بلا روابط إلى مدار غيره ولا «مهامي» العامة');
  check(/\b1\b/.test(await page.locator('[data-jump="works"] b').textContent()) && /عمل المؤرشف/.test(await page.locator('[data-gv-sec="works"]').textContent()), 'صفحة المجلس المؤرشف تعرض أعماله قبل الاستعادة أو الحذف');
  await reset();

  /* fix-nav-1: على مستوى البراند، وfix-nav-2: ومجلس محفوظ من صفحة أخرى مع الرجوع: العدد = القائمة */
  const counted = async (why) => {
    const link = page.locator('[data-gv-alltasks]'), k = Number(/\((\d+)\)/.exec(await link.innerText())?.[1]);
    await link.click(); await page.waitForTimeout(800);
    const got = await page.locator('.tk-row:not(.done), .tk-item:not(.done), [data-task]').evaluateAll(xs => new Set(xs.map(x => x.dataset.id || x.dataset.task || x.dataset.act || x.textContent)).size);
    check(k === 3 && got === 3, why, `${k} ← ${got} ${await hashOf(page)}`);
  };
  await go(page, '#council?id=ca&f_o=org_m&f_b=br1'); await counted('fix-nav-1: بمستوى البراند العدد = القائمة');
  await go(page, '#org?o=org_m&f_b='); await go(page, '#council?id=ca'); await go(page, '#risks?f_o=org_m&f_c=cb'); await page.goBack(); await page.waitForTimeout(900);
  check(/^#council\?id=ca/.test(await hashOf(page)), 'الرجوع إلى صفحة المجلس', await hashOf(page)); await counted('fix-nav-2: بعد الرجوع ومجلس آخر محفوظ العدد = القائمة');
  /* fix-nav-3: «نظرة» الكيان لا تقرأ f_c؛ وتبويب «المجالس» يقرؤه فيُنبَّه */
  await go(page, '#org?o=org_m&f_o=org_m&f_c=ca&xc=cb');
  check(await page.locator('[data-cx-summary]').count() === 1 && await page.locator('[data-cx-clash]').count() === 0, 'fix-nav-3: لا تنبيه تعارض على بيت الكيان', await hashOf(page));
  await go(page, '#org?o=org_m&f_o=org_m&tab=councils&f_c=ca,&xc=cb');
  check(await page.locator('[data-cx-clash]').count() === 1, 'fix-nav-3: وعلى تبويب «المجالس» التعارض مكتوب', await hashOf(page));
  /* صفحة الكيان من صفحات شريط السياق، فالوسم محفوظ حتى يُزال بعلامته */
  await page.locator('[data-cx-clash] button, [data-cx-clash] a').first().click(); await page.waitForTimeout(600);
  check(!/xc=/.test(await hashOf(page)) && await page.locator('[data-cx-clash]').count() === 0, 'و«أسقط وسم المجلس» يزيله', await hashOf(page));
  await go(page, '#org?o=org_m&f_c='); await reset();

  /* W1 */
  await go(page, '#council?id=cb&sec=links');
  await page.locator('[data-gv-link]').click(); await page.waitForTimeout(300);
  await page.locator('#lp-q').click(); await page.keyboard.type('مشروع على المجلس'); await page.waitForTimeout(400); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  check(await page.locator('.modal[data-open="true"] select[name="role"], .modal[data-open="true"] select').count() === 1 && !(await DB(page)).item_links.some(l => l.item_id === 'w_dir'), 'W1: Enter في المنتقي يسأل عن الصلة ولا يحفظ');
  await page.locator('.modal[data-open="true"] select').first().selectOption('depends'); await confirmModal(page);
  check((await DB(page)).item_links.some(l => l.item_id === 'w_dir' && l.role === 'depends' && !l.deleted_at), 'والصلة المختارة هي المحفوظة');
  await undo(page); await reset();

  /* W2 */
  await patch((d) => { const c = d.councils.find(x => x.id === 'ca'); c.seat_count = 4; for (const r of d.council_reqs) if (r.council_id === 'ca' && r.id !== 'r3') r.status = 'done'; });
  await go(page, '#council?id=ca'); await page.locator('[data-gv-request]').click(); await page.waitForTimeout(400); await confirmModal(page); await clearToasts(page);
  await seat(page, 4).locator('[data-to="confirmed"]').click(); await page.waitForTimeout(800);
  let T1 = await tasks();
  check(T1.length === 1 && !T1[0].done && !/المقعد/.test(T1[0].title) && /مصفوفة الصلاحيات/.test(T1[0].title), 'W2: المقاعد اكتملت: المهمة باقية بما بقي', JSON.stringify(T1.map(t => t.title)));
  await clearToasts(page);
  await page.locator('[data-gv-host="reqs"] [data-req="r3"] [data-status]').click(); await page.waitForTimeout(700);
  for (let i = 0; i < 3 && !(await DB(page)).council_reqs.some(r => r.id === 'r3' && r.status === 'done'); i++) { await clearToasts(page); await page.locator('[data-gv-host="reqs"] [data-req="r3"] [data-status]').click(); await page.waitForTimeout(700); }
  T1 = await tasks();
  check(T1.length === 1 && T1[0].done && /أُغلقت مهمة الإكمال/.test(await txt(page, '.toast-undo')), 'W2: اكتمل كل ما فيها: أُغلقت ومعها إشعار', JSON.stringify(T1));
  await undo(page); T1 = await tasks();
  check(!T1[0].done && /مصفوفة الصلاحيات/.test(T1[0].title), 'W2: «تراجع» يعيدها مفتوحة');
  await clearToasts(page);
  /* DS4: متطلب بمهمة مسندة: إنجازها ثم «تراجع» */
  await patch((d, on) => { d.council_reqs.find(r => r.id === 'r3').task_id = 'tk3'; d.tasks.push({ id: 'tk3', title: 'أعدّ المصفوفة', link_level: 'council', link_id: 'ca', due_date: on, done: false }); }, day(2));
  await go(page, '#council?id=ca'); await page.locator('[data-gv-done="tk3"]').click(); await page.waitForTimeout(1100);
  T1 = await tasks();
  check(T1[0].done && /أُغلقت مهمة الإكمال/.test((await page.locator('.toast').allInnerTexts()).join(' ')), 'DS4: إنجاز المهمة المسندة يغلق مهمة الإكمال برسالة', JSON.stringify(T1));
  await undo(page); await page.waitForTimeout(500); T1 = await tasks();
  check(!T1[0].done && /أُعيد فتح مهمة الإكمال/.test((await page.locator('.toast').allInnerTexts()).join(' ')), 'DS4: و«تراجع» يعيدها برسالة', JSON.stringify(T1));
  await clearToasts(page);
  /* DS3: أكمله غيره: تُغلق حين يفتح صاحبها الصفحة، لا في «القيادة» */
  const keep3 = await page.evaluate(() => localStorage.getItem('manzuma_wb_v4'));
  await page.evaluate(() => { location.hash = '#today'; localStorage.setItem('wb_nav_mode', 'lead'); });
  await patch((d) => { d.council_reqs.find(r => r.id === 'r3').task_id = null; d.council_reqs.find(r => r.id === 'r3').status = 'done'; d.tasks = d.tasks.filter(t => t.id !== 'tk3'); });
  await go(page, '#council?id=ca'); check(!(await tasks())[0].done, 'DS3: «القيادة» لا تكتب');
  await setMode(page, 'ops'); await go(page, '#today'); await go(page, '#council?id=ca'); await page.waitForTimeout(500);
  check((await tasks())[0].done && /مكتمل/.test(await sayOf(page)), 'DS3: فتح صاحبها الصفحة يغلقها');
  await clearToasts(page);
  /* DS6: عدد المقاعد من نموذج المجلس */
  await page.evaluate(v => localStorage.setItem('manzuma_wb_v4', v), keep3); await reload(page);
  await patch((d) => { d.council_reqs.find(r => r.id === 'r3').task_id = null; d.tasks = d.tasks.filter(t => t.id !== 'tk3'); });
  await go(page, '#council?id=ca'); await page.locator('[data-gv-gear]').click(); await page.waitForTimeout(400);
  await page.locator('[data-act="edit"], [data-a="edit"]').first().click(); await page.waitForTimeout(500);
  await page.locator('.modal[data-open="true"] [data-name="seat_count"], .modal[data-open="true"] [name="seat_count"]').first().fill('5'); await confirmModal(page);
  check(/المقعد 5: شاغر/.test((await tasks())[0].title), 'DS6: عدد المقاعد من نموذج المجلس يصل إلى المهمة', JSON.stringify((await tasks()).map(t => t.title)));
  await page.evaluate(v => localStorage.setItem('manzuma_wb_v4', v), keep3); await reload(page);
  await patch((d) => { d.council_reqs.find(r => r.id === 'r3').task_id = null; d.tasks = d.tasks.filter(t => t.id !== 'tk3'); });
  await patch((d) => { const t = d.tasks.find(x => /^أكمل مجلس/.test(x.title)); t.title += ' ثم أبلغ الرئيس'; });
  await go(page, '#council?id=ca');
  for (let i = 0; i < 3 && !(await DB(page)).council_reqs.some(r => r.id === 'r3' && r.status === 'done'); i++) { await clearToasts(page); await page.locator('[data-gv-host="reqs"] [data-req="r3"] [data-status]').click(); await page.waitForTimeout(700); }
  T1 = await tasks();
  check(/^مكتمل/.test(await sayOf(page)) && !T1[0].done && /ثم أبلغ الرئيس$/.test(T1[0].title), 'W2: النص المعدّل باليد لا يُغلق ولا يُستبدل', JSON.stringify(T1));
  await reset();

  /* W3 */
  await patch((d, on) => { d.tasks.push({ id: 'old', title: 'أكمل مجلس «المجلس التنفيذي لمنظومة» — المقاعد: المقعد 6: شاغر', link_level: 'council', link_id: 'ca', due_date: on, assignee: 'أحمد', done: false }); d.council_reqs.push({ id: 'z4', council_id: 'cc', title: 'الميثاق', status: 'pending', sort_order: 1 }); }, day(9));
  await go(page, '#reqs?f_o='); await page.locator('[data-request-all]').click(); await page.waitForTimeout(400);
  const dlg = page.locator('.modal[data-open="true"]');
  check(/مهمة مفتوحة/.test(await dlg.innerText()) && /يُطبَّقان على كل المهام/.test(await dlg.innerText()) && await dlg.locator('input[type="date"]').inputValue() === '', 'W3: النافذة تقول إن القيم للمفتوحة أيضاً', short(await dlg.innerText()));
  await dlg.locator('input[name="assignee"], input[type="text"]').first().fill('متابع جديد'); await dlg.locator('input[type="date"]').fill(day(40)); await confirmModal(page);
  T1 = await tasks();
  check(T1.length === 2 && T1.every(t => t.assignee === 'متابع جديد' && t.due_date === day(40)) && T1.some(t => t.id === 'old'), 'W3: المسؤول والموعد على الجديدة والمفتوحة بلا تكرار', JSON.stringify(T1.map(t => [t.id, t.assignee, t.due_date])));
  await undo(page); T1 = await tasks();
  check(T1.length === 1 && T1[0].assignee === 'أحمد' && T1[0].due_date === day(9) && /المقعد 6: شاغر$/.test(T1[0].title), 'W3: «تراجع» يعيد القيم السابقة', JSON.stringify(T1));
  await reset();

  /* W5 وnav-7 */
  for (const views of [['tree'], []]) {
    await page.evaluate(v => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', views: v, rows: [{ council_id: 'ca', role: 'viewer' }, { council_id: 'cb', role: 'viewer' }] })), views);
    await reload(page); await go(page, '#council?id=ca&sec=compare');
    const hrefs = await page.$$eval('[data-council-page] a[href^="#"]', xs => [...new Set(xs.map(x => x.getAttribute('href')))]);
    /* T4 ب: صفحة الكيان لكل من دخل: اسمه رابط، ويفتح مجالسه المرئية لا باباً مغلقاً */
    check(hrefs.some(h => /^#org\?o=org_m/.test(h)), `W5: views=[${views}] الكيان رابط إلى صفحته`, hrefs.join(' '));
    await go(page, hrefs.find(h => /^#org\?o=org_m/.test(h)) || '#x');
    check(await page.locator('[data-org="org_m"] .cc-card').count() === 2 && !/غير متاح/.test(await rootOf(page)) && await page.locator('[data-org] [data-pf-works], [data-org] [data-entity-verdict]').count() === 0, 'W5: وتعرض مجلسيه بلا أعمال ولا محافظ', short(await rootOf(page), 200));
    const dead = [];
    for (const h of hrefs) { await go(page, '#council?id=ca'); await clearToasts(page); await go(page, h); if (/غير متاحة لحسابك/.test(await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.innerText).join()))) dead.push(h); }
    check(!dead.length, `W5: كل رابط في الصفحة يفتح (${hrefs.length})`, dead.join(' '));
  }
  await page.evaluate(() => localStorage.removeItem('mw-local-access')); await reset();
}

async function access(page) {
  console.log(`${TAG} (i) بلا «المحافظ»، والمجلس المحجوب`);
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', views: ['tree'], rows: [{ council_id: 'ca', role: 'viewer' }] })));
  await reload(page); await go(page, '#council?id=ca');
  const t = short(await page.locator('[data-council-page]').innerText().catch(() => ''), 5000);
  check(/المقاعد/.test(t) && /المتطلبات/.test(t) && /مهام المجلس/.test(t), 'يرى المقاعد والمتطلبات والمهام', t.slice(0, 200));
  check(await page.locator('[data-gv-sec="works"],[data-gv-sec="links"],[data-gv-dec],[data-now="work"],[data-now="decision"]').count() === 0 && !/بوابة العملاء|الأعمال \d|عمل واحد/.test(t), 'لا أعمال ولا روابط ولا قرارات ولا صفر مكانها', t.slice(0, 400));
  check(/أعمال المجلس غير متاحة لحسابك/.test(t), 'والسبب مكتوب');
  check(await page.locator('[data-gv-sec="compare"]').count() === 0, 'يرى مجلساً واحداً: لا مقارنة ولا «بلا مجلس»');
  check(await page.locator('[data-council-page] :is([data-gv-request],[data-fill],[data-add],[data-gv-schedule],[data-gv-gear])').count() === 0, 'المشاهد بلا أزرار كتابة');
  await go(page, '#council?id=nope'); const a = await txt(page, '#app-root');
  await go(page, '#council?id=cc'); const b = await txt(page, '#app-root');
  check(a === b && /غير متاح لك/.test(b) && !/رواد/.test(await page.title()), 'المحجوب والمفقود رسالة واحدة بلا اسم', `${b} | ${await page.title()}`);
  await page.evaluate(() => localStorage.removeItem('mw-local-access')); await reload(page);
}

const STEPS = [header, redirects, links, seatsReqs, complete, works, levels, edges, review, lead, access];
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: SHOTS ? 2 : 1, ...(vp.width < 500 ? { hasTouch: true } : {}) });
    await ctx.clock.install({ time: NOW });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (localStorage.getItem('e2e_seeded_t4a')) return;
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      localStorage.setItem('wb_nav_mode', 'ops');
      localStorage.setItem('e2e_seeded_t4a', '1');
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(500);
    for (const s of STEPS.filter(s => !process.env.ONLY || process.env.ONLY.split(',').includes(s.name))) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
      await clearToasts(page).catch(() => {});
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص صفحة المجلس (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص صفحة المجلس سليم.');
