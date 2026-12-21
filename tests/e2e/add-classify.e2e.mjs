/**
 * tests/e2e/add-classify.e2e.mjs (C3 «الإضافة والتصنيف»):
 *  (a) الإضافة من المفهوم معبّأة «📍 سيُضاف إلى» والزر في الصفحة، و«＋ إضافة» العام يعبّئ من الصفحة.
 *  (b) الوسوم الحرة: إضافة وإكمال تلقائي، الشارة تفتح الدرج (العدد = الصفوف)، فلتر tg في الرابط يبقى بعد التحميل،
 *      إعادة التسمية والدمج للمالك بمعاينة و«تراجع»، وغير المالك لا يرى أدواتهما.
 *  (c) «🏛 كيان جديد»: معاينة، القالب (3 مجالس + 3 محافظ) والعلاقة، «تراجع»، للمالك وحده، ومن صفحة منتج يُقترح التخرّج.
 *  (d) «＋ ربط» بالبحث وزر الدور، ويظهر في الطرفين، و«تراجع».
 *  (e) «القيادة» تخفي أدوات التحرير.  1280 و390 بلا تمرير أفقي.
 *   node tests/e2e/add-classify.e2e.mjs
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
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_c', name_ar: 'CMO', kind: 'company', sort_order: 2, is_active: true }],
  councils: [
    { id: 'council_m', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m' },
    { id: 'council_c', name_ar: 'مجلس أمناء CMO', icon: '🏛', color: '#8B6914', sort_order: 20, is_active: true, status: 'active', org_id: 'org_c' }],
  portfolios: [
    { id: 'pf_m', key: 'm', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_m' },
    { id: 'pf_c', key: 'c', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 20, council_id: 'council_c' }],
  concepts: [
    { id: 'dl_m', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'council_m', is_active: true, is_default_line: true },
    { id: 'dl_c', name: 'عام', entity_type: 'مفهوم', portfolio_id: 'pf_c', council_id: 'council_c', is_active: true, is_default_line: true },
    { id: 'cn_a', name: 'بناء الأهلية', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'council_m', is_active: true }],
  products: [{ id: 'prd_1', name: 'بناء الأهلية · الأيتام', entity_type: 'منتج', parent_id: 'cn_a', is_active: true }],
  initiatives: [
    { id: 'i_1', name: 'رعاية الأيتام', entity_type: 'مبادرة', parent_id: 'cn_a', portfolio_override_id: 'pf_m', is_active: true, status: 'active', tags: ['تعليم'] },
    { id: 'i_2', name: 'تأهيل الأسر', entity_type: 'مبادرة', parent_id: 'cn_a', portfolio_override_id: 'pf_m', is_active: true, status: 'active', tags: ['إدارة'] },
    { id: 'i_3', name: 'حملة الشتاء', entity_type: 'مبادرة', parent_id: 'dl_m', portfolio_override_id: 'pf_m', is_active: true, status: 'active', tags: ['اداره', 'تعليم عام'] }],
  projects: [{ id: 'j_c', name: 'مقر الأمناء', entity_type: 'مشروع', parent_id: 'dl_c', portfolio_override_id: 'pf_c', is_active: true, status: 'active', tags: [] }],
  entities: [], tasks: [], decisions: [], item_links: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const J = (x) => JSON.stringify(x);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(600); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(500); }
async function closeAll(page) { for (let i = 0; i < 4; i++) { if (!(await page.locator('.os-sheet, .modal[data-open="true"], .dd').count())) return; await page.keyboard.press('Escape'); await page.waitForTimeout(250); } }
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const loc = (page) => page.evaluate(() => decodeURIComponent(location.hash));
async function confirmModal(page) { await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(600); }
const undo = (page) => page.locator('.toast-undo .tu-btn').last().click().then(() => page.waitForTimeout(900));
const work = async (page, id) => { const s = await LS(page); return [...(s.initiatives || []), ...(s.projects || [])].find(w => w.id === id); };
const M = '.modal[data-open="true"]';
async function setRole(page, role) {
  await page.evaluate(r => { if (r) localStorage.setItem('mw-local-access', JSON.stringify({ role: r, rows: [{ org_id: 'org_m', role: r }, { org_id: 'org_c', role: r }], all_councils: true })); else localStorage.removeItem('mw-local-access'); }, role);
}
async function setMode(page, mode) { await page.evaluate(m => localStorage.setItem('wb_nav_mode', m), mode); }

async function sa(page) {
  console.log(`${TAG} (a) الإضافة من المفهوم معبّأة`);
  await gotoHash(page, '#concept?id=cn_a');
  const btn = page.locator('[data-add-here]');
  check(await btn.count() === 1, 'زر «＋ مشروع / مبادرة» في صفحة المفهوم');
  await btn.click();
  await page.waitForSelector(`${M} [data-qc-where]`, { timeout: 4000 });
  const where = await page.locator(`${M} [data-qc-where]`).innerText();
  check(/📍 سيُضاف إلى: .*بناء الأهلية.*محفظة النمو/.test(where), 'سطر «📍 سيُضاف إلى» بالمفهوم والمحفظة', where);
  check(await page.locator(`${M} select[data-name="_pf"]`).inputValue() === 'pf_m' && await page.locator(`${M} select[data-name="_line"]`).inputValue() === 'cn_a', 'المحفظة والخط معبّآن');
  await page.fill(`${M} [data-name="name"]`, 'كفالة الطلاب');
  const tin = page.locator(`${M} [data-tagin-in]`);
  check(await tin.count() === 1, 'إدخال الوسوم في نموذج الإضافة');
  await tin.fill('تعل');
  await page.waitForTimeout(200);
  check(await page.locator(`${M} [data-tagin-sug-item="تعليم"]`).count() === 1, 'الإكمال يقترح «تعليم» من المستعمل');
  await page.locator(`${M} [data-tagin-sug-item="تعليم"]`).click();
  await confirmModal(page);
  await page.waitForTimeout(500);
  const s = await LS(page);
  const w = (s.initiatives || []).find(i => i.name === 'كفالة الطلاب');
  check(!!w && String(w.parent_id) === 'cn_a' && J(w.tags) === J(['تعليم']), 'أُنشئ تحت المفهوم بوسمه', J(w));
  check(/كفالة الطلاب/.test(await page.locator('.it-title').innerText().catch(() => '')), 'فُتحت صفحته');
  /* «＋ إضافة» العام من صفحة المفهوم */
  await gotoHash(page, '#concept?id=cn_a');
  await page.locator('#btn-new').click();
  await page.waitForSelector('.qc-card[data-level="initiative"]', { timeout: 4000 });
  await page.locator('.qc-card[data-level="initiative"]').click();
  await page.waitForSelector(`${M} [data-qc-where]`, { timeout: 4000 });
  check(await page.locator(`${M} select[data-name="_line"]`).inputValue() === 'cn_a', '«＋ إضافة» العام يعبّئ الخط من الصفحة');
  check(await overflow(page) <= 1, 'النموذج بلا تمرير أفقي', String(await overflow(page)));
  await closeAll(page);
}

