/**
 * tests/e2e/orgs.e2e.mjs  (v6.71)
 * فحص طرفي (end to end) لطبقة الكيانات:
 *  (1) معالج الهيكل على مجالس الفحص (منظومة، بصيرة، رواد، Mahr) ← 3 كيانات ورواد براند تحت منظومة، ثم «تراجع» يعيد الحال، ثم إعادة التطبيق.
 *  (2) كيان جديد بالقالب القياسي ← 3 مجالس (تنفيذي، تأسيس، أمناء) و3 محافظ (نمو، تأسيس، رؤية).
 *  (3) المبدّل بأربعة مستويات (المجموعة ← الكيان ← المجلس ← المحفظة) و f_o في الرابط، والرابط القديم f_c يعمل.
 *  (4) صفحة الكيان #org?o= بتبويباتها: المجالس بنوعها، والمحافظ بنوعها، وشارة المالية ونصها.
 *  (5) «كل المحافظ»: التجميع بالكيان، والمقارنة الأفقية (الكيانات × أنواع المحافظ).
 *  (6) منحة على مستوى الكيان لغير المالك تُظهر كل مجالسه وحدها.
 *  (7) لا مبالغ مالية في تبويب المالية ولا البطاقات ولا المقارنة.
 *  (8) 390px: لا تمرير أفقي. ولا أخطاء JavaScript.
 *   node tests/e2e/orgs.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

/* ─── البيانات ─────────────────────────────────────────────── */
const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const C = (id, name_ar, so, icon = '🏛') => ({ id, name_ar, icon, color: '#8B6914', sort_order: so, is_active: true, status: 'active' });
const FIXTURE = {
  councils: [C('council_manzuma', 'المجلس التنفيذي لمنظومة', 1), C('council_basira', 'مجلس بصيرة', 2, '👁'),
    C('council_rowad', 'مجلس رواد', 3, '🚀'), C('council_mahr', 'Mahr', 4)],
  portfolios: [
    { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'council_manzuma' },
    { id: 'pf_vision', key: 'vision', name_ar: 'محفظة الرؤية', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 2, council_id: 'council_manzuma' },
    { id: 'pf_rgrowth', key: 'rg', name_ar: 'محفظة نمو رواد', color: '#085041', bg_color: '#E1F5EE', sort_order: 3, council_id: 'council_rowad' },
    { id: 'pf_basira', key: 'b', name_ar: 'محفظة بصيرة', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 1, council_id: 'council_basira' }],
  concepts: [
    { id: 'c_g', name: 'مفهوم النمو', entity_type: 'مفهوم', portfolio_id: 'pf_growth', council_id: 'council_manzuma', is_active: true },
    { id: 'c_b', name: 'مفهوم بصيرة', entity_type: 'مفهوم', portfolio_id: 'pf_basira', council_id: 'council_basira', is_active: true },
    { id: 'c_r', name: 'مفهوم رواد', entity_type: 'مفهوم', portfolio_id: null, council_id: 'council_rowad', is_active: true }],
  products: [], initiatives: [
    { id: 'i_g', name: 'مبادرة النمو', entity_type: 'مبادرة', parent_id: 'c_g', is_active: true, orbit_decision: 'اعتماد الميزانية' }],
  projects: [
    { id: 'p_g', name: 'مشروع النمو المتأخر', entity_type: 'مشروع', parent_id: 'c_g', is_active: true },
    { id: 'p_b', name: 'مشروع بصيرة', entity_type: 'مشروع', parent_id: 'c_b', is_active: true },
    { id: 'p_r', name: 'مشروع رواد', entity_type: 'مشروع', parent_id: 'c_r', is_active: true }],
  project_phases: [{ id: 'ph_g', item_id: 'p_g', name: 'التنفيذ', start_date: day(-60), end_date: day(-10), status: 'in_progress', sort_order: 0 },
    { id: 'ph_b', item_id: 'p_b', name: 'البناء', start_date: day(-5), end_date: day(60), status: 'in_progress', sort_order: 0 }],
  individuals: [], entities: [], formations: [], formation_members: [], formation_entities: [],
  finance: [{ item_id: 'p_g', currency: 'SAR', budget: 250000, spent: 90000, value_kind: 'level', value_level: 'high' }]
};
const AMOUNT_RE = /250[,٬]?000|90[,٬]?000|ر\.س/;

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
  await page.waitForTimeout(300);
}
const S = (page, fn, arg) => page.evaluate(fn, arg);
const orgs = (page) => S(page, () => window.__mw.store.orgs.map(o => ({ id: o.id, name: o.name_ar })));
const orgIdOf = async (page, name) => (await orgs(page)).find(o => o.name === name)?.id;
/* V1: المبدّل القديم «انتقال سريع» بالاختصار g p؛ النطاق في شريط المستوى */
async function openSwitcher(page) {
  await page.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {});
  await page.keyboard.press('g'); await page.keyboard.press('p');
  await page.waitForSelector('.ss-root.is-open .ss-list .ss-row', { timeout: 5000 });
}
async function closeSwitcher(page) {
  if (await page.locator('.ss-root').count()) { await page.keyboard.press('Escape'); await page.waitForSelector('.ss-root', { state: 'detached', timeout: 3000 }).catch(() => {}); }
}
async function runWizard(page) {
  await gotoHash(page, '#admin?tab=structure');
  await page.waitForSelector('[data-wiz-propose]', { timeout: 6000 });
  await page.locator('[data-wiz-propose]').click();
  await page.waitForSelector('[data-wiz-plan]', { timeout: 4000 });
}

