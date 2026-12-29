/**
 * tests/e2e/modes-pages.e2e.mjs (R2 «الوضع يصل إلى الصفحة»)
 * الصفحات الخمس المشتركة (نظرة، المحافظ، المجالس، الخطة، اليوم) تختلف بالوضع في النص والـDOM:
 *  «القيادة» بلا خانات ولا «＋ إضافة»، و«التشغيل» بأدواته؛ الأرقام الثلاثة الكبيرة روابط إلى قوائم عدد صفوفها = الرقم؛
 *  القالب نفسه في القمة والكيان (data-exec-summary وكتله ≤ 7)؛ body[data-mode]؛ نص الشارة؛ البقاء بعد إعادة التحميل؛
 *  وعلى 390px بلا تمرير أفقي.
 *   node tests/e2e/modes-pages.e2e.mjs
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
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(900); }
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(900); }
async function setMode(page, m) {
  await page.evaluate(x => localStorage.setItem('wb_nav_mode', x), m);
  await reload(page);
}
/* نص الصفحة وDOMها بلا الترويسة، وما يُعدّ فيها */
const snap = (page) => page.evaluate(() => {
  const root = document.getElementById('app-root');
  const vis = (el) => !!el && !el.hidden && el.getClientRects().length > 0;
  const addBtns = [...document.querySelectorAll('button, a')].filter(b => vis(b) && /＋\s*إضافة/.test(b.textContent || ''));
  return {
    html: root.innerHTML.replace(/\s+/g, ' '),
    text: root.innerText.replace(/\s+/g, ' '),
    /* خانات الفلترة (data-gk) قراءة وتبقى في الوضعين؛ المعدود خانات الفعل */
    boxes: [...root.querySelectorAll('input[type="checkbox"]')].filter(x => !x.matches('[data-gk]')).length,
    add: addBtns.length,
    lead: !!root.querySelector('[data-lead-page], [data-exec-summary]')
  };
});

const PAGES = [['نظرة', '#home?f_o='], ['الأعمال', '#board?f_o='], ['الكيانات', '#councils'], ['كل المجالس', '#councils?gv=councils&f_o='], ['كل المحافظ', '#councils?gv=pf&f_o='], ['كل البراندات', '#councils?gv=brands&f_o='], ['الخطة', '#roadmap?pv=year'], ['اليوم', '#today']];

