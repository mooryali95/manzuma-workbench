/**
 * tests/e2e/ruya-link.e2e.mjs  (المرحلة 2: الربط بـ«رؤية»)
 * فحص طرفي بـ«رؤية» مزيّفة في الوضع المحلي (localStorage['mw-local-ruya']، لا شبكة):
 *  (a) «الإدارة ← الربط بـ«رؤية»»: تحميل الكتالوج ← اقتراح شركة الكيان واعتماده ← اقتراح عمل واعتماده ← اختيار يدوي ← مزامنة.
 *  (b) تبويب المالية للعمل: الأرقام من اللقطة، وختم «المصدر: رؤية · بتاريخ …»، ولا «بيانات قديمة».
 *  (c) as_of أقدم من ساعة ← «حدّث الآن» ← شارة «بيانات قديمة».
 *  (d) تقرير الفروقات: صف العمل مظلل (20٪) وتصدير CSV.
 *  (e) صحة البيانات: «متعاقد بلا ربط»؛ وبيت الكيان: 🔗 2 · ⚠ 1؛ وشارة العمل.
 *  (f) «بلا مالية» من الصفحة يغيّر الشارة إلى «—».
 *  (g) مستخدم بلا «المالية»: لا مبالغ في الصفحة ولا في المتجر، والشارة باقية.
 *  (i) v6.76 «أوامر التغيير من رؤية»: القائمة بعد المزامنة، «اعتماد» بتأكيد ← «يُرسل» ← بعد المزامنة «سُجّل في «رؤية»»،
 *      ولا مبالغ، و«بيانات قديمة»، ومخاطر «رؤية» مستوردة مرة واحدة؛ ومستخدم مشاهد: للاطلاع فقط بلا أزرار.
 *  (h) 390px: لا تمرير أفقي في صفحة الربط ولا في التبويب (مع قسم أوامر التغيير). ولا أخطاء JavaScript.
 *   node tests/e2e/ruya-link.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222', P3 = '33333333-3333-4333-8333-333333333333';
const FIXTURE = {
  orgs: [{ id: 'o1', name_ar: 'شركة منظومة', kind: 'company', has_finance: true, ruya_company_id: null, sort_order: 1, status: 'active' }],
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'o1' },
    { id: 'council_smoke', name_ar: 'مجلس الفحص', icon: '🧪', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_smoke', key: 'smoke', name_ar: 'محفظة الفحص', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_smoke' }],
  concepts: [{ id: 'c1', name: 'خط المالية', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع المالية', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active', client_status: 'contracted' },
    { id: 'w2', name: 'منصة الحوكمة', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' },
    { id: 'w3', name: 'برنامج التدريب الداخلي', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }],
  project_phases: [], individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  finance: [{ item_id: 'w1', currency: 'SAR', budget: 100000, spent: 85000, value_kind: 'level' }]
};
const sum = (bac, ce) => ({ currency: 'SAR', contract_value: 1000000, approved_change_orders: 50000, effective_contract_value: 1050000,
  bac, counted_expenses: ce, committed: 120000, invoiced: 100000, collected: 300000, outstanding: 650000,
  pv: 400000, ev: 360000, cpi: 1.125, eac: 711111.11, data_quality_flags: [], computed_at: new Date().toISOString() });
const feed = (asOf) => ({ as_of: asOf,
  companies: [{ id: 'cc000000-0000-4000-8000-000000000001', name: 'شركة منظومة', status: 'active', gov_org_id: null }],
  projects: [
    { id: P1, company_id: 'cc000000-0000-4000-8000-000000000001', name: 'مشروع الماليه', currency: 'SAR', status: 'active', gov_item_id: null },
    { id: P2, company_id: 'cc000000-0000-4000-8000-000000000001', name: 'تطوير منصّة حوكمة', currency: 'SAR', status: 'active', gov_item_id: null },
    { id: P3, company_id: 'cc000000-0000-4000-8000-000000000001', name: 'مستودع البيانات', currency: 'SAR', status: 'active', gov_item_id: null }],
  summaries: { [P1]: sum(120000, 85000), [P2]: sum(50000, 10000) },
  /* v6.76: op change_orders و op risks (العقد v1) */
  change_orders: [
    { id: CO1, project_id: P1, gov_item_id: 'w1', description: 'إضافة غرفة تحكم', change_type: 'scope_addition', amount_impact: 77000, duration_impact: 14, status: 'proposed', gov_decision_id: null, created_at: '2026-11-20T08:00:00Z' },
    { id: CO2, project_id: P1, gov_item_id: 'w1', description: 'تمديد التوريد', change_type: 'timeline', amount_impact: 0, duration_impact: 21, status: 'approved', gov_decision_id: 'gov-old', created_at: '2026-11-10T08:00:00Z' }],
  risks: [
    { id: RK1, project_id: P1, gov_item_id: 'w1', portfolio_id: null, gov_org_id: null, title: 'تأخر توريد المعدات', description: 'المورد الرئيسي', probability: 'high', impact: 'very_high', category: 'schedule', status: 'open', mitigation_plan: 'مورد بديل', owner: 'سارة', financial_impact: 30000 },
    { id: RK2, project_id: null, gov_item_id: null, portfolio_id: 'pf', gov_org_id: 'o1', title: 'خطر محفظة', probability: 'low', impact: 'low', status: 'open' }] });