/* ─── السيناريوهات ─────────────────────────────────────────── */
async function s1(page) {
  console.log(`${TAG} (1) معالج الهيكل ← 3 كيانات ورواد براند، مع «تراجع»`);
  await runWizard(page);
  const rows = await page.$$eval('[data-wiz-row]', rs => rs.map(r => ({ id: r.dataset.wizRow, org: r.querySelector('select')?.selectedOptions[0]?.textContent || '', txt: r.innerText })));
  check(rows.length === 4, 'أربعة مجالس في الاقتراح', rows.length);
  check(/منظومة الخبرة/.test(rows.find(r => r.id === 'council_rowad')?.org || ''), 'مجلس رواد يُلحق بمنظومة', short(JSON.stringify(rows)));
  check(/براند «رواد»/.test(rows.find(r => r.id === 'council_rowad')?.txt || ''), 'ملاحظة «براند رواد تحت منظومة»');
  check(/مهر/.test(rows.find(r => r.id === 'council_mahr')?.org || ''), 'Mahr ← مهر');
  await page.locator('[data-wiz-apply]').click();
  await page.waitForTimeout(700);
  const names = (await orgs(page)).map(o => o.name);
  check(JSON.stringify(names) === JSON.stringify(['منظومة الخبرة', 'بصيرة', 'مهر']), 'ثلاثة كيانات: منظومة الخبرة، بصيرة، مهر', names.join('، '));
  const st = await S(page, () => {
    const s = window.__mw.store; const mz = s.orgs.find(o => o.name_ar === 'منظومة الخبرة');
    return { cs: s.councilsOfOrg(mz.id).map(c => c.id).sort(), brands: s.brandsOfOrg(mz.id).map(b => b.name), fin: mz.has_finance, councils: s.councils.length,
      pf: s.full.portfolios.find(p => p.id === 'pf_growth')?.kind, pv: s.full.portfolios.find(p => p.id === 'pf_vision')?.kind };
  });
  check(st.cs.join() === 'council_manzuma,council_rowad', 'مجالس منظومة: التنفيذي ورواد', st.cs.join());
  check(st.brands.join() === 'رواد', 'رواد براند تحت منظومة', st.brands.join());
  check(st.fin === true, 'منظومة الخبرة لها مالية');
  check(st.councils === 4, 'لا حذف: المجالس الأربعة باقية');
  check(st.pf === 'growth' && st.pv === 'vision', 'نوع المحافظ من أسمائها (نمو، رؤية)', `${st.pf}/${st.pv}`);
  /* التراجع */
  const undo = page.locator('.toast-undo .tu-btn').last();
  check(await undo.count() === 1, 'زر «تراجع» ظاهر');
  await undo.click();
  await page.waitForTimeout(800);
  const after = await S(page, () => ({ orgs: window.__mw.store.orgs.length, linked: window.__mw.store.full.councils.filter(c => c.org_id).length,
    kinds: window.__mw.store.full.portfolios.filter(p => p.kind).length, brands: window.__mw.store.brands.length }));
  check(after.orgs === 0 && after.linked === 0 && after.kinds === 0 && after.brands === 0, 'التراجع أعاد الحال', JSON.stringify(after));
  /* إعادة التطبيق (للسيناريوهات التالية)، ثم الإعادة لا تقترح شيئاً */
  await runWizard(page);
  await page.locator('[data-wiz-apply]').click();
  await page.waitForTimeout(700);
  check((await orgs(page)).length === 3, 'أُعيد التطبيق');
  await page.locator('[data-wiz-propose]').click();
  check(await page.waitForSelector('[data-wiz-empty]', { timeout: 3000 }).then(() => true, () => false), 'الإعادة لا تقترح شيئاً (آمن للتكرار)');
}

