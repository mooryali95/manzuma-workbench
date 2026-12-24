/**
 * tests/e2e/governance-tree.e2e.mjs (T4 «الشجرة»): #councils?gv=tree لكل الكيانات و#org?o=ID&tab=tree لكيان واحد، على 1280 و390 في الوضعين
 *  view  المكان والصف والأرقام: مجموع الأبناء = الأب، والجذر = رأس الصفحة = صفوف «الكيانات»، والمقاعد = بطاقة المجلس؛ المنجز وخارج الفترة باهتان بلا عدّ؛
 *        🔗 في الموطن يُعدّ وفي المكان المرتبط لا؛ «بلا كيان» آخراً و«على المجلس مباشرة»؛ لوحة المفاتيح وaxe والمساحات و390 بلا تمرير أفقي.
 *  state الفتح والطيّ والبحث والفلتر والموضع بعد الرجوع وإعادة التحميل وتعديل، ولكل نافذة حالتها؛ at= يفتح الطريق وينزل؛ الإبراز؛ «امسح الفلتر».
 *  acts  ⚙ في التشغيل وحده: أضف واربط وانقل بالنماذج القائمة بمعاينتها و«تراجع»؛ ولا حذف ولا سحب. والقيادة بلا قائمة.
 *  old   الروابط القديمة قفزة واحدة بفلاترها، والمداخل كلها إلى الشجرة الجديدة مباشرة.
 *  acc   المالك، والمقيَّد بمجلس، و«الشجرة» وحدها، و«المحافظ» وحدها، ولا واحدة: لا اسم محجوب ولا زر ميت.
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
    { id: 'k_two', name: 'مفهوم الشراكات', portfolio_id: 'pf_m_exec', council_id: 'c_m_exec', is_active: true });
  F.products.push({ id: 'pp', name: 'منصة التحول الرقمي للخدمات المؤسسية المشتركة', parent_id: 'k_m_exec', brand_id: 'br_n', ...on });
  F.initiatives.push({ id: 'ini', name: 'مبادرة البوابة', parent_id: 'pp', ...on });
  F.projects.push({ id: 'w_free', name: 'ملتقى الشركاء', parent_id: 'k_free', ...on }, { id: 'w_loose', name: 'دليل الهوية', parent_id: 'k_loose', brand_id: 'br_n', ...on },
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
      small: [...document.querySelectorAll('.gt-tg:not(.none), .gt-brand, .gt .gear-btn')].map(x => x.getBoundingClientRect()).filter(r => r.width && (r.width < 32 || r.height < (innerWidth < 500 ? 44 : 32))).length }; });
  check(a.tab === 1 && a.stops === 1 && a.level && a.group && a.label, 'tree/treeitem/group بمستوياتها، وصف واحد في مسار Tab', JSON.stringify(a));
  check(a.over <= 0 && a.name >= 200, `لا تمرير أفقي، وأعمق اسم ${Math.round(a.name)}px ≥ 200`, JSON.stringify(a));
  check(!a.small, 'أهداف الضغط كافية', String(a.small));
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

  /* صفحة الكيان */
  await page.locator('[data-og-tabs] a[data-tab="tree"]').click(); await page.waitForSelector(SEL); await page.waitForTimeout(300);
  check((await keys()).join() === 'cn:c_m_founding,cn:c_m_exec,cn:c_m_trustees' && await count('[data-og-tabs] a[data-tab]') === 5, 'التبويب الخامس: مجالس الكيان وحده', (await keys()).join());
  const cs = await page.$$eval('[data-tree] [data-gt^="cn:"]', xs => xs.map(x => [+x.dataset.n, +x.dataset.late]).reduce((s, x) => [s[0] + x[0], s[1] + x[1]], [0, 0]).join());
  check(cs === byOrg.org_m, 'مجموع مجالسه = صفه في الشجرة الكاملة', `${cs} ${byOrg.org_m}`);
  check(/الكيانات.*منظومة.*الشجرة/s.test(await page.locator('#page-crumbs').innerText()), 'المسار: الكيانات ← منظومة ← الشجرة');
  await page.selectOption('[data-org-switch]', 'org_a'); await page.waitForTimeout(700);
  check(/o=org_a/.test(await P.hash()) && /tab=tree/.test(await P.hash()) && (await keys())[0] === 'cn:c_a_founding', 'تبديل الكيان يبقي «الشجرة»', await P.hash());
  /* الأرقام نفسها في «الكيانات» وبطاقات المجالس */
  await go('#councils?f_o=', '[data-entity]');
  const eb = await page.$$eval('[data-entity]', xs => Object.fromEntries(xs.map(x => [x.dataset.entity, { late: x.querySelector('[data-entity-num="late"]')?.dataset.n, councils: Object.fromEntries([...x.querySelectorAll('[data-council]')].map(c => [c.dataset.council, c.querySelector('.eb-w')?.textContent.replace(/\s+/g, ' ')])) }])));
  check(['org_m', 'org_c', 'org_a', 'org_q'].every(o => eb[o].late === byOrg[o].split(',')[1] && Object.values(eb[o].councils).reduce((s, t) => s + +(/أعمال (\d+)/.exec(t)?.[1] || 0), 0) === +byOrg[o].split(',')[0]), 'أعمال كل كيان ومتأخره = صفه في «الكيانات»', JSON.stringify([eb, byOrg]));
  const card = await page.$$eval('[data-council]', xs => xs.map(x => [x.dataset.council, x.querySelector('.eb-seats')?.innerText.match(/(\d+)\s*(?:من|\/)\s*(\d+)/)?.slice(1).join('/')]));
  check(card.length > 5 && card.every(([id, t]) => !t || t === seats[id]), 'المقاعد = بطاقة المجلس', JSON.stringify([card, seats]));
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

  await go(TOP); await page.locator('[data-gt-filter] [data-g="pf"]').click(); await page.locator('[data-pop="pf"]:not([hidden]) .fp-opt', { hasText: 'محفظة النمو · CMO' }).click();
  await page.locator('[data-pop="pf"]:not([hidden]) .fp-done').click(); await page.waitForTimeout(700);
  check(/f_pf=pf_c_exec/.test(await hash()) && (await keys()).filter(k => /^(cn|pf):/.test(k)).join() === 'cn:c_c_exec,pf:pf_c_exec', 'محفظة بعينها من اللوحة', `${await hash()} ${(await keys()).join()}`);

  /* at= */
  await go(TOP + '&at=item:w_a_trustees_risk', '[data-gt="w:w_a_trustees_risk"]');
  const box = await line('w:w_a_trustees_risk').boundingBox();
  check(await focused() === 'w:w_a_trustees_risk' && box.y > 0 && box.y < 844, 'at= يفتح الطريق وينزل ويركّز', `${await focused()} ${box?.y}`);
  { const f = await ctx.newPage(); await f.goto(base + '/' + ORG + '&at=item:w_m_trustees_ok'); await f.waitForSelector('[data-tree] .gear-btn'); await f.waitForTimeout(500);
    check(await f.evaluate(() => document.activeElement?.dataset?.gt) === 'w:w_m_trustees_ok', 'ورابط at= في نافذة جديدة: التركيز باقٍ بعد وصول الأفعال'); await f.close(); }
  await go(TOP + '&at=item:zz'); check(await count('[data-gt-missing]') === 1, 'at لعنصر غير متاح: تنبيه بلا اسم');

  /* الإبراز */
  await go(TOP); await page.locator('[data-gt-none]').click(); await go(TOP + '&hb=br_n');
  check(await count('.gt-i.hb') === 2 && /نبض: موضعان · مجلسان/.test(await page.locator('[data-gt-hb]').innerText()), 'hb يفتح كل مواضع البراند بعددها ومجالسه', await page.locator('[data-gt-hb]').innerText().catch(() => ''));
  await page.locator('[data-hb-off]').click(); await page.waitForTimeout(250);
  check(!/hb=/.test(await hash()) && await count('.gt-i.hb') === 0, 'إلغاء الإبراز');
  await all(); await page.locator('[data-gt="w:pp"] > .gt-row [data-hb]').click(); await page.waitForTimeout(250);
  check(/hb=br_n/.test(await hash()) && await count('.gt-i.hb') === 2, '◆ على العمل يبرز');

  /* الفترة: خارجها باهت بسببه */
  await go('#councils?gv=tree&f_o=&xt=product'); await all();
  check(await row('w:w_m_exec_ok').getAttribute('data-dim') === 'out' && await count('[data-gt="w:w_m_exec_ok"] [data-out]') === 1 && !(await sums(page)).length, 'خارج الوسم باهت بسببه وبلا عدّ');
  await done();
}

