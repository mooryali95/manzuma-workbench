/**
 * tests/e2e/ops-desk.e2e.mjs  (R5 «مكتب التشغيل»)
 *  (1) «اليوم» في «التشغيل» مكتب بأقسام (dk=today|tasks|projects|queue) في الرابط، ويبقى القسم بعد إعادة التحميل.
 *  (2) المسارات القديمة (#tasks · #mine · #queue) تُحوَّل إلى قسمها وتعمل.
 *  (3) العدّادات = المصدر الواحد (levelTally من health-model، والطابور = data-total في القسم، ومشاريعي = قائمتها).
 *  (4) جدول الأعمال في «كل المحافظ»: تحرير المسؤول والحالة والموعد في السطر ثم «تراجع».
 *  (5) التحديد المتعدد ← معاينة واحدة ← تطبيق ← «تراجع» واحد للدفعة.
 *  (6) «أسند» الجماعي يطلب المُسنَد إليه داخل المعاينة.
 *  (7) الأرشفة دون اتصال تُرفض (فعل حساس) ولا يتغيّر شيء.
 *  (8) المشاهد بلا أدوات تحرير.
 *  (9) فلتر شريط السياق (xt) يحصر الجدول.
 * (10) «إعداد الهيكل» (#build، والوسوم #tags قسم فيه) خارج «الإدارة»، وروابط «الإدارة» العميقة القديمة تُحوَّل.
 * (11) «القيادة» بلا تغيير: لا جدول تحرير، وأربعة تبويبات، و«اليوم» بلا أقسام.
 * (12) 390px: الجدول بطاقات بلا تمرير أفقي، والمكتب كذلك.
 *  ولا أخطاء JavaScript. الانتظار لحالة مستقرة بـwaitForFunction لا بالعدّ فور النقر.
 *   node tests/e2e/ops-desk.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

const TODAY = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const plus = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);

const FIXTURE = {
  councils: [
    { id: 'council_a', name_ar: 'مجلس التشغيل', icon: '🏛', color: '#8B6914', sort_order: 10, is_active: true, status: 'active' },
    { id: 'council_b', name_ar: 'مجلس النمو', icon: '🧪', color: '#085041', sort_order: 20, is_active: true, status: 'active' }],
  portfolios: [
    { id: 'pf_a', key: 'a', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 10, council_id: 'council_a' },
    { id: 'pf_b', key: 'b', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 10, council_id: 'council_b' }],
  concepts: [
    { id: 'c_a', name: 'خط التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_a', council_id: 'council_a', is_active: true },
    { id: 'c_b', name: 'خط النمو', entity_type: 'مفهوم', portfolio_id: 'pf_b', council_id: 'council_b', is_active: true }],
  products: [],
  initiatives: [{ id: 'w4', name: 'مبادرة النمو', entity_type: 'مبادرة', parent_id: 'c_b', is_active: true, status: 'active' }],
  projects: [
    { id: 'w1', name: 'مشروع البوابة', entity_type: 'مشروع', parent_id: 'c_a', is_active: true, status: 'active', owner: 'سارة' },
    { id: 'w2', name: 'مشروع المنصة', entity_type: 'مشروع', parent_id: 'c_a', is_active: true, status: 'active' },
    { id: 'w3', name: 'مشروع التقارير', entity_type: 'مشروع', parent_id: 'c_b', is_active: true, status: 'active' }],
  project_phases: [
    { id: 'ph1', item_id: 'w1', name_ar: 'الإطلاق', start_date: plus(-30), end_date: plus(20), status: 'in_progress', is_milestone: true, sort_order: 1 },
    { id: 'ph2', item_id: 'w2', name_ar: 'التسليم', start_date: plus(-60), end_date: plus(-5), status: 'in_progress', sort_order: 1 }],
  tasks: [
    { id: 't1', title: 'مهمة اليوم', due: TODAY, done: false, created_at: TODAY + 'T08:00:00Z' },
    { id: 't2', title: 'مهمة متأخرة', due: plus(-2), done: false, created_at: TODAY + 'T08:00:00Z' },
    { id: 't3', title: 'مهمة منجزة', due: plus(-2), done: true, created_at: TODAY + 'T08:00:00Z' },
    /* مهمتان مربوطتان بمجلسين (للنطاق f_c) */
    { id: 't4', title: 'مهمة مشروع البوابة', due: plus(3), done: false, link_level: 'item', link_id: 'w1', created_at: TODAY + 'T08:00:00Z' },
    { id: 't5', title: 'مهمة مشروع التقارير', due: plus(3), done: false, link_level: 'item', link_id: 'w3', created_at: TODAY + 'T08:00:00Z' }],
  /* تكليف قرار مفتوح على عمل في «مجلس التشغيل» (يُعدّ في «مهامي») */
  decisions: [{ id: 'd1', item_id: 'w2', council_id: 'council_a', outcome: 'اعتماد', action: 'إعداد العرض', action_owner: 'سارة', action_due: plus(5), decided_at: TODAY + 'T09:00:00Z' }],
  individuals: ['نورة', 'ليلى', 'خالد'].map((name_ar, i) => ({ id: 'ind_' + i, name_ar })), entities: [], formations: [], formation_members: [], formation_entities: []
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const hash = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
const waitFn = (page, fn, arg, timeout = 6000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
async function go(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForTimeout(150);
}
const row = (page, id) => page.evaluate((id) => {
  const s = window.__manzuma.store; return ['products', 'initiatives', 'projects'].flatMap(t => s.full[t] || []).find(r => r.id === id) || null;
}, id);
async function closeAll(page) {
  for (let i = 0; i < 3; i++) {
    if (!(await page.locator('.modal[data-open="true"]').count())) return;
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  }
}
async function clickUndo(page) {
  const b = page.locator('.toast-undo .tu-btn').last();
  if (!(await b.count())) return false;
  await b.click();
  return true;
}

async function boot(ctx, h, mode = 'ops', access = null) {
  await ctx.addInitScript(([f, mode, access]) => {
    if (!sessionStorage.getItem('s')) {
      localStorage.clear();
      localStorage.setItem('manzuma_wb_v4', JSON.stringify(f));
      localStorage.setItem('mi_welcome_done', '1');
      localStorage.setItem('wb_nav_mode', mode);
      if (access) localStorage.setItem('mw-local-access', JSON.stringify(access));
      sessionStorage.setItem('s', '1');
    }
  }, [FIXTURE, mode, access]);
  const page = await ctx.newPage();
  page._errs = [];
  page.on('pageerror', e => page._errs.push(e.message));
  await page.goto(`${base}/index.html${h}`);
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(400);
  return page;
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  /* ─── 1280: المالك في «التشغيل» ─── */
  {
    TAG = '[1280]';
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    const page = await boot(ctx, '#today');

    console.log(`${TAG} (1) المكتب: الأقسام وdk في الرابط وبعد التحميل`);
    check(await waitFn(page, () => document.querySelectorAll('.desk-tabs [data-dk]').length === 4), 'أربعة أقسام: اليوم · مهامي · مشاريعي · الطابور',
      await page.$$eval('.desk-tabs [data-dk]', xs => xs.map(x => x.dataset.dk).join(',')));
    check(await page.locator('.desk[data-desk="today"] .td').count() === 1, 'القسم الافتراضي «اليوم» يرسم صفحة اليوم');
    check(await page.locator('#section-tabs .sec-tab, #section-tabs a').count() === 0, 'لا شريط فرعي مكرر فوق المكتب');
    await page.locator('.desk-tabs [data-dk="tasks"]').click();
    check(await waitFn(page, () => location.hash.includes('dk=tasks') && document.querySelector('.desk')?.dataset.desk === 'tasks'), 'النقر على «مهامي» ← dk=tasks', await hash(page));
    await page.locator('.desk-tabs [data-dk="queue"]').click();
    await waitFn(page, () => document.querySelector('.desk')?.dataset.desk === 'queue' && document.querySelector('[data-queue]'));
    await page.reload(); await page.waitForSelector('#app-root > *');
    check(await waitFn(page, () => document.querySelector('.desk')?.dataset.desk === 'queue' && !!document.querySelector('.desk-body [data-queue]')), 'بعد إعادة التحميل يبقى «الطابور»', await hash(page));

    console.log(`${TAG} (2) المسارات القديمة تُحوَّل وتعمل`);
    for (const [from, dk, sel] of [['#tasks', 'tasks', '.desk-body .tk-group, .desk-body .tk-h, .desk-body section'], ['#mine', 'projects', '.desk-body .mw-page'], ['#queue', 'queue', '.desk-body [data-queue]']]) {
      await go(page, from);
      const okk = await waitFn(page, ([dk, sel]) => location.hash.startsWith('#today?dk=' + dk) && document.querySelector('.desk')?.dataset.desk === dk && !!document.querySelector(sel), [dk, sel]);
      check(okk, `${from} ← #today?dk=${dk}`, await hash(page));
    }

    console.log(`${TAG} (3) العدّادات = المصدر الواحد`);
    await go(page, '#today');
    await waitFn(page, () => document.querySelector('.desk')?.dataset.desk === 'today');
    const src = await page.evaluate(async () => {
      const hm = await import('/js/health-model.js');
      const ck = await import('/js/components/cockpit.js');
      const s = window.__manzuma.store;
      const t = hm.levelTally(s, { access: ck.viewAccess(s) });
      /* P1a: «اليوم» يعدّ ما تعرضه صفحته من المهام (الفائتة والمستحقة اليوم)، لا الأعمال؛ وصحة الأعمال في خاناتها */
      const T = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
      const due = (s.full.tasks || []).filter(x => !x.done && !x.deleted_at && x.due_date && String(x.due_date).slice(0, 10) <= T).length;
      return { today: t.late + t.at_risk, n: t.n, due };
    });
    const nOf = (k) => page.evaluate((k) => Number(document.querySelector(`[data-desk-n="${k}"]`)?.textContent ?? NaN), k);
    check(await nOf('today') === src.due, '«اليوم» = المهام المتأخرة والمستحقة اليوم', `${await nOf('today')} / ${src.due}`);
    const tileLate = await page.evaluate(() => Number(document.querySelector('.td-h-tile[data-one="late"]')?.getAttribute('data-n') ?? NaN));
    const tileRisk = await page.evaluate(() => Number(document.querySelector('.td-h-tile[data-one="at_risk"]')?.getAttribute('data-n') ?? NaN));
    check(tileLate + tileRisk === src.today, 'وبلاطتا الصحة = المتأخر + المعرّض من levelTally', `${tileLate}+${tileRisk}`);
    const tkN = await nOf('tasks');
    await page.locator('.desk-tabs [data-dk="tasks"]').click();
    await waitFn(page, () => !!document.querySelector('.desk-body [data-tk-open]'));
    check(tkN === await page.evaluate(() => Number(document.querySelector('[data-tk-open]')?.dataset.tkOpen ?? NaN)) && tkN >= 4, '«مهامي» = ما يعرضه قسمها (المهام والتكليفات)', String(tkN));
    await go(page, '#today');
    await waitFn(page, () => document.querySelector('.desk')?.dataset.desk === 'today');
    const qn = await nOf('queue');
    await page.locator('.desk-tabs [data-dk="queue"]').click();
    await waitFn(page, () => !!document.querySelector('.desk-body [data-queue]'));
    const qt = await page.evaluate(() => Number(document.querySelector('[data-queue]')?.dataset.n ?? NaN));
    check(qn === qt, '«الطابور» = صفوف قسمه', `${qn} / ${qt}`);
    const pn = await nOf('projects');
    await page.locator('.desk-tabs [data-dk="projects"]').click();
    await waitFn(page, () => !!document.querySelector('.desk-body .mw-page'));
    check(pn === await page.evaluate(() => Number(document.querySelector('.mw-page')?.dataset.mwN ?? NaN)), '«مشاريعي» = قائمتها');
    /* تحت نطاق مجلس (f_c): العدّادات = ما تعرضه الأقسام بالنطاق نفسه */
    await go(page, '#today?f_c=council_b');
    await waitFn(page, () => document.querySelector('.desk')?.dataset.desk === 'today' && location.hash.includes('f_c=council_b'));
    const tkC = await nOf('tasks'), qC = await nOf('queue');
    await page.locator('.desk-tabs [data-dk="tasks"]').click();
    await waitFn(page, () => location.hash.includes('dk=tasks') && !!document.querySelector('.desk-body [data-tk-open]'));
    const tkCs = await page.evaluate(() => Number(document.querySelector('[data-tk-open]')?.dataset.tkOpen ?? NaN));
    check(tkC === tkCs && tkC < tkN, 'f_c: «مهامي» = قسمها بالنطاق (أقل من الكل)', `${tkC} / ${tkCs} / ${tkN}`);
    await page.locator('.desk-tabs [data-dk="queue"]').click();
    await waitFn(page, () => location.hash.includes('dk=queue') && !!document.querySelector('.desk-body [data-queue]'));
    const qCs = await page.evaluate(() => Number(document.querySelector('[data-queue]')?.dataset.n ?? NaN));
    check(qC === qCs, 'f_c: «الطابور» = صفوف قسمه بالنطاق', `${qC} / ${qCs}`);
    await go(page, '#today?f_c=');

    console.log(`${TAG} (4) جدول الأعمال: تحرير في السطر ثم «تراجع»`);
    await go(page, '#board');
    check(await waitFn(page, () => document.querySelectorAll('[data-works-table] [data-wt-row]').length === 4), 'الجدول بأعمال المستوى الأربعة');
    const heads = await page.$$eval('.wt-table thead th:not(.wt-ck)', xs => xs.map(x => x.textContent.trim()).join('|'));
    check(heads === 'العنوان|النوع|المحفظة|المسار · المجلس|المسؤول|الحالة/الحكم|المعلم التالي|الموعد', 'الأعمدة بالترتيب', heads);
    check(await page.locator('.bd-kpis').count() === 1, 'مؤشرات «كل المحافظ» باقية فوق الجدول');
    const own = page.locator('[data-wt-row="w1"] [data-wt-edit="owner"]');
    await own.selectOption({ label: 'نورة' });   /* v6_115: المسؤول من الموارد */
    check(await waitFn(page, () => window.__manzuma.store.full.projects.find(r => r.id === 'w1')?.owner === 'نورة'), 'المسؤول حُفظ (نورة)');
    await clickUndo(page);
    check(await waitFn(page, () => window.__manzuma.store.full.projects.find(r => r.id === 'w1')?.owner === 'سارة'), '«تراجع» أعاد «سارة»', (await row(page, 'w1'))?.owner);
    await page.waitForSelector('[data-wt-row="w1"] [data-wt-edit="due"]');
    await page.locator('[data-wt-row="w1"] [data-wt-edit="due"]').fill(plus(40));
    await page.locator('[data-wt-row="w1"] [data-wt-edit="due"]').dispatchEvent('change');
    check(await waitFn(page, (d) => window.__manzuma.store.full.project_phases.find(p => p.id === 'ph1')?.end_date === d, plus(40)), 'الموعد عدّل المعلم التالي');
    await clickUndo(page);
    check(await waitFn(page, (d) => window.__manzuma.store.full.project_phases.find(p => p.id === 'ph1')?.end_date === d, plus(20)), '«تراجع» أعاد الموعد');
    await page.waitForSelector('[data-wt-row="w3"] [data-wt-edit="status"]');
    await page.locator('[data-wt-row="w3"] [data-wt-edit="status"]').selectOption('paused');
    check(await waitFn(page, () => window.__manzuma.store.full.projects.find(r => r.id === 'w3')?.status === 'paused'), 'الحالة ← موقوف');
    await clickUndo(page);
    check(await waitFn(page, () => window.__manzuma.store.full.projects.find(r => r.id === 'w3')?.status === 'active'), '«تراجع» أعاد «نشط»');

    console.log(`${TAG} (5) دفعة: معاينة واحدة ← تطبيق ← «تراجع» واحد`);
    await page.waitForSelector('[data-wt-sel="w1"]');
    await page.locator('[data-wt-sel="w1"]').check(); await page.locator('[data-wt-sel="w2"]').check();
    check(await waitFn(page, () => /2/.test(document.querySelector('[data-bulk="wt"] [data-bulk-count]')?.textContent || '')), 'العدّاد: 2 محددة');
    await page.locator('#wt-bulk-move').click();
    check(await waitFn(page, () => document.querySelectorAll('.modal[data-open="true"]').length === 1 && document.querySelectorAll('.modal[data-open="true"] .imp-diff li').length === 2), 'معاينة واحدة تسرد العملين');
    await page.locator('.modal[data-open="true"] select[data-name="value"]').selectOption('pf_b');
    await page.locator('#modal-confirm').click();
    check(await waitFn(page, () => ['w1', 'w2'].every(id => window.__manzuma.store.full.projects.find(r => r.id === id)?.portfolio_override_id === 'pf_b')), 'نُقل العملان إلى «محفظة النمو»');
    check(await page.locator('.toast-undo').count() >= 1, '«تراجع» واحد للدفعة');
    await clickUndo(page);
    check(await waitFn(page, () => ['w1', 'w2'].every(id => !window.__manzuma.store.full.projects.find(r => r.id === id)?.portfolio_override_id)), '«تراجع» واحد أعاد العملين معاً');

    console.log(`${TAG} (5ب) فشل جزئي يعكس ما طُبّق`);
    await page.waitForSelector('[data-wt-sel="w1"]');
    await page.locator('[data-wt-sel="w1"]').check(); await page.locator('[data-wt-sel="w2"]').check();
    /* الكتابة الثانية تفشل (حقن في المتجر داخل الفحص) */
    await page.evaluate(() => { const s = window.__manzuma.store; const orig = s.actUpdate.bind(s); let n = 0;
      s.actUpdate = async (...a) => { if (++n === 2) { s.actUpdate = orig; throw new Error('فشل مقصود'); } return orig(...a); }; });
    await page.locator('#wt-bulk-assign').click();
    await page.waitForSelector('.modal[data-open="true"] select[data-name="value"]');
    await page.locator('.modal[data-open="true"] select[data-name="value"]').selectOption({ label: 'ليلى' });
    await page.locator('#modal-confirm').click();
    check(await waitFn(page, () => /فشل مقصود/.test(document.body.innerText)), 'رسالة الفشل');
    check(await waitFn(page, () => ['w1', 'w2'].every(id => window.__manzuma.store.full.projects.find(r => r.id === id)?.owner !== 'ليلى')), 'لا نصف دفعة: ما طُبّق عُكس',
      JSON.stringify([(await row(page, 'w1'))?.owner, (await row(page, 'w2'))?.owner]));
    check((await row(page, 'w1'))?.owner === 'سارة', 'w1 عاد إلى «سارة»');
    await page.evaluate(() => { document.querySelectorAll('[data-wt-sel]:checked').forEach(c => c.click()); });

    console.log(`${TAG} (6) «أسند» يطلب المُسنَد إليه في المعاينة`);
    await page.waitForSelector('[data-wt-sel="w2"]');
    await page.locator('[data-wt-sel="w2"]').check(); await page.locator('[data-wt-sel="w3"]').check();
    await page.locator('#wt-bulk-assign').click();
    check(await waitFn(page, () => !!document.querySelector('.modal[data-open="true"] select[data-name="value"]') && document.querySelectorAll('.modal[data-open="true"] .imp-diff li').length === 2), 'المعاينة فيها حقل «المُسنَد إليه» وتسرد العملين');
    await page.locator('.modal[data-open="true"] select[data-name="value"]').selectOption({ label: 'خالد' });
    await page.locator('#modal-confirm').click();
    check(await waitFn(page, () => ['w2', 'w3'].every(id => window.__manzuma.store.full.projects.find(r => r.id === id)?.owner === 'خالد')), 'أُسند العملان إلى «خالد»');
    await clickUndo(page);
    check(await waitFn(page, () => ['w2', 'w3'].every(id => !window.__manzuma.store.full.projects.find(r => r.id === id)?.owner)), '«تراجع» أعاد الإسناد');

    console.log(`${TAG} (7) الأرشفة دون اتصال تُرفض`);
    await page.waitForSelector('[data-wt-sel="w3"]');
    await page.locator('[data-wt-sel="w3"]').check();
    await ctx.setOffline(true); await page.waitForTimeout(300);
    await page.locator('#wt-bulk-archive').click();
    check(await waitFn(page, () => /تحتاج اتصالاً/.test(document.querySelector('.toast-container, #toast-container, body')?.innerText || '')), 'رسالة «تحتاج اتصالاً»');
    check(await page.locator('.modal[data-open="true"]').count() === 0, 'لا معاينة ولا تنفيذ');
    check((await row(page, 'w3'))?.status === 'active', 'العمل باقٍ نشطاً');
    await ctx.setOffline(false); await page.waitForTimeout(300);
    await page.locator('#wt-bulk-archive').click();
    check(await waitFn(page, () => document.querySelectorAll('.modal[data-open="true"] .imp-diff li').length === 1), 'متصلاً: معاينة الأرشفة');
    await page.locator('#modal-confirm').click();
    check(await waitFn(page, () => window.__manzuma.store.full.projects.find(r => r.id === 'w3')?.status === 'archived'), 'أُرشف');
    await clickUndo(page);
    check(await waitFn(page, () => window.__manzuma.store.full.projects.find(r => r.id === 'w3')?.status !== 'archived'), '«تراجع» استعاد المؤرشف');
    await closeAll(page);

    console.log(`${TAG} (9) فلتر شريط السياق يحصر الجدول`);
    await go(page, '#board?xt=project');
    check(await waitFn(page, () => document.querySelectorAll('[data-wt-row]').length === 3 && !document.querySelector('[data-wt-row="w4"]')), 'xt=project: المشاريع الثلاثة وحدها',
      String(await page.locator('[data-wt-row]').count()));
    await go(page, '#board?xt=');

    console.log(`${TAG} (10) «إعداد الهيكل» (الهيكل والوسوم) خارج «الإدارة»، والروابط القديمة تُحوَّل`);
    await go(page, '#admin?tab=structure&at=setup');
    check(await waitFn(page, () => location.hash.startsWith('#build') && !!document.querySelector('[data-ops-tool="build"]') && !!document.querySelector('.adm-row')), '#admin?tab=structure ← #build', await hash(page));
    check(/at=setup/.test(await hash(page)) || await page.locator('#adm-setup').count() === 1, 'المعاملات ترافق التحويل');
    await go(page, '#admin?tab=tags');
    check(await waitFn(page, () => location.hash.startsWith('#tags') && !!document.querySelector('[data-ops-tool="tags"]')), '#admin?tab=tags ← #tags', await hash(page));
    await go(page, '#admin');
    await waitFn(page, () => !!document.querySelector('.adm-tabs:not([data-ops-tool])'));
    const at = await page.$$eval('.adm-tabs [data-tab]', xs => xs.map(x => x.dataset.tab));
    check(!at.includes('structure') && !at.includes('tags') && at.includes('works') && at.includes('archive'), '«الإدارة» صيانة وحدها (بلا الهيكل والوسوم)', at.join(','));
    await go(page, '#map');
    /* T5: «إعداد الهيكل» بيت واحد: في قائمة ⚙، و«الوسوم» قسم داخله */
    await waitFn(page, () => !!document.querySelector('#tools-pop [data-optool="build"]'));
    check(await page.locator('#tools-pop a[href^="#build"]').count() === 1 && await page.locator('#section-tabs a[href^="#tags"], #tools-pop [data-optool="tags"]').count() === 0, '«إعداد الهيكل» مرة واحدة في ⚙ (والوسوم داخله)');
    await go(page, '#build');
    await waitFn(page, () => !!document.querySelector('[data-ops-tool="build"] a[href^="#tags"]'));
    check(await page.locator('[data-ops-tool="build"] a[href^="#tags"]').count() >= 1, '«الوسوم والبراندات» قسم داخل «إعداد الهيكل»');
    check(!page._errs.length, 'لا أخطاء JavaScript', page._errs.join(' | '));
    await ctx.close();
  }

  /* ─── المشاهد: لا أدوات تحرير ─── */
  {
    TAG = '[viewer]';
    console.log(`${TAG} (8) المشاهد`);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    const page = await boot(ctx, '#board', 'ops', { role: 'viewer', all_councils: true, rows: [] });
    check(await waitFn(page, () => document.querySelectorAll('[data-wt-row]').length > 0), 'الجدول ظاهر للقراءة');
    check(await page.locator('[data-works-table][data-editable="0"]').count() === 1, 'الجدول للقراءة');
    check(await page.locator('[data-wt-edit], [data-wt-sel], [data-bulk="wt"]').count() === 0, 'لا تحرير ولا خانات ولا شريط جماعي');
    check(!page._errs.length, 'لا أخطاء JavaScript', page._errs.join(' | '));
    await ctx.close();
  }

  /* ─── محرر مجلس واحد: وجهات النقل بمجالس كتابته وحدها ─── */
  {
    TAG = '[editor]';
    console.log(`${TAG} (8ب) وجهة النقل بصلاحية`);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    const page = await boot(ctx, '#board', 'ops', { role: 'editor', rows: [{ council_id: 'council_a', role: 'editor' }, { council_id: 'council_b', role: 'viewer' }] });
    check(await waitFn(page, () => !!document.querySelector('[data-wt-sel="w1"]')), 'صفوف مجلسه قابلة للتحديد');
    check(await page.locator('[data-wt-sel="w3"]').count() === 0, 'صف مجلس القراءة بلا خانة');
    await page.locator('[data-wt-sel="w1"]').check();
    await page.locator('#wt-bulk-move').click();
    await page.waitForSelector('.modal[data-open="true"] select[data-name="value"]');
    const opts = await page.$$eval('.modal[data-open="true"] select[data-name="value"] option', xs => xs.map(x => x.value));
    check(opts.join(',') === 'pf_a', 'الوجهات: محافظ مجلسه وحده', opts.join(','));
    await closeAll(page);
    check(!page._errs.length, 'لا أخطاء JavaScript', page._errs.join(' | '));
    await ctx.close();
  }

  /* ─── T2: «القيادة» بالهيكل نفسه: المكتب نفسه بأقسامه، و«اليوم» يُقرأ بكثافة القيادة وأقسام العمل بلا أفعال ─── */
  {
    TAG = '[lead]';
    console.log(`${TAG} (11) القيادة: المكتب نفسه للقراءة`);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    const page = await boot(ctx, '#board', 'lead');
    await waitFn(page, () => !!document.querySelector('[data-lead-page="board"]'));
    check(await page.locator('[data-works-table], [data-wt-edit]').count() === 0, 'لا جدول تحرير في «القيادة»');
    const tabs = await page.$$eval('.main-nav .nav-link[data-nav]', xs => xs.filter(x => !x.hidden).map(x => x.dataset.nav).join(','));
    check(tabs === 'today,overview,councils,resources,plan', 'التبويبات نفسها («اليوم» أولاً)', tabs);
    await go(page, '#today');
    await waitFn(page, () => !!document.querySelector('.td'));
    check(await page.locator('.desk-tabs [data-dk]').count() >= 3, '«اليوم» المكتب نفسه بأقسامه');
    check(await page.locator('[data-lead-page="today"]').count() === 1, '«اليوم» بكثافة القيادة (ملخص بلا أدوات)');
    await go(page, '#tasks');
    await page.waitForTimeout(300);
    check((await hash(page)).startsWith('#today?dk=tasks'), 'T2: #tasks ← قسم المكتب في الوضعين', await hash(page));
    check(await page.locator('#app-root[data-ro="lead"]').count() === 1 && await page.$$eval('#app-root input[type="checkbox"]', xs => xs.filter(x => x.offsetParent !== null).length) === 0, 'مهامي في القيادة للقراءة (بلا خانات إنجاز)');
    check(!page._errs.length, 'لا أخطاء JavaScript', page._errs.join(' | '));
    await ctx.close();
  }

  /* ─── 390px ─── */
  {
    TAG = '[390]';
    console.log(`${TAG} (12) 390px`);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    const page = await boot(ctx, '#board');
    check(await waitFn(page, () => document.querySelectorAll('[data-wt-row]').length === 4), 'الجدول ظاهر');
    const disp = await page.evaluate(() => getComputedStyle(document.querySelector('[data-wt-row]')).display);
    check(disp === 'block', 'الصف بطاقة (display:block)', disp);
    check(!(await hScroll(page)), 'لا تمرير أفقي في «كل المحافظ»');
    for (const h of ['#today', '#today?dk=tasks', '#today?dk=projects', '#today?dk=queue', '#build', '#tags']) {
      await go(page, h); await page.waitForTimeout(500);
      check(!(await hScroll(page)), `لا تمرير أفقي: ${h}`);
    }
    check(!page._errs.length, 'لا أخطاء JavaScript', page._errs.join(' | '));
    await ctx.close();
  }
} catch (e) {
  fail('استثناء: ' + (e?.stack || e));
} finally {
  await browser.close();
  server.close();
}
console.log(failures.length ? `\n✗ ${failures.length} إخفاق:\n` + failures.join('\n') : '\n✓ كل فحوص «مكتب التشغيل» نجحت');
process.exit(failures.length ? 1 : 0);
