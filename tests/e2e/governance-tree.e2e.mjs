/**
 * tests/e2e/governance-tree.e2e.mjs (T4 «الشجرة»): #councils?gv=tree لكل الكيانات و#org?o=ID&tab=tree لكيان واحد، على 1280 و390 في الوضعين
 *  view  المكان والصف والأرقام: مجموع الأبناء = الأب، والجذر = رأس الصفحة = صفوف «الكيانات»، والمقاعد = بطاقة المجلس؛ المنجز وخارج الفترة باهتان بلا عدّ؛
 *        🔗 في الموطن يُعدّ وفي المكان المرتبط لا؛ «بلا كيان» آخراً و«على المجلس مباشرة»؛ لوحة المفاتيح وaxe والمساحات و390 بلا تمرير أفقي.
 *  state الفتح والطيّ والبحث والفلتر والموضع بعد الرجوع وإعادة التحميل وتعديل، ولكل نافذة حالتها؛ at= يفتح الطريق وينزل؛ الإبراز؛ «امسح الفلتر».
 *  acts  ⚙ في التشغيل وحده: أضف واربط وانقل بالنماذج القائمة بمعاينتها و«تراجع»؛ ولا حذف ولا سحب. والقيادة بلا قائمة.
 *  old   الروابط القديمة قفزة واحدة بفلاترها، والمداخل كلها إلى الشجرة الجديدة مباشرة.
 *  acc   المالك، والمقيَّد بمجلس، و«الشجرة» وحدها (كل ما كان لها)، و«المحافظ» وحدها، ولا واحدة: لا اسم محجوب ولا زر ميت.
 *   node tests/e2e/governance-tree.e2e.mjs        GT_PART=view|state|acts|old|acc يشغّل قسماً وحده
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { oneSourceSeed } from '../fixtures/one-source-seed.mjs';

const ROOT = normalize(join(import.meta.dirname, '..', '..')), AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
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

function seed() {
  const F = oneSourceSeed(new Date().toISOString().slice(0, 10)), on = { is_active: true, status: 'active' };
  F.councils.push({ id: 'c_free', name_ar: 'مجلس المبادرات', org_id: null, kind: 'exec', seat_count: 5, sort_order: 91, ...on });
  F.portfolios.push({ id: 'pf_free', name_ar: 'محفظة المبادرات', council_id: 'c_free', kind: 'growth', sort_order: 91 });
  F.concepts.push({ id: 'k_free', name: 'مبادرات', portfolio_id: 'pf_free', council_id: 'c_free', is_active: true }, { id: 'k_loose', name: 'مفهوم سائب', council_id: 'c_c_exec', is_active: true },
    { id: 'k_two', name: 'مفهوم الشراكات', portfolio_id: 'pf_m_exec', council_id: 'c_m_exec', is_active: true }, { id: 'k_mv', name: 'مفهوم للنقل', portfolio_id: 'pf_m_exec', council_id: 'c_m_exec', is_active: true });
  /* كل عمل من نموذج الإضافة يحمل محفظة صريحة: w_mv1 وابن المنتج يتبعان المفهوم، وw_mv2 في محفظة أخرى فيبقى */
  F.products.push({ id: 'p_mv', name: 'منتج للنقل', parent_id: 'k_mv', portfolio_override_id: 'pf_m_exec', ...on });
  F.projects.push({ id: 'w_mv1', name: 'عمل يتبع المفهوم', parent_id: 'k_mv', portfolio_override_id: 'pf_m_exec', ...on }, { id: 'w_mvk', name: 'ابن المنتج', parent_item_id: 'p_mv', portfolio_override_id: 'pf_m_exec', ...on },
    { id: 'w_mv2', name: 'عمل محفظته أخرى', parent_id: 'k_mv', portfolio_override_id: 'pf_m_founding', ...on });
  F.products.push({ id: 'pp', name: 'منصة التحول الرقمي للخدمات المؤسسية المشتركة', parent_id: 'k_m_exec', brand_id: 'br_n', ...on });
  F.initiatives.push({ id: 'ini', name: 'مبادرة البوابة', parent_id: 'pp', ...on });
  F.projects.push({ id: 'w_free', name: 'ملتقى الشركاء', parent_id: 'k_free', is_active: true, status: 'paused' }, { id: 'w_loose', name: 'دليل الهوية', parent_id: 'k_loose', brand_id: 'br_n', ...on },
    { id: 'w_deep', name: 'مشروع إعادة تصميم تجربة المستفيد في البوابة الرقمية', parent_id: 'pp', ...on }, { id: 'w_done', name: 'إطلاق النسخة الأولى', parent_id: 'pp', is_active: true, status: 'done', completed: true },
    { id: 'w_arch', name: 'عمل قديم مؤرشف', parent_id: 'k_m_exec', is_active: true, status: 'active', archived_at: '2026-01-01T00:00:00Z' });
  F.brands.push({ id: 'br_n', name: 'نبض', org_id: 'org_m', is_active: true });
  F.individuals = [{ id: 'i1', name_ar: 'خالد', affiliation: 'internal' }];
  F.council_seats = F.councils.map((c, i) => ({ id: 's' + i, council_id: c.id, seat_no: 1, individual_id: 'i1', status: i % 2 ? 'confirmed' : 'proposed' }));
  F.council_reqs = [];
  return F;
}
let bad = 0, TAG = '';
const failed = [];
const check = (c, m, d = '') => { if (!c) { bad++; failed.push(`${TAG} ${m}`); } console.log(`  ${c ? '✓' : '✗'} ${m}${c || d === '' ? '' : ' — ' + d}`); return !!c; };
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const TOP = '#councils?gv=tree&f_o=', ORG = '#org?o=org_m&f_o=org_m&tab=tree', SEL = '[data-tree] [role="tree"]';

async function open({ width = 1280, mode = 'ops', access = null, start = TOP, sel = SEL } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, locale: 'ar', serviceWorkers: 'block', hasTouch: width < 500 });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.addInitScript(([f, m, a]) => {
    if (localStorage.getItem('gt-seeded')) return;
    localStorage.setItem('gt-seeded', '1'); localStorage.setItem('manzuma_wb_v4', JSON.stringify(f)); localStorage.setItem('wb_nav_mode', m); localStorage.setItem('mi_welcome_done', '1');
    if (a) localStorage.setItem('mw-local-access', JSON.stringify(a));
  }, [seed(), mode, access]);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(base + '/' + start); await page.waitForSelector(sel, { timeout: 20000 }); await page.waitForTimeout(500);
  const go = async (h, s = '#app-root > *') => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(150); await page.waitForSelector(s, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(400); };
  const row = (key) => page.locator(`[data-gt="${key}"]`), line = (key) => page.locator(`[data-gt="${key}"] > .gt-row`);
  return { ctx, page, go, row, line,
    hash: () => page.evaluate(() => decodeURIComponent(location.hash)),
    count: (s) => page.locator(s).count(),
    /* الصف كله داخل المعروض: تحت الشريط الملتصق وفوق شريط الهاتف */
    seen: (key) => page.evaluate(k => { const r = document.querySelector(`[data-gt="${k}"] > .gt-row`)?.getBoundingClientRect(), nav = document.querySelector('.main-nav')?.getBoundingClientRect();
      const low = nav && innerWidth <= 760 ? nav.top : innerHeight; return !!r && r.top >= 0 && r.bottom <= low + 1; }, key),
    db: (t, id) => page.evaluate(([a, b]) => JSON.parse(localStorage.getItem('manzuma_wb_v4'))[a].find(x => x.id === b), [t, id]),
    keys: () => page.$$eval('[data-gt]', xs => xs.map(x => x.dataset.gt)),
    nums: (s) => page.evaluate(q => { const e = document.querySelector(q); return e ? [Number(e.dataset.n), Number(e.dataset.late)] : null; }, s),
    focused: () => page.evaluate(() => document.activeElement?.dataset?.gt || document.activeElement?.className || ''),
    toggle: async (key) => { await page.locator(`[data-gt="${key}"] > .gt-row > [data-gt-toggle]`).click(); },
    all: async () => { await page.locator('[data-gt-all]').click(); await page.waitForTimeout(250); },
    done: async () => { check(!errs.length, 'لا أخطاء JavaScript', errs.slice(0, 2).join(' | ')); await ctx.close(); } };
}
/* رقم كل مكان = مجموع أبنائه المعروضين + نفسه إن كان عملاً معدوداً (كل شيء مفتوح) */
const sums = (page) => page.evaluate(() => {
  const n = (li) => { const own = li.classList.contains('t-work') && !li.dataset.dim ? 1 : 0, late = own && li.querySelector(':scope > .gt-row .ln-h-chip[data-h="late"]') ? 1 : 0;
    return [...li.querySelectorAll(':scope > .gt-g > li')].map(n).reduce((a, c) => [a[0] + c[0], a[1] + c[1]], [own, late]); };
  return [...document.querySelectorAll('[data-gt][data-n]')].map(li => [li.dataset.gt, +li.dataset.n, +li.dataset.late, ...n(li)]).filter(x => x[1] !== x[3] || x[2] !== x[4]).map(x => x.join('/'));
});

