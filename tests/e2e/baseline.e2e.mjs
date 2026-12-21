/**
 * tests/e2e/baseline.e2e.mjs  (v6.87، م3 «خطوط الأساس وإعادة التأسيس»)
 * (a) الاقتراح يُرفض بلا سبب؛ (b) BL0 يُقترح ثم يُعتمد ← «الخط الساري: BL0»؛ (c) BL1 يُعتمد ← BL0 «مستبدَل» ويبقى، وساري واحد؛
 * (d) «الحالي مقابل الخط الساري» يفتح المقارنة؛ (e) الرفض يتطلب سبباً ويُظهر «مرفوض»؛ (f) بلا baseline.approve: زر الاعتماد محجوب
 * والمحوّل يرفض؛ (g) 390px بلا تمرير أفقي. ولا أخطاء JavaScript.
 *   node tests/e2e/baseline.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

const FIXTURE = {
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' },
    { id: 'council_smoke', name_ar: 'مجلس الفحص', icon: '🧪', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_main', key: 'main', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_smoke', key: 'smoke', name_ar: 'محفظة الفحص', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_smoke' }],
  concepts: [{ id: 'c1', name: 'خط التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_main', council_id: 'council_manzuma', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w1', name: 'مشروع أول', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' },
    { id: 'w2', name: 'مشروع ثانٍ', entity_type: 'مشروع', parent_id: 'c1', is_active: true, status: 'active' }],
  project_phases: [{ id: 'ph1', item_id: 'w1', name: 'التنفيذ', status: 'in_progress', progress: 40, sort_order: 1, start_date: '2026-01-01', end_date: '2026-03-01' }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  finance: [{ item_id: 'w1', currency: 'SAR', budget: 100000, spent: 85000, value_kind: 'level', value_level: null }]
};
const LIB = '#snapshots?f_pf=pf_main';
const store = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));

async function capture(page, name) {
  await page.locator('[data-snp="capture"]').click();
  await page.locator('#modal-body [data-name="name"]').fill(name);
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(800);
}


const bls = async (page) => (await store(page)).baselines_v2 || [];
async function form(page, vals) {
  for (const [k, v] of Object.entries(vals)) {
    const el = page.locator(`#modal-body [data-name="${k}"]`);
    if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption(v); else await el.fill(v);
  }
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(700);
}
const modalOpen = (page) => page.locator('#modal-confirm').isVisible().catch(() => false);
/* الإلغاء مع إدخال غير محفوظ يطلب نقرة تأكيد ثانية (حماية المسودة) */
async function closeModal(page) {
  for (let i = 0; i < 2 && await modalOpen(page); i++) { await page.locator('#modal-cancel').click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(400); }
}

async function a_noReason(page) {
  console.log(`${TAG} (a) الاقتراح بلا سبب يُرفض`);
  await gotoHash(page, LIB);
  await capture(page, 'لقطة الخط الأول');
  await page.locator('[data-bl-a="propose"]').first().click();
  await form(page, { reason_code: 'initial', reason: '' });
  check((await bls(page)).length === 0 && await modalOpen(page), 'لا خط بلا سبب (الحقل الإلزامي)');
  await form(page, { reason: 'ab' });
  check((await bls(page)).length === 0, 'ولا بسبب أقصر من 3 أحرف');
  await closeModal(page);
}

async function b_bl0(page) {
  console.log(`${TAG} (b) BL0: اقتراح ثم اعتماد`);
  await gotoHash(page, LIB);
  if (!(await store(page)).snaps?.length) await capture(page, 'لقطة الخط الأول');
  await page.locator('[data-bl-a="propose"]').first().click();
  await form(page, { reason_code: 'initial', reason: 'الخط الأول للمحفظة' });
  check((await bls(page))[0]?.state === 'proposed' && (await bls(page))[0]?.seq === 0, 'BL0 مقترح');
  check(/BL0 مقترح/.test(await page.locator('.snp-card').first().innerText()), 'الشارة «★ BL0 مقترح»');
  await page.locator('[data-bl-a="approve"]').first().click();
  await form(page, {});
  check((await bls(page))[0]?.state === 'approved', 'BL0 معتمد');
  check(/الخط الساري: BL0/.test(await page.locator('[data-bl-active]').innerText().catch(() => '')), '«الخط الساري: BL0»');
  check(/اعتماد ذاتي/.test(await page.locator('.snp-card').first().innerText()), 'الاعتماد الذاتي مسجَّل');
}