async function sb(page) {
  console.log(`${TAG} (b) الوسوم الحرة`);
  await gotoHash(page, '#item?id=i_1');
  const tin = page.locator('[data-it-tags] [data-tagin-in]');
  check(await tin.count() === 1, 'إدخال الوسوم في صفحة العمل للمحرر');
  await tin.fill('ادا');
  await page.waitForTimeout(200);
  const sug = page.locator('[data-it-tags] [data-tagin-sug-item="إدارة"]');
  check(await sug.count() === 1, 'الإكمال يوحّد الهمزة: «ادا» ← «إدارة»');
  await sug.click();
  await page.waitForTimeout(600);
  check(J((await work(page, 'i_1')).tags) === J(['تعليم', 'إدارة']), 'حُفظ الوسم على العمل', J((await work(page, 'i_1')).tags));
  /* الشارة تفتح الدرج */
  const badge = page.locator('.it-chips .wbg-tag[data-tag="إدارة"]');
  check(await badge.count() === 1, 'شارة محايدة للوسم في الصفحة');
  const n = Number(await badge.getAttribute('data-drill-n'));
  await badge.click();
  await page.waitForSelector('.dd', { timeout: 4000 });
  const rows = await page.locator('.dd [data-dd-list] > li').count();
  const cnt = Number(await page.locator('.dd [data-dd-count]').getAttribute('data-dd-count'));
  check(n === 3 && rows === n && cnt === n, 'الدرج: الصفوف = العدد = 3 (إدارة/اداره موحّدان)', `${n}/${rows}/${cnt}`);
  check(/dr=c:tag:/.test(await loc(page)), 'الدرج في الرابط', await loc(page));
  await closeAll(page);
  /* فلتر الوسم في «كل المحافظ» */
  await gotoHash(page, '#board?tg=' + encodeURIComponent('إدارة'));
  await page.waitForSelector('[data-works-table]', { timeout: 6000 });
  const dn = async () => Number(await page.locator('[data-works-table]').getAttribute('data-n'));
  check(await dn() === 3, 'جدول الأعمال مصفّى بالوسم (3)', String(await dn()));
  await reload(page);
  await page.waitForSelector('[data-works-table]', { timeout: 6000 });
  check(/tg=إدارة/.test(await loc(page)) && await dn() === 3, 'الفلتر في الرابط يبقى بعد التحميل', await loc(page));
  check(await page.locator('[data-works-table] .wbg-tag').count() >= 3, 'الشارات في صفوف الجدول');
  check(await overflow(page) <= 1, 'اللوحة بلا تمرير أفقي', String(await overflow(page)));
  /* إعادة التسمية للمالك */
  await gotoHash(page, '#tags');
  await page.waitForSelector('[data-free-tags]', { timeout: 6000 });
  check(/إدارة/.test(await page.locator('[data-free-tags]').innerText()), 'قسم «وسوم حرة» بالعدد');
  await page.locator('[data-ft-rename="إدارة"]').click();
  await page.waitForSelector(`${M} [data-name="to"]`, { timeout: 4000 });
  await page.fill(`${M} [data-name="to"]`, 'حوكمة');
  await confirmModal(page);
  await page.waitForSelector('[data-imp="diff"]', { timeout: 4000 });
  check((await page.locator('[data-imp="diff"] li').count()) === 3, 'المعاينة تسرد 3 أعمال');
  await confirmModal(page);
  const renamed = [await work(page, 'i_1'), await work(page, 'i_2'), await work(page, 'i_3')];
  check(renamed.every(w => w.tags.includes('حوكمة') && !w.tags.some(t => /^[اإ]دار[ةه]$/.test(t))), 'أُعيدت التسمية في كل الأعمال', J(renamed.map(w => w.tags)));
  await undo(page);
  check(J((await work(page, 'i_3')).tags) === J(['اداره', 'تعليم عام']) && (await work(page, 'i_1')).tags.includes('إدارة'), '«تراجع» يعيد الأسماء كما كانت', J((await work(page, 'i_3')).tags));
  /* الدمج */
  await gotoHash(page, '#tags');
  await page.waitForSelector('[data-ft-merge="تعليم عام"]', { timeout: 6000 });
  await page.locator('[data-ft-merge="تعليم عام"]').click();
  await page.waitForSelector(`${M} select[data-name="to"]`, { timeout: 4000 });
  await page.selectOption(`${M} select[data-name="to"]`, 'تعليم');
  await confirmModal(page);
  await page.waitForSelector('[data-imp="diff"]', { timeout: 4000 });
  await confirmModal(page);
  check((await work(page, 'i_3')).tags.includes('تعليم') && !(await work(page, 'i_3')).tags.includes('تعليم عام'), 'الدمج: «تعليم عام» صار «تعليم»', J((await work(page, 'i_3')).tags));
  await undo(page);
  check((await work(page, 'i_3')).tags.includes('تعليم عام'), '«تراجع» الدمج');
  /* غير المالك */
  await setRole(page, 'editor');
  await reload(page);
  await gotoHash(page, '#tags');
  await page.waitForSelector('[data-free-tags]', { timeout: 6000 });
  check(await page.locator('[data-ft-rename], [data-ft-merge]').count() === 0, 'غير المالك لا يرى إعادة التسمية ولا الدمج');
  await setRole(page, null);
  await reload(page);
}