const CO1 = 'c0000000-0000-4000-8000-0000000000c1', CO2 = 'c0000000-0000-4000-8000-0000000000c2';
const RK1 = 'aaaaaaaa-0000-4000-8000-000000000001', RK2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const AMOUNT_RE = /120[,٬]?000|1[,٬]?050[,٬]?000|ر\.س/;
const RUYA = '#admin?tab=ruya';
const FIN1 = '#item?id=w1&tab=finance';

/* ─── أدوات ────────────────────────────────────────────────── */
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
async function gotoHash(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForTimeout(600);
}
async function reload(page, h) {
  await page.reload();
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  if (h) await gotoHash(page, h);
  await page.waitForTimeout(400);
}
const setFeed = (page, asOf) => page.evaluate(f => localStorage.setItem('mw-local-ruya', JSON.stringify(f)), feed(asOf));
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const lsLinks = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')).fin_links || []);

async function a_link(page) {
  console.log(`${TAG} (a) صفحة الربط`);
  await setFeed(page, new Date().toISOString());
  await gotoHash(page, RUYA);
  check(await page.locator('.adm-tabs [data-tab="ruya"]').count() === 1, 'تبويب «الربط بـ«رؤية»» ظاهر للمالك');
  await page.locator('[data-act="catalog"]').click();
  await page.waitForTimeout(700);
  check(/3 مشروع/.test(await page.locator('[data-ruya-cat]').innerText()), 'الكتالوج محمَّل');
  check(await page.locator('[data-company-sugg]').count() === 1, 'اقتراح شركة الكيان');
  await page.locator('[data-act="org-approve"]').click();
  await page.waitForTimeout(600);
  check(await page.evaluate(() => window.__mw.store.orgById('o1').ruya_company_id) === 'cc000000-0000-4000-8000-000000000001', 'رُبط الكيان بالشركة');
  const links = await lsLinks(page);
  check(links.some(l => l.item_id === 'w1' && l.status === 'suggested' && l.ruya_project_id === P1), 'اقتراح w1 ← P1', JSON.stringify(links));
  check(!links.some(l => l.item_id === 'w3'), 'لا اقتراح لعمل بلا نظير');
  check(await page.locator('[data-work="w1"] [data-ruya-status="suggested"]').count() === 1, 'شارة ⏳ للاقتراح');
  await page.locator('[data-work="w1"] [data-act="approve"]').click();
  await page.waitForTimeout(600);
  await page.locator('[data-work="w2"] select[data-act="pick"]').selectOption(P2);
  await page.waitForTimeout(600);
  const l2 = await lsLinks(page);
  check(l2.find(l => l.item_id === 'w1')?.status === 'linked' && l2.find(l => l.item_id === 'w2')?.ruya_project_id === P2, 'اعتماد واختيار يدوي', JSON.stringify(l2));
  await page.locator('[data-act="sync"]').click();
  await page.waitForTimeout(700);
  check(await page.evaluate(() => window.__mw.store.full.fin_snapshot.length) === 2, 'لقطتان بعد المزامنة');
}

async function b_card(page) {
  console.log(`${TAG} (b) بطاقة الأرقام`);
  await gotoHash(page, FIN1);
  const card = page.locator('[data-fin="ruya"]');
  const txt = await card.innerText().catch(() => '');
  check(/120[,٬]000/.test(txt) && /85[,٬]000/.test(txt), 'الأرقام من اللقطة', short(txt));
  check(/المصدر: رؤية · بتاريخ/.test(txt), 'ختم المصدر والتاريخ');
  check(await card.locator('[data-ruya-stale]').count() === 0, 'لا «بيانات قديمة» للقطة الحديثة');
  check(await page.locator('[data-ruya-chip] [data-ruya-status="linked"]').count() === 1, 'شارة 🔗 في رأس العمل');
}