async function view(width, mode) {
  TAG = `[عرض ${width} ${mode}]`; console.log(TAG);
  const P = await open({ width, mode }), { page, go, row, line, count, keys, nums, focused, all, done } = P;
  check(await count('#section-tabs a.on[data-tab="tree"]') === 1 && await count('#section-tabs [data-tab]') === 5, 'الزر الخامس «الشجرة»');
  check((await keys()).filter(k => k.startsWith('o:')).join() === 'o:org_m,o:org_c,o:org_a,o:org_q,o:_none', 'الكيانات بترتيبها و«بلا كيان» آخراً', (await keys()).join());
  check((await keys()).every(k => /^(o|cn):/.test(k)), 'أول فتح: الكيانات إلى مجالسها، وما تحتها ليس في الصفحة');
  check(await page.$$eval('[data-gt="o:org_m"] > .gt-g > li', xs => xs.map(x => x.dataset.gt).join()) === 'cn:c_m_founding,cn:c_m_exec,cn:c_m_trustees', 'تأسيسي ثم تنفيذي ثم أمناء');
  check(!/المجلس الأمناء/.test(await page.locator(SEL).innerText()) && (await line('cn:c_m_trustees').innerText()).includes('مجلس الأمناء'), '«مجلس الأمناء» باسمه، والكيان لا يُعاد في اسمه');
  if (width < 500) check(await P.seen('o:org_m') && (await page.evaluate(() => { const t = document.querySelector('[data-gt="cn:c_m_founding"] .gt-name').getBoundingClientRect(), n = document.querySelector('.main-nav').getBoundingClientRect(); return t.bottom <= n.top && scrollY === 0; }))
    && await page.locator('.gt-tools').evaluate(x => x.getBoundingClientRect().height) < 120, 'أول الصفوف ظاهرة بلا تمرير، والأدوات صفّان');
  /* نقطة الحكم: الدرجة والجملة نفسها بصرياً وللقارئ */
  const tones = await page.$$eval('[data-gt]', xs => Object.fromEntries(xs.map(x => [x.dataset.gt, x.querySelector(':scope > .gt-row > .gt-dot')?.dataset.tone])));
  check(await page.$$eval('[data-gt]', xs => xs.every(x => x.getAttribute('aria-label').includes(x.querySelector(':scope > .gt-row > .gt-dot').title))), 'جملة الحكم في التلميح هي نفسها للقارئ');
  check(tones['o:_none'] === 'muted' && /موقوف/.test(await line('o:_none').locator('.gt-dot').getAttribute('title')), 'مكان كل أعماله موقوفة: «موقوف»');
  check(await page.evaluate(() => { const c = (k) => { const e = document.querySelector(`[data-gt="${k}"] > .gt-row`); return [e.querySelector('.gt-dot'), e.querySelector('.gt-name :is(a, b)')].map(x => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }); }; return ['o:org_m', 'o:_none'].every(k => { const [a, b] = c(k); return Math.abs(a - b) < 4; }); }), 'الاسم بمحاذاة نقطته، و«بلا كيان» كذلك');
  /* الأرقام */
  const root = await nums('[data-gt-root]'), head = await page.$$eval('.cn-nums [data-one="works"], .cn-nums [data-one="late"]', xs => xs.map(x => Number(x.dataset.n)));
  check(root.join() === head.join() && root[0] > 0 && root[1] > 0, 'الجذر = «أعمال» و«متأخر» في رأس الصفحة', `${root} ${head}`);
  const seats = await page.$$eval('[data-gt^="cn:"]', xs => Object.fromEntries(xs.map(x => [x.dataset.gt.slice(3), x.querySelector('.gt-seats b')?.textContent])));
  const byOrg = await page.$$eval('[data-gt^="o:"]', xs => Object.fromEntries(xs.map(x => [x.dataset.gt.slice(2), [x.dataset.n, x.dataset.late].join()])));
  await all();
  check(!(await sums(page)).length, 'مجموع الأبناء = الأب في كل مستوى', (await sums(page)).join(' '));
  check(await line('direct:c_c_exec').innerText().then(t => t.includes('على المجلس مباشرة')) && await count('[data-gt="direct:c_c_exec"] [data-gt="w:w_loose"]') === 1, 'عمل بلا محفظة «على المجلس مباشرة»');
  check(await row('w:w_done').getAttribute('data-dim') === 'done' && /منجز/.test(await line('w:w_done').innerText()), 'المنجز باهت بسببه وبلا عدّ');
  check(/متأخر \d+/.test(await line('w:w_m_exec_late').innerText()), 'سبب التأخر على العمل');
  /* المشترك */
  check(/🔗 يخدم: .*منظومة/.test(await line('w:w_a_exec_ok').innerText()) && await row('w:w_a_exec_ok').getAttribute('data-dim') === null, '🔗 في الموطن: يُعدّ و«يخدم: X»', await line('w:w_a_exec_ok').innerText());
  check(/من الأهلية/.test(await line('l:pf:pf_m_exec:w_a_exec_ok').innerText()), '🔗 في المكان المرتبط باسم كيان الموطن، وبلا عدّ');
  /* الوصول والمساحات */
  const a = await page.evaluate(() => { const t = [...document.querySelectorAll('[role="treeitem"]')];
    return { tab: t.filter(x => x.tabIndex === 0).length, stops: t.filter(x => [...x.querySelectorAll(':scope > .gt-row :is(a, button)')].some(b => b.tabIndex === 0)).length, level: t.every(x => +x.getAttribute('aria-level') === (() => { let n = 0; for (let e = x; e; e = e.parentElement) if (e.getAttribute?.('role') === 'treeitem') n++; return n; })()),
      group: t.every(x => (x.getAttribute('aria-expanded') === 'true') === !!x.querySelector(':scope > [role="group"]')), label: t.every(x => x.getAttribute('aria-label')),
      over: document.documentElement.scrollWidth - innerWidth, name: Math.min(...[...document.querySelectorAll('.t-work > .gt-row > .gt-main')].map(x => x.getBoundingClientRect().width)),
      small: [...document.querySelectorAll(innerWidth < 500 ? '.gt-tg:not(.none), .gt-name a, .gt-brand, .gt .gear-btn, .gt-strip button' : '.gt-tg:not(.none), .gt-brand, .gt .gear-btn')].map(x => x.getBoundingClientRect()).filter(r => r.width && (innerWidth < 500 ? r.width < 43.5 || r.height < 43.5 : r.width < 32 || r.height < 32)).length,
      split: [...document.querySelectorAll('.gt-name')].filter(x => { const i = x.querySelector('.gt-ic'), t = x.querySelector('a, b'); if (!i) return false; const a = i.getBoundingClientRect(), b = t.getBoundingClientRect(); return a.left < b.right - 1; }).length }; });
  check(a.tab === 1 && a.stops === 1 && a.level && a.group && a.label, 'tree/treeitem/group بمستوياتها، وصف واحد في مسار Tab', JSON.stringify(a));
  check(a.over <= 0 && a.name >= 200, `لا تمرير أفقي، وأعمق اسم ${Math.round(a.name)}px ≥ 200`, JSON.stringify(a));
  check(!a.small, width < 500 ? 'أهداف اللمس 44×44، ومنها الاسم والسهم' : 'أهداف الضغط كافية', String(a.small));
  check(!a.split, 'الأيقونة بجانب أول الاسم دائماً', String(a.split));
  /* ما يسمعه القارئ = ما يُرى */
  const say = (k) => row(k).getAttribute('aria-label');
  check(/منجز/.test(await say('w:w_done')) && /من الأهلية/.test(await say('l:pf:pf_m_exec:w_a_exec_ok')) && /يخدم: .*منظومة/.test(await say('w:w_a_exec_ok')) && /متأخر \d+/.test(await say('w:w_m_exec_late')) && /براند نبض/.test(await say('w:pp')),
    'اسم الصف للقارئ: المنجز، ومصدر 🔗، ومن يخدم، وسبب التأخر، والبراند', [await say('w:w_done'), await say('w:w_a_exec_ok')].join(' | '));
  await page.addScriptTag({ path: AXE });
  const axe = await page.evaluate(async () => (await window.axe.run('#app-root', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })).violations.map(v => v.id + ': ' + v.nodes.slice(0, 2).map(n => n.target).join(' ')));
  check(!axe.length, 'axe بلا مخالفات والكل مفتوح', axe.join(' | '));
  await page.evaluate(() => scrollTo(0, document.querySelector('[data-gt="cn:c_m_trustees"]').getBoundingClientRect().top + scrollY - 200)); await page.waitForTimeout(200);
  const top = await line('o:org_m').evaluate(x => x.getBoundingClientRect().top);
  check(top >= 0 && top < 120, 'اسم الكيان ملتصق أثناء النزول', String(top));
  /* لوحة المفاتيح: ← يفتح ويدخل، → يطوي ويصعد */
  await page.locator('[data-gt-none]').click(); await page.waitForTimeout(200);
  check((await keys()).length === 5, '«طيّ الكل» يبقي الكيانات وحدها');
  await row('o:org_m').focus();
  const press = async (k) => { await page.keyboard.press(k); return focused(); }, type = async (k) => { await page.evaluate(x => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: x, bubbles: true, cancelable: true })), k); return focused(); };
  await press('ArrowLeft'); check(await row('o:org_m').getAttribute('aria-expanded') === 'true', '← يفتح');
  check(await press('ArrowLeft') === 'cn:c_m_founding' && await press('ArrowDown') === 'cn:c_m_exec' && await press('ArrowUp') === 'cn:c_m_founding' && await press('ArrowRight') === 'o:org_m', '← يدخل، ↓↑ يتنقلان، → إلى الأب');
  check(await press('End') === 'o:_none' && await press('Home') === 'o:org_m' && await type('ب') === 'o:_none', 'Home/End والكتابة');
  await press('Home'); await press('ArrowRight'); check(await row('o:org_m').getAttribute('aria-expanded') === 'false', '→ يطوي');
  await press('Enter'); await page.waitForTimeout(600); check(/^#org\?o=org_m/.test(await P.hash()), 'Enter يفتح الصفحة', await P.hash());

  /* فرع أطول من الشاشة: صف الأب يظهر لا طرف فرعه، ولا صف تحت الشريط السفلي */
  await go(TOP, SEL); await all(); await row('o:org_m').focus(); await press('Home');
  { const hidden = []; for (let i = 0; i < 45; i++) { const k = await press('ArrowDown'); if (!await P.seen(k)) hidden.push(k); } check(!hidden.length, '↓ خمساً وأربعين مرة: الصف المركَّز ظاهر دائماً', hidden.slice(0, 4).join());
    if (width < 500) { const tag = await page.addStyleTag({ content: '.main-nav{ min-height:104px !important; }' }), under = [];   /* خط الهاتف المكبَّر: شريط سفلي أعلى */
      for (const key of ['ArrowUp', 'ArrowDown']) for (let i = 0; i < 20; i++) { const k = await press(key); if (!await P.seen(k)) under.push(k); }
      check(!under.length, 'وكذلك وشريط الهاتف أعلى (خط مكبَّر)', under.slice(0, 4).join()); await tag.evaluate(x => x.remove()); }
    await page.setViewportSize({ width, height: 420 }); await row('l:pf:pf_m_exec:w_a_exec_ok').evaluate(x => { x.focus({ preventScroll: true }); x.firstElementChild.scrollIntoView({ block: 'center', behavior: 'instant' }); });
    const gone = !await P.seen('pf:pf_m_exec'), at = await press('ArrowRight');
    check(gone && at === 'pf:pf_m_exec' && await P.seen(at), '→ إلى أب خارج الشاشة وفرعه أطول منها: صفه يظهر', at); await page.setViewportSize({ width, height: 844 }); }

  /* صفحة الكيان */
  await go('#org?o=org_m&f_o=org_m', '[data-og-tabs]');
  await page.locator('[data-og-tabs] a[data-tab="tree"]').click(); await page.waitForSelector(SEL); await page.waitForTimeout(300);
  check((await keys()).join() === 'cn:c_m_founding,cn:c_m_exec,cn:c_m_trustees' && await count('[data-og-tabs] a[data-tab]') === 5, 'التبويب الخامس: مجالس الكيان وحده', (await keys()).join());
  const cs = await page.$$eval('[data-tree] [data-gt^="cn:"]', xs => xs.map(x => [+x.dataset.n, +x.dataset.late]).reduce((s, x) => [s[0] + x[0], s[1] + x[1]], [0, 0]).join());
  check(cs === byOrg.org_m, 'مجموع مجالسه = صفه في الشجرة الكاملة', `${cs} ${byOrg.org_m}`);
  check(/الكيانات.*منظومة.*الشجرة/s.test(await page.locator('#page-crumbs').innerText()), 'المسار: الكيانات ← منظومة ← الشجرة');
  await page.selectOption('[data-org-switch]', 'org_a'); await page.waitForTimeout(700);
  check(/o=org_a/.test(await P.hash()) && /tab=tree/.test(await P.hash()) && (await keys())[0] === 'cn:c_a_founding', 'تبديل الكيان يبقي «الشجرة»', await P.hash());
  /* الأرقام نفسها في «الكيانات» وبطاقات المجالس، والحكم نفسه، وفي صفحة كل مجلس */
  await go('#councils?f_o=', '[data-entity]');
  const ent = await page.$$eval('[data-entity]', xs => xs.map(x => [x.dataset.entity, x.querySelector('[data-entity-verdict]')?.dataset.entityVerdict]).filter(x => x[1]));
  check(ent.length === 4 && ent.every(([id, t]) => tones['o:' + id] === t) && new Set(ent.map(x => x[1])).size > 1, 'نقطة كل كيان = حكمه في «الكيانات»', JSON.stringify([ent, tones]));
  const eb = await page.$$eval('[data-entity]', xs => Object.fromEntries(xs.map(x => [x.dataset.entity, { late: x.querySelector('[data-entity-num="late"]')?.dataset.n, councils: Object.fromEntries([...x.querySelectorAll('[data-council]')].map(c => [c.dataset.council, c.querySelector('.eb-w')?.textContent.replace(/\s+/g, ' ')])) }])));
  check(['org_m', 'org_c', 'org_a', 'org_q'].every(o => eb[o].late === byOrg[o].split(',')[1] && Object.values(eb[o].councils).reduce((s, t) => s + +(/أعمال (\d+)/.exec(t)?.[1] || 0), 0) === +byOrg[o].split(',')[0]), 'أعمال كل كيان ومتأخره = صفه في «الكيانات»', JSON.stringify([eb, byOrg]));
  const card = await page.$$eval('[data-council]', xs => xs.map(x => [x.dataset.council, x.querySelector('.eb-seats')?.innerText.match(/(\d+)\s*(?:من|\/)\s*(\d+)/)?.slice(1).join('/')]));
  check(card.length > 5 && card.every(([id, t]) => !t || t === seats[id]), 'المقاعد = بطاقة المجلس', JSON.stringify([card, seats]));
  if (mode === 'ops') { const off = [], cs2 = Object.keys(tones).filter(k => k.startsWith('cn:'));
    for (const k of cs2) { await go('#council?id=' + k.slice(3), '[data-verdict]'); const v = await page.getAttribute('[data-verdict]', 'data-verdict'); if (v !== tones[k]) off.push(`${k} ${tones[k]}≠${v}`); }
    check(cs2.length > 10 && !off.length, 'نقطة كل مجلس = حكم صفحته', off.join('، ')); }
  await done();
}

