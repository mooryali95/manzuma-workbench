/**
 * tests/e2e/plan-import.e2e.mjs  (S2 · خطة 2027)
 * فحص طرفي لاستيراد «الجدول الزمني 2027» من مركز الإدارة (#admin?tab=plan2027):
 *  (a) التبويب للمالك وحده.
 *  (b) المعاينة تعرض العدّ الصحيح (مطابق/جديد/غير مطابق) وفق بيانات الفحص.
 *  (c) التنفيذ: المعاينة ← تأكيد ← الجانت يرسم المراحل والمعالم ◆ وشارة «مقترح».
 *  (d) التراجع عن الدفعة يعيد الحال كما كانت.
 *  (e) الاستيراد يعمل دون اتصال (طابور الكتابة).
 *  (f) 390px: لا تمرير أفقي. ولا أخطاء JavaScript.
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

const NOW = '2026-11-01T08:00:00.000Z';
const FIXTURE = {
  councils: [
    { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' },
    { id: 'council_hikma', name_ar: 'مجلس الحكمة', icon: '📜', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_manzuma' },
    { id: 'pf_foundation', key: 'foundation', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 20, council_id: 'council_manzuma' },
    { id: 'pf_hikma', key: 'hikma', name_ar: 'محفظة الحكمة', color: '#085041', bg_color: '#EEF5F3', sort_order: 30, council_id: 'council_hikma' }],
  concepts: [
    { id: 'c_orph', name: 'الأيتام', entity_type: 'مفهوم', portfolio_id: 'pf_growth', council_id: 'council_manzuma', is_active: true, updated_at: NOW }],
  products: [
    { id: 'p_nadwa', name: 'الندوة (5 دول)', entity_type: 'منتج', parent_id: 'c_orph', is_active: true, status: 'active', updated_at: NOW }],
  initiatives: [], projects: [], decisions: [],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [], project_phases: []
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const J = (x) => JSON.stringify(x);

async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
async function rerender(page, h) { await gotoHash(page, '#workbench'); await gotoHash(page, h); }
const count = (page, k) => page.locator(`[data-pi-count="${k}"]`).innerText().then(Number);
const counts = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-pi-count]')].map(e => [e.dataset.piCount, +e.textContent])));
const state = (page) => page.evaluate(() => { const s = window.__manzuma.store; const all = (t) => (s.full?.[t] || []);
  return { phases: all('project_phases').length, products: all('products').filter(x => x.is_active !== false).length,
    inits: all('initiatives').filter(x => x.is_active !== false).length, concepts: all('concepts').filter(x => x.is_active !== false).length,
    lane: all('products').find(x => x.id === 'p_nadwa')?.plan_lane ?? null }; });
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const remoteDown = (page, on) => page.evaluate(v => { if (v) localStorage.setItem('mw-remote-down', '1'); else localStorage.removeItem('mw-remote-down'); }, on);

async function sa(page) {
  console.log(`${TAG} (a) التبويب للمالك وحده`);
  await page.evaluate(() => { const s = window.__manzuma.store; s.__auth0 = s.auth; s.auth = { ...(s.auth || {}), isOwner: false }; });
  await rerender(page, '#admin?tab=plan2027');
  check(!(await page.locator('[data-pi-apply]').count()), 'غير المالك لا يرى زر الاستيراد');
  await page.evaluate(() => { const s = window.__manzuma.store; s.auth = s.__auth0; });
  await rerender(page, '#admin?tab=plan2027');
  check(await page.locator('[data-pi-apply]').count() === 1, 'المالك يرى المعاينة وزر الاستيراد');
}

async function sb(page) {
  console.log(`${TAG} (b) المعاينة والعدّ`);
  const c = await counts(page);
  /* 18 صفاً: الندوة مطابقة؛ مجلس الحكمة جديد تحت محفظة مجلسه؛ أربعة مجالس بلا سجل غير مطابقة */
  check(c.matched === 1 && c.unmatched === 4 && c.new === 13 && c.skipped === 0, 'العدّ: 1 مطابق، 13 جديد، 4 غير مطابق', J(c));
  check(c.phases === 30 && c.milestones === 14, 'عدد المراحل (30) والمعالم (14) بلا غير المطابق', J(c));
  check(await page.locator('[data-pi-group="new"] .pi-row', { hasText: 'مجلس الحكمة' }).count() === 1, 'مجلس الحكمة ← «جديد» تحت مجلسه');
  const row = page.locator('[data-pi-group="matched"] .pi-row', { hasText: 'الندوة' });
  check(await row.count() === 1, 'الندوة في مجموعة «مطابق»');
  check(await page.locator('[data-pi-group="unmatched"] .pi-row', { hasText: 'مجلس بناء الأهلية' }).count() === 1, 'مجلس بلا سجل ← «غير مطابق» (لا يُنشأ مجلس)');
}

