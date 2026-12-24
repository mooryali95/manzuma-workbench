/**
 * tests/e2e/scope.e2e.mjs  (v6.61)
 * فحص طرفي (end to end) للنطاق: مبدّل الشارة، «كل المحافظ» بكل المجالس، الحصر بمجلس واحد
 * عبر الصفحات، والعودة إلى الكل، وتطابق بيت المحفظة مع صفّها، والبحث عن مشروع من مجلس آخر.
 *   node tests/e2e/scope.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي)
 * مثل tests/smoke/smoke.mjs: خادم ثابت، و config.js يُقدَّم بالوضع المحلي داخل الفحص فقط.
 * (N6، X9): «مسح الفلاتر» يُبقي النطاق، والعروض المحفوظة: حفظ ثم إعادة تحميل ثم فتح (من القائمة وCtrl+K) بالرابط نفسه.
 * البيانات تحاكي بيانات المالك: مجالس مكررة وفارغة، ومجلسان (بصيرة، رواد) أعمالهما تحت مفاهيم بلا محفظة.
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
const LATE = (id) => [{ id: 'ph_' + id, item_id: id, name: 'التنفيذ', start_date: day(-60), end_date: day(-10), status: 'in_progress', sort_order: 0 }];
const SOON = (id) => [{ id: 'ph_' + id, item_id: id, name: 'التسليم', start_date: day(-5), end_date: day(5), status: 'in_progress', sort_order: 0 }];
const FAR = (id) => [{ id: 'ph_' + id, item_id: id, name: 'البناء', start_date: day(-5), end_date: day(60), status: 'in_progress', sort_order: 0 }];
const C = (id, name, so, icon = '🏛') => ({ id, name_ar: name, icon, color: '#8B6914', sort_order: so, is_active: true, status: 'active' });
const FIXTURE = {
  councils: [
    C('council_manzuma', 'المجلس التنفيذي لمنظومة', 1),
    C('council_basira', 'مجلس بصيرة', 2, '👁'),
    C('council_rowad', 'مجلس رواد', 3, '🚀'),
    C('council_dup1', 'المجلس', 4), C('council_dup2', 'المجلس', 5),
    C('council_spaced', 'المجلس التنفيذي - م ن ظ و م ة', 6), C('council_mahr', 'Mahr', 7)],
  portfolios: [
    { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو', color: '#085041', bg_color: '#E1F5EE', sort_order: 1, council_id: 'council_manzuma' },
    { id: 'pf_found', key: 'foundation', name_ar: 'محفظة التأسيس', color: '#8B6914', bg_color: '#FBF5E4', sort_order: 2, council_id: 'council_manzuma' },
    { id: 'pf_vision', key: 'vision', name_ar: 'محفظة الرؤية', color: '#3C3489', bg_color: '#EEEDFE', sort_order: 3, council_id: 'council_manzuma' }],
  concepts: [
    { id: 'c_g', name: 'مفهوم النمو', entity_type: 'مفهوم', portfolio_id: 'pf_growth', council_id: 'council_manzuma', is_active: true },
    { id: 'c_f', name: 'مفهوم التأسيس', entity_type: 'مفهوم', portfolio_id: 'pf_found', council_id: 'council_manzuma', is_active: true },
    { id: 'c_b', name: 'مفهوم بصيرة', entity_type: 'مفهوم', portfolio_id: null, council_id: 'council_basira', is_active: true },
    { id: 'c_r', name: 'مفهوم رواد', entity_type: 'مفهوم', portfolio_id: null, council_id: 'council_rowad', is_active: true }],
  products: [
    { id: 'pr_g', name: 'منتج النمو', entity_type: 'منتج', parent_id: 'c_g', is_active: true },
    { id: 'pr_f', name: 'منتج التأسيس', entity_type: 'منتج', parent_id: 'c_f', is_active: true },
    { id: 'pr_b', name: 'منتج بصيرة', entity_type: 'منتج', parent_id: 'c_b', is_active: true },
    { id: 'pr_r', name: 'منتج رواد', entity_type: 'منتج', parent_id: 'c_r', is_active: true }],
  projects: [
    { id: 'p_m1', name: 'مشروع منظومة المتأخر', entity_type: 'مشروع', parent_id: 'c_g', parent_item_id: 'pr_g', is_active: true },
    { id: 'p_m2', name: 'مشروع منظومة الوشيك', entity_type: 'مشروع', parent_id: 'c_g', parent_item_id: 'pr_g', is_active: true },
    { id: 'p_m3', name: 'مشروع التأسيس المتأخر', entity_type: 'مشروع', parent_id: 'c_f', parent_item_id: 'pr_f', is_active: true },
    { id: 'p_b1', name: 'مشروع بصيرة للرصد', entity_type: 'مشروع', parent_id: 'c_b', parent_item_id: 'pr_b', is_active: true },
    { id: 'p_b2', name: 'مشروع بصيرة للتحليل', entity_type: 'مشروع', parent_id: 'c_b', parent_item_id: 'pr_b', is_active: true },
    { id: 'p_r1', name: 'مشروع رواد للتدريب', entity_type: 'مشروع', parent_id: 'c_r', parent_item_id: 'pr_r', is_active: true }],
  initiatives: [
    { id: 'i_m1', name: 'مبادرة التأسيس', entity_type: 'مبادرة', parent_id: 'c_f', parent_item_id: 'pr_f', is_active: true },
    { id: 'i_b1', name: 'مبادرة بصيرة', entity_type: 'مبادرة', parent_id: 'c_b', parent_item_id: 'pr_b', is_active: true, orbit_decision: 'اعتماد النطاق' },
    { id: 'i_r1', name: 'مبادرة رواد', entity_type: 'مبادرة', parent_id: 'c_r', parent_item_id: 'pr_r', is_active: true, orbit_decision: 'تعيين المسؤول' }],
  tasks: [{ id: 'tk_1', text: 'متابعة مشروع بصيرة', done: false, due_date: day(1), created_at: new Date().toISOString() }],   /* يفعّل «مهامي» لفحص فلاترها في الرابط */
  project_phases: [...LATE('p_m1'), ...SOON('p_m2'), ...LATE('p_m3'), ...LATE('p_b1'), ...FAR('p_b2'), ...LATE('p_r1')]
};
/* المتوقع، من البيانات نفسها */
const EXP = {
  /* R1: «العمل» منتج أو مبادرة أو مشروع كنظرة: المنتجات الأربعة (بلا مراحل ← بلا خطة) تُعدّ؛ المتأخر لا يتغيّر */
  total: 13, late: 4, decisions: 2,
  manzuma: { n: 6, late: 2, due: 1, portfolios: 3 },
  growth: { n: 3, late: 1, due: 1 }
};
const MANZUMA_ITEMS = ['مشروع منظومة المتأخر', 'مشروع التأسيس المتأخر'];
const BASIRA_ITEMS = ['مشروع بصيرة للرصد', 'مشروع بصيرة للتحليل'];
const ROWAD_ITEMS = ['مشروع رواد للتدريب'];

