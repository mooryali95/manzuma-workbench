/**
 * tests/e2e/one-home.e2e.mjs  (T5 «بيت واحد لكل وظيفة»)
 *  (1) شريط «المحافظ» الفرعي: أربعة تبويبات ظاهرة على الأكثر (الأعمال · الخريطة · الهيكل · المخاطر) وبقيتها في «المزيد ▾»،
 *      بلا اسم مقصوص على 1280 و390، والأسماء والوجهات نفسها في «القيادة» و«التشغيل».
 *  (2) الخريطة مسار واحد (#map) بثلاثة أوضاع بأسماء مميزة: «شجرة» · «خريطة العلاقات» · «شبكة الكيانات» (mt)، والتبويب «الخريطة» نشط فيها كلها.
 *  (3) المسارات القديمة تُحوَّل إلى الوضع الصحيح بمعاملاتها (#relations · #tree · mt=net).
 *  (4) «إعداد الهيكل» بيت واحد (#build · #tags) يُبلغ من #structure و#admin و#workbench و«المزيد» والروابط القديمة.
 *  (5) التعديل الجماعي للأعمال في #board وحده (الإدارة ترسل «تعديل جماعي في اللوحة»)، و«يشمل المؤرشف» يشرح فرق العدد.
 *  (6) بلا تمرير أفقي على 390px، ولا أخطاء JavaScript.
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

const HUB4 = ['الأعمال', 'الخريطة', 'الهيكل', 'المخاطر'];

async function subTabs(page, vp, mode, sigs) {
  console.log(`${TAG} (1) الشريط الفرعي: أربعة ظاهرة و«المزيد ▾» بلا قصّ`);
  for (const h of ['#board', '#map', '#structure', '#risks', '#lenses?lv=pf', '#build', '#portfolio?pf=pf_m']) {
    await gotoHash(page, h);
    const s = await sub(page);
    if (!check(!!s, `${h}: شريط «المحافظ» ظاهر`)) continue;
    check(s.keys.length <= 4 && JSON.stringify(s.labels) === JSON.stringify(HUB4), `${h}: أربعة تبويبات ظاهرة ${HUB4.join(' · ')}`, JSON.stringify(s.labels));
    check(!s.cut.length, `${h}: لا اسم مقصوص (${vp.width}px)`, JSON.stringify(s.cut));
    check(/المزيد/.test(s.moreBtn), `${h}: «المزيد ▾» ظاهر`, s.moreBtn);
    check(s.on.length === 1, `${h}: تبويب ظاهر واحد نشط`, JSON.stringify(s.on));
    if (vp.width <= 400) check(await hScroll(page) <= 1, `${h}: بلا تمرير أفقي`, String(await hScroll(page)));
    sigs.push(`${h}|${s.labels.join(',')}|${s.hrefs.join(',')}|${s.more.join(',')}`);
  }
  /* «عبر الكيانات» و«إعداد الهيكل» في «المزيد» وتُبرز أباها */
  await gotoHash(page, '#lenses?lv=pf');
  let s = await sub(page);
  check(s.more.includes('pflens:عبر الكيانات') && s.more.includes('build:إعداد الهيكل'), '«المزيد»: عبر الكيانات · إعداد الهيكل', JSON.stringify(s.more));
  check(JSON.stringify(s.on) === '["board"]' && await page.locator('#section-tabs .hub-more-a[data-tab="pflens"][aria-current="page"]').count() === 1, '#lenses?lv=pf: «الأعمال» مُبرز و«عبر الكيانات» الحالي في «المزيد»', JSON.stringify(s.on));
  await gotoHash(page, '#portfolio?pf=pf_m');
  s = await sub(page);
  check(s.keys.length === 4 && s.more[0]?.startsWith('portfolio:') && JSON.stringify(s.on) === '["board"]', 'المحفظة الحالية بند في «المزيد» لا تبويب خامس', JSON.stringify(s));
  /* فتح «المزيد» والانتقال منه */
  await gotoHash(page, '#map');
  await page.locator('#section-tabs [data-hub-more] > summary').click();
  const vis = await page.locator('#section-tabs .hub-more-a[data-tab="build"]').isVisible();
  check(vis, '«المزيد» يفتح قائمته');
  if (vis) {
    const r = await page.locator('#section-tabs .hub-more-menu').boundingBox();
    check(r && r.x >= -1 && r.x + r.width <= vp.width + 1, 'القائمة داخل الشاشة', JSON.stringify(r));
    await page.locator('#section-tabs .hub-more-a[data-tab="build"]').click(); await page.waitForTimeout(600);
    check((await hashNow(page)).startsWith('#build'), '«المزيد ← إعداد الهيكل» ← #build', await hashNow(page));
  }
  console.log(`${TAG}   الوضع ${mode}`);
}

