/**
 * tests/e2e/lifecycle.e2e.mjs  (v6.62)
 * فحص طرفي (end to end) لمركز «الإدارة» — المرحلة الأولى:
 *  (1) قائمة الأدوات بلا «حذف…» ولا «تعديل…»، و«الإدارة…» يفتح اللوحة بوضع الإدارة بعناوين مجمّعة.
 *  (2) اختيار براند من اللوحة يفتح ورقة الإجراءات (لا حذف).
 *  (3) حذف خط له أبناء: معاينة الأثر بالأعداد ← تنفيذ ← اختفى ← «تراجع» يعيده بأبنائه.
 *  (4) غير المالك: حذف المحفظة معطّل مع السبب.
 *  (5) بيت المحفظة بلا «×» حذف، و⚙ يفتح الورقة.
 *  (6) لا أخطاء JavaScript.
 *   node tests/e2e/lifecycle.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 * مثل tests/e2e/scope.e2e.mjs: خادم ثابت، و config.js يُقدَّم بالوضع المحلي داخل الفحص فقط.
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

/* ─── البيانات: مجلس، محفظتان، خط «مفهوم النمو» تحته منتج ومشروعان، وبراند ─── */
const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const FIXTURE = {
  councils: [{ id: 'council_m', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 1, is_active: true }],
  portfolios: [
    { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'council_m' },
    { id: 'pf_found', key: 'foundation', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 2, council_id: 'council_m' }],
  concepts: [
    { id: 'c_g', name: 'مفهوم النمو', entity_type: 'مفهوم', portfolio_id: 'pf_growth', council_id: 'council_m', is_active: true },
    { id: 'c_f', name: 'مفهوم التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_found', council_id: 'council_m', is_active: true }],
  brands: [{ id: 'br_noor', name: 'براند النور', is_active: true }],
  products: [
    { id: 'pr_g', name: 'منتج النمو', entity_type: 'منتج', parent_id: 'c_g', brand_id: 'br_noor', is_active: true },
    { id: 'pr_f', name: 'منتج التأسيس', entity_type: 'منتج', parent_id: 'c_f', is_active: true }],
  projects: [
    { id: 'p_g1', name: 'مشروع النمو الأول', entity_type: 'مشروع', parent_id: 'c_g', parent_item_id: 'pr_g', is_active: true },
    { id: 'p_g2', name: 'مشروع النمو الثاني', entity_type: 'مشروع', parent_id: 'c_g', parent_item_id: 'pr_g', is_active: true },
    { id: 'p_f1', name: 'مشروع التأسيس', entity_type: 'مشروع', parent_id: 'c_f', parent_item_id: 'pr_f', is_active: true }],
  initiatives: [],
  project_phases: ['p_g1', 'p_g2', 'p_f1'].map((id, i) => ({ id: 'ph_' + id, item_id: id, name: 'التنفيذ', start_date: day(-10), end_date: day(20 + i), status: 'in_progress', sort_order: 0 }))
};
const LINE_KIDS = ['pr_g', 'p_g1', 'p_g2'];