async function c_stale(page) {
  console.log(`${TAG} (c) بيانات قديمة`);
  await setFeed(page, new Date(Date.now() - 2 * 3600e3).toISOString());
  await page.locator('[data-a="ruya-refresh"]').click();
  await page.waitForTimeout(800);
  check(await page.locator('[data-fin="ruya"] [data-ruya-stale]').count() === 1, 'شارة «بيانات قديمة» بعد ساعة');
}

async function d_parallel(page) {
  console.log(`${TAG} (d) تقرير الفروقات`);
  await gotoHash(page, RUYA);
  const row = page.locator('[data-par="w1"]');
  check(await row.count() === 1 && /is-over/.test(await row.getAttribute('class') || ''), 'صف w1 مظلل (فرق 20٪)');
  check(/20%/.test(await row.innerText().catch(() => '')), 'النسبة 20٪');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.locator('[data-act="csv"]').click()]);
  check(dl && /^ruya-parallel-\d{4}-\d{2}-\d{2}\.csv$/.test(dl.suggestedFilename()), 'تصدير CSV باسم مؤرَّخ');
}

/* (d2) المشروع يغيب من «رؤية» ← «غير متاح» بلا أرقام (لا «قديمة» فقط)، ثم يعود */
async function d2_unavailable(page) {
  console.log(`${TAG} (d2) غير متاح`);
  const f = feed(new Date().toISOString()); delete f.summaries[P1];
  await page.evaluate(x => localStorage.setItem('mw-local-ruya', JSON.stringify(x)), f);
  await gotoHash(page, FIN1);
  await page.locator('[data-a="ruya-refresh"]').click();
  await page.waitForTimeout(800);
  const card = page.locator('[data-fin="ruya"]');
  check(await card.locator('[data-ruya-unavailable]').count() === 1, '«غير متاح» بعد غياب المشروع من رؤية');
  check(!AMOUNT_RE.test(await card.innerText().catch(() => '')), 'لا مبالغ في البطاقة غير المتاحة');
  await setFeed(page, new Date().toISOString());
  await page.locator('[data-a="ruya-refresh"]').click();
  await page.waitForTimeout(800);
  check(await card.locator('[data-ruya-unavailable]').count() === 0, 'تعود الأرقام حين يعود المشروع');
}

async function i_change_orders(page) {
  console.log(`${TAG} (i) أوامر التغيير من رؤية`);
  await setFeed(page, new Date().toISOString());
  await gotoHash(page, FIN1);
  await page.locator('[data-a="ruya-refresh"]').click();
  await page.waitForTimeout(800);
  const sec = page.locator('[data-fin="change-orders"]');
  check(await sec.count() === 1, 'قسم «أوامر التغيير من رؤية» ظاهر للعمل المربوط');
  check(await sec.locator('[data-co-row]').count() === 2, 'أمران من «رؤية»');
  const row1 = sec.locator(`[data-co-row="${CO1}"]`);
  check(await row1.getAttribute('data-co-phase') === 'pending', 'المقترح بانتظار قرار المجلس');
  check(/إضافة نطاق/.test(await row1.innerText()) && /\+14 يوم/.test(await row1.innerText()), 'النوع وأثر المدة', short(await row1.innerText()));
  check(await sec.locator(`[data-co-row="${CO2}"] [data-co-act]`).count() === 0, 'لا قرار على أمر معتمد في «رؤية»');
  check(!/77[,٬]?000|ر\.س/.test(await sec.innerText()), 'لا مبالغ في القسم');
  check(/المصدر: رؤية · بتاريخ/.test(await sec.innerText()) && await sec.locator('[data-co-stale]').count() === 0, 'ختم المصدر بلا «بيانات قديمة»');
  await row1.locator('[data-co-act="approved"]').click();
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(700);
  check(await sec.locator(`[data-co-row="${CO1}"]`).getAttribute('data-co-phase') === 'sending', 'بعد الاعتماد: يُرسل في المزامنة التالية');
  const dec = await page.evaluate(id => (window.__mw.store.full.decisions || []).find(d => d.ruya_change_order_id === id), CO1);
  check(dec?.change_verdict === 'approved' && /أمر تغيير/.test(dec.outcome || ''), 'القرار في سجل المجلس', JSON.stringify(dec));
  await page.locator('[data-a="ruya-refresh"]').click();
  await page.waitForTimeout(900);
  const r1 = sec.locator(`[data-co-row="${CO1}"]`);
  check(await r1.getAttribute('data-co-phase') === 'recorded' && /سُجّل في «رؤية»/.test(await r1.innerText()), 'بعد المزامنة: سُجّل في «رؤية»', short(await r1.innerText()));
  check(await r1.locator('[data-co-act]').count() === 0, 'لا قرار ثانٍ على الأمر نفسه');
  const risks = page.locator('[data-fin="risks"] [data-risk-src="ruya"]');
  check(await risks.count() === 1, 'خطر «رؤية» مستورد مرة واحدة (وخطر المحفظة بلا عمل لا يُستورد)');
  await page.locator('[data-a="ruya-refresh"]').click();
  await page.waitForTimeout(800);
  check(await risks.count() === 1, 'إعادة المزامنة لا تكرر الخطر');
  await setFeed(page, new Date(Date.now() - 2 * 3600e3).toISOString());
  await page.locator('[data-a="ruya-refresh"]').click();
  await page.waitForTimeout(800);
  check(await sec.locator('[data-co-stale]').count() === 1, '«بيانات قديمة» لأوامر التغيير بعد ساعة');
  await setFeed(page, new Date().toISOString());
  /* مستخدم مشاهد: للاطلاع فقط */
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', rows: [], all_councils: true })));
  await reload(page, FIN1);
  check(await page.locator('[data-fin="change-orders"] [data-co-readonly]').count() === 1, 'المشاهد: «للاطلاع فقط»');
  check(await page.locator('[data-fin="change-orders"] [data-co-act]').count() === 0, 'المشاهد: بلا «اعتماد» ولا «رفض»');
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await reload(page, FIN1);
}

