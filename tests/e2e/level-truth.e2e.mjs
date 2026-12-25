/**
 * tests/e2e/level-truth.e2e.mjs  (P1b، المراجعة الأخيرة: ما يُحفظ اختيارٌ صريح، وكل رقم وجملة وقائمة للنطاق نفسه)
 *  saved      رابط مشارَك ثم نقر تبويب: لا يُكتب المستوى ولا السياق المحفوظان؛ ويكتبهما شريط المستوى وشريط السياق وفتح الكيان
 *  quarter    الربع الافتراضي لا يُحفظ ولا يُكتب بربعه: الساعة على 12 يناير 2027 تفتح الربع الأول، والربع المختار غير الحالي يبقى
 *  list       العمل المفتوح من «أعمال نشطة» بعدد قائمته وترتيبها لا بكل المحفظة
 *  brand      مستوى البراند: الجملة وفاعلها والأرقام والقوائم لأعماله في #councils (وصفحة الكيان) و#orbit (وتحت كيانه وفي القمة)
 *  products   مجلس كل أعماله منتجات: لا «لا أعمال في الفترة» وفيه متأخر؛ و«قرارات معلّقة» يفتح قائمة بكل القرارات ومنها المنتجات
 *  undo       «تراجع» الإضافة يزيل العميل والخط العام اللذين أنشأهما الحفظ نفسه، ويُبقيهما إن استُعملا
 *   node tests/e2e/level-truth.e2e.mjs      (يحتاج playwright؛ PW_CHROMIUM لمسار متصفح محلي؛ ONLY=saved,brand لأقسام بعينها)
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

const DEC = '2026-12-22T09:00:00Z', JAN = '2027-01-12T09:00:00Z';
const O = (id, name, so) => ({ id, name_ar: name, kind: 'company', sort_order: so, is_active: true });
const C = (id, name, so, org) => ({ id, name_ar: name, icon: '🏛', color: '#8B6914', sort_order: so, is_active: true, status: 'active', org_id: org });
const P = (id, name, so, council) => ({ id, key: id, name_ar: name, color: '#8B6914', bg_color: '#FBF5E4', sort_order: so, council_id: council, kind: 'growth' });
const K = (id, name, pf, council) => ({ id, name, entity_type: 'مفهوم', portfolio_id: pf, council_id: council, is_active: true });
const W = (id, name, k, x = {}) => ({ id, name, entity_type: 'مشروع', parent_id: k, is_active: true, status: 'active', ...x });
const H = (item, from, to) => ({ id: 'ph_' + item, item_id: item, name_ar: 'التنفيذ', start_date: from, end_date: to, status: 'in_progress', sort_order: 1 });
const FIXTURE = {
  orgs: [O('org_m', 'منظومة الخبرة', 1), O('org_c', 'CMO', 2)],
  councils: [C('c_m', 'مجلس الخبرة', 1, 'org_m'), C('c_p', 'مجلس المنتجات', 2, 'org_m'), C('c_c', 'المجلس التنفيذي', 3, 'org_c')],
  portfolios: [P('pf_m', 'محفظة النمو', 1, 'c_m'), P('pf_p', 'محفظة المنتجات', 2, 'c_p'), P('pf_c', 'محفظة CMO', 3, 'c_c')],
  brands: [{ id: 'br_c', name: 'براند سي', org_id: 'org_c', portfolio_id: 'pf_c', is_active: true, sort_order: 1 }],
  concepts: [K('k_m', 'مفهوم الخبرة', 'pf_m', 'c_m'), K('k_p', 'مفهوم المنتجات', 'pf_p', 'c_p'), K('k_c', 'مفهوم المكتب', 'pf_c', 'c_c')],
  products: [W('pr_c', 'منتج المكتب المتأخر', 'k_c', { entity_type: 'منتج', orbit_decision: 'اعتماد تسعير المكتب' }), W('pr_p', 'منتج متأخر', 'k_p', { entity_type: 'منتج' }),
    W('pr_m', 'منتج الخبرة', 'k_m', { entity_type: 'منتج', orbit_decision: 'اعتماد النسخة' })],
  initiatives: [],
  projects: [W('w_1', 'مشروع حالي أول', 'k_m', { orbit_decision: 'اعتماد المشروع' }), W('w_2', 'مشروع حالي ثان', 'k_m'),
    W('w_n1', 'مشروع السنة القادمة أ', 'k_m'), W('w_n2', 'مشروع السنة القادمة ب', 'k_m'),
    W('w_c1', 'عمل البراند', 'k_c', { brand_id: 'br_c' }), W('w_c2', 'عمل البراند بلا خطة', 'k_c', { brand_id: 'br_c' })],
  project_phases: [H('pr_c', '2026-10-01', '2026-12-01'), H('pr_p', '2026-10-01', '2026-12-01'), H('pr_m', '2026-12-10', '2027-01-20'), H('w_1', '2026-12-10', '2027-02-01'), H('w_2', '2026-12-10', '2027-02-01'),
    H('w_c1', '2026-12-10', '2027-02-01'), H('w_n1', '2027-04-10', '2027-05-01'), H('w_n2', '2027-04-10', '2027-05-01')],
  entities: [{ id: 'e_old', name_ar: 'عميل قائم', is_active: true }], individuals: [], tasks: [], decisions: [], item_links: [],
  users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }], workshops: [], mi_feed: [], mi_meetings: []
};
const failures = [];
let TAG = '';
const fail = (msg) => { failures.push(`${TAG} ${msg}`); console.log(`  ✗ ${msg}`); };
const check = (cond, msg, detail = '') => { if (cond) console.log(`  ✓ ${msg}`); else fail(msg + (detail !== '' ? ` — ${detail}` : '')); return !!cond; };
const SHOTS = process.env.SHOTS || '';
const shot = (page, name) => SHOTS ? page.screenshot({ path: `${SHOTS}/lt-${name}-${page.viewportSize().width}.png` }) : null;
const wait = (page, ms = 500) => page.waitForTimeout(ms);
const hashOf = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const LS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manzuma_wb_v4')));
const savedBoth = (page) => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('mi_scope') || '{}'), c = JSON.parse(localStorage.getItem('mi_ctx') || '{}');
  return [(s.o || []).join(), (s.b || []).join(), (s.c || []).join(), c.per || '', ...['k', 'c', 's', 't'].map(k => (c.tags?.[k] || []).join())].join('|');
});
const NONE = '|||||||';
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const text = (page, sel) => page.locator(sel).first().innerText({ timeout: 3000 }).then(flat, () => '');
const current = (page) => text(page, '#level-bar .lv-crumb[aria-current]');
const attr = (page, sel, a) => page.locator(sel).first().getAttribute(a, { timeout: 3000 }).catch(() => null);
const rows = (page) => page.locator('[data-pulse-row]').count();
const live = (r) => !!r && !r.deleted_at && r.is_active !== false;
async function go(page, h) { await page.evaluate(x => { location.hash = x; }, h); await wait(page, 600); }
async function context(browser, vp, { m = 'ops', mem = '', now = DEC } = {}) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', ...(vp.width === 390 ? { hasTouch: true } : {}) });
  await ctx.clock.setFixedTime(new Date(now));
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(([f, md, mm]) => {
    if (localStorage.getItem('e2e_seeded')) return;
    localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('mi_welcome_done', '1'); localStorage.setItem('wb_nav_mode', md);
    if (mm) localStorage.setItem('mi_scope', JSON.stringify({ o: [mm] }));
    localStorage.setItem('e2e_seeded', '1');
  }, [FIXTURE, m, mem]);
  return ctx;
}
async function openIn(ctx, hash = '') {
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page._errs = [];
  page.on('pageerror', e => page._errs.push(e.message));
  await page.goto(`${base}/index.html${hash}`);
  await page.waitForSelector('#app-root > *', { timeout: 15000 });
  await page.waitForSelector('#level-bar .lv-crumb', { timeout: 6000 }).catch(() => {});
  await wait(page, 600);
  return page;
}
const clean = (page) => check(!page._errs.length, 'لا أخطاء JavaScript', page._errs.join(' | '));

async function saved(browser, vp) {
  console.log(`${TAG} saved: لا يُحفظ إلا اختيار صريح`);
  const ctx = await context(browser, vp, { mem: 'org_m' });
  const S0 = 'org_m' + NONE;
  for (const [h, next] of [['#councils?f_o=org_c&f_c=c_c', '#board'], ['#structure?f_o=org_c&f_pf=pf_c', '#risks'], ['#today?f_o=org_c&per=q4&xt=product', '#home'], ['#today?f_o=org_c&per=y2027&xt=product', '#board'], ['#home?f_o=org_c&per=q4&xt=product', '#today']]) {
    const p = await openIn(ctx, h);
    const a = await savedBoth(p);
    check(await current(p) === 'CMO' && a === S0, `${h}: يُفتح بمستواه ولا يكتب`, `${await current(p)} ${a}`);
    await p.evaluate(x => { const l = [...document.querySelectorAll('a[href]')].find(q => q.getAttribute('href').split('?')[0] === x); if (l) l.click(); else location.hash = x; }, next); await wait(p, 600);
    await p.evaluate(() => { location.hash = '#roadmap'; }); await wait(p, 600);
    const b = await savedBoth(p);
    check(await current(p) === 'CMO' && b === S0, `ثم ${next} و#roadmap: على مستوى الرابط ولا يكتبان`, `${await current(p)} ${b}`);
    clean(p); await p.close();
  }
  const n = await openIn(ctx);
  check(await current(n) === 'منظومة الخبرة' && !/x[kcst]=[^&]/.test(await hashOf(n)), 'وتبويب جديد يفتح على المحفوظ', `${await current(n)} ${await hashOf(n)}`);
  /* الاختيار الصريح يكتب */
  await go(n, '#today?f_o=org_m');
  await n.locator(vp.width === 390 ? '[data-lv-more]' : '[data-lv-menu="top"]').first().click(); await wait(n, 300);
  await n.locator('.lv-menu .lv-mi', { hasText: 'CMO' }).first().click(); await wait(n, 600);
  check((await savedBoth(n)).startsWith('org_c|'), 'شريط المستوى يكتب', await savedBoth(n));
  await go(n, '#org?o=org_m');
  check((await savedBoth(n)).startsWith('org_m|'), 'وفتح الكيان يكتب', await savedBoth(n));
  await go(n, '#today?f_o=org_m&xt=product'); const before = await savedBoth(n);
  await n.locator('#ctx-bar [data-cx-y2027]').first().evaluate(b => b.click()); await wait(n, 600);
  check(before === S0 && await savedBoth(n) === 'org_m|||y2027||||', 'وشريط السياق يكتب ما اختير وحده لا وسم الرابط', `${before} → ${await savedBoth(n)}`);
  clean(n); await ctx.close();
}