/* ─── أدوات ────────────────────────────────────────────────── */
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const toLatin = (s) => String(s || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

async function gotoHash(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForTimeout(500);
}
async function closeAll(page) {
  for (let i = 0; i < 3; i++) {
    if (!(await page.locator('.os-sheet, .cmdk-backdrop:not([hidden]), .modal[data-open="true"]').count())) return;
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  }
}
/* حالة الصفوف في المخزن (لا في الواجهة) */
async function rows(page, table, ids) {
  return page.evaluate(([tb, ids]) => {
    const s = window.__manzuma.store.full || window.__manzuma.store.state;
    return ids.map(id => { const r = (s[tb] || []).find(x => String(x.id) === id); return r ? (r.is_active === false || r.deleted_at ? 'off' : 'on') : 'gone'; });
  }, [table, ids]);
}
async function kidsState(page) {
  return [...await rows(page, 'products', ['pr_g']), ...await rows(page, 'projects', ['p_g1', 'p_g2'])];
}
async function openToolsMenu(page) {
  const btn = page.locator('#btn-tools');
  if (!(await btn.count())) return false;
  if (await btn.isVisible()) await btn.click();
  else await page.evaluate(() => document.getElementById('btn-tools').click());
  return page.waitForSelector('#tools-pop:not([hidden])', { timeout: 3000, state: 'attached' }).then(() => true, () => false);
}
async function openAdminPalette(page) {
  if (!(await openToolsMenu(page))) return false;
  const item = page.locator('#tools-pop [data-manage]');
  if (!(await item.count())) return false;
  if (await item.isVisible()) await item.click(); else await item.evaluate(x => x.click());
  return page.waitForSelector('.cmdk-backdrop:not([hidden]) .cmdk-list .cmdk-row', { timeout: 4000 }).then(() => true, () => false);
}

/* ─── السيناريوهات ─────────────────────────────────────────── */
async function s1(page) {
  console.log(`${TAG} (1) قائمة الأدوات و«الإدارة…»`);
  await gotoHash(page, '#board');
  if (!check(await openToolsMenu(page), 'قائمة الأدوات فُتحت')) return;
  const items = await page.$$eval('#tools-pop .tools-item', xs => xs.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  check(!items.some(t => /حذف…|حذف\.\.\./.test(t)), 'لا «حذف…» في قائمة الأدوات', items.join(' | '));
  check(!items.some(t => /تعديل…|تعديل\.\.\./.test(t)), 'لا «تعديل…» في قائمة الأدوات', items.join(' | '));
  check(items.some(t => /الإدارة…/.test(t)), '«الإدارة…» في قائمة الأدوات', items.join(' | '));
  await page.keyboard.press('Escape');
  if (!check(await openAdminPalette(page), '«الإدارة…» فتح اللوحة بنتائج')) { await closeAll(page); return; }
  const q = await page.locator('.cmdk-input').inputValue();
  check(/إدارة/.test(q), 'اللوحة بوضع الإدارة', `الاستعلام «${q}»`);
  const heads = await page.$$eval('.cmdk-list .cmdk-group', xs => xs.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  for (const h of ['المجالس', 'المحافظ', 'الخطوط', 'البراندات', 'الأعمال'])
    check(heads.some(x => x.startsWith(h)), `عنوان المجموعة «${h}»`, heads.join(' | '));
  const order = ['المجالس', 'المحافظ', 'الخطوط', 'البراندات', 'الأعمال'].map(h => heads.findIndex(x => x.startsWith(h)));
  check(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), 'المجموعات بالترتيب الثابت', JSON.stringify(order));
  await closeAll(page);
}

async function s2(page) {
  console.log(`${TAG} (2) اختيار براند يفتح ورقة الإجراءات`);
  await gotoHash(page, '#board');
  if (!check(await openAdminPalette(page), 'اللوحة فُتحت')) return;
  await page.locator('.cmdk-input').fill('إدارة براند: النور');
  const row = page.locator('.cmdk-row', { hasText: 'براند النور' }).first();
  if (!check(await row.waitFor({ timeout: 3000 }).then(() => true, () => false), 'البراند في النتائج',
    short(await page.locator('.cmdk-list').innerText().catch(() => '')))) { await closeAll(page); return; }
  const hashBefore = await page.evaluate(() => location.hash);
  await row.click();
  const sheet = await page.waitForSelector('.os-sheet', { timeout: 3000 }).then(() => true, () => false);
  check(sheet, 'ورقة الإجراءات فُتحت');
  if (sheet) {
    check(/براند النور/.test(await page.locator('.os-sheet .os-name').innerText()), 'الورقة تحمل اسم البراند');
    const r = await page.$eval('.os-sheet', e => { const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), vw: innerWidth, vh: innerHeight }; });
    check(r.top >= 0 && r.left >= 0 && r.right <= r.vw && r.top < r.vh - 40, 'الورقة داخل نافذة العرض', JSON.stringify(r));
    check(await page.locator('.modal[data-open="true"]').count() === 0, 'لم يُفتح حوار حذف');
    check(await page.locator('.os-sheet .os-item.danger').count() > 0, 'الحذف عنصر في الورقة (المجموعة الخطرة) لا فعل فوري');
    const last = await page.$$eval('.os-sheet .os-group', gs => gs.at(-1)?.className || '');
    check(/os-g-danger/.test(last), 'المجموعة الخطرة أخيراً', last);
  }
  check(JSON.stringify(await rows(page, 'brands', ['br_noor'])) === '["on"]', 'البراند باقٍ لم يُحذف');
  check(await page.evaluate(() => location.hash) === hashBefore, 'لم يتغيّر الرابط (لا انتقال ولا حذف)');
  await closeAll(page);
}