async function run(vp) {
  TAG = `[${vp.width}px]`;
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(f => {
    if (!sessionStorage.getItem('e2e_seeded')) {
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      sessionStorage.setItem('e2e_seeded', '1');
    }
  }, FIXTURE);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
  await page.goto(`${base}/index.html#home`);
  if (!await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false)) { fail('التطبيق لم يقلع: ' + errs.join(' | ')); await ctx.close(); return; }
  await page.waitForTimeout(800);

  console.log(`${TAG} (1) body[data-mode] والمفتاح والبقاء بعد التحميل`);
  check(await page.evaluate(() => document.body.dataset.mode) === 'lead', 'الافتراضي body[data-mode=lead]');
  const picked = () => page.$$eval('.mode-opt[aria-checked="true"]', x => x.map(b => b.dataset.mode).join());
  check(await picked() === 'lead', 'المفتاح على «القيادة»', await picked());
  const ops = page.locator('.mode-opt[data-mode="ops"]');
  if (await ops.isVisible()) { await ops.click(); await page.waitForTimeout(900); }
  else await setMode(page, 'ops');
  check(await page.evaluate(() => document.body.dataset.mode) === 'ops', 'التبديل ← body[data-mode=ops]');
  check(await picked() === 'ops', 'المفتاح على «التشغيل»', await picked());
  check(await page.locator('[data-exec-summary]').count() === 0, 'التبديل يعيد رسم الصفحة نفسها (لا ملخص تنفيذي في التشغيل)');
  await reload(page);
  check(await page.evaluate(() => document.body.dataset.mode) === 'ops' && await picked() === 'ops', 'الوضع يبقى بعد إعادة التحميل');

  console.log(`${TAG} (2) الصفحات: القيادة ≠ التشغيل`);
  const S = {};
  for (const m of ['lead', 'ops']) {
    await setMode(page, m);
    for (const [name, h] of PAGES) { await gotoHash(page, h); S[m + name] = await snap(page); }
  }
  for (const [name] of PAGES) {
    const L = S['lead' + name], O = S['ops' + name];
    check(L.html !== O.html && L.text !== O.text, `${name}: نص القيادة وDOMها غير التشغيل`);
    check(L.lead && !O.lead, `${name}: علامة صفحة القيادة في القيادة وحدها`);
    check(L.boxes === 0, `${name}: القيادة بلا خانات`, String(L.boxes));
    check(L.add === 0, `${name}: القيادة بلا «＋ إضافة»`, String(L.add));
    check(O.add > 0, `${name}: التشغيل فيه «＋ إضافة»`, String(O.add));
  }
  for (const name of ['الأعمال', 'اليوم']) check(S['ops' + name].boxes > 0, `${name}: التشغيل بخاناته`, String(S['ops' + name].boxes));

  console.log(`${TAG} (3) الملخص التنفيذي: الأرقام الكبيرة روابط إلى قوائم بعدد صفوفها`);
  await setMode(page, 'lead');
  for (const [label, h] of [['القمة', '#home?f_o='], ['الكيان', '#home?f_o=org_m']]) {
    await gotoHash(page, h);
    const nums = await page.$$eval('[data-exec-num]', xs => xs.map(x => ({ k: x.dataset.execNum, n: Number(x.dataset.n), href: x.getAttribute('href') })));
    check(nums.map(x => x.k).join(',') === 'late,risk,need', `${label}: ثلاثة أرقام (متأخر · معرّض · يحتاج انتباهك)`, JSON.stringify(nums));
    for (const x of nums) {
      /* R4: في «القيادة» النقر يفتح درج التفصيل بالعدد نفسه (لا صفحة تشغيل)، ورابط الرقم يبقى قائمة التشغيل بالعدد نفسه */
      await gotoHash(page, h);
      await page.locator(`[data-exec-num="${x.k}"]`).click();
      await page.waitForFunction(() => !!document.querySelector('.dd [data-dd-count]'), null, { timeout: 6000 }).catch(() => {});
      const dd = Number(await page.locator('.dd [data-dd-count]').getAttribute('data-dd-count').catch(() => -1));
      check(dd === x.n && (await page.evaluate(() => location.hash.split('?')[0])) === h.split('?')[0], `${label}: «${x.k}» ${x.n} ← درج بـ${dd} صفاً في الصفحة نفسها`);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.dd-root'), null, { timeout: 4000 }).catch(() => {});
      await gotoHash(page, x.href);
      /* T1: «يحتاج انتباهك» (need) رابطه الطابور نفسه */
      const q = x.k === 'need';
      await page.waitForSelector(q ? '[data-queue-count]' : `[data-pulse-list="${x.k}"]`, { timeout: 6000 }).catch(() => {});
      const rows = await page.locator(q ? '[data-queue-row]' : '[data-pulse-row]').count();
      check(rows === x.n, `${label}: «${x.k}» ${x.n} ← قائمة التشغيل بـ${rows} صفاً`);
    }
  }
  await gotoHash(page, '#home?f_o=');
  const lateN = Number(await page.locator('[data-exec-num="late"]').getAttribute('data-n'));
  const riskN = Number(await page.locator('[data-exec-num="risk"]').getAttribute('data-n'));
  await gotoHash(page, '#board?f_o=');
  const one = await page.locator('[data-one-late]').first().evaluate(x => ({ late: Number(x.dataset.oneLate), risk: Number(x.dataset.oneAt_risk) }));
  check(one.late === lateN && one.risk === riskN, 'الرقمان = عدّاد المستوى الواحد (levelTally) في «المحافظ»', JSON.stringify({ lateN, riskN, one }));
  await gotoHash(page, '#home?f_o=');
  const verdict = await page.locator('[data-exec-verdict]').textContent();
  check(/^Value\u200F (على المسار|تحتاج تدخلك)،/.test(verdict.trim()), 'جملة الحكم الواحدة في القمة', verdict);

  console.log(`${TAG} (3b) الفلترة قراءة: فلاتر لوحة الخطة تعمل في «القيادة»، وأدوات التحرير غائبة`);
  await gotoHash(page, '#roadmap?view=board&year=2027');
  await page.waitForTimeout(800);
  const fbtn = page.locator('.fp-gbtn[data-g="bl"]').first();
  if (await fbtn.count()) await fbtn.click();
  const opt = page.locator('input[data-gk="bl"]').first();
  check(await opt.count() > 0, 'القيادة: خيارات فلتر اللوحة موجودة');
  if (await opt.count()) {
    const v = await opt.getAttribute('value');
    await opt.check(); await page.waitForTimeout(400);
    await page.locator('[data-done]:visible').first().click().catch(() => {}); await page.waitForTimeout(900);
    check(new RegExp('bl=' + v).test(decodeURIComponent(await page.evaluate(() => location.hash))), 'القيادة: الفلتر يضبط الرابط', await page.evaluate(() => location.hash));
  }
  await gotoHash(page, '#roadmap?view=annual&year=2027');
  check(await page.locator('[data-ap-edit], [data-ap-unlink], [data-ap-add], [data-ap-link]').count() === 0, 'القيادة: المستهدفات بلا تحرير ولا ربط');
  await gotoHash(page, '#roadmap?view=formation&year=2027');
  check(await page.locator('[data-found-attach], [data-found-detach], [data-found-project], [data-found-council]').count() === 0, 'القيادة: التأسيس بلا ربط ولا إنشاء');

  console.log(`${TAG} (4) القالب نفسه في القمة والكيان، وسبع كتل على الأكثر`);
  const shape = async () => page.$$eval('[data-exec-summary] > [data-exec-block]', xs => xs.map(x => x.dataset.execBlock));
  await gotoHash(page, '#home?f_o=');
  const top = await shape();
  await gotoHash(page, '#home?f_o=org_m');
  const ent = await shape();
  check(top.length <= 7 && ent.length <= 7, 'سبع كتل على الأكثر', top + ' | ' + ent);
  check(ent.length >= 5 && ent.every((k, i) => top[i] === k), 'الكيان بالكتل نفسها وترتيبها', top + ' | ' + ent);
  check(await page.locator('[data-exec-summary] table, [data-exec-summary] input[type="checkbox"]').count() === 0, 'الملخص بلا جداول ولا خانات');
  check(await page.locator('[data-exec-need]').count() <= 7, '«يحتاج قرارك» سبعة على الأكثر');
  await gotoHash(page, '#org?o=org_m&f_o=org_m');
  check(await page.locator('[data-org-name]').count() === 1 && await page.locator('[data-og-done]').count() === 0, 'الكيان في القيادة بلا مهام بخانات');
  await setMode(page, 'ops');
  await gotoHash(page, '#home?f_o=org_m');
  check(await page.locator('[data-exec-summary]').count() === 0 && await page.locator('[data-cockpit]').count() === 1, 'ملخص الكيان في التشغيل: القمرة بأدواتها');

  console.log(`${TAG} (5) بلا تمرير أفقي`);
  for (const m of ['lead', 'ops']) {
    await setMode(page, m);
    for (const [name, h] of PAGES) { await gotoHash(page, h); check(await overflow(page) <= 1, `${m} · ${name}: بلا تمرير أفقي`, String(await overflow(page))); }
  }
  check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
  await ctx.close();
}

const browser = await chromium.launch();
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    try { await run(vp); } catch (e) { fail('استثناء: ' + short(e.stack || e.message, 400)); }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الوضع في الصفحات (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الوضع في الصفحات سليم.');
