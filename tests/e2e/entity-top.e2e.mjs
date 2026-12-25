/**
 * tests/e2e/entity-top.e2e.mjs (T4 ب) «الكيان في الأعلى»: «الكيانات» بأزرارها الخمسة وصفحة الكيان بتبويباتها الخمسة
 *  (أ) العرض: خمسة تبويبات، لا تمرير أفقي على 1280 و390 و360 في الوضعين، النوع سطر واحد، والقيادة بلا أفعال.
 *  (ب) التنقل: كل الكيانات دائماً ولو كان كيان محفوظاً، كل المحافظ بضغطتين، الزر باقٍ بعد التحميل، المبدّل يحفظ التبويب،
 *      المسار يبدأ بـ«الكيانات» ويُفتح، والاسم الملتصق على الهاتف، و«بلا كيان» آخراً ومعه «انقل إلى كيان…».
 *  (ج) الأرقام: كل رقم (ومنه «قرارات» وخلايا الشبكة) يفتح قائمة بعدده في الوضعين، والرجوع يعيد إلى مكانه،
 *      والمتأخر واحد في الكيانات وصفحة الكيان والملخص و«كل المحافظ» و«الأعمال»، للربع ولفترة أخرى بوسم؛ والمرتبط 🔗 لا يغيّر عدداً.
 *  (د) المسارات القديمة: قفزة واحدة، والرجوع لا يعود إلى القديم.
 *  (هـ) الصلاحيات: بلا «المحافظ» لا تبويب ميت ولا صفر زائف ولا نص محفظة؛ وبلا الاثنتين الاسم والمقاعد وحدها؛ والمقيَّد يرى مجالسه.
 *   node tests/e2e/entity-top.e2e.mjs        ET_PART=view|nav|num|old|acc يشغّل قسماً وحده
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { oneSourceSeed } from '../fixtures/one-source-seed.mjs';
import { REDIRECTS } from '../../js/route-redirects.js';

const ROOT = normalize(join(import.meta.dirname, '..', '..'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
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

/* أطول الحالات: اسم مجلس طويل، ومتطلب متأخر ناقص، وعمل متأخر ومرتبط، ومجلس بلا كيان، وقرارات أكثر من حدّ «القيادة» */
const DECISIONS = 9;
function seed() {
  const T = new Date().toISOString().slice(0, 10), F = oneSourceSeed(T);
  F.councils.push({ id: 'x_long', name_ar: 'مجلس التحول الرقمي والشراكات الدولية', org_id: 'org_c', kind: 'exec', seat_count: 12, is_active: true, status: 'active', sort_order: 90 },
    { id: 'x_free', name_ar: 'مجلس المبادرات', org_id: null, kind: 'exec', is_active: true, status: 'active', sort_order: 91 });
  F.individuals = [{ id: 'i1', name_ar: 'خالد', affiliation: 'internal' }];
  F.council_seats = F.councils.map((c, i) => ({ id: 's' + i, council_id: c.id, seat_no: 1, individual_id: 'i1', status: 'confirmed' }));
  F.council_reqs = F.councils.flatMap((c, i) => [{ id: 'ra' + i, council_id: c.id, title: 'اعتماد الميثاق واللائحة الداخلية وسياسة تعارض المصالح', status: 'pending', due_on: i % 2 ? '2020-01-01' : null, sort_order: 1 }, { id: 'rb' + i, council_id: c.id, title: 'أمين السر', status: 'done', sort_order: 2 }]);
  F.projects.filter(p => /_(ok|risk)$/.test(p.id)).slice(0, DECISIONS).forEach((p, i) => { p.orbit_decision = 'اعتماد ' + (i + 1); });
  return F;
}
/* براند أساسه «منظومة» ومرتبط بـ«الأهلية»، وأعماله في ثلاثة كيانات (CMO ليس من كياناته) ومجلس بلا كيان */
function withBrand(F) {
  F.brands.push({ id: 'br_two', name: 'براند مشترك', org_id: 'org_m', is_active: true });
  F.brand_orgs = [{ id: 'bo2', brand_id: 'br_two', org_id: 'org_a', relation_kind: null }];
  for (const t of ['products', 'projects']) for (const w of F[t]) if (/^w_(m_exec_ok|m_exec_late|m_trustees_ok|a_exec_risk|c_exec_ok)$/.test(w.id)) w.brand_id = 'br_two';
  return F;
}
let bad = 0, TAG = '';
const failed = [];
const check = (c, m, d = '') => { if (!c) { bad++; failed.push(`${TAG} ${m}`); } console.log(`  ${c ? '✓' : '✗'} ${m}${c || d === '' ? '' : ' — ' + d}`); return !!c; };
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const TABS = ['#councils?f_o=', '#councils?gv=councils&f_o=', '#councils?gv=councils&cv=reqs&f_o=', '#councils?gv=pf&f_o=', '#councils?gv=brands&f_o=', '#councils?gv=tree&f_o='];
const orgTabs = (o) => ['', '&tab=councils', '&tab=portfolios', '&tab=portfolios&by=council', '&tab=brands', '&tab=tree'].map(q => `#org?o=${o}&f_o=${o}${q}`);
const MAIN = 'today,overview,councils,resources,plan';