/* ─── أدوات ────────────────────────────────────────────────── */
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const check = (cond, msg, detail = '') => (cond ? ok(msg) : fail(msg + (detail ? ` — ${detail}` : '')), !!cond);
const num = (s) => { const m = String(s || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/-?\d+/); return m ? Number(m[0]) : null; };
const short = (s, n = 160) => String(s || '').replace(/\s+/g, ' ').slice(0, n);

async function rootText(page) { return (await page.locator('#app-root').innerText().catch(() => '')).trim(); }
async function waitText(page, txt, timeout = 6000) {
  return page.waitForFunction(t => (document.getElementById('app-root')?.innerText || '').includes(t), txt, { timeout }).then(() => true, () => false);
}
async function hashOf(page) { return page.evaluate(() => decodeURIComponent(location.hash)); }
/* V1: شريط المستوى حلّ محل الشارة؛ فلتر الصفحة (المجلس) رقاقة داخله */
async function chipText(page) { return (await page.locator('#level-bar').innerText().catch(() => '')).replace(/\s+/g, ' ').trim(); }

/* V1: المبدّل القديم صار «انتقالاً سريعاً» بالاختصار g p (لا زر في الرأس) */
async function openSwitcher(page) {
  await page.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {});
  await page.keyboard.press('g'); await page.keyboard.press('p');
  await page.waitForSelector('.ss-root.is-open .ss-list .ss-row', { timeout: 5000 });
}
async function closeSwitcher(page) {
  if (await page.locator('.ss-root').count()) { await page.keyboard.press('Escape'); await page.waitForSelector('.ss-root', { state: 'detached', timeout: 3000 }).catch(() => {}); }
}
async function gotoHash(page, h) {
  await page.evaluate(x => { location.hash = x; }, h);
  await page.waitForFunction(x => decodeURIComponent(location.hash).startsWith(x.split('&')[0]), h, { timeout: 3000 }).catch(() => {});
}
/* الانتقال عبر رابط موجود في الواجهة (شريط التنقل أو قائمة ⚙ أو أزرار «الكيانات») كما ينقر المستخدم */
async function navVia(page, href, label) {
  /* T4: «الشجرة كاملة» من الخريطة تفتح «الشجرة» في «الكيانات» أو صفحة الكيان بالنطاق نفسه */
  if (href === '#map?mt=tree') {
    await navVia(page, '#map', 'الخريطة');
    await page.waitForSelector('.mp-tv [data-tv="all"]', { timeout: 6000 }).catch(() => {});
    await page.locator('.mp-tv [data-tv="all"]').click(); await page.waitForSelector('[data-gt-all]', { timeout: 6000 }).catch(() => {});
    await page.locator('[data-gt-all]').click(); await page.waitForTimeout(400);
    return;
  }
  const clicked = await page.evaluate((h) => {
    /* روابط التنقل وشريط القسم أولاً (لا صفوف الصفحة كرابط «بلا محفظة» إلى الشجرة بمجلس) */
    const all = [...document.querySelectorAll('a[href]')].filter(x => !x.closest('#app-root'));
    const a = all.find(x => x.getAttribute('href') === h) || all.find(x => x.getAttribute('href').startsWith(h + '?') || x.getAttribute('href').startsWith(h + '&'));
    if (!a) return null;
    a.click(); return a.getAttribute('href');
  }, href);
  if (!clicked) {
    /* تبويبات المساحة (اللوحة، الخطة الشاملة) تظهر داخل المساحة: ادخلها من رابط «المحفظة» في التنقل ثم انقر التبويب */
    /* S-1: صفحات القسم في شريط تبويباته؛ جرّب كل قسم في التنقل حتى يظهر الرابط */
    let again = null;
    const SEC = { '#board': 'councils', '#roadmap': 'plan' };   /* الأدوات (الخريطة والمدار والمصفوفة) روابط ⚙ في كل صفحة */
    const want = SEC[href.split('?')[0]];
    const secs = want ? [want] : await page.$$eval('a.nav-link[data-nav]', xs => xs.map(x => x.dataset.nav));
    for (const k of secs) {
      await page.evaluate(n => document.querySelector(`a.nav-link[data-nav="${n}"]`)?.click(), k);
      await page.waitForTimeout(500);
      /* الصفحات المتقدمة خلف «المتقدم» في شريط القسم */
      await page.evaluate(() => { const b = document.querySelector('#section-tabs .sec-adv[aria-pressed="false"]'); if (b) b.click(); });
      await page.waitForTimeout(200);
      again = await page.evaluate((h) => { const a = [...document.querySelectorAll('a[href]')].find(x => x.getAttribute('href') === h || x.getAttribute('href').startsWith(h + '?')); if (!a) return null; a.click(); return a.getAttribute('href'); }, href);
      if (again) break;
    }
    if (!again) { fail(`لا رابط في الواجهة إلى ${href} (${label}) — انتقلت بالرابط مباشرة`); await gotoHash(page, href); }
  }
  await page.waitForFunction(h => location.hash.startsWith(h), href, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(400);   /* رسم الصفحة بعد تغيّر الرابط (لا محدد ثابت مشترك بين الصفحات) */
  return clicked;
}
async function boardRows(page) {
  return page.$$eval('.bd-rows .bd-row', rs => rs.map(r => ({
    href: r.getAttribute('href'), loose: r.classList.contains('loose'),
    name: r.querySelector('.bd-r-name b')?.textContent.trim() || '',
    council: r.querySelector('.bd-r-name small')?.textContent.trim() || '',
    n: r.querySelector('.bd-r-health small')?.textContent.trim() || '',
    late: r.querySelector('.bd-r-late')?.lastChild?.textContent.trim() || '',
    cov: r.querySelector('.bd-r-cov')?.lastChild?.textContent.trim() || '',
    due: r.querySelector('.bd-r-due')?.lastChild?.textContent.trim() || ''
  })));
}
async function boardKpis(page) {
  return page.$$eval('.bd-kpis .bd-kpi', ks => ks.map(k => ({ v: k.querySelector('b')?.textContent.trim(), l: k.querySelector('span')?.textContent.trim(), s: k.querySelector('small')?.textContent.trim() || '' })));
}
const kpiBy = (ks, re) => ks.find(k => re.test(k.l || ''));

/* ─── السيناريوهات ─────────────────────────────────────────── */
async function s1(page) {
  console.log(`${TAG} (1) المبدّل يسرد كل المجالس، والمثبّتة مدمجة`);
  await gotoHash(page, '#board'); await page.waitForSelector('.bd-page', { timeout: 8000 });
  await openSwitcher(page);
  const councils = await page.$$eval('.ss-row.ss-council .ss-name', xs => xs.map(x => x.childNodes[x.childNodes.length - 2]?.textContent || x.textContent));
  const all = (await page.$$eval('.ss-row.ss-council', xs => xs.map(x => x.innerText))).join(' | ');
  for (const n of ['المجلس التنفيذي لمنظومة', 'مجلس بصيرة', 'مجلس رواد', 'المجلس التنفيذي - م ن ظ و م ة', 'Mahr'])
    check(all.includes(n), `المجلس «${n}» في القائمة`, short(all, 300));
  const dupCount = await page.$$eval('.ss-row.ss-council', xs => xs.filter(x => x.dataset.id === 'council_dup1' || x.dataset.id === 'council_dup2').length);
  check(dupCount === 2, 'المجلسان المكرران «المجلس» كلاهما في القائمة', `وُجد ${dupCount}`);
  check(councils.length >= 7, `سبعة مجالس على الأقل (${councils.length})`);
  const allRow = await page.locator('.ss-row.ss-all').innerText().catch(() => '');
  check(/9/.test(allRow.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))), '«كل المحافظ» يذكر 9 أعمال', short(allRow));
  check(await page.locator('.ss-pins').count() === 0, 'لا قسم مثبّتة حين لا تثبيت');
  /* ثبّت محفظة النمو: افتح منظومة ثم انقر النجمة */
  const growthStar = page.locator('.ss-row.ss-pf[data-id="pf_growth"] [data-pin]').first();
  if (!(await growthStar.count())) {
    const chev = page.locator('.ss-row.ss-council[data-id="council_manzuma"] [data-toggle]');
    if (await chev.count()) await chev.click();
  }
  const star = page.locator('.ss-row.ss-pf[data-id="pf_growth"] [data-pin]').first();
  if (!check(await star.count() > 0, 'صف «محفظة النمو» ظاهر تحت منظومة بعد التوسيع')) { await closeSwitcher(page); return; }
  await star.click();
  const pins = await page.waitForSelector('.ss-pins .ss-chip[data-id="pf_growth"]', { timeout: 3000 }).then(() => true, () => false);
  check(pins, 'رقاقة «محفظة النمو» ظهرت في المثبّتة');
  if (pins) {
    const order = await page.evaluate(() => {
      const items = [...document.querySelectorAll('.ss-list > li')];
      const p = items.findIndex(x => x.classList.contains('ss-pins'));
      const lastC = items.map(x => x.classList.contains('ss-council')).lastIndexOf(true);
      return { p, lastC, h: document.querySelector('.ss-pins')?.getBoundingClientRect().height || 0, chips: document.querySelectorAll('.ss-pins .ss-chip').length };
    });
    check(order.p > order.lastC, 'المثبّتة أسفل قائمة المجالس', JSON.stringify(order));
    check(order.h > 0 && order.h <= 64, `صف المثبّتة مدمج (${Math.round(order.h)}px ≤ 64)`);
  }
  await closeSwitcher(page);
  /* أعد الحالة: ألغِ التثبيت كي لا يؤثر على ترتيب الصفوف */
  await page.evaluate(() => { try { localStorage.removeItem('mi_pins'); } catch {} });
}