async function quarter(browser, vp) {
  console.log(`${TAG} quarter: الربع الافتراضي بعد 1 يناير`);
  const ctx = await context(browser, vp, { mem: 'org_m' });
  const p = await openIn(ctx, '#home?f_o=org_m');
  const links = await p.$$eval('#app-root a[href]', xs => xs.map(x => x.getAttribute('href')).filter(h => /[?&]per=/.test(h)));
  check(!links.some(h => /per=q\d/.test(h)), 'روابط «الملخص» بلا ربع مسمّى', links.find(h => /per=q\d/.test(h)) || '');
  const today = links.find(h => /^#(today|orbit|board|queue|councils)/.test(h)) || '#today?f_o=org_m&per=';
  await go(p, today);
  check(await savedBoth(p) === 'org_m' + NONE, `${today}: لا يُحفظ`, await savedBoth(p));
  /* اختيار الربع الحالي من القائمة = «الحالي» */
  await go(p, '#today?f_o=org_m&per=y2027');
  await p.locator('#ctx-bar [data-cx-per]').evaluate(s => { s.value = 'q4'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(p, 600);
  check(!/per=[^&]/.test(await hashOf(p)) && await savedBoth(p) === 'org_m' + NONE, 'واختيار الربع الحالي يُحفظ «الحالي»', `${await hashOf(p)} ${await savedBoth(p)}`);
  await go(p, '#today?f_o=org_m&per=q4');
  check(!/per=q4/.test(await hashOf(p)), 'ورابط قديم به كذلك', await hashOf(p));
  await ctx.clock.setFixedTime(new Date(JAN));
  const j = await openIn(ctx, '#today');
  const sum = await text(j, '#ctx-bar [data-cx-summary]');
  check(/الربع الأول 2027/.test(sum) && !/per=q4/.test(await hashOf(j)), 'وفي 12 يناير 2027 يفتح الربع الأول', `${sum} ${await hashOf(j)}`);
  await j.evaluate(() => localStorage.setItem('mi_ctx', JSON.stringify({ per: 'q4', tags: {} }))); await j.close();
  const o = await openIn(ctx, '#today');
  check(/الربع الأول 2027/.test(await text(o, '#ctx-bar [data-cx-summary]')), 'وq4 المحفوظة من النسخة السابقة لا تعلق', await text(o, '#ctx-bar [data-cx-summary]'));
  await o.locator('#ctx-bar [data-cx-per]').evaluate(s => { s.value = 'q3'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(o, 600); await o.close();
  const q = await openIn(ctx, '#today');
  check(/الربع الثالث 2027/.test(await text(q, '#ctx-bar [data-cx-summary]')), 'وربع اختاره المستخدم يبقى', await text(q, '#ctx-bar [data-cx-summary]'));
  clean(q); await ctx.close();
}

async function list(browser, vp) {
  console.log(`${TAG} list: العمل من قائمته`);
  for (const [m, h, n] of [['ops', '#portfolio?pf=pf_m', 3], ['lead', '#portfolio?pf=pf_m', 3], ['ops', '#portfolio?pf=pf_m&xt=product', 1]]) {
    const ctx = await context(browser, vp, { m });
    const p = await openIn(ctx, h);
    const btn = p.locator('[data-dr="c:portfolio:pf_m:active"]').first();
    check(await btn.getAttribute('data-drill-n') === String(n), `${m} ${h}: «${n}» أعمال نشطة`, await btn.getAttribute('data-drill-n'));
    await btn.click(); await wait(p, 500);
    const names = await p.locator('.dr-panel a[href*="#item"], .drill-drawer a[href*="#item"], [data-dd] a[href*="#item"], aside a[href*="from="]').evaluateAll(xs => [...new Map(xs.map(x => [new URLSearchParams(x.getAttribute('href').split('?')[1]).get('id'), x])).keys()]);
    check(names.length === n, 'والدرج بعددها', names.join());
    await p.locator(`a[href*="id=${names[0]}"][href*="from="]`).first().click(); await wait(p, 600);
    const seen = [names[0]];
    const label = async () => flat(await p.locator('#app-root').innerText());
    check(new RegExp(`\\(${n}\\)`).test(await label()) && !/\(5\)/.test(await label()), `والعمل يقول (${n})`, (await label()).slice(0, 200));
    if (n > 1) {
      check(new RegExp(`1 من ${n}$`).test(await text(p, '[data-step-pos]')), 'وموضعه منها', await text(p, '[data-step-pos]'));
      for (let i = 1; i < n + 2; i++) {
        const nx = p.locator('a[data-step]').filter({ hasText: 'التالي' });
        if (!await nx.count()) break;
        await nx.first().click(); await wait(p, 500);
        seen.push((await hashOf(p)).match(/id=([^&]+)/)?.[1]);
      }
      check(seen.join() === names.join(), 'و«التالي» يمرّ بها وحدها', `${seen.join()} / ${names.join()}`);
    } else check(await p.locator('[data-step]').count() === 0, 'بلا سابق ولا تالٍ من خارجها');
    await shot(p, 'list-' + m); clean(p); await ctx.close();
  }
}

async function brand(browser, vp) {
  console.log(`${TAG} brand: مستوى البراند`);
  for (const m of ['ops', 'lead']) for (const lv of ['f_o=org_c&f_b=br_c', 'f_o=&f_b=br_c']) {
    const ctx = await context(browser, vp, { m });
    const p = await openIn(ctx, `#home?${lv}`);
    check(await current(p) === 'براند سي', `${m} ${lv}: الشريط «براند سي»`, await current(p));
    await go(p, `#councils?${lv}`);
    /* داخل الكيان: صفحته محصورة بالبراند (الاسم في رأسها والحكم تحته)، وفي القمة: كيانات البراند بجملته */
    const v = /org_c/.test(lv) ? `${await text(p, '.og-brand')} ${await text(p, '.og-verdict')}` : await text(p, '.db-verdict [data-verdict]');
    check(/^\S*\s*براند سي/.test(v) && /على المسار/.test(v) && !/متأخر[ةاً]?\b.*\d|تحتاج تدخلك/.test(v.replace(/بلا أعمال متأخرة/, '')), '#councils: الجملة للبراند', v);
    const body = await text(p, '#app-root');
    check(!/منتج المكتب المتأخر|اعتماد تسعير المكتب/.test(body), 'ولا عمل من خارج البراند على الصفحة', (body.match(/.{0,40}منتج المكتب المتأخر.{0,20}/) || [''])[0]);
    { /* بطاقة المجلس بأعمال البراند وحدها */
      await go(p, /org_c/.test(lv) ? `#org?o=org_c&tab=councils&${lv}` : `#councils?gv=councils&${lv}`);
      const w = '.cc-card[data-cc="c_c"] [data-cc-works]';
      check(await attr(p, w, 'data-late') === '0' && /متأخر/.test(await text(p, w)) === false, 'وبطاقة المجلس بأعمال البراند', await text(p, w));
      await go(p, `#councils?${lv}`);
    }
    {
      const tile = p.locator('.db-kpi, .kpi, [data-go]').filter({ hasText: 'متأخر', visible: true }).first();
      if (await tile.count() && await tile.isEnabled().catch(() => false)) {
        const n = Number((flat(await tile.innerText()).match(/\d+/) || [0])[0]);
        check(n === 0, 'وخانة المتأخر 0', flat(await tile.innerText()));
      }
    }
    await shot(p, `brand-councils-${m}`);
    await go(p, `#orbit?${lv}`);
    const ov = await text(p, '.ob-verdict [data-verdict]');
    check(/براند سي/.test(ov) && /يحتاج انتباهك|تحتاج انتباهك/.test(ov) && !/^\S*\s*المجلس/.test(ov), '#orbit: الجملة نفسها باسم البراند', ov);
    check(await attr(p, '[data-one-decisions]', 'data-one-decisions') === '0' && !/اعتماد تسعير المكتب/.test(await text(p, '#ob-decisions')), 'وقراراته قراراته');
    check(await text(p, '.ob-title') === 'المدار · براند سي' && !/مجلس الخبرة|مجلس المنتجات/.test(await text(p, '.ob-stage')), 'وعنوانه البراند وقطاعاته مجالسه', await text(p, '.ob-title'));
    await shot(p, `brand-orbit-${m}`);
    await go(p, `#structure?fh=late&${lv}`);
    check(await rows(p) === 0, 'والقائمة فارغة كالرقم', String(await rows(p)));
    if (m === 'ops') { await go(p, `#today?${lv}`); const T = await text(p, '#app-root'); check(!/منتج المكتب المتأخر|اعتماد تسعير المكتب|عمل واحد متأخر/.test(T) && /براند سي في المجلس التنفيذي لا عمل متأخر/.test(T), '#today: لا متأخر من خارج البراند، وسطر المجلس باسم البراند', (await text(p, '#app-root')).replace(/.*?(.{60}(منتج المكتب المتأخر|اعتماد تسعير المكتب|عمل واحد متأخر|عمل متأخر).{40})/g, '«$1» ')); }
    clean(p); await ctx.close();
  }
  /* الضابط: الكيان نفسه يعدّ المنتج المتأخر وقراره */
  const ctx = await context(browser, vp);
  const p = await openIn(ctx, '#councils?f_o=org_c');
  check(/متأخر/.test(await text(p, '.og-verdict')), 'وعلى مستوى الكيان المتأخر مذكور', await text(p, '.og-verdict'));
  await ctx.close();
}

async function products(browser, vp) {
  console.log(`${TAG} products: مجلس كل أعماله منتجات، وقائمة القرارات`);
  const ctx = await context(browser, vp);
  const p = await openIn(ctx, '#today?f_o=org_m');
  const line = async () => flat(await p.locator('#app-root').innerText());
  let t = await line();
  check(!/مجلس المنتجات[^.]{0,6}لا أعمال/.test(t) && /مجلس المنتجات[^.]{0,8}عمل واحد متأخر/.test(t), 'بلا فلتر: متأخره مذكور لا «لا أعمال»', (t.match(/مجلس المنتجات.{0,60}/g) || []).join(' / '));
  await go(p, '#today?f_o=org_m&xt=product'); t = await line();
  check(!/لا أعمال في الفترة المختارة/.test(t), 'وتحت «المنتجات» كذلك', (t.match(/.{0,40}لا أعمال في الفترة.{0,10}/) || [''])[0]);
  await shot(p, 'products');
  /* T4: المجلس الواحد يفتح صفحته، وقراراتها المعلّقة هي القائمة نفسها (decisionWorks) */
  await go(p, '#councils?f_o=org_m&f_c=c_m&per=');
  const now = await text(p, '[data-now="decision"]');
  check(/^#council\?/.test(await hashOf(p)) && /القرارين/.test(now), 'صفحة مجلس الخبرة: قراران', now);
  const list = flat((await p.locator('[data-gv-dec]').allInnerTexts()).join(' | '));
  check(await p.locator('[data-gv-dec]').count() === 2 && /اعتماد المشروع/.test(list) && /اعتماد النسخة/.test(list), 'وتذكرهما كليهما', list);
  await shot(p, 'decisions');
  await p.locator('[data-gv-dec="pr_m"] a').first().click(); await wait(p, 500);
  check(/#item\?.*id=pr_m/.test(await hashOf(p)), 'وسطر المنتج يفتح صفحته', await hashOf(p));
  clean(p); await ctx.close();
}

async function undo(browser, vp) {
  console.log(`${TAG} undo: ما أنشأه الحفظ نفسه`);
  const ctx = await context(browser, vp);
  const p = await openIn(ctx, '#board?f_o=org_m');
  const add = async (name, client) => {
    await p.locator('#btn-new').evaluate(x => x.click()); await wait(p, 300); await p.locator('.qc-modal [data-level="project"]').click(); await wait(p, 400);
    await p.locator('#modal-body [data-name="_pf"]').selectOption('pf_m');
    await p.locator('#modal-body [data-name="name"]').fill(name);
    await p.locator('#modal-body [data-name="_client_new"]').fill(client);
    await p.locator('#modal-confirm').click(); await wait(p, 700);
    const db = await LS(p), w = db.projects.find(x => x.name === name);
    return { w, e: db.entities.find(x => x.name_ar === client), k: db.concepts.find(x => x.id === w?.parent_id) };
  };
  const undoIt = async () => { await p.locator('.toast-undo .tu-btn').last().click(); await wait(p, 800); return LS(p); };
  const by = (a, id) => a.find(x => x.id === id);
  const a = await add('مشروع مؤقت', 'عميل مؤقت');
  check(live(a.w) && live(a.e) && a.k?.is_default_line, 'أُنشئ العمل والعميل والخط العام', JSON.stringify([!!a.w, !!a.e, a.k?.name]));
  let db = await undoIt();
  check(!live(by(db.projects, a.w.id)) && !live(by(db.entities, a.e.id)) && !live(by(db.concepts, a.k.id)), '«تراجع» يزيل الثلاثة', JSON.stringify([by(db.projects, a.w.id), by(db.entities, a.e.id), by(db.concepts, a.k.id)].map(live)));
  /* الخط المحذوف لا يبقى محجوزاً بالفهرس الفريد (واحد لكل محفظة)، وإلا رُفضت أول إضافة أو نقل بعده */
  check(by(db.concepts, a.k.id).is_default_line === false, 'والخط العام في المحذوفات بلا علمه');
  /* استُعمل العميل والخط قبل التراجع: يبقيان */
  await go(p, '#board?f_o=org_m');
  const b = await add('مشروع ثان', 'عميل ثان');
  const undoB = await p.locator('.toast-undo .tu-btn').last().elementHandle();
  await undoB.evaluate(x => x.closest('.toast').dispatchEvent(new Event('mouseenter')));   /* المؤشر عليه: يبقى */
  await go(p, '#board?f_o=org_m');
  const c = await add('مشروع ثالث', 'عميل ثان');
  check(c.w?.entity_id === b.e.id && c.w?.parent_id === b.k.id, 'عمل آخر يستعمل العميل والخط أنفسهما');
  await undoB.evaluate(x => x.click()); await wait(p, 800);
  db = await LS(p);
  check(!live(by(db.projects, b.w.id)) && live(by(db.projects, c.w.id)) && live(by(db.entities, b.e.id)) && live(by(db.concepts, b.k.id)), 'والتراجع عن الأول يُبقيهما', JSON.stringify([by(db.projects, b.w.id), by(db.projects, c.w.id), by(db.entities, b.e.id), by(db.concepts, b.k.id)].map(live)));
  clean(p); await ctx.close();
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    TAG = `[${vp.width}px]`;
    for (const s of [saved, quarter, list, brand, products, undo].filter(f => !process.env.ONLY || process.env.ONLY.split(',').includes(f.name))) {
      try { await s(browser, vp); } catch (e) { fail(`${s.name}: استثناء ${String(e.message).replace(/\s+/g, ' ').slice(0, 700)}`); }
    }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error(`\nفشل فحص صدق المستوى (${failures.length}):\n` + failures.join('\n')); process.exit(1); }
console.log('\nفحص صدق المستوى سليم.');
