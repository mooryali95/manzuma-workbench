/**
 * tests/e2e/actions-scope.e2e.mjs  (P1b «الثقة: أفعال سليمة ونطاق ثابت»)
 *  (1) فتح عمل أو مفهوم أو محفظة لا يغيّر المستوى المختار: المسار الكامل بكل درجة رابطاً، وسطر «📍» حين يخالف الموطن المستوى،
 *      والتبويب الرئيسي يعود إلى المستوى، وصفحة الكيان والمجلس تنقلانه كما كانتا، والرابط المشارَك بمستوى وبلا مستوى
 *  (2) «القيادة» قراءة على صفحات التفاصيل: لا أزرار تعديل، وبوابة الكتابة ترفض، والقرار باقٍ، و«عدّل في التشغيل» في مكانه،
 *      و«افتح في التشغيل» بإعلان والرجوع يعيد «القيادة» والدرج
 *  (3) «＋ إضافة ← مشروع» بالحقول الإلزامية وحدها و«تراجع»، والعميل إلزامي مع «متعاقد» وحده والخطأ على الحقل
 *  (4) الموطن من كيان الورشة، و«اختر المحفظة…»، وخيارات استيراد MI من الجهة وحدها
 *  (5) تحويل مبادرة ↔ مشروع بـ«تراجع»
 *  (6) الرجوع من عمل في الدرج يعيد القائمة على موضعها
 *  (7) كل صف في الورق والقوائم قابل للنقر فوق الشريط السفلي (elementFromPoint)، و44px على 390
 *  (8) أشرطة الصحة في الأعمال بألوانها
 *  (9) عنوان المتصفح باسم الصفحة، والتركيز على العنوان بعد الشريط الفرعي، وEsc يعيده إلى الزر الفاتح
 *   node tests/e2e/actions-scope.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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
const O = (id, name, so) => ({ id, name_ar: name, kind: 'company', sort_order: so, is_active: true });
const C = (id, name, so, org) => ({ id, name_ar: name, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id: org });
const P = (id, name, so, council, kind) => ({ id, key: id, name_ar: name, color: '#8B6914', bg_color: '#FBF5E4', sort_order: so, council_id: council, kind });
const K = (id, name, pf, council) => ({ id, name, entity_type: 'مفهوم', portfolio_id: pf, council_id: council, is_active: true });
const W = (id, name, k, x = {}) => ({ id, name, entity_type: 'مشروع', parent_id: k, is_active: true, status: 'active', ...x });
const card = (id, col, title) => ({ id, col, title, state: 'proposed', origin: 'manual' });
const FIXTURE = {
  /* كيانات كثيرة: ورقة المستوى تطول على 390 فتُمرَّر */
  orgs: [O('org_m', 'منظومة الخبرة', 1), O('org_c', 'CMO', 2), ...Array.from({ length: 14 }, (_, i) => O('org_f' + i, 'كيان فرعي ' + (i + 1), 10 + i))],
  councils: [C('council_m', 'المجلس التنفيذي', 1, 'org_m'), C('council_m2', 'مجلس الأمناء', 2, 'org_m'), C('council_c', 'المجلس التأسيسي', 3, 'org_c')],
  portfolios: [P('pf_m1', 'محفظة النمو', 1, 'council_m', 'growth'), P('pf_m2', 'محفظة التأسيس', 2, 'council_m', 'founding'), P('pf_m3', 'محفظة الرؤية', 3, 'council_m2', 'vision'), P('pf_c', 'محفظة CMO', 4, 'council_c', 'founding')],
  concepts: [K('k_m', 'مفهوم الخبرة', 'pf_m1', 'council_m'), K('k_c', 'مفهوم المكتب', 'pf_c', 'council_c')],
  products: [{ ...W('p_c', 'منتج المكتب', 'k_c'), entity_type: 'منتج' }],
  initiatives: [{ ...W('i_m', 'مبادرة الخبرة', 'k_m'), entity_type: 'مبادرة' }],
  projects: [W('w_c', 'مشروع المكتب', 'k_c', { parent_item_id: 'p_c' }), ...Array.from({ length: 30 }, (_, i) => W('w_m' + i, `مشروع خبرة ${i + 1}`, 'k_m', i === 0 ? { orbit_decision: 'هل نبدأ؟' } : {}))],
  project_phases: [{ id: 'ph1', item_id: 'w_c', name_ar: 'التحليل', start_date: '2027-01-05', end_date: '2027-02-10', status: 'in_progress', progress: 10, sort_order: 1 }],
  entities: [{ id: 'ent_1', name_ar: 'جمعية إنسان', kind: 'عميل' }], tasks: [], decisions: [], item_links: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }],
  workshops: [
    { id: 'ws_c', title: 'ورشة المكتب', org_id: 'org_c', status: 'open', source: 'manual', body: '', files: [], cards: [card('wc1', 'ideas', 'إطار المكتب'), card('wc3', 'decisions', 'قرار المكتب')] },
    { id: 'ws_m', title: 'ورشة الخبرة', org_id: 'org_m', status: 'open', source: 'manual', body: '', files: [], cards: [card('wc2', 'ideas', 'إطار الخبرة')] }],
  mi_feed: [{ id: 'mi_1', title: 'اجتماع الخبرة', started_at: '2026-12-01T09:00:00Z', duration_min: 30, has_summary: true, suggested_entity: { key: 'org_m', confidence: 1 }, summary: 'ملخص', summary_preview: 'ملخص' }]
};
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const SHOTS = process.env.SHOTS || '';
const shot = (page, name) => SHOTS ? page.screenshot({ path: `${SHOTS}/p1b-${name}-${page.viewportSize().width}.png` }) : null;
const hashOf = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const wait = (page, ms = 500) => page.waitForTimeout(ms);
const current = (page) => page.locator('#level-bar .lv-crumb[aria-current]').innerText().then(s => s.trim(), () => '');
const toasts = (page) => page.$$eval('.toast', xs => xs.map(x => x.textContent).join(' | ')).catch(() => '');
const clearToasts = (page) => page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
const mode = (page) => page.evaluate(() => document.body.dataset.mode);
const rootText = (page) => page.locator('#app-root').innerText().catch(() => '');
const focusId = (page) => page.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.getAttribute('data-g') || `${a.tagName}.${a.className}`) : ''; });
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await wait(page, 550); }
async function setMode(page, m) { await page.evaluate(x => localStorage.setItem('wb_nav_mode', x), m); await page.reload(); await page.waitForSelector('#app-root > *', { timeout: 15000 }); await wait(page, 400); }
async function closeAll(page) {
  for (let i = 0; i < 4; i++) {
    if (!(await page.locator('.modal[data-open="true"], .lv-menu').count())) return;
    const c = page.locator('.modal[data-open="true"] #modal-cancel');
    if (await c.count() && await c.isVisible()) await c.click(); else await page.keyboard.press('Escape');
    await wait(page, 200);
  }
}
const undo = (page) => page.locator('.toast-undo .tu-btn').last().click().then(() => wait(page, 700));
const confirmModal = (page) => page.locator('#modal-confirm').last().click().then(() => wait(page, 600));
const tab = (page, key) => page.locator(`.main-nav [data-nav="${key}"]`).first();
/* كل زر أو رابط ظاهر داخل sel: مركزه (بعد التمرير إليه) يصيبه هو لا ما فوقه */
const unreachable = (page, sel, item, min = 0) => page.evaluate(async ([s, it, m]) => {
  const box = document.querySelector(s); if (!box) return ['لا يوجد ' + s];
  const bad = [];
  for (const x of box.querySelectorAll(it)) {
    if (!x.getClientRects().length) continue;
    x.scrollIntoView({ block: 'nearest' }); await new Promise(r => requestAnimationFrame(r));
    const r = x.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit || !(x === hit || x.contains(hit) || hit.contains(x) && box.contains(hit))) bad.push(`${x.textContent.trim().slice(0, 30)} ← ${hit?.className || hit?.tagName}`);
    if (r.height + 0.5 < m) bad.push(`${x.textContent.trim().slice(0, 30)} ارتفاعه ${Math.round(r.height)}`);
  }
  return bad;
}, [sel, item, min]);

