/**
 * tests/e2e/finance.e2e.mjs  (v6.70 · v6.71: مصدر واحد للحقيقة — المبالغ من «رؤية»)
 * فحص طرفي (end to end) لـ «التكلفة والقيمة والمخاطر»:
 *  (a) v6.71: لا إدخال ولا عرض للمبالغ (الميزانية والصرف والقيمة بالمبلغ) ولا نسبة صرف؛ بطاقة «المالية من رؤية — تُربط في المرحلة 2»؛
 *      وبيانات wb_item_finance القديمة باقية في قاعدتها (لا حذف)، ومحاولة كتابة مبلغ لا تصل للتخزين.
 *  (b) القيمة «عالٍ» + مؤشر أثر (KPI) تبقى بعد إعادة التحميل.
 *  (c) مستخدم بلا صلاحية المالية: لا مبالغ ولا حقولها، والمتجر لا يحملها.
 *  (d) خطر 4×4 بلا معالجة ← درجة 16 حمراء + «خطر أحمر مفتوح بلا معالجة»؛ (e) بيت المحفظة: 3 بطاقات وعدد الحمراء 1؛
 *      ثم المعالجة تزيل التحذير.
 *  (f) «كل المحافظ»: مصفوفة القيمة مقابل التكلفة تعرض بطاقة «المالية من رؤية»، ولا عمود «الصرف٪»، وعمودا المخاطر والقيمة باقيان.
 *  (g) 390px: لا تمرير أفقي في التبويب ولا في المصفوفة. ولا أخطاء JavaScript.
 *  (h) UX-4/5 أفعال الخطر: الحجب بلا «المالية»؛ «تحويل إلى مهمة» (مهمة مربوطة بالعمل وفي سجلها risk_id، بلا عمود جديد)
 *      و«تعيين مالك» و«تعليم كمعالَج» مع «تراجع»؛ التحديد المتعدد بمعاينة واحدة ثم تراجع واحد؛ ولا تمرير أفقي على 390px.
 *   node tests/e2e/finance.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 * مثل scope.e2e.mjs: خادم ثابت، و config.js يُقدَّم بالوضع المحلي داخل الفحص فقط.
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

/* ─── البيانات: مجلسان، محفظة بخط وعملين؛ w1 بمرحلة يدوية إنجازها 40% ─── */
const FIXTURE = {
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' },
    { id: 'council_smoke', name_ar: 'مجلس الفحص', icon: '🧪', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_smoke', key: 'smoke', name_ar: 'محفظة الفحص', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_smoke' }],
  concepts: [{ id: 'c1', name: 'خط المالية', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع المالية', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' },
    { id: 'w2', name: 'مشروع ثانٍ', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }],
  project_phases: [{ id: 'ph1', item_id: 'w1', name: 'التنفيذ', status: 'in_progress', progress: 40, sort_order: 1 }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  /* بيانات مالية قديمة (قبل v6.71): تبقى في قاعدتها للتشغيل الموازي، ولا تُعرض */
  finance: [{ item_id: 'w1', currency: 'SAR', budget: 100000, spent: 85000, value_kind: 'level', value_level: null }]
};
const AMOUNT_RE = /100[,٬]?000|85[,٬]?000|ر\.س/;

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
const FIN = '#item?id=w1&tab=finance';
const pctText = (page) => page.locator('[data-fin="budget"] [data-pct]').innerText().catch(() => '');
const tone = (page) => page.locator('[data-fin="budget"] .fin-bar').getAttribute('data-tone').catch(() => '');
async function saveFin(page, vals) {
  for (const [k, v] of Object.entries(vals)) {
    const el = page.locator(`[data-fin] [data-f="${k}"]`);
    if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption(v); else await el.fill(String(v));
  }
  await page.locator('[data-a="fin-save"]').click();
  await page.waitForFunction(values=>{
    const row=JSON.parse(localStorage.getItem('manzuma_wb_v4')).finance.find(r=>r.item_id==='w1');
    return Object.entries(values).every(([k,v])=>row?.[k]===v);
  },vals);
}

