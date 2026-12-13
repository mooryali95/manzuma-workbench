/**
 * tests/e2e/levels.e2e.mjs  (V1 «شريط المستوى»)
 * فحص طرفي لشريط المستوى بجوار الشعار: «منظومة قيمة ▾ › كيان ▾ › براند ▾».
 * S2: صف كامل العرض تحت الترويسة. الافتراضي «منظومة قيمة»، اختيار كيان ثم براند، الفتات تعود، «× عودة»،
 * لا تبديل تلقائي: فتح مجلس أو عمل من كيان آخر يبقي المستوى ويُظهر «… في <كيان> — انتقل إليه»، ورقائق المجالس بالمستوى،
 * ودعوة «رتّب المجالس في كيانات» بلا كيانات، والورقة السفلية على 390px، النقر على كيان في المنظورات، العمل المرتبط 🔗، الرابط يحمل المستوى ويبقى بعد التحميل،
 * رابط مجلس قديم يضبط كيانه، «اليوم» و«الإدارة» خارج المستوى، ولوحة المفاتيح، و390px بلا تمرير أفقي.
 *   node tests/e2e/levels.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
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

const C = (id, name, so, org, brand = null) => ({ id, name_ar: name, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id: org, brand_id: brand });
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة الخبرة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_n', name_ar: 'نهر', kind: 'company', sort_order: 2, is_active: true },
    { id: 'org_x', name_ar: 'كيان مؤرشف', kind: 'company', sort_order: 3, is_active: true, status: 'archived' }],
  brands: [
    { id: 'br_a', name: 'براند الأفق', org_id: 'org_m', is_active: true },
    { id: 'br_b', name: 'براند الضفة', org_id: 'org_n', is_active: true },
    { id: 'br_s', name: 'براند مشترك', org_id: 'org_n', is_active: true }],
  brand_orgs: [{ id: 'bro1', brand_id: 'br_s', org_id: 'org_m', relation_kind: 'partner', sort_order: 10 }],
  councils: [C('council_m1', 'مجلس الأفق', 1, 'org_m', 'br_a'), C('council_m2', 'مجلس الخبرة', 2, 'org_m'), C('council_n', 'مجلس نهر', 3, 'org_n'),
    C('council_ms', 'مجلس المشترك', 4, 'org_m', 'br_s'), C('council_ns', 'مجلس المشترك النهري', 5, 'org_n', 'br_s')],
  portfolios: [
    { id: 'pf_m1', key: 'm1', name_ar: 'محفظة الأفق', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 1, council_id: 'council_m1' },
    { id: 'pf_m2', key: 'm2', name_ar: 'محفظة الخبرة', color: '#085041', bg_color: '#E1F5EE', sort_order: 2, council_id: 'council_m2' },
    { id: 'pf_n', key: 'n', name_ar: 'محفظة نهر', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 3, council_id: 'council_n', kind: 'growth' },
    { id: 'pf_ms', key: 'ms', name_ar: 'محفظة المشترك', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 4, council_id: 'council_ms' },
    { id: 'pf_ns', key: 'ns', name_ar: 'محفظة المشترك النهرية', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 5, council_id: 'council_ns' }],
  concepts: [
    { id: 'k_m1', name: 'مفهوم الأفق', entity_type: 'مفهوم', portfolio_id: 'pf_m1', council_id: 'council_m1', is_active: true },
    { id: 'k_m2', name: 'مفهوم الخبرة', entity_type: 'مفهوم', portfolio_id: 'pf_m2', council_id: 'council_m2', is_active: true },
    { id: 'k_n', name: 'مفهوم نهر', entity_type: 'مفهوم', portfolio_id: 'pf_n', council_id: 'council_n', is_active: true },
    { id: 'k_ms', name: 'مفهوم المشترك', entity_type: 'مفهوم', portfolio_id: 'pf_ms', council_id: 'council_ms', is_active: true },
    { id: 'k_ns', name: 'مفهوم المشترك النهري', entity_type: 'مفهوم', portfolio_id: 'pf_ns', council_id: 'council_ns', is_active: true }],
  products: [], initiatives: [],
  projects: [
    { id: 'w_a', name: 'مشروع الأفق', entity_type: 'مشروع', parent_id: 'k_m1', is_active: true, status: 'active', brand_id: 'br_a' },
    { id: 'w_m', name: 'مشروع الخبرة', entity_type: 'مشروع', parent_id: 'k_m2', is_active: true, status: 'active' },
    { id: 'w_n', name: 'مشروع نهر المشترك', entity_type: 'مشروع', parent_id: 'k_n', is_active: true, status: 'active' },
    { id: 'w_ms', name: 'مشروع المشترك', entity_type: 'مشروع', parent_id: 'k_ms', is_active: true, status: 'active', brand_id: 'br_s' },
    { id: 'w_ns', name: 'مشروع المشترك النهري', entity_type: 'مشروع', parent_id: 'k_ns', is_active: true, status: 'active', brand_id: 'br_s' },
    { id: 'w_o', name: 'عمل يتيم للضفة', entity_type: 'مشروع', parent_id: null, is_active: true, status: 'active', brand_id: 'br_b' }],
  item_links: [{ id: 'lk1', item_id: 'w_n', target_kind: 'portfolio', target_id: 'pf_m2', target_council_id: 'council_m2', role: 'serves' }],
  project_phases: [], entities: [], tasks: [], decisions: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const short = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const hashOf = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const bar = async (page) => short(await page.locator('#level-bar').innerText().catch(() => ''), 300);
const crumbs = (page) => page.$$eval('#level-bar .lv-crumb', xs => xs.filter(x => x.offsetParent !== null || true).map(x => x.textContent.trim()));
const current = (page) => page.locator('#level-bar .lv-crumb[aria-current]').innerText().catch(() => '');
async function gotoHash(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForTimeout(600);
}
async function lastToast(page) { return page.$$eval('.toast', xs => xs.map(x => x.textContent).join(' | ')).catch(() => ''); }
async function clearToasts(page) { await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove())); }
/* على 390px تُخفى الفتات العليا: الاختيار عبر «…» */
async function viaMore(page, name) {
  await page.locator('#level-bar [data-lv-more]').click();
  await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  await page.locator('.lv-menu .lv-mi', { hasText: name }).first().click();
  await page.waitForTimeout(600);
}
async function crumb(page, level, name) {
  const c = page.locator(`#level-bar .lv-crumb[data-lv-crumb="${level}"]`);
  if (await c.isVisible()) { await c.click(); await page.waitForTimeout(600); } else await viaMore(page, name);
}
async function pick(page, from, name) {
  const d = page.locator(`#level-bar .lv-drop[data-from="${from}"]`);
  if (!(await d.isVisible())) return viaMore(page, name);
  await d.click();
  await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  await page.locator('.lv-menu .lv-mi', { hasText: name }).first().click();
  await page.waitForTimeout(600);
}
const rootText = (page) => page.locator('#app-root').innerText().catch(() => '');