async function s2(page) {
  console.log(`${TAG} (2) كيان جديد بالقالب القياسي`);
  await gotoHash(page, '#admin?tab=structure');
  await page.waitForSelector('[data-org-new]', { timeout: 6000 });
  await page.locator('[data-org-new]').click();
  await page.locator('#modal-body [data-name="name_ar"]').fill('كيان القالب');
  await page.locator('#modal-confirm').click();
  await page.waitForTimeout(800);
  const r = await S(page, () => {
    const s = window.__mw.store; const o = s.orgs.find(x => x.name_ar === 'كيان القالب');
    if (!o) return null;
    const cs = s.councilsOfOrg(o.id);
    return { ck: cs.map(c => c.kind), pk: s.full.portfolios.filter(p => cs.some(c => c.id === p.council_id)).map(p => p.kind) };
  });
  check(!!r, 'أُنشئ الكيان');
  check(r && r.ck.join() === 'exec,founding,trustees', 'ثلاثة مجالس: تنفيذي، تأسيس، أمناء', r?.ck.join());
  check(r && r.pk.join() === 'growth,founding,vision', 'ثلاث محافظ: نمو، تأسيس، رؤية', r?.pk.join());
}

async function s3(page) {
  console.log(`${TAG} (3) المبدّل بأربعة مستويات و f_o في الرابط`);
  await gotoHash(page, '#board'); await page.waitForSelector('.bd-page', { timeout: 8000 });
  /* V1: شريط المستوى: «منظومة قيمة ▾» يسرد الكيانات */
  check(/منظومة قيمة/.test(await page.locator('#level-bar').innerText().catch(() => '')), 'الشريط يبدأ بـ«منظومة قيمة»');
  await page.locator('#level-bar .lv-drop[data-from="top"]').click();
  await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  const orgRows = await page.$$eval('.lv-menu .lv-mi', xs => xs.map(x => x.innerText).slice(1));
  check(orgRows.length >= 3, `الكيانات في قائمة المستوى (${orgRows.length})`, short(orgRows.join(' | ')));
  const mz = await orgIdOf(page, 'منظومة الخبرة');
  await page.locator('.lv-menu .lv-mi', { hasText: 'منظومة الخبرة' }).first().click();
  await page.waitForTimeout(700);
  const h = await page.evaluate(() => decodeURIComponent(location.hash));
  check(h.includes('f_o=' + mz) && !h.includes('f_c='), 'الرابط يحمل f_o وحده', h);
  check(/منظومة الخبرة/.test(await page.locator('#level-bar').innerText().catch(() => '')), 'الشريط باسم الكيان');
  const names = await page.$$eval('.bd-rows .bd-row .bd-r-name small', xs => xs.map(x => x.textContent));
  check(names.length > 0 && names.every(n => /منظومة|رواد/.test(n)), 'صفوف «كل المحافظ» من مجالس الكيان فقط', names.join('، '));
  const crumbs = await page.$$eval('#level-bar .lv-crumb', xs => xs.map(x => x.textContent.trim()));
  check(crumbs.join(' ← ') === 'منظومة قيمة ← منظومة الخبرة', 'المسار: منظومة قيمة ← الكيان', crumbs.join(' ← '));
  await openSwitcher(page);
  const cs = await page.$$eval('.ss-row.ss-council', xs => xs.map(x => x.dataset.id));
  check(cs.every(id => ['council_manzuma', 'council_rowad'].includes(id)), 'المجالس تحت الكيان المختار', cs.join());
  await closeSwitcher(page);
  /* المحفظة: صفحة التفاصيل تضبط كيانها في الشريط (المجلس والمحفظة ليسا مستويين) */
  await gotoHash(page, '#portfolio?pf=pf_growth');
  await page.waitForTimeout(400);
  const c4 = await page.$$eval('#level-bar .lv-crumb', xs => xs.map(x => x.textContent.trim()));
  check(c4.join(' ← ') === 'منظومة قيمة ← منظومة الخبرة', 'بيت المحفظة: المستوى كيانها', c4.join(' ← '));
  /* «منظومة قيمة» تمسح النطاق */
  const topC = page.locator('#level-bar .lv-crumb[data-lv-crumb="top"]');
  if (await topC.isVisible()) await topC.click();
  else { await page.locator('#level-bar [data-lv-more]').click(); await page.locator('.lv-menu .lv-mi', { hasText: 'منظومة قيمة' }).first().click(); }   /* 390px: «…» */
  await page.waitForTimeout(700);
  check(!/f_o=[^&]|f_c=/.test(await page.evaluate(() => location.hash)), '«منظومة قيمة» تمسح النطاق');
  /* الرابط القديم */
  await gotoHash(page, '#board?f_c=council_basira');
  const bn = await page.$$eval('.bd-rows .bd-row .bd-r-name small', xs => xs.map(x => x.textContent));
  check(bn.length > 0 && bn.every(n => /بصيرة/.test(n)), 'الرابط القديم f_c يعمل', bn.join('، '));
  await gotoHash(page, '#board?f_c=');
}