async function s2(page) {
  console.log(`${TAG} (2) «كل المحافظ» مع «الكل» = كل المجالس`);
  await gotoHash(page, '#board'); await page.waitForSelector('.bd-page', { timeout: 8000 });
  /* R6: لا رقائق مجالس في اللوحة؛ «الكل» = بلا وسم مجلس (xc) في شريط السياق */
  check(await page.locator('.bd-cchip').count() === 0, 'لا رقائق مجالس (R6)');
  check(!/[?&]xc=/.test(await hashOf(page)) && !/[?&]f_c=/.test(await hashOf(page)), '«الكل»: بلا وسم مجلس ولا f_c', await hashOf(page));
  const rows = await boardRows(page);
  const txt = rows.map(r => `${r.name}/${r.council}`).join(' | ');
  check(rows.some(r => /منظومة/.test(r.council) && !r.loose), 'صفوف منظومة ظاهرة', txt);
  check(rows.some(r => /بصيرة/.test(r.name + r.council)), 'صف بصيرة (بلا محفظة) ظاهر', txt);
  check(rows.some(r => /رواد/.test(r.name + r.council)), 'صف رواد (بلا محفظة) ظاهر', txt);
  const sumN = rows.reduce((a, r) => a + (num(r.n) || 0), 0);
  check(sumN === EXP.total, `مجموع أعمال الصفوف = ${EXP.total}`, `وُجد ${sumN}`);
  const ks = await boardKpis(page);
  const lateK = kpiBy(ks, /متأخر/);
  check(num(lateK?.v) === EXP.late, `مؤشر المتأخر = ${EXP.late}`, `وُجد ${lateK?.v}`);
  const decK = kpiBy(ks, /قرارات/);
  check(num(decK?.v) === EXP.decisions, `القرارات المنتظرة = ${EXP.decisions}`, `وُجد ${decK?.v}`);
  const pfK = kpiBy(ks, /المحافظ/);
  check(num(pfK?.s) === EXP.total, `«${EXP.total} أعمال قيد التنفيذ» في مؤشر المحافظ`, `وُجد «${pfK?.s}»`);
}

