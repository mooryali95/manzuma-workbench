/**
 * tests/e2e/one-home.e2e.mjs  (T5 «بيت واحد لكل وظيفة»)
 *  (1) الشريط الفرعي أربعة أزرار على «الكيانات» وحدها (T4 ب) بلا اسم مقصوص على 1280 و390، والأسماء والوجهات نفسها في الوضعين؛
 *      والهيكل والخريطة وإعداد الهيكل في ⚙، والأعمال والمخاطر من «كل المحافظ»، والمحفظة ترافقها.
 *  (2) الخريطة مسار واحد (#map) بثلاثة أوضاع بأسماء مميزة: «شجرة» · «خريطة العلاقات» · «شبكة الكيانات» (mt)، وعنوان الصفحة «الخريطة» فيها كلها.
 *  (3) المسارات القديمة تُحوَّل إلى الوضع الصحيح بمعاملاتها (#relations · #tree · mt=net).
 *  (4) «إعداد الهيكل» بيت واحد (#build · #tags) يُبلغ من #structure و#admin و#workbench و⚙ والروابط القديمة.
 *  (5) التعديل الجماعي للأعمال في #board وحده (الإدارة ترسل «تعديل جماعي في اللوحة»)، و«يشمل المؤرشف» يشرح فرق العدد.
 *  (6) بلا تمرير أفقي على 390px، ولا أخطاء JavaScript.
 *  (7) المراجعة: المؤرشفة تتبع السياق (xc)، و«تغيير الوسم…» و«حذف…» (للمالك) و«استعادة» في اللوحة بمعاينة و«تراجع»، ونطاق «الإدارة» (f_c/f_pf)
 *      يرافق الرابط، وAlt+↑ في «حول عنصر» وحده، والرابط مخفي في «القيادة».
 *  (8) من يرى «الشجرة» بلا «المحافظ»: جماعيّ الأعمال باقٍ في «الإدارة» بلا رابط ميت.
 *   node tests/e2e/one-home.e2e.mjs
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

const C = (id, name, so, org) => ({ id, name_ar: name, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id: org });
const W = (id, name, parent, extra = {}) => ({ id, name, entity_type: 'مشروع', parent_id: parent, is_active: true, status: 'active', ...extra });
const FIXTURE = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة الخبرة', kind: 'company', sort_order: 1, is_active: true }, { id: 'org_n', name_ar: 'نهر', kind: 'company', sort_order: 2, is_active: true }],
  brands: [{ id: 'br_a', name: 'براند الأفق', org_id: 'org_m', is_active: true }],
  councils: [C('council_m', 'مجلس الأفق', 1, 'org_m'), C('council_n', 'مجلس نهر', 2, 'org_n')],
  portfolios: [
    { id: 'pf_m', key: 'm', name_ar: 'محفظة الأفق', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 1, council_id: 'council_m', kind: 'growth' },
    { id: 'pf_n', key: 'n', name_ar: 'محفظة نهر', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 2, council_id: 'council_n', kind: 'growth' }],
  concepts: [
    { id: 'k_m', name: 'مفهوم الأفق', entity_type: 'مفهوم', portfolio_id: 'pf_m', council_id: 'council_m', is_active: true },
    { id: 'k_n', name: 'مفهوم نهر', entity_type: 'مفهوم', portfolio_id: 'pf_n', council_id: 'council_n', is_active: true }],
  products: [], initiatives: [],
  projects: [
    W('w_a', 'مشروع الأفق الأول', 'k_m', { brand_id: 'br_a' }), W('w_b', 'مشروع الأفق الثاني', 'k_m'), W('w_n', 'مشروع نهر المشترك', 'k_n'),
    W('w_ar1', 'مشروع مؤرشف أول', 'k_m', { status: 'archived', archived_at: '2026-11-01T08:00:00Z' }),
    W('w_ar2', 'مشروع مؤرشف ثانٍ', 'k_n', { status: 'archived', archived_at: '2026-11-02T08:00:00Z' }),
    W('w_done', 'مشروع مكتمل', 'k_m', { status: 'completed' })],
  item_links: [{ id: 'lk1', item_id: 'w_n', target_kind: 'portfolio', target_id: 'pf_m', target_council_id: 'council_m', role: 'serves' }],
  project_phases: [], entities: [], tasks: [], decisions: [], formations: [], formation_members: [], formation_entities: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
};
const LIVE = 3, ARCH = 2;

const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
async function gotoHash(page, h) { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(650); }
/* المستوى (f_o) يرافق كل المسارات وليس جزءاً من الوضع؛ نقارن المسار ووضعه بدونه */
const hashNow = (page) => page.evaluate(() => decodeURIComponent(location.hash).replace(/([?&])f_o=[^&]*&?/, '$1').replace(/[?&]$/, ''));
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/* الشريط الفرعي: الظاهر (خارج «المزيد») وبنود «المزيد» والنشط */
const sub = (page) => page.evaluate(() => {
  const nav = document.querySelector('#section-tabs .sec-tabs');
  if (!nav) return null;
  const shown = [...nav.querySelectorAll(':scope > a.hub-tab[data-tab]')];
  const nr = nav.getBoundingClientRect();
  return {
    keys: shown.map(a => a.dataset.tab), labels: shown.map(a => a.querySelector('b').textContent.trim()),
    hrefs: shown.map(a => (a.getAttribute('href') || '').split('?')[0]),
    on: shown.filter(a => a.classList.contains('on')).map(a => a.dataset.tab),
    more: [...nav.querySelectorAll('.hub-more-a[data-tab]')].map(a => a.dataset.tab + ':' + a.querySelector('b').textContent.trim()),
    moreBtn: nav.querySelector('[data-hub-more] > summary')?.textContent.replace(/\s+/g, ' ').trim() || '',
    /* لا اسم مقصوص: عرض النص كاملاً داخل تبويبه، والتبويب داخل الشريط */
    cut: [...nav.querySelectorAll(':scope > a.hub-tab b, [data-hub-more] > summary b')].filter(b => {
      const r = b.getBoundingClientRect(), t = b.closest('.hub-tab').getBoundingClientRect();
      return b.scrollWidth > b.clientWidth + 1 || r.left < t.left - 1 || r.right > t.right + 1 || t.left < nr.left - 1 || t.right > nr.right + 1 || !b.getClientRects().length;
    }).map(b => b.textContent.trim())
  };
});
const modeNow = (page) => page.evaluate(() => document.body.dataset.navMode);
async function setMode(page, m) {
  if (await modeNow(page) === m) return;
  const opt = page.locator(`.mode-opt[data-mode="${m}"]`);
  if (await opt.isVisible()) await opt.click();
  else { await page.locator('#btn-account').click(); await page.locator(`.acct-pop .mode-mi[data-mode="${m}"]`).click(); }
  await page.waitForFunction(x => document.body.dataset.navMode === x, m);
  await page.waitForTimeout(400);
}