async function s4(page) {
  console.log(`${TAG} (4) صفحة الكيان`);
  const mz = await orgIdOf(page, 'منظومة الخبرة');
  await gotoHash(page, '#org?o=' + mz);
  await page.waitForSelector('.og-page[data-org]', { timeout: 6000 }).catch(() => {});
  /* أربعة تبويبات: نظرة · المجالس · المحافظ · البراندات */
  const tab = async (t) => { await page.locator(`[data-og-tabs] a[data-tab="${t}"]`).click(); await page.waitForTimeout(500); return page.locator('#app-root').innerText().catch(() => ''); };
  const about = await page.locator('[data-og-about]').textContent().catch(() => '');
  let txt = await page.locator('#app-root').innerText().catch(() => '');
  check((await page.locator('[data-org-name]').innerText().catch(() => '')).trim() === 'منظومة الخبرة', 'اسم الكيان في الرأس');
  check(await page.locator('[data-fin-status="unlinked"]').count() === 1, 'شارة المالية ⚠ (له مالية بلا ربط)');
  check(/المالية من رؤية — تُربط في المرحلة 2/.test(about), 'نص «المالية من رؤية — تُربط في المرحلة 2»');
  check(await page.locator('[data-sec="decisions"] li').count() === 1, 'قرار منتظر واحد');
  txt += about + await tab('councils');
  check(await page.locator('.cc-card').count() === 2, 'مجلسان في صفحة الكيان');
  check(await page.locator('.cc-card[data-ckind="exec"], .cc-card .kind-chip[data-kind="exec"]').count() >= 1 || /تنفيذي/.test(await page.locator('.cc-card').first().innerText()), 'نوع المجلس «تنفيذي» ظاهر');
  txt += await tab('portfolios');
  check(await page.locator('.pl-group[data-pkind="growth"]').count() === 1 && await page.locator('.pl-group[data-pkind="vision"]').count() === 1, 'المحافظ مجمّعة بنوعها (نمو، رؤية)');
  txt += await tab('brands');
  check(await page.locator('.bx-card').count() === 1, 'براند رواد في صفحة الكيان');
  check(!AMOUNT_RE.test(txt), 'لا مبالغ في صفحة الكيان');
  const bs = await orgIdOf(page, 'بصيرة');
  await gotoHash(page, '#org?o=' + bs);
  check(await page.locator('[data-fin-status="none"]').count() === 1, 'بصيرة: — بلا مالية');
}

