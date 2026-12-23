/**
 * tests/e2e/reqs.e2e.mjs (U4 «متطلبات المجلس ومهامه»): المصفوفة بالكيان وبنوع المجلس وفلاترها في الرابط، البذر من القوالب والتراجع،
 *  الحالة و«لا ينطبق» والتأخر، «أسند…» ينشئ مهمة وإنجازها يجعل المتطلب منجزاً، ＋ متطلب والترتيب والحذف، «اطلب الاستكمال»،
 *  القوالب للمالك، القارئ بلا أفعال؛ 1280 و390.
 *   node tests/e2e/reqs.e2e.mjs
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
  orgs: [{ id: 'org_m', name_ar: 'منظومة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_r', name_ar: 'رواد', kind: 'company', sort_order: 2, is_active: true }],
  councils: [
    { id: 'council_a', name_ar: 'مجلس الأهلية', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active', org_id: 'org_m', kind: 'founding', seat_count: 2 },
    { id: 'council_b', name_ar: 'مجلس الأمناء', icon: '🏛', color: '#8B6914', sort_order: 20, is_active: true, status: 'active', org_id: 'org_r', kind: 'founding' },
    { id: 'council_c', name_ar: 'المجلس التنفيذي', icon: '🏛', color: '#8B6914', sort_order: 30, is_active: true, status: 'active', org_id: 'org_r', kind: 'exec' }],
  portfolios: [{ id: 'pf_a', key: 'a', name_ar: 'محفظة النمو', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_a' }],
  concepts: [], products: [], initiatives: [], projects: [], entities: [], tasks: [], decisions: [], item_links: [],
  individuals: [{ id: 'ind_s', name_ar: 'سارة', affiliation: 'internal' }, { id: 'ind_k', name_ar: 'خالد', affiliation: 'internal' }],
  council_seats: [{ id: 's1', council_id: 'council_a', seat_no: 1, individual_id: 'ind_k', status: 'confirmed' }],
  council_reqs: [
    { id: 'rb1', council_id: 'council_b', template_id: null, title: 'الميثاق أو اللائحة', status: 'done', sort_order: 10 },
    { id: 'rb2', council_id: 'council_b', template_id: null, title: 'اعتماد الخطة', status: 'pending', due_on: '2025-01-15', sort_order: 20 },
    { id: 'rc1', council_id: 'council_c', template_id: null, title: 'الميثاق أو اللائحة', status: 'doing', sort_order: 10 }],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};
const reqEl = (page, title) => page.locator('.rq-item').filter({ hasText: title }).first();
const reqRow = async (page, title, cid = 'council_a') => (await LS(page)).council_reqs.find(r => r.council_id === cid && r.title === title && !r.deleted_at);

async function ra(page) {
  console.log(`${TAG} (a) المصفوفة بالكيان والعدسة والفلاتر`);
  /* #reqs القديم ← «كل المجالس» بعرض المتطلبات (cv=reqs) بالكيان */
  await gotoHash(page, '#reqs');
  check(/^#councils\?/.test(await page.evaluate(() => location.hash)) && /cv=reqs/.test(await page.evaluate(() => location.hash)), '#reqs ← عرض المتطلبات في «كل المجالس»', await page.evaluate(() => location.hash));
  const groups = await page.locator('.rq-grp-n').allInnerTexts();
  check(groups.join('|') === 'منظومة|رواد', 'رأس لكل كيان (S3: بترتيب الكيانات)', groups.join('|'));
  check(await page.locator('.rq-row').count() === 3, 'صف لكل مجلس');
  check(await page.locator('.rq-row[data-council="council_b"] .rq-cell[data-overdue="1"]').count() === 1, 'حلقة «متأخر» على متطلب فات موعده');
  check(/الأكثر نقصاً/.test((await page.locator('[data-agg]').allInnerTexts()).join(' ')), 'رأس المجموعة بملخصه');
  /* «كل المجالس» بالنوع افتراضاً: العدسة الأخرى تُكتب في الرابط، والعودة إلى الافتراضي تحذفها منه */
  check(/ql=org/.test(await page.evaluate(() => location.hash)), 'العدسة في الرابط', await page.evaluate(() => location.hash));
  await page.locator('[data-lens="kind"]').click(); await page.waitForTimeout(400);
  check(!/ql=/.test(await page.evaluate(() => location.hash)) && await page.locator('[data-lens="kind"][aria-checked="true"]').count() === 1, 'والافتراضي (النوع) بلا مفتاح', await page.evaluate(() => location.hash));
  const kg = await page.locator('.rq-grp-n').allInnerTexts();
  check(kg[0] === 'تنفيذي' && kg[1] === 'تأسيسي', 'التجميع بنوع المجلس', kg.join('|'));
  check(await page.locator('tbody[data-group="founding"] .rq-row').count() === 2, 'مجالس التأسيس من كيانين معاً');
  check(/رواد/.test(await page.locator('.rq-row[data-council="council_b"] .rq-cn small').innerText()), 'الصف موسوم بكيانه');
  await page.locator('[data-f="qo"]').check(); await page.waitForTimeout(400);
  check(await page.locator('.rq-row').count() === 1, 'فلتر «المتأخر فقط»');
  await reload(page);
  check(/qo=1/.test(await page.evaluate(() => location.hash)) && await page.locator('[data-lens="kind"][aria-checked="true"]').count() === 1 && await page.locator('.rq-row').count() === 1, 'العدسة والفلتر باقيان بعد إعادة التحميل');
  await page.locator('[data-f="qo"]').uncheck(); await page.waitForTimeout(300);
  await page.locator('[data-f="qk"]').selectOption('exec'); await page.waitForTimeout(300);
  check(await page.locator('.rq-row').count() === 1, 'فلتر النوع');
  await page.locator('[data-f="qk"]').selectOption(''); await page.waitForTimeout(300);
  await page.locator('[data-lens="org"]').click(); await page.waitForTimeout(300);
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

async function rb(page) {
  console.log(`${TAG} (b) بذر المجلس من القوالب ثم التراجع`);
  await page.locator('.rq-row[data-council="council_a"] a').click(); await page.waitForTimeout(500);
  check(/^#council\?id=council_a/.test(await page.evaluate(() => location.hash)), 'التفاصيل في الرابط');
  await page.locator('[data-seed]').click(); await page.waitForTimeout(200); await confirmModal(page);
  check(await page.locator('.rq-item').count() === 7, 'سبعة متطلبات من القوالب', String(await page.locator('.rq-item').count()));
  check(await reqEl(page, 'اكتمال المقاعد').getAttribute('data-st') === 'doing', 'متطلب المقاعد محسوب (1 من 2 ← جارٍ)');
  await undo(page);
  check(await page.locator('.rq-item').count() === 0, 'التراجع يزيل البذر');
  await page.locator('[data-seed]').click(); await page.waitForTimeout(200); await confirmModal(page);
  check(await page.locator('.rq-item').count() === 7, 'أُعيد البذر');
}

async function rc(page) {
  console.log(`${TAG} (c) الحالة والتعديل والتأخر`);
  await reqEl(page, 'الميثاق أو اللائحة').locator('[data-status]').click(); await page.waitForTimeout(500);
  check((await reqRow(page, 'الميثاق أو اللائحة')).status === 'doing', 'نقرة الحالة: جارٍ');
  await act(reqEl(page, 'تعيين أمين السر').locator('[data-edit]')); await page.waitForTimeout(300);
  await page.locator('[data-name="due_on"]').fill('2025-02-01');
  await page.locator('[data-name="owner"]').selectOption('ind_s');
  await confirmModal(page);
  const it = reqEl(page, 'تعيين أمين السر');
  check(await it.getAttribute('data-overdue') === '1' && /سارة/.test(await it.innerText()), 'الموعد الفائت «متأخر» والمسؤول ظاهر');
  check(/متأخر/.test(await page.locator('[data-req-line]').innerText()), 'السطر يعدّ المتأخر');
  await act(reqEl(page, 'التقرير الدوري الأول').locator('[data-na]')); await page.waitForTimeout(500);
  check(/المتطلبات 0\/6/.test(await page.locator('[data-req-line]').innerText()), '«لا ينطبق» خارج العدّ', await page.locator('[data-req-line]').innerText());
}

async function rd(page) {
  console.log(`${TAG} (d) أسند… ثم إنجاز المهمة`);
  await reqEl(page, 'اعتماد الخطة').locator('[data-assign]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="assignee"]').fill('عمر');
  await confirmModal(page);
  const row = await reqRow(page, 'اعتماد الخطة');
  const t = ((await LS(page)).tasks || []).find(x => String(x.id) === String(row?.task_id));
  check(t && t.link_level === 'council' && t.link_id === 'council_a' && t.assignee === 'عمر', 'مهمة مسندة على المجلس', JSON.stringify(t));
  check(row?.status === 'doing', 'المتطلب «جارٍ»');
  const it = reqEl(page, 'اعتماد الخطة');
  check(await it.locator('[data-status]').count() === 0 && await it.locator('[data-linked]').count() === 1 && /مرتبط بمهمة/.test(await it.innerText()), 'لا تبديل يدوي للمرتبط بمهمة مفتوحة');
  await page.evaluate(id => window.__mw.store.taskUpdate(id, { done: true }), t.id); await page.waitForTimeout(300);
  await gotoHash(page, '#reqs'); await gotoHash(page, '#reqs?council=council_a');
  check(await reqEl(page, 'اعتماد الخطة').getAttribute('data-st') === 'done', 'إنجاز المهمة يجعل المتطلب «منجزاً»');
  await page.waitForTimeout(500);
  check((await reqRow(page, 'اعتماد الخطة')).status === 'done', 'وحُفظ «منجز»');
}

async function re(page) {
  console.log(`${TAG} (e) ＋ متطلب، والترتيب، والحذف، واطلب الاستكمال`);
  await page.locator('[data-add]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="title"]').fill('فتح الحساب البنكي');
  await confirmModal(page);
  check(await page.locator('.rq-item:not([data-req-done] *)').last().innerText().then(x => /فتح الحساب البنكي/.test(x)), 'متطلب مخصص في الآخر');
  await act(reqEl(page, 'فتح الحساب البنكي').locator('[data-move="-1"]')); await page.waitForTimeout(500);
  const titles = await page.locator('.rq-t:not([data-req-done] *)').allInnerTexts();
  check(titles.indexOf('فتح الحساب البنكي') === titles.length - 2, 'نُقل خطوة للأعلى');
  await act(reqEl(page, 'فتح الحساب البنكي').locator('[data-del]')); await page.waitForTimeout(200); await confirmModal(page);
  check(!(await reqRow(page, 'فتح الحساب البنكي')), 'حذف ناعم');
  await act(reqEl(page, 'الاجتماع الأول').locator('[data-del]')); await page.waitForTimeout(200); await confirmModal(page);
  check(await page.locator('[data-seed]').count() === 0, 'المحذوف من قالب لا يُعرض للبذر مجدداً');
  await undo(page);
  check(!!(await reqRow(page, 'الاجتماع الأول')), 'التراجع يعيده');
  await reqEl(page, 'الميثاق أو اللائحة').locator('[data-assign]').click(); await page.waitForTimeout(300); await confirmModal(page);
  const tid = (await reqRow(page, 'الميثاق أو اللائحة')).task_id;
  await act(reqEl(page, 'الميثاق أو اللائحة').locator('[data-del]')); await page.waitForTimeout(200); await confirmModal(page);
  check(!((await LS(page)).tasks || []).some(x => x.id === tid), 'حذف المسند يحذف مهمته المفتوحة');
  await undo(page);
  check(((await LS(page)).tasks || []).some(x => x.id === tid) && !!(await reqRow(page, 'الميثاق أو اللائحة')), 'التراجع يعيد المتطلب ومهمته');
  await page.locator('[data-gv-request]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="assignee"]').fill('أمين');
  await confirmModal(page);
  const t = ((await LS(page)).tasks || []).find(x => /^أكمل .*مجلس الأهلية/.test(x.title || ''));
  check(t && t.link_id === 'council_a' && /أمين السر/.test(t.title), 'مهمة الإكمال الواحدة بالناقص (T4)', short(t?.title, 160));
  await gotoHash(page, '#councils?gv=councils');
  const line = page.locator('.cc-card [data-cc-reqs]').first();
  check(/\d+\/\d+/.test(await line.innerText()), 'سطر التقدم على بطاقة المجلس', await line.innerText());
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

async function rf(page) {
  console.log(`${TAG} (f) القوالب للمالك`);
  await gotoHash(page, '#reqs?tpl=1');
  check(await page.locator('.rq-tg').count() >= 1, 'القوالب مجمّعة بالكيان');
  await page.locator('[data-tadd]').click(); await page.waitForTimeout(300);
  await page.locator('[data-name="title"]').fill('سجل رواد');
  await page.locator('[data-name="org_id"]').selectOption('org_r');
  await confirmModal(page);
  check(await page.locator('.rq-tg[data-org="org_r"]').filter({ hasText: 'سجل رواد' }).count() === 1, 'قالب للكيان تحت رأسه');
  await gotoHash(page, '#reqs?council=council_c');
  check(/سجل رواد/.test(await page.locator('[data-seed]').innerText().catch(() => '') + await page.evaluate(() => document.body.innerText)) || await page.locator('[data-seed]').count() === 1, 'قالب الكيان متاح لبذر مجلسه');
  check(await overflow(page) <= 1, 'لا تمرير أفقي');
}

async function rg(page) {
  console.log(`${TAG} (g) المستخدم للقراءة فقط`);
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'viewer', rows: [], all_councils: true })));
  await reload(page);
  await gotoHash(page, '#reqs?council=council_b');
  check(await page.locator('.rq-item').count() === 2, 'يرى المتطلبات');
  check(!(await page.locator('[data-status],[data-assign],[data-add],[data-seed],[data-gv-request],[data-del]').count()), 'بلا أفعال كتابة');
  await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'editor', rows: [], all_councils: true })));
  await reload(page);
  await gotoHash(page, '#reqs?tpl=1');
  check(await page.locator('[data-tadd],[data-tedit]').count() === 0, 'المحرر لا يعدّل القوالب (للمالك وحده)');
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await reload(page);
}

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
/* T4: ما دون الفعل الأول في صف المقعد والمتطلب داخل «⋯» */
async function act(loc) {
  const more = loc.locator('xpath=ancestor::details[contains(@class,"gv-more")][1]');
  if (await more.count() && !await more.evaluate(d => d.open)) await more.locator('summary').click();
  await loc.click();
}
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(500); }
async function reload(page) { await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await page.waitForTimeout(400); }
async function closeAll(page) { for (let i = 0; i < 4; i++) { if (!(await page.locator('.modal[data-open="true"]').count())) return; await page.locator('#modal-cancel').click(); await page.waitForTimeout(250); } }
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
async function confirmModal(page) { await page.locator('#modal-confirm').last().click(); await page.waitForTimeout(600); }
const seatState = (page, n) => page.locator(`.st-seat[data-seat="${n}"]`).getAttribute('data-state');
const seatText = (page, n) => page.locator(`.st-seat[data-seat="${n}"]`).innerText().then(t => t.replace(/\s+/g, ' '));
const seatRow = async (page, n) => (await LS(page)).council_seats.find(s => s.council_id === 'council_a' && Number(s.seat_no) === n && !s.deleted_at);
async function undo(page) { await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(700); }

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => {
      if (!sessionStorage.getItem('e2e_seeded_rq')) {
        localStorage.clear();
        localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
        localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');   /* R2: الفحص يمرّن أدوات «التشغيل» (الصفحات في «القيادة» ملخص للقراءة) */
        sessionStorage.setItem('e2e_seeded_rq', '1');
      }
    }, FIXTURE);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(m.text()); });
    await page.goto(`${base}/index.html#today`);
    const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
    if (!booted) { fail(`التطبيق لم يقلع: ${errs.join(' | ') || 'بلا رسالة'}`); await ctx.close(); continue; }
    for (const s of [ra, rb, rc, rd, re, rf, rg]) {
      try { await s(page); } catch (e) { if (process.env.E2E_DEBUG) console.log(e.stack); fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(!errs.length, 'لا أخطاء JavaScript', short(errs.join(' | '), 400));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص متطلبات المجلس (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص متطلبات المجلس سليم.');