async function s3(page) {
  console.log(`${TAG} (3) اختيار منظومة من المبدّل يحصر كل الصفحات`);
  await openSwitcher(page);
  await page.locator('.ss-row.ss-council[data-id="council_manzuma"] .ss-name').click();
  /* المجلس من المبدّل يفتح صفحته؛ وأعماله برابط f_c الذي يُنقل إلى وسم المجلس xc */
  await page.waitForFunction(() => /^#council\?/.test(location.hash), null, { timeout: 4000 }).catch(() => {});
  check(/^#council\?id=council_manzuma/.test(await hashOf(page)), 'المبدّل يفتح صفحة المجلس', await hashOf(page));
  await gotoHash(page, '#orbit?f_c=council_manzuma');   /* النطاق المحفوظ للأدوات */
  await gotoHash(page, '#board?f_o=&f_c=council_manzuma');
  check(/xc=council_manzuma/.test(await hashOf(page)) && !/f_c=/.test(await hashOf(page)), 'الرابط يحوي xc=منظومة لا f_c', await hashOf(page));
  await page.waitForSelector('.bd-page', { timeout: 6000 });
  await page.waitForTimeout(300);
  check(/منظومة/.test(await chipText(page)), 'الشارة تعرض منظومة', await chipText(page));
  const rows = await boardRows(page);
  const txt = rows.map(r => `${r.name}/${r.council}/${r.n}`).join(' | ');
  check(rows.length && rows.every(r => /منظومة/.test(r.council) || /منظومة/.test(r.name)), 'كل الصفوف من منظومة', txt);
  check(!rows.some(r => /بصيرة|رواد/.test(r.name + r.council)), 'لا صفوف لبصيرة أو رواد', txt);
  check(rows.filter(r => !r.loose).length === EXP.manzuma.portfolios, `${EXP.manzuma.portfolios} محافظ لمنظومة`, txt);
  const sumN = rows.reduce((a, r) => a + (num(r.n) || 0), 0);
  check(sumN === EXP.manzuma.n, `أعمال منظومة = ${EXP.manzuma.n}`, `وُجد ${sumN}`);
  const ks = await boardKpis(page);
  check(num(kpiBy(ks, /متأخر/)?.v) === EXP.manzuma.late, `متأخر منظومة = ${EXP.manzuma.late}`, `وُجد ${kpiBy(ks, /متأخر/)?.v}`);
  check(num(kpiBy(ks, /مستحق/)?.v) === EXP.manzuma.due, `مستحق منظومة = ${EXP.manzuma.due}`, `وُجد ${kpiBy(ks, /مستحق/)?.v}`);
  check(num(kpiBy(ks, /قرارات/)?.v) === 0, 'قرارات منظومة = 0', `وُجد ${kpiBy(ks, /قرارات/)?.v}`);
  check(await page.locator('.bd-cchip').count() === 0 && /منظومة/.test(await page.locator('[data-cx-summary]').innerText().catch(() => '')), 'وسم منظومة في شريط السياق بدل الرقاقة (R6)', await page.locator('[data-cx-summary]').innerText().catch(() => ''));

  const PAGES = [['#matrix', 'المصفوفة'], ['#roadmap', 'الخطة الشاملة'], ['#orbit', 'المدار'], ['#map?mt=tree', 'الشجرة']];
  for (const [href, label] of PAGES) {
    await navVia(page, href, label);
    if (href === '#map?mt=tree') await waitText(page, 'الشجرة');
    /* الأعمال قد تكون مطوية؛ نبحث في النص ثم في عناوين العناصر وروابطها */
    const t = await page.evaluate(() => {
      const r = document.getElementById('app-root');
      return (r?.innerText || '') + ' ' + [...(r?.querySelectorAll('[title],[aria-label],a[href]') || [])].map(x => (x.getAttribute('title') || '') + ' ' + (x.getAttribute('aria-label') || '')).join(' ');
    });
    const hasM = /منظومة|التأسيس|النمو/.test(t);
    const leak = [...BASIRA_ITEMS, ...ROWAD_ITEMS, 'مفهوم بصيرة', 'مفهوم رواد', 'مجلس بصيرة', 'مجلس رواد'].filter(x => t.includes(x));
    check(hasM, `${label}: تعرض عناصر منظومة`, short(t));
    check(!leak.length, `${label}: لا تعرض بصيرة ولا رواد`, `ظهر: ${leak.join('، ')} · الرابط ${await hashOf(page)}`);
    check(/منظومة/.test(await chipText(page)), `${label}: الشارة ما زالت منظومة`, `«${await chipText(page)}» · الرابط ${await hashOf(page)}`);
  }
}

async function s4(page) {
  console.log(`${TAG} (4) «كل المحافظ» في المبدّل يعيد الكل`);
  await openSwitcher(page);
  await page.locator('.ss-row.ss-all').click();
  await page.waitForSelector('[data-portfolio-list]', { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(400);
  check(/^#councils\?gv=pf/.test(await hashOf(page)) && await page.locator('[data-pf]').count() >= EXP.manzuma.portfolios, '«كل المحافظ» تفتح قائمتها كلها', await hashOf(page));
  await page.evaluate(() => { document.querySelector('[data-cx-clear]')?.click(); }); await page.waitForTimeout(500);
  await gotoHash(page, '#board'); await page.waitForSelector('.bd-page', { timeout: 6000 });
  check(!/f_c=/.test(await hashOf(page)), 'الرابط بلا f_c', await hashOf(page));
  check(/منظومة قيمة/.test(await chipText(page)) && !/فلتر الصفحة/.test(await chipText(page)), 'الشارة «كل المحافظ»', await chipText(page));
  const rows = await boardRows(page);
  check(rows.some(r => /بصيرة/.test(r.name + r.council)), 'بصيرة ظاهرة من جديد في اللوحة', rows.map(r => r.name).join(' | '));
  check(rows.reduce((a, r) => a + (num(r.n) || 0), 0) === EXP.total, `مجموع الأعمال عاد ${EXP.total}`);
  /* والصفحات الأخرى عادت للكل أيضاً (لا نطاق محفوظ يعود) */
  await navVia(page, '#map?mt=tree', 'الشجرة');
  await waitText(page, 'الشجرة');
  const t = await rootText(page);
  check(/بصيرة/.test(t), 'الشجرة: بصيرة ظاهرة بعد العودة للكل', `الرابط ${await hashOf(page)} · ${short(t)}`);
  check(/منظومة قيمة/.test(await chipText(page)) && !/فلتر الصفحة/.test(await chipText(page)), 'الشجرة: الشارة «كل المحافظ»', await chipText(page));
}

async function s5(page) {
  console.log(`${TAG} (5) بيت المحفظة يطابق صفّها في اللوحة`);
  await gotoHash(page, '#board'); await page.waitForSelector('.bd-rows .bd-row', { timeout: 6000 });
  const row = (await boardRows(page)).find(r => r.href === '#portfolio?pf=pf_growth');
  if (!check(row, 'صف «محفظة النمو» في اللوحة', JSON.stringify((await boardRows(page)).map(r => r.href)) + ' ' + await hashOf(page))) return;
  check(num(row.n) === EXP.growth.n && num(row.late) === EXP.growth.late && num(row.due) === EXP.growth.due,
    `صف النمو: أعمال ${EXP.growth.n}، متأخر ${EXP.growth.late}، مستحق ${EXP.growth.due}`, JSON.stringify(row));
  await page.locator('.bd-row[href="#portfolio?pf=pf_growth"]').click();
  const okHome = await page.waitForSelector('.ph-kpis .ph-kpi', { timeout: 6000 }).then(() => true, () => false);
  if (!check(okHome, 'بيت المحفظة فُتح')) return;
  const ks = await page.$$eval('.ph-kpis .ph-kpi', xs => xs.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
  const val = (re) => { const k = ks.find(x => re.test(x)); if (!k) return null; return k.replace(re, '').trim(); };
  const vLate = val(/متأخر/), vCov = val(/تغطية الخطط/), vDue = val(/مستحق خلال[^\d٠-٩]*\d*\s*(يوماً|يوم)?/), vAct = val(/أعمال نشطة/);
  check(num(vAct) === num(row.n), `أعمال نشطة = صف اللوحة (${row.n})`, `البيت «${vAct}»`);
  check(num(vLate) === num(row.late), `المتأخر = صف اللوحة (${row.late})`, `البيت «${vLate}»`);
  const covNorm = (s) => (s && /—/.test(s) ? '—' : num(s));
  check(covNorm(vCov) === covNorm(row.cov), `التغطية = صف اللوحة (${row.cov})`, `البيت «${vCov}»`);
  check(num(vDue) === num(row.due), `المستحق = صف اللوحة (${row.due})`, `البيت «${vDue}» · ${ks.join(' / ')}`);
}

async function s6(page) {
  console.log(`${TAG} (6) البحث عن مشروع بصيرة في المبدّل`);
  await gotoHash(page, '#board'); await page.waitForSelector('.bd-page', { timeout: 6000 });
  await openSwitcher(page);
  await page.locator('.ss-input').fill('بصيرة للرصد');
  const found = await page.waitForSelector('.ss-row.ss-proj[data-id="p_b1"]', { timeout: 3000 }).then(() => true, () => false);
  if (!check(found, 'المشروع ظهر في نتائج البحث', short(await page.locator('.ss-list').innerText().catch(() => '')))) { await closeSwitcher(page); return; }
  await page.locator('.ss-row.ss-proj[data-id="p_b1"]').click();
  await page.waitForFunction(() => /#item\?id=p_b1/.test(location.hash), null, { timeout: 4000 }).catch(() => {});
  check(/#item\?id=p_b1/.test(await hashOf(page)), 'فُتح #item للمشروع', await hashOf(page));
  const bc = await page.waitForSelector('nav.it-path', { timeout: 5000 }).then(() => page.locator('nav.it-path').innerText(), () => '');
  check(/بصيرة/.test(bc), 'مسار الموقع يذكر بصيرة', short(bc));
  check(/الكيانات/.test(bc) && /مفهوم بصيرة/.test(bc), 'S3: المسار الموحّد يبدأ بـ«الكيانات» ويذكر المفهوم', short(bc));
}

/* ─── ٧) فلاتر الصفحات في الرابط: رابط عميق، والرجوع/التقدّم، وترحيل حالة الجلسة القديمة مرة واحدة ─── */
const FLT_PAGES = [
  { key: 'councils', hash: '#councils?gv=councils&f_o=' },
  { key: 'tasks', hash: '#tasks' },
  { key: 'portfolio-home', hash: '#portfolio?pf=pf_growth' },
  { key: 'orbit', hash: '#orbit' }
];
async function searchValue(page) {
  /* على الجوال قد يكون شريط المدار مطوياً: القيمة تُقرأ وإن لم يظهر */
  return page.waitForSelector('.fp input[data-q]', { state: 'attached', timeout: 5000 }).then(() => page.locator('.fp input[data-q]').first().inputValue(), () => null);
}
async function s7(page) {
  console.log(`${TAG} ٧) فلاتر الصفحات في الرابط`);
  for (const pg of FLT_PAGES) {
    const sep = pg.hash.includes('?') ? '&' : '?';
    const q = 'بصيرة';
    /* رابط عميق */
    await gotoHash(page, `${pg.hash}${sep}fq=${encodeURIComponent(q)}`);
    await page.waitForTimeout(300);
    check(await searchValue(page) === q, `${pg.key}: الرابط العميق يملأ البحث`, String(await searchValue(page)));
    /* التنقل بعيداً ثم الرجوع والتقدّم */
    await gotoHash(page, '#board');
    await page.waitForTimeout(300);
    await page.goBack();
    await page.waitForFunction(() => location.hash.includes('fq='), null, { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(300);
    check(await searchValue(page) === q && (await hashOf(page)).includes('fq=' + q), `${pg.key}: الرجوع يستعيد الفلتر من الرابط`, await hashOf(page));
    await page.goForward();
    await page.waitForFunction(() => location.hash.startsWith('#board'), null, { timeout: 4000 }).catch(() => {});
    check((await hashOf(page)).startsWith('#board'), `${pg.key}: التقدّم يعود إلى اللوحة`, await hashOf(page));
    /* تعديل الفلتر في الصفحة يُكتب في الرابط */
    await gotoHash(page, pg.hash);
    await page.waitForTimeout(300);
    check(await searchValue(page) === '', `${pg.key}: رابط بلا فلتر = بلا فلتر`, String(await searchValue(page)));
    const inp = page.locator('.fp input[data-q]').first();
    if (!(await inp.isVisible()) && await page.locator('#ob-ftoggle').count()) await page.locator('#ob-ftoggle').click();
    await inp.fill('رواد');
    await page.waitForFunction(() => decodeURIComponent(location.hash).includes('fq=رواد'), null, { timeout: 4000 }).catch(() => {});
    check((await hashOf(page)).includes('fq=رواد'), `${pg.key}: الكتابة في البحث تُحفظ في الرابط`, await hashOf(page));
    /* ترحيل الحالة القديمة: تُطبَّق مرة ثم تُمسح */
    await gotoHash(page, '#board');
    await page.evaluate(k => sessionStorage.setItem('flt_' + k, JSON.stringify({ q: 'قديم', sets: {}, flags: {} })), pg.key);
    await gotoHash(page, pg.hash);
    await page.waitForTimeout(400);
    const left = await page.evaluate(k => sessionStorage.getItem('flt_' + k), pg.key);
    check(await searchValue(page) === 'قديم' && (await hashOf(page)).includes('fq=قديم') && left === null,
      `${pg.key}: الحالة القديمة تُرحَّل إلى الرابط مرة ثم تُمسح`, `${await hashOf(page)} · ${left}`);
  }
  await gotoHash(page, '#board');
}

/* ─── ٨) N6 وX9: «مسح الفلاتر» يُبقي النطاق، و«حفظ كعرض» ثم إعادة التحميل ثم الفتح يعيد الرابط نفسه ─── */
async function s8(page) {
  console.log(`${TAG} ٨) العروض المحفوظة ومسح الفلاتر`);
  const SRC = '#tree?mode=big&f_c=council_manzuma&f_k=project&q=منظومة';
  await gotoHash(page, SRC);
  await page.waitForSelector('[data-gt-filter] .fp [data-g="__views"]', { timeout: 6000 });
  const saved = await page.evaluate(() => location.hash);
  /* T4: «الشجرة» صفحة بشريط سياق: النوع وسم (xt) فيه، والمجلس في لوحتها فلتر معلن لا نطاق؛ «مسح الفلاتر» يزيل ما في لوحتها ويُبقي المستوى والسياق */
  const clr = page.locator('[data-gt-filter] .fp [data-clear]').first();
  if (check(await clr.count(), 'زر «مسح الفلاتر» ظاهر')) {
    await clr.click();
    await page.waitForFunction(() => !/[?&]q=/.test(location.hash), null, { timeout: 4000 }).catch(() => {});
    const h = await hashOf(page);
    check(!/f_c=c/.test(h) && !/[?&]q=/.test(h) && /xt=project/.test(h) && /gv=tree|tab=tree/.test(h), '«مسح الفلاتر» يمسح لوحة الشجرة ويُبقي السياق والمستوى', h);
  }
  await gotoHash(page, SRC);
  await page.waitForSelector('[data-gt-filter] .fp [data-g="__views"]', { timeout: 6000 });
  await page.locator('[data-gt-filter] .fp [data-g="__views"]').first().click();
  const name = page.locator('[data-pop="__views"]:not([hidden]) [data-vname]');
  await name.fill('مشاريع منظومة');
  await page.locator('[data-pop="__views"]:not([hidden]) [data-vsave] button[type=submit]').click();
  await page.waitForTimeout(200);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('mi_saved_views') || '[]'));
  check(stored.length === 1 && stored[0].hash === saved, 'حُفظ العرض بالرابط الحالي', JSON.stringify(stored));
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'لا تمرير أفقي مع نافذة العروض');
  await page.keyboard.press('Escape');
  /* مخزَّن خبيث بجانبه: يُتجاهل */
  await page.evaluate(() => {
    const l = JSON.parse(localStorage.getItem('mi_saved_views'));
    l.push({ id: 'evil1', name: 'خبيث', hash: 'javascript:alert(1)' }, { id: 'evil2', name: 'خارجي', hash: 'https://evil.example/#tree' });
    localStorage.setItem('mi_saved_views', JSON.stringify(l));
  });
  /* إعادة التحميل على صفحة أخرى ثم الفتح من القائمة */
  await gotoHash(page, '#tree?mode=big');
  await page.reload();
  await page.waitForSelector('[data-gt-filter] .fp [data-g="__views"]', { timeout: 10000 });
  await page.locator('[data-gt-filter] .fp [data-g="__views"]').first().click();
  await page.waitForTimeout(400);
  const rows = await page.locator('[data-pop="__views"]:not([hidden]) .fp-vitem').allInnerTexts();
  check(rows.length === 1 && /مشاريع منظومة/.test(rows[0]), 'القائمة تعرض العرض السليم فقط', rows.join(' | '));
  await page.locator('[data-pop="__views"]:not([hidden]) [data-act="open"]').first().click();
  await page.waitForFunction(x => location.hash === x, saved, { timeout: 4000 }).catch(() => {});
  check(await page.evaluate(() => location.hash) === saved, 'الفتح من القائمة يعيد الرابط نفسه تماماً', await hashOf(page));
  /* إعادة التسمية */
  await page.locator('[data-gt-filter] .fp [data-g="__views"]').first().click();
  await page.locator('[data-pop="__views"]:not([hidden]) [data-act="ren"]').first().click();
  await page.locator('[data-pop="__views"]:not([hidden]) [data-vren] input').fill('منظومة: المشاريع');
  await page.locator('[data-pop="__views"]:not([hidden]) [data-vren] button').click();
  await page.waitForTimeout(150);
  const n2 = await page.evaluate(() => JSON.parse(localStorage.getItem('mi_saved_views'))[0]?.name);
  check(n2 === 'منظومة: المشاريع', 'إعادة التسمية تُحفظ', String(n2));
  await page.keyboard.press('Escape');
  /* Ctrl+K: اسم العرض يفتحه بالرابط نفسه، ولا يظهر الخبيث */
  await gotoHash(page, '#board');
  await page.waitForSelector('.bd-page', { timeout: 6000 });
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.cmdk-input', { state: 'visible', timeout: 3000 });
  const listTxt = await page.locator('.cmdk-list').innerText();
  check(/العروض المحفوظة/.test(listTxt) && /منظومة: المشاريع/.test(listTxt) && !/خبيث|خارجي/.test(listTxt), 'لوحة الأوامر تعرض العروض المحفوظة السليمة', short(listTxt));
  await page.locator('.cmdk-input').fill('منظومة: المش');
  await page.keyboard.press('Enter');
  await page.waitForFunction(x => location.hash === x, saved, { timeout: 4000 }).catch(() => {});
  check(await page.evaluate(() => location.hash) === saved, 'Ctrl+K ثم اسم العرض يفتحه بالرابط نفسه', await hashOf(page));
  /* الحذف ثم التراجع */
  await page.waitForSelector('.fp [data-g="__views"]', { timeout: 6000 });
  await page.locator('.fp [data-g="__views"]').first().click();
  await page.locator('[data-pop="__views"]:not([hidden]) [data-act="del"]').first().click();
  await page.waitForTimeout(150);
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('mi_saved_views')).length) === 0, 'الحذف يزيل العرض');
  await page.keyboard.press('Escape');
  await page.evaluate(() => localStorage.removeItem('mi_saved_views'));
  await gotoHash(page, '#board');
}

/* ─── التشغيل ──────────────────────────────────────────────── */

/* U1: مصدر واحد للنطاق — الشارة صادقة في كل الصفحات، المجالس المتعددة، ✕ يصعد مستوى، والحفظ بعد إعادة الفتح */
async function s9(page) {
  console.log(`${TAG} ٩) النطاق الموحّد (U1)`);
  await gotoHash(page, '#board?f_c=');
  await openSwitcher(page);
  await page.locator('.ss-row.ss-council[data-id="council_basira"]').first().click();
  await page.waitForTimeout(700);
  check(/^#council\?id=council_basira/.test(await hashOf(page)) && /بصيرة/.test(await rootText(page)), 'المجلس من المبدّل يفتح صفحته', await hashOf(page));
  await gotoHash(page, '#orbit?f_c=council_basira');
  check(/بصيرة/.test(await chipText(page)), 'رابط المجلس على أداة يضبط الشارة', await chipText(page));
  for (const h of ['#tasks', '#relations', '#workshops', '#today']) {
    await gotoHash(page, h);
    check(/بصيرة/.test(await chipText(page)), `الشارة صادقة في ${h}`, await chipText(page));
  }
  await gotoHash(page, '#councils?gv=councils&f_o=&fq=&f_c=council_basira,');
  await page.waitForSelector('.cc-card', { timeout: 8000 }).catch(() => {});
  check(await page.locator('.cc-card').count() === 1 && await page.locator('.cc-card[data-cc="council_basira"] [data-cc-seats]').count() === 1, '«كل المجالس» بمجلس النطاق: بطاقته ومقاعده وحدها', String(await page.locator('.cc-card').count()));
  check(/بصيرة/.test(await chipText(page)), 'والشارة تسمّي المجلس', await chipText(page));
  await gotoHash(page, '#councils?gv=councils&f_o=');
  await page.waitForSelector('.cc-card', { timeout: 8000 }).catch(() => {});
  check(await page.locator('.cc-card').count() >= 7, 'والتبويب يفتح كل المجالس (لا يحصرها النطاق المحفوظ)', String(await page.locator('.cc-card').count()));
  await gotoHash(page, '#tasks?f_c=council_manzuma,council_basira');
  check(/مجلسان/.test(await chipText(page)), 'عدة مجالس ← «مجلسان» لا «كل المحافظ»', await chipText(page));
  await gotoHash(page, '#board?f_c=council_basira');
  check(await page.locator('[data-scope-x]').isVisible(), 'زر ✕ ظاهر حين يُحصر النطاق');
  await page.locator('[data-scope-x]').click();
  await page.waitForTimeout(700);
  check(/منظومة قيمة/.test(await chipText(page)) && !/فلتر الصفحة/.test(await chipText(page)), '✕ يصعد إلى «الكل»', await chipText(page));
  check(!(await page.locator('[data-scope-x]').isVisible()), '✕ يختفي في «الكل»');
  await gotoHash(page, '#board?f_c=council_rowad');
  await page.goto(`${base}/index.html#today`);
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForTimeout(500);
  check(/رواد/.test(await chipText(page)), 'النطاق يُستعاد بعد إعادة فتح المنصة', await chipText(page));
  await gotoHash(page, '#board?f_c=');
  check(/منظومة قيمة/.test(await chipText(page)) && !/فلتر الصفحة/.test(await chipText(page)), 'حقل فارغ صريح يعيد «الكل»');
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
        localStorage.setItem('wb_nav_mode', 'ops');   /* Q2: الفحص يتنقل عبر كل التبويبات (وضع «التشغيل») */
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
    for (const s of [s1, s2, s3, s4, s5, s6, s7, s8, s9]) {
      try { await s(page); } catch (e) { fail(`${s.name}: استثناء ${short(e.message, 300)}`); await closeSwitcher(page).catch(() => {}); }
    }
    if (errs.length) fail(`أخطاء JavaScript: ${short(errs.join(' | '), 400)}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص النطاق (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص النطاق سليم.');