async function s5(page) {
  console.log(`${TAG} (5) «كل المحافظ»: التجميع والمقارنة الأفقية`);
  await gotoHash(page, '#board?g=org&f_o=');
  const heads = await page.$$eval('.bd-ghead', xs => xs.map(x => x.childNodes[0].textContent.trim()));
  check(heads.includes('منظومة الخبرة') && heads.includes('بصيرة'), 'التجميع بالكيان', heads.join('، '));
  await gotoHash(page, '#board?g=pkind');
  const ph = await page.$$eval('.bd-ghead', xs => xs.map(x => x.childNodes[0].textContent.trim()));
  check(ph.includes('نمو') && ph.includes('رؤية'), 'التجميع بنوع المحفظة', ph.join('، '));
  /* المقارنة الأفقية (كيان × نوع المحفظة) صارت «الكيانات» بخانة لكل نوع، و#board?v=xmatrix يُحوَّل إلى «كل المحافظ» مجمّعة بالنوع */
  await gotoHash(page, '#board?v=xmatrix&f_o=');
  check(/^#councils\?gv=pf/.test(decodeURIComponent(await page.evaluate(() => location.hash))), 'xmatrix ← «كل المحافظ»', await page.evaluate(() => location.hash));
  await page.waitForSelector('.pl-group', { timeout: 5000 }).catch(() => {});
  check((await page.$$eval('.pl-group[data-pkind]', xs => xs.map(x => x.dataset.pkind))).filter(k => k !== 'founding').join() === 'growth,vision', 'المحافظ مجمّعة بنوعها بالترتيب');
  check(!AMOUNT_RE.test(await page.locator('#app-root').innerText()), 'لا مبالغ في «كل المحافظ»');
  await gotoHash(page, '#councils?f_o=');
  await page.waitForSelector('[data-entity]', { timeout: 5000 }).catch(() => {});
  const mz = await orgIdOf(page, 'منظومة الخبرة');
  const row = page.locator(`[data-entity="${mz}"]`);
  const cols = await row.locator('[data-pkind]').evaluateAll(xs => xs.map(x => x.dataset.pkind));
  check(cols.slice(0, 3).join() === 'founding,growth,vision', 'خانات أنواع المحافظ بالترتيب', cols.join());
  const cell = row.locator('a[data-pkind="growth"]');
  check(await cell.locator('.eb-late').count() === 1, 'خانة «منظومة × نمو» بمتأخر');
  check(/—/.test(await row.locator('span[data-pkind="founding"]').innerText().catch(() => '')), 'الخانة الفارغة «—»');
  const nOrg = (await orgs(page)).length;
  check(await page.locator('[data-entity]').count() >= nOrg, `صف لكل كيان (${nOrg})`);
  check(!AMOUNT_RE.test(await page.locator('#app-root').innerText()), 'لا مبالغ في «الكيانات»');
  /* التعمّق من الخانة يحفظ نوع المحفظة: محافظ النوع وحده */
  await cell.click(); await page.waitForTimeout(600);
  const pfs = await page.$$eval('.pl-group[data-pkind="growth"] [data-pf]', xs => xs.map(x => x.dataset.pf));
  check(pfs.length > 0 && pfs.every(id => ['pf_growth', 'pf_rgrowth'].includes(id)), `التعمّق يعرض محافظ النوع وحده (${pfs.join(',')})`, await page.evaluate(() => location.hash));
}

async function s6(page) {
  console.log(`${TAG} (6) منحة على مستوى الكيان لغير المالك`);
  const mz = await orgIdOf(page, 'منظومة الخبرة');
  await page.evaluate(o => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'editor', rows: [{ org_id: o, role: null }], all_councils: false })), mz);
  await reload(page, '#board');
  const cs = await S(page, () => window.__mw.store.councils.map(c => c.id).sort());
  check(cs.join() === 'council_manzuma,council_rowad', 'يرى مجلسي منظومة وحدهما', cs.join());
  await openSwitcher(page);
  const sw = await page.$$eval('.ss-row.ss-council', xs => xs.map(x => x.dataset.id).sort());
  check(sw.join() === 'council_manzuma,council_rowad', 'المبدّل: مجالس الكيان وحدها', sw.join());
  const so = await page.$$eval('.ss-row.ss-org', xs => xs.map(x => x.dataset.id));
  check(so.join() === mz, 'المبدّل: كيانه وحده', so.join());
  await closeSwitcher(page);
  const txt = await page.locator('#app-root').innerText();
  check(!/بصيرة/.test(txt), 'لا أثر لبصيرة في «كل المحافظ»');
  await page.evaluate(() => localStorage.removeItem('mw-local-access'));
  await reload(page, '#board');
  check(await S(page, () => window.__mw.store.councils.length) >= 4, 'المالك يرى الكل بعد إزالة المنحة');
}