async function maps(page, vp) {
  console.log(`${TAG} (2) الخريطة مسار واحد بثلاثة أوضاع`);
  const modes = async () => page.$$eval('.mp-mt [data-mt]', xs => xs.map(x => ({ k: x.dataset.mt, t: x.textContent.replace(/\s+/g, ' ').trim(), on: x.getAttribute('aria-current') === 'true' })));
  for (const [h, want, root] of [['#map', 'tree', '#mp-q'], ['#map?mt=tree', 'tree', '.bt'], ['#map?mt=rel', 'rel', '.rl-hero'], ['#map?mt=graph', 'graph', '[data-nm-root]']]) {
    await gotoHash(page, h);
    await page.waitForSelector(root, { timeout: 6000 }).catch(() => {});
    const m = await modes();
    check(m.length === 3, `${h}: ثلاثة أوضاع`, JSON.stringify(m));
    check(JSON.stringify(m.map(x => x.t.replace(/^\S+\s/, ''))) === JSON.stringify(['شجرة', 'خريطة العلاقات', 'شبكة الكيانات']), `${h}: الأسماء «شجرة · خريطة العلاقات · شبكة الكيانات»`, JSON.stringify(m.map(x => x.t)));
    check(m.filter(x => /شبكة/.test(x.t)).length === 1, `${h}: «شبكة» اسم وضع واحد`);
    check(JSON.stringify(m.filter(x => x.on).map(x => x.k)) === JSON.stringify([want]), `${h}: الوضع «${want}» نشط`, JSON.stringify(m));
    check(await page.locator(root).count() > 0, `${h}: محتوى الوضع مرسوم (${root})`);
    check((await sub(page))?.on?.[0] === 'map', `${h}: تبويب «الخريطة» نشط`);
    if (vp.width <= 400) check(await hScroll(page) <= 1, `${h}: بلا تمرير أفقي`, String(await hScroll(page)));
  }
  /* «شجرة» بعرضيها: الشجرة كاملة · حول عنصر */
  await gotoHash(page, '#map?mt=tree');
  check(await page.locator('.mp-tv [data-tv="all"][aria-current="true"]').count() === 1, 'داخل «شجرة»: «الشجرة كاملة» نشط');
  await page.locator('.mp-tv [data-tv="focus"]').click(); await page.waitForTimeout(700);
  check((await hashNow(page)) === '#map' && await page.locator('#mp-q').count() === 1, '«حول عنصر» ← #map (البحث عن عنصر)', await hashNow(page));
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
    ['#tree', '#map?mt=tree', '.bt'],
    ['#tree?mode=big', '#map?mt=tree', '.bt'],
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
    check(JSON.stringify((await sub(page))?.on) === '["structure"]', `${h}: تبويب «الهيكل» نشط`);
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
  check(await page.locator('[data-wt-archived] [data-wt-sel]').count() === 0 && await page.locator('[data-wt-archived] [data-wt-edit]').count() === 0, 'المؤرشفة للقراءة بلا تحديد ولا تحرير');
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
      check(!errs.length, 'لا أخطاء JavaScript', errs.join(' | '));
      await ctx.close();
    }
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