async function l1(page) {
  console.log(`${TAG} (1) الافتراضي «منظومة قيمة»، ثم كيان ثم براند، والفتات تعود`);
  await gotoHash(page, '#board');
  check(await page.locator('#level-bar').count() === 1, 'شريط المستوى بجوار الشعار');
  check(await page.locator('#app-title').count() === 0, 'لا شارة نطاق ثانية في الرأس');
  check((await crumbs(page)).join('|') === 'منظومة قيمة', '«منظومة قيمة» افتراضياً', (await crumbs(page)).join('|'));
  check(!/f_o=/.test(await hashOf(page)), 'الرابط بلا مستوى في القمة', await hashOf(page));
  let t = await rootText(page);
  check(/الأفق|الخبرة/.test(t) && /نهر/.test(t), 'القمة تعرض كل الكيانات', short(t));
  await pick(page, 'top', 'منظومة الخبرة');
  check(/f_o=org_m/.test(await hashOf(page)), 'الرابط يحمل f_o=الكيان', await hashOf(page));
  check((await crumbs(page)).join('|') === 'منظومة قيمة|منظومة الخبرة', 'المسار: منظومة قيمة › الكيان', (await crumbs(page)).join('|'));
  check(/#board/.test(await hashOf(page)), 'يبقى في التبويب نفسه');
  t = await rootText(page);
  check(!/محفظة نهر/.test(t), 'الكيان يحصر اللوحة (لا محفظة نهر)', short(t));
  const chipsTxt = await page.$$eval('.bd-cchip', xs => xs.map(x => x.textContent.trim()).join('|'));
  check(/مجلس الخبرة/.test(chipsTxt) && !/مجلس نهر/.test(chipsTxt), 'رقائق المجالس بمستوى الكيان (لا مجلس نهر)', chipsTxt);
  const row = await page.evaluate(() => { const r = document.getElementById('level-row'), h = document.getElementById('shell-header'); return r && h ? [Math.round(r.getBoundingClientRect().width), Math.round(h.getBoundingClientRect().width), r.getBoundingClientRect().top >= h.getBoundingClientRect().bottom - 1] : null; });
  check(row && row[0] >= row[1] - 2 && row[2], 'الصف كامل العرض تحت الترويسة', JSON.stringify(row));
  await page.locator('#level-bar .lv-li.is-last .lv-drop').click();
  await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  const items = await page.$$eval('.lv-menu .lv-mi', xs => xs.map(x => x.textContent.trim()));
  check(items.some(x => /براند الأفق/.test(x)) && items.some(x => /براند مشترك/.test(x)) && !items.some(x => /الضفة/.test(x)),
    'البراندات: الأساس والمرتبط عبر wb_brand_orgs، لا براند كيان آخر', items.join(' | '));
  await page.locator('.lv-menu .lv-mi', { hasText: 'براند الأفق' }).click();
  await page.waitForTimeout(600);
  check(/f_b=br_a/.test(await hashOf(page)) && /f_o=org_m/.test(await hashOf(page)), 'الرابط يحمل f_o وf_b', await hashOf(page));
  check((await crumbs(page)).join('|') === 'منظومة قيمة|منظومة الخبرة|براند الأفق', 'ثلاثة مستويات', (await crumbs(page)).join('|'));
  t = await rootText(page);
  check(/الأفق/.test(t) && !/محفظة الخبرة/.test(t), 'البراند يحصر المجالس بمجالسه', short(t));
  await crumb(page, 'org', 'منظومة الخبرة');
  check(!/f_b=br/.test(await hashOf(page)) && /f_o=org_m/.test(await hashOf(page)), 'فتات الكيان يعود إليه', await hashOf(page));
  await crumb(page, 'top', 'منظومة قيمة');
  check((await crumbs(page)).join('|') === 'منظومة قيمة', 'فتات «منظومة قيمة» يعود إلى القمة', await bar(page));
}

async function l2(page) {
  console.log(`${TAG} (2) لوحة المفاتيح`);
  await gotoHash(page, '#board');
  await page.locator('#level-bar .lv-drop[data-from="top"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  check(await page.evaluate(() => document.activeElement?.classList.contains('lv-mi')), 'التركيز داخل القائمة');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check(await page.locator('.lv-menu').count() === 0 && await page.evaluate(() => document.activeElement?.dataset.from === 'top'), 'Esc يغلق ويعيد التركيز');
  await page.keyboard.press('ArrowDown');
  await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  check(/f_o=org_n/.test(await hashOf(page)), '↓ ثم End ثم Enter يختار آخر كيان', await hashOf(page));
  await crumb(page, 'top', 'منظومة قيمة');
}

async function l3(page) {
  console.log(`${TAG} (3) لا تبديل تلقائي: مجلس من كيان آخر ← ملاحظة بزر، و«× عودة»`);
  await gotoHash(page, '#board?f_o=org_m');
  await clearToasts(page);
  await gotoHash(page, '#orbit?c=council_n');
  check(await current(page) === 'منظومة الخبرة', 'فتح مجلس نهر لا يغيّر المستوى', await bar(page));
  check(!/انتقلت إلى/.test(await lastToast(page)), 'لا تنبيه انتقال', await lastToast(page));
  const note = page.locator('#level-note:not([hidden])');
  check(await note.count() === 1 && /هذا المجلس في نهر/.test(await note.innerText()), 'ملاحظة «هذا المجلس في نهر — انتقل إليه»', await note.innerText().catch(() => ''));
  check(/f_o=org_m/.test(await hashOf(page)), 'الرابط يبقي الكيان', await hashOf(page));
  await page.locator('#level-note [data-lv-go]').click();
  await page.waitForTimeout(700);
  check(await current(page) === 'نهر' && /#orbit/.test(await hashOf(page)) && /c=council_n/.test(await hashOf(page)) && /f_o=org_n/.test(await hashOf(page)), '«انتقل إليه» يبدّل المستوى ويبقى في الصفحة', await hashOf(page));
  check(await page.locator('#level-note:not([hidden])').count() === 0, 'الملاحظة تختفي بعد الانتقال');
  await gotoHash(page, '#board?f_o=org_m&f_c=council_m1');
  check(await current(page) === 'منظومة الخبرة', 'فلتر مجلس لا يغيّر المستوى', await bar(page));
  check(await page.locator('#level-bar .lv-filter').count() === 1 && /مجلس الأفق/.test(await page.locator('#level-bar .lv-filter').innerText()), 'المجلس فلتر داخل الصفحة لا مستوى', await bar(page));
  await page.locator('#level-bar [data-scope-x]').click();
  await page.waitForTimeout(600);
  check(await page.locator('#level-bar .lv-filter').count() === 0 && await current(page) === 'منظومة الخبرة', '✕ يزيل فلتر المجلس ويبقى المستوى', await bar(page) + ' ' + await hashOf(page));
  await gotoHash(page, '#board?f_o=org_m');
  await gotoHash(page, '#board?f_c=council_m2');
  check(await current(page) === 'منظومة الخبرة' && /f_o=org_m/.test(await hashOf(page)), 'رابط f_c وحده يبقي الكيان المحفوظ (المجلس منه) ويكتب f_o', await hashOf(page));
  const chipsF = await page.$$eval('.bd-cchip', xs => xs.map(x => x.textContent.trim()).join('|'));
  check(!/مجلس نهر/.test(chipsF), 'والرقائق بالمستوى', chipsF);
  await gotoHash(page, '#board?f_c=council_n');
  check(await current(page) === 'نهر' && /f_o=org_n/.test(await hashOf(page)), 'رابط f_c لمجلس من كيان آخر ← كيانه', await hashOf(page));
  await gotoHash(page, '#org?o=org_m');
  const ol = page.locator('[data-sec="councils"] a[href*="f_c=council_m2"]').first();
  check(await ol.count() === 1 && /f_o=org_m/.test(await ol.getAttribute('href')), 'روابط مجالس بيت الكيان تحمل f_o', await ol.getAttribute('href').catch(() => ''));
  /* الملاحظة لا يُعاد رسمها مع تحديث بالمستوى نفسه */
  await gotoHash(page, '#board?f_o=org_m');
  await gotoHash(page, '#item?id=w_n');
  await page.evaluate(() => { window.__noteNode = document.querySelector('#level-note span'); window.dispatchEvent(new HashChangeEvent('hashchange')); });
  await page.waitForTimeout(500);
  check(await page.evaluate(() => !!window.__noteNode && document.querySelector('#level-note span') === window.__noteNode), 'الملاحظة لا تُعاد كتابتها (لا إعلان مكرر)');
  await gotoHash(page, '#board?f_o=org_n');
  const home = page.locator('#level-bar [data-lv-home]');
  check(await home.count() === 1 && /عودة إلى منظومة قيمة/.test(await home.textContent()), 'زر «× عودة إلى منظومة قيمة» داخل الكيان');
  await home.click();
  await page.waitForTimeout(600);
  check((await crumbs(page)).join('|') === 'منظومة قيمة' && /#board/.test(await hashOf(page)), '«× عودة» يعيد إلى القمة', await hashOf(page));
  check(await page.locator('#level-bar [data-lv-home]').count() === 0, 'لا زر عودة في القمة');
}

async function l4(page) {
  console.log(`${TAG} (4) النقر على كيان في المنظورات`);
  await gotoHash(page, '#lenses?f_o=');
  await clearToasts(page);
  const btn = page.locator('[data-narrow="org_n"]').first();
  if (!check(await btn.count() === 1, 'زر الكيان «نهر» في المنظورات')) return;
  await btn.click();
  await page.waitForTimeout(600);
  check(await current(page) === 'نهر', 'النقر على الكيان ينقل المستوى', await bar(page));
  check(/#lenses/.test(await hashOf(page)), 'يبقى في المنظورات', await hashOf(page));
}

async function l5(page) {
  console.log(`${TAG} (5) عمل مرتبط 🔗 من كيان آخر: المستوى باقٍ، والملاحظة تنقل`);
  await gotoHash(page, '#board?f_o=org_m');
  await gotoHash(page, '#portfolio?pf=pf_m2');
  check(await current(page) === 'منظومة الخبرة', 'بيت المحفظة في المستوى نفسه', await bar(page));
  await clearToasts(page);
  const a = page.locator('.ph-linked a.ph-row[href*="w_n"]').first();
  if (await a.count()) await a.click(); else { fail('لا رابط 🔗 للعمل المرتبط — فُتح بالرابط'); await gotoHash(page, '#item?id=w_n'); }
  await page.waitForTimeout(700);
  check(/#item\?id=w_n/.test(await hashOf(page)), 'فُتح العمل المرتبط', await hashOf(page));
  check(await current(page) === 'منظومة الخبرة', 'العمل من نهر لا يغيّر المستوى', await bar(page));
  check(!/انتقلت إلى/.test(await lastToast(page)), 'لا تنبيه انتقال', await lastToast(page));
  const note = page.locator('#level-note:not([hidden])');
  check(await note.count() === 1 && /هذا العمل في نهر/.test(await note.innerText()), 'ملاحظة «هذا العمل في نهر — انتقل إليه»', await note.innerText().catch(() => ''));
  await page.locator('#level-note [data-lv-go]').click();
  await page.waitForTimeout(700);
  check(await current(page) === 'نهر' && /#item\?id=w_n/.test(await hashOf(page)) && /f_o=org_n/.test(await hashOf(page)), 'النقر يبدّل إلى نهر ويبقى في العمل', await hashOf(page));
}

async function l6(page) {
  console.log(`${TAG} (6) الرابط يحمل المستوى ويبقى بعد إعادة التحميل`);
  await gotoHash(page, '#tree?f_o=org_m&f_b=br_s');
  check(/براند مشترك/.test(await bar(page)), 'براند مرتبط (wb_brand_orgs) تحت الكيان', await bar(page));
  await page.reload();
  await page.waitForSelector('#level-bar .lv-crumb', { state: 'attached', timeout: 15000 });
  await page.waitForTimeout(500);
  check(/f_o=org_m/.test(await hashOf(page)) && /f_b=br_s/.test(await hashOf(page)), 'الرابط باقٍ بعد التحميل', await hashOf(page));
  check((await crumbs(page)).join('|') === 'منظومة قيمة|منظومة الخبرة|براند مشترك', 'الشريط باقٍ بعد التحميل', await bar(page));
  await gotoHash(page, '#councils');
  check(/براند مشترك/.test(await bar(page)) && /f_b=br_s/.test(await hashOf(page)), 'آخر مستوى يرافق التنقل ويُكتب في الرابط', await hashOf(page));
}

async function l7(page) {
  console.log(`${TAG} (7) «اليوم» و«الإدارة» خارج المستوى`);
  await gotoHash(page, '#board?f_o=org_m&f_b=');
  for (const h of ['#today', '#admin?tab=structure']) {
    await gotoHash(page, h);
    const hh = await hashOf(page);
    check(!/f_o=/.test(hh), `${h}: الرابط لا يُلمس`, hh);
    check(await page.locator('#level-bar[data-outside="1"] .lv-note').count() === 1, `${h}: ملاحظة «خارج المستوى»`, await bar(page));
    check(await page.locator('#app-root > *').count() > 0, `${h}: الصفحة مرسومة`);
  }
  await gotoHash(page, '#board');
  check(await current(page) === 'منظومة الخبرة', 'العودة من «اليوم» تبقي المستوى', await bar(page));
}

async function l8(page, vp) {
  console.log(`${TAG} (8) العرض الضيق`);
  await gotoHash(page, '#board?f_o=org_m&f_b=br_a');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'لا تمرير أفقي');
  if (vp.width > 640) return;
  const vis = await page.$$eval('#level-bar .lv-crumb', xs => xs.filter(x => x.getClientRects().length).map(x => x.textContent.trim()));
  check(vis.join('|') === 'براند الأفق', 'الاسم الحالي وحده ظاهر', vis.join('|'));
  const more = page.locator('#level-bar [data-lv-more]');
  check(await more.isVisible(), 'أيقونة الجذر 📍');
  await more.click();
  await page.waitForSelector('.lv-menu.is-sheet .lv-mi', { timeout: 3000 });
  const box = await page.locator('.lv-menu').boundingBox();
  check(box && box.x >= 0 && box.x + box.width <= vp.width + 1 && box.y + box.height >= 844 - 2, 'ورقة سفلية داخل الشاشة', JSON.stringify(box));
  const heads = await page.$$eval('.lv-menu .lv-mh', xs => xs.map(x => x.textContent.trim()).join('|'));
  check(heads === 'المستوى|الكيانات|البراندات', 'الورقة بالمستويات الثلاثة', heads);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  check(await page.locator('.lv-menu').count() === 0 && await page.evaluate(() => document.activeElement?.hasAttribute('data-lv-more')), 'Esc يغلق الورقة ويعيد التركيز');
  await page.locator('#level-bar .lv-crumb[aria-current]').click();
  await page.waitForSelector('.lv-menu.is-sheet .lv-mi', { timeout: 3000 });
  check(true, 'النقر على الاسم الحالي يفتح الورقة');
  const modal = await page.evaluate(() => { const m = document.querySelector('.lv-menu.is-sheet'); return { dlg: m?.getAttribute('role') === 'dialog' && m?.getAttribute('aria-modal') === 'true', bd: !!document.querySelector('.lv-backdrop'), lock: document.body.style.overflow === 'hidden' }; });
  check(modal.dlg && modal.bd && modal.lock, 'الورقة حوار مشروط: خلفية وقفل تمرير', JSON.stringify(modal));
  const n = await page.locator('.lv-menu .lv-mi').count();
  for (let i = 0; i < n + 1; i++) await page.keyboard.press('Tab');
  check(await page.evaluate(() => !!document.activeElement?.closest('.lv-menu')), 'Tab يدور داخل الورقة');
  await page.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
  await page.waitForTimeout(500);
  check(await page.locator('.lv-menu.is-sheet').count() === 1, 'التحديث بالمستوى نفسه لا يغلق الورقة');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  check(await page.locator('.lv-backdrop').count() === 0 && await page.evaluate(() => document.body.style.overflow !== 'hidden'), 'Esc يزيل الخلفية ويفك القفل');
  await more.click();
  await page.waitForSelector('.lv-menu.is-sheet .lv-mi', { timeout: 3000 });
  await page.locator('.lv-menu .lv-mi', { hasText: 'منظومة قيمة' }).first().click();
  await page.waitForTimeout(600);
  check((await crumbs(page)).join('|') === 'منظومة قيمة', '«…» يعود إلى القمة', await bar(page));
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'لا تمرير أفقي في القمة');
}

async function l9(page) {
  console.log(`${TAG} (9) مراجعة: التسرّب، الحياة، القيم المتعددة، البراند المرتبط، العمل اليتيم`);
  await gotoHash(page, '#board?f_o=org_m&f_b=br_s');
  const t = await rootText(page);
  check(/محفظة المشترك/.test(t) && !/محفظة المشترك النهرية|محفظة نهر/.test(t), 'البراند المرتبط محصور بكيان المستوى (لا تسرّب)', short(t, 400));
  await gotoHash(page, '#board?f_o=org_x');
  check((await crumbs(page)).join('|') === 'منظومة قيمة' && /f_o=(&|$)/.test(await hashOf(page)), 'كيان مؤرشف في الرابط ← القمة ويُعاد كتابة الرابط', await hashOf(page));
  await gotoHash(page, '#board?f_o=org_m,org_n&f_b=br_a,br_b');
  check((await crumbs(page)).join('|') === 'منظومة قيمة' && /f_o=(&|$)/.test(await hashOf(page)) && /f_b=(&|$)/.test(await hashOf(page)), 'قيم متعددة ← القمة صراحة', await hashOf(page));
  await gotoHash(page, '#councils');
  const ct = await rootText(page);
  check(/مجلس نهر/.test(ct) && /مجلس الأفق/.test(ct), 'لا فلتر خفي يبقى في الذاكرة', short(ct));
  await gotoHash(page, '#board?f_o=org_m');
  await clearToasts(page);
  await gotoHash(page, '#brands?b=br_s');
  check(await current(page) === 'منظومة الخبرة' && await page.locator('#level-note:not([hidden])').count() === 0, 'البراند المرتبط يُفتح في الكيان الحالي بلا ملاحظة', (await crumbs(page)).join('|'));
  check(/f_o=org_m/.test(await hashOf(page)), 'لا قفز إلى الكيان الأساس', await hashOf(page));
  await gotoHash(page, '#board?f_o=org_m');
  await gotoHash(page, '#item?id=w_o');
  check((await crumbs(page)).join('|') === 'منظومة قيمة|منظومة الخبرة' && /هذا العمل في نهر/.test(await page.locator('#level-note').innerText()), 'العمل اليتيم: المستوى باقٍ والملاحظة باسم كيان براندِه', (await crumbs(page)).join('|'));
}

async function l10(page, vp) {
  console.log(`${TAG} (10) القائمة: التبديل والتركيز وTab، والعلم بعد اختيار المستوى نفسه، وخلايا المنظورات`);
  await gotoHash(page, '#board?f_o=');
  const drop = page.locator('#level-bar .lv-li.is-last .lv-drop');
  await drop.click(); await page.waitForSelector('.lv-menu', { timeout: 3000 });
  await drop.click(); await page.waitForTimeout(200);
  check(await page.locator('.lv-menu').count() === 0, 'النقر الثاني على ▾ يغلق القائمة');
  await drop.click(); await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  await page.keyboard.press('Tab'); await page.waitForTimeout(200);
  check(await page.locator('.lv-menu').count() === 0 && await page.evaluate(() => document.activeElement?.classList.contains('lv-drop')), 'Tab يغلق ويعيد التركيز إلى الزر');
  await page.locator('#level-bar .lv-li.is-last .lv-drop').click(); await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  await page.locator('.lv-menu .lv-mi', { hasText: 'نهر' }).first().click();
  await page.waitForTimeout(700);
  check(await page.evaluate(() => document.activeElement?.matches('#level-bar .lv-crumb[aria-current]') && document.activeElement.textContent.trim() === 'نهر'), 'التركيز على فتات المستوى المختار', await page.evaluate(() => document.activeElement?.outerHTML?.slice(0, 120)));
  /* اختيار المستوى الحالي نفسه (لا انتقال) ثم فتح مجلس من كيان آخر: لا تبديل، والملاحظة تظهر */
  await page.locator('#level-bar .lv-li.is-last .lv-drop').click(); await page.waitForSelector('.lv-menu .lv-mi', { timeout: 3000 });
  await page.locator('.lv-menu .lv-mi.is-current').first().click();
  await page.waitForTimeout(400);
  await clearToasts(page);
  await gotoHash(page, '#orbit?c=council_m2');
  check(await current(page) === 'نهر' && /منظومة الخبرة/.test(await page.locator('#level-note').innerText()), 'بعد اختيار بلا انتقال: المستوى باقٍ والملاحظة تظهر', await bar(page));
  await gotoHash(page, '#lenses?lv=pf&f_o=');
  const cell = page.locator('[data-cell="org_n|growth"]');
  if (check(await cell.count() === 1, 'خلية «نهر × نمو»')) {
    await cell.click(); await page.waitForTimeout(700);
    check(await current(page) === 'نهر' && /lvo=org_n/.test(await hashOf(page)), 'النقر على الخلية ينقل المستوى ويفتح التفصيل', await hashOf(page));
    check(await page.locator('.ln-detail').count() === 1, 'التفصيل مفتوح');
  }
  await gotoHash(page, '#lenses?lv=council&f_o=');
  const cn = page.locator('tr[data-org="org_m"] [data-corg]').first();
  if (check(await cn.count() === 1, 'مجلس في خلية «كيان × نوع المجلس»')) {
    await cn.click(); await page.waitForTimeout(700);
    check(await current(page) === 'منظومة الخبرة', 'النقر على المجلس في الخلية ينقل المستوى إلى كيانه', await bar(page));
  }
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
    await page.waitForSelector('#level-bar .lv-crumb', { timeout: 5000 }).catch(() => {});
    for (const s of [l1, l2, l3, l4, l5, l6, l7, l8, l9, l10]) {
      try { await s(page, vp); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); await page.keyboard.press('Escape').catch(() => {}); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
  /* S2: بلا كيانات ← «منظومة قيمة» ودعوة لطيفة إلى معالج الهيكل (ليست شريطاً حاجباً) */
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px بلا كيانات]`;
    const zero = { ...FIXTURE, orgs: [], brands: [], brand_orgs: [], councils: FIXTURE.councils.map(c => ({ ...c, org_id: null, brand_id: null })) };
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(base), r => r.abort());
    await ctx.addInitScript(f => { if (!sessionStorage.getItem('e2e_seeded')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); sessionStorage.setItem('e2e_seeded', '1'); } }, zero);
    const page = await ctx.newPage();
    await page.goto(`${base}/index.html#board`);
    await page.waitForSelector('#level-bar .lv-crumb', { timeout: 15000 }).catch(() => {});
    console.log(`${TAG} (11) دعوة «رتّب المجالس في كيانات»`);
    check((await crumbs(page)).join('|') === 'منظومة قيمة', '«منظومة قيمة» وحدها', (await crumbs(page)).join('|'));
    const cta = page.locator('#level-bar [data-lv-setup]');
    check(await cta.count() === 1 && /رتّب المجالس في كيانات/.test(await cta.textContent()) && await cta.getAttribute('href') === '#admin?tab=structure', 'الدعوة إلى معالج الهيكل', await bar(page));
    check(await page.locator('.bd-page, #app-root > *').count() > 0 && await page.locator('.modal[data-open="true"]').count() === 0, 'ليست حاجبة: الصفحة مرسومة');
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'لا تمرير أفقي');
    await cta.click(); await page.waitForTimeout(800);
    check(/#admin\?tab=structure/.test(await hashOf(page)) && await page.locator('[data-sec="wizard"]').count() === 1, 'تفتح معالج الهيكل', await hashOf(page));
    /* غير المالك (حصر محلي بدور محرر) لا يرى الدعوة */
    await page.evaluate(() => localStorage.setItem('mw-local-access', JSON.stringify({ role: 'editor', views: ['tree', 'portfolios'] })));
    await page.reload(); await page.waitForSelector('#level-bar .lv-crumb', { timeout: 15000 }).catch(() => {});
    await gotoHash(page, '#board');
    check(await page.locator('#level-bar [data-lv-setup]').count() === 0, 'لا دعوة لغير المالك');
    await page.evaluate(() => localStorage.removeItem('mw-local-access'));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص المستوى (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص شريط المستوى سليم.');