async function apply(page) {
  await page.locator('[data-pi-apply]').click();
  await page.waitForSelector('[data-imp="diff"]', { timeout: 5000 });
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(900);
}

async function sc(page) {
  console.log(`${TAG} (c) التنفيذ والجانت`);
  const before = await state(page);
  const c = await counts(page);
  await apply(page);
  const after = await state(page);
  check(after.phases === before.phases + c.phases + c.milestones, 'المراحل والمعالم أُنشئت', J({ before, after, c }));
  check(after.lane === 'growth', 'المطابَق أخذ مساره', String(after.lane));
  check(after.products > before.products && after.inits > before.inits, 'أعمال جديدة أُنشئت');
  await gotoHash(page, '#project?id=p_nadwa');
  await page.waitForTimeout(400);
  /* P3: «الجدول الزمني» مطوي على الجوال، فيُفتح كما يفتحه المستخدم */
  const fold = page.locator('[data-wp-part="gantt"]:not([open]) > summary');
  if (await fold.count()) { await fold.click(); await page.waitForTimeout(300); }
  check(await page.locator('.row-ms').count() === 3, 'الجانت يرسم 3 معالم ◆', String(await page.locator('.row-ms').count()));
  check(await page.locator('.row-bar').count() >= 4, 'الجانت يرسم المراحل');
  check(await page.locator('.ph-proposed').count() >= 4, 'شارة «مقترح» ظاهرة');
  check(await overflow(page) <= 0, 'صفحة العمل بلا تمرير أفقي', `${await overflow(page)}px`);
}

async function sd(page, base0) {
  console.log(`${TAG} (d) التراجع عن الدفعة`);
  await rerender(page, '#admin?tab=plan2027');
  check(await page.locator('[data-pi-undo]').count() === 1, 'الدفعة ظاهرة في «استيرادات سابقة»');
  await page.locator('[data-pi-undo]').click();
  await page.waitForSelector('[data-imp="diff"]', { timeout: 5000 });
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(900);
  const s = await state(page);
  check(s.phases === base0.phases && s.products === base0.products && s.inits === base0.inits && s.concepts === base0.concepts, 'الحال عادت كما كانت', J({ s, base0 }));
  check(s.lane === null, 'المسار أُعيد إلى فراغ');
  await rerender(page, '#admin?tab=plan2027');
  check(await count(page, 'matched') === 1 && !(await page.locator('[data-pi-undo]').count()), 'المعاينة عادت كما بدأت');
}

async function se(page, ctx, base0) {
  console.log(`${TAG} (e) دون اتصال`);
  await ctx.setOffline(true);
  await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await apply(page);
  /* كتابات الاستيراد كلها في الطابور قبل عودة الاتصال */
  await page.waitForFunction(() => /استُورد \d+ صف/.test(document.querySelector('.toast-container')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  const s = await state(page);
  check(s.phases > base0.phases, 'الاستيراد يُقبل دون اتصال ويُسقط فوراً', J(s));
  const badge = await page.evaluate(() => document.getElementById('outbox-badge')?.getAttribute('aria-label') || '');
  check(/بانتظار الاتصال/.test(badge) && !/لا تعديلات/.test(badge), 'شارة الطابور ظاهرة', short(badge));
  await ctx.setOffline(false);
  await page.waitForTimeout(300);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForFunction(() => !window.__mw.outbox.list().some(e => e.status !== 'done'), null, { timeout: 10000 }).catch(() => {});
  const left = await page.evaluate(() => window.__mw.outbox.list().filter(e => e.status !== 'done').length);
  check(left === 0, 'الطابور يُفرّغ عند العودة', String(left));
}

async function sf(page) {
  console.log(`${TAG} (f) لا تمرير أفقي`);
  await rerender(page, '#admin?tab=plan2027');
  check(await overflow(page) <= 0, 'تبويب «خطة 2027» بلا تمرير أفقي', `${await overflow(page)}px`);
}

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
        localStorage.setItem('wb_nav_mode', 'ops');   /* T2: أفعال التعديل في «التشغيل»؛ «القيادة» تقرأ صفحاته بلا أفعال */
        sessionStorage.setItem('e2e_seeded', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::|ERR_INTERNET/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#workbench`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    const base0 = await state(page);
    for (const s of [sa, sb, sc, sd, se, sf]) {
      try { await s(page, s === se ? ctx : base0, base0); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await page.keyboard.press('Escape').catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص استيراد الخطة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص استيراد الخطة سليم.');