async function a_budget(page) {
  console.log(`${TAG} (a) v6.71: المبالغ من «رؤية» — لا إدخال ولا عرض، والبيانات باقية`);
  await gotoHash(page, FIN);
  check(await page.locator('.it-tab.on').innerText().then(t => /المالية والمخاطر/.test(t)), 'تبويب «المالية والمخاطر» مفتوح');
  const card = page.locator('[data-fin="budget"][data-fin-placeholder]');
  check(await card.count() === 1, 'بطاقة الميزانية بديلة');
  check(/المالية من رؤية — تُربط في المرحلة 2/.test(await card.innerText().catch(() => '')), 'نص «المالية من رؤية — تُربط في المرحلة 2»');
  check(await page.locator('[data-f="budget"], [data-f="spent"], [data-f="value_amount"], input[name="fin-vk"][value="amount"]').count() === 0, 'لا حقول للمبالغ');
  check(await pctText(page) === '' && await page.locator('[data-fin="budget"] .fin-bar').count() === 0, 'لا نسبة صرف ولا شريطها');
  check(await page.locator('[data-alert="spend-ahead"]').count() === 0, 'لا «صرف يسبق الإنجاز» من الحوكمة');
  check(!AMOUNT_RE.test(await page.locator('#app-root').innerText()), 'لا مبالغ في الصفحة');
  /* البيانات القديمة باقية في قاعدتها (لا حذف)، وكتابة مبلغ من الحوكمة لا تصل */
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')).finance.find(r => r.item_id === 'w1')?.budget) === 100000, 'بيانات wb_item_finance القديمة محفوظة');
  await page.evaluate(() => window.__mw.store.saveFinance('w1', { budget: 1, spent: 2, kpi_name: 'اختبار' }));
  const row = await page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')).finance.find(r => r.item_id === 'w1'));
  check(row?.budget === 100000 && row?.spent === 85000 && row?.kpi_name === 'اختبار', 'كتابة المبلغ لا تصل، وبقية الحقول تُحفظ', JSON.stringify(row));
}

async function b_value(page) {
  console.log(`${TAG} (b) القيمة ومؤشر الأثر`);
  // ينتظر الفحص ظهور التعديل السابق قبل إدخال القيم التالية في حقول قد يُعاد رسمها.
  await reload(page, FIN);
  await page.waitForFunction(()=>document.querySelector('[data-f="kpi_name"]')?.value==='اختبار');
  await saveFin(page, { value_level: 'high', kpi_name: 'المستفيدون', kpi_target: 1000, kpi_actual: 250, kpi_unit: 'مستفيد' });
  await reload(page, FIN);
  check(await page.locator('[data-f="value_level"]').inputValue().catch(() => '') === 'high', 'المستوى «عالٍ» بعد إعادة التحميل');
  const kpi = await page.locator('[data-kpi]').innerText().catch(() => '');
  check(/المستفيدون/.test(kpi) && /25%/.test(kpi), 'مؤشر الأثر يظهر بنسبته', short(kpi));
}

async function c_masked(page) {
  console.log(`${TAG} (c) بلا صلاحية المالية`);
  await page.evaluate(() => localStorage.setItem('mw-local-finance', '0'));
  await reload(page, FIN);
  const txt = await page.locator('#app-root').innerText();
  check(!AMOUNT_RE.test(txt), 'لا مبالغ في الصفحة');
  check(await page.locator('[data-f="budget"], [data-f="spent"], [data-f="value_amount"]').count() === 0, 'لا حقول للمبالغ');
  check(await page.evaluate(() => JSON.stringify(window.__mw.store.full.finance)).then(j => !/85000|100000/.test(j)), 'المتجر لا يحمل المبالغ');
  check(/المالية من رؤية — تُربط في المرحلة 2/.test(txt), 'بطاقة «المالية من رؤية» ظاهرة');
}