async function acts(width) {
  TAG = `[أفعال ${width}]`; console.log(TAG);
  const P = await open({ width }), { page, go, row, line, count, keys, nums, all, toggle, done } = P;
  await toggle('cn:c_m_exec'); await toggle('pf:pf_m_exec'); await toggle('c:k_m_exec');
  const gear = async (key) => { await line(key).evaluate(x => x.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(200); await line(key).locator('.gear-btn').click(); await page.waitForTimeout(200); return page.locator('body > .gear-pop .gear-item').allInnerTexts(); };
  const pick = async (key, text) => { await gear(key); await page.locator('body > .gear-pop .gear-item').filter({ hasText: text }).first().click(); await page.waitForTimeout(500); };
  const W = await gear('w:w_m_exec_ok');
  check(['افتح صفحته', 'أضف تحته', 'اربطه', 'انقله إلى محفظة', 'انقله إلى مفهوم'].every(t => W.some(x => x.includes(t))) && !W.some(x => /حذف|احذف|أرشف/.test(x)), 'قائمة العمل، بلا حذف', W.join('، '));
  await page.keyboard.press('Escape');
  check(await count('[data-tree] [draggable="true"], [data-tree] .drag-handle') === 0, 'بلا سحب');
  /* نقل عمل إلى مفهوم: معاينة ثم تطبيق ثم تراجع، والمفتوح باقٍ */
  await pick('w:w_m_exec_ok', 'انقله إلى مفهوم');
  const dlg = page.locator('dialog[open], [role="dialog"]').last();
  check(/معاينة/.test(await dlg.innerText()), 'النقل بمعاينته', (await dlg.innerText()).slice(0, 80));
  await dlg.locator('select').selectOption('k_two'); await dlg.getByRole('button', { name: 'انقل', exact: true }).click(); await page.waitForTimeout(800);
  await toggle('c:k_two').catch(() => {}); await page.waitForTimeout(150);
  check(await count('[data-gt="c:k_two"] [data-gt="w:w_m_exec_ok"]') === 1 && await count('[data-gt="c:k_m_exec"] [data-gt="w:w_m_exec_ok"]') === 0 && await count('[data-gt="w:pp"]') === 1, 'انتقل، والمفتوح باقٍ', (await keys()).join());
  await page.getByRole('button', { name: 'تراجع' }).last().click(); await page.waitForTimeout(800);
  check(await count('[data-gt="c:k_m_exec"] [data-gt="w:w_m_exec_ok"]') === 1, '«تراجع» يعيده');
  /* ربط: المكان معبّأ، والعدّ لا يتغير */
  const before = (await nums('[data-gt-root]')).join();
  await pick('w:w_m_exec_ok', 'اربطه');
  check(await page.locator('dialog[open], [role="dialog"]').last().innerText().then(t => /اربط «/.test(t)), 'الربط بالمنتقي القائم');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  /* الإضافة: النموذج القائم بالأب */
  await pick('pf:pf_m_exec', 'أضف تحته');
  check(await page.locator('dialog[open], [role="dialog"]').count() >= 1, 'الإضافة بنموذجها القائم');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await pick('o:org_m', 'أضف مجلساً');
  check(await page.locator('dialog[open], [role="dialog"]').last().locator('select, input').evaluateAll(xs => xs.some(x => x.value === 'org_m')), 'مجلس جديد وكيانه معبّأ');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  check((await gear('cn:c_m_exec')).some(x => x.includes('انقله إلى كيان')), 'المجلس ينتقل إلى كيان'); await page.keyboard.press('Escape');
  check((await gear('pf:pf_m_exec')).some(x => x.includes('انقلها إلى مجلس')), 'والمحفظة إلى مجلس'); await page.keyboard.press('Escape');
  check((await nums('[data-gt-root]')).join() === before, 'الأرقام كما كانت');
  /* المرتبط يفتح موطنه */
  await pick('l:pf:pf_m_exec:w_a_exec_ok', 'اعرضه في موطنه');
  check(await P.focused() === 'w:w_a_exec_ok', '«اعرضه في موطنه» ينزل إليه', await P.focused());
  await go(ORG, SEL); await all(); await pick('l:pf:pf_m_exec:w_a_exec_ok', 'اعرضه في موطنه'); await page.waitForTimeout(700);
  check(/^#councils\?gv=tree/.test(await P.hash()) && await P.focused() === 'w:w_a_exec_ok', 'ومن صفحة كيان: في الشجرة الكاملة', await P.hash() + ' ' + await P.focused());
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
  const PF = /محفظة|مفهوم|مشروع|منتج|أعمال \d/;
  for (const [name, access, want] of [
    ['المالك', null, { tab: 1 }],
    ['مقيَّد بمجلس', { role: 'viewer', views: ['tree', 'portfolios'], rows: [{ council_id: 'c_m_exec', role: 'viewer' }] }, { tab: 1, only: 'cn:c_m_exec' }],
    ['«الشجرة» وحدها', V(['tree']), { tab: 1, nopf: true }],
    ['«المحافظ» وحدها', V(['portfolios']), { tab: 0 }],
    ['لا واحدة', V(['workbench']), { tab: 0 }]]) {
    TAG = `[صلاحية ${width} ${name}]`; console.log(TAG);
    const P = await open({ width, access, start: '#councils?f_o=', sel: '.cn-page' }), { page, go, hash, count, keys, done } = P;
    check(await count('#section-tabs [data-tab="tree"]') === want.tab, want.tab ? 'الزر ظاهر' : 'لا زر');
    await go(TOP); check(await count(SEL) === want.tab && (want.tab || await count('.cn-page')) === 1, want.tab ? 'الشجرة تفتح' : 'الرابط يفتح «الكيانات» بلا صفحة ميتة');
    if (want.tab) { await P.all();
      const t = await page.locator('[data-tree]').evaluate(x => x.outerHTML);
      if (want.nopf) check(!PF.test(t.replace(/<!--.*?-->/g, '').replace(/محفظة بعينها/g, '')) && (await keys()).every(k => /^(o|cn):/.test(k)) && /مقاعد/.test(t), 'الكيانات والمجالس والمقاعد وحدها، لا محفظة ولا عمل ولا عدد', (PF.exec(t) || [''])[0]);
      if (want.only) { const K = await keys(); check(K.filter(k => k.startsWith('cn:')).join() === want.only && K.filter(k => k.startsWith('o:')).length === 1, 'مجلسه وكيانه وحدهما', K.join());
        check(!/الأهلية|ملكة|CMO/.test(await page.evaluate(() => document.querySelector('[data-tree]').textContent)), 'ولا اسم كيان محجوب، ولا في 🔗'); }
      if (!want.nopf) check(!(await sums(page)).length, 'مجموع الأبناء = الأب', (await sums(page)).join(' ')); }
    await go(ORG); const tabs = await page.$$eval('[data-og-tabs] a[data-tab]', xs => xs.map(x => x.dataset.tab));
    check(tabs.includes('tree') === !!want.tab, want.tab ? 'تبويب الكيان ظاهر' : 'ولا تبويب', tabs.join());
    if (want.tab) check(await count(SEL) === 1, 'ويفتح');
    await go('#map?mt=tree&f_o='); check(want.tab ? /gv=tree/.test(await hash()) : !/mt=tree|gv=tree/.test(await hash()), 'الرابط القديم إلى ما يراه', await hash());
    if (!want.tab) check(await count('a[href*="gv=tree"], a[href*="tab=tree"], a[href*="mt=tree"]') === 0, 'لا رابط إليها');
    await done();
  }
}

const only = process.env.GT_PART || '';
const parts = [...[1280, 390].flatMap(w => ['ops', 'lead'].map(m => ['view', () => view(w, m)])), ...[1280, 390].flatMap(w => [['state', () => state(w)], ['acts', () => acts(w)], ['acc', () => acc(w)]]), ['old', () => old(1280)], ['old', () => old(390)]];
try { for (const [k, run] of parts) if (!only || only === k) { try { await run(); } catch (e) { check(false, 'انقطع القسم', String(e?.message || e).slice(0, 300)); } } } finally { await browser.close(); server.close(); }
console.log(bad ? `\n✗ ${bad} فشل:\n  ${failed.join('\n  ')}` : '\n✓ الشجرة');
process.exit(bad ? 1 : 0);