async function s3(page) {
  console.log(`${TAG} (3) حذف خط له أبناء: معاينة الأثر ← تنفيذ ← تراجع`);
  await gotoHash(page, '#board');
  if (!check(await openAdminPalette(page), 'اللوحة فُتحت')) return;
  await page.locator('.cmdk-input').fill('إدارة خط: مفهوم النمو');
  const row = page.locator('.cmdk-row', { hasText: 'مفهوم النمو' }).first();
  if (!check(await row.waitFor({ timeout: 3000 }).then(() => true, () => false), 'الخط في النتائج')) { await closeAll(page); return; }
  await row.click();
  if (!check(await page.waitForSelector('.os-sheet', { timeout: 3000 }).then(() => true, () => false), 'الورقة فُتحت')) return;
  const del = page.locator('.os-sheet .os-item.danger[data-a="delete"]');
  if (!check(await del.count() === 1, 'عنصر «حذف» في الورقة', short(await page.locator('.os-sheet').innerText()))) { await closeAll(page); return; }
  check(await del.getAttribute('aria-disabled') !== 'true', 'حذف الخط متاح للمالك');
  await del.click();
  const modal = await page.waitForSelector('.modal[data-open="true"] .imp', { timeout: 4000 }).then(() => true, () => false);
  if (!check(modal, 'ظهرت معاينة الأثر')) { await closeAll(page); return; }
  const sum = toLatin(await page.locator('.modal[data-open="true"] .imp-sum').innerText());
  /* الأعداد بصيغة count() من js/ar.js: «منتج واحد · مشروعان» */
  check(/منتج واحد|(^|\D)1 منتج/.test(sum) && /مشروعان|(^|\D)2 مشروع/.test(sum), 'المعاينة تذكر الأعداد: منتج واحد ومشروعان', short(sum));
  const list = await page.$$eval('.modal[data-open="true"] .imp-list li', xs => xs.map(x => x.textContent.trim()));
  check(['منتج النمو', 'مشروع النمو الأول', 'مشروع النمو الثاني'].every(n => list.includes(n)), 'قائمة الأبناء تسرد الثلاثة', list.join(' | '));
  const alts = await page.$$eval('.modal[data-open="true"] input[name="imp-alt"]', xs => xs.map(x => x.value));
  check(alts.includes('all'), 'خيار «احذف الكل» متاح', alts.join(','));
  await page.locator('.modal[data-open="true"] input[name="imp-alt"][value="all"]').check();
  await page.locator('#modal-confirm').click();
  await page.waitForSelector('.modal[data-open="true"]', { state: 'detached', timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(400);
  check(JSON.stringify(await rows(page, 'concepts', ['c_g'])) !== '["on"]', 'الخط اختفى من المخزن', JSON.stringify(await rows(page, 'concepts', ['c_g'])));
  check((await kidsState(page)).every(x => x !== 'on'), 'أبناؤه اختفوا معه', JSON.stringify(await kidsState(page)));
  const undo = page.locator('.toast-undo .tu-btn').last();
  if (!check(await undo.waitFor({ timeout: 3000 }).then(() => true, () => false), 'شريط «تراجع» ظاهر')) return;
  check(/تراجع/.test(await undo.innerText()), 'الزر «تراجع»');
  await undo.click();
  await page.waitForFunction(() => {
    const s = window.__manzuma.store.full || window.__manzuma.store.state;
    return (s.concepts || []).some(x => x.id === 'c_g' && x.is_active !== false && !x.deleted_at);
  }, null, { timeout: 5000 }).catch(() => {});
  check(JSON.stringify(await rows(page, 'concepts', ['c_g'])) === '["on"]', 'التراجع أعاد الخط');
  check(JSON.stringify(await kidsState(page)) === '["on","on","on"]', 'التراجع أعاد أبناءه الثلاثة', JSON.stringify(await kidsState(page)));
  await gotoHash(page, '#concept?id=c_g');
  await page.waitForTimeout(500);
  const t = await page.locator('#app-root').innerText().catch(() => '');
  const tl = toLatin(t);
  check(/مفهوم النمو/.test(t) && /1 منتج/.test(tl) && /2 مشروع/.test(tl), 'صفحة الخط تعرضه وأعداد أبنائه (1 منتج، 2 مشروع) بعد التراجع', short(t));
  await closeAll(page);
}

async function s4(page) {
  console.log(`${TAG} (4) غير المالك: حذف المحفظة معطّل مع السبب`);
  await gotoHash(page, '#portfolio?pf=pf_growth');
  await page.waitForTimeout(400);
  const res = await page.evaluate(async () => {
    const m = await import('/js/components/object-sheet.js');
    const { store, router } = window.__manzuma;
    m.openObjectSheet({ store, router, kind: 'portfolio', id: 'pf_growth', auth: { isOwner: false, canWrite: true, user: { email: 'writer@x' } } });
    await new Promise(r => setTimeout(r, 200));
    const b = document.querySelector('.os-sheet .os-item[data-a="delete"]');
    return b ? { dis: b.getAttribute('aria-disabled'), why: b.querySelector('.os-why')?.textContent || '' } : null;
  });
  if (!check(res, 'عنصر حذف المحفظة ظاهر في ورقة غير المالك')) { await closeAll(page); return; }
  check(res.dis === 'true', 'حذف المحفظة معطّل لغير المالك', JSON.stringify(res));
  check(/للمالك/.test(res.why), 'السبب «للمالك…» ظاهر', res.why);
  await page.locator('.os-sheet .os-item[data-a="delete"]').click({ force: true }).catch(() => {});
  await page.waitForTimeout(300);
  check(await page.locator('.modal[data-open="true"]').count() === 0, 'النقر على المعطّل لا يفتح حواراً');
  check(JSON.stringify(await rows(page, 'portfolios', ['pf_growth'])) === '["on"]', 'المحفظة باقية');
  await closeAll(page);
}

async function s5(page) {
  console.log(`${TAG} (5) بيت المحفظة: لا «×»، و⚙ يفتح الورقة`);
  await gotoHash(page, '#portfolio?pf=pf_growth');
  const home = await page.waitForSelector('.ph-head', { timeout: 6000 }).then(() => true, () => false);
  if (!check(home, 'بيت المحفظة فُتح')) return;
  const xs = await page.$$eval('#app-root button, #app-root [role="button"]', bs => bs.filter(b => b.textContent.trim() === '×' || /حذف/.test(b.getAttribute('aria-label') || b.title || '')).map(b => b.outerHTML.slice(0, 120)));
  check(!xs.length, 'لا زر «×» ولا زر حذف في بيت المحفظة', xs.join(' | '));
  const gear = page.locator('[data-ph-sheet]');
  if (!check(await gear.count() === 1, 'زر ⚙ في رأس المحفظة')) return;
  await gear.click();
  const sheet = await page.waitForSelector('.os-sheet', { timeout: 3000 }).then(() => true, () => false);
  check(sheet, '⚙ فتح ورقة الإجراءات');
  if (sheet) check(/محفظة النمو/.test(await page.locator('.os-sheet .os-name').innerText()), 'الورقة للمحفظة نفسها');
  check(await page.locator('.modal[data-open="true"]').count() === 0, 'لا حوار حذف');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check(await page.locator('.os-sheet').count() === 0, 'Esc يغلق الورقة');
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
    for (const s of [s1, s2, s3, s4, s5]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.message); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    console.log(`${TAG} (6) لا أخطاء JavaScript`);
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص دورة الحياة (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص دورة الحياة سليم.');