async function d_risk(page) {
  console.log(`${TAG} (d) خطر أحمر بلا معالجة`);
  await gotoHash(page, FIN);
  await page.locator('[data-a="risk-add"]').click();
  await page.locator('#modal-body [data-name="title"]').fill('تأخر المورد الرئيس');
  await page.locator('#modal-body [data-name="likelihood"]').selectOption('4');
  await page.locator('#modal-body [data-name="impact"]').selectOption('4');
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(600);
  const sc = page.locator('.fin-table .fin-score').first();
  check(await sc.innerText().catch(() => '') === '16', 'الدرجة 16', await sc.innerText().catch(() => ''));
  check(await sc.getAttribute('data-tone').catch(() => '') === 'red', 'الدرجة حمراء');
  await gotoHash(page, '#board'); await gotoHash(page, FIN);
  check(await page.locator('[data-warn="risk_unmitigated"]').first().innerText().then(t => /خطر أحمر مفتوح بلا معالجة/.test(t), () => false), 'تحذير الصحة «خطر أحمر مفتوح بلا معالجة»');
}

async function e_home(page) {
  console.log(`${TAG} (e) بيت المحفظة`);
  await gotoHash(page, '#portfolio?pf=pf_main');
  check(await page.locator('.ph-fin .ph-fin-card').count() === 3, 'ثلاث بطاقات للمالية');
  check(/المالية من رؤية/.test(await page.locator('.ph-fin [data-card="budget"][data-fin-placeholder]').innerText().catch(() => '')), 'بطاقة الميزانية بديلة: «المالية من رؤية»');
  check(!AMOUNT_RE.test(await page.locator('.ph-fin').innerText().catch(() => '')), 'لا مبالغ في بطاقات المحفظة');
  check(await page.locator('[data-red-count]').innerText().catch(() => '') === '1', 'عدد المخاطر الحمراء 1');
  /* المعالجة تزيل التحذير */
  await gotoHash(page, FIN);
  await page.locator('[data-a="risk-edit"]').first().click();
  await page.locator('#modal-body [data-name="mitigation"]').fill('مورد بديل معتمد');
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(600);
  await gotoHash(page, '#board'); await gotoHash(page, FIN);
  check(await page.locator('[data-warn="risk_unmitigated"]').count() === 0, 'المعالجة أزالت التحذير');
}

async function f_matrix(page) {
  console.log(`${TAG} (f) مصفوفة القيمة مقابل التكلفة`);
  await gotoHash(page, '#board?v=value');
  check(await page.locator('svg.vm-svg').count() === 0, 'لا مصفوفة بمحور تكلفة من الحوكمة');
  check(/المالية من رؤية/.test(await page.locator('[data-fin-placeholder]').innerText().catch(() => '')), 'بطاقة «المالية من رؤية» مكانها');
  await gotoHash(page, '#board?cols=spend,red,value');
  check(await page.locator('.bd-row [data-col="spend"], input[data-col="spend"]').count() === 0, 'لا عمود «الصرف٪»');
  check(await page.locator('.bd-row [data-col="red"]').count() >= 1 && await page.locator('.bd-row [data-col="value"]').count() >= 1, 'عمودا المخاطر والقيمة باقيان');
  check(!AMOUNT_RE.test(await page.locator('#app-root').innerText()), 'لا مبالغ في «كل المحافظ»');
}

async function g_narrow(page) {
  console.log(`${TAG} (g) 390px`);
  for (const h of [FIN, '#board?v=value', '#portfolio?pf=pf_main']) {
    await gotoHash(page, h);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    check(w <= 390, `لا تمرير أفقي في ${h}`, String(w));
  }
}