async function state(width) {
  TAG = `[حالة ${width}]`; console.log(TAG);
  const P = await open({ width }), { ctx, page, go, hash, row, line, count, keys, focused, toggle, all, done } = P;
  /* الفتح يضيف فرعه وحده */
  await page.evaluate(() => { window.__keep = document.querySelector('[data-gt="o:org_c"]'); window.__hero = document.querySelector('.cn-head'); });
  await toggle('cn:c_m_exec'); await toggle('pf:pf_m_exec'); await toggle('c:k_m_exec');
  check(await count('[data-gt="w:w_m_exec_ok"]') === 1 && await page.evaluate(() => window.__keep.isConnected && window.__hero.isConnected), 'الفتح لا يعيد رسم الصفحة');
  const opened = (await keys()).join();
  await page.locator('[data-gt-a="w:w_m_exec_ok"]').evaluate(x => x.scrollIntoView({ block: 'center' })); await page.waitForTimeout(150);
  const y = await page.evaluate(() => scrollY);
  await page.locator('[data-gt-a="w:w_m_exec_ok"]').click(); await page.waitForTimeout(700);
  check(/^#item\?id=w_m_exec_ok/.test(await hash()), 'الاسم يفتح صفحة العمل', await hash());
  await page.goBack(); await page.waitForSelector(SEL); await page.waitForTimeout(500);
  check((await keys()).join() === opened, 'الرجوع: المفتوح كما هو');
  check(Math.abs(await page.evaluate(() => scrollY) - y) < 60, 'والموضع', `${await page.evaluate(() => scrollY)} ${y}`);
  await page.evaluate(v => scrollTo(0, v), y); await page.reload(); await page.waitForSelector(SEL); await page.waitForTimeout(900);
  check((await keys()).join() === opened && Math.abs(await page.evaluate(() => scrollY) - y) < 60, 'إعادة التحميل: المفتوح والموضع', `${await page.evaluate(() => scrollY)} ${y}`);
  const other = await ctx.newPage(); await other.goto(base + '/' + TOP); await other.waitForSelector(SEL); await other.waitForTimeout(400);
  check(await other.$$eval('[data-gt]', xs => xs.every(x => /^(o|cn):/.test(x.dataset.gt))), 'نافذة أخرى بحالتها'); await other.close();

  /* البحث والفلتر في الرابط */
  await page.locator('[data-gt-filter] input[type="search"], [data-gt-filter] .fp-search input').first().fill('البوابه'); await page.waitForTimeout(700);
  check(/q=البوابه/.test(await hash()) && await count('[data-gt="w:w_deep"] mark') === 1 && await count('[data-gt="o:org_c"]') === 0, 'البحث في الرابط، والمطابق بآبائه معلَّماً', await hash());
  check((await keys()).join().startsWith('o:org_m,cn:c_m_exec,pf:pf_m_exec,c:k_m_exec,w:pp'), 'الآباء باقون', (await keys()).join());
  await page.reload(); await page.waitForSelector(SEL); await page.waitForTimeout(400);
  check(await count('[data-gt="w:w_deep"]') === 1, 'البحث باقٍ بعد التحميل');
  await go(TOP + '&q=لا-شيء-بهذا', '[data-gt-empty]');
  check(await count('[data-gt-empty] [data-gt-clear]') === 1, 'لا نتيجة: يقولها ويعرض المسح');
  await page.locator('[data-gt-clear]').click(); await page.waitForTimeout(300);
  check(!/q=/.test(await hash()) && await count('[data-gt="o:org_c"]') === 1, '«امسح الفلتر» يعيد الشجرة', await hash());
  await page.locator('[data-gt-filter] button:has-text("المتأخر فقط")').click(); await page.waitForTimeout(400);
  const late = await page.$$eval('.t-work', xs => xs.map(x => x.querySelector('.ln-h-chip')?.dataset.h));
  check(/late=1/.test(await hash()) && late.length > 0 && late.every(x => x === 'late') && await count('[data-gt="o:_none"]') === 0, '«المتأخر فقط»', late.join());
  await page.locator('[data-gt-filter] button:has-text("المتأخر فقط")').click(); await page.waitForTimeout(300);
  await page.locator('[data-gt-filter] button:has-text("يشمل المؤرشف")').click(); await page.waitForTimeout(400); await all();
  check(/arch=1/.test(await hash()) && await row('w:w_arch').getAttribute('data-dim') === 'archived' && /مؤرشف/.test(await line('w:w_arch').innerText()), '«يشمل المؤرشف»: باهت بلا عدّ');
  await go(TOP + '&f_c=c_m_exec,'); check((await keys()).filter(k => k.startsWith('cn:')).join() === 'cn:c_m_exec', 'مجلس بعينه من الرابط القديم', (await keys()).join());

  /* «مجلس بعينه» و«محفظة بعينها» خرجا من اللوحة: شريط السياق فيه الاثنان. والرابط القديم يصفّي بشارة واحدة تُزال */
  await go(TOP + '&f_pf=pf_c_exec', SEL);
  check((await keys()).filter(k => /^(cn|pf):/.test(k)).join() === 'cn:c_c_exec,pf:pf_c_exec' && await count('[data-gt-filter] :is([data-g="pf"], [data-g="c"])') === 0 && /محفظة النمو/.test(await page.locator('.lv-filter').innerText()) && await count('.fp-pill') === 0, 'محفظة من رابط قديم: تصفّي بشارة واحدة باسمها', (await keys()).join());
  await page.locator('[data-gt-filter] [data-clear]').click(); await page.waitForTimeout(700);
  check(!/f_pf=/.test(await hash()) && await count('.lv-filter') === 0 && (await keys()).includes('o:org_q'), 'و«مسح الفلاتر» يزيلها من الاثنين', await hash());
  /* «بلا خطة» القديم: لا وسم له في الشريط، فيصفّي بشارته */
  await go('#map?mt=tree&f_o=&f_s=noplan', '[data-tree]'); await page.waitForTimeout(300);
  check(/vs=noplan/.test(await hash()) && /بلا خطة/.test(await page.locator('.fp-pill').innerText()) && await page.$$eval('.t-work .ln-h-chip', xs => xs.length > 0 && xs.every(x => x.dataset.h === 'noplan')), 'f_s=noplan القديم يصفّي بشارة «بلا خطة»', await hash());
  await page.locator('.fp-pill').click(); await page.waitForTimeout(400); check(!/vs=/.test(await hash()) && await count('.fp-pill') === 0, 'وتُزال');

  /* at= */
  await go(TOP + '&at=item:w_a_trustees_risk', '[data-gt="w:w_a_trustees_risk"]');
  const box = await line('w:w_a_trustees_risk').boundingBox();
  check(await focused() === 'w:w_a_trustees_risk' && box.y > 0 && box.y < 844, 'at= يفتح الطريق وينزل ويركّز', `${await focused()} ${box?.y}`);
  /* مرة واحدة: الفترة والرجوع لا يعيدان إليه */
  await all(); const top = () => page.evaluate(() => Math.round(scrollY));
  await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' })); await page.waitForTimeout(150);
  await go(TOP + '&at=item:w_m_trustees_ok', '[data-gt="w:w_m_trustees_ok"]'); await page.goBack(); await page.waitForTimeout(700);
  check(Math.abs(await top() - 300) < 60, 'الرجوع إلى رابط at= قديم: حيث كان المستخدم', String(await top()));
  await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' })); await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelector('[data-cx-y2027]').click()); await page.waitForTimeout(800); check(/per=/.test(await hash()) && Math.abs(await top() - 300) < 60, 'وتغيير الفترة لا يقفز إليه', `${await top()} ${await hash()}`);
  /* موضع التحميل لزيارته وحدها */
  await go(TOP, SEL); await all(); await page.evaluate(() => scrollTo({ top: 1500, behavior: 'instant' })); await page.waitForTimeout(150); await page.reload(); await page.waitForSelector(SEL); await page.waitForTimeout(700);
  await go('#home?f_o='); await page.reload(); await page.waitForTimeout(900); await go(TOP, SEL); check(await top() < 50, 'أول فتح بعد تحميل صفحة أخرى يبدأ من الأعلى', String(await top()));
  { const f = await ctx.newPage(); await f.goto(base + '/' + ORG + '&at=item:w_m_trustees_ok'); await f.waitForSelector('[data-tree] .gear-btn'); await f.waitForTimeout(500);
    check(await f.evaluate(() => document.activeElement?.dataset?.gt) === 'w:w_m_trustees_ok', 'ورابط at= في نافذة جديدة: التركيز باقٍ بعد وصول الأفعال'); await f.close(); }
  await go(TOP + '&at=item:zz'); check(await count('[data-gt-missing]') === 1, 'at لعنصر غير متاح: تنبيه بلا اسم');

  /* الإبراز */
  await go(TOP); await page.locator('[data-gt-none]').click(); await go(TOP + '&hb=br_n');
  check(await count('.gt-i.hb') === 2 && /نبض: موضعان · مجلسان/.test(await page.locator('[data-gt-hb]').innerText()), 'hb يفتح كل مواضع البراند بعددها ومجالسه', await page.locator('[data-gt-hb]').innerText().catch(() => ''));
  await page.locator('[data-hb-off]').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  check(await focused() !== '' && await page.evaluate(() => document.activeElement !== document.body), 'والتركيز لا يسقط بعد الإلغاء', await focused());
  check(!/hb=/.test(await hash()) && await count('.gt-i.hb') === 0, 'إلغاء الإبراز');
  await all(); await page.locator('[data-gt="w:pp"] > .gt-row [data-hb]').click(); await page.waitForTimeout(250);
  check(/hb=br_n/.test(await hash()) && await count('.gt-i.hb') === 2, '◆ على العمل يبرز');
  check(await page.evaluate(() => document.activeElement?.dataset.hb === 'br_n' && !!document.activeElement.closest('[data-gt="w:pp"]')) && await P.seen('w:pp') && await page.locator('[data-hb-off]').evaluate(x => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight; }), 'والتركيز على زره، وعدد المواضع وإلغاؤه في المعروض');
  await page.locator('[data-hb-off]').click(); await page.locator('[data-flag="late"]').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  check(await page.evaluate(() => document.activeElement?.dataset.flag) === 'late', '«المتأخر فقط» يبقي التركيز على زره'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);

  /* الفترة: خارجها باهت بسببه */
  await go('#councils?gv=tree&f_o=&xt=product'); await all();
  check(await row('w:w_m_exec_ok').getAttribute('data-dim') === 'out' && await count('[data-gt="w:w_m_exec_ok"] [data-out]') === 1 && !(await sums(page)).length, 'خارج الوسم باهت بسببه وبلا عدّ');
  check(/منتج|الفلتر|الفترة/.test(await row('w:w_m_exec_ok').getAttribute('aria-label')), 'والقارئ يسمع السبب', await row('w:w_m_exec_ok').getAttribute('aria-label'));
  /* مجلس في شريط السياق: ما لا أعمال فيه يُطوى في سطر، وبزر يعود */
  await go('#councils?gv=tree&f_o=&xc=c_m_exec', SEL); await all();
  const shown = (await keys()).filter(k => /^(o|cn):/.test(k)).join(), hid = await page.locator('[data-gt-hidden]').innerText();
  check(shown === 'o:org_m,cn:c_m_exec' && /أُخفي \d+ مكاناً بلا أعمال ضمن الفلتر/.test(hid), 'مجلس في السياق: الأماكن بلا أعمال مخفية بعددها', `${shown} | ${hid}`);
  await page.locator('[data-gt-empties]').click(); await page.waitForTimeout(300);
  check((await keys()).includes('o:org_q') && await page.evaluate(() => 'gtEmpties' in (document.activeElement?.dataset || {})), '«أظهرها» يعيدها'); await page.locator('[data-gt-empties]').click(); await page.waitForTimeout(200);
  /* مع البحث: المخفي يُعدّ مما طابق البحث وحده، ولا سطر حين لا يخفي شيئاً (state-numbers-1) */
  await go('#councils?gv=tree&f_o=&xc=c_m_exec&q=' + encodeURIComponent('البوابة'), SEL); check(await count('[data-gt-hidden]') === 0 && (await keys()).includes('w:w_deep'), 'بحث لا يخفي الشريط من نتيجته شيئاً: بلا سطر «أُخفي»', await page.locator('[data-gt-hidden]').innerText({ timeout: 300 }).catch(() => ''));
  await go('#councils?gv=tree&f_o=&xc=c_m_exec&f_c=c_m_exec,c_m_trustees', SEL); await all(); { const n = Number((await page.locator('[data-gt-hidden]').innerText()).match(/\d+/)?.[0]), placesBefore = (await keys()).filter(k => /^(o|cn|pf|c):/.test(k)).length; await page.locator('[data-gt-empties]').click(); await page.waitForTimeout(300); await all();
    const more = (await keys()).filter(k => /^(o|cn|pf|c):/.test(k)).length; check(n > 0 && n < parseInt(hid.match(/\d+/)[0], 10) && more === n + placesBefore && more > placesBefore, 'ومع فلتر المجالس: العدد مما أبقاه الفلتر وحده، و«أظهرها» يظهره كله', [n, placesBefore, more].join()); await page.locator('[data-gt-empties]').click(); await page.waitForTimeout(200); }
  /* صف وصل إليه الرابط يبقى في سياقه وحده، لا بعد تغيّر السياق (state-numbers-5) */
  await go('#councils?gv=tree&f_o=&per=&xc=&at=item:w_a_trustees_risk', SEL); check(await focused() === 'w:w_a_trustees_risk', 'الرابط ينزل إلى الصف'); await go('#councils?gv=tree&f_o=&xc=c_m_exec', SEL);
  check((await keys()).filter(k => /^(o|cn):/.test(k)).join() === shown && await page.locator('[data-gt-hidden]').innerText() === hid, 'وتغيير السياق بعده يخفيه مع غيره، والعدد كما كان', (await keys()).filter(k => /^(o|cn):/.test(k)).join());
  /* مجلس الشريط غير مجلس الرابط: التنبيه القائم يقولها، هنا وفي صفحة الكيان */
  for (const h of ['#councils?gv=tree&f_o=&xc=c_m_exec&f_c=c_m_trustees,', ORG + '&xc=c_m_exec&f_c=c_m_trustees']) { await go(h, '[data-tree]'); check(await count('[data-cx-clash]') === 1, 'تعارض المجلسين يُقال: ' + h.split('?')[0], await hash()); }
  await done();
}