async function c_bl1(page) {
  console.log(`${TAG} (c) BL1 يستبدل BL0`);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('manzuma_wb_v4')); s.project_phases[0].end_date = '2026-05-01'; localStorage.setItem('manzuma_wb_v4', JSON.stringify(s)); });
  await reload(page, LIB);
  await capture(page, 'لقطة إعادة التأسيس');
  await page.locator('[data-bl-a="propose"]').first().click();
  await form(page, { reason_code: 'council_decision', reason: 'قرار المجلس بتمديد المرحلة' });
  await page.locator('[data-bl-a="approve"]').first().click();
  await form(page, {});
  const L = await bls(page);
  check(L.filter(b => b.state === 'approved').length === 1, 'خط ساري واحد');
  check(L.find(b => b.seq === 0)?.state === 'superseded' && L.find(b => b.seq === 1)?.state === 'approved', 'BL0 مستبدَل وBL1 ساري');
  check(/BL0 مستبدَل/.test(await page.locator('#app-root').innerText()), 'BL0 يبقى ظاهراً «مستبدَل»');
}

async function d_compare(page) {
  console.log(`${TAG} (d) الحالي مقابل الخط الساري، وBL0 مقابل الحالي`);
  await gotoHash(page, LIB);
  await page.locator('[data-bl-active] a').click();
  await page.waitForTimeout(800);
  check(/#compare\?cmp=/.test(await page.evaluate(() => location.hash)) && await page.locator('[data-cmp-total="added"]').count() === 1, 'المقارنة بالخط الساري تعمل');
  const bl0 = (await bls(page)).find(b => b.seq === 0);
  await gotoHash(page, `#compare?cmp=${bl0.snap_id}..live`);
  await page.waitForTimeout(600);
  check(await page.locator('[data-cmp-total="changed"] .cmp-n').innerText().catch(() => '') !== '', 'BL0 مقابل الحالي يعمل');
}

async function e_reject(page) {
  console.log(`${TAG} (e) الرفض بسبب`);
  await gotoHash(page, LIB);
  await capture(page, 'لقطة تُرفض');
  await page.locator('[data-bl-a="propose"]').first().click();
  await form(page, { reason_code: 'data_fix', reason: 'تصحيح بيانات مقترح' });
  await page.locator('[data-bl-a="reject"]').first().click();
  await form(page, { reason: '' });
  check((await bls(page)).find(b => b.seq === 2)?.state === 'proposed', 'الرفض بلا سبب لا يتم');
  await closeModal(page);
  await page.locator('[data-bl-a="reject"]').first().click();
  await form(page, { reason: 'لا يغيّر الخطة فعلياً' });
  check((await bls(page)).find(b => b.seq === 2)?.state === 'rejected', 'مرفوض بسبب');
  check(/BL2 مرفوض/.test(await page.locator('#app-root').innerText()), 'الشارة «BL2 مرفوض»');
}

async function f_noApprove(page) {
  console.log(`${TAG} (f) بلا baseline.approve`);
  await gotoHash(page, LIB);
  await capture(page, 'لقطة المحرر');
  await page.locator('[data-bl-a="propose"]').first().click();
  await form(page, { reason_code: 'other', reason: 'اقتراح للمراجعة' });
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'editor', all_councils: true, rows: [] })));
  await reload(page, LIB);
  check(await page.locator('[data-bl-a="approve"]').count() === 0, 'زر الاعتماد محجوب');
  const id = (await bls(page)).find(b => b.state === 'proposed')?.id;
  const err = await page.evaluate(i => window.__mw.store.adapter.approveBaseline(i).then(() => '', e => e.message), id);
  check(/لا صلاحية/.test(err), 'المحوّل يرفض الاعتماد', err);
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await reload(page, LIB);
}

async function g_narrow(page) {
  console.log(`${TAG} (g) 390px`);
  await gotoHash(page, LIB);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(over <= 1, 'لا تمرير أفقي', `+${over}px`);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1');
        localStorage.setItem('wb_nav_mode', 'ops');   /* T2: أفعال التعديل في «التشغيل»؛ «القيادة» تقرأ صفحاته بلا أفعال */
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
    const steps = vp.width === 390 ? [b_bl0, g_narrow] : [a_noReason, b_bl0, c_bl1, d_compare, e_reject, f_noApprove];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص خطوط الأساس (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص خطوط الأساس سليم.');