async function e_health(page) {
  console.log(`${TAG} (e) صحة البيانات وبيت الكيان`);
  await gotoHash(page, '#admin?tab=data');
  const dh = await page.locator('[data-dh="ruya-unlinked"]').innerText().catch(() => '');
  check(/برنامج التدريب الداخلي/.test(dh) && !/مشروع المالية/.test(dh), '«متعاقد بلا ربط»: w3 فقط', short(dh));
  await gotoHash(page, '#org?o=o1');
  await page.locator('[data-og-about] > summary').click(); await page.waitForTimeout(300);   /* «عن الكيان» في «نظرة» */
  const og = await page.locator('[data-ruya-org]').innerText().catch(() => '');
  check(/مرتبط برؤية\s+2/.test(og) && /متعاقد بلا ربط\s+1/.test(og), 'بيت الكيان: 🔗 2 · ⚠ 1', short(og));
}

async function f_nofin(page) {
  console.log(`${TAG} (f) بلا مالية`);
  await gotoHash(page, RUYA);
  await page.locator('[data-work="w3"] [data-act="nofin"]').click();
  await page.waitForTimeout(600);
  check(await page.locator('[data-work="w3"] [data-ruya-status="no_finance"]').count() === 1, 'شارة «—» بعد «بلا مالية»');
}

async function g_masked(page) {
  console.log(`${TAG} (g) بلا صلاحية المالية`);
  await page.evaluate(() => localStorage.setItem('mw-local-finance', '0'));
  await reload(page, FIN1);
  const txt = await page.locator('#app-root').innerText();
  check(!AMOUNT_RE.test(txt), 'لا مبالغ في الصفحة');
  check(/المبالغ لمن يملك صلاحية «المالية»/.test(txt), 'نص الحجب ظاهر');
  check(await page.evaluate(() => (window.__mw.store.full.fin_snapshot || []).length) === 0, 'المتجر لا يحمل اللقطات');
  check(await page.locator('[data-ruya-chip] [data-ruya-status="linked"]').count() === 1, 'الشارة باقية بلا مبالغ');
  await page.evaluate(() => localStorage.setItem('mw-local-finance', '1'));
}

async function h_narrow(page) {
  console.log(`${TAG} (h) 390px`);
  await a_link(page);
  await gotoHash(page, RUYA);
  check(await noHScroll(page), 'لا تمرير أفقي في صفحة الربط');
  await gotoHash(page, FIN1);
  check(await page.locator('[data-fin="change-orders"] [data-co-row]').count() === 2, 'قسم أوامر التغيير ظاهر في 390px');
  check(await noHScroll(page), 'لا تمرير أفقي في تبويب المالية');
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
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
    await page.goto(`${base}/index.html#board`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const steps = vp.width === 390 ? [h_narrow] : [a_link, b_card, c_stale, d_parallel, d2_unavailable, i_change_orders, e_health, f_nofin, g_masked];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الربط بـ«رؤية» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الربط بـ«رؤية» سليم.');