async function sc(page) {
  console.log(`${TAG} (c) «🏛 كيان جديد»`);
  await gotoHash(page, '#today');
  await page.locator('#btn-new').click();
  await page.waitForSelector('[data-new-entity]', { timeout: 4000 });
  await page.locator('[data-new-entity]').click();
  await page.waitForSelector('[data-new-entity].modal', { timeout: 4000 });
  await page.fill('#ne-name', 'منظومة الشباب');
  await page.selectOption('#ne-parent', 'org_m');
  await page.locator('input[name="ne-rel"][value="subsidiary"]').check();
  await page.waitForTimeout(200);
  const prev = await page.locator('[data-ne-preview]').innerText().catch(() => '');
  check(/منظومة الشباب/.test(prev) && /تابع لـ منظومة/.test(prev) && /3 مجالس|٣ مجالس|ثلاثة مجالس/.test(prev), 'المعاينة بالعلاقة والقالب', short(prev));
  check(await overflow(page) <= 1, 'الحوار بلا تمرير أفقي', String(await overflow(page)));
  await page.locator('[data-ne-apply]').click();
  await page.waitForTimeout(1000);
  let s = await LS(page);
  const o = (s.orgs || []).find(x => x.name_ar === 'منظومة الشباب' && !x.deleted_at);
  const cs = o ? (s.councils || []).filter(c => c.org_id === o.id && !c.deleted_at) : [];
  const ps = (s.portfolios || []).filter(p => cs.some(c => c.id === p.council_id) && !p.deleted_at);
  check(!!o && o.born_relation === 'subsidiary' && o.created_by_org_id === 'org_m', 'الكيان بعلاقته', J(o));
  check(cs.length === 3 && ps.length === 3, 'القالب: 3 مجالس و3 محافظ', `${cs.length}/${ps.length}`);
  check(/#org\?o=/.test(await loc(page)), 'فُتح بيت الكيان', await loc(page));
  await undo(page);
  s = await LS(page);
  check(!(s.orgs || []).some(x => x.name_ar === 'منظومة الشباب' && !x.deleted_at) && !(s.councils || []).some(c => o && c.org_id === o.id && !c.deleted_at), '«تراجع» يزيله كله');
  /* من صفحة منتج: يُقترح التخرّج */
  await gotoHash(page, '#item?id=prd_1');
  await page.locator('#btn-new').click();
  await page.waitForSelector('[data-new-entity]', { timeout: 4000 });
  await page.locator('[data-new-entity]').click();
  await page.waitForSelector('[data-new-entity].modal', { timeout: 4000 });
  check(await page.locator('[data-ne-grad] [data-ne-graduate]').count() === 1, 'من صفحة المنتج يُقترح معالج التخرّج');
  await closeAll(page);
  /* غير المالك */
  await setRole(page, 'editor');
  await reload(page);
  await gotoHash(page, '#today');
  await page.locator('#btn-new').click();
  await page.waitForSelector('.qc-card[data-level]', { timeout: 4000 });
  check(await page.locator('[data-new-entity]').count() === 0, 'غير المالك لا يرى «كيان جديد»');
  await closeAll(page);
  await setRole(page, null);
  await reload(page);
}

async function sd(page) {
  console.log(`${TAG} (d) «＋ ربط» بالبحث والدور`);
  await gotoHash(page, '#item?id=i_1');
  await page.locator('[data-link-add]').click();
  await page.waitForSelector('[data-link-search]', { timeout: 4000 });
  await page.fill('#ls-q', 'مقر');
  await page.waitForTimeout(250);
  const opt = page.locator('[data-link-search] .ls-opt', { hasText: 'مقر الأمناء' });
  check(await opt.count() === 1, 'البحث بالاسم يجد العمل');
  check(await page.locator('[data-link-search] [data-ls-role="depends"]').isDisabled(), 'أزرار الدور معطّلة قبل اختيار الهدف');
  await opt.click();
  await page.locator('[data-link-search] [data-ls-role="depends"]').click();
  await page.waitForTimeout(700);
  const ls = ((await LS(page)).item_links || []).filter(l => !l.deleted_at);
  check(ls.length === 1 && ls[0].target_kind === 'item' && ls[0].target_id === 'j_c' && ls[0].role === 'depends', 'الرابط بدور «يعتمد على»', J(ls));
  { const t = short(await page.locator('.it-home').innerText()); check(/يعتمد على: مقر الأمناء/.test(t), 'يظهر هنا فوراً', t); }
  await gotoHash(page, '#item?id=j_c');
  const inc = await page.locator('.it-home [data-incoming]').innerText().catch(() => '');
  check(/رعاية الأيتام/.test(inc) && /يعتمد على/.test(inc), 'ويظهر في الطرف الآخر', inc);
  await gotoHash(page, '#item?id=i_1');
  await page.locator('.it-home [data-unlink]').first().click();
  await page.waitForTimeout(600);
  await undo(page);
  check(((await LS(page)).item_links || []).filter(l => !l.deleted_at).length === 1, '«تراجع» فكّ الرابط يعيده');
  check(await overflow(page) <= 1, 'صفحة العمل بلا تمرير أفقي', String(await overflow(page)));
}

async function se(page) {
  console.log(`${TAG} (e) «القيادة» تخفي أدوات التحرير`);
  await setMode(page, 'lead');
  await reload(page);
  await gotoHash(page, '#item?id=i_1');
  check(await page.locator('[data-it-tags], [data-link-add]').count() === 0, 'صفحة العمل بلا إدخال وسوم ولا «＋ ربط»');
  check(await page.locator('.it-chips .wbg-tag').count() >= 1, 'الشارات تبقى للقراءة');
  await gotoHash(page, '#concept?id=cn_a');
  check(await page.locator('[data-add-here]').count() === 0, 'المفهوم بلا زر الإضافة');
  await gotoHash(page, '#item?id=prd_1');
  check(await page.locator('[data-add-here]').count() === 0, 'المنتج بلا زر الإضافة');
  check(await overflow(page) <= 1, 'بلا تمرير أفقي', String(await overflow(page)));
  await setMode(page, 'ops');
  await reload(page);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_ac')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');
        sessionStorage.setItem('e2e_seeded_ac', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [sa, sb, sc, sd, se]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الإضافة والتصنيف (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الإضافة والتصنيف سليم.');