async function open({ width = 1280, mode = 'ops', access = null, finance = null, brand = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, locale: 'ar', serviceWorkers: 'block' });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(([f, m, a, fin]) => {
    if (sessionStorage.getItem('s')) return;
    localStorage.clear(); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('wb_nav_mode', m); localStorage.setItem('mi_welcome_done', '1');
    if (a) localStorage.setItem('mw-local-access', JSON.stringify(a));
    if (fin !== null) localStorage.setItem('mw-local-finance', fin);
    sessionStorage.setItem('s', '1');
  }, [brand ? withBrand(seed()) : seed(), mode, access, finance]);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(base + '/' + TABS[0]); await page.waitForSelector('.cn-page', { timeout: 20000 }); await page.waitForTimeout(500);
  const go = async (h, sel = '#app-root > *') => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(150); await page.waitForSelector(sel, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(450); };
  const hash = () => page.evaluate(() => decodeURIComponent(location.hash));
  const count = (sel) => page.locator(sel).count();
  const text = (sel = '#app-root') => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' ').trim(), sel);
  const num = (sel, k = 'n') => page.evaluate(([s, k]) => { const e = document.querySelector(s); return e ? Number(e.dataset[k]) : null; }, [sel, k]);
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const done = async () => { check(!errs.length, 'لا أخطاء JavaScript', errs.slice(0, 2).join(' | ')); await ctx.close(); };
  return { page, go, hash, count, text, num, over, done };
}

/* (أ) العرض */
async function view(width, mode) {
  TAG = `[عرض ${width} ${mode}]`; console.log(TAG);
  const { page, go, count, over, done } = await open({ width, mode });
  check(await page.$$eval('.main-nav .nav-link[data-nav]', xs => xs.filter(x => !x.hidden).map(x => x.dataset.nav).join(',')) === MAIN, 'خمسة تبويبات');
  for (const h of [...TABS, ...orgTabs('org_m')]) { await go(h); const o = await over(); check(o <= 0, `${h}: لا تمرير أفقي`, String(o)); }

  await go(TABS[0], '[data-entity]');
  const labels = await page.$$eval('.eb-ct', xs => xs.filter(x => { const t = x.firstChild, r = document.createRange(); r.selectNodeContents(t); return r.getClientRects().length > 1; }).map(x => x.innerText));
  check(!labels.length, 'نوع المجلس سطر واحد', labels.join('، '));
  const spill = await page.$$eval('.eb-c, .eb-p', xs => xs.filter(x => { const c = x.closest('.eb-row').getBoundingClientRect(); return [...x.children].some(k => { const r = k.getBoundingClientRect(); return r.width && (r.left < c.left - 1 || r.right > c.right + 1); }); }).length);
  check(!spill, 'لا حقيقة خارج بطاقتها', String(spill));
  check(await count('.eb-row [data-kpi-basis], .cn-head [data-kpi-basis]') === 0, 'حاشية المجموع في الشرح وحده');
  const ids = await page.$$eval('[data-entity]', xs => xs.map(x => x.dataset.entity));
  check(ids.at(-1) === '_no_org' && ids.length === 5, '«بلا كيان» آخر الصفوف', ids.join());
  check(await count('[data-entity="_no_org"] a[data-eg-move][href="#build?at=setup"]') === (mode === 'ops' ? 1 : 0), mode === 'ops' ? '«انقل إلى كيان…» للمالك' : 'والقيادة بلا نقل');

  if (mode === 'lead') {
    for (const h of [...TABS, ...orgTabs('org_m')]) {
      await go(h);
      check(await count('#app-root :is([data-new-entity], [data-add-council], [data-eg-move], #cn-add, .cl [data-edit], .cl [data-sheet], [data-cc-request], [data-brand-pick], #og-task-add)') === 0, `${h}: القيادة بلا أفعال تعديل`);
    }
    await page.locator(width < 420 ? '#btn-account' : '#btn-tools').first().click(); await page.waitForTimeout(250);
    const seen = await page.$$eval('[data-optool], [data-acct-tool]', xs => xs.filter(x => x.getClientRects().length).map(x => x.dataset.optool || x.dataset.acctTool));
    check(['structure', 'map'].every(k => seen.includes(k)), 'الهيكل والخريطة في ⚙ (وعلى الهاتف في قائمة الحساب)', seen.join());
    await page.keyboard.press('Escape');
  }
  await done();
}

