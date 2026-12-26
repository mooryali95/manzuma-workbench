/**
 * tests/e2e/cockpit-l5.e2e.mjs (L5 «قمرة القيادة»): أعلى «نظرة» جملة حكم واحدة وثلاثة أرقام
 *  (متأخر · معرّض · ينتظر قراري)، كل رقم رابط إلى قائمة (#structure?fh=…) عدد صفوفها = الرقم بالمستوى والصلاحية نفسها،
 *  والأسهم من ختم سابق مزروع (ولا سهم بلا ختم)، وتغيّر المستوى يغيّر الأرقام، والمحرر والمشاهد، و1280/390 بلا تمرير أفقي.
 *   node tests/e2e/cockpit-l5.e2e.mjs        (SHOTS=<dir> يحفظ l5-1280.png وl5-390.png لرأس اللوحة)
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

/* التواريخ نسبية إلى «اليوم» بتوقيت الرياض فلا يتقادم الفحص */
const TODAY = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const day = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);

const council = (id, name, org, kind, extra = {}) => ({ id, name_ar: name, icon: '🏛', sort_order: 10, is_active: true, status: 'active', org_id: org, kind, seat_count: 6, ...extra });
const work = (id, name, concept, extra = {}) => ({ id, name, entity_type: 'مشروع', parent_id: concept, is_active: true, status: 'active', ...extra });
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_c', name_ar: 'CMO', kind: 'company', sort_order: 2, is_active: true }],
  councils: [
    council('c_mf', 'مجلس تأسيس منظومة', 'org_m', 'founding'),
    council('c_me', 'المجلس التنفيذي لمنظومة', 'org_m', 'exec'),
    council('c_mt', 'مجلس أمناء منظومة', 'org_m', 'trustees'),
    council('c_ce', 'المجلس التنفيذي لـCMO', 'org_c', 'exec')],
  portfolios: [
    { id: 'pf_mf', key: 'f', name_ar: 'محفظة التأسيس', sort_order: 1, council_id: 'c_mf', kind: 'founding' },
    { id: 'pf_mg', key: 'g', name_ar: 'محفظة النمو', sort_order: 2, council_id: 'c_me', kind: 'growth' },
    { id: 'pf_mv', key: 'v', name_ar: 'محفظة الرؤية', sort_order: 3, council_id: 'c_mt', kind: 'vision' },
    { id: 'pf_cg', key: 'cg', name_ar: 'محفظة نمو CMO', sort_order: 4, council_id: 'c_ce', kind: 'growth' }],
  concepts: [
    { id: 'k_mf', name: 'مفهوم التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_mf', council_id: 'c_mf', is_active: true },
    { id: 'k_mg', name: 'مفهوم النمو', entity_type: 'مفهوم', portfolio_id: 'pf_mg', council_id: 'c_me', is_active: true },
    { id: 'k_mv', name: 'مفهوم الرؤية', entity_type: 'مفهوم', portfolio_id: 'pf_mv', council_id: 'c_mt', is_active: true },
    { id: 'k_cg', name: 'مفهوم نمو CMO', entity_type: 'مفهوم', portfolio_id: 'pf_cg', council_id: 'c_ce', is_active: true }],
  products: [{ id: 'w_app', name: 'تطبيق الأعضاء', entity_type: 'منتج', parent_id: 'k_mg', is_active: true, plan_lane: 'growth', plan_state: 'proposed', brand_id: 'br1' }],
  initiatives: [],
  projects: [
    work('w_gov', 'حوكمة التأسيس', 'k_mf'),
    work('w_late', 'منصة البيانات', 'k_mg', { plan_lane: 'growth', plan_state: 'approved' }),
    work('w_ok', 'برنامج الشراكات', 'k_mg'),
    work('w_vis', 'استشراف 2030', 'k_mv'),
    work('w_cmo', 'حملة CMO', 'k_cg'),
    work('w_cmo2', 'هوية CMO', 'k_cg')],
  project_phases: [
    { id: 'ph_late', item_id: 'w_late', name_ar: 'البناء', start_date: day(-60), end_date: day(-12), status: 'in_progress', sort_order: 1 },
    { id: 'ms_late', item_id: 'w_cmo', name_ar: 'إطلاق الحملة', start_date: day(-5), end_date: day(-5), status: 'not_started', is_milestone: true, sort_order: 1 },
    { id: 'ms_soon', item_id: 'w_ok', name_ar: 'توقيع الشراكة', start_date: day(10), end_date: day(10), status: 'not_started', is_milestone: true, sort_order: 1 },
    { id: 'ms_soon2', item_id: 'w_gov', name_ar: 'اعتماد اللائحة', start_date: day(20), end_date: day(20), status: 'not_started', is_milestone: true, sort_order: 1 },
    { id: 'ms_open', item_id: 'w_ok', name_ar: 'معلم بلا نهاية', start_date: day(-3), status: 'not_started', is_milestone: true, sort_order: 3 },
    { id: 'ph_c2', item_id: 'w_cmo2', name_ar: 'التنفيذ', start_date: day(-10), end_date: day(60), status: 'in_progress', sort_order: 1 },
    { id: 'ph_ok', item_id: 'w_ok', name_ar: 'التشغيل', start_date: day(-10), end_date: day(90), status: 'in_progress', sort_order: 2 },
    { id: 'ph_prop', item_id: 'w_app', name_ar: 'التصميم', start_date: '2027-01-10', end_date: '2027-03-30', status: 'not_started', plan_state: 'proposed', sort_order: 1 }],
  brands: [{ id: 'br1', name: 'براند الأعضاء', org_id: 'org_m', is_active: true }],
  entities: [], decisions: [],
  tasks: [
    { id: 't_today', title: 'مراجعة عرض الشراكة', link_level: 'council', link_id: 'c_me', due_date: TODAY, done: false, priority: 3, created_at: TODAY },
    { id: 't_cmo', title: 'مهمة CMO لليوم', link_level: 'council', link_id: 'c_ce', due_date: TODAY, done: false, created_at: TODAY },
    { id: 't_later', title: 'مهمة لاحقة', link_level: 'council', link_id: 'c_me', due_date: day(5), done: false, created_at: TODAY }],
  individuals: [{ id: 'ind_k', name_ar: 'خالد', affiliation: 'internal' }],
  council_seats: [{ id: 's1', council_id: 'c_me', seat_no: 1, individual_id: 'ind_k', status: 'confirmed' }],
  council_reqs: [
    { id: 'r1', council_id: 'c_mf', title: 'الميثاق أو اللائحة', status: 'pending', sort_order: 10 },
    { id: 'r2', council_id: 'c_me', title: 'الميثاق أو اللائحة', status: 'pending', sort_order: 10 },
    { id: 'r3', council_id: 'c_ce', title: 'الميثاق أو اللائحة', status: 'pending', due_on: day(-3), sort_order: 10 },
    { id: 'r4', council_id: 'c_mt', title: 'الميثاق أو اللائحة', status: 'done', sort_order: 10 }],
  annual_plans: [{ id: 'ap_all', year: 2027, purpose: 'منظومة متكاملة تُطلق نموها وتثبّت تأسيسها في 2027' }],
  annual_targets: [
    { id: 'at1', year: 2027, plan_id: 'ap_all', title: 'منتجات في التشغيل', unit: 'منتج', goal: 6, q1: 3, state: 'approved', sort_order: 1 },
    { id: 'at2', year: 2027, plan_id: 'ap_all', title: 'مجالس مكتملة', unit: 'مجلس', goal: 4, q1: 1, state: 'approved', sort_order: 2 },
    { id: 'at3', year: 2027, plan_id: 'ap_all', title: 'شراكات موقعة', unit: 'شراكة', goal: 10, q1: 7, state: 'proposed', sort_order: 3, item_id: 'w_ok' },
    { id: 'at4', year: 2027, plan_id: 'ap_all', title: 'رضا الأعضاء', unit: '%', goal: 85, q1: 62, state: 'approved', sort_order: 4 },
    { id: 'at5', year: 2027, plan_id: 'ap_all', title: 'إيراد متكرر', unit: 'عقد', goal: 12, q1: 2, state: 'proposed', sort_order: 5 },
    { id: 'at6', year: 2027, plan_id: 'ap_all', title: 'براندات مطلقة', unit: 'براند', goal: 3, state: 'proposed', sort_order: 6 },
    { id: 'at7', year: 2027, plan_id: 'ap_all', title: 'مؤشر الأثر', unit: 'نقطة', goal: null, state: 'tbd', sort_order: 7 }],
  mi_meetings: [{ id: 'mi1', title: 'اجتماع مجلس النمو', state: 'new', started_at: TODAY + 'T09:00:00Z', decisions: [], actions: [], participants: [], applied: {} },
    { id: 'mi2', title: 'اجتماع قديم', state: 'imported', started_at: day(-9) + 'T09:00:00Z', decisions: [], actions: [], participants: [], applied: {} }],
  /* L5: خطر أحمر بلا معالجة على عملين «على المسار» ← «معرّض للخطر» (أحدهما في CMO) */
  risks: [{ id: 'rk1', item_id: 'w_late', title: 'تأخر المورد', likelihood: 4, impact: 4, score: 16, status: 'open' },
    { id: 'rk2', item_id: 'w_ok', title: 'انسحاب شريك', likelihood: 4, impact: 4, score: 16, status: 'open' },
    { id: 'rk3', item_id: 'w_cmo2', title: 'تأخر الموافقة', likelihood: 5, impact: 4, score: 20, status: 'open' }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const hash = (page) => page.evaluate(() => decodeURIComponent(location.hash));
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(700); }
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const setAccess = (page, acc) => page.evaluate(a => { if (a) localStorage.setItem('mw-local-access', JSON.stringify(a)); else localStorage.removeItem('mw-local-access'); }, acc);
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(700); }
async function home(page, h = '#home?f_o=') { await gotoHash(page, h); await page.waitForSelector('[data-ck-pulse]', { timeout: 6000 }).catch(() => {}); }
const stats = (page) => page.$$eval('[data-ck-stat]', xs => Object.fromEntries(xs.map(x => [x.dataset.ckStat, { n: Number(x.dataset.n), href: x.getAttribute('href'), aria: x.getAttribute('aria-label'), arrow: x.querySelector('[data-ck-arrow]')?.dataset.ckArrow || null, shown: x.querySelector('.ck-stat-n')?.textContent.trim() }])));

