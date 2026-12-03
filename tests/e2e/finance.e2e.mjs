/**
 * tests/e2e/finance.e2e.mjs  (v6.70)
 * فحص طرفي (end to end) لـ «التكلفة والقيمة والمخاطر»:
 *  (a) المالك يُدخل الميزانية 100000 والصرف 85000 ← شريط كهرماني 85%، والإنجاز 40% ← «صرف يسبق الإنجاز»؛ الصرف 120000 ← أحمر.
 *  (b) القيمة «عالٍ» + مؤشر أثر (KPI) تبقى بعد إعادة التحميل.
 *  (c) مستخدم بلا صلاحية المالية: يرى 120% ولا يرى المبالغ ولا حقولها.
 *  (d) خطر 4×4 بلا معالجة ← درجة 16 حمراء + «خطر أحمر مفتوح بلا معالجة»؛ (e) بيت المحفظة: 3 بطاقات وعدد الحمراء 1؛
 *      ثم المعالجة تزيل التحذير.
 *  (f) «كل المحافظ»: مصفوفة القيمة مقابل التكلفة ترسم SVG بنقطة على الأقل.
 *  (g) 390px: لا تمرير أفقي في التبويب ولا في المصفوفة. ولا أخطاء JavaScript.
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
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: []
};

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
  await page.waitForTimeout(500);
}

async function a_budget(page) {
  console.log(`${TAG} (a) الميزانية والصرف والأشرطة`);
  await gotoHash(page, FIN);
  check(await page.locator('.it-tab.on').innerText().then(t => /المالية والمخاطر/.test(t)), 'تبويب «المالية والمخاطر» مفتوح');
  await saveFin(page, { budget: 100000, spent: 85000 });
  check((await pctText(page)) === '85%', 'النسبة 85%', await pctText(page));
  check((await tone(page)) === 'amber', 'الشريط كهرماني', await tone(page));
  check(await page.locator('[data-alert="spend-ahead"]').count() === 1, '«صرف يسبق الإنجاز» (85% مقابل إنجاز 40%)');
  await saveFin(page, { spent: 120000 });
  check((await tone(page)) === 'red', 'الصرف 120000 ← الشريط أحمر', await tone(page));
  check(await page.locator('.fin-bar-over').count() === 1, 'علامة التجاوز فوق 100%');
}

async function b_value(page) {
  console.log(`${TAG} (b) القيمة ومؤشر الأثر`);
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
  check((await pctText(page)) === '120%', 'يرى 120%', await pctText(page));
  const txt = await page.locator('#app-root').innerText();
  check(!/120[,٬]?000|100[,٬]?000/.test(txt), 'لا مبالغ في الصفحة');
  check(await page.locator('[data-f="budget"], [data-f="spent"], [data-f="value_amount"]').count() === 0, 'لا حقول للمبالغ');
  check(await page.evaluate(() => JSON.stringify(window.__mw.store.full.finance)).then(j => !/120000|100000/.test(j)), 'المتجر لا يحمل المبالغ');
  check(/المبالغ لمن يملك صلاحية المالية/.test(txt), 'ملاحظة الحجب ظاهرة');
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
  check(await page.locator('svg.vm-svg').count() === 1, 'SVG المصفوفة');
  check(await page.locator('svg.vm-svg circle.vm-dot').count() >= 1, 'نقطة واحدة على الأقل');
  await gotoHash(page, '#board?cols=spend,red,value');
  check(await page.locator('.bd-row [data-col="spend"]').count() >= 1, 'عمود «الصرف٪» في «كل المحافظ»');
}

async function g_narrow(page) {
  console.log(`${TAG} (g) 390px`);
  for (const h of [FIN, '#board?v=value', '#portfolio?pf=pf_main']) {
    await gotoHash(page, h);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    check(w <= 390, `لا تمرير أفقي في ${h}`, String(w));
  }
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
        localStorage.setItem('mi_welcome_done', '1');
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
    const steps = vp.width === 390 ? [a_budget, d_risk, f_matrix, g_narrow] : [a_budget, b_value, c_masked, d_risk, e_home, f_matrix];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص المالية (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص المالية والمخاطر سليم.');