async function acts(width) {
  TAG = `[أفعال ${width}]`; console.log(TAG);
  const P = await open({ width }), { page, go, row, line, count, keys, nums, focused, all, toggle, done } = P;
  await toggle('cn:c_m_exec'); await toggle('pf:pf_m_exec'); await toggle('c:k_m_exec');
  const gear = async (key) => { await line(key).evaluate(x => x.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(200); await line(key).locator('.gear-btn').click(); await page.waitForTimeout(200); return page.locator('body > .gear-pop .gear-item').allInnerTexts(); };
  const pick = async (key, text) => { await gear(key); await page.locator('body > .gear-pop .gear-item').filter({ hasText: text }).first().click(); await page.waitForTimeout(500); };
  const W = await gear('w:w_m_exec_ok');
  check(['افتح صفحته', 'اربطه', 'انقله إلى محفظة', 'انقله إلى مفهوم'].every(t => W.some(x => x.includes(t))) && !W.some(x => /حذف|احذف|أرشف/.test(x)), 'قائمة العمل، بلا حذف', W.join('، '));
  await page.keyboard.press('Escape');
  check(await count('[data-tree] [draggable="true"], [data-tree] .drag-handle') === 0, 'بلا سحب');
  /* النقل: خطة واحدة. الصف ينتهي حيث قالت النافذة، ومعه ما تحته، و«تراجع» واحد يعيد كل سجل، والتركيز على الصف في الحالتين */
  const dlg = page.locator('.modal[data-open="true"]'), F = ['parent_id', 'parent_item_id', 'portfolio_id', 'portfolio_override_id', 'council_id'];
  const snap = () => page.evaluate(f => { const d = JSON.parse(localStorage.getItem('manzuma_wb_v4')); return JSON.stringify(['concepts', 'products', 'initiatives', 'projects', 'formations'].flatMap(t => (d[t] || []).filter(x => !x.is_default_line).map(x => [x.id, ...f.map(k => x[k] ?? null)]))); }, F);
  const parentOf = (key) => page.evaluate(k => document.querySelector(`[data-gt="${k}"]`)?.parentElement.closest('[data-gt]')?.dataset.gt || '', key);
  const move = async (key, text, dest) => { await pick(key, text); const t = await dlg.innerText(); const first = await dlg.locator('select').inputValue(); await dlg.locator('select').selectOption(dest); const to = await dlg.locator('[data-mv-to]').innerText();
    await dlg.getByRole('button', { name: 'انقل', exact: true }).click(); await page.waitForTimeout(900); return { t, first, to, toast: await page.locator('.toast-undo .tu-msg').last().innerText({ timeout: 600 }).catch(() => '') }; };
  const undo = async () => { await page.locator('.toast-undo .tu-btn').last().click(); await page.waitForTimeout(900); };
  const landed = async (key) => await focused() === key && await P.seen(key);
  const was = await snap(), wasNums = (await nums('[data-gt-root]')).join();
  await toggle('c:k_mv');
  { const m = await move('w:w_mv1', 'انقله إلى مفهوم', 'k_two');
    check(m.first === '' && /من[\s\S]*منظومة · المجلس التنفيذي[\s\S]*مفهوم للنقل/.test(m.t) && /مفهوم الشراكات/.test(m.to), 'المعاينة: من مكانه الحالي إلى المختار، والاختيار الأول فارغ', JSON.stringify(m));
    check(await parentOf('w:w_mv1') === 'c:k_two' && await landed('w:w_mv1') && await count('[data-gt="w:pp"]') === 1, 'عمل بمحفظة صريحة ينتقل فعلاً، ويُفتح إليه ويُركَّز، والمفتوح باقٍ', `${await parentOf('w:w_mv1')} ${await focused()}`);
    check(/مفهوم الشراكات/.test(m.toast), 'والرسالة تسمّي الوجهة', m.toast);
    await undo(); check(await snap() === was && await parentOf('w:w_mv1') === 'c:k_mv' && await landed('w:w_mv1'), '«تراجع» يعيده وعليه التركيز', await focused()); }
  { const m = await move('w:w_mv1', 'انقله إلى مفهوم', 'k_loose');
    check(await parentOf('w:w_mv1') === 'c:k_loose' && (await P.db('projects', 'w_mv1')).portfolio_override_id == null && /CMO/.test(m.to), 'وإلى مفهوم في كيان آخر بلا محفظة: لا تشده محفظته القديمة', await parentOf('w:w_mv1')); await undo(); check(await snap() === was, 'والتراجع كامل'); }
  await toggle('w:p_mv');
  { const m = await move('w:p_mv', 'انقله إلى محفظة', 'pf_a_exec');
    check(/ابن المنتج/.test(m.t) && await parentOf('w:w_mvk') === 'w:p_mv' && await page.evaluate(() => !!document.querySelector('[data-gt="pf:pf_a_exec"] [data-gt="w:p_mv"]')) && await landed('w:p_mv'), 'المنتج إلى محفظة كيان آخر ومعه عمله', `${await parentOf('w:p_mv')} ${await parentOf('w:w_mvk')}`); await undo(); check(await snap() === was, 'والتراجع يعيد الاثنين'); }
  { const m = await move('c:k_mv', 'انقله إلى محفظة', 'pf_a_exec'), c = await P.db('concepts', 'k_mv');
    check(/يبقى/.test(await m.t) && /عمل محفظته أخرى/.test(m.t), 'المفهوم: ما يبقى وسببه في المعاينة', m.t.slice(0, 400));
    check(c.portfolio_id === 'pf_a_exec' && c.council_id === 'c_a_exec' && await parentOf('c:k_mv') === 'pf:pf_a_exec' && await parentOf('w:w_mv1') === 'c:k_mv' && await parentOf('w:p_mv') === 'c:k_mv' && await landed('c:k_mv'), 'المفهوم إلى مجلس آخر ومعه أعماله ذات المحفظة الصريحة', JSON.stringify([c.council_id, await parentOf('w:w_mv1'), await focused()]));
    check((await nums('[data-gt-root]')).join() === wasNums, 'ولا رقم ضاع في الجذر'); await undo(); check(await snap() === was && await landed('c:k_mv'), 'و«تراجع» واحد يعيد كل شيء'); }
  /* خطوة مرفوضة في المنتصف: يعود ما نُفِّذ، والرسالة تقولها */
  await page.evaluate(() => { const st = window.__mw.store; window.__act = st.actUpdate; let n = 0; st.actUpdate = function (...a) { if (++n === 2) throw new Error('رفض الخادم'); return window.__act.apply(this, a); }; });
  await move('c:k_mv', 'انقله إلى محفظة', 'pf_a_exec');
  check(await snap() === was && /رفض الخادم[\s\S]*أُعيد/.test((await page.locator('.toast').allInnerTexts()).join('\n')), 'رفض خطوة: لا مفهوم نُقل بنصف أعماله، وتُقال', (await page.locator('.toast').allInnerTexts()).join(' | '));
  await page.evaluate(() => { window.__mw.store.actUpdate = window.__act; });
  /* دون اتصال: النقل والتراجع عبر الطابور، والنتيجة على الخادم بعد العودة */
  await page.context().setOffline(true); await move('c:k_mv', 'انقله إلى محفظة', 'pf_a_exec');
  check(await parentOf('w:w_mv1') === 'c:k_mv' && await parentOf('c:k_mv') === 'pf:pf_a_exec' && await snap() === was && await page.evaluate(() => window.__mw.outbox.list().length) > 1, 'دون اتصال: ظاهر هنا ومنتظر في الطابور');
  await page.context().setOffline(false); await page.waitForFunction(() => !window.__mw.outbox.list().length, null, { timeout: 15000 }); await page.waitForTimeout(500);
  { const c = await P.db('concepts', 'k_mv'), w = await P.db('projects', 'w_mv1'); check(c.council_id === 'c_a_exec' && w.portfolio_override_id === 'pf_a_exec', 'ثم وصل كله'); }
  await page.context().setOffline(true); await undo(); await page.context().setOffline(false); await page.waitForFunction(() => !window.__mw.outbox.list().length, null, { timeout: 15000 }); await page.waitForTimeout(500);
  check(await snap() === was, 'و«تراجع» دون اتصال يعيد كل شيء بعد العودة');
  /* ومن صفحة المفهوم نفسها بالخطة نفسها */
  await go('#concept?id=k_mv', '.gear-btn'); await page.locator('.gear-btn').first().click(); await page.locator('body > .gear-pop .gear-item').filter({ hasText: 'محفظة' }).first().click(); await page.waitForTimeout(400);
  await dlg.locator('select[data-name="dest"]').selectOption('pf_q_exec'); await dlg.getByRole('button', { name: 'انقل', exact: true }).click(); await page.waitForTimeout(900);
  { const c = await P.db('concepts', 'k_mv'), w = await P.db('projects', 'w_mv1'); check(c.council_id === 'c_q_exec' && w.portfolio_override_id === 'pf_q_exec', 'ومن صفحة المفهوم: المجلس والأعمال معه', JSON.stringify([c.council_id, w.portfolio_override_id])); }
  await undo(); check(await snap() === was, 'وتراجعها كامل');
  await go(TOP, SEL); await all();
  /* ربط: المكان معبّأ، والعدّ لا يتغير */
  const before = (await nums('[data-gt-root]')).join();
  await pick('w:w_m_exec_ok', 'اربطه');
  check(await page.locator('dialog[open], [role="dialog"]').last().innerText().then(t => /اربط «/.test(t)), 'الربط بالمنتقي القائم');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  /* الإضافة: ما يصح تحت الصف وحده */
  const lv = async (key) => { await pick(key, 'أضف تحته'); const x = await page.$$eval('.qc-modal [data-level], .qc-modal [data-new-entity]', xs => xs.map(b => b.dataset.level || 'entity').join()); const t = await page.locator('[role="dialog"]').last().innerText(); await page.keyboard.press('Escape'); await page.waitForTimeout(250); return x || t; };
  check(await lv('pf:pf_m_exec') === 'initiative,project,concept' && await lv('c:k_two') === 'initiative,project,product' && await lv('w:pp') === 'initiative,project', 'المستويات بحسب الصف: لا خط تحت مفهوم ولا كيان من صف');
  check(/مشروع/.test(await lv('w:ini')) && !(await gear('w:w_deep')).some(x => x.includes('أضف تحته')), 'تحت المبادرة مشروع مباشرة، ولا إضافة تحت المشروع'); await page.keyboard.press('Escape');
  /* مجلس ومحفظة جديدان: الصف الجديد في المعروض وعليه التركيز، وبـ«تراجع» */
  await pick('o:org_m', 'أضف مجلساً');
  check(await page.locator('dialog[open], [role="dialog"]').last().locator('select, input').evaluateAll(xs => xs.some(x => x.value === 'org_m')), 'مجلس جديد وكيانه معبّأ');
  for (const [key, text, name, pre] of [[null, '', 'مجلس الاختبار', 'cn:'], ['cn:c_m_exec', 'أضف محفظة', 'محفظة الاختبار', 'pf:']]) {
    if (key) await pick(key, text);
    await dlg.locator('[data-name="name_ar"]').fill(name); await dlg.locator('#modal-confirm').click(); await page.waitForTimeout(1000);
    const f = await focused(); check(f.startsWith(pre) && (await line(f).innerText()).includes(name) && await P.seen(f), `«${name}»: الصف الجديد ظاهر وعليه التركيز`, f);
    check(await page.locator('.toast', { hasText: name }).count() === 1, 'برسالة واحدة فيها «تراجع»'); await undo(); check(await count(`[data-gt="${f}"]`) === 0 && await page.evaluate(() => document.activeElement !== document.body), 'و«تراجع» يزيله', await focused());
  }
  /* «أضف تحته…» يفتح صفحة الجديد: الرجوع ينزل إلى صفه مفتوحاً وعليه التركيز، و«تراجع» إلى أبيه؛ والإلغاء لا يغيّر الموضع (state-numbers-3) */
  { const make = async (cancel) => { await pick('pf:pf_c_exec', 'أضف تحته'); await page.locator('.qc-modal [data-level="concept"]').click(); await page.waitForTimeout(400); if (!cancel) await dlg.last().locator('[data-name="name"]').fill('خط جديد من الشجرة'); await dlg.last().locator(cancel ? '#modal-cancel' : '#modal-confirm').click(); await page.waitForTimeout(900); };
    await go('#home?f_o='); await go('#councils?gv=tree&f_o=', SEL);  if (!await count('[data-gt="pf:pf_c_exec"]')) await toggle('cn:c_c_exec');
    await make(true); await go('#home?f_o='); await page.goBack(); await page.waitForTimeout(800); const kept = await focused();
    await make(false); check(/^#concept\?id=/.test(await P.hash()), 'الإضافة تفتح صفحته كما كانت', await P.hash()); check(kept !== 'pf:pf_c_exec', 'والإلغاء قبله بلا أثر على العودة', kept); const id = 'c:' + (await P.hash()).match(/id=([^&]+)/)?.[1];
    await page.goBack(); await page.waitForTimeout(1000); check(await landed(id) && await parentOf(id) === 'pf:pf_c_exec', 'والرجوع ينزل إلى صفه مفتوحاً وعليه التركيز', await focused());
    await undo(); check(await count(`[data-gt="${id}"]`) === 0 && await focused() === 'pf:pf_c_exec', 'و«تراجع» ينزل إلى أبيه', await focused());
    await row('o:org_m').focus(); await go('#home?f_o='); await page.goBack(); await page.waitForTimeout(800); check(await focused() === 'o:org_m', 'ومرة واحدة: عودة لاحقة لا تقفز إليه', await focused()); }
  /* «＋ مجلس» في صفحة الكيان: لا صف له في شجرة نفسه بديلاً، فالتركيز لا يضيع (state-numbers-4) */
  await go(ORG, SEL); await page.locator('[data-new-council]').first().click(); await page.waitForTimeout(400); await dlg.locator('[data-name="name_ar"]').fill('مجلس من الصفحة'); await dlg.locator('#modal-confirm').click(); await page.waitForTimeout(1100);
  { const f = await focused(); check(f.startsWith('cn:'), 'مجلس جديد من صفحة الكيان: على صفه', f); await undo(); await page.waitForTimeout(300); check(/^(cn|o|pf|c|w):/.test(await focused()) && await focused() !== f, 'وبعد «تراجع» التركيز على صف في الشجرة لا على الصفحة', await focused()); }
  await go(TOP, SEL); await all();
  /* المؤرشف وما تحته: للقراءة */
  await go(TOP + '&arch=1', SEL); await all(); check(await count('[data-gt="w:w_arch"] .gear-btn') === 0, 'العمل المؤرشف بلا قائمة'); await go(TOP, SEL); await all();
  check((await gear('cn:c_m_exec')).some(x => x.includes('انقله إلى كيان')), 'المجلس ينتقل إلى كيان'); await page.keyboard.press('Escape');
  check((await gear('pf:pf_m_exec')).some(x => x.includes('انقلها إلى مجلس')), 'والمحفظة إلى مجلس'); await page.keyboard.press('Escape');
  check((await nums('[data-gt-root]')).join() === before, 'الأرقام كما كانت');
  /* المرتبط يفتح موطنه */
  await pick('l:pf:pf_m_exec:w_a_exec_ok', 'اعرضه في موطنه');
  check(await P.focused() === 'w:w_a_exec_ok', '«اعرضه في موطنه» ينزل إليه', await P.focused());
  await go(TOP + '&f_pf=pf_m_exec', SEL); await all(); await pick('l:pf:pf_m_exec:w_a_exec_ok', 'اعرضه في موطنه'); await page.waitForTimeout(700);
  check(await landed('w:w_a_exec_ok') && !/f_pf=/.test(await P.hash()), 'وفلتر يخفي موطنه يُمسح له', await P.hash() + ' ' + await focused());
  await go(ORG, SEL); await all(); await pick('l:pf:pf_m_exec:w_a_exec_ok', 'اعرضه في موطنه'); await page.waitForTimeout(700);
  check(/^#councils\?gv=tree/.test(await P.hash()) && await P.focused() === 'w:w_a_exec_ok', 'ومن صفحة كيان: في الشجرة الكاملة', await P.hash() + ' ' + await P.focused());
  /* «الإدارة ← نقل المحدد»: الخطة نفسها، فالخط يأخذ مجلسه وأعماله */
  if (width > 500) { await go('#tags?council=c_m_exec', '[data-sel="line:k_mv"]'); await page.locator('[data-sel="line:k_mv"]').check(); await page.locator('.bulk-bar [data-bulk="move"]').click(); await page.waitForTimeout(300);
    await dlg.locator('[data-name="pf"]').selectOption('pf_a_exec'); await dlg.locator('#modal-confirm').click(); await page.waitForTimeout(900);
    const c = await P.db('concepts', 'k_mv'), w = await P.db('projects', 'w_mv1'); check(c.council_id === 'c_a_exec' && w.portfolio_override_id === 'pf_a_exec' && (await P.db('projects', 'w_mv2')).portfolio_override_id === 'pf_m_founding', 'نقل المحدد في الإدارة بالخطة نفسها', JSON.stringify([c, w])); }
  await done();
  /* القيادة والمشاهد: قراءة */
  for (const [n, o] of [['القيادة', { mode: 'lead' }], ['مشاهد', { access: { role: 'viewer', views: ['tree', 'portfolios'], all_councils: true, rows: [] } }]]) {
    const Q = await open({ width, ...o }); await Q.all();
    const g = await Q.page.$$eval('[data-tree] .gear-btn', xs => xs.length);
    check(g === 0 && await Q.count('[data-tree] [data-new-entity]') === 0, `${n}: بلا قائمة ولا إضافة`, String(g));
    await Q.done();
  }
}

async function old(width) {
  TAG = `[روابط ${width}]`; console.log(TAG);
  const P = await open({ width }), { page, go, hash, count, keys, done } = P;
  for (const [from, to] of [['#tree', '#councils?gv=tree&f_o='], ['#tree?mode=big&f_o=', '#councils?gv=tree&f_o='], ['#map?mt=tree&f_o=&q=ملتقى&arch=1', '#councils?gv=tree&f_o=&q=ملتقى&arch=1'],
    ['#map?mt=tree&f_o=org_m&hb=br_n', '#org?o=org_m&f_o=org_m&hb=br_n&tab=tree'], ['#map?mt=tree&f_o=&key=council:c_a_exec', '#councils?gv=tree&f_o=&at=council:c_a_exec'], ['#councils?gv=tree&f_o=org_c', '#org?o=org_c&gv=&f_o=org_c&tab=tree']]) {
    await go("#home?f_o=");
    await go(from, SEL); const h = await hash(), q = (x) => [...new URLSearchParams(x.split('?')[1])].filter(([, v]) => v).map(x => x.join('=')).sort().join('&');
    check(h.split('?')[0] === to.split('?')[0] && q(h) === q(to) && await count(SEL) === 1, `${from} ← قفزة واحدة`, h);
    await page.goBack(); await page.waitForTimeout(500); check(/^#home/.test(await hash()), 'والرجوع لا يعود إلى القديم', await hash());
  }
  /* المداخل */
  await go('#map?f_o=org_m&key=item:w_m_exec_ok', '[data-tv="all"]');
  check((await page.getAttribute('[data-tv="all"]', 'href')).startsWith('#org?o=org_m'), '«الشجرة كاملة» من الخريطة');
  await page.locator('[data-tv="all"]').click(); await page.waitForSelector(SEL); await page.waitForTimeout(500);
  check(await P.focused() === 'w:w_m_exec_ok', 'وتنزل إلى العنصر نفسه', await P.focused() + ' ' + (await keys()).length);
  await go('#board?v=matrix&f_o='); const loose = await page.$$eval('.bd-loose a', xs => xs.map(x => x.getAttribute('href')));
  check(!loose.length || loose.every(h => h.startsWith('#councils?gv=tree')), 'صفوف «بلا محفظة» إليها', loose.join());
  await go('#org?o=org_m&f_o=org_m&look=tree', '.vs'); check(await count('.vs a[href^="#org?o=org_m"][href*="tab=tree"]') === 1, 'و«منظور»');
  await page.keyboard.press('Control+k'); await page.waitForTimeout(300); await page.keyboard.type('الشجرة'); await page.waitForTimeout(500);
  check(!/الشجرة الكبرى/.test(await page.evaluate(() => document.body.innerText)), 'لا «الشجرة الكبرى» في الأوامر');
  await page.keyboard.press('Enter'); await page.waitForTimeout(700); check(/gv=tree|tab=tree/.test(await hash()), 'لوحة الأوامر تفتحها', await hash());
  /* تغيير المستوى يحملها كبقية الأزرار */
  await go(ORG, SEL); await go('#councils?gv=tree&f_o=', SEL); check((await keys()).includes('o:org_c'), 'من الكيان إلى الكل');
  await done();
}

async function acc(width) {
  const V = (views, more = {}) => ({ role: 'viewer', all_councils: true, rows: [], views, ...more });
  let all = null;
  for (const [name, access, want] of [
    ['المالك', null, { tab: 1 }],
    ['مقيَّد بمجلس', { role: 'viewer', views: ['tree', 'portfolios'], rows: [{ council_id: 'c_m_exec', role: 'viewer' }] }, { tab: 1, only: 'cn:c_m_exec' }],
    ['«الشجرة» وحدها', V(['tree']), { tab: 1, same: true }],
    ['محرر في مجلس ومقترِح في الحالي', { role: 'editor', views: null, rows: [{ council_id: 'c_m_exec', role: 'contributor' }, { council_id: 'c_c_exec', role: 'editor' }] }, { tab: 1, mix: true }],
    ['«المحافظ» وحدها', V(['portfolios']), { tab: 0 }],
    ['لا واحدة', V(['workbench']), { tab: 0 }]]) {
    TAG = `[صلاحية ${width} ${name}]`; console.log(TAG);
    const P = await open({ width, access, start: '#councils?f_o=', sel: '.cn-page' }), { page, go, hash, count, keys, done } = P;
    check(await count('#section-tabs [data-tab="tree"]') === want.tab, want.tab ? 'الزر ظاهر' : 'لا زر');
    await go(TOP); check(await count(SEL) === want.tab && (want.tab || await count('.cn-page')) === 1, want.tab ? 'الشجرة تفتح' : 'الرابط يفتح «الكيانات» بلا صفحة ميتة');
    if (want.tab) { await P.all();
      const t = await page.locator('[data-tree]').evaluate(x => x.outerHTML);
      /* كان يُثبت أن «الشجرة» وحدها بلا محافظ ولا أعمال؛ والقرار ردّ ما كان لصاحبها في الشجرة القديمة: الصفوف والأرقام كلها كما يراها المالك، ولا رابط إلى صفحة محفظة ترتدّ */
      const mine = await page.$$eval('[data-gt]', xs => xs.map(x => [x.dataset.gt, x.dataset.n, x.dataset.late].join('/')).join());
      if (!access) all = mine;
      if (want.same) { check(mine === all && /أعمال <b>/.test(t), 'كل المحافظ والمفاهيم والأعمال وأرقامها كما كانت له');
        check(await count('[data-tree] a[href^="#portfolio"]') === 0 && await count('[data-gt^="pf:"]') > 0, 'واسم المحفظة بلا رابط إلى صفحة لا يفتحها');
        await go(TOP + '&f_b=br_n', SEL); await P.all(); check((await keys()).includes('w:pp') && (await keys()).includes('w:w_loose'), 'وعلى مستوى البراند أعماله', (await keys()).join());
        await go('#councils?f_o=', '[data-entity]'); check(await count('.cn-nums li') === 0 && await count('[data-entity-num="late"]') === 0, 'ولا يتسع شيء خارج الشجرة: «الكيانات» بلا أرقام أعمال'); await go(TOP, SEL); await P.all(); }
      /* ⚙ بمجلس الصف لا بالمجلس الحالي: مقترِح في الحالي ومحرر في غيره (صلاحيات الخادم نفسها) */
      if (want.mix) { await page.evaluate(async (a) => { const { AuthManager } = await import('/js/auth.js'), st = window.__mw.store, A = new AuthManager(null);
          A.user = { id: 'u1', email: 'u@x' }; A.role = a.role; A.allowedViews = null; A.councilRows = a.rows; A.orgOf = (c) => st.full.councils.find(x => x.id === c)?.org_id ?? null; st.auth = A; st.setCouncil('c_m_exec'); }, access);
        await go('#home?f_o='); await go(TOP, SEL); await P.all(); await page.waitForTimeout(300); const g = (k) => count(`[data-gt="${k}"] > .gt-row .gear-btn`);
        check(await page.evaluate(() => window.__mw.store.isProposer && !window.__mw.store.canWrite) && await g('w:w_c_exec_ok') === 1 && await g('w:w_m_exec_ok') === 0 && await g('pf:pf_c_exec') === 1, 'قائمة ⚙ في المجلس الذي يحرره وحده', [await g('w:w_c_exec_ok'), await g('w:w_m_exec_ok')].join());
        await mixed(P, 'c_c_exec'); }
      if (want.only) { const K = await keys(); check(K.filter(k => k.startsWith('cn:')).join() === want.only && K.filter(k => k.startsWith('o:')).length === 1, 'مجلسه وكيانه وحدهما', K.join());
        check(!/الأهلية|ملكة|CMO/.test(await page.evaluate(() => document.querySelector('[data-tree]').textContent)), 'ولا اسم كيان محجوب، ولا في 🔗'); }
      check(!(await sums(page)).length, 'مجموع الأبناء = الأب', (await sums(page)).join(' ')); }
    await go(ORG); const tabs = await page.$$eval('[data-og-tabs] a[data-tab]', xs => xs.map(x => x.dataset.tab));
    check(tabs.includes('tree') === !!want.tab, want.tab ? 'تبويب الكيان ظاهر' : 'ولا تبويب', tabs.join());
    if (want.tab) check(await count(SEL) === 1, 'ويفتح');
    await go('#map?mt=tree&f_o='); check(want.tab ? /gv=tree/.test(await hash()) : !/mt=tree|gv=tree/.test(await hash()), 'الرابط القديم إلى ما يراه', await hash());
    if (!want.tab) check(await count('a[href*="gv=tree"], a[href*="tab=tree"], a[href*="mt=tree"]') === 0, 'لا رابط إليها');
    await done();
  }
}

/* مراجعة 2: يكتب في مجلس الصف ولا يكتب في المجلس الحالي. كل فعل من الشجرة والطابور والجدول، و«تراجعه» من صفحة المجلس الآخر، يكتب مباشرة:
   بلا مقترح ولا خطأ. المنطق نفسه لكل الأفعال في tests/mixed-role.test.mjs */
async function mixed({ page, go, line, count }, cid) {
  const db = (t, id) => page.evaluate(([a, b]) => { const r = window.__mw.store.full[a].find(x => x.id === b); return r && JSON.parse(JSON.stringify(r)); }, [t, id]);
  await page.evaluate(() => { const st = window.__mw.store; window.__prop = []; st.adapter.createProposal = async (p) => { window.__prop.push(p); }; });
  const dlg = page.locator('.modal[data-open="true"]'), toasts = async () => (await page.locator('.toast').allInnerTexts()).join(' | ');
  const clean = async (m) => { const t = await toasts(), n = await page.evaluate(() => window.__prop.length); check(!n && !/تعذّر|صلاحية|كمقترح/.test(t), m + ': مباشرة بلا مقترح ولا خطأ', `${n} ${t}`); };
  const away = async () => { await go('#council?id=c_m_exec'); check(await page.evaluate(() => window.__mw.store.councilId === 'c_m_exec' && !window.__mw.store.canWrite), 'الصفحة الآن مجلس لا يكتب فيه'); };
  const undo = async () => { await page.locator('.toast-undo .tu-btn:not([data-tu-close])').last().click(); await page.waitForTimeout(900); };
  const pick = async (key, text) => { await line(key).evaluate(x => x.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(200); await line(key).locator('.gear-btn').click(); await page.waitForTimeout(200); await page.locator('body > .gear-pop .gear-item').filter({ hasText: text }).first().click(); await page.waitForTimeout(500); };
  /* محفظة جديدة: لغير المالك «أُنشئت» بلا «تراجع»، فالخادم لا يقبله منه (permissions-1 و6) */
  await pick('cn:' + cid, 'أضف محفظة'); await page.evaluate(() => window.__mw.store.setCouncil('c_m_exec')); await dlg.locator('[data-name="name_ar"]').fill('محفظة المحرر'); await dlg.locator('#modal-confirm').click(); await page.waitForTimeout(1000);
  check(await page.evaluate((c) => window.__mw.store.full.portfolios.some(p => p.name_ar === 'محفظة المحرر' && p.council_id === c), cid) && await count('.toast-undo') === 0, 'محفظة في مجلسه، ولا «تراجع» لا يقبله الخادم', await toasts()); await clean('إضافة محفظة');
  /* نقل بين محفظتين، والتراجع من صفحة المجلس الآخر */
  const at0 = (await db('projects', 'w_c_exec_ok')) || (await db('products', 'w_c_exec_ok')), tb = (await db('projects', 'w_c_exec_ok')) ? 'projects' : 'products';
  await page.evaluate(() => window.__mw.store.setCouncil('c_m_exec')); await page.waitForTimeout(300);
  await pick('w:w_c_exec_ok', 'انقله إلى محفظة'); const to = await dlg.locator('select option').evaluateAll(xs => xs.map(x => [x.value, x.textContent])); await dlg.locator('select').selectOption(to.find(x => /محفظة المحرر/.test(x[1]))[0]);
  await dlg.getByRole('button', { name: 'انقل', exact: true }).click(); await page.waitForTimeout(900); check((await db(tb, 'w_c_exec_ok')).parent_id !== at0.parent_id, 'نقل عمل', await toasts());
  await away(); await undo(); check((await db(tb, 'w_c_exec_ok')).parent_id === at0.parent_id, 'و«تراجع» يعيده'); await clean('النقل وتراجعه');
  /* جدول الأعمال: تحرير في السطر */
  await go('#board?v=table&f_o=', '[data-wt-sel]'); await page.evaluate(() => window.__mw.store.setCouncil('c_m_exec')); await page.waitForTimeout(400);
  const sel = await page.$$eval('[data-wt-sel]', xs => xs.map(x => x.dataset.wtSel)); check(sel.some(k => /w_c_exec/.test(k)) && !sel.some(k => /w_m_exec/.test(k)), 'الجدول: صفوف مجلسه وحدها تُحدَّد', sel.join());
  const st = page.locator('tr:has([data-wt-sel="w_c_exec_ok"]) select[data-wt-edit="status"]'); await st.selectOption('paused'); await page.waitForTimeout(900);
  check((await db(tb, 'w_c_exec_ok')).status === 'paused', 'حالة من الجدول', await toasts()); await away(); await undo(); check((await db(tb, 'w_c_exec_ok')).status === 'active', 'و«تراجع» يعيدها'); await clean('الجدول وتراجعه');
  /* العكس: يكتب في الحالي ويقترح في مجلس المحفظة، مع عميل جديد: العميل يُحفظ، والعمل نفسه هو المقترح لا العميل (كان العمل يضيع) */
  await go('#board?v=table&f_o='); await page.evaluate(async (c) => { window.__mw.store.setCouncil(c); const { openQuickCreate } = await import('/js/components/quick-create.js'); openQuickCreate(window.__mw.store, { navigate() {} }, { level: 'project', parentId: 'pf_m_exec' }); }, cid); await page.waitForTimeout(500);
  await dlg.locator('[data-name="name"]').fill('عمل مقترح'); await dlg.locator('[data-name="_client_new"]').fill('عميل المقترح');
  await dlg.locator('[data-name="_line"]').evaluate(e => { e.value = 'k_m_exec'; e.dispatchEvent(new Event('change', { bubbles: true })); });   /* مفهوم قائم: المقترِح لا ينشئ الخط العام */
  await dlg.locator('#modal-confirm').click(); await page.waitForTimeout(1000);
  const sent = await page.evaluate(() => window.__prop.map(p => JSON.stringify(p))), ent = await page.evaluate(() => window.__mw.store.full.entities.some(e => e.name_ar === 'عميل المقترح'));
  check(sent.length === 1 && /عمل مقترح/.test(sent[0]) && /wb_items/.test(sent[0]) && ent, 'عمل بعميل جديد في مجلس يقترح فيه: المقترح هو العمل، والعميل محفوظ', JSON.stringify([ent, sent]).slice(0, 300) + await toasts());
}

const only = process.env.GT_PART || '';
const parts = [...[1280, 390].flatMap(w => ['ops', 'lead'].map(m => ['view', () => view(w, m)])), ...[1280, 390].flatMap(w => [['state', () => state(w)], ['acts', () => acts(w)], ['acc', () => acc(w)]]), ['old', () => old(1280)], ['old', () => old(390)]];
try { for (const [k, run] of parts) if (!only || only === k) { try { await run(); } catch (e) { check(false, 'انقطع القسم', String(e?.message || e).slice(0, 300)); } } } finally { await browser.close(); server.close(); }
console.log(bad ? `\n✗ ${bad} فشل:\n  ${failed.join('\n  ')}` : '\n✓ الشجرة');
process.exit(bad ? 1 : 0);