async function s1(page) {
  console.log(`${TAG} (1) المستوى ثابت عند فتح عمل`);
  await gotoHash(page, '#board?f_o=org_m');
  await clearToasts(page);
  await gotoHash(page, '#item?id=w_c');
  check(await current(page) === 'منظومة الخبرة' && /f_o=org_m/.test(await hashOf(page)), 'فتح عمل لـCMO يبقي المستوى «منظومة الخبرة»', await current(page) + ' ' + await hashOf(page));
  check(!/انتقلت إلى/.test(await toasts(page)), 'بلا تنبيه «انتقلت إلى…»', await toasts(page));
  const crumbs = await page.$$eval('#app-root [data-crumbs] li[data-cr]', xs => xs.map(x => ({ t: (x.querySelector('.cr-nm') || x).textContent.trim(), a: x.querySelector('a')?.getAttribute('href') || '' })));
  const names = crumbs.map(c => c.t).join(' › ');
  check(/CMO › المجلس التأسيسي › محفظة CMO › مفهوم المكتب › منتج المكتب › مشروع المكتب/.test(names), 'المسار: كيان › مجلس › محفظة › مفهوم › منتج › عمل', names);
  check(crumbs.slice(0, -1).every(c => c.a.startsWith('#')), 'كل درجة قبل الأخيرة رابط', JSON.stringify(crumbs));
  const note = await page.locator('[data-away-note]').innerText().catch(() => '');
  check(/هذا العمل في «CMO»، ومستواك «منظومة الخبرة» كما هو/.test(note), 'سطر «📍» يقول أين يعيش العمل', note);
  await shot(page, 'away');
  await tab(page, 'plan').click(); await wait(page);
  check(await current(page) === 'منظومة الخبرة' && /#roadmap/.test(await hashOf(page)), 'التبويب الرئيسي يعود إلى مستوى المستخدم', await hashOf(page));
  await gotoHash(page, '#board');
  check(await current(page) === 'منظومة الخبرة' && !/محفظة CMO/.test(await rootText(page)), 'والأعمال بأعمال المستوى وحده', await hashOf(page));
  for (const [h, w] of [['#concept?id=k_c', 'المفهوم'], ['#portfolio?pf=pf_c', 'المحفظة']]) {
    await gotoHash(page, h);
    check(await current(page) === 'منظومة الخبرة' && await page.locator('[data-away-note]').count() === 1, `${w} من كيان آخر: المستوى ثابت والصفحة تقول موطنها`, await current(page));
    await tab(page, 'resources').click(); await wait(page);
    check(await current(page) === 'منظومة الخبرة' && !/f_pf=pf_c/.test(await hashOf(page)), `ومنها إلى «الموارد» بالمستوى نفسه وبلا المحفظة`, await hashOf(page));
  }
  await gotoHash(page, '#item?id=w_m1');
  check(await page.locator('[data-away-note]').count() === 0, 'داخل المستوى: لا سطر زائد');
  /* من القمة: المسار يكفي، والمستوى القمة */
  await gotoHash(page, '#board?f_o='); await gotoHash(page, '#item?id=w_c');
  check(await current(page) === 'منظومة قيمة' && await page.locator('[data-away-note]').count() === 0, 'من القمة تبقى القمة', await current(page));
  await gotoHash(page, '#board');
  check(/محفظة CMO/.test(await rootText(page)) && /محفظة النمو/.test(await rootText(page)), 'والأعمال بكل الكيانات بعد فتح عمل واحد');
  /* الكيان والمجلس ينقلان المستوى كما كانا، وفتات الكيان كذلك */
  await gotoHash(page, '#item?id=w_c');
  await page.locator('#app-root [data-crumbs] a', { hasText: 'CMO' }).first().click(); await wait(page);
  check(await current(page) === 'CMO', 'فتات الكيان تفتح صفحته وتنقل المستوى', await current(page));
  await gotoHash(page, '#board?f_o='); await gotoHash(page, '#councils?council=council_m');
  check(await current(page) === 'منظومة الخبرة', 'صفحة المجلس تنقل المستوى إلى كيانه', await current(page));
  /* «الكيانات» كل الكيانات دائماً، ولو كان المستوى كياناً */
  await tab(page, 'councils').click(); await wait(page);
  check(await current(page) === 'منظومة قيمة' && await page.locator('[data-entity="org_m"], [data-entity="org_c"]').count() === 2, 'تبويب «الكيانات»: كل الكيانات والمستوى القمة', await hashOf(page));
  /* السابق والتالي في المحفظة، و«＋ إضافة» من صفحة العمل بموطنه لا بالمستوى */
  await gotoHash(page, '#board?f_o=org_m'); await gotoHash(page, '#portfolio?pf=pf_c');
  await page.locator('#btn-new').click(); await wait(page, 300);
  await page.locator('.qc-modal [data-level="initiative"]').click(); await wait(page, 400);
  check(await page.locator('[data-name="_pf"]').inputValue() === 'pf_c' && await page.locator('[data-name="_org"]').inputValue() === 'org_c', '«＋ إضافة» من محفظة كيان آخر معبّأة بموطنها', await page.locator('[data-name="_pf"]').inputValue());
  await closeAll(page);
}
async function s1b(browser, vp) {
  console.log(`${TAG} (1ب) الروابط المشاركة عند أول فتح`);
  for (const [h, want, note] of [['#item?id=w_c', 'منظومة قيمة', 0], ['#item?id=w_c&f_o=org_m', 'منظومة الخبرة', 1], ['#item?id=w_c&f_o=org_c', 'CMO', 0]]) {
    const { ctx, page } = await open(browser, vp, h, 'ops', { mem: true });
    check(await current(page) === want, `${h} ← «${want}»`, await current(page));
    check(await page.locator('[data-away-note]').count() === note, note ? 'والصفحة تقول إن العمل في كيان آخر' : 'بلا تناقض بين الشريط والصفحة');
    await ctx.close();
  }
}
async function s2(page, vp) {
  console.log(`${TAG} (2) «القيادة» قراءة على صفحات التفاصيل`);
  await setMode(page, 'lead');
  for (const h of ['#item?id=w_c', '#item?id=i_m', '#item?id=w_c&tab=phases', '#item?id=w_c&tab=plan', '#item?id=w_c&tab=finance', '#concept?id=k_c', '#portfolio?pf=pf_c', '#portfolio?pf=pf_c&manage=1', '#project?id=w_c']) {
    await gotoHash(page, h);
    const bad = await page.evaluate(() => [...document.querySelectorAll('#app-root button, #app-root a.btn, #app-root [role="button"]')].filter(x => x.getClientRects().length)
      .map(x => (x.textContent.trim() + ' ' + (x.getAttribute('aria-label') || '')).trim()).filter(t => /تعديل|عدّل(?! في التشغيل)|احذف|حذف|أغلق ال|ربط خطة|اربط|أنشئ|مرحلة|＋|إدارة|⚙|\+ /.test(t)));
    check(!bad.length, `${h}: لا أزرار تعديل`, bad.join(' | '));
    const n = await page.evaluate(() => [...document.querySelectorAll('#app-root [data-to-ops]')].filter(x => x.getClientRects().length).length);
    check(n === 1, `${h}: زر «عدّل في التشغيل» واحد`, String(n));
  }
  await gotoHash(page, '#item?id=w_c');
  await shot(page, 'lead-item');
  /* البوابة: كتابة على الصفحة تُرفض، والقرار يمر */
  const gate = await page.evaluate(async () => {
    const out = {}; const s = window._store || window.store;
    const G = await import('./js/write-gate.js');
    try { G.checkWriteGate(); out.edit = 'مرّ'; } catch (e) { out.edit = e.code; }
    try { G.checkWriteGate('decision'); out.dec = 'مرّ'; } catch (e) { out.dec = e.code; }
    out.sys = await G.systemWrite(async () => { try { G.checkWriteGate(); return 'مرّ'; } catch (e) { return e.code; } });
    return out;
  });
  check(gate.edit === 'LEAD_READONLY' && gate.dec === 'مرّ' && gate.sys === 'مرّ', 'البوابة ترفض التعديل وتمرّر القرار والكتابة النظامية', JSON.stringify(gate));
  /* اعتماد القرار باقٍ في «القيادة» من صفحة العمل نفسها */
  await gotoHash(page, '#item?id=w_m0&tab=decisions');
  await page.locator('#app-root [data-decide-open]').click(); await wait(page, 200);
  await page.fill('.dc-form [name="outcome"]', 'نبدأ الآن'); await page.locator('.dc-form [type="submit"]').click(); await wait(page, 600);
  check((await LS(page)).decisions.some(d => d.item_id === 'w_m0' && d.outcome === 'نبدأ الآن') && await mode(page) === 'lead', 'اعتماد القرار ينجح في «القيادة»', await toasts(page));
  await gotoHash(page, '#item?id=w_c');
  await clearToasts(page);
  const h0 = await hashOf(page);
  await page.locator('#app-root [data-to-ops]').first().click(); await wait(page);
  check(await mode(page) === 'ops' && await hashOf(page) === h0, '«عدّل في التشغيل» يبدّل الوضع ويبقى في الصفحة', await mode(page) + ' ' + await hashOf(page));
  check(/أنت الآن في «التشغيل»/.test(await toasts(page)), 'برسالة واضحة', await toasts(page));
  check(await page.locator('#app-root [data-a="edit"]').isVisible(), 'وأزرار التعديل تظهر');
  /* «افتح في التشغيل» من درج القيادة */
  await setMode(page, 'lead');
  await gotoHash(page, '#board?f_o=org_c'); await clearToasts(page);
  await page.locator('[data-lead-card="pf_c"]').click(); await page.waitForSelector('.dd'); await wait(page, 300);
  await page.locator('.dd [data-dd-ops]').first().click(); await wait(page, 700);
  check(await mode(page) === 'ops' && /انتقلت إلى «التشغيل»/.test(await toasts(page)), '«افتح في التشغيل» يعلن تبديل الوضع', await toasts(page));
  await clearToasts(page);
  await page.goBack(); await wait(page, 700);
  check(await mode(page) === 'lead' && await page.locator('.dd').count() === 1, 'الرجوع يعيد «القيادة» والدرج', await mode(page) + ' ' + await hashOf(page));
  check(/عدت إلى «القيادة»/.test(await toasts(page)), 'وبإعلان', await toasts(page));
  await page.keyboard.press('Escape'); await wait(page, 400);
}
async function s6(page) {
  console.log(`${TAG} (6) الرجوع من العمل يعيد قائمة الدرج على موضعها`);
  await setMode(page, 'lead');
  await gotoHash(page, '#board?f_o=org_m');
  const base0 = await hashOf(page);
  await page.locator('[data-lead-card="pf_m1"]').click(); await page.waitForSelector('.dd [data-dd-list]'); await wait(page, 300);
  const body = page.locator('.dd .dd-body');
  await body.evaluate(b => { b.scrollTop = 500; }); await wait(page, 200);
  const top0 = await body.evaluate(b => b.scrollTop);
  check(top0 > 200, 'القائمة طويلة وتُمرَّر', String(top0));
  const idx = await page.evaluate(() => { const b = document.querySelector('.dd .dd-body').getBoundingClientRect(); return [...document.querySelectorAll('.dd [data-dd-list] > li .dd-open')].findIndex(x => x.getBoundingClientRect().top > b.top + 60); });
  await page.locator('.dd [data-dd-list] > li .dd-open').nth(idx).click();
  await page.waitForFunction(() => document.querySelector('.dd')?.dataset.ddType === 'w'); await wait(page, 200);
  await shot(page, 'drawer');
  check(await page.locator('.dd [data-dd-back]').isVisible(), 'زر «القائمة» في رأس تفصيل العمل');
  await page.goBack(); await page.waitForSelector('.dd [data-dd-list]'); await wait(page, 400);
  const top1 = await page.locator('.dd .dd-body').evaluate(b => b.scrollTop);
  check(Math.abs(top1 - top0) < 40, 'الرجوع يعيد القائمة على موضعها', `${top0} ← ${top1}`);
  await page.locator('.dd [data-dd-list] > li .dd-open').nth(idx).click();
  await page.waitForFunction(() => document.querySelector('.dd')?.dataset.ddType === 'w'); await wait(page, 200);
  await page.locator('.dd [data-dd-back]').click(); await page.waitForSelector('.dd [data-dd-list]'); await wait(page, 300);
  check(await page.locator('.dd [data-dd-list]').count() === 1, 'وزر «القائمة» كذلك');
  await page.locator('.dd [data-dd-list] > li .dd-open').nth(idx).click();
  await page.waitForFunction(() => document.querySelector('.dd')?.dataset.ddType === 'w');
  await page.keyboard.press('Escape'); await wait(page, 500);
  check(await page.locator('.dd').count() === 0 && await hashOf(page) === base0, 'Esc واحد يغلق الدرج كاملاً من أي عمق', await hashOf(page));
  await setMode(page, 'ops');
}
async function s3(page) {
  console.log(`${TAG} (3) إضافة مشروع`);
  await gotoHash(page, '#portfolio?pf=pf_m1&f_o=org_m');
  const openAdd = async () => { await page.locator('#btn-new').click(); await wait(page, 300); await page.locator('.qc-modal [data-level="project"]').click(); await wait(page, 400); };
  await openAdd();
  /* الإلزامي الفارغ على الحقل نفسه */
  await page.locator('#modal-confirm').click(); await wait(page, 200);
  const nm = page.locator('#modal-body [data-name="name"]');
  check(await nm.getAttribute('aria-invalid') === 'true' && await nm.evaluate(x => x === document.activeElement && !!document.getElementById(x.getAttribute('aria-describedby'))?.getClientRects().length), 'الاسم الفارغ: الخطأ عليه والتركيز فيه');
  check(await page.locator('#modal-body [data-name="_client_status"]').inputValue() === '', 'حالة العميل «لم يُحدَّد» افتراضاً');
  await nm.fill('مشروع بلا عميل');
  /* «متعاقد» يستلزم العميل */
  await page.locator('#modal-body [data-name="_client_status"]').selectOption('contracted');
  await page.locator('#modal-confirm').click(); await wait(page, 300);
  const cl = page.locator('#modal-body [data-name="_client"]');
  check(await cl.getAttribute('aria-invalid') === 'true' && await cl.evaluate(x => x === document.activeElement), '«متعاقد» بلا عميل: الخطأ على حقل العميل والتركيز فيه');
  check(/عميل/.test(await cl.evaluate(x => document.getElementById(x.getAttribute('aria-describedby'))?.textContent || '')), 'والرسالة بجانبه');
  await shot(page, 'field-error');
  await page.locator('#modal-body [data-name="_client_status"]').selectOption('');
  await confirmModal(page); await wait(page, 400);
  const made = (await LS(page)).projects.find(x => x.name === 'مشروع بلا عميل');
  check(made && !made.client_status && made.entity_type === 'مشروع' && (await hashOf(page)).includes(made.id), 'أُضيف مشروعاً بالحقول الإلزامية وحدها وفُتحت صفحته', JSON.stringify(made || null));
  check(await page.locator('.toast-undo').count() > 0, 'مع «تراجع»');
  await undo(page);
  const gone = (await LS(page)).projects.find(x => x.id === made?.id);
  check((!gone || gone.deleted_at || gone.is_active === false) && /#portfolio\?pf=pf_m1/.test(await hashOf(page)), '«تراجع» يحذفه (إلى المحذوفات) ويعيد إلى الصفحة السابقة', await hashOf(page));
}
async function s4(page) {
  console.log(`${TAG} (4) الموطن من كيان الورشة، وخيارات MI من الجهة`);
  await gotoHash(page, '#workshop?id=ws_c');
  await page.locator('.ws-c', { hasText: 'إطار المكتب' }).locator('[data-ws-act="approve"]').click(); await wait(page, 300);
  check(await page.locator('[data-name="pf"]').inputValue() === 'pf_c', 'ورشة CMO بمحفظة واحدة: مختارة', await page.locator('[data-name="pf"]').inputValue());
  await closeAll(page);
  await page.locator('.ws-c', { hasText: 'قرار المكتب' }).locator('[data-ws-act="approve"]').click(); await wait(page, 300);
  check(await page.locator('[data-name="item"]').inputValue() === '', 'القرار لا يختار أول عمل في القائمة');
  await closeAll(page);
  await gotoHash(page, '#workshop?id=ws_m');
  await page.locator('.ws-c', { hasText: 'إطار الخبرة' }).locator('[data-ws-act="approve"]').click(); await wait(page, 300);
  const pf = page.locator('[data-name="pf"]');
  const opts = await pf.locator('option').allInnerTexts();
  check(await pf.inputValue() === '' && /اختر المحفظة…/.test(opts[0]) && /منظومة الخبرة/.test(opts[1]) && /CMO/.test(opts.at(-1)), 'أكثر من محفظة: «اختر المحفظة…»، ومحافظ الكيان أولاً', opts.join(' | '));
  await page.locator('[data-name="mode"]').selectOption('create');
  await page.locator('#modal-confirm').click(); await wait(page, 300);
  await shot(page, 'workshop');
  check(await pf.getAttribute('aria-invalid') === 'true' && await page.locator('[data-imp="diff"]').count() === 0, 'الاعتماد بلا محفظة يُرفض على الحقل');
  await closeAll(page);
  /* MI */
  await gotoHash(page, '#admin?tab=archive&sub=mi'); await page.waitForSelector('[data-mi-card="mi_1"]', { timeout: 6000 });
  await page.locator('[data-mi-card="mi_1"] [data-mi-act="import"]').click(); await wait(page, 400);
  const vals = (n) => page.locator(`[data-name="${n}"] option`).evaluateAll(xs => xs.map(x => x.value).filter(Boolean));
  check((await vals('council')).join() === 'council_m,council_m2', 'مجالس الجهة وحدها', (await vals('council')).join());
  check((await vals('item')).length === 31 && !(await vals('item')).includes('w_c'), 'وأعمالها وحدها', String((await vals('item')).length));
  await page.locator('[data-name="council"]').selectOption('council_m'); await wait(page, 150);
  await shot(page, 'mi-import');
  check(await page.locator('[data-name="pf"]').inputValue() === '' && (await vals('pf')).join() === 'pf_m1,pf_m2', 'محفظتان: الاختيار لك', (await vals('pf')).join());
  await page.locator('#modal-confirm').click(); await wait(page, 300);
  check(await page.locator('[data-name="pf"]').getAttribute('aria-invalid') === 'true', 'وهو إلزامي');
  await page.locator('[data-name="ent"]').selectOption('org_c'); await wait(page, 200);
  check((await vals('council')).join() === 'council_c' && (await vals('item')).sort().join() === 'p_c,w_c', 'تغيير الجهة يغيّر الخيارات', (await vals('item')).join());
  await page.locator('[data-name="council"]').selectOption('council_c'); await wait(page, 150);
  check(await page.locator('[data-name="pf"]').inputValue() === 'pf_c', 'محفظة واحدة: مختارة');
  await closeAll(page);
}
async function s5(page) {
  console.log(`${TAG} (5) تحويل مبادرة ← مشروع بـ«تراجع»`);
  await gotoHash(page, '#item?id=i_m');
  await page.locator('#app-root [data-a="edit"]').click(); await wait(page, 400);
  await page.locator('#modal-body [data-name="_kind"]').selectOption('project');
  if (await page.locator('#modal-body [data-name="_client_status"]').count()) await page.locator('#modal-body [data-name="_client_status"]').selectOption('');
  await confirmModal(page); await wait(page, 300);
  let s = await LS(page);
  const kindOf = (d) => ['initiatives', 'projects'].flatMap(t => d[t]).find(x => x.id === 'i_m')?.entity_type;
  check(kindOf(s) === 'مشروع' && /حُوّل «مبادرة الخبرة» إلى مشروع/.test(await toasts(page)), 'حُوّلت بتنبيه فيه «تراجع»', kindOf(s) + ' ' + await toasts(page));
  await undo(page);
  s = await LS(page);
  check(kindOf(s) === 'مبادرة', '«تراجع» يعيدها مبادرة', kindOf(s));
}
async function s7(page, vp) {
  console.log(`${TAG} (7) الورق والقوائم فوق الشريط السفلي`);
  const min = vp.width === 390 ? 44 : 0;
  await gotoHash(page, '#board?f_o=');
  const drop = vp.width === 390 ? page.locator('#level-bar .lv-crumb[aria-current]') : page.locator('#level-bar .lv-drop[data-from="top"]');
  await drop.click(); await page.waitForSelector('.lv-menu .lv-mi'); await wait(page, 250);
  await shot(page, 'level-sheet');
  let bad = await unreachable(page, '.lv-menu', '.lv-mi', min);
  check(!bad.length && await page.locator('.lv-menu .lv-mi').count() >= 17, 'كل صف في ورقة المستوى قابل للنقر', bad.join(' | '));
  check(await page.locator('.lv-menu').evaluate(m => m.scrollHeight > m.clientHeight + 1), 'والقائمة الطويلة تُمرَّر');
  await page.locator('.lv-menu .lv-mi').last().click(); await wait(page, 600);
  check(await current(page) === 'كيان فرعي 14', 'آخر صف يُختار فعلاً', await current(page));
  await gotoHash(page, '#board?f_o=');
  for (const [btn, box, item, name] of [['#btn-account', '#acct-pop', '.tools-item', 'قائمة الحساب'], ['#btn-tools', '#tools-pop', '.tools-item', 'الأدوات'], ['#btn-new', '.qc-modal', 'button', '«＋ إضافة»'], ['.fp-groups [data-g], [data-g="__views"]', '.fp-pop:not([hidden])', 'label, button, input:not([type="checkbox"])', 'فلتر']]) {
    const b = page.locator(btn).first();
    if (!(await b.count()) || !(await b.isVisible())) { console.log(`  · ${name}: غير ظاهر هنا`); continue; }
    await b.click(); await wait(page, 350);
    if (!(await page.locator(box).first().isVisible().catch(() => false))) { console.log(`  · ${name}: لا قائمة`); continue; }
    bad = await unreachable(page, box, item, 0);
    check(!bad.length, `${name}: كل بند قابل للنقر`, bad.join(' | '));
    await page.keyboard.press('Escape'); await wait(page, 250);
    if (await page.locator(box).first().isVisible().catch(() => false)) { await page.mouse.click(5, 300); await wait(page, 250); }
  }
  if (vp.width === 390) {
    const more = page.locator('.nav-more .nav-link, [data-nav-more]').first();
    if (await more.count() && await more.isVisible()) { await more.click(); await wait(page, 300); bad = await unreachable(page, '.nav-more-pop', '.nav-more-item', 44); check(!bad.length, '«المزيد» في الشريط السفلي', bad.join(' | ')); await page.keyboard.press('Escape'); await wait(page, 200); }
    await gotoHash(page, '#item?id=w_c');
    const gear = page.locator('.it-hero .gear-btn').first();
    /* التمرير يغلق القائمة المنبثقة: نصل إلى الزر أولاً ثم نضغطه كما يفعل المستخدم */
    if (await gear.count()) { await gear.evaluate(x => x.scrollIntoView({ block: 'center', behavior: 'instant' })); await wait(page, 300); await gear.click(); await wait(page, 300); bad = await unreachable(page, '.gear-pop:not([hidden])', '.gear-item', 0); check(!bad.length, 'قائمة ⚙ العمل', bad.join(' | ')); await page.keyboard.press('Escape'); await wait(page, 200); }
  }
}
async function s9(page) {
  console.log(`${TAG} (9) العناوين والتركيز وEsc`);
  for (const [h, want] of [['#councils?f_o=', 'الكيانات · منظومة قيمة'], ['#councils?gv=councils&f_o=', 'كل المجالس · منظومة قيمة'], ['#org?o=org_m&f_o=org_m&tab=councils', 'المجالس · منظومة الخبرة · منظومة قيمة'], ['#board?f_o=', 'الأعمال · منظومة قيمة'], ['#board?f_o=org_m', 'الأعمال · منظومة الخبرة · منظومة قيمة'], ['#item?id=w_c', 'مشروع المكتب · منظومة قيمة'], ['#org?o=org_c&f_o=org_c', 'CMO · منظومة قيمة'], ['#roadmap?pv=year&f_o=', 'الخطة · منظومة قيمة'], ['#today', 'اليوم · منظومة قيمة'], ['#tags', 'الوسوم · منظومة قيمة']]) {
    await gotoHash(page, h);
    check(await page.title() === want, `${h} ← «${want}»`, await page.title());
  }
  await gotoHash(page, '#councils?f_o=');
  const subs = await page.$$eval('#section-tabs a[href^="#"]', xs => xs.filter(x => x.getClientRects().length).map(x => ({ h: x.getAttribute('href'), t: x.innerText.trim().split('\n')[0] })));
  check(subs.length > 1, 'تبويبات فرعية', JSON.stringify(subs));
  for (const s of subs.slice(1, 3)) {
    await page.locator(`#section-tabs a[href="${s.h}"]`).first().focus(); await page.keyboard.press('Enter'); await wait(page, 900);
    const f = await page.evaluate(() => ({ tag: document.activeElement?.tagName, t: document.activeElement?.textContent?.trim().slice(0, 40), inRoot: !!document.activeElement?.closest('#app-root') }));
    check(/^H[12]$/.test(f.tag) && f.inRoot, `بعد «${s.t}» التركيز على عنوان الصفحة`, JSON.stringify(f));
    await gotoHash(page, '#councils?f_o=');
  }
  for (const [h, t] of [['#board?f_o=', 'الأعمال'], ['#orbit?f_o=', 'المدار'], ['#matrix?f_o=', 'المصفوفة'], ['#lenses?lv=pf&f_o=', 'كل المحافظ'], ['#lenses?lv=council&f_o=', 'كل المجالس'], ['#councils?f_o=', 'الكيانات'], ['#councils?gv=brands&f_o=', 'كل البراندات']]) {
    await gotoHash(page, h); await wait(page, 300);
    const head = await page.evaluate(() => [...document.querySelectorAll('#app-root h1, #app-root h2')].find(x => x.getClientRects().length)?.textContent.trim() || '');
    check(head.startsWith(t) && (await page.title()).startsWith(t), `«${t}»: التبويب والعنوان وعنوان المتصفح واحد`, `${head} / ${await page.title()}`);
  }
  await gotoHash(page, '#board?f_o=');
  await page.locator('#btn-search').click(); await wait(page, 250);
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
  check(await page.evaluate(() => !!document.activeElement.closest('.cmdk')), 'البحث: Tab لا يخرج من النافذة', await focusId(page));
  await page.keyboard.press('Escape'); await wait(page, 200);
  check(await page.locator('.cmdk-backdrop').isHidden() && await focusId(page) === 'btn-search', 'البحث: Esc يغلقه من أي عنصر والتركيز على زره', await focusId(page));
  if (await page.locator('#btn-tools').isVisible()) {
    await page.locator('#btn-tools').click(); await wait(page, 200);
    const a = await page.evaluate(() => document.activeElement.textContent); await page.keyboard.press('ArrowDown');
    check(await page.evaluate(() => !!document.activeElement.closest('#tools-pop')) && a !== await page.evaluate(() => document.activeElement.textContent), 'الأدوات: التركيز داخلها والأسهم تعمل');
    await page.keyboard.press('Escape'); await wait(page, 200);
    check(await focusId(page) === 'btn-tools' && await page.locator('#tools-pop').isHidden(), 'الأدوات: Esc يعيد التركيز إلى ⚙', await focusId(page));
  } else console.log('  · زر الأدوات غير ظاهر هنا');
  await gotoHash(page, '#board?f_o=org_m');
  const g = page.locator('#app-root [data-fp] .fp-groups [data-g], #app-root [data-fp] [data-g]').first();
  if (check(await g.count() === 1, 'شريحة فلتر')) {
    const key = await g.getAttribute('data-g');
    await g.click(); await wait(page, 250);
    const cb = page.locator('.fp-pop:not([hidden]) [data-gk]').first();
    await page.keyboard.press('Escape'); await wait(page, 300);
    check(await focusId(page) === key, 'الفلتر: Esc يعيد التركيز إلى شريحته', await focusId(page));
    if (await cb.count()) {
      await page.locator(`#app-root [data-g="${key}"]`).first().click(); await wait(page, 250);
      await page.locator('.fp-pop:not([hidden]) [data-gk]').first().check(); await page.keyboard.press('Escape'); await wait(page, 700);
      check(await focusId(page) === key, 'وبعد تطبيق الاختيار أيضاً', await focusId(page));
    }
  }
}
/* (8) أشرطة الصحة ملوّنة (كانت المتغيرات معرّفة في صفحتين فقط)؛ الشريط خرج من صفحة الكيان وبقي في الأعمال، والبقية في a11y.e2e */
async function s8(page) {
  console.log(`${TAG} (8) أشرطة الصحة`);
  await gotoHash(page, '#board?f_o=org_m');
  const bars = await page.$$eval('#app-root .bd-bar > *', xs => xs.filter(x => x.getBoundingClientRect().width > 1).map(x => getComputedStyle(x).backgroundColor));
  check(bars.length > 0 && !bars.includes('rgba(0, 0, 0, 0)'), 'كل شريحة بلونها', bars.join(' '));
  await shot(page, 'org');
}
async function open(browser, vp, hash, m, { mem = false } = {}) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', ...(vp.width === 390 ? { hasTouch: true } : {}) });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(([f, md, mm]) => {
    if (sessionStorage.getItem('e2e_seeded')) return;
    localStorage.clear();
    localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', md);
    if (mm) localStorage.setItem('mi_scope', JSON.stringify({ o: ['org_c'] }));
    sessionStorage.setItem('e2e_seeded', '1');
  }, [FIXTURE, m, mem]);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', x => { if (x.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(x.text())) errs.push(x.text()); });
  await page.goto(`${base}/index.html${hash}`);
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForSelector('#level-bar .lv-crumb', { timeout: 6000 }).catch(() => {});
  await wait(page, 500);
  return { ctx, page, errs };
}
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    const { ctx, page, errs } = await open(browser, vp, '#board', 'ops');
    page.setDefaultTimeout(8000);
    for (const s of [s1, s2, s6, s3, s4, s5, s7, s8, s9].filter(f => !process.env.ONLY || process.env.ONLY.split(',').includes(f.name))) {
      try { await s(page, vp); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeAll(page).catch(() => {}); }
    }
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'لا تمرير أفقي');
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
    try { await s1b(browser, vp); } catch (e) { fail(`s1b: استثناء ${short(e.message, 300)}`); }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الأفعال والنطاق (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الأفعال والنطاق سليم.');