async function s7(page) {
  console.log(`${TAG} (7) لا مبالغ مالية`);
  await gotoHash(page, '#item?id=p_g&tab=finance');
  await page.waitForTimeout(300);
  check(await page.locator('[data-f="budget"], [data-f="spent"], [data-f="value_amount"]').count() === 0, 'لا حقول للمبالغ في تبويب المالية');
  check(/المالية من رؤية/.test(await page.locator('[data-fin-placeholder]').first().innerText().catch(() => '')), 'بطاقة «المالية من رؤية»');
  check(!AMOUNT_RE.test(await page.locator('#app-root').innerText()), 'لا مبالغ في صفحة العمل');
  await gotoHash(page, '#portfolio?pf=pf_growth');
  check(!AMOUNT_RE.test(await page.locator('#app-root').innerText()), 'لا مبالغ في بيت المحفظة');
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')).finance[0].budget) === 250000, 'البيانات القديمة باقية في قاعدتها');
}

async function s8(page) {
  console.log(`${TAG} (8) 390px: لا تمرير أفقي`);
  const mz = await orgIdOf(page, 'منظومة الخبرة');
  for (const h of ['#org?o=' + mz, '#councils?f_o=', '#councils?gv=pf&f_o=', '#councils?gv=councils&f_o=', '#board?g=org', '#admin?tab=structure']) {
    await gotoHash(page, h);
    const r = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
    check(r.s <= r.c, `لا تمرير أفقي في ${h}`, `${r.s} > ${r.c}`);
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
    const steps = vp.width === 390 ? [s1, s3, s4, s5, s8] : [s1, s2, s3, s4, s5, s6, s7];
    for (const s of steps) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    else ok('لا أخطاء JavaScript');
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص الكيانات (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص الكيانات سليم.');