const FIVE = ['الكيانات', 'كل المجالس', 'كل المحافظ', 'كل البراندات', 'الشجرة'];
/* «الأدوات» ⚙ في الترويسة، وعلى الجوال تظهر في قائمة الحساب */
const tools = (page) => page.evaluate(() => {
  const all = [...document.querySelectorAll('#tools-pop [data-optool], #acct-pop [data-acct-tool]')];
  return Object.fromEntries(all.map(a => [a.dataset.optool || a.dataset.acctTool, a.getAttribute('href') || '']));
});

/* T4 ب: شريط «المحافظ» و«المزيد ▾» زالا. الشريط الفرعي أربعة أزرار على «الكيانات» وحدها، وصفحات العمل في ⚙ وفي «كل المحافظ» */
async function subTabs(page, vp, mode, sigs) {
  console.log(`${TAG} (1) الشريط الفرعي على «الكيانات» وحدها: أربعة بلا قصّ ولا «المزيد»`);
  for (const h of ['#board', '#map', '#structure', '#risks', '#build', '#portfolio?pf=pf_m']) {
    await gotoHash(page, h);
    check(await sub(page) === null, `${h}: بلا شريط فرعي`, JSON.stringify(await sub(page)));
    const lit = await page.$$eval('.main-nav .nav-link.active[data-nav], .main-nav .nav-link[aria-current="page"][data-nav]', xs => [...new Set(xs.map(x => x.dataset.nav))]);
    check(JSON.stringify(lit) === '["councils"]', `${h}: «الكيانات» مُضاءة`, JSON.stringify(lit));
    if (vp.width <= 400) check(await hScroll(page) <= 1, `${h}: بلا تمرير أفقي`, String(await hScroll(page)));
  }
  for (const [h, key] of [['#councils?f_o=', 'entities'], ['#councils?gv=councils&f_o=', 'councils'], ['#councils?gv=pf&f_o=', 'pf'], ['#councils?gv=brands&f_o=', 'brands'], ['#councils?gv=tree&f_o=', 'tree']]) {
    await gotoHash(page, h);
    const s = await sub(page);
    if (!check(!!s, `${h}: الشريط ظاهر`)) continue;
    const names = await page.$$eval('#section-tabs a.hub-tab[data-tab]', xs => xs.map(x => x.getAttribute('aria-label') || x.querySelector('b').textContent.trim()));
    check(JSON.stringify(names) === JSON.stringify(FIVE), `${h}: ${FIVE.join(' · ')}`, JSON.stringify(names));
    check(JSON.stringify(s.on) === `["${key}"]`, `${h}: زر واحد نشط`, JSON.stringify(s.on));
    check(!s.cut.length && !s.moreBtn, `${h}: لا اسم مقصوص ولا «المزيد» (${vp.width}px)`, JSON.stringify(s.cut) + s.moreBtn);
    if (vp.width <= 400) check(await hScroll(page) <= 1, `${h}: بلا تمرير أفقي`, String(await hScroll(page)));
    sigs.push(`${h}|${names.join(',')}|${s.hrefs.join(',')}`);
  }
  /* ما كان في الشريط: الهيكل والخريطة وإعداد الهيكل في ⚙ بالوضعين، والأعمال والمخاطر من «كل المحافظ» */
  const t = await tools(page);
  check(['structure', 'map', 'build'].every(k => k in t), '⚙: الهيكل والخريطة وإعداد الهيكل', JSON.stringify(Object.keys(t)));
  check(mode === 'lead' ? !('risks' in t) : 'risks' in t, mode === 'lead' ? '⚙ في القيادة: صفحات القراءة وحدها' : '⚙: المخاطر', JSON.stringify(Object.keys(t)));
  await gotoHash(page, '#councils?gv=pf&f_o=');
  const out = await page.$$eval('#app-root .cn-page a[href^="#board"], #app-root .cn-page a[href^="#risks"]', xs => xs.map(x => x.getAttribute('href').split('?')[0]));
  check(out.includes('#board') && out.includes('#risks'), '«كل المحافظ»: زرا «الأعمال» و«المخاطر»', JSON.stringify(out));
  /* من محفظة: الأدوات تبقى عليها */
  await gotoHash(page, '#portfolio?pf=pf_m');
  const pt = await tools(page);
  check(['structure', 'map'].every(k => /f_pf=pf_m/.test(pt[k] || '')), 'من محفظة: الهيكل والخريطة بها (f_pf)', JSON.stringify(pt));
  /* الرابط القديم بمحتواه: «عبر الكيانات» = «كل المحافظ» */
  await gotoHash(page, '#lenses?lv=pf');
  check(/^#councils\?.*gv=pf/.test(await hashNow(page)) && await page.locator('.pl-row, [data-pf-works]').count() >= 2, '#lenses?lv=pf ← «كل المحافظ» بمحافظ الكيانين', await hashNow(page));
  console.log(`${TAG}   الوضع ${mode}`);
}

async function maps(page, vp) {
  console.log(`${TAG} (2) الخريطة مسار واحد بثلاثة أوضاع`);
  const modes = async () => page.$$eval('.mp-mt [data-mt]', xs => xs.map(x => ({ k: x.dataset.mt, t: x.textContent.replace(/\s+/g, ' ').trim(), on: x.getAttribute('aria-current') === 'true' })));
  for (const [h, want, root] of [['#map', 'tree', '#mp-q'], ['#map?mt=rel', 'rel', '.rl-hero'], ['#map?mt=graph', 'graph', '[data-nm-root]']]) {
    await gotoHash(page, h);
    await page.waitForSelector(root, { timeout: 6000 }).catch(() => {});
    const m = await modes();
    check(m.length === 3, `${h}: ثلاثة أوضاع`, JSON.stringify(m));
    check(JSON.stringify(m.map(x => x.t.replace(/^\S+\s/, ''))) === JSON.stringify(['شجرة', 'خريطة العلاقات', 'شبكة الكيانات']), `${h}: الأسماء «شجرة · خريطة العلاقات · شبكة الكيانات»`, JSON.stringify(m.map(x => x.t)));
    check(m.filter(x => /شبكة/.test(x.t)).length === 1, `${h}: «شبكة» اسم وضع واحد`);
    check(JSON.stringify(m.filter(x => x.on).map(x => x.k)) === JSON.stringify([want]), `${h}: الوضع «${want}» نشط`, JSON.stringify(m));
    check(await page.locator(root).count() > 0, `${h}: محتوى الوضع مرسوم (${root})`);
    check(await page.title().then(t => /^الخريطة/.test(t)), `${h}: عنوان الصفحة «الخريطة»`, await page.title());
    if (vp.width <= 400) check(await hScroll(page) <= 1, `${h}: بلا تمرير أفقي`, String(await hScroll(page)));
  }
  /* T4: «الشجرة كاملة» بيتها «الكيانات» لا الخريطة، والخريطة «حول عنصر» وحده */
  await gotoHash(page, '#map');
  check(await page.locator('.mp-tv [data-tv="focus"][aria-current="true"]').count() === 1, 'داخل «شجرة»: «حول عنصر» نشط');
  await page.locator('.mp-tv [data-tv="all"]').click(); await page.waitForSelector('[data-tree]', { timeout: 6000 }).catch(() => {});
  check(/^#councils\?gv=tree/.test(await hashNow(page)) && await page.locator('[data-tree]').count() === 1, '«الشجرة كاملة» ← زر «الشجرة» في «الكيانات»', await hashNow(page));
  await gotoHash(page, '#map');
  /* التبديل بين الأوضاع من المفتاح نفسه */
  await page.locator('.mp-mt [data-mt="rel"]').click(); await page.waitForTimeout(700);
  check((await hashNow(page)).startsWith('#map?mt=rel') && await page.locator('.rl-hero').count() === 1, 'المفتاح ← «خريطة العلاقات»', await hashNow(page));
  await page.locator('.mp-mt [data-mt="graph"]').click(); await page.waitForTimeout(700);
  check((await hashNow(page)).startsWith('#map?mt=graph') && await page.locator('[data-nm-root]').count() === 1, 'المفتاح ← «شبكة الكيانات»', await hashNow(page));
  /* فلاتر «خريطة العلاقات» تبقى في الوضع نفسه */
  await gotoHash(page, '#map?mt=rel');
  await page.locator('.rl-hero ~ .rl-bar [data-view="tree"], .rl-bar [data-view="tree"]').first().click(); await page.waitForTimeout(500);
  check(/^#map\?mt=rel&.*rl_v=tree/.test(await hashNow(page)) && await page.locator('.rl-tree').count() === 1, 'عرض العلاقات المتدرّج في الرابط داخل الوضع', await hashNow(page));
}

async function redirects(page) {
  console.log(`${TAG} (3) المسارات القديمة ← الوضع الصحيح`);
  for (const [from, to, root] of [
    ['#relations', '#map?mt=rel', '.rl-hero'],
    ['#relations?rl_a=1&rl_v=tree', '#map?mt=rel&rl_a=1&rl_v=tree', '.rl-tree'],
    ['#tree', '#councils?gv=tree', '[data-tree]'],
    ['#tree?mode=big', '#councils?gv=tree', '[data-tree]'],
    ['#map?mt=tree', '#councils?gv=tree', '[data-tree]'],
    ['#map?mt=net', '#map', '#mp-q'],
    ['#admin?tab=structure', '#build', '[data-ops-tool="build"]'],
    ['#admin?tab=tags', '#tags', '[data-ops-tool="tags"]'],
    ['#portfolios', '#build', '[data-ops-tool="build"]']
  ]) {
    await gotoHash(page, from);
    await page.waitForSelector(root, { timeout: 6000 }).catch(() => {});
    check((await hashNow(page)) === to && await page.locator(root).count() > 0, `${from} ← ${to}`, await hashNow(page));
  }
  /* الرجوع لا يدور على الرابط القديم */
  await gotoHash(page, '#board');
  await gotoHash(page, '#relations');
  await page.goBack(); await page.waitForTimeout(500);
  check(!/relations/.test(await hashNow(page)), 'الرجوع لا يعيد #relations', await hashNow(page));
}

async function structureHome(page, mode) {
  console.log(`${TAG} (4) «إعداد الهيكل» بيت واحد`);
  for (const h of ['#build', '#tags']) {
    await gotoHash(page, h);
    const head = await page.locator('#app-root h2').first().innerText().catch(() => '');
    check(/إعداد الهيكل/.test(head), `${h}: العنوان «إعداد الهيكل»`, head);
    const segs = await page.$$eval('.adm-tabs[data-ops-tool] [data-tab]', xs => xs.map(x => x.dataset.tab + ':' + x.textContent.replace(/\s+\d+\s*$/, '').replace(/\s+/g, ' ').trim()));
    check(segs.length === 2 && /^structure:\S*\s*الكيانات والمجالس والمحافظ$/.test(segs[0]) && /^tags:\S*\s*الوسوم والبراندات$/.test(segs[1]), `${h}: قسماه (الهيكل · الوسوم والبراندات)`, JSON.stringify(segs));
    check(await page.locator('[data-optool="build"][aria-current="page"]').count() > 0, `${h}: «إعداد الهيكل» الحالي في ⚙`);
  }
  await gotoHash(page, '#tags');
  check(await page.locator('[data-free-tags]').count() === 1, '#tags: الوسوم الحرة في البيت نفسه');
  /* المداخل القديمة ترسل إليه */
  const from = [['#structure', '#app-root [data-structure-home]'], ['#admin?tab=works', '#app-root [data-structure-home]']];
  if (mode === 'ops') from.push(['#workbench', '#app-root [data-structure-home]']);
  for (const [h, sel] of from) {
    await gotoHash(page, h);
    await page.waitForSelector(sel, { timeout: 5000 }).catch(() => {});
    const a = page.locator(sel).first();
    if (!check(await a.count() === 1, `${h}: رابط «إعداد الهيكل»`)) continue;
    check(/إعداد الهيكل/.test(await a.innerText()), `${h}: الرابط باسمه`);
    await a.click(); await page.waitForTimeout(650);
    check((await hashNow(page)).startsWith('#build') && await page.locator('[data-ops-tool="build"]').count() === 1, `${h} ← «إعداد الهيكل» (#build)`, await hashNow(page));
  }
  /* لا مدخل تحرير هيكل منفصل في #structure (ضبط الهيكلة صار في البيت) */
  await gotoHash(page, '#structure');
  check(await page.locator('#app-root [data-a="fix"]').count() === 0, '#structure: لا زر «ضبط الهيكلة» منفصل');
}

async function bulkOnBoard(page, mode) {
  console.log(`${TAG} (5) التعديل الجماعي في «الأعمال» وحده، و«يشمل المؤرشف»`);
  await gotoHash(page, '#admin?tab=works');
  check(await page.locator('[data-sel^="work:"]').count() === 0, '#admin?tab=works: لا خانات تحديد للأعمال');
  const link = page.locator('[data-bulk-link]');
  if (check(await link.count() === 1 && /تعديل جماعي في اللوحة/.test(await link.innerText()), '«تعديل جماعي في اللوحة» في الإدارة')) {
    const href = await link.getAttribute('href');
    check(href.startsWith('#board') && /arch=1/.test(href), 'الرابط إلى #board بـ«يشمل المؤرشف»', href);
  }
  /* لا تحديد أعمال في الصفحات الأخرى */
  for (const h of ['#structure', '#portfolio?pf=pf_m', '#map?mt=rel', '#build', '#tags']) {
    await gotoHash(page, h);
    check(await page.locator('#app-root [data-wt-sel], #app-root [data-sel^="work:"]').count() === 0, `${h}: لا تحديد جماعي للأعمال`);
  }
  /* كل الكيانات (f_o فارغ) كي يُعدّ كل ما في الحاضنة */
  await gotoHash(page, '#board?f_o=');
  if (mode === 'lead') {
    check(await page.locator('[data-wt-sel], [data-bulk="wt"]').count() === 0, 'القيادة: #board للقراءة بلا تحديد جماعي');
    return;
  }
  await page.waitForSelector('[data-works-table]', { timeout: 6000 }).catch(() => {});
  const n0 = Number(await page.locator('[data-works-table]').getAttribute('data-n'));
  check(n0 === LIVE && await page.locator('[data-wt-sel]').count() === LIVE, `#board: الجدول يعدّ الحية (${LIVE}) بخاناتها`, String(n0));
  const basis = page.locator('[data-wt-basis][data-arch="0"]');
  check(await basis.count() === 1 && new RegExp(`المؤرشفة \\(${ARCH}\\) خارج العدّ`).test(await basis.innerText()), 'حاشية: «المؤرشفة (2) خارج العدّ»', await basis.innerText().catch(() => ''));
  check(/المنجزة \(1\)/.test(await basis.innerText().catch(() => '')), 'والمنجزة في «المكتملة»');
  await page.locator('[data-wt-arch="1"]').click(); await page.waitForTimeout(700);
  check(/arch=1/.test(await hashNow(page)), '«يشمل المؤرشف» في الرابط', await hashNow(page));
  const n1 = Number(await page.locator('[data-works-table]').getAttribute('data-n'));
  check(n1 === LIVE + ARCH && await page.locator('[data-wt-archived]').count() === ARCH, `الجدول ${LIVE + ARCH} = ${LIVE} حية + ${ARCH} مؤرشفة`, String(n1));
  /* المراجعة: المؤرشفة تُحدَّد للاستعادة والحذف، ولا تُحرَّر في السطر */
  check(await page.locator('[data-wt-archived] [data-wt-sel]').count() === ARCH && await page.locator('[data-wt-archived] [data-wt-edit]').count() === 0, 'المؤرشفة تُحدَّد (استعادة/حذف) بلا تحرير في السطر');
  const chip = await page.locator('[data-wt-basis][data-arch="1"] [data-kpi-basis]').innerText().catch(() => '');
  check(chip === `${LIVE + ARCH} = ${LIVE} حية + ${ARCH} مؤرشفة`, 'حاشية الأساس تشرح الفرق', chip);
  check(await page.locator('.fp-flag[data-flag="arch"][aria-pressed="true"]').count() === 1, 'المفتاح «يشمل المؤرشف» في شريط الفلاتر الموحّد مُفعّل');
  /* المصدر نفسه لعدد «الإدارة»: كل الحالات = الحية + المؤرشفة + المنجزة */
  await gotoHash(page, '#admin?tab=works&f_o=');
  const all = Number(await page.locator('.adm-seg-b[data-status=""] i').innerText().catch(() => 'NaN'));
  check(all === LIVE + ARCH + 1, `الإدارة تعدّ ${LIVE + ARCH + 1} (= الحية + المؤرشفة + المنجزة)`, String(all));
  /* والتحديد الجماعي يعمل على اللوحة */
  await gotoHash(page, '#board?f_o=');
  await page.locator('[data-wt-sel="w_a"]').check(); await page.locator('[data-wt-sel="w_b"]').check();
  check(/2/.test(await page.locator('[data-bulk="wt"] [data-bulk-count]').innerText().catch(() => '')), '#board: العدّاد «2 محددة»');
  await page.locator('[data-wt-sel="w_a"]').uncheck(); await page.locator('[data-wt-sel="w_b"]').uncheck();
}

/* ─── مراجعة T5: السياق للمؤرشفة، والأفعال المنقولة، والنطاق في الرابط، وAlt+↑، والقيادة ─── */
const proj = (page, id) => page.evaluate(x => { const r = window.__manzuma.store.full.projects.find(p => p.id === x); return r ? { parent: r.parent_id, status: r.status || 'active', del: !!r.deleted_at } : null; }, id);
const undoLast = async (page) => { const u = page.locator('.toast-undo .tu-btn').last(); if (!(await u.count())) return false; await u.click(); await page.waitForTimeout(700); return true; };
const confirmIfOpen = async (page) => {
  const open = await page.waitForSelector('.modal[data-open="true"]', { timeout: 2500 }).then(() => true, () => false);
  if (open) { await page.locator('#modal-confirm').evaluate(b => b.click()); await page.waitForSelector('.modal[data-open="true"]', { state: 'detached', timeout: 4000 }).catch(() => {}); }
  await page.waitForTimeout(600);
  return open;
};

async function reviewFixes(page, vp, mode) {
  console.log(`${TAG} (7) المراجعة: السياق والأفعال والنطاق وAlt+↑ والقيادة`);
  /* 5: Alt+↑ في «حول عنصر» وحده؛ لا هدف قديم في «خريطة العلاقات» و«شبكة الكيانات» */
  await gotoHash(page, '#map?key=portfolio%3Apf_m');
  await page.locator('#mp-q').waitFor({ timeout: 5000 }).catch(() => {});
  const up = await page.locator('#app-root [data-up]').first().getAttribute('href').catch(() => null);
  if (check(!!up, '«حول عنصر»: للمحفظة أب (↑)', await hashNow(page))) {
    await page.keyboard.press('Alt+ArrowUp'); await page.waitForTimeout(500);
    const want = decodeURIComponent(up).replace(/([?&])f_o=[^&]*&?/, '$1').replace(/[?&]$/, '');
    check(await hashNow(page) === want, '«حول عنصر»: Alt+↑ يصعد إلى الأب', `${await hashNow(page)} ≠ ${want}`);
    await gotoHash(page, '#map?key=portfolio%3Apf_m');   /* هدف Alt+↑ مضبوط قبل الانتقال إلى الأوضاع الأخرى */
  }
  for (const mt of ['rel', 'graph']) {
    await gotoHash(page, `#map?mt=${mt}`);
    await page.keyboard.press('Alt+ArrowUp'); await page.waitForTimeout(500);
    check((await hashNow(page)).startsWith(`#map?mt=${mt}`), `mt=${mt}: Alt+↑ لا ينقل إلى هدف قديم`, await hashNow(page));
  }

  /* 3: نطاق «الإدارة» يرافق «تعديل جماعي في اللوحة» */
  await gotoHash(page, '#admin?tab=works&c=council_m');
  const link = page.locator('[data-bulk-link]');
  const href = (await link.getAttribute('href').catch(() => '')) || '';
  check(/[?&]f_c=council_m(&|$)/.test(href) && /arch=1/.test(href), 'الرابط يحمل مجلس «الإدارة» (f_c) و«يشمل المؤرشف»', href);
  check(/[?&]f_pf=pf_m(&|$)/.test(await page.evaluate(async () => (await import('/js/views/admin.js')).bulkOnBoardHref({ c: 'council_m', pf: 'pf_m' }))), 'والمحفظة (f_pf) كذلك');
  if (mode === 'lead') {
    /* 8: في «القيادة» اللوحة للقراءة؛ الرابط مخفي (data-mut) */
    check(await link.count() === 1 && !(await link.isVisible()), 'القيادة: «تعديل جماعي في اللوحة» مخفي');
    return;
  }
  check(await link.isVisible(), 'التشغيل: «تعديل جماعي في اللوحة» ظاهر');
  await link.click();
  await page.waitForSelector('[data-works-table]', { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(400);
  const scoped = await page.$$eval('[data-wt-row]', xs => xs.map(x => x.dataset.council));
  check(/xc=council_m/.test(await hashNow(page)) && scoped.length === 3 && scoped.every(c => c === 'council_m'), 'اللوحة محصورة بمجلس «الإدارة» (xc): 2 حية + 1 مؤرشفة', `${await hashNow(page)} ${JSON.stringify(scoped)}`);

  /* 1: المؤرشفة تتبع السياق النشط (وسم المجلس xc) كالحية */
  await gotoHash(page, '#board?f_o=&arch=1&xc=council_n');
  await page.waitForTimeout(300);
  const archN = await page.$$eval('[data-wt-archived]', xs => xs.map(x => x.dataset.wtRow));
  check(JSON.stringify(archN) === '["w_ar2"]', 'xc=council_n: المؤرشفة من مجلس نهر وحده', JSON.stringify(archN));
  const chipN = await page.locator('[data-wt-basis][data-arch="1"] [data-kpi-basis]').innerText().catch(() => '');
  check(chipN === '2 = 1 حية + 1 مؤرشفة', 'الحاشية بالسياق نفسه', chipN);
  await gotoHash(page, '#board?f_o=&xc=council_n');
  const offTxt = await page.locator('[data-wt-basis][data-arch="0"]').innerText().catch(() => '');
  check(/المؤرشفة \(1\)/.test(offTxt), 'وعدّ المؤرشفة خارج الجدول بالسياق نفسه', offTxt);

  /* 2: «تغيير الوسم…» و«حذف…» (للمالك) و«استعادة» للمؤرشفة في اللوحة */
  await gotoHash(page, '#board?f_o=&f_c=');   /* f_c فارغ يمسح وسم المجلس المحفوظ في السياق */
  check(await page.locator('#wt-bulk-retag').count() === 1 && await page.locator('#wt-bulk-delete').count() === 1 && await page.locator('#wt-bulk-restore').count() === 0,
    'بلا «يشمل المؤرشف»: «تغيير الوسم…» و«حذف…» بلا «استعادة»');
  await page.locator('[data-wt-sel="w_b"]').check();
  await page.locator('#wt-bulk-retag').click();
  const retagOpen = await page.waitForSelector('.modal[data-open="true"] select[data-name="value"]', { timeout: 4000 }).then(() => true, () => false);
  if (check(retagOpen, '«تغيير الوسم…»: معاينة باختيار الخط')) {
    await page.locator('.modal[data-open="true"] select[data-name="value"]').selectOption('k_n');
    check(/مشروع الأفق الثاني/.test(await page.locator('.modal[data-open="true"]').innerText()), 'المعاينة تسرد العمل');
    await page.locator('#modal-confirm').click(); await page.waitForTimeout(700);
    check((await proj(page, 'w_b'))?.parent === 'k_n', 'تغيّر خط العمل', JSON.stringify(await proj(page, 'w_b')));
    check(await undoLast(page) && (await proj(page, 'w_b'))?.parent === 'k_m', '«تراجع» أعاد الخط', JSON.stringify(await proj(page, 'w_b')));
  }
  await gotoHash(page, '#board?f_o=&f_c=&arch=1');
  check(await page.locator('[data-wt-sel="w_ar1"]').count() === 1 && await page.locator('[data-wt-row="w_ar1"] [data-wt-edit]').count() === 0, 'المؤرشف يُحدَّد ولا يُحرَّر في السطر');
  check(await page.locator('#wt-bulk-restore').count() === 1, '«يشمل المؤرشف»: «استعادة من الأرشيف» ظاهرة');
  await page.locator('[data-wt-sel="w_ar1"]').check();
  await page.locator('#wt-bulk-restore').click();
  await confirmIfOpen(page);
  check((await proj(page, 'w_ar1'))?.status === 'active', '«استعادة» أعادت المؤرشف حياً', JSON.stringify(await proj(page, 'w_ar1')));
  check(await undoLast(page) && (await proj(page, 'w_ar1'))?.status === 'archived', '«تراجع» أعاد أرشفته', JSON.stringify(await proj(page, 'w_ar1')));
  /* «حذف…» لعملين مؤرشفين: معاينة واحدة تسردهما (كما كانت في «الإدارة») ثم «تراجع» */
  await gotoHash(page, '#board?f_o=&f_c=&arch=1');
  await page.locator('[data-wt-sel="w_ar1"]').check(); await page.locator('[data-wt-sel="w_ar2"]').check();
  await page.locator('#wt-bulk-delete').click();
  const delShown = await page.waitForSelector('.modal[data-open="true"]', { timeout: 4000 }).then(() => true, () => false);
  if (check(delShown, '«حذف…»: معاينة الأثر قبل التنفيذ')) {
    const t = await page.locator('.modal[data-open="true"]').innerText();
    check(/مشروع مؤرشف أول/.test(t) && /مشروع مؤرشف ثانٍ/.test(t), 'المعاينة تسرد العملين');
    await confirmIfOpen(page);
    const gone = [await proj(page, 'w_ar1'), await proj(page, 'w_ar2')];
    check(gone.every(g => !g || g.del), 'حُذف المؤرشفان', JSON.stringify(gone));
    await undoLast(page);
    const back = [await proj(page, 'w_ar1'), await proj(page, 'w_ar2')];
    check(back.every(g => g && !g.del), '«تراجع» أعاد المحذوفين', JSON.stringify(back));
  }
}

/* 4: من يرى «الشجرة» بلا «المحافظ» لا يفتح اللوحة؛ يبقى جماعيّ الأعمال في «الإدارة» ولا رابط ميت */
async function treeOnlyAdmin(vp) {
  TAG = `[${vp.width} tree-only]`;
  console.log(`${TAG} (8) بلا «المحافظ»: الجماعي باقٍ في «الإدارة»`);
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript((f) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', 'ops');
    localStorage.setItem('mw-local-access', JSON.stringify({ role: 'editor', views: ['tree'], all_councils: true })); sessionStorage.setItem('s', '1'); } }, FIXTURE);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(`${base}/index.html#admin?tab=works`);
  await page.waitForSelector('.adm-row[data-kind="work"]', { timeout: 15000 }).catch(() => {});
  check(await page.locator('[data-sel^="work:"]').count() > 0, 'خانات تحديد الأعمال باقية في «الإدارة»');
  check(await page.locator('[data-bulk-link]').count() === 0, 'ولا رابط إلى لوحة لا يفتحها');
  check(!errs.length, 'لا أخطاء JavaScript', errs.join(' | '));
  await ctx.close();
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const sigs = { lead: [], ops: [] };
    for (const mode of ['ops', 'lead']) {
      TAG = `[${vp.width} ${mode}]`;
      console.log(`\n— ${vp.width}px · ${mode} —`);
      const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
      await ctx.route(u => !u.href.startsWith(base), r => r.abort());
      await ctx.addInitScript(([f, m]) => { if (!sessionStorage.getItem('s')) { localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', m); sessionStorage.setItem('s', '1'); } }, [FIXTURE, mode]);
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', e => errs.push(e.message));
      await page.goto(`${base}/index.html#board`);
      const booted = await page.waitForSelector('#app-root > *', { timeout: 15000 }).then(() => true, () => false);
      if (!check(booted, 'التطبيق أقلع')) { await ctx.close(); continue; }
      await page.waitForTimeout(600);
      await setMode(page, mode);
      await subTabs(page, vp, mode, sigs[mode]);
      await maps(page, vp);
      await redirects(page);
      await structureHome(page, mode);
      await bulkOnBoard(page, mode);
      await reviewFixes(page, vp, mode);
      check(!errs.length, 'لا أخطاء JavaScript', errs.join(' | '));
      await ctx.close();
    }
    await treeOnlyAdmin(vp);
    TAG = `[${vp.width}]`;
    check(sigs.lead.length && JSON.stringify(sigs.lead) === JSON.stringify(sigs.ops), 'T2: الشريط الفرعي بالأسماء والوجهات نفسها في الوضعين',
      sigs.lead.find((x, i) => x !== sigs.ops[i]) || '');
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.error(`\nفشل فحص «بيت واحد لكل وظيفة» (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص «بيت واحد لكل وظيفة» سليم.');