async function h_riskActions(page) {
  console.log(`${TAG} (h) أفعال الخطر والتحديد المتعدد`);
  await page.evaluate(() => localStorage.setItem('mw-local-finance', '0'));
  await reload(page, '#risks');
  check(await page.locator('[data-rk-gated]').count() === 1 && await page.locator('.rk-table').count() === 0, 'السجل محجوب بلا «المالية»');
  /* والبحث لا يعرض صفحة لا يفتحها حسابه */
  const inSearch = async () => {
    await page.keyboard.press('Control+k'); await page.waitForTimeout(300); await page.keyboard.type('المخاطر'); await page.waitForTimeout(400);
    const n = await page.locator('.cmdk-row.k-page').filter({ hasText: /^\s*\S*\s*المخاطر/ }).count(); await page.keyboard.press('Escape'); await page.waitForTimeout(200); return n;
  };
  check(await inSearch() === 0, 'والبحث بلا «المخاطر»');
  await page.evaluate(() => localStorage.setItem('mw-local-finance', '1'));
  await reload(page, '#risks');
  check(await inSearch() === 1, 'وبـ«المالية» يجدها');
  await page.evaluate(async () => {
    const s = window.__mw.store;
    await s.saveRisk({ id: 'rk_b1', item_id: 'w2', title: 'خطر أول للتحديد', likelihood: 2, impact: 3 });
    await s.saveRisk({ id: 'rk_b2', item_id: 'w2', title: 'خطر ثانٍ للتحديد', likelihood: 3, impact: 2 });
  });
  await gotoHash(page, '#board'); await gotoHash(page, '#risks');
  const tasksOf = (rid) => page.evaluate(id => (window.__mw.store.full.tasks || []).filter(t => (t.history || []).some(h => h.risk_id === id)).map(t => ({ done: !!t.done, assignee: t.assignee || '', link: t.link_level + ':' + t.link_id })), rid);
  const rid = await page.locator('tr[data-rk]').filter({ hasText: 'تأخر المورد' }).first().getAttribute('data-rk');
  const row = () => page.locator(`tr[data-rk="${rid}"]`);
  await row().locator('[data-rk-a="task"]').click();
  await page.waitForTimeout(400);
  let ts = await tasksOf(rid);
  check(ts.length === 1 && ts[0].link === 'item:w1' && !ts[0].done, '«تحويل إلى مهمة» أنشأ مهمة مربوطة بالعمل', JSON.stringify(ts));
  check(await row().getAttribute('data-rk').then(() => row().locator('[data-rk-task="open"]').count()) === 1, 'الصف يعرض «قيد المعالجة»');
  check(await row().locator('[data-rk-a="task"]').count() === 0, 'لا تحويل ثانٍ');
  await row().locator('[data-rk-a="owner"]').click();
  await page.locator('#modal-body [data-name="owner"]').fill('سارة');
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(400);
  ts = await tasksOf(rid);
  check(ts.length === 1 && ts[0].assignee === 'سارة', 'المالك على المهمة نفسها', JSON.stringify(ts));
  await row().locator('[data-rk-a="treat"]').click();
  await page.waitForTimeout(400);
  check((await tasksOf(rid))[0]?.done === true && await row().locator('[data-rk-task="done"]').count() === 1, '«تعليم كمعالَج» أنجز المهمة');
  await page.locator('.toast button', { hasText: 'تراجع' }).last().click();
  await page.waitForTimeout(500);
  check((await tasksOf(rid))[0]?.done === false, '«تراجع» أعاد المعالجة مفتوحة');
  /* التحديد المتعدد: معاينة واحدة ثم تراجع واحد */
  await page.locator('#rk-bulk').click();
  await page.locator('[data-rk-sel="rk_b1"]').check();
  await page.locator('[data-rk-sel="rk_b2"]').check();
  check(/2 محددة/.test(await page.locator('[data-bulk="rk"] [data-bulk-count]').innerText()), 'الشريط يعدّ المحدد');
  await page.locator('#rk-bulk-treat').click();
  await page.waitForTimeout(300);
  const pv = await page.locator('[data-imp="diff"]').innerText().catch(() => '');
  check(/خطر أول للتحديد/.test(pv) && /خطر ثانٍ للتحديد/.test(pv), 'معاينة أثر واحدة تسرد المحدد', short(pv));
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(600);
  const b = [...await tasksOf('rk_b1'), ...await tasksOf('rk_b2')];
  check(b.length === 2 && b.every(t => t.done && t.link === 'item:w2'), 'عولج المحدد كله', JSON.stringify(b));
  await page.locator('.toast button', { hasText: 'تراجع' }).last().click();
  await page.waitForTimeout(600);
  check((await tasksOf('rk_b1')).length + (await tasksOf('rk_b2')).length === 0, '«تراجع» واحد ألغى الكل');
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= page.viewportSize().width, 'لا تمرير أفقي في سجل المخاطر', String(w));
}

/* ─── التشغيل ──────────────────────────────────────────────── */
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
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
    const steps = vp.width === 390 ? [a_budget, d_risk, f_matrix, g_narrow, h_riskActions] : [a_budget, b_value, c_masked, d_risk, e_home, f_matrix, h_riskActions];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص المالية (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص المالية والمخاطر سليم.');