/* لكل رقم: النقر ← القائمة، وعدد صفوفها = الرقم */
async function clickEach(page, label, h) {
  await home(page, h);
  const S = await stats(page);
  for (const k of ['late', 'risk', 'need']) {
    await home(page, h);
    await page.locator(`[data-ck-stat="${k}"]`).click();
    await page.waitForSelector(`[data-pulse-list="${k}"]`, { timeout: 6000 }).catch(() => {});
    const rows = await page.locator('[data-pulse-row]').count();
    const head = await page.locator('[data-pulse-count]').innerText().catch(() => '');
    check(/^#structure\?fh=/.test(await hash(page)) && rows === S[k].n && Number(head) === S[k].n,
      `${label}: «${k}» ${S[k].n} ← قائمة بـ${rows} صفاً`, `${await hash(page)} head=${head}`);
  }
  return S;
}

async function la(page) {
  console.log(`${TAG} (a) الجملة والأرقام الثلاثة في القمة`);
  await home(page);
  const v = await page.locator('[data-ck-verdict]').innerText().catch(() => '');
  check(/^(🟢|🟠|🔴)/.test(v.trim()) && /(على المسار|[يت]حتاج متابعة|[يت]حتاج تدخلك)/.test(v), 'جملة حكم واحدة', short(v));
  check(await page.locator('[data-ck-verdict]').count() === 1, 'جملة واحدة لا أكثر');
  const S = await stats(page);
  check(Object.keys(S).join(',') === 'late,risk,need', 'ثلاثة أرقام بالترتيب: متأخر · معرّض · ينتظر قراري', Object.keys(S).join(','));
  check(S.late.n === 2 && S.risk.n === 2, 'متأخر 2 ومعرّض 2 (بحكم الصحة الموحّد)', JSON.stringify(S));
  check(S.need.n >= 3, 'ينتظر قراري: احتياجات المالك كلها (لا حد 7)', S.need.n);
  const allNeeds = await page.locator('[data-ck-need]:not([data-ck-follow])').count();
  check(allNeeds === S.need.n, '«ينتظر قراري» = عدد «يحتاج قرارك» كاملاً', `${allNeeds} / ${S.need.n}`);
  check(/تحتاج تدخلك/.test(v) && /عملين متأخرين/.test(v), 'الجملة حتمية من الأعداد', short(v));
  check(Object.values(S).every(x => !x.arrow), 'بلا ختم سابق: لا سهم');
  check(Object.values(S).every(x => /افتح القائمة/.test(x.aria) && x.aria.includes(String(x.n))), 'aria-label بالرقم والوجهة');
  check(!/(ر\.س|ريال|SAR|﷼)/.test(await page.locator('[data-ck-pulse]').innerText()), 'بلا مبالغ');
  check(await overflow(page) <= 1, 'بلا تمرير أفقي', await overflow(page));
  await page.locator('[data-ck-stat="late"]').focus();
  await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  check(/^#structure\?fh=late/.test(await hash(page)), 'بلوحة المفاتيح: Enter يفتح القائمة', await hash(page));
}

async function lb(page) {
  console.log(`${TAG} (b) النقر على كل رقم ← قائمة بالعدد نفسه`);
  await clickEach(page, 'القمة');
  await home(page); await page.locator('[data-ck-stat="late"]').click(); await page.waitForTimeout(500);
  const lt = await page.$$eval('[data-pulse-row]', xs => xs.map(x => x.dataset.pulseType));
  check(lt.length && lt.every(t => t === 'late'), 'قائمة «متأخر» بلا «معلم متأخر»', lt.join(','));
  await home(page);
  check(await page.locator('[data-ck-need="milestone_late"]').count() >= 1, '«معلم متأخر» باقٍ منفصلاً في «يحتاج قرارك»');
  check(await overflow(page) <= 1, 'القائمة بلا تمرير أفقي', await overflow(page));
  for (const [h, back] of [['#structure?fh=risk&f_o=', '#home?f_o='], ['#structure?fh=late&f_o=org_c', '#home?f_o=org_c'], ['#structure?fh=late&f_o=org_c&bk=org', '#org?o=org_c&f_o=org_c'], ['#structure?fh=late&f_o=&bk=councils', '#councils?f_o=']]) {
    await gotoHash(page, h); await page.waitForSelector('[data-pulse-list]', { timeout: 6000 }).catch(() => {});
    const none = await page.locator('#ops-banner').count() === 0;
    const links = await page.$$eval('a', xs => xs.filter(a => a.offsetParent && /^العودة إلى /.test(a.textContent.trim())).map(a => a.getAttribute('href') + ' ' + a.textContent.trim()));
    const to = back.startsWith('#home') ? 'الملخص' : back.startsWith('#councils') ? 'الكيانات' : 'CMO';
    check(none && links.length === 1 && links[0] === `${back} العودة إلى ${to}`, `القيادة: بلا شريط تشغيل ورابط عودة واحد إلى ${back} باسم الصفحة`, `none=${none} ${links.join(',')}`);
  }
}

async function lc(page) {
  console.log(`${TAG} (c) الأسهم من ختم سابق مزروع`);
  await home(page);
  const S0 = await stats(page);
  const seeded = await page.evaluate(([n]) => {
    const all = JSON.parse(localStorage.getItem('mw-pulse-stamp') || '{}');
    const k = Object.keys(all).find(x => x.endsWith('#top'));
    if (!k) return null;
    all[k] = { day: '2000-01-01', cur: { late: 0, risk: 5, need: n }, prev: null, rule: 'h2' };   /* P3: بلا إصدار القاعدة يُترك سابق «متأخر» و«معرّض» */
    localStorage.setItem('mw-pulse-stamp', JSON.stringify(all));
    return k;
  }, [S0.need.n]);
  check(/^u:[^#]+#[a-z0-9]+#top$/.test(seeded || ''), 'مفتاح الختم بالمستخدم وبصمة الصلاحية والمستوى', seeded);
  await reload(page); await home(page);
  const S = await stats(page);
  check(S.late.arrow === 'up' && S.risk.arrow === 'down' && S.need.arrow === 'same', 'متأخر ↑ · معرّض ↓ · ينتظر =', `${S.late.arrow} ${S.risk.arrow} ${S.need.arrow}`);
  check(/ارتفع 2/.test(S.late.aria) && /انخفض 3/.test(S.risk.aria) && /بلا تغيّر/.test(S.need.aria), 'معنى السهم في aria-label', short(S.late.aria + ' | ' + S.risk.aria));
  await reload(page); await home(page);
  check((await stats(page)).late.arrow === 'up', 'السهم ثابت في اليوم نفسه بعد إعادة التحميل');
}

async function ld(page) {
  console.log(`${TAG} (d) تغيّر المستوى يغيّر الأرقام وقوائمها`);
  await home(page, '#home?f_o=org_c');
  const C = await stats(page);
  check(C.late.n === 1 && C.risk.n === 1, 'CMO: متأخر 1 ومعرّض 1', JSON.stringify({ l: C.late.n, r: C.risk.n }));
  check(/f_o=org_c/.test(C.late.href), 'الرابط يحمل المستوى', C.late.href);
  await clickEach(page, 'CMO', '#home?f_o=org_c');
  const M = await clickEach(page, 'منظومة', '#home?f_o=org_m');
  check(M.late.n === 1 && M.risk.n === 1, 'منظومة: متأخر 1 ومعرّض 1', JSON.stringify({ l: M.late.n, r: M.risk.n }));
}

async function le(page) {
  console.log(`${TAG} (e) المحرر والمشاهد`);
  await setAccess(page, { role: 'editor', rows: [{ council_id: 'c_ce', role: 'editor' }, { council_id: 'c_me', role: 'viewer' }] });
  await reload(page);
  const E = await clickEach(page, 'المحرر');
  await home(page);
  const actN = await page.locator('[data-ck-need]:not([data-ck-follow])').count();
  check(E.need.n === actN, 'المحرر: «ينتظر قراري» = ما يقدر على فعله وحده', `${E.need.n} / ${actN}`);
  await setAccess(page, { role: 'viewer', rows: [], all_councils: true });
  await reload(page);
  const V = await clickEach(page, 'المشاهد');
  await home(page); await page.locator('[data-ck-stat="need"]').click(); await page.waitForSelector('[data-pulse-list="need"]', { timeout: 6000 });
  const vt = await page.$$eval('[data-pulse-row]', xs => xs.map(x => x.dataset.pulseType));
  check(vt.length > 0 && vt.length === V.need.n, 'المشاهد: صفوف «ينتظر قراري» = الرقم (مهام اليوم المزروعة)', `${vt.length} / ${V.need.n}`);
  check(vt.every(t => t === 'task') && !vt.includes('late'), 'المشاهد: لا فعل على الأعمال؛ مهامه هو وحدها', vt.join(','));
  check(V.late.n === 2, 'المشاهد يرى المتأخر «للمتابعة» في العدد', V.late.n);
  await setAccess(page, { role: 'viewer', views: ['tree'], rows: [], all_councils: true });
  await reload(page);
  await home(page);   /* P1a: المحجوب لا يُعرض «0 متأخر»: لا خانة ولا حكم، بل «غير متاحة لحسابك» */
  check(await page.locator('[data-ck-stat="late"], [data-ck-stat="risk"]').count() === 0 && /غير متاحة لحسابك/.test(await page.locator('#app-root').innerText()), 'بلا «المحافظ»: لا خانة متأخر ولا معرّض، والحكم «غير متاحة لحسابك»');
  await setAccess(page, null); await reload(page);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_l5')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* R2: قمرة القيادة بطبقاتها في «التشغيل»؛ «القيادة» ملخص تنفيذي يفحصه modes-pages.e2e */
        sessionStorage.setItem('e2e_seeded_l5', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [la, lb, lc, ld, le]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (process.env.SHOTS) {
      await home(page); await page.waitForTimeout(400);
      await page.locator('[data-ck-pulse]').scrollIntoViewIfNeeded();
      const box = await page.locator('[data-cockpit]').boundingBox();
      await page.screenshot({ path: join(process.env.SHOTS, `l5-${vp.width}.png`), clip: { x: 0, y: Math.max(0, box.y - 80), width: vp.width, height: Math.min(vp.width > 600 ? 760 : 900, 2000) }, fullPage: true });
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص قمرة القيادة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص قمرة القيادة سليم.');