/* (ب) التنقل */
async function nav(width, mode) {
  TAG = `[تنقل ${width} ${mode}]`; console.log(TAG);
  const { page, go, hash, count, text, num, done } = await open({ width, mode });
  /* كيان محفوظ لا يحصر «الكيانات» */
  await go('#org?o=org_c&f_o=org_c', '[data-org-name]');
  await go('#today');
  await page.locator('.main-nav [data-nav="councils"]').click(); await page.waitForSelector('[data-entity]'); await page.waitForTimeout(300);
  check(await count('[data-entity]') === 5, 'التبويب يفتح كل الكيانات ولو كان كيان محفوظاً', await hash());
  /* ضغطتان من «اليوم» إلى كل المجالس وكل المحافظ، والزر باقٍ بعد التحميل */
  for (const [tab, sel] of [['councils', '.cc-card'], ['pf', '[data-pf]'], ['brands', '[data-brand]'], ['tree', '[data-tree] [data-gt]']]) {
    await go('#today');
    await page.locator('.main-nav [data-nav="councils"]').click(); await page.waitForSelector('#section-tabs [data-tab]'); await page.waitForTimeout(250);
    await page.locator(`#section-tabs a[data-tab="${tab}"]`).click(); await page.waitForSelector(sel, { timeout: 8000 }).catch(() => {});
    const n = await count(sel);
    await page.reload(); await page.waitForSelector(sel, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(400);
    check(n > 0 && await count(sel) === n && await count(`#section-tabs a.on[data-tab="${tab}"]`) === 1, `${tab}: بضغطتين، وباقٍ بعد التحميل (${n})`, await hash());
  }
  /* صفحة الكيان: الاسم، والمبدّل يحفظ التبويب، والتبويبات الخمسة ظاهرة (خامسها «الشجرة») مع كل منظور */
  await go('#org?o=org_m&f_o=org_m&tab=councils', '.og-tabs');
  check(await count('h1[data-org-name], h1 [data-org-name]') === 1 && /منظومة/.test(await text('[data-org-name]')), 'اسم الكيان عنوان الصفحة');
  await page.selectOption('[data-org-switch]', 'org_a'); await page.waitForTimeout(700);
  check(/o=org_a/.test(await hash()) && /tab=councils/.test(await hash()) && /الأهلية/.test(await text('[data-org-name]')), 'المبدّل يغيّر الكيان ويبقي التبويب', await hash());
  for (const look of ['orbit', 'tree', 'network', 'tasks']) {
    await go(`#org?o=org_m&f_o=org_m&look=${look}`, '.og-page .vs');
    check(await page.locator('[data-org-name]').isVisible() && await page.locator('[data-org-switch]').isVisible() && await count('[data-og-tabs] a[data-tab]') === 5 && await count('.og-page .vs') === 1, `منظور ${look}: الاسم والمبدّل والتبويبات باقية`);
  }
  /* المسار يبدأ بـ«الكيانات» وكل ما قبل الأخير يُفتح */
  for (const h of ['#org?o=org_m&f_o=org_m', '#org?o=org_m&f_o=org_m&tab=portfolios', '#council?id=c_m_exec', '#portfolio?pf=pf_m_exec', '#brands?b=br_ahl', '#item?id=w_m_exec_ok', '#board?f_o=org_m', '#structure?fh=late&f_o=org_m&bk=org', '#councils?gv=tree&f_o=org_m', '#map?f_o=']) {
    await go(h);
    const cr = await page.$$eval('[data-crumbs]', ns => ns.filter(n => n.getClientRects().length).map(n => [...n.querySelectorAll('li')].map(li => ({ t: li.innerText.replace(/[›\s]+/g, ' ').trim(), a: li.querySelector('a')?.getAttribute('href') || '', here: li.hasAttribute('aria-current') }))));
    const c = cr[0] || [];
    check(cr.length === 1 && /الكيانات/.test(c[0]?.t || '') && /^#councils\?/.test(c[0].a) && c.slice(1).every(x => x.a || x.here || x === c.at(-1)), `${h}: مسار واحد يبدأ بـ«الكيانات» وأجزاؤه تُفتح`, JSON.stringify(cr).slice(0, 300));
    const cut = await page.$$eval('[data-crumbs]', ns => ns.filter(n => n.getClientRects().length).flatMap(n => [...n.querySelectorAll('li[data-cr]')]).filter(li => { const r = li.getBoundingClientRect(); return r.width < 20 || r.left < 0 || r.right > innerWidth; }).map(li => li.textContent.trim()));
    check(!cut.length, `${h}: كل حلقات المسار ظاهرة داخل الشاشة`, cut.join('، '));
  }
  await go('#item?id=w_m_exec_ok');
  await page.locator('[data-crumbs] li a').first().click(); await page.waitForTimeout(500);
  check(await count('[data-entity]') === 5, 'وأوله يعيد كل الكيانات');
  /* نطاق المحفظة يبقى في الأدوات */
  if (mode === 'ops' && width === 1280) {
    await go('#portfolio?pf=pf_m_exec');
    const hrefs = await page.$$eval('#tools-pop [data-optool]', xs => Object.fromEntries(xs.map(a => [a.dataset.optool, a.getAttribute('href')])));
    check(['structure', 'map'].every(k => /pf_m_exec/.test(decodeURIComponent(hrefs[k] || ''))), 'من محفظة: الهيكل والخريطة على المحفظة نفسها', JSON.stringify(hrefs).slice(0, 300));
  }
  /* الفترة والوسوم على الصفحتين؛ وما خارج الفترة خافت لا مفقود */
  for (const h of ['#councils?f_o=', '#org?o=org_m&f_o=org_m']) { await go(h); check(await page.evaluate(() => { const b = document.getElementById('ctx-bar'); return !!b && !b.hidden && b.getClientRects().length > 0; }), `${h}: شريط الفترة والوسوم`); }
  await go('#org?o=org_m&f_o=org_m&tab=portfolios&per=');
  const all = await count('[data-pf] [data-work]:not(.linked)');
  await go('#org?o=org_m&f_o=org_m&tab=portfolios&per=y2031');
  check(await count('[data-pf] [data-work]:not(.linked)') === all && await count('[data-pf] [data-work].dim') > 0, 'أعمال خارج الفترة خافتة باقية', `${await count('[data-pf] [data-work]:not(.linked)')} / ${all}`);
  await go('#councils?f_o=&per=');
  /* الهاتف: الاسم الملتصق */
  if (width < 640) {
    await go('#council?id=c_m_exec');
    check(/منظومة/.test(await text('#entity-bar')) && await page.locator('#entity-bar').isVisible(), 'الاسم الملتصق في صفحة المجلس');
    await go('#org?o=org_m&f_o=org_m&tab=councils');
    check(!(await page.locator('#entity-bar').isVisible()) || (await page.evaluate(() => document.getElementById('entity-bar').dataset.over)) === 'off', 'وفي صفحة الكيان لا يتكرر الاسم أعلاها');
    await page.evaluate(() => window.scrollTo(0, 1200)); await page.waitForTimeout(400);
    const y = await page.evaluate(() => { const b = document.getElementById('entity-bar'), r = b.getBoundingClientRect(); return { on: b.dataset.over, top: Math.round(r.top) }; });
    check(y.on === 'on' && y.top >= 0 && y.top < 120, 'ويلتصق بعد النزول', JSON.stringify(y));
  }
  await done();
}

/* قائمة الرقم: صفوفها، في الوضعين (القيادة تفتح الدرج بالنقر، والرابط نفسه قائمة) */
const LIST = '[data-pulse-row]';
async function numbers(mode) {
  TAG = `[أرقام ${mode}]`; console.log(TAG);
  const { page, go, hash, count, num, done } = await open({ mode });
  const bk = async (h, sel) => { await page.goBack(); await page.waitForSelector(sel, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(350); return (await hash()).split('?')[0] === h.split('?')[0]; };
  const head = await page.$$eval('.cn-num', xs => Object.fromEntries(xs.map(x => [x.dataset.one, { n: Number(x.dataset.n), h: x.querySelector('a')?.getAttribute('href') }])));
  check(['works', 'late', 'at_risk', 'decisions'].every(k => head[k]?.n > 0) && head.decisions.n >= DECISIONS, 'أربعة أرقام في رأس الصفحة', JSON.stringify(head));
  const rowsOf = { works: '[data-wt-row], [data-work]', late: LIST, at_risk: LIST, decisions: '[data-td-decision], [data-td-plan-dec]' };
  for (const [k, x] of Object.entries(head)) {
    await go(TABS[0], '[data-entity]');
    await page.locator(`.cn-num[data-one="${k}"] a`).click(); await page.waitForTimeout(700);
    const n = k === 'works' ? (mode === 'ops' ? await count('[data-wt-row]') : await num('[data-one-works]', 'oneWorks')) : await count(rowsOf[k]);
    check(n === x.n, `الرأس «${k}» ${x.n} = قائمته`, `${n} ${await hash()}`);
    check(await bk(TABS[0], '[data-entity]') && await count('[data-entity]') === 5, `«${k}»: الرجوع إلى «الكيانات»`, await hash());
  }
  /* أرقام كل كيان، في الصف وفي صفحته */
  const cells = await page.$$eval('[data-entity-num]', xs => xs.map(a => ({ org: a.closest('[data-entity]').dataset.entity, k: a.dataset.entityNum, n: Number(a.dataset.n), h: a.getAttribute('href') })));
  const wrong = [];
  for (const c of cells.filter(x => x.n)) {
    await go(TABS[0], '[data-entity]');
    await page.locator(`[data-entity="${c.org}"] [data-entity-num="${c.k}"]`).click(); await page.waitForTimeout(600);
    const n = mode === 'lead' ? Number(await page.locator('.dd [data-dd-count]').getAttribute('data-dd-count').catch(() => -1)) : await count(LIST);
    if (n !== c.n) wrong.push(`${c.org} ${c.k} ${c.n}≠${n}`);
    if (mode === 'lead') { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
    else if (!await bk(TABS[0], '[data-entity]')) wrong.push(`${c.org} ${c.k}: الرجوع ${await hash()}`);
    await go(c.h, '[data-pulse-list]');
    if (await count(LIST) !== c.n) wrong.push(`رابط ${c.org} ${c.k} ${c.n}≠${await count(LIST)}`);
  }
  check(cells.length > 8 && !wrong.length, `أرقام الكيانات (${cells.length}) تفتح قوائمها وتعود`, wrong.join(' · '));
  for (const o of ['org_m', 'org_c', 'org_a', 'org_q']) {
    await go(`#org?o=${o}&f_o=${o}`, '[data-og-overview]');
    const own = await page.$$eval('[data-entity-num]', xs => xs.map(a => [a.dataset.entityNum, Number(a.dataset.n)]));
    check(own.every(([k, n]) => cells.find(c => c.org === o && c.k === k)?.n === n), `${o}: أرقام صفحته = صفه`, JSON.stringify(own));
    const dn = await num('[data-sec="decisions"]'), dr = await count('[data-sec="decisions"] [data-decision], [data-sec="decisions"] [data-exec-approve]'), more = await page.locator('[data-sec="decisions"] a[href^="#today"]').getAttribute('href').catch(() => null);
    if (dn === dr) check(true, `${o}: القرارات ${dn} مسرودة`);
    else { await go(more || '#x'); check(await count(rowsOf.decisions) === dn, `${o}: «كل القرارات» ${dn} = قائمتها`, String(await count(rowsOf.decisions))); }
  }
  /* المحافظ والمجالس: المجموع = الرأس، والمرتبط لا يُعدّ */
  await go(TABS[1], '.cc-card');
  const sum = await page.$$eval('.cc-works', xs => xs.reduce((a, x) => a + Number(x.dataset.ccWorks), 0));
  check(sum === head.works.n, 'مجموع بطاقات المجالس = الرأس', `${sum} ≠ ${head.works.n}`);
  await go(TABS[3], '.pl-row');
  const pf = await page.evaluate(() => [...document.querySelectorAll('.pl [data-pf-works]')].reduce((a, x) => a + Number(x.dataset.pfWorks), 0) + [...document.querySelectorAll('.pl [data-loose]')].reduce((a, x) => a + Number(x.dataset.loose), 0));
  check(pf === head.works.n, 'مجموع المحافظ وما بلا محفظة = الرأس', `${pf} ≠ ${head.works.n}`);
  const lk = await page.evaluate(() => { const d = document.querySelector('[data-pf="pf_m_exec"] .pl-open'), li = [...d.querySelectorAll('[data-work]')]; return { n: Number(d.dataset.pfWorks), own: li.filter(x => !x.classList.contains('linked') && !x.classList.contains('dim')).length, linked: li.filter(x => x.classList.contains('linked')).map(x => x.innerText || x.textContent).join() }; });
  check(lk.n === lk.own && /🔗/.test(lk.linked) && /الأهلية/.test(lk.linked), 'المرتبط 🔗 باسم كيانه، خارج العدد', JSON.stringify(lk));
  /* الشبكة: كل خلية = قائمتها */
  await go('#org?o=org_m&f_o=org_m&tab=portfolios&by=council', '[data-grid]');
  const grid = await page.$$eval('[data-grid] td[data-cell] a', xs => xs.map(a => ({ h: a.getAttribute('href'), n: Number((a.dataset.n || a.innerText.match(/\d+/)?.[0]) ?? 0), k: a.closest('td').dataset.cell })));
  const off = [];
  for (const g of grid) {
    await go('#org?o=org_m&f_o=org_m&tab=portfolios&by=council', '[data-grid]');
    await page.locator(`[data-grid] td[data-cell="${g.k}"] a`).click(); await page.waitForTimeout(700);
    const n = mode === 'lead' ? Number(await page.locator('.dd [data-dd-count]').getAttribute('data-dd-count').catch(() => -1)) : await num('[data-one-works]', 'oneWorks');
    if (n !== g.n) off.push(`${g.k} ${g.n}≠${n} ${await hash()}`);
    if (mode === 'lead') { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
    else if (!await bk('#org?', '[data-grid]')) off.push(`${g.k}: الرجوع ${await hash()}`);
  }
  check(grid.length >= 3 && !off.length, `خلايا الشبكة (${grid.length}) تفتح قوائمها`, off.join(' · '));
  if (mode === 'ops') {
    await go(TABS[2], '[data-lens="org"]'); await page.locator('[data-lens="org"]').first().click(); await page.waitForTimeout(500);
    const h = await hash();
    check(/^#councils\?/.test(h) && /ql=org/.test(h) && /gv=councils/.test(h), 'مصفوفة المتطلبات تكتب في رابط صفحتها', h);
  }
  /* المتأخر واحد في خمسة مواضع، للربع ولفترة أخرى بوسم */
  for (const q of ['', '&per=y2027&xt=project']) for (const o of ['org_m', 'org_c']) {
    const L = {};
    await go('#councils?f_o=' + q, '[data-entity]'); L['الكيانات'] = await num(`[data-entity="${o}"] [data-entity-num="late"]`);
    await go(`#org?o=${o}&f_o=${o}${q}`, '[data-og-overview]'); L['صفحته'] = await num('[data-entity-num="late"]');
    await go(`#home?f_o=${o}${q}`, '[data-ck-stat="late"]'); L['الملخص'] = await num('[data-ck-stat="late"]');
    await go(`#org?o=${o}&f_o=${o}&tab=portfolios${q}`, '[data-portfolio-list]');
    L['محافظه'] = await page.evaluate(() => [...document.querySelectorAll('.pl [data-work]')].filter(x => !x.matches('.linked, .dim') && x.querySelector('[data-h="late"]')).length);
    await go(`#board?f_o=${o}${q}`, '.bd-kpis'); L['الأعمال'] = await num('.bd-kpis', 'oneLate');
    check(new Set(Object.values(L)).size === 1 && L['صفحته'] !== null, `${o}${q || ' (الربع)'}: المتأخر واحد في خمسة مواضع (${L['صفحته']})`, JSON.stringify(L));
  }
  await done();
}

/* (د) المسارات القديمة: قفزة واحدة، والرجوع إلى ما قبلها */
async function brandAndFilters(mode) {
  TAG = `[براند وفلتر ${mode}]`; console.log(TAG);
  const { page, go, hash, count, num, done } = await open({ mode, brand: true });
  const B = 'br_two', off = [];
  /* كل رقم أعمال على اللوحات الأربع، ببراند وبلا براند: القائمة التي يفتحها بالعدد نفسه */
  const listOf = async (h) => {
    await go(h);
    if (/^#council\?/.test(h)) return Number((await page.locator('[data-jump="works"] b').textContent()).match(/\d+/)?.[0]);
    if (/^#board\?/.test(h)) return num('[data-one-works]', 'oneWorks');
    if (/^#portfolio\?/.test(h)) return Number(await page.locator('.ph-kpi b').first().textContent());
    const k = new URLSearchParams(h.split('?')[1]).get('k');
    return page.evaluate((kind) => [...document.querySelectorAll(kind ? `.pl [data-pkind="${kind}"]` : '.pl')].flatMap(x => [...x.querySelectorAll('[data-pf-works]')]).reduce((a, x) => a + Number(x.dataset.pfWorks), 0), k);
  };
  for (const b of ['', B]) {
    const q = b ? `&f_b=${b}` : '';
    let seen = 0;
    for (const [from, sel, key] of [[`#councils?f_o=${q}`, '[data-entity] a[data-pkind]', 'works'], [`#councils?gv=councils&f_o=${q}`, 'a.cc-works', 'ccWorks']]) {
      await go(from);
      const xs = await page.$$eval(sel, (els, k) => els.map(x => { const a = x.matches('a') ? x : x.querySelector('a'); return { h: a?.getAttribute('href') || '', n: Number(x.dataset[k] ?? a?.dataset[k] ?? NaN) }; }), key);
      for (const x of xs.filter(x => (b ? x.n >= 0 : x.n > 0) && x.h)) { seen++; const n = await listOf(x.h);   /* وببراند: الصفر يفتح صفراً */
        if (n !== x.n) off.push(`${b || 'بلا'} ${from} ${x.h} ${x.n}≠${n}`); }
    }
    /* والمتأخر والمعرّض والقرارات: في الرأس وفي كل كيان */
    await go(`#councils?f_o=${q}`, '[data-entity]');
    const ps = await page.$$eval('.cn-num, [data-entity-num]', els => els.map(x => ({ k: x.dataset.one || x.dataset.entityNum, n: Number(x.dataset.n), h: (x.matches('a') ? x : x.querySelector('a'))?.getAttribute('href') || '' })));
    for (const x of ps.filter(x => x.n > 0 && x.h)) {
      seen++; await go(x.h);
      const n = x.k === 'works' ? await num('[data-one-works]', 'oneWorks') : await count(x.k === 'decisions' ? '[data-td-decision], [data-td-plan-dec]' : LIST);
      if (n !== x.n) off.push(`${b || 'بلا'} ${x.k} ${x.h} ${x.n}≠${n}`);
    }
    /* ومجموع «كل المحافظ» = رأسه، وروابطه تحمل البراند */
    await go(`#councils?gv=pf&f_o=${q}`, '[data-portfolio-list]');
    const L = await page.evaluate(() => ({ n: [...document.querySelectorAll('.pl [data-pf-works]')].reduce((a, x) => a + Number(x.dataset.pfWorks), 0) + [...document.querySelectorAll('.pl [data-loose]')].reduce((a, x) => a + Number(x.dataset.loose), 0),
      rows: document.querySelectorAll('.pl [data-work]:not(.linked):not(.dim)').length, bare: [...document.querySelectorAll('.pl a[href^="#board"], .pl a[href^="#risks"]')].filter(a => !/f_b=br_two/.test(a.getAttribute('href'))).length }));
    if (L.n !== ps.find(x => x.k === 'works')?.n || (b && L.bare)) off.push(`${b || 'بلا'} كل المحافظ ${JSON.stringify(L)}`);
    check(seen > (b ? 3 : 20), `${b || 'بلا براند'}: ${seen} رقماً فُتحت قوائمها`);
  }
  check(!off.length, 'كل رقم = قائمته ببراند وبلا براند', off.slice(0, 6).join(' · '));
  if (mode === 'ops') {
    /* «مزيد من الأرقام» مفتوحاً: كل بلاطة ذات رابط = قائمة المدار، ببراند وبمجالس مختارة (عملان بمهام حرجة داخل النطاق، وواحد خارجه) */
    await page.evaluate(() => { const s = window.__manzuma.store; s.planSignals = new Map();
      for (const [id, n] of [['w_c_exec_ok', 2], ['w_m_exec_ok', 1], ['w_a_exec_ok', 1]]) { [...s.full.products, ...s.full.projects].find(w => w.id === id).planner_project_id = 'pl_' + id; s.planSignals.set('pl_' + id, { criticalLate: n }); } });
    for (const [q, want] of [['&f_o=', 3], [`&f_o=&f_b=${B}`, 2], ['&f_o=&f_c=c_m_exec,c_c_exec', 2], ['&f_c=c_c_exec,', 1]]) {
      await go('#councils?gv=councils' + q, '[data-cn-more]');
      if (!(await count('[data-cn-more][open]'))) await page.locator('[data-cn-more] > summary').click();
      await page.waitForSelector('[data-cn-more-body] .kpi');
      const tiles = await page.$$eval('[data-cn-more-body] a.kpi', xs => xs.map(x => ({ h: x.getAttribute('href'), n: Number(x.querySelector('.kpi-value').textContent) })));
      const lists = [];
      for (const t of tiles) { await go(t.h); lists.push(await page.$$eval('.ob-dot', xs => xs.length)); }
      check(tiles.length === 1 && tiles[0].n === want && lists[0] === want, `«مزيد من الأرقام» ${q}: ${want} = قائمته`, JSON.stringify([tiles, lists]));
    }
  }
  /* الفترة والوسوم ترافق رابط المجلس (في كيان ليس من كيانات البراند)، ولا وسم مجلس يبقى بعد الرجوع */
  await go(`#councils?gv=councils&f_o=&f_b=${B}&xt=project`, '.cc-card');
  const card = page.locator('.cc-card a.cc-works[href*="c_c_exec"]').first(), cardN = Number(await card.getAttribute('data-cc-works'));
  await card.click(); await page.waitForTimeout(700);
  const pageN = Number((await page.locator('[data-jump="works"] b').textContent()).match(/\d+/)?.[0]);
  await page.goBack(); await page.waitForTimeout(700);
  check(cardN === 1 && pageN === 1 && /xt=project/.test(await hash()) && !/xc=/.test(await hash()), 'مجلس خارج كيانات البراند: العدد بالوسم نفسه، والرجوع بلا وسم مجلس', `${cardN} ${pageN} ${await hash()}`);
  await go('#councils?gv=councils&f_o=&per=&xt=', '.cc-card'); await page.locator('[data-cx-clear]').first().click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(400);
  /* فلتر الصفحة على صفحة الكيان: العدد والقائمتان والشارة */
  const tabN = (t) => num(`[data-og-tabs] [data-tab="${t}"] b`, 'n');
  await go('#org?o=org_m&f_o=org_m&tab=councils&f_c=c_m_exec,');
  check(await tabN('councils') === 1 && await count('.cc-card') === 1 && await count('[data-scope-x]') === 1, 'f_c: مجلس واحد بعدده وشارته', `${await tabN('councils')} ${await count('.cc-card')} ${await hash()}`);
  await page.locator('[data-tab="portfolios"]').click(); await page.waitForTimeout(500);
  check(await tabN('portfolios') === await count('[data-pf]') && await count('[data-pf]') === 1, 'والمحافظ بالمجلس نفسه', String(await count('[data-pf]')));
  const listed = await page.evaluate(() => [...document.querySelectorAll('.pl [data-pf-works]')].reduce((a, x) => a + Number(x.dataset.pfWorks), 0));
  await page.locator('[data-pl-board]').click(); await page.waitForTimeout(800);
  check(listed > 0 && await num('[data-one-works]', 'oneWorks') === listed, 'و«الأعمال ←» بالمجلس نفسه وعدده', `${listed} ${await num('[data-one-works]', 'oneWorks')} ${await hash()}`);
  await page.locator('[data-cx-clear]').first().click(); await page.waitForTimeout(400);
  await go('#org?o=org_m&f_o=org_m&tab=portfolios&f_pf=pf_m_exec');
  check(await tabN('portfolios') === 1 && await count('[data-pf]') === 1, 'f_pf: محفظة واحدة بعددها');
  await go('#org?o=org_m&f_o=org_m&tab=portfolios&by=council&f_pf=pf_m_exec', '[data-grid]');
  check(await count('[data-grid] td[data-cell] a') === 1 && await tabN('portfolios') === 1, 'والشبكة بالعدد نفسه', String(await count('[data-grid] td[data-cell] a')));
  /* الاسم الملتصق بعد إعادة رسم داخلية */
  await page.setViewportSize({ width: 390, height: 500 });
  await go('#org?o=org_m&f_o=org_m&tab=councils', '.cc-card');
  await page.locator('#cn-filters [data-q]').fill('المجلس'); await page.waitForTimeout(700);
  await page.evaluate(() => window.scrollTo(0, 900)); await page.waitForTimeout(400);
  const y = await page.evaluate(() => ({ on: document.getElementById('entity-bar').dataset.over, y: scrollY }));
  check(y.on === 'on' && y.y > 200, 'الاسم يلتصق بعد البحث أيضاً', JSON.stringify(y));
  await done();
}

async function old() {
  TAG = '[المسارات القديمة]'; console.log(TAG);
  const { page, go, hash, done } = await open();
  const view = (h) => h.replace(/^#/, '').split('?')[0], P = (h) => new URLSearchParams(h.split('?')[1] || '');
  /* في القمة: الجدول نفسه (ما يذكر معرّفات غير موجودة في البذرة تختبره الوحدات) */
  for (const [from, to] of REDIRECTS.filter(([a]) => /^#(entities|seats|reqs|lenses|brands|org|governance|councils|board\?)/.test(a) && !/=(o1|c1|b1)/.test(a))) {
    await go('#resources?f_o=');
    await go(from);
    const h = await hash(), want = P(to), got = P(h), lost = [...want].filter(([k, v]) => v && got.get(k) !== decodeURIComponent(v));
    await page.goBack(); await page.waitForTimeout(500);
    check(view(h) === view(to) && !lost.length && view(await hash()) === 'resources', `${from} ← ${to}`, `${h} · الرجوع ${await hash()}`);
  }
  /* وبكيان سارٍ: تبويب صفحته */
  for (const [from, tab] of [['#entities', null], ['#seats', 'councils'], ['#reqs', 'councils'], ['#lenses?lv=pf', 'portfolios'], ['#lenses?lv=council', 'councils'], ['#brands', 'brands'], ['#board?v=xmatrix', 'portfolios'], ['#councils?f_o=org_m&gv=pf', 'portfolios'], ['#councils?f_o=org_m', 'councils']]) {
    await go('#board?f_o=org_m');
    await go(from);
    const h = await hash();
    await page.goBack(); await page.waitForTimeout(500);
    check(view(h) === 'org' && P(h).get('o') === 'org_m' && P(h).get('tab') === tab && view(await hash()) === 'board', `داخل منظومة: ${from} ← ${tab || 'نظرة'}`, `${h} · الرجوع ${await hash()}`);
  }
  await done();
}

/* (هـ) الصلاحيات */
const SECRET = /محفظة|محافظ \d|أعمال \d|متأخر \d|قرارات معلّقة|المالية من رؤية|رؤية —|بلا أعمال متأخرة|على المسار/;
async function access() {
  const who = [
    ['بلا «المحافظ»', { role: 'viewer', all_councils: true, rows: [], views: ['tree'] }, '0', { rows: 5, pf: false, need: true }],
    ['بلا الاثنتين', { role: 'viewer', all_councils: true, rows: [], views: ['orbit'] }, '0', { rows: 5, pf: false, need: false }],
    ['مجلسان وحدهما', { role: 'viewer', rows: [{ council_id: 'c_m_exec', role: 'viewer' }, { council_id: 'c_c_exec', role: 'viewer' }] }, '0', { rows: 2, pf: true, need: true }]
  ];
  for (const [name, acc, fin, want] of who) for (const width of [1280, 390]) {
    TAG = `[${name} ${width}]`; console.log(TAG);
    const { page, go, hash, count, text, over, done } = await open({ access: acc, finance: fin, width });
    const rows = await page.$$eval('[data-entity]', xs => xs.map(x => x.dataset.entity));
    check(rows.length === want.rows, `${want.rows} صفوف`, rows.join());
    check(await count('#section-tabs [data-tab="pf"]') === (want.pf ? 1 : 0), want.pf ? '«كل المحافظ» متاح' : 'لا زر «كل المحافظ»');
    if (!want.pf) {
      for (const h of [TABS[0], TABS[1], TABS[3], ...orgTabs('org_m')]) {
        await go(h);
        /* قرار: من له «الشجرة» يرى داخلها المحافظ والأعمال وأرقامها كما في الشجرة القديمة؛ فيُستثنى مربع الشجرة وحده، وما حوله كما كان */
        const inTree = want.need && /[?&]tab=tree/.test(h) ? await text('[data-tree]') : '';
        if (inTree) check(/أعمال \d/.test(inTree), 'والشجرة بأرقام أعمالها لصاحب «الشجرة»');
        const t = (await text()).replace(inTree, '').replace(/المالية وربط/g, '');
        check(!SECRET.test(t), `${h}: لا نص محفظة ولا حكم ولا صفر زائف`, (t.match(new RegExp('.{0,40}(' + SECRET.source + ').{0,30}')) || [''])[0]);
        check(await over() <= 0, `${h}: لا تمرير أفقي`);
      }
      check(await count('.cn-num, [data-entity-num="late"], [data-entity-num="risk"], [data-pkind]') === 0, 'لا أرقام أعمال');
      await go('#org?o=org_m&f_o=org_m&tab=portfolios');
      const tabs = await page.$$eval('[data-og-tabs] a[data-tab]', xs => xs.map(x => x.dataset.tab).join());
      check(tabs === (want.need ? 'councils,brands,tree' : 'councils,brands') && await count('.cc-card') === 3, 'الكيان بتبويباته المسموحة («الشجرة» لمن يراها)، والرابط إلى المحافظ يعرض المجالس', tabs);
      await go('#councils?f_o=', '[data-entity]');
      const nd = await count('[data-entity-num="need"]');
      check(want.need ? nd > 0 : nd === 0 && await count('[data-entity-verdict]') === 0, want.need ? '«يحتاج انتباهك» باقٍ' : 'الاسم والمقاعد والمتطلبات وحدها', String(nd));
      check(await count('[data-council] .eb-seats, [data-council] .eb-reqs') > 0, 'المقاعد والمتطلبات ظاهرة');
    } else {
      check(rows.join() === 'org_m,org_c', 'كيانا مجلسيه وحدهما', rows.join());
      check(await count('[data-council]') === 2 && await count('[data-missing-council], [data-add-council], [data-eg-move], [data-new-entity]') === 0, 'مجلساه وحدهما بلا «لا مجلس» ولا أفعال', String(await count('[data-council]')));
      await go('#org?o=org_a&f_o=org_a');
      check(/غير متاح لك/.test(await text()) && !/الأهلية/.test(await text('body')), 'كيان بلا مجلس مرئي: «غير متاح لك» بلا اسمه', (await text()).slice(0, 80));
      await go(TABS[1], '.cc-card');
      check(await count('.cc-card') === 2 && await count('#cn-add, [data-edit], [data-cc-request]') === 0, 'كل المجالس: مجلساه بلا أفعال');
      await go(TABS[3], '[data-portfolio-list]');
      const pfs = await page.$$eval('[data-pf]', xs => xs.map(x => x.dataset.pf).sort().join());
      check(pfs === 'pf_c_exec,pf_m_exec', 'ومحفظتاهما وحدهما', pfs);
    }
    await done();
  }
}

const part = process.env.ET_PART || '';
const run = async (k, fn) => { if (part && part !== k) return; try { await fn(); } catch (e) { check(false, `استثناء: ${String(e.message).replace(/\s+/g, ' ').slice(0, 300)}`); } };
for (const width of [1280, 390, 360]) for (const mode of ['lead', 'ops']) await run('view', () => view(width, mode));
await run('nav', () => nav(1280, 'ops'));
await run('nav', () => nav(390, 'lead'));
for (const mode of ['ops', 'lead']) await run('num', () => numbers(mode));
for (const mode of ['ops', 'lead']) await run('brand', () => brandAndFilters(mode));
await run('old', old);
await run('acc', access);
await browser.close(); server.close();
console.log(bad ? `\n${bad} فشل:\n${failed.join('\n')}` : '\nالكيان في الأعلى: سليم');
process.exit(bad ? 1 : 0);
